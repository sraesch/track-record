//! Saved and built-in charts (FR-26, FR-27, docs/rest/chart-spec.md, "Storage
//! and history"; ADR 0022).
//!
//! A chart is addressed by a [`ChartKey`]: the id of a saved chart, or the
//! name of a built-in one (`trends`, `compare`, `series`). Built-in charts
//! ship with the server ([`builtin`]); they are listed first, run like
//! saved ones, and cannot be changed, restored or deleted (409,
//! `builtin_chart`); they have no revisions.
//!
//! A chart is a row without content of its own; its definitions are
//! revisions, and the latest one is the current definition. Every save adds
//! a revision and names the revision it is based on; a save on an old one
//! is rejected (409, `chart_changed`). Restoring saves an old revision as a
//! new one. A chart that the current revision of a dashboard places cannot
//! be deleted (409, `chart_in_use`). Writes go through `save_chart()` and
//! `delete_chart()`.
//!
//! A save needs a well-formed spec. Other problems are reported with the
//! chart and do not block a save: a later change to a metric can cause them
//! anyway.
//!
//! Which metrics and derived metrics a chart uses is read from the metric
//! expressions and run filters of its current revision ([`users`]); for
//! dashboards see [`dashboards::users`]. Renaming one saves a new revision
//! of each chart and dashboard that uses it ([`rename_in_saved`]); one that
//! a chart or dashboard uses cannot be deleted ([`check_unused`]).
//!
//! Locks: saves and deletes of charts take `ROW EXCLUSIVE` on
//! `chart_revision` before anything else ([`lock_for_save`]); renames and
//! deletes of metrics take `SHARE ROW EXCLUSIVE` on it
//! ([`lock_for_metrics`]), after the lock on `derived_metric`, and then on
//! `dashboard_revision` (see `service::dashboards` for the order of
//! dashboard saves). So what uses a metric cannot change while it is
//! renamed or deleted, and the two always lock in the same order.

use std::collections::HashMap;

use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::{PgConnection, PgPool};
use track_record_core::chart::builtin::{self, Builtin};
use track_record_core::chart::expressions::{MetricUses, Rename};
use track_record_core::chart::{Graph, Problem, Spec};
use utoipa::ToSchema;

use super::model::{ChartProblem, RunChart, ValidateChart};
use super::run::{self, RunOutput};
use super::source::Limits;
use super::validate;
use crate::error::{ApiError, ApiResult};
use crate::service::dashboards::{self, DashboardRef};
use crate::service::table::ExportFormat;

/// How a chart is addressed: the id of a saved chart, or the name of a
/// built-in one. In a path, digits are an id and anything else a name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema, schemars::JsonSchema)]
#[serde(untagged)]
pub enum ChartKey {
    /// A saved chart.
    Id(i64),
    /// A built-in chart: `trends`, `compare` or `series`.
    Builtin(String),
}

impl ChartKey {
    /// Reads a key from a path: digits are an id, a known name a built-in
    /// chart. Anything else names no chart (404).
    pub fn parse(text: &str) -> ApiResult<ChartKey> {
        if !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit()) {
            return text
                .parse()
                .map(ChartKey::Id)
                .map_err(|_| ApiError::not_found(format!("chart {text} not found")));
        }
        named(text).map(|b| ChartKey::Builtin(b.name.to_owned()))
    }

    /// The same key checked as [`parse`](Self::parse) checks a path, for
    /// keys that arrive as JSON (MCP).
    pub fn checked(self) -> ApiResult<ChartKey> {
        match self {
            ChartKey::Id(_) => Ok(self),
            ChartKey::Builtin(name) => ChartKey::parse(&name),
        }
    }
}

/// The built-in chart `name`; another name names no chart (404).
fn named(name: &str) -> ApiResult<&'static Builtin> {
    builtin::get(name).ok_or_else(|| {
        ApiError::not_found(format!(
            "chart {name:?} not found; the built-in charts are {}",
            builtin::names().collect::<Vec<_>>().join(", ")
        ))
    })
}

impl From<i64> for ChartKey {
    fn from(id: i64) -> Self {
        ChartKey::Id(id)
    }
}

/// A built-in chart cannot be changed: 409 `builtin_chart`.
fn read_only(b: &Builtin) -> ApiError {
    ApiError::new(
        StatusCode::CONFLICT,
        "builtin_chart",
        format!(
            "the built-in chart {} cannot be changed, restored or deleted; duplicate it as an own \
             chart instead",
            b.name
        ),
    )
}

/// A saved chart named by another object.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, ToSchema)]
pub struct ChartRef {
    pub id: i64,
    /// Title of the current revision.
    pub title: String,
}

/// A chart in a list: the current revision of a saved chart without the
/// spec, or a built-in chart. A saved chart has `id`, `revision` and its
/// times; a built-in one has `builtin` and none of them.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ChartSummary {
    /// The id of a saved chart.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<i64>,
    /// The name of a built-in chart (FR-27), which addresses it:
    /// `/charts/trends`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub builtin: Option<String>,
    /// Number of the current revision; a change names it as `based_on`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub revision: Option<i32>,
    pub title: String,
    pub description: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_at: Option<DateTime<Utc>>,
    /// When the current revision was saved.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<DateTime<Utc>>,
}

impl ChartSummary {
    fn of_builtin(b: &Builtin) -> Self {
        ChartSummary {
            id: None,
            builtin: Some(b.name.to_owned()),
            revision: None,
            title: b.title.to_owned(),
            description: b.description.to_owned(),
            created_at: None,
            updated_at: None,
        }
    }
}

/// A saved chart: its current revision, whether it can run, and the
/// dashboards that place it.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct Chart {
    #[serde(flatten)]
    pub summary: ChartSummary,
    /// The spec (format 1, docs/rest/chart-spec.md).
    #[schema(value_type = HashMap<String, serde_json::Value>)]
    pub spec: Value,
    /// The chart can run: its spec has no problems with the current
    /// metrics and derived metrics.
    pub valid: bool,
    /// What keeps it from running, per node and setting.
    pub problems: Vec<ChartProblem>,
    /// Dashboards whose current revision places the chart. It cannot be
    /// deleted while there are any.
    pub dashboards: Vec<DashboardRef>,
}

/// One revision of a chart. Revisions never change.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ChartRevision {
    pub revision: i32,
    pub title: String,
    pub description: String,
    #[schema(value_type = HashMap<String, serde_json::Value>)]
    pub spec: Value,
    pub created_at: DateTime<Utc>,
}

/// Creates a chart.
#[derive(Debug, Clone, Deserialize, ToSchema, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CreateChart {
    pub title: String,
    #[serde(default)]
    pub description: String,
    /// The spec (format 1, docs/rest/chart-spec.md). It must be well-formed;
    /// other problems are reported and do not block the save.
    #[schema(value_type = HashMap<String, serde_json::Value>)]
    pub spec: Value,
}

/// Saves a new revision of a chart.
#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdateChart {
    /// The revision the change started from. If it is no longer the
    /// latest, the save is rejected (409, `chart_changed`).
    pub based_on: i32,
    pub title: String,
    #[serde(default)]
    pub description: String,
    /// The spec (format 1, docs/rest/chart-spec.md). It must be well-formed;
    /// other problems are reported and do not block the save.
    #[schema(value_type = HashMap<String, serde_json::Value>)]
    pub spec: Value,
}

/// Saves the content of an old revision as a new one.
#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RestoreRevision {
    /// The revision to restore.
    pub revision: i32,
    /// The latest revision, as for a change.
    pub based_on: i32,
}

/// Runs a saved chart: [`RunChart`] without the spec.
#[derive(Debug, Clone, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RunSavedChart {
    /// Values of the chart's variables, by name. A variable without a value
    /// takes its default; without one, the run is rejected.
    #[serde(default)]
    pub variables: std::collections::BTreeMap<String, Value>,
    /// Stops at this node and returns its output instead of what reaches
    /// the visualization.
    #[serde(default)]
    pub until: Option<String>,
    /// Limits each source to the latest run that matches its filter. The
    /// result is marked `partial`.
    #[serde(default)]
    pub preview: bool,
    /// Most points per line for display (at least 2, default 2000).
    #[serde(default)]
    pub max_points: Option<usize>,
    /// Streams the data that reaches the visualization as a file instead of
    /// events (FR-20).
    #[serde(default)]
    pub format: Option<ExportFormat>,
}

impl RunSavedChart {
    pub fn with_spec(self, spec: Value) -> RunChart {
        RunChart {
            spec,
            variables: self.variables,
            until: self.until,
            preview: self.preview,
            max_points: self.max_points,
            format: self.format,
            view: None,
        }
    }
}

fn not_found(id: i64) -> ApiError {
    ApiError::not_found(format!("chart {id} not found"))
}

// Reading -------------------------------------------------------------------------

type SummaryRow = (i64, i32, String, String, DateTime<Utc>, DateTime<Utc>);

fn summary((id, revision, title, description, created_at, updated_at): SummaryRow) -> ChartSummary {
    ChartSummary {
        id: Some(id),
        builtin: None,
        revision: Some(revision),
        title,
        description,
        created_at: Some(created_at),
        updated_at: Some(updated_at),
    }
}

/// The built-in charts in their order, then the saved charts sorted by
/// title.
pub async fn list(pool: &PgPool) -> ApiResult<Vec<ChartSummary>> {
    let rows: Vec<SummaryRow> = sqlx::query_as(
        "SELECT c.id, r.revision, r.title, r.description, c.created_at, r.created_at \
         FROM chart c JOIN current_chart_revision r ON r.chart_id = c.id \
         ORDER BY lower(r.title), c.id",
    )
    .fetch_all(pool)
    .await?;
    Ok(builtin::BUILTINS
        .iter()
        .map(ChartSummary::of_builtin)
        .chain(rows.into_iter().map(summary))
        .collect())
}

/// The current revision of a chart and its spec, without the checks.
async fn current(conn: &mut PgConnection, id: i64) -> ApiResult<(ChartSummary, Value)> {
    let row: Option<(
        i64,
        i32,
        String,
        String,
        DateTime<Utc>,
        DateTime<Utc>,
        Value,
    )> = sqlx::query_as(
        "SELECT c.id, r.revision, r.title, r.description, c.created_at, r.created_at, r.spec \
             FROM chart c JOIN current_chart_revision r ON r.chart_id = c.id WHERE c.id = $1",
    )
    .bind(id)
    .fetch_optional(&mut *conn)
    .await?;
    let (id, revision, title, description, created_at, updated_at, spec) =
        row.ok_or_else(|| not_found(id))?;
    Ok((
        summary((id, revision, title, description, created_at, updated_at)),
        spec,
    ))
}

/// A chart with its spec, the dashboards that place it and its problems.
async fn get_with(conn: &mut PgConnection, key: &ChartKey) -> ApiResult<Chart> {
    let (summary, spec, dashboards): (_, _, Vec<(i64, String)>) = match key {
        ChartKey::Id(id) => {
            let (summary, spec) = current(conn, *id).await?;
            let dashboards = sqlx::query_as(
                "SELECT d.dashboard_id, d.title FROM dashboard_chart u \
                 JOIN current_dashboard_revision d ON d.dashboard_id = u.dashboard_id \
                 WHERE u.chart_id = $1 ORDER BY lower(d.title), d.dashboard_id",
            )
            .bind(id)
            .fetch_all(&mut *conn)
            .await?;
            (summary, spec, dashboards)
        }
        ChartKey::Builtin(name) => {
            let b = named(name)?;
            // `dashboard_chart` records saved charts only.
            let dashboards = sqlx::query_as(
                "SELECT dashboard_id, title FROM current_dashboard_revision \
                 WHERE placements @> jsonb_build_array(jsonb_build_object('chart', \
                       jsonb_build_object('builtin', $1::text))) \
                 ORDER BY lower(title), dashboard_id",
            )
            .bind(b.name)
            .fetch_all(&mut *conn)
            .await?;
            (ChartSummary::of_builtin(b), b.json(), dashboards)
        }
    };
    let validation = validate::validate_on(conn, &ValidateChart { spec: spec.clone() }).await?;
    Ok(Chart {
        summary,
        spec,
        valid: validation.valid,
        problems: validation.problems,
        dashboards: dashboards
            .into_iter()
            .map(|(id, title)| DashboardRef { id, title })
            .collect(),
    })
}

pub async fn get(pool: &PgPool, key: &ChartKey) -> ApiResult<Chart> {
    get_with(&mut *pool.acquire().await?, key).await
}

/// The revisions of a chart, newest first. A built-in chart has none.
pub async fn revisions(pool: &PgPool, key: &ChartKey) -> ApiResult<Vec<ChartRevision>> {
    let id = match key {
        ChartKey::Id(id) => *id,
        ChartKey::Builtin(name) => {
            return Err(ApiError::not_found(format!(
                "the built-in chart {name} has no revisions"
            )));
        }
    };
    let rows: Vec<(i32, String, String, Value, DateTime<Utc>)> = sqlx::query_as(
        "SELECT revision, title, description, spec, created_at FROM chart_revision \
         WHERE chart_id = $1 ORDER BY revision DESC",
    )
    .bind(id)
    .fetch_all(pool)
    .await?;
    if rows.is_empty() {
        return Err(not_found(id));
    }
    Ok(rows
        .into_iter()
        .map(
            |(revision, title, description, spec, created_at)| ChartRevision {
                revision,
                title,
                description,
                spec,
                created_at,
            },
        )
        .collect())
}

/// Runs the current revision of a saved chart, or a built-in chart.
pub async fn run(
    pool: &PgPool,
    limits: Limits,
    key: &ChartKey,
    req: RunSavedChart,
) -> ApiResult<RunOutput> {
    let spec = match key {
        ChartKey::Id(id) => current(&mut *pool.acquire().await?, *id).await?.1,
        ChartKey::Builtin(name) => {
            if name == "compare" {
                check_compare_exclude(&req)?;
            }
            named(name)?.json()
        }
    };
    run::run(pool, limits, req.with_spec(spec)).await
}

/// The built-in `compare` matches by everything that is not compared; only
/// case parameters may be taken out of that key (FR-16). Another attribute
/// in `exclude` (`scenario.version`, `device.name`) would compare results
/// of different cases or devices with one reference.
fn check_compare_exclude(req: &RunSavedChart) -> ApiResult<()> {
    let Some(exclude) = req.variables.get("exclude") else {
        return Ok(());
    };
    let names: Vec<&Value> = match exclude {
        Value::Array(a) => a.iter().collect(),
        other => vec![other],
    };
    match names.iter().find(|n| {
        !n.as_str()
            .is_some_and(|n| n.starts_with("param.") && n.len() > 6 && !n.ends_with('*'))
    }) {
        None => Ok(()),
        Some(n) => Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_chart",
            format!(
                "the chart cannot run: variable exclude: {n} is not a case parameter; \
                 compare takes only parameters (param.<name>) out of the matching key"
            ),
        )),
    }
}

/// The id of a saved chart; a built-in one cannot be changed.
fn saved_id(key: &ChartKey) -> ApiResult<i64> {
    match key {
        ChartKey::Id(id) => Ok(*id),
        ChartKey::Builtin(name) => Err(match named(name) {
            Ok(b) => read_only(b),
            Err(e) => e,
        }),
    }
}

// Saving --------------------------------------------------------------------------

/// A spec that cannot be saved: 422 `malformed_chart` with its problems.
fn malformed(problems: &[Problem]) -> ApiError {
    let detail = problems
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join("; ");
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "malformed_chart",
        format!("the spec is not well-formed: {detail}"),
    )
}

/// Checks that a spec can be saved (docs/rest/chart-spec.md, "Spec").
fn well_formed(spec: &Value) -> ApiResult<()> {
    let parsed = Spec::from_json(spec).map_err(|p| malformed(&p))?;
    Graph::new(&parsed).map_err(|p| malformed(&p))?;
    Ok(())
}

pub(crate) fn check_title(title: &str, what: &str) -> ApiResult<()> {
    if title.trim().is_empty() {
        return Err(ApiError::invalid(format!("a {what} needs a title")));
    }
    Ok(())
}

/// Takes the lock that saves and deletes of charts take first.
async fn lock_for_save(conn: &mut PgConnection) -> ApiResult<()> {
    sqlx::query("LOCK TABLE chart_revision IN ROW EXCLUSIVE MODE")
        .execute(conn)
        .await?;
    Ok(())
}

/// Takes the lock that keeps charts from changing until the commit: for
/// renaming and deleting metrics and derived metrics.
pub async fn lock_for_metrics(conn: &mut PgConnection) -> ApiResult<()> {
    sqlx::query("LOCK TABLE chart_revision IN SHARE ROW EXCLUSIVE MODE")
        .execute(conn)
        .await?;
    Ok(())
}

/// Adds a revision with `save_chart()`; creates the chart without `id`.
/// Returns the chart.
async fn save_revision(
    conn: &mut PgConnection,
    id: Option<i64>,
    based_on: Option<i32>,
    title: &str,
    description: &str,
    spec: &Value,
) -> ApiResult<i64> {
    let saved: Option<i64> =
        sqlx::query_scalar("SELECT chart_id FROM save_chart($1, $2, $3, $4, $5)")
            .bind(id)
            .bind(based_on)
            .bind(title)
            .bind(description)
            .bind(spec)
            .fetch_one(&mut *conn)
            .await?;
    saved.ok_or_else(|| not_found(id.unwrap_or_default()))
}

async fn save(
    pool: &PgPool,
    id: Option<i64>,
    based_on: Option<i32>,
    title: &str,
    description: &str,
    spec: &Value,
) -> ApiResult<Chart> {
    check_title(title, "chart")?;
    well_formed(spec)?;
    let mut tx = pool.begin().await?;
    lock_for_save(&mut tx).await?;
    let id = save_revision(&mut tx, id, based_on, title, description, spec).await?;
    let chart = get_with(&mut tx, &ChartKey::Id(id)).await?;
    tx.commit().await?;
    Ok(chart)
}

pub async fn create(pool: &PgPool, req: &CreateChart) -> ApiResult<Chart> {
    save(pool, None, None, &req.title, &req.description, &req.spec).await
}

pub async fn update(pool: &PgPool, key: &ChartKey, req: &UpdateChart) -> ApiResult<Chart> {
    let id = saved_id(key)?;
    save(
        pool,
        Some(id),
        Some(req.based_on),
        &req.title,
        &req.description,
        &req.spec,
    )
    .await
}

/// Saves the content of an old revision as a new revision.
pub async fn restore(pool: &PgPool, key: &ChartKey, req: &RestoreRevision) -> ApiResult<Chart> {
    let id = saved_id(key)?;
    let old: Option<(String, String, Value)> = sqlx::query_as(
        "SELECT title, description, spec FROM chart_revision WHERE chart_id = $1 AND revision = $2",
    )
    .bind(id)
    .bind(req.revision)
    .fetch_optional(pool)
    .await?;
    let Some((title, description, spec)) = old else {
        let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM chart WHERE id = $1)")
            .bind(id)
            .fetch_one(pool)
            .await?;
        return Err(if exists {
            ApiError::not_found(format!("chart {id} has no revision {}", req.revision))
        } else {
            not_found(id)
        });
    };
    save(
        pool,
        Some(id),
        Some(req.based_on),
        &title,
        &description,
        &spec,
    )
    .await
}

/// Deletes a chart with its revisions. Not while the current revision of a
/// dashboard places it (409, `chart_in_use`).
pub async fn delete(pool: &PgPool, key: &ChartKey) -> ApiResult<()> {
    let id = saved_id(key)?;
    let mut tx = pool.begin().await?;
    lock_for_save(&mut tx).await?;
    let deleted: bool = sqlx::query_scalar("SELECT delete_chart($1)")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    if !deleted {
        return Err(not_found(id));
    }
    tx.commit().await?;
    Ok(())
}

// Metrics in charts and dashboards ----------------------------------------------------

/// What a metric reference names.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MetricKind {
    /// An uploaded metric, as scalar or as series.
    Uploaded,
    Derived,
}

impl MetricKind {
    pub fn rename<'a>(self, old: &'a str, new: &'a str) -> Rename<'a> {
        Rename {
            derived: self == MetricKind::Derived,
            old,
            new,
        }
    }
}

/// The current revision of every chart: the chart, its revision,
/// description and spec. Specs that do not parse are left out; saved ones
/// always do.
pub(crate) async fn current_specs<'e>(
    executor: impl sqlx::PgExecutor<'e>,
) -> ApiResult<Vec<(ChartRef, i32, String, Spec)>> {
    let rows: Vec<(i64, i32, String, String, Value)> = sqlx::query_as(
        "SELECT chart_id, revision, title, description, spec FROM current_chart_revision \
         ORDER BY chart_id",
    )
    .fetch_all(executor)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|(id, revision, title, description, spec)| {
            let spec = Spec::from_json(&spec).ok()?;
            Some((ChartRef { id, title }, revision, description, spec))
        })
        .collect())
}

/// Which charts or dashboards (`R`) use which metrics and derived metrics.
#[derive(Debug)]
pub struct Users<R> {
    /// Uploaded metric → what uses it, by id.
    pub metrics: HashMap<String, Vec<R>>,
    /// Derived metric → what uses it, by id.
    pub derived: HashMap<String, Vec<R>>,
}

impl<R> Default for Users<R> {
    fn default() -> Self {
        Self {
            metrics: HashMap::new(),
            derived: HashMap::new(),
        }
    }
}

impl<R: Clone> Users<R> {
    /// Records that `user` uses what `uses` names. Add users in id order.
    pub fn add(&mut self, user: &R, uses: &MetricUses) {
        for metric in uses.uploaded() {
            self.metrics.entry(metric).or_default().push(user.clone());
        }
        for derived in uses.derived() {
            self.derived
                .entry(derived.clone())
                .or_default()
                .push(user.clone());
        }
    }

    pub fn of(&self, kind: MetricKind, name: &str) -> Vec<R> {
        let map = match kind {
            MetricKind::Uploaded => &self.metrics,
            MetricKind::Derived => &self.derived,
        };
        map.get(name).cloned().unwrap_or_default()
    }
}

/// The specs of [`current_specs`] by chart id.
pub(crate) fn spec_map(specs: Vec<(ChartRef, i32, String, Spec)>) -> HashMap<i64, Spec> {
    specs
        .into_iter()
        .map(|(chart, _, _, spec)| (chart.id, spec))
        .collect()
}

/// For every metric and derived metric that charts or dashboards use:
/// those charts and those dashboards.
pub async fn users(conn: &mut PgConnection) -> ApiResult<(Users<ChartRef>, Users<DashboardRef>)> {
    let specs = current_specs(&mut *conn).await?;
    let mut charts = Users::default();
    for (chart, _, _, spec) in &specs {
        charts.add(chart, &spec.metric_uses());
    }
    let dashboards = dashboards::users(conn, &spec_map(specs)).await?;
    Ok((charts, dashboards))
}

/// Fails with 409 (`metric_in_use`, `derived_metric_in_use`) if charts or
/// dashboards use the metric. Takes the locks of [`lock_for_metrics`] and
/// [`dashboards::lock_for_metrics`], which keep that so until the commit;
/// the caller holds the lock on `derived_metric` already.
pub async fn check_unused(conn: &mut PgConnection, kind: MetricKind, name: &str) -> ApiResult<()> {
    lock_for_metrics(conn).await?;
    dashboards::lock_for_metrics(conn).await?;
    let (charts, dashboards) = users(conn).await?;
    let (charts, dashboards) = (charts.of(kind, name), dashboards.of(kind, name));
    if charts.is_empty() && dashboards.is_empty() {
        return Ok(());
    }
    let mut users = Vec::new();
    let list = |refs: Vec<(i64, String)>| {
        refs.into_iter()
            .map(|(id, title)| format!("{title} ({id})"))
            .collect::<Vec<_>>()
            .join(", ")
    };
    if !charts.is_empty() {
        let refs = charts.into_iter().map(|c| (c.id, c.title)).collect();
        users.push(format!("the charts {}", list(refs)));
    }
    if !dashboards.is_empty() {
        let refs = dashboards.into_iter().map(|d| (d.id, d.title)).collect();
        users.push(format!("the dashboards {}", list(refs)));
    }
    let (code, what) = match kind {
        MetricKind::Uploaded => ("metric_in_use", "metric"),
        MetricKind::Derived => ("derived_metric_in_use", "derived metric"),
    };
    Err(ApiError::new(
        StatusCode::CONFLICT,
        code,
        format!(
            "{what} {name} is used by {}; change or delete those first",
            users.join(" and ")
        ),
    ))
}

/// What a rename saved a new revision of.
#[derive(Debug, Default)]
pub struct Rewritten {
    pub charts: Vec<ChartRef>,
    pub dashboards: Vec<DashboardRef>,
}

/// Renames a metric or derived metric in the charts and dashboards that
/// use it: a new revision of each, with the new name. Charts first, since
/// what a placement value is depends on the type of the chart's variable.
/// Takes the locks of [`check_unused`]; the caller holds the lock on
/// `derived_metric` already.
pub async fn rename_in_saved(
    conn: &mut PgConnection,
    kind: MetricKind,
    old: &str,
    new: &str,
) -> ApiResult<Rewritten> {
    let rename = kind.rename(old, new);
    let charts = rename_in_charts(conn, &rename).await?;
    let dashboards = dashboards::rename_in_dashboards(conn, &rename).await?;
    Ok(Rewritten { charts, dashboards })
}

/// Renames in the charts: a new revision of each that uses the old name.
async fn rename_in_charts(
    conn: &mut PgConnection,
    rename: &Rename<'_>,
) -> ApiResult<Vec<ChartRef>> {
    lock_for_metrics(conn).await?;
    let mut rewritten = Vec::new();
    for (chart, revision, description, mut spec) in current_specs(&mut *conn).await? {
        let changed = spec.rename(rename).map_err(|e| {
            ApiError::invalid(format!(
                "chart {} ({}): {e}; shorten it or choose a shorter name",
                chart.title, chart.id
            ))
        })?;
        if !changed {
            continue;
        }
        let spec = serde_json::to_value(&spec).map_err(|e| ApiError::Internal(e.into()))?;
        save_revision(
            conn,
            Some(chart.id),
            Some(revision),
            &chart.title,
            &description,
            &spec,
        )
        .await?;
        rewritten.push(chart);
    }
    Ok(rewritten)
}

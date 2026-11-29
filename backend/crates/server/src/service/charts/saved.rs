//! Saved charts (FR-26, ADR 0022, "Storage and history", "Interfaces").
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
//! Which metrics and derived metrics a chart uses is read from the
//! expressions of its current revision ([`users`]). Renaming one saves a
//! new revision of each chart that uses it ([`rename_in_charts`]); one that
//! a chart uses cannot be deleted.
//!
//! Locks: saves and deletes of charts take `ROW EXCLUSIVE` on
//! `chart_revision` before anything else ([`lock_for_save`]); renames and
//! deletes of metrics take `SHARE ROW EXCLUSIVE` on it
//! ([`lock_for_metrics`]), after the lock on `derived_metric`. So what uses
//! a metric cannot change while it is renamed or deleted, and the two
//! always lock in the same order.

use std::collections::HashMap;

use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::{PgConnection, PgPool};
use track_record_core::chart::{Graph, Problem, Spec};
use utoipa::ToSchema;

use super::model::{ChartProblem, RunChart, ValidateChart};
use super::run::{self, RunOutput};
use super::source::Limits;
use super::validate;
use crate::error::{ApiError, ApiResult};
use crate::service::dashboards::DashboardRef;
use crate::service::table::ExportFormat;

/// The names of the built-in charts. They ship with
/// [#36](https://github.com/sraesch/track-record/issues/36); until then a
/// dashboard cannot place one.
pub const BUILTIN_CHARTS: &[&str] = &[];

/// A saved chart named by another object.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, ToSchema)]
pub struct ChartRef {
    pub id: i64,
    /// Title of the current revision.
    pub title: String,
}

/// A saved chart in a list: its current revision without the spec.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ChartSummary {
    pub id: i64,
    /// Number of the current revision; a change names it as `based_on`.
    pub revision: i32,
    pub title: String,
    pub description: String,
    pub created_at: DateTime<Utc>,
    /// When the current revision was saved.
    pub updated_at: DateTime<Utc>,
}

/// A saved chart: its current revision, whether it can run, and the
/// dashboards that place it.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct Chart {
    #[serde(flatten)]
    pub summary: ChartSummary,
    /// The spec (format 1, ADR 0022).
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
#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CreateChart {
    pub title: String,
    #[serde(default)]
    pub description: String,
    /// The spec (format 1, ADR 0022). It must be well-formed; other
    /// problems are reported and do not block the save.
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
    /// The spec (format 1, ADR 0022). It must be well-formed; other
    /// problems are reported and do not block the save.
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
#[derive(Debug, Clone, Default, Deserialize, ToSchema, schemars::JsonSchema)]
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
        id,
        revision,
        title,
        description,
        created_at,
        updated_at,
    }
}

/// All saved charts, sorted by title.
pub async fn list(pool: &PgPool) -> ApiResult<Vec<ChartSummary>> {
    let rows: Vec<SummaryRow> = sqlx::query_as(
        "SELECT c.id, r.revision, r.title, r.description, c.created_at, r.created_at \
         FROM chart c JOIN current_chart_revision r ON r.chart_id = c.id \
         ORDER BY lower(r.title), c.id",
    )
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(summary).collect())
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
async fn get_with(conn: &mut PgConnection, id: i64) -> ApiResult<Chart> {
    let (summary, spec) = current(conn, id).await?;
    let dashboards: Vec<(i64, String)> = sqlx::query_as(
        "SELECT d.dashboard_id, d.title FROM dashboard_chart u \
         JOIN current_dashboard_revision d ON d.dashboard_id = u.dashboard_id \
         WHERE u.chart_id = $1 ORDER BY lower(d.title), d.dashboard_id",
    )
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;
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

pub async fn get(pool: &PgPool, id: i64) -> ApiResult<Chart> {
    get_with(&mut *pool.acquire().await?, id).await
}

/// The revisions of a chart, newest first.
pub async fn revisions(pool: &PgPool, id: i64) -> ApiResult<Vec<ChartRevision>> {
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

/// Runs the current revision of a chart.
pub async fn run(
    pool: &PgPool,
    limits: Limits,
    id: i64,
    req: RunSavedChart,
) -> ApiResult<RunOutput> {
    let (_, spec) = current(&mut *pool.acquire().await?, id).await?;
    run::run(pool, limits, req.with_spec(spec)).await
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

/// Checks that a spec can be saved (ADR 0022, "Spec").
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
    let chart = get_with(&mut tx, id).await?;
    tx.commit().await?;
    Ok(chart)
}

pub async fn create(pool: &PgPool, req: &CreateChart) -> ApiResult<Chart> {
    save(pool, None, None, &req.title, &req.description, &req.spec).await
}

pub async fn update(pool: &PgPool, id: i64, req: &UpdateChart) -> ApiResult<Chart> {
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
pub async fn restore(pool: &PgPool, id: i64, req: &RestoreRevision) -> ApiResult<Chart> {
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
pub async fn delete(pool: &PgPool, id: i64) -> ApiResult<()> {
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

// Metrics in charts -----------------------------------------------------------------

/// What a metric reference names.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MetricKind {
    /// An uploaded metric, as scalar or as series.
    Uploaded,
    Derived,
}

/// The current revision of every chart: the chart, its revision,
/// description and spec. Specs that do not parse are left out; saved ones
/// always do.
async fn current_specs<'e>(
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

/// Which charts use which metrics and derived metrics.
#[derive(Debug, Default)]
pub struct ChartUsers {
    /// Uploaded metric → the charts that use it, by id.
    pub metrics: HashMap<String, Vec<ChartRef>>,
    /// Derived metric → the charts that use it, by id.
    pub derived: HashMap<String, Vec<ChartRef>>,
}

impl ChartUsers {
    pub fn of(&self, kind: MetricKind, name: &str) -> Vec<ChartRef> {
        let map = match kind {
            MetricKind::Uploaded => &self.metrics,
            MetricKind::Derived => &self.derived,
        };
        map.get(name).cloned().unwrap_or_default()
    }
}

/// For every metric and derived metric that charts use: those charts.
pub async fn users<'e>(executor: impl sqlx::PgExecutor<'e>) -> ApiResult<ChartUsers> {
    let mut out = ChartUsers::default();
    for (chart, _, _, spec) in current_specs(executor).await? {
        let refs = spec.metric_references();
        for metric in refs.metrics.into_iter().chain(refs.series) {
            let users = out.metrics.entry(metric).or_default();
            if users.last() != Some(&chart) {
                users.push(chart.clone());
            }
        }
        for derived in refs.derived {
            out.derived.entry(derived).or_default().push(chart.clone());
        }
    }
    Ok(out)
}

/// A 409 for a metric or derived metric that charts use.
pub fn in_use(kind: MetricKind, name: &str, charts: &[ChartRef]) -> ApiError {
    let list = charts
        .iter()
        .map(|c| format!("{} ({})", c.title, c.id))
        .collect::<Vec<_>>()
        .join(", ");
    let (code, what) = match kind {
        MetricKind::Uploaded => ("metric_in_use", "metric"),
        MetricKind::Derived => ("derived_metric_in_use", "derived metric"),
    };
    ApiError::new(
        StatusCode::CONFLICT,
        code,
        format!("{what} {name} is used by the charts {list}; change or delete those first"),
    )
}

/// Renames a metric or derived metric in the charts that use it: a new
/// revision of each, with the expressions rewritten. Returns those charts.
/// Takes [`lock_for_metrics`]; the caller holds the lock on
/// `derived_metric` already.
pub async fn rename_in_charts(
    conn: &mut PgConnection,
    kind: MetricKind,
    old: &str,
    new: &str,
) -> ApiResult<Vec<ChartRef>> {
    lock_for_metrics(conn).await?;
    let mut rewritten = Vec::new();
    for (chart, revision, description, mut spec) in current_specs(&mut *conn).await? {
        let changed = match kind {
            MetricKind::Uploaded => spec.rename_metric(old, new),
            MetricKind::Derived => spec.rename_derived(old, new),
        }
        .map_err(|e| {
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

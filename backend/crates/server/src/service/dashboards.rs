//! Saved dashboards (FR-26, FR-27, docs/rest/chart-spec.md, "Variables",
//! "Storage and history").
//!
//! A dashboard arranges charts and passes its variables to them. Like a
//! chart it has revisions: every save adds one and names the revision it
//! is based on (409, `dashboard_changed` on an old one), and restoring
//! saves an old one as a new revision. Writes go through
//! `save_dashboard()` and `delete_dashboard()`.
//!
//! A **placement** puts a chart on the dashboard: the chart (`{"id": 12}`
//! or `{"builtin": "trends"}`), its place on the grid, and values for its
//! variables, each a literal or `{"var": "<dashboard variable>"}`. A chart
//! variable that the placement leaves out gets the dashboard variable of
//! the same name, else its default.
//!
//! A save rejects what is wrong in the dashboard itself: names and
//! defaults of its variables, the layout, charts that do not exist. How
//! the placements fit their charts is reported as problems and does not
//! block a save, since a chart can change after the dashboard is saved.
//!
//! A dashboard uses the metrics that the defaults of its variables and the
//! literal values of its placements name, as a chart's do
//! (`chart::expressions`): what a placement value is follows from the type
//! of the chart's variable. Renaming a metric saves a new revision of each
//! dashboard that uses it ([`rename_in_dashboards`]); one that a dashboard
//! uses cannot be deleted.
//!
//! Locks, in this order: a save takes key share locks on the placed charts
//! in id order, then `ROW EXCLUSIVE` on `dashboard_revision`
//! ([`lock_for_save`]), then the dashboard row in `save_dashboard()`. A
//! delete takes `ROW EXCLUSIVE` on `dashboard_revision` first. Renames and
//! deletes of metrics take `SHARE ROW EXCLUSIVE` on it
//! ([`lock_for_metrics`]) after the locks on `derived_metric`,
//! `chart_revision` and the charts they rewrite. A save holds its chart
//! locks before it waits for the table, so it never waits for a rename
//! while holding something the rename needs.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::{PgConnection, PgPool};
use track_record_core::chart::expressions::{MetricUses, Rename};
use track_record_core::chart::variables::{as_var, fits, valid_name};
use track_record_core::chart::{Spec, VarType, Variable};
use utoipa::ToSchema;

use crate::error::{ApiError, ApiResult};
use crate::service::charts::saved::{self, ChartRef, Users, check_title};
use track_record_core::chart::builtin;

/// A dashboard named by another object.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, ToSchema)]
pub struct DashboardRef {
    pub id: i64,
    /// Title of the current revision.
    pub title: String,
}

/// The type of a variable (docs/rest/chart-spec.md, "Variables").
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema, schemars::JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum VariableType {
    Text,
    Number,
    Boolean,
    /// A time in RFC 3339.
    Time,
    /// A metric expression.
    Metric,
    /// A run filter: an object with the fields of a source's filter.
    RunFilter,
    /// The name of an attribute or a column.
    Attribute,
}

impl From<VariableType> for VarType {
    fn from(t: VariableType) -> Self {
        match t {
            VariableType::Text => VarType::Text,
            VariableType::Number => VarType::Number,
            VariableType::Boolean => VarType::Boolean,
            VariableType::Time => VarType::Time,
            VariableType::Metric => VarType::Metric,
            VariableType::RunFilter => VarType::RunFilter,
            VariableType::Attribute => VarType::Attribute,
        }
    }
}

/// A variable of a dashboard, declared as a chart declares one.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DashboardVariable {
    /// Letters, digits, `_` and `-`, as in the URL (`?v.<name>=`).
    pub name: String,
    #[serde(rename = "type")]
    pub ty: VariableType,
    /// A list of values of the type.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub list: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default: Option<Value>,
}

impl DashboardVariable {
    fn core(&self) -> Variable {
        Variable {
            name: self.name.clone(),
            ty: self.ty.into(),
            list: self.list,
            default: self.default.clone(),
            optional: false,
        }
    }
}

/// The chart of a placement: a saved chart by id, or a built-in chart by
/// name.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum PlacedChart {
    Id(i64),
    Builtin(String),
}

/// Position and size on the grid of the dashboard page, in grid cells.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema, schemars::JsonSchema,
)]
#[serde(deny_unknown_fields)]
pub struct Layout {
    pub x: u32,
    pub y: u32,
    /// At least 1.
    pub w: u32,
    /// At least 1.
    pub h: u32,
}

/// A chart on a dashboard. The same chart can be placed more than once.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Placement {
    pub chart: PlacedChart,
    pub layout: Layout,
    /// Values for variables of the chart, by name: a literal, or
    /// `{"var": "<name>"}` for a variable of the dashboard. A chart variable
    /// left out gets the dashboard variable of the same name, else its
    /// default.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    #[schema(value_type = HashMap<String, serde_json::Value>)]
    pub variables: BTreeMap<String, Value>,
}

/// Something about a placement that keeps a chart from getting the values
/// it needs. It does not block a save.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, ToSchema)]
pub struct DashboardProblem {
    /// Path of the setting, e.g. `placements[0].variables.branch`.
    pub setting: String,
    pub message: String,
}

/// A dashboard in a list: its current revision without the content.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct DashboardSummary {
    pub id: i64,
    /// Number of the current revision; a change names it as `based_on`.
    pub revision: i32,
    pub title: String,
    pub description: String,
    pub created_at: DateTime<Utc>,
    /// When the current revision was saved.
    pub updated_at: DateTime<Utc>,
}

/// A dashboard: its current revision, the saved charts it places and the
/// problems of its placements.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct Dashboard {
    #[serde(flatten)]
    pub summary: DashboardSummary,
    pub variables: Vec<DashboardVariable>,
    pub placements: Vec<Placement>,
    /// The saved charts the placements name, by id.
    pub charts: Vec<ChartRef>,
    pub problems: Vec<DashboardProblem>,
}

/// One revision of a dashboard. Revisions never change.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct DashboardRevision {
    pub revision: i32,
    pub title: String,
    pub description: String,
    pub variables: Vec<DashboardVariable>,
    pub placements: Vec<Placement>,
    pub created_at: DateTime<Utc>,
}

/// Creates a dashboard.
#[derive(Debug, Clone, Deserialize, ToSchema, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CreateDashboard {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub variables: Vec<DashboardVariable>,
    #[serde(default)]
    pub placements: Vec<Placement>,
}

/// Saves a new revision of a dashboard.
#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdateDashboard {
    /// The revision the change started from. If it is no longer the
    /// latest, the save is rejected (409, `dashboard_changed`).
    pub based_on: i32,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub variables: Vec<DashboardVariable>,
    #[serde(default)]
    pub placements: Vec<Placement>,
}

fn not_found(id: i64) -> ApiError {
    ApiError::not_found(format!("dashboard {id} not found"))
}

/// Database errors of dashboard saves; a stale save is `dashboard_changed`.
fn db_error(err: sqlx::Error) -> ApiError {
    match ApiError::from(err) {
        ApiError::Problem {
            status,
            code: "chart_changed",
            detail,
        } => ApiError::Problem {
            status,
            code: "dashboard_changed",
            detail,
        },
        other => other,
    }
}

fn json_column<T: serde::de::DeserializeOwned>(value: Value, what: &str) -> ApiResult<T> {
    serde_json::from_value(value)
        .map_err(|e| ApiError::Internal(anyhow::anyhow!("stored {what} do not parse: {e}")))
}

// Reading -------------------------------------------------------------------------

type SummaryRow = (i64, i32, String, String, DateTime<Utc>, DateTime<Utc>);

fn summary(
    (id, revision, title, description, created_at, updated_at): SummaryRow,
) -> DashboardSummary {
    DashboardSummary {
        id,
        revision,
        title,
        description,
        created_at,
        updated_at,
    }
}

/// All dashboards, sorted by title.
pub async fn list(pool: &PgPool) -> ApiResult<Vec<DashboardSummary>> {
    let rows: Vec<SummaryRow> = sqlx::query_as(
        "SELECT d.id, r.revision, r.title, r.description, d.created_at, r.created_at \
         FROM dashboard d JOIN current_dashboard_revision r ON r.dashboard_id = d.id \
         ORDER BY lower(r.title), d.id",
    )
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(summary).collect())
}

type DashboardRow = (
    i64,
    i32,
    String,
    String,
    DateTime<Utc>,
    DateTime<Utc>,
    Value,
    Value,
);

async fn get_with(conn: &mut PgConnection, id: i64) -> ApiResult<Dashboard> {
    let row: Option<DashboardRow> = sqlx::query_as(
        "SELECT d.id, r.revision, r.title, r.description, d.created_at, r.created_at, \
                r.variables, r.placements \
         FROM dashboard d JOIN current_dashboard_revision r ON r.dashboard_id = d.id \
         WHERE d.id = $1",
    )
    .bind(id)
    .fetch_optional(&mut *conn)
    .await?;
    let (id, revision, title, description, created_at, updated_at, variables, placements) =
        row.ok_or_else(|| not_found(id))?;
    let variables: Vec<DashboardVariable> = json_column(variables, "variables")?;
    let placements: Vec<Placement> = json_column(placements, "placements")?;
    let specs = placed_specs(conn, &placements).await?;
    let problems = problems(&variables, &placements, &specs);
    let mut charts: Vec<ChartRef> = specs.into_values().map(|(chart, _)| chart).collect();
    charts.sort_by_key(|c| c.id);
    Ok(Dashboard {
        summary: summary((id, revision, title, description, created_at, updated_at)),
        variables,
        placements,
        charts,
        problems,
    })
}

pub async fn get(pool: &PgPool, id: i64) -> ApiResult<Dashboard> {
    get_with(&mut *pool.acquire().await?, id).await
}

/// The revisions of a dashboard, newest first.
pub async fn revisions(pool: &PgPool, id: i64) -> ApiResult<Vec<DashboardRevision>> {
    let rows: Vec<(i32, String, String, Value, Value, DateTime<Utc>)> = sqlx::query_as(
        "SELECT revision, title, description, variables, placements, created_at \
         FROM dashboard_revision WHERE dashboard_id = $1 ORDER BY revision DESC",
    )
    .bind(id)
    .fetch_all(pool)
    .await?;
    if rows.is_empty() {
        return Err(not_found(id));
    }
    rows.into_iter()
        .map(
            |(revision, title, description, variables, placements, created_at)| {
                Ok(DashboardRevision {
                    revision,
                    title,
                    description,
                    variables: json_column(variables, "variables")?,
                    placements: json_column(placements, "placements")?,
                    created_at,
                })
            },
        )
        .collect()
}

/// The saved charts the placements name, by id, ascending, each once.
fn placed_ids(placements: &[Placement]) -> Vec<i64> {
    placements
        .iter()
        .filter_map(|p| match p.chart {
            PlacedChart::Id(id) => Some(id),
            PlacedChart::Builtin(_) => None,
        })
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
}

/// The current revision of each saved chart that the placements name.
async fn placed_specs(
    conn: &mut PgConnection,
    placements: &[Placement],
) -> ApiResult<HashMap<i64, (ChartRef, Option<Spec>)>> {
    let ids = placed_ids(placements);
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let rows: Vec<(i64, String, Value)> = sqlx::query_as(
        "SELECT chart_id, title, spec FROM current_chart_revision WHERE chart_id = ANY($1)",
    )
    .bind(&ids)
    .fetch_all(&mut *conn)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, title, spec)| (id, (ChartRef { id, title }, Spec::from_json(&spec).ok())))
        .collect())
}

// Checks --------------------------------------------------------------------------

/// What a save rejects: the title, the names and defaults of the
/// variables, the layout and unknown built-in charts. Saved charts that do
/// not exist are rejected by `save_dashboard()`.
fn check(title: &str, variables: &[DashboardVariable], placements: &[Placement]) -> ApiResult<()> {
    check_title(title, "dashboard")?;
    let mut names = BTreeSet::new();
    for (i, v) in variables.iter().enumerate() {
        if !valid_name(&v.name) {
            return Err(ApiError::invalid(format!(
                "variables[{i}].name: {:?} is not a variable name: use letters, digits, _ and -",
                v.name
            )));
        }
        if !names.insert(v.name.as_str()) {
            return Err(ApiError::invalid(format!(
                "variables[{i}].name: there is another variable {:?}",
                v.name
            )));
        }
        if let Some(default) = &v.default
            && let Err(e) = fits(v.core().expect(), default)
        {
            return Err(ApiError::invalid(format!(
                "variables[{i}].default: the default of {:?} does not fit: {e}",
                v.name
            )));
        }
    }
    for (i, p) in placements.iter().enumerate() {
        if p.layout.w == 0 || p.layout.h == 0 {
            return Err(ApiError::invalid(format!(
                "placements[{i}].layout: width and height are at least 1"
            )));
        }
        if let PlacedChart::Builtin(name) = &p.chart
            && builtin::get(name).is_none()
        {
            return Err(ApiError::invalid(format!(
                "placements[{i}].chart: there is no built-in chart {name:?}; the built-in \
                 charts are {}",
                builtin::names().collect::<Vec<_>>().join(", ")
            )));
        }
    }
    Ok(())
}

/// How the placements fit the current revisions of their charts.
fn problems(
    variables: &[DashboardVariable],
    placements: &[Placement],
    specs: &HashMap<i64, (ChartRef, Option<Spec>)>,
) -> Vec<DashboardProblem> {
    let dashboard: HashMap<&str, Variable> = variables
        .iter()
        .map(|v| (v.name.as_str(), v.core()))
        .collect();
    let mut out = Vec::new();
    for (i, p) in placements.iter().enumerate() {
        let mut problem = |setting: String, message: String| {
            out.push(DashboardProblem { setting, message });
        };
        let spec = match &p.chart {
            PlacedChart::Id(id) => match specs.get(id) {
                None => {
                    problem(
                        format!("placements[{i}].chart"),
                        format!("chart {id} does not exist"),
                    );
                    continue;
                }
                Some((_, None)) => continue,
                Some((_, Some(spec))) => spec,
            },
            // A save checks the name.
            PlacedChart::Builtin(name) => match builtin::get(name) {
                Some(b) => b.spec(),
                None => continue,
            },
        };
        for (name, value) in &p.variables {
            let setting = format!("placements[{i}].variables.{name}");
            let Some(cv) = spec.variable(name) else {
                problem(setting, format!("the chart has no variable {name:?}"));
                continue;
            };
            match as_var(value) {
                Some(var) => match dashboard.get(var) {
                    None => problem(setting, format!("the dashboard has no variable {var:?}")),
                    Some(dv) if !cv.expect().accepts(dv.ty, dv.list) => problem(
                        setting,
                        format!(
                            "variable {var:?} is {}, but the chart's variable {name:?} takes {}",
                            dv.expect(),
                            cv.expect()
                        ),
                    ),
                    Some(_) => {}
                },
                None => {
                    if let Err(e) = fits(cv.expect(), value) {
                        problem(
                            setting,
                            format!("the value does not fit the chart's variable: {e}"),
                        );
                    }
                }
            }
        }
        for cv in spec
            .variables
            .iter()
            .filter(|cv| !p.variables.contains_key(&cv.name))
        {
            let setting = format!("placements[{i}].variables.{}", cv.name);
            match dashboard.get(cv.name.as_str()) {
                Some(dv) if !cv.expect().accepts(dv.ty, dv.list) => problem(
                    setting,
                    format!(
                        "the dashboard variable {:?} is {}, but the chart's variable takes {}",
                        cv.name,
                        dv.expect(),
                        cv.expect()
                    ),
                ),
                Some(_) => {}
                None if cv.default.is_none() && !cv.optional => problem(
                    setting,
                    format!(
                        "the chart's variable {:?} has no default; give it a value or add a \
                         dashboard variable of that name",
                        cv.name
                    ),
                ),
                None => {}
            }
        }
    }
    out
}

// Saving --------------------------------------------------------------------------

/// Takes the lock that saves and deletes of dashboards take, after the
/// locks on the placed charts.
async fn lock_for_save(conn: &mut PgConnection) -> ApiResult<()> {
    sqlx::query("LOCK TABLE dashboard_revision IN ROW EXCLUSIVE MODE")
        .execute(conn)
        .await?;
    Ok(())
}

/// Takes the lock that keeps dashboards from changing until the commit:
/// for renaming and deleting metrics and derived metrics.
pub async fn lock_for_metrics(conn: &mut PgConnection) -> ApiResult<()> {
    sqlx::query("LOCK TABLE dashboard_revision IN SHARE ROW EXCLUSIVE MODE")
        .execute(conn)
        .await?;
    Ok(())
}

/// Adds a revision with `save_dashboard()`; creates the dashboard without
/// `id`. Returns its id.
#[allow(clippy::too_many_arguments)]
async fn save_revision(
    conn: &mut PgConnection,
    id: Option<i64>,
    based_on: Option<i32>,
    title: &str,
    description: &str,
    variables: &[DashboardVariable],
    placements: &[Placement],
) -> ApiResult<i64> {
    // `save_dashboard()` takes key share locks on the placed charts in no
    // particular order, and a rename saves charts in id order. Taking them
    // in id order first keeps the two from deadlocking.
    sqlx::query("SELECT 1 FROM chart WHERE id = ANY($1) ORDER BY id FOR KEY SHARE")
        .bind(placed_ids(placements))
        .execute(&mut *conn)
        .await?;
    lock_for_save(conn).await?;
    let saved: Option<i64> =
        sqlx::query_scalar("SELECT dashboard_id FROM save_dashboard($1, $2, $3, $4, $5, $6)")
            .bind(id)
            .bind(based_on)
            .bind(title)
            .bind(description)
            .bind(to_json(&variables)?)
            .bind(to_json(&placements)?)
            .fetch_one(&mut *conn)
            .await
            .map_err(db_error)?;
    saved.ok_or_else(|| not_found(id.unwrap_or_default()))
}

async fn save(
    pool: &PgPool,
    id: Option<i64>,
    based_on: Option<i32>,
    title: &str,
    description: &str,
    variables: &[DashboardVariable],
    placements: &[Placement],
) -> ApiResult<Dashboard> {
    check(title, variables, placements)?;
    let mut tx = pool.begin().await?;
    let id = save_revision(
        &mut tx,
        id,
        based_on,
        title,
        description,
        variables,
        placements,
    )
    .await?;
    let dashboard = get_with(&mut tx, id).await?;
    tx.commit().await?;
    Ok(dashboard)
}

fn to_json<T: Serialize>(value: &T) -> ApiResult<Value> {
    serde_json::to_value(value).map_err(|e| ApiError::Internal(e.into()))
}

pub async fn create(pool: &PgPool, req: &CreateDashboard) -> ApiResult<Dashboard> {
    save(
        pool,
        None,
        None,
        &req.title,
        &req.description,
        &req.variables,
        &req.placements,
    )
    .await
}

pub async fn update(pool: &PgPool, id: i64, req: &UpdateDashboard) -> ApiResult<Dashboard> {
    save(
        pool,
        Some(id),
        Some(req.based_on),
        &req.title,
        &req.description,
        &req.variables,
        &req.placements,
    )
    .await
}

/// Saves the content of an old revision as a new revision. One that
/// places a chart deleted since is rejected (422, `reference_not_found`).
pub async fn restore(
    pool: &PgPool,
    id: i64,
    req: &crate::service::charts::saved::RestoreRevision,
) -> ApiResult<Dashboard> {
    let old: Option<(String, String, Value, Value)> = sqlx::query_as(
        "SELECT title, description, variables, placements FROM dashboard_revision \
         WHERE dashboard_id = $1 AND revision = $2",
    )
    .bind(id)
    .bind(req.revision)
    .fetch_optional(pool)
    .await?;
    let Some((title, description, variables, placements)) = old else {
        let exists: bool =
            sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM dashboard WHERE id = $1)")
                .bind(id)
                .fetch_one(pool)
                .await?;
        return Err(if exists {
            ApiError::not_found(format!("dashboard {id} has no revision {}", req.revision))
        } else {
            not_found(id)
        });
    };
    let variables: Vec<DashboardVariable> = json_column(variables, "variables")?;
    let placements: Vec<Placement> = json_column(placements, "placements")?;
    save(
        pool,
        Some(id),
        Some(req.based_on),
        &title,
        &description,
        &variables,
        &placements,
    )
    .await
}

/// Deletes a dashboard with its revisions. The charts it places stay.
pub async fn delete(pool: &PgPool, id: i64) -> ApiResult<()> {
    let mut tx = pool.begin().await?;
    // Before the dashboard row, which a rename locks after this table.
    lock_for_save(&mut tx).await?;
    let deleted: bool = sqlx::query_scalar("SELECT delete_dashboard($1)")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    if !deleted {
        return Err(not_found(id));
    }
    tx.commit().await?;
    Ok(())
}

// Metrics in dashboards ------------------------------------------------------------

/// The current revision of a dashboard, for renames.
struct Current {
    dashboard: DashboardRef,
    revision: i32,
    description: String,
    variables: Vec<DashboardVariable>,
    placements: Vec<Placement>,
}

/// The current revision of every dashboard, by id. One whose stored
/// content does not parse is left out, as charts whose spec does not
/// parse are: it names nothing that can be found.
async fn current(conn: &mut PgConnection) -> ApiResult<Vec<Current>> {
    let rows: Vec<(i64, i32, String, String, Value, Value)> = sqlx::query_as(
        "SELECT dashboard_id, revision, title, description, variables, placements \
         FROM current_dashboard_revision ORDER BY dashboard_id",
    )
    .fetch_all(&mut *conn)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(
            |(id, revision, title, description, variables, placements)| {
                Some(Current {
                    dashboard: DashboardRef { id, title },
                    revision,
                    description,
                    variables: serde_json::from_value(variables).ok()?,
                    placements: serde_json::from_value(placements).ok()?,
                })
            },
        )
        .collect())
}

/// The type of the variable `name` of the placed chart, saved or built-in,
/// for a literal value of a placement. A variable the chart does not have,
/// and a chart that does not exist, give none.
fn value_type(chart: &PlacedChart, name: &str, specs: &HashMap<i64, Spec>) -> Option<VarType> {
    let spec = match chart {
        PlacedChart::Id(id) => specs.get(id)?,
        PlacedChart::Builtin(b) => builtin::get(b)?.spec(),
    };
    spec.variable(name).map(|v| v.ty)
}

/// The types of the chart variables each dashboard variable feeds, by
/// `{"var"}` or by name, other than its own. A dashboard variable of type
/// `text` that feeds a `metric` variable still names a metric: the chart
/// runs with it, so it counts as a use and is renamed with the metric.
fn fed_types(d: &Current, specs: &HashMap<i64, Spec>) -> HashMap<String, Vec<VarType>> {
    let own: HashMap<&str, VarType> = d
        .variables
        .iter()
        .map(|v| (v.name.as_str(), v.ty.into()))
        .collect();
    let mut out: HashMap<String, Vec<VarType>> = HashMap::new();
    for p in &d.placements {
        let spec = match &p.chart {
            PlacedChart::Id(id) => specs.get(id),
            PlacedChart::Builtin(b) => builtin::get(b).map(|b| b.spec()),
        };
        let Some(spec) = spec else { continue };
        for c in &spec.variables {
            let fed = match p.variables.get(&c.name) {
                Some(value) => as_var(value),
                None => Some(c.name.as_str()),
            };
            let Some(fed) = fed else { continue };
            if let Some(&ty) = own.get(fed)
                && ty != c.ty
            {
                let types = out.entry(fed.to_owned()).or_default();
                if !types.contains(&c.ty) {
                    types.push(c.ty);
                }
            }
        }
    }
    out
}

/// What the defaults of the variables and the literal placement values
/// name.
fn uses(d: &Current, specs: &HashMap<i64, Spec>) -> MetricUses {
    let mut uses = MetricUses::default();
    let fed = fed_types(d, specs);
    for v in &d.variables {
        if let Some(default) = &v.default {
            uses.add_value(v.ty.into(), default);
            for &ty in fed.get(&v.name).into_iter().flatten() {
                uses.add_value(ty, default);
            }
        }
    }
    for p in &d.placements {
        for (name, value) in &p.variables {
            if as_var(value).is_none()
                && let Some(ty) = value_type(&p.chart, name, specs)
            {
                uses.add_value(ty, value);
            }
        }
    }
    uses
}

/// For every metric and derived metric that dashboards use: those
/// dashboards. `specs` are the current specs of the charts, by id.
pub async fn users(
    conn: &mut PgConnection,
    specs: &HashMap<i64, Spec>,
) -> ApiResult<Users<DashboardRef>> {
    let mut out = Users::default();
    for d in current(conn).await? {
        out.add(&d.dashboard, &uses(&d, specs));
    }
    Ok(out)
}

/// Renames in the dashboards: a new revision of each that uses the old
/// name. Takes [`lock_for_metrics`]; the caller has renamed in the charts
/// already, so their specs are read after that.
pub async fn rename_in_dashboards(
    conn: &mut PgConnection,
    rename: &Rename<'_>,
) -> ApiResult<Vec<DashboardRef>> {
    lock_for_metrics(conn).await?;
    let specs = saved::spec_map(saved::current_specs(&mut *conn).await?);
    let mut rewritten = Vec::new();
    for mut d in current(conn).await? {
        let fail = |e: String| {
            ApiError::invalid(format!(
                "dashboard {} ({}): {e}; shorten it or choose a shorter name",
                d.dashboard.title, d.dashboard.id
            ))
        };
        let mut changed = false;
        let fed = fed_types(&d, &specs);
        for v in &mut d.variables {
            if let Some(default) = &mut v.default {
                changed |= rename.value(v.ty.into(), default).map_err(fail)?;
                for &ty in fed.get(&v.name).into_iter().flatten() {
                    changed |= rename.value(ty, default).map_err(fail)?;
                }
            }
        }
        for p in &mut d.placements {
            for (name, value) in &mut p.variables {
                if as_var(value).is_none()
                    && let Some(ty) = value_type(&p.chart, name, &specs)
                {
                    changed |= rename.value(ty, value).map_err(fail)?;
                }
            }
        }
        if !changed {
            continue;
        }
        save_revision(
            conn,
            Some(d.dashboard.id),
            Some(d.revision),
            &d.dashboard.title,
            &d.description,
            &d.variables,
            &d.placements,
        )
        .await?;
        rewritten.push(d.dashboard);
    }
    Ok(rewritten)
}

//! Endpoints that exist only on the UI port (behind the auth proxy): run
//! invalidation and hard delete, token management, alias, metric and
//! derived metric editing, saving charts and dashboards (FR-26).
//! No API token can reach them (NFR-2).

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use uuid::Uuid;

use crate::AppState;
use crate::error::{ApiJson, ApiPath, ApiResult, Problem};
use crate::service::catalog::{self, Alias, SetAlias};
use crate::service::charts::saved::{
    self, Chart, ChartKey, ChartRevision, CreateChart, RestoreRevision, UpdateChart,
};
use crate::service::dashboards::{
    self, CreateDashboard, Dashboard, DashboardRevision, UpdateDashboard,
};
use crate::service::derived::{
    self, RenameDerivedMetric, RenamedDerivedMetric, SaveDerivedMetric, SavedDerivedMetric,
};
use crate::service::lifecycle::{self, DeleteRun, InvalidateRun};
use crate::service::metrics::{self, Metric, RenameMetric, RenamedMetric, SaveMetric};
use crate::service::tokens::{self, ApiToken, CreateToken, CreatedToken};

/// Mark a run invalid with a reason (FR-9).
#[utoipa::path(post, path = "/runs/{run_id}/invalidate", tag = "ui",
    params(("run_id" = Uuid, Path)),
    request_body = InvalidateRun,
    responses((status = 204),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 422, content_type = "application/problem+json", body = Problem)))]
pub async fn invalidate_run(
    State(state): State<AppState>,
    ApiPath(run_id): ApiPath<Uuid>,
    ApiJson(req): ApiJson<InvalidateRun>,
) -> ApiResult<StatusCode> {
    lifecycle::invalidate(&state.pool, run_id, &req).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Mark a run valid again (FR-9).
#[utoipa::path(post, path = "/runs/{run_id}/validate", tag = "ui",
    params(("run_id" = Uuid, Path)),
    responses((status = 204),
              (status = 404, content_type = "application/problem+json", body = Problem)))]
pub async fn validate_run(
    State(state): State<AppState>,
    ApiPath(run_id): ApiPath<Uuid>,
) -> ApiResult<StatusCode> {
    lifecycle::validate(&state.pool, run_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Hard-delete a run with all results and attachments (FR-10).
///
/// `confirm_run_id` must repeat the run id. Cannot be undone; deleted runs
/// can only be restored from backup.
#[utoipa::path(post, path = "/runs/{run_id}/delete", tag = "ui",
    params(("run_id" = Uuid, Path)),
    request_body = DeleteRun,
    responses((status = 204),
              (status = 400, description = "Confirmation does not match",
               content_type = "application/problem+json", body = Problem),
              (status = 404, content_type = "application/problem+json", body = Problem)))]
pub async fn delete_run(
    State(state): State<AppState>,
    ApiPath(run_id): ApiPath<Uuid>,
    ApiJson(req): ApiJson<DeleteRun>,
) -> ApiResult<StatusCode> {
    lifecycle::delete(&state, run_id, &req).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// API tokens (without secrets).
#[utoipa::path(get, path = "/tokens", tag = "ui", responses((status = 200, body = Vec<ApiToken>)))]
pub async fn list_tokens(State(state): State<AppState>) -> ApiResult<Json<Vec<ApiToken>>> {
    Ok(Json(tokens::list(&state.pool).await?))
}

/// Create an API token. The secret is in this response only.
#[utoipa::path(post, path = "/tokens", tag = "ui", request_body = CreateToken,
    responses((status = 201, body = CreatedToken),
              (status = 422, content_type = "application/problem+json", body = Problem)))]
pub async fn create_token(
    State(state): State<AppState>,
    ApiJson(req): ApiJson<CreateToken>,
) -> ApiResult<(StatusCode, Json<CreatedToken>)> {
    Ok((
        StatusCode::CREATED,
        Json(tokens::create(&state.pool, &req).await?),
    ))
}

/// Revoke an API token.
#[utoipa::path(post, path = "/tokens/{token_id}/revoke", tag = "ui",
    params(("token_id" = Uuid, Path)),
    responses((status = 200, body = ApiToken),
              (status = 404, content_type = "application/problem+json", body = Problem)))]
pub async fn revoke_token(
    State(state): State<AppState>,
    ApiPath(id): ApiPath<Uuid>,
) -> ApiResult<Json<ApiToken>> {
    Ok(Json(tokens::revoke(&state.pool, id).await?))
}

/// Set or remove (`target: null`) an alias (FR-14). Each change is a new
/// version.
#[utoipa::path(put, path = "/aliases", tag = "ui", request_body = SetAlias,
    responses((status = 200, description = "The alias; null if a missing alias was removed",
               body = Option<Alias>),
              (status = 422, content_type = "application/problem+json", body = Problem)))]
pub async fn set_alias(
    State(state): State<AppState>,
    ApiJson(req): ApiJson<SetAlias>,
) -> ApiResult<Json<Option<Alias>>> {
    Ok(Json(catalog::set_alias(&state.pool, &req).await?))
}

/// Create a derived metric or change its definition (FR-17). A derived
/// metric has no versions: the change applies to every chart and result,
/// historical runs included, and to the derived metrics built on it. The expression is
/// validated first (FR-17a), together with those metrics.
#[utoipa::path(put, path = "/derived-metrics/{name}", tag = "ui",
    params(("name" = String, Path)),
    request_body = SaveDerivedMetric,
    responses((status = 201, description = "Created", body = SavedDerivedMetric),
              (status = 200, description = "Changed, or saved again unchanged",
               body = SavedDerivedMetric),
              (status = 422, description = "Invalid expression, a cycle, or a change that \
                                            breaks a derived metric built on this one",
               content_type = "application/problem+json", body = Problem)))]
pub async fn save_derived_metric(
    State(state): State<AppState>,
    ApiPath(name): ApiPath<String>,
    ApiJson(req): ApiJson<SaveDerivedMetric>,
) -> ApiResult<(StatusCode, Json<SavedDerivedMetric>)> {
    let saved = derived::save(&state.pool, &name, &req).await?;
    let status = if saved.created {
        StatusCode::CREATED
    } else {
        StatusCode::OK
    };
    Ok((status, Json(saved)))
}

/// Rename a derived metric. The expressions of the derived metrics that use
/// it are changed to the new name (`rewritten`), and the charts and
/// dashboards that use it get a new revision with the new name
/// (`rewritten_charts`, `rewritten_dashboards`). Chart URLs and ad-hoc
/// expressions that use the old name stop working.
#[utoipa::path(post, path = "/derived-metrics/{name}/rename", tag = "ui",
    params(("name" = String, Path)),
    request_body = RenameDerivedMetric,
    responses((status = 200, body = RenamedDerivedMetric),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 409, description = "The new name is taken",
               content_type = "application/problem+json", body = Problem),
              (status = 422, description = "Invalid name, or an expression of a derived \
                                            metric, chart or dashboard would become too long",
               content_type = "application/problem+json", body = Problem)))]
pub async fn rename_derived_metric(
    State(state): State<AppState>,
    ApiPath(name): ApiPath<String>,
    ApiJson(req): ApiJson<RenameDerivedMetric>,
) -> ApiResult<Json<RenamedDerivedMetric>> {
    Ok(Json(derived::rename(&state.pool, &name, &req).await?))
}

/// Delete a derived metric. Not possible while other derived metrics,
/// charts or dashboards use it. Cannot be undone; uploaded results are not
/// affected.
#[utoipa::path(delete, path = "/derived-metrics/{name}", tag = "ui",
    params(("name" = String, Path)),
    responses((status = 204),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 409, description = "Derived metrics, charts or dashboards use it",
               content_type = "application/problem+json", body = Problem)))]
pub async fn delete_derived_metric(
    State(state): State<AppState>,
    ApiPath(name): ApiPath<String>,
) -> ApiResult<StatusCode> {
    derived::delete(&state.pool, &name).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Change the definition of an uploaded metric (FR-7). A metric has no
/// versions: the change applies to every result of the metric, historical
/// ones included. Stored values are not converted; with another unit they
/// are read in that unit. Uploads have to send the new unit and value type
/// from then on.
#[utoipa::path(put, path = "/metrics/{name}", tag = "ui",
    params(("name" = String, Path)),
    request_body = SaveMetric,
    responses((status = 200, description = "Changed, or saved again unchanged", body = Metric),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 422, description = "Invalid unit, or a unit that breaks a derived \
                                            metric that uses this metric",
               content_type = "application/problem+json", body = Problem)))]
pub async fn save_metric(
    State(state): State<AppState>,
    ApiPath(name): ApiPath<String>,
    ApiJson(req): ApiJson<SaveMetric>,
) -> ApiResult<Json<Metric>> {
    Ok(Json(metrics::save(&state.pool, &name, &req).await?))
}

/// Rename an uploaded metric. Its results stay with it, the expressions of
/// the derived metrics that use it are changed to the new name
/// (`rewritten`), and the charts and dashboards that use it get a new
/// revision with the new name (`rewritten_charts`, `rewritten_dashboards`).
/// Chart URLs and ad-hoc expressions that use the old name stop
/// working, and an upload under the old name creates a new metric.
#[utoipa::path(post, path = "/metrics/{name}/rename", tag = "ui",
    params(("name" = String, Path)),
    request_body = RenameMetric,
    responses((status = 200, body = RenamedMetric),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 409, description = "The new name is taken",
               content_type = "application/problem+json", body = Problem),
              (status = 422, description = "Invalid name, or an expression of a derived \
                                            metric, chart or dashboard would become too long",
               content_type = "application/problem+json", body = Problem)))]
pub async fn rename_metric(
    State(state): State<AppState>,
    ApiPath(name): ApiPath<String>,
    ApiJson(req): ApiJson<RenameMetric>,
) -> ApiResult<Json<RenamedMetric>> {
    Ok(Json(metrics::rename(&state.pool, &name, &req).await?))
}

/// Delete an uploaded metric. Only possible for a metric without results
/// that no derived metric, chart or dashboard uses. Cannot be undone.
#[utoipa::path(delete, path = "/metrics/{name}", tag = "ui",
    params(("name" = String, Path)),
    responses((status = 204),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 409, description = "The metric has results, or derived metrics, charts \
                                            or dashboards use it",
               content_type = "application/problem+json", body = Problem)))]
pub async fn delete_metric(
    State(state): State<AppState>,
    ApiPath(name): ApiPath<String>,
) -> ApiResult<StatusCode> {
    metrics::delete(&state.pool, &name).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Save a new chart (FR-26). The spec must be well-formed; other problems
/// are reported in the answer (`valid`, `problems`) and do not block the
/// save.
#[utoipa::path(post, path = "/charts", tag = "ui",
    request_body = CreateChart,
    responses((status = 201, body = Chart),
              (status = 422, description = "No title, or a spec that is not well-formed \
                                            (`malformed_chart`)",
               content_type = "application/problem+json", body = Problem)))]
pub async fn create_chart(
    State(state): State<AppState>,
    ApiJson(req): ApiJson<CreateChart>,
) -> ApiResult<(StatusCode, Json<Chart>)> {
    Ok((
        StatusCode::CREATED,
        Json(saved::create(&state.pool, &req).await?),
    ))
}

/// Save a new revision of a chart. `based_on` names the revision the change
/// started from; a save on one that is no longer the latest is rejected.
#[utoipa::path(put, path = "/charts/{chart_id}", tag = "ui",
    params(("chart_id" = String, Path,
        description = "The id of a saved chart, or the name of a built-in one: `trends`, `compare`, `series`")),
    request_body = UpdateChart,
    responses((status = 200, body = Chart),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 409, description = "The chart was changed since `based_on` \
                                            (`chart_changed`), or it is a built-in chart \
                                            (`builtin_chart`)",
               content_type = "application/problem+json", body = Problem),
              (status = 422, description = "No title, or a spec that is not well-formed",
               content_type = "application/problem+json", body = Problem)))]
pub async fn update_chart(
    State(state): State<AppState>,
    ApiPath(key): ApiPath<String>,
    ApiJson(req): ApiJson<UpdateChart>,
) -> ApiResult<Json<Chart>> {
    let key = ChartKey::parse(&key)?;
    Ok(Json(saved::update(&state.pool, &key, &req).await?))
}

/// Delete a chart with all its revisions. Not possible while the current
/// revision of a dashboard places it. Cannot be undone; results are not
/// affected.
#[utoipa::path(delete, path = "/charts/{chart_id}", tag = "ui",
    params(("chart_id" = String, Path,
        description = "The id of a saved chart, or the name of a built-in one: `trends`, `compare`, `series`")),
    responses((status = 204),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 409, description = "A dashboard places the chart (`chart_in_use`), \
                                            or it is a built-in chart (`builtin_chart`)",
               content_type = "application/problem+json", body = Problem)))]
pub async fn delete_chart(
    State(state): State<AppState>,
    ApiPath(key): ApiPath<String>,
) -> ApiResult<StatusCode> {
    let key = ChartKey::parse(&key)?;
    saved::delete(&state.pool, &key).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// The revisions of a chart, newest first.
#[utoipa::path(get, path = "/charts/{chart_id}/revisions", tag = "ui",
    params(("chart_id" = String, Path,
        description = "The id of a saved chart, or the name of a built-in one: `trends`, `compare`, `series`")),
    responses((status = 200, body = Vec<ChartRevision>),
              (status = 404, description = "No such chart; built-in charts have no revisions",
               content_type = "application/problem+json", body = Problem)))]
pub async fn chart_revisions(
    State(state): State<AppState>,
    ApiPath(key): ApiPath<String>,
) -> ApiResult<Json<Vec<ChartRevision>>> {
    let key = ChartKey::parse(&key)?;
    Ok(Json(saved::revisions(&state.pool, &key).await?))
}

/// Restore an old revision of a chart: its content is saved as a new
/// revision, so the history only grows.
#[utoipa::path(post, path = "/charts/{chart_id}/restore", tag = "ui",
    params(("chart_id" = String, Path,
        description = "The id of a saved chart, or the name of a built-in one: `trends`, `compare`, `series`")),
    request_body = RestoreRevision,
    responses((status = 200, body = Chart),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 409, description = "The chart was changed since `based_on` \
                                            (`chart_changed`), or it is a built-in chart \
                                            (`builtin_chart`)",
               content_type = "application/problem+json", body = Problem)))]
pub async fn restore_chart(
    State(state): State<AppState>,
    ApiPath(key): ApiPath<String>,
    ApiJson(req): ApiJson<RestoreRevision>,
) -> ApiResult<Json<Chart>> {
    let key = ChartKey::parse(&key)?;
    Ok(Json(saved::restore(&state.pool, &key, &req).await?))
}

/// Save a new dashboard (FR-27). How its placements fit their charts is
/// reported in the answer (`problems`) and does not block the save.
#[utoipa::path(post, path = "/dashboards", tag = "ui",
    request_body = CreateDashboard,
    responses((status = 201, body = Dashboard),
              (status = 422, description = "No title, invalid variables or layout, an unknown \
                                            built-in chart, or a saved chart that does not \
                                            exist (`reference_not_found`)",
               content_type = "application/problem+json", body = Problem)))]
pub async fn create_dashboard(
    State(state): State<AppState>,
    ApiJson(req): ApiJson<CreateDashboard>,
) -> ApiResult<(StatusCode, Json<Dashboard>)> {
    Ok((
        StatusCode::CREATED,
        Json(dashboards::create(&state.pool, &req).await?),
    ))
}

/// Save a new revision of a dashboard. `based_on` names the revision the
/// change started from; a save on one that is no longer the latest is
/// rejected.
#[utoipa::path(put, path = "/dashboards/{dashboard_id}", tag = "ui",
    params(("dashboard_id" = i64, Path)),
    request_body = UpdateDashboard,
    responses((status = 200, body = Dashboard),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 409, description = "The dashboard was changed since `based_on` \
                                            (`dashboard_changed`)",
               content_type = "application/problem+json", body = Problem),
              (status = 422, content_type = "application/problem+json", body = Problem)))]
pub async fn update_dashboard(
    State(state): State<AppState>,
    ApiPath(id): ApiPath<i64>,
    ApiJson(req): ApiJson<UpdateDashboard>,
) -> ApiResult<Json<Dashboard>> {
    Ok(Json(dashboards::update(&state.pool, id, &req).await?))
}

/// Delete a dashboard with all its revisions. The charts it places stay.
/// Cannot be undone.
#[utoipa::path(delete, path = "/dashboards/{dashboard_id}", tag = "ui",
    params(("dashboard_id" = i64, Path)),
    responses((status = 204),
              (status = 404, content_type = "application/problem+json", body = Problem)))]
pub async fn delete_dashboard(
    State(state): State<AppState>,
    ApiPath(id): ApiPath<i64>,
) -> ApiResult<StatusCode> {
    dashboards::delete(&state.pool, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// The revisions of a dashboard, newest first.
#[utoipa::path(get, path = "/dashboards/{dashboard_id}/revisions", tag = "ui",
    params(("dashboard_id" = i64, Path)),
    responses((status = 200, body = Vec<DashboardRevision>),
              (status = 404, content_type = "application/problem+json", body = Problem)))]
pub async fn dashboard_revisions(
    State(state): State<AppState>,
    ApiPath(id): ApiPath<i64>,
) -> ApiResult<Json<Vec<DashboardRevision>>> {
    Ok(Json(dashboards::revisions(&state.pool, id).await?))
}

/// Restore an old revision of a dashboard: its content is saved as a new
/// revision. One that places a chart deleted since is rejected.
#[utoipa::path(post, path = "/dashboards/{dashboard_id}/restore", tag = "ui",
    params(("dashboard_id" = i64, Path)),
    request_body = RestoreRevision,
    responses((status = 200, body = Dashboard),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 409, description = "The dashboard was changed since `based_on` \
                                            (`dashboard_changed`)",
               content_type = "application/problem+json", body = Problem),
              (status = 422, description = "The revision places a chart that was deleted \
                                            (`reference_not_found`)",
               content_type = "application/problem+json", body = Problem)))]
pub async fn restore_dashboard(
    State(state): State<AppState>,
    ApiPath(id): ApiPath<i64>,
    ApiJson(req): ApiJson<RestoreRevision>,
) -> ApiResult<Json<Dashboard>> {
    Ok(Json(dashboards::restore(&state.pool, id, &req).await?))
}

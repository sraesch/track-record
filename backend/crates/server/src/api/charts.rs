//! Chart endpoints (FR-20, FR-22 to FR-27, ADR 0022): run and check a spec,
//! list, read and run saved charts, list and read dashboards. Machine port
//! with any token scope, and the UI port. Saving is in `api::ui`.

use axum::Json;
use axum::extract::State;
use axum::response::Response;

use super::stream::{file, ndjson};
use crate::AppState;
use crate::error::{ApiJson, ApiPath, ApiResult, Problem};
use crate::service::charts::model::{ChartLine, ChartValidation, RunChart, ValidateChart};
use crate::service::charts::run::{self, RunOutput};
use crate::service::charts::saved::{self, Chart, ChartKey, ChartSummary, RunSavedChart};
use crate::service::charts::validate;
use crate::service::dashboards::{self, Dashboard, DashboardSummary};

fn respond(output: RunOutput) -> Response {
    match output {
        RunOutput::Events(rx) => ndjson(rx),
        RunOutput::File { stream, format } => file(stream, format, "track-record-chart"),
    }
}

/// Run a chart spec (FR-22, FR-23), streamed (NFR-7).
///
/// The response is NDJSON: a `start` event, `progress` events, one
/// `result` with the tree that reaches the visualization (or the node
/// `until` names), then `done`, or `error` if the run fails after it
/// started. With `format`, the response is instead the file of the data
/// that reaches the visualization (FR-20): text/csv, application/x-ndjson
/// or application/vnd.apache.parquet.
#[utoipa::path(post, path = "/charts/run", tag = "charts",
    request_body = RunChart,
    responses((status = 200,
               description = "NDJSON stream of events; with `format`, the file of the data that \
                              reaches the visualization: CSV, NDJSON with one object per row \
                              (not events) or Parquet",
               content(
                   (ChartLine = "application/x-ndjson"),
                   (String = "text/csv"),
                   // Binary: the media type without a schema, as for other
                   // file downloads.
                   ("application/vnd.apache.parquet"))),
              (status = 400, content_type = "application/problem+json", body = Problem),
              (status = 422, content_type = "application/problem+json", body = Problem)))]
pub async fn run_chart(
    State(state): State<AppState>,
    ApiJson(req): ApiJson<RunChart>,
) -> ApiResult<Response> {
    Ok(respond(
        run::run(&state.pool, state.chart_limits, req).await?,
    ))
}

/// Check a chart spec: whether it is well-formed and valid, its problems
/// per node and setting, and the columns, attributes and group levels of
/// each node (docs/rest/chart-spec.md, "Spec"). Problems are part of the
/// answer.
#[utoipa::path(post, path = "/charts/validate", tag = "charts",
    request_body = ValidateChart,
    responses((status = 200, body = ChartValidation),
              (status = 400, content_type = "application/problem+json", body = Problem),
              (status = 422, content_type = "application/problem+json", body = Problem)))]
pub async fn validate_chart(
    State(state): State<AppState>,
    ApiJson(req): ApiJson<ValidateChart>,
) -> ApiResult<Json<ChartValidation>> {
    Ok(Json(validate::validate(&state.pool, &req).await?))
}

/// The saved charts, sorted by title (FR-26).
#[utoipa::path(get, path = "/charts", tag = "charts",
    responses((status = 200, body = Vec<ChartSummary>)))]
pub async fn list_charts(State(state): State<AppState>) -> ApiResult<Json<Vec<ChartSummary>>> {
    Ok(Json(saved::list(&state.pool).await?))
}

/// A saved chart: the current revision with its spec, whether it can run
/// with the current metrics (`valid`, `problems`), and the dashboards that
/// place it.
#[utoipa::path(get, path = "/charts/{chart_id}", tag = "charts",
    params(("chart_id" = String, Path,
        description = "The id of a saved chart, or the name of a built-in one: `trends`, `compare`, `series`")),
    responses((status = 200, body = Chart),
              (status = 404, content_type = "application/problem+json", body = Problem)))]
pub async fn get_chart(
    State(state): State<AppState>,
    ApiPath(key): ApiPath<String>,
) -> ApiResult<Json<Chart>> {
    let key = ChartKey::parse(&key)?;
    Ok(Json(saved::get(&state.pool, &key).await?))
}

/// Run the current revision of a saved chart with values for its
/// variables (FR-22, FR-23, FR-25). The response is the same as for
/// `POST /charts/run`.
#[utoipa::path(post, path = "/charts/{chart_id}/run", tag = "charts",
    params(("chart_id" = String, Path,
        description = "The id of a saved chart, or the name of a built-in one: `trends`, `compare`, `series`")),
    request_body = RunSavedChart,
    responses((status = 200,
               description = "NDJSON stream of events; with `format`, the file of the data that \
                              reaches the visualization",
               content(
                   (ChartLine = "application/x-ndjson"),
                   (String = "text/csv"),
                   ("application/vnd.apache.parquet"))),
              (status = 400, content_type = "application/problem+json", body = Problem),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 422, content_type = "application/problem+json", body = Problem)))]
pub async fn run_saved_chart(
    State(state): State<AppState>,
    ApiPath(key): ApiPath<String>,
    ApiJson(req): ApiJson<RunSavedChart>,
) -> ApiResult<Response> {
    let key = ChartKey::parse(&key)?;
    Ok(respond(
        saved::run(&state.pool, state.chart_limits, &key, req).await?,
    ))
}

/// The dashboards, sorted by title (FR-27).
#[utoipa::path(get, path = "/dashboards", tag = "charts",
    responses((status = 200, body = Vec<DashboardSummary>)))]
pub async fn list_dashboards(
    State(state): State<AppState>,
) -> ApiResult<Json<Vec<DashboardSummary>>> {
    Ok(Json(dashboards::list(&state.pool).await?))
}

/// A dashboard: the current revision with its variables and placements,
/// the saved charts it places, and what keeps a placed chart from getting
/// the values of its variables (`problems`).
#[utoipa::path(get, path = "/dashboards/{dashboard_id}", tag = "charts",
    params(("dashboard_id" = i64, Path)),
    responses((status = 200, body = Dashboard),
              (status = 404, content_type = "application/problem+json", body = Problem)))]
pub async fn get_dashboard(
    State(state): State<AppState>,
    ApiPath(id): ApiPath<i64>,
) -> ApiResult<Json<Dashboard>> {
    Ok(Json(dashboards::get(&state.pool, id).await?))
}

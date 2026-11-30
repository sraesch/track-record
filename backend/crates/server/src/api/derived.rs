//! Derived metric endpoints (FR-17). Machine port with any token scope, and
//! the UI port. They only read; saving a derived metric is in `ui.rs`.

use axum::Json;
use axum::extract::State;

use crate::AppState;
use crate::error::{ApiJson, ApiPath, ApiResult, Problem};
use crate::service::derived::{
    self, DerivedMetric, EvaluateRequest, EvaluateResponse, ValidateExpression, Validation,
};

/// Derived metrics (FR-17).
#[utoipa::path(get, path = "/derived-metrics", tag = "definitions",
    responses((status = 200, body = Vec<DerivedMetric>)))]
pub async fn list_derived_metrics(
    State(state): State<AppState>,
) -> ApiResult<Json<Vec<DerivedMetric>>> {
    Ok(Json(derived::list(&state.pool).await?))
}

/// A derived metric.
#[utoipa::path(get, path = "/derived-metrics/{name}", tag = "definitions",
    params(("name" = String, Path)),
    responses((status = 200, body = DerivedMetric),
              (status = 404, content_type = "application/problem+json", body = Problem)))]
pub async fn get_derived_metric(
    State(state): State<AppState>,
    ApiPath(name): ApiPath<String>,
) -> ApiResult<Json<DerivedMetric>> {
    Ok(Json(derived::get(&state.pool, &name).await?))
}

/// Validate a DSL expression (FR-17a): syntax, references and units.
///
/// Always 200; `valid` says whether it passed, `diagnostics` point at the
/// problems by byte offset.
#[utoipa::path(post, path = "/derived-metrics/validate", tag = "definitions",
    request_body = ValidateExpression,
    responses((status = 200, body = Validation)))]
pub async fn validate_expression(
    State(state): State<AppState>,
    ApiJson(req): ApiJson<ValidateExpression>,
) -> ApiResult<Json<Validation>> {
    Ok(Json(derived::validate(&state.pool, &req).await?))
}

/// Evaluate an expression or a saved derived metric on the samples of a
/// case execution.
#[utoipa::path(post, path = "/derived-metrics/evaluate", tag = "definitions",
    request_body = EvaluateRequest,
    responses((status = 200, body = EvaluateResponse),
              (status = 404, content_type = "application/problem+json", body = Problem),
              (status = 422, content_type = "application/problem+json", body = Problem)))]
pub async fn evaluate_expression(
    State(state): State<AppState>,
    ApiJson(req): ApiJson<EvaluateRequest>,
) -> ApiResult<Json<EvaluateResponse>> {
    Ok(Json(derived::evaluate(&state.pool, &req).await?))
}

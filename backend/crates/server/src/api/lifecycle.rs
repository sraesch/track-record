//! Run invalidation (FR-9) and hard delete (FR-10): routed on the UI port
//! without a token and on the machine port for tokens with scope `delete`
//! (NFR-2, ADR 0029).

use axum::extract::State;
use axum::http::StatusCode;
use uuid::Uuid;

use crate::AppState;
use crate::error::{ApiJson, ApiPath, ApiResult, Problem};
use crate::service::lifecycle::{self, DeleteRun, InvalidateRun};

/// Mark a run invalid with a reason (FR-9).
#[utoipa::path(post, path = "/runs/{run_id}/invalidate", tag = "lifecycle",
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
#[utoipa::path(post, path = "/runs/{run_id}/validate", tag = "lifecycle",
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
#[utoipa::path(post, path = "/runs/{run_id}/delete", tag = "lifecycle",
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

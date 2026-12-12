//! MCP server on the machine port (`/mcp`, ADR 0008).
//!
//! Streamable HTTP in stateless mode with plain JSON responses: every POST is
//! answered by a fresh [`McpServer`], so nothing is kept between requests
//! (NFR-1). The route sits behind the same token middleware as `/api`; the
//! token's scope decides which tools exist:
//!
//! - every scope gets the read tools, charts and dashboards included,
//! - `annotate` also gets the tag and annotation tools,
//! - `write` also gets the design tools: create, change, restore and delete
//!   charts and dashboards and read their history (ADR 0028),
//! - `delete` also gets the lifecycle tools: invalidate, revalidate and
//!   hard-delete runs (ADR 0029).
//!
//! There are no tools for uploads, tokens, aliases or metric definitions. Every tool calls `service::*`, so aliases,
//! defaults (invalid runs and warmup samples excluded), validation and the
//! revision checks of saves are the same as in the REST API.

use std::sync::Arc;

use axum::http::request::Parts;
use rmcp::handler::server::router::tool::ToolRouter;
use rmcp::handler::server::tool::ToolCallContext;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, Implementation, ListToolsResult,
    PaginatedRequestParams, ServerCapabilities, ServerConfig, Tool,
};
use rmcp::service::RequestContext;
use rmcp::transport::streamable_http_server::session::never::NeverSessionManager;
use rmcp::transport::{StreamableHttpServerConfig, StreamableHttpService};
use rmcp::{ErrorData, RoleServer, ServerHandler, tool, tool_router};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use uuid::Uuid;

use crate::AppState;
use crate::auth::Authenticated;
use crate::db::TokenScope;
use crate::error::ApiError;
use crate::service::annotations::{self, AnnotationQuery, CreateAnnotation, UpdateAnnotation};
use crate::service::catalog::{self, TestCaseQuery};
use crate::service::charts::model::{ChartEvent, RunChart, ValidateChart};
use crate::service::charts::run::{self as chart_run, RunOutput};
use crate::service::charts::saved::{
    self as charts, ChartKey, CreateChart, RestoreRevision, RunSavedChart, UpdateChart,
};
use crate::service::charts::validate as chart_validate;
use crate::service::dashboards::{
    self, CreateDashboard, DashboardVariable, Placement, UpdateDashboard,
};
use crate::service::derived::{self, EvaluateRequest, ValidateExpression};
use crate::service::lifecycle::{self, DeleteRun, InvalidateRun};
use crate::service::metrics;
use crate::service::runs::{self, CaseExecutionListQuery, RunFilter};

const INSTRUCTIONS: &str = "\
track-record stores benchmark results. A run (one harness invocation) has case \
executions: a test case (scenario version + assets + parameters) on a client device, \
with samples (repetitions) that hold measurements and series. Start with list_runs or \
the list_* catalogue tools. Analysis across runs is done with charts: graphs of nodes \
from sources to a visualization (format 1 of ADR 0022). The built-in charts trends, \
compare and series are the trend, comparison and series views; run one with run_chart \
(`chart_id`: its name, `variables`: `metric`, and `reference` for compare; get_chart \
lists the variables), run a spec of your own, and check a spec with validate_chart. \
list_charts and get_chart show the saved charts. Metrics are DSL expressions: an uploaded metric name \
(`load_time`), a derived metric (`derived.throughput`) or an expression; check one with \
validate_derived_metric. Invalid runs and warmup samples are excluded by default. \
Devices and parameter values are reported after aliases. \
Dashboards arrange charts and pass their variables to them. \
With a `write` token, charts and dashboards can be created, changed, restored and \
deleted: read get_chart_spec_reference first, check a spec with validate_chart (and \
try it with run_chart) before saving it. Every change names the revision it is \
based on (`based_on`, the `revision` of get_chart or get_dashboard); a save on an \
older one fails with `chart_changed` or `dashboard_changed`: read it again and \
redo the change. Charts and dashboards are shared by everyone, and every save is \
kept in their history. \
With a `delete` token, runs can be marked invalid (invalidate_run, with a reason) or \
valid again (validate_run), and hard-deleted with delete_run, which removes the run \
with all its results and attachments for good: there is no undo, only a restore \
from backup. delete_run needs the run id twice (`run_id` and `confirm_run_id`); \
prefer invalidate_run when the results should only be left out of analysis.";

/// The reference of the chart spec (docs/rest/chart-spec.md), for models
/// that write specs.
const CHART_SPEC_REFERENCE: &str = include_str!("../../../../../docs/rest/chart-spec.md");

/// The tools of one request. Holds the shared routers and the app state;
/// cheap to create per request.
#[derive(Clone)]
pub struct McpServer {
    state: AppState,
    tools: Arc<Tools>,
}

struct Tools {
    read: ToolRouter<McpServer>,
    annotate: ToolRouter<McpServer>,
    design: ToolRouter<McpServer>,
    lifecycle: ToolRouter<McpServer>,
}

/// The `/mcp` service. Host validation is off when `allowed_hosts` is empty:
/// the bearer token already keeps browsers (DNS rebinding) out.
pub fn service(state: AppState) -> StreamableHttpService<McpServer, NeverSessionManager> {
    let tools = Arc::new(Tools {
        read: McpServer::read_tools(),
        annotate: McpServer::annotate_tools(),
        design: McpServer::design_tools(),
        lifecycle: McpServer::lifecycle_tools(),
    });
    let mut config = StreamableHttpServerConfig::default()
        .with_legacy_session_mode(false)
        .with_json_response(true)
        .with_sse_keep_alive(None)
        .with_max_request_body_bytes(state.max_body_bytes.max(1024 * 1024))
        .disable_allowed_origins();
    config = if state.mcp_allowed_hosts.is_empty() {
        config.disable_allowed_hosts()
    } else {
        config.with_allowed_hosts(state.mcp_allowed_hosts.iter().cloned())
    };
    StreamableHttpService::new(
        move || {
            Ok(McpServer {
                state: state.clone(),
                tools: tools.clone(),
            })
        },
        Arc::new(NeverSessionManager::default()),
        config,
    )
}

/// The scope of the request's token, set by the token middleware.
fn scope(context: &RequestContext<RoleServer>) -> Result<TokenScope, ErrorData> {
    context
        .extensions
        .get::<Parts>()
        .and_then(|parts| parts.extensions.get::<Authenticated>())
        .map(|auth| auth.scope)
        .ok_or_else(|| ErrorData::invalid_request("missing API token", None))
}

/// A successful result. Structured content must be an object, so lists are
/// wrapped in `{"items": [...]}`.
fn ok<T: Serialize>(value: &T) -> Result<CallToolResult, ErrorData> {
    let value = serde_json::to_value(value)
        .map_err(|e| ErrorData::internal_error(format!("cannot serialize result: {e}"), None))?;
    Ok(CallToolResult::structured(match value {
        Value::Object(_) => value,
        other => json!({ "items": other }),
    }))
}

/// A tool error the caller sees, with the same `code` as the REST problem
/// details.
fn tool_error(err: ApiError) -> CallToolResult {
    let detail = match &err {
        ApiError::Problem { detail, .. } => detail.clone(),
        ApiError::Internal(e) => {
            tracing::error!(error = ?e, "internal error in MCP tool");
            "internal server error".to_owned()
        }
    };
    CallToolResult::structured_error(json!({
        "status": err.status().as_u16(),
        "code": err.code(),
        "detail": detail,
    }))
}

fn respond<T: Serialize>(result: Result<T, ApiError>) -> Result<CallToolResult, ErrorData> {
    match result {
        Ok(value) => ok(&value),
        Err(err) => Ok(tool_error(err)),
    }
}

// Parameters of tools without a service request type --------------------------------

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RunId {
    pub run_id: Uuid,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListCaseExecutions {
    pub run_id: Uuid,
    /// Include case executions replaced by a correction.
    #[serde(default)]
    pub include_superseded: bool,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CaseExecutionId {
    pub case_execution_id: Uuid,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RunTag {
    pub run_id: Uuid,
    pub tag: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct InvalidateRunTool {
    pub run_id: Uuid,
    /// Why the run is invalid; must not be empty.
    pub reason: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DeleteRunTool {
    pub run_id: Uuid,
    /// Must repeat `run_id` to confirm the deletion.
    pub confirm_run_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct TestCaseTag {
    pub test_case_id: i64,
    pub tag: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EditAnnotation {
    pub annotation_id: Uuid,
    pub body: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AnnotationId {
    pub annotation_id: Uuid,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ChartId {
    /// The id of a saved chart, or the name of a built-in one: `trends`,
    /// `compare` or `series`.
    pub chart_id: ChartKey,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DashboardId {
    pub dashboard_id: i64,
}

/// Saves a new revision of a chart: `UpdateChart` with the chart.
#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdateChartTool {
    /// The id of a saved chart. Built-in charts cannot be changed.
    pub chart_id: ChartKey,
    /// The revision the change started from (`revision` of get_chart). If
    /// it is no longer the latest, the save is rejected (`chart_changed`).
    pub based_on: i32,
    pub title: String,
    #[serde(default)]
    pub description: String,
    /// The whole spec (format 1, see get_chart_spec_reference), not a
    /// patch. It must be well-formed; other problems are reported with the
    /// chart and do not block the save.
    pub spec: Value,
}

/// Saves an old revision of a chart as a new one: `RestoreRevision` with
/// the chart.
#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RestoreChartTool {
    /// The id of a saved chart.
    pub chart_id: ChartKey,
    /// The revision to restore (list_chart_revisions).
    pub revision: i32,
    /// The latest revision, as for a change.
    pub based_on: i32,
}

/// Saves a new revision of a dashboard: `UpdateDashboard` with the
/// dashboard.
#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdateDashboardTool {
    pub dashboard_id: i64,
    /// The revision the change started from (`revision` of get_dashboard).
    /// If it is no longer the latest, the save is rejected
    /// (`dashboard_changed`).
    pub based_on: i32,
    pub title: String,
    #[serde(default)]
    pub description: String,
    /// All variables of the dashboard, not a patch.
    #[serde(default)]
    pub variables: Vec<DashboardVariable>,
    /// All placements of the dashboard, not a patch.
    #[serde(default)]
    pub placements: Vec<Placement>,
}

/// Saves an old revision of a dashboard as a new one.
#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RestoreDashboardTool {
    pub dashboard_id: i64,
    /// The revision to restore (list_dashboard_revisions).
    pub revision: i32,
    /// The latest revision, as for a change.
    pub based_on: i32,
}

/// Runs a saved chart or a spec. Give either `chart_id` or `spec`.
///
/// Unlike the other tools, this is not a REST request type: it joins
/// `RunChart` (`POST /charts/run`) and `RunSavedChart`
/// (`POST /charts/{chart_id}/run`) into one tool and leaves out `format`,
/// since a tool returns the collected result, not an export file.
#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RunChartTool {
    /// A saved chart (its current revision runs), or the name of a
    /// built-in one: `trends`, `compare` or `series`.
    #[serde(default)]
    pub chart_id: Option<ChartKey>,
    /// A spec that is not saved (format 1, docs/rest/chart-spec.md).
    #[serde(default)]
    pub spec: Option<Value>,
    /// Values of the chart's variables, by name. A variable without a value
    /// takes its default.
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
    /// Most points per line (at least 2, default 2000).
    #[serde(default)]
    pub max_points: Option<usize>,
}

/// Runs a chart and collects its stream into one result: the sources with
/// their samples, then the node, `partial`, the tree, `excluded`, the
/// `annotations` (of a line that shows them) and the `attachments` (of a
/// line or scatter that shows them) of the result. MCP has no streamed tool results; the REST endpoints stream the
/// same events (NFR-7).
async fn collect_chart_run(state: &AppState, p: RunChartTool) -> Result<CallToolResult, ErrorData> {
    let run = RunSavedChart {
        variables: p.variables,
        until: p.until,
        preview: p.preview,
        max_points: p.max_points,
        format: None,
    };
    let output = match (p.chart_id, p.spec) {
        (Some(key), None) => match key.checked() {
            Ok(key) => charts::run(&state.pool, state.chart_limits, &key, run).await,
            Err(err) => Err(err),
        },
        (None, Some(spec)) => {
            let req: RunChart = run.with_spec(spec);
            chart_run::run(&state.pool, state.chart_limits, req).await
        }
        _ => Err(ApiError::bad_request("give either chart_id or spec")),
    };
    let mut rx = match output {
        Ok(RunOutput::Events(rx)) => rx,
        Ok(RunOutput::File { .. }) => {
            return Err(ErrorData::internal_error(
                "a chart run without format gave a file",
                None,
            ));
        }
        Err(err) => return Ok(tool_error(err)),
    };
    let mut result = json!({});
    while let Some(event) = rx.recv().await {
        match event {
            ChartEvent::Progress { .. } => {}
            ChartEvent::Start {
                sources,
                total_samples,
                ..
            } => {
                result["sources"] = serde_json::to_value(&sources).expect("sources serialize");
                result["total_samples"] = json!(total_samples);
            }
            ChartEvent::Result {
                node,
                partial,
                tree,
                excluded,
                annotations,
                attachments,
            } => {
                result["node"] = json!(node);
                result["partial"] = json!(partial);
                // A large tree takes a while: off the async runtime.
                result["tree"] = tokio::task::spawn_blocking(move || serde_json::to_value(&tree))
                    .await
                    .map_err(|e| ErrorData::internal_error(e.to_string(), None))?
                    .expect("the tree serializes");
                result["excluded"] = serde_json::to_value(&excluded).expect("excluded serializes");
                if let Some(annotations) = annotations {
                    result["annotations"] =
                        serde_json::to_value(&annotations).expect("annotations serialize");
                }
                if let Some(attachments) = attachments {
                    result["attachments"] =
                        serde_json::to_value(&attachments).expect("attachments serialize");
                }
            }
            // Only a run with `view` answers in parts, and MCP sends none.
            ChartEvent::Level { .. } | ChartEvent::Points { .. } => {}
            ChartEvent::Done => return Ok(CallToolResult::structured(result)),
            ChartEvent::Error {
                status,
                code,
                detail,
                node,
                setting,
            } => {
                // The same shape as every other tool error, with where.
                return Ok(CallToolResult::structured_error(json!({
                    "status": status,
                    "code": code,
                    "detail": detail,
                    "node": node,
                    "setting": setting,
                })));
            }
        }
    }
    Err(ErrorData::internal_error(
        "chart run ended without a done event",
        None,
    ))
}

// Read tools -------------------------------------------------------------------------

#[tool_router(router = read_tools, vis = "pub(crate)")]
impl McpServer {
    /// List runs, newest measured start first (FR-11).
    #[tool(
        description = "List runs, newest measured start first. Filters: suite, SUT \
                       version fields, measured start time range, relative selection \
                       (`started_within_days`, `latest_runs`, `since_tag`, \
                       `since_sut_tag`), status, trigger, client \
                       device (after aliases), scenario, asset, parameters (`name=value`), \
                       metric and tags. Only valid runs unless `validity` says otherwise. \
                       Pages with `limit` and `cursor` (the previous `next_cursor`).",
        annotations(read_only_hint = true)
    )]
    async fn list_runs(
        &self,
        Parameters(filter): Parameters<RunFilter>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(runs::list_runs(&self.state.pool, &filter).await)
    }

    #[tool(
        description = "A run with its suite, SUT version, shared environment, tags, \
                       annotations and attachments.",
        annotations(read_only_hint = true)
    )]
    async fn get_run(&self, Parameters(p): Parameters<RunId>) -> Result<CallToolResult, ErrorData> {
        respond(runs::get_run(&self.state.pool, p.run_id).await)
    }

    #[tool(
        description = "Case executions of a run: test case, client device and sample \
                       counts. Corrected (superseded) ones are hidden by default.",
        annotations(read_only_hint = true)
    )]
    async fn list_case_executions(
        &self,
        Parameters(p): Parameters<ListCaseExecutions>,
    ) -> Result<CallToolResult, ErrorData> {
        let query = CaseExecutionListQuery {
            include_superseded: p.include_superseded,
        };
        respond(runs::list_case_executions(&self.state.pool, p.run_id, &query).await)
    }

    #[tool(
        description = "A case execution with its samples, measurements and series \
                       metadata (no series points).",
        annotations(read_only_hint = true)
    )]
    async fn get_case_execution(
        &self,
        Parameters(p): Parameters<CaseExecutionId>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(runs::get_case_execution(&self.state.pool, p.case_execution_id).await)
    }

    #[tool(
        description = "Suites with all their versions.",
        annotations(read_only_hint = true)
    )]
    async fn list_suites(&self) -> Result<CallToolResult, ErrorData> {
        respond(catalog::suites(&self.state.pool).await)
    }

    #[tool(
        description = "Scenarios with all their versions. A changed scenario definition \
                       is a new version and a different case.",
        annotations(read_only_hint = true)
    )]
    async fn list_scenarios(&self) -> Result<CallToolResult, ErrorData> {
        respond(catalog::scenarios(&self.state.pool).await)
    }

    #[tool(
        description = "Test cases (scenario version, assets, parameters with their units) \
                       with their tags, optionally of one scenario.",
        annotations(read_only_hint = true)
    )]
    async fn list_test_cases(
        &self,
        Parameters(query): Parameters<TestCaseQuery>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(catalog::test_cases(&self.state.pool, &query).await)
    }

    #[tool(
        description = "Uploaded metrics: unit, value type, direction and the derived \
                       metrics that use them. A metric has one definition, which can change.",
        annotations(read_only_hint = true)
    )]
    async fn list_metrics(&self) -> Result<CallToolResult, ErrorData> {
        respond(metrics::list(&self.state.pool).await)
    }

    #[tool(
        description = "Client devices with their names after aliases.",
        annotations(read_only_hint = true)
    )]
    async fn list_client_devices(&self) -> Result<CallToolResult, ErrorData> {
        respond(catalog::client_devices(&self.state.pool).await)
    }

    #[tool(
        description = "Derived metrics: expression, unit and the derived metrics they \
                       use. A derived metric has one definition, which can change.",
        annotations(read_only_hint = true)
    )]
    async fn list_derived_metrics(&self) -> Result<CallToolResult, ErrorData> {
        respond(derived::list(&self.state.pool).await)
    }

    #[tool(
        description = "Annotations, filtered by run, test case or a time range of \
                       point-in-time annotations.",
        annotations(read_only_hint = true)
    )]
    async fn list_annotations(
        &self,
        Parameters(query): Parameters<AnnotationQuery>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(annotations::list(&self.state.pool, &query).await)
    }

    #[tool(
        description = "Check a derived metric DSL expression: syntax, referenced metrics \
                       and unit consistency (FR-17a). Returns diagnostics with byte \
                       offsets and the inferred unit.",
        annotations(read_only_hint = true)
    )]
    async fn validate_derived_metric(
        &self,
        Parameters(req): Parameters<ValidateExpression>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(derived::validate(&self.state.pool, &req).await)
    }

    #[tool(
        description = "Evaluate a DSL expression or a saved derived metric on every \
                       sample of a case execution. A result can have no value, e.g. a \
                       threshold that was never reached (FR-12a).",
        annotations(read_only_hint = true)
    )]
    async fn evaluate_derived_metric(
        &self,
        Parameters(req): Parameters<EvaluateRequest>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(derived::evaluate(&self.state.pool, &req).await)
    }

    #[tool(
        description = "The charts: first the built-in ones (`builtin`: trends, compare, \
                       series), then the saved ones sorted by title (`id`, current revision). \
                       Each has a title and description and is built from a graph of nodes; \
                       see get_chart for the spec and its variables.",
        annotations(read_only_hint = true)
    )]
    async fn list_charts(&self) -> Result<CallToolResult, ErrorData> {
        respond(charts::list(&self.state.pool).await)
    }

    #[tool(
        description = "A chart by id, or a built-in one by name (`trends`, `compare`, \
                       `series`): its spec (format 1: variables and nodes from sources to one \
                       visualization), whether it can run with the current metrics, and the \
                       dashboards that place it.",
        annotations(read_only_hint = true)
    )]
    async fn get_chart(
        &self,
        Parameters(p): Parameters<ChartId>,
    ) -> Result<CallToolResult, ErrorData> {
        let chart = match p.chart_id.checked() {
            Ok(key) => charts::get(&self.state.pool, &key).await,
            Err(err) => Err(err),
        };
        respond(chart)
    }

    #[tool(
        description = "Run a saved chart (`chart_id`: its id, or `trends`, `compare` or \
                       `series` for a built-in one) or a spec (`spec`) with values for its \
                       variables. The built-in charts never pool runs, keep scenario versions \
                       apart and count samples without a value. Returns the samples each source selected and the tree that \
                       reaches the visualization (or the node `until` names): frames of points \
                       with their columns and attributes, in groups. `preview` reads only the \
                       latest run of each source. Own charts may pool runs or mix scenario \
                       versions; nothing marks that.",
        annotations(read_only_hint = true)
    )]
    async fn run_chart(
        &self,
        Parameters(p): Parameters<RunChartTool>,
    ) -> Result<CallToolResult, ErrorData> {
        collect_chart_run(&self.state, p).await
    }

    #[tool(
        description = "Check a chart spec: whether it is well-formed and valid, its problems \
                       per node and setting (with byte offsets in expressions), and the \
                       columns, attributes and group levels of each node.",
        annotations(read_only_hint = true)
    )]
    async fn validate_chart(
        &self,
        Parameters(req): Parameters<ValidateChart>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(chart_validate::validate(&self.state.pool, &req).await)
    }

    #[tool(
        description = "The reference of the chart spec (format 1) as Markdown: frames, \
                       points and groups, attributes, sources and their run filter, every \
                       node type and setting, visualizations, variables, evaluation and the \
                       built-in charts. Read it before writing or changing a spec.",
        annotations(read_only_hint = true)
    )]
    async fn get_chart_spec_reference(&self) -> Result<CallToolResult, ErrorData> {
        ok(&json!({ "format": 1, "reference": CHART_SPEC_REFERENCE }))
    }

    #[tool(
        description = "Dashboards, sorted by title: id, current revision, title and \
                       description.",
        annotations(read_only_hint = true)
    )]
    async fn list_dashboards(&self) -> Result<CallToolResult, ErrorData> {
        respond(dashboards::list(&self.state.pool).await)
    }

    #[tool(
        description = "A dashboard: its variables, the charts it places with their layout \
                       and the values it passes to their variables (a literal or \
                       {\"var\": \"<dashboard variable>\"}; a chart variable left out gets the \
                       dashboard variable of the same name, else its default), and problems \
                       of the placements.",
        annotations(read_only_hint = true)
    )]
    async fn get_dashboard(
        &self,
        Parameters(p): Parameters<DashboardId>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(dashboards::get(&self.state.pool, p.dashboard_id).await)
    }
}

// Tag and annotation tools (scope `annotate`) ----------------------------------------

#[tool_router(router = annotate_tools, vis = "pub(crate)")]
impl McpServer {
    #[tool(
        description = "Add a tag to a run. Adding an existing tag does nothing.",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true
        )
    )]
    async fn add_run_tag(
        &self,
        Parameters(p): Parameters<RunTag>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(
            annotations::add_run_tag(&self.state.pool, p.run_id, &p.tag)
                .await
                .map(|()| json!({ "run_id": p.run_id, "tag": p.tag })),
        )
    }

    #[tool(
        description = "Remove a tag from a run.",
        annotations(
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = true
        )
    )]
    async fn remove_run_tag(
        &self,
        Parameters(p): Parameters<RunTag>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(
            annotations::remove_run_tag(&self.state.pool, p.run_id, &p.tag)
                .await
                .map(|()| json!({ "run_id": p.run_id, "removed": p.tag })),
        )
    }

    #[tool(
        description = "Add a tag to a test case. Adding an existing tag does nothing.",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true
        )
    )]
    async fn add_test_case_tag(
        &self,
        Parameters(p): Parameters<TestCaseTag>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(
            annotations::add_test_case_tag(&self.state.pool, p.test_case_id, &p.tag)
                .await
                .map(|()| json!({ "test_case_id": p.test_case_id, "tag": p.tag })),
        )
    }

    #[tool(
        description = "Remove a tag from a test case.",
        annotations(
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = true
        )
    )]
    async fn remove_test_case_tag(
        &self,
        Parameters(p): Parameters<TestCaseTag>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(
            annotations::remove_test_case_tag(&self.state.pool, p.test_case_id, &p.tag)
                .await
                .map(|()| json!({ "test_case_id": p.test_case_id, "removed": p.tag })),
        )
    }

    #[tool(
        description = "Create an annotation on a run, a test case or a point in time \
                       (e.g. \"switched to new compression\").",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false
        )
    )]
    async fn create_annotation(
        &self,
        Parameters(req): Parameters<CreateAnnotation>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(annotations::create(&self.state.pool, &req).await)
    }

    #[tool(
        description = "Replace an annotation's text.",
        annotations(
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = true
        )
    )]
    async fn update_annotation(
        &self,
        Parameters(p): Parameters<EditAnnotation>,
    ) -> Result<CallToolResult, ErrorData> {
        let req = UpdateAnnotation { body: p.body };
        respond(annotations::update(&self.state.pool, p.annotation_id, &req).await)
    }

    #[tool(
        description = "Delete an annotation.",
        annotations(
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false
        )
    )]
    async fn delete_annotation(
        &self,
        Parameters(p): Parameters<AnnotationId>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(
            annotations::delete(&self.state.pool, p.annotation_id)
                .await
                .map(|()| json!({ "deleted": p.annotation_id })),
        )
    }
}

// Chart and dashboard design tools (scope `write`, ADR 0028) -------------------------

/// Runs `f` on the checked key: a JSON key is checked as a path is.
async fn with_key<T, F>(key: ChartKey, f: impl FnOnce(ChartKey) -> F) -> Result<T, ApiError>
where
    F: std::future::Future<Output = Result<T, ApiError>>,
{
    f(key.checked()?).await
}

#[tool_router(router = design_tools, vis = "pub(crate)")]
impl McpServer {
    #[tool(
        description = "Create a chart from a title, a description and a spec (format 1; \
                       read get_chart_spec_reference, check it with validate_chart first). \
                       The spec must be well-formed; other problems (e.g. an unknown metric) \
                       are reported in `valid` and `problems` and do not block the save. \
                       Returns the chart with its `id` and `revision` 1. Charts are shared \
                       by everyone.",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false
        )
    )]
    async fn create_chart(
        &self,
        Parameters(req): Parameters<CreateChart>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(charts::create(&self.state.pool, &req).await)
    }

    #[tool(
        description = "Save a new revision of a chart: the whole title, description and \
                       spec, not a patch. `based_on` is the revision the change started from \
                       (`revision` of get_chart); if the chart was saved since, this fails \
                       with `chart_changed`. Built-in charts cannot be changed \
                       (`builtin_chart`): get_chart one and create_chart a copy instead. \
                       The earlier revision stays in the history.",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false
        )
    )]
    async fn update_chart(
        &self,
        Parameters(p): Parameters<UpdateChartTool>,
    ) -> Result<CallToolResult, ErrorData> {
        let req = UpdateChart {
            based_on: p.based_on,
            title: p.title,
            description: p.description,
            spec: p.spec,
        };
        let pool = &self.state.pool;
        respond(
            with_key(p.chart_id, |key| async move {
                charts::update(pool, &key, &req).await
            })
            .await,
        )
    }

    #[tool(
        description = "Delete a chart with all its revisions. Not possible while a \
                       dashboard places it (`chart_in_use`; get_chart lists the dashboards) \
                       or for a built-in chart. Cannot be undone.",
        annotations(
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false
        )
    )]
    async fn delete_chart(
        &self,
        Parameters(p): Parameters<ChartId>,
    ) -> Result<CallToolResult, ErrorData> {
        let pool = &self.state.pool;
        respond(
            with_key(p.chart_id, |key| async move {
                charts::delete(pool, &key).await.map(|()| key)
            })
            .await
            .map(|key| json!({ "deleted": key })),
        )
    }

    #[tool(
        description = "The revisions of a saved chart, newest first: revision, title, \
                       description, spec and when it was saved. Built-in charts have none.",
        annotations(read_only_hint = true)
    )]
    async fn list_chart_revisions(
        &self,
        Parameters(p): Parameters<ChartId>,
    ) -> Result<CallToolResult, ErrorData> {
        let pool = &self.state.pool;
        respond(
            with_key(p.chart_id, |key| async move {
                charts::revisions(pool, &key).await
            })
            .await,
        )
    }

    #[tool(
        description = "Restore an old revision of a chart: its content is saved as a new \
                       revision, so the history only grows. `based_on` is the latest \
                       revision, as for update_chart.",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false
        )
    )]
    async fn restore_chart(
        &self,
        Parameters(p): Parameters<RestoreChartTool>,
    ) -> Result<CallToolResult, ErrorData> {
        let req = RestoreRevision {
            revision: p.revision,
            based_on: p.based_on,
        };
        let pool = &self.state.pool;
        respond(
            with_key(p.chart_id, |key| async move {
                charts::restore(pool, &key, &req).await
            })
            .await,
        )
    }

    #[tool(
        description = "Create a dashboard: a title, a description, its variables (declared \
                       as in a chart spec) and placements of charts on a grid. A placement \
                       names a chart ({\"id\": <saved chart>} or {\"builtin\": \"trends\"}), \
                       its layout in grid cells ({x, y, w, h}) and values for the chart's \
                       variables: a literal or {\"var\": \"<dashboard variable>\"}; a chart \
                       variable left out gets the dashboard variable of the same name, else \
                       its default. Placements that do not fit their charts are reported in \
                       `problems` and do not block the save.",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false
        )
    )]
    async fn create_dashboard(
        &self,
        Parameters(req): Parameters<CreateDashboard>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(dashboards::create(&self.state.pool, &req).await)
    }

    #[tool(
        description = "Save a new revision of a dashboard: the whole title, description, \
                       variables and placements, not a patch. `based_on` is the revision the \
                       change started from (`revision` of get_dashboard); if the dashboard \
                       was saved since, this fails with `dashboard_changed`. The earlier \
                       revision stays in the history.",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false
        )
    )]
    async fn update_dashboard(
        &self,
        Parameters(p): Parameters<UpdateDashboardTool>,
    ) -> Result<CallToolResult, ErrorData> {
        let req = UpdateDashboard {
            based_on: p.based_on,
            title: p.title,
            description: p.description,
            variables: p.variables,
            placements: p.placements,
        };
        respond(dashboards::update(&self.state.pool, p.dashboard_id, &req).await)
    }

    #[tool(
        description = "Delete a dashboard with all its revisions. The charts it places \
                       stay. Cannot be undone.",
        annotations(
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false
        )
    )]
    async fn delete_dashboard(
        &self,
        Parameters(p): Parameters<DashboardId>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(
            dashboards::delete(&self.state.pool, p.dashboard_id)
                .await
                .map(|()| json!({ "deleted": p.dashboard_id })),
        )
    }

    #[tool(
        description = "The revisions of a dashboard, newest first: revision, title, \
                       description, variables, placements and when it was saved.",
        annotations(read_only_hint = true)
    )]
    async fn list_dashboard_revisions(
        &self,
        Parameters(p): Parameters<DashboardId>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(dashboards::revisions(&self.state.pool, p.dashboard_id).await)
    }

    #[tool(
        description = "Restore an old revision of a dashboard: its content is saved as a \
                       new revision. `based_on` is the latest revision, as for \
                       update_dashboard. A revision that places a chart deleted since is \
                       rejected (`reference_not_found`).",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false
        )
    )]
    async fn restore_dashboard(
        &self,
        Parameters(p): Parameters<RestoreDashboardTool>,
    ) -> Result<CallToolResult, ErrorData> {
        let req = RestoreRevision {
            revision: p.revision,
            based_on: p.based_on,
        };
        respond(dashboards::restore(&self.state.pool, p.dashboard_id, &req).await)
    }
}

// Run lifecycle tools (scope `delete`, ADR 0029) ------------------------------------

#[tool_router(router = lifecycle_tools, vis = "pub(crate)")]
impl McpServer {
    #[tool(
        description = "Mark a run invalid with a reason (FR-9). Invalid runs stay stored \
                       and are left out of analysis unless asked for. Marking an invalid \
                       run invalid again replaces the reason.",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true
        )
    )]
    async fn invalidate_run(
        &self,
        Parameters(p): Parameters<InvalidateRunTool>,
    ) -> Result<CallToolResult, ErrorData> {
        let req = InvalidateRun { reason: p.reason };
        respond(
            lifecycle::invalidate(&self.state.pool, p.run_id, &req)
                .await
                .map(|()| json!({ "run_id": p.run_id, "is_valid": false })),
        )
    }

    #[tool(
        description = "Mark a run valid again (FR-9).",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true
        )
    )]
    async fn validate_run(
        &self,
        Parameters(p): Parameters<RunId>,
    ) -> Result<CallToolResult, ErrorData> {
        respond(
            lifecycle::validate(&self.state.pool, p.run_id)
                .await
                .map(|()| json!({ "run_id": p.run_id, "is_valid": true })),
        )
    }

    #[tool(
        description = "Hard-delete a run with all its case executions, samples, series \
                       and attachments (FR-10). Cannot be undone; the run can only be \
                       restored from backup. `confirm_run_id` must repeat `run_id`. To \
                       only leave a run out of analysis, use invalidate_run instead.",
        annotations(
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false
        )
    )]
    async fn delete_run(
        &self,
        Parameters(p): Parameters<DeleteRunTool>,
    ) -> Result<CallToolResult, ErrorData> {
        let req = DeleteRun {
            confirm_run_id: p.confirm_run_id,
        };
        respond(
            lifecycle::delete(&self.state, p.run_id, &req)
                .await
                .map(|()| json!({ "deleted": p.run_id })),
        )
    }
}

impl McpServer {
    /// The tools a token with `scope` may use, sorted by name.
    fn visible_tools(&self, scope: TokenScope) -> Vec<Tool> {
        let mut tools = self.tools.read.list_all();
        if scope.allows(TokenScope::Annotate) {
            tools.extend(self.tools.annotate.list_all());
        }
        if scope.allows(TokenScope::Write) {
            tools.extend(self.tools.design.list_all());
        }
        if scope.allows(TokenScope::Delete) {
            tools.extend(self.tools.lifecycle.list_all());
        }
        tools.sort_by(|a, b| a.name.cmp(&b.name));
        tools
    }
}

impl ServerHandler for McpServer {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new(
                "track-record",
                env!("CARGO_PKG_VERSION"),
            ))
            .with_instructions(INSTRUCTIONS.to_owned())
    }

    async fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, ErrorData> {
        let scope = scope(&context)?;
        Ok(ListToolsResult {
            tools: self.visible_tools(scope),
            ..Default::default()
        })
    }

    fn get_tool(&self, name: &str) -> Option<Tool> {
        self.tools
            .read
            .get(name)
            .or_else(|| self.tools.annotate.get(name))
            .or_else(|| self.tools.design.get(name))
            .or_else(|| self.tools.lifecycle.get(name))
            .cloned()
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, ErrorData> {
        let scope = scope(&context)?;
        let name = request.name.clone();
        if self.tools.read.has_route(&name) {
            let call = ToolCallContext::new(self, request, context);
            return self.tools.read.call(call).await;
        }
        if self.tools.annotate.has_route(&name) && scope.allows(TokenScope::Annotate) {
            let call = ToolCallContext::new(self, request, context);
            return self.tools.annotate.call(call).await;
        }
        if self.tools.design.has_route(&name) && scope.allows(TokenScope::Write) {
            let call = ToolCallContext::new(self, request, context);
            return self.tools.design.call(call).await;
        }
        if self.tools.lifecycle.has_route(&name) && scope.allows(TokenScope::Delete) {
            let call = ToolCallContext::new(self, request, context);
            return self.tools.lifecycle.call(call).await;
        }
        // Tools the token may not use do not exist for it.
        Err(ErrorData::invalid_params(
            format!("tool {name} not found"),
            None,
        ))
    }
}

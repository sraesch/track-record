//! Running a chart (docs/rest/chart-spec.md, "Evaluation", FR-20, FR-22, FR-23,
//! NFR-7).
//!
//! Before anything streams, a run reads the spec, binds the values of its
//! variables, validates it and selects the samples of every source it
//! needs; errors there are problem details. Then it streams NDJSON events
//! (`start`, `progress`, one `result` (or with `view` one `level` or
//! `points`, [`super::view`]), then `done` or `error`), or, with
//! `format`, a file of the data that reaches the visualization.
//!
//! All reads happen in one read-only `REPEATABLE READ` transaction
//! ([`super::snapshot`]), which ends once the sources are loaded; the nodes
//! are evaluated after that, off the async runtime.

use std::collections::BTreeMap;

use axum::http::StatusCode;
use bytes::Bytes;
use sqlx::{PgPool, Postgres, Transaction};
use tokio::sync::mpsc;
use track_record_core::chart::display;
use track_record_core::chart::spec::{LineChart, ScatterChart};
use track_record_core::chart::{self, Graph, NodeKind, Problem, Spec, Tree, eval};
use track_record_core::units::UnitCatalogue;

use super::env::ChartEnv;
use super::export;
use super::model::{ChartEvent, RunChart, SourceSamples, ViewRequest};
use super::source::{Budget, Limits, Selected, select};
use super::view::{self, Part};
use super::{annotations, attachments};
use crate::error::{ApiError, ApiResult};
use crate::service::dataset::Excluded;
use crate::service::table::ExportFormat;

/// Points per line for display unless the request says otherwise.
pub const DEFAULT_MAX_POINTS: usize = 2000;

/// A stream of file bytes. An error after the start aborts the response.
pub type FileStream = mpsc::Receiver<Result<Bytes, std::io::Error>>;

/// What a run streams.
pub enum RunOutput {
    Events(mpsc::Receiver<ChartEvent>),
    File {
        stream: FileStream,
        format: ExportFormat,
    },
}

/// A spec that cannot run: 422 `invalid_chart` with its problems.
fn invalid_chart(problems: &[Problem]) -> ApiError {
    let detail = problems
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join("; ");
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "invalid_chart",
        format!("the chart cannot run: {detail}"),
    )
}

/// Why a run failed after it started.
enum Failure {
    Api(ApiError),
    Node(Problem),
    /// Nobody waits for the run any more: it stops without a report.
    Cancelled,
}

impl From<ApiError> for Failure {
    fn from(e: ApiError) -> Self {
        Failure::Api(e)
    }
}

impl From<sqlx::Error> for Failure {
    fn from(e: sqlx::Error) -> Self {
        Failure::Api(e.into())
    }
}

impl Failure {
    fn event(self) -> ChartEvent {
        match self {
            Failure::Cancelled => unreachable!("a cancelled run reports nothing"),
            Failure::Node(p) => ChartEvent::Error {
                status: StatusCode::UNPROCESSABLE_ENTITY.as_u16(),
                code: "chart_failed".into(),
                detail: p.to_string(),
                node: p.node,
                setting: p.setting,
            },
            Failure::Api(e) => {
                let detail = match &e {
                    ApiError::Problem { detail, .. } => detail.clone(),
                    ApiError::Internal(err) => {
                        tracing::error!(error = ?err, "chart run failed");
                        "internal server error".to_owned()
                    }
                };
                ChartEvent::Error {
                    status: e.status().as_u16(),
                    code: e.code().to_owned(),
                    detail,
                    node: None,
                    setting: None,
                }
            }
        }
    }

    /// The problem details of a failure before a file starts.
    fn api(self) -> ApiError {
        match self {
            Failure::Api(e) => e,
            Failure::Node(p) => ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "chart_failed",
                p.to_string(),
            ),
            Failure::Cancelled => ApiError::Internal(anyhow::anyhow!("the run was cancelled")),
        }
    }
}

/// A run that passed the checks: the bound spec, the node it stops at and
/// the selected samples of the sources it reads, in a snapshot.
struct Prepared {
    spec: Spec,
    graph: Graph,
    target: usize,
    partial: bool,
    sources: Vec<(String, Selected)>,
    catalogue: UnitCatalogue,
    /// What validation inferred for each node: the run takes the columns
    /// of a match input without frames from it.
    shapes: BTreeMap<String, chart::Shape>,
    snapshot: Transaction<'static, Postgres>,
    limits: Limits,
    /// The frames of the target, when it is a source ([`Selected::frames`]).
    frames: Option<usize>,
}

impl Prepared {
    fn node(&self) -> String {
        self.spec.nodes[self.target].id.clone()
    }

    fn total_samples(&self) -> usize {
        self.sources.iter().map(|(_, s)| s.samples()).sum()
    }
}

/// Starts a run. Errors in the request, the spec or the selection of the
/// sources are returned before streaming; later errors end the stream.
pub async fn run(pool: &PgPool, limits: Limits, req: RunChart) -> ApiResult<RunOutput> {
    if req.format.is_some()
        && (req.until.is_some() || req.preview || req.max_points.is_some() || req.view.is_some())
    {
        return Err(ApiError::bad_request(
            "format exports the data that reaches the visualization; \
             it does not go with until, preview, max_points or view",
        ));
    }
    if let Some(v) = &req.view {
        if req.until.is_none() {
            return Err(ApiError::bad_request(
                "view loads a part of the output of a node; it needs until",
            ));
        }
        view::check(v)?;
    }
    if req.max_points.is_some_and(|m| m < 2) {
        return Err(ApiError::bad_request("max_points must be at least 2"));
    }
    let prepared = prepare(pool, limits, &req).await?;
    match req.format {
        Some(format) => {
            // Nothing streams before the file starts, so a failure of the
            // evaluation is still a problem response. A client that goes
            // away drops this future, which ends the run.
            let (tree, _) = evaluate(prepared, &mut |_| true)
                .await
                .map_err(Failure::api)?;
            export::check(&tree, format)?;
            let (tx, rx) = mpsc::channel(8);
            // Rows and encoding are CPU work: off the async runtime.
            tokio::task::spawn_blocking(move || {
                if let Err(e) = export::write_blocking(&tree, format, &tx) {
                    tracing::error!(error = ?e, "chart export failed");
                    let _ = tx.blocking_send(Err(std::io::Error::other("internal server error")));
                }
            });
            Ok(RunOutput::File { stream: rx, format })
        }
        None => {
            let (tx, rx) = mpsc::channel(64);
            let max_points = req.max_points.unwrap_or(DEFAULT_MAX_POINTS);
            tokio::spawn(stream(pool.clone(), prepared, max_points, req.view, tx));
            Ok(RunOutput::Events(rx))
        }
    }
}

async fn prepare(pool: &PgPool, limits: Limits, req: &RunChart) -> ApiResult<Prepared> {
    let spec = Spec::from_json(&req.spec).map_err(|p| invalid_chart(&p))?;
    // A run that stops at a node does not need the visualization yet: the
    // chart editor previews nodes while the chart is being built.
    let graph = match &req.until {
        None => Graph::new(&spec),
        Some(_) => Graph::partial(&spec),
    }
    .map_err(|p| invalid_chart(&p))?;
    let target = match &req.until {
        None => graph
            .visualization()
            .expect("Graph::new has a visualization"),
        Some(id) => graph.index(id).ok_or_else(|| {
            invalid_chart(&[Problem::spec_setting(
                "until",
                format!("there is no node {id:?}"),
            )])
        })?,
    };
    let needed = graph.upstream(target);
    // A whole run needs a valid spec. A run that stops at a node (`until`)
    // needs the nodes it evaluates to be valid, and the spec itself.
    let blocks = |p: &Problem| {
        req.until.is_none()
            || p.node
                .as_ref()
                .and_then(|id| graph.index(id))
                .is_none_or(|i| needed.contains(&i))
    };
    let (spec, mut problems) = spec.bind_partly(&req.variables);
    problems.retain(|p| blocks(p));
    if !problems.is_empty() {
        return Err(invalid_chart(&problems));
    }

    let mut snapshot = super::snapshot(pool).await?;
    let mut env = ChartEnv::load(&mut snapshot, Some(&spec)).await?;
    let catalogue = env.catalogue.clone();
    let validation = chart::validate(&spec, &graph, &mut env, &catalogue);
    let shapes = validation.shapes;
    let mut problems = validation.problems;
    problems.retain(|p| blocks(p));
    if !problems.is_empty() {
        return Err(invalid_chart(&problems));
    }

    let mut sources = Vec::new();
    for &i in &needed {
        let node = &spec.nodes[i];
        if let NodeKind::Source(src) = &node.kind {
            let selected = select(&mut snapshot, &node.id, src, &limits, req.preview).await?;
            sources.push((node.id.clone(), selected));
        }
    }
    // The chart editor counts the frames of a source with a run up to it;
    // a part of its output (`view`) does not need them.
    let counted = sources
        .iter()
        .find(|(id, _)| req.view.is_none() && *id == spec.nodes[target].id);
    let frames = match counted {
        Some((_, selected)) => Some(selected.frames(&mut snapshot).await?),
        None => None,
    };
    Ok(Prepared {
        partial: req.preview || Some(target) != graph.visualization(),
        spec,
        graph,
        target,
        sources,
        catalogue,
        shapes,
        snapshot,
        limits,
        frames,
    })
}

/// Loads the sources of a prepared run, then ends its snapshot and
/// evaluates the nodes. `progress` gets the samples done over all sources
/// and returns whether anyone still waits; if not, the run stops
/// ([`Failure::Cancelled`]) and gives its connection back.
async fn evaluate(
    prepared: Prepared,
    progress: &mut (dyn FnMut(usize) -> bool + Send),
) -> Result<(Tree, BTreeMap<String, Excluded>), Failure> {
    let Prepared {
        spec,
        graph,
        target,
        sources,
        catalogue,
        shapes,
        mut snapshot,
        limits,
        ..
    } = prepared;
    let mut budget = Budget::new(limits.max_points);
    let mut trees = BTreeMap::new();
    let mut excluded = BTreeMap::new();
    let mut before = 0;
    for (id, selected) in sources {
        let samples = selected.samples();
        let Some(loaded) = selected
            .load(&mut snapshot, &limits, &mut budget, &mut |done| {
                progress(before + done)
            })
            .await?
        else {
            return Err(Failure::Cancelled);
        };
        before += samples;
        trees.insert(id.clone(), loaded.tree);
        excluded.insert(id, loaded.excluded);
    }
    // Everything is read: end the snapshot before the evaluation.
    snapshot.rollback().await?;
    if !progress(before) {
        return Err(Failure::Cancelled);
    }

    let until = spec.nodes[target].id.clone();
    let tree = tokio::task::spawn_blocking(move || {
        eval::run_with(
            &spec,
            &graph,
            trees,
            Some(&until),
            &catalogue,
            limits.max_points,
            &shapes,
        )
    })
    .await
    .map_err(|e| Failure::Api(ApiError::Internal(e.into())))?
    .map_err(Failure::Node)?;
    Ok((tree, excluded))
}

/// The NDJSON events of a run.
async fn stream(
    pool: PgPool,
    prepared: Prepared,
    max_points: usize,
    view: Option<ViewRequest>,
    tx: mpsc::Sender<ChartEvent>,
) {
    let node = prepared.node();
    let partial = prepared.partial;
    let total = prepared.total_samples();
    let target = &prepared.spec.nodes[prepared.target].id;
    let start = ChartEvent::Start {
        node: node.clone(),
        partial,
        sources: prepared
            .sources
            .iter()
            .map(|(id, s)| SourceSamples {
                id: id.clone(),
                samples: s.samples(),
                frames: prepared.frames.filter(|_| id == target),
            })
            .collect(),
        total_samples: total,
    };
    if tx.send(start).await.is_err() {
        return;
    }
    let (line, annotations) = match &prepared.spec.nodes[prepared.target].kind {
        NodeKind::Line(LineChart { y, annotations, .. }) => (y.value().cloned(), *annotations),
        _ => (None, false),
    };
    // The role `x` of a line or scatter that shows attachments.
    let attached_x = match &prepared.spec.nodes[prepared.target].kind {
        NodeKind::Line(LineChart {
            x,
            attachments: true,
            ..
        })
        | NodeKind::Scatter(ScatterChart {
            x,
            attachments: true,
            ..
        }) => x.value().cloned(),
        _ => None,
    };
    let progress_tx = tx.clone();
    let result = evaluate(prepared, &mut |done| {
        // Progress is best effort: a slow reader skips some. A closed
        // channel means the client went away, which cancels the run.
        !matches!(
            progress_tx.try_send(ChartEvent::Progress { done, total }),
            Err(mpsc::error::TrySendError::Closed(_))
        )
    })
    .await;
    let event = match (result, view) {
        (Ok((tree, excluded)), Some(view)) => {
            // Hashing and slicing walk the whole tree: off the async runtime.
            let sliced = tokio::task::spawn_blocking(move || view::part(&tree, &view)).await;
            match sliced {
                Ok(Ok((fingerprint, Part::Level(level)))) => ChartEvent::Level {
                    node,
                    fingerprint,
                    level,
                    excluded,
                },
                Ok(Ok((fingerprint, Part::Points(points)))) => ChartEvent::Points {
                    node,
                    fingerprint,
                    points,
                },
                Ok(Err(e)) => {
                    let _ = tx.send(Failure::Api(e).event()).await;
                    return;
                }
                Err(e) => {
                    let _ = tx
                        .send(Failure::Api(ApiError::Internal(e.into())).event())
                        .await;
                    return;
                }
            }
        }
        (Ok((mut tree, excluded)), None) => {
            let annotations = if annotations {
                match annotations::covering(&pool, &tree).await {
                    Ok(a) => Some(a),
                    Err(e) => {
                        let _ = tx.send(Failure::Api(e).event()).await;
                        return;
                    }
                }
            } else {
                None
            };
            let attachments = match &attached_x {
                Some(x) => match attachments::placed(&pool, &tree, x).await {
                    Ok(a) => Some(a),
                    Err(e) => {
                        let _ = tx.send(Failure::Api(e).event()).await;
                        return;
                    }
                },
                None => None,
            };
            // Downsampling and converting a large result take a while:
            // off the async runtime, like the evaluation.
            let converted = tokio::task::spawn_blocking(move || {
                if let Some(y) = &line {
                    for_each_frame(&mut tree, &mut |f| display::downsample(f, y, max_points));
                }
                (&tree).into()
            })
            .await;
            let tree = match converted {
                Ok(tree) => tree,
                Err(e) => {
                    let _ = tx
                        .send(Failure::Api(ApiError::Internal(e.into())).event())
                        .await;
                    return;
                }
            };
            ChartEvent::Result {
                node,
                partial,
                tree,
                excluded,
                annotations,
                attachments,
            }
        }
        (Err(Failure::Cancelled), _) => return,
        (Err(f), _) => {
            let _ = tx.send(f.event()).await;
            return;
        }
    };
    if tx.send(event).await.is_ok() {
        let _ = tx.send(ChartEvent::Done).await;
    }
}

fn for_each_frame(tree: &mut Tree, f: &mut dyn FnMut(&mut chart::Frame)) {
    match tree {
        Tree::Frames(frames) => frames.iter_mut().for_each(f),
        Tree::Groups(groups) => groups
            .iter_mut()
            .for_each(|g| for_each_frame(&mut g.tree, f)),
    }
}

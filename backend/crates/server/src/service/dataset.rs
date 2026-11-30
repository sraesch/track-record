//! The samples a chart source reads (FR-9, FR-11, FR-12, FR-14): the run
//! filter selects runs and case executions, invalid runs and warmup samples
//! are left out unless asked for, superseded case executions never count,
//! and devices and parameters are read after aliases.
//!
//! The analysis endpoints that also used it are gone (#37); the sources of
//! charts (`service::charts::source`) evaluate their metric on these
//! samples.

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::Value;
use sqlx::{PgConnection, Postgres, QueryBuilder};
use track_record_core::dsl::eval::EvalError;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::db::RunStatus;
use crate::error::{ApiError, ApiResult};
use crate::service::query::Aliases;
use crate::service::runs::{
    AssetRef, RunFilter, SutVersion, push_case_execution_conditions, push_latest_runs_condition,
    push_run_level_conditions, test_case_assets,
};

/// Most samples one source may read; narrow the filter beyond that.
pub const MAX_SAMPLES: i64 = 2_000_000;
/// Samples whose inputs are loaded and evaluated at a time.
pub const CHUNK: usize = 2_000;

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct RunRef {
    pub id: Uuid,
    /// Measured start time.
    pub started_at: DateTime<Utc>,
    pub status: RunStatus,
    pub is_valid: bool,
    pub sut_version: SutVersion,
    pub shared_environment_id: i64,
}

/// Samples left out because the metric does not apply to them.
#[derive(Debug, Clone, Default, Serialize, ToSchema)]
pub struct Excluded {
    /// Samples without an input of the expression (not measured).
    pub missing: usize,
    /// Samples whose inputs do not fit the expression (e.g. units).
    pub errors: usize,
    /// The first such error, for diagnosis.
    pub first_error: Option<String>,
}

impl Excluded {
    pub fn record(&mut self, e: &EvalError) {
        match e {
            EvalError::Missing(_) => self.missing += 1,
            EvalError::Data(m) => {
                self.errors += 1;
                if self.first_error.is_none() {
                    self.first_error = Some(m.clone());
                }
            }
        }
    }
}

// Data set ------------------------------------------------------------------------------

#[derive(Debug, Clone)]
pub struct TestCaseRow {
    pub id: i64,
    pub scenario: String,
    pub scenario_version: i32,
    pub scenario_version_id: i64,
    /// Parameters after aliases.
    pub parameters: serde_json::Map<String, Value>,
    pub parameter_units: serde_json::Map<String, Value>,
    pub assets: Vec<AssetRef>,
}

#[derive(Debug, Clone)]
pub struct SampleRow {
    pub run_id: Uuid,
    pub case_execution_id: Uuid,
    pub test_case_id: i64,
    /// Device name after aliases.
    pub client_device: String,
    pub device_environment_id: i64,
    pub sample_id: Uuid,
    pub repetition: i32,
    pub is_warmup: bool,
}

/// The samples selected by a filter with their runs and test cases, in run
/// order (measured start time).
#[derive(Debug, Clone, Default)]
pub struct Dataset {
    pub runs: HashMap<Uuid, RunRef>,
    pub test_cases: HashMap<i64, TestCaseRow>,
    pub samples: Vec<SampleRow>,
}

/// The samples of `filter`, at most `max_samples` (more is an error that
/// asks to narrow the filter).
pub async fn load_dataset(
    conn: &mut PgConnection,
    filter: &RunFilter,
    include_warmup: bool,
    aliases: &Aliases,
    max_samples: i64,
) -> ApiResult<Dataset> {
    if filter.limit.is_some() || filter.cursor.is_some() {
        return Err(ApiError::bad_request(
            "limit and cursor apply to the run list, not to a chart source",
        ));
    }
    let filter = &filter.resolve(conn).await?;
    let mut q = QueryBuilder::<Postgres>::new(
        "SELECT r.id, ce.id, ce.test_case_id, cd.name, ce.device_environment_id, \
                sa.id, sa.repetition, sa.is_warmup \
         FROM run r \
         JOIN suite_version sv ON sv.id = r.suite_version_id \
         JOIN suite s ON s.id = sv.suite_id \
         JOIN sut_version sut ON sut.id = r.sut_version_id \
         JOIN current_case_execution ce ON ce.run_id = r.id \
         JOIN test_case tc ON tc.id = ce.test_case_id \
         JOIN scenario_version scv ON scv.id = tc.scenario_version_id \
         JOIN scenario sc ON sc.id = scv.scenario_id \
         JOIN client_device cd ON cd.id = ce.client_device_id \
         JOIN sample sa ON sa.case_execution_id = ce.id \
         WHERE true",
    );
    push_run_level_conditions(&mut q, filter);
    push_case_execution_conditions(&mut q, filter, aliases)?;
    push_latest_runs_condition(&mut q, filter, aliases)?;
    if !include_warmup {
        q.push(" AND NOT sa.is_warmup");
    }
    q.push(" ORDER BY r.started_at, r.id, ce.id, sa.repetition LIMIT ")
        .push_bind(max_samples + 1);
    let rows: Vec<(Uuid, Uuid, i64, String, i64, Uuid, i32, bool)> =
        q.build_query_as().fetch_all(&mut *conn).await?;
    if rows.len() as i64 > max_samples {
        return Err(ApiError::invalid(format!(
            "the filter selects more than {max_samples} samples; narrow it"
        )));
    }

    let run_ids: Vec<Uuid> = unique(rows.iter().map(|r| r.0));
    let test_case_ids: Vec<i64> = unique(rows.iter().map(|r| r.2));
    let runs = load_runs(&mut *conn, &run_ids).await?;
    let test_cases = load_test_cases(conn, &test_case_ids, aliases).await?;
    let samples = rows
        .into_iter()
        .map(
            |(
                run_id,
                case_execution_id,
                test_case_id,
                device,
                device_environment_id,
                sample_id,
                repetition,
                is_warmup,
            )| {
                SampleRow {
                    run_id,
                    case_execution_id,
                    test_case_id,
                    client_device: aliases.resolve_device(&device),
                    device_environment_id,
                    sample_id,
                    repetition,
                    is_warmup,
                }
            },
        )
        .collect();
    Ok(Dataset {
        runs,
        test_cases,
        samples,
    })
}

fn unique<T: std::hash::Hash + Eq + Copy>(items: impl Iterator<Item = T>) -> Vec<T> {
    let mut seen = HashSet::new();
    items.filter(|i| seen.insert(*i)).collect()
}

async fn load_runs(
    executor: impl sqlx::PgExecutor<'_>,
    ids: &[Uuid],
) -> ApiResult<HashMap<Uuid, RunRef>> {
    let rows: Vec<(
        Uuid,
        DateTime<Utc>,
        RunStatus,
        bool,
        i64,
        i64,
        String,
        Option<String>,
        Option<String>,
        Option<String>,
    )> = sqlx::query_as(
        "SELECT r.id, r.started_at, r.status, r.is_valid, r.shared_environment_id, \
                sut.id, sut.commit, sut.branch, sut.build_config, sut.tag \
         FROM run r JOIN sut_version sut ON sut.id = r.sut_version_id WHERE r.id = ANY($1)",
    )
    .bind(ids)
    .fetch_all(executor)
    .await?;
    Ok(rows
        .into_iter()
        .map(
            |(
                id,
                started_at,
                status,
                is_valid,
                shared_environment_id,
                sut,
                commit,
                branch,
                build_config,
                tag,
            )| {
                (
                    id,
                    RunRef {
                        id,
                        started_at,
                        status,
                        is_valid,
                        shared_environment_id,
                        sut_version: SutVersion {
                            id: sut,
                            commit,
                            branch,
                            build_config,
                            tag,
                        },
                    },
                )
            },
        )
        .collect())
}

async fn load_test_cases(
    conn: &mut PgConnection,
    ids: &[i64],
    aliases: &Aliases,
) -> ApiResult<HashMap<i64, TestCaseRow>> {
    let rows: Vec<(i64, String, i32, i64, Value, Value)> = sqlx::query_as(
        "SELECT tc.id, sc.name, scv.version, scv.id, tc.parameters, tc.parameter_units \
         FROM test_case tc JOIN scenario_version scv ON scv.id = tc.scenario_version_id \
         JOIN scenario sc ON sc.id = scv.scenario_id WHERE tc.id = ANY($1)",
    )
    .bind(ids)
    .fetch_all(&mut *conn)
    .await?;
    let mut assets = test_case_assets(&mut *conn, ids).await?;
    Ok(rows
        .into_iter()
        .map(
            |(id, scenario, scenario_version, scenario_version_id, parameters, units)| {
                let object = |v: Value| match v {
                    Value::Object(m) => m,
                    _ => serde_json::Map::new(),
                };
                (
                    id,
                    TestCaseRow {
                        id,
                        scenario,
                        scenario_version,
                        scenario_version_id,
                        parameters: object(aliases.resolve_parameters(&parameters)),
                        parameter_units: object(units),
                        assets: assets.remove(&id).unwrap_or_default(),
                    },
                )
            },
        )
        .collect())
}

//! The annotations a line shows (FR-18, docs/rest/chart-spec.md,
//! "Visualizations"): those of the runs, the test cases and the time range its
//! points cover. Nodes do no I/O, so the service adds them to the result of a
//! run whose line asks for them (`annotations: true`).
//!
//! What a result covers is read from its attributes: `run.id` and
//! `test_case.id` of its groups, frames and points, and the range of
//! `run.started_at`. `test_case.id` is the same for all samples of a case
//! in a run, so it outlasts a reduce that `case_execution.id` may not. Annotations are
//! not results, so they are read after the snapshot of the sources ends.

use chrono::{DateTime, Utc};
use sqlx::PgPool;
use track_record_core::chart::{AttrValue, Attributes, Tree};
use uuid::Uuid;

use crate::error::ApiResult;
use crate::service::annotations::Annotation;

/// What a result covers.
#[derive(Debug, Default)]
struct Covered {
    runs: Vec<Uuid>,
    test_cases: Vec<i64>,
    from: Option<DateTime<Utc>>,
    to: Option<DateTime<Utc>>,
}

impl Covered {
    fn add(&mut self, attrs: &Attributes) {
        for (name, attr) in attrs {
            self.attribute(name, &attr.value);
        }
    }

    fn attribute(&mut self, name: &str, value: &AttrValue) {
        let uuid = || match value {
            AttrValue::Text(s) => Uuid::parse_str(s).ok(),
            _ => None,
        };
        match (name, value) {
            ("run.id", _) => self.runs.extend(uuid()),
            ("test_case.id", AttrValue::Number(n)) => self.test_cases.extend(n.as_i64()),
            ("run.started_at", AttrValue::Time(t)) => {
                self.from = Some(self.from.map_or(*t, |f| f.min(*t)));
                self.to = Some(self.to.map_or(*t, |f| f.max(*t)));
            }
            _ => {}
        }
    }

    fn walk(&mut self, tree: &Tree) {
        match tree {
            Tree::Frames(frames) => {
                for f in frames {
                    self.add(&f.attrs);
                    for p in f.point_attrs.iter().flatten() {
                        self.add(p);
                    }
                }
            }
            Tree::Groups(groups) => {
                for g in groups {
                    for (name, attr) in &g.key {
                        if let Some(attr) = attr {
                            self.attribute(name, &attr.value);
                        }
                    }
                    self.walk(&g.tree);
                }
            }
        }
    }
}

/// The annotations of the runs, test cases and time range that `tree`
/// covers, ordered by when they occurred (or were written).
pub async fn covering(pool: &PgPool, tree: &Tree) -> ApiResult<Vec<Annotation>> {
    let mut covered = Covered::default();
    covered.walk(tree);
    covered.runs.sort_unstable();
    covered.runs.dedup();
    covered.test_cases.sort_unstable();
    covered.test_cases.dedup();
    if covered.runs.is_empty() && covered.test_cases.is_empty() && covered.from.is_none() {
        return Ok(Vec::new());
    }
    // As the trend view reads them (ADR 0009); a range without points
    // matches no time.
    let rows = sqlx::query_as::<_, Annotation>(
        "SELECT id, run_id, test_case_id, occurred_at, body, created_at, updated_at \
         FROM annotation \
         WHERE run_id = ANY($1) \
            OR test_case_id = ANY($2) \
            OR (occurred_at >= $3 AND occurred_at <= $4) \
         ORDER BY coalesce(occurred_at, created_at), id",
    )
    .bind(&covered.runs)
    .bind(&covered.test_cases)
    .bind(covered.from)
    .bind(covered.to)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

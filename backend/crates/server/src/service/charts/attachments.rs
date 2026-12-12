//! The attachments a line or scatter shows (ADR 0030, docs/rest/chart-spec.md,
//! "Visualizations"): those of the samples its frames and points come from,
//! at their place on `x`. Nodes do no I/O, so the service adds them to the
//! result of a run whose visualization asks for them (`attachments: true`).
//!
//! An attachment has a place where the role `x` names a column that keeps
//! the x-dimension of a series and its metadata has a quantity under that
//! dimension whose unit converts to the column's. The column's unit is the
//! axis unit by then, so places are in the numbers the chart draws. A frame
//! that merged samples (a reduce over them) has no `sample.id` and shows
//! none. Attachments are not results; they are read after the snapshot of
//! the sources ends, like annotations.

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;
use sqlx::PgPool;
use track_record_core::attachment;
use track_record_core::chart::frame::{AttrValue, Attributes, Frame, Tree};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::error::ApiResult;
use crate::service::catalog;
use crate::service::runs::AttachmentMeta;

/// An attachment with its places on the x-axis of a chart.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ChartAttachment {
    pub attachment: AttachmentMeta,
    /// One per x column of its sample's frames that it sits on.
    pub places: Vec<AttachmentPlace>,
}

/// A place on the x-axis: on the lines or dots of the attachment's sample
/// whose `x` column has this dimension and unit.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct AttachmentPlace {
    /// The x-dimension of the column (`time`, `bytes`, ...).
    pub dimension: String,
    /// The unit of the column, the axis unit.
    pub unit: String,
    pub x: f64,
}

/// The x columns per sample: (dimension, unit).
type Covered = BTreeMap<Uuid, BTreeSet<(String, String)>>;

fn sample_id(attrs: &Attributes) -> Option<Uuid> {
    match &attrs.get("sample.id")?.value {
        AttrValue::Text(s) => Uuid::parse_str(s).ok(),
        _ => None,
    }
}

fn walk(tree: &Tree, x: &str, covered: &mut Covered) {
    match tree {
        Tree::Frames(frames) => frames.iter().for_each(|f| frame(f, x, covered)),
        Tree::Groups(groups) => groups.iter().for_each(|g| walk(&g.tree, x, covered)),
    }
}

fn frame(f: &Frame, x: &str, covered: &mut Covered) {
    let Some(column) = f.columns.iter().find(|c| c.name == x) else {
        return;
    };
    if column.dimension.is_empty() {
        return;
    }
    let key = (column.dimension.clone(), column.unit.clone());
    let mut add = |id| {
        covered.entry(id).or_default().insert(key.clone());
    };
    // A point's own attribute counts over the frame's.
    let frame_sample = sample_id(&f.attrs);
    match &f.point_attrs {
        Some(points) => {
            for p in points {
                if let Some(id) = sample_id(p).or(frame_sample) {
                    add(id);
                }
            }
        }
        None => {
            if let Some(id) = frame_sample {
                add(id);
            }
        }
    }
}

/// The attachments with a place on the x column `x` of the frames in
/// `tree`, by sample and upload time.
pub async fn placed(pool: &PgPool, tree: &Tree, x: &str) -> ApiResult<Vec<ChartAttachment>> {
    let mut covered = Covered::new();
    walk(tree, x, &mut covered);
    if covered.is_empty() {
        return Ok(Vec::new());
    }
    let samples: Vec<Uuid> = covered.keys().copied().collect();
    let rows: Vec<AttachmentMeta> = sqlx::query_as(
        "SELECT id, run_id, case_execution_id, sample_id, file_name, content_type, size_bytes, \
                encode(sha256, 'hex') AS sha256, created_at, metadata \
         FROM attachment WHERE sample_id = ANY($1) AND metadata <> '{}' \
         ORDER BY sample_id, created_at, id",
    )
    .bind(&samples)
    .fetch_all(pool)
    .await?;
    if rows.is_empty() {
        return Ok(Vec::new());
    }
    let catalogue = catalog::unit_catalogue(pool).await?;
    Ok(rows
        .into_iter()
        .filter_map(|a| {
            let columns = covered.get(&a.sample_id?)?;
            let places: Vec<AttachmentPlace> = columns
                .iter()
                .filter_map(|(dimension, unit)| {
                    attachment::position(&a.metadata, dimension, unit, &catalogue).map(|x| {
                        AttachmentPlace {
                            dimension: dimension.clone(),
                            unit: unit.clone(),
                            x,
                        }
                    })
                })
                .collect();
            (!places.is_empty()).then_some(ChartAttachment {
                attachment: a,
                places,
            })
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use track_record_core::chart::frame::{Attr, Column};

    use super::*;

    fn attrs(sample: Option<Uuid>) -> Attributes {
        let mut a = Attributes::new();
        if let Some(id) = sample {
            a.insert(
                "sample.id".to_owned(),
                Attr::new(AttrValue::Text(id.to_string())),
            );
        }
        a
    }

    #[test]
    fn covers_samples_of_frames_and_points_with_an_x_dimension() {
        let (s1, s2, s3) = (Uuid::from_u128(1), Uuid::from_u128(2), Uuid::from_u128(3));
        let series = Frame::new(
            attrs(Some(s1)),
            vec![Column::x("ms", "time"), Column::new("y", "fps")],
            vec![vec![Some(1.0)], vec![Some(2.0)]],
        );
        let mut concatenated = Frame::new(
            attrs(None),
            vec![Column::x("B", "transferred"), Column::new("y", "")],
            vec![vec![Some(1.0), Some(2.0)], vec![Some(1.0), Some(2.0)]],
        );
        concatenated.point_attrs = Some(vec![attrs(Some(s2)), attrs(Some(s3))]);
        // No dimension: a scalar against an attribute, or a reduced frame.
        let scalar = Frame::new(
            attrs(Some(Uuid::from_u128(4))),
            vec![Column::new("x", "s")],
            vec![vec![Some(1.0)]],
        );
        let merged = Frame::new(
            attrs(None),
            vec![Column::x("ms", "time")],
            vec![vec![Some(1.0)]],
        );
        let tree = Tree::Frames(vec![series, concatenated, scalar, merged]);
        let mut covered = Covered::new();
        walk(&tree, "x", &mut covered);
        let key = |d: &str, u: &str| BTreeSet::from([(d.to_owned(), u.to_owned())]);
        assert_eq!(
            covered,
            Covered::from([
                (s1, key("time", "ms")),
                (s2, key("transferred", "B")),
                (s3, key("transferred", "B")),
            ])
        );
        // Another role on x finds nothing.
        let mut none = Covered::new();
        walk(&tree, "y", &mut none);
        assert!(none.is_empty());
    }
}

//! Parts of the output of a node (ADR 0027): the preview in the chart
//! editor loads a page of one level, or a page of the points of one frame,
//! instead of the whole tree. The server keeps nothing between requests:
//! each part evaluates the chart again, and a fingerprint of the output
//! tells a follow-up request whether the data changed in between.

use std::collections::BTreeSet;
use std::hash::{DefaultHasher, Hash, Hasher};

use axum::http::StatusCode;
use track_record_core::chart::frame::common_attributes;
use track_record_core::chart::{Attr, Attributes, Frame, Tree};

use super::model::{
    ChartLevel, ChartPoints, LevelFrame, LevelGroup, ViewRequest, attr_json, attr_value,
    chart_columns, chart_point, key_values,
};
use crate::error::{ApiError, ApiResult};

/// Children or points of a part unless the request says otherwise.
pub const DEFAULT_LIMIT: usize = 100;
/// Most children or points of a part.
pub const MAX_LIMIT: usize = 1000;

/// A part of the output of a node.
#[derive(Debug)]
pub enum Part {
    Level(ChartLevel),
    Points(ChartPoints),
}

/// Checks what can be checked before the run: the page size.
pub fn check(req: &ViewRequest) -> ApiResult<()> {
    match req.limit {
        Some(limit) if !(1..=MAX_LIMIT).contains(&limit) => Err(ApiError::bad_request(format!(
            "view.limit is {limit}; it must be 1 to {MAX_LIMIT}"
        ))),
        _ => Ok(()),
    }
}

/// The part of `tree` that `req` asks for. Fails with 409
/// `preview_changed` if the request names another fingerprint, and with
/// 400 if its path or frame does not exist.
pub fn part(tree: &Tree, req: &ViewRequest) -> ApiResult<(String, Part)> {
    let print = fingerprint(tree);
    if req.fingerprint.as_ref().is_some_and(|f| *f != print) {
        return Err(ApiError::new(
            StatusCode::CONFLICT,
            "preview_changed",
            "the output of the node changed since the preview was loaded; load it again",
        ));
    }
    let limit = req.limit.unwrap_or(DEFAULT_LIMIT);
    let (level, above) = level_at(tree, &req.path)?;
    let part = match req.frame {
        None => Part::Level(page(level, &above, req.offset, limit, true)),
        Some(index) => {
            let Tree::Frames(frames) = level else {
                return Err(ApiError::bad_request(
                    "view.frame names a frame, but the level holds groups",
                ));
            };
            let frame = frames.get(index).ok_or_else(|| {
                ApiError::bad_request(format!(
                    "view.frame is {index}; the level has {} frames",
                    frames.len()
                ))
            })?;
            Part::Points(points(frame, req.offset, limit))
        }
    };
    Ok((print, part))
}

/// The level at `path`, with the attributes shown above it: what the
/// levels on the way share and the keys of the groups on the path.
fn level_at<'a>(tree: &'a Tree, path: &[usize]) -> ApiResult<(&'a Tree, BTreeSet<String>)> {
    let mut above = BTreeSet::new();
    let mut level = tree;
    for (depth, &i) in path.iter().enumerate() {
        let Tree::Groups(groups) = level else {
            return Err(ApiError::bad_request(format!(
                "view.path[{depth}] goes below a level of frames"
            )));
        };
        above.extend(shared(level, &above).into_keys());
        let group = groups.get(i).ok_or_else(|| {
            ApiError::bad_request(format!(
                "view.path[{depth}] is {i}; the level has {} groups",
                groups.len()
            ))
        })?;
        above.extend(group.key.iter().map(|(name, _)| name.clone()));
        level = &group.tree;
    }
    Ok((level, above))
}

/// Attributes that every frame of `level` has with one value, except
/// those in `above`. None for fewer than two frames: a single frame shows
/// its own.
fn shared(level: &Tree, above: &BTreeSet<String>) -> Attributes {
    let frames = level.frames();
    if frames.len() < 2 {
        return Attributes::new();
    }
    let mut common = common_attributes(frames);
    common.retain(|name, _| !above.contains(name));
    common
}

fn frame_count(tree: &Tree) -> usize {
    match tree {
        Tree::Frames(frames) => frames.len(),
        Tree::Groups(groups) => groups.iter().map(|g| frame_count(&g.tree)).sum(),
    }
}

/// A page of the children of `level`. With `nest`, the first group of the
/// first page carries the first page of its own level, down the tree.
fn page(
    level: &Tree,
    above: &BTreeSet<String>,
    offset: usize,
    limit: usize,
    nest: bool,
) -> ChartLevel {
    let shared = shared(level, above);
    let mut below = above.clone();
    below.extend(shared.keys().cloned());
    let mut out = ChartLevel {
        total: 0,
        offset,
        frame_count: frame_count(level),
        shared: shared
            .iter()
            .map(|(k, v)| (k.clone(), attr_json(v)))
            .collect(),
        groups: None,
        frames: None,
    };
    match level {
        Tree::Groups(groups) => {
            out.total = groups.len();
            out.groups = Some(
                groups
                    .iter()
                    .enumerate()
                    .skip(offset)
                    .take(limit)
                    .map(|(i, g)| LevelGroup {
                        key: key_values(&g.key),
                        groups: match &g.tree {
                            Tree::Groups(inner) => inner.len(),
                            Tree::Frames(_) => 0,
                        },
                        frame_count: frame_count(&g.tree),
                        level: (nest && i == 0).then(|| {
                            let mut inner = below.clone();
                            inner.extend(g.key.iter().map(|(name, _)| name.clone()));
                            Box::new(page(&g.tree, &inner, 0, limit, true))
                        }),
                    })
                    .collect(),
            );
        }
        Tree::Frames(frames) => {
            out.total = frames.len();
            out.frames = Some(
                frames
                    .iter()
                    .enumerate()
                    .skip(offset)
                    .take(limit)
                    .map(|(index, f)| LevelFrame {
                        index,
                        attributes: f
                            .attrs
                            .iter()
                            .filter(|(name, _)| !below.contains(*name))
                            .map(|(k, v)| (k.clone(), attr_json(v)))
                            .collect(),
                        columns: chart_columns(f),
                        points: f.len(),
                        input: f.input.clone(),
                    })
                    .collect(),
            );
        }
    }
    out
}

fn points(frame: &Frame, offset: usize, limit: usize) -> ChartPoints {
    let end = frame.len().min(offset.saturating_add(limit));
    ChartPoints {
        total: frame.len(),
        offset,
        columns: chart_columns(frame),
        points: (offset.min(end)..end)
            .map(|i| chart_point(frame, i))
            .collect(),
    }
}

/// A hash of everything a preview shows of `tree`: groups and keys,
/// attributes, columns, values and the attributes of points. Equal trees
/// give equal fingerprints on every server of one version.
pub fn fingerprint(tree: &Tree) -> String {
    let mut h = DefaultHasher::new();
    hash_tree(tree, &mut h);
    format!("{:016x}", h.finish())
}

fn hash_tree(tree: &Tree, h: &mut DefaultHasher) {
    match tree {
        Tree::Groups(groups) => {
            (0u8, groups.len()).hash(h);
            for g in groups {
                g.key.len().hash(h);
                for (name, a) in &g.key {
                    name.hash(h);
                    a.as_ref().map(attr_text).hash(h);
                }
                hash_tree(&g.tree, h);
            }
        }
        Tree::Frames(frames) => {
            (1u8, frames.len()).hash(h);
            for f in frames {
                hash_attributes(&f.attrs, h);
                f.columns.len().hash(h);
                for c in &f.columns {
                    (&c.name, &c.unit, &c.dimension).hash(h);
                }
                for column in &f.values {
                    column.len().hash(h);
                    for v in column {
                        v.map(f64::to_bits).hash(h);
                    }
                }
                match &f.point_attrs {
                    None => 0u8.hash(h),
                    Some(points) => {
                        (1u8, points.len()).hash(h);
                        points.iter().for_each(|p| hash_attributes(p, h));
                    }
                }
                f.input.hash(h);
            }
        }
    }
}

fn hash_attributes(attrs: &Attributes, h: &mut DefaultHasher) {
    attrs.len().hash(h);
    for (name, a) in attrs {
        name.hash(h);
        attr_text(a).hash(h);
    }
}

fn attr_text(a: &Attr) -> (String, &str) {
    (attr_value(&a.value).to_string(), a.unit.as_str())
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use track_record_core::chart::{AttrValue, Column, Group};

    use super::*;
    use crate::service::charts::model::AttrJson;

    fn text(v: &str) -> Attr {
        Attr::new(AttrValue::Text(v.into()))
    }

    /// A sample of `run` on `device` with one point per value.
    fn sample(run: &str, device: &str, ys: &[f64]) -> Frame {
        let attrs = Attributes::from([
            ("suite.name".into(), text("nightly")),
            ("device.name".into(), text(device)),
            ("run.id".into(), text(run)),
        ]);
        Frame::new(
            attrs,
            vec![Column::new("y", "ms")],
            vec![ys.iter().map(|y| Some(*y)).collect()],
        )
    }

    fn group(device: &str, frames: Vec<Frame>) -> Group {
        Group {
            key: vec![("device.name".into(), Some(text(device)))],
            tree: Tree::Frames(frames),
        }
    }

    fn tree() -> Tree {
        Tree::Groups(vec![
            group(
                "pixel",
                vec![
                    sample("r1", "pixel", &[1.0, 2.0]),
                    sample("r2", "pixel", &[3.0]),
                ],
            ),
            group("mac", vec![sample("r3", "mac", &[4.0])]),
        ])
    }

    fn names(attrs: &BTreeMap<String, AttrJson>) -> Vec<&str> {
        attrs.keys().map(String::as_str).collect()
    }

    fn level(req: ViewRequest) -> ChartLevel {
        match part(&tree(), &req).unwrap().1 {
            Part::Level(level) => level,
            Part::Points(_) => panic!("points"),
        }
    }

    #[test]
    fn the_root_carries_the_first_path_and_hoists_shared_attributes() {
        let root = level(ViewRequest::default());
        assert_eq!((root.total, root.offset, root.frame_count), (2, 0, 3));
        assert_eq!(names(&root.shared), ["suite.name"]);
        let groups = root.groups.unwrap();
        assert_eq!((groups[0].groups, groups[0].frame_count), (0, 2));
        assert!(groups[1].level.is_none(), "only the first group is nested");
        let first = groups[0].level.as_ref().unwrap();
        // device.name is the key, suite.name is shown above, run.id differs.
        assert!(first.shared.is_empty());
        let frames = first.frames.as_ref().unwrap();
        assert_eq!(names(&frames[0].attributes), ["run.id"]);
        assert_eq!((frames[1].index, frames[1].points), (1, 1));
    }

    #[test]
    fn a_level_is_paged_and_knows_what_is_shown_above() {
        let page = level(ViewRequest {
            path: vec![1],
            ..Default::default()
        });
        assert_eq!(page.total, 1);
        // A single frame shows all its attributes but those above.
        let frames = page.frames.unwrap();
        assert_eq!(names(&frames[0].attributes), ["run.id"]);

        let page = level(ViewRequest {
            path: vec![0],
            offset: 1,
            limit: Some(5),
            ..Default::default()
        });
        assert_eq!((page.total, page.offset), (2, 1));
        assert_eq!(page.frames.unwrap()[0].index, 1);
    }

    #[test]
    fn points_of_a_frame_come_in_pages() {
        let req = ViewRequest {
            path: vec![0],
            frame: Some(0),
            offset: 1,
            limit: Some(1),
            ..Default::default()
        };
        let Part::Points(points) = part(&tree(), &req).unwrap().1 else {
            panic!("a level");
        };
        assert_eq!((points.total, points.offset), (2, 1));
        assert_eq!(points.points.len(), 1);
        assert_eq!(points.points[0].values, [Some(2.0)]);
    }

    #[test]
    fn a_changed_output_or_a_missing_part_is_an_error() {
        let (print, _) = part(&tree(), &ViewRequest::default()).unwrap();
        assert_eq!(print, fingerprint(&tree()), "the same tree, the same print");
        let mut changed = tree();
        if let Tree::Groups(groups) = &mut changed {
            groups[1].tree = Tree::Frames(vec![sample("r3", "mac", &[5.0])]);
        }
        let req = ViewRequest {
            fingerprint: Some(print),
            ..Default::default()
        };
        let err = part(&changed, &req).unwrap_err();
        assert_eq!(
            (err.status(), err.code()),
            (StatusCode::CONFLICT, "preview_changed")
        );

        let req = ViewRequest {
            path: vec![7],
            ..Default::default()
        };
        assert_eq!(
            part(&tree(), &req).unwrap_err().status(),
            StatusCode::BAD_REQUEST
        );
        let req = ViewRequest {
            frame: Some(0),
            ..Default::default()
        };
        assert_eq!(
            part(&tree(), &req).unwrap_err().status(),
            StatusCode::BAD_REQUEST
        );
        assert!(
            check(&ViewRequest {
                limit: Some(0),
                ..Default::default()
            })
            .is_err()
        );
        assert!(
            check(&ViewRequest {
                limit: Some(1001),
                ..Default::default()
            })
            .is_err()
        );
    }
}

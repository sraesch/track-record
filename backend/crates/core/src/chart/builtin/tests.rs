//! The built-in charts are valid, keep the rules of the analysis views by
//! how they are built, and never pool the samples of two runs.

use std::collections::BTreeMap;

use chrono::{TimeZone, Utc};
use serde_json::{Value, json};

use super::*;
use crate::chart::eval;
use crate::chart::frame::{Attr, AttrValue, Attributes, Column, Frame, Tree};
use crate::chart::graph::Graph;
use crate::chart::infer::validate;
use crate::chart::spec::{FunctionName, NodeKind};
use crate::chart::variables::Setting;
use crate::dsl::check::tests::env;
use crate::units::tests::catalogue;

fn values(v: Value) -> BTreeMap<String, Value> {
    serde_json::from_value(v).unwrap()
}

/// The values that make each chart runnable on the test environment.
fn runnable(name: &str) -> Value {
    match name {
        "trends" => json!({"metric": "load_ms"}),
        "compare" => json!({"metric": "load_ms", "reference": {"sut_branch": "main"}}),
        "series" => json!({"metric": "series.fps"}),
        _ => unreachable!(),
    }
}

#[test]
fn every_builtin_chart_is_valid() {
    assert_eq!(names().collect::<Vec<_>>(), ["trends", "compare", "series"]);
    for b in &BUILTINS {
        // Valid as it ships, with the values of its variables unknown ...
        let spec = b.spec();
        let graph = Graph::new(spec).unwrap();
        let v = validate(spec, &graph, &mut env(), &catalogue());
        assert!(v.problems.is_empty(), "{}: {:#?}", b.name, v.problems);
        // ... and with them.
        let bound = spec.bind(&values(runnable(b.name))).unwrap();
        let graph = Graph::new(&bound).unwrap();
        let v = validate(&bound, &graph, &mut env(), &catalogue());
        assert!(v.problems.is_empty(), "{}: {:#?}", b.name, v.problems);
        assert_eq!(
            &Spec::from_json(&spec.to_json()).unwrap(),
            spec,
            "{} round-trips",
            b.name
        );
        assert_eq!(get(b.name).map(|g| g.name), Some(b.name));
    }
    assert!(get("nope").is_none());
}

/// True if a node merges the frames of a group into one frame. A combine
/// with expressions merges the frames of a match, which is how runs meet.
fn merges(kind: &NodeKind) -> bool {
    match kind {
        NodeKind::Reduce(_) | NodeKind::Concatenate(_) => true,
        NodeKind::Combine(c) => c.functions.is_some(),
        _ => false,
    }
}

fn literal_key(s: &Setting<crate::chart::variables::AttrList>) -> Vec<String> {
    match s {
        Setting::Value(list) => list.known().map(|(_, n)| n.to_owned()).collect(),
        Setting::Var(_) => Vec::new(),
    }
}

/// True if every path from node `i` up to a source passes a group by
/// `run.id` before it meets a node that merges frames.
fn grouped_by_run(spec: &Spec, graph: &Graph, i: usize) -> bool {
    graph.inputs(i).iter().all(|&(_, input)| {
        let node = &spec.nodes[input];
        match &node.kind {
            NodeKind::Group(g) if literal_key(&g.by).iter().any(|n| n == "run.id") => true,
            NodeKind::Source(_) => false,
            _ => grouped_by_run(spec, graph, input),
        }
    })
}

#[test]
fn builtin_charts_never_pool_runs_or_mix_scenario_versions_by_construction() {
    for b in &BUILTINS {
        let spec = b.spec();
        let graph = Graph::new(spec).unwrap();
        for (i, node) in spec.nodes.iter().enumerate() {
            if merges(&node.kind) {
                assert!(
                    grouped_by_run(spec, &graph, i),
                    "{}: {} merges frames that may come from several runs",
                    b.name,
                    node.id
                );
            }
            let keys: Vec<Vec<String>> = match &node.kind {
                NodeKind::Group(g) => vec![literal_key(&g.by)],
                NodeKind::Match(m) => m.only.iter().map(literal_key).collect(),
                _ => Vec::new(),
            };
            for key in keys {
                let names = |n: &str| key.iter().any(|k| k == n);
                assert!(
                    !names("scenario.name") || names("scenario.version") || names("case"),
                    "{}: {} keys by the scenario name without its version",
                    b.name,
                    node.id
                );
            }
            // Every aggregate carries its counts: reduce and combine add
            // them; no built-in chart counts in a way that drops them.
            if let NodeKind::Reduce(r) = &node.kind {
                assert!(!r.functions.iter().any(|f| f.name == FunctionName::Count));
            }
        }
    }
}

// Evaluation ------------------------------------------------------------------------------

fn text(s: &str) -> AttrValue {
    AttrValue::Text(s.into())
}

fn num(n: i64) -> AttrValue {
    AttrValue::Number(n.into())
}

fn day(d: u32) -> AttrValue {
    AttrValue::Time(Utc.with_ymd_and_hms(2026, 11, d, 0, 0, 0).unwrap())
}

/// The attributes of a sample of `run` (started on `d`) with device
/// `device` and the parameter `codec`.
fn sample_attrs(run: &str, d: u32, device: &str, codec: &str, sample: i64) -> Attributes {
    [
        ("run.id", text(run)),
        ("run.started_at", day(d)),
        ("sut.id", num(i64::from(d))),
        ("environment.id", num(1)),
        ("scenario.name", text("load")),
        ("scenario.version", num(1)),
        ("param.codec", text(codec)),
        ("device.name", text(device)),
        ("device.details", num(1)),
        ("case_execution.id", num(i64::from(d) * 10)),
        ("sample.id", num(sample)),
    ]
    .into_iter()
    .map(|(n, v)| (n.to_owned(), Attr::new(v)))
    .collect()
}

fn scalar(attrs: Attributes, y: f64) -> Frame {
    Frame::new(attrs, vec![Column::new("y", "ms")], vec![vec![Some(y)]])
}

fn run(name: &str, vals: Value, sources: BTreeMap<String, Tree>) -> Tree {
    let spec = get(name).unwrap().spec().bind(&values(vals)).unwrap();
    let graph = Graph::new(&spec).unwrap();
    eval::run(&spec, &graph, sources, None, &catalogue(), usize::MAX).unwrap()
}

fn all_frames(tree: &Tree) -> Vec<&Frame> {
    match tree {
        Tree::Frames(f) => f.iter().collect(),
        Tree::Groups(g) => g.iter().flat_map(|g| all_frames(&g.tree)).collect(),
    }
}

fn col(f: &Frame, name: &str) -> Vec<Option<f64>> {
    f.column_values(name)
        .unwrap_or_else(|| panic!("no column {name}"))
        .to_vec()
}

/// Two runs of one case and device: r1 with 1, 2, 3 and r2 with 100, 200.
fn two_runs() -> Tree {
    let mut frames = Vec::new();
    for (i, y) in [1.0, 2.0, 3.0].into_iter().enumerate() {
        frames.push(scalar(sample_attrs("r1", 1, "pixel", "h264", i as i64), y));
    }
    for (i, y) in [100.0, 200.0].into_iter().enumerate() {
        frames.push(scalar(
            sample_attrs("r2", 2, "pixel", "h264", 10 + i as i64),
            y,
        ));
    }
    Tree::Frames(frames)
}

#[test]
fn the_trend_has_one_point_per_run_and_never_pools_them() {
    let out = run(
        "trends",
        json!({"metric": "load_ms", "reference_run": ["r1"]}),
        BTreeMap::from([("runs".to_owned(), two_runs())]),
    );
    let lines = all_frames(&out);
    assert_eq!(lines.len(), 1);
    let line = lines[0];
    assert_eq!(col(line, "a.n"), [Some(3.0), Some(2.0)]);
    assert_eq!(col(line, "a.n_no_value"), [Some(0.0), Some(0.0)]);
    assert_eq!(col(line, "a.mean"), [Some(2.0), Some(150.0)]);
    assert_eq!(col(line, "relative"), [Some(1.0), Some(75.0)]);
    // The marks and the x axis read the attributes of each run.
    assert_eq!(
        line.point_attr(1, "sut.id").map(|a| &a.value),
        Some(&num(2))
    );
    assert_eq!(
        line.point_attr(0, "run.started_at").map(|a| &a.value),
        Some(&day(1))
    );

    // Without a reference, the relative values have no value.
    let out = run(
        "trends",
        json!({"metric": "load_ms"}),
        BTreeMap::from([("runs".to_owned(), two_runs())]),
    );
    let line = all_frames(&out)[0];
    assert_eq!(col(line, "a.mean"), [Some(2.0), Some(150.0)]);
    assert_eq!(col(line, "relative"), [None, None]);
}

#[test]
fn the_comparison_has_one_value_per_run_in_a_cell() {
    // Along the codec: r1 has h264 and av1, r2 only h264.
    let mut frames = vec![
        scalar(sample_attrs("r1", 1, "pixel", "h264", 1), 10.0),
        scalar(sample_attrs("r1", 1, "pixel", "h264", 2), 20.0),
        scalar(sample_attrs("r1", 1, "pixel", "av1", 3), 30.0),
    ];
    frames.push(scalar(sample_attrs("r2", 2, "pixel", "h264", 4), 100.0));
    let reference: Vec<Frame> = frames
        .iter()
        .filter(|f| f.attrs["param.codec"].value == text("h264"))
        .cloned()
        .collect();
    let out = run(
        "compare",
        json!({"metric": "load_ms", "along": ["param.codec"],
               "reference": {"param": ["codec=h264"]}}),
        BTreeMap::from([
            ("runs".to_owned(), Tree::Frames(frames)),
            ("reference".to_owned(), Tree::Frames(reference)),
        ]),
    );
    let cells = all_frames(&out);
    // One frame per compared value, one point per run in time order.
    let by_codec = |codec: &str| {
        cells
            .iter()
            .find(|f| f.attrs.get("param.codec").map(|a| &a.value) == Some(&text(codec)))
            .copied()
            .unwrap()
    };
    let h264 = by_codec("h264");
    assert_eq!(col(h264, "a.n"), [Some(2.0), Some(1.0)]);
    assert_eq!(col(h264, "a.mean"), [Some(15.0), Some(100.0)]);
    // The reference is the latest run of h264: r2.
    assert_eq!(col(h264, "b.mean"), [Some(100.0), Some(100.0)]);
    assert_eq!(col(h264, "difference"), [Some(-85.0), Some(0.0)]);
    let av1 = by_codec("av1");
    assert_eq!(col(av1, "a.mean"), [Some(30.0)]);
    assert_eq!(col(av1, "ratio"), [Some(0.3)]);
}

#[test]
fn a_reference_of_several_compared_values_is_an_error_not_a_mix() {
    // The reference run has both codecs: its samples are never pooled
    // into one reference mean; the match names the key instead.
    let frames = vec![
        scalar(sample_attrs("r1", 1, "pixel", "h264", 1), 10.0),
        scalar(sample_attrs("r1", 1, "pixel", "av1", 2), 30.0),
    ];
    let spec = get("compare")
        .unwrap()
        .spec()
        .bind(&values(
            json!({"metric": "load_ms", "along": ["param.codec"],
                             "reference": {"run_id": ["00000000-0000-0000-0000-000000000001"]}}),
        ))
        .unwrap();
    let graph = Graph::new(&spec).unwrap();
    let err = eval::run(
        &spec,
        &graph,
        BTreeMap::from([
            ("runs".to_owned(), Tree::Frames(frames.clone())),
            ("reference".to_owned(), Tree::Frames(frames)),
        ]),
        None,
        &catalogue(),
        usize::MAX,
    )
    .unwrap_err();
    assert_eq!(err.node.as_deref(), Some("pairs"), "{err}");
}

#[test]
fn the_series_view_aggregates_per_run_on_a_grid() {
    let series = |run: &str, d: u32, sample: i64, ys: [f64; 3]| {
        let mut f = Frame::new(
            sample_attrs(run, d, "pixel", "h264", sample),
            vec![Column::new("x", "s"), Column::new("y", "fps")],
            vec![
                vec![Some(0.0), Some(1.0), Some(2.0)],
                ys.into_iter().map(Some).collect(),
            ],
        );
        f.attrs.remove("sample.id");
        f.attrs.insert("sample.id".into(), Attr::new(num(sample)));
        f
    };
    let source = Tree::Frames(vec![
        series("r1", 1, 1, [10.0, 20.0, 30.0]),
        series("r1", 1, 2, [30.0, 40.0, 50.0]),
        series("r2", 2, 3, [1000.0, 1000.0, 1000.0]),
    ]);
    let out = run(
        "series",
        json!({"metric": "series.fps", "points": 3}),
        BTreeMap::from([("samples".to_owned(), source.clone())]),
    );
    let lines = all_frames(&out);
    assert_eq!(lines.len(), 2);
    assert_eq!(col(lines[0], "x"), [Some(0.0), Some(1.0), Some(2.0)]);
    assert_eq!(col(lines[0], "p50"), [Some(20.0), Some(30.0), Some(40.0)]);
    assert_eq!(col(lines[0], "n"), [Some(2.0), Some(2.0), Some(2.0)]);
    // r2 is a band of its own.
    assert_eq!(
        col(lines[1], "p75"),
        [Some(1000.0), Some(1000.0), Some(1000.0)]
    );

    // The overlay: one line per sample.
    let out = run(
        "series",
        json!({"metric": "series.fps", "points": 3, "split": ["sample.id"]}),
        BTreeMap::from([("samples".to_owned(), source)]),
    );
    let lines = all_frames(&out);
    assert_eq!(lines.len(), 3);
    assert_eq!(col(lines[1], "p50"), [Some(30.0), Some(40.0), Some(50.0)]);
}

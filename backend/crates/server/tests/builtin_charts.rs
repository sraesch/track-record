//! The built-in charts (FR-27, docs/rest/chart-spec.md, "Data rules and
//! built-in charts") return the numbers of the analysis views they replaced, on
//! the same data: the trend (FR-18), the comparison (FR-16) and the series
//! views (FR-19). And they never pool the samples of two runs.
//!
//! The analysis endpoints are gone (#37). What they answered on the data of
//! these tests is kept in `tests/fixtures/builtin_charts/`: per view the
//! path, the request and the response, with the IDs of runs written as
//! `<label>` and other generated IDs and times as `<uuid>` and `<time>`.

mod common;

use reqwest::StatusCode;
use serde_json::{Map, Value, json};
use track_record_server::db::TokenScope;
use uuid::Uuid;

use common::*;

/// A point of a chart result with the keys of the groups it is in.
struct Pt<'a> {
    keys: Map<String, Value>,
    frame: &'a Value,
    i: usize,
}

impl Pt<'_> {
    /// An attribute of the point: its own, its frame's, or a group key's.
    fn attr(&self, name: &str) -> Value {
        let point = &self.frame["points"][self.i];
        point["attributes"]
            .get(name)
            .or_else(|| self.frame["attributes"].get(name))
            .map(|a| a["value"].clone())
            .or_else(|| self.keys.get(name).cloned())
            .unwrap_or(Value::Null)
    }

    /// The value of a column; null for no value.
    fn col(&self, name: &str) -> Value {
        let i = self.frame["columns"]
            .as_array()
            .unwrap()
            .iter()
            .position(|c| c["name"] == name)
            .unwrap_or_else(|| panic!("no column {name} in {}", self.frame));
        self.frame["points"][self.i]["values"][i].clone()
    }
}

/// The frames of a result tree with the keys of their groups.
fn frames<'a>(
    tree: &'a Value,
    keys: &Map<String, Value>,
    out: &mut Vec<(Map<String, Value>, &'a Value)>,
) {
    if let Some(groups) = tree["groups"].as_array() {
        for g in groups {
            let mut keys = keys.clone();
            for kv in g["key"].as_array().unwrap() {
                keys.insert(kv["name"].as_str().unwrap().to_owned(), kv["value"].clone());
            }
            frames(&g["tree"], &keys, out);
        }
    }
    for f in tree["frames"].as_array().into_iter().flatten() {
        out.push((keys.clone(), f));
    }
}

fn points(result: &Value) -> Vec<Pt<'_>> {
    let mut all = Vec::new();
    frames(&result["tree"], &Map::new(), &mut all);
    all.into_iter()
        .flat_map(|(keys, frame)| {
            let n = frame["points"].as_array().unwrap().len();
            (0..n).map(move |i| Pt {
                keys: keys.clone(),
                frame,
                i,
            })
        })
        .collect()
}

/// Two numbers that are equal up to rounding, or two no values.
fn same(a: &Value, b: &Value) -> bool {
    match (a.as_f64(), b.as_f64()) {
        (Some(a), Some(b)) => (a - b).abs() <= 1e-9 * a.abs().max(b.abs()).max(1.0),
        (None, None) => a.is_null() && b.is_null(),
        _ => false,
    }
}

macro_rules! assert_same {
    ($a:expr, $b:expr, $($ctx:tt)+) => {{
        let (a, b) = (&$a, &$b);
        assert!(same(a, b), "{}: {a} != {b}", format!($($ctx)+));
    }};
}

/// Runs a built-in chart on the UI port; returns its result event.
async fn run_builtin(api: &Api, app: &TestApp, name: &str, variables: Value) -> Value {
    let (status, events) = ndjson(
        api,
        &app.u(&format!("/charts/{name}/run")),
        &json!({"variables": variables}),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{events:?}");
    let result = events
        .iter()
        .find(|e| e["type"] == "result")
        .unwrap_or_else(|| panic!("no result: {events:#?}"));
    result.clone()
}

/// The statistics of an old view against the columns `a.*` of a point.
fn assert_stats(p: &Pt, stats: &Value, ctx: &str) {
    for (col, old) in [
        ("a.n", &stats["n"]),
        ("a.n_no_value", &stats["n_no_value"]),
        ("a.mean", &stats["mean"]),
        ("a.median", &stats["median"]),
        ("a.stddev", &stats["stddev"]),
        ("a.min", &stats["min"]),
        ("a.max", &stats["max"]),
        ("a.ci_low", &stats["ci_low"]),
        ("a.ci_high", &stats["ci_high"]),
    ] {
        assert_same!(p.col(col), *old, "{ctx}: {col}");
    }
    for pc in stats["percentiles"].as_array().unwrap() {
        let col = format!("a.p{}", pc["p"].as_f64().unwrap());
        assert_same!(p.col(&col), pc["value"], "{ctx}: {col}");
    }
}

/// What the analysis view at `path` answered to `request` before it was
/// removed: the response kept in `tests/fixtures/builtin_charts/<name>.json`,
/// with the IDs of `ids` put in for their labels. The fixture's request must
/// be `request`, so a changed test cannot silently use old numbers.
fn old_view(name: &str, path: &str, request: &Value, ids: &[(&str, Uuid)]) -> Value {
    let file = format!(
        "{}/tests/fixtures/builtin_charts/{name}.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let mut text = std::fs::read_to_string(&file).unwrap_or_else(|e| panic!("{file}: {e}"));
    for (label, id) in ids {
        text = text.replace(&format!("\"<{label}>\""), &format!("\"{id}\""));
    }
    let mut fixture: Value = serde_json::from_str(&text).unwrap();
    assert_eq!(fixture["path"], path, "{file}");
    assert_eq!(fixture["request"], *request, "{file}");
    fixture["response"].take()
}

// Trend ---------------------------------------------------------------------------------

#[tokio::test]
async fn trends_return_the_numbers_of_the_trend_view() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    let ui = app.ui_client();
    let r1 = new_run(&write, &app, "2026-11-01T10:00:00Z", "abc").await;
    let ce1 = add_ce(
        &write,
        &app,
        r1,
        Ce {
            device: "pixel-8-a",
            ..Default::default()
        },
        json!([s(0, 1.0, false), s(1, 3.0, false), s(2, 2.5, false)]),
    )
    .await;
    let r2 = new_run(&write, &app, "2026-11-02T10:00:00Z", "abc").await;
    add_ce(
        &write,
        &app,
        r2,
        Ce::default(),
        json!([s(0, 4.0, false), s(1, 4.5, true)]),
    )
    .await;
    let r3 = new_run(&write, &app, "2026-11-03T10:00:00Z", "def").await;
    add_ce(
        &write,
        &app,
        r3,
        Ce {
            os: "Android 16",
            ..Default::default()
        },
        json!([s(0, 8.0, false), s(1, 7.0, false)]),
    )
    .await;
    // Another scenario version: another line, never mixed in.
    let r4 = new_run(&write, &app, "2026-11-04T10:00:00Z", "def").await;
    let mut body = case_execution_body("pixel-8", 10, json!([s(0, 99.0, false)]));
    body["test_case"]["scenario"]["definition"] = json!({"steps": ["open"]});
    let (status, _) = write
        .put(
            &app.m(&format!("/runs/{r4}/case-executions/{}", Uuid::new_v4())),
            &body,
        )
        .await;
    assert_eq!(status, StatusCode::CREATED);
    let (status, _) = ui
        .put(
            &app.u("/aliases"),
            &json!({"dimension": "client_device", "source": "pixel-8-a", "target": "pixel-8"}),
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    let (_, detail) = ui.get(&app.u(&format!("/case-executions/{ce1}"))).await;
    let test_case_id = detail["test_case"]["id"].as_i64().unwrap();
    for body in [
        json!({"run_id": r2, "body": "new driver"}),
        json!({"test_case_id": test_case_id, "body": "case note"}),
        json!({"occurred_at": "2026-11-02T12:00:00Z", "body": "switched compression"}),
        json!({"occurred_at": "2026-12-24T12:00:00Z", "body": "outside"}),
    ] {
        let (status, a) = ui.post(&app.u("/annotations"), &body).await;
        assert_eq!(status, StatusCode::CREATED, "{a}");
    }

    for (unit, reference) in [(None, None), (Some("ms"), Some(r2))] {
        let ctx = format!("unit {unit:?}, reference {reference:?}");
        let mut req = json!({"test_case_id": test_case_id, "client_device": "pixel-8",
                             "metric": "load_time"});
        let mut vars = json!({"metric": "load_time"});
        if let Some(unit) = unit {
            req["unit"] = json!(unit);
            vars["unit"] = json!(unit);
        }
        if let Some(r) = reference {
            req["reference_run_id"] = json!(r);
            vars["reference_run"] = json!([r]);
        }
        let name = if unit.is_some() {
            "trend-ms-reference"
        } else {
            "trend"
        };
        let ids = [("r1", r1), ("r2", r2), ("r3", r3), ("r4", r4)];
        let old = old_view(name, "/analysis/trend", &req, &ids);
        let result = run_builtin(&ui, &app, "trends", vars).await;
        let all = points(&result);
        // The line of the case: the one with the points of r1.
        let line = all
            .iter()
            .find(|p| p.attr("run.id") == json!(r1.to_string()))
            .unwrap()
            .frame;
        let pts: Vec<&Pt> = all.iter().filter(|p| std::ptr::eq(p.frame, line)).collect();
        let other: Vec<&Pt> = all
            .iter()
            .filter(|p| !std::ptr::eq(p.frame, line))
            .collect();
        assert_eq!(other.len(), 1, "{ctx}: the other scenario version");
        assert_eq!(other[0].attr("run.id"), json!(r4.to_string()));

        let old_points = old["points"].as_array().unwrap();
        assert_eq!(pts.len(), old_points.len(), "{ctx}");
        for (i, (p, o)) in pts.iter().zip(old_points).enumerate() {
            let ctx = format!("{ctx}, point {i}");
            assert_eq!(p.attr("run.id"), o["run"]["id"], "{ctx}");
            assert_eq!(p.attr("device.name"), json!("pixel-8"), "{ctx}");
            assert_stats(p, &o["stats"], &ctx);
            assert_same!(
                p.col("relative"),
                o["relative_to_reference"],
                "{ctx}: relative"
            );
            // The marks of the line are the markers of the trend.
            if i > 0 {
                let before = pts[i - 1];
                let changed = |name: &str| p.attr(name) != before.attr(name);
                let mut markers = Vec::new();
                if changed("device.details") {
                    markers.push("device_details_changed");
                }
                if changed("environment.id") {
                    markers.push("shared_environment_changed");
                }
                if changed("sut.id") {
                    markers.push("sut_version_changed");
                }
                assert_eq!(json!(markers), o["markers"], "{ctx}");
            }
        }
        let bodies = |list: &Value| -> Vec<String> {
            list.as_array()
                .unwrap()
                .iter()
                .map(|a| a["body"].as_str().unwrap().to_owned())
                .collect()
        };
        // The chart also covers the other scenario version's run.
        let bodies = bodies(&result["annotations"]);
        for body in old["annotations"].as_array().unwrap() {
            let body = body["body"].as_str().unwrap();
            assert!(bodies.iter().any(|b| b == body), "{ctx}: annotation {body}");
        }
        let bodies: Vec<&str> = bodies.iter().map(String::as_str).collect();
        assert!(!bodies.contains(&"outside"), "{ctx}: {bodies:?}");
        assert!(bodies.contains(&"case note"), "{ctx}: {bodies:?}");
    }

    // Over SUT versions: the commit is the x axis, the numbers stay.
    let result = run_builtin(
        &ui,
        &app,
        "trends",
        json!({"metric": "load_time", "x": "sut.commit"}),
    )
    .await;
    assert_eq!(points(&result).len(), 4);
}

// Comparison ----------------------------------------------------------------------------

/// The data of the comparison view's test: run a with two pipelines on
/// pixel-8, run b with the classic pipeline on pixel-8 and an iPhone.
async fn compare_data(app: &TestApp) -> (Uuid, Uuid) {
    let write = app.as_scope(TokenScope::Write).await;
    let a = new_run(&write, app, "2026-11-01T10:00:00Z", "abc").await;
    add_ce(
        &write,
        app,
        a,
        Ce::default(),
        json!([s(0, 1.0, false), s(1, 3.0, false), s(2, 2.0, false)]),
    )
    .await;
    add_ce(
        &write,
        app,
        a,
        Ce {
            pipeline: "new",
            size_mb: 20,
            ..Default::default()
        },
        json!([s(0, 2.0, false), s(1, 2.0, false)]),
    )
    .await;
    let b = new_run(&write, app, "2026-11-02T10:00:00Z", "def").await;
    add_ce(
        &write,
        app,
        b,
        Ce::default(),
        json!([s(0, 3.0, false), s(1, 5.0, false)]),
    )
    .await;
    add_ce(
        &write,
        app,
        b,
        Ce {
            device: "iphone",
            ..Default::default()
        },
        json!([s(0, 10.0, false)]),
    )
    .await;
    (a, b)
}

/// Runs the comparison view and the built-in chart and checks every cell:
/// one aggregate per run, the difference of the latest run against the
/// latest run of the reference, and the marks. `row` tells whether a point
/// belongs to an old row; `column` gives the old column value of a point.
async fn assert_same_comparison(
    app: &TestApp,
    name: &str,
    ids: &[(&str, Uuid)],
    old_req: Value,
    vars: Value,
    row: impl Fn(&Pt, &Value) -> bool,
    column: impl Fn(&Pt) -> Value,
) {
    let ui = app.ui_client();
    let old = old_view(name, "/analysis/compare", &old_req, ids);
    let rows: Vec<&Value> = old["rows"].as_array().unwrap().iter().collect();
    let result = run_builtin(&ui, app, "compare", vars).await;
    let all = points(&result);
    let mut matched = 0;
    for r in &rows {
        let has_reference = r["cells"]
            .as_array()
            .unwrap()
            .iter()
            .any(|c| c["is_reference"] == true);
        for cell in r["cells"].as_array().unwrap() {
            let runs = cell["runs"].as_array().unwrap();
            for (k, cr) in runs.iter().enumerate() {
                let ctx = format!("row {}, cell {}, run {k}", r["case"], cell["value"]);
                let found: Vec<&Pt> = all
                    .iter()
                    .filter(|p| {
                        row(p, r)
                            && column(p) == cell["value"]
                            && p.attr("run.id") == cr["run"]["id"]
                    })
                    .collect();
                assert_eq!(found.len(), 1, "{ctx}");
                let p = found[0];
                matched += 1;
                assert_stats(p, &cr["stats"], &ctx);
                if k + 1 < runs.len() {
                    continue;
                }
                // The latest run of the cell against the reference.
                if cell["is_reference"] == true {
                    // Against itself: 0, unless its mean has no value.
                    let zero = if p.col("a.mean").is_null() {
                        Value::Null
                    } else {
                        json!(0.0)
                    };
                    assert_same!(p.col("difference"), zero, "{ctx}: the reference");
                } else if !has_reference || cell["not_computable"] == true {
                    assert_eq!(p.col("difference"), Value::Null, "{ctx}");
                    assert_eq!(p.col("ratio"), Value::Null, "{ctx}");
                } else {
                    let d = &cell["difference"];
                    assert_same!(p.col("difference"), d["absolute"], "{ctx}: absolute");
                    assert_same!(p.col("relative"), d["relative"], "{ctx}: relative");
                    assert_same!(p.col("ratio"), d["ratio"], "{ctx}: ratio");
                    let differs = |name: &str| p.attr(name) != p.attr(&format!("b.{name}"));
                    assert_eq!(
                        json!(differs("sut.id")),
                        cell["sut_version_differs"],
                        "{ctx}"
                    );
                    assert_eq!(
                        json!(differs("environment.id")),
                        cell["shared_environment_differs"],
                        "{ctx}"
                    );
                }
            }
        }
    }
    assert_eq!(
        matched,
        all.len(),
        "every point of the chart is a run of a cell"
    );
    // Relative values and ratios have no unit.
    if let Some(p) = all.first() {
        for c in p.frame["columns"].as_array().unwrap() {
            if c["name"] == "relative" || c["name"] == "ratio" {
                assert_eq!(c["unit"], "", "{c}");
            }
        }
    }
}

/// The parameters of an old row's case equal the point's `param.*`.
fn same_parameters(p: &Pt, row: &Value) -> bool {
    row["case"]["parameters"]
        .as_object()
        .unwrap()
        .iter()
        .all(|(name, v)| {
            same(&p.attr(&format!("param.{name}")), v) || p.attr(&format!("param.{name}")) == *v
        })
}

#[tokio::test]
async fn compare_returns_the_numbers_of_the_comparison_view() {
    let app = app!();
    let (a, b) = compare_data(&app).await;
    let ids = [("a", a), ("b", b)];

    // Run against run.
    assert_same_comparison(
        &app,
        "compare-run",
        &ids,
        json!({"metric": "load_time", "dimension": "run"}),
        json!({"metric": "load_time", "reference": {"run_id": [a]}}),
        |p, r| same_parameters(p, r) && p.attr("device.name") == r["client_device"],
        |p| p.attr("run.id"),
    )
    .await;

    // Device against device: one value per run in a cell.
    assert_same_comparison(
        &app,
        "compare-device",
        &ids,
        json!({"metric": "load_time", "dimension": "client_device", "reference": "pixel-8",
               "filter": {"param": ["pipeline=classic"]}}),
        json!({"metric": "load_time", "along": ["device.name"],
               "filter": {"param": ["pipeline=classic"]},
               "reference": {"param": ["pipeline=classic"], "client_device": "pixel-8"}}),
        same_parameters,
        |p| p.attr("device.name"),
    )
    .await;

    // Parameter against parameter, the size out of the matching key.
    assert_same_comparison(
        &app,
        "compare-parameter",
        &ids,
        json!({"metric": "load_time", "dimension": "parameters", "parameters": ["pipeline"],
               "filter": {"run_id": [a]}, "exclude_from_key": ["size_mb"],
               "reference": {"pipeline": "classic"}}),
        json!({"metric": "load_time", "along": ["param.pipeline"], "exclude": ["param.size_mb"],
               "filter": {"run_id": [a]},
               "reference": {"run_id": [a], "param": ["pipeline=classic"]}}),
        |p, r| same_parameters(p, r) && p.attr("device.name") == r["client_device"],
        |p| json!({"pipeline": p.attr("param.pipeline")}),
    )
    .await;

    // No value: counted, and the difference is not computable.
    assert_same_comparison(
        &app,
        "compare-no-value",
        &ids,
        json!({"metric": "time_to(series.fps, 1000)", "dimension": "run"}),
        json!({"metric": "time_to(series.fps, 1000)", "reference": {"run_id": [a]}}),
        |p, r| same_parameters(p, r) && p.attr("device.name") == r["client_device"],
        |p| p.attr("run.id"),
    )
    .await;
}

// Series --------------------------------------------------------------------------------

/// A sample whose fps series is `ys` at x 0, 0.5, 1, 1.5, 2.
fn fps(repetition: i64, ys: [f64; 5]) -> Value {
    let mut v = s(repetition, 1.0, false);
    v["series"][0]["x"] = json!([0.0, 0.5, 1.0, 1.5, 2.0]);
    v["series"][0]["y"] = json!(ys);
    v
}

async fn series_data(app: &TestApp) -> (Uuid, Uuid) {
    let write = app.as_scope(TokenScope::Write).await;
    let a = new_run(&write, app, "2026-11-01T10:00:00Z", "abc").await;
    add_ce(
        &write,
        app,
        a,
        Ce::default(),
        json!([
            fps(0, [10.0, 20.0, 30.0, 40.0, 50.0]),
            fps(1, [12.0, 18.0, 33.0, 41.0, 52.0]),
            fps(2, [9.0, 25.0, 29.0, 38.0, 49.0])
        ]),
    )
    .await;
    let b = new_run(&write, app, "2026-11-02T10:00:00Z", "def").await;
    add_ce(
        &write,
        app,
        b,
        Ce::default(),
        json!([fps(0, [100.0, 100.0, 110.0, 120.0, 130.0])]),
    )
    .await;
    add_ce(
        &write,
        app,
        b,
        Ce {
            device: "iphone",
            ..Default::default()
        },
        json!([
            fps(0, [1.0, 2.0, 3.0, 4.0, 5.0]),
            fps(1, [2.0, 3.0, 4.0, 5.0, 6.0])
        ]),
    )
    .await;
    (a, b)
}

#[tokio::test]
async fn series_return_the_numbers_of_the_series_views() {
    let app = app!();
    let (a, b) = series_data(&app).await;
    let ids = [("a", a), ("b", b)];
    let ui = app.ui_client();

    // The median with a band: one group per run, case and device.
    for (grid, vars) in [
        (json!({"points": 7}), json!({"points": 7})),
        (
            json!({"points": 5, "from": 0.25, "to": 3.0}),
            json!({"points": 5, "from": 0.25, "to": 3.0, "interp": "step"}),
        ),
    ] {
        let step = vars.get("interp").is_some();
        let mut req = json!({"metric": "series.fps", "grid": grid,
                             "percentiles": [25, 50, 75]});
        if step {
            req["interp"] = json!("step");
        }
        let name = if step {
            "series-aggregate-step"
        } else {
            "series-aggregate"
        };
        let old = old_view(name, "/analysis/series/aggregate", &req, &ids);
        let mut v = vars.clone();
        v["metric"] = json!("series.fps");
        let result = run_builtin(&ui, &app, "series", v).await;
        let mut all = Vec::new();
        frames(&result["tree"], &Map::new(), &mut all);
        let groups = old["groups"].as_array().unwrap();
        assert_eq!(all.len(), groups.len(), "{grid}");
        for g in groups {
            let (_, frame) = all
                .iter()
                .find(|(keys, f)| {
                    let attr = |n: &str| {
                        f["attributes"]
                            .get(n)
                            .map(|a| a["value"].clone())
                            .or_else(|| keys.get(n).cloned())
                    };
                    attr("run.id") == Some(g["run"]["id"].clone())
                        && attr("device.name") == Some(g["client_device"].clone())
                })
                .unwrap_or_else(|| panic!("no line for {g}"));
            let n = frame["points"].as_array().unwrap().len();
            let ctx = format!("{grid}, run {}, {}", g["run"]["id"], g["client_device"]);
            assert_eq!(n, g["x"].as_array().unwrap().len(), "{ctx}");
            for i in 0..n {
                let p = Pt {
                    keys: Map::new(),
                    frame,
                    i,
                };
                assert_same!(p.col("x"), g["x"][i], "{ctx}: x[{i}]");
                assert_same!(p.col("n"), g["n"][i], "{ctx}: n[{i}]");
                for pc in g["percentiles"].as_array().unwrap() {
                    let col = format!("p{}", pc["p"].as_f64().unwrap());
                    assert_same!(p.col(&col), pc["values"][i], "{ctx}: {col}[{i}]");
                }
            }
        }
    }

    // The overlay on a common grid: one line per sample.
    let old = old_view(
        "series-overlay",
        "/analysis/series/overlay",
        &json!({"metric": "series.fps", "x_unit": "ms",
                "grid": {"from": 0, "to": 2000, "points": 9}}),
        &ids,
    );
    let result = run_builtin(
        &ui,
        &app,
        "series",
        json!({"metric": "series.fps", "x_unit": "ms", "from": 0, "to": 2000, "points": 9,
               "split": ["sample.id"]}),
    )
    .await;
    let mut all = Vec::new();
    frames(&result["tree"], &Map::new(), &mut all);
    let series = old["series"].as_array().unwrap();
    assert_eq!(all.len(), series.len());
    for s in series {
        // A sample is its run, device and repetition.
        let ctx = format!(
            "run {}, {}, repetition {}",
            s["run"]["id"], s["client_device"], s["repetition"]
        );
        let (_, frame) = all
            .iter()
            .find(|(keys, f)| {
                let attr = |n: &str| {
                    f["attributes"]
                        .get(n)
                        .map(|a| a["value"].clone())
                        .or_else(|| keys.get(n).cloned())
                };
                attr("run.id") == Some(s["run"]["id"].clone())
                    && attr("device.name") == Some(s["client_device"].clone())
                    && attr("sample.repetition").is_some_and(|r| same(&r, &s["repetition"]))
            })
            .unwrap_or_else(|| panic!("no line for {ctx}"));
        for (i, y) in s["y"].as_array().unwrap().iter().enumerate() {
            let p = Pt {
                keys: Map::new(),
                frame,
                i,
            };
            assert_same!(p.col("x"), old["grid"][i], "{ctx}: x[{i}]");
            assert_same!(p.col("p50"), *y, "{ctx}: y[{i}]");
        }
    }
}

// Never pooled --------------------------------------------------------------------------

#[tokio::test]
async fn no_sample_of_one_run_enters_an_aggregate_of_another() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    let ui = app.ui_client();
    // One case on one device in two runs, with values far apart.
    let r1 = new_run(&write, &app, "2026-11-01T10:00:00Z", "abc").await;
    add_ce(
        &write,
        &app,
        r1,
        Ce::default(),
        json!([
            fps(0, [1.0, 1.0, 1.0, 1.0, 1.0]),
            fps(1, [2.0, 2.0, 2.0, 2.0, 2.0]),
            fps(2, [3.0, 3.0, 3.0, 3.0, 3.0])
        ]),
    )
    .await;
    let r2 = new_run(&write, &app, "2026-11-02T10:00:00Z", "abc").await;
    add_ce(
        &write,
        &app,
        r2,
        Ce::default(),
        json!([
            fps(0, [100.0, 100.0, 100.0, 100.0, 100.0]),
            fps(1, [200.0, 200.0, 200.0, 200.0, 200.0])
        ]),
    )
    .await;
    let expect = |run: &Value| {
        if *run == json!(r1.to_string()) {
            (3.0, 2.0, 1.0, 3.0)
        } else {
            assert_eq!(*run, json!(r2.to_string()));
            (2.0, 150.0, 100.0, 200.0)
        }
    };

    // Trend: one point per run.
    let metric = "max(series.fps)";
    let result = run_builtin(&ui, &app, "trends", json!({"metric": metric})).await;
    let all = points(&result);
    assert_eq!(all.len(), 2);
    for p in &all {
        let (n, mean, min, max) = expect(&p.attr("run.id"));
        assert_same!(p.col("a.n"), json!(n), "trend");
        assert_same!(p.col("a.mean"), json!(mean), "trend");
        assert_same!(p.col("a.min"), json!(min), "trend");
        assert_same!(p.col("a.max"), json!(max), "trend");
    }

    // Comparison: also along a parameter both runs have, and with every
    // parameter out of the matching key.
    for (along, exclude) in [
        (json!(["run.id"]), json!([])),
        (json!(["param.pipeline"]), json!([])),
        (
            json!(["run.id"]),
            json!(["param.pipeline", "param.size_mb"]),
        ),
    ] {
        let result = run_builtin(
            &ui,
            &app,
            "compare",
            json!({"metric": metric, "along": along, "exclude": exclude,
                   "reference": {"run_id": [r1]}}),
        )
        .await;
        let all = points(&result);
        assert_eq!(all.len(), 2, "{along} {exclude}");
        for p in &all {
            let (n, mean, min, max) = expect(&p.attr("run.id"));
            let ctx = format!("compare {along} {exclude}");
            assert_same!(p.col("a.n"), json!(n), "{ctx}");
            assert_same!(p.col("a.mean"), json!(mean), "{ctx}");
            assert_same!(p.col("a.min"), json!(min), "{ctx}");
            assert_same!(p.col("a.max"), json!(max), "{ctx}");
        }
    }

    // Series: each band lies within its own run's values.
    let result = run_builtin(
        &ui,
        &app,
        "series",
        json!({"metric": "series.fps", "points": 5}),
    )
    .await;
    let mut all = Vec::new();
    frames(&result["tree"], &Map::new(), &mut all);
    assert_eq!(all.len(), 2);
    for (keys, frame) in &all {
        let run = keys
            .get("run.id")
            .cloned()
            .unwrap_or_else(|| frame["attributes"]["run.id"]["value"].clone());
        let (n, _, min, max) = expect(&run);
        for i in 0..frame["points"].as_array().unwrap().len() {
            let p = Pt {
                keys: Map::new(),
                frame,
                i,
            };
            assert_same!(p.col("n"), json!(n), "series n");
            for col in ["p25", "p50", "p75"] {
                let v = p.col(col).as_f64().unwrap();
                assert!(
                    (min..=max).contains(&v),
                    "series {col} {v} outside {min}..{max}"
                );
            }
        }
    }
}

#[tokio::test]
async fn only_a_line_with_annotations_gets_them() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    let ui = app.ui_client();
    let (run, _) = seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    let (status, _) = ui
        .post(
            &app.u("/annotations"),
            &json!({"run_id": run, "body": "note"}),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED);

    let result = run_builtin(&ui, &app, "trends", json!({"metric": "load_time"})).await;
    assert_eq!(result["annotations"][0]["body"], "note", "{result}");
    // A comparison is a table: no annotations.
    let result = run_builtin(
        &ui,
        &app,
        "compare",
        json!({"metric": "load_time", "reference": {"run_id": [run]}}),
    )
    .await;
    assert!(result.get("annotations").is_none(), "{result}");
    // Nor a run that stops before the line.
    let (_, events) = ndjson(
        &ui,
        &app.u("/charts/trends/run"),
        &json!({"variables": {"metric": "load_time"}, "until": "stats"}),
    )
    .await;
    let result = events.iter().find(|e| e["type"] == "result").unwrap();
    assert!(result.get("annotations").is_none(), "{result}");
}

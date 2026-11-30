//! Derived metrics (FR-17): validate, save, evaluate, rename and delete,
//! and their use in charts.

mod common;

use reqwest::StatusCode;
use serde_json::{Value, json};
use track_record_server::db::TokenScope;
use uuid::Uuid;

use common::*;

#[tokio::test]
async fn derived_metrics_rename_and_delete() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    let read = app.as_scope(TokenScope::Read).await;
    let ui = app.ui_client();
    let (_, ce) = seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    for (name, body) in [
        (
            "double",
            json!({"expression": "load_time * 2", "unit": "s"}),
        ),
        (
            "plus",
            json!({"expression": "derived.double + derived.double", "unit": "s"}),
        ),
        ("other", json!({"expression": "load_time", "unit": "s"})),
    ] {
        let (status, out) = ui
            .put(&app.u(&format!("/derived-metrics/{name}")), &body)
            .await;
        assert_eq!(status, StatusCode::CREATED, "{out}");
    }
    let plus = || {
        let read = read.clone();
        let url = app.m("/derived-metrics/evaluate");
        async move {
            read.post(&url, &json!({"case_execution_id": ce, "name": "plus"}))
                .await
                .1
        }
    };
    let before = plus().await["samples"][0]["value"].clone();

    // Renaming rewrites the expressions that use the metric.
    let rename = |name: &str, new: &str| {
        let ui = ui.clone();
        let url = app.u(&format!("/derived-metrics/{name}/rename"));
        let body = json!({"name": new});
        async move { ui.post(&url, &body).await }
    };
    let (status, out) = rename("double", "twice (s)").await;
    assert_eq!(status, StatusCode::OK, "{out}");
    assert_eq!(
        (out["name"].as_str(), out["rewritten"].clone()),
        (Some("twice (s)"), json!(["plus"]))
    );
    let (_, one) = read.get(&app.m("/derived-metrics/plus")).await;
    assert_eq!(
        one["expression"],
        "derived.`twice (s)` + derived.`twice (s)`"
    );
    assert_eq!(one["uses"], json!(["twice (s)"]));
    assert_eq!(plus().await["samples"][0]["value"], before);
    assert_eq!(
        read.get(&app.m("/derived-metrics/double")).await.0,
        StatusCode::NOT_FOUND
    );
    // The same name is a no-op; a taken, invalid or missing one is not.
    assert_eq!(rename("other", "other").await.0, StatusCode::OK);
    let (status, out) = rename("other", "plus").await;
    assert_eq!(
        (status, out["code"].as_str()),
        (StatusCode::CONFLICT, Some("duplicate"))
    );
    assert_eq!(
        rename("other", " x").await.0,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(rename("none", "x").await.0, StatusCode::NOT_FOUND);

    // A metric that others use cannot be deleted.
    let delete = |name: &str| {
        let ui = ui.clone();
        let url = app.u(&format!("/derived-metrics/{name}"));
        async move { ui.delete(&url).await }
    };
    let (status, out) = delete("twice (s)").await;
    assert_eq!(
        (status, out["code"].as_str()),
        (StatusCode::CONFLICT, Some("derived_metric_in_use")),
        "{out}"
    );
    assert!(out["detail"].as_str().unwrap().contains("plus"), "{out}");
    assert_eq!(delete("plus").await.0, StatusCode::NO_CONTENT);
    assert_eq!(delete("twice (s)").await.0, StatusCode::NO_CONTENT);
    assert_eq!(delete("twice (s)").await.0, StatusCode::NOT_FOUND);
    let (_, list) = read.get(&app.m("/derived-metrics")).await;
    assert_eq!(list.as_array().unwrap().len(), 1, "{list}");

    // Neither is reachable with a token.
    for request in [
        write.client.delete(app.m("/derived-metrics/other")),
        write
            .client
            .post(app.m("/derived-metrics/other/rename"))
            .json(&json!({"name": "x"})),
    ] {
        let response = write.raw(request).await;
        assert!(!response.status().is_success(), "{}", response.status());
    }
    assert_eq!(
        read.get(&app.m("/derived-metrics/other")).await.0,
        StatusCode::OK
    );
}

#[tokio::test]
async fn derived_metrics_validate_save_and_evaluate() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    let read = app.as_scope(TokenScope::Read).await;
    let ui = app.ui_client();
    let (_, ce) = seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;

    let validate = |body: Value| {
        let read = read.clone();
        let url = app.m("/derived-metrics/validate");
        async move {
            let (status, out) = read.post(&url, &body).await;
            assert_eq!(status, StatusCode::OK, "{out}");
            out
        }
    };
    let v = validate(json!({"expression": "max(series.fps) / load_time"})).await;
    assert_eq!(v["valid"], true, "{v}");
    assert_eq!(
        (v["kind"].as_str(), v["inferred_unit"].as_str()),
        (Some("scalar"), Some("fps/s"))
    );
    assert_eq!(v["inputs"]["series"], json!(["fps"]));
    let v = validate(json!({"expression": "load_time +"})).await;
    assert_eq!(v["valid"], false);
    assert_eq!(v["diagnostics"][0]["start"], 11);
    let v = validate(json!({"expression": "load_time + fps_typo"})).await;
    assert_eq!(
        (
            v["diagnostics"][0]["start"].as_u64(),
            v["diagnostics"][0]["end"].as_u64()
        ),
        (Some(12), Some(20))
    );
    let v = validate(json!({"expression": "load_time", "unit": "B"})).await;
    assert_eq!(v["valid"], false);
    let v = validate(json!({"expression": "rate(series.fps)", "unit": "fps/s"})).await;
    assert_eq!(
        (
            v["valid"].as_bool(),
            v["kind"].as_str(),
            v["x_unit"].as_str()
        ),
        (Some(true), Some("series"), Some("s"))
    );

    let save = |name: &str, body: Value| {
        let ui = ui.clone();
        let url = app.u(&format!("/derived-metrics/{name}"));
        async move { send(ui.client.put(&url).json(&body)).await }
    };
    let (status, out) = save(
        "peak",
        json!({"expression": "max(series.fps)", "unit": "fps"}),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{out}");
    assert_eq!(
        (out["expression"].as_str(), out["created"].as_bool()),
        (Some("max(series.fps)"), Some(true))
    );
    // There are no versions (ADR 0017).
    assert_eq!(
        (&out["version"], &out["versions"]),
        (&Value::Null, &Value::Null)
    );
    let created_at = out["updated_at"].clone();
    assert_eq!(out["created_at"], created_at);
    let (status, out) = save(
        "peak",
        json!({"expression": "max(series.fps)", "unit": "fps"}),
    )
    .await;
    assert_eq!(
        (status, out["created"].as_bool()),
        (StatusCode::OK, Some(false))
    );
    assert_eq!(out["updated_at"], created_at, "nothing changed: {out}");
    // A derived metric is changed in place.
    let (status, out) = save(
        "peak",
        json!({"expression": "max(series.fps, from=1[s])", "unit": "fps", "description": "after 1 s"}),
    )
    .await;
    assert_eq!(
        (status, out["created"].as_bool()),
        (StatusCode::OK, Some(false)),
        "{out}"
    );
    assert_eq!(out["expression"], "max(series.fps, from=1[s])");
    assert_eq!(out["description"], "after 1 s");
    assert_ne!(out["updated_at"], created_at);
    assert_eq!(out["created_at"], created_at);

    // Saving is not reachable with a token.
    let response = write
        .raw(
            write
                .client
                .put(app.m("/derived-metrics/peak"))
                .json(&json!({"expression": "1", "unit": ""})),
        )
        .await;
    assert!(!response.status().is_success(), "{}", response.status());

    assert_eq!(
        save(
            "double",
            json!({"expression": "load_time * 2", "unit": "ms"})
        )
        .await
        .0,
        StatusCode::CREATED
    );
    let (status, out) = save(
        "plus",
        json!({"expression": "derived.double + 1[s]", "unit": "s", "description": "d"}),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{out}");
    assert_eq!(out["uses"], json!(["double"]));

    // 1.5 * 2 + 1 and 1.25 * 2 + 1.
    let plus = || {
        let read = read.clone();
        let url = app.m("/derived-metrics/evaluate");
        async move {
            let (status, out) = read
                .post(&url, &json!({"case_execution_id": ce, "name": "plus"}))
                .await;
            assert_eq!(status, StatusCode::OK, "{out}");
            out
        }
    };
    let out = plus().await;
    assert_eq!(
        (out["unit"].as_str(), out["expression"].as_str()),
        (Some("s"), Some("derived.plus"))
    );
    assert!(
        close(&out["samples"][0]["value"], 4.0) && close(&out["samples"][1]["value"], 3.5),
        "{out}"
    );

    // Changing double changes plus, which is built on it: there are no
    // pinned versions. 1.5 * 3 + 1 and 1.25 * 3 + 1.
    let (status, out) = save(
        "double",
        json!({"expression": "load_time * 3", "unit": "ms"}),
    )
    .await;
    assert_eq!(
        (status, out["created"].as_bool()),
        (StatusCode::OK, Some(false)),
        "{out}"
    );
    let out = plus().await;
    assert!(
        close(&out["samples"][0]["value"], 5.5) && close(&out["samples"][1]["value"], 4.75),
        "{out}"
    );
    let (_, out) = read
        .post(
            &app.m("/derived-metrics/evaluate"),
            &json!({"case_execution_id": ce, "expression": "derived.double", "unit": "s"}),
        )
        .await;
    assert!(close(&out["samples"][0]["value"], 4.5), "{out}");
    // A version can no longer be asked for.
    let (status, _) = read
        .post(
            &app.m("/derived-metrics/evaluate"),
            &json!({"case_execution_id": ce, "name": "double", "version": 1}),
        )
        .await;
    assert!(status.is_client_error(), "{status}");

    // A change that would break a metric built on this one is rejected, on
    // save and while typing.
    let breaking = json!({"expression": "max(series.fps)", "unit": "fps"});
    let (status, out) = save("double", breaking.clone()).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{out}");
    let detail = out["detail"].as_str().unwrap();
    assert!(
        detail.contains("derived.plus uses derived.double and would no longer be valid"),
        "{out}"
    );
    let v =
        validate(json!({"expression": "max(series.fps)", "unit": "fps", "name": "double"})).await;
    assert_eq!(v["valid"], false, "{v}");
    assert_eq!(
        (
            v["diagnostics"][0]["start"].as_u64(),
            v["diagnostics"][0]["end"].as_u64()
        ),
        (Some(0), Some(15)),
        "{v}"
    );
    // Under another name, or as a change the users can live with, it is fine.
    let v =
        validate(json!({"expression": "max(series.fps)", "unit": "fps", "name": "other"})).await;
    assert_eq!(v["valid"], true, "{v}");
    let v = validate(json!({"expression": "load_time * 4", "unit": "s", "name": "double"})).await;
    assert_eq!(v["valid"], true, "{v}");
    assert!(close(&plus().await["samples"][0]["value"], 5.5));

    // Cycles and self references are rejected.
    let (status, out) = save("double", json!({"expression": "derived.plus", "unit": "s"})).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{out}");
    assert!(
        out["detail"]
            .as_str()
            .unwrap()
            .contains("cannot use itself"),
        "{out}"
    );
    let (status, _) = save("me", json!({"expression": "derived.me", "unit": ""})).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    let (status, _) = save("bad", json!({"expression": "load_time", "unit": "B"})).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);

    let (_, list) = read.get(&app.m("/derived-metrics")).await;
    let names: Vec<&str> = list
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, vec!["double", "peak", "plus"]);
    assert_eq!(list[2]["uses"], json!(["double"]));
    let (status, one) = read.get(&app.m("/derived-metrics/double")).await;
    assert_eq!(
        (status, one["expression"].as_str(), one["unit"].as_str()),
        (StatusCode::OK, Some("load_time * 3"), Some("ms"))
    );
    assert_eq!(
        read.get(&app.m("/derived-metrics/none")).await.0,
        StatusCode::NOT_FOUND
    );

    // No value (FR-12a): a threshold that is never reached.
    let (_, out) = read
        .post(
            &app.m("/derived-metrics/evaluate"),
            &json!({"case_execution_id": ce, "expression": "time_to(series.fps, 1000)"}),
        )
        .await;
    assert_eq!(out["samples"][0]["status"], "no_value", "{out}");
    assert_eq!(out["samples"][0]["value"], Value::Null);
    let (_, out) = read
        .post(&app.m("/derived-metrics/evaluate"), &json!({"case_execution_id": ce, "expression": "time_to(series.fps, 50)", "unit": "ms"}))
        .await;
    assert!(close(&out["samples"][0]["value"], 2500.0 / 3.0), "{out}");
    let (_, out) = read
        .post(
            &app.m("/derived-metrics/evaluate"),
            &json!({"case_execution_id": ce, "expression": "series.fps * 2", "max_points": 2}),
        )
        .await;
    assert_eq!(out["kind"], "series");
    assert!(out["samples"][0]["series"]["y"].as_array().unwrap().len() <= 2);
    let (_, out) = read
        .post(
            &app.m("/derived-metrics/evaluate"),
            &json!({"case_execution_id": ce, "expression": "frames"}),
        )
        .await;
    assert_eq!(out["samples"][0]["status"], "missing");
    let (status, _) = read
        .post(
            &app.m("/derived-metrics/evaluate"),
            &json!({"case_execution_id": Uuid::new_v4(), "expression": "load_time"}),
        )
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // Derived metrics in the trend of a chart, with no value counted.
    let point = trend_point(&ui, &app, "derived.plus").await;
    assert!(close(&point["a.mean"], 5.125), "{point}");
    let point = trend_point(&ui, &app, "time_to(series.fps, 1000)").await;
    assert_eq!(
        (point["a.n"].as_f64(), point["a.n_no_value"].as_f64()),
        (Some(0.0), Some(2.0)),
        "{point}"
    );
    assert_eq!(point["a.mean"], Value::Null);
}

/// The columns of the only point of the built-in trend of `metric`, by name.
async fn trend_point(ui: &Api, app: &TestApp, metric: &str) -> Value {
    let (status, events) = ndjson(
        ui,
        &app.u("/charts/trends/run"),
        &json!({"variables": {"metric": metric}}),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{events:?}");
    let result = events.iter().find(|e| e["type"] == "result").unwrap();
    // The line sits in the panel of its case and device.
    let mut tree = &result["tree"];
    while let Some(groups) = tree["groups"].as_array() {
        assert_eq!(groups.len(), 1, "{result}");
        tree = &groups[0]["tree"];
    }
    let frames = tree["frames"].as_array().unwrap();
    assert_eq!(frames.len(), 1, "{result}");
    let frame = &frames[0];
    assert_eq!(frame["points"].as_array().unwrap().len(), 1, "{result}");
    let names = frame["columns"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["name"].as_str().unwrap().to_owned());
    names
        .zip(
            frame["points"][0]["values"]
                .as_array()
                .unwrap()
                .iter()
                .cloned(),
        )
        .collect::<serde_json::Map<_, _>>()
        .into()
}

//! Metadata of attachments and their places on series and charts (FR-5,
//! FR-19, FR-22, ADR 0030).

mod common;

use reqwest::StatusCode;
use reqwest::header::HeaderValue;
use serde_json::{Value, json};
use track_record_server::db::TokenScope;
use uuid::Uuid;

use common::*;

/// Uploads `file_name` to the run (and the case execution and sample, if
/// given) with `metadata` as the raw `X-Attachment-Metadata`.
async fn upload(
    api: &Api,
    app: &TestApp,
    id: Uuid,
    run: Uuid,
    owner: Option<(Uuid, Option<Uuid>)>,
    metadata: Option<&[u8]>,
) -> (StatusCode, Value) {
    let mut url = format!("/runs/{run}/attachments/{id}?file_name=shot.png");
    if let Some((ce, sample)) = owner {
        url.push_str(&format!("&case_execution_id={ce}"));
        if let Some(sample) = sample {
            url.push_str(&format!("&sample_id={sample}"));
        }
    }
    let mut rb = app
        .client
        .put(app.m(&url))
        .header("content-type", "image/png")
        .body(b"png".to_vec());
    if let Some(m) = metadata {
        rb = rb.header(
            "x-attachment-metadata",
            HeaderValue::from_bytes(m).expect("a header value"),
        );
    }
    let response = api.raw(rb).await;
    let status = response.status();
    let body = response.json().await.unwrap_or(Value::Null);
    (status, body)
}

/// The ids of the samples of a case execution, by repetition.
async fn samples(api: &Api, app: &TestApp, ce: Uuid) -> Vec<Uuid> {
    let (_, detail) = api.get(&app.m(&format!("/case-executions/{ce}"))).await;
    detail["samples"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| serde_json::from_value(s["id"].clone()).unwrap())
        .collect()
}

#[tokio::test]
async fn metadata_is_stored_checked_and_part_of_a_retry() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    let (run, _) = seed_run(&write, &app, "pixel-8", "2026-11-20T22:00:00Z").await;

    let id = Uuid::new_v4();
    // The JSON escape of ö here, the raw UTF-8 in the retry below.
    let metadata = r#"{"time": {"value": 5.1, "unit": "s"}, "camera": "fr\u00f6nt", "frame": 1.0}"#;
    let (status, body) = upload(&write, &app, id, run, None, Some(metadata.as_bytes())).await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let (_, meta) = write.get(&app.m(&format!("/attachments/{id}"))).await;
    assert_eq!(
        meta["metadata"],
        json!({"time": {"value": 5.1, "unit": "s"}, "camera": "frönt", "frame": 1.0})
    );
    let (_, detail) = write.get(&app.m(&format!("/runs/{run}"))).await;
    assert_eq!(detail["attachments"][0]["metadata"], meta["metadata"]);
    let (_, list) = write.get(&app.m(&format!("/runs/{run}/attachments"))).await;
    assert_eq!(list[0]["metadata"], meta["metadata"]);

    // A retry compares the metadata as JSON: key order and the spelling of
    // numbers do not matter, raw UTF-8 equals its escape.
    let same = r#"{"frame": 1.00, "camera": "frönt", "time": {"unit": "s", "value": 5.10}}"#;
    let (status, _) = upload(&write, &app, id, run, None, Some(same.as_bytes())).await;
    assert_eq!(status, StatusCode::OK);
    // Other metadata, or none, is other content.
    let (status, body) = upload(&write, &app, id, run, None, Some(br#"{"frame": 2}"#)).await;
    assert_eq!(status, StatusCode::CONFLICT, "{body}");
    let (status, _) = upload(&write, &app, id, run, None, None).await;
    assert_eq!(status, StatusCode::CONFLICT);

    // Without the header the metadata is empty.
    let plain = Uuid::new_v4();
    let (status, _) = upload(&write, &app, plain, run, None, None).await;
    assert_eq!(status, StatusCode::CREATED);
    let (_, meta) = write.get(&app.m(&format!("/attachments/{plain}"))).await;
    assert_eq!(meta["metadata"], json!({}));

    // Rejected before anything is stored.
    let long = format!(r#"{{"note": "{}"}}"#, "x".repeat(4096));
    for (metadata, status, code) in [
        (&b"{time: 5}"[..], StatusCode::BAD_REQUEST, "bad_request"),
        (
            b"[1, 2]",
            StatusCode::UNPROCESSABLE_ENTITY,
            "validation_failed",
        ),
        (
            br#"{"": 1}"#,
            StatusCode::UNPROCESSABLE_ENTITY,
            "validation_failed",
        ),
        (
            br#"{"time": {"value": "5", "unit": "s"}}"#,
            StatusCode::UNPROCESSABLE_ENTITY,
            "validation_failed",
        ),
        (
            long.as_bytes(),
            StatusCode::UNPROCESSABLE_ENTITY,
            "validation_failed",
        ),
    ] {
        let id = Uuid::new_v4();
        let (got, body) = upload(&write, &app, id, run, None, Some(metadata)).await;
        assert_eq!(got, status, "{}: {body}", String::from_utf8_lossy(metadata));
        assert_eq!(body["code"], code, "{body}");
        let (got, _) = write.get(&app.m(&format!("/attachments/{id}"))).await;
        assert_eq!(got, StatusCode::NOT_FOUND);
    }
    // Nothing but the two stored files on the volume.
    let dir = app.attachment_dir.path().join("runs").join(run.to_string());
    assert_eq!(std::fs::read_dir(dir).unwrap().count(), 2);
}

#[tokio::test]
async fn attachments_of_a_sample_sit_on_its_series_of_the_same_dimension() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    let (run, ce) = seed_run(&write, &app, "pixel-8", "2026-11-20T22:00:00Z").await;
    let ids = samples(&write, &app, ce).await;
    let (first, second) = (ids[0], ids[1]);

    // The fps series of the seeded samples are over `time` in s.
    let in_ms = Uuid::new_v4();
    let in_s = Uuid::new_v4();
    let other_dimension = Uuid::new_v4();
    let wrong_unit = Uuid::new_v4();
    let of_the_case = Uuid::new_v4();
    let of_the_second = Uuid::new_v4();
    for (id, owner, metadata) in [
        (
            in_ms,
            Some((ce, Some(first))),
            &br#"{"time": {"value": 1500, "unit": "ms"}}"#[..],
        ),
        (
            in_s,
            Some((ce, Some(first))),
            br#"{"time": {"value": 0.25, "unit": "s"}, "camera": "a"}"#,
        ),
        (
            other_dimension,
            Some((ce, Some(first))),
            br#"{"bytes": {"value": 3, "unit": "MB"}}"#,
        ),
        (
            wrong_unit,
            Some((ce, Some(first))),
            br#"{"time": {"value": 3, "unit": "MB"}}"#,
        ),
        (
            of_the_case,
            Some((ce, None)),
            br#"{"time": {"value": 1, "unit": "s"}}"#,
        ),
        (of_the_second, Some((ce, Some(second))), br#"{"time": 2}"#),
    ] {
        let (status, body) = upload(&write, &app, id, run, owner, Some(metadata)).await;
        assert_eq!(status, StatusCode::CREATED, "{body}");
    }

    let check = |detail: &Value| {
        let series = |i: usize| detail["samples"][i]["series"][0]["attachments"].clone();
        // Ordered by x, in the series' unit.
        assert_eq!(
            series(0),
            json!([
                {"attachment_id": in_s, "x": 0.25},
                {"attachment_id": in_ms, "x": 1.5},
            ]),
            "{detail}"
        );
        // A plain number is a quantity without a unit; `s` is not.
        assert_eq!(series(1), json!([]), "{detail}");
    };
    let (_, detail) = write.get(&app.m(&format!("/case-executions/{ce}"))).await;
    check(&detail);
    let (_, detail) = app
        .ui_client()
        .get(&app.u(&format!("/case-executions/{ce}")))
        .await;
    check(&detail);
}

/// One line per sample of `series.fps`, with or without attachments.
fn fps_lines(kind: &str, attachments: bool) -> Value {
    json!({
        "format": 1,
        "nodes": [
            {"id": "fps", "type": "source", "metric": "series.fps", "x_unit": "ms"},
            {"id": "chart", "type": kind, "input": "fps", "x": "x", "y": "y",
             "attachments": attachments}
        ]
    })
}

fn chart_result(events: &[Value]) -> &Value {
    events
        .iter()
        .find(|e| e["type"] == "result")
        .unwrap_or_else(|| panic!("no result: {events:#?}"))
}

#[tokio::test]
async fn a_line_or_scatter_with_attachments_gets_their_places_on_x() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    let ui = app.ui_client();
    let (run, ce) = seed_run(&write, &app, "pixel-8", "2026-11-20T22:00:00Z").await;
    let first = samples(&write, &app, ce).await[0];
    let shot = Uuid::new_v4();
    let (status, _) = upload(
        &write,
        &app,
        shot,
        run,
        Some((ce, Some(first))),
        Some(br#"{"time": {"value": 0.5, "unit": "s"}}"#),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    // Not placed: no quantity on a dimension of the chart.
    let note = Uuid::new_v4();
    let (status, _) = upload(
        &write,
        &app,
        note,
        run,
        Some((ce, Some(first))),
        Some(br#"{"camera": "front"}"#),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    for kind in ["line", "scatter"] {
        let (status, events) = ndjson(
            &ui,
            &app.u("/charts/run"),
            &json!({"spec": fps_lines(kind, true)}),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{events:?}");
        let result = chart_result(&events);
        // In the axis unit: the source converts x to ms.
        assert_eq!(
            result["attachments"],
            json!([{
                "attachment": result["attachments"][0]["attachment"].clone(),
                "places": [{"dimension": "time", "unit": "ms", "x": 500.0}],
            }]),
            "{kind}: {result}"
        );
        assert_eq!(result["attachments"][0]["attachment"]["id"], json!(shot));
        assert_eq!(
            result["attachments"][0]["attachment"]["sample_id"],
            json!(first)
        );

        // Without the setting there is no list.
        let (_, events) = ndjson(
            &ui,
            &app.u("/charts/run"),
            &json!({"spec": fps_lines(kind, false)}),
        )
        .await;
        assert!(chart_result(&events).get("attachments").is_none());
    }

    // Lines that merge samples have no sample to place them on.
    let merged = json!({
        "format": 1,
        "nodes": [
            {"id": "fps", "type": "source", "metric": "series.fps"},
            {"id": "grid", "type": "resample", "input": "fps", "points": 5},
            {"id": "median", "type": "combine", "input": "grid",
             "functions": [{"function": "percentile", "p": 50}]},
            {"id": "chart", "type": "line", "input": "median", "x": "x", "y": "p50",
             "attachments": true}
        ]
    });
    let (status, events) = ndjson(&ui, &app.u("/charts/run"), &json!({"spec": merged})).await;
    assert_eq!(status, StatusCode::OK, "{events:?}");
    assert_eq!(chart_result(&events)["attachments"], json!([]));

    // The built-in series chart shows them on lines per sample.
    let run_series = |split: Value| {
        let ui = &ui;
        let url = app.u("/charts/series/run");
        async move {
            let (status, events) = ndjson(
                ui,
                &url,
                &json!({"variables": {"metric": "series.fps", "split": split}}),
            )
            .await;
            assert_eq!(status, StatusCode::OK, "{events:?}");
            chart_result(&events)["attachments"].clone()
        }
    };
    let per_sample = run_series(json!(["run.id", "sample.id"])).await;
    assert_eq!(
        per_sample[0]["attachment"]["id"],
        json!(shot),
        "{per_sample}"
    );
    assert_eq!(
        per_sample[0]["places"],
        json!([{"dimension": "time", "unit": "s", "x": 0.5}])
    );
    assert_eq!(run_series(json!(["run.id"])).await, json!([]));
}

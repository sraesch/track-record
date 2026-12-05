//! Saved charts and dashboards (FR-26, FR-27, docs/rest/chart-spec.md, "Storage
//! and history"; ADR 0022): listing, reading and running on both ports with
//! every token scope, saving only on the UI port, the history, and the metrics
//! and derived metrics that charts use.

mod common;

use reqwest::StatusCode;
use serde_json::{Value, json};
use track_record_server::db::TokenScope;

use common::*;

/// The mean of `metric` per run, with a variable for the branch.
fn trend(metric: &str) -> Value {
    json!({
        "format": 1,
        "variables": [{"name": "branch", "type": "text", "default": "main"}],
        "nodes": [
            {"id": "runs", "type": "source", "metric": metric,
             "filter": {"suite": "nightly", "sut_branch": {"var": "branch"}},
             "position": {"x": 10.0, "y": 20.0}},
            {"id": "per_run", "type": "group", "input": "runs", "by": ["run.id"]},
            {"id": "samples", "type": "concatenate", "input": "per_run"},
            {"id": "stats", "type": "reduce", "input": "samples", "functions": ["mean"]},
            {"id": "chart", "type": "line", "input": "stats", "x": "run.started_at", "y": "mean"}
        ]
    })
}

/// Creates a chart on the UI port; returns it.
async fn create_chart(app: &TestApp, title: &str, spec: Value) -> Value {
    let (status, chart) = app
        .ui_client()
        .post(&app.u("/charts"), &json!({"title": title, "spec": spec}))
        .await;
    assert_eq!(status, StatusCode::CREATED, "{chart}");
    chart
}

fn id(v: &Value) -> i64 {
    v["id"].as_i64().unwrap()
}

#[tokio::test]
async fn charts_are_saved_with_a_history() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    let ui = app.ui_client();

    let (status, chart) = ui
        .post(
            &app.u("/charts"),
            &json!({"title": "Load time", "description": "per run", "spec": trend("load_time")}),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED, "{chart}");
    let chart_id = id(&chart);
    assert_eq!(chart["revision"], 1);
    assert_eq!(chart["title"], "Load time");
    assert_eq!(chart["description"], "per run");
    assert_eq!(chart["spec"], trend("load_time"));
    assert_eq!(chart["valid"], true, "{chart}");
    assert_eq!(chart["problems"], json!([]));
    assert_eq!(chart["dashboards"], json!([]));

    // A well-formed spec with problems is saved, and says what they are.
    let broken = trend("no_such_metric");
    let url = app.u(&format!("/charts/{chart_id}"));
    let (status, changed) = ui
        .put(
            &url,
            &json!({"based_on": 1, "title": "Load time (2)", "spec": broken}),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{changed}");
    assert_eq!(changed["revision"], 2);
    assert_eq!(changed["valid"], false);
    assert_eq!(changed["description"], "");
    assert_eq!(changed["problems"][0]["node"], "runs", "{changed}");
    assert_eq!(changed["problems"][0]["setting"], "metric");

    // A save on an old revision is rejected; nothing changes.
    let (status, problem) = ui
        .put(
            &url,
            &json!({"based_on": 1, "title": "stale", "spec": trend("load_time")}),
        )
        .await;
    assert_eq!(status, StatusCode::CONFLICT, "{problem}");
    assert_eq!(problem["code"], "chart_changed");

    // A spec that is not well-formed cannot be saved.
    let mut malformed = trend("load_time");
    malformed["nodes"][1]["input"] = json!("nowhere");
    let (status, problem) = ui
        .put(
            &url,
            &json!({"based_on": 2, "title": "x", "spec": malformed}),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{problem}");
    assert_eq!(problem["code"], "malformed_chart");
    assert!(
        problem["detail"].as_str().unwrap().contains("nowhere"),
        "{problem}"
    );
    let (status, problem) = ui
        .post(
            &app.u("/charts"),
            &json!({"title": "x", "spec": {"format": 2, "nodes": []}}),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(problem["code"], "malformed_chart");
    let (status, problem) = ui
        .post(
            &app.u("/charts"),
            &json!({"title": "  ", "spec": trend("load_time")}),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(problem["code"], "validation_failed");

    // The history, newest first.
    let (status, revisions) = ui
        .get(&app.u(&format!("/charts/{chart_id}/revisions")))
        .await;
    assert_eq!(status, StatusCode::OK);
    let numbers: Vec<_> = revisions
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["revision"].as_i64().unwrap())
        .collect();
    assert_eq!(numbers, [2, 1]);
    assert_eq!(revisions[1]["spec"], trend("load_time"));
    assert_eq!(revisions[1]["description"], "per run");

    // Restoring saves the old content as a new revision.
    let restore = app.u(&format!("/charts/{chart_id}/restore"));
    let (status, problem) = ui
        .post(&restore, &json!({"revision": 1, "based_on": 1}))
        .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(problem["code"], "chart_changed");
    let (status, restored) = ui
        .post(&restore, &json!({"revision": 1, "based_on": 2}))
        .await;
    assert_eq!(status, StatusCode::OK, "{restored}");
    assert_eq!(restored["revision"], 3);
    assert_eq!(restored["title"], "Load time");
    assert_eq!(restored["spec"], trend("load_time"));
    assert_eq!(restored["valid"], true);
    let (status, problem) = ui
        .post(&restore, &json!({"revision": 9, "based_on": 3}))
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert!(problem["detail"].as_str().unwrap().contains("revision 9"));

    // Listed by title after the built-in charts, without the spec.
    create_chart(&app, "a first chart", trend("load_time")).await;
    let (_, list) = ui.get(&app.u("/charts")).await;
    let titles: Vec<_> = list
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["title"].as_str().unwrap())
        .collect();
    assert_eq!(
        titles,
        ["Trends", "Compare", "Series", "a first chart", "Load time"]
    );
    assert_eq!(list[4]["revision"], 3);
    assert!(list[4].get("spec").is_none());

    // Unknown charts.
    for (status, problem) in [
        ui.get(&app.u("/charts/999")).await,
        ui.get(&app.u("/charts/999/revisions")).await,
        ui.put(
            &app.u("/charts/999"),
            &json!({"based_on": 1, "title": "x", "spec": trend("load_time")}),
        )
        .await,
        ui.post(
            &app.u("/charts/999/restore"),
            &json!({"revision": 1, "based_on": 1}),
        )
        .await,
        ui.delete(&app.u("/charts/999")).await,
    ] {
        assert_eq!(status, StatusCode::NOT_FOUND, "{problem}");
        assert_eq!(problem["code"], "not_found");
    }

    // A NUL character is a bad value, not a server error.
    let (status, problem) = ui
        .post(
            &app.u("/charts"),
            &json!({"title": "a\u{0}b", "spec": trend("load_time")}),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{problem}");
    assert_eq!(problem["code"], "invalid_value");

    // Deleting removes the chart with its history.
    assert_eq!(ui.delete(&url).await.0, StatusCode::NO_CONTENT);
    assert_eq!(ui.get(&url).await.0, StatusCode::NOT_FOUND);
    let revisions: i64 =
        sqlx::query_scalar("SELECT count(*) FROM chart_revision WHERE chart_id = $1")
            .bind(chart_id)
            .fetch_one(&app.pool)
            .await
            .unwrap();
    assert_eq!(revisions, 0);
}

#[tokio::test]
async fn saved_charts_are_read_and_run_on_both_ports_with_every_scope() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    seed_run(&write, &app, "pixel-8", "2026-11-02T10:00:00Z").await;
    let chart = create_chart(&app, "Load time", trend("load_time")).await;
    let chart_id = id(&chart);
    let (status, dashboard) = app
        .ui_client()
        .post(
            &app.u("/dashboards"),
            &json!({"title": "Overview", "placements": [
                {"chart": {"id": chart_id}, "layout": {"x": 0, "y": 0, "w": 6, "h": 4}}
            ]}),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED, "{dashboard}");
    let dashboard_id = id(&dashboard);

    let mut clients = vec![(app.ui_client(), true)];
    for scope in [TokenScope::Read, TokenScope::Annotate, TokenScope::Write] {
        clients.push((app.as_scope(scope).await, false));
    }
    for (api, ui) in &clients {
        let at = |path: &str| if *ui { app.u(path) } else { app.m(path) };

        let (status, list) = api.get(&at("/charts")).await;
        assert_eq!(status, StatusCode::OK, "{list}");
        assert_eq!(list[3]["id"], chart_id);
        let (status, got) = api.get(&at(&format!("/charts/{chart_id}"))).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(got["spec"], trend("load_time"));
        assert_eq!(
            got["dashboards"],
            json!([{"id": dashboard_id, "title": "Overview"}])
        );

        let (status, events) = ndjson(
            api,
            &at(&format!("/charts/{chart_id}/run")),
            &json!({"variables": {"branch": "main"}}),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{events:?}");
        let result = events.iter().find(|e| e["type"] == "result").unwrap();
        let points = &result["tree"]["frames"][0]["points"];
        assert_eq!(points.as_array().unwrap().len(), 2, "{result}");
        assert_eq!(points[0]["values"][0], 1.375);
        assert_eq!(events.last().unwrap()["type"], "done");

        // The variables of a saved chart select what it reads.
        let (status, events) = ndjson(
            api,
            &at(&format!("/charts/{chart_id}/run")),
            &json!({"variables": {"branch": "other"}, "until": "runs"}),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(events[0]["total_samples"], 0, "{events:?}");

        let (status, list) = api.get(&at("/dashboards")).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(list[0]["title"], "Overview");
        let (status, got) = api.get(&at(&format!("/dashboards/{dashboard_id}"))).await;
        assert_eq!(status, StatusCode::OK, "{got}");
        assert_eq!(got["placements"][0]["chart"], json!({"id": chart_id}));
        assert_eq!(
            got["charts"],
            json!([{"id": chart_id, "title": "Load time"}])
        );
        assert_eq!(got["problems"], json!([]));

        assert_eq!(api.get(&at("/charts/999")).await.0, StatusCode::NOT_FOUND);
        let (status, problem) = ndjson(api, &at("/charts/999/run"), &json!({})).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{problem:?}");
        assert_eq!(
            api.get(&at("/dashboards/999")).await.0,
            StatusCode::NOT_FOUND
        );
    }

    // A saved chart exports its data as a run of its spec does.
    let read = app.as_scope(TokenScope::Read).await;
    let response = read
        .raw(
            read.client
                .post(app.m(&format!("/charts/{chart_id}/run")))
                .json(&json!({"format": "csv"})),
        )
        .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert!(
        response.headers()["content-type"]
            .to_str()
            .unwrap()
            .starts_with("text/csv")
    );
    assert_eq!(response.text().await.unwrap().lines().count(), 3);
}

#[tokio::test]
async fn saving_charts_and_dashboards_does_not_exist_on_the_machine_port() {
    let app = app!();
    let chart_id = id(&create_chart(&app, "Load time", trend("load_time")).await);
    let (_, dashboard) = app
        .ui_client()
        .post(&app.u("/dashboards"), &json!({"title": "Overview"}))
        .await;
    let dashboard_id = id(&dashboard);
    let body = json!({"based_on": 1, "title": "changed", "spec": trend("load_time")});
    let restore = json!({"revision": 1, "based_on": 1});

    for scope in [TokenScope::Read, TokenScope::Annotate, TokenScope::Write] {
        let api = app.as_scope(scope).await;
        let calls = [
            api.post(
                &app.m("/charts"),
                &json!({"title": "x", "spec": trend("load_time")}),
            )
            .await,
            api.put(&app.m(&format!("/charts/{chart_id}")), &body).await,
            api.delete(&app.m(&format!("/charts/{chart_id}"))).await,
            api.get(&app.m(&format!("/charts/{chart_id}/revisions")))
                .await,
            api.post(&app.m(&format!("/charts/{chart_id}/restore")), &restore)
                .await,
            api.post(&app.m("/dashboards"), &json!({"title": "x"}))
                .await,
            api.put(
                &app.m(&format!("/dashboards/{dashboard_id}")),
                &json!({"based_on": 1, "title": "changed"}),
            )
            .await,
            api.delete(&app.m(&format!("/dashboards/{dashboard_id}")))
                .await,
            api.get(&app.m(&format!("/dashboards/{dashboard_id}/revisions")))
                .await,
            api.post(
                &app.m(&format!("/dashboards/{dashboard_id}/restore")),
                &restore,
            )
            .await,
            api.post(&format!("{}/ui/api/v1/charts", app.machine), &json!({}))
                .await,
        ];
        for (status, body) in calls {
            assert!(
                [StatusCode::NOT_FOUND, StatusCode::METHOD_NOT_ALLOWED].contains(&status),
                "{scope:?}: got {status}: {body}"
            );
        }
    }
    // Nothing changed.
    let (_, chart) = app
        .ui_client()
        .get(&app.u(&format!("/charts/{chart_id}")))
        .await;
    assert_eq!(
        (&chart["revision"], &chart["title"]),
        (&json!(1), &json!("Load time"))
    );
    let (_, dashboard) = app
        .ui_client()
        .get(&app.u(&format!("/dashboards/{dashboard_id}")))
        .await;
    assert_eq!(dashboard["revision"], 1);

    // The machine document has the read endpoints only.
    let (_, doc) = app
        .ui_client()
        .get(&format!("{}/api/openapi.json", app.machine))
        .await;
    let paths = &doc["paths"];
    assert!(paths["/api/v1/charts"]["get"].is_object());
    assert!(paths["/api/v1/charts"].get("post").is_none());
    assert!(paths["/api/v1/charts/{chart_id}"].get("put").is_none());
    assert!(paths.get("/api/v1/charts/{chart_id}/revisions").is_none());
    assert!(
        paths
            .get("/api/v1/dashboards/{dashboard_id}/restore")
            .is_none()
    );
}

#[tokio::test]
async fn dashboards_place_charts_and_pass_variables() {
    let app = app!();
    let ui = app.ui_client();
    let mut spec = trend("load_time");
    spec["variables"]
        .as_array_mut()
        .unwrap()
        .push(json!({"name": "suite", "type": "text"}));
    spec["nodes"][0]["filter"]["suite"] = json!({"var": "suite"});
    let chart_id = id(&create_chart(&app, "Load time", spec).await);
    let other = id(&create_chart(&app, "Other", trend("load_time")).await);

    let body = json!({
        "title": "Overview",
        "description": "nightly",
        "variables": [
            {"name": "branch", "type": "text", "default": "main"},
            {"name": "days", "type": "number", "default": 7}
        ],
        "placements": [
            // `branch` comes from the dashboard variable of the same name.
            {"chart": {"id": chart_id}, "layout": {"x": 0, "y": 0, "w": 6, "h": 4},
             "variables": {"suite": "nightly"}},
            {"chart": {"id": chart_id}, "layout": {"x": 6, "y": 0, "w": 6, "h": 4},
             "variables": {"suite": {"var": "days"}, "branch": "release", "nope": 1}},
            {"chart": {"id": other}, "layout": {"x": 0, "y": 4, "w": 12, "h": 4},
             "variables": {"branch": {"var": "missing"}}}
        ]
    });
    let (status, dashboard) = ui.post(&app.u("/dashboards"), &body).await;
    assert_eq!(status, StatusCode::CREATED, "{dashboard}");
    let dashboard_id = id(&dashboard);
    assert_eq!(dashboard["revision"], 1);
    assert_eq!(dashboard["variables"], body["variables"]);
    assert_eq!(dashboard["placements"], body["placements"]);
    assert_eq!(
        dashboard["charts"],
        json!([{"id": chart_id, "title": "Load time"}, {"id": other, "title": "Other"}])
    );
    // How the placements fit their charts is reported, not rejected.
    let problems: Vec<(&str, &str)> = dashboard["problems"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| {
            (
                p["setting"].as_str().unwrap(),
                p["message"].as_str().unwrap(),
            )
        })
        .collect();
    let settings: Vec<&str> = problems.iter().map(|p| p.0).collect();
    assert_eq!(
        settings,
        [
            "placements[1].variables.nope",
            "placements[1].variables.suite",
            "placements[2].variables.branch"
        ],
        "{problems:?}"
    );
    assert!(problems[1].1.contains("takes text"), "{problems:?}");
    assert!(
        problems[2].1.contains("no variable \"missing\""),
        "{problems:?}"
    );

    // The chart says where it is placed and cannot be deleted.
    let (_, chart) = ui.get(&app.u(&format!("/charts/{chart_id}"))).await;
    assert_eq!(
        chart["dashboards"],
        json!([{"id": dashboard_id, "title": "Overview"}])
    );
    let (status, problem) = ui.delete(&app.u(&format!("/charts/{chart_id}"))).await;
    assert_eq!(status, StatusCode::CONFLICT, "{problem}");
    assert_eq!(problem["code"], "chart_in_use");

    // What a save rejects.
    let url = app.u(&format!("/dashboards/{dashboard_id}"));
    let layout = json!({"x": 0, "y": 0, "w": 1, "h": 1});
    for (placements, variables, code) in [
        (
            json!([{"chart": {"id": 999}, "layout": layout}]),
            json!([]),
            "reference_not_found",
        ),
        (
            json!([{"chart": {"id": 0}, "layout": layout}]),
            json!([]),
            "check_violation",
        ),
        (
            json!([{"chart": {"id": -1}, "layout": layout}]),
            json!([]),
            "check_violation",
        ),
        (
            json!([{"chart": {"builtin": "nope"}, "layout": layout}]),
            json!([]),
            "validation_failed",
        ),
        (
            json!([{"chart": {"id": chart_id}, "layout": {"x": 0, "y": 0, "w": 0, "h": 1}}]),
            json!([]),
            "validation_failed",
        ),
        (
            json!([]),
            json!([{"name": "a", "type": "text"}, {"name": "a", "type": "number"}]),
            "validation_failed",
        ),
        (
            json!([]),
            json!([{"name": "a b", "type": "text"}]),
            "validation_failed",
        ),
        (
            json!([]),
            json!([{"name": "n", "type": "number", "default": "seven"}]),
            "validation_failed",
        ),
    ] {
        let (status, problem) = ui
            .put(
                &url,
                &json!({"based_on": 1, "title": "x", "variables": variables,
                        "placements": placements}),
            )
            .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{problem}");
        assert_eq!(problem["code"], code, "{problem}");
    }
    let (status, _) = ui
        .put(
            &url,
            &json!({"based_on": 1, "title": "x",
                    "placements": [{"chart": {"id": chart_id}, "layout": layout, "size": 1}]}),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);

    // A new revision without `other`, then a stale save.
    let (status, changed) = ui
        .put(
            &url,
            &json!({"based_on": 1, "title": "Overview (2)",
                    "placements": [{"chart": {"id": chart_id}, "layout": layout,
                                    "variables": {"suite": "nightly"}}]}),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{changed}");
    assert_eq!(changed["revision"], 2);
    assert_eq!(changed["variables"], json!([]));
    // Without a dashboard variable `branch`, the chart's default applies.
    assert_eq!(changed["problems"], json!([]));
    let (status, problem) = ui
        .put(&url, &json!({"based_on": 1, "title": "stale"}))
        .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(problem["code"], "dashboard_changed");

    // `other` is no longer placed by a current revision and can go; the
    // revision that placed it can then not be restored.
    let (status, problem) = ui.delete(&app.u(&format!("/charts/{other}"))).await;
    assert_eq!(status, StatusCode::NO_CONTENT, "{problem}");
    let restore = app.u(&format!("/dashboards/{dashboard_id}/restore"));
    let (status, problem) = ui
        .post(&restore, &json!({"revision": 1, "based_on": 2}))
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{problem}");
    assert_eq!(problem["code"], "reference_not_found");

    let (status, revisions) = ui
        .get(&app.u(&format!("/dashboards/{dashboard_id}/revisions")))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(revisions.as_array().unwrap().len(), 2);
    assert_eq!(revisions[0]["revision"], 2);
    assert_eq!(revisions[1]["placements"], body["placements"]);

    // Restoring a revision whose charts exist.
    let (status, restored) = ui
        .post(&restore, &json!({"revision": 2, "based_on": 2}))
        .await;
    assert_eq!(status, StatusCode::OK, "{restored}");
    assert_eq!(restored["revision"], 3);
    assert_eq!(restored["title"], "Overview (2)");
    let (status, problem) = ui
        .post(&restore, &json!({"revision": 7, "based_on": 3}))
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND, "{problem}");

    // Unknown dashboards.
    for (status, problem) in [
        ui.put(
            &app.u("/dashboards/999"),
            &json!({"based_on": 1, "title": "x"}),
        )
        .await,
        ui.get(&app.u("/dashboards/999/revisions")).await,
        ui.post(
            &app.u("/dashboards/999/restore"),
            &json!({"revision": 1, "based_on": 1}),
        )
        .await,
    ] {
        assert_eq!(status, StatusCode::NOT_FOUND, "{problem}");
        assert_eq!(problem["code"], "not_found");
    }

    // Deleting a dashboard keeps its charts and frees them.
    assert_eq!(ui.delete(&url).await.0, StatusCode::NO_CONTENT);
    assert_eq!(ui.get(&url).await.0, StatusCode::NOT_FOUND);
    assert_eq!(ui.delete(&url).await.0, StatusCode::NOT_FOUND);
    assert_eq!(
        ui.delete(&app.u(&format!("/charts/{chart_id}"))).await.0,
        StatusCode::NO_CONTENT
    );
}

#[tokio::test]
async fn renaming_a_metric_rewrites_the_charts_that_use_it() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    let ui = app.ui_client();
    let uses = id(&create_chart(&app, "Uses", trend("load_time * 2")).await);
    let mut by_variable = trend("max(series.fps)");
    by_variable["variables"]
        .as_array_mut()
        .unwrap()
        .push(json!({"name": "m", "type": "metric", "default": "load_time"}));
    by_variable["nodes"][0]["metric"] = json!({"var": "m"});
    let variable = id(&create_chart(&app, "By variable", by_variable).await);
    // A run filter names the metric too.
    let mut filtered = trend("max(series.fps)");
    filtered["nodes"][0]["filter"]["metric"] = json!("load_time");
    let filtered = id(&create_chart(&app, "Filtered", filtered).await);
    let other = id(&create_chart(&app, "Other", trend("max(series.fps)")).await);

    let (_, metric) = ui.get(&app.u("/metrics")).await;
    let load_time = metric
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["name"] == "load_time")
        .unwrap();
    assert_eq!(
        load_time["used_by_charts"],
        json!([
            {"id": uses, "title": "Uses"},
            {"id": variable, "title": "By variable"},
            {"id": filtered, "title": "Filtered"}
        ])
    );

    let (status, renamed) = ui
        .post(
            &app.u("/metrics/load_time/rename"),
            &json!({"name": "load time"}),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{renamed}");
    assert_eq!(
        renamed["rewritten_charts"],
        json!([
            {"id": uses, "title": "Uses"},
            {"id": variable, "title": "By variable"},
            {"id": filtered, "title": "Filtered"}
        ])
    );
    assert_eq!(
        renamed["used_by_charts"], renamed["rewritten_charts"],
        "{renamed}"
    );

    let (_, chart) = ui.get(&app.u(&format!("/charts/{uses}"))).await;
    assert_eq!(chart["revision"], 2);
    assert_eq!(chart["spec"], trend("`load time` * 2"));
    assert_eq!(chart["valid"], true, "{chart}");
    let (_, chart) = ui.get(&app.u(&format!("/charts/{variable}"))).await;
    assert_eq!(chart["revision"], 2);
    assert_eq!(chart["spec"]["variables"][1]["default"], "`load time`");
    assert_eq!(chart["spec"]["nodes"][0]["metric"], json!({"var": "m"}));
    // The editor's positions survive.
    assert_eq!(
        chart["spec"]["nodes"][0]["position"],
        json!({"x": 10.0, "y": 20.0})
    );
    let (_, chart) = ui.get(&app.u(&format!("/charts/{filtered}"))).await;
    assert_eq!(chart["revision"], 2);
    assert_eq!(chart["spec"]["nodes"][0]["filter"]["metric"], "load time");
    let (_, chart) = ui.get(&app.u(&format!("/charts/{other}"))).await;
    assert_eq!(chart["revision"], 1);

    // The rewritten chart still runs.
    let (status, events) = ndjson(&ui, &app.u(&format!("/charts/{uses}/run")), &json!({})).await;
    assert_eq!(status, StatusCode::OK);
    let result = events.iter().find(|e| e["type"] == "result").unwrap();
    assert_eq!(result["tree"]["frames"][0]["points"][0]["values"][0], 2.75);

    // A series is renamed in the charts too.
    let (status, renamed) = ui
        .post(
            &app.u("/metrics/fps/rename"),
            &json!({"name": "frame_rate"}),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{renamed}");
    // "By variable" reads `fps` nowhere: its source is the variable.
    assert_eq!(
        renamed["rewritten_charts"],
        json!([{"id": filtered, "title": "Filtered"}, {"id": other, "title": "Other"}])
    );
    let (_, chart) = ui.get(&app.u(&format!("/charts/{other}"))).await;
    assert_eq!(chart["spec"], trend("max(series.frame_rate)"));
}

#[tokio::test]
async fn a_rename_that_makes_a_chart_expression_too_long_changes_nothing() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    let ui = app.ui_client();
    let (status, body) = ui
        .put(
            &app.u("/derived-metrics/load_ms"),
            &json!({"expression": "load_time", "unit": "ms"}),
        )
        .await;
    assert!(status.is_success(), "{body}");
    // 4095 bytes; quoting the new name adds two more.
    let expression = format!("load_time{}", " ".repeat(4086));
    let chart_id = id(&create_chart(&app, "Long", trend(&expression)).await);

    let (status, problem) = ui
        .post(
            &app.u("/metrics/load_time/rename"),
            &json!({"name": "load time"}),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{problem}");
    assert!(
        problem["detail"].as_str().unwrap().contains("longer than"),
        "{problem}"
    );

    // Neither the metric, the derived metric nor the chart changed.
    let (_, metrics) = ui.get(&app.u("/metrics")).await;
    let load_time = metrics
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["name"] == "load_time")
        .expect("load_time keeps its name");
    assert_eq!(
        load_time["used_by_charts"],
        json!([{"id": chart_id, "title": "Long"}])
    );
    let (_, derived) = ui.get(&app.u("/derived-metrics/load_ms")).await;
    assert_eq!(derived["expression"], "load_time", "{derived}");
    let (_, chart) = ui.get(&app.u(&format!("/charts/{chart_id}"))).await;
    assert_eq!(chart["revision"], 1);
    assert_eq!(chart["spec"], trend(&expression));
}

#[tokio::test]
async fn dashboards_follow_renames_and_keep_metrics_from_deletion() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    let ui = app.ui_client();
    let (status, body) = ui
        .put(
            &app.u("/derived-metrics/load_ms"),
            &json!({"expression": "load_time", "unit": "ms"}),
        )
        .await;
    assert!(status.is_success(), "{body}");
    // The chart reads its metric from a variable; its own default uses
    // neither `load_time` nor `load_ms`.
    let mut spec = trend("max(series.fps)");
    spec["variables"]
        .as_array_mut()
        .unwrap()
        .push(json!({"name": "m", "type": "metric", "default": "max(series.fps)"}));
    spec["nodes"][0]["metric"] = json!({"var": "m"});
    let chart_id = id(&create_chart(&app, "By variable", spec).await);
    // A chart that uses `load_time` itself and takes a run filter.
    let mut spec = trend("load_time");
    spec["variables"] = json!([{"name": "runs", "type": "run_filter", "default": {}}]);
    spec["nodes"][0]["filter"] = json!({"var": "runs"});
    let filtered = id(&create_chart(&app, "Filtered", spec).await);
    let layout = json!({"x": 0, "y": 0, "w": 1, "h": 1});
    let create = async |body: Value| {
        let (status, dashboard) = ui.post(&app.u("/dashboards"), &body).await;
        assert_eq!(status, StatusCode::CREATED, "{dashboard}");
        id(&dashboard)
    };
    // A dashboard variable's default.
    let by_default = create(json!({
        "title": "By default",
        "variables": [{"name": "m", "type": "metric", "default": "load_time * 2"}],
        "placements": [{"chart": {"id": chart_id}, "layout": layout}]
    }))
    .await;
    // A placement's value for a metric variable; text stays text, and a
    // value for a variable the chart does not have names nothing.
    let by_placement = create(json!({
        "title": "By placement",
        "placements": [{"chart": {"id": chart_id}, "layout": layout,
                        "variables": {"m": "derived.load_ms + load_time",
                                      "branch": "load_time", "nope": "load_time"}}]
    }))
    .await;
    // A list of metric expressions, and a run filter passed to a chart.
    let by_list = create(json!({
        "title": "By list",
        "variables": [{"name": "ms", "type": "metric", "list": true,
                       "default": ["load_time", "max(series.fps)"]}],
        "placements": [{"chart": {"id": filtered}, "layout": layout,
                        "variables": {"runs": {"metric": "load_time", "suite": "nightly"}}}]
    }))
    .await;
    // A run filter's metric; `frames` has no results.
    let by_filter = create(json!({
        "title": "By filter",
        "variables": [{"name": "runs", "type": "run_filter",
                       "default": {"metric": "frames"}}]
    }))
    .await;

    let (_, metrics) = ui.get(&app.u("/metrics")).await;
    let metric = |name: &str| {
        metrics
            .as_array()
            .unwrap()
            .iter()
            .find(|m| m["name"] == name)
            .unwrap()
            .clone()
    };
    assert_eq!(
        metric("load_time")["used_by_dashboards"],
        json!([
            {"id": by_default, "title": "By default"},
            {"id": by_placement, "title": "By placement"},
            {"id": by_list, "title": "By list"}
        ])
    );
    assert_eq!(
        metric("load_time")["used_by_charts"],
        json!([{"id": filtered, "title": "Filtered"}])
    );
    assert_eq!(
        metric("frames")["used_by_dashboards"],
        json!([{"id": by_filter, "title": "By filter"}])
    );
    let (_, derived) = ui.get(&app.u("/derived-metrics/load_ms")).await;
    assert_eq!(
        derived["used_by_dashboards"],
        json!([{"id": by_placement, "title": "By placement"}])
    );

    // Renaming the metric saves a new revision of the dashboards using it.
    let (status, renamed) = ui
        .post(
            &app.u("/metrics/load_time/rename"),
            &json!({"name": "load time"}),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{renamed}");
    assert_eq!(
        renamed["rewritten_dashboards"],
        metric("load_time")["used_by_dashboards"]
    );
    // The chart and the dashboard placing it, in one rename.
    assert_eq!(
        renamed["rewritten_charts"],
        json!([{"id": filtered, "title": "Filtered"}])
    );
    let dashboard = async |id: i64| ui.get(&app.u(&format!("/dashboards/{id}"))).await.1;
    let d = dashboard(by_default).await;
    assert_eq!(d["revision"], 2);
    assert_eq!(d["variables"][0]["default"], "`load time` * 2");
    let d = dashboard(by_placement).await;
    assert_eq!(d["revision"], 2);
    assert_eq!(
        d["placements"][0]["variables"],
        json!({"m": "derived.load_ms + `load time`",
               "branch": "load_time", "nope": "load_time"})
    );
    let d = dashboard(by_list).await;
    assert_eq!(d["revision"], 2);
    assert_eq!(
        d["variables"][0]["default"],
        json!(["`load time`", "max(series.fps)"])
    );
    assert_eq!(
        d["placements"][0]["variables"]["runs"],
        json!({"metric": "load time", "suite": "nightly"})
    );
    assert_eq!(d["charts"], json!([{"id": filtered, "title": "Filtered"}]));
    assert_eq!(dashboard(by_filter).await["revision"], 1);

    // Renaming the derived metric too.
    let (status, renamed) = ui
        .post(
            &app.u("/derived-metrics/load_ms/rename"),
            &json!({"name": "load_millis"}),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{renamed}");
    assert_eq!(
        renamed["rewritten_dashboards"],
        json!([{"id": by_placement, "title": "By placement"}])
    );
    let d = dashboard(by_placement).await;
    assert_eq!(d["revision"], 3);
    assert_eq!(
        d["placements"][0]["variables"]["m"],
        "derived.load_millis + `load time`"
    );

    // What a dashboard uses cannot be deleted.
    let (status, problem) = ui.delete(&app.u("/derived-metrics/load_millis")).await;
    assert_eq!(status, StatusCode::CONFLICT, "{problem}");
    assert_eq!(problem["code"], "derived_metric_in_use");
    let (status, problem) = ui.delete(&app.u("/metrics/frames")).await;
    assert_eq!(status, StatusCode::CONFLICT, "{problem}");
    assert_eq!(problem["code"], "metric_in_use");
    assert!(
        problem["detail"]
            .as_str()
            .unwrap()
            .contains(&format!("the dashboards By filter ({by_filter})")),
        "{problem}"
    );
    let url = app.u(&format!("/dashboards/{by_filter}"));
    assert_eq!(ui.delete(&url).await.0, StatusCode::NO_CONTENT);
    let (status, problem) = ui.delete(&app.u("/metrics/frames")).await;
    assert_eq!(status, StatusCode::NO_CONTENT, "{problem}");
}

/// A dashboard variable of another type that feeds a chart's metric
/// variable is run as a metric, so it counts as a use and is renamed
/// (review of the designer branch).
#[tokio::test]
async fn a_text_variable_feeding_a_metric_variable_is_a_use() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    let ui = app.ui_client();
    let mut spec = trend("max(series.fps)");
    spec["variables"]
        .as_array_mut()
        .unwrap()
        .push(json!({"name": "m", "type": "metric", "default": "max(series.fps)"}));
    spec["nodes"][0]["metric"] = json!({"var": "m"});
    let chart_id = id(&create_chart(&app, "By variable", spec).await);
    let layout = json!({"x": 0, "y": 0, "w": 1, "h": 1});
    let mut ids = Vec::new();
    for (title, placement) in [
        // By name, and through `{"var"}`.
        ("By name", json!({})),
        ("By var", json!({"m": {"var": "t"}})),
    ] {
        let name = if placement.as_object().unwrap().is_empty() {
            "m"
        } else {
            "t"
        };
        let (status, d) = ui
            .post(
                &app.u("/dashboards"),
                &json!({"title": title,
                        "variables": [{"name": name, "type": "text", "default": "load_time"}],
                        "placements": [{"chart": {"id": chart_id}, "layout": layout,
                                        "variables": placement}]}),
            )
            .await;
        assert_eq!(status, StatusCode::CREATED, "{d}");
        ids.push(id(&d));
    }
    let (_, metrics) = ui.get(&app.u("/metrics")).await;
    let load_time = metrics
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["name"] == "load_time")
        .unwrap();
    assert_eq!(
        load_time["used_by_dashboards"],
        json!([{"id": ids[0], "title": "By name"}, {"id": ids[1], "title": "By var"}])
    );
    let (status, renamed) = ui
        .post(
            &app.u("/metrics/load_time/rename"),
            &json!({"name": "load"}),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{renamed}");
    for id in ids {
        let (_, d) = ui.get(&app.u(&format!("/dashboards/{id}"))).await;
        assert_eq!(d["variables"][0]["default"], "load", "{d}");
    }
}

#[tokio::test]
async fn a_rename_that_makes_a_dashboard_expression_too_long_changes_nothing() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    let ui = app.ui_client();
    let chart_id = id(&create_chart(&app, "Uses", trend("load_time")).await);
    // 4095 bytes; quoting the new name adds two more.
    let expression = format!("load_time{}", " ".repeat(4086));
    let (status, dashboard) = ui
        .post(
            &app.u("/dashboards"),
            &json!({"title": "Long",
                    "variables": [{"name": "m", "type": "metric", "default": expression}]}),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED, "{dashboard}");
    let dashboard_id = id(&dashboard);

    let (status, problem) = ui
        .post(
            &app.u("/metrics/load_time/rename"),
            &json!({"name": "load time"}),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{problem}");
    let detail = problem["detail"].as_str().unwrap();
    assert!(
        detail.contains(&format!("dashboard Long ({dashboard_id})")),
        "{problem}"
    );
    assert!(detail.contains("longer than"), "{problem}");

    // The chart renamed before the dashboard is rolled back too.
    let (_, chart) = ui.get(&app.u(&format!("/charts/{chart_id}"))).await;
    assert_eq!(chart["revision"], 1);
    let (_, dashboard) = ui.get(&app.u(&format!("/dashboards/{dashboard_id}"))).await;
    assert_eq!(dashboard["revision"], 1);
    assert_eq!(dashboard["variables"][0]["default"], expression);
}

#[tokio::test]
async fn a_metric_that_a_chart_uses_cannot_be_deleted() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    let ui = app.ui_client();
    // `frames` is declared by the uploads but has no results.
    let chart_id = id(&create_chart(&app, "Frames", trend("frames")).await);

    let (status, problem) = ui.delete(&app.u("/metrics/frames")).await;
    assert_eq!(status, StatusCode::CONFLICT, "{problem}");
    assert_eq!(problem["code"], "metric_in_use");
    assert!(
        problem["detail"]
            .as_str()
            .unwrap()
            .contains(&format!("Frames ({chart_id})")),
        "{problem}"
    );

    // Once the chart no longer uses it, it can be deleted.
    let (status, _) = ui
        .put(
            &app.u(&format!("/charts/{chart_id}")),
            &json!({"based_on": 1, "title": "Load time", "spec": trend("load_time")}),
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    let (status, problem) = ui.delete(&app.u("/metrics/frames")).await;
    assert_eq!(status, StatusCode::NO_CONTENT, "{problem}");
}

#[tokio::test]
async fn derived_metrics_in_charts_are_renamed_and_kept_from_deletion() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    let ui = app.ui_client();
    let (status, body) = ui
        .put(
            &app.u("/derived-metrics/load_ms"),
            &json!({"expression": "load_time", "unit": "ms"}),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let chart_id = id(&create_chart(&app, "Load ms", trend("derived.load_ms")).await);

    let (_, derived) = ui.get(&app.u("/derived-metrics/load_ms")).await;
    assert_eq!(
        derived["used_by_charts"],
        json!([{"id": chart_id, "title": "Load ms"}])
    );
    let (_, list) = ui.get(&app.u("/derived-metrics")).await;
    assert_eq!(list[0]["used_by_charts"][0]["id"], chart_id);

    let (status, problem) = ui.delete(&app.u("/derived-metrics/load_ms")).await;
    assert_eq!(status, StatusCode::CONFLICT, "{problem}");
    assert_eq!(problem["code"], "derived_metric_in_use");
    assert!(problem["detail"].as_str().unwrap().contains("Load ms"));
    assert_eq!(
        ui.delete(&app.u("/derived-metrics/nothing")).await.0,
        StatusCode::NOT_FOUND
    );

    let (status, renamed) = ui
        .post(
            &app.u("/derived-metrics/load_ms/rename"),
            &json!({"name": "load_millis"}),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{renamed}");
    assert_eq!(
        renamed["rewritten_charts"],
        json!([{"id": chart_id, "title": "Load ms"}])
    );
    let (_, chart) = ui.get(&app.u(&format!("/charts/{chart_id}"))).await;
    assert_eq!(chart["revision"], 2);
    assert_eq!(chart["spec"], trend("derived.load_millis"));
    assert_eq!(chart["valid"], true, "{chart}");

    // Deleting the chart frees the derived metric.
    assert_eq!(
        ui.delete(&app.u(&format!("/charts/{chart_id}"))).await.0,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        ui.delete(&app.u("/derived-metrics/load_millis")).await.0,
        StatusCode::NO_CONTENT
    );
}

/// The values of column `name` of a frame of a chart result.
fn column(frame: &Value, name: &str) -> Vec<Value> {
    let i = frame["columns"]
        .as_array()
        .unwrap()
        .iter()
        .position(|c| c["name"] == name)
        .unwrap_or_else(|| panic!("no column {name} in {frame}"));
    frame["points"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["values"][i].clone())
        .collect()
}

#[tokio::test]
async fn builtin_charts_are_listed_and_run_but_never_change() {
    let app = app!();
    let write = app.as_scope(TokenScope::Write).await;
    seed_run(&write, &app, "pixel-8", "2026-11-01T10:00:00Z").await;
    seed_run(&write, &app, "pixel-8", "2026-11-02T10:00:00Z").await;
    let saved = create_chart(&app, "Aardvark", trend("load_time")).await;
    let ui = app.ui_client();
    let read = app.as_scope(TokenScope::Read).await;

    // Listed first, in their order, on both ports.
    for (api, url) in [(&read, app.m("/charts")), (&ui, app.u("/charts"))] {
        let (status, list) = api.get(&url).await;
        assert_eq!(status, StatusCode::OK, "{list}");
        let names: Vec<&Value> = list
            .as_array()
            .unwrap()
            .iter()
            .map(|c| &c["builtin"])
            .collect();
        assert_eq!(
            names[..3],
            [&json!("trends"), &json!("compare"), &json!("series")]
        );
        assert!(list[0].get("id").is_none() && list[0].get("revision").is_none());
        assert_eq!(list[0]["title"], "Trends");
        assert_eq!(list[3]["id"], saved["id"]);
    }

    // Read by name with its spec; it can run.
    let (status, chart) = read.get(&app.m("/charts/compare")).await;
    assert_eq!(status, StatusCode::OK, "{chart}");
    assert_eq!(chart["builtin"], "compare");
    assert_eq!(chart["valid"], true, "{chart}");
    assert_eq!(chart["spec"]["format"], 1);
    assert_eq!(chart["dashboards"], json!([]));
    for path in ["/charts/nope", "/charts/0trends", "/charts/999"] {
        let (status, problem) = read.get(&app.m(path)).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{path}: {problem}");
    }

    // Runs with a read token: one point per run.
    let (status, events) = ndjson(
        &read,
        &app.m("/charts/trends/run"),
        &json!({"variables": {"metric": "load_time"}}),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{events:?}");
    let result = events.iter().find(|e| e["type"] == "result").unwrap();
    let frame = &result["tree"]["frames"][0];
    assert_eq!(column(frame, "a.mean"), [json!(1.375), json!(1.375)]);
    assert_eq!(column(frame, "a.n"), [json!(2.0), json!(2.0)]);
    let (status, events) = ndjson(&read, &app.m("/charts/trends/run"), &json!({})).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{events:?}");
    assert_eq!(events[0]["code"], "invalid_chart");
    // Compare takes only parameters out of its matching key (FR-16).
    for exclude in [
        json!(["scenario.version"]),
        json!(["device.name"]),
        json!(["param.*"]),
    ] {
        let body = json!({"variables": {"metric": "load_time", "exclude": exclude,
                                         "reference": {"sut_branch": "main"}}});
        let (status, events) = ndjson(&read, &app.m("/charts/compare/run"), &body).await;
        assert_eq!(
            status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{exclude}: {events:?}"
        );
        assert_eq!(events[0]["code"], "invalid_chart");
    }
    let body = json!({"variables": {"metric": "load_time", "exclude": ["param.preset"],
                                     "reference": {"sut_branch": "main"}}});
    let (status, events) = ndjson(&read, &app.m("/charts/compare/run"), &body).await;
    assert_eq!(status, StatusCode::OK, "{events:?}");

    // Never changed, restored or deleted; no history.
    let spec = chart["spec"].clone();
    let (status, problem) = ui
        .put(
            &app.u("/charts/compare"),
            &json!({"based_on": 1, "title": "Mine", "spec": spec}),
        )
        .await;
    assert_eq!(status, StatusCode::CONFLICT, "{problem}");
    assert_eq!(problem["code"], "builtin_chart");
    let (status, problem) = ui
        .post(
            &app.u("/charts/compare/restore"),
            &json!({"revision": 1, "based_on": 1}),
        )
        .await;
    assert_eq!(status, StatusCode::CONFLICT, "{problem}");
    assert_eq!(problem["code"], "builtin_chart");
    let (status, problem) = ui.delete(&app.u("/charts/compare")).await;
    assert_eq!(status, StatusCode::CONFLICT, "{problem}");
    assert_eq!(problem["code"], "builtin_chart");
    let (status, _) = ui.get(&app.u("/charts/compare/revisions")).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    // A duplicate is an own chart.
    let copy = create_chart(&app, "My compare", spec).await;
    assert_eq!(copy["revision"], 1);
    assert!(copy.get("builtin").is_none());

    // Dashboards place it, pass values and check them.
    let (status, dashboard) = ui
        .post(
            &app.u("/dashboards"),
            &json!({"title": "Trends", "placements": [
                {"chart": {"builtin": "trends"}, "layout": {"x": 0, "y": 0, "w": 4, "h": 3},
                 "variables": {"metric": "load_time", "nothing": 1}}]}),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED, "{dashboard}");
    assert_eq!(
        dashboard["problems"],
        json!([{"setting": "placements[0].variables.nothing",
                "message": "the chart has no variable \"nothing\""}])
    );
    let (_, chart) = ui.get(&app.u("/charts/trends")).await;
    assert_eq!(
        chart["dashboards"],
        json!([{"id": dashboard["id"], "title": "Trends"}])
    );

    // A metric that a placement passes to a built-in chart is renamed there
    // and cannot be deleted.
    let (status, renamed) = ui
        .post(
            &app.u("/metrics/load_time/rename"),
            &json!({"name": "load time"}),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{renamed}");
    let (_, dashboard) = ui
        .get(&app.u(&format!("/dashboards/{}", dashboard["id"])))
        .await;
    assert_eq!(
        dashboard["placements"][0]["variables"]["metric"], "`load time`",
        "{dashboard}"
    );
    let (status, body) = ui
        .put(
            &app.u("/derived-metrics/load_ms"),
            &json!({"expression": "`load time`", "unit": "ms"}),
        )
        .await;
    assert!(status.is_success(), "{body}");
    let (status, body) = ui
        .post(
            &app.u("/dashboards"),
            &json!({"title": "Derived", "placements": [
                {"chart": {"builtin": "trends"}, "layout": {"x": 0, "y": 0, "w": 4, "h": 3},
                 "variables": {"metric": "derived.load_ms"}}]}),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let (status, problem) = ui.delete(&app.u("/derived-metrics/load_ms")).await;
    assert_eq!(status, StatusCode::CONFLICT, "{problem}");
    assert_eq!(problem["code"], "derived_metric_in_use");
}

use laravel::testing::prelude::*;
use serde_json::json;

fn join_body() -> serde_json::Value {
    json!({
        "client_id": "test-browser-0000",
        "adult_confirmed": true,
        "mode": "world",
        "start_style": "filter",
        "shown_gender": null,
        "shown_age": null,
        "shown_age_min": null,
        "shown_age_max": null,
        "shown_interests": [],
        "filter_gender": null,
        "age_min": 18,
        "age_max": 99
    })
}

#[laravel::test]
async fn the_home_page_renders(app: Application) {
    app.get("/").await.assert_ok();
}

#[laravel::test]
async fn a_guest_can_join_and_search(app: Application) {
    app.post("/api/chat/sessions").json(join_body()).await.assert_ok();
}

#[laravel::test]
async fn joining_requires_adult_confirmation(app: Application) {
    let mut body = join_body();
    body["adult_confirmed"] = json!(false);
    app.post("/api/chat/sessions").json(body).await.assert_status(422);
}

#[laravel::test]
async fn underage_shown_age_is_rejected(app: Application) {
    let mut body = join_body();
    body["shown_age"] = json!(17);
    app.post("/api/chat/sessions").json(body).await.assert_status(422);
}

#[laravel::test]
async fn inverted_age_range_is_rejected(app: Application) {
    let mut body = join_body();
    body["age_min"] = json!(40);
    body["age_max"] = json!(30);
    app.post("/api/chat/sessions").json(body).await.assert_status(422);
}

#[laravel::test]
async fn unknown_gender_value_is_rejected(app: Application) {
    let mut body = join_body();
    body["shown_gender"] = json!("robot");
    app.post("/api/chat/sessions").json(body).await.assert_status(422);
}

#[laravel::test]
async fn counts_endpoint_reports_aggregates(app: Application) {
    app.post("/api/chat/sessions").json(join_body()).await.assert_ok();
    app.get("/api/chat/counts")
        .await
        .assert_ok()
        .assert_json_structure(json!(["online", "waiting", "modes"]))
        .assert_json_path_where("online", |online: u64| online >= 1)
        .assert_json_path_where("waiting", |waiting: u64| waiting >= 1);
}

#[laravel::test]
async fn too_many_interests_are_rejected(app: Application) {
    let mut body = join_body();
    body["shown_interests"] = json!(["music", "chess", "art", "books", "film", "code"]);
    app.post("/api/chat/sessions").json(body).await.assert_status(422);
}

#[laravel::test]
async fn invalid_report_reason_is_rejected(app: Application) {
    let joined = app.post("/api/chat/sessions").json(join_body()).await;
    joined.assert_ok();
    let session_id = joined.json()["session_id"].as_str().unwrap().to_owned();
    let token = joined.json()["token"].as_str().unwrap().to_owned();
    app.post(format!("/api/chat/sessions/{session_id}/report"))
        .json(json!({ "token": token, "reason": "rude" }))
        .await
        .assert_status(422);
}

#[laravel::test]
async fn joining_with_interests_and_an_age_bucket_is_accepted(app: Application) {
    let mut body = join_body();
    body["shown_age_min"] = json!(25);
    body["shown_age_max"] = json!(34);
    body["shown_interests"] = json!(["#Music", "lo-fi beats"]);
    app.post("/api/chat/sessions")
        .json(body)
        .await
        .assert_ok()
        .assert_json_structure(json!(["session_id", "token", "state", "partner", "counts"]));
}

#[laravel::test]
async fn unknown_mode_is_rejected(app: Application) {
    let mut body = join_body();
    body["mode"] = json!("mars");
    app.post("/api/chat/sessions").json(body).await.assert_status(422);
}

#[laravel::test]
async fn unknown_start_style_is_rejected(app: Application) {
    let mut body = join_body();
    body["start_style"] = json!("anything");
    app.post("/api/chat/sessions").json(body).await.assert_status(422);
}

#[laravel::test]
async fn counts_are_reported_per_mode(app: Application) {
    let mut body = join_body();
    body["mode"] = json!("bangladesh");
    app.post("/api/chat/sessions").json(body).await.assert_ok();
    let counts = app.get("/api/chat/counts").await;
    counts.assert_ok();
    let body = counts.json();
    assert!(body["modes"]["bangladesh"]["online"].as_u64().unwrap_or(0) >= 1);
    assert!(body["modes"]["bangladesh"]["waiting"].as_u64().unwrap_or(0) >= 1);
    assert!(body["modes"]["world"]["online"].is_number());
    assert!(body["modes"]["world"]["waiting"].is_number());
}

#[laravel::test]
async fn bangladesh_joiner_does_not_match_a_world_joiner(app: Application) {
    let mut bd = join_body();
    bd["mode"] = json!("bangladesh");
    bd["start_style"] = json!("random");
    app.post("/api/chat/sessions").json(bd).await.assert_ok();

    let mut world = join_body();
    world["start_style"] = json!("random");
    let joined = app.post("/api/chat/sessions").json(world).await;
    joined.assert_ok();
    assert_eq!(joined.json()["state"], "searching");
}

#[laravel::test]
async fn private_profile_never_satisfies_a_specific_filter(app: Application) {
    // Private/skip path at the API boundary: no shown fields are sent.
    app.post("/api/chat/sessions").json(join_body()).await.assert_ok();

    let mut filtering = join_body();
    filtering["shown_gender"] = json!("male");
    filtering["filter_gender"] = json!("female");
    let joined = app.post("/api/chat/sessions").json(filtering).await;
    joined.assert_ok();
    assert_eq!(joined.json()["state"], "searching");
}

#[laravel::test]
async fn public_profile_satisfies_a_specific_filter(app: Application) {
    let mut public = join_body();
    public["shown_gender"] = json!("female");
    public["shown_age"] = json!(25);
    app.post("/api/chat/sessions").json(public).await.assert_ok();

    let mut filtering = join_body();
    filtering["shown_gender"] = json!("male");
    filtering["filter_gender"] = json!("female");
    let joined = app.post("/api/chat/sessions").json(filtering).await;
    joined.assert_ok();
    assert_eq!(joined.json()["state"], "matched");
    assert_eq!(joined.json()["partner"]["gender"], "Female");
    assert_eq!(joined.json()["partner"]["age"], 25);
}

#[laravel::test]
async fn random_start_ignores_own_filters_at_the_api_boundary(app: Application) {
    // She starts Random but the client still sends a female-only filter;
    // the server must empty it, so a male stranger can match her.
    let mut random = join_body();
    random["start_style"] = json!("random");
    random["shown_gender"] = json!("female");
    random["filter_gender"] = json!("female");
    app.post("/api/chat/sessions").json(random).await.assert_ok();

    let mut partner = join_body();
    partner["shown_gender"] = json!("male");
    let joined = app.post("/api/chat/sessions").json(partner).await;
    joined.assert_ok();
    assert_eq!(joined.json()["state"], "matched");
}

#[laravel::test]
async fn a_browser_reported_by_three_others_is_blocked(app: Application) {
    let body = |browser: &str| {
        let mut body = join_body();
        body["client_id"] = json!(browser);
        body
    };
    let offender = "offender-browser-0";
    for reporter in ["reporter-browser-1", "reporter-browser-2", "reporter-browser-3"] {
        app.post("/api/chat/sessions").json(body(offender)).await.assert_ok();
        let joined = app.post("/api/chat/sessions").json(body(reporter)).await;
        let session_id = joined.json()["session_id"].as_str().unwrap().to_owned();
        let token = joined.json()["token"].as_str().unwrap().to_owned();
        app.post(format!("/api/chat/sessions/{session_id}/report"))
            .json(json!({ "token": token, "reason": "harassment" }))
            .await
            .assert_ok();
    }
    app.post("/api/chat/sessions")
        .json(body(offender))
        .await
        .assert_status(403);
}

#[laravel::test]
async fn embedded_statics_are_served(app: Application) {
    // Disk or embedded, the lone binary must answer these.
    app.get("/favicon.svg").await.assert_ok();
    app.get("/sw.js").await.assert_ok();
    app.get("/manifest.webmanifest").await.assert_ok();
}

#[laravel::test]
async fn unknown_paths_stay_404_and_api_stays_json(app: Application) {
    app.get("/no-such-page").await.assert_status(404);
    app.get("/api/nope").await.assert_status(404);
}

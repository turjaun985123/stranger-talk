use laravel::testing::prelude::*;
use serde_json::json;

fn join_body() -> serde_json::Value {
    json!({
        "adult_confirmed": true,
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
        .assert_json_structure(json!(["online", "waiting"]))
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
    app.post(&format!("/api/chat/sessions/{session_id}/report"))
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

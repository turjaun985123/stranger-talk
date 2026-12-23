use laravel::testing::prelude::*;
use serde_json::json;

fn join_body() -> serde_json::Value {
    json!({
        "adult_confirmed": true,
        "shown_gender": null,
        "shown_age": null,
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

use laravel::http::middleware::{LimitBody, Throttle};
use laravel::prelude::*;
use serde_json::json;

use crate::http::handlers::chat;

pub fn routes(route: &mut Router) {
    route.get("/version", async || Json(json!({ "laravel": laravel::VERSION })));

    // Guest chat API. Every route is rate-limited per client IP and capped
    // to a small JSON body; there are no uploads in v1.
    route
        .post("/chat/sessions", chat::join)
        .middleware(Throttle::per_minute(60).bucket("chat-join"))
        .middleware(LimitBody::bytes(8192));
    route
        .get("/chat/sessions/{id}/events", chat::events)
        .middleware(Throttle::per_minute(120).bucket("chat-events"));
    route
        .get("/chat/stats", chat::stats)
        .middleware(Throttle::per_minute(30).bucket("chat-stats"));
    route
        .post("/chat/sessions/{id}/search", chat::search)
        .middleware(Throttle::per_minute(120).bucket("chat-search"))
        .middleware(LimitBody::bytes(8192));
    route
        .post("/chat/sessions/{id}/poll", chat::poll)
        .middleware(Throttle::per_minute(600).bucket("chat-poll"))
        .middleware(LimitBody::bytes(1024));
    route
        .get("/chat/counts", chat::counts)
        .middleware(Throttle::per_minute(60).bucket("chat-counts"));
    // Generous: many mobile users can share one address.
    route
        .post("/chat/presence", chat::presence)
        .middleware(Throttle::per_minute(600).bucket("chat-presence"))
        .middleware(LimitBody::bytes(1024));
    route
        .post("/chat/sessions/{id}/cancel", chat::cancel)
        .middleware(Throttle::per_minute(60).bucket("chat-actions"))
        .middleware(LimitBody::bytes(1024));
    route
        .post("/chat/sessions/{id}/messages", chat::message)
        .middleware(Throttle::per_minute(600).bucket("chat-messages"))
        .middleware(LimitBody::bytes(8192));
    route
        .post("/chat/sessions/{id}/seen", chat::seen)
        .middleware(Throttle::per_minute(120).bucket("chat-seen"))
        .middleware(LimitBody::bytes(1024));
    route
        .post("/chat/sessions/{id}/typing", chat::typing)
        .middleware(Throttle::per_minute(120).bucket("chat-typing"))
        .middleware(LimitBody::bytes(1024));
    route
        .post("/chat/sessions/{id}/icebreaker", chat::icebreaker)
        .middleware(Throttle::per_minute(20).bucket("chat-icebreaker"))
        .middleware(LimitBody::bytes(1024));
    route
        .post("/chat/sessions/{id}/next", chat::next)
        .middleware(Throttle::per_minute(120).bucket("chat-next"))
        .middleware(LimitBody::bytes(1024));
    route
        .post("/chat/sessions/{id}/report", chat::report)
        .middleware(Throttle::per_minute(10).bucket("chat-report"))
        .middleware(LimitBody::bytes(1024));
    route
        .post("/chat/sessions/{id}/end", chat::end)
        .middleware(Throttle::per_minute(60).bucket("chat-actions"))
        .middleware(LimitBody::bytes(1024));
    route
        .post("/chat/sessions/{id}/leave", chat::leave)
        .middleware(Throttle::per_minute(60).bucket("chat-actions"))
        .middleware(LimitBody::bytes(1024));
}

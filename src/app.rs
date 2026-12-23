use laravel::foundation::ApplicationBuilder;
use laravel::{Application, inertia};

use crate::chat::store::ChatStore;
use crate::http::middleware::HandleInertiaRequests;
use crate::routes;

/// StrangerTalk is guest-only: no auth guard, no database, no migrations.
/// All chat state is ephemeral and in-memory (see `crate::chat`).
pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_services(|app| {
            app.instance(ChatStore::new());
        })
        .with_routing(|routing, _| {
            routing.web(routes::web::routes).api(routes::api::routes).health("/up");
        })
        .with_middleware(|middleware, _| {
            // Hosting runs behind a same-host reverse proxy (ngrok tunnel):
            // trust only loopback so request.ip() is the real client and
            // per-IP rate limits stay per-user, not one shared bucket.
            middleware.trust_proxies(["127.0.0.1/32", "::1/128"]);
            middleware.web(|web| {
                web.append(inertia::middleware(HandleInertiaRequests));
            });
        })
}

pub fn create() -> Application {
    configure().create()
}

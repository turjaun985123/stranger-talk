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
            middleware.web(|web| {
                web.append(inertia::middleware(HandleInertiaRequests));
            });
        })
}

pub fn create() -> Application {
    configure().create()
}

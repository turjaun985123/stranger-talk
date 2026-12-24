use laravel::prelude::*;

use crate::http::handlers::home;

pub fn routes(route: &mut Router) {
    route.get("/", home::show);

    // Disk statics are served before routing; this fallback answers with
    // the copies embedded in the binary, so a lone binary serves the UI.
    route.fallback(crate::embedded::fallback);
}

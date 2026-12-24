use laravel::inertia::{self, Props, RootPage, props};
use laravel::prelude::*;
use laravel::view::Html;

use crate::embedded;

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    /// Disk bundle beside the binary wins; a lone binary renders the
    /// root view embedded in it, with tags from the embedded manifest.
    fn root_view(&self, page: &RootPage<'_>) -> laravel::Result<Html> {
        if embedded::disk_ui_present() {
            page.view("app").render()
        } else {
            Ok(Html::raw(embedded::render_root(
                page.head().as_str(),
                page.body().as_str(),
            )))
        }
    }

    fn version(&self) -> Option<String> {
        if embedded::disk_ui_present() {
            None
        } else {
            Some(embedded::version())
        }
    }

    async fn share(&self, _request: &Request) -> laravel::Result<Props> {
        Ok(props! {
            name => laravel::config().app.name.clone(),
        })
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}

use laravel::inertia::{self, Page, props};

/// The single-page StrangerTalk experience. Product name lives here and in
/// `APP_NAME`; renaming the product is a one-place change in each.
pub async fn show() -> Page {
    inertia::render("Home", props! { appName => "StrangerTalk" })
}

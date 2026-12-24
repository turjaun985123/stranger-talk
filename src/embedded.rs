//! The UI compiled into the binary: `public/` statics, the Vite build
//! (`public/build/`, when built before compiling), and the root view.
//! Files on disk beside the binary win; embedded copies are the fallback
//! that makes a lone downloaded binary serve the full site.

use std::collections::HashSet;
use std::path::Path;

use laravel::prelude::*;
use serde_json::Value;

include!(concat!(env!("OUT_DIR"), "/embedded.rs"));

const ROOT_VIEW: &str = include_str!("../resources/views/app.html");

/// Whether the disk bundle (root view + Vite manifest) is beside the
/// binary, as in the hosted deployment. When it is, nothing here is used.
pub fn disk_ui_present() -> bool {
    let Ok(cwd) = std::env::current_dir() else {
        return false;
    };
    cwd.join("resources/views/app.html").is_file() && cwd.join("public/build/manifest.json").is_file()
}

pub fn file(path: &str) -> Option<&'static [u8]> {
    FILES.iter().find(|(key, _)| *key == path).map(|(_, bytes)| *bytes)
}

/// Inertia asset version for the embedded build: a stable hash of the
/// embedded Vite manifest, so clients reload when the binary changes.
pub fn version() -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in MANIFEST {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

/// Render the root view from the embedded template, with Vite tags built
/// from the embedded manifest. `head` and `body` are Inertia's own.
pub fn render_root(head: &str, body: &str) -> String {
    let component = component_of(body);
    ROOT_VIEW
        .replace("{{ vite_react_refresh() }}", "")
        .replace(
            "{{ vite(\"resources/js/app.tsx\", \"resources/js/pages/\" ~ page.component ~ \".tsx\") }}",
            &vite_tags(MANIFEST, &component),
        )
        .replace("{{ inertia_head }}", head)
        .replace("{{ inertia }}", body)
}

fn component_of(body: &str) -> String {
    body.split("\"component\":\"")
        .nth(1)
        .and_then(|rest| rest.split('"').next())
        .filter(|name| !name.is_empty())
        .unwrap_or("Home")
        .to_owned()
}

/// The stylesheet, modulepreload, and module script tags Vite's manifest
/// implies for the app entry and one page component.
fn vite_tags(manifest: &[u8], component: &str) -> String {
    let Ok(manifest) = serde_json::from_slice::<Value>(manifest) else {
        return String::new();
    };
    let entries = [
        "resources/js/app.tsx".to_owned(),
        format!("resources/js/pages/{component}.tsx"),
    ];

    let mut css: Vec<String> = Vec::new();
    let mut preloads: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = entries.iter().cloned().collect();
    for entry in &entries {
        collect_imports(&manifest, entry, &mut seen, &mut preloads, &mut css);
    }

    let mut tags = String::new();
    for href in &css {
        tags.push_str(&format!("<link rel=\"stylesheet\" href=\"/build/{href}\">\n"));
    }
    for href in &preloads {
        tags.push_str(&format!("<link rel=\"modulepreload\" href=\"/build/{href}\">\n"));
    }
    for entry in &entries {
        if let Some(file) = manifest[entry]["file"].as_str() {
            tags.push_str(&format!("<script type=\"module\" src=\"/build/{file}\"></script>\n"));
        }
    }
    tags
}

fn collect_imports(
    manifest: &Value,
    key: &str,
    seen: &mut HashSet<String>,
    preloads: &mut Vec<String>,
    css: &mut Vec<String>,
) {
    let chunk = &manifest[key];
    if let Some(styles) = chunk["css"].as_array() {
        for style in styles.iter().filter_map(Value::as_str) {
            if !css.iter().any(|known| known == style) {
                css.push(style.to_owned());
            }
        }
    }
    if let Some(imports) = chunk["imports"].as_array() {
        for import in imports.iter().filter_map(Value::as_str) {
            if seen.insert(import.to_owned()) {
                if let Some(file) = manifest[import]["file"].as_str() {
                    preloads.push(file.to_owned());
                }
                collect_imports(manifest, import, seen, preloads, css);
            }
        }
    }
}

fn mime(path: &str) -> &'static str {
    match Path::new(path).extension().and_then(|ext| ext.to_str()) {
        Some("html") => "text/html; charset=utf-8",
        Some("js" | "mjs") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json",
        Some("webmanifest") => "application/manifest+json",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("ico") => "image/x-icon",
        Some("txt") => "text/plain; charset=utf-8",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        _ => "application/octet-stream",
    }
}

fn cache_control(path: &str) -> &'static str {
    if path.starts_with("build/assets/") {
        // Vite file names carry a content hash.
        "public, max-age=31536000, immutable"
    } else if matches!(path, "sw.js" | "offline.html" | "manifest.webmanifest") || path.ends_with(".html") {
        "no-cache"
    } else {
        "public, max-age=86400"
    }
}

/// Web fallback: serve an embedded static when no disk file and no route
/// matched. Exact key match only, so no path can escape the table.
/// Unknown paths keep the usual 404 (the API group has its own JSON one).
pub async fn fallback(request: Request) -> Response {
    let method = request.method().as_str();
    let path = request.path().trim_start_matches('/');
    if !matches!(method, "GET" | "HEAD") {
        return laravel::abort(404).into_response();
    }
    let Some(bytes) = file(path) else {
        return laravel::abort(404).into_response();
    };
    let body: &'static [u8] = if method == "HEAD" { &[] } else { bytes };
    Response::new(body)
        .with_header("content-type", mime(path))
        .with_header("cache-control", cache_control(path))
        .with_header("content-length", bytes.len().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn committed_statics_are_embedded() {
        let favicon = file("favicon.svg").expect("favicon embedded");
        assert!(String::from_utf8_lossy(favicon).contains("<svg"));
        assert!(file("sw.js").is_some());
        assert!(file("manifest.webmanifest").is_some());
        assert!(file("../.env").is_none());
        assert!(file("nope.js").is_none());
    }

    #[test]
    fn vite_tags_follow_the_manifest() {
        let manifest = br#"{
            "resources/js/app.tsx": {"file": "assets/app-aaa.js", "css": ["assets/app-aaa.css"], "imports": ["_runtime-bbb.js"]},
            "_runtime-bbb.js": {"file": "assets/runtime-bbb.js"},
            "resources/js/pages/Home.tsx": {"file": "assets/Home-ccc.js", "imports": ["_runtime-bbb.js", "resources/js/app.tsx"]}
        }"#;
        let tags = vite_tags(manifest, "Home");
        assert!(tags.contains("<link rel=\"stylesheet\" href=\"/build/assets/app-aaa.css\">"));
        assert_eq!(tags.matches("modulepreload").count(), 1);
        assert!(tags.contains("src=\"/build/assets/app-aaa.js\""));
        assert!(tags.contains("src=\"/build/assets/Home-ccc.js\""));
    }

    #[test]
    fn root_view_placeholders_are_replaced() {
        let html = render_root("<title>StrangerTalk</title>", "<div id=\"app\"></div>");
        assert!(!html.contains("{{"));
        assert!(html.contains("<title>StrangerTalk</title>"));
        assert!(html.contains("<div id=\"app\"></div>"));
    }

    #[test]
    fn cache_and_mime_rules() {
        assert!(cache_control("build/assets/app-aaa.js").contains("immutable"));
        assert_eq!(cache_control("sw.js"), "no-cache");
        assert_eq!(mime("favicon.svg"), "image/svg+xml");
        assert_eq!(mime("manifest.webmanifest"), "application/manifest+json");
    }
}

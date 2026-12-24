//! Embed the built frontend (`public/`, including `public/build/` when the
//! frontend has been built) into the binary, so a downloaded binary alone
//! serves the full UI. A fresh clone without a frontend build still
//! compiles: it embeds only the committed statics and an empty manifest.

use std::fmt::Write as _;
use std::path::{Path, PathBuf};

fn collect(dir: &Path, base: &Path, files: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut paths: Vec<PathBuf> = entries.filter_map(|entry| entry.ok().map(|e| e.path())).collect();
    paths.sort();
    for path in paths {
        if path.is_dir() {
            collect(&path, base, files);
        } else if path.file_name().is_some_and(|name| name != "hot") {
            files.push(path.strip_prefix(base).unwrap_or(&path).to_path_buf());
        }
    }
}

fn main() {
    println!("cargo::rerun-if-changed=database/migrations");
    println!("cargo::rerun-if-changed=database/schema");

    let root = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let public = root.join("public");
    println!("cargo:rerun-if-changed={}", public.display());

    let mut files = Vec::new();
    collect(&public, &public, &mut files);

    let mut out = String::from("pub static FILES: &[(&str, &[u8])] = &[\n");
    for relative in &files {
        let key = relative.to_string_lossy().replace('\\', "/");
        let absolute = public.join(relative);
        println!("cargo:rerun-if-changed={}", absolute.display());
        let _ = writeln!(out, "    ({key:?}, include_bytes!({:?})),", absolute.to_string_lossy());
    }
    out.push_str("];\n");

    let manifest = public.join("build/manifest.json");
    if manifest.is_file() {
        let _ = writeln!(
            out,
            "pub static MANIFEST: &[u8] = include_bytes!({:?});",
            manifest.to_string_lossy()
        );
    } else {
        out.push_str("pub static MANIFEST: &[u8] = b\"\";\n");
    }

    let out_dir = PathBuf::from(std::env::var("OUT_DIR").expect("OUT_DIR"));
    std::fs::write(out_dir.join("embedded.rs"), out).expect("write embedded.rs");
}

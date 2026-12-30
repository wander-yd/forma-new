//! The files side of Forma's own app: the one folder it has open (folder.rs) and the turns that programs on this
//! computer take at a file (turns.rs). No window and no Tauri here, so that `cargo test` runs it alone, on any system.

mod bin;
pub mod clip;
pub mod folder;
pub mod turns;
pub mod web;

/// A path as people and other programs write it: without the `\\?\` that Windows puts before a canonical one.
pub fn plain(path: &std::path::Path) -> String {
    let p = path.to_string_lossy();
    match p.strip_prefix(r"\\?\UNC\") {
        Some(share) => format!(r"\\{share}"),
        None => p.strip_prefix(r"\\?\").unwrap_or(&p).to_string(),
    }
}

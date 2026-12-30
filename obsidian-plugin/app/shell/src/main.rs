//! Forma's own app (docs/design/standalone-app.md; step A1, a trial): a window with the page of web/shell.ts in it, and the
//! few commands that page may use. The page draws and thinks; this side has the files, the folder and the window. Every
//! command that touches a file names a folder that the person picked in the system's own window, by its id: the page
//! can neither pick one itself nor learn where it is.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

use forma_files::folder::{Entry, Folder, Look, Stat, Walked};
use forma_files::turns::{turns_folder, Turns};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;

/// The window closes without the page's word after this long (the page hangs, or a file cannot be written: what was not
/// saved is kept on this device, src/store/drafts.ts).
const CLOSE_ANYWAY: Duration = Duration::from_secs(10);
/// Changes in the folder are told together, this long after the first.
const TOGETHER: Duration = Duration::from_millis(250);
/// So many changed files are named; when it is more, only that something changed.
const NAMED: usize = 200;

struct Open {
    folder: Folder,
    turns: Turns,
}

struct App {
    started: Instant,
    /// The folders picked since the app started, by id. (A save that is still on its way when another is picked is of the old one.)
    open: Mutex<HashMap<String, Arc<Open>>>,
    watcher: Mutex<Option<RecommendedWatcher>>,
    closing: AtomicBool,
}

#[derive(Serialize)]
struct Picked {
    id: String,
    name: String,
}

#[derive(Clone, Serialize)]
struct Changed {
    folder: String,
    paths: Vec<String>,
}

type Answer<T> = Result<T, String>;

/// Runs `work` with the folder `id` on a thread that may wait (for the disk, or for another program).
async fn with<T: Send + 'static>(app: &App, id: &str, work: impl FnOnce(&Open) -> Answer<T> + Send + 'static) -> Answer<T> {
    let open = app.open.lock().unwrap().get(id).cloned().ok_or("That folder is not open.")?;
    tauri::async_runtime::spawn_blocking(move || work(&open)).await.map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------- the files

#[tauri::command]
async fn entries(app: State<'_, App>, folder: String, path: String) -> Answer<Vec<Entry>> {
    with(&app, &folder, move |o| o.folder.entries(&path)).await
}

#[tauri::command]
async fn walk(app: State<'_, App>, folder: String, hidden: bool) -> Answer<Walked> {
    with(&app, &folder, move |o| o.folder.walk(hidden)).await
}

/// Opens a file with the program the computer has for it (only documents: Folder::openable).
#[tauri::command]
async fn open_file(handle: AppHandle, app: State<'_, App>, folder: String, path: String) -> Answer<()> {
    let at = with(&app, &folder, move |o| o.folder.openable(&path)).await?;
    handle.opener().open_path(forma_files::plain(&at), None::<&str>).map_err(|e| e.to_string())
}

/// Shows a file or folder in the system's file manager.
#[tauri::command]
async fn show_file(app: State<'_, App>, folder: String, path: String) -> Answer<()> {
    let at = with(&app, &folder, move |o| o.folder.place(&path)).await?;
    tauri_plugin_opener::reveal_item_in_dir(forma_files::plain(&at)).map_err(|e| e.to_string())
}

#[tauri::command]
async fn exists(app: State<'_, App>, folder: String, path: String) -> Answer<bool> {
    with(&app, &folder, move |o| o.folder.exists(&path)).await
}

#[tauri::command]
async fn stat(app: State<'_, App>, folder: String, path: String) -> Answer<Option<Stat>> {
    with(&app, &folder, move |o| o.folder.stat(&path)).await
}

#[tauri::command]
async fn read(app: State<'_, App>, folder: String, path: String) -> Answer<Response> {
    with(&app, &folder, move |o| o.folder.read(&path)).await.map(Response::new)
}

/// The bytes are the whole body; the folder's id and the path (percent-encoded) are headers, and `new` for a file that must not be there yet.
#[tauri::command]
async fn write(app: State<'_, App>, request: Request<'_>) -> Answer<Stat> {
    let header = |name: &str| request.headers().get(name).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let path = percent_encoding::percent_decode_str(&header("path")).decode_utf8().map_err(|e| e.to_string())?.into_owned();
    let new = header("new") == "1";
    // Only bytes: anything else would be a mistake in the page, and must not become a file. When the quick way from the page
    // to here failed once, Tauri goes on by a slower one, which brings the bytes as a list of numbers.
    let data = match request.body() {
        InvokeBody::Raw(data) => Some(data.clone()),
        InvokeBody::Json(list) => serde_json::from_value::<Vec<u8>>(list.clone()).ok(),
    };
    let data = data.ok_or_else(|| format!("{path}: no bytes to write"))?;
    with(&app, &header("folder"), move |o| if new { o.folder.write_new(&path, &data) } else { o.folder.write(&path, &data) }).await
}

#[tauri::command]
async fn mkdir(app: State<'_, App>, folder: String, path: String) -> Answer<()> {
    with(&app, &folder, move |o| o.folder.mkdir(&path)).await
}

/// Another path for a file or folder; never over one that is there.
#[tauri::command]
async fn rename(app: State<'_, App>, folder: String, from: String, to: String) -> Answer<()> {
    with(&app, &folder, move |o| o.folder.rename(&from, &to)).await
}

/// Takes an empty folder away.
#[tauri::command]
async fn rmdir(app: State<'_, App>, folder: String, path: String) -> Answer<bool> {
    with(&app, &folder, move |o| o.folder.rmdir(&path)).await
}

#[tauri::command]
async fn trash(app: State<'_, App>, folder: String, path: String) -> Answer<Option<String>> {
    with(&app, &folder, move |o| o.folder.trash(&path)).await
}

#[tauri::command]
async fn recycle(app: State<'_, App>, folder: String, path: String) -> Answer<bool> {
    with(&app, &folder, move |o| o.folder.recycle(&path)).await
}

#[tauri::command]
async fn put_back(app: State<'_, App>, folder: String, kept: String, to: String) -> Answer<()> {
    with(&app, &folder, move |o| o.folder.put_back(&kept, &to)).await
}

#[tauri::command]
async fn copy(app: State<'_, App>, folder: String, from: String, to: String) -> Answer<()> {
    with(&app, &folder, move |o| o.folder.copy(&from, &to)).await
}

/// Puts files and folders on the computer's clipboard, for another program.
#[tauri::command]
async fn copy_files(app: State<'_, App>, folder: String, paths: Vec<String>) -> Answer<()> {
    with(&app, &folder, move |o| forma_files::clip::put(&paths.iter().map(|p| o.folder.place(p)).collect::<Answer<Vec<_>>>()?)).await
}

/// Asks a web page what it is called: a line that says how it answered, and what it is.
#[tauri::command]
async fn web_page(url: String, head: bool) -> Answer<Response> {
    let page = tauri::async_runtime::spawn_blocking(move || forma_files::web::page(&url, head)).await.map_err(|e| e.to_string())??;
    let mut all = serde_json::to_vec(&(page.status, page.kind, page.length)).map_err(|e| e.to_string())?;
    all.push(b'\n');
    all.extend(page.bytes);
    Ok(Response::new(all))
}

#[tauri::command]
async fn lock_take(app: State<'_, App>, folder: String, path: String) -> Answer<Option<String>> {
    with(&app, &folder, move |o| Ok(o.turns.take(&path))).await
}

#[tauri::command]
async fn lock_leave(app: State<'_, App>, folder: String, path: String, token: String) -> Answer<()> {
    with(&app, &folder, move |o| { o.turns.leave(&path, &token); Ok(()) }).await
}

// ---------------------------------------------------------------- the folder

/// The folder of last time, when it is still one the trial opens.
#[tauri::command]
async fn folder_saved(app: AppHandle) -> Answer<Option<Picked>> {
    tauri::async_runtime::spawn_blocking(move || {
        let Ok(kept) = std::fs::read(remembered(&app)?) else { return Ok(None) };
        let Ok(path) = serde_json::from_slice::<PathBuf>(&kept) else { return Ok(None) };
        let Ok(folder) = Folder::open(&path) else { return Ok(None) }; // (it is gone, or its drive is)
        if matches!(folder.look(), Look::Synced | Look::Large) { return Ok(None) }
        use_folder(&app, folder).map(Some)
    }).await.map_err(|e| e.to_string())?
}

/// Asks for a folder in the system's own window. None: none was picked.
#[tauri::command]
async fn folder_pick(app: AppHandle) -> Answer<Option<Picked>> {
    tauri::async_runtime::spawn_blocking(move || {
        let window = app.get_webview_window("main").ok_or("no window")?;
        let Some(path) = app.dialog().file().set_parent(&window).set_title("Pick a copy of your notes").blocking_pick_folder() else { return Ok(None) };
        let folder = Folder::open(&path.into_path().map_err(|e| e.to_string())?)?;
        // The trial writes files, so it is for a copy (docs/design/standalone-app.md section 11, A1).
        match folder.look() {
            Look::Synced => {
                app.dialog().message("This folder is synced by Syncthing (there is a .stfolder in it, in a folder of it or above it), so it is not a copy only for trying.\n\nCopy a few files to a new folder somewhere else, and pick that one.")
                    .parent(&window).title("Forma Trial").kind(MessageDialogKind::Warning).blocking_show();
                return Ok(None);
            }
            Look::Large => {
                app.dialog().message("This folder has too many folders in it to see whether it is only a copy.\n\nCopy a few files to a new folder somewhere else, and pick that one.")
                    .parent(&window).title("Forma Trial").kind(MessageDialogKind::Warning).blocking_show();
                return Ok(None);
            }
            Look::Vault => {
                let yes = app.dialog().message("This is a vault of Obsidian, or has one in it. The trial changes files in it.\n\nIs this a copy, made for trying?")
                    .parent(&window).title("Forma Trial").kind(MessageDialogKind::Warning)
                    .buttons(MessageDialogButtons::OkCancelCustom("Yes, it is a copy".into(), "No, go back".into())).blocking_show();
                if !yes { return Ok(None) }
            }
            Look::Plain => {}
        }
        let at = remembered(&app)?;
        let _ = at.parent().map(std::fs::create_dir_all);
        let _ = std::fs::write(at, serde_json::to_vec(folder.root()).map_err(|e| e.to_string())?); // (not kept: it is asked for again next time)
        use_folder(&app, folder).map(Some)
    }).await.map_err(|e| e.to_string())?
}

fn remembered(app: &AppHandle) -> Answer<PathBuf> {
    app.path().app_config_dir().map(|d| d.join("folder.json")).map_err(|e| e.to_string())
}

fn use_folder(app: &AppHandle, folder: Folder) -> Answer<Picked> {
    let place = forma_files::plain(folder.root());
    let id = Sha256::digest(place.to_lowercase().as_bytes()).iter().take(6).map(|b| format!("{b:02x}")).collect::<String>();
    let name = folder.root().file_name().map_or(place, |n| n.to_string_lossy().into_owned());
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    let locks = turns_folder(std::env::var("LOCALAPPDATA").ok().as_deref(), &home);
    let turns = Turns::new(folder.root(), &locks);
    let open = Arc::new(Open { folder, turns });
    let state = app.state::<App>();
    *state.watcher.lock().unwrap() = watch(app.clone(), id.clone(), open.clone());
    // (One that was open before keeps its turns: what they know of each other in this program goes on.)
    state.open.lock().unwrap().entry(id.clone()).or_insert(open);
    Ok(Picked { id, name })
}

/// Tells the page what changes in the folder. None where the system cannot say (a network drive): the page looks by itself.
fn watch(app: AppHandle, id: String, open: Arc<Open>) -> Option<RecommendedWatcher> {
    let (tell, told) = mpsc::channel::<Option<String>>();
    let root = open.folder.root().to_path_buf();
    let mut watcher = notify::recommended_watcher(move |e: notify::Result<notify::Event>| match e {
        Ok(e) if e.kind.is_access() => {}
        Ok(e) if !e.need_rescan() => for p in &e.paths { if let Some(p) = open.folder.inside(p) { let _ = tell.send(Some(p)); } },
        _ => { let _ = tell.send(None); } // (some were lost)
    }).ok()?;
    watcher.watch(Path::new(&root), RecursiveMode::Recursive).ok()?;
    std::thread::spawn(move || {
        while let Ok(first) = told.recv() { // (ends when the watcher goes)
            let (mut paths, mut all) = (BTreeSet::new(), first.is_some());
            paths.extend(first);
            let end = Instant::now() + TOGETHER;
            while let Ok(next) = told.recv_timeout(end.saturating_duration_since(Instant::now())) {
                all &= next.is_some();
                paths.extend(next);
            }
            all &= paths.len() <= NAMED;
            let _ = app.emit("changed", Changed { folder: id.clone(), paths: if all { paths.into_iter().collect() } else { vec![] } });
        }
    });
    Some(watcher)
}

// ---------------------------------------------------------------- the window

/// How long ago the app was started (ms).
#[tauri::command]
fn since_start(app: State<'_, App>) -> u64 {
    app.started.elapsed().as_millis() as u64
}

/// The page has written everything: the window goes.
#[tauri::command]
fn close(app: AppHandle) {
    if app.state::<App>().closing.load(Ordering::SeqCst) {
        app.exit(0);
    }
}

/// An address the page wants to open: the system's, never this window's. (The same as OPEN_SCHEMES in src/note/href.ts.)
fn outside(app: &AppHandle, url: &tauri::Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto" | "obsidian" | "tel") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

fn main() {
    let started = Instant::now();
    tauri::Builder::default()
        // (First: a second start only brings the window that is there to the front. Two would share what is kept on this device.)
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(App { started, open: Mutex::default(), watcher: Mutex::default(), closing: AtomicBool::new(false) })
        .invoke_handler(tauri::generate_handler![walk, open_file, show_file, entries, exists, stat, read, write, mkdir, rename, rmdir, trash, recycle, put_back, copy, copy_files, web_page, lock_take, lock_leave, folder_saved, folder_pick, since_start, close])
        .setup(|app| {
            let (new_window, navigation) = (app.handle().clone(), app.handle().clone());
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Forma Trial")
                .inner_size(1280.0, 840.0)
                .min_inner_size(480.0, 360.0)
                .prevent_overflow_with_margin(tauri::LogicalSize::new(48.0, 48.0)) // (a laptop's screen is often lower than that: no part behind the taskbar)
                .center()
                .disable_drag_drop_handler() // (or a file dropped on the map never reaches the page)
                .enable_clipboard_access()
                .browser_accelerator_keys(false) // (F5 would load the page anew in the middle of a word; Ctrl+F, Ctrl+P are the browser's)
                .on_new_window(move |url, _| { outside(&new_window, &url); NewWindowResponse::Deny })
                .on_navigation(move |url| {
                    let ours = url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
                    if !ours { outside(&navigation, url) }
                    ours
                })
                .build()?;
            let handle = app.handle().clone();
            window.on_window_event(move |e| {
                let WindowEvent::CloseRequested { api, .. } = e else { return };
                api.prevent_close();
                if handle.state::<App>().closing.swap(true, Ordering::SeqCst) { return }
                let _ = handle.emit("closing", ());
                let handle = handle.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(CLOSE_ANYWAY);
                    handle.exit(0);
                });
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Forma could not start");
}

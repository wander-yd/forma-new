//! The one folder the app has open. The page asks for files by their path from that folder ("Trips/Plan.forma"); every path
//! is checked here, so that whatever runs in the page can reach nothing outside it, and can write nothing in the folders of
//! other programs inside it (.obsidian, .git, .stfolder: a file put there could be run by them).
//!
//! A write is whole or not at all: the bytes go into a new file beside the old one, are flushed to the disk, and that file
//! then takes the old one's place in one step.

use std::collections::{HashSet, VecDeque};
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::thread::sleep;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;

use crate::bin;

/// How long a file that another program has open is waited for before a write fails (it is tried again later by the page).
/// All of it together stays well under turns::STALE, or the turn could be taken away in the middle of the write.
const BUSY: [u64; 7] = [10, 20, 50, 100, 200, 300, 400];
/// Our own unfinished writes that a crash left behind go after this time.
const LEFT: Duration = Duration::from_secs(60 * 60);

/// So many folders in the picked one are looked at for another program's mark (Folder::look).
const LOOKED: usize = 2000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Stat {
    /// Last change, ms since 1970.
    pub mtime: u64,
    pub size: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Entry {
    pub name: String,
    pub dir: bool,
    pub mtime: u64,
    pub size: u64,
}

/// One file or folder of the whole folder, by its path from the top.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Found {
    pub path: String,
    pub dir: bool,
    pub mtime: u64,
    pub size: u64,
}

/// All that is in the folder, for the app's file list. `more`: there was more than it takes.
#[derive(Debug, Serialize)]
pub struct Walked {
    pub items: Vec<Found>,
    pub more: bool,
}

/// So many files and folders are listed at most.
const LISTED: usize = 50_000;

/// Obsidian's own trash folder.
const TRASH: &str = ".trash";

/// What another program may be asked to open: documents, pictures, sound and video. Anything else (a program, a script, a
/// shortcut, a document with macros) is only shown in its folder, never started by a press in the list.
const OPENED: &[&str] = &[
    "md", "txt", "canvas", "base", "json", "yaml", "yml", "csv", "tsv", "xml", "log", "tex", "bib", "srt", "vtt", "ics", "vcf",
    "pdf", "epub", "mobi", "azw3", "docx", "odt", "rtf", "xlsx", "ods", "pptx", "odp", "one",
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "heic", "tif", "tiff", "svg", "psd",
    "mp3", "wav", "m4a", "ogg", "flac", "aac", "opus", "3gp", "mp4", "webm", "mov", "mkv", "avi", "m4v", "ogv",
    "zip", "7z", "rar", "mm", "opml", "xmind", "forma", "drawio", "excalidraw",
];

pub type Result<T> = std::result::Result<T, String>;

pub struct Folder {
    /// Its real place.
    root: PathBuf,
}

/// What kind of folder the person picked, as far as the trial minds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Look {
    Plain,
    /// Obsidian has it, a folder it is in or a folder in it, open as a vault.
    Vault,
    /// Syncthing sends it, a folder it is in or a folder in it, to other devices.
    Synced,
    /// It has so many folders in it that not all were looked at.
    Large,
}

impl Folder {
    pub fn open(path: &Path) -> Result<Folder> {
        let root = fs::canonicalize(path).map_err(|e| format!("The folder cannot be opened: {e}"))?;
        if !root.is_dir() {
            return Err("That is not a folder.".into());
        }
        Ok(Folder { root })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn look(&self) -> Look {
        let (mut synced, mut vault) = (false, false);
        let mut see = |d: &Path| {
            synced |= d.join(".stfolder").exists();
            vault |= d.join(".obsidian").exists();
        };
        self.root.ancestors().for_each(&mut see);
        // (In it: the nearest folders first, and not without end: a whole disk may have been picked.)
        let mut queue = VecDeque::from([self.root.clone()]);
        for _ in 0..LOOKED {
            let Some(d) = queue.pop_front() else { break };
            for e in fs::read_dir(&d).into_iter().flatten().flatten() {
                if e.file_type().is_ok_and(|t| t.is_dir()) && !e.file_name().to_string_lossy().starts_with('.') {
                    see(&e.path());
                    queue.push_back(e.path());
                }
            }
        }
        if synced { Look::Synced } else if !queue.is_empty() { Look::Large } else if vault { Look::Vault } else { Look::Plain }
    }

    /// The path of a changed file as the page knows it; None for what it is not told about (names that start with a dot).
    pub fn inside(&self, path: &Path) -> Option<String> {
        let parts: Vec<_> = path.strip_prefix(&self.root).ok()?.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
        if parts.is_empty() || parts.iter().any(|p| p.starts_with('.')) { None } else { Some(parts.join("/")) }
    }

    /// What is directly in `folder` ("" for the top), without names that start with a dot; nothing when it is not there.
    /// A folder that cannot be read is an error, never an empty one: the page would take its files for deleted.
    pub fn entries(&self, folder: &str) -> Result<Vec<Entry>> {
        let dir = if folder.is_empty() { self.root.clone() } else { self.at(folder, false)? };
        let list = match fs::read_dir(&dir) {
            Ok(l) => l,
            Err(e) if gone(&e) && self.root.is_dir() => return Ok(vec![]),
            Err(e) => return Err(told(folder, e)),
        };
        let mut out = vec![];
        for e in list {
            let e = e.map_err(|e| told(folder, e))?;
            let Ok(name) = e.file_name().into_string() else { continue }; // (a name that is no text cannot be asked for)
            if name.starts_with('.') {
                tidy(&e, &name);
                continue;
            }
            // (A link is followed, as long as it stays inside.)
            let linked = e.file_type().is_ok_and(|t| t.is_symlink());
            let meta = if linked { fs::canonicalize(e.path()).ok().filter(|p| p.starts_with(&self.root)).and_then(|p| fs::metadata(p).ok()) } else { e.metadata().ok() };
            let Some(meta) = meta else { continue };
            let Stat { mtime, size } = stat_of(&meta);
            out.push(if meta.is_dir() { Entry { name, dir: true, mtime: 0, size: 0 } } else { Entry { name, dir: false, mtime, size } });
        }
        Ok(out)
    }

    /// Everything in the folder, the nearest folders first. `hidden`: names that start with a dot too (only to be seen: the
    /// page can write in none of them). A link to a folder is followed once, and never back to a folder it is in.
    pub fn walk(&self, hidden: bool) -> Result<Walked> {
        let mut items = vec![];
        let mut queue = VecDeque::from([(String::new(), self.root.clone())]);
        let mut linked_to = HashSet::new();
        while let Some((folder, dir)) = queue.pop_front() {
            let list = match fs::read_dir(&dir) {
                Ok(l) => l,
                // (The top folder must be read; one in it that cannot be is left empty.)
                Err(e) if folder.is_empty() => return Err(told("the folder", e)),
                Err(_) => continue,
            };
            for e in list.flatten() {
                let Ok(name) = e.file_name().into_string() else { continue };
                if name.starts_with('.') {
                    tidy(&e, &name);
                    if !hidden || name.starts_with(TEMP) {
                        continue;
                    }
                }
                let linked = e.file_type().is_ok_and(|t| t.is_symlink());
                let real = if linked { fs::canonicalize(e.path()).ok().filter(|p| p.starts_with(&self.root)) } else { None };
                let meta = if linked { real.as_ref().and_then(|p| fs::metadata(p).ok()) } else { e.metadata().ok() };
                let Some(meta) = meta else { continue };
                if items.len() >= LISTED {
                    return Ok(Walked { items, more: true });
                }
                let path = if folder.is_empty() { name } else { format!("{folder}/{name}") };
                let Stat { mtime, size } = stat_of(&meta);
                if meta.is_dir() {
                    if real.is_none_or(|to| !dir.starts_with(&to) && linked_to.insert(to)) {
                        queue.push_back((path.clone(), e.path()));
                    }
                    items.push(Found { path, dir: true, mtime: 0, size: 0 });
                } else {
                    items.push(Found { path, dir: false, mtime, size });
                }
            }
        }
        Ok(Walked { items, more: false })
    }

    /// Where the file or folder at `path` is, to be shown in the system's file manager.
    pub fn place(&self, path: &str) -> Result<PathBuf> {
        let at = self.at(path, false)?;
        if !at.exists() {
            return Err(format!("{path} is not there"));
        }
        Ok(at)
    }

    /// Where the file at `path` is, to be opened by the program the computer has for it. An error for one that is not of
    /// the kinds in OPENED (the real file's name counts, wherever a link leads).
    pub fn openable(&self, path: &str) -> Result<PathBuf> {
        let at = self.place(path)?;
        let ext = at.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
        if !at.is_file() || !OPENED.contains(&ext.as_str()) {
            return Err(format!("{path} is not a kind of file that is opened from here"));
        }
        Ok(at)
    }

    /// Is there a file or folder at `path`?
    pub fn exists(&self, path: &str) -> Result<bool> {
        match self.at(path, false) {
            Ok(p) => Ok(p.exists()),
            Err(e) => Err(e),
        }
    }

    /// The file at `path`; None when there is none (and there can be none at what is no path). An error when that is not known.
    pub fn stat(&self, path: &str) -> Result<Option<Stat>> {
        let at = match self.find(path, false)? {
            Some(at) => at,
            None if self.root.is_dir() => return Ok(None),
            None => return Err(format!("{path}: the folder is not there")),
        };
        match fs::metadata(at) {
            Ok(m) if m.is_file() => Ok(Some(stat_of(&m))),
            Ok(_) => Ok(None),
            Err(e) if gone(&e) && self.root.is_dir() => Ok(None),
            Err(e) => Err(told(path, e)),
        }
    }

    pub fn read(&self, path: &str) -> Result<Vec<u8>> {
        let at = self.at(path, false)?;
        busy(|| fs::read(&at)).map_err(|e| told(path, e))
    }

    pub fn mkdir(&self, path: &str) -> Result<()> {
        fs::create_dir_all(self.at(path, true)?).map_err(|e| told(path, e))
    }

    /// Puts `data` in the file at `path`, whole or not at all; the file as it then is.
    pub fn write(&self, path: &str, data: &[u8]) -> Result<Stat> {
        let to = self.at(path, true)?;
        let parent = to.parent().ok_or("no folder")?;
        fs::create_dir_all(parent).map_err(|e| told(path, e))?;
        match fs::metadata(&to) {
            Ok(m) if m.is_dir() => return Err(format!("{path} is a folder")),
            Ok(m) if m.permissions().readonly() => return Err(format!("{path} is read-only")),
            _ => {}
        }
        let new = parent.join(format!("{TEMP}{}.tmp", uuid::Uuid::new_v4()));
        let done = put(&new, data).and_then(|()| busy(|| fs::rename(&new, &to)));
        if let Err(e) = done {
            let _ = fs::remove_file(&new);
            return Err(told(path, e));
        }
        fs::metadata(&to).map(|m| stat_of(&m)).map_err(|e| told(path, e))
    }

    /// Gives the file or folder at `from` the path `to`, in one step. Never over anything that is there (only the case of its
    /// own name may change), never into itself, and `to`'s folder must be there. A link is not moved: what it leads to would be.
    pub fn rename(&self, from: &str, to: &str) -> Result<()> {
        let (old, new) = (self.spot(from)?, self.spot(to)?);
        match fs::symlink_metadata(&old) {
            Ok(m) if m.file_type().is_symlink() => return Err(format!("{from} is a link to another place")),
            Ok(_) => {}
            Err(e) => return Err(told(from, e)),
        }
        if new.starts_with(&old) && new != old {
            return Err(format!("{from} cannot be moved into itself"));
        }
        if let Ok(there) = fs::symlink_metadata(&new) {
            // (Where the case of a name counts for nothing, its own name in another case is there.)
            let itself = !there.file_type().is_symlink() && fs::canonicalize(&new).ok().is_some_and(|n| fs::canonicalize(&old).ok() == Some(n));
            if !itself {
                return Err(format!("There is already something at {to}"));
            }
        }
        if new == old {
            return Ok(());
        }
        busy(|| move_to(&old, &new)).map_err(|e| told(from, e))
    }

    /// Takes the folder at `path` away when nothing is in it: whether it went.
    pub fn rmdir(&self, path: &str) -> Result<bool> {
        let at = self.spot(path)?;
        if !fs::symlink_metadata(&at).is_ok_and(|m| m.is_dir()) || fs::read_dir(&at).map_err(|e| told(path, e))?.next().is_some() {
            return Ok(false);
        }
        fs::remove_dir(&at).map(|()| true).map_err(|e| told(path, e)) // (it takes none that has something in it by now)
    }

    /// Where `path` itself is, with its name as given: the folder it is in, wherever links lead, and that name in it.
    fn spot(&self, path: &str) -> Result<PathBuf> {
        if !named(path, true) {
            return Err(format!("not a path in the folder: {path}"));
        }
        let (up, name) = path.rsplit_once('/').unwrap_or(("", path));
        Ok(if up.is_empty() { self.root.clone() } else { self.at(up, true)? }.join(name))
    }

    /// Moves the file or folder at `path` to the folder .trash at the top (Obsidian's own trash folder), where it can be found
    /// again: where it is there. Nothing happens when it is not there (None). Nothing in the trash is ever replaced.
    pub fn trash(&self, path: &str) -> Result<Option<String>> {
        let Some(from) = self.goes(path)? else { return Ok(None) };
        let trash = self.root.join(TRASH);
        fs::create_dir_all(&trash).map_err(|e| told(path, e))?;
        if !fs::canonicalize(&trash).is_ok_and(|t| t.starts_with(&self.root)) {
            return Err("The .trash folder is somewhere else".into());
        }
        let name = path.rsplit('/').next().unwrap_or(path);
        let (stem, ext) = match name.rfind('.') { Some(i) if i > 0 && from.is_file() => name.split_at(i), _ => (name, "") };
        for n in 0..10_000 {
            let there = if n == 0 { name.to_string() } else { format!("{stem} {n}{ext}") };
            let to = trash.join(&there);
            if fs::symlink_metadata(&to).is_ok() {
                continue;
            }
            match busy(|| move_to(&from, &to)) {
                Ok(()) => return Ok(Some(format!("{TRASH}/{there}"))),
                Err(_) if from.exists() && fs::symlink_metadata(&to).is_ok() => continue, // (another program took the name just now)
                Err(e) => return Err(told(path, e)),
            }
        }
        Err(format!("{path}: the trash is full of files with that name"))
    }

    /// Moves the file or folder at `path` to the recycle bin of the computer. False: that takes none from here (bin.rs), and it
    /// is where it was.
    pub fn recycle(&self, path: &str) -> Result<bool> {
        match self.goes(path)? {
            Some(from) => bin::recycle(&from).map_err(|e| format!("{path}: {e}")),
            None => Ok(true),
        }
    }

    /// Where the file or folder is that is to go; None when there is none. Never the folder itself, never what a link leads to.
    fn goes(&self, path: &str) -> Result<Option<PathBuf>> {
        let at = self.spot(path)?;
        match fs::symlink_metadata(&at) {
            Ok(m) if m.file_type().is_symlink() => Err(format!("{path} is a link to another place")),
            Ok(_) => Ok(Some(at)),
            Err(e) if gone(&e) && self.root.is_dir() => Ok(None),
            Err(e) => Err(told(path, e)),
        }
    }

    /// Takes `kept`, where trash() put it, out of there again: to `to`, whose folder is made anew when it went. Never over anything.
    pub fn put_back(&self, kept: &str, to: &str) -> Result<()> {
        let name = kept.strip_prefix(TRASH).and_then(|n| n.strip_prefix('/')).filter(|n| named(n, true) && !n.contains('/')).ok_or_else(|| format!("not in the trash: {kept}"))?;
        let trash = fs::canonicalize(self.root.join(TRASH)).ok().filter(|t| t.starts_with(&self.root)).ok_or("The .trash folder is not there")?;
        let old = trash.join(name);
        if fs::symlink_metadata(&old).map_err(|e| told(kept, e))?.file_type().is_symlink() {
            return Err(format!("{kept} is a link to another place"));
        }
        if let Some((up, _)) = to.rsplit_once('/') {
            self.mkdir(up)?;
        }
        let new = self.spot(to)?;
        if fs::symlink_metadata(&new).is_ok() {
            return Err(format!("There is already something at {to}"));
        }
        busy(|| move_to(&old, &new)).map_err(|e| told(to, e))
    }

    /// A copy of the file `from` at `to`, whole or not at all, whose folder is made. Never over anything.
    pub fn copy(&self, from: &str, to: &str) -> Result<()> {
        let old = self.at(from, false)?;
        if !fs::metadata(&old).map_err(|e| told(from, e))?.is_file() {
            return Err(format!("{from} is not a file"));
        }
        self.make(to, |part| busy(|| {
            let _ = fs::remove_file(part); // (what a try before this one left)
            whole(&old, part)
        })).map(|_| ())
    }

    /// A file at `path` that was not there, with `data` in it, whole or not at all; its folder is made. Never over anything.
    pub fn write_new(&self, path: &str, data: &[u8]) -> Result<Stat> {
        self.make(path, |part| put(part, data))
    }

    /// A new file at `to`: `fill` writes it beside its place, under a name of its own, and then it gets there.
    fn make(&self, to: &str, fill: impl FnOnce(&Path) -> std::io::Result<()>) -> Result<Stat> {
        if let Some((up, _)) = to.rsplit_once('/') {
            self.mkdir(up)?;
        }
        let new = self.spot(to)?;
        if fs::symlink_metadata(&new).is_ok() {
            return Err(format!("There is already something at {to}"));
        }
        let part = new.with_file_name(format!("{TEMP}{}.tmp", uuid::Uuid::new_v4()));
        let done = fill(&part).and_then(|()| busy(|| move_to(&part, &new)));
        if done.is_err() {
            let _ = fs::remove_file(&part);
        }
        done.and_then(|()| fs::metadata(&new)).map(|m| stat_of(&m)).map_err(|e| told(to, e))
    }

    /// Where `path` is on the disk. An error when it is no plain path from the top, or leads out of the folder over a link.
    fn at(&self, path: &str, write: bool) -> Result<PathBuf> {
        self.find(path, write)?.ok_or_else(|| format!("not a path in the folder: {path}"))
    }

    /// The same; None when it is no plain path from the top, or leads out of the folder (or nowhere) over a link.
    fn find(&self, path: &str, write: bool) -> Result<Option<PathBuf>> {
        if !named(path, write) {
            return Ok(None);
        }
        let mut to = self.root.clone();
        to.extend(path.split('/'));
        // What is there of it must be inside, wherever links lead.
        let mut there = to.as_path();
        let mut rest = vec![];
        loop {
            match fs::canonicalize(there) {
                Ok(real) if real.starts_with(&self.root) => return Ok(Some(rest.iter().rev().fold(real, |p, r| p.join(r)))),
                Ok(_) => return Ok(None),
                // (a link that leads nowhere is there too, and is not written through)
                Err(e) if e.kind() == ErrorKind::NotFound => {
                    if fs::symlink_metadata(there).is_ok() {
                        return Ok(None);
                    }
                    let (Some(name), Some(up)) = (there.file_name(), there.parent()) else { return Ok(None) };
                    rest.push(name.to_owned());
                    there = up;
                }
                Err(e) if e.kind() == ErrorKind::NotADirectory => return Ok(if write { None } else { Some(to) }),
                Err(e) => return Err(told(path, e)),
            }
        }
    }
}

/// How our own unfinished writes begin (a dot: Obsidian and the file list leave them out).
const TEMP: &str = ".forma-";

/// Takes away an unfinished write of ours that a crash left behind.
fn tidy(e: &fs::DirEntry, name: &str) {
    let ours = name.strip_prefix(TEMP).and_then(|n| n.strip_suffix(".tmp")).is_some_and(|id| uuid::Uuid::parse_str(id).is_ok());
    if !ours {
        return;
    }
    let age = e.metadata().and_then(|m| m.modified()).ok().and_then(|m| SystemTime::now().duration_since(m).ok());
    if age.is_some_and(|a| a > LEFT) {
        let _ = fs::remove_file(e.path());
    }
}

/// Makes the new file at `at` with `data` in it, on the disk (a power cut after this loses nothing of it).
fn put(at: &Path, data: &[u8]) -> std::io::Result<()> {
    let mut f = fs::OpenOptions::new().write(true).create_new(true).open(at)?;
    f.write_all(data)?;
    f.sync_all()?;
    if f.metadata()?.len() != data.len() as u64 {
        return Err(std::io::Error::other("the disk did not take all of it"));
    }
    Ok(())
}

/// Copies the bytes of `old` to the new file `new`, flushed to the disk.
fn whole(old: &Path, new: &Path) -> std::io::Result<()> {
    let mut from = fs::File::open(old)?;
    let mut to = fs::OpenOptions::new().write(true).create_new(true).open(new)?;
    if std::io::copy(&mut from, &mut to)? != from.metadata()?.len() {
        return Err(std::io::Error::other("the file changed while it was copied"));
    }
    to.sync_all()
}

/// Renames `old` to `new` in one step that fails when there is something at `new` (std's own takes its place).
#[cfg(windows)]
fn move_to(old: &Path, new: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::MoveFileExW;
    let wide = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<u16>>();
    let (old, new) = (wide(old), wide(new));
    // SAFETY: both are ended by a zero and live until the call is done.
    if unsafe { MoveFileExW(old.as_ptr(), new.as_ptr(), 0) } == 0 { Err(std::io::Error::last_os_error()) } else { Ok(()) }
}

/// The same where the app is not used yet: a file takes a name that is taken for it first; a folder never takes the place of one with something in it.
#[cfg(not(windows))]
fn move_to(old: &Path, new: &Path) -> std::io::Result<()> {
    if !fs::metadata(old)?.is_file() {
        return fs::rename(old, new);
    }
    if fs::canonicalize(new).is_err() {
        fs::OpenOptions::new().write(true).create_new(true).open(new)?;
    }
    fs::rename(old, new)
}

/// Does `work`, again after a moment while another program has the file (a virus scanner, a sync).
fn busy<T>(work: impl Fn() -> std::io::Result<T>) -> std::io::Result<T> {
    for wait in BUSY {
        match work() {
            Err(e) if held(&e) => sleep(Duration::from_millis(wait)),
            r => return r,
        }
    }
    work()
}

/// Windows: access denied (a file being replaced or taken away), a sharing or a lock violation.
fn held(e: &std::io::Error) -> bool {
    cfg!(windows) && matches!(e.raw_os_error(), Some(5 | 32 | 33))
}

/// Is `path` a plain path from the top? To write, also one that Windows takes as it is, and not in the folders of other programs.
fn named(path: &str, write: bool) -> bool {
    path.split('/').all(|part| {
        // (':' would be a drive, or a hidden stream of a file, on Windows)
        let plain = !part.is_empty() && part != "." && part != ".." && !part.contains(['\\', ':', '\0']);
        let odd = part.chars().any(|c| c < ' ' || "<>\"|?*".contains(c)); // (Windows has no such names)
        plain && !(odd && (write || cfg!(windows))) && !(write && (part.starts_with('.') || part.ends_with(['.', ' ']) || device(part)))
    })
}

/// A name that Windows keeps for a device, with any extension.
fn device(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.ends_with(|c: char| c.is_ascii_digit()))
}

fn stat_of(m: &fs::Metadata) -> Stat {
    let mtime = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
    Stat { mtime, size: m.len() }
}

fn gone(e: &std::io::Error) -> bool {
    matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory)
}

fn told(path: &str, e: std::io::Error) -> String {
    format!("{path}: {e}")
}

//! Turns at a file between programs on one computer: docs/design/file-sync.md section 12 (FS18). The Obsidian plugin does
//! the same in src/obsidian/turns.ts, and both must do it to the letter, or they do not see each other's locks:
//! smoke/winapp-turns.mjs runs the two against each other. Change one only with the other.
//!
//! A lock is a help, never a wall: where it cannot be had the save goes on without it.

use std::collections::HashMap;
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::thread::sleep;
use std::time::{Duration, Instant, SystemTime};

use sha2::{Digest, Sha256};
use unicode_normalization::UnicodeNormalization;

/// A lock that stays the same this long is of a program that is gone: it is taken away.
pub const STALE: Duration = Duration::from_secs(5);
/// And it was looked at this often meanwhile: a computer that slept has not waited.
const LOOKS: u32 = 20;
/// Nobody waits longer than this.
pub const GIVE_UP: Duration = Duration::from_secs(12);
/// So often in a row the lock file could not be made though nobody has it: it cannot be made here now.
const REFUSED: u32 = 25;
/// Then nobody tries for this long: a save does not wait each time.
const PAUSE: Duration = Duration::from_secs(60);
/// What was left in the folder longer than this goes when Forma starts.
const OLD: Duration = Duration::from_secs(60 * 60);

/// What is in a lock file now.
enum Holder {
    /// There is no such file.
    Nobody,
    /// It is there and cannot be read (a virus scanner has it): it is somebody's all the same.
    Unreadable,
    Token(String),
}

pub struct Turns {
    /// The folder of notes, as the app opened it.
    vault: PathBuf,
    /// Where the lock files are.
    folder: PathBuf,
    stale: Duration,
    give_up: Duration,
    /// The real place of the vault, or None: no locks here.
    ready: OnceLock<Option<String>>,
    /// Till when no lock is asked for: any lock (None), or one of them.
    paused: Mutex<HashMap<Option<PathBuf>, Instant>>,
}

impl Turns {
    pub fn new(vault: &Path, folder: &Path) -> Self {
        Self::with_times(vault, folder, STALE, GIVE_UP)
    }

    /// (A test does not wait so long.)
    pub fn with_times(vault: &Path, folder: &Path, stale: Duration, give_up: Duration) -> Self {
        Turns { vault: vault.into(), folder: folder.into(), stale, give_up, ready: OnceLock::new(), paused: Mutex::new(HashMap::new()) }
    }

    /// Waits for the turn at the file at `path` (in the vault, with `/`): what to give back to `leave`, or None when no
    /// lock can be had (the work is then done without). Blocks this thread.
    pub fn take(&self, path: &str) -> Option<String> {
        let lock = self.lock_of(path)?;
        let token = uuid::Uuid::new_v4().to_string();
        let begun = Instant::now();
        let (mut seen, mut since, mut looks, mut refused, mut readable): (Option<String>, _, u32, u32, _) = (None, begun, 0, 0, begun);
        loop {
            match make(&lock, &token) {
                Ok(()) => return Some(token),
                // Someone has it (Windows says so in more than one way while a file is being taken away), or the folder is gone.
                Err(e) if e.kind() == ErrorKind::NotFound => drop(fs::create_dir_all(&self.folder)),
                Err(_) => {}
            }
            let read = holder(&lock);
            let now = Instant::now();
            let (nobody, legible) = (matches!(read, Holder::Nobody), !matches!(read, Holder::Unreadable));
            let holder = if let Holder::Token(t) = read { Some(t) } else { None };
            if holder != seen {
                seen = holder.clone();
                since = now;
                looks = 0;
            }
            if let Some(h) = &holder {
                looks += 1;
                if looks > LOOKS && now - since > self.stale {
                    clear(&lock, h);
                    looks = 0;
                    since = now;
                }
            }
            refused = if nobody { refused + 1 } else { 0 };
            if legible {
                readable = now; // (one that nobody can read for so long cannot be cleared either)
            }
            if now - begun > self.give_up || now - readable > self.stale || refused > REFUSED {
                let key = if refused > REFUSED { None } else { Some(lock) };
                self.paused.lock().unwrap().insert(key, now + PAUSE);
                return None;
            }
            sleep(Duration::from_millis(u64::from((2 + looks + refused).min(20))));
        }
    }

    /// Takes our lock away, if it still is ours. Another program (a virus scanner) can have it for a moment.
    pub fn leave(&self, path: &str, token: &str) {
        let Some(lock) = self.name_of(path) else { return };
        for i in 0..10u64 {
            match holder(&lock) {
                Holder::Nobody => return,
                Holder::Token(t) if t != token => return,
                _ => {}
            }
            if fs::remove_file(&lock).is_ok() {
                return;
            }
            sleep(Duration::from_millis(5 * (i + 1)));
        }
    }

    /// The lock file for `path`; None when there can be none here, or none is asked for just now.
    fn lock_of(&self, path: &str) -> Option<PathBuf> {
        let lock = self.name_of(path)?;
        let (now, paused) = (Instant::now(), self.paused.lock().unwrap());
        let off = |key: &Option<PathBuf>| paused.get(key).is_some_and(|till| now < *till);
        let lock = Some(lock);
        if off(&None) || off(&lock) { None } else { lock }
    }

    fn name_of(&self, path: &str) -> Option<PathBuf> {
        let vault = self.ready.get_or_init(|| self.start()).as_ref()?;
        Some(self.folder.join(lock_name(vault, path)))
    }

    /// Makes the folder, and clears what a program that stopped in the middle left there. The vault's real place, or None.
    fn start(&self) -> Option<String> {
        fs::create_dir_all(&self.folder).ok()?;
        let vault = crate::plain(&fs::canonicalize(&self.vault).ok()?); // (it may be opened by another name: a link, a drive letter)
        for f in fs::read_dir(&self.folder).ok()?.flatten() {
            let name = f.file_name().to_string_lossy().into_owned();
            if !name.ends_with(".lock") && !name.ends_with(".gone") {
                continue;
            }
            let age = f.metadata().and_then(|m| m.modified()).ok().and_then(|m| SystemTime::now().duration_since(m).ok());
            if age.is_some_and(|a| a > OLD) {
                let _ = fs::remove_file(f.path());
            }
        }
        Some(vault)
    }
}

/// How the lock of the file at `path` in the vault at `vault` (its real place) is called.
pub fn lock_name(vault: &str, path: &str) -> String {
    let name: String = format!("{vault}/{path}").replace('\\', "/").nfc().collect::<String>().to_lowercase();
    let hex: String = Sha256::digest(name.as_bytes()).iter().map(|b| format!("{b:02x}")).collect();
    format!("{}.lock", &hex[..32])
}

/// Where the lock files are on this computer: the same for every program of Forma.
pub fn turns_folder(local: Option<&str>, home: &Path) -> PathBuf {
    match local {
        Some(l) if !l.is_empty() => Path::new(l).join("Forma").join("locks"),
        _ => home.join(".cache").join("forma").join("locks"),
    }
}

/// Makes the file at `at` with `text` in it; an error when there is one already.
fn make(at: &Path, text: &str) -> std::io::Result<()> {
    fs::OpenOptions::new().write(true).create_new(true).open(at)?.write_all(text.as_bytes())
}

fn holder(lock: &Path) -> Holder {
    match fs::read(lock) {
        Ok(b) => Holder::Token(String::from_utf8_lossy(&b).into_owned()),
        Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => Holder::Nobody,
        Err(_) => Holder::Unreadable,
    }
}

/// Takes away the lock of a program that is gone (`token`: what it wrote). Of all that wait only one does: the one that
/// makes the .gone file for it; and it looks once more, so that it never takes away the lock of the next one.
fn clear(lock: &Path, token: &str) {
    let short: String = token.chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-')).take(40).collect();
    let mut gone = lock.as_os_str().to_owned();
    gone.push(format!(".{short}.gone"));
    let gone = PathBuf::from(gone);
    if make(&gone, "").is_err() {
        return;
    }
    if matches!(holder(lock), Holder::Token(t) if t == token) {
        let _ = fs::remove_file(lock);
    }
    let _ = fs::remove_file(&gone);
}

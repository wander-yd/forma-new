//! The turns at a file, on a real disk: each Turns here is another program (the same cases as src/obsidian/turns.test.ts).

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use forma_files::turns::{lock_name, turns_folder, Turns, GIVE_UP};

const STALE: Duration = Duration::from_millis(1000);

struct Place { _top: tempfile::TempDir, vault: PathBuf, locks: PathBuf }

fn place() -> Place {
    let top = tempfile::tempdir().unwrap();
    let vault = top.path().join("Vault");
    fs::create_dir(&vault).unwrap();
    fs::write(vault.join("n.txt"), "0").unwrap();
    Place { vault, locks: top.path().join("locks"), _top: top }
}

impl Place {
    fn program(&self) -> Turns { Turns::with_times(&self.vault, &self.locks, STALE, GIVE_UP) }
    fn count(&self, t: &Turns) {
        let token = t.take("n.txt");
        let at = self.vault.join("n.txt");
        let n: u32 = fs::read_to_string(&at).unwrap().parse().unwrap();
        thread::sleep(Duration::from_millis(1));
        fs::write(&at, (n + 1).to_string()).unwrap();
        if let Some(token) = token { t.leave("n.txt", &token); }
    }
    fn n(&self) -> String { fs::read_to_string(self.vault.join("n.txt")).unwrap() }
    fn lock(&self) -> PathBuf {
        let _ = fs::create_dir_all(&self.locks);
        self.locks.join(lock_name(&forma_files::plain(&fs::canonicalize(&self.vault).unwrap()), "n.txt"))
    }
    fn names(&self, at: &Path) -> Vec<String> { fs::read_dir(at).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect() }
}

#[test]
fn everyone_counts() {
    let p = place();
    thread::scope(|s| { for _ in 0..6 { s.spawn(|| { let t = p.program(); for _ in 0..25 { p.count(&t); } }); } });
    assert_eq!(p.n(), "150", "nobody wrote over what another had just written");
    assert!(p.names(&p.locks).is_empty(), "no lock is left");
    assert_eq!(p.names(&p.vault), ["n.txt"], "and nothing is ever put in the vault");
}

#[test]
fn the_same_file_in_other_letters_waits_and_another_does_not() {
    let p = place();
    let (a, b) = (p.program(), p.program());
    let held = a.take("Sub/A.forma").unwrap();
    let other = b.take("Sub/B.forma").unwrap();
    b.leave("Sub/B.forma", &other);
    let (tell, told) = mpsc::channel();
    thread::scope(|s| {
        s.spawn(|| { let t = b.take("sub/a.forma").unwrap(); tell.send(()).unwrap(); b.leave("sub/a.forma", &t); });
        assert!(told.recv_timeout(Duration::from_millis(200)).is_err(), "it waits");
        a.leave("Sub/A.forma", &held);
        told.recv_timeout(Duration::from_secs(2)).expect("and then has its turn");
    });
}

#[test]
fn a_program_that_is_gone_is_waited_for_once() {
    let p = place();
    fs::write(p.lock(), "a program that is gone").unwrap();
    let begun = Instant::now();
    thread::scope(|s| { for _ in 0..5 { s.spawn(|| { let t = p.program(); for _ in 0..4 { p.count(&t); } }); } });
    let took = begun.elapsed();
    assert_eq!(p.n(), "20");
    assert!(took > STALE - Duration::from_millis(100) && took < STALE + Duration::from_secs(4), "{took:?}");
    assert!(p.names(&p.locks).is_empty());
}

#[test]
fn what_was_left_long_ago_goes_at_the_start() {
    let p = place();
    fs::write(p.lock(), "long ago").unwrap();
    fs::File::options().write(true).open(p.lock()).unwrap().set_modified(std::time::SystemTime::UNIX_EPOCH + Duration::from_secs(1)).unwrap();
    let begun = Instant::now();
    p.count(&p.program());
    assert!(begun.elapsed() < STALE);
}

#[test]
fn the_folder_of_locks_can_go_away() {
    let p = place();
    let t = p.program();
    p.count(&t);
    fs::remove_dir_all(&p.locks).unwrap();
    let token = t.take("n.txt").expect("it is made again");
    t.leave("n.txt", &token);
    fs::remove_dir_all(&p.locks).unwrap();
    fs::write(&p.locks, "a file in its place").unwrap();
    let begun = Instant::now();
    for _ in 0..5 { p.count(&t); }
    assert!(begun.elapsed() < Duration::from_millis(2500), "nobody waits long, and not each time");
    assert_eq!(p.n(), "6");
}

#[test]
fn a_lock_that_is_never_given_back_stops_only_its_file() {
    let p = place();
    fs::write(p.lock(), "theirs").unwrap();
    let t = Turns::with_times(&p.vault, &p.locks, Duration::from_secs(60), Duration::from_millis(300));
    let begun = Instant::now();
    for _ in 0..4 { assert!(t.take("n.txt").is_none()); }
    assert!(begun.elapsed() < Duration::from_millis(1000), "waited for once");
    assert!(t.take("m.txt").is_some());
    t.leave("n.txt", "not theirs");
    assert_eq!(fs::read_to_string(p.lock()).unwrap(), "theirs", "nobody takes away what is not theirs");
}

#[test]
fn names_and_places() {
    // The same as the plugin's: worked out with Node from the rule in file-sync.md section 12 (smoke/winapp-turns.mjs compares more).
    assert_eq!(lock_name(r"C:\Vaults\Mine", "Trips/Plan.forma"), lock_name("c:/vaults/mine", "trips/plan.FORMA"));
    assert_eq!(lock_name("/v", "Cafe\u{301}.md"), lock_name("/v", "caf\u{e9}.md"));
    assert_eq!(turns_folder(Some("/l"), Path::new("/h")), Path::new("/l/Forma/locks"));
    assert_eq!(turns_folder(None, Path::new("/h")), Path::new("/h/.cache/forma/locks"));
    assert_eq!(forma_files::plain(Path::new(r"\\?\C:\A")), r"C:\A");
    assert_eq!(forma_files::plain(Path::new(r"\\?\UNC\pc\share\A")), r"\\pc\share\A");
}

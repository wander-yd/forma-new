//! The one folder the app has open: what the page can reach in it and what it cannot, and writes that are whole.

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

use forma_files::folder::{Folder, Look};

struct Place { top: tempfile::TempDir, root: PathBuf, folder: Folder }

fn place() -> Place {
    let top = tempfile::tempdir().unwrap();
    let root = top.path().join("Notes");
    fs::create_dir(&root).unwrap();
    fs::write(top.path().join("secret.txt"), "outside").unwrap();
    let folder = Folder::open(&root).unwrap();
    Place { top, root, folder }
}

fn names(p: &Place, at: &str) -> Vec<String> {
    let mut n: Vec<_> = p.folder.entries(at).unwrap().into_iter().map(|e| e.name).collect();
    n.sort();
    n
}

#[test]
fn writes_and_reads() {
    let p = place();
    let s = p.folder.write("旅行/计划 é.forma", b"one").unwrap();
    assert_eq!(s.size, 3);
    assert_eq!(p.folder.stat("旅行/计划 é.forma").unwrap(), Some(s));
    assert_eq!(p.folder.read("旅行/计划 é.forma").unwrap(), b"one");
    p.folder.write("旅行/计划 é.forma", b"").unwrap();
    assert_eq!(p.folder.read("旅行/计划 é.forma").unwrap(), b"", "a shorter text leaves nothing of the longer one");
    assert_eq!(names(&p, "旅行"), ["计划 é.forma"], "and no other file");
    assert_eq!(fs::read_dir(p.root.join("旅行")).unwrap().count(), 1, "hidden ones neither");
    assert_eq!(p.folder.stat("no.md").unwrap(), None);
    assert_eq!(p.folder.stat("旅行").unwrap(), None, "a folder is no file");
    assert!(p.folder.exists("旅行").unwrap() && !p.folder.exists("no.md").unwrap() && !p.folder.exists("旅行/计划 é.forma/x").unwrap());
    assert!(p.folder.read("no.md").is_err());
    assert_eq!(p.folder.entries("no").unwrap(), []);
    p.folder.mkdir("a/b").unwrap();
    assert_eq!(names(&p, ""), ["a", "旅行"]);
}

#[test]
fn nothing_outside_the_folder() {
    let p = place();
    for path in ["../secret.txt", "a/../../secret.txt", "/etc/passwd", "", ".", "..", "a//b", "a/", r"..\secret.txt", r"C:\Windows\win.ini", "C:/Windows/win.ini", "a.md:hidden", "a\0b"] {
        assert!(p.folder.read(path).is_err(), "read {path:?}");
        assert!(p.folder.write(path, b"x").is_err(), "write {path:?}");
        assert!(p.folder.trash(path).is_err(), "trash {path:?}");
        assert!(p.folder.mkdir(path).is_err(), "mkdir {path:?}");
        assert_eq!(p.folder.stat(path).unwrap_or(None), None, "stat {path:?}");
        assert!(p.folder.entries(path).is_err() || path.is_empty(), "entries {path:?}");
    }
    assert_eq!(fs::read_to_string(p.top.path().join("secret.txt")).unwrap(), "outside");
}

#[test]
fn nothing_written_for_other_programs() {
    let p = place();
    fs::create_dir(p.root.join(".obsidian")).unwrap();
    fs::write(p.root.join(".obsidian/app.json"), "{}").unwrap();
    assert_eq!(p.folder.read(".obsidian/app.json").unwrap(), b"{}", "Obsidian's settings can be read");
    for path in [".obsidian/app.json", ".obsidian/plugins/x/main.js", ".stignore", "a/.git/config", "CON", "nul.md", "com1.forma", "a.", "b ", "what?.md"] {
        assert!(p.folder.write(path, b"x").is_err(), "write {path:?}");
        assert!(p.folder.mkdir(path).is_err(), "mkdir {path:?}");
        assert!(p.folder.trash(path).is_err(), "trash {path:?}");
    }
    assert_eq!(names(&p, ""), Vec::<String>::new());
    p.folder.write("Console.md", b"x").unwrap();
}

#[cfg(unix)]
#[test]
fn links_do_not_lead_out() {
    use std::os::unix::fs::symlink;
    let p = place();
    symlink(p.top.path(), p.root.join("up")).unwrap();
    symlink(p.top.path().join("secret.txt"), p.root.join("s.txt")).unwrap();
    symlink(p.top.path().join("new.txt"), p.root.join("nowhere.txt")).unwrap();
    assert!(p.folder.read("up/secret.txt").is_err() && p.folder.read("s.txt").is_err());
    assert!(p.folder.write("up/new.txt", b"x").is_err() && p.folder.write("s.txt", b"x").is_err() && p.folder.write("nowhere.txt", b"x").is_err());
    assert_eq!(names(&p, ""), Vec::<String>::new());
    // One that stays inside is followed, and stays a link when it is written.
    p.folder.write("a/real.md", b"1").unwrap();
    symlink(p.root.join("a/real.md"), p.root.join("l.md")).unwrap();
    p.folder.write("l.md", b"2").unwrap();
    assert_eq!(p.folder.read("a/real.md").unwrap(), b"2");
    assert!(fs::symlink_metadata(p.root.join("l.md")).unwrap().is_symlink());
}

#[test]
fn a_reader_never_sees_half_a_file() {
    let p = place();
    let (a, b) = (vec![b'a'; 700_000], vec![b'b'; 300_000]);
    p.folder.write("big.forma", &a).unwrap();
    let done = AtomicBool::new(false);
    thread::scope(|s| {
        s.spawn(|| { for i in 0..40 { p.folder.write("big.forma", if i % 2 == 0 { &b } else { &a }).unwrap(); } done.store(true, Ordering::SeqCst); });
        let mut reads = 0;
        while !done.load(Ordering::SeqCst) {
            // As Obsidian reads: straight from the disk. (On Windows the file can be away for a moment; never half there.)
            if let Ok(now) = fs::read(p.root.join("big.forma")) { assert!(now == a || now == b, "{} bytes", now.len()); reads += 1; }
        }
        assert!(reads > 0);
    });
    assert_eq!(fs::read_dir(&p.root).unwrap().count(), 1, "no unfinished write is left");
}

#[test]
fn a_write_that_fails_leaves_the_old_file() {
    let p = place();
    p.folder.write("a.forma", b"old").unwrap();
    let mut perms = fs::metadata(p.root.join("a.forma")).unwrap().permissions();
    perms.set_readonly(true);
    fs::set_permissions(p.root.join("a.forma"), perms).unwrap();
    assert!(p.folder.write("a.forma", b"new").is_err(), "a file that is read-only is not replaced");
    assert_eq!(p.folder.read("a.forma").unwrap(), b"old");
    fs::create_dir(p.root.join("dir.forma")).unwrap();
    assert!(p.folder.write("dir.forma", b"new").is_err());
    assert_eq!(fs::read_dir(&p.root).unwrap().count(), 2);
    #[allow(clippy::permissions_set_readonly_false)] // (so that the test's folder can be taken away on Windows)
    { let mut w = fs::metadata(p.root.join("a.forma")).unwrap().permissions(); w.set_readonly(false); fs::set_permissions(p.root.join("a.forma"), w).unwrap(); }
}

#[cfg(windows)]
#[test]
fn a_file_another_program_has_open_is_waited_for() {
    use std::os::windows::fs::OpenOptionsExt;
    let p = place();
    p.folder.write("a.forma", b"old").unwrap();
    let alone = || fs::OpenOptions::new().read(true).share_mode(0).open(p.root.join("a.forma")).unwrap();
    let held = alone();
    thread::scope(|s| {
        s.spawn(move || { thread::sleep(std::time::Duration::from_millis(300)); drop(held); });
        p.folder.write("a.forma", b"new").unwrap();
    });
    let _held = alone();
    assert!(p.folder.write("a.forma", b"newer").is_err(), "but not for ever");
    drop(_held);
    assert_eq!(p.folder.read("a.forma").unwrap(), b"new");
    assert_eq!(fs::read_dir(&p.root).unwrap().count(), 1);
}

#[test]
fn the_trash_keeps_everything() {
    let p = place();
    for text in ["1", "2", "3"] {
        p.folder.write("a/Plan.forma", text.as_bytes()).unwrap();
        p.folder.trash("a/Plan.forma").unwrap();
        assert!(!p.folder.exists("a/Plan.forma").unwrap());
    }
    p.folder.trash("a/Plan.forma").unwrap(); // (nothing there: nothing happens)
    let read = |n: &str| fs::read_to_string(p.root.join(".trash").join(n)).unwrap();
    assert_eq!([read("Plan.forma"), read("Plan 1.forma"), read("Plan 2.forma")], ["1", "2", "3"]);
}

#[test]
fn what_is_in_the_trash_comes_back() {
    let p = place();
    p.folder.write("a/b/Note.md", b"note").unwrap();
    p.folder.write("a/v1.2/x.md", b"x").unwrap();
    assert_eq!(p.folder.trash("a/v1.2").unwrap().as_deref(), Some(".trash/v1.2"));
    p.folder.write("a/v1.2/x.md", b"y").unwrap();
    assert_eq!(p.folder.trash("a/v1.2").unwrap().as_deref(), Some(".trash/v1.2 1"), "a folder has no extension");
    let kept = p.folder.trash("a").unwrap().unwrap();
    assert!(!p.folder.exists("a").unwrap());
    p.folder.put_back(&kept, "a").unwrap();
    p.folder.put_back(".trash/v1.2", "a/new/v1.2").unwrap();
    assert_eq!([p.folder.read("a/b/Note.md").unwrap(), p.folder.read("a/new/v1.2/x.md").unwrap()], [b"note".to_vec(), b"x".to_vec()]);
    let says = |r: Result<(), String>, what: &str| { let e = r.unwrap_err(); assert!(e.contains(what), "{e}"); };
    says(p.folder.put_back(".trash/v1.2 1", "a/b"), "already");
    says(p.folder.put_back(".trash/no", "no"), ".trash/no");
    for kept in ["a/b", ".trash/../a", ".trash/v1.2 1/x.md", ".obsidian/app.json", ".trash", ""] { says(p.folder.put_back(kept, "c"), "not in the trash"); }
    says(p.folder.put_back(".trash/v1.2 1", ".obsidian/plugins"), "not a path");
    for path in ["", ".", "../x", ".obsidian", "a/.x"] { assert!(p.folder.trash(path).is_err() && p.folder.recycle(path).is_err(), "{path}"); }
}

#[test]
fn a_copy_is_whole_and_over_nothing() {
    let p = place();
    p.folder.write("a/photo.png", &vec![7; 300_000]).unwrap();
    p.folder.copy("a/photo.png", "c/d/photo.png").unwrap();
    assert_eq!(p.folder.read("c/d/photo.png").unwrap(), vec![7; 300_000]);
    assert!(p.folder.copy("a/photo.png", "c/d/photo.png").unwrap_err().contains("already"));
    assert!(p.folder.copy("a", "b").unwrap_err().contains("not a file"));
    // A file from elsewhere: the same, and what is there keeps its bytes.
    assert_eq!(p.folder.write_new("c/new/in.png", b"in").unwrap().size, 2);
    assert!(p.folder.write_new("c/new/in.png", b"other").unwrap_err().contains("already"));
    assert_eq!(p.folder.read("c/new/in.png").unwrap(), b"in");
    assert!(p.folder.write_new(".obsidian/x.png", b"x").is_err() && p.folder.write_new("../x", b"x").is_err());
    assert!(p.folder.copy("a/no", "b").is_err() && p.folder.copy("a/photo.png", ".obsidian/x.png").is_err() && p.folder.copy("../x", "b").is_err());
    assert_eq!(fs::read_dir(p.root.join("c/d")).unwrap().count(), 1, "nothing unfinished is left");
}

#[test]
fn a_rename_never_takes_the_place_of_anything() {
    let p = place();
    p.folder.write("a/Plan.forma", b"plan").unwrap();
    p.folder.write("a/b/Note.md", b"note").unwrap();
    p.folder.write("c/Plan.forma", b"other").unwrap();
    let says = |r: Result<(), String>, what: &str| { let e = r.unwrap_err(); assert!(e.contains(what), "{e}"); };
    says(p.folder.rename("a/Plan.forma", "c/Plan.forma"), "already");
    says(p.folder.rename("a", "c"), "already");
    says(p.folder.rename("a", "a/b/a"), "into itself");
    says(p.folder.rename("a/no.md", "c/no.md"), "a/no.md");
    says(p.folder.rename("a/Plan.forma", "no/Plan.forma"), "a/Plan.forma");
    for to in ["", "../Plan.forma", ".obsidian/Plan.forma", "c/.Plan.forma", "c/Plan.", "c/a:b", "c/NUL.md"] { says(p.folder.rename("a/Plan.forma", to), "not a path"); }
    says(p.folder.rename(".obsidian/app.json", "app.json"), "not a path");
    assert_eq!([p.folder.read("a/Plan.forma").unwrap(), p.folder.read("c/Plan.forma").unwrap()], [b"plan".to_vec(), b"other".to_vec()]);
    p.folder.rename("a/Plan.forma", "c/Plan 1.forma").unwrap();
    assert_eq!(names(&p, "c"), ["Plan 1.forma", "Plan.forma"]);
    // A folder goes with all that is in it.
    p.folder.rename("a", "c/a").unwrap();
    assert_eq!(p.folder.read("c/a/b/Note.md").unwrap(), b"note");
    assert!(!p.folder.exists("a").unwrap());
}

#[test]
fn a_rename_may_change_only_the_case() {
    let p = place();
    p.folder.write("a/plan.forma", b"plan").unwrap();
    for (from, to) in [("a/plan.forma", "a/Plan.forma"), ("a", "A"), ("A/Plan.forma", "A/Plan.forma")] { p.folder.rename(from, to).unwrap(); }
    assert_eq!((names(&p, ""), names(&p, "A")), (vec!["A".to_string()], vec!["Plan.forma".to_string()]));
}

#[test]
fn only_an_empty_folder_is_taken_away() {
    let p = place();
    p.folder.write("a/b/Note.md", b"note").unwrap();
    p.folder.mkdir("a/c").unwrap();
    assert_eq!(["a", "a/b", "a/b/Note.md", "a/no", "a/c"].map(|f| p.folder.rmdir(f).unwrap()), [false, false, false, false, true]);
    assert_eq!(names(&p, "a"), ["b"]);
    assert!(p.folder.rmdir("").is_err());
}

#[cfg(unix)]
#[test]
fn a_link_is_not_moved_and_nothing_goes_out_over_one() {
    let p = place();
    p.folder.write("a/Plan.forma", b"plan").unwrap();
    let out = p.top.path().join("out");
    fs::create_dir(&out).unwrap();
    std::os::unix::fs::symlink(p.root.join("a/Plan.forma"), p.root.join("Link.forma")).unwrap();
    std::os::unix::fs::symlink(&out, p.root.join("out")).unwrap();
    for (from, to) in [("Link.forma", "b.forma"), ("a/Plan.forma", "out/Plan.forma"), ("a/Plan.forma", "Link.forma")] { assert!(p.folder.rename(from, to).is_err(), "{from} {to}"); }
    assert!(p.folder.exists("a/Plan.forma").unwrap());
}

#[test]
fn unfinished_writes_of_a_crash_go_and_nothing_else() {
    let p = place();
    let old = std::time::SystemTime::now() - std::time::Duration::from_secs(7200);
    let ours = format!(".forma-{}.tmp", uuid::Uuid::new_v4());
    let young = format!(".forma-{}.tmp", uuid::Uuid::new_v4());
    for n in [ours.as_str(), young.as_str(), ".forma-mine.tmp", ".hidden", "a.tmp"] {
        fs::write(p.root.join(n), "x").unwrap();
        if n != young { fs::File::options().write(true).open(p.root.join(n)).unwrap().set_modified(old).unwrap(); }
    }
    assert_eq!(names(&p, ""), ["a.tmp"]);
    assert!(!p.root.join(&ours).exists());
    for n in [young.as_str(), ".forma-mine.tmp", ".hidden"] { assert!(p.root.join(n).exists(), "{n}"); }
}

#[test]
fn a_folder_that_went_is_not_an_empty_one() {
    let p = place();
    p.folder.write("a/Plan.forma", b"x").unwrap();
    fs::rename(&p.root, p.top.path().join("unplugged")).unwrap();
    for at in ["", "a"] { assert!(p.folder.entries(at).is_err(), "entries {at:?}"); }
    for at in ["a/Plan.forma", "a/no.md"] { assert!(p.folder.stat(at).is_err(), "stat {at}"); }
    fs::rename(p.top.path().join("unplugged"), &p.root).unwrap();
    assert!(p.folder.stat("a/Plan.forma").unwrap().is_some());
}

#[cfg(unix)]
#[test]
fn a_link_that_leads_nowhere_or_out_is_no_file() {
    let p = place();
    std::os::unix::fs::symlink(p.top.path().join("gone.png"), p.root.join("a.png")).unwrap();
    std::os::unix::fs::symlink(p.top.path().join("secret.txt"), p.root.join("b.txt")).unwrap();
    for at in ["a.png", "b.txt"] {
        assert_eq!(p.folder.stat(at).unwrap(), None, "{at}");
        assert!(p.folder.read(at).is_err() && p.folder.write(at, b"x").is_err(), "{at}");
    }
}

#[test]
fn a_name_that_cannot_be_is_no_file() {
    assert_eq!(place().folder.stat("What next?").unwrap(), None);
}

#[test]
fn a_folder_too_big_to_look_through_is_told() {
    let p = place();
    for i in 0..2100 { fs::create_dir(p.root.join(format!("{i}"))).unwrap(); }
    assert_eq!(p.folder.look(), Look::Large);
    fs::create_dir(p.root.join("7/.stfolder")).unwrap();
    assert_eq!(p.folder.look(), Look::Synced);
}

#[test]
fn what_kind_of_folder() {
    let p = place();
    fs::create_dir_all(p.root.join("a/b")).unwrap();
    assert_eq!(p.folder.look(), Look::Plain);
    fs::create_dir(p.root.join("a/b/.obsidian")).unwrap();
    assert_eq!(p.folder.look(), Look::Vault, "a folder in it counts");
    fs::create_dir(p.root.join("a/.stfolder")).unwrap();
    assert_eq!(p.folder.look(), Look::Synced, "a folder in it counts");
    fs::remove_dir(p.root.join("a/.stfolder")).unwrap();
    fs::remove_dir(p.root.join("a/b/.obsidian")).unwrap();
    fs::create_dir(p.root.join(".obsidian")).unwrap();
    assert_eq!(p.folder.look(), Look::Vault);
    fs::create_dir(p.top.path().join(".stfolder")).unwrap();
    assert_eq!(p.folder.look(), Look::Synced, "a folder above it counts");
}

#[test]
fn what_changed_is_told_by_its_path() {
    let p = place();
    let root = p.folder.root().to_path_buf();
    assert_eq!(p.folder.inside(&root.join("a").join("b.md")).as_deref(), Some("a/b.md"));
    for n in [".obsidian/app.json", ".forma-x.tmp", "a/.git/x"] { assert_eq!(p.folder.inside(&root.join(n)), None); }
    assert_eq!(p.folder.inside(&root), None);
    assert_eq!(p.folder.inside(p.top.path()), None);
}

#[test]
fn walks_the_whole_folder() {
    let p = place();
    p.folder.write("b/c/d.forma", b"12").unwrap();
    p.folder.write("a.md", b"1").unwrap();
    fs::create_dir(p.root.join("empty")).unwrap();
    fs::create_dir(p.root.join(".obsidian")).unwrap();
    fs::write(p.root.join(".obsidian/app.json"), "{}").unwrap();
    fs::write(p.root.join("b/.hidden"), "x").unwrap();
    let paths = |hidden: bool| {
        let w = p.folder.walk(hidden).unwrap();
        assert!(!w.more);
        let mut n: Vec<_> = w.items.iter().map(|f| format!("{}{}", f.path, if f.dir { "/" } else { "" })).collect();
        n.sort();
        n
    };
    assert_eq!(paths(false), ["a.md", "b/", "b/c/", "b/c/d.forma", "empty/"]);
    assert_eq!(paths(true), [".obsidian/", ".obsidian/app.json", "a.md", "b/", "b/.hidden", "b/c/", "b/c/d.forma", "empty/"]);
    let d = p.folder.walk(false).unwrap().items.into_iter().find(|f| f.path == "b/c/d.forma").unwrap();
    assert_eq!((d.size, d.mtime > 0), (2, true));
}

#[cfg(unix)]
#[test]
fn walks_links_without_going_round() {
    use std::os::unix::fs::symlink;
    let p = place();
    p.folder.write("real/a.md", b"1").unwrap();
    symlink(&p.root, p.root.join("real/top")).unwrap();
    symlink(p.root.join("real"), p.root.join("also")).unwrap();
    symlink(p.top.path(), p.root.join("out")).unwrap();
    let w = p.folder.walk(false).unwrap();
    let mut n: Vec<_> = w.items.iter().map(|f| f.path.clone()).collect();
    n.sort();
    assert!(!w.more);
    assert!(n.contains(&"real/a.md".to_string()) && n.contains(&"also/a.md".to_string()), "{n:?}");
    assert!(n.len() < 12 && !n.iter().any(|p| p.starts_with("out")), "{n:?}");
}

#[test]
fn opens_only_documents() {
    let p = place();
    for name in ["a.md", "b.PDF", "c.jpg", "run.exe", "go.bat", "x.lnk", "s.ps1", "m.docm", "old.doc", "old.xls", "old.ppt", "plain", "a.md.exe"] {
        p.folder.write(name, b"x").unwrap();
    }
    for name in ["a.md", "b.PDF", "c.jpg"] {
        assert!(p.folder.openable(name).is_ok(), "{name}");
    }
    for name in ["run.exe", "go.bat", "x.lnk", "s.ps1", "m.docm", "old.doc", "old.xls", "old.ppt", "plain", "a.md.exe", "none.md", "../secret.txt", ""] {
        assert!(p.folder.openable(name).is_err(), "{name}");
    }
    assert!(p.folder.place("run.exe").is_ok(), "it can still be shown");
    assert!(p.folder.place("../secret.txt").is_err());
}

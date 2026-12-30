//! The recycle bin of Windows. A file goes there only when it can be found there again: the bin takes nothing from a network
//! drive or a stick, and nothing larger than it is, and Windows would then delete the file for good without a word. The
//! caller puts such a file in the folder .trash instead (as Obsidian and Chromium do it, with an object that hears of every
//! file before it goes).

use std::path::Path;

/// Whether what is at `path` went to the recycle bin. False: it is where it was, because the bin does not take it.
#[cfg(not(windows))]
pub fn recycle(_path: &Path) -> Result<bool, String> {
    Ok(false)
}

#[cfg(windows)]
pub fn recycle(path: &Path) -> Result<bool, String> {
    // (The object lives in a thread of its own, in the way it wants; a thread of the app may be set up in another.)
    let Some(path) = on_drive(path).filter(|p| fits(Path::new(p))) else { return Ok(false) };
    std::thread::spawn(move || object::recycle(&path)).join().map_err(|_| "The recycle bin did not answer".to_string())?
}

/// The path as the shell of Windows takes it, on a drive with a letter; None for any other place.
#[cfg_attr(not(windows), allow(dead_code))]
fn on_drive(path: &Path) -> Option<String> {
    path.to_str()?;
    let text = crate::plain(path);
    matches!(text.as_bytes(), [letter, b':', b'\\', ..] if letter.is_ascii_alphabetic()).then_some(text)
}

/// The shell of Windows knows no path of 260 letters or more, though the disk does.
#[cfg_attr(not(windows), allow(dead_code))]
const LONGEST: usize = 259;

/// Is every path in `path` short enough for the shell?
#[cfg_attr(not(windows), allow(dead_code))]
fn fits(path: &Path) -> bool {
    let short = |p: &Path| p.to_string_lossy().encode_utf16().count() <= LONGEST;
    // (Read by the long form, which has no such limit.)
    fn within(dir: &Path, room: usize) -> bool {
        std::fs::read_dir(dir).into_iter().flatten().flatten().all(|e| {
            let name = e.file_name().to_string_lossy().encode_utf16().count() + 1;
            name <= room && (!e.file_type().is_ok_and(|t| t.is_dir()) || within(&e.path(), room - name))
        })
    }
    let long = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    short(path) && within(&long, LONGEST - path.to_string_lossy().encode_utf16().count())
}

#[cfg(windows)]
mod object {
    use std::cell::Cell;
    use std::rc::Rc;

    use windows::core::{implement, Ref, Result, HRESULT, HSTRING, PCWSTR};
    use windows::Win32::Foundation::E_ABORT;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE};
    use windows::Win32::UI::Shell::{
        FileOperation, IFileOperation, IFileOperationProgressSink, IFileOperationProgressSink_Impl, IShellItem, SHCreateItemFromParsingName, FOFX_ADDUNDORECORD,
        FOFX_EARLYFAILURE, FOFX_RECYCLEONDELETE, FOF_ALLOWUNDO, FOF_NOERRORUI, FOF_NO_UI, FOF_SILENT, TSF_DELETE_RECYCLE_IF_POSSIBLE,
    };

    /// What was heard: the bin would not take it; it is in the bin now.
    #[derive(Default)]
    struct Heard { refused: Cell<bool>, kept: Cell<bool> }

    #[implement(IFileOperationProgressSink)]
    struct Only(Rc<Heard>);

    #[allow(non_snake_case)]
    impl IFileOperationProgressSink_Impl for Only_Impl {
        fn PreDeleteItem(&self, flags: u32, _: Ref<IShellItem>) -> Result<()> {
            if flags & TSF_DELETE_RECYCLE_IF_POSSIBLE.0 as u32 == 0 {
                self.0.refused.set(true);
                return Err(E_ABORT.into());
            }
            Ok(())
        }
        fn PostDeleteItem(&self, _: u32, _: Ref<IShellItem>, _: HRESULT, there: Ref<IShellItem>) -> Result<()> {
            if there.is_some() { self.0.kept.set(true); }
            Ok(())
        }
        fn StartOperations(&self) -> Result<()> { Ok(()) }
        fn FinishOperations(&self, _: HRESULT) -> Result<()> { Ok(()) }
        fn PreRenameItem(&self, _: u32, _: Ref<IShellItem>, _: &PCWSTR) -> Result<()> { Ok(()) }
        fn PostRenameItem(&self, _: u32, _: Ref<IShellItem>, _: &PCWSTR, _: HRESULT, _: Ref<IShellItem>) -> Result<()> { Ok(()) }
        fn PreMoveItem(&self, _: u32, _: Ref<IShellItem>, _: Ref<IShellItem>, _: &PCWSTR) -> Result<()> { Ok(()) }
        fn PostMoveItem(&self, _: u32, _: Ref<IShellItem>, _: Ref<IShellItem>, _: &PCWSTR, _: HRESULT, _: Ref<IShellItem>) -> Result<()> { Ok(()) }
        fn PreCopyItem(&self, _: u32, _: Ref<IShellItem>, _: Ref<IShellItem>, _: &PCWSTR) -> Result<()> { Ok(()) }
        fn PostCopyItem(&self, _: u32, _: Ref<IShellItem>, _: Ref<IShellItem>, _: &PCWSTR, _: HRESULT, _: Ref<IShellItem>) -> Result<()> { Ok(()) }
        fn PreNewItem(&self, _: u32, _: Ref<IShellItem>, _: &PCWSTR) -> Result<()> { Ok(()) }
        fn PostNewItem(&self, _: u32, _: Ref<IShellItem>, _: &PCWSTR, _: &PCWSTR, _: u32, _: HRESULT, _: Ref<IShellItem>) -> Result<()> { Ok(()) }
        fn UpdateProgress(&self, _: u32, _: u32) -> Result<()> { Ok(()) }
        fn ResetTimer(&self) -> Result<()> { Ok(()) }
        fn PauseTimer(&self) -> Result<()> { Ok(()) }
        fn ResumeTimer(&self) -> Result<()> { Ok(()) }
    }

    pub fn recycle(path: &str) -> std::result::Result<bool, String> {
        // SAFETY: this thread is only for this, the objects are gone before it is closed down, and every string outlives its call.
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE).ok().map_err(|e| e.message())?;
            let heard = Rc::new(Heard::default());
            let done = run(path, &heard);
            CoUninitialize();
            let there = std::path::Path::new(path).symlink_metadata().is_ok();
            match done {
                _ if heard.refused.get() && there => Ok(false),
                _ if heard.kept.get() && !there => Ok(true),
                Err(e) => Err(e.message()),
                Ok(()) if there => Err("another program has it open".into()),
                Ok(()) => Ok(true),
            }
        }
    }

    unsafe fn run(path: &str, heard: &Rc<Heard>) -> Result<()> {
        let go: IFileOperation = CoCreateInstance(&FileOperation, None, CLSCTX_ALL)?;
        go.SetOperationFlags(FOF_NO_UI | FOF_ALLOWUNDO | FOF_NOERRORUI | FOF_SILENT | FOFX_EARLYFAILURE | FOFX_ADDUNDORECORD | FOFX_RECYCLEONDELETE)?;
        let item: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(path), None)?;
        let only: IFileOperationProgressSink = Only(heard.clone()).into();
        go.DeleteItem(&item, &only)?;
        go.PerformOperations()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_drive_with_a_letter() {
        assert_eq!(on_drive(Path::new(r"\\?\C:\Notes\旅行.forma")).as_deref(), Some(r"C:\Notes\旅行.forma"));
        for other in [r"\\?\UNC\server\Notes", r"\\server\Notes", "Notes", ""] { assert_eq!(on_drive(Path::new(other)), None); }
    }

    #[test]
    fn a_path_that_is_too_long() {
        let dir = tempfile::tempdir().unwrap();
        let top = dir.path().canonicalize().unwrap().join("Long");
        let deep = top.join("a".repeat(120)).join("b".repeat(120));
        std::fs::create_dir_all(&deep).unwrap();
        assert_eq!(fits(&top), deep.to_string_lossy().encode_utf16().count() <= LONGEST);
        std::fs::write(deep.join("c".repeat(60)), "x").unwrap();
        assert!(!fits(&top));
        assert!(fits(dir.path().canonicalize().unwrap().parent().unwrap().join("nothing").as_path()));
        assert_eq!(recycle(&top), Ok(false));
        assert!(top.exists());
    }

    /// On Windows it is really in the bin (which is not looked into: the test leaves one small file there).
    #[test]
    fn a_file_goes_there() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("Forma test 旅行.txt");
        std::fs::write(&file, "x").unwrap();
        assert_eq!(recycle(&file.canonicalize().unwrap()), Ok(cfg!(windows)));
        assert_eq!(file.exists(), !cfg!(windows));
    }
}

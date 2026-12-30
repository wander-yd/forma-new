//! Files on the clipboard of Windows, as its own Copy puts them there: pasted into a folder, a mail or a chat they are files.

use std::path::Path;

/// Puts the files and folders at `paths` on the clipboard; the clipboard has them by their place, nothing is copied yet.
#[cfg(not(windows))]
pub fn put(_paths: &[impl AsRef<Path>]) -> Result<(), String> {
    Err("Files are put on the clipboard on Windows only".into())
}

#[cfg(windows)]
pub fn put(paths: &[impl AsRef<Path>]) -> Result<(), String> {
    use windows_sys::Win32::Foundation::{GlobalFree, HANDLE};
    use windows_sys::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData};
    use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
    /// CF_HDROP: a list of files.
    const FILES: u32 = 15;
    let list = listed(paths);
    let failed = || std::io::Error::last_os_error().to_string();
    // SAFETY: the memory is as large as what is written into it, and is the clipboard's from the moment that takes it.
    unsafe {
        let there = GlobalAlloc(GMEM_MOVEABLE, list.len());
        if there.is_null() { return Err(failed()) }
        let to = GlobalLock(there);
        if to.is_null() { let e = failed(); GlobalFree(there); return Err(e) }
        std::ptr::copy_nonoverlapping(list.as_ptr(), to.cast(), list.len());
        GlobalUnlock(there);
        // (Another program may have it open for a moment.)
        let mut open = false;
        for _ in 0..20 {
            open = OpenClipboard(std::ptr::null_mut()) != 0;
            if open { break }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        if !open { GlobalFree(there); return Err("another program is using the clipboard".into()) }
        let done = if EmptyClipboard() != 0 && !SetClipboardData(FILES, there as HANDLE).is_null() { Ok(()) } else { let e = failed(); GlobalFree(there); Err(e) };
        CloseClipboard();
        done
    }
}

/// The list as Windows has it (DROPFILES): where the names begin, a point and a mark that are not used, wide letters; then the
/// names, each ended by a zero, and one more at the end.
#[cfg_attr(not(windows), allow(dead_code))]
fn listed(paths: &[impl AsRef<Path>]) -> Vec<u8> {
    let head = [20u32, 0, 0, 0, 1].into_iter().flat_map(u32::to_le_bytes);
    let names = paths.iter().flat_map(|p| crate::plain(p.as_ref()).encode_utf16().chain([0]).collect::<Vec<u16>>()).chain([0]).flat_map(u16::to_le_bytes);
    head.chain(names).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn as_windows_lists_files() {
        let list = listed(&[r"\\?\C:\Notes\旅.md", r"C:\a"]);
        assert_eq!(list[..20], [20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]);
        let names: Vec<u16> = list[20..].chunks(2).map(|b| u16::from_le_bytes([b[0], b[1]])).collect();
        assert_eq!(String::from_utf16(&names).unwrap(), "C:\\Notes\\旅.md\0C:\\a\0\0");
    }
}

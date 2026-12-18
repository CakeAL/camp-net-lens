//! Atomic file replacement shared by the local stores.
//!
//! On Windows the destination, or a previous temporary file, can be held for
//! a moment by the indexer, antivirus or cloud sync: writing or renaming then
//! fails with `ERROR_ACCESS_DENIED` / `ERROR_SHARING_VIOLATION`. Each attempt
//! writes its own uniquely named temporary file and the rename is retried
//! briefly, so a transient lock cannot break a settings save.

use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    thread,
    time::Duration,
};

/// How many temporary files are tried when the system reports a transient
/// lock.
const ATTEMPTS: u32 = 8;
/// The longest pause between two attempts.
const MAX_BACKOFF: Duration = Duration::from_millis(40);

static NEXT_TEMP: AtomicU64 = AtomicU64::new(0);

/// Writes `bytes` to `path` by writing a private temporary file beside it and
/// renaming the file into place. The temporary file is removed when an
/// attempt fails. Missing parent directories are created.
pub(crate) fn write(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(parent) = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        fs::create_dir_all(parent)?;
    }
    for attempt in 0..ATTEMPTS {
        let tmp = temp_path(path);
        match try_write(&tmp, path, bytes) {
            Ok(()) => return Ok(()),
            Err(err)
                if attempt + 1 < ATTEMPTS
                    && (transient(&err) || err.kind() == io::ErrorKind::AlreadyExists) =>
            {
                let _ = fs::remove_file(&tmp);
                thread::sleep(Duration::from_millis(u64::from(attempt + 1) * 5).min(MAX_BACKOFF));
            }
            Err(err) => {
                let _ = fs::remove_file(&tmp);
                return Err(err);
            }
        }
    }
    unreachable!("the last attempt returns")
}

fn try_write(tmp: &Path, path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = OpenOptions::new().write(true).create_new(true).open(tmp)?;
    file.write_all(bytes)?;
    drop(file);
    fs::rename(tmp, path)
}

/// A temporary file name no other write of this process (or a stale file of
/// an earlier run) uses: `<name>.<pid>.<counter>.tmp` beside `path`.
fn temp_path(path: &Path) -> PathBuf {
    let mut name = path.file_name().map(ToOwned::to_owned).unwrap_or_default();
    name.push(format!(
        ".{}.{}.tmp",
        std::process::id(),
        NEXT_TEMP.fetch_add(1, Ordering::Relaxed)
    ));
    path.with_file_name(name)
}

/// Whether `err` is a lock Windows places on a file for a moment while
/// another process scans, indexes or syncs it.
fn transient(err: &io::Error) -> bool {
    if err.kind() == io::ErrorKind::Interrupted {
        return true;
    }
    #[cfg(target_os = "windows")]
    {
        // ERROR_ACCESS_DENIED, ERROR_SHARING_VIOLATION, ERROR_LOCK_VIOLATION.
        matches!(err.raw_os_error(), Some(5 | 32 | 33))
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "camp_net_sync_atomic_{name}_{}_{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn file_names(dir: &Path) -> Vec<std::ffi::OsString> {
        let mut names: Vec<_> = fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn replaces_the_target_and_leaves_no_temporary_files() {
        let dir = temp_dir("replace");
        let path = dir.join("settings.json");
        write(&path, b"first").unwrap();
        write(&path, b"second").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"second");
        assert_eq!(
            file_names(&dir),
            vec![std::ffi::OsString::from("settings.json")]
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn creates_missing_directories() {
        let dir = temp_dir("nested");
        let path = dir.join("a").join("b").join("ledger.json");
        write(&path, b"{}").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"{}");
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn removes_the_temporary_file_when_replacement_fails() {
        let dir = temp_dir("fail");
        // A directory at the destination cannot be replaced by a file.
        let path = dir.join("settings.json");
        fs::create_dir(&path).unwrap();
        assert!(write(&path, b"data").is_err());
        assert_eq!(
            file_names(&dir),
            vec![std::ffi::OsString::from("settings.json")]
        );
        let _ = fs::remove_dir_all(dir);
    }
}

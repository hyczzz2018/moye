use crate::files::{DocStore, Document, is_document};
use std::path::{Path, PathBuf};
use url::Url;

const UNSAFE: &str = "仅支持 HTTP(S)、本地文档和常见源码文件";
const UNAVAILABLE: &str = "无法打开链接，请检查系统默认浏览器或文件关联";

fn web_url(value: &str) -> Result<Url, String> {
    let url = Url::parse(value).map_err(|_| UNSAFE)?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.has_host()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(UNSAFE.into());
    }
    Ok(url)
}

// Restrict native launches to known data/source types, including after symlink resolution.
fn resolve(base: &str, relative: &str) -> Result<PathBuf, String> {
    if relative.is_empty()
        || relative.starts_with('/')
        || relative.contains([':', '\\'])
        || relative.chars().any(char::is_control)
    {
        return Err(UNSAFE.into());
    }
    let path = Path::new(base).parent().ok_or(UNSAFE)?.join(relative);
    let file = dunce::canonicalize(path).map_err(|_| "找不到链接文件，请检查路径或文件权限")?;
    if !file.is_file()
        || file.to_string_lossy().starts_with("\\\\")
        || file.extension() != Path::new(relative).extension()
    {
        return Err(UNSAFE.into());
    }
    if !is_document(relative) {
        let ext = file
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !matches!(
            ext.as_str(),
            "java"
                | "vue"
                | "rs"
                | "go"
                | "c"
                | "cpp"
                | "h"
                | "hpp"
                | "css"
                | "scss"
                | "tsx"
                | "jsx"
                | "json"
                | "kt"
                | "swift"
                | "toml"
                | "yaml"
                | "yml"
        ) {
            return Err(UNSAFE.into());
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = file.metadata().map_err(|_| UNSAFE)?.permissions().mode();
            if mode & 0o111 != 0 {
                return Err("无法打开具有执行权限的文件".into());
            }
        }
    }
    Ok(file)
}

pub fn follow(
    store: &mut DocStore,
    base: &str,
    target: &str,
    web: bool,
) -> Result<Option<Document>, String> {
    if web {
        launch(web_url(target)?.as_str())?;
    } else {
        if !store.opened(base) {
            return Err("请先保存当前文档，再打开相对路径".into());
        }
        let file = resolve(base, target)?;
        let path = file.to_str().ok_or(UNSAFE)?;
        if is_document(path) {
            return store.open(path).map(Some);
        }
        launch(path)?;
    }
    Ok(None)
}

#[cfg(target_os = "windows")]
fn launch(value: &str) -> Result<(), String> {
    use std::ptr::null;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    let target: Vec<u16> = value.encode_utf16().chain([0]).collect();
    // SAFETY: target is NUL-terminated and kept alive throughout the call.
    // Pass no parameters and never construct a command line.
    let status = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            windows_sys::w!("open"),
            target.as_ptr(),
            null(),
            null(),
            1,
        )
    };
    if status as isize > 32 {
        Ok(())
    } else {
        Err(UNAVAILABLE.into())
    }
}

#[cfg(target_os = "macos")]
fn launch(value: &str) -> Result<(), String> {
    if std::process::Command::new("/usr/bin/open")
        .arg(value)
        .status()
        .is_ok_and(|s| s.success())
    {
        Ok(())
    } else {
        Err(UNAVAILABLE.into())
    }
}

#[cfg(target_os = "linux")]
fn launch(value: &str) -> Result<(), String> {
    use gtk::gio::{AppInfo, AppLaunchContext};
    let uri = if Path::new(value).is_absolute() {
        Url::from_file_path(value).map_err(|_| UNSAFE)?.to_string()
    } else {
        value.to_owned()
    };
    AppInfo::launch_default_for_uri(&uri, None::<&AppLaunchContext>).map_err(|_| UNAVAILABLE.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    #[test]
    fn links_use_the_document_directory_and_reuse_tabs() {
        let dir = tempfile::tempdir().unwrap();
        let sub = dir.path().join("docs");
        fs::create_dir(&sub).unwrap();
        let base = sub.join("index.md");
        fs::write(&base, "home").unwrap();
        fs::write(dir.path().join("示例 文件.md"), "hello").unwrap();
        fs::write(dir.path().join("Test.vue"), "hello").unwrap();
        let mut store = DocStore::new(dir.path().to_owned());
        let link = "../示例 文件.md";
        assert!(follow(&mut store, base.to_str().unwrap(), link, false).is_err());
        let base = store.open(base.to_str().unwrap()).unwrap().path;
        let first = follow(&mut store, &base, link, false).unwrap().unwrap();
        assert_eq!(first.text, "hello");
        assert_eq!(store.open(&first.path).unwrap().path, first.path);
        assert!(resolve(&base, "../Test.vue").is_ok());
        assert!(resolve(&base, "../missing.md").is_err());
    }
    #[test]
    fn reject_protocols_and_executables() {
        assert!(web_url("https://example.org/文档").is_ok());
        for url in [
            "file:///a",
            "data:,a",
            "javascript:alert(1)",
            "https://a@b/",
            "//host",
        ] {
            assert!(web_url(url).is_err());
        }
        let dir = tempfile::tempdir().unwrap();
        let base = dir.path().join("a.md");
        for name in ["a.exe", "a.cmd", "a.js", "a.desktop", "a.lnk", "a.sh"] {
            fs::write(dir.path().join(name), "").unwrap();
            assert!(resolve(base.to_str().unwrap(), name).is_err());
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(dir.path().join("a.sh"), dir.path().join("fake.vue"))
                .unwrap();
            assert!(resolve(base.to_str().unwrap(), "fake.vue").is_err());
        }
    }
}

use serde::Serialize;
use std::{
    collections::{HashMap, hash_map::DefaultHasher},
    fs,
    hash::{Hash, Hasher},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;

const MAX_RECENT: usize = 12;
const CONFLICT: &str = "CONFLICT";

#[derive(Debug, Serialize)]
pub struct Document {
    pub path: String,
    pub text: String,
}

pub fn is_document(path: &str) -> bool {
    Path::new(path)
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| {
            matches!(
                ext.to_ascii_lowercase().as_str(),
                "md" | "markdown" | "mdown" | "mkd" | "txt"
            )
        })
}

/// Read an already authorized peer without opening a tab, recording history,
/// or acquiring permission to save it. Use the same BOM and newline rules as Open.
pub fn search_text(path: &str) -> Result<String, String> {
    let file = Path::new(path);
    if !is_document(path) || !file.symlink_metadata().is_ok_and(|meta| meta.is_file()) {
        return Err("文件不可用".into());
    }
    let bytes = fs::read(file).map_err(|err| err.to_string())?;
    Format::decode(&bytes).map(|(_, text)| text)
}

fn document_path(path: &str) -> Result<String, String> {
    if !is_document(path) {
        return Err("请使用 .md、.markdown、.mdown、.mkd 或 .txt 扩展名".into());
    }
    std::path::absolute(path)
        .map_err(|e| e.to_string())?
        .into_os_string()
        .into_string()
        .map_err(|_| "文件路径不是有效的 UTF-8".into())
}

#[derive(Clone, Copy)]
struct Format {
    bom: bool,
    eol: &'static str,
}

const PLAIN: Format = Format {
    bom: false,
    eol: "\n",
};

fn normalize(text: &str) -> Result<String, String> {
    if text.contains('\0') {
        return Err("无法作为 UTF-8 纯文本读取或保存二进制内容".into());
    }
    if text.contains('\r') {
        Ok(text.replace("\r\n", "\n").replace('\r', "\n"))
    } else {
        Ok(text.to_owned())
    }
}

impl Format {
    fn decode(data: &[u8]) -> Result<(Self, String), String> {
        let raw = std::str::from_utf8(data)
            .map_err(|_| "请先将文件转换为 UTF-8 纯文本后再打开".to_string())?;
        let bom = raw.starts_with('\u{feff}');
        let raw = raw.strip_prefix('\u{feff}').unwrap_or(raw);
        let eol = match raw.find(['\r', '\n']).map(|i| &raw[i..]) {
            Some(s) if s.starts_with("\r\n") => "\r\n",
            Some(s) if s.starts_with('\r') => "\r",
            _ => "\n",
        };
        Ok((Self { bom, eol }, normalize(raw)?))
    }

    fn encode(self, text: &str) -> Vec<u8> {
        let mut bytes = Vec::with_capacity(text.len() + 3);
        if self.bom {
            bytes.extend_from_slice(b"\xef\xbb\xbf");
        }
        if self.eol == "\n" {
            bytes.extend_from_slice(text.as_bytes());
        } else {
            bytes.extend_from_slice(text.replace('\n', self.eol).as_bytes());
        }
        bytes
    }
}

// The fingerprint is only compared within this session. It catches edits
// even when another editor preserved the file size and modification time.
#[derive(PartialEq)]
struct Version {
    target: PathBuf,
    fingerprint: Option<u64>,
}

fn fingerprint(data: &[u8]) -> u64 {
    let mut hasher = DefaultHasher::new();
    data.hash(&mut hasher);
    hasher.finish()
}

fn read_disk(path: &Path) -> Result<(Version, Vec<u8>), String> {
    let fail = |e| format!("无法读取文件：{e}");
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == ErrorKind::NotFound => {
            return Ok((
                Version {
                    target: path.to_owned(),
                    fingerprint: None,
                },
                vec![],
            ));
        }
        Err(e) => return Err(fail(e)),
        Ok(_) => {}
    }
    // Replace the resolved file, leaving the selected symbolic link intact.
    let target = fs::canonicalize(path).map_err(fail)?;
    if !fs::metadata(&target).map_err(fail)?.is_file() {
        return Err("请选择一个普通文本文件".into());
    }
    let data = fs::read(&target).map_err(fail)?;
    let version = Version {
        target,
        fingerprint: Some(fingerprint(&data)),
    };
    Ok((version, data))
}

fn write_atomic(path: &Path, data: &[u8], expected: &Version) -> Result<(), String> {
    let dir = expected.target.parent().ok_or("请选择一个文件")?;
    let fail = |e| format!("保存失败：{e}");
    let mut temp = NamedTempFile::new_in(dir).map_err(fail)?;
    temp.write_all(data).map_err(fail)?;
    if expected.fingerprint.is_some() {
        // A writable parent directory must not bypass file permissions.
        let old = fs::OpenOptions::new()
            .write(true)
            .open(&expected.target)
            .map_err(fail)?;
        let permissions = old.metadata().map_err(fail)?.permissions();
        temp.as_file().set_permissions(permissions).map_err(fail)?;
    }
    temp.as_file().sync_all().map_err(fail)?;
    // Even after confirmation, do not overwrite changes made during the save.
    if read_disk(path)?.0 != *expected {
        return Err(CONFLICT.into());
    }
    let result = if expected.fingerprint.is_some() {
        temp.persist(&expected.target)
    } else {
        temp.persist_noclobber(&expected.target)
    };
    result.map(|_| ()).map_err(|e| {
        if e.error.kind() == ErrorKind::AlreadyExists {
            CONFLICT.into()
        } else {
            fail(e.error)
        }
    })
}

struct OpenFile {
    version: Version,
    format: Format,
}

pub struct DocStore {
    history_path: PathBuf,
    history: Vec<String>,
    files: HashMap<String, OpenFile>,
}

impl DocStore {
    pub fn new(config_dir: PathBuf) -> Self {
        let history_path = config_dir.join("recent.json");
        let entries: Vec<String> = fs::read(&history_path)
            .ok()
            .and_then(|data| serde_json::from_slice(&data).ok())
            .unwrap_or_default();
        let mut history = Vec::new();
        for path in entries {
            if Path::new(&path).is_absolute() && is_document(&path) && !history.contains(&path) {
                history.push(path);
                if history.len() == MAX_RECENT {
                    break;
                }
            }
        }
        Self {
            history_path,
            history,
            files: HashMap::new(),
        }
    }

    pub fn recent(&self) -> Vec<String> {
        self.history.clone()
    }

    pub fn opened(&self, path: &str) -> bool {
        self.files.contains_key(path)
    }

    pub fn close(&mut self, path: &str) {
        self.files.remove(path);
    }

    fn persist_history(&self) -> std::io::Result<()> {
        let dir = self.history_path.parent().unwrap_or(Path::new("."));
        fs::create_dir_all(dir)?;
        let mut temp = NamedTempFile::new_in(dir)?;
        serde_json::to_writer(&mut temp, &self.history)?;
        temp.persist(&self.history_path)?;
        Ok(())
    }

    fn remember(&mut self, path: String, text: String) -> Document {
        if self.history.first() != Some(&path) {
            self.history.retain(|entry| entry != &path);
            self.history.insert(0, path.clone());
            self.history.truncate(MAX_RECENT);
            // A read-only profile must not prevent opening or saving documents.
            let _ = self.persist_history();
        }
        Document { path, text }
    }

    pub fn open(&mut self, path: &str) -> Result<Document, String> {
        let path = document_path(path)?;
        // Reopening a tab switches to the in-memory editor. Its original disk
        // version and format must survive external edits, even file deletion.
        if self.opened(&path) {
            let text = read_disk(Path::new(&path))
                .ok()
                .and_then(|(_, data)| Format::decode(&data).ok())
                .map(|(_, text)| text)
                .unwrap_or_default();
            return Ok(self.remember(path, text));
        }
        let (version, data) = read_disk(Path::new(&path))?;
        if version.fingerprint.is_none() {
            return Err("找不到文件，可能已被移动或删除".into());
        }
        let (format, text) = Format::decode(&data)?;
        // A symbolic link (or a second spelling on Windows) can name a file
        // already open in another tab. Keep one authorized path per target.
        if let Some((existing, _)) = self
            .files
            .iter()
            .find(|(_, f)| f.version.target == version.target)
        {
            return Ok(self.remember(existing.clone(), text));
        }
        self.files
            .insert(path.clone(), OpenFile { version, format });
        Ok(self.remember(path, text))
    }

    // The caller obtains target from the active document or a native dialog.
    pub fn save(
        &mut self,
        original: &str,
        target: &str,
        text: &str,
        force: bool,
    ) -> Result<Document, String> {
        let current = self.files.get(original);
        if !original.is_empty() && current.is_none() {
            return Err("文档已关闭或另存，请重新选择保存位置".into());
        }
        let format = current.map_or(PLAIN, |file| file.format);
        let path = document_path(target)?;
        let (mut version, _) = read_disk(Path::new(&path))?;
        if self.files.iter().any(|(other, file)| {
            other != original && (other == &path || file.version.target == version.target)
        }) {
            return Err("该文件已在其他标签页打开，请选择其他文件名".into());
        }
        if let Some(current) = current {
            let same_file = original == path || current.version.target == version.target;
            if same_file && !force && version != current.version {
                return Err(CONFLICT.into());
            }
        }
        let text = normalize(text)?;
        let data = format.encode(&text);
        write_atomic(Path::new(&path), &data, &version)?;
        if version.fingerprint.is_none() {
            if let Ok(target) = fs::canonicalize(&path) {
                version.target = target;
            }
        }
        version.fingerprint = Some(fingerprint(&data));
        // A failed or cancelled Save As must leave the old tab authorized.
        if original != path {
            self.close(original);
        }
        self.files
            .insert(path.clone(), OpenFile { version, format });
        Ok(self.remember(path, text))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    /// Search and open must agree on text offsets, including BOM and CRLF files.
    #[test]
    fn search_normalizes_peers_and_rejects_binary_data() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("文档.md");
        let name = path.to_str().unwrap();
        fs::write(&path, "\u{feff}一\r\n二").unwrap();
        assert_eq!(search_text(name).unwrap(), "一\n二");
        fs::write(&path, "one\0two").unwrap();
        assert!(search_text(name).is_err());
        fs::remove_file(&path).unwrap();
        assert!(search_text(name).is_err());
    }

    #[test]
    fn decodes_utf8_without_losing_format() {
        for raw in [
            "",
            "# 你好\n\n",
            "一\r二",
            "\u{feff}一\r\n二\r\n",
            "\u{feff}无换行",
        ] {
            let (format, text) = Format::decode(raw.as_bytes()).unwrap();
            assert_eq!(format.encode(&text), raw.as_bytes());
        }
        assert!(Format::decode(b"binary\0").is_err());
        assert!(Format::decode(&[0xff, 0xfe]).is_err());
    }

    #[test]
    fn save_as_preserves_format_and_changes_current_document() {
        let dir = tempdir().unwrap();
        let config = dir.path().join("config");
        let mut store = DocStore::new(config.clone());
        let source = dir.path().join("本地笔记.MD");
        let target = dir.path().join("副本.markdown");
        let raw = "\u{feff}一\r\n二";
        fs::write(&source, raw).unwrap();
        let doc = store.open(source.to_str().unwrap()).unwrap();
        assert_eq!(doc.text, "一\n二");
        let copy = store
            .save(&doc.path, target.to_str().unwrap(), "新行\n", false)
            .unwrap();
        assert_eq!(fs::read_to_string(&source).unwrap(), raw);
        assert_eq!(fs::read_to_string(&target).unwrap(), "\u{feff}新行\r\n");
        assert!(store.save(&doc.path, &doc.path, "旧文档", false).is_err());
        store
            .save(&copy.path, &copy.path, "再保存\n", false)
            .unwrap();
        assert_eq!(fs::read_to_string(target).unwrap(), "\u{feff}再保存\r\n");
        assert_eq!(DocStore::new(config).recent(), [copy.path, doc.path]);
    }

    #[test]
    fn external_edits_and_deletion_need_confirmation() {
        let dir = tempdir().unwrap();
        let mut store = DocStore::new(dir.path().join("config"));
        let path = dir.path().join("draft.md");
        let doc = store
            .save("", path.to_str().unwrap(), "before", false)
            .unwrap();
        fs::write(&path, "remote").unwrap();
        assert_eq!(
            store
                .save(&doc.path, &doc.path, "local", false)
                .unwrap_err(),
            CONFLICT
        );
        assert_eq!(fs::read_to_string(&path).unwrap(), "remote");
        store.save(&doc.path, &doc.path, "local", true).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "local");
        fs::remove_file(&path).unwrap();
        assert_eq!(
            store
                .save(&doc.path, &doc.path, "again", false)
                .unwrap_err(),
            CONFLICT
        );
        assert!(!path.exists());
        store.save(&doc.path, &doc.path, "again", true).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "again");
    }

    #[test]
    fn concurrent_changes_leave_no_temporary_files() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("test.md");
        fs::write(&path, "initial").unwrap();
        let (version, _) = read_disk(&path).unwrap();
        fs::write(&path, "outside").unwrap();
        assert_eq!(
            write_atomic(&path, b"local", &version).unwrap_err(),
            CONFLICT
        );
        assert_eq!(fs::read_to_string(&path).unwrap(), "outside");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn invalid_paths_and_content_do_not_replace_the_current_file() {
        let dir = tempdir().unwrap();
        let mut store = DocStore::new(dir.path().join("config"));
        let path = dir.path().join("draft.txt");
        let doc = store
            .save("", path.to_str().unwrap(), "safe", false)
            .unwrap();
        for bad in ["bad.png", "bad.md.exe", "missing.md"] {
            assert!(store.open(dir.path().join(bad).to_str().unwrap()).is_err());
        }
        assert!(store.save(&doc.path, &doc.path, "\0", true).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "safe");
        store.save(&doc.path, &doc.path, "ok", false).unwrap();
        assert_eq!(store.recent(), [doc.path]);
    }

    #[test]
    fn tabs_keep_independent_formats_and_reopening_does_not_accept_external_edits() {
        let dir = tempdir().unwrap();
        let mut store = DocStore::new(dir.path().join("config"));
        let one = dir.path().join("first.md");
        let two = dir.path().join("second.md");
        fs::write(&one, "\u{feff}a\r\n").unwrap();
        fs::write(&two, "b\n").unwrap();
        let first = store.open(one.to_str().unwrap()).unwrap().path;
        let second = store.open(two.to_str().unwrap()).unwrap().path;
        fs::write(&one, "outside\n").unwrap();
        assert_eq!(store.open(&first).unwrap().path, first);
        assert_eq!(
            store.save(&first, &first, "a1\n", false).unwrap_err(),
            CONFLICT
        );
        store.save(&second, &second, "b1\n", false).unwrap();
        store.save(&first, &first, "a1\n", true).unwrap();
        assert_eq!(fs::read_to_string(one).unwrap(), "\u{feff}a1\r\n");
        assert_eq!(fs::read_to_string(two).unwrap(), "b1\n");
        assert!(store.opened(&first) && store.opened(&second));
    }

    #[test]
    fn save_as_cannot_overwrite_a_tab_and_only_revokes_the_original_after_success() {
        let dir = tempdir().unwrap();
        let mut store = DocStore::new(dir.path().join("config"));
        let one = dir.path().join("first.md");
        let two = dir.path().join("second.md");
        let copy = dir.path().join("copy.md");
        let first = store
            .save("", one.to_str().unwrap(), "A", false)
            .unwrap()
            .path;
        let second = store
            .save("", two.to_str().unwrap(), "B", false)
            .unwrap()
            .path;
        for original in ["", &first] {
            assert!(store.save(original, &second, "replaced", true).is_err());
        }
        assert_eq!(fs::read_to_string(&two).unwrap(), "B");
        assert!(store.opened(&first));
        let new_path = store
            .save(&first, copy.to_str().unwrap(), "C", false)
            .unwrap()
            .path;
        assert!(!store.opened(&first));
        assert!(store.opened(&new_path) && store.opened(&second));
        assert!(store.save(&first, &first, "stale", true).is_err());
        assert_eq!(fs::read_to_string(one).unwrap(), "A");
        assert_eq!(fs::read_to_string(copy).unwrap(), "C");
    }

    #[test]
    fn closing_one_tab_revokes_access_until_it_is_opened_again() {
        let dir = tempdir().unwrap();
        let mut store = DocStore::new(dir.path().join("config"));
        let one = dir.path().join("first.md");
        let two = dir.path().join("second.md");
        let first = store
            .save("", one.to_str().unwrap(), "A", false)
            .unwrap()
            .path;
        let second = store
            .save("", two.to_str().unwrap(), "B", false)
            .unwrap()
            .path;
        store.close(&first);
        assert!(!store.opened(&first));
        assert!(store.save(&first, &first, "stale", true).is_err());
        store.save(&second, &second, "B2", false).unwrap();
        assert!(store.recent().contains(&first));
        fs::write(&one, "outside\r\n").unwrap();
        assert_eq!(store.open(&first).unwrap().text, "outside\n");
        store.save(&first, &first, "new\n", false).unwrap();
        assert_eq!(fs::read_to_string(one).unwrap(), "new\r\n");
    }

    #[cfg(unix)]
    #[test]
    fn save_through_symlink_leaves_link_intact() {
        let dir = tempdir().unwrap();
        let mut store = DocStore::new(dir.path().join("config"));
        let target = dir.path().join("draft.md");
        let link = dir.path().join("link.md");
        fs::write(&target, "before").unwrap();
        std::os::unix::fs::symlink(&target, &link).unwrap();
        let doc = store.open(link.to_str().unwrap()).unwrap();
        assert_eq!(store.open(target.to_str().unwrap()).unwrap().path, doc.path);
        assert!(
            store
                .save("", target.to_str().unwrap(), "overwrite", true)
                .is_err()
        );
        store.save(&doc.path, &doc.path, "after", false).unwrap();
        assert!(link.is_symlink());
        assert_eq!(fs::read_to_string(target).unwrap(), "after");
    }
}

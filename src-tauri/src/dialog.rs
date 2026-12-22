use std::path::{Path, PathBuf};
use tao::window::Window;

const TYPES: &[&str] = &["md", "markdown", "mdown", "mkd", "txt"];

fn suggested(path: &str) -> &str {
    Path::new(path)
        .file_name()
        .and_then(|f| f.to_str())
        .unwrap_or("未命名.md")
}

#[cfg(not(target_os = "linux"))]
pub fn choose(window: &Window, save: Option<&str>) -> Option<PathBuf> {
    let dialog = rfd::FileDialog::new()
        .set_parent(window)
        .add_filter("Markdown 和纯文本", TYPES);
    if let Some(path) = save {
        let mut dialog = dialog.set_title("保存文档").set_file_name(suggested(path));
        if let Some(parent) = Path::new(path).parent().filter(|p| p.is_dir()) {
            dialog = dialog.set_directory(parent);
        }
        dialog.save_file()
    } else {
        dialog.set_title("打开文档").pick_file()
    }
}

#[cfg(not(target_os = "linux"))]
pub fn confirm(window: &Window, message: &str) -> bool {
    use rfd::{MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
    MessageDialog::new()
        .set_parent(window)
        .set_title("确认保存")
        .set_description(message)
        .set_level(MessageLevel::Warning)
        .set_buttons(MessageButtons::YesNo)
        .show()
        == MessageDialogResult::Yes
}

// Keep all Linux dialogs on the same GTK main thread that runs the WebView.
#[cfg(target_os = "linux")]
pub fn choose(window: &Window, save: Option<&str>) -> Option<PathBuf> {
    use gtk::{FileChooserAction, FileChooserDialog, FileFilter, ResponseType, prelude::*};
    use tao::platform::unix::WindowExtUnix;
    let (title, mode, action) = if save.is_some() {
        ("保存文档", FileChooserAction::Save, "保存")
    } else {
        ("打开文档", FileChooserAction::Open, "打开")
    };
    let dialog = FileChooserDialog::with_buttons(
        Some(title),
        Some(window.gtk_window()),
        mode,
        &[
            ("取消", ResponseType::Cancel),
            (action, ResponseType::Accept),
        ],
    );
    dialog.set_modal(true);
    dialog.set_default_response(ResponseType::Accept);
    let filter = FileFilter::new();
    filter.set_name(Some("Markdown 和纯文本"));
    for ext in TYPES {
        filter.add_pattern(&format!("*.{ext}"));
        filter.add_pattern(&format!("*.{}", ext.to_uppercase()));
    }
    dialog.add_filter(filter);
    if let Some(path) = save {
        if let Some(parent) = Path::new(path).parent().filter(|p| p.is_dir()) {
            dialog.set_current_folder(parent);
        }
        dialog.set_current_name(suggested(path));
        dialog.set_do_overwrite_confirmation(true);
    }
    let result = if dialog.run() == ResponseType::Accept {
        dialog.filename()
    } else {
        None
    };
    dialog.close();
    result
}

#[cfg(target_os = "linux")]
pub fn confirm(window: &Window, message: &str) -> bool {
    use gtk::{ButtonsType, DialogFlags, MessageDialog, MessageType, ResponseType, prelude::*};
    use tao::platform::unix::WindowExtUnix;
    let dialog = MessageDialog::new(
        Some(window.gtk_window()),
        DialogFlags::MODAL,
        MessageType::Warning,
        ButtonsType::YesNo,
        message,
    );
    dialog.set_default_response(ResponseType::No);
    let ok = dialog.run() == ResponseType::Yes;
    dialog.close();
    ok
}

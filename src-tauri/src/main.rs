#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

mod dialog;
mod files;
mod links;
mod updates;

use files::{DocStore, is_document};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{borrow::Cow, path::PathBuf};
#[cfg(not(target_os = "linux"))]
use tao::window::Theme;
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    window::{Fullscreen, ResizeDirection, Window, WindowBuilder},
};
use wry::{NewWindowResponse, WebContext, WebViewBuilder, http::Response};

// Only one immutable page is served, without a localhost server or filesystem access.
const PAGE: &[u8] = include_bytes!("../../build/bin/Moye.html");
const URL: &str = "moye://localhost/";

#[derive(Deserialize, Debug)]
struct Request {
    id: u64,
    #[serde(flatten)]
    action: Action,
}

#[derive(Deserialize, Debug)]
#[serde(tag = "cmd", rename_all = "snake_case")]
enum Action {
    #[cfg(target_os = "macos")]
    #[serde(skip)]
    MenuCheckUpdates,
    #[cfg(target_os = "macos")]
    #[serde(skip)]
    MenuCloseWindow,
    #[cfg(target_os = "macos")]
    #[serde(skip)]
    RequestQuit,
    #[cfg(target_os = "macos")]
    Hide,
    CheckUpdates,
    #[serde(skip)]
    UpdateReply(Result<Option<updates::Update>, String>),
    Appearance {
        theme: Appearance,
    },
    Titlebar {
        visible: bool,
    },
    Drag,
    Resize {
        edge: String,
    },
    FollowLink {
        base: String,
        target: String,
        web: bool,
    },
    IsMaximized,
    Minimize,
    Maximize,
    Startup,
    NewWindow,
    Fullscreen,
    Zoom {
        value: f64,
    },
    Close {
        path: String,
    },
    SearchPeer {
        path: String,
    },
    #[serde(skip)]
    SearchReply(Result<String, String>),
    Siblings {
        path: String,
    },
    Recent,
    Open,
    OpenRecent {
        path: String,
    },
    Save {
        path: String,
        text: String,
        save_as: bool,
    },
    Title {
        title: String,
    },
    Dirty {
        dirty: bool,
    },
    Quit,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
enum Appearance {
    System,
    Light,
    Dark,
}

/// Keep the Mac traffic lights and window name in Mission Control while
/// extending the web view under the transparent titlebar.
#[cfg(target_os = "macos")]
fn set_titlebar(window: &Window, visible: bool) {
    use objc2_app_kit::{NSWindow, NSWindowTitleVisibility};
    use tao::platform::macos::WindowExtMacOS;
    // SAFETY: Tao owns this NSWindow for the lifetime of window. This IPC
    // handler runs on the AppKit main thread and never retains the pointer.
    let native = unsafe { &*window.ns_window().cast::<NSWindow>() };
    native.setTitleVisibility(if visible {
        NSWindowTitleVisibility::Visible
    } else {
        NSWindowTitleVisibility::Hidden
    });
    window.set_titlebar_transparent(!visible);
    window.set_fullsize_content_view(!visible);
}

/// On Windows and Linux the web header provides controls in undecorated mode.
#[cfg(not(target_os = "macos"))]
fn set_titlebar(window: &Window, visible: bool) {
    window.set_decorations(visible);
}

struct App {
    store: DocStore,
    startup: Option<String>,
    dirty: bool,
    blank: bool,
    siblings: Vec<String>,
}

fn path_string(path: PathBuf) -> Result<String, String> {
    path.into_os_string()
        .into_string()
        .map_err(|_| "无效的文档路径".to_owned())
}

impl App {
    fn handle(&mut self, action: Action, window: &Window) -> Result<Value, String> {
        match action {
            Action::Appearance { theme } => {
                // Without Tao's optional portal backend, set_theme(None) forces
                // GTK light. Reset the property to release the app override.
                #[cfg(target_os = "linux")]
                if let Some(settings) = gtk::Settings::default() {
                    use gtk::prelude::GtkSettingsExt;
                    match theme {
                        Appearance::System => {
                            settings.reset_property("gtk-application-prefer-dark-theme")
                        }
                        Appearance::Light => settings.set_gtk_application_prefer_dark_theme(false),
                        Appearance::Dark => settings.set_gtk_application_prefer_dark_theme(true),
                    }
                }
                #[cfg(not(target_os = "linux"))]
                window.set_theme(match theme {
                    Appearance::System => None,
                    Appearance::Light => Some(Theme::Light),
                    Appearance::Dark => Some(Theme::Dark),
                });
            }
            Action::Titlebar { visible } => {
                if window.is_decorated() != visible || cfg!(target_os = "macos") {
                    set_titlebar(window, visible);
                }
            }
            Action::FollowLink { base, target, web } => {
                return Ok(json!(links::follow(&mut self.store, &base, &target, web)?));
            }
            Action::IsMaximized => return Ok(json!(window.is_maximized())),
            Action::Minimize => window.set_minimized(true),
            Action::Maximize => window.set_maximized(!window.is_maximized()),
            Action::Drag => window.drag_window().map_err(|err| err.to_string())?,
            Action::Resize { edge } => {
                use ResizeDirection::*;
                let direction = match edge.as_str() {
                    "n" => North,
                    "s" => South,
                    "e" => East,
                    "w" => West,
                    "nw" => NorthWest,
                    "ne" => NorthEast,
                    "sw" => SouthWest,
                    "se" => SouthEast,
                    _ => return Err("无效的窗口边缘".into()),
                };
                if !window.is_maximized() && window.fullscreen().is_none() {
                    window
                        .drag_resize_window(direction)
                        .map_err(|err| err.to_string())?;
                }
            }
            Action::Startup => {
                if self.blank {
                    return Ok(json!({"path":"","text":""}));
                }
                if let Some(path) = self.startup.take() {
                    return Ok(json!(self.store.open(&path)?));
                }
            }
            Action::NewWindow => {
                let program = std::env::current_exe().map_err(|err| err.to_string())?;
                std::process::Command::new(program)
                    .arg("--blank")
                    .spawn()
                    .map_err(|err| format!("无法新建窗口：{err}"))?;
            }
            Action::Fullscreen => {
                let fullscreen = window.fullscreen().is_none();
                window.set_fullscreen(fullscreen.then_some(Fullscreen::Borderless(None)));
                return Ok(json!(fullscreen));
            }
            Action::Close { path } => self.store.close(&path),
            Action::Siblings { path } => {
                // Only list peer documents on explicit request, never traverse links or subdirectories.
                self.siblings.clear();
                if !self.store.opened(&path) {
                    return Ok(json!([]));
                }
                let dir = std::path::Path::new(&path)
                    .parent()
                    .ok_or("文档目录不可用")?;
                self.siblings = std::fs::read_dir(dir)
                    .map_err(|err| err.to_string())?
                    .filter_map(Result::ok)
                    .filter(|entry| {
                        entry.file_type().is_ok_and(|ft| ft.is_file())
                            && !entry.file_name().to_string_lossy().starts_with('.')
                    })
                    .filter_map(|entry| entry.path().into_os_string().into_string().ok())
                    .filter(|s| is_document(s))
                    .collect();
                self.siblings.sort();
                return Ok(json!(self.siblings));
            }
            Action::SearchReply(result) => return result.map(Value::String),
            Action::SearchPeer { .. } => return Err("仅可搜索当前文档同目录的文件".into()),
            Action::UpdateReply(result) => return result.map(|update| json!(update)),
            Action::CheckUpdates => return Err("正在检查更新，请稍后再试".into()),
            Action::Recent => return Ok(json!(self.store.recent())),
            Action::Open => {
                if let Some(path) = dialog::choose(window, None) {
                    return Ok(json!(self.store.open(&path_string(path)?)?));
                }
            }
            Action::OpenRecent { path } => {
                if !self.store.recent().contains(&path) && !self.siblings.contains(&path) {
                    return Err("请选择最近打开的文件".into());
                }
                return Ok(json!(self.store.open(&path)?));
            }
            Action::Save {
                path,
                text,
                save_as,
            } => {
                let target = if path.is_empty() || save_as {
                    let Some(mut file) = dialog::choose(window, Some(&path)) else {
                        return Ok(Value::Null);
                    };
                    if file.extension().is_none() {
                        file.set_extension("md");
                        if file.exists()
                            && !dialog::confirm(window, "添加 .md 扩展名后文件已存在。确定覆盖？")
                        {
                            return Ok(Value::Null);
                        }
                    }
                    path_string(file)?
                } else {
                    path.clone()
                };
                let saved = match self.store.save(&path, &target, &text, false) {
                    Err(reason) if reason == "CONFLICT" => {
                        if !dialog::confirm(
                            window,
                            "原文件已被其他程序修改、移动或删除。确定用当前内容覆盖或重建？取消后可另存为。",
                        ) {
                            return Ok(Value::Null);
                        }
                        self.store.save(&path, &target, &text, true)?
                    }
                    result => result?,
                };
                return Ok(json!(saved));
            }
            Action::Title { title } => window.set_title(&title.replace('\0', "")),
            Action::Dirty { dirty } => {
                self.dirty = dirty;
                #[cfg(target_os = "macos")]
                {
                    use tao::platform::macos::WindowExtMacOS;
                    window.set_is_document_edited(dirty);
                }
            }
            #[cfg(target_os = "macos")]
            Action::MenuCheckUpdates | Action::MenuCloseWindow | Action::RequestQuit => {
                unreachable!()
            }
            #[cfg(target_os = "macos")]
            Action::Hide => window.set_visible(false),
            Action::Quit | Action::Zoom { .. } => unreachable!(),
        }
        Ok(Value::Null)
    }
}

/// Dock and ⌘Q both call terminate:. Tao does not expose this request, so
/// defer to the editor's save prompts only when a document has edits.
#[cfg(target_os = "macos")]
fn install_quit_handler(proxy: tao::event_loop::EventLoopProxy<Request>) {
    use objc2::{
        MainThreadMarker, ffi,
        runtime::{AnyObject, Sel},
        sel,
    };
    use objc2_app_kit::{NSApplication, NSApplicationTerminateReply as Reply};
    use std::sync::OnceLock;

    static PROXY: OnceLock<tao::event_loop::EventLoopProxy<Request>> = OnceLock::new();
    extern "C-unwind" fn should_terminate(_: &AnyObject, _: Sel, app: &NSApplication) -> Reply {
        if !app.windows().iter().any(|window| window.isDocumentEdited()) {
            return Reply::TerminateNow;
        }
        let _ = PROXY.get().unwrap().send_event(Request {
            id: 0,
            action: Action::RequestQuit,
        });
        Reply::TerminateCancel
    }

    let app = NSApplication::sharedApplication(MainThreadMarker::new().unwrap());
    let delegate = app.delegate().unwrap();
    assert!(PROXY.set(proxy).is_ok());
    let object: &AnyObject = (*delegate).as_ref();
    // SAFETY: Add only the missing optional delegate method, never replace
    // Tao's methods. Q@:@ is NSUInteger (64-bit macOS), self, selector, app.
    let added = unsafe {
        ffi::class_addMethod(
            std::ptr::from_ref(object.class()).cast_mut(),
            sel!(applicationShouldTerminate:),
            std::mem::transmute(should_terminate as *const ()),
            c"Q@:@".as_ptr(),
        )
    };
    assert!(added.as_bool());
    app.setDelegate(Some(&delegate));
}

#[cfg(target_os = "macos")]
/// Leave ⌘W to the editor's close-document shortcut. The predefined
/// close-window item intercepts it before the WebView can handle the key.
fn native_menu(proxy: tao::event_loop::EventLoopProxy<Request>) -> muda::Menu {
    use muda::{Menu, MenuEvent, MenuItem, PredefinedMenuItem as Item, Submenu};
    let check = MenuItem::new("检查更新…", true, None);
    let check_id = check.id().clone();
    let close = MenuItem::new("关闭窗口", true, None);
    let close_id = close.id().clone();
    MenuEvent::set_event_handler(Some(move |event: MenuEvent| {
        let action = if event.id == check_id {
            Action::MenuCheckUpdates
        } else if event.id == close_id {
            Action::MenuCloseWindow
        } else {
            return;
        };
        let _ = proxy.send_event(Request { id: 0, action });
    }));
    let app = Submenu::with_items(
        "Moye",
        true,
        &[
            &check,
            &Item::separator(),
            &Item::hide_others(Some("隐藏其他应用")),
            &Item::separator(),
            &close,
            &Item::quit(Some("退出 Moye")),
        ],
    )
    .unwrap();
    let edit = Submenu::with_items(
        "编辑",
        true,
        &[
            &Item::undo(Some("撤销")),
            &Item::redo(Some("重做")),
            &Item::separator(),
            &Item::cut(Some("剪切")),
            &Item::copy(Some("复制")),
            &Item::paste(Some("粘贴")),
            &Item::select_all(Some("全选")),
        ],
    )
    .unwrap();
    let menu = Menu::with_items(&[&app, &edit]).unwrap();
    menu.init_for_nsapp();
    menu
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let config = dirs::config_dir()
        .ok_or("没有可用的用户配置目录")?
        .join("com.moye.editor");
    let profile = dirs::cache_dir()
        .unwrap_or_else(|| config.clone())
        .join("com.moye.editor")
        .join("webview");
    std::fs::create_dir_all(&profile)?;
    let mut app = App {
        store: DocStore::new(config),
        startup: std::env::args_os()
            .skip(1)
            .filter_map(|p| p.into_string().ok())
            .find(|s| !s.starts_with('-') && is_document(s)),
        dirty: false,
        blank: std::env::args_os().any(|arg| arg == "--blank"),
        siblings: vec![],
    };
    let event_loop = EventLoopBuilder::<Request>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let update_proxy = event_loop.create_proxy();
    let mut checking = false;
    // Read one peer at a time off the UI thread. Only native code can send a reply.
    let replies = event_loop.create_proxy();
    let (reader, queue) = std::sync::mpsc::channel::<(u64, String)>();
    std::thread::spawn(move || {
        for (id, path) in queue {
            let action = Action::SearchReply(files::search_text(&path));
            if replies.send_event(Request { id, action }).is_err() {
                break;
            }
        }
    });
    let builder = WindowBuilder::new()
        .with_title("墨页")
        .with_inner_size(LogicalSize::new(1200, 820))
        .with_min_inner_size(LogicalSize::new(760, 520));
    #[cfg(target_os = "windows")]
    let builder = {
        use tao::{platform::windows::IconExtWindows, window::Icon};
        builder.with_window_icon(Icon::from_resource(1, None).ok())
    };
    let window = builder.build(&event_loop)?;
    #[cfg(target_os = "macos")]
    install_quit_handler(event_loop.create_proxy());
    #[cfg(target_os = "macos")]
    let menu = native_menu(event_loop.create_proxy());
    let mut context = WebContext::new(Some(profile));
    let builder = WebViewBuilder::new_with_web_context(&mut context)
        .with_custom_protocol("moye".into(), |_, request| {
            if request.uri().path() == "/" {
                Response::builder()
                    .header("Content-Type", "text/html; charset=utf-8")
                    .body(Cow::Borrowed(PAGE))
                    .unwrap()
            } else {
                Response::builder()
                    .status(404)
                    .body(Cow::Owned(Vec::new()))
                    .unwrap()
            }
        })
        .with_navigation_handler(|url| {
            matches!(
                url.trim_end_matches('/'),
                "moye://localhost"
                    | "http://moye.localhost"
                    | "https://moye.localhost"
                    | "about:blank"
            )
        })
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_drag_drop_handler(|_| true)
        .with_ipc_handler(move |request| {
            if let Ok(message) = serde_json::from_str::<Request>(request.body()) {
                let _ = proxy.send_event(message);
            }
        })
        .with_url(URL);
    #[cfg(target_os = "windows")]
    let builder = {
        use wry::WebViewBuilderExtWindows;
        builder.with_browser_accelerator_keys(false)
    };
    #[cfg(not(target_os = "linux"))]
    let web = builder.build(&window)?;
    #[cfg(target_os = "linux")]
    let web = {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        builder.build_gtk(window.default_vbox().unwrap())?
    };

    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        // Own the profile and menu for the entire native event loop.
        let _ = &context;
        #[cfg(target_os = "macos")]
        let _ = &menu;
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if app.dirty {
                    let _ = web.evaluate_script("window.dispatchEvent(new Event('moye:close'))");
                } else {
                    #[cfg(target_os = "macos")]
                    window.set_visible(false);
                    #[cfg(not(target_os = "macos"))]
                    {
                        *flow = ControlFlow::Exit;
                    }
                }
            }
            #[cfg(target_os = "macos")]
            Event::Reopen {
                has_visible_windows: false,
                ..
            } => {
                window.set_minimized(false);
                window.set_visible(true);
                let _ = web.focus();
            }
            #[cfg(target_os = "macos")]
            Event::UserEvent(Request {
                action: Action::MenuCloseWindow,
                ..
            }) => {
                if window.is_visible() {
                    let _ = web.evaluate_script("window.dispatchEvent(new Event('moye:close'))");
                }
            }
            #[cfg(target_os = "macos")]
            Event::UserEvent(Request {
                action: Action::RequestQuit,
                ..
            }) => {
                if app.dirty {
                    window.set_minimized(false);
                    window.set_visible(true);
                    let _ = web.evaluate_script("window.dispatchEvent(new Event('moye:quit'))");
                } else {
                    *flow = ControlFlow::Exit;
                }
            }
            #[cfg(target_os = "macos")]
            Event::UserEvent(Request {
                action: Action::MenuCheckUpdates,
                ..
            }) => {
                window.set_visible(true);
                let _ =
                    web.evaluate_script("window.dispatchEvent(new Event('moye:check-updates'))");
            }
            Event::UserEvent(Request { id, action }) => {
                if matches!(action, Action::Quit) {
                    *flow = ControlFlow::Exit;
                    return;
                }
                if matches!(action, Action::CheckUpdates) && !checking {
                    checking = true;
                    let replies = update_proxy.clone();
                    std::thread::spawn(move || {
                        let action = Action::UpdateReply(updates::check());
                        let _ = replies.send_event(Request { id, action });
                    });
                    return;
                }
                if matches!(action, Action::UpdateReply(_)) {
                    checking = false;
                }
                if let Action::SearchPeer { path } = &action {
                    if app.siblings.binary_search(path).is_ok()
                        && reader.send((id, path.clone())).is_ok()
                    {
                        return;
                    }
                }
                let response = if let Action::Zoom { value } = action {
                    web.zoom(value.clamp(0.7, 2.0))
                        .map(|_| Value::Null)
                        .map_err(|err| err.to_string())
                } else {
                    #[cfg(target_os = "macos")]
                    let style_changed = matches!(action, Action::Titlebar { .. });
                    let result = app.handle(action, &window);
                    // Tao makes the parent view first responder after changing style.
                    #[cfg(target_os = "macos")]
                    if style_changed {
                        let _ = web.focus();
                    }
                    result
                };
                if id > 0 {
                    let (error, data) = match response {
                        Ok(data) => (Value::Null, data),
                        Err(error) => (Value::String(error), Value::Null),
                    };
                    let _ = web.evaluate_script(&format!("window.moyeReply({id},{error},{data})"));
                }
            }
            _ => {}
        }
    })
}

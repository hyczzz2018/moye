fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        println!("cargo:rerun-if-changed=../build/windows/icon.ico");
        winresource::WindowsResource::new()
            .set_icon("../build/windows/icon.ico")
            .set("FileDescription", "墨页 Markdown 编辑器")
            .set("ProductName", "Moye")
            .compile()
            .expect("cannot embed Windows icon");
    }
}

#!/usr/bin/env bash
# Run on Debian/Ubuntu after building the Rust binary against Ubuntu 22.04.
# Usage: bash scripts/package-linux.sh [release-directory]
set -euo pipefail
umask 022
export LC_ALL=C

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
release_dir="${1:-$root/release}"
version=0.2.0
binary="$release_dir/moye-linux-x64"
icon="$root/build/appicon.png"
output="$release_dir/Moye-$version-linux-amd64.deb"

[[ -f "$binary" ]] || { echo "Missing Linux release binary: $binary" >&2; exit 1; }
[[ -f "$icon" ]] || { echo "Missing application icon: $icon" >&2; exit 1; }
if ! readelf -h "$binary" | grep -Eq 'Machine:.*X86-64'; then
    echo "Expected an x86-64 ELF executable at $binary" >&2
    exit 1
fi

# Use the actual glibc requirement so apt does not install an incompatible build.
glibc="$(readelf --version-info "$binary" | sed -nE 's/.*Name: GLIBC_([0-9.]+).*/\1/p' | sort -V | tail -n 1)"
[[ -n "$glibc" ]] || { echo "Expected a glibc-linked executable" >&2; exit 1; }
if dpkg --compare-versions "$glibc" gt 2.35; then
    echo "Warning: GLIBC_$glibc exceeds Ubuntu 22.04's baseline. Build on Ubuntu 22.04 for compatibility." >&2
fi

# Stage under Linux /tmp to retain Unix permissions even from a WSL-mounted checkout.
work="$(mktemp -d /tmp/moye-deb.XXXXXXXX)"
trap 'rm -rf -- "$work"' EXIT
pkg="$work/pkg"
install -d -m 0755 "$pkg/DEBIAN" "$pkg/usr/share/applications"
install -Dm 0755 "$binary" "$pkg/usr/bin/moye"

if command -v gdk-pixbuf-thumbnailer >/dev/null; then
    for size in 48 128 256 512; do
        gdk-pixbuf-thumbnailer -s "$size" "$icon" "$work/icon-$size.png"
        install -Dm 0644 "$work/icon-$size.png" "$pkg/usr/share/icons/hicolor/${size}x${size}/apps/moye.png"
    done
else
    install -Dm 0644 "$icon" "$pkg/usr/share/pixmaps/moye.png"
fi

# Advertise single-file support without changing the user's default editor.
desktop="$pkg/usr/share/applications/moye.desktop"
cat > "$desktop" <<'DESKTOP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Moye
Name[zh_CN]=墨页
Name[zh_TW]=墨頁
GenericName=Markdown Editor
GenericName[zh_CN]=Markdown 编辑器
Comment=Write and edit local Markdown documents
Comment[zh_CN]=编写和编辑本地 Markdown 文档
Exec=/usr/bin/moye %f
TryExec=/usr/bin/moye
Icon=moye
Terminal=false
Categories=Utility;TextEditor;
MimeType=text/markdown;text/x-markdown;
Keywords=Markdown;Editor;Notes;
Keywords[zh_CN]=Markdown;编辑器;笔记;
DESKTOP
if command -v desktop-file-validate >/dev/null; then
    desktop-file-validate "$desktop"
fi

cat > "$pkg/DEBIAN/control" <<CONTROL
Package: moye
Version: $version
Section: editors
Priority: optional
Architecture: amd64
Maintainer: ${MOYE_DEB_MAINTAINER:-Moye <moye@localhost>}
Installed-Size: $(du -sk "$pkg/usr" | cut -f1)
Depends: libc6 (>= $glibc), libgcc-s1, libgtk-3-0 | libgtk-3-0t64, libglib2.0-0 | libglib2.0-0t64, libwebkit2gtk-4.1-0, libjavascriptcoregtk-4.1-0, libsoup-3.0-0, libx11-6, libdbus-1-3
Recommends: desktop-file-utils
Description: Moye - lightweight Markdown editor
 Edit local Markdown documents in a graphical editor or as plain source.
 Moye uses the system WebKitGTK runtime.
CONTROL

dpkg-deb --root-owner-group -Zxz --build "$pkg" "$work/moye.deb"
dpkg-deb --field "$work/moye.deb" Package Version Architecture Depends
install -m 0644 "$work/moye.deb" "$output"
printf 'Created %s\n' "$output"

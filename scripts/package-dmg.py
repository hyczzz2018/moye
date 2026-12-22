#!/usr/bin/env python3
"""Build a Finder drag-install DMG from our local universal PKG on Linux/WSL.

Requires bsdtar, hfsprogs, hfsplus and dmg (planetbeing/libdmg-hfsplus),
dmg2img, 7z, and Python packages Pillow and ds-store. Use a Linux TMPDIR.
"""

from pathlib import Path
import plistlib
import runpy
import shutil
import struct
import tempfile
import zlib

from ds_store import DSStore

mac = runpy.run_path(str(Path(__file__).with_name("package-macos.py")))
run, require = mac["run"], mac["require"]
PKG = mac["DEFAULT_OUTPUT"]
OUTPUT = PKG.with_suffix(".dmg")
BINARY = "Moye.app/Contents/MacOS/Moye"
ICONS = {"Moye.app": (140, 120), "Applications": (396, 120)}


def finder_layout(path):
    with DSStore.open(str(path), "w+") as store:
        store["."]["vSrn"] = ("long", 1)
        store["."]["icvl"] = ("type", b"icnv")
        store["."]["bwsp"] = {
            "WindowBounds": "{{300, 180}, {536, 280}}",
            "ShowToolbar": False, "ShowStatusBar": False, "ShowTabView": False,
            "ContainerShowSidebar": False, "ShowSidebar": False, "ShowPathbar": False,
            "PreviewPaneVisibility": False, "SidebarWidth": 0,
        }
        store["."]["icvp"] = {
            "viewOptionsVersion": 1, "backgroundType": 0, "arrangeBy": "none",
            "iconSize": 112.0, "textSize": 13.0, "labelOnBottom": True,
            "showIconPreview": True, "showItemInfo": False, "gridSpacing": 100.0,
            "gridOffsetX": 0.0, "gridOffsetY": 0.0, "scrollPositionX": 0.0,
            "scrollPositionY": 0.0,
        }
        for name, position in ICONS.items():
            store[name]["Iloc"] = position


def verify_image(work, image, volume, stage):
    data = image.read_bytes()
    trailer = data[-512:]
    require(trailer[:4] == b"koly", "Missing UDIF trailer")
    offset, length = struct.unpack_from(">QQ", trailer, 216)
    require(zlib.crc32(data[:offset]) == struct.unpack_from(">I", trailer, 88)[0],
            "Incorrect data fork checksum")
    blocks = plistlib.loads(data[offset:offset + length])["resource-fork"]["blkx"]
    checksums = b"".join(block["Data"][72:76] for block in blocks)
    require(zlib.crc32(checksums) == struct.unpack_from(">I", trailer, 360)[0],
            "Incorrect UDIF master checksum")
    index = next(i for i, block in enumerate(blocks) if "Apple_HFSX" in block["Name"])
    decoded = work / "decoded.hfsx"
    run("dmg2img", "-s", "-p", str(index), image, decoded)
    run("cmp", volume, decoded)
    run("fsck.hfsplus", "-fn", decoded)
    run("7z", "t", "-tdmg", image)
    listing = run("7z", "l", "-slt", image)
    for name, mode in [(BINARY, "-rwxr-xr-x"), ("Applications", "l")]:
        entry = listing.split("Path = Moye/" + name + "\n", 1)[1].split("\n\n", 1)[0]
        require("Mode = " + mode in entry, f"Bad HFS permissions for {name}")
    # 7z can extract the symlink as a text file, so inspect its data separately.
    run("7z", "x", "-y", f"-o{work / 'check'}", image)
    root = work / "check/Moye"
    link = root / "Applications"
    target = str(link.readlink()) if link.is_symlink() else link.read_text()
    require(target == "/Applications", "Wrong Applications link")
    run("diff", "-r", stage / "Moye.app", root / "Moye.app")
    run("cmp", stage / ".DS_Store", root / ".DS_Store")
    print("Verified UDIF checksums, HFSX, app contents, permissions and Applications link")


def main():
    with tempfile.TemporaryDirectory(prefix="moye-dmg-") as tmp:
        work = Path(tmp)
        stage = work / "stage"
        stage.mkdir()
        run("bsdtar", "-xf", PKG, "-C", work, "Moye.pkg/Payload")
        run("bsdtar", "-xf", work / "Moye.pkg/Payload", "-C", stage)
        contents = stage / "Moye.app/Contents"
        mac["verify_app"](contents)
        info = plistlib.loads((contents / "Info.plist").read_bytes())
        require(info["CFBundleVersion"] == mac["VERSION"], "Wrong PKG version")
        finder_layout(stage / ".DS_Store")
        volume = work / "Moye.hfsx"
        image = work / "Moye.dmg"
        size = sum(p.stat().st_size for p in stage.rglob("*"))
        run("truncate", "-s", f"{max(16, size // 2**20 + 9)}M", volume)
        # libdmg's partition map declares Apple_HFSX, so use case-sensitive HFS+.
        run("mkfs.hfsplus", "-s", "-M", "0755", "-U", "0", "-G", "0", "-v", "Moye", volume)
        run("hfsplus", volume, "addall", stage)
        run("hfsplus", volume, "chmod", "0755", "/" + BINARY)
        run("hfsplus", volume, "symlink", "/Applications", "/Applications")
        run("dmg", "build", volume, image)
        verify_image(work, image, volume, stage)
        shutil.copyfile(image, OUTPUT)
        print(f"Wrote {OUTPUT}")


if __name__ == "__main__":
    main()

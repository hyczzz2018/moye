#!/usr/bin/env python3
"""Build a universal macOS installer on Linux/WSL.

Usage: python3 scripts/package-macos.py path/to/x86_64/moye path/to/arm64/moye

Requires Pillow, bsdtar (libarchive-tools), mkbom and lsbom (bomutils 0.2),
and rcodesign (apple-codesign 0.29.0) on PATH. The app is ad-hoc signed.
Developer ID signing of the installer and notarization require Apple credentials.
"""

import argparse
import hashlib
from pathlib import Path
import plistlib
import shutil
import struct
import subprocess
import tempfile
from xml.etree import ElementTree

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
VERSION = "0.4.1"
APP_ID = "com.moye.editor"
PKG_ID = APP_ID + ".pkg"
DEFAULT_OUTPUT = ROOT / "release" / f"Moye-{VERSION}-universal.pkg"
ARCHS = {0x01000007: "x86_64", 0x0100000C: "arm64"}


def run(*args):
    return subprocess.check_output(args, text=True)


def require(valid, message):
    if not valid:
        raise ValueError(message)


def make_app(folder, x64, arm64):
    contents = folder / "Moye.app" / "Contents"
    binary = contents / "MacOS" / "Moye"
    binary.parent.mkdir(parents=True)
    resources = contents / "Resources"
    resources.mkdir()
    with Image.open(ROOT / "build/appicon-macos.png") as image:
        image.save(resources / "Moye.icns", format="ICNS")
    info = {
        "CFBundleDevelopmentRegion": "zh_CN",
        "CFBundleDisplayName": "墨页",
        "CFBundleName": "Moye",
        "CFBundleIdentifier": APP_ID,
        "CFBundlePackageType": "APPL",
        "CFBundleExecutable": "Moye",
        "CFBundleIconFile": "Moye.icns",
        "CFBundleInfoDictionaryVersion": "6.0",
        "CFBundleShortVersionString": VERSION,
        "CFBundleVersion": VERSION,
        "LSMinimumSystemVersion": "11.0",
        "LSApplicationCategoryType": "public.app-category.productivity",
        "NSHighResolutionCapable": True,
        "NSPrincipalClass": "NSApplication",
    }
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    run("rcodesign", "macho-universal-create", "-o", binary, x64, arm64)
    binary.chmod(0o755)
    run("rcodesign", "-C", "/dev/null", "sign", contents.parent)
    for path in [folder, *folder.rglob("*")]:
        path.chmod(0o755 if path.is_dir() or path == binary else 0o644)


def verify_slice(data, cpu, info, resources):
    # An ad-hoc signature has no CMS identity. Check its CodeDirectory page
    # hashes, Info.plist and resource seal directly, for each CPU slice.
    magic, arch, _, kind, count = struct.unpack_from("<5I", data)
    require((magic, arch, kind) == (0xFEEDFACF, cpu, 2), "Invalid Mach-O executable")
    signature = None
    minimum = None
    pos = 32
    for _ in range(count):
        cmd, size, a, b = struct.unpack_from("<4I", data, pos)
        if cmd == 0x1D:  # LC_CODE_SIGNATURE
            signature = data[a:a + b]
        elif cmd == 0x32:  # LC_BUILD_VERSION
            require(a == 1, "Expected macOS platform")
            minimum = b
        elif cmd == 0x24:  # LC_VERSION_MIN_MACOSX
            minimum = a
        pos += size
    require(minimum and minimum <= 0x0B0000, f"{ARCHS[cpu]} requires a newer macOS SDK target")
    require(signature is not None, "Missing Mach-O signature")
    magic, _, count = struct.unpack_from(">3I", signature)
    require(magic == 0xFADE0CC0, "Invalid Mach-O signature")
    slots = dict(struct.unpack_from(">2I", signature, 12 + i * 8) for i in range(count))
    directory = signature[slots[0]:]
    magic, _, _, flags, hashes, ident, special, pages, limit, width, digest, _, shift = \
        struct.unpack_from(">9I4B", directory)
    require(magic == 0xFADE0C02 and flags & 2, "Expected ad-hoc CodeDirectory")
    require((width, digest) == (32, 2) and special >= 3, "Expected SHA-256 and resource slots")
    require(directory[ident:].tobytes().split(b"\0", 1)[0] == APP_ID.encode(), "Bad code identifier")
    page = 1 << shift
    require(pages == (limit + page - 1) // page, "Incorrect page count")
    for slot, content in [(-1, info), (-3, resources)]:
        offset = hashes + slot * width
        require(directory[offset:offset + width] == hashlib.sha256(content).digest(), "Bad bundle seal")
    for index in range(pages):
        block = data[index * page:min(limit, (index + 1) * page)]
        offset = hashes + index * width
        require(directory[offset:offset + width] == hashlib.sha256(block).digest(), "Bad executable seal")
    print(f"Verified {ARCHS[cpu]} ad-hoc signature ({pages} pages)")


def verify_app(contents):
    binary = contents / "MacOS" / "Moye"
    require(binary.stat().st_mode & 0o111, "Missing executable permission")
    info = (contents / "Info.plist").read_bytes()
    resources = (contents / "_CodeSignature/CodeResources").read_bytes()
    icon = (contents / "Resources/Moye.icns").read_bytes()
    seal = plistlib.loads(resources)["files2"]["Resources/Moye.icns"]["hash2"]
    require(hashlib.sha256(icon).digest() == seal, "Bad icon seal")
    fat = memoryview(binary.read_bytes())
    require(struct.unpack_from(">II", fat) == (0xCAFEBABE, 2), "Expected universal Mach-O")
    seen = set()
    for index in range(2):
        cpu, _, offset, size, align = struct.unpack_from(">5I", fat, 8 + 20 * index)
        require(cpu in ARCHS and cpu not in seen, "Missing CPU architecture")
        require(offset % (1 << align) == 0 and offset + size <= len(fat), "Bad Mach-O offsets")
        verify_slice(fat[offset:offset + size], cpu, info, resources)
        seen.add(cpu)


def make_package(work, folder):
    flat = work / "flat"
    component = flat / "Moye.pkg"
    component.mkdir(parents=True)
    files = [folder, *folder.rglob("*")]
    kib = sum(path.stat().st_blocks for path in files) // 2
    run("mkbom", "-u", "0", "-g", "80", folder, component / "Bom")
    run("bsdtar", "--format", "odc", "--uid", "0", "--gid", "80", "-czf",
        component / "Payload", "-C", folder, ".")
    (component / "PackageInfo").write_text(f"""<?xml version="1.0" encoding="utf-8"?>
<pkg-info format-version="2" identifier="{PKG_ID}" version="{VERSION}"
          install-location="/Applications" auth="root" relocatable="false">
  <payload installKBytes="{kib}" numberOfFiles="{len(files)}"/>
  <bundle-version>
    <bundle id="{APP_ID}" path="./Moye.app" CFBundleIdentifier="{APP_ID}"
            CFBundleVersion="{VERSION}" CFBundleShortVersionString="{VERSION}"/>
  </bundle-version>
  <upgrade-bundle><bundle id="{APP_ID}"/></upgrade-bundle>
  <update-bundle/><atomic-update-bundle/><strict-identifier/><relocate/>
</pkg-info>
""", encoding="utf-8")
    (flat / "Distribution").write_text(f"""<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>墨页 Moye</title>
  <options customize="never" require-scripts="false" hostArchitectures="x86_64,arm64"/>
  <domains enable_anywhere="false" enable_currentUserHome="false" enable_localSystem="true"/>
  <volume-check script="true">
    <allowed-os-versions><os-version min="11.0"/></allowed-os-versions>
  </volume-check>
  <choices-outline><line choice="moye"/></choices-outline>
  <choice id="moye" title="Moye" visible="false"><pkg-ref id="{PKG_ID}"/></choice>
  <pkg-ref id="{PKG_ID}" version="{VERSION}" installKBytes="{kib}">#Moye.pkg</pkg-ref>
</installer-gui-script>
""", encoding="utf-8")
    archive = work / "installer.pkg"
    run("bsdtar", "--format", "xar", "--options", "xar:compression=none", "--uid", "0",
        "--gid", "0", "--uname", "root", "--gname", "wheel", "-cf", archive,
        "-C", flat, "Distribution", "Moye.pkg")
    return archive


def verify_package(work, archive):
    expanded = work / "expanded"
    expanded.mkdir()
    run("bsdtar", "-xf", archive, "-C", expanded)
    require("checksum_verifies: true" in run("rcodesign", "print-signature-info", archive),
            "XAR table of contents verification failed")
    ElementTree.parse(expanded / "Distribution")
    component = expanded / "Moye.pkg"
    metadata = ElementTree.parse(component / "PackageInfo").getroot()
    bom = set(filter(None, run("lsbom", "-s", component / "Bom").splitlines()))
    files = set(run("bsdtar", "-tf", component / "Payload").splitlines())
    require(bom == files and len(files) == int(metadata.find("payload").get("numberOfFiles")),
            "BOM and package payload do not match")
    run("bsdtar", "-xf", component / "Payload", "-C", expanded)
    verify_app(expanded / "Moye.app/Contents")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("x86_64", type=Path)
    parser.add_argument("arm64", type=Path)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="moye-macos-") as tmp:
        work = Path(tmp)
        make_app(work / "payload", args.x86_64.resolve(), args.arm64.resolve())
        archive = make_package(work, work / "payload")
        verify_package(work, archive)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(archive, args.output)
        print(f"Wrote {args.output} (unsigned installer, ad-hoc signed application)")


if __name__ == "__main__":
    main()

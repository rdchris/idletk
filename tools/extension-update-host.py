"""Set up the macOS Chrome host for installing IdleTK release ZIPs."""

import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import shlex
import struct
import subprocess
import sys
from tempfile import NamedTemporaryFile, TemporaryDirectory
from zipfile import BadZipFile, ZipFile


HOST = "com.rdchris.idletk_updater"
PACKAGE_NAME = "IdleTK-Browser-Meter.zip"
MANIFEST_ENTRY = "IdleTK-Browser-Meter/manifest.json"
INSTALLER = Path(__file__).with_name("install-extension.py")
MAX_ZIP_BYTES = 16 * 1024 * 1024
MAX_MESSAGE_BYTES = 4 * ((MAX_ZIP_BYTES + 2) // 3) + 1024


def install_from_message(folder):
    stream = sys.stdin.buffer
    header = stream.read(4)
    if len(header) != 4:
        raise ValueError("The update request is incomplete.")
    size = struct.unpack("=I", header)[0]
    if not 0 < size <= MAX_MESSAGE_BYTES:
        raise ValueError("The update request exceeds the package size limit.")
    body = stream.read(size)
    if len(body) != size:
        raise ValueError("The update request is incomplete.")
    request = json.loads(body)
    version = request["version"]
    content = base64.b64decode(request["zip"], validate=True)
    if len(content) > MAX_ZIP_BYTES:
        raise ValueError("The update ZIP exceeds the 16 MB size limit.")

    with TemporaryDirectory(prefix="idletk-update-") as directory:
        package = Path(directory) / PACKAGE_NAME
        package.write_bytes(content)
        with ZipFile(package) as archive:
            if sum(entry.file_size for entry in archive.infolist()) > 4 * MAX_ZIP_BYTES:
                raise ValueError("The unpacked update is too large.")
            manifest = json.loads(archive.read(MANIFEST_ENTRY))
            if manifest["version"] != version or manifest["manifest_version"] != 3:
                raise ValueError("The ZIP manifest does not match the version checked on GitLab.")
        result = subprocess.run(
            [sys.executable, "-I", INSTALLER, package, folder], capture_output=True, text=True,
        )
        if result.returncode:
            raise ValueError(result.stderr.strip() or "The update installer failed.")
    return {"version": version}


def serve(folder):
    try:
        response = install_from_message(folder)
    except (BadZipFile, KeyError, OSError, TypeError, ValueError) as error:
        response = {"error": str(error) or "The update helper received an invalid request."}
    data = json.dumps(response).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def write_file(path, data, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        temporary = Path(temp.name)
        try:
            temp.write(data)
            temp.close()
            temporary.chmod(mode)
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def setup(folder, extension_id, previous_release):
    manifest = json.loads((folder / "manifest.json").read_bytes())
    if manifest.get("name") != "Poet companion":
        raise ValueError("Choose the unpacked Poet companion folder loaded in Chrome.")
    if not extension_id:
        # Chrome uses the SHA-256 of the absolute path for unpacked extensions without a key.
        id_source = base64.b64decode(manifest["key"]) if "key" in manifest else bytes(folder)
        extension_id = hashlib.sha256(id_source).hexdigest()[:32].translate(
            str.maketrans("0123456789abcdef", "abcdefghijklmnop"),
        )
    if not re.fullmatch(r"[a-p]{32}", extension_id):
        raise ValueError("Supply the 32-letter extension ID from chrome://extensions.")
    if not (folder / ".idletk-installed-release.zip").is_file():
        if not previous_release:
            raise ValueError("Supply --previous-release with the published ZIP matching this installation.")
        subprocess.run(
            [sys.executable, "-I", INSTALLER, previous_release, folder, "--previous-release", previous_release],
            check=True,
        )
    app_support = Path.home() / "Library/Application Support"
    install_dir = app_support / "IdleTK Extension/native-updater"
    host_script = install_dir / Path(__file__).name
    launcher = install_dir / "run-updater"
    write_file(host_script, Path(__file__).read_bytes())
    write_file(install_dir / INSTALLER.name, INSTALLER.read_bytes())
    command = shlex.join([sys.executable, "-I", str(host_script), "--serve", str(folder)])
    write_file(launcher, f"#!/bin/sh\nexec {command}\n".encode(), mode=0o700)
    manifest_path = app_support / f"Google/Chrome/NativeMessagingHosts/{HOST}.json"
    host_manifest = {
        "name": HOST,
        "description": "Install IdleTK updates into the existing unpacked extension folder",
        "path": str(launcher),
        "type": "stdio",
        "allowed_origins": [f"chrome-extension://{extension_id}/"],
    }
    write_file(manifest_path, (json.dumps(host_manifest, indent=2) + "\n").encode())
    print(f"Registered Chrome's IdleTK update helper for {extension_id} in {folder}")


def main():
    if len(sys.argv) == 3 and sys.argv[1] == "--serve":
        serve(Path(sys.argv[2]))
        return
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="The existing unpacked folder loaded in Chrome.")
    parser.add_argument("--extension-id", help="Override the Chrome extension ID derived from the folder.")
    parser.add_argument("--previous-release", type=Path, help="Matching published ZIP for a folder without a baseline.")
    args = parser.parse_args()
    if sys.platform != "darwin":
        parser.error("The Chrome update helper setup is available on macOS.")
    try:
        setup(args.folder.resolve(strict=True), args.extension_id, args.previous_release)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()

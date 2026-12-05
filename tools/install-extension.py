"""Install a published Chrome extension ZIP into an existing unpacked folder."""

import argparse
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile


PACKAGE_ROOT = "IdleTK-Browser-Meter"
BASELINE = ".idletk-installed-release.zip"
MANIFEST = Path("manifest.json")


def lock_installation(lock):
    if sys.platform == "win32":
        import msvcrt

        lock.seek(0)
        msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
    else:
        import fcntl

        fcntl.flock(lock, fcntl.LOCK_EX)


def release_files(package):
    with ZipFile(package) as archive:
        files = {}
        for item in archive.infolist():
            entry = PurePosixPath(item.filename)
            if (
                len(entry.parts) < 2
                or entry.parts[0] != PACKAGE_ROOT
                or any(part.startswith(".") for part in entry.parts)
                or "\\" in item.filename
                or ":" in item.filename
                or item.is_dir()
            ):
                raise ValueError(f"Unexpected release entry: {item.filename}")
            name = Path(*entry.parts[1:])
            if name in files:
                raise ValueError(f"Duplicate release entry: {item.filename}")
            files[name] = archive.read(item)
        return files


def version(manifest):
    return json.loads(manifest)["version"]


def version_key(number):
    parts = tuple(map(int, number.split(".")))
    return parts + (0,) * (4 - len(parts))


def merge_file(name, local, previous, release, staging, resolutions):
    if resolutions is not None and (resolutions / name).is_file():
        return (resolutions / name).read_bytes()
    if all(content is not None for content in (local, previous, release)):
        inputs = [staging / label for label in ("local", "previous", "release")]
        for path, content in zip(inputs, (local, previous, release)):
            path.write_bytes(content)
        if sys.platform == "win32":
            git = shutil.which("git")
            if git is None:
                raise ValueError(f"Use Git for Windows or supply --resolutions to merge {name}.")
            command = [git, "merge-file", "-p"]
        else:
            command = ["diff3", "-m"]
        merge = subprocess.run([*command, *inputs], capture_output=True)
        if merge.returncode == 0:
            return merge.stdout
        if merge.stderr or (sys.platform != "win32" and merge.returncode > 1):
            raise ValueError(f"Could not merge {name}: {merge.stderr.decode(errors='replace').strip()}")
    raise ValueError(f"Resolve the local and published edits to {name} before installing.")


def stage_release(folder, staging, previous, release, resolutions):
    candidate = staging / PACKAGE_ROOT
    shutil.copytree(folder, candidate, symlinks=True)
    changed = []
    for name in sorted(previous.keys() | release.keys()):
        old, new = previous.get(name), release.get(name)
        if old == new:
            continue
        path = candidate / name
        if path.resolve() != path:
            raise ValueError(f"Unexpected symbolic link in the unpacked folder: {name}")
        local = path.read_bytes() if path.exists() else None
        if local == new:
            continue
        if local != old:
            new = merge_file(name, local, old, new, staging, resolutions)
        if new is None:
            path.unlink()
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(new)
        changed.append(name)
    return candidate, changed


def check_candidate(candidate, release_version):
    manifest = json.loads((candidate / MANIFEST).read_bytes())
    if manifest["version"] != release_version:
        raise ValueError("The merged manifest does not match the published version.")

    resources = list(manifest.get("icons", {}).values())
    action_icons = manifest.get("action", {}).get("default_icon", {})
    resources.extend([action_icons] if isinstance(action_icons, str) else action_icons.values())
    worker = manifest.get("background", {}).get("service_worker")
    if worker:
        resources.append(worker)
    for name in resources:
        if not (candidate / name).is_file():
            raise ValueError(f"The merged extension is missing a manifest resource: {name}")


def publish_release(folder, candidate, staging, changed):
    # Keep Chrome's selected directory, including its macOS file-access metadata.
    # Publish new resources first, then the manifest, then remove unused files.
    resources = [name for name in changed if name != MANIFEST and (candidate / name).is_file()]
    resources.sort(key=lambda name: (folder / name).exists())
    removed = [name for name in changed if not (candidate / name).exists()]
    ordered = resources + [MANIFEST] + removed + [Path(BASELINE)]
    backup = staging / "rollback"
    for name in ordered:
        path = folder / name
        if path.exists():
            saved = backup / name
            saved.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, saved)

    applied = []
    try:
        for name in ordered:
            path = folder / name
            replacement = candidate / name
            if replacement.is_file():
                path.parent.mkdir(parents=True, exist_ok=True)
                replacement.replace(path)
            else:
                path.unlink()
            applied.append(name)
    except (OSError, KeyboardInterrupt):
        for name in reversed(applied):
            path = folder / name
            saved = backup / name
            if saved.exists():
                saved.replace(path)
            else:
                path.unlink(missing_ok=True)
        raise


def install(package, folder, previous_package, resolutions):
    baseline = folder / BASELINE
    if baseline.is_file():
        previous_package = baseline
    if previous_package is None:
        raise ValueError("Supply --previous-release with the ZIP last installed in this folder.")
    previous = release_files(previous_package)
    release = release_files(package)
    current_version = version((folder / MANIFEST).read_bytes())
    release_version = version(release[MANIFEST])
    if current_version != version(previous[MANIFEST]):
        raise ValueError(f"The previous release ZIP must match installed version {current_version}.")
    if version_key(release_version) < version_key(current_version):
        raise ValueError(f"Refusing to replace {current_version} with older release {release_version}.")
    if baseline.is_file() and previous == release:
        check_candidate(folder, release_version)
        print(f"Poet companion {release_version} is already installed in {folder}")
        return

    backup = folder.with_name(f".{folder.name}-previous")
    if backup.exists() or backup.is_symlink():
        raise ValueError(f"An earlier installation left a backup at {backup}.")
    with TemporaryDirectory(prefix=".idletk-install-", dir=folder.parent) as directory:
        staging = Path(directory)
        candidate, changed = stage_release(folder, staging, previous, release, resolutions)
        check_candidate(candidate, release_version)
        candidate_baseline = candidate / BASELINE
        candidate_baseline.unlink(missing_ok=True)
        shutil.copyfile(package, candidate_baseline)
        publish_release(folder, candidate, staging, changed)

    print(f"Installed Poet companion {release_version} in {folder}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path, help="Verified published extension ZIP.")
    parser.add_argument("folder", type=Path, help="Existing unpacked folder listed in Chrome.")
    parser.add_argument("--previous-release", type=Path, help="Previous published ZIP for the first install.")
    parser.add_argument("--resolutions", type=Path, help="Resolved conflict files, relative to this directory.")
    args = parser.parse_args()
    try:
        folder = args.folder.resolve(strict=True)
        with (folder.parent / f".{folder.name}-install.lock").open("a+b") as lock:
            lock_installation(lock)
            install(args.package.resolve(strict=True), folder, args.previous_release, args.resolutions)
    except (BadZipFile, KeyError, OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()

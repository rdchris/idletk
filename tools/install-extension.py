"""Install a published Chrome extension ZIP into an existing unpacked folder."""

import argparse
import fcntl
import json
from pathlib import Path, PurePosixPath
import shutil
import subprocess
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile


PACKAGE_ROOT = "IdleTK-Browser-Meter"
BASELINE = ".idletk-installed-release.zip"
MANIFEST = Path("manifest.json")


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
        merge = subprocess.run(["diff3", "-m", *inputs], capture_output=True)
        if merge.returncode == 0:
            return merge.stdout
        if merge.returncode > 1:
            raise ValueError(f"Could not merge {name}: {merge.stderr.decode(errors='replace').strip()}")
    raise ValueError(f"Resolve the local and published edits to {name} before installing.")


def stage_release(folder, staging, previous, release, resolutions):
    candidate = staging / PACKAGE_ROOT
    shutil.copytree(folder, candidate, symlinks=True)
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
    return candidate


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
        print(f"Poet companion {release_version} is already installed in {folder}")
        return

    backup = folder.with_name(f".{folder.name}-previous")
    if backup.exists() or backup.is_symlink():
        raise ValueError(f"An earlier installation left a backup at {backup}.")
    with TemporaryDirectory(prefix=".idletk-install-", dir=folder.parent) as directory:
        staging = Path(directory)
        candidate = stage_release(folder, staging, previous, release, resolutions)
        if version((candidate / MANIFEST).read_bytes()) != release_version:
            raise ValueError("The merged manifest does not match the published version.")
        candidate_baseline = candidate / BASELINE
        candidate_baseline.unlink(missing_ok=True)
        shutil.copyfile(package, candidate_baseline)
        folder.rename(backup)
        try:
            candidate.rename(folder)
        except OSError:
            backup.rename(folder)
            raise
        shutil.rmtree(backup)

    print(f"Installed Poet companion {release_version} in {folder}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path, help="Verified published extension ZIP.")
    parser.add_argument("folder", type=Path, help="Existing unpacked folder listed in Chrome.")
    parser.add_argument("--previous-release", type=Path, help="Previous published ZIP for the first install.")
    parser.add_argument("--resolutions", type=Path, help="Resolved conflict files, relative to this directory.")
    args = parser.parse_args()
    try:
        folder = args.folder.absolute()
        with (folder.parent / f".{folder.name}-install.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            install(args.package.resolve(strict=True), folder.resolve(strict=True), args.previous_release, args.resolutions)
    except (BadZipFile, KeyError, OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()

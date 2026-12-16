"""Package the Chrome extension and verify the bundled files against the source."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "IdleTK-Browser-Meter"
PACKAGE = ROOT / "IdleTK-Browser-Meter.zip"
FIXED_TIMESTAMP = (1980, 1, 1, 0, 0, 0)


def extension_files():
    return {
        path.relative_to(ROOT).as_posix(): path.read_bytes()
        for path in sorted(EXTENSION.rglob("*"))
        if path.is_file()
        and not any(part.startswith(".") for part in path.relative_to(EXTENSION).parts)
    }


def check_package(path, files):
    with ZipFile(path) as package:
        if sorted(package.namelist()) != sorted(files):
            raise ValueError("The ZIP file list differs from the extension source.")
        for name, data in files.items():
            if package.read(name) != data:
                raise ValueError(f"The ZIP copy of {name} differs from the source.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify the current ZIP.")
    parser.add_argument("--beta", action="store_true", help="Package the local tester edition.")
    args = parser.parse_args()
    files = extension_files()
    package_path = PACKAGE
    if args.beta:
        from beta_package import local_beta
        files = local_beta(files)
        package_path = ROOT / "Poet-companion-beta.zip"
    version = json.loads(files[f"{EXTENSION.name}/manifest.json"])["version"]
    if args.check:
        check_package(package_path, files)
    else:
        with TemporaryDirectory(dir=ROOT) as directory:
            output = Path(directory) / package_path.name
            with ZipFile(output, "w") as package:
                for name, data in files.items():
                    entry = ZipInfo(name, date_time=FIXED_TIMESTAMP)
                    entry.create_system = 3
                    entry.external_attr = 0o100644 << 16
                    package.writestr(entry, data, compress_type=ZIP_DEFLATED)
            check_package(output, files)
            output.replace(package_path)
    print(f"Verified {package_path.name} v{version} ({len(files)} files)")


if __name__ == "__main__":
    main()

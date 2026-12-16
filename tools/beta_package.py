"""Build the invite-only, local-storage edition from the regular extension."""
import json
import re
from pathlib import Path

OVERRIDES = Path(__file__).with_name("beta")


def local_beta(files):
    prefix = "IdleTK-Browser-Meter/"
    output = {}
    for path, data in files.items():
        name = path.removeprefix(prefix)
        if name.startswith(("power-board", "shared-", "sonia-weapon-study")) or name in {
            "automatic-updates.js", "historical-targeting.js", "build-explorer.js",
            "simulator-check-view.js", "simulator-evidence.js", "tiers.js"
        }:
            continue
        if name in {"README.txt", "extension-updates.js"}:
            data = (OVERRIDES / name).read_bytes()
        if name == "manifest.json":
            manifest = json.loads(data)
            manifest["name"] = "Poet companion (Local beta)"
            manifest["permissions"].remove("alarms")
            del manifest["optional_permissions"], manifest["optional_host_permissions"]
            data = (json.dumps(manifest, indent=2) + "\n").encode()
        if name in {"archive.html", "meter.html"}:
            html = data.decode()
            if name == "archive.html":
                start = html.index('<section id="power-board"')
                end = html.index('<section id="xp-progress"', start)
                html = html[:start] + html[end:]
                start = html.index('<div class="backupCard" id="syncPanel"')
                end = html.index('</div></section></main>', start)
                html = html[:start] + html[end:]
                html = html.replace("syncPanel localBackupPanel", "localBackupPanel")
                html = html.replace("Backups &amp; Sync", "Local backup")
                html = html.replace("Refresh hunt records, manage local backups, or sync hunts privately.",
                                    "Refresh hunt records or manage local backups.")
                html = re.sub(r'<label>After Update .*?</label>', '', html)
                html = html.replace('<link rel="stylesheet" href="power-board.css">', '')
            for src in re.findall(r'<script src="([^"]+)"></script>', html):
                if src.startswith(("power-board", "shared-")) or src == "historical-targeting.js":
                    html = html.replace(f'<script src="{src}"></script>', '')
            data = html.encode()
        if name.endswith((".html", ".js", ".txt")) and any(
            marker in data for marker in (b"rdchris/", b"github_pat_", b"idletk-sonia-hunts")
        ):
            raise ValueError(f"Private repository reference in {name}")
        output[path] = data
    for page in ("meter.html", "archive.html"):
        for src in re.findall(r'<script src="([^"]+)"', output[prefix + page].decode()):
            if prefix + src not in output:
                raise ValueError(f"{page} references missing {src}")
    return output

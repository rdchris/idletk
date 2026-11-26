#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
project=$(pwd -P)
remote=https://github.com/rdchris/idletk.git
label=com.rdchris.idletk-sync
if [[ ${1:-} == --sync ]]; then
  export GIT_TERMINAL_PROMPT=0
  [[ $(git symbolic-ref --short HEAD) == main ]]
  [[ $(git remote get-url --push origin) == "$remote" ]]
  for marker in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply BISECT_START; do
    [[ ! -e $(git rev-parse --git-path "$marker") ]] || exit 0
  done
  git diff --cached --quiet || exit 0
  git add -A
  if ! git diff --cached --quiet; then
    git commit -m "Update IdleTK project ($(date '+%Y-%m-%d %H:%M:%S'))"
  fi
  if [[ $(git rev-parse HEAD) != $(git rev-parse refs/remotes/origin/main) ]]; then
    git push origin HEAD:main
  fi
  exit 0
fi
# Authenticate in the foreground before installing a background job.
git ls-remote --exit-code "$remote" refs/heads/main >/dev/null
if [[ ! -e .git ]]; then git init -b main; fi
[[ $(git rev-parse --show-toplevel) == "$project" ]]
if ! git remote get-url origin >/dev/null 2>&1; then git remote add origin "$remote"; fi
[[ $(git remote get-url origin) == "$remote" ]]
[[ $(git remote get-url --push origin) == "$remote" ]]
git fetch origin main
if ! git rev-parse --verify HEAD >/dev/null 2>&1; then
  git reset --mixed origin/main
fi
[[ $(git symbolic-ref --short HEAD) == main ]]
git merge-base --is-ancestor origin/main HEAD
git config user.email rchris@gmail.com
git config user.name 'Chris Richards'
git branch --set-upstream-to=origin/main main
git push --dry-run origin HEAD:main
plist="$HOME/Library/LaunchAgents/$label.plist"
mkdir -p "$HOME/Library/LaunchAgents"
/usr/bin/python3 - "$plist" "$project" "$label" <<'PY'
import os, plistlib, sys
path, root, label = sys.argv[1:]
job = dict(Label=label, ProgramArguments=["/bin/bash", os.path.join(root, "Enable-GitHub-Sync.command"), "--sync"], WorkingDirectory=root, StartInterval=10, RunAtLoad=True, StandardErrorPath=os.path.expanduser("~/Library/Logs/idletk-git-sync.log"))
with open(path + ".tmp", "wb") as output:
    plistlib.dump(job, output)
os.replace(path + ".tmp", path)
PY
domain="gui/$(id -u)"
if launchctl print "$domain/$label" >/dev/null 2>&1; then launchctl bootout "$domain/$label"; fi
launchctl bootstrap "$domain" "$plist"
echo 'IdleTK sync is enabled. Changes are grouped in 10-second intervals.'

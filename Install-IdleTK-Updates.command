#!/bin/bash
set -euo pipefail
umask 077

remote=https://github.com/rdchris/idletk.git
label=com.rdchris.idletk-updates
install_dir="$HOME/Library/Application Support/IdleTK Extension"
checkout="$install_dir/checkout"
agent="$HOME/Library/LaunchAgents/$label.plist"
log="$HOME/Library/Logs/idletk-updates.log"

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

check_checkout() {
  [[ -d "$checkout/.git" && ! -L "$checkout" ]] ||
    fail "Expected a dedicated Git checkout at $checkout."
  [[ $("$git_exe" -C "$checkout" config --local --get remote.origin.url) == "$remote" ]] ||
    fail "Unexpected Git origin in $checkout."
  [[ $("$git_exe" -C "$checkout" symbolic-ref --quiet --short HEAD) == main ]] ||
    fail "The extension checkout must be on main."
}

if [[ ${1:-} == --update ]]; then
  git_exe=$2
  export GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=Never
  check_checkout
  cd "$checkout"
  changes=$("$git_exe" status --porcelain)
  [[ -z $changes ]] ||
    fail "The extension checkout has local changes. Update skipped."
  "$git_exe" fetch --quiet --no-tags origin refs/heads/main:refs/remotes/origin/main
  current=$("$git_exe" rev-parse HEAD)
  target=$("$git_exe" rev-parse refs/remotes/origin/main)
  [[ $current != "$target" ]] || exit 0
  "$git_exe" merge-base --is-ancestor "$current" "$target" ||
    fail "The extension checkout cannot fast-forward to GitHub main. Update skipped."
  "$git_exe" cat-file -e "$target:IdleTK-Browser-Meter/manifest.json"
  "$git_exe" -c core.hooksPath=/dev/null merge --ff-only --no-overwrite-ignore "$target"
  printf '%s Updated unpacked extension to %s. Reload in Chrome after disconnecting.\n' "$(date)" "$target"
  exit 0
fi

[[ $# == 0 ]] || fail "Run this installer without arguments."
git_exe=$(command -v git || true)
if [[ -z $git_exe ]] || ! "$git_exe" --version >/dev/null 2>&1; then
  git_exe=/Library/Developer/CommandLineTools/usr/bin/git
fi
"$git_exe" --version >/dev/null || fail "A working Git installation is required."
# Authenticate in the foreground before setting up a non-interactive job.
"$git_exe" ls-remote --exit-code "$remote" refs/heads/main >/dev/null
mkdir -p "$install_dir" "$(dirname "$agent")" "$(dirname "$log")"
if [[ ! -e $checkout && ! -L $checkout ]]; then
  "$git_exe" -c core.hooksPath=/dev/null clone --single-branch --branch main "$remote" "$checkout"
fi
check_checkout
[[ -f "$checkout/IdleTK-Browser-Meter/manifest.json" ]] ||
  fail "The checkout is missing the extension manifest."

# Install a stable copy of the updater outside the checkout it manages.
updater="$install_dir/update.command"
temp_dir=$(mktemp -d "$install_dir/setup.XXXXXX")
trap 'rm -f "$temp_dir/update.command" "$temp_dir/agent.plist"; rmdir "$temp_dir"' EXIT
cp "$0" "$temp_dir/update.command"
plist="$temp_dir/agent.plist"
/usr/bin/plutil -create xml1 "$plist"
/usr/bin/plutil -insert Label -string "$label" "$plist"
/usr/bin/plutil -insert ProgramArguments -array "$plist"
/usr/bin/plutil -insert ProgramArguments.0 -string /bin/bash "$plist"
/usr/bin/plutil -insert ProgramArguments.1 -string "$updater" "$plist"
/usr/bin/plutil -insert ProgramArguments.2 -string --update "$plist"
/usr/bin/plutil -insert ProgramArguments.3 -string "$git_exe" "$plist"
/usr/bin/plutil -insert StartInterval -integer 300 "$plist"
/usr/bin/plutil -insert RunAtLoad -bool YES "$plist"
/usr/bin/plutil -insert StandardOutPath -string "$log" "$plist"
/usr/bin/plutil -insert StandardErrorPath -string "$log" "$plist"
/usr/bin/plutil -insert EnvironmentVariables -dictionary "$plist"
/usr/bin/plutil -insert EnvironmentVariables.PATH -string "$(dirname "$git_exe"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" "$plist"
/usr/bin/plutil -lint "$plist"

domain="gui/$(id -u)"
if launchctl print "$domain/$label" >/dev/null 2>&1; then
  launchctl bootout "$domain/$label"
fi
mv "$temp_dir/update.command" "$updater"
mv "$plist" "$agent"
launchctl bootstrap "$domain" "$agent"
launchctl print "$domain/$label" >/dev/null
printf 'IdleTK checks for updates every five minutes while you are signed in.\n'
printf 'In chrome://extensions, use Load unpacked and select:\n%s\n' "$checkout/IdleTK-Browser-Meter"
printf 'After disconnecting from a hunt, click Reload to apply downloaded changes.\n'

# Poet companion

The Chrome extension records combat from an open IdleTK game tab and displays a live party damage ledger, hunt history, and weapon tier lists. This repository also includes the macOS meter app and packaged ZIPs.

## Load the meter in Chrome

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `IdleTK-Browser-Meter/`, the folder containing `manifest.json`. If you downloaded the extension ZIP, extract it first.
3. Open your game tab at `https://play.idletk.com`, click **Poet companion** in Chrome’s Extensions menu, then click **Connect to IdleTK** in the meter window. The **Live** indicator confirms capture has started.

See the [meter guide](IdleTK-Browser-Meter/README.txt) for debugger permissions, hunt controls, and damage attribution.

## Hide the live recording banner on Windows

If you already have an **IdleTK Chrome** desktop shortcut, skip to step 3.

1. Copy your usual Google Chrome shortcut to the desktop and name the copy **IdleTK Chrome**.
2. Right-click the copy and choose **Properties → Shortcut**. At the end of **Target**, after the closing quote and any existing arguments, add a space followed by `--silent-debugger-extension-api`. Keep the existing path and arguments. For example, a target with just the executable path becomes `"C:\Program Files\Google\Chrome\Application\chrome.exe" --silent-debugger-extension-api`. Click **OK**.
3. When your hunt finishes, disconnect the meter and choose **Exit** from Chrome’s menu. Chrome reads this switch at startup, so fully exit before opening **IdleTK Chrome**.
4. Open your game tab and click **Connect to IdleTK** in the meter. The **Live** indicator confirms recording.

The switch hides debugger banners for all extensions in that Chrome session. To restore the banners, fully exit Chrome and reopen it using a shortcut without the switch.

## Hide the live recording banner on macOS

1. When your hunt finishes, disconnect the meter. With Chrome active, press **Command-Q** to quit it completely.
2. In Finder, open the IdleTK project folder and double-click [Open-IdleTK-Chrome.command](Open-IdleTK-Chrome.command). The launcher opens Chrome with your existing profile. If it says Chrome is still running, quit Chrome with **Command-Q** and double-click the launcher again.
3. Open your IdleTK game tab, select **Poet companion** from Chrome’s **Extensions** menu, and click **Connect to IdleTK**. The meter shows **Live** when recording starts.

Use the launcher each time you start a Chrome session for banner-free recording. It hides debugger banners for all extensions in that session. To restore the banners, quit Chrome with **Command-Q** and reopen **Google Chrome** from Applications.

## Sync Sonia’s hunt archive across PCs

1. Sign in to GitHub as `rdchris` and [open the fine-grained token form](https://github.com/settings/personal-access-tokens/new?name=IdleTK+Sonia+hunt+sync&target_name=rdchris&contents=write&administration=read). Under **Repository access**, choose **Only select repositories** and select **idletk-sonia-hunts**.
2. Verify **Contents → Read and write** and **Administration → Read-only**. Administration read access lets the meter confirm there are no pending invitations or deploy keys. GitHub adds **Metadata → Read-only** automatically. Generate the token. [GitHub token setup](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
3. On each PC, update and reload the meter in its existing Chrome profile. Open **Settings → Backups & Sync → Private GitHub hunt sync**, enter a token scoped to the hunt archive, then choose **Connect and sync**. Each PC can use its own token.

The first sync sends existing Sonia captures, including party rows, to [Sonia’s private hunt archive](https://github.com/rdchris/idletk-sonia-hunts). It merges captures by their original IDs and checks about every five minutes while Chrome is running. **Sync now** checks immediately. Local backups are available under **Settings → Backups & Sync**.

Any hunt batches previously pushed to the shared code repository’s `hunt-data` branch keep their existing access. Connect each Chrome profile that holds Sonia’s local captures so those hunts reach her private archive.

## Download Chrome extension updates automatically on macOS

Run `bash ./Install-IdleTK-Updates.command` once from the project folder. Git must have read access to the private `rdchris/idletk` repository through a credential helper that works in the background, such as macOS Keychain.

In `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `~/Library/Application Support/IdleTK Extension/checkout/IdleTK-Browser-Meter`. If you already use an unpacked copy from a different folder, export an **Archive backup** from that copy and restore it in the new one before disabling the old copy. Use the same update folder and Chrome profile for subsequent updates.

While you're signed in, the updater checks GitHub's `main` every five minutes and fast-forwards the dedicated checkout. Keep edits in your development checkout. After disconnecting from a hunt, click **Reload** on the extension card to apply downloaded changes.

Check for updates or errors in `~/Library/Logs/idletk-updates.log`. To disable the updater while keeping the installed copy, run:

```bash
launchctl bootout "gui/$(id -u)/com.rdchris.idletk-updates"
rm -f ~/Library/LaunchAgents/com.rdchris.idletk-updates.plist
```

## Download Chrome extension updates automatically on Windows

Run `Install-IdleTK-Updates.cmd` once from your development checkout on Windows. It expects a separate Git checkout at `%USERPROFILE%\Documents\FL\idletk` by default. If you already load the extension from that checkout, keep using the same folder and Chrome profile. On a fresh setup, clone the private repository into that path and use **Load unpacked** in `chrome://extensions` to select its `IdleTK-Browser-Meter` folder.

For a dedicated install checkout in a different location, run the PowerShell installer from the development checkout:

```powershell
.\tools\Update-InstalledMeter.ps1 -InstalledRepository 'C:\path\to\installed\idletk'
```

The installer checks for an update immediately, then registers a Windows Task Scheduler job named **IdleTK extension updates (...)**. The job checks every five minutes while you're signed in, with PowerShell hidden. Git needs background read access to the private repository to pick up updates from GitHub. Follow the task in **Task Scheduler Library** to see its last run or disable it.

The job updates files in the installed checkout. After disconnecting from a hunt, click **Reload** on the extension card in `chrome://extensions` to apply the update.

## Package the Chrome extension

Run `python3 tools/package-extension.py` from the project folder to regenerate `IdleTK-Browser-Meter.zip` from the unpacked extension. Run `python3 tools/package-extension.py --check` to verify the ZIP’s version, file list, and contents against the source.

For Chrome's existing unpacked folder on Chris's Mac, the release workflow installs the verified ZIP in place. The installer uses the previous published ZIP to retain local changes. Its first run takes that ZIP via `--previous-release`. Once a release is installed, click **Reload** on Poet companion in `chrome://extensions`.

## Enable automatic commits and pushes on macOS

Run the installer once from Terminal while signed in to your Mac. You need Git, Apple’s command-line tools, and HTTPS Git credentials with write access to this private repository. If you use GitHub CLI for credentials, run `gh auth login` and `gh auth setup-git` first.

For the existing project folder, run:

```bash
cd ~/Documents/ChatGPT/idletk
bash ./Enable-GitHub-Sync.command
```

On a new Mac, first clone the full repository with `git clone https://github.com/rdchris/idletk.git`. Run the same installer inside the clone. Use the complete project folder when installing because the watcher records file deletions too.

The installer checks push access, sets the local commit identity, and installs a per-user launch agent. While you’re logged in, the agent checks `main` every 10 seconds. It groups new, edited, and deleted files from that interval into one commit and pushes it to `rdchris/idletk`. It skips ignored files, other branches, and in-progress merges or rebases. Manually staged work pauses the watcher until you commit or unstage it.

Codex contributors should commit and push each completed change with a descriptive message and verify it on GitHub, as specified in [AGENTS.md](AGENTS.md).

## Verify or stop sync

Check that the job is registered and compare the local and GitHub commit IDs after your next edit:

```bash
launchctl print "gui/$(id -u)/com.rdchris.idletk-sync"
git rev-parse HEAD
git ls-remote origin refs/heads/main
```

Allow one polling interval plus time for the push. The two commit IDs should match. If they differ, inspect `~/Library/Logs/idletk-git-sync.log`. Failed pushes retry on later checks. If GitHub rejects a push because the histories diverged, reconcile the local and remote changes before retrying.

To disable sync, run:

```bash
launchctl bootout "gui/$(id -u)/com.rdchris.idletk-sync"
rm -f ~/Library/LaunchAgents/com.rdchris.idletk-sync.plist
```

Run the installer again to re-enable it.

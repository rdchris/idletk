# Poet companion

The Chrome extension records combat from an open IdleTK game tab and displays a live party damage ledger, hunt history, and weapon tier lists. This repository also includes the macOS meter app and packaged ZIPs.

## Install Poet companion in Chrome

1. In the [IdleTK repository](https://github.com/rdchris/idletk), sign in with an account that has read access. Open [IdleTK-Browser-Meter.zip](IdleTK-Browser-Meter.zip) and download the raw file. If you already have a clone, use its `IdleTK-Browser-Meter` folder or extract the packaged ZIP.
2. Extract the ZIP to a permanent location. Find the `IdleTK-Browser-Meter` folder containing `manifest.json` and keep its path for future updates.
3. In the Chrome profile you use for IdleTK, open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select that folder. Confirm the **Poet companion** card appears. You can pin it from Chrome’s **Extensions** menu.
4. Open [IdleTK](https://play.idletk.com) in that profile and sign in. With the game tab active, open **Poet companion** and choose **Connect to IdleTK**. Chrome displays a debugger banner by default. The meter shows **Live** once it starts recording.
5. When you finish a hunt, use **Disconnect** and wait for the final archive save before closing the meter. Click **Poet companion** from a non-game tab to open **Archived Hunts**. The archive is available with the game closed.

For a manual update, disconnect, finish saving, and export a backup. Replace the extension files in the existing unpacked folder, then click **Reload** on the extension card. Keep the same Chrome profile and folder to retain access to your archive. If you need to move folders or change profiles, export from the old copy and restore in the new copy before removing the old one.

The [Chrome extension guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) covers Developer mode and loading an unpacked folder.

See the [meter guide](IdleTK-Browser-Meter/README.txt) for debugger permissions, hunt controls, and damage attribution.

### Install the standalone macOS meter

The repository also includes a screen-based meter for Apple silicon Macs running macOS 14 or later. Download and extract [IdleTK-Meter.zip](IdleTK-Meter.zip), move `IdleTK-Meter.app` to Applications, and open it with the game window visible. If macOS asks for permission, enable **IdleTK Meter** under **System Settings → Privacy & Security → Screen & System Audio Recording**, then reopen the app. Refresh the window list, select the game window, drag a box around the scrolling combat log, and click **Start**. Best Hunts and the archive workflows below are part of the Chrome extension.

## Choose where to store hunt data

### Keep it local

Capture works in your Chrome profile with sync off. If you previously connected private sync, open **Settings → Backups & Sync** and turn it off. Your existing captures stay in the profile. Previously uploaded copies stay in their repository.

In **Settings → Backups & Sync → Local backup**, choose **Export backup** and save the `.ndjson` file in a local folder you control. To recover the archive or move to another installation, open the same settings, choose **Restore backup**, select the `.ndjson` file, and wait for the restored-record count. The restore merges records by ID. Export periodically if you want a copy outside Chrome, and export from every profile that holds captures you want to keep.

### Store backups in your own private GitHub repository

1. [Create a GitHub repository](https://github.com/new) under your account. Choose **Private**, give it a name such as `idletk-hunts`, and initialize it with a README. Confirm the destination shows a **Private** badge before uploading. [GitHub repository setup](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository)
2. Export an **Archive backup** as above. It contains recorded party rows and character profiles. Compress the `.ndjson` as ZIP or gzip if it is large.
3. In your private repository, use **Add file → Upload files** to upload the backup, then commit it. Use a date in the filename if you want to keep several snapshots. Repeat when you want to back up new hunts.
4. To recover your data, download the backup from that repository, extract the `.ndjson` if compressed, and select it under **Restore backup**. Check **Archived Hunts** after the restore.

### Set up or run backups with an AI agent

Give the agent this README, the desired mode (local or private GitHub), and the Chrome profile to use. The agent can follow the same installation, export, and restore steps through Chrome. For local mode, give it a local output folder. For GitHub mode, give it the exact personal archive repository and authorize the upload. The agent should verify that the archive opened in the intended profile and report the saved file or verified commit. Enter any sign-in or token prompts yourself through Chrome or GitHub.

Once you have an exported `.ndjson`, a human or agent with authenticated Git and GitHub CLI can use the following Bash commands for the GitHub option. Substitute your account and the path to the exported file. Run the create command once for a new repository.

```bash
archive_repo='YOUR-GITHUB-USERNAME/idletk-hunts'
backup_file='/absolute/path/to/IdleTK-character-archive.ndjson'
gh repo create "$archive_repo" --private --add-readme
```

From a folder where you want a local clone, run the following. The verified visibility check must succeed before copying the backup. Run subsequent backups from inside the existing clone and use a unique filename if storing multiple on the same day.

```bash
(
  set -e
  test "$(gh repo view "$archive_repo" --json visibility --jq .visibility)" = PRIVATE
  gh repo clone "$archive_repo" idletk-hunt-backups
  cd idletk-hunt-backups
  snapshot="idleTK-hunts-$(date -u +%Y%m%dT%H%M%SZ).ndjson.gz"
  gzip -c "$backup_file" > "$snapshot"
  git add -- "$snapshot"
  git commit -m "Back up IdleTK hunts" -- "$snapshot"
  git push origin HEAD
  branch="$(git branch --show-current)"
  test "$(git ls-remote origin "refs/heads/$branch" | cut -f1)" = "$(git rev-parse HEAD)"
)
```

Keep private backups in their own repository. The automatic extension updater uses the code repository, and the legacy `hunt-data` branch in that repository is outside this backup workflow.

## Best Hunts starts empty

Open **Hunts → Best Hunts** and choose **Clear filters** to show all caves and party types. Use **Use latest live hunt** when you want to compare against your current setup. **Best Hunts → Hunts** requires a completed hunt outside Tiger Palace that ran over 15 minutes or filled the XP bar. The selected ranking also needs its corresponding measurement. Other captures remain visible in **Archived Hunts**. If that archive is empty too, check that you opened the original Chrome profile and extension folder, or restore an archive backup.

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

## Automatic sync for Sonia’s existing private archive

1. Sign in to GitHub as `rdchris` and [open the fine-grained token form](https://github.com/settings/personal-access-tokens/new?name=IdleTK+Sonia+hunt+sync&target_name=rdchris&contents=write&administration=read). Under **Repository access**, choose **Only select repositories** and select **idletk-sonia-hunts**.
2. Verify **Contents → Read and write** and **Administration → Read-only**. Administration read access lets the meter confirm there are no pending invitations or deploy keys. GitHub adds **Metadata → Read-only** automatically. Generate the token. [GitHub token setup](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
3. On each PC, update and reload the meter in its existing Chrome profile. Open **Settings → Backups & Sync → Private GitHub hunt sync**, enter a token scoped to the hunt archive, then choose **Connect and sync**. Each PC can use its own token.

The first sync sends existing Sonia captures, including party rows, to [Sonia’s private hunt archive](https://github.com/rdchris/idletk-sonia-hunts). It merges captures by their original IDs and checks about every five minutes while Chrome is running. **Sync now** checks immediately. Local backups are available under **Settings → Backups & Sync**.

Any hunt batches previously pushed to the shared code repository’s `hunt-data` branch keep their existing access. Connect each Chrome profile that holds Sonia’s local captures so those hunts reach her private archive.

## Check and install updates from GitHub

Choose **Update** in the meter or standalone archive to check the private `rdchris/idletk` repository on `main`. Under **GitHub access**, create a fine-grained token for only `idletk` with **Contents → Read-only** permission. Paste it into the meter and choose **Save and update**.

The meter checks the published `IdleTK-Browser-Meter/manifest.json` and compares its version with the running extension. Publish that file and a fresh `IdleTK-Browser-Meter.zip` together on `main`. The meter downloads the ZIP from the exact commit it checked.

To install directly from the meter on macOS, register the helper once from a release checkout. Pass the folder already loaded in Chrome.

```bash
python3 tools/extension-update-host.py "$HOME/Documents/ChatGPT/idletk/IdleTK-Browser-Meter"
```

If the folder has no installation baseline, add `--previous-release /path/to/last-installed.zip` using the published ZIP that matches the current version. After setup, **Update** installs any newer version, saves the current capture, reloads Poet companion, reconnects to IdleTK, and returns focus to the game. Capture resumes as a new session. On Windows, the scheduled updater below installs new builds into the existing folder. Once it installs a build, click **Update** in the meter to save and reconnect, or click **Reload** in Chrome after disconnecting. For manual installs on either platform, choose **Download ZIP** and use the ZIP installer below.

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

The job stages the release, checks the files named in its manifest, and updates the checkout Chrome already uses. After disconnecting from a hunt, click **Reload** on the extension card in `chrome://extensions` to apply the update.

## Package the Chrome extension

Run `python3 tools/package-extension.py` from the project folder to regenerate `IdleTK-Browser-Meter.zip` from the unpacked extension. Run `python3 tools/package-extension.py --check` to verify the ZIP’s version, file list, and contents against the source.

For a manual ZIP update on macOS or Windows, run `tools/install-extension.py` with the downloaded ZIP and the existing unpacked folder from `chrome://extensions`. Use `python3` on macOS or `py -3` on Windows. On the first run, pass the ZIP matching the installed version with `--previous-release`. The installer checks the resources named in the manifest and uses the previous published ZIP to retain local changes. On Windows, automatic merging of overlapping changes uses Git for Windows. You can also pass your own conflict resolutions with `--resolutions`.

Once the verified ZIP is installed, disconnect the meter and click **Reload** on Poet companion in `chrome://extensions`. Keep the folder and Chrome profile you already use for IdleTK.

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

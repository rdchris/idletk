(() => {
  if (window.top !== window) return;

  const storageKey = 'extensionUpdateGitHubToken';
  const github = {origins: ['https://api.github.com/*']};
  const repoApi = 'https://api.github.com/repos/rdchris/idletk';
  const branchRef = 'refs/heads/main';
  const objectId = /^[a-f\d]{40}$/;
  const nativePermission = {permissions: ['nativeMessaging']};
  const packageName = 'IdleTK-Browser-Meter.zip';
  const running = chrome.runtime.getManifest().version;
  const maxZipBytes = 16 * 1024 * 1024;
  const toolbar = document.getElementById('settingsShortcut');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'settingsButton extensionUpdateButton';
  button.textContent = 'Update';
  button.setAttribute('aria-haspopup', 'dialog');
  toolbar.prepend(button);
  document.body.insertAdjacentHTML('beforeend', `
    <dialog class="extensionUpdateDialog" aria-labelledby="updateTitle">
      <h2 id="updateTitle">Extension updates</h2>
      <p>GitHub · <a href="https://github.com/rdchris/idletk/tree/main" target="_blank" rel="noopener noreferrer">rdchris/idletk</a> · main</p>
      <p id="extensionUpdateStatus" role="status"></p>
      <progress id="extensionUpdateProgress" aria-labelledby="extensionUpdateStatus" max="100" hidden></progress>
      <img id="unsupportedPlayer" hidden alt="">
      <div class="extensionUpdateActions">
        <button type="button" id="extensionDownload" hidden>Download ZIP</button>
        <button type="button" id="extensionRetry" hidden>Try again</button>
      </div>
      <details id="extensionSource">
        <summary>GitHub access</summary>
        <form id="extensionSourceForm" autocomplete="off">
          <label>Fine-grained access token<input name="token" type="password" required maxlength="500" spellcheck="false"></label>
          <small>Select only <strong>idletk</strong> and set <strong>Contents</strong> to <strong>Read-only</strong>. <a href="https://github.com/settings/personal-access-tokens/new?name=IdleTK+extension+updates&amp;target_name=rdchris&amp;contents=read" target="_blank" rel="noopener noreferrer">Create a GitHub token</a>.</small>
          <button type="submit">Save and update</button>
        </form>
      </details>
      <form method="dialog" class="extensionUpdateClose"><button autofocus>Done</button></form>
    </dialog>`);

  const dialog = document.querySelector('.extensionUpdateDialog');
  const sourceDetails = document.getElementById('extensionSource');
  const form = document.getElementById('extensionSourceForm');
  const status = document.getElementById('extensionUpdateStatus');
  const progress = document.getElementById('extensionUpdateProgress');
  const download = document.getElementById('extensionDownload');
  const retry = document.getElementById('extensionRetry');
  const player = document.getElementById('unsupportedPlayer');
  let unsupported = false, portrait = null;
  const controls = [button, retry, download, ...form.elements];
  let token, available, staged, busy = false;
  let canInstall = false;

  function newer(candidate, current) {
    if (typeof candidate !== 'string' || !/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(candidate)) {
      throw Error('The published manifest has an invalid version.');
    }
    const left = candidate.split('.').map(Number), right = current.split('.').map(Number);
    if (!left.some(Boolean) || left.some(part => part > 65535)) throw Error('The published manifest has an invalid version.');
    for (let i = 0; i < 4; i++) {
      if ((left[i] || 0) !== (right[i] || 0)) return (left[i] || 0) > (right[i] || 0);
    }
    return false;
  }

  function render(message) {
    button.classList.toggle('updateAvailable', Boolean(staged || available));
    download.hidden = Boolean(staged || !available);
    retry.hidden = !unsupported && !token && !staged;
    status.textContent = message;
  }

  function showProgress(message, percent) {
    if (percent === undefined) progress.removeAttribute('value');
    else progress.value = percent;
    progress.hidden = false;
    status.textContent = message;
  }

  async function run(action, message) {
    if (busy) return;
    busy = true;
    for (const control of controls) control.disabled = true;
    try {
      if (message) showProgress(message);
      await action();
    } catch (error) {
      render(error.message);
    } finally {
      progress.hidden = true;
      busy = false;
      for (const control of controls) control.disabled = false;
    }
  }

  async function githubRequest(path, accept = 'application/vnd.github+json') {
    const response = await fetch(repoApi + path, {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: {Accept: accept, Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2026-03-10'}
    });
    if (response.status === 429 || (!response.ok && response.headers.get('x-ratelimit-remaining') === '0')) {
      throw Error('GitHub’s request limit was reached. Try again later.');
    }
    if ([401, 403, 404].includes(response.status)) {
      sourceDetails.open = true;
      throw Error('GitHub could not read the release. Check that the token has Contents: Read-only for rdchris/idletk.');
    }
    if (!response.ok) throw Error('GitHub returned HTTP ' + response.status + '. Try checking again.');
    return response;
  }

  async function diskVersion() {
    const response = await fetch(chrome.runtime.getURL('manifest.json'), {cache:'no-store'});
    if (!response.ok) throw Error('Chrome could not read the installed extension version.');
    return (await response.json()).version;
  }

  async function check() {
    player.hidden = true;
    const onDisk = await diskVersion();
    staged = newer(onDisk, running) ? onDisk : null;
    available = null;
    if (staged) return staged;
    const storedToken = (await chrome.storage.local.get(storageKey))[storageKey];
    if (token !== storedToken) form.elements.token.value = storedToken || '';
    token = storedToken;
    if (!token) {
      sourceDetails.open = true;
      return render('Version ' + running + ' is running. Add a read-only GitHub token to check the private repository.');
    }
    if (!await chrome.permissions.contains(github)) {
      sourceDetails.open = true;
      return render('Choose Save and update to allow access to GitHub.');
    }
    const branch = await (await githubRequest('/git/ref/heads/main')).json();
    const commit = branch.object?.sha;
    if (branch.ref !== branchRef || branch.object?.type !== 'commit' || !objectId.test(commit)) {
      throw Error('GitHub returned invalid information for main.');
    }
    const manifestFile = await (await githubRequest('/contents/IdleTK-Browser-Meter/manifest.json?ref=' + commit)).json();
    if (manifestFile.type !== 'file' || manifestFile.encoding !== 'base64') {
      throw Error('GitHub returned an invalid release manifest.');
    }
    const manifest = JSON.parse(new TextDecoder().decode(Uint8Array.fromBase64(manifestFile.content)));
    if (newer(manifest.version, running)) {
      available = {version: manifest.version, commit};
    }
    return available?.version || running;
  }

  async function downloadPackage(release) {
    const label = 'Downloading version ' + release.version + '… ';
    showProgress(label);
    const metadata = await (await githubRequest(
      '/contents/' + packageName + '?ref=' + release.commit, 'application/vnd.github.object+json'
    )).json();
    if (metadata.type !== 'file' || !objectId.test(metadata.sha) || !Number.isSafeInteger(metadata.size) || metadata.size < 1) {
      throw Error('GitHub returned invalid ZIP information.');
    }
    if (metadata.size > maxZipBytes) throw Error('The GitHub ZIP exceeds the 16 MB update limit.');
    showProgress(label + '0%', 0);
    const response = await githubRequest('/git/blobs/' + metadata.sha, 'application/vnd.github.raw+json');
    const bytes = new Uint8Array(metadata.size);
    const mismatch = 'The ZIP download did not match the published file size.';
    let received = 0;
    for await (const chunk of response.body) {
      if (received + chunk.length > bytes.length) throw Error(mismatch);
      bytes.set(chunk, received);
      received += chunk.length;
      const percent = Math.floor(received * 100 / bytes.length);
      if (progress.value !== percent) showProgress(label + percent + '%', percent);
    }
    if (received !== bytes.length) throw Error(mismatch);
    return bytes;
  }

  async function installRelease(release) {
    const bytes = await downloadPackage(release);
    showProgress('Installing version ' + release.version + '…');
    const zip = bytes.toBase64();
    let result;
    try {
      result = await chrome.runtime.sendNativeMessage('com.rdchris.idletk_updater', {version: release.version, zip});
    } catch {
      throw Error('Chrome could not reach the update helper. Run the helper setup from the IdleTK repository, or download the ZIP.');
    }
    if (result?.version !== release.version) throw Error(result?.error || 'The update helper could not install this release.');
  }

  async function updateAndReconnect(nativeAllowed) {
    const version = await check();
    if (!version) return;
    if (unsupported && !available && !staged) return showNoUpdate();
    if (available) {
      if (!canInstall) return render('Version ' + version + ' is available. Download the ZIP to install it on this computer.');
      if (!await nativeAllowed && !await chrome.permissions.contains(nativePermission)) {
        return render('Allow access to the local update helper, or download the ZIP.');
      }
      await installRelease(available);
    }
    showProgress('Saving capture and reconnecting to IdleTK…');
    const result = await chrome.runtime.sendMessage({type: 'reload-extension-update', version, rememberView: localStorage.getItem('ledger-update-start-view') === 'remember'});
    if (!result?.ok) throw Error(result?.error || 'Chrome could not reload the extension.');
  }

  function startUpdate() {
    run(() => {
      // Request optional native access during the click, before any GitHub requests.
      const nativeAllowed = canInstall && token && !staged && chrome.permissions.request(nativePermission).catch(() => false);
      return updateAndReconnect(nativeAllowed);
    }, 'Checking GitHub for updates…');
  }

  function showNoUpdate() {
    retry.textContent = 'Check again';
    render('No Poet companion update available for this version of Idletk');
    if (portrait) {
      player.src = portrait.image;
      player.alt = portrait.name + ' using the crying emote (B)';
      player.hidden = false;
    }
  }

  window.addEventListener('idletk-unsupported-client', async event => {
    unsupported = true;
    portrait = event.detail.portrait;
    button.classList.add('unsupportedUpdate');
    button.textContent = 'Update Poet companion';
    retry.textContent = 'Check again';
    retry.hidden = false;
    dialog.setAttribute('data-update-needed','');
    if (!dialog.open) dialog.showModal();
    await initialized;
    if (!unsupported) return;
    run(async () => {
      const version = await check();
      if (!unsupported || !version) return;
      if (!staged && !available) return showNoUpdate();
      if (staged || (canInstall && await chrome.permissions.contains(nativePermission))) {
        return updateAndReconnect(true);
      }
      render('Poet companion '+version+' is available.');
      retry.textContent = 'Update Poet companion';
    }, 'Checking for a Poet companion update…');
  });
  window.addEventListener('idletk-capture-connected', () => {
    if (!unsupported) return;
    unsupported = false;
    portrait = null;
    player.hidden = true;
    player.removeAttribute('src');
    dialog.removeAttribute('data-update-needed');
    button.classList.remove('unsupportedUpdate');
    button.textContent = 'Update';
    retry.textContent = 'Try again';
    if (dialog.open) dialog.close();
  });

  button.onclick = () => {
    dialog.showModal();
    startUpdate();
  };
  retry.onclick = startUpdate;
  form.onsubmit = event => {
    event.preventDefault();
    const newToken = form.elements.token.value.trim();
    run(async () => {
      if (!newToken) throw Error('Enter a read-only GitHub token.');
      if (!await chrome.permissions.request(canInstall ? {...github, ...nativePermission} : github)) {
        throw Error('Allow GitHub and update-helper access to continue.');
      }
      await chrome.storage.local.set({[storageKey]: newToken});
      sourceDetails.open = false;
      await updateAndReconnect(canInstall);
    }, 'Checking GitHub for updates…');
  };
  download.onclick = () => run(async () => {
    const url = URL.createObjectURL(new Blob([await downloadPackage(available)], {type:'application/zip'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = packageName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    render('ZIP downloaded. Install it into your existing unpacked folder, then reload the extension.');
  }, 'Downloading ZIP…');
  const initialized = run(async () => {
    const [settings, platform] = await Promise.all([chrome.storage.local.get(storageKey), chrome.runtime.getPlatformInfo()]);
    token = settings[storageKey];
    form.elements.token.value = token || '';
    canInstall = platform.os === 'mac' || platform.os === 'win';
  });
})();

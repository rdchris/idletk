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
      <div class="extensionUpdateActions">
        <button type="button" id="extensionInstall" hidden>Install update</button>
        <button type="button" id="extensionDownload" hidden>Download ZIP</button>
        <button type="button" id="extensionReload" hidden>Reload extension</button>
        <button type="button" id="extensionCheck" hidden>Check again</button>
      </div>
      <details id="extensionSource">
        <summary>GitHub access</summary>
        <form id="extensionSourceForm" autocomplete="off">
          <label>Fine-grained access token<input name="token" type="password" required maxlength="500" spellcheck="false"></label>
          <small>Select only <strong>idletk</strong> and set <strong>Contents</strong> to <strong>Read-only</strong>. <a href="https://github.com/settings/personal-access-tokens/new?name=IdleTK+extension+updates&amp;target_name=rdchris&amp;contents=read" target="_blank" rel="noopener noreferrer">Create a GitHub token</a>.</small>
          <button type="submit">Save and check</button>
        </form>
      </details>
      <form method="dialog" class="extensionUpdateClose"><button autofocus>Done</button></form>
    </dialog>`);

  const dialog = document.querySelector('.extensionUpdateDialog');
  const sourceDetails = document.getElementById('extensionSource');
  const form = document.getElementById('extensionSourceForm');
  const status = document.getElementById('extensionUpdateStatus');
  const install = document.getElementById('extensionInstall');
  const download = document.getElementById('extensionDownload');
  const reload = document.getElementById('extensionReload');
  const checkAgain = document.getElementById('extensionCheck');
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
    install.hidden = Boolean(staged || !available || !canInstall);
    download.hidden = Boolean(staged || !available);
    reload.hidden = !staged;
    checkAgain.hidden = !token;
    status.textContent = message;
  }

  async function run(action, message) {
    if (busy) return;
    busy = true;
    for (const control of [install, download, reload, checkAgain, ...form.elements]) control.disabled = true;
    try {
      if (message) status.textContent = message;
      await action();
    } catch (error) {
      render(error.message);
    } finally {
      busy = false;
      for (const control of [install, download, reload, checkAgain, ...form.elements]) control.disabled = false;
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
    const onDisk = await diskVersion();
    staged = newer(onDisk, running) ? onDisk : null;
    available = null;
    if (staged) return render('Version ' + staged + ' is installed. Reload to use it.');
    const storedToken = (await chrome.storage.local.get(storageKey))[storageKey];
    if (token !== storedToken) form.elements.token.value = storedToken || '';
    token = storedToken;
    if (!token) {
      sourceDetails.open = true;
      return render('Version ' + running + ' is running. Add a read-only GitHub token to check the private repository.');
    }
    if (!await chrome.permissions.contains(github)) {
      sourceDetails.open = true;
      return render('Choose Save and check to allow access to GitHub.');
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
      return render('Version ' + available.version + ' is available. You’re running ' + running + '.');
    }
    render('GitHub has no newer version. You’re running ' + running + '.');
  }

  async function packageBlob(release) {
    const metadata = await (await githubRequest(
      '/contents/' + packageName + '?ref=' + release.commit, 'application/vnd.github.object+json'
    )).json();
    if (metadata.type !== 'file' || !objectId.test(metadata.sha) || !Number.isSafeInteger(metadata.size) || metadata.size < 1) {
      throw Error('GitHub returned invalid ZIP information.');
    }
    if (metadata.size > maxZipBytes) throw Error('The GitHub ZIP exceeds the 16 MB update limit.');
    const response = await githubRequest('/git/blobs/' + metadata.sha, 'application/vnd.github.raw+json');
    const zip = await response.blob();
    if (zip.size !== metadata.size) throw Error('The ZIP download did not match the published file size.');
    return zip;
  }

  async function requireIdle() {
    const targets = await chrome.debugger.getTargets();
    if (document.querySelector('#connect.connecting') ||
      targets.some(target => target.attached && target.url?.startsWith('https://play.idletk.com/'))) {
      throw Error('Disconnect from IdleTK before installing or reloading the extension.');
    }
  }

  button.onclick = () => {
    dialog.showModal();
    run(check, 'Checking for updates…');
  };
  checkAgain.onclick = () => run(check, 'Checking for updates…');
  form.onsubmit = event => {
    event.preventDefault();
    const newToken = form.elements.token.value.trim();
    run(async () => {
      if (!newToken) throw Error('Enter a read-only GitHub token.');
      if (!await chrome.permissions.request(github)) throw Error('Allow GitHub access to check for updates.');
      await chrome.storage.local.set({[storageKey]: newToken});
      sourceDetails.open = false;
      await check();
    }, 'Checking GitHub…');
  };
  install.onclick = () => run(async () => {
    if (!await chrome.permissions.request(nativePermission)) throw Error('Allow access to the local update helper to install.');
    await requireIdle();
    const release = available, blob = await packageBlob(release);
    await requireIdle();
    const zip = new Uint8Array(await blob.arrayBuffer()).toBase64();
    let result;
    try {
      result = await chrome.runtime.sendNativeMessage('com.rdchris.idletk_updater', {version: release.version, zip});
    } catch {
      throw Error('Chrome could not reach the macOS update helper. Run the helper setup from the IdleTK repository, or download the ZIP.');
    }
    if (result?.version !== release.version) throw Error(result?.error || 'The update helper could not install this release.');
    await check();
  }, 'Downloading and installing…');
  download.onclick = () => run(async () => {
    const url = URL.createObjectURL(await packageBlob(available));
    const link = document.createElement('a');
    link.href = url;
    link.download = packageName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    render('ZIP downloaded. Install it into your existing unpacked folder, then reload the extension.');
  }, 'Downloading ZIP…');
  reload.onclick = () => run(async () => {
    await requireIdle();
    chrome.runtime.reload();
  }, 'Reloading…');

  run(async () => {
    const platform = await chrome.runtime.getPlatformInfo();
    canInstall = platform.os === 'mac';
    await check();
  });
})();

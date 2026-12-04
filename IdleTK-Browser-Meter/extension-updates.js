(() => {
  if (window.top !== window) return;

  const storageKey = 'extensionUpdateSource';
  const gitLab = {origins: ['https://gitlab.com/*']};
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
      <p id="extensionUpdateStatus" role="status"></p>
      <div class="extensionUpdateActions">
        <button type="button" id="extensionInstall" hidden>Install update</button>
        <button type="button" id="extensionDownload" hidden>Download ZIP</button>
        <button type="button" id="extensionReload" hidden>Reload extension</button>
        <button type="button" id="extensionCheck" hidden>Check again</button>
      </div>
      <details id="extensionSource">
        <summary>GitLab source</summary>
        <form id="extensionSourceForm" autocomplete="off">
          <label>GitLab.com project<input name="project" placeholder="Project URL or ID" required maxlength="300"></label>
          <label>Branch<input name="ref" placeholder="Default branch" maxlength="200"></label>
          <label>Read-only token for a private project<input name="token" type="password" maxlength="500" spellcheck="false"></label>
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
  let source, available, staged, busy = false;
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

  function projectId(value) {
    const info = /^(?:https:\/\/gitlab\.com\/)?((?:[\w.-]+\/)+[\w.-]+)\/?$/i.exec(value);
    if (/^[1-9]\d*$/.test(value)) return value;
    if (info) return info[1].replace(/\.git$/, '');
    throw Error('Enter a GitLab.com project URL, namespace/project, or numeric project ID.');
  }

  function render(message) {
    button.classList.toggle('updateAvailable', Boolean(staged || available));
    install.hidden = Boolean(staged || !available || !canInstall);
    download.hidden = Boolean(staged || !available);
    reload.hidden = !staged;
    checkAgain.hidden = !source;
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

  async function gitLabFile(config, name, ref, raw = false) {
    const endpoint = 'https://gitlab.com/api/v4/projects/' + encodeURIComponent(config.project) +
      '/repository/files/' + encodeURIComponent(name) + (raw ? '/raw' : '') + '?ref=' + encodeURIComponent(ref);
    const response = await fetch(endpoint, {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: config.token ? {'PRIVATE-TOKEN': config.token} : {}
    });
    if ([401, 403, 404].includes(response.status)) {
      throw Error('GitLab could not read the ' + name + ' file. Check the project, branch, and read access.');
    }
    if (!response.ok) throw Error('GitLab returned HTTP ' + response.status + '. Try checking again.');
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
    if (!source) return render('Version ' + running + ' is running. Add your GitLab project to check for updates.');
    if (!await chrome.permissions.contains(gitLab)) {
      sourceDetails.open = true;
      return render('Choose Save and check to allow access to GitLab.');
    }
    const response = await gitLabFile(source, 'IdleTK-Browser-Meter/manifest.json', source.ref);
    const file = await response.json();
    if (file.encoding !== 'base64' || !/^[a-f\d]{40}$/.test(file.commit_id)) {
      throw Error('GitLab returned invalid release information.');
    }
    const manifest = JSON.parse(new TextDecoder().decode(Uint8Array.fromBase64(file.content)));
    if (newer(manifest.version, running)) {
      available = {version: manifest.version, commit: file.commit_id};
      return render('Version ' + available.version + ' is available. You’re running ' + running + '.');
    }
    render('GitLab has no newer version. You’re running ' + running + '.');
  }

  async function packageBlob(release) {
    const response = await gitLabFile(source, packageName, release.commit, true);
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxZipBytes) {
          await reader.cancel();
          throw Error('The GitLab ZIP exceeds the 16 MB update limit.');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    return new Blob(chunks, {type: 'application/zip'});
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
    const fields = new FormData(form);
    run(async () => {
      const config = {
        project: projectId(fields.get('project').trim()),
        ref: fields.get('ref').trim() || 'HEAD',
        token: fields.get('token').trim()
      };
      if (!await chrome.permissions.request(gitLab)) throw Error('Allow GitLab access to check this project.');
      await chrome.storage.local.set({[storageKey]: config});
      source = config;
      sourceDetails.open = false;
      await check();
    }, 'Checking GitLab…');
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
    const [settings, platform] = await Promise.all([chrome.storage.local.get(storageKey), chrome.runtime.getPlatformInfo()]);
    source = settings[storageKey];
    canInstall = platform.os === 'mac';
    if (source) {
      form.elements.project.value = source.project;
      form.elements.ref.value = source.ref === 'HEAD' ? '' : source.ref;
      form.elements.token.value = source.token;
    }
    sourceDetails.open = !source;
    await check();
  });
})();

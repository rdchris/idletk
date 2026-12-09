// The extension alarm performs checks even when no meter window is open.
(() => {
  const alarmName = 'check-published-companion-release';
  const repo = 'https://api.github.com/repos/rdchris/idletk';
  const permissions = {origins:['https://api.github.com/*'], permissions:['nativeMessaging']};
  const shaPattern = /^[a-f\d]{40}$/;
  const limit = 16 * 1024 * 1024;
  let checking = false;

  function newer(candidate, current) {
    const valid = value => typeof value === 'string' && /^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(value) &&
      value.split('.').every(part => Number(part) <= 65535) && value.split('.').some(part => Number(part));
    if (!valid(candidate) || !valid(current)) throw Error('Invalid extension version.');
    const a = candidate.split('.').map(Number), b = current.split('.').map(Number);
    for (let i=0;i<4;i++) if ((a[i]||0)!==(b[i]||0)) return (a[i]||0)>(b[i]||0);
    return false;
  }

  async function checkPublishedUpdate() {
    if (checking || preparingReload) return;
    checking = true;
    try {
      if (!await chrome.permissions.contains(permissions)) return;
      const token = (await chrome.storage.local.get('extensionUpdateGitHubToken')).extensionUpdateGitHubToken;
      if (!token) return;
      const running = chrome.runtime.getManifest().version;
      const diskResponse = await fetch(chrome.runtime.getURL('manifest.json'), {cache:'no-store'});
      if (!diskResponse.ok) throw Error('Cannot read installed manifest.');
      let version = (await diskResponse.json()).version;
      if (!newer(version,running)) {
        const get = async (path, accept='application/vnd.github+json') => {
          const response = await fetch(repo+path, {cache:'no-store',credentials:'omit',redirect:'error',
            signal:AbortSignal.timeout(20000),headers:{Accept:accept,Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2026-03-10'}});
          if (!response.ok) throw Error('GitHub update check failed: HTTP '+response.status);
          return response;
        };
        const branch = await (await get('/git/ref/heads/main')).json();
        const commit = branch.object?.sha;
        if (branch.ref !== 'refs/heads/main' || branch.object?.type !== 'commit' || !shaPattern.test(commit)) throw Error('Invalid release commit.');
        const file = await (await get('/contents/IdleTK-Browser-Meter/manifest.json?ref='+commit)).json();
        if (file.type !== 'file' || file.encoding !== 'base64') throw Error('Invalid release manifest.');
        version = JSON.parse(new TextDecoder().decode(Uint8Array.fromBase64(file.content))).version;
        if (!newer(version,running)) return;
        const metadata = await (await get('/contents/IdleTK-Browser-Meter.zip?ref='+commit,'application/vnd.github.object+json')).json();
        if (metadata.type !== 'file' || !shaPattern.test(metadata.sha) || !Number.isSafeInteger(metadata.size) || metadata.size < 1 || metadata.size > limit) throw Error('Invalid release package.');
        const blob = await (await get('/git/blobs/'+metadata.sha,'application/vnd.github.raw+json')).blob();
        if (blob.size !== metadata.size) throw Error('Release package size mismatch.');
        const zip = new Uint8Array(await blob.arrayBuffer()).toBase64();
        const result = await chrome.runtime.sendNativeMessage('com.rdchris.idletk_updater',{version,zip});
        if (result?.version !== version) throw Error(result?.error || 'Update helper failed.');
      }
      if (preparingReload) return;
      preparingReload = true;
      try {
        await prepareExtensionReload(version, '', false);
        chrome.runtime.reload();
      } catch (error) {
        preparingReload = false;
        throw error;
      }
    } catch (error) {
      console.warn('Automatic companion update:', error.message);
    } finally { checking = false; }
  }
  const schedule = () => chrome.alarms.create(alarmName,{periodInMinutes:15});
  chrome.runtime.onInstalled.addListener(schedule);
  chrome.runtime.onStartup.addListener(schedule);
  chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === alarmName) return checkPublishedUpdate(); });
})();

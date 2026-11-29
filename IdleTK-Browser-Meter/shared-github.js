const huntRepo = 'https://api.github.com/repos/rdchris/idletk';
const huntBranch = 'hunt-data';
const huntBatchDirectory = 'sentry-batches';
const shareAlarm = 'idletk-hunt-sharing';

async function huntApi(token, path, options = {}) {
  const response = await fetch(huntRepo + path, {
    ...options, redirect: 'error', cache: 'no-store', credentials: 'omit',
    signal: AbortSignal.timeout(25000),
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }
  });
  if (!response.ok) {
    const detail = { 401: 'token expired or invalid', 403: 'permission or API rate limit', 404: 'check repository access and hunt-data branch' };
    const error = Error('GitHub ' + response.status + (detail[response.status] ? ' — ' + detail[response.status] : ''));
    error.status = response.status;
    throw error;
  }
  return response.json();
}

async function huntDigest(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
}
function huntBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x4000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
  return btoa(binary);
}
async function downloadHuntBlob(token, sha, hash) {
  const blob = await huntApi(token, '/git/blobs/' + sha);
  if (blob.encoding !== 'base64') throw Error('Unknown hunt batch encoding');
  const bytes = Uint8Array.from(atob(blob.content), c => c.charCodeAt(0));
  if (await huntDigest(bytes) !== hash) throw Error('Hunt batch checksum mismatch');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

async function pushHuntBatch(token, rows) {
  const bytes = new TextEncoder().encode(shareHeader + rows.map(r => r.line).join(''));
  const hash = await huntDigest(bytes);
  const path = '/contents/' + huntBatchDirectory + '/' + hash.slice(0, 2) + '/' + hash + '.ndjson';
  if (!await shareState(['received', hash])) {
    try {
      await huntApi(token, path, { method: 'PUT', body: JSON.stringify({
        branch: huntBranch, message: 'Archive ' + rows.length + ' hunt records', content: huntBase64(bytes)
      }) });
    } catch (error) {
      if (![409, 422].includes(error.status)) throw error;
      // A lost acknowledgement can leave an identical immutable file on GitHub.
      let file;
      try { file = await huntApi(token, path + '?ref=' + huntBranch) }
      catch (lookup) { if (lookup.status === 404) throw error; throw lookup }
      await downloadHuntBlob(token, file.sha, hash);
    }
  }
  await shareAck(rows, hash);
}

async function pullHuntBatches(token, budget) {
  const root = await huntApi(token, '/git/trees/' + huntBranch);
  if (root.truncated) throw Error('Incomplete hunt-data directory listing');
  if (root.sha === await shareState('tree')) return { pulled: 0, more: false };
  const batches = root.tree.find(entry => entry.type === 'tree' && entry.path === huntBatchDirectory);
  let pulled = 0;
  if (batches) {
    const groups = await huntApi(token, '/git/trees/' + batches.sha);
    if (groups.truncated) throw Error('Incomplete hunt batch directory listing');
    for (const group of groups.tree) {
      if (group.type !== 'tree' || !/^[a-f0-9]{2}$/.test(group.path)) continue;
      const groupKey = ['directory', group.path];
      if (await shareState(groupKey) === group.sha) continue;
      const files = await huntApi(token, '/git/trees/' + group.sha);
      if (files.truncated) throw Error('Incomplete hunt batch listing');
      for (const file of files.tree) {
        if (file.type !== 'blob' || !/^[a-f0-9]{64}\.ndjson$/.test(file.path)) continue;
        const hash = file.path.slice(0, 64);
        if (await shareState(['received', hash])) continue;
        if (pulled >= budget) return { pulled, more: true };
        await applyShareBatch(await downloadHuntBlob(token, file.sha, hash), hash);
        pulled++;
      }
      await shareState(groupKey, group.sha);
    }
  }
  await shareState('tree', root.sha);
  return { pulled, more: false };
}

async function checkHuntRepository(token) {
  if (!(await huntApi(token, '')).private) throw Error('Sharing requires a private rdchris/idletk repository');
}

async function syncSharedHunts() {
  return navigator.locks.request(shareAlarm, { ifAvailable: true }, async lock => {
    if (!lock) return;
    const { huntShareToken: token } = await chrome.storage.local.get('huntShareToken');
    if (!token) return;
    try {
      await checkHuntRepository(token);
      await backfillShareQueue();
      let sent = 0, more = false;
      for (let i = 0; i < 8; i++) {
        const rows = await sharePending();
        if (!rows.length) break;
        await pushHuntBatch(token, rows);
        sent += rows.length;
      }
      if (sent) more = (await sharePending(1)).length > 0;
      const download = await pullHuntBatches(token, 12);
      const text = 'Sent ' + sent + ' records and received ' + download.pulled + ' batches. ' +
        (more || download.more ? 'Catching up.' : 'Up to date.');
      await chrome.storage.local.set({ huntShareStatus: { time: Date.now(), text } });
      if (more || download.more) await chrome.alarms.create(shareAlarm + '-continue', { delayInMinutes: 1 });
    } catch (error) {
      await chrome.storage.local.set({ huntShareStatus: { time: Date.now(), text: error.message + '. Pending records will retry.' } });
    }
  });
}

async function scheduleHuntSharing() {
  const { huntShareToken } = await chrome.storage.local.get('huntShareToken');
  if (huntShareToken && !await chrome.alarms.get(shareAlarm)) await chrome.alarms.create(shareAlarm, { periodInMinutes: 5 });
}
if (chrome.alarms && chrome.storage) {
  chrome.runtime.onInstalled.addListener(scheduleHuntSharing);
  chrome.runtime.onStartup.addListener(scheduleHuntSharing);
  chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === shareAlarm || alarm.name === shareAlarm + '-continue') return syncSharedHunts();
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'sync-private-hunts' || sender.id !== chrome.runtime.id) return;
    scheduleHuntSharing().then(syncSharedHunts).then(() => reply(true), () => reply(false));
    return true;
  });
}

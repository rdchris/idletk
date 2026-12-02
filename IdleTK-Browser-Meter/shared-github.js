const githubApi = 'https://api.github.com';
const huntRepository = '/repos/rdchris/idletk-sonia-hunts';
const huntRepositoryId = 1481061650;
const huntBatchDirectory = 'sonia-hunt-batches';
const shareAlarm = 'idletk-private-github-sync';
const continueShareAlarm = shareAlarm + '-continue';
let activeHuntSync;

async function huntApi(connection, path, options = {}) {
  const timeout = AbortSignal.timeout(25000);
  const response = await fetch(githubApi + path, {
    ...options, redirect: 'error', cache: 'no-store', credentials: 'omit',
    signal: connection.signal ? AbortSignal.any([timeout, connection.signal]) : timeout,
    headers: { Authorization: 'Bearer ' + connection.token, Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2026-03-10', 'Content-Type': 'application/json' }
  });
  if (!response.ok) {
    const details = { 401: 'check the token and its expiration', 403: 'check Contents and Administration token permissions or the API rate limit',
      404: 'check that the token has access to rdchris/idletk-sonia-hunts', 429: 'rate limit reached' };
    const error = Error('GitHub ' + response.status + (details[response.status] ? ' · ' + details[response.status] : ''));
    error.status = response.status;
    throw error;
  }
  return options.method === 'PUT' ? undefined : response.json();
}

async function checkHuntRepository(connection) {
  const repo = await huntApi(connection, huntRepository);
  if (repo.id !== huntRepositoryId || repo.private !== true || repo.visibility !== 'private' || repo.owner?.type !== 'User' ||
      repo.fork || repo.archived || repo.disabled) {
    throw Error('Sync requires the private rdchris/idletk-sonia-hunts repository');
  }
  const [user, collaborators, invitations, keys] = await Promise.all([
    huntApi(connection, '/user'),
    huntApi(connection, huntRepository + '/collaborators?per_page=2'),
    huntApi(connection, huntRepository + '/invitations?per_page=1'),
    huntApi(connection, huntRepository + '/keys?per_page=1')
  ]);
  if (!Number.isInteger(user.id) || user.id !== repo.owner.id) {
    throw Error('Use a token from the GitHub account that owns the hunt archive');
  }
  if (!Array.isArray(collaborators) || collaborators.some(member => member.id !== user.id) ||
      !Array.isArray(invitations) || invitations.length || !Array.isArray(keys) || keys.length) {
    throw Error('The hunt archive must have no other collaborators, invitations, or deploy keys');
  }
  if (!repo.default_branch) throw Error('Initialize the GitHub repository with a README');
  return repo.default_branch;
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
async function decodeHuntBatch(blob, hash) {
  if (blob.encoding !== 'base64') throw Error('Unknown hunt batch encoding');
  const bytes = Uint8Array.from(atob(blob.content), c => c.charCodeAt(0));
  if (await huntDigest(bytes) !== hash) throw Error('Hunt batch checksum mismatch');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
function githubShareKey(connection, ...parts) {
  return ['github', huntRepositoryId, connection.branch, ...parts];
}

async function pushHuntBatch(connection, rows) {
  const bytes = new TextEncoder().encode(shareHeader + rows.map(r => r.line).join(''));
  const hash = await huntDigest(bytes);
  const file = huntBatchDirectory + '/' + hash.slice(0, 2) + '/' + hash + '.ndjson';
  const path = huntRepository + '/contents/' + file;
  const receipt = githubShareKey(connection, 'received', hash);
  if (!await shareState(receipt)) {
    try {
      await huntApi(connection, path, { method: 'PUT', body: JSON.stringify({
        branch: connection.branch, message: 'Archive ' + rows.length + ' hunt records',
        content: huntBase64(bytes)
      }) });
    } catch (error) {
      if (![409, 422].includes(error.status)) throw error;
      // Another device or an interrupted response can leave the immutable file in place.
      let existing;
      try { existing = await huntApi(connection, path + '?ref=' + encodeURIComponent(connection.branch)) }
      catch (lookup) { if (lookup.status === 404) throw error; throw lookup }
      await downloadHuntBlob(connection, existing.sha, hash);
    }
  }
  await shareAck(rows, receipt);
}

async function downloadHuntBlob(connection, sha, hash) {
  const blob = await huntApi(connection, huntRepository + '/git/blobs/' + sha);
  return decodeHuntBatch(blob, hash);
}

async function huntTree(connection, ref) {
  const tree = await huntApi(connection, huntRepository + '/git/trees/' + encodeURIComponent(ref));
  if (tree.truncated) throw Error('Incomplete GitHub hunt directory listing');
  return tree;
}

async function pullHuntBatches(connection, budget) {
  const root = await huntTree(connection, connection.branch), treeKey = githubShareKey(connection, 'tree');
  if (root.sha === await shareState(treeKey)) return { pulled: 0, more: false };
  const directory = root.tree.find(entry => entry.type === 'tree' && entry.path === huntBatchDirectory);
  let pulled = 0;
  if (directory) {
    const groups = await huntTree(connection, directory.sha);
    for (const group of groups.tree) {
      if (group.type !== 'tree' || !/^[a-f0-9]{2}$/.test(group.path)) continue;
      const groupKey = githubShareKey(connection, 'directory', group.path);
      if (group.sha === await shareState(groupKey)) continue;
      const files = await huntTree(connection, group.sha);
      for (const file of files.tree) {
        if (file.type !== 'blob' || !/^[a-f0-9]{64}\.ndjson$/.test(file.path)) continue;
        const hash = file.path.slice(0, 64), receipt = githubShareKey(connection, 'received', hash);
        if (await shareState(receipt)) continue;
        if (pulled >= budget) return { pulled, more: true };
        await applyShareBatch(await downloadHuntBlob(connection, file.sha, hash), receipt);
        pulled++;
      }
      await shareState(groupKey, group.sha);
    }
  }
  await shareState(treeKey, root.sha);
  return { pulled, more: false };
}

async function syncPrivateHunts() {
  return navigator.locks.request(shareAlarm, { ifAvailable: true }, async lock => {
    if (!lock) return;
    const { privateGitHubHuntToken: token } = await chrome.storage.local.get('privateGitHubHuntToken');
    if (!token?.startsWith('github_pat_')) return;
    const controller = new AbortController();
    activeHuntSync = controller;
    const connection = { token, signal: controller.signal };
    try {
      connection.branch = await checkHuntRepository(connection);
      await backfillShareQueue([huntRepositoryId, connection.branch]);
      let sent = 0, more = false;
      for (let i = 0; i < 8; i++) {
        const batch = await sharePending();
        connection.signal.throwIfAborted();
        if (batch.rows.length) await pushHuntBatch(connection, batch.rows);
        sent += batch.rows.length;
        more = batch.more;
        if (!more) break;
      }
      const download = await pullHuntBatches(connection, 12);
      connection.signal.throwIfAborted();
      const text = 'Sent ' + sent + ' records and received ' + download.pulled + ' batches. ' +
        (more || download.more ? 'Catching up.' : 'Up to date.');
      await chrome.storage.local.set({ privateGitHubHuntStatus: { time: Date.now(), text } });
      if (more || download.more) await chrome.alarms.create(continueShareAlarm, { delayInMinutes: 1 });
    } catch (error) {
      if (!connection.signal.aborted) {
        await chrome.storage.local.set({ privateGitHubHuntStatus: { time: Date.now(), text: error.message + '. Sync will retry.' } });
      }
    } finally {
      activeHuntSync = undefined;
    }
  });
}

async function scheduleHuntSharing() {
  const { privateGitHubHuntToken } = await chrome.storage.local.get('privateGitHubHuntToken');
  if (privateGitHubHuntToken && !await chrome.alarms.get(shareAlarm)) await chrome.alarms.create(shareAlarm, { periodInMinutes: 5 });
}
if (chrome.alarms && chrome.storage) {
  chrome.runtime.onInstalled.addListener(async () => {
    await Promise.all([
      chrome.storage.local.remove(['huntShareToken', 'huntShareStatus', 'privateHuntSync', 'privateHuntStatus']),
      chrome.alarms.clear('idletk-private-hunt-sync'),
      chrome.alarms.clear('idletk-private-hunt-sync-continue'),
      chrome.alarms.clear('idletk-hunt-sharing'),
      chrome.alarms.clear('idletk-hunt-sharing-continue')
    ]);
    await scheduleHuntSharing();
  });
  chrome.runtime.onStartup.addListener(scheduleHuntSharing);
  chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === shareAlarm || alarm.name === continueShareAlarm) return syncPrivateHunts();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.privateGitHubHuntToken) activeHuntSync?.abort();
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'sync-private-hunts' || sender.id !== chrome.runtime.id) return;
    scheduleHuntSharing().then(syncPrivateHunts).then(() => reply(true), () => reply(false));
    return true;
  });
}

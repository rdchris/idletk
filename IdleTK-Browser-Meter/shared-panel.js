const shareElement = id => document.getElementById(id);
const shareMessage = text => { shareElement('shareResult').textContent = text };
const shareOrigin = { origins: ['https://api.github.com/*'] };

async function mirrorNamedSnapshots() {
  const items = JSON.parse(localStorage.getItem('idletk-ledger-hunts-v1') || '[]');
  await saveSharedSnapshots(items);
}

async function refreshSharePanel() {
  const { huntShareToken: token, huntShareStatus: status } = await chrome.storage.local.get(['huntShareToken', 'huntShareStatus']);
  shareElement('shareConnect').hidden = !!token;
  shareElement('shareActions').hidden = !token;
  if (token && status) shareMessage(new Date(status.time).toLocaleString() + ' · ' + status.text);
  else shareMessage(token ? 'Connected. First sync pending.' : 'Sharing is off on this profile.');
}

async function listSharedSnapshots() {
  const picker = shareElement('shareSnapshots'), previous = picker.value;
  const summaries = [];
  await scanArchive('sharedSnapshots', null, row => summaries.push([row.id, row.name]));
  picker.replaceChildren(new Option('Select a snapshot', ''), ...summaries.sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => new Option(name, id)));
  picker.value = previous;
  shareElement('shareSnapshotTools').hidden = !summaries.length;
}
async function displaySharedSnapshot() {
  const id = shareElement('shareSnapshots').value, target = shareElement('shareSnapshotReport');
  target.replaceChildren();
  if (!id) return;
  const db = await archiveDB();
  const row = await shareTransaction(db, 'sharedSnapshots', 'readonly', (tx, result) => {
    const q = tx.objectStore('sharedSnapshots').get(id); q.onsuccess = () => result(q.result);
  });
  if (!row || shareElement('shareSnapshots').value !== id) return;
  const meta = document.createElement('p');
  meta.textContent = [row.cave, row.room, (Number(row.elapsed || 0) / 60000).toFixed(1) + ' minutes', 'Sentry time ' + formatSentryPercent(sentryPercent(snapshotSentryMs(row), row.elapsed))].filter(Boolean).join(' · ');
  const save = document.createElement('button');
  save.textContent = 'Download full snapshot';
  save.onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(row)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'IdleTK-snapshot-' + row.id + '.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  target.append(meta, save);
  const byActor = new Map();
  for (const entry of row.rows) if (entry.side === 'Outgoing') byActor.set(entry.actor, (byActor.get(entry.actor) || 0) + entry.damage);
  metricTable(target, ['Character', 'Total damage'], [...byActor].sort((a, b) => b[1] - a[1]).map(([actor, damage]) => [actor, damage.toLocaleString()]));
}

function requestHuntSync() {
  return chrome.runtime.sendMessage({ type: 'sync-private-hunts' });
}
shareElement('shareConnect').onsubmit = async event => {
  event.preventDefault();
  const input = shareElement('shareToken'), token = input.value.trim();
  try {
    if (!token || !await chrome.permissions.request(shareOrigin)) { shareMessage('GitHub access is required to connect.'); return }
    await chrome.storage.local.set({ huntShareToken: token, huntShareStatus: { time: Date.now(), text: 'Connecting…' } });
    input.value = '';
    await mirrorNamedSnapshots();
    await requestHuntSync();
    await refreshSharePanel();
  } catch (error) { shareMessage(error.message) }
};
shareElement('shareNow').onclick = async () => {
  const button = shareElement('shareNow'); button.disabled = true;
  try { shareMessage('Syncing…'); await mirrorNamedSnapshots(); await requestHuntSync(); await refreshSharePanel(); await listSharedSnapshots() }
  catch (error) { shareMessage(error.message) }
  finally { button.disabled = false }
};
shareElement('shareOff').onclick = async () => {
  try {
    await chrome.storage.local.remove(['huntShareToken', 'huntShareStatus']);
    await chrome.permissions.remove(shareOrigin);
    await chrome.alarms.clear('idletk-hunt-sharing');
    await chrome.alarms.clear('idletk-hunt-sharing-continue');
    await refreshSharePanel();
  } catch (error) { shareMessage(error.message) }
};
shareElement('shareSnapshots').onchange = () => displaySharedSnapshot().catch(e => shareMessage(e.message));
shareElement('backups').addEventListener('toggle', () => {
  if (shareElement('backups').open) listSharedSnapshots().catch(e => shareMessage(e.message));
});
if (globalThis.chrome?.storage) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.huntShareToken || changes.huntShareStatus)) {
      refreshSharePanel().catch(e => shareMessage(e.message));
      if (shareElement('backups').open) listSharedSnapshots().catch(e => shareMessage(e.message));
    }
  });
  mirrorNamedSnapshots().then(listSharedSnapshots).catch(e => shareMessage(e.message));
  refreshSharePanel().catch(e => shareMessage(e.message));
}

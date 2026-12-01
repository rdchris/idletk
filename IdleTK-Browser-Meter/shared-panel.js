const shareElement = id => document.getElementById(id);
const shareMessage = text => { shareElement('shareResult').textContent = text };
const shareOrigin = { origins: ['https://gitlab.com/*'] };

async function refreshSharePanel() {
  const { privateHuntSync: connection, privateHuntStatus: status } = await chrome.storage.local.get(['privateHuntSync', 'privateHuntStatus']);
  shareElement('shareConnect').hidden = !!connection;
  shareElement('shareActions').hidden = !connection;
  if (connection && status) shareMessage(new Date(status.time).toLocaleString() + ' · Project ' + connection.projectId + ' · ' + status.text);
  else shareMessage(connection ? 'First sync pending.' : 'Private sync is off on this Chrome profile.');
}

async function requestHuntSync() {
  if (!await chrome.runtime.sendMessage({ type: 'sync-private-hunts' })) throw Error('Could not start sync. Try Sync now.');
}
shareElement('shareConnect').onsubmit = async event => {
  event.preventDefault();
  const input = shareElement('shareToken'), token = input.value.trim();
  const projectId = shareElement('shareProject').value.trim(), button = shareElement('shareSubmit');
  if (!/^[1-9]\d*$/.test(projectId) || !token) { shareMessage('Enter the numeric GitLab project ID and a token.'); return }
  button.disabled = true;
  try {
    if (!await chrome.permissions.request(shareOrigin)) { shareMessage('GitLab access is required to connect.'); return }
    await chrome.storage.local.set({
      privateHuntSync: { projectId, token },
      privateHuntStatus: { time: Date.now(), text: 'Checking project access…' }
    });
    input.value = '';
    await requestHuntSync();
    await refreshSharePanel();
  } catch (error) { shareMessage(error.message) }
  finally { button.disabled = false }
};
shareElement('shareNow').onclick = async () => {
  const button = shareElement('shareNow'); button.disabled = true;
  try { shareMessage('Syncing…'); await requestHuntSync(); await refreshSharePanel() }
  catch (error) { shareMessage(error.message) }
  finally { button.disabled = false }
};
shareElement('shareOff').onclick = async () => {
  try {
    await chrome.storage.local.remove(['privateHuntSync', 'privateHuntStatus']);
    await chrome.permissions.remove(shareOrigin);
    await chrome.alarms.clear('idletk-private-hunt-sync');
    await chrome.alarms.clear('idletk-private-hunt-sync-continue');
    await refreshSharePanel();
  } catch (error) { shareMessage(error.message) }
};
if (globalThis.chrome?.storage) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.privateHuntSync || changes.privateHuntStatus)) {
      refreshSharePanel().catch(e => shareMessage(e.message));
    }
  });
  refreshSharePanel().catch(e => shareMessage(e.message));
}

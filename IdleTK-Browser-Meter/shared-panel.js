const shareElement = id => document.getElementById(id);
const shareMessage = text => { shareElement('shareResult').textContent = text };
const shareOrigin = { origins: ['https://api.github.com/*'] };

async function refreshSharePanel() {
  const { huntShareToken: token, huntShareStatus: status } = await chrome.storage.local.get(['huntShareToken', 'huntShareStatus']);
  shareElement('shareConnect').hidden = !!token;
  shareElement('shareActions').hidden = !token;
  if (token && status) shareMessage(new Date(status.time).toLocaleString() + ' · ' + status.text);
  else shareMessage(token ? 'Connected. First sync pending.' : 'Sharing is off on this profile.');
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
    await requestHuntSync();
    await refreshSharePanel();
  } catch (error) { shareMessage(error.message) }
};
shareElement('shareNow').onclick = async () => {
  const button = shareElement('shareNow'); button.disabled = true;
  try { shareMessage('Syncing…'); await requestHuntSync(); await refreshSharePanel() }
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
if (globalThis.chrome?.storage) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.huntShareToken || changes.huntShareStatus)) {
      refreshSharePanel().catch(e => shareMessage(e.message));
    }
  });
  refreshSharePanel().catch(e => shareMessage(e.message));
}

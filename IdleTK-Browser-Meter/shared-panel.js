const shareElement = id => document.getElementById(id);
const shareMessage = text => { shareElement('shareResult').textContent = text };
const shareOrigin = { origins: ['https://api.github.com/*'] };

async function refreshSharePanel() {
  const { privateGitHubHuntToken: token, privateGitHubHuntStatus: status } = await chrome.storage.local.get(['privateGitHubHuntToken', 'privateGitHubHuntStatus']);
  shareElement('shareConnect').hidden = !!token;
  shareElement('shareActions').hidden = !token;
  if (token && status) shareMessage(new Date(status.time).toLocaleString() + ' · ' + status.text);
  else shareMessage(token ? 'First sync pending.' : 'Private sync is off on this Chrome profile.');
}

async function requestHuntSync() {
  if (!await chrome.runtime.sendMessage({ type: 'sync-private-hunts' })) throw Error('Could not start sync. Try Sync now.');
}
shareElement('shareConnect').onsubmit = async event => {
  event.preventDefault();
  const input = shareElement('shareToken'), token = input.value.trim();
  const button = shareElement('shareSubmit');
  if (!token.startsWith('github_pat_')) { shareMessage('Enter a fine-grained GitHub personal access token.'); return }
  button.disabled = true;
  try {
    if (!await chrome.permissions.request(shareOrigin)) { shareMessage('GitHub access is required to connect.'); return }
    await chrome.storage.local.set({
      privateGitHubHuntToken: token,
      privateGitHubHuntStatus: { time: Date.now(), text: 'Checking repository access…' }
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
    await chrome.storage.local.remove(['privateGitHubHuntToken', 'privateGitHubHuntStatus']);
    await chrome.permissions.remove(shareOrigin);
    await chrome.alarms.clear('idletk-private-github-sync');
    await chrome.alarms.clear('idletk-private-github-sync-continue');
    await refreshSharePanel();
  } catch (error) { shareMessage(error.message) }
};
if (globalThis.chrome?.storage) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.privateGitHubHuntToken || changes.privateGitHubHuntStatus)) {
      refreshSharePanel().catch(e => shareMessage(e.message));
    }
  });
  refreshSharePanel().catch(e => shareMessage(e.message));
}

// Chrome can replace an extension document with New Tab while keeping its tab and window IDs.
const screenKey = tabId => 'open-ledger-screen:' + tabId;
const ledgerPages = new Set(['meter.html', 'archive.html'].map(page => chrome.runtime.getURL(page)));
const isLedgerPage = url => typeof url === 'string' && ledgerPages.has(url.split(/[?#]/, 1)[0]);
const reloadPlaceholders = new Set(['chrome://newtab/', 'chrome://new-tab-page/', 'about:blank']);

function forgetScreen(tabId) {
  const key = screenKey(tabId);
  return Promise.all([chrome.storage.local.remove(key), chrome.storage.session.remove(key)]);
}

async function trackScreen(tabId, change, tab) {
  if (!change.url && change.status !== 'complete') return;
  const key = screenKey(tabId);
  const url = change.url || tab.url;
  if (isLedgerPage(url)) {
    await Promise.all([
      chrome.storage.local.set({[key]: {windowId: tab.windowId, url}}),
      chrome.storage.session.set({[key]: true})
    ]);
  } else if (change.status === 'complete' && (await chrome.storage.session.get(key))[key]) {
    // Session storage clears on extension reload. Only forget ordinary navigation away.
    await forgetScreen(tabId);
  }
}

async function refreshOpenScreens() {
  const pages = (await chrome.debugger.getTargets()).filter(target =>
    target.type === 'page' && Number.isInteger(target.tabId) &&
    (isLedgerPage(target.url) || reloadPlaceholders.has(target.url)));
  const saved = await chrome.storage.local.get(pages.map(page => screenKey(page.tabId)));
  await Promise.all(pages.map(async page => {
    try {
      const tab = await chrome.tabs.get(page.tabId);
      if (tab.pendingUrl && tab.pendingUrl !== page.url) return;
      if (isLedgerPage(page.url) && tab.url === page.url) {
        await chrome.tabs.reload(tab.id);
        return;
      }
      const screen = saved[screenKey(tab.id)];
      if (reloadPlaceholders.has(page.url) && screen?.windowId === tab.windowId && isLedgerPage(screen.url)) {
        await chrome.tabs.update(tab.id, {url: screen.url});
      }
    } catch {
      // A tab can close between enumerating it and refreshing it.
    }
  }));
}

chrome.tabs.onUpdated.addListener(trackScreen);
chrome.tabs.onRemoved.addListener(forgetScreen);
chrome.runtime.onInstalled.addListener(details => {
  if (details.reason === 'update') return refreshOpenScreens();
});

// Pick up a newly installed unpacked build between uses of the meter.
if (chrome.alarms) {
  const updateAlarm = 'check-installed-meter-version';
  const scheduleCheck = () => chrome.alarms.create(updateAlarm, {periodInMinutes: 5});
  chrome.runtime.onInstalled.addListener(scheduleCheck);
  chrome.runtime.onStartup.addListener(scheduleCheck);
  chrome.alarms.onAlarm.addListener(async alarm => {
    if (alarm.name !== updateAlarm) return;
    try {
      const response = await fetch(chrome.runtime.getURL('manifest.json'), {cache: 'no-store'});
      if (!response.ok) return;
      const installed = await response.json();
      if (!installed.version || installed.version === chrome.runtime.getManifest().version) return;
      const tabs = await chrome.runtime.getContexts({contextTypes: ['TAB']});
      if (tabs.some(tab => isLedgerPage(tab.documentUrl))) return;
      const targets = await chrome.debugger.getTargets();
      if (targets.some(t => t.attached && t.url?.startsWith('https://play.idletk.com/'))) return;
      chrome.runtime.reload();
    } catch {
      // A checkout may still be writing files. The next alarm retries.
    }
  });
}

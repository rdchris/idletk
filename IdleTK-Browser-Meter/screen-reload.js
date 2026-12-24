// Chrome can replace an extension document with New Tab while keeping its tab and window IDs.
const screenKey = tabId => 'open-ledger-screen:' + tabId;
const ledgerPages = new Set(['meter.html', 'archive.html'].map(page => chrome.runtime.getURL(page)));
const isLedgerPage = url => typeof url === 'string' && ledgerPages.has(url.split(/[?#]/, 1)[0]);
const reloadPlaceholders = new Set(['chrome://newtab/', 'chrome://new-tab-page/', 'about:blank']);
const updateHandoffKey = 'extension-update-handoff';
const idleTkOrigin = 'https://play.idletk.com/';
function isIdleTkGame(url) {
  return url?.startsWith(idleTkOrigin) && new URL(url).pathname !== '/app.min.js';
}
let preparingReload = false;

function boundGameTab(url) {
  if (!isLedgerPage(url) || url.split(/[?#]/, 1)[0] !== chrome.runtime.getURL('meter.html')) return null;
  const id = Number(new URL(url).searchParams.get('tab'));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function reconnectUrl(url, nonce, rememberView) {
  const screen = new URL(url);
  if (!rememberView) {
    screen.searchParams.delete('view');
    screen.searchParams.delete('board');
    screen.hash = '';
  }
  screen.searchParams.delete('updateResume');
  if (nonce) screen.searchParams.set('updateResume', nonce);
  return screen.href;
}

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

async function refreshOpenScreens(handoff) {
  const pages = (await chrome.debugger.getTargets()).filter(target =>
    target.type === 'page' && Number.isInteger(target.tabId) &&
    (isLedgerPage(target.url) || reloadPlaceholders.has(target.url)));
  const saved = await chrome.storage.local.get(pages.map(page => screenKey(page.tabId)));
  const reconnect = new Set(handoff?.gameTabs);
  for (const page of pages) {
    try {
      const tab = await chrome.tabs.get(page.tabId);
      if (tab.pendingUrl && tab.pendingUrl !== page.url) continue;
      const screen = saved[screenKey(tab.id)];
      const alreadyOpen = isLedgerPage(page.url) && tab.url === page.url;
      const canRestore = reloadPlaceholders.has(page.url) && screen?.windowId === tab.windowId && isLedgerPage(screen.url);
      const url = alreadyOpen ? page.url : canRestore ? screen.url : null;
      if (!url) continue;
      const gameTab = boundGameTab(url);
      if (reconnect.has(gameTab)) {
        await chrome.tabs.update(tab.id, {url: reconnectUrl(url, handoff.nonce, handoff.rememberView)});
        reconnect.delete(gameTab);
      } else if (handoff && url.split(/[?#]/, 1)[0] === chrome.runtime.getURL('meter.html')) {
        await chrome.tabs.update(tab.id, {url: reconnectUrl(url, null, handoff.rememberView)});
      } else if (alreadyOpen) {
        await chrome.tabs.reload(tab.id);
      } else {
        await chrome.tabs.update(tab.id, {url});
      }
    } catch {
      // A tab can close between enumerating it and refreshing it.
    }
  }
  for (const gameTab of reconnect) {
    const url = handoff.meterUrls[gameTab] || chrome.runtime.getURL('meter.html') + '?tab=' + gameTab;
    await chrome.windows.create({url: reconnectUrl(url, handoff.nonce, handoff.rememberView), type: 'popup', focused: false, width: 1240, height: 780});
  }
}

async function restoreAfterReload() {
  const handoff = (await chrome.storage.local.get(updateHandoffKey))[updateHandoffKey];
  if (!handoff) return refreshOpenScreens();
  await chrome.storage.local.remove(updateHandoffKey);
  if (handoff.expires < Date.now() || handoff.version !== chrome.runtime.getManifest().version) {
    return refreshOpenScreens();
  }
  const gameTabs = new Set((await chrome.debugger.getTargets()).filter(target =>
    target.type === 'page' && isIdleTkGame(target.url)).map(target => target.tabId));
  handoff.gameTabs = handoff.gameTabs.filter(id => gameTabs.has(id));
  await chrome.storage.session.set(Object.fromEntries(handoff.gameTabs.map(id =>
    ['extension-update-reconnect:' + id, {nonce: handoff.nonce, focus: handoff.focus === id, expires: handoff.expires}])));
  await refreshOpenScreens(handoff);
}

async function prepareExtensionReload(version, sourceUrl, rememberView) {
  const paused = [];
  try {
    const response = await fetch(chrome.runtime.getURL('manifest.json'), {cache: 'no-store'});
    if (!response.ok || (await response.json()).version !== version) throw Error('The installed version changed. Try Update again.');
    const targets = await chrome.debugger.getTargets();
    const games = targets.filter(target => target.type === 'page' && Number.isInteger(target.tabId) &&
      isIdleTkGame(target.url));
    const activeGames = new Set(games.map(game => game.tabId));
    const contexts = await chrome.runtime.getContexts({contextTypes: ['TAB']});
    const meters = contexts.filter(context => context.frameId === 0 && boundGameTab(context.documentUrl));
    const meterUrls = Object.fromEntries(meters.map(meter => [boundGameTab(meter.documentUrl), meter.documentUrl]));
    const toReconnect = new Set();
    for (const meter of meters) {
      paused.push(meter.tabId);
      const result = await chrome.runtime.sendMessage({type: 'pause-for-extension-update', meterTabId: meter.tabId});
      if (!result || result.error) throw Error(result?.error || 'The meter could not save its capture for the update.');
      const gameTab = boundGameTab(meter.documentUrl);
      if (result.reconnect && activeGames.has(gameTab)) toReconnect.add(gameTab);
    }
    let focus = boundGameTab(sourceUrl);
    if (!activeGames.has(focus)) {
      const gameTabs = await Promise.all(games.map(game => chrome.tabs.get(game.tabId).catch(() => null)));
      focus = gameTabs.filter(Boolean).sort((a, b) => b.lastAccessed - a.lastAccessed)[0]?.id;
    }
    if (focus) toReconnect.add(focus);
    await chrome.storage.local.set({[updateHandoffKey]: {
      version, focus, rememberView, gameTabs: [...toReconnect], meterUrls, nonce: crypto.randomUUID(), expires: Date.now() + 120000
    }});
  } catch (error) {
    await Promise.allSettled(paused.map(meterTabId =>
      chrome.runtime.sendMessage({type: 'cancel-extension-update', meterTabId})));
    throw error;
  }
}

chrome.tabs.onUpdated.addListener(trackScreen);
chrome.tabs.onRemoved.addListener(forgetScreen);
chrome.runtime.onInstalled.addListener(details => {
  if (details.reason === 'update') return restoreAfterReload();
});
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== 'reload-extension-update' || sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 || !isLedgerPage(sender.url) || typeof message.version !== 'string') return;
  if (preparingReload) {
    reply({error: 'An extension update is already running.'});
    return;
  }
  preparingReload = true;
  prepareExtensionReload(message.version, sender.url, message.rememberView === true).then(() => {
    reply({ok: true});
    chrome.runtime.reload();
  }, error => {
    preparingReload = false;
    reply({error: error.message});
  });
  return true;
});

// Pick up a newly installed unpacked build between uses of the meter.
if (chrome.alarms && (typeof localBeta==='undefined'||!localBeta)) {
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
      if (targets.some(t => t.attached && isIdleTkGame(t.url))) return;
      chrome.runtime.reload();
    } catch {
      // A checkout may still be writing files. The next alarm retries.
    }
  });
}

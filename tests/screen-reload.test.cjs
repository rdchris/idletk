const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../IdleTK-Browser-Meter/screen-reload.js'), 'utf8');
const base = 'chrome-extension://ledger/';
function storage() {
  const data = new Map();
  return {
    async get(keys) {
      return Object.fromEntries([].concat(keys).filter(key => data.has(key)).map(key => [key, data.get(key)]));
    },
    async set(values) { for (const [key, value] of Object.entries(values)) data.set(key, value); },
    async remove(key) { data.delete(key); }
  };
}

function worker(tabs, local = storage(), pause = {reconnect: true}) {
  const calls = [], events = {};
  const session = storage();
  const listener = name => ({addListener(fn) { events[name] = fn; }});
  const fetch = async () => ({ok: true, json: async () => ({version: '1.74.216'})});
  vm.runInNewContext(source, {URL, crypto, fetch, chrome: {
    runtime: {
      id: 'ledger', getURL: name => base + name, getManifest: () => ({version: '1.74.216'}),
      onInstalled: listener('install'), onMessage: listener('message'),
      getContexts: async () => tabs.filter(t => t.url?.startsWith(base)).map(t => ({
        tabId: t.id, frameId: 0, documentUrl: t.url
      })),
      async sendMessage(message) {
        calls.push([message.type, message.meterTabId]);
        return message.type === 'pause-for-extension-update' ? pause : undefined;
      },
      reload: () => calls.push(['extension reload'])
    },
    storage: {local, session},
    windows: {create: async options => calls.push(['open popup', options.url])},
    debugger: {getTargets: async () => tabs.map(t => ({tabId: t.id, url: t.targetUrl, type: 'page'}))},
    tabs: {
      get: async id => tabs.find(t => t.id === id), onUpdated: listener('change'), onRemoved: listener('remove'),
      update: async (id, {url}) => calls.push([id, url]), reload: async id => calls.push([id, 'reload'])
    }
  }});
  return {events, local, session, calls};
}

test('reload restores only the recorded screen in its original tab and window', async () => {
  const meter = base + 'meter.html?tab=12&view=tiers', archive = base + 'archive.html#records';
  const tabs = Array.from({length: 8}, (_, i) => ({id: i + 1, windowId: i + 20, targetUrl: 'chrome://newtab/'}));
  const first = worker(tabs);
  for (const tab of tabs.slice(0, 7)) {
    await first.events.change(tab.id, {url: tab.id % 2 ? meter : archive}, tab);
  }
  tabs[2].windowId++;
  tabs[3].targetUrl = 'https://play.idletk.com/';
  tabs[4].pendingUrl = 'https://example.com/';
  await first.events.remove(tabs[5].id);
  tabs[6].url = tabs[6].targetUrl = meter;
  const next = worker(tabs, first.local);
  for (const tab of tabs.slice(0, 2)) await next.events.change(tab.id, {status: 'complete'}, tab);
  await next.events.install({reason: 'install'});
  assert.deepEqual(next.calls, []);
  await next.events.install({reason: 'update'});
  assert.deepEqual(next.calls.sort(), [[1, meter], [2, archive], [7, 'reload']]);
});

test('ordinary navigation away retires the remembered screen before the next reload', async () => {
  const tab = {id: 9, windowId: 4, targetUrl: 'about:blank'};
  const first = worker([tab]);
  await first.events.change(tab.id, {url: base + 'archive.html#history'}, tab);
  await first.events.change(tab.id, {status: 'complete'}, tab);
  const next = worker([tab], first.local);
  await next.events.install({reason: 'update'});
  assert.deepEqual(next.calls, []);
});

function requestReload(instance, url, rememberView = false) {
  return new Promise(resolve => {
    assert.equal(instance.events.message({type: 'reload-extension-update', version: '1.74.216', rememberView},
      {id: 'ledger', frameId: 0, url}, resolve), true);
  });
}

test('a button reload saves every meter and restores capture and focus for the selected game', async () => {
  const meter = base + 'meter.html?tab=12&view=tiers';
  const game = {id: 12, windowId: 3, targetUrl: 'https://play.idletk.com/'};
  const meterTab = {id: 6, windowId: 2, url: meter, targetUrl: meter};
  const tabs = [meterTab, game];
  const first = worker(tabs);
  await first.events.change(meterTab.id, {url: meter}, meterTab);
  assert.equal((await requestReload(first, meter)).ok, true);
  assert.deepEqual(first.calls, [['pause-for-extension-update', 6], ['extension reload']]);
  const key = 'extension-update-handoff';
  const {nonce} = (await first.local.get(key))[key];
  meterTab.url = meterTab.targetUrl = 'chrome://newtab/';
  const next = worker(tabs, first.local);
  await next.events.install({reason: 'update'});
  assert.deepEqual(next.calls, [[6, base + 'meter.html?tab=12&updateResume=' + nonce]]);
  assert.equal((await next.session.get('extension-update-reconnect:12'))['extension-update-reconnect:12'].focus, true);
  assert.equal((await next.local.get(key))[key], undefined);
});

test('a failed capture save cancels preparation and leaves Chrome running', async () => {
  const meter = base + 'meter.html?tab=12';
  const first = worker([{id: 6, url: meter, targetUrl: meter}], storage(), {error: 'Could not save'});
  assert.equal((await requestReload(first, meter)).error, 'Could not save');
  assert.deepEqual(first.calls, [['pause-for-extension-update', 6], ['cancel-extension-update', 6]]);
  assert.deepEqual(await first.local.get('extension-update-handoff'), {});
});

test('a popup closed by Chrome reopens on Live Hunt for the same game', async () => {
  const meter = base + 'meter.html?tab=12&view=recent-hunts';
  const game = {id: 12, windowId: 3, targetUrl: 'https://play.idletk.com/'};
  const first = worker([{id: 6, url: meter, targetUrl: meter}, game]);
  await requestReload(first, meter);
  const key = 'extension-update-handoff';
  const {nonce} = (await first.local.get(key))[key];
  const next = worker([game], first.local);
  await next.events.install({reason: 'update'});
  assert.deepEqual(next.calls, [['open popup', base + 'meter.html?tab=12&updateResume=' + nonce]]);
});

test('Update from a disconnected meter opens Live Hunt without a reconnect token', async () => {
  const meter = base + 'meter.html?tab=12&view=leaderboard&board=power';
  const tabs = [{id: 6, url: meter, targetUrl: meter}];
  const first = worker(tabs, storage(), {reconnect:false});
  assert.equal((await requestReload(first,meter)).ok,true);
  const next = worker(tabs,first.local);
  await next.events.install({reason:'update'});
  assert.deepEqual(next.calls,[[6,base+'meter.html?tab=12']]);
});

test('remembered navigation survives an Update that recreates the popup', async () => {
  const meter = base + 'meter.html?tab=12&view=tiers';
  const game = {id: 12, targetUrl: 'https://play.idletk.com/'};
  const first = worker([{id: 6, url: meter, targetUrl: meter}, game]);
  await requestReload(first, meter, true);
  const next = worker([game], first.local);
  await next.events.install({reason: 'update'});
  assert.equal(new URL(next.calls[0][1]).searchParams.get('view'), 'tiers');
});

test('a newer raw source tab cannot steal reconnect focus from the game',async()=>{
  const meter=base+'meter.html?tab=12';
  const first=worker([{id:6,url:meter,targetUrl:meter},
    {id:12,targetUrl:'https://play.idletk.com/',lastAccessed:1},
    {id:13,targetUrl:'https://play.idletk.com/app.min.js?check=321',lastAccessed:2}]);
  await requestReload(first,base+'archive.html');
  const key='extension-update-handoff';
  const handoff=(await first.local.get(key))[key];
  assert.equal(handoff.focus,12);
  assert.deepEqual([...handoff.gameTabs],[12]);
});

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

function worker(tabs, local = storage()) {
  const calls = [], events = {};
  const listener = name => ({addListener(fn) { events[name] = fn; }});
  vm.runInNewContext(source, {chrome: {
    runtime: {getURL: name => base + name, onInstalled: listener('install')},
    storage: {local, session: storage()},
    debugger: {getTargets: async () => tabs.map(t => ({tabId: t.id, url: t.targetUrl, type: 'page'}))},
    tabs: {
      get: async id => tabs.find(t => t.id === id), onUpdated: listener('change'), onRemoved: listener('remove'),
      update: async (id, {url}) => calls.push([id, url]), reload: async id => calls.push([id, 'reload'])
    }
  }});
  return {events, local, calls};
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

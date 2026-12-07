const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, '../IdleTK-Browser-Meter/meter.js'), 'utf8');
const game = 'https://play.idletk.com';

test('closing a meter removes its tracker and reconnect recovers missed cleanup', async () => {
  const page = vm.createContext({});
  const support = readFileSync(path.join(__dirname, '../IdleTK-Browser-Meter/support.js'), 'utf8');
  const tracker = vm.runInNewContext(support + '\nbuildSupportTracker()');
  const other = 'IdleTK meter ' + crypto.randomUUID();
  page[other] = 'page-owned value';
  const calls = [];
  let close;
  const event = {addListener() {}};
  const meter = vm.createContext({
    crypto, URLSearchParams, location: {search: '?tab=17'},
    document: {getElementById: () => ({})},
    window: {addEventListener(name, handler) { if (name === 'pagehide') close = handler; }},
    pendingSegments: new Map(),
    chrome: {tabs: {getCurrent: async () => ({id: 5})}, runtime: {onMessage: event}, debugger: {
      onDetach: event, onEvent: event,
      async sendCommand(target, method, {expression}) { calls.push(method); vm.runInContext(expression, page); },
      async detach() { calls.push('detach'); }
    }}
  });
  vm.runInContext(source, meter);
  const tag = vm.runInContext('connected=true; tag', meter);
  page[tag] = tracker;
  close();
  assert.deepEqual(calls, ['Runtime.evaluate', 'detach']);
  assert.equal(Object.hasOwn(page, tag), false);
  for (let i = 0; i < 5; i++) page['IdleTK meter ' + crypto.randomUUID()] = tracker;
  vm.runInContext('(' + vm.runInContext('removeStaleTrackers.toString()', meter) + ')()', page);
  assert.deepEqual(Object.keys(page), [other]);
});

async function tryConnection(url, targets) {
  const attempts = [];
  const classes = new Map();
  const connect = {classList: {toggle(name, value) { classes.set(name, value); }}};
  const elements = {connect, disconnect: {}, status: {dataset: {}}};
  const event = {addListener() {}};
  const context = vm.createContext({
    URL, URLSearchParams, crypto, GAME_ORIGIN: game, location: {search: '?tab=17'},
    document: {getElementById: id => elements[id]}, window: {addEventListener() {}},
    endPalaceAttempt() {}, caveMaps: new Map(), roomNames: new Map(), caveTitles: new Map(), sentryMaps: new Set(), stopTimer() {},
    chrome: {
      tabs: {get: async () => ({id: 17, url}), getCurrent: async () => ({id: 5})},
      runtime: {onMessage: event},
      debugger: {
        onDetach: event, onEvent: event, getTargets: async () => targets,
        async attach({tabId}) { attempts.push(tabId); throw Error('Attachment attempted'); }
      }
    }
  });
  vm.runInContext(source, context);
  const attempt = connect.onclick();
  assert.equal(classes.get('needsConnection'), false);
  assert.equal(classes.get('connecting'), true);
  assert.equal(connect.disabled, true);
  assert.equal(elements.disconnect.disabled, true);
  assert.equal(connect.textContent, 'Connecting…');
  await attempt;
  assert.equal(classes.get('needsConnection'), true);
  assert.equal(classes.get('connecting'), false);
  assert.equal(connect.disabled, false);
  assert.equal(connect.textContent, 'Connect to IdleTK');
  assert.match(elements.status.textContent, /^Not recording · Connection stopped · /);
  return attempts;
}

test('a restored meter can attach to its original game tab when Chrome omits tab.url', async () => {
  assert.deepEqual(await tryConnection(undefined, [{type: 'page', tabId: 17, url: game}]), [17]);
  assert.deepEqual(await tryConnection(game, []), [17]);
});

test('a restored meter rejects a different tab, origin or target type', async () => {
  const wrongTargets = [
    {type: 'page', tabId: 18, url: game},
    {type: 'worker', tabId: 17, url: game},
    {type: 'page', tabId: 17, url: 'https://example.org/'}
  ];
  assert.deepEqual(await tryConnection(undefined, wrongTargets), []);
  assert.deepEqual(await tryConnection('https://example.org/', [{type: 'page', tabId: 17, url: game}]), []);
});

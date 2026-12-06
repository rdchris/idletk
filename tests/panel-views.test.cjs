const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../IdleTK-Browser-Meter/panel-views.js'), 'utf8');
const preference = 'ledger-panel-views';

function windowForPanelViews(storage = new Map()) {
  const window = new EventTarget();
  const context = vm.createContext({
    window, Event,
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    },
    document: {querySelectorAll: () => []}
  });
  vm.runInContext(source, context);
  return {
    read: () => JSON.parse(storage.get(preference) ?? 'null'),
    mode: key => context.effectivePanelView(key),
    apply: (keys, mode) => context.setPanelView(keys, mode),
    receivePreference: () => window.dispatchEvent(Object.assign(new Event('storage'), {key: preference}))
  };
}

test('Simple is the default and older explicit Detailed choices are preserved by widget', () => {
  assert.equal(windowForPanelViews().mode('combatPanel'), 'simple');
  const view = windowForPanelViews(new Map([
    ['ledger-simple-huntDashboard', 'false'],
    ['ledger-simple-combatPanel', 'true']
  ]));
  assert.equal(view.mode('huntResults'), 'detailed');
  assert.equal(view.mode('combatPanel'), 'simple');
  assert.equal(view.mode('history'), 'simple');
});

test('editing a preset starts Custom from the visible layout', () => {
  const view = windowForPanelViews();
  view.apply(['powerSnapshot', 'powerStandings'], 'detailed');
  view.apply(['powerSnapshot'], 'simple');
  assert.deepEqual(view.read(), {active: 'custom', base: 'simple', overrides: {powerStandings: 'detailed'}});
  view.apply(null, 'detailed');
  assert.equal(view.mode('history'), 'detailed');
  view.apply(['history'], 'simple');
  assert.deepEqual(view.read(), {active: 'custom', base: 'detailed', overrides: {history: 'simple'}});
  view.apply(null, 'detailed');
  assert.deepEqual(view.read(), {active: 'detailed', base: 'detailed', overrides: {history: 'simple'}});
  assert.equal(view.mode('history'), 'detailed');
});

test('each window merges a widget change with preferences saved by another window', () => {
  const storage = new Map();
  const meter = windowForPanelViews(storage);
  const archive = windowForPanelViews(storage);
  meter.apply(['crafterTimers'], 'detailed');
  archive.apply(['reportPartyPanel'], 'detailed');
  meter.receivePreference();
  assert.equal(meter.mode('reportPartyPanel'), 'detailed');
  assert.equal(archive.mode('crafterTimers'), 'detailed');
  assert.deepEqual(archive.read(), {
    active: 'custom', base: 'simple', overrides: {crafterTimers: 'detailed', reportPartyPanel: 'detailed'}
  });
});

test('Hunt Results preserves a shared legacy mode and falls back to the base for mixed cards', () => {
  const cards = ['damagePanel', 'xpRatePanel', 'xpBarPanel', 'huntTimePanel'];
  const overrides = Object.fromEntries(cards.map(key => [key, 'minimal']));
  const stored = () => new Map([[preference, JSON.stringify({base: 'simple', overrides})]]);
  assert.equal(windowForPanelViews(stored()).mode('huntResults'), 'minimal');
  overrides.damagePanel = 'detailed';
  const view = windowForPanelViews(stored());
  assert.equal(view.mode('huntResults'), 'simple');
  view.apply(['huntResults'], 'minimal');
  assert.deepEqual(view.read().overrides, {huntResults: 'minimal'});
});

test('legacy Mixed survives both presets and restores as Custom after reopening', () => {
  const storage = new Map([[preference, JSON.stringify({
    base: 'detailed', overrides: {huntResults: 'minimal', history: 'simple'}
  })]]);
  const view = windowForPanelViews(storage);
  view.apply(null, 'simple');
  view.apply(null, 'detailed');
  view.apply(['history'], 'detailed');
  const reopened = windowForPanelViews(storage);
  assert.equal(reopened.mode('huntResults'), 'detailed');
  reopened.apply(null, 'custom');
  view.receivePreference();
  assert.equal(view.mode('huntResults'), 'minimal');
  assert.equal(view.mode('history'), 'simple');
  assert.equal(view.mode('combatPanel'), 'detailed');
});

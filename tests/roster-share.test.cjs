const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const meter = vm.createContext({$: () => ({})});
for (const name of ['share-chart.js', 'roster-share.js']) {
  vm.runInContext(readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', name), 'utf8'), meter);
}

function reading(view, mode, party = view.party) {
  const {slices, total} = meter.partyShareReading(view, mode);
  return {slices, total, positions: meter.partyFacePositions(slices, total, party)};
}

test('damage rank swaps resize portraits without moving them or reordering slices', () => {
  const a = {name: 'A', damage: 65, supportDamage: 5};
  const b = {name: 'B', damage: 35, supportDamage: 30};
  const first = reading({party: [a, b], supportDamage: 35}, 'total');
  const view = {party: [{...b, damage: 85}, a], supportDamage: 35};
  const next = reading(view, 'total');
  const support = reading(view, 'support');
  assert.deepEqual(Array.from(next.slices, row => row.name), ['A', 'B']);
  for (const name of ['A', 'B']) {
    const {x, y} = first.positions.get(name);
    assert.equal(next.positions.get(name).x, x);
    assert.equal(next.positions.get(name).y, y);
    assert.equal(support.positions.get(name).x, x);
    assert.equal(support.positions.get(name).y, y);
  }
  assert.ok(next.positions.get('A').size < first.positions.get('A').size);
  assert.ok(next.positions.get('B').size > first.positions.get('B').size);
  assert.ok(Number.isFinite(support.positions.get('A').fromX));
});

test('a known roster member can start dealing damage without shifting existing portraits', () => {
  const a = {name: 'A', damage: 100};
  const b = {name: 'B', damage: 0};
  const before = reading({party: [a]}, 'total', [a, b]);
  const after = reading({party: [a, {...b, damage: 20}]}, 'total');
  assert.equal(before.positions.has('B'), false);
  assert.equal(after.positions.has('B'), true);
  assert.equal(before.positions.get('A').x, after.positions.get('A').x);
  assert.equal(before.positions.get('A').y, after.positions.get('A').y);
});

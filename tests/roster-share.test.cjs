const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const meter = vm.createContext({$: () => ({})});
for (const name of ['share-chart.js', 'roster-share.js']) {
  vm.runInContext(readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', name), 'utf8'), meter);
}

function reading(view, mode) {
  const {slices, total} = meter.partyShareReading(view, mode);
  return {slices, total, positions: meter.partyFacePositions(slices, total)};
}

function assertFacesFit({slices, total, positions}) {
  const noop = () => {};
  const ctx = {clearRect: noop, beginPath: noop, moveTo: noop, arc: noop,
    closePath: noop, fill: noop, stroke: noop};
  const at = meter.drawSharePie({width:100, getContext: () => ctx,
    getBoundingClientRect: () => ({left:0, top:0, width:100, height:100})}, slices, total, 'actor');
  for (const [name, {x, y, size}] of positions) {
    for (let step = 0; step < 72; step++) {
      const angle = step * Math.PI / 36;
      const radius = size / 2 + 1;
      assert.equal(at({clientX:x + radius * Math.cos(angle), clientY:y + radius * Math.sin(angle)})?.name, name);
    }
  }
}

test('faces follow their slices across damage rank swaps and chart modes', () => {
  const a = {name: 'A', damage: 65, supportDamage: 5};
  const b = {name: 'B', damage: 35, supportDamage: 30};
  const first = reading({party: [a, b], supportDamage: 35}, 'total');
  const view = {party: [{...b, damage: 85}, a], supportDamage: 35};
  const next = reading(view, 'total');
  assert.deepEqual(Array.from(next.slices, row => row.name), ['A', 'B']);
  assert.notEqual(first.positions.get('A').y, next.positions.get('A').y);
  for (const chart of [first, next, reading(view, 'personal'), reading(view, 'support')]) {
    assert.equal(chart.positions.size, 2);
    assertFacesFit(chart);
  }
});

test('an even eight-member pie gives every face the same size and distance from the center', () => {
  const party = Array.from({length:8}, (_, name) => ({name:String(name), damage:1}));
  const chart = reading({party}, 'total');
  assert.equal(chart.positions.size, 8);
  const first = chart.positions.get('0');
  const firstDistance = Math.hypot(first.x - 50, first.y - 50);
  for (const face of chart.positions.values()) {
    assert.equal(face.size, first.size);
    assert.ok(Math.abs(Math.hypot(face.x - 50, face.y - 50) - firstDistance) < 1e-10);
  }
  assertFacesFit(chart);
});

test('an oversized slice keeps its badge and slivers leave room for the legend', () => {
  const solo = reading({party:[{name:'A', damage:100}, {name:'B', damage:0}]}, 'total');
  assert.deepEqual({...solo.positions.get('A')}, {x:50, y:50, size:22});
  assert.equal(solo.positions.has('B'), false);
  const uneven = reading({party:[{name:'A', damage:91}, {name:'B', damage:8}, {name:'C', damage:1}]}, 'total');
  assert.equal(uneven.positions.size, 2);
  assert.ok(uneven.positions.get('B').size < uneven.positions.get('A').size);
  assert.equal(uneven.positions.has('C'), false);
  assertFacesFit(uneven);
});

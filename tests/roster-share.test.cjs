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

function assertBadgesFit({slices, total, positions}) {
  const noop = () => {};
  const ctx = {clearRect: noop, beginPath: noop, moveTo: noop, arc: noop,
    closePath: noop, fill: noop, stroke: noop};
  const at = meter.drawSharePie({width:100, getContext: () => ctx,
    getBoundingClientRect: () => ({left:0, top:0, width:100, height:100})}, slices, total, 'actor');
  for (const [name, face] of positions) {
    for (const {x, y, size} of [face, face.model].filter(Boolean)) {
      for (let step = 0; step < 72; step++) {
        const angle = step * Math.PI / 36;
        const radius = size / 2 + 1;
        assert.equal(at({clientX:x + radius * Math.cos(angle), clientY:y + radius * Math.sin(angle)})?.name, name);
      }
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
    assertBadgesFit(chart);
  }
});

test('members with the same default swatch get distinct, consistent party colors', () => {
  assert.equal(meter.color('actorSonia'), meter.color('actorLena'));
  const sonia = {name: 'Sonia', damage: 70, supportDamage: 20};
  const lena = {name: 'Lena', damage: 30, supportDamage: 10};
  const first = {party: [sonia, lena], supportDamage: 30};
  const reordered = {party: [lena, sonia], supportDamage: 30};
  const swatches = (view, mode) => Array.from(meter.partyShareReading(view, mode).slices, row => row.sliceColor);
  assert.equal(new Set(swatches(first, 'total')).size, 2);
  assert.deepEqual(swatches(first, 'total'), swatches(reordered, 'support'));
});

test('an even eight-member pie gives every face the same size and distance from the center', () => {
  const party = Array.from({length:8}, (_, name) => ({name:String(name), damage:1}));
  const chart = reading({party}, 'total');
  assert.equal(chart.positions.size, 8);
  const first = chart.positions.get('0');
  const firstDistance = Math.hypot(first.x - 50, first.y - 50);
  for (const face of chart.positions.values()) {
    assert.equal(face.size, first.size);
    assert.equal(face.model, undefined);
    assert.ok(Math.abs(Math.hypot(face.x - 50, face.y - 50) - firstDistance) < 1e-10);
  }
  assertBadgesFit(chart);
});

test('an oversized slice keeps its badge and slivers leave room for the legend', () => {
  const solo = reading({party:[{name:'A', damage:100}, {name:'B', damage:0}]}, 'total');
  assert.deepEqual({...solo.positions.get('A').model}, {x:50, y:50, size:48});
  assert.equal(solo.positions.has('B'), false);
  const uneven = reading({party:[{name:'A', damage:91}, {name:'B', damage:8}, {name:'C', damage:1}]}, 'total');
  assert.equal(uneven.positions.size, 2);
  assert.ok(uneven.positions.get('B').size < uneven.positions.get('A').size);
  assert.equal(uneven.positions.has('C'), false);
  assert.ok(uneven.positions.get('A').model.size > uneven.positions.get('A').size);
  assert.equal(uneven.positions.get('B').model, undefined);
  assertBadgesFit(uneven);
});

test('standing model visibility follows the loaded image bounds and chart width', () => {
  const image = {naturalWidth:0, naturalHeight:0, complete:false, getAttribute: () => image.src,
    addEventListener() {}};
  const member = {frame:{append: node => assert.equal(node, image)}};
  const frames = [];
  const context = vm.createContext({$: () => ({}), document:{createElement: () => image},
    showPortrait: (_image, _source, _align, size) => frames.push(size)});
  vm.runInContext(readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', 'roster-share.js'), 'utf8'), context);
  const model = {size:42};
  assert.equal(context.drawShareModel(member, 'standing.png', model, 300), false);
  assert.equal(image.hidden, true);
  Object.assign(image, {naturalWidth:80, naturalHeight:60, complete:true});
  assert.equal(context.drawShareModel(member, 'standing.png', model, 300), true);
  assert.equal(context.drawShareModel(member, 'standing.png', model, 228), false);
  Object.assign(image, {naturalWidth:30, naturalHeight:45});
  assert.equal(context.drawShareModel(member, 'standing.png', model, 300), true);
  assert.deepEqual(frames, [80, 90]);
});

test('member skill shares use that member’s selected damage metric and retain colors across modes', () => {
  const skills = [{name:'Strike',damage:80,supportDamage:0},{name:'Valor',damage:20,supportDamage:20}];
  const view = {skillsFor(name){assert.equal(name,'Sonia');return skills},supportDamage:50};
  const read = mode => meter.memberSkillReading(view,'Sonia',mode);
  assert.equal(read('total').total,100);
  assert.equal(read('personal').total,80);
  assert.equal(read('support').total,20);
  assert.deepEqual(Array.from(read('support').slices,row=>row.name),['Valor']);
  assert.equal(read('support').slices[0].sliceColor,read('total').slices[1].sliceColor);
  assert.equal(read('personal'),read('personal'));
  const legacy=meter.memberSkillReading({skillsFor:()=>[...skills],supportDamage:null},'Sonia','support');
  assert.equal(legacy.measured,false);
  assert.equal(legacy.total,0);
});

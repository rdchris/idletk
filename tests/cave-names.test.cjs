const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

const meter = vm.createContext({setInterval() {}, $: () => ({elements: {order: {}}})});
for (const name of ['cave-catalog', 'cave-labels', 'database', 'hunt-capture', 'performance', 'hunt-summary', 'hunt-search']) {
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + name + '.js', 'utf8'), meter);
}

test('one physical Dragon map records the active tier while keeping the same hunt family', () => {
  const rooms = {TK060253: {caveSystem: 'DRAGON_5', zoneName: 'Dragon Death 5'}};
  const caves = {DRAGON_5: {name: 'Dragon 5'}};
  const familyOf = key => ({family: 'dragon', tier: Number(key.split('_')[1])});
  for (const tier of [5, 6, 7]) {
    const scene = {_mapId: 'TK060253', _activeCaveSysKey: () => 'DRAGON_' + tier};
    const info = meter.gameRoomInfo(scene, rooms, caves, familyOf);
    assert.equal(info.title, 'Dragon ' + tier);
    assert.equal(info.cave, 'dragon');
  }
});

test('historic map IDs resolve offline without assigning a tier to shared maps', () => {
  assert.equal(meter.caveLabel('TK000516|'), 'Snow Dungeon');
  assert.equal(meter.roomLabel('TK000516|', 'ARCTIC', 'TK000516'), 'Snow Dungeon · Snow Blind');
  assert.equal(meter.caveLabel('TK060255|TK060253', 'dragon'), 'Dragon');
  assert.equal(meter.roomLabel('TK060255|TK060253', 'Dragon 6', 'Scales 6'), 'Dragon 6 · Scales 6 · from Dragon Death 5');
  assert.equal(meter.caveLabel('TK000223|'), 'Tiger Palace');
  assert.equal(meter.caveLabel('TK999999|'), 'Unknown cave');
  assert.equal(meter.roomLabel('My trial room'), 'My trial room');
});

test('history names the cave once and searches by compact tier, room name, or original ID', () => {
  const hunt = meter.newHuntSummary('one');
  const common = {actor: 'Poet', hunt: 'one', cave: 'Dragon 6', xp: 0, damage: 100, duration: 1000};
  for (const [key, room, roomName] of [['a', 'TK060250|', 'Hatchery 6'], ['b', 'TK060255|TK060250', 'Scales 6']]) {
    meter.addHuntRow(hunt, {...common, segment: key, room, roomName});
  }
  const summary = meter.summarizeHunt(hunt);
  assert.equal(summary.cave, 'Dragon 6');
  assert.equal(summary.ms, 2000);
  assert.doesNotMatch(summary.rooms, /TK\d+/);
  for (const room of ['dragon6', 'Scales 6', 'TK060250']) {
    assert.equal(meter.matchesHunt(summary, {room, actor: '', weapon: ''}), true);
  }
});

test('filters retain physical keys and mixed-tier room yields use the captured cave', () => {
  const choices = new Map();
  const segments = [5, 6].map(tier => ({room: 'TK060250|', cave: 'Dragon ' + tier, ms: 60000, damage: 60}));
  for (const s of segments) meter.addRoomChoice(choices, s);
  const [[key, label]] = meter.roomChoices(choices);
  assert.equal(key, 'TK060250|');
  assert.match(label, /Dragon 5.*Dragon 6/);
  assert.equal(meter.roomYields(segments).length, 2);
});

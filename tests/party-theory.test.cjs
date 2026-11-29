const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const model = vm.createContext({});
for (const module of ['weapon-data','role-ratings','tier-model','hunt-simulator','party-roster','party-theory']) {
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + module + '.js', 'utf8'), model);
}
const recruit = (actor, weapon, role = 'mage') => ({actor, weapon, role});

test('theory uses current weapons and model skills, independent of captured DPS or tested cores', () => {
  const recruits = [
    recruit('Axe', 'sa_san_white_moon_axe_pp'), recruit('Other axe', 'white_moon_axe'),
    recruit('Staff', 'zibong_staff'), recruit('Leaf', 'spectral_leaf'), recruit('Unknown', ''),
    recruit('Unrated', 'unidentified_item')
  ];
  const input = {leader: recruit('Sonia','white_moon_axe','Player'), recruits};
  const result = model.projectParty(input, 4, new Map());
  assert.deepEqual(Array.from(result.core, row => row.actor).sort(), ['Axe','Leaf','Staff']);
  assert.equal(result.tester, null);
  const leaf = result.ranked.find(row => row.actor === 'Leaf');
  assert.equal(leaf.grade, 'S');
  assert.equal(leaf.projected, null);
  assert.equal(leaf.skills.kit.split(' / ').length, 3);
  assert.match(result.ranked.find(row => row.actor === 'Other axe').reason, /family with Axe/);
  for (const name of ['Unknown','Unrated']) assert.equal(result.ranked.find(row => row.actor === name).slot, 'Bench');
  assert.equal(input.recruits[0].slot, undefined);
});

test('unrestricted builds need no archive and agree with the simulator optimum for each party size', () => {
  for (const size of [4,9,10]) {
    const result = model.projectParty({recruits: []}, size, new Map());
    const catalog = vm.runInContext('huntSimCatalog(huntSimDefaults,' + size + ')', model);
    const optimum = model.optimizeHunt(catalog, Array.from({length: size - 1}, () => ({})));
    assert.equal(result.unrestricted.length, size - 1);
    assert.equal(new Set(result.unrestricted.map(row => row.weapon)).size, size - 1);
    assert.ok(Math.abs(result.unrestricted.reduce((sum, row) => sum + row.total, 0) - optimum.score) < 0.0001);
  }
});

test('raid projections reserve one tester, use profile class fallback and do not assign a price for an unknown class', () => {
  const weapons = ['white_moon_axe','zibong_staff','spectral_leaf','destiny_spear','flameblade',
    'stone_axe','big_axe','dark_scimitar','winter_scepter'];
  const recruits = weapons.map((weapon, i) => recruit(String(i), weapon, i < 2 ? '' : 'rogue'));
  for (const size of [9,10]) {
    const result = model.projectParty({recruits}, size, new Map([['0',{role:'Warrior'}]]));
    assert.equal(result.core.length, size - 2);
    assert.equal(result.tester.slot, 'Test slot');
    assert.equal(result.ranked.find(row => row.actor === '0').role, 'warrior');
    assert.equal(result.ranked.find(row => row.actor === '1').projected, null);
  }
});

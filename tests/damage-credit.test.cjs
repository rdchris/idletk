const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = file => readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', file), 'utf8');
const ledger = vm.createContext({$: () => ({elements: {order: {}}}), readableItem: value => value, roomLabel: value => value});
vm.runInContext(source('cave-catalog.js') + source('database.js') + source('support.js') + source('hunt-summary.js'), ledger);

test('a buffed weapon proc credits the wielder and caster exactly once', () => {
  const hit = {side: 'Outgoing', actor: 'Wielder', origin: 'forced', skill: 'Weapon · zinte_club', amount: 1200};
  const cast = 'skill:' + JSON.stringify(['Scourge', 100, 12]);
  const rows = ledger.splitSupport(hit, JSON.stringify([['Caster', cast, 200]]));
  const metrics = rows.map(row => {
    const damage = row.amount;
    return Array.from(ledger.damageMetrics(damage, ledger.supportDamageForRow({...row, damage}), 10000));
  });
  assert.deepEqual(Array.from(metrics), [[100, 100, 0, 1000, 1000, 0], [20, 0, 20, 200, 0, 200]]);
  assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), hit.amount);
});

test('Skill damage combines Wind Master direct hits and support credit in one row', () => {
  const view = vm.createContext({});
  vm.runInContext(source('tier-catalog.js') + source('damage-views.js'), view);
  const rows = [
    {skill: 'wind_master_poet', damage: 300, hits: 2},
    {skill: 'Skill support · Wind Master', damage: 120, hits: 3},
    {skill: 'tornado_poet', damage: 70, hits: 1}
  ];
  const entries = view.summarizeSources(rows, 'skill');
  assert.deepEqual(Array.from(entries, entry => ({...entry})), [
    {name: 'Wind Master', damage: 420, direct: 300, support: 120, hits: 5},
    {name: 'Tornado (poet)', damage: 70, direct: 70, support: 0, hits: 1}
  ]);
});

test('a spent Spectral Leaf charge credits the source recruit across swings', () => {
  const tracker=ledger.buildSupportTracker(),scene={},monster={};
  tracker.chargeSource(scene,{name:'Geroz'},1000);
  const hit={side:'Outgoing',actor:'Bambule',amount:900,skill:'Leaf charge'};
  const credit=tracker.chargeCredit(scene,{startedAt:1000},hit.amount,monster);
  const rows=ledger.splitSupport(hit,credit);
  assert.equal(rows[0].amount,0);
  assert.equal(rows[1].actor,'Geroz');
  assert.equal(rows[1].skill,'Weapon support · spectral leaf');
  assert.equal(rows[1].amount,900);
  assert.equal(tracker.chargeCredit(scene,{startedAt:1001},hit.amount,monster),'[]');
});

test('legacy combined proc and support counters are rebuilt from complete skill records', () => {
  const run = {damage: 1100, contributed: 1000, stats: {skills: {
    'Swing / on-hit': {damage: 100}, 'Weapon · zinte_club': {damage: 700}, 'Leaf charge': {damage: 50},
    'Weapon support · spectral leaf': {damage: 200}, 'Skill support · Scourge': {damage: 50}
  }}};
  assert.equal(ledger.archivedSupportDamage(run), 250);
  assert.equal(ledger.supportDamageForRow({skill: 'Weapon · zinte_club', damage: 700, contributed: 700}), 0);
  assert.equal(ledger.archivedSupportDamage({...run, stats: undefined}), null);
  assert.equal(ledger.archivedSupportDamage({...run, damage: 1200}), null);
  assert.equal(ledger.archivedSupportDamage({damage: 1100, supportDamage: 250}), 250);
  assert.equal(ledger.supportDamageForRow({skill: 'Other sources', damage: 60, contributed: 40}), null);
  assert.equal(ledger.supportDamageForRow({skill: 'Other sources', damage: 60, supportDamage: 20}), 20);
  assert.equal(ledger.archivedSupportDamage({damage: 0}), 0);
});

test('incomplete segments preserve known totals and captured time in hunt comparisons', () => {
  const hunt = ledger.newHuntSummary('hunt');
  const segment = {actor: 'Wielder', hunt: 'hunt', source: 'Capture', weapon: 'Club', duration: 10000};
  ledger.addHuntRow(hunt, {...segment, segment: 'one', damage: 1000, supportDamage: 200});
  ledger.addHuntRow(hunt, {...segment, segment: 'one', actor: 'Caster', damage: 500, supportDamage: 400});
  ledger.addHuntRow(hunt, {...segment, segment: 'two', damage: 2000, contributed: 700});
  const summary = ledger.summarizeHunt(hunt);
  assert.equal(summary.ms, 20000);
  assert.equal(summary.dps, 175);
  const metrics = name => Array.from(ledger.damageMetrics(summary.actors.get(name), summary.supportByActor.get(name), summary.ms));
  assert.deepEqual(metrics('Wielder'), [150, null, null, 3000, null, null]);
  assert.deepEqual(metrics('Caster'), [25, 5, 20, 500, 100, 400]);
  assert.deepEqual(Array.from(ledger.damageMetrics(100, 25, 0)), [null, null, null, 100, 75, 25]);
});

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const meter = vm.createContext({});
for (const file of ['client-builds.js', 'model.js', 'support.js']) {
  vm.runInContext(readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', file), 'utf8'), meter);
}

test('build profiles select their own recruit credit function and Wind Master recipient', () => {
  const {party, wind} = vm.runInContext("({party:probes[0],wind:supportSites.find(p=>p.kind==='wind-credit')})", meter);
  const current = meter.clientProfile('00dd2ff6f25e');
  const previous = meter.clientProfile('722672a1fed8');
  assert.match(current.site(party).prefix, /function Ek\(/);
  assert.match(previous.site(party).prefix, /function kk\(/);
  assert.match(current.site(wind).args, /^n\._scene\.player\.name,s,/);
  assert.match(previous.site(wind).args, /^n\._isSpirit\?/);
  assert.equal(current.code("r7,ts(item),obj.ts,'ts',m8,s8"), "u7,qt(item),obj.ts,'ts',I8,m8");
});

test('new build IDs and bundles without a version reuse the latest trace locations', () => {
  const probe = vm.runInContext('probes[0]', meter);
  const reference = meter.clientProfile('c316a79ef396');
  assert.match(reference.site(probe).prefix, /function Lk\(/);
  assert.equal(reference.code('O,I', 'amber-drops'), 'I,C');
  for (const build of ['future-build', null]) {
    const profile = meter.clientProfile(build);
    assert.deepEqual(profile.site(probe), reference.site(probe));
    assert.deepEqual(profile.extra, reference.extra);
    assert.equal(profile.code('kk'), reference.code('kk'));
  }
});

test('a recruit summon owns one forwarded hit even when a free troop deals identical damage', () => {
  const plan = {allyHelper:'Ek'}, state = {};
  const frames = [{scriptId:'evaluation',functionName:''}, {scriptId:'game',functionName:'recordDamage'},
    {scriptId:'game',functionName:'Ek'}];
  const incoming = ['Poet', 44, 'ally:troop', 'room', 'Recruit', 'poet staff', 'Poet', 100, 100, 0];
  const owned = () => meter.inspectEvent('summon-owner', ['Recruit',44,'Trooper','Mage','ally:troop'], frames, state, plan, 'game');
  const forward = (stack = frames) => meter.inspectEvent('player', incoming, stack, state, plan, 'game');
  assert.equal(owned(), null);
  const hit = forward();
  assert.equal(hit.actor, 'Recruit');
  assert.equal(hit.skill, 'Summon · Trooper');
  assert.equal(hit.item, undefined);
  const free = forward();
  assert.equal(free.actor, 'Troops');
  assert.equal(free.amount + hit.amount, 88);
  owned();
  assert.equal(forward([frames[1], {scriptId:'other',functionName:'Ek'}]).actor, 'Troops');
});

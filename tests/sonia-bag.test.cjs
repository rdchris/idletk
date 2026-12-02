const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function ledger(scripts, globals = {}) {
  const env = vm.createContext(globals);
  for (const script of scripts) {
    vm.runInContext(readFileSync('IdleTK-Browser-Meter/' + script + '.js', 'utf8'), env);
  }
  return env;
}

test('capture identifies a unique bag edition and preserves ambiguous or missing observations', () => {
  const env = ledger(['role-ratings','tier-model','hunt-capture'], {
    setInterval() {}, plan: {sites: []}, activeCave: '', journalState() {}, syncLiveRoster() {}, captureCaveArt() {}
  });
  const held = {cfg: {key: 'dark_staff'}}, relic = {cfg: {key: 'white_moon_axe'}};
  function capture(slots, inventory, exact) {
    const player = {name: 'Sonia', _procSlots: slots, inventory: inventory.map(identifier => ({identifier}))};
    if(exact)player._bagBoonLegendaries=()=>exact.map(identifier=>({def:{identifier},wproc:relic.cfg}));
    const frame = env.readHuntState.call({player, _mapId: 'room'});
    env.receiveRoom(frame);
    return frame.roster[0].bagReading;
  }
  assert.equal(capture([held, relic], ['sa_san_white_moon_axe_ppp', 'dark_staff']), '["sa_san_white_moon_axe_ppp"]');
  assert.equal(capture([held, relic], ['white_moon_axe', 'sa_san_white_moon_axe_ppp']), '["white_moon_axe"]');
  assert.equal(capture([held,relic,relic],['white_moon_axe','sa_san_white_moon_axe_ppp'],
    ['sa_san_white_moon_axe_ppp','white_moon_axe']), '["sa_san_white_moon_axe_ppp","white_moon_axe"]');
  assert.equal(capture([held], ['white_moon_axe']), '[]');
  assert.equal(capture(undefined, ['white_moon_axe']), null);
});

test('historic lineups keep swaps and empty slots apart from unknown bags and main hands', () => {
  const env = ledger(['database', 'hunt-summary', 'portrait-view']);
  const member = {}, sonia = {actor: 'Sonia', weapon: 'dark_staff'};
  const old = {...sonia, control: '[["flameblade"],[],[]]'};
  for (const row of [sonia, old, old, {...sonia, stats: {bags: {winter_scepter: {ms: 20}}}},
    {...sonia, bagReading: '[]'}, {...old, actor: 'Recruit'}]) env.addBagObservation(member, row);
  assert.deepEqual([...member.bagItems], ['flameblade', 'winter_scepter', '']);
  assert.equal(env.recordedBagItems({...old, bagReading: null}), undefined);
  assert.equal(env.recordedBagItems({...sonia, control: 'malformed'}), undefined);
  const profile = {bagReading: '["zibong_staff"]', fieldTimes: {bagReading: 60}};
  const models = new Map();
  env.rememberMemberModel(models, old, 90);
  env.rememberMemberModel(models, {...sonia, bagReading: '[]'}, 75);
  assert.deepEqual([...env.latestBagItems('Sonia', profile, models.get('Sonia'))], ['flameblade']);
  assert.equal(env.latestBagItems('Recruit', profile, models.get('Sonia')), undefined);
  env.addBagObservation(member,{...sonia,bagReading:'["winter_scepter","winter_scepter"]'});
  env.addBagObservation(member,{...sonia,bagReading:'["winter_scepter","winter_scepter"]'});
  assert.equal(member.bagItems.filter(item=>item==='winter_scepter').length,2);
});

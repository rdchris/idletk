const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const saved = new Map();
const model = vm.createContext({localStorage: {setItem: (key, value) => saved.set(key, value)}});
for (const file of ['cave-catalog', 'cave-labels', 'previous-hunt', 'best-hunt-context']) {
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + file + '.js', 'utf8'), model);
}

function segment(changes = {}) {
  return {duration:100, size:4, room:'TK060255', cave:'dragon6', date:1000,
    mana:{capMin:900, capMax:1100, cap:1050, ms:100}, maxVita:2000, ...changes};
}

test('Best Hunts requires the selected cave, party and both equipped stat ranges', () => {
  const filters = {cave:'dragon 6', party:'4', mana:{low:900, high:1100}, vita:{low:1800, high:2200}};
  const matches = segments => model.matchesBestHunt(model.bestHuntContext(segments), filters);
  assert.equal(matches([segment(), segment({cave:'Dragon 6'})]), true);
  assert.equal(matches([segment(), segment({cave:'Dragon 5'})]), false);
  assert.equal(matches([segment(), segment({size:3})]), false);
  assert.equal(matches([segment({partyMode:'Clan hunt'})]), false);
  assert.equal(matches([segment({mana:{capMin:899, capMax:1100, ms:100}})]), false);
  assert.equal(matches([segment({mana:{capMin:900, capMax:1101, ms:100}})]), false);
  assert.equal(matches([segment({mana:{capMin:900, capMax:1100, ms:94}})]), false);
  assert.equal(matches([segment({mana:{capMin:900, capMax:1100, ms:95}})]), true);
  assert.equal(matches([segment({maxVita:undefined})]), false);
  assert.equal(matches([segment(), segment({duration:5, maxVita:2300})]), false);
  assert.equal(model.matchesBestHunt(model.bestHuntContext([segment({maxVita:undefined})]),
    {...filters,vita:null}), true);
});

test('the latest live hunt uses equipped max stats, and archives can recover its last observed setup', () => {
  const roster = Array.from({length:4}, () => ({}));
  model.rememberBestHuntReference('a', 'TK060255', 'dragon6', {roster,max:1050,current:400,maxVita:2000});
  assert.deepEqual(JSON.parse(saved.get('idletk-best-hunt-reference')),
    {id:'a',cave:'Dragon 6',party:'4',mana:1050,vita:2000});
  model.rememberBestHuntReference('b', '', '', {roster,max:900,maxVita:1500});
  assert.equal(JSON.parse(saved.get('idletk-best-hunt-reference')).id, 'a');
  const context = model.bestHuntContext([segment({offsetMs:100,partyMode:'Clan hunt',maxVita:2100}),
    segment({offsetMs:0, maxVita:1900})]);
  assert.equal(context.latest.party, 'clan');
  assert.equal(context.latest.mana, 1050);
  assert.equal(context.latest.vita, 2100);
  assert.equal(model.bestHuntContext([segment({size:9})]).latest.party, 'clan');
});

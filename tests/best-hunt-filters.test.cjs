const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const saved = new Map();
const model = vm.createContext({localStorage: {getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value)}});
for (const file of ['cave-catalog', 'cave-labels', 'previous-hunt', 'best-hunt-context']) {
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + file + '.js', 'utf8'), model);
}

function segment(changes = {}) {
  return {duration:100, size:4, room:'TK060255', cave:'dragon6', date:1000,
    mana:{capMin:900, capMax:1100, cap:1050, ms:100}, maxVita:2000, ...changes};
}

test('party contributed DPS counts the hunt clock once across lineup changes', () => {
  for (const file of ['database','evidence-pickers','hunt-companions']) {
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + file + '.js','utf8'),model);
  }
  const row = (segment,actor,duration,standardDamage,lineup) => ({
    source:'Capture',segment,actor,duration,standardDamage,lineup,player:'Sonia',size:2,sentryRoom:false
  });
  const rows = [row('a','Sonia',1000,100,'A'),row('a','A',1000,400,'A'),
    row('b','Sonia',3000,0,'B'),row('b','B',3000,300,'B')];
  assert.equal(model.bestHuntCaptureContext(rows).partyDps,200);
  assert.equal(model.bestHuntCaptureContext(rows.slice(0,-1)).partyDps,null);
});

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

test('Best Hunts defaults to Dragon 6 and keeps manual cave choices during archive refreshes', () => {
  const ids = new Map();
  function element(id) {
    if (!ids.has(id)) {
      ids.set(id, {
        value: id.endsWith('RangeMode') ? 'any' : '', options: [],
        get selectedOptions() { return this.options.filter(option => option.value === this.value); },
        replaceChildren(...options) { this.options = options; },
        addEventListener(type, listener) { this[type] = listener; }
      });
    }
    return ids.get(id);
  }
  const controls = vm.createContext({$:element, window:{addEventListener(){}},
    localStorage:{getItem:()=>JSON.stringify({cave:'Dragon 5',party:'1'})},
    bestHuntReferenceKey:'reference', bestHuntPool:Number.isFinite, matchesBestHunt:model.matchesBestHunt,
    Option:function (textContent,value){Object.assign(this,{textContent,value});}});
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/best-hunt-filters.js','utf8'),controls);
  let changed;
  const filters = controls.setupBestHuntFilters(()=>{ changed = filters.read().cave; });
  const cave = element('bestHuntCave');
  const older = model.bestHuntContext([segment()]);
  const other = model.bestHuntContext([segment({cave:'Dragon 5'})]);
  assert.equal(cave.selectedOptions[0].textContent,'Dragon 6');
  filters.setRecords([other]);
  assert.equal(filters.read().cave,'dragon 6');
  filters.setRecords([older, other]);
  assert.equal(element('bestHuntParty').selectedOptions[0].textContent,'All party types');
  assert.ok(model.matchesBestHunt(older,filters.read()));
  assert.equal(model.matchesBestHunt(other,filters.read()),false);
  cave.value = 'dragon 5';
  element('bestHuntFilters').change();
  assert.equal(changed,'dragon 5');
  assert.ok(model.matchesBestHunt(other,filters.read()));
  filters.setRecords([older, other]);
  assert.equal(filters.read().cave,'dragon 5');
  element('bestHuntUseLatest').onclick();
  assert.equal(filters.read().cave,'dragon 5');
  assert.equal(filters.read().party,'1');
  assert.equal(model.matchesBestHunt(older,filters.read()),false);
  element('bestHuntReset').onclick();
  filters.setRecords([older, other]);
  assert.equal(cave.selectedOptions[0].textContent,'All caves');
  assert.ok(model.matchesBestHunt(older,filters.read()));
  assert.ok(model.matchesBestHunt(other,filters.read()));
});

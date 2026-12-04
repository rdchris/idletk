const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=file=>fs.readFileSync('IdleTK-Browser-Meter/'+file,'utf8');

test('archived simulator casts share the party clock and retain cross-segment impact',async()=>{
  const key='skill:'+JSON.stringify(['Retribution',1700000000000]);
  const row=(segment,actor,duration,damage,casts)=>({
    id:segment+'|'+actor,source:'Capture',segment,actor,duration,
    stats:{buffCasts:damage?{[key]:{damage,casts}}:{}}
  });
  const rows=[row('first','Sonia',60000,900,1),row('first','Kardov',60000,0,0),
    row('second','Sonia',30000,100,0),row('second','Kardov',30000,0,0)];
  // Legacy capture rows used the actor suffix to identify a shared segment.
  for(const record of rows)delete record.segment;
  const node={addEventListener(){}};
  const ctx=vm.createContext({$:()=>node,window:node,IDBKeyRange:{only:id=>id}});
  for(const file of ['cave-catalog.js','database.js','performance.js','hunt-history.js','simulator-evidence.js'])vm.runInContext(source(file),ctx);
  ctx.visitRunIndex=async(index,id,visit)=>{
    assert.equal(index,'hunt');assert.equal(id,'capture');rows.forEach(visit);
  };
  const result=await ctx.archivedCastData('capture');
  assert.equal(result.ms,90000);
  assert.equal(result.actors.get('Sonia').buffCasts[key].damage,1000);
  assert.equal(result.actors.get('Sonia').buffCasts[key].casts,1);
});

test('the meter and archive expose captured hunt evidence and keep simulations offline',()=>{
  const meter=source('meter.html'),archive=source('archive.html');
  for(const html of [meter,archive]){
    assert.match(html,/src="ledger-navigation\.js"/);
    assert.match(html,/id="settingsShortcut"/);
  }
  assert.doesNotMatch(meter,/data-global-view|data-theme-picker/);
  const settings=archive.match(/<section id="settings"[\s\S]+?<\/section>/)?.[0];
  assert.ok(settings);
  for(const control of ['data-global-view="simple"','data-global-view="detailed"','data-theme-picker','href="#backups"']){
    assert.ok(settings.includes(control),control);
  }
  assert.match(archive,/<section id="backups"[\s\S]+?href="#settings"/);
  const groups=vm.runInNewContext(source('ledger-navigation.js')+';ledgerSections');
  const pages=Object.values(groups).flat(),ids=pages.map(([id])=>id);
  assert.equal(new Set(ids).size,ids.length,'Each page belongs to one navigation section');
  for(const id of ['buffs','compare-builds','explorer','characters','records'])assert.ok(!ids.includes(id));
  assert.deepEqual(Object.keys(groups),['Hunts','Hunt Data','XP & Standings']);
  assert.deepEqual(Array.from(groups.Hunts, entry=>Array.from(entry)),[
    ['recent-hunts','Recent Hunts'],['history','Archived Hunts'],['group-power-rankings','Best Hunts']
  ]);
  assert.deepEqual(Array.from(groups['Hunt Data'], entry=>Array.from(entry)),[
    ['weapon-records','Weapons Data'],['cave-rankings','Cave Data']
  ]);
  assert.deepEqual(Array.from(groups['XP & Standings'], entry=>Array.from(entry)),[
    ['xp-progress','Your XP History'],['power-board','Top 100']
  ]);
  const modes=vm.runInNewContext(source('ledger-navigation.js')+';huntBoardModes');
  for(const [id] of [...pages,...modes])assert.ok(archive.includes('id="'+id+'"'),id);
  assert.doesNotMatch(archive,/id="(?:simulator|tiers|weapon-data|characters|explorer)"|href="#(?:tiers|simulator|weapon-data)"/);
});

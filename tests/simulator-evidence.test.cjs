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
  for(const html of [meter,archive])assert.match(html,/src="ledger-navigation\.js"/);
  const groups=vm.runInNewContext(source('ledger-navigation.js')+';ledgerSections');
  const pages=Object.values(groups).flat(),ids=pages.map(([id])=>id);
  assert.equal(new Set(ids).size,ids.length,'Each page belongs to one navigation section');
  for(const id of ['buffs','compare-builds','explorer','characters','records'])assert.ok(!ids.includes(id));
  assert.ok(groups.Research.some(([id,label])=>id==='simulator'&&label==='Compare recruits'));
  assert.deepEqual(Array.from(groups.Leaderboards,([id])=>id),['group-power-rankings','hunt-power-rankings',
    'recruit-power-rankings','weapon-records','hunt-leaderboard','cave-rankings','power-board']);
  assert.doesNotMatch(archive,/id="records"|id="boardNav"/);
  for(const id of ids.filter(id=>id!=='live'))assert.ok(archive.includes('id="'+id+'"'),id);
  assert.equal((archive.match(/id="simulator"/g)||[]).length,1);
  for(const id of ['simBuildComparison','simCastDetails','simCastHunt','characters','explorer'])
    assert.equal((archive.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
  assert.doesNotMatch(archive,/dragon-view\.js|src="simulator-view\.js"|id="procScenario"|Dragon 6 tournament/);
  assert.doesNotMatch(source('research.js'),/\$\('buffView'\)/);
});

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
  const meterNav=meter.match(/<nav class="libraryBar"[\s\S]*?<\/nav>/)[0];
  const archiveNav=archive.match(/<nav id="archiveNav"[\s\S]*?<\/nav>/)[0];
  assert.doesNotMatch(meterNav,/data-view="(?:buffs|compare-builds|explorer|characters)"/);
  assert.doesNotMatch(archiveNav,/href="#(?:buffs|compare-builds|explorer|characters)"/);
  assert.equal((meterNav.match(/data-view="simulator"/g)||[]).length,1);
  assert.equal((archiveNav.match(/href="#simulator"/g)||[]).length,1);
  assert.equal((archive.match(/id="simulator"/g)||[]).length,1);
  for(const id of ['simBuildComparison','simCastDetails','simCastHunt','characters','explorer'])
    assert.equal((archive.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
  assert.match(meterNav,/Compare recruits/);
  assert.match(archiveNav,/Compare recruits/);
  assert.doesNotMatch(archive,/dragon-view\.js|src="simulator-view\.js"|id="procScenario"|Dragon 6 tournament/);
  assert.doesNotMatch(source('research.js'),/\$\('buffView'\)/);
});

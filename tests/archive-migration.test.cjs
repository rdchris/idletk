const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const directory=path.join(__dirname,'..','IdleTK-Browser-Meter');
function loadArchive(overrides={}){
  const context=vm.createContext({
    crypto,catalogSentryRoom:room=>room==='sentry'?true:room==='ordinary'?false:null,...overrides
  });
  vm.runInContext(fs.readFileSync(path.join(directory,'database.js'),'utf8'),context);
  return context;
}

function captured(overrides={}){
  return {
    id:'run|Mira',hunt:'hunt',segment:'run',actor:'Mira',source:'Capture',weapon:'staff',room:'sentry',
    duration:60000,damage:1200,xp:800,stats:{skills:{Spell:{damage:1200}},buffCasts:{first:{healing:30}},
      activations:{Spell:{points:[[1,1200]]}}},...overrides
  };
}

test('old hunt timing and XP survive without exposing unverified combat as Sentry DPS',()=>{
  const archive=loadArchive();
  const uncertain=captured();
  const timing=archive.compactEvidenceRow(uncertain);
  assert.equal(timing.duration,60000);
  assert.equal(timing.xp,800);
  assert.equal(timing.damage,0);
  assert.equal(timing.stats,undefined);
  assert.equal(archive.archiveDamageMs(timing),0);
  assert.equal(uncertain.damage,1200);

  const confirmed=archive.compactEvidenceRow(captured({sentryRoom:true}));
  assert.equal(confirmed.damage,1200);
  assert.equal(archive.archiveDamageMs(confirmed),60000);
  assert.equal(confirmed.stats.skills.Spell.damage,1200);
  assert.equal(confirmed.stats.healing,30);
  assert.equal(confirmed.stats.activations,undefined);
  assert.equal(confirmed.stats.buffCasts,undefined);
});

test('schema upgrade backfills compact evidence without clearing existing stores',async()=>{
  const rows=[captured({sentryRoom:true}),captured({id:'run|Sol',actor:'Sol',room:'ordinary'})];
  const stores=new Map();
  const profiles=new Map([['Mira',{name:'Mira'}]]),legacy=new Map([['old','retained']]);
  function request(result){
    const pending={result};
    queueMicrotask(()=>pending.onsuccess());
    return pending;
  }
  function makeStore(name,table=new Map()){
    const indexes=new Set();
    const store={
      table,indexNames:{contains:index=>indexes.has(index)},createIndex:index=>indexes.add(index),
      index:()=>({openCursor(){
        let offset=0;
        const cursor={get value(){return rows[offset]},continue(){offset++;advance()}};
        const pending={};
        function advance(){queueMicrotask(()=>{pending.result=offset<rows.length?cursor:null;pending.onsuccess()})}
        advance();
        return pending;
      }}),
      put:(value,key)=>table.set(key??value.id,value),getAllKeys:()=>request([...table.keys()])
    };
    stores.set(name,store);
    return store;
  }
  makeStore('profiles',profiles);
  makeStore('shareQueue',new Map([['queued','revision']]));
  makeStore('sharedSnapshots',legacy);
  makeStore('runs',new Map(rows.map(row=>[row.id,row])));
  const db={
    objectStoreNames:{contains:name=>stores.has(name)},
    createObjectStore:name=>makeStore(name)
  };
  // The upgrade and cursor requests complete before open reports success.
  const indexedDB={open(_name,version){
    assert.equal(version,8);
    const pending={result:db,transaction:{objectStore:name=>stores.get(name)}};
    queueMicrotask(()=>pending.onupgradeneeded({oldVersion:7}));
    setImmediate(()=>pending.onsuccess());
    return pending;
  }};
  const archive=loadArchive({indexedDB});
  await archive.archiveDB();
  const result=stores.get('huntEvidence').table.get('hunt');
  assert.equal(result.rows.length,2);
  assert.equal(result.rows[0].damage,1200);
  assert.equal(result.rows[1].damage,0);
  assert.equal(stores.get('runs').table.get('run|Sol').damage,1200);
  assert.equal(profiles.get('Mira').name,'Mira');
  assert.equal(stores.get('shareQueue').table.get('queued'),'revision');
  assert.equal(legacy.get('old'),'retained');
});

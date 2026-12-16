const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function app(files, beta = false) {
  const elements = {};
  const env = vm.createContext({
    chrome:{runtime:{getManifest:()=>({name:beta?'Poet companion (Local beta)':'Poet companion'})}},
    crypto, structuredClone, setInterval(){}, queueMicrotask,
    $:id=>elements[id]??={}, elements
  });
  for(const file of files) vm.runInContext(fs.readFileSync(
    path.join(__dirname,'../IdleTK-Browser-Meter',file+'.js'),'utf8'),env);
  return env;
}

test('local beta writes records without queuing them for private sync',()=>{
  for(const beta of [true,false]){
    const ledger=app(['database'],beta);
    const writes=[];
    const queue={put(){writes.push('queue')}};
    const store={name:'runs',put(){writes.push('run')},transaction:{objectStore:()=>queue}};
    ledger.queuedArchivePut(store,{id:'one'},'one');
    assert.deepEqual(writes,beta?['run']:['run','queue']);
  }
});

test('mana and bags belong to the observed leader and do not opt other hunts into owner sync',()=>{
  const ledger=app(['database','journal','wayfare']);
  ledger.observeMana('Juniper',600,750,0);
  const row={player:'Juniper',actor:'Juniper',role:'Player',mana:ledger.manaSummary(50),
    bagReading:'["flameblade"]',control:'[[],[["wayfare_poet",4]],[]]'};
  assert.equal(row.mana.cap,750);
  assert.equal(ledger.isSoniaHunt([row]),false);
  assert.equal(ledger.isSoniaHunt([{mana:{cap:500}}]),true);
  assert.deepEqual([...ledger.recordedBagItems(row,true)],['flameblade']);
  assert.equal(ledger.recordedBagItems({...row,actor:'Sonia',role:'Mage'},true),undefined);
  assert.equal(ledger.wayfareLabel(ledger.wayfareSetting(row)),'Autocast on');
});

test('a failed final write keeps the partial checkpoint for retry and links the committed hunt',async()=>{
  const env=app(['journal']);
  let route;
  Object.assign(env,{elapsed:()=>0,segmentRecords:()=>[],writeRuns:async()=>{throw Error('disk full')},
    saveHuntReview:async()=>{},recordProfiles:async()=>{},selectView:(...args)=>{route=args}});
  vm.runInContext("pendingSegments.set('a',[{actor:'River',hunt:'run',finished:true}])",env);
  await env.flushJournal();
  assert.match(env.elements.journalStatus.textContent,/disk full/);
  assert.equal(env.elements.retryCheckpoint.hidden,false);
  assert.equal(vm.runInContext('pendingSegments.size',env),1);
  env.writeRuns=async()=>{};
  await env.flushJournal();
  assert.match(env.elements.journalStatus.textContent,/Partial hunt saved/);
  assert.equal(env.elements.retryCheckpoint.hidden,true);
  env.elements.viewCheckpoint.onclick();
  assert.deepEqual(route,['history','run']);
  assert.equal(vm.runInContext('pendingSegments.size',env),0);
});

test('canceling the restore preview never writes to the archive',async()=>{
  const env=app([]);
  let preview;
  Object.assign(env,{TextDecoderStream,window:{confirm:message=>{preview=message;return false}},
    document:{getElementById:env.$}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter/backup.js'),'utf8'),env);
  const row={archiveSentryOnly:true,source:'Capture',actor:'River',hunt:'h',weapon:'staff',duration:60,damage:50};
  const file=new Blob([[{format:'idletk-archive',version:2},['runs',{...row,id:'a'}],['runs',{...row,id:'b'}]]
    .map(x=>JSON.stringify(x)).join('\n')]);
  await env.elements.restore.onchange({currentTarget:{files:[file]}});
  assert.match(preview,/1 hunt/);
  assert.match(env.elements.backupReceipt.textContent,/No changes/);
});

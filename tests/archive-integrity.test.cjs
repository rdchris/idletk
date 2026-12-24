const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {compactArchive} = require('./support/compact-archive.cjs');

const extension = path.join(__dirname, '..', 'IdleTK-Browser-Meter');
function load(context, file) {
  vm.runInContext(fs.readFileSync(path.join(extension, file), 'utf8'), context, {filename: file});
}

test('an invalid backup after a full batch leaves the archive untouched', async () => {
  const elements = {backup: {}, restore: {}}, writes = [];
  let notice;
  elements.backupReceipt={set textContent(value){notice=value}};
  const context = vm.createContext({
    TextDecoderStream, document: {getElementById: id => elements[id]},
    window:{confirm:()=>true}, restoreState:{unchanged:0,updated:1,added:2},
    recordProfiles: async rows => writes.push(...rows),
    writeRuns: async rows => writes.push(...rows),
    refresh: async () => {}, updateTiers() {}, readTierCycle: async () => {}
  });
  load(context, 'backup.js');
  const header = JSON.stringify({format: 'idletk-archive', version: 2});
  const records = Array.from({length: 103}, (_, i) => JSON.stringify(['profiles', {name: 'Recruit ' + i}]));
  async function restore(lines) {
    const input = {files: [new Blob([lines.join('\r\n')])]};
    await elements.restore.onchange({currentTarget: input});
    assert.equal(input.disabled, false);
  }
  await restore([header, ...records, '{']);
  assert.equal(writes.length, 0);
  assert.match(notice, /0 records.*line 105/);
  await restore([header, ...records]);
  assert.equal(writes.length, 103);
  assert.match(notice, /Profile records processed · 103/);
});

test('checkpoint arrival order preserves the longest capture and its completion flags', () => {
  const context = vm.createContext({});
  load(context, 'database.js');
  const full = {source: 'Capture', date: 100, duration: 65000, damage: 230};
  const short = {...full, date: 200, duration: 60000, damage: 200, finished: true, huntComplete: true};
  for (const restoring of [false, true]) {
    for (const [first, second] of [[full, short], [short, full]]) {
      const merged = context.mergeRunCheckpoint(first, second, restoring);
      assert.equal(merged.duration, full.duration);
      assert.equal(merged.damage, full.damage);
      assert.equal(merged.huntComplete, true);
      assert.equal(merged.finished, true);
    }
    const stale = {...full, date: 50, damage: 100};
    assert.equal(context.mergeRunCheckpoint(full, stale, restoring).damage, full.damage);
  }
});

test('the background entry point saves completed party reports without generating research records', async () => {
  const reviews = new Map(), runs = [];
  const messageHandlers = [];
  const context = vm.createContext({
    IDBKeyRange: {only: key => key, bound: () => null},
    chrome: {
      runtime: {getURL: p => 'qa://'+p, onInstalled: {addListener() {}}, onStartup: {addListener() {}}, onMessage: {addListener: handler => messageHandlers.push(handler)}},
      alarms: {onAlarm: {addListener() {}}},
      tabs: {onUpdated: {addListener() {}}, onRemoved: {addListener() {}}},
      action: {onClicked: {addListener() {}}}
    },
    navigator: {locks: {request: (_, fn) => fn()}},
    BroadcastChannel: class { postMessage() {} close() {} }
  });
  context.importScripts = (...files) => files.forEach(f => load(context, f));
  load(context, 'launch.js');
  Object.assign(context, {
    writeRuns: async rows => runs.push(...rows),
    recordProfiles: async () => {},
    excludedHuntKeys: async () => [],
    visitRunIndex: async (_, id, visit) => runs.filter(r => r.hunt === id).forEach(visit),
    visitEvidenceIndex: async (index, range, visit) => { if (index === 'hunt') runs.forEach(visit); },
    visitCompactEvidenceHunts: compactArchive(() => runs),
    tierRecord: async id => structuredClone(reviews.get(id)),
    transact: async (_, mode, work) => work({put: row => reviews.set(row.id, structuredClone(row))})
  });
  for (let i = 1; i <= 10; i++) {
    const id = 'hunt-' + i;
    const names = ['Sonia', 'Alpha', 'Beta', 'Gamma'];
    const rows = names.map((actor, n) => ({
      id: id + '|' + actor, hunt: id, segment: id, actor, role: n ? 'Warrior' : 'Player',
      weapon: ['dark_staff', 'flameblade', 'white_moon_axe', 'winter_scepter'][n],
      lineup: names.slice(1).join(' / '), kit: '', room: 'TK060255|', cave: 'Dragon 6',
      size: 4, source: 'Capture', archiveSentryOnly: true, sentryRoom: true, started: i*100000, date: i*100000+60000,
      duration: 60000, damage: 500, supportDamage: 0, huntComplete: !n, lfg: 6
    }));
    const ok = await new Promise(resolve => {
      assert(messageHandlers.some(handler => handler({type: 'final-checkpoint', rows}, {url: 'qa://meter.html?tab=1'}, resolve)));
    });
    assert.equal(ok, true, id);
    assert.equal(reviews.get(id).report.total, 2000);
    assert.equal(reviews.get(id).report.duration, 60000);
  }
  assert.equal(reviews.size, 10);
});

test('a missing equipment reading cannot establish a second loadout', async () => {
  const context = vm.createContext({});
  for (const file of ['database.js', 'performance.js']) load(context, file);
  const recruit = {actor: 'Pancake', ms: 90000, damage: 800, weapons: ['destiny_spear', 'Unknown weapon']};
  const groups = [{actor: 'Pancake', ms: 90000, weapon: 'destiny_spear'}];
  const [suggestion] = await context.suggestHuntTests([recruit], groups, 90000, 800);
  assert.match(suggestion.advice, /Only destiny spear was identified/);
  recruit.weapons.push('flameblade');
  const [swap] = await context.suggestHuntTests([recruit], groups, 90000, 800);
  assert.match(swap.advice, /2 identified weapons/);
});

test('restoring actor rows publishes the latest complete batch and retains partial progress', async () => {
  const marker = {id: 'restore-pending', version: 'first'};
  const reviews = new Map([[marker.id, marker]]);
  const runs = Array.from({length: 12}, (_, i) => ({
    hunt: 'restored-' + i, source: 'Capture', started: i*100000, date: i*100000+90000,
    duration: 90000, huntComplete: true
  }));
  runs.push({...runs[0]}, {...runs[1], hunt: 'disconnected', huntComplete: false}, {...runs[2], hunt: 'untimed', duration: 0});
  const context = vm.createContext({
    excludedHuntKeys: async () => ['palace'],
    navigator: {locks: {request: (_, fn) => fn()}},
    visitEvidenceIndex: async (_, range, visit) => runs.forEach(visit),
    makeTierStudy: () => ({add() {}, finish: () => ({catalog: new Map()})}),
    transact: async (_, mode, work) => {
      const reads = [];
      work({
        get(id) {const request = {result: reviews.get(id)}; reads.push(request); return request;},
        clear: () => reviews.clear(),
        put: row => reviews.set(row.id, structuredClone(row))
      });
      reads.forEach(request => request.onsuccess());
    }
  });
  load(context, 'tier-cycle.js');
  context.tierRecord = async id => structuredClone(reviews.get(id));
  const cycle = await context.readTierCycle();
  assert.equal(cycle.count, 12);
  assert.equal(cycle.last.number, 10);
  assert.equal(cycle.last.batch.length, 10);
  assert.equal(cycle.asOf, runs[9].date);
  assert.equal(cycle.pending.length, 2);
  assert.equal(reviews.has('restore-pending'), false);
  assert.equal(reviews.has('tier-receipt:disconnected'), false);
  assert.equal((await context.readTierCycle()).count, 12);
});

test('archive scan consumes each hunt before requesting another and respects exclusions',async()=>{
  const context=vm.createContext({}),events=[];
  load(context,'database.js');
  const revisions=[{id:'a'},{id:'b',excluded:true},{id:'c'}];
  context.archiveDB=async()=>({transaction(){
    const tx={objectStore:name=>name==='huntRevisions'?{
      openCursor(){
        let index=0;
        const request={};
        function advance(){
          queueMicrotask(()=>{
            const value=revisions[index++];
            request.result=value?{value,continue:advance}:null;
            request.onsuccess();
            if(!value)tx.oncomplete();
          });
        }
        advance();
        return request;
      }
    }:{
      get(id){
        events.push('read '+id);
        const request={result:{rows:[{hunt:id}]}};
        queueMicrotask(()=>request.onsuccess());
        return request;
      }
    }};
    return tx;
  }});
  await context.visitCompactEvidenceHunts(rows=>events.push('visit '+rows[0].hunt));
  assert.deepEqual(events,['read a','visit a','read c','visit c']);
});

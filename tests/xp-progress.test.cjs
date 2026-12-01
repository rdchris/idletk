const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

function loadMeter() {
  const meter = vm.createContext({crypto: webcrypto, structuredClone, setInterval() {}, state: {},
    ready: false, live: {people: new Map()}, catalogSentryRoom: () => false});
  for (const file of ['database.js', 'cave-labels.js', 'xp-progress.js', 'journal.js']) {
    vm.runInContext(readFileSync(join(__dirname, '../IdleTK-Browser-Meter', file), 'utf8'), meter);
  }
  vm.runInContext(`
    const caveMaps=new Map([['room','dragon']]), caveCatalog=new Map(), sentryMaps=new Map(), roomNames=new Map();
    const currentCaveTitle=()=> 'Dragon 6';
    let clock=0;
    const elapsed=()=>clock;
    const kill=(level,ascension,xp,leveled=false)=>recordKillXp(xp,'Sonia',100,1000,'room|','Dara',0,0,level,ascension,leveled);
  `, meter);
  return code => JSON.parse(vm.runInContext('JSON.stringify(' + code + ')', meter));
}

test('the capture splits at midnight and excludes the kill that reaches level 99', () => {
  const run = loadMeter();
  const rows = run(`(()=>{
    started=new Date(2026,10,30,23,59,0).getTime();
    kill(98,0,50);
    clock=10000;kill(99,0,80,true);
    clock=50000;kill(99,0,120);
    clock=70000;kill(99,0,400);
    return segmentRecords(80000).map(compactEvidenceRow);
  })()`);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].xp, 650);
  assert.equal(rows[1].xpProgress, undefined);
  assert.deepEqual(rows[0].xpProgress.map(({day,ms,xp,manaMs,manaArea}) => ({day,ms,xp,manaMs,manaArea})), [
    {day:'2026-11-30', ms:50000, xp:120, manaMs:50000, manaArea:50000000},
    {day:'2026-12-01', ms:20000, xp:400, manaMs:20000, manaArea:20000000}
  ]);
});

test('rotation preserves measured time and the next ascension accumulates separately', () => {
  const run = loadMeter();
  const result = run(`(()=>{
    started=new Date(2026,11,1,0).getTime();
    kill(99,1,100);
    clock=20000;rotateSegment(clock);
    clock=24000;kill(1,2,100);
    clock=50000;kill(99,2,100,true);
    clock=80000;kill(99,2,150);
    const closed=[...pendingSegments.values()].flat(), current=segmentRecords(90000);
    const groups=new Map();
    collectXpProgress(groups,[...closed,...current]);
    return [...groups.values()].map(group=>[group.ascension,...xpProgressRates(group.days)]);
  })()`);
  assert.deepEqual(result.map(([ascension,{ms,xp}]) => [ascension,ms,xp]),
    [[1,24000,100],[2,40000,150]]);
});

test('daily totals weight by captured time and compare each cave with its own prior day', () => {
  const run = loadMeter();
  const result = run(`(()=>{
    const sample=(day,ms,xp,maxMana,ascension=3)=>({character:'Sonia',ascension,day,ms,xp,
      manaMs:maxMana?ms:0,manaArea:ms*maxMana});
    const capture=(segment,cave,xpProgress)=>({id:segment,source:'Capture',segment,room:'room|',cave,xpProgress});
    const first=capture('a','Dragon 6',[sample('2026-11-30',900000,2000000,1000)]);
    const rows=[first,{...first,id:'duplicate'},capture('b','Dragon 6',[sample('2026-11-30',2700000,3000000,3000)]),
      capture('c','Dragon 6',[sample('2026-12-01',3600000,8000000,5000)]),
      capture('d','Scales 6',[sample('2026-12-01',3600000,4000000,0)]),
      capture('legacy','Scales 6',undefined)];
    const groups=new Map();
    collectXpProgress(groups,rows);
    const group=[...groups.values()][0];
    return [xpProgressRates(group.days),xpProgressRates(group.caves)];
  })()`);
  const [days,caves] = result;
  assert.equal(days[0].rate, 5e6);
  assert.equal(days[0].maxMana, 2500);
  assert.equal(days[1].rate, 6e6);
  assert.equal(days[1].maxMana, 5000);
  assert.ok(Math.abs(days[1].change - 0.2) < 1e-10);
  assert.ok(Math.abs(caves[1].change - 0.6) < 1e-10);
  assert.equal(caves[2].maxMana, null);
  assert.equal(caves[2].change, null);
});

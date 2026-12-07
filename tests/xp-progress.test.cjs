const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

function loadMeter() {
  const meter = vm.createContext({crypto: webcrypto, structuredClone, setInterval() {}, state: {},
    ready: false, live: {people: new Map()}, catalogSentryRoom: () => false});
  for (const file of ['database.js', 'cave-labels.js', 'xp-progress.js', 'xp-progress-view.js', 'journal.js']) {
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

test('legacy samples group only level 99 player captures and prefer newer progress checkpoints', () => {
  const run = loadMeter();
  const result = run(`(()=>{
    const start=new Date(2026,10,30,23,59,0).getTime();
    const capture=(segment,fields)=>({source:'Capture',segment,actor:'Sonia',role:'Player',
      started:start,offsetMs:0,duration:120000,heldControl:'[100,200,99,[],[],[]]',
      date:start+120000,xp:300,mana:{capMean:1000,ms:90000},room:'room|',cave:'Dragon 6',...fields});
    const old=capture('old');
    const recorded={character:'Sonia',ascension:4,day:'2026-12-01',ms:120000,xp:500,manaMs:0,manaArea:0};
    const groups=new Map();
    collectXpProgress(groups,[
      {...old,actor:'Dara',role:'Mage'},old,{...old,id:'duplicate'},
      capture('before',{heldControl:'[100,200,98,[],[],[]]'}),
      capture('unknown',{heldControl:'unreadable'}),
      capture('untimed',{started:undefined,date:undefined}),
      capture('no-xp',{xp:undefined}),
      capture('modern'),capture('modern',{actor:'Dara',role:'Mage',xpProgress:[recorded]}),
      capture('empty'),capture('empty',{actor:'Dara',role:'Mage',xpProgress:[]})
    ]);
    return [...groups.values()].map(group=>[group.ascension,xpProgressRates(group.days)]);
  })()`);
  assert.equal(result.length,2);
  const [[unknown,days],[ascension,recorded]] = result;
  assert.equal(unknown,null);
  assert.deepEqual(days.map(({day,ms,xp,manaMs,maxMana,estimated}) => [day,ms,xp,manaMs,maxMana,estimated]), [
    ['2026-11-30',60000,150,45000,1000,true],
    ['2026-12-01',60000,150,45000,1000,true]
  ]);
  assert.equal(ascension,4);
  assert.equal(recorded.length,1);
  assert.equal(recorded[0].xp,500);
  assert.equal(recorded[0].estimated,false);
});

test('legacy timestamps fall back to the saved end time and missing mana leaves XP available', () => {
  const run = loadMeter();
  const result = run(`legacyXpProgress({actor:'Sonia',role:'Player',heldControl:'[100,200,99,[],[],[]]',
    date:new Date(2026,11,1,12).getTime(),duration:60000,xp:0,mana:{capMin:50,capMax:100,ms:60000}})`);
  assert.deepEqual(result,[{character:'Sonia',ascension:null,day:'2026-12-01',ms:60000,
    xp:0,manaMs:0,manaArea:0,estimated:false}]);
});

test('all recorded days includes overlapping ascensions without mixing their rates or daily changes', () => {
  const run = loadMeter();
  const result = run(`(()=>{
    const scope=(character,ascension,latest,entries)=>{
      const day=(date,xp)=>({day:date,ms:3600000,xp,manaMs:3600000,manaArea:1200*3600000});
      const days=new Map(entries.map(([date,xp])=>[date,day(date,xp)]));
      const caves=new Map([...days].map(([date,row])=>[date,{...row,label:'Dragon 6'}]));
      return [JSON.stringify([character,ascension]),{character,ascension,latest,days,caves}];
    };
    const views=buildXpProgressViews(new Map([
      scope('Sonia',null,1,[['2026-11-29',300],['2026-12-01',600]]),
      scope('Sonia',4,2,[['2026-11-30',700]]),
      scope('Sonia',5,4,[['2026-12-01',900],['2026-12-02',1800]]),
      scope('Other',2,3,[['2026-12-03',500]])
    ]));
    const first=views.values().next().value;
    const cells=rows=>rows.map(({day,ascension,rate,change})=>[day,ascension,rate,change]);
    return {name:first.name, character:first.character, days:cells(xpProgressViewRates(first,'days')),
      caves:cells(xpProgressViewRates(first,'caves'))};
  })()`);
  assert.equal(result.name,'All recorded days');
  assert.equal(result.character,'Sonia');
  const expected=[
    ['2026-11-29',null,300,null], ['2026-11-30',4,700,null],
    ['2026-12-01',null,600,1], ['2026-12-01',5,900,null], ['2026-12-02',5,1800,1]
  ];
  assert.deepEqual(result.days,expected);
  assert.deepEqual(result.caves,expected);
});

test('an impossible calendar date cannot contribute to daily XP', () => {
  const run = loadMeter();
  assert.equal(run(`(()=>{
    const groups = new Map();
    const sample = {character:'Sonia',ascension:0,day:'2026-02-30',ms:1000,xp:100,manaMs:0,manaArea:0};
    collectXpProgress(groups,[{source:'Capture',segment:'a',room:'room',xpProgress:[sample]}]);
    return groups.size;
  })()`),0);
});

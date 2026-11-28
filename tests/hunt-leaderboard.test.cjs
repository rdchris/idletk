const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');

function context(){
  const ctx=vm.createContext({});
  for(const name of ['cave-catalog','cave-labels','database','tier-catalog','hunt-summary','hunt-rank-roster']){
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+name+'.js','utf8'),ctx);
  }
  return ctx;
}

test('ranked rosters span rooms, count credited support once, and keep weapon swaps and zeroes',()=>{
  const ctx=context(),hunt=ctx.newHuntSummary('h');
  function row(segment,actor,weapon,damage,duration,lineup,role='warrior'){
    ctx.addHuntRow(hunt,{segment,actor,weapon,damage,duration,lineup,role,source:'Capture',supportDamage:actor==='Kardov'?100:0});
  }
  row('a','Sonia','sa_san_dark_staff_ppp',800,10000,'Kardov / Late','Player');
  row('a','Kardov','spectral_leaf',200,10000,'Kardov / Late');
  row('a','Shared venom','Unknown weapon',100,10000,'Kardov / Late','Unassigned');
  row('b','Sonia','white_moon_axe',400,20000,'Kardov / Silent','Player');
  row('b','Kardov','spectral_leaf',400,20000,'Kardov / Silent');
  row('b','Silent','Unknown weapon',0,20000,'Kardov / Silent');
  row('b','Troops','Unknown weapon',120,20000,'Kardov / Silent','Ally');
  const summary=ctx.summarizeHunt(hunt);
  const roster=JSON.parse(JSON.stringify(ctx.rankedHuntRoster(summary)));
  assert.equal(summary.ms,30000);
  assert.equal(summary.damage,2020);
  assert.deepEqual(roster,[
    {name:'Sonia',items:['sa san dark staff ppp','white moon axe'],dps:40,role:'Player'},
    {name:'Kardov',items:['spectral leaf'],dps:20,role:'warrior'},
    {name:'Silent',items:['Unknown weapon'],dps:0,role:'warrior'},
    {name:'Late',items:['Unknown weapon'],dps:null}
  ]);
  assert.equal(ctx.rankWeapon(roster[0].items[0]).label,'Sa San Dark staff+++');
  assert.equal(ctx.rankWeapon('sa_san_dark_staff_ppp').icon,'dark_staff');
});

test('a missing actor row in one listed segment does not turn partial damage into a full-hunt rate',()=>{
  const ctx=context(),hunt=ctx.newHuntSummary('old');
  const row={duration:60000,source:'Capture',lineup:'Kardov',damage:6000,weapon:'sword'};
  ctx.addHuntRow(hunt,{...row,segment:'1',actor:'Kardov'});
  ctx.addHuntRow(hunt,{...row,segment:'2',actor:'Sonia'});
  const roster=ctx.rankedHuntRoster(ctx.summarizeHunt(hunt));
  assert.equal(roster.find(m=>m.name==='Kardov').dps,null);
  assert.equal(roster.find(m=>m.name==='Sonia').dps,50);
});

test('rankings keep the last captured model across rooms and count shared time once',()=>{
  const ctx=context(),hunt=ctx.newHuntSummary('raid');
  const row={role:'warrior',lineup:'Kardov / Silent',source:'Capture',damage:0,duration:450000};
  for(const [segment,offsetMs] of [['second',450000],['first',0]]){
    for(const actor of ['Sonia','Kardov'])ctx.addHuntRow(hunt,{...row,actor,segment,offsetMs,portrait:actor+segment});
  }
  const summary=ctx.summarizeHunt(hunt);
  assert.equal(summary.ms,900000);
  assert.equal(ctx.meetsHuntMinimum(summary.ms),true);
  for(const ms of [899999,null,NaN,Infinity])assert.equal(ctx.meetsHuntMinimum(ms),false);
  const roster=ctx.rankedHuntRoster(summary);
  assert.equal(roster.find(m=>m.name==='Kardov').portrait,'Kardovsecond');
  assert.equal(roster.find(m=>m.name==='Silent').portrait,undefined);
});

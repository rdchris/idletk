const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');

const env=vm.createContext({});
for(const file of ['database','performance','evidence-pickers','tier-catalog','hunt-rank-roster','hunt-companions','best-hunt-context','records']){
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),env);
}
const row=(actor,damage,extra={})=>({
  source:'Capture',actor,damage,role:'Poet',player:'Lyra',lineup:'Vale / Moss',
  segment:'a',room:'Sentry',cave:'Dragon 6',sentryRoom:true,archiveSentryOnly:true,
  duration:60000,started:1000,size:3,weapon:'war_axe',kit:'Heal',...extra
});
function ranks(hunts,method){
  const collected=Object.entries(hunts).map(([id,rows])=>[id,env.collectRecruitPowerHunt(rows)]);
  return Array.from(env.buildRecruitPowerRankings(new Map(collected),method));
}

test('all-time rankings keep one qualifying record per recruit and weapon edition',()=>{
  const ranked=ranks({
    one:[row('Vale',3000),row('Vale',9000,{segment:'b'}),
      row('Vale',9000,{segment:'c',weapon:'war_axe_p'}),row('Lyra',60000),row('Troops',30000)],
    two:[row('Vale',1800,{started:2000}),row('Moss',0,{started:2000})],
    three:[row('Vale',150000,{duration:59999,started:3000})]
  });
  assert.deepEqual(ranked.map(r=>[r.name,r.weapon,r.dps,r.hunt]),
    [['Vale','War axe+',150,'one'],['Vale','War axe',100,'one'],['Moss','War axe',0,'two']]);
});

test('short segments can qualify together when their hunt settings match',()=>{
  const mana=cap=>({ms:40000,capMin:cap,capMax:cap});
  const sample=(damage,extra={})=>row('Vale',damage,{duration:40000,mana:mana(2e6),...extra});
  const same=[sample(2000),sample(6000,{segment:'b'})];
  const first=ranks({one:same})[0];
  assert.equal(first.ms,80000);
  assert.equal(first.dps,100);
  for(const different of [{room:'Elsewhere'},{mana:mana(4e6)},{kit:'Strike'}]) {
    assert.equal(ranks({one:[same[0],{...same[1],...different}]}).length,0);
  }
  assert.equal(ranks({one:[same[0]],two:[same[1]]}).length,0);
});

test('all-time top five uses only one score per hunt and ranks by the mean',()=>{
  const hunts={
    a:[row('Vale',60000),row('Vale',54e3,{room:'Another room',segment:'b'}),row('Moss',21e3)],
    b:[row('Vale',3000),row('Moss',21e3)],
    c:[row('Vale',2400)],
    d:[row('Vale',1800)],
    e:[row('Vale',1200)],
    f:[row('Vale',60)]
  };
  assert.deepEqual(ranks(hunts).map(r=>[r.name,r.score]),[['Vale',1000],['Moss',350]]);
  const top=ranks(hunts,'top-five');
  assert.deepEqual(top.map(r=>[r.name,r.score,r.sample.length]),[['Moss',350,2],['Vale',228,5]]);
  assert.deepEqual(Array.from(top[1].sample,r=>r.hunt),['a','b','c','d','e']);
});

test('legacy Sonia and saved player roles identify leaders without absorbing Poet-class recruits',()=>{
  const legacy=actor=>row(actor,6000,{player:undefined,lineup:'Vale'});
  assert.deepEqual(ranks({one:[legacy('Sonia'),legacy('Vale')]}).map(r=>r.name),['Vale']);
  const recorded=[legacy('Sonia'),{...legacy('Other'),role:'Player'}];
  assert.deepEqual(ranks({one:recorded}).map(r=>r.name),['Sonia']);
});

test('best rankings use the selected damage basis and require a measured amount',()=>{
  const rows=[row('Vale',9000,{effectiveDamage:3600,supportDamage:6600}),row('Moss',7200,{effectiveDamage:5400}),
    row('Ivy',3000),row('Renn',0)];
  assert.deepEqual(ranks({one:rows}).map(r=>[r.name,r.dps]),[['Vale',150],['Moss',120],['Ivy',50],['Renn',0]]);
  assert.deepEqual(ranks({one:rows.map(env.effectiveRun)}).map(r=>[r.name,r.dps]),[['Moss',90],['Vale',60],['Renn',0]]);
});

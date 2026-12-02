const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');

const env=vm.createContext({$:()=>({})});
for(const file of ['cave-catalog','cave-labels','database','performance','hunt-summary','table-sort','evidence-pickers','held-model','role-ratings','tier-model','records']){
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),env);
}
const row=(actor,damage,extra={})=>({
  source:'Capture',actor,damage,role:'Poet',player:'Lyra',lineup:'Vale / Moss',hunt:'one',
  segment:'a',room:'Sentry',cave:'Dragon 6',sentryRoom:true,archiveSentryOnly:true,
  duration:60000,started:1000,size:3,weapon:'staff',kit:'Heal',...extra
});
const board=(hunts,changes={})=>env.buildRecordBoard(hunts,{
  main:false,actor:'',rank:'dps',basis:'cap',room:'',weapon:'',min:60000,...changes
});

test('each recruit gets one all-time best, and history retains every hunt they joined',()=>{
  const hunts=new Map([
    ['one',env.collectHuntRecords([row('Vale',3000),row('Vale',9000,{segment:'b'}),
      row('Vale',9000,{segment:'c',weapon:'leaf'}),row('Lyra',60000),row('Troops',30000)])],
    ['two',env.collectHuntRecords([row('Vale',1800,{hunt:'two',started:2000,role:'Poet'}),
      row('Moss',0,{hunt:'two',started:2000})])],
    ['three',env.collectHuntRecords([row('Vale',150000,{duration:59999,started:3000})])],
    ['four',env.collectHuntRecords([row('Lyra',12000,{lineup:'Vale',started:4000})])]
  ]);
  const {ranked}=board(hunts);
  assert.deepEqual(Array.from(ranked,r=>[r.name,r.hunts,r.best?.dps]),[['Vale',4,150],['Moss',3,0]]);
  const {history}=board(hunts,{actor:'Vale'});
  assert.deepEqual(Array.from(history,h=>[h.id,h.best?.dps]),[['one',150],['two',30],['three',undefined],['four',undefined]]);
  assert.equal(board(hunts,{actor:'Vale',weapon:'staff'}).history[0].best.dps,100);
  assert.deepEqual(Array.from(board(hunts,{main:true}).ranked,m=>m.name),['Lyra']);
  assert.equal(board(hunts,{main:true}).ranked[0].best.dps,1000);
});

test('mana basis and filters change the winner while preserving attendance and missing readings',()=>{
  const mana=(cap,mean)=>({ms:60000,capMin:cap,capMax:cap,mean});
  const hunt=env.collectHuntRecords([row('Vale',24000,{mana:mana(4e6,1e6)}),
    row('Vale',12000,{segment:'b',room:'Other',mana:mana(1e6,1e6)}),
    row('Vale',60000,{segment:'c',weapon:'axe'})]);
  const hunts=new Map([['one',hunt]]);
  assert.equal(board(hunts).ranked[0].best.dps,1000);
  assert.equal(board(hunts,{rank:'ratio'}).ranked[0].best.ratio,200);
  assert.equal(board(hunts,{rank:'ratio',basis:'mean'}).ranked[0].best.ratio,400);
  const noMana=board(hunts,{actor:'Vale',rank:'ratio',weapon:'axe'}).history;
  assert.equal(noMana.length,1);
  assert.equal(noMana[0].best,null);
  assert.equal(board(hunts,{actor:'Vale',rank:'ratio',room:'Sentry'}).history[0].best.ratio,100);
});

test('legacy Sonia and saved player roles identify leaders without absorbing Poet-class recruits',()=>{
  const legacy=actor=>row(actor,6000,{player:undefined,lineup:'Vale',role:'Poet'});
  const hunts=new Map([['one',env.collectHuntRecords([legacy('Sonia'),legacy('Vale')])],
    ['two',env.collectHuntRecords([legacy('Sonia'),{...legacy('Other'),role:'Player'}])]]);
  assert.deepEqual(Array.from(board(hunts,{main:true}).ranked,m=>[m.name,m.hunts]),[['Other',1],['Sonia',1]]);
  assert.deepEqual(Array.from(board(hunts).ranked,m=>[m.name,m.hunts]),[['Sonia',1],['Vale',2]]);
});

test('excluded hunts appear in the character history and cannot win a record',()=>{
  const hunts=new Map([['ranked',env.collectHuntRecords([row('Vale',6000)])],
    ['palace',env.collectHuntRecords([row('Vale',6000000,{cave:'Tiger Palace'})],true)]]);
  const result=board(hunts,{actor:'Vale'});
  assert.equal(result.ranked[0].best.hunt,'ranked');
  assert.equal(result.ranked[0].hunts,2);
  assert.equal(result.history[1].excluded,true);
  assert.equal(result.history[1].best,null);
});

test('personal, personal plus debuffs, and total rank by the selected damage credit',()=>{
  const skills={
    'Weapon · winter scepter':{damage:2400},'Weapon support · winter scepter':{damage:3000},
    'Skill support · Requiem':{damage:1200},'Skill support · Valor':{damage:1800},
    'Weapon support · spectral leaf':{damage:600}
  };
  const mana={ms:60000,capMin:2e6,capMax:2e6,mean:1e6};
  const hunts=new Map([['one',env.collectHuntRecords([
    row('Vale',9000,{mana,supportDamage:6600,stats:{skills},rawDamage:5000}),
    row('Moss',7200,{mana,supportDamage:0}),row('Lyra',1200,{mana,stats:{skills:{'Skill support · Scourge':{damage:1200}}}})
  ])]]);
  assert.deepEqual(Array.from(board(hunts).ranked,m=>[m.name,m.best.dps]),[['Vale',150],['Moss',120]]);
  assert.deepEqual(Array.from(board(hunts,{credit:'debuffs'}).ranked,m=>[m.name,m.best.dps]),[['Moss',120],['Vale',110]]);
  const best=changes=>board(hunts,{actor:'Vale',...changes}).history[0].best;
  assert.equal(best({credit:'personal'}).dps,40);
  assert.equal(best({credit:'debuffs',rank:'ratio'}).ratio,55);
  assert.equal(best({credit:'debuffs',rank:'ratio',basis:'mean'}).ratio,110);
  assert.equal(best({credit:'total'}).debuffDps,70);
  assert.equal(board(hunts,{main:true,credit:'debuffs'}).history[0].best.dps,20);
});

test('debuff records pool captured time and require a breakdown for the whole setup',()=>{
  const known=row('Vale',6000,{stats:{skills:{
    'Swing / on-hit':{damage:3600},'Weapon support · Sa san cursed blade++':{damage:1200},
    'Weapon support · musical charm':{damage:600},'Skill support · Inspire':{damage:600}
  }}});
  const best=(extra,credit)=>board(new Map([['one',env.collectHuntRecords([known,
    row('Vale',1200,{duration:120000,segment:'b',...extra})])]]),{actor:'Vale',credit}).history[0].best;
  const pooled=best({supportDamage:0},'debuffs');
  assert.equal(pooled.dps,6600/180);
  assert.equal(pooled.debuffDps,10);
  for(const extra of [{supportDamage:600},{contributed:600},
    {supportDamage:600,stats:{skills:{'Skill support · Scourge':{damage:300},'Other skills':{damage:900}}}},
    {supportDamage:600,stats:{skills:{'Skill support · Unknown':{damage:600}}}}]){
    assert.equal(best(extra,'debuffs'),null);
    assert.equal(best(extra,'total').dps,40);
    assert.equal(best(extra,'total').debuffDps,null);
  }
  assert.equal(best({supportDamage:600},'personal').dps,4200/180);
});

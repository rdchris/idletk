const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');

const env=vm.createContext({$:()=>({})});
for(const file of ['cave-catalog','cave-labels','database','performance','hunt-summary','table-sort','evidence-pickers','records']){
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

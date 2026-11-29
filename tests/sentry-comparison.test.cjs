const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');

function archive(){
  const elements=new Map(),tables=[];
  function element(){
    return {elements:{order:{}},children:[],cells:[],addEventListener(){},
      append(...children){this.children.push(...children)},replaceChildren(){this.children=[]},
      querySelectorAll(){return []}};
  }
  const $=id=>{
    if(!elements.has(id))elements.set(id,element());
    return elements.get(id);
  };
  const ctx=vm.createContext({$,document:{createElement:element},tierUpdates:{addEventListener(){}},
    format:n=>String(n),
    readableItem:item=>item});
  for(const file of ['database','table-sort','cave-catalog','cave-labels','hunt-summary','hunt-leaderboard','hunt-search']){
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);
  }
  ctx.metricTable=(_root,headers,rows,sort)=>tables.push(JSON.parse(JSON.stringify({headers,rows,sort})));
  return {ctx,tables};
}

function hunt(ctx,id,rows){
  const summary=ctx.newHuntSummary(id);
  for(const row of rows)ctx.addHuntRow(summary,{source:'Capture',hunt:id,actor:'Sonia',
    weapon:'sword',damage:0,room:'TK060250|',duration:1000,supportDamage:0,...row});
  return ctx.summarizeHunt(summary);
}

test('confirmed Sentry visits count damage by actor and count shared time once',()=>{
  const {ctx}=archive();
  const h=hunt(ctx,'A',[
    {segment:'ordinary',damage:800,weapon:'wand'},
    {segment:'sentry',room:'TK060255|TK060250',damage:60,supportDamage:10},
    {segment:'sentry',room:'TK060255|TK060250',damage:40,actor:'Recruit'},
    {segment:'unknown',room:'unknown',damage:900,actor:'Away'},
    {segment:'back',room:'TK060255|TK060250',duration:3000,damage:20,weapon:'knife'}
  ]);
  assert.equal(h.confirmedSentryMs,4000);
  assert.equal(h.sentryMs,null);
  assert.equal(h.sentryDamage,120);
  assert.equal(h.sentryDps,30);
  assert.equal(h.sentry.actors.get('Sonia'),80);
  assert.equal(h.sentry.supportByActor.get('Sonia'),10);
  assert.deepEqual(Array.from(h.sentry.weapons.get('Sonia')),['sword','knife']);
  assert.equal(h.sentry.actors.has('Away'),false);
});

test('A/B compares only Sentry damage and sorts contributions by damage',()=>{
  const {ctx,tables}=archive();
  const A=hunt(ctx,'A',[
    {segment:'ordinary',damage:800,actor:'Outside'},
    {segment:'sentry',sentryRoom:true,damage:60,supportDamage:10},
    {segment:'sentry',sentryRoom:true,damage:80,actor:'Recruit'}
  ]);
  const B=hunt(ctx,'B',[{segment:'ordinary',damage:900},{segment:'sentry',sentryRoom:true,damage:0}]);
  ctx.$('huntDuel').scrollIntoView=()=>{};
  ctx.pickHunt('A',A);ctx.pickHunt('B',B);
  assert.deepEqual(tables[0].rows.slice(0,3),[
    ['Sentry damage','140','0','-140'],['Sentry DPS','140','0','-140'],['Confirmed Sentry seconds','1','1','0']
  ]);
  assert.deepEqual(tables[1].sort.initial,{col:2,desc:true});
  assert.deepEqual(tables[1].rows.map(row=>row.slice(0,3)),[['Recruit','A','80'],['Sonia','A','60'],['Sonia','B','0']]);
  assert.equal(hunt(ctx,'C',[{segment:'ordinary',damage:900}]).sentryDamage,null);
});


test('normalized DPS uses time-weighted Sentry max mana once per segment and needs 95% coverage',()=>{
  const {ctx}=archive();
  const mana=(capMean,ms)=>({capMin:capMean,capMax:capMean,capMean,mean:1,ms});
  const sameRoom={sentryRoom:true,room:'TK060255'};
  const first={...sameRoom,segment:'first',damage:100,mana:mana(2e6,1000)};
  const second={...sameRoom,segment:'second',damage:200,duration:3000,mana:mana(6e6,3000)};
  const ordinary={segment:'ordinary',damage:999,duration:8000,mana:mana(16e6,8000)};
  const h=hunt(ctx,'A',[ordinary,first,{...first,actor:'Recruit',damage:100},second]);
  assert.equal(h.sentryDps,100);
  assert.equal(h.sentryDpsPerMana,20);
  assert.equal(ctx.huntScore(h,'dps',true),20);
  assert.equal(hunt(ctx,'B',[first,{...second,mana:mana(6e6,2700)}]).sentryDpsPerMana,null);
});

test('hunt history defaults to Total DPS and can rank all matches by DPS per Sonia mana',async()=>{
  const {ctx,tables}=archive();
  const mana=cap=>({capMin:cap,capMax:cap,mean:1,ms:1000});
  const a=hunt(ctx,'A',[{segment:'sentry',sentryRoom:true,damage:120,mana:mana(4e6),date:1000}]);
  const b=hunt(ctx,'B',[{segment:'sentry',sentryRoom:true,damage:60,mana:mana(1e6),date:2000}]);
  const c=hunt(ctx,'C',[{segment:'ordinary',damage:9999,date:3000}]);
  let order='sentryDps';
  ctx.FormData=class {constructor(){return [['room',''],['actor',''],['weapon',''],['order',order]]}};
  ctx.visitHuntSummaries=async visit=>[c,b,a].forEach(visit);
  await ctx.listHunts(true);
  assert.deepEqual(tables[0].headers.slice(2,4),['Total DPS','DPS per 1M Sonia max mana']);
  assert.deepEqual(tables[0].sort.initial,{col:2,desc:true});
  assert.deepEqual(tables[0].rows.map(row=>row.slice(2,4)),[['120','30'],['60','60'],['—','—']]);

  order='sentryDpsPerMana';
  await ctx.listHunts(true);
  assert.deepEqual(tables[1].sort.initial,{col:3,desc:true});
  assert.deepEqual(tables[1].rows.map(row=>row.slice(2,4)),[['60','60'],['120','30'],['—','—']]);

  order='heading';
  vm.runInContext("ledgerOrders.set('huntList',{col:3,desc:false})",ctx);
  await ctx.listHunts(true);
  assert.deepEqual(tables[2].rows.map(row=>row[3]),['30','60','—']);
  const page=fs.readFileSync('IdleTK-Browser-Meter/archive.html','utf8');
  assert.match(page,/<select name="order"><option value="sentryDps">/);
});

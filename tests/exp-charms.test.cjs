const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');

function context(...files){
  const ctx=vm.createContext({});
  for(const file of files)vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);
  return ctx;
}
const ctx=context('exp-charms','database','model');
const fine='fine_grand_exp_charm_ppp';
const player={level:99,activeExpCharm:{identifier:fine,remainingExp:5e11},inventory:[
  {identifier:fine,charmActive:true},null,{identifier:'cracked_grand_exp_charm',amount:4},
  {identifier:'grand_exp_charm_ppp',amount:4},{identifier:'large_exp_charm_ppp',amount:6},
  {identifier:'medium_exp_charm_ppp',amount:18},{identifier:'grand_exp_charm'},
  {identifier:'fine_medium_exp_charm_ppp'},{identifier:'exp_charm'}]};

test('a partial active token, mixed bag stacks, locked spares and Minor charms are counted once',()=>{
  const balance=ctx.readExpCharms(player);
  assert.equal(balance.remaining,5e11);
  assert.equal(balance.spares,30);
  assert.equal(balance.total,5e11+4*125e9*27+6*50e9*27+18*20e9*27+125e9+1.5*20e9*27);
  const same=ctx.readExpCharms({...player,inventory:[...player.inventory,{identifier:fine,amount:2,locked:true}]});
  assert.equal(same.matchingSpares,2);
  assert.equal(same.total-balance.total,2*1.5*125e9*27);
  const minor=ctx.readExpCharms({...player,level:98,expCharmRemaining:125});
  assert.equal(minor.id,'exp_charm');assert.equal(minor.total,125);assert.equal(minor.spares,0);
  assert.equal(ctx.readExpCharms({level:99}),null);
});

test('actual charge loss establishes both ETAs independently of restocks, pauses and full bars',()=>{
  const meter={},initial={...ctx.readExpCharms(player),total:6000,remaining:2000};
  const read=(t,changes={},full=false)=>{
    ctx.observeCharmBalance(meter,{...initial,...changes},t,full);
    return ctx.charmForecast(meter,t);
  };
  assert.equal(read(0).current,'Measuring pace');
  let next=read(10000,{remaining:1500,total:11500});
  assert.equal(next.current,30000);assert.equal(next.all,230000);
  next=read(20000,{id:'grand_exp_charm',remaining:9500,total:9500});
  assert.equal(next.current,190000); // Automatic handoff is not consumption.
  assert.equal(read(21000,{paused:true}).all,'Paused');
  assert.equal(read(22000,{},true).current,'XP bar full');
  assert.equal(read(23000).current,'Measuring pace');
  assert.equal(read(43000).all,'No drain observed');
  assert.equal(ctx.charmForecast(meter,150000).current,'Awaiting reading');
  assert.equal(read(160000,{remaining:0,total:0,id:''}).all,'None in bag');
});

test('capture reads the pre-grant charm bonus and preserves total XP for an unknown binding',()=>{
  const before='let p=yt.liveGrantBreakdown(this.player,_),g=p.total,b=Number(this.player.expCharmRemaining)||0,';
  assert.equal(ctx.charmBonusArgument(before,before.length,'recordXp(g)'),'p.bonus');
  assert.equal(ctx.charmBonusArgument(before,before.length,'recordXp(b)'),'null');
  assert.equal(ctx.charmBonusArgument('',0,'recordXp(g)'),'null');
  const segments=[{xp:300,charmXp:150},{xp:90,charmXp:0}];
  assert.equal(ctx.huntExperience(segments,true),240);
  assert.equal(ctx.huntExperience(segments),390);
  for(const charmXp of [undefined,null,-1,3000])assert.equal(ctx.huntExperience([...segments,{xp:100,charmXp}],true),null);
  assert.equal(ctx.huntExperience([{xp:0}],true),0);
});

test('overall and mana-weighted leaderboard switches rerank XP totals and rates, while DPS retains legacy hunts',()=>{
  const elements=new Map(),rows=[];
  const $=id=>{
    if(!elements.has(id))elements.set(id,{value:'',checked:false,replaceChildren(){},append(){},addEventListener(){}});
    return elements.get(id);
  };
  const page=vm.createContext({$,tierUpdates:{addEventListener(){}},document:{createElement:()=>({})}});
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/hunt-leaderboard.js','utf8'),page);
  $('rankOrder').value='rank';page.compareValues=(a,b)=>a-b;
  page.rankHuntCard=(h,rank,metric,weighted)=>rows.push([h.id,page.huntScore(h,metric,weighted)]);
  page.captures=[
    {id:'boosted',dps:100,xp:300,rankXp:100,rate:600,rankRate:200,cap:2e6},
    {id:'unboosted',dps:80,xp:150,rankXp:150,rate:300,rankRate:300,cap:2e6},
    {id:'legacy',dps:90,xp:400,rankXp:null,rate:800,rankRate:null,cap:2e6}
  ];
  vm.runInContext('rankedHunts=captures',page);
  function ranks(metric,include,weighted){
    rows.length=0;$('huntMetric').value=metric;$('rankIncludeCharms').checked=include;$('huntBasis').value=weighted?'mana':'raw';
    $('rankIncludeCharms').onchange();
    return rows;
  }
  assert.deepEqual(ranks('xp',false,false),[['unboosted',150],['boosted',100]]);
  assert.deepEqual(ranks('xp',true,false),[['legacy',400],['boosted',300],['unboosted',150]]);
  assert.deepEqual(ranks('rate',false,true),[['unboosted',150],['boosted',100]]);
  assert.deepEqual(ranks('rate',true,true),[['legacy',400],['boosted',300],['unboosted',150]]);
  assert.deepEqual(ranks('dps',false,false),[['boosted',100],['legacy',90],['unboosted',80]]);
  const html=fs.readFileSync('IdleTK-Browser-Meter/archive.html','utf8');
  assert.doesNotMatch(html.match(/<input[^>]+id="rankIncludeCharms"[^>]*>/)[0],/\bchecked\b/);
});

test('pipe ETA uses observed hunt time and resets on restock or a missing reading',()=>{
  const meter={};
  function read(time,count){
    ctx.observePipeCount(meter,count,time);
    return ctx.pipeForecast(meter,time);
  }
  assert.equal(read(0,12).eta,'Measuring use rate');
  assert.equal(read(60000,10).eta,300000);
  assert.equal(read(70000,18).eta,'Measuring use rate');
  assert.equal(read(80000,null).count,null);
  assert.equal(read(90000,5).eta,'Measuring use rate');
  assert.equal(read(200000,3).eta,'Measuring use rate');
  assert.equal(ctx.pipeForecast(meter,300000).count,null);
  assert.equal(read(310000,0).eta,'Out of pipes');
});

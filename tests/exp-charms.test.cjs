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
  assert.equal(balance.count,31);
  assert.equal(balance.total,5e11+4*125e9*27+6*50e9*27+18*20e9*27+125e9+1.5*20e9*27);
  const same=ctx.readExpCharms({...player,inventory:[...player.inventory,{itemId:7,amount:2,locked:true}],
    itemDefinitionForInstance:item=>item.itemId===7?{identifier:fine}:null});
  assert.equal(same.matchingSpares,2);
  assert.equal(same.total-balance.total,2*1.5*125e9*27);
  const minor=ctx.readExpCharms({...player,level:98,expCharmRemaining:125});
  assert.equal(minor.id,'exp_charm');assert.equal(minor.total,125);assert.equal(minor.count,1);
  assert.equal(ctx.readExpCharms({level:99}),null);
});

test('actual charge loss establishes the bag ETA independently of restocks, pauses and full bars',()=>{
  const meter={},initial={...ctx.readExpCharms(player),total:6000,remaining:2000};
  const read=(t,changes={},full=false)=>{
    ctx.observeCharmBalance(meter,{...initial,...changes},t,full);
    return ctx.charmForecast(meter,t);
  };
  assert.equal(read(0).all,'Measuring pace');
  let next=read(10000,{remaining:1500,total:11500});
  assert.equal(next.all,230000);
  next=read(20000,{id:'grand_exp_charm',remaining:9500,total:9500});
  assert.equal(next.all,190000); // Automatic handoff is not consumption.
  assert.equal(read(21000,{paused:true}).all,'Paused');
  assert.equal(read(22000,{},true).all,'XP bar full');
  assert.equal(read(23000).all,'Measuring pace');
  assert.equal(read(43000).all,'No drain observed');
  assert.equal(ctx.charmForecast(meter,150000).all,'Awaiting reading');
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

test('hunt capture sums Sonhi Pipes from bag stacks and distinguishes empty from unknown',()=>{
  const game=vm.createContext({setInterval(){}});
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/hunt-capture.js','utf8'),game);
  const pipes=inventory=>game.readHuntState.call({player:{inventory,
    itemDefinitionForInstance:item=>item.itemId===10048?{identifier:'sonhi_pipes'}:null}}).sonhiPipes;
  assert.equal(pipes([null,{identifier:'sonhi_pipes',amount:999},{itemId:10048,amount:12},
    {identifier:'herb_pipe',amount:60},{identifier:'sonhi_pipes'}]),1012);
  assert.equal(pipes([{identifier:'herb_pipe',amount:12}]),0);
  assert.equal(pipes([]),0);
  assert.equal(pipes(null),null);
  assert.equal(pipes([{itemId:123}]),null);
  assert.equal(pipes([{identifier:'sonhi_pipes',amount:-1}]),null);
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

test('meal supply combines active time with standing meal stacks or manually available meals',()=>{
  const minute=60000,now=500*minute;
  const player={
    standingMeal:'fried_egg',meal:{id:'noodles',until:now+7*minute},farmingBonus:1.2,
    inventory:[null,{itemId:1,amount:2},{identifier:'fried_egg'},{identifier:'warm_cake',amount:4},{identifier:'sonhi_pipes',amount:200}],
    itemDefinitionForInstance(item){return item.itemId===1?{identifier:'fried_egg'}:item}
  };
  const durations={fried_egg:30*minute,warm_cake:60*minute,noodles:30*minute};
  const durationFor=(id,p)=>(durations[id]??0)*p.farmingBonus;
  const read=changes=>ctx.readMealSupply({...player,...changes},durationFor,now);
  const standing=read({});
  assert.equal(standing.activeMs,7*minute);
  assert.equal(standing.count,3);
  assert.equal(standing.stockMs,3*36*minute);
  const manual=read({standingMeal:null});
  assert.equal(manual.count,7);
  assert.equal(manual.stockMs,(3*36+4*72)*minute);
  const expired=read({meal:{id:'noodles',until:now-1},inventory:[]});
  assert.equal(expired.activeMs+expired.stockMs,0);
  assert.equal(read({meal:null,standingMeal:'warm_cake'}).stockMs,4*72*minute);
  assert.equal(read({inventory:[]}).activeMs,7*minute);
  assert.equal(read({inventory:null}),null);
  assert.equal(read({inventory:[{identifier:'fried_egg',amount:-1}]}),null);
});

test('the meal reader uses the game clock and keeps an unavailable meal reading local to its tile',()=>{
  const source='p.meal={id:d,until:t+duration(d,p)};p.meal=restore(saved.meal,clock())';
  const binding=ctx.mealReaderBinding(source);
  const game=vm.createContext({tracker:{},duration:()=>9876,clock:()=>5000});
  vm.runInContext(binding,game);
  const player={standingMeal:'fried_egg',meal:{id:'fried_egg',until:5100},inventory:[{identifier:'fried_egg'}]};
  const supply=game.tracker.mealSupplyFor(player);
  assert.equal(supply.activeMs,100);assert.equal(supply.stockMs,9876);
  game.duration=()=>{throw Error('Meal data unavailable')};
  assert.equal(game.tracker.mealSupplyFor(player),null);
  assert.equal(ctx.mealReaderBinding('unknown game build'),'');
});

test('each supply goes red strictly below ten hours, clears independently and skips unknown ETAs',()=>{
  const html=fs.readFileSync('IdleTK-Browser-Meter/meter.html','utf8');
  assert.match(html,/>All EXP charms in the bag</);
  assert.doesNotMatch(html,/Current EXP charm|currentCharmEta/);
  const limit=10*3600000,time=12000,elements=new Map();
  const $=id=>{
    if(!elements.has(id)){
      const parent={classList:{toggle(name,on){assert.equal(name,'lowSupply');parent.low=on}}};
      elements.set(id,{value:'',parentElement:parent});
    }
    return elements.get(id);
  };
  const page=vm.createContext({$,ready:true,activeCave:'dragon',fmt:new Intl.NumberFormat('en-US'),
    setText(el,value){el.textContent=value}});
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/exp-charms.js','utf8'),page);
  const charms={previous:{id:'exp_charm',time,remaining:1,total:limit,count:2},
    intervals:[{end:time,ms:time,spent:time}]};
  const pipes={count:3600,used:1,started:0,time:10000};
  const meal={standing:'fried_egg',count:2,activeMs:limit/2,stockMs:limit/2,time};
  const render=(t,c,p,m)=>page.renderExpCharms(c,t,p,m);
  const warnings=()=>['allCharmsEta','pipeCount','mealEta'].map(id=>$(id).parentElement.low);
  render(time,charms,pipes,meal);
  assert.deepEqual(warnings(),[false,false,false]);
  assert.equal($('charmCount').textContent,'2 charms');
  assert.equal($('allCharmsEta').textContent,'10h 0m');
  assert.equal($('mealEta').textContent,'10h 0m');
  assert.equal($('mealStock').textContent,'Fried Egg · 2 in bag');
  render(time+1,{...charms,previous:{...charms.previous,total:limit-1}},{...pipes,count:3599},meal);
  assert.deepEqual(warnings(),[true,true,true]);
  assert.equal($('mealEta').textContent,'9h 59m');
  render(time,{...charms,previous:{...charms.previous,remaining:0,total:0,count:0,id:''}},{...pipes,count:0},{...meal,activeMs:0,stockMs:0,count:0});
  assert.deepEqual(warnings(),[true,true,true]);
  assert.equal($('mealEta').textContent,'Out of meals');
  render(time,{...charms,previous:{...charms.previous,paused:true}},{...pipes,used:0},null);
  assert.deepEqual(warnings(),[false,false,false]);
  render(time+90001,charms,pipes,meal);
  assert.deepEqual(warnings(),[false,false,false]);
  assert.equal($('mealEta').textContent,'Awaiting reading');
  const minute=60000,hour=60*minute;
  render(time,{...charms,previous:{...charms.previous,total:499*hour+12*minute}},
    {...pipes,count:8640},{...meal,activeMs:0,stockMs:24*hour-minute});
  assert.equal($('allCharmsEta').textContent,'20d 19h');
  assert.equal($('pipeEta').textContent,'Est. 1d left');
  assert.equal($('mealEta').textContent,'23h 59m');
  assert.equal(elements.has('currentCharmEta'),false);
});

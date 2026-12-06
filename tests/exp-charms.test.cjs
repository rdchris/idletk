const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');

function context(...files){
  const ctx=vm.createContext({});
  for(const file of files)vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);
  return ctx;
}
const ctx=context('supply-thresholds','exp-charms','database','model');
const fine='fine_grand_exp_charm_ppp';
const player={level:99,activeExpCharm:{identifier:fine,remainingExp:5e11},inventory:[
  {identifier:fine,charmActive:true},null,{identifier:'cracked_grand_exp_charm',amount:4},
  {identifier:'grand_exp_charm_ppp',amount:4},{identifier:'large_exp_charm_ppp',amount:6},
  {identifier:'medium_exp_charm_ppp',amount:18},{identifier:'grand_exp_charm'},
  {identifier:'fine_medium_exp_charm_ppp'},{identifier:'exp_charm'}]};

test('loot crops the first game atlas frame for an aliased item after its texture loads',async()=>{
  const env=context('supply-thresholds','exp-charms'),loader=new EventEmitter(),draws=[];
  const sheet={};
  const frame={source:{image:sheet},cutX:32,cutY:18,cutWidth:14,cutHeight:21};
  const icon={textureKey:'item-icon-art_stone_quartz-anim',firstFrame:'icon_quartz_p0'};
  const id='art_stone_quartz',result='data:image/png;base64,YWJj';
  let loaded=false;
  const event='filecomplete-atlasjson-'+icon.textureKey;
  const ui={load:loader,
    textures:{get(key){
      assert.equal(key,icon.textureKey);
      return {has:name=>name===icon.firstFrame,get:name=>name===icon.firstFrame?frame:null};
    }},
    _resolveItemIconAttachment:item=>item===id&&loaded?icon:null,
    _ensureItemIconLoaded(item){
      assert.equal(item,id);
      setImmediate(()=>{loaded=true;loader.emit(event)});
    }
  };
  Object.assign(env,{document:{createElement:()=>({
    getContext:()=>({drawImage:(...args)=>draws.push(args)}),toDataURL:()=>result
  })},setTimeout,clearTimeout});
  assert.equal(await env.readInventoryLootSprite({scene:{get:name=>name==='UIScene'?ui:null}},id),result);
  assert.deepEqual(draws,[[sheet,32,18,14,21,0,0,14,21]]);
  assert.equal(loader.listenerCount(event),0);
  assert.equal(loader.listenerCount('complete'),0);
});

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

test('live XP charm bonus uses the client fractions for charged, unpaused charms',()=>{
  const tracker={};
  const rules={XP_GLOBAL_SCALE:.25,XP_CHARM_RETAIL_FRACTION:.875,EXP_CHARM_CRAFTED_FRACTIONS:[.375,.4125,.45,.5]};
  const binding=ctx.xpCharmBonusBinding('Math.round((rules.XP_CHARM_RETAIL_FRACTION/rules.XP_GLOBAL_SCALE-1)*100)');
  vm.runInNewContext(binding,{tracker,rules});
  const bonus=changes=>tracker.xpCharmBonusFor({...player,...changes});
  assert.deepEqual([0,1,2,3].map(rung=>bonus({activeExpCharm:{remainingExp:1,rung}})),[50,65,80,100]);
  assert.equal(bonus({level:98,expCharmRemaining:1}),250);
  assert.equal(bonus({level:98,expCharmRemaining:0}),null);
  assert.equal(bonus({expCharmPaused:true,activeExpCharm:{remainingExp:1,rung:3}}),null);
  assert.equal(bonus({activeExpCharm:{remainingExp:0,rung:3}}),null);
  assert.equal(bonus({activeExpCharm:{remainingExp:1,rung:4}}),null);
  assert.equal(bonus({activeExpCharm:null}),null);
  assert.equal(ctx.xpCharmBonusBinding('unknown client build'),'');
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
  const page=vm.createContext({$,tierUpdates:{addEventListener(){}},document:{createElement:()=>({append(){}})}});
  page.replaceBestHuntCards=(root,cards)=>root.replaceChildren(...cards);
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/hunt-summary.js','utf8'),page);
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/hunt-lineups.js','utf8'),page);
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/hunt-leaderboard.js','utf8'),page);
  $('rankOrder').value='rank';page.compareValues=(a,b)=>a-b;
  page.rankHuntCard=(h,rank,metric,weighted)=>rows.push([h.id,page.huntScore(h,metric,weighted)]);
  page.captures=[
    {id:'boosted',dps:100,xp:300,rankXp:100,rate:600,rankRate:200,cap:2e6},
    {id:'unboosted',dps:80,xp:150,rankXp:150,rate:300,rankRate:300,cap:2e6},
    {id:'legacy',dps:90,xp:400,rankXp:null,rate:800,rankRate:null,cap:2e6}
  ];
  vm.runInContext('rankedHunts=captures.map(h=>({...h,confirmedSentryMs:600000}))',page);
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
  assert.match(html.match(/<input[^>]+id="rankIncludeCharms"[^>]*>/)[0],/\bchecked\b/);
});

test('hunt capture groups positive bag stacks by the game mana category',()=>{
  const game=vm.createContext({setInterval(){}});
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/hunt-capture.js','utf8'),game);
  const defs=[
    [10003,'ginseng','Ginseng','mana'],[10048,'sonhi_pipes','Sonhi pipes','mana'],
    [10050,'herb_pipe','Herb pipe','mana'],[10052,'aged_wine','Aged wine','mana'],
    [1,'new_mana_food','New food','mana'],[2,'mana_ring','Mana ring','equipment'],
    [3,'fried_egg','Fried egg','food']
  ].map(([id,identifier,name,master_type])=>({id,identifier,name,master_type}));
  const foods=inventory=>game.readHuntState.call({player:{
    inventory,bank:[{identifier:'sonhi_pipes',amount:50}],equipment:[{identifier:'sonhi_pipes'}],
    itemDefinitionForInstance:item=>defs.find(def=>def.id===item.itemId||def.identifier===item.identifier)
  }}).manaFoods;
  const items=foods([null,{itemId:10003,amount:12},{identifier:'herb_pipe',amount:60},{identifier:'herb_pipe'},
    {identifier:'aged_wine',amount:3},{itemId:1},{identifier:'sonhi_pipes',amount:0},
    {identifier:'fried_egg',amount:4},{identifier:'mana_ring',mana:300}]);
  assert.deepEqual(Array.from(items,food=>[food.name,food.count]),[
    ['Aged wine',3],['Ginseng',12],['Herb pipe',61],['New food',1]
  ]);
  assert.equal(foods([{itemId:10048,amount:2}])[0].id,'sonhi_pipes');
  assert.equal(foods([]).length,0);
  assert.equal(foods(null),null);
  assert.equal(foods([{itemId:123}]),null);
  assert.equal(foods([{identifier:'ginseng',amount:2},{identifier:'ginseng',amount:-1}]),null);
});

test('each mana food has an independent use rate and only current stacks retain history',()=>{
  let meter;
  function read(time,counts){
    const foods=counts&&Object.entries(counts).map(([id,count])=>({id,name:id,count}));
    meter=ctx.observeManaFoods(meter,foods,time);
    return meter&&Object.fromEntries(meter.items.map(f=>[f.id,[f.count,f.used,f.started]]));
  }
  read(0,{ginseng:12,herb_pipe:2});
  assert.deepEqual(read(60000,{ginseng:10,herb_pipe:5}),{ginseng:[10,2,0],herb_pipe:[5,0,60000]});
  assert.deepEqual(read(70000,{herb_pipe:4}),{herb_pipe:[4,1,60000]});
  assert.deepEqual(read(80000,{ginseng:8,herb_pipe:4}),{ginseng:[8,0,80000],herb_pipe:[4,1,60000]});
  assert.equal(read(90000,null),null);
  assert.deepEqual(read(95000,{ginseng:5}),{ginseng:[5,0,95000]});
  assert.deepEqual(read(200000,{ginseng:3}),{ginseng:[3,0,200000]});
  assert.deepEqual(read(1000,{ginseng:1}),{ginseng:[1,0,1000]});
  assert.deepEqual(read(2000,{}),{});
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
  assert.equal(standing.activeId,'noodles');
  assert.equal(standing.activeMs,7*minute);
  assert.equal(standing.count,3);
  assert.equal(standing.stockMs,3*36*minute);
  assert.equal(standing.stockId,'fried_egg');
  const manual=read({standingMeal:null});
  assert.equal(manual.count,7);
  assert.equal(manual.stockMs,(3*36+4*72)*minute);
  assert.equal(manual.stockId,'');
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

function supplyPage(stored=null,cmd=async()=>({})){
  const elements=new Map();
  function element(){
    const node={children:[],dataset:{},
      getAttribute(name){return node[name]??null},
      get textContent(){return node.text??node.children.map(child=>child.textContent).join('')},
      set textContent(value){node.text=value},
      append(...children){for(const child of children){child.parentElement=node;node.children.push(child)}},
      get lastElementChild(){return node.children.at(-1)},
      remove(){const siblings=node.parentElement.children;siblings.splice(siblings.indexOf(node),1)}};
    return node;
  }
  const $=id=>{
    if(!elements.has(id)){
      const node=element();
      element().append(node);
      elements.set(id,node);
    }
    return elements.get(id);
  };
  const page=vm.createContext({$,cmd,GAME_ORIGIN:'https://play.idletk.com',localStorage:{getItem:()=>stored},document:{createElement:element},ready:true,activeCave:'dragon',fmt:new Intl.NumberFormat('en-US'),
    setText(el,value){el.textContent=value}});
  for(const name of ['supply-thresholds','exp-charms'])vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+name+'.js','utf8'),page);
  return {$,elements,page,render:(t,c,f,m,v,u,tracked)=>page.renderExpCharms(c,t,f,m,v,u,tracked)};
}

test('waiting for a hunt shows current bag counts including Vita food with auto-eat off',()=>{
  const {$,page,render}=supplyPage();
  page.activeCave='';
  const time=1000,food={id:'wine',name:'Wine',count:5};
  const stock={time,items:[food]};
  const vita={time,items:[{...food,id:'apple',name:'Apple',count:3,enabled:false}]};
  render(time,{previous:{count:2,total:100,time},intervals:[]},stock,{time,count:4,stockMs:400,activeMs:0},vita);
  assert.equal($('supplyReadings').hidden,false);
  assert.deepEqual(['simpleMeal','simpleExp','simpleManaFoods','simpleVita'].map(id=>$(id).textContent),
    ['Meal 4','EXP 2','Wine ×5','Vita 3']);
  assert.equal($('vitaFoodList').children[0].textContent,'Apple3 in bagAuto-eat off');
  render(time+90001,null,stock,null,vita);
  assert.equal($('simpleMana').textContent,'Mana —');
  assert.equal($('vitaFoodList').children.length,0);
  page.ready=false;
  render(time,null,stock,null,vita);
  assert.equal($('supplyReadings').hidden,true);
});

test('consumables pair each food with its sprite and follow meal changes and expiry',async()=>{
  const requests=[];
  const sprite=id=>'data:image/png;base64,'+Buffer.from(id).toString('base64');
  const {$,render}=supplyPage(null,async(method,options)=>{
    assert.equal(method,'Runtime.evaluate');
    assert.equal(options.awaitPromise,true);
    const id=options.expression.match(/\("([a-z0-9_]+)"\):null$/)[1];
    requests.push(id);
    return {result:{value:sprite(id)}};
  });
  const time=10000,activeMs=30000;
  const meal={time,activeMs,activeId:'roasted_chicken',standing:'fried_egg',stockMs:1,count:1};
  const foods={time,items:[{id:'herb_pipe',name:'Herb pipe',count:5},{id:'aged_wine',name:'Aged wine',count:2}]};
  const renderIcons=async(t,f,m)=>{
    render(t,null,f,m);
    await new Promise(resolve=>setImmediate(resolve));
    render(t,null,f,m);
  };
  const icon=$('mealSupplyIcon'), list=$('manaFoodList');
  await renderIcons(time,foods,meal);
  assert.equal(icon.src,sprite('roasted_chicken'));
  assert.equal(icon.alt,'Roasted Chicken');
  assert.equal($('simpleMealIcons').src,sprite('roasted_chicken'));
  assert.deepEqual($('simpleManaFoods').children.map(row=>row.children[0].src),[sprite('herb_pipe'),sprite('aged_wine')]);
  assert.equal($('mealStock').textContent,'Fried Egg · 1 in bag');
  assert.equal(list.children[0].children[0].children[0].src,sprite('herb_pipe'));
  assert.equal(list.children[1].children[0].children[0].src,sprite('aged_wine'));
  assert.deepEqual(requests,['herb_pipe','aged_wine','roasted_chicken']);
  await renderIcons(time+activeMs,{...foods,items:[foods.items[1]]},meal);
  assert.equal(icon.src,sprite('fried_egg'));
  assert.equal($('simpleMealIcons').src,sprite('fried_egg'));
  assert.equal(list.children[0].children[0].children[0].src,sprite('aged_wine'));
  render(time+90001,null,foods,meal);
  assert.equal(icon.hidden,true);
  assert.equal(list.children.length,0);
});

test('consumables use the two-hour and eight-hour defaults independently and clear stale levels',()=>{
  const html=fs.readFileSync('IdleTK-Browser-Meter/meter.html','utf8');
  assert.match(html,/>All EXP charms in the bag</);
  assert.match(html,/>Mana foods in bag</);
  assert.doesNotMatch(html,/Current EXP charm|currentCharmEta/);
  const {$,elements,render}=supplyPage();
  const limit=2*3600000,time=12000;
  const charms={previous:{id:'exp_charm',time,remaining:1,total:limit,count:2},
    intervals:[{end:time,ms:time,spent:time}]};
  const ginseng={id:'ginseng',name:'Ginseng',count:720,used:1,started:0};
  const wine={id:'aged_wine',name:'Aged wine',count:3,used:0,started:0};
  const foods=(...items)=>({time:10000,items});
  const meal={standing:'fried_egg',count:2,activeMs:limit/2,stockMs:limit/2,time};
  const list=$('manaFoodList');
  const levels=()=>[$('allCharmsEta').parentElement,list.children[0],$('mealEta').parentElement].map(node=>node?.dataset.supplyLevel);
  render(time,charms,foods(ginseng,wine),meal);
  assert.equal($('simpleMeal').textContent,'Meal 2H');
  assert.equal($('simpleMeal').dataset.supplyLevel,'Medium');
  const manaLabels=()=>$('simpleManaFoods').children.map(row=>row.children[1]);
  assert.deepEqual(manaLabels().map(label=>label.textContent),['Ginseng ×720 · 2H','Aged wine ×3']);
  assert.deepEqual(manaLabels().map(label=>label.dataset.supplyLevel),['Medium','']);
  assert.equal($('simpleVita').textContent,'Vita —');
  assert.deepEqual(levels(),['Medium','Medium','Medium']);
  assert.deepEqual(list.children.map(row=>row.children.map(child=>child.textContent)),[
    ['Ginseng','720','Estimated 2h 0m left'],['Aged wine','3','Measuring use rate']
  ]);
  assert.equal($('charmCount').textContent,'2 charms');
  assert.equal($('allCharmsEta').textContent,'Estimated 2h 0m left');
  assert.equal($('mealEta').textContent,'2h 0m');
  assert.equal($('mealStock').textContent,'Fried Egg · 2 in bag');
  render(time+1,{...charms,previous:{...charms.previous,total:limit-1}},foods({...ginseng,count:719},{...wine,count:2880,used:1}),meal);
  assert.deepEqual(manaLabels().map(label=>label.dataset.supplyLevel),['Low','Good']);
  assert.deepEqual(levels(),['Low','Low','Low']);
  assert.equal(list.children[1].dataset.supplyLevel,'Good');
  assert.equal($('mealEta').textContent,'1h 59m');
  render(time,{...charms,previous:{...charms.previous,remaining:0,total:0,count:0,id:''}},foods(),{...meal,activeMs:0,stockMs:0,count:0});
  assert.deepEqual(levels(),['Low',undefined,'Low']);
  assert.equal(list.parentElement.hidden,true);
  assert.equal($('simpleMana').textContent,'Mana 0');
  assert.equal(manaLabels().length,0);
  assert.equal($('allCharmsEta').textContent,'None in bag');
  assert.equal($('mealEta').textContent,'Out of meals');
  render(time,{...charms,previous:{...charms.previous,paused:true}},foods(wine),null);
  assert.deepEqual(levels(),['','','']);
  assert.equal(list.children.length,1);
  assert.equal($('allCharmsEta').textContent,'Paused');
  assert.equal(list.children[0].children[0].textContent,'Aged wine');
  assert.equal(list.parentElement.hidden,false);
  render(time+90001,charms,foods(wine),meal);
  assert.deepEqual(levels(),['',undefined,'']);
  assert.equal(list.parentElement.hidden,true);
  assert.equal($('mealEta').textContent,'Awaiting reading');
  const minute=60000,hour=60*minute;
  render(time,{...charms,previous:{...charms.previous,total:499*hour+12*minute}},
    foods({...ginseng,count:2880}),{...meal,activeMs:0,stockMs:8*hour-minute});
  assert.equal($('allCharmsEta').textContent,'Estimated 20d 19h left');
  assert.equal(list.children[0].children[2].textContent,'Estimated 8h 0m left');
  assert.equal($('mealEta').textContent,'7h 59m');
  assert.deepEqual(levels(),['Good','Good','Medium']);
  assert.equal($('supplySummary').textContent,'Medium');
  assert.equal(elements.has('currentCharmEta'),false);
});

test('saved cutoffs drive the collapsed status for charms, each food and meals',()=>{
  const {$,render}=supplyPage(JSON.stringify({lowHours:0.5,goodHours:6}));
  const time=10000,low=1800000,good=21600000;
  const charms=total=>({previous:{time,total,count:1},intervals:[{end:time,ms:time,spent:time}]});
  const foods=eta=>({time,items:[{name:'Wine',count:1,started:0,used:0},{name:'Ginseng',count:eta/time,started:0,used:1}]});
  const meal=activeMs=>({time,count:0,stockMs:0,activeMs});
  const summary=()=>$('supplySummary').textContent;
  render(time,charms(good),foods(good),meal(good));
  assert.equal(summary(),'Good');
  render(time,charms(good-1),foods(good),meal(good));
  assert.equal(summary(),'Medium');
  render(time,charms(good),foods(low),meal(low));
  assert.equal(summary(),'Medium');
  render(time,charms(good),foods(low-time),meal(good));
  assert.equal(summary(),'Low · under 0.5h');
  render(time+1,charms(good),foods(good),meal(low));
  assert.equal(summary(),'Low · under 0.5h');
  render(time,charms(low-1),foods(good),meal(good));
  assert.equal(summary(),'Low · under 0.5h');
  render(time+90001,charms(0),foods(good),meal(0));
  assert.equal(summary(),'');
});

test('unreadable or overlapping saved cutoffs fall back to the defaults',()=>{
  for(const saved of ['bad','null','{}','{"lowHours":0,"goodHours":24}','{"lowHours":24,"goodHours":24}']){
    const {$,render}=supplyPage(saved);
    for(const [hours,expected] of [[8,'Good'],[7.99,'Medium'],[2,'Medium'],[1,'Low · under 2h']]){
      render(0,null,null,{time:0,count:1,stockMs:3600000*hours,activeMs:0});
      assert.equal($('supplySummary').textContent,expected);
    }
  }
});

test('Vita food combines auto-eat stock and actual uses, including depleted foods',()=>{
  const {$,render}=supplyPage(),time=10000;
  const {readHuntState}=(() => {
    const game=vm.createContext({setInterval(){}});
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/hunt-capture.js','utf8'),game);
    return game;
  })();
  const player={
    inventory:[{identifier:'soup',name:'Soup',amount:4},{identifier:'soup',name:'Soup',amount:3},
      {identifier:'bread',name:'Bread',amount:2},{identifier:'tonic',name:'Tonic',amount:3},
      {identifier:'meal',name:'Meal',amount:2}],
    itemDefinitionForInstance:item=>item,isAutoEatEnabled:id=>id==='soup',
    _autoConsumeKind:item=>({soup:'hp',bread:'hp',tonic:'mana'}[item.identifier]??null)
  };
  const {vitaFoods,manaFoods}=readHuntState.call({player});
  assert.deepEqual(Array.from(vitaFoods,f=>[f.id,f.count,f.enabled]),[['bread',2,false],['soup',7,true]]);
  assert.deepEqual(Array.from(manaFoods,f=>f.id),['tonic']);
  const used=new Map([['fish',{id:'fish',name:'Fish',used:5}]]);
  const list=$('vitaFoodList');
  render(time,null,null,null,{time,items:vitaFoods},used,true);
  const rows=()=>list.children.map(row=>row.children.map(child=>child.textContent));
  assert.deepEqual(rows(),[['Fish','0 in bag','5 eaten this hunt'],['Soup','7 in bag','Auto-eat · 0 eaten this hunt']]);
  render(time+90001,null,null,null,{time,items:vitaFoods},used,true);
  assert.deepEqual(rows(),[['Fish','—','5 eaten this hunt']]);
  render(time,null,null,null,{time,items:vitaFoods},null,false);
  assert.deepEqual(rows(),[['Soup','7 in bag','Auto-eat · Use tracking unavailable']]);
});

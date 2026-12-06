// This reader also runs in the game scene. Return only charm balances from the bag.
function readExpCharms(player){
  if(!Number.isFinite(player.level)||!Array.isArray(player.inventory))return null;
  const crafted=player.level>=99;
  const active=crafted?player.activeExpCharm:null;
  const remaining=crafted?(active?.remainingExp??0):player.expCharmRemaining;
  if(!Number.isFinite(remaining)||remaining<0)return null;
  const id=remaining>0?(crafted?active.identifier:'exp_charm'):'';
  if(remaining>0&&!id)return null;
  const pool={small:1e10,medium:2e10,large:5e10,grand:125e9};
  let total=remaining,count=remaining>0?1:0,matchingSpares=0;
  if(crafted)for(const item of player.inventory){
    // A waking charm can have its own display token alongside a stack of identical spares.
    if(!item||item.charmActive)continue;
    const identifier=item.identifier||player.itemDefinitionForInstance?.(item)?.identifier;
    if(!identifier)return null;
    const match=/^(fine_)?(small|medium|large|grand)_exp_charm(?:_(p{1,3}))?$/.exec(identifier);
    if(!match)continue;
    const quantity=item.amount??1;
    if(!Number.isSafeInteger(quantity)||quantity<=0)return null;
    count+=quantity;
    if(identifier===id)matchingSpares+=quantity;
    total+=quantity*pool[match[2]]*(match[1]?1.5:1)*3**(match[3]?.length||0);
  }
  return {id,remaining,count,matchingSpares,total,paused:!!player.expCharmPaused,crafted};
}

// Use the same XP fractions as the client's charm tooltips.
function xpCharmBonusBinding(source){
  const rules=/([\w$]+)\.XP_CHARM_RETAIL_FRACTION\/\1\.XP_GLOBAL_SCALE/.exec(source)?.[1];
  return rules?'tracker.xpCharmBonusFor=player=>{try{return ('+readXpCharmBonus.toString()+')(player,'+rules+')}catch{return null}};':'';
}

function readXpCharmBonus(player,rules){
  if(player.expCharmPaused||!(player.level>=1))return null;
  const charm=player.activeExpCharm;
  const crafted=player.level>=99;
  if(!((crafted?charm?.remainingExp:player.expCharmRemaining)>0))return null;
  const fraction=crafted?rules.EXP_CHARM_CRAFTED_FRACTIONS?.[charm.rung]:rules.XP_CHARM_RETAIL_FRACTION;
  const bonus=Math.round((fraction/rules.XP_GLOBAL_SCALE-1)*100);
  return Number.isFinite(bonus)&&bonus>0?bonus:null;
}

// Measure actual charge spent. Changes to spare inventory never enter the rate.
function observeCharmBalance(meter,balance,time,full){
  const previous=meter.previous;
  const sample=balance?{...balance,time,full:balance.crafted&&full}:null;
  meter.previous=sample;
  meter.intervals??=[];
  if(!sample||!previous||sample.paused||previous.paused||sample.full||previous.full||
      time<previous.time||time-previous.time>90000||sample.crafted!==previous.crafted){
    meter.intervals.length=0;
    return;
  }
  while(meter.intervals.length&&meter.intervals[0].end<=time-180000)meter.intervals.shift();
  if(!sample.id||sample.id!==previous.id||sample.remaining>previous.remaining||
      sample.matchingSpares<previous.matchingSpares||time===previous.time)return;
  meter.intervals.push({ms:time-previous.time,spent:previous.remaining-sample.remaining,end:time});
}

function charmForecast(meter,time){
  const sample=meter?.previous;
  if(!sample||time<sample.time||time-sample.time>90000)return {all:'Awaiting reading'};
  if(!sample.total)return {all:'None in bag',sample};
  let status;
  if(sample.paused)status='Paused';
  else if(sample.full)status='XP bar full';
  else{
    let ms=0,spent=0;
    for(const interval of meter.intervals){
      if(interval.end<=time-180000)continue;
      ms+=interval.ms;spent+=interval.spent;
    }
    if(ms<10000)status='Measuring pace';
    else if(!spent)status='No drain observed';
    else return {all:sample.total*ms/spent,sample};
  }
  return {all:status,sample};
}

// Measure net withdrawals separately for each food during uninterrupted hunting time.
function observeManaFoods(previous,foods,time){
  if(!foods)return null;
  const continuous=previous&&time>=previous.time&&time-previous.time<=90000;
  const prior=new Map(continuous?previous.items.map(food=>[food.id,food]):[]);
  const items=foods.map(food=>{
    const last=prior.get(food.id);
    if(!last||food.count>last.count)return {...food,started:time,used:0};
    return {...food,started:last.started,used:last.used+(last.count-food.count)};
  });
  return {items,time};
}

let supplyThresholds=readSupplyThresholds();
const consumableIcons=new Map();

// Use the existing game connection so inventory sprites load in the signed-in tab.
async function readConsumableIcon(id){
  const response=await fetch('/assets/inventory/items/icons/icon-'+id+'.png',{
    mode:'same-origin',signal:AbortSignal.timeout(5000)
  });
  if(!response.ok)return null;
  const blob=await response.blob();
  if(blob.type!=='image/png'||blob.size>16384)return null;
  return new Promise(resolve=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function fetchGameInventoryIcon(id){
  const expression='location.origin==='+JSON.stringify(GAME_ORIGIN)+'?('+readConsumableIcon.toString()+')('+JSON.stringify(id)+'):null';
  const {result}=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  return result?.value;
}
// Use the inventory's aliases and first palette frame for animated item icons.
function readInventoryLootSprite(scene,id){
  const ui=scene?.scene?.get?.('UIScene');
  if(!ui?._resolveItemIconAttachment)return null;
  function copyFrame(){
    try{
      const icon=ui._resolveItemIconAttachment(id);
      if(!icon)return null;
      const texture=ui.textures.get(icon.textureKey);
      if(icon.firstFrame&&!texture.has(icon.firstFrame))return null;
      const frame=texture.get(icon.firstFrame??'__BASE');
      const w=frame?.cutWidth,h=frame?.cutHeight;
      if(!frame?.source?.image||frame.rotated||!(w>0&&h>0&&w<=128&&h<=128))return null;
      const canvas=document.createElement('canvas');
      canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(frame.source.image,frame.cutX,frame.cutY,w,h,0,0,w,h);
      return canvas.toDataURL('image/png');
    }catch{return null}
  }
  const loaded=copyFrame(),loader=ui.load;
  if(loaded||!loader?.on||!loader.off||!ui._ensureItemIconLoaded)return loaded;
  return new Promise(resolve=>{
    const key='item-icon-'+id;
    const events=['filecomplete-image-'+key,'filecomplete-atlasjson-'+key+'-anim','complete'];
    function finish(icon){
      clearTimeout(timeout);
      for(const event of events)loader.off(event,check);
      resolve(icon);
    }
    function check(){
      const icon=copyFrame();
      if(icon)finish(icon);
    }
    const timeout=setTimeout(()=>finish(null),2500);
    try{
      for(const event of events)loader.on(event,check);
      ui._ensureItemIconLoaded(id);
      check();
    }catch{finish(null)}
  });
}
async function readGameLootIcon(id){
  if(!connected||!validLootItemId(id))return null;
  const expression='location.origin==='+JSON.stringify(GAME_ORIGIN)+'?('+readInventoryLootSprite.toString()+')('+
    'globalThis['+JSON.stringify(tag)+']?.scene?.(),'+JSON.stringify(id)+'):null';
  const {result}=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true}).catch(()=>({}));
  if(result?.value)return result.value;
  const icon=await fetchGameInventoryIcon(id);
  const base=id.replace(/_p{1,3}$/,'');
  return icon??(base!==id?fetchGameInventoryIcon(base):null);
}
if(typeof chrome!=='undefined')chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(message?.type!=='loot-item-icon'||!connected||
    sender.url?.split('#')[0]!==chrome.runtime.getURL('archive.html'))return;
  readGameLootIcon(message.id).then(reply,()=>reply(null));
  return true;
});

function renderConsumableIcon(image,id,fallback=null){
  let icon;
  if(typeof id==='string'&&/^[a-z0-9_]{1,64}$/.test(id)){
    icon=consumableIcons.get(id);
    if(!icon?.src&&Date.now()>=(icon?.retryAt??0)){
      icon={retryAt:Date.now()+60000};
      consumableIcons.set(id,icon);
      fetchGameInventoryIcon(id).then(src=>{
        if(typeof src==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(src))icon.src=src;
      }).catch(()=>{});
    }
  }
  const src=icon?.src??fallback;
  if(src&&image.getAttribute('src')!==src)image.src=src;
  image.hidden=!src;
}

function renderFoodRows(list,foods,stockText,detailText,simpleIcons,compactLabel){
  while(simpleIcons.children.length>foods.length)simpleIcons.lastElementChild.remove();
  for(const [index,food] of foods.entries()){
    let compact=simpleIcons.children[index];
    if(!compact){
      const image=document.createElement('img');
      image.alt='';
      compact=image;
      if(compactLabel){
        compact=document.createElement('span');
        compact.className='simpleSupply';
        compact.append(image,document.createElement('span'));
      }
      simpleIcons.append(compact);
    }
    compact.title=food.name;
    renderConsumableIcon(compactLabel?compact.children[0]:compact,food.id);
    if(compactLabel)compactLabel(compact.children[1],food);
    let row=list.children[index];
    if(!row){
      row=document.createElement('li');
      const label=document.createElement('span'),icon=document.createElement('img');
      label.className='consumableLabel';
      icon.className='consumableIcon';icon.alt='';
      label.append(icon,document.createElement('span'));
      row.append(label,document.createElement('strong'),document.createElement('small'));
      list.append(row);
    }
    const [icon,name]=row.children[0].children;
    renderConsumableIcon(icon,food.id);
    setText(name,food.name);
    setText(row.children[1],stockText(food));
    setText(row.children[2],detailText(food,row));
  }
  while(list.children.length>foods.length)list.lastElementChild.remove();
}
function freshFoodReading(meter,time){
  return meter&&time>=meter.time&&time-meter.time<=90000;
}
function renderManaFoods(meter,time,estimatedTimeLeft,markSupplyTime,compactTime){
  const list=$('manaFoodList'),fresh=freshFoodReading(meter,time);
  const foods=fresh?meter.items:[];
  list.parentElement.hidden=!foods.length;
  const empty=$('manaFoodStatus');
  empty.hidden=!!foods.length;
  if(!empty.hidden)setText(empty,fresh?'None in bag':'Awaiting reading');
  const etaFor=food=>food.used>0&&meter.time>food.started?food.count*(meter.time-food.started)/food.used:null;
  const fallback=$('simpleMana');
  fallback.hidden=!!foods.length;
  if(!foods.length)setText(fallback,fresh?'Mana 0':'Mana —');
  renderFoodRows(list,foods,food=>fmt.format(food.count),(food,row)=>{
    const eta=etaFor(food);
    markSupplyTime(row,eta);
    if(!activeCave)return '';
    return eta===null?'Measuring use rate':estimatedTimeLeft(eta);
  },$('simpleManaFoods'),(label,food)=>{
    const eta=activeCave?etaFor(food):null;
    const stock=food.name+' ×'+fmt.format(food.count);
    setText(label,stock+(eta===null?'':' · '+compactTime(eta)));
    label.dataset.supplyLevel=supplyLevel(eta,supplyThresholds);
    label.title=activeCave?(eta===null?'Measuring use rate':estimatedTimeLeft(eta)):stock;
  });
}
function renderVitaFoods(meter,used,time,tracked){
  const stock=freshFoodReading(meter,time)?new Map(meter.items.map(food=>[food.id,food])):null;
  const foods=new Map();
  for(const food of stock?.values()??[])if(!activeCave||food.enabled)foods.set(food.id,{...food,used:0});
  for(const food of used?.values()??[]){
    const bag=stock?.get(food.id);
    foods.set(food.id,{...food,enabled:bag?.enabled,count:stock?bag?.count??0:null});
  }
  const rows=[...foods.values()].sort((a,b)=>b.used-a.used||a.name.localeCompare(b.name));
  const empty=$('vitaFoodStatus');
  empty.hidden=!!rows.length;
  if(!empty.hidden)setText(empty,stock?(activeCave?'No auto-eat food in the bag':'None in bag'):meter===null?'Bag reading unavailable':'Awaiting reading');
  renderFoodRows($('vitaFoodList'),rows,food=>food.count===null?'—':fmt.format(food.count)+' in bag',food=>{
    if(!activeCave)return food.enabled?'Auto-eat on':'Auto-eat off';
    const use=tracked?fmt.format(food.used)+' eaten this hunt':'Use tracking unavailable';
    return food.enabled?'Auto-eat · '+use:use;
  },$('simpleVitaIcons'));
  return stock?rows.reduce((sum,food)=>sum+food.count,0):null;
}

// Use the same player-specific serving duration and clock that the client uses to set meal expiry.
function mealReaderBinding(source){
  const duration=source.match(/\.meal=\{id:[\w$]+,until:[\w$]+\+([\w$]+)\([\w$]+,[\w$]+\)\}/);
  const clock=source.match(/\.meal=[\w$]+\([\w$]+\.meal,([\w$]+)\(\)\)/);
  if(!duration||!clock)return '';
  return 'tracker.mealSupplyFor=player=>{try{return ('+readMealSupply.toString()+')(player,'+duration[1]+','+clock[1]+'())}catch{return null}};';
}

function readMealSupply(player,durationFor,now){
  if(!Array.isArray(player.inventory)||!Number.isFinite(now))return null;
  const standing=player.standingMeal||'',active=player.meal;
  if(active&&!Number.isFinite(active.until))return null;
  const activeMs=active?Math.max(0,active.until-now):0;
  const servingMs=standing?durationFor(standing,player):0;
  if(standing&&!(Number.isFinite(servingMs)&&servingMs>0))return null;

  let count=0,stockMs=0;
  const stockMeals=new Set();
  for(const item of player.inventory){
    if(!item)continue;
    const id=player.itemDefinitionForInstance?.(item)?.identifier??item.identifier;
    if(!id)return null;
    if(standing&&id!==standing)continue;
    const ms=standing?servingMs:durationFor(id,player);
    if(ms===0)continue; // The client returns zero for items outside its meal catalog.
    const quantity=item.amount??1;
    if(!Number.isFinite(ms)||ms<0||!Number.isSafeInteger(quantity)||quantity<0)return null;
    if(quantity>0)stockMeals.add(id);
    count+=quantity;
    stockMs+=quantity*ms;
  }
  const stockId=stockMeals.size===1?stockMeals.values().next().value:'';
  return {standing,activeId:active?.id??'',activeMs,count,stockMs,stockId};
}

function renderExpCharms(meter,time,manaFoods,meal,vitaFoods,vitaFoodUsed,tracksVitaFood){
  const panel=$('charmForecast');
  const readings=$('supplyReadings');
  readings.hidden=!ready;
  if(readings.hidden){
    $('simpleSupplies').hidden=true;
    delete panel.dataset.supplyLevel;
    setText($('supplySummary'),'');
    return;
  }
  const {all,sample}=charmForecast(meter,time);
  function label(value){
    if(value<60000)return '<1 min';
    const minutes=Math.floor(value/60000),hours=Math.floor(minutes/60);
    if(hours>=24)return Math.floor(hours/24)+'d'+(hours%24?' '+hours%24+'h':'');
    return hours?hours+'h '+minutes%60+'m':minutes+'m';
  }
  const levels=new Set();
  function markSupplyTime(element,ms){
    const level=supplyLevel(ms,supplyThresholds);
    if(element.dataset.supplyLevel!==level)element.dataset.supplyLevel=level;
    levels.add(level);
  }
  function show(id,text,ms){
    const field=$(id);
    setText(field,text);
    markSupplyTime(field.parentElement,ms);
  }
  const itemName=id=>id.replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
  const estimatedTimeLeft=ms=>'Estimated '+label(ms)+' left';
  show('allCharmsEta',!activeCave&&sample?.count?'In bag':typeof all==='number'?estimatedTimeLeft(all):all,sample?.total===0?0:all);
  renderConsumableIcon($('expSupplyIcon'),sample?.id?.replace(/_p{1,3}$/,''),'icons/charm-header.png');
  setText($('charmCount'),sample?fmt.format(sample.count)+(sample.count===1?' charm':' charms'):'');
  const compactTime=ms=>ms===0?'0':label(ms).replace('<1 min','<1m').replace(' 0m','').toUpperCase();
  renderManaFoods(manaFoods,time,estimatedTimeLeft,markSupplyTime,compactTime);
  const vitaCount=renderVitaFoods(vitaFoods,vitaFoodUsed,time,tracksVitaFood);
  const fresh=meal&&time>=meal.time&&time-meal.time<=90000;
  const activeMealMs=fresh?Math.max(0,meal.activeMs-(time-meal.time)):0;
  const mealMs=fresh?activeMealMs+meal.stockMs:null;
  const mealId=fresh&&((activeMealMs>0&&meal.activeId)||meal.standing||meal.stockId);
  const mealIcon=$('mealSupplyIcon');
  mealIcon.title=mealIcon.alt=mealId?itemName(mealId):'';
  renderConsumableIcon(mealIcon,mealId);
  $('simpleMealIcons').title=mealIcon.title;
  renderConsumableIcon($('simpleMealIcons'),mealId);
  renderConsumableIcon($('simpleExpIcons'),sample?.id?.replace(/_p{1,3}$/,''),'icons/charm-header.png');
  show('mealEta',!fresh?'Awaiting reading':mealMs===0?'Out of meals':label(mealMs),mealMs);
  function simple(id,name,ms,fallback){
    const field=$(id);
    setText(field,name+' '+(Number.isFinite(ms)?compactTime(ms):fallback));
    field.dataset.supplyLevel=supplyLevel(ms,supplyThresholds);
    field.dataset.short=field.textContent.split(' ').slice(0,2).join(' ');
    field.title=field.textContent;
  }
  $('simpleSupplies').hidden=false;
  if(!activeCave){
    simple('simpleMeal','Meal',null,fresh?fmt.format(meal.count):'—');
    simple('simpleExp','EXP',null,sample?fmt.format(sample.count):'—');
  }else{
    simple('simpleMeal','Meal',mealMs,'—');
    const charmMs=sample?.total===0?0:typeof all==='number'?all:null;
    simple('simpleExp','EXP',charmMs,({Paused:'Ⅱ','XP bar full':'full','Measuring pace':'…','No drain observed':'idle'})[all]??'—');
  }
  setText($('simpleVita'),'Vita '+(vitaCount===null?'—':fmt.format(vitaCount)));
  const worst=['Low','Medium','Good'].find(level=>levels.has(level))||'';
  if(panel.dataset.supplyLevel!==worst)panel.dataset.supplyLevel=worst;
  setText($('supplySummary'),worst==='Low'?'Low · under '+supplyThresholds.lowHours+'h':worst);
  setText($('mealStock'),fresh?(meal.standing?itemName(meal.standing):'Manual')+' · '+fmt.format(meal.count)+' in bag':'');
  $('allCharmsEta').parentElement.title=sample?'Estimated hunting time at the recent charge drain. Total usable charge in the bag is '+fmt.format(sample.total)+'.':'Waiting for a current bag reading.';
}

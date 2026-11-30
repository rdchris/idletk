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
  let spareCharge=0,spares=0,matchingSpares=0;
  if(crafted)for(const item of player.inventory){
    // A waking charm can have its own display token alongside a stack of identical spares.
    if(!item||item.charmActive)continue;
    const match=/^(fine_)?(small|medium|large|grand)_exp_charm(?:_(p{1,3}))?$/.exec(item.identifier);
    if(!match)continue;
    const quantity=item.amount??1;
    if(!Number.isSafeInteger(quantity)||quantity<=0)return null;
    spares+=quantity;
    if(item.identifier===id)matchingSpares+=quantity;
    spareCharge+=quantity*pool[match[2]]*(match[1]?1.5:1)*3**(match[3]?.length||0);
  }
  return {id,remaining,spares,matchingSpares,total:remaining+spareCharge,paused:!!player.expCharmPaused,crafted};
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
  if(!sample||time-sample.time>90000)return {current:'Awaiting reading',all:'Awaiting reading'};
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
    else{
      const eta=charge=>charge*ms/spent;
      return {current:sample.id?eta(sample.remaining):'None active',all:sample.total?eta(sample.total):'None in bag',sample};
    }
  }
  return {current:sample.id?status:'None active',all:sample.total?status:'None in bag',sample};
}

// Measure net withdrawals over uninterrupted hunting time since the last restock.
function observePipeCount(meter,count,time){
  const prior=meter.count;
  if(count==null||prior==null||count>prior||time<meter.time||time-meter.time>90000){
    meter.started=time;
    meter.used=0;
  }else if(count<prior){
    meter.used+=prior-count;
  }
  meter.count=count;
  meter.time=time;
}

function pipeForecast(meter,time){
  if(meter?.count==null||time-meter.time>90000)return {count:null,eta:'Awaiting reading'};
  if(!meter.count)return {count:0,eta:'Out of pipes'};
  const eta=meter.used>0&&meter.time>meter.started?meter.count*(meter.time-meter.started)/meter.used:'Measuring use rate';
  return {count:meter.count,eta};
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
  for(const item of player.inventory){
    if(!item)continue;
    const id=player.itemDefinitionForInstance?.(item)?.identifier??item.identifier;
    if(!id)return null;
    if(standing&&id!==standing)continue;
    const ms=standing?servingMs:durationFor(id,player);
    if(ms===0)continue; // The client returns zero for items outside its meal catalog.
    const quantity=item.amount??1;
    if(!Number.isFinite(ms)||ms<0||!Number.isSafeInteger(quantity)||quantity<0)return null;
    count+=quantity;
    stockMs+=quantity*ms;
  }
  return {standing,activeMs,count,stockMs};
}

function renderExpCharms(meter,time,pipeMeter,meal){
  const panel=$('charmForecast');
  panel.hidden=!!$('hunt').value||!ready||!activeCave;
  if(panel.hidden)return;
  const {current,all,sample}=charmForecast(meter,time);
  function label(value){
    if(typeof value!=='number')return value;
    if(value<60000)return '<1 min';
    const minutes=Math.floor(value/60000),hours=Math.floor(minutes/60);
    return hours?hours+'h '+minutes%60+'m':minutes+'m';
  }
  function show(id,text,ms){
    const field=$(id);
    setText(field,text);
    field.parentElement.classList.toggle('lowSupply',Number.isFinite(ms)&&ms<10*60*60*1000);
  }
  const itemName=id=>id.replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
  const name=sample?.id==='exp_charm'?'Minor EXP Charm':sample?.id&&itemName(sample.id.replace(/_(p+)$/,(_,p)=>'+'.repeat(p.length)));
  show('currentCharmEta',label(current),sample?.remaining===0?0:current);
  show('allCharmsEta',label(all),sample?.total===0?0:all);
  setText($('charmName'),name||'');
  setText($('charmSpares'),sample?sample.spares+' spare'+(sample.spares===1?'':'s')+' in bag':'');
  const pipes=pipeForecast(pipeMeter,time);
  show('pipeCount',pipes.count==null?'—':fmt.format(pipes.count),pipes.count===0?0:pipes.eta);
  setText($('pipeEta'),typeof pipes.eta==='number'?'Est. '+label(pipes.eta)+' left':pipes.eta);
  const fresh=meal&&time>=meal.time&&time-meal.time<=90000;
  const mealMs=fresh?Math.max(0,meal.activeMs-(time-meal.time))+meal.stockMs:null;
  show('mealEta',!fresh?'Awaiting reading':mealMs===0?'Out of meals':label(mealMs),mealMs);
  setText($('mealStock'),fresh?(meal.standing?itemName(meal.standing):'Manual')+' · '+fmt.format(meal.count)+' in bag':'');
  const charmTip=sample?'Estimated hunting time at the recent measured charge drain. Current charge '+fmt.format(sample.remaining)+' · Total usable charge '+fmt.format(sample.total):'Waiting for a current bag reading.';
  $('currentCharmEta').parentElement.title=charmTip;
  $('allCharmsEta').parentElement.title=charmTip;
}

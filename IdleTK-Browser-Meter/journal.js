const buffNames=['Ascent','Berserk','Stealth','Venom','Immunity'];
let heldControl='',heldVita=null,partyMode;
let closedSentryMs=0, confirmedSentryMs=0, closedSentryDamage=0, closedEffectiveSentryDamage=0;
let segmentCharmXp=0,segmentXp=0,huntXp=0,huntCharmXp=0,segmentKills=0,huntKills=0,segmentAmbers=0;
let tracksRawGold=false,segmentRawGold=null,huntRawGold=null,huntAmbers=null;
let tracksGatheredGold=false,segmentGatheredGold=null,huntGatheredGold=null;
let segmentAmberTypes={},huntAmberTypes={};
const segmentLootDrops=new Map();
const segmentFloors=new Map();
let tracksVitaFood=false;
let combatMs=0,lastCombat=null,loadoutSignature='',bagObservation=null;
let previousDebuffFrame=null,segmentDebuffs=null,segmentWeaponBuffs=null,segmentXpProgress=null;
let segmentTargetRules,segmentVortexBuild;
function effectClock(){return {observedMs:0,anyMs:0,effects:Object.create(null)}}
let huntBuffUptime=effectClock(),huntDebuffUptime=effectClock();
function countEffectInterval(totals,ends,anyUntil,span,covered){
  totals.observedMs+=span;
  totals.anyMs+=covered(anyUntil);
  for(const [name,end] of Object.entries(ends)){
    const ms=covered(end);
    if(ms>0)totals.effects[name]=(totals.effects[name]||0)+ms;
  }
}
// Divide the union into single-slot and shared time. Each slot covers [now,end],
// so their overlap ends when the second-longest contributing window expires.
function addSlotIntervals(total,groups,covered){
  if(!groups)return;
  const families=new Map();
  function accumulate(family,name,ends){
    const ordered=Object.entries(ends).map(([slot,end])=>[slot,covered(end)]).filter(([,ms])=>ms>0).sort((a,b)=>b[1]-a[1]);
    if(!ordered.length)return;
    const slots=((total.slotMs??={})[family]??={});
    function add(slot,ms){
      if(!(ms>0))return;
      const row=slots[slot]??={activeMs:0,effects:{}};
      if(name)row.effects[name]=(row.effects[name]||0)+ms;else row.activeMs+=ms;
    }
    const [[slot,longest],second]=ordered,overlap=second?.[1]||0;
    add(slot,longest-overlap);add('unknown',overlap);
  }
  for(const [name,ends] of Object.entries(groups)){
    const family=weaponRiderFamily(name)||name;
    accumulate(family,name,ends);
    const union=families.get(family)||{};
    for(const [slot,end] of Object.entries(ends))union[slot]=Math.max(union[slot]||0,end);
    families.set(family,union);
  }
  for(const [family,ends] of families)accumulate(family,null,ends);
}
function recordMobDebuffFrame(frame,time){
  const prior=previousDebuffFrame;
  previousDebuffFrame=null;
  if(!activeCave||frame?.room!==context||!Number.isFinite(frame.now)||!frame.ends)return;
  previousDebuffFrame={...frame,time,epoch:roomEpoch};
  if(!prior||prior.epoch!==roomEpoch)return;
  const clock=frame.now-prior.now,delta=time-prior.time;
  // Allow normal background throttling. A loading screen, sleeping tab or stalled
  // scene cannot establish what was on a living mob during the missing interval.
  if(!(clock>0&&clock<=1500&&delta>0&&delta<=1500))return;
  const span=Math.min(clock,delta);
  const totals=segmentDebuffs??=effectClock();
  const covered=end=>span*Math.min(1,Math.max(0,end-prior.now)/clock);
  countEffectInterval(totals,prior.ends,prior.anyUntil,span,covered);
  addSlotIntervals(totals,prior.slotEnds,covered);
  countEffectInterval(huntDebuffUptime,prior.ends,prior.anyUntil,span,covered);
  if(prior.partyBuffEnds&&frame.partyBuffEnds){
    const until=Math.max(prior.now,...Object.values(prior.partyBuffEnds));
    countEffectInterval(huntBuffUptime,prior.partyBuffEnds,until,span,covered);
  }
  if(prior.buffEnds&&frame.buffEnds){
    const buffs=segmentWeaponBuffs??={observedMs:0,effects:{}};
    buffs.observedMs+=span;
    addSlotIntervals(buffs,prior.buffSlotEnds,covered);
    for(const [family,end] of Object.entries(prior.buffEnds)){
      buffs.effects[family]=(buffs.effects[family]||0)+covered(end);
    }
  }
  const riderEnds=new Map();
  for(const [name,end] of Object.entries(prior.ends)){
    const family=weaponRiderFamily(name);
    if(family)riderEnds.set(family,Math.max(riderEnds.get(family)||0,end));
  }
  for(const [family,end] of riderEnds){
    const combined=totals.weaponMs??={};
    combined[family]=(combined[family]||0)+covered(end);
  }
  revision++;
}
function debuffCheckpoint(){
  if(!segmentDebuffs)return;
  const {observedMs,anyMs,effects}=segmentDebuffs;
  return {observedMs:Math.round(observedMs),anyMs:Math.round(anyMs),
    ...(segmentDebuffs.slotMs&&{slotMs:JSON.parse(JSON.stringify(segmentDebuffs.slotMs))}),
    ...(segmentDebuffs.weaponMs&&{weaponMs:Object.fromEntries(Object.entries(segmentDebuffs.weaponMs).map(([k,v])=>[k,Math.round(v)]))}),
    effects:Object.fromEntries(Object.entries(effects).map(([name,ms])=>[name,Math.round(ms)]))};
}
function combatAt(time){
  return combatMs+(lastCombat===null?0:Math.max(0,Math.min(3000,time-lastCombat)));
}
function observeCombat(time){combatMs=combatAt(time);lastCombat=time}
function observeActivation([event,actor,origin,key,targets,damage,effective]){
  if(activeCave===''||!actor)return;
  for(const stats of [benchActor(actor)?.stats,actorStats(huntAnalysis,actor)].filter(Boolean)){
    if(event!=='activation-sample'||origin==='Bag natural'){
      const bagKey=event==='activation-sample'?key:origin;
      const row=bagStats(stats,bagKey);
      if(event==='bag-roll')row.rolls++;else if(event==='bag-overcharge')row.overcharges++;else row.natural++;
    }
    if(event!=='activation-sample')continue;
    const samples=stats.activations??=Object.create(null);
    const id=origin+'|'+key,row=samples[id]??={count:0,linked:0,points:[]};
    row.count++;
    if(targets>0){
      row.linked++;
      // Uniform bounded sample for long hunts. Exact medians through 256 linked casts.
      const index=row.linked<=256?row.linked-1:Math.floor(Math.random()*row.linked);
      if(index<256)row.points[index]=Number.isFinite(effective)?[targets,damage,effective]:[targets,damage];
    }
  }
  updated=true;revision++;
}
function bagStats(stats,key){
  const bags=stats.bags??=Object.create(null);
  return bags[key]??={ms:0,rolls:0,natural:0,overcharges:0};
}
function observeBagTime(actor,keys,time){
  if(bagObservation?.actor===actor){
    for(const key of new Set(keys.filter(k=>bagObservation.keys.includes(k)))){
      for(const s of [benchActor(actor)?.stats,actorStats(huntAnalysis,actor)].filter(Boolean))
        bagStats(s,key).ms+=Math.max(0,time-bagObservation.time);
    }
  }
  bagObservation={actor,keys,time};
}
const bench=new Map(), huntAnalysis=new Map();
let segmentId=crypto.randomUUID(), huntId=makeHuntId(), context='',lineup='',partySize=0,began=0,revision=0,written=-1,busy=false;
let huntXpCapped=false,observedOpenXpBar=false,segmentXpCap;
let started=Date.now(),activeCave=null,mana=null,poetManaRange=null,poetName='';
function makeHuntId(){return Date.now().toString(36)+'-'+crypto.randomUUID()}
function newHuntIdentity(){
  activeCycleStops=null;
  huntXpCapped=false;observedOpenXpBar=false;segmentXpCap=undefined;
  live.lootDrops?.clear();
  segmentGatheredGold=huntGatheredGold=tracksGatheredGold?0:null;
  huntBuffUptime=effectClock();huntDebuffUptime=effectClock();previousDebuffFrame=null;
  closedSentryMs=0;confirmedSentryMs=0;closedSentryDamage=0;closedEffectiveSentryDamage=0;state.retribution=null;huntKills=0;huntXp=0;huntCharmXp=0;huntAmbers=0;huntAmberTypes={};segmentRawGold=huntRawGold=tracksRawGold?0:null;huntId=makeHuntId();started=Date.now();activeCave=null;poetName='';
}
let activeCycleStops=null;
function observeBoundary(room,stamp,time,info){
  if(!room||room==='|')return time;
  const [map,parent]=room.split('|');
  const cave=info?.cave??caveMaps.get(map)??(isPalaceRun({room:map})?'tiger_palace':parent?caveMaps.get(parent):undefined);
  if(cave!==undefined){
    // Combat events can arrive between room-ready frames. Use the last confirmed
    // route and the destination's recorded tier until a fresh scene frame arrives.
    const nextStops=info ? info.cycleStops : activeCycleStops?.some(stop=>
      stop.family===cave && stop.label===(caveTitles.get(map)||caveTitles.get(parent))) ? activeCycleStops : null;
    const sameRoute=activeCycleStops && nextStops && activeCycleStops.length===nextStops.length &&
      activeCycleStops.every((stop,i)=>stop.family===nextStops[i].family && stop.tier===nextStops[i].tier);
    const leftRoute=activeCycleStops && !sameRoute && (activeCave!==cave ||
      (info && !activeCycleStops.some(stop=>stop.family===cave && stop.label===info.title)));
    if(activeCave && !sameRoute && (activeCave!==cave || leftRoute)){rotateSegment(time,true,true);newHuntIdentity();resetLiveHunt();began=0;time=0}
    activeCycleStops=nextStops||null;
    if(cave===''){if(activeCave!=='')stopTimer();activeCave=cave;return time}
    if(activeCave===''){live.elapsed=0;began=0;time=0;started=Date.now();startTimer()}
    const enteringHunt=activeCave!==cave && !sameRoute;
    activeCave=cave;
    if(enteringHunt && globalThis.localStorage?.getItem('ledger-live-on-hunt-start')==='true')selectView('live');
  }
  if(context&&(room!==context||segmentFloors.size>=16))rotateSegment(time);
  return time;
}
function recordKillEvent(kind,room,amount,detail,cave){
  const gold=kind==='raw-gold'||kind==='loot-gold';
  if(gold){
    if(!room||room==='|'||!Number.isSafeInteger(amount)||amount<=0)return;
    const map=room.split('|')[0];
    if(cave!==undefined)caveMaps.set(map,cave);
    if(!(caveMaps.get(map)??caveMaps.get(room.split('|')[1])??(isPalaceRun({room:map})?'tiger_palace':'')))return;
  }
  observeBoundary(room,0,elapsed());
  if(activeCave==='')return;
  if(kind==='kill-count'){
    segmentKills++;huntKills++;
  }else if(!Number.isSafeInteger(amount)||amount<=0){
    return;
  }else if(kind==='amber-drops'){
    segmentAmbers+=amount;huntAmbers+=amount;
    const type=Object.hasOwn(rawAmberLabels,detail)?detail:'unrecorded';
    segmentAmberTypes[type]=(segmentAmberTypes[type]??0)+amount;
    huntAmberTypes[type]=(huntAmberTypes[type]??0)+amount;
  }else if(gold&&tracksRawGold){
    if(kind==='raw-gold'){segmentRawGold+=amount;huntRawGold+=amount}
    if(tracksGatheredGold){segmentGatheredGold+=amount;huntGatheredGold+=amount}
    // A chest can pay before combat or the next roster poll in a new room.
    if(!context)context=room;
    if(detail)benchActor(detail);
  }else return;
  revision++;updated=true;
}
function recordItemDrops(room,drops){
  observeBoundary(room,0,elapsed());
  if(activeCave==='')return;
  addItemDrops(segmentLootDrops,drops);
  addItemDrops(live.lootDrops??=new Map(),drops);
  revision++;updated=true;
}
function recordVitaFood(room,id,name,cave){
  if(!room||room==='|'||!id)return;
  if(cave!==undefined)caveMaps.set(room.split('|')[0],cave);
  observeBoundary(room,0,elapsed());
  if(!activeCave)return;
  const foods=live.vitaFoodUsed??=new Map(),used=foods.get(id);
  foods.set(id,{id,name:name||id.replaceAll('_',' '),used:(used?.used??0)+1});
  updated=true;
}
function recordLevelProgress(name,level,ascension,max,time,xp=0){
  if(!activeCave||!name||!Number.isInteger(level)||!Number.isSafeInteger(ascension)||ascension<0)return;
  if(!segmentXpProgress&&level!==99)return;
  segmentXpProgress??={buckets:new Map(),player:null};
  observeXpProgress(segmentXpProgress,name,level,ascension,max,Math.floor(started+time),xp);
}
function recordXpCap(time,startedFull=false){
  if(huntXpCapped)return;
  huntXpCapped=true;
  segmentXpCap={ms:Math.max(0,time-began),xp:segmentXp,charmXp:segmentCharmXp,mana:manaSummary(time),startedFull};
}
function recordKillXp(amount,name,current,max,room,names,stamp,charmBonus,level,ascension,leveled,atCap){
  if(!(Number.isFinite(amount)&&amount>0))return;
  const time=observeBoundary(room,stamp,elapsed());if(activeCave==='')return;
  if(partySize&&room&&room!=='|'&&lineup!==names)rotateSegment(time);
  if(room&&room!=='|'){context=room;lineup=names||'';partySize=lineup?lineup.split(' / ').length+1:1}
  benchActor(name||'Player');for(const member of (names||'').split(' / ').filter(Boolean))benchActor(member);
  if(!Number.isFinite(charmBonus)||charmBonus<0||charmBonus>amount){
    segmentCharmXp=null;
    huntCharmXp=null;
  }else{
    if(segmentCharmXp!==null)segmentCharmXp+=charmBonus;
    if(huntCharmXp!==null)huntCharmXp+=charmBonus;
  }
  // The game reports whether this kill leveled the character after awarding its XP.
  if(room&&room!=='|')recordLevelProgress(name,level,ascension,max,time,leveled===false?amount:0);
  observeMana(name,current,max,time);segmentXp+=amount;huntXp+=amount;
  if(atCap)recordXpCap(time);
  revision++;updated=true;
}
function observeMana(name,current,max,time){
  if(name)poetName=name;
  if(name&&!isSoniaName(name)&&Number.isFinite(max)&&max>0){
    poetManaRange=poetManaRange?[Math.min(poetManaRange[0],max),Math.max(poetManaRange[1],max)]:[max,max];
  }
  if(!name||!Number.isFinite(current)||!Number.isFinite(max)||max<=0)return;
  if(!mana)mana={start:current,end:current,min:current,max:current,capMin:max,capMax:max,cap:max,capArea:0,area:0,ms:0,last:time};
  const dt=Math.max(0,time-mana.last);
  mana.capArea+=dt*mana.cap;mana.area+=dt*mana.end;mana.ms+=dt;mana.last=time;mana.end=current;mana.cap=max;
  mana.min=Math.min(mana.min,current);mana.max=Math.max(mana.max,current);mana.capMin=Math.min(mana.capMin,max);mana.capMax=Math.max(mana.capMax,max);
}
function manaSummary(time){
  if(!mana)return null;
  const {area,ms,last,...fields}=mana,tail=Math.max(0,time-last);
  return {...fields,capMean:ms+tail?(mana.capArea+tail*mana.cap)/(ms+tail):mana.cap,ms:ms+tail,mean:ms+tail?(area+tail*mana.end)/(ms+tail):mana.end};
}
function journalState(s,info){
  if(!s.room||s.room==='|')return;
  const time=observeBoundary(s.room,s.stamp,elapsed(),info);
  if(activeCave===''){
    const at=performance.now();
    live.idleSupplies={generation,
      manaFoods:s.manaFoods&&{items:s.manaFoods,time:at},
      vitaFoods:s.vitaFoods&&{items:s.vitaFoods,time:at},
      mealSupply:s.mealSupply&&{...s.mealSupply,time:at},
      charmMeter:{previous:s.expCharms&&{...s.expCharms,time:at},intervals:[]}};
    updated=true;
    return;
  }
  delete live.idleSupplies;
  live.xpBar=s.xpBar??null;
  if(s.level>=99&&s.xpBar?.remaining===0)recordXpCap(time,huntXp===0&&!observedOpenXpBar);
  if(s.xpBar?.remaining>0)observedOpenXpBar=true;
  if(s.manaFoods!==undefined)live.manaFoods=observeManaFoods(live.manaFoods,s.manaFoods,time);
  if(s.vitaFoods!==undefined)live.vitaFoods=s.vitaFoods&&{items:s.vitaFoods,time};
  if(s.mealSupply!==undefined)live.mealSupply=s.mealSupply&&{...s.mealSupply,time};
  if(s.expCharms!==undefined)observeCharmBalance(live.charmMeter??={},s.expCharms,time,s.xpBar?.remaining===0);
  const names=s.roster.slice(1).map(a=>a.name).sort().join(' / ');
  const changed=s.roster.some((p,index)=>{
    const b=bench.get(p.name);
    return b&&((b.position!=null&&b.position!==index)||(p.item&&b.weapon&&!b.weapon.startsWith('Effect · ')&&p.item!==b.weapon)||(p.weaponCheck===null&&b.weaponCheck)||
      (b.weaponCheck&&p.weaponCheck&&['equippedItemMana','recruitManaFloor'].some(k=>b.weaponCheck[k]!==p.weaponCheck[k]))||
      (b.bagReading!==undefined&&b.bagReading!==p.bagReading)||
      (b.defensiveSlots&&JSON.stringify(b.defensiveSlots)!==JSON.stringify(p.defensiveSlots))||
      (p.kit!==undefined&&b.kit&&b.kit!==p.kit)||(p.activeProc!==undefined&&b.activeProc!==undefined&&b.activeProc!==p.activeProc));
  });
  const signature=s.control||'';
  const targetChange=segmentTargetRules!==undefined&&JSON.stringify(segmentTargetRules)!==JSON.stringify(s.targetRules);
  const gear=s.trialGear;
  const build=gear?.equipped&&gear?.recruits&&JSON.stringify([gear.build,gear.equipped.find(([k])=>String(k)==='0')?.[2],
    gear.recruits.map(([name,,items])=>[name,Object.entries(items||{}).filter(([key])=>key!=='weapon')])]);
  if((segmentVortexBuild&&build!==segmentVortexBuild)||targetChange||(heldControl&&(heldControl!==s.heldControl||heldVita!==s.maxVita))||(loadoutSignature&&signature!==loadoutSignature)||(partySize&&lineup!==names)||(partyMode&&s.partyMode&&partyMode!==s.partyMode)||changed)rotateSegment(time);
  segmentVortexBuild=build;
  segmentTargetRules=s.targetRules;
  heldControl=s.heldControl||'';heldVita=s.maxVita??null;
  loadoutSignature=signature;
  observeBagTime(s.name,s.bags||[],time);
  context=s.room;lineup=names;partySize=s.roster.length;partyMode=s.partyMode??partyMode;
  recordLevelProgress(s.name,s.level,s.ascension,s.max,time);
  observeMana(s.name,s.current,s.max,time);
  for(const [index,p] of s.roster.entries()){if(!p.name)continue;const b=benchActor(p.name);if(!b)continue;
    b.position=index;b.weaponBags=p.weaponBags;
    b.present=true;b.bagReading=p.bagReading;b.defensiveSlots=p.defensiveSlots;if(p.activeProc!==undefined)b.activeProc=p.activeProc;if(p.weaponCheck!==undefined)b.weaponCheck=p.weaponCheck;
    b.role=b.role||p.role;b.weapon=b.weapon||p.item||(p.effect?'Effect · '+p.effect:'');b.kit=b.kit||p.kit||''}
  if(s.wayfareTracked&&s.name){
    const actor=benchActor(s.name);
    if(actor)actor.stats.wayfare??={auto:0,manual:0};
  }
  if(s.name && Number.isFinite(s.rawWill)){const b=benchActor(s.name);if(b)b.stats.rawWill=s.rawWill}
  if (s.targetFrame && s.name) {
    const actor=benchActor(s.name);
    if(actor){
      const sample=actor.stats.targetFrames??={seen:0,points:[]};
      const index=++sample.seen<=12?sample.seen-1:Math.floor(Math.random()*sample.seen);
      if(index<12)sample.points[index]=s.targetFrame;
    }
  }
  revision++;
}
const pendingSegments=new Map();
function journalFeedback(message,report,retry=false){
  $('journalStatus').textContent=message;
  const view=$('viewCheckpoint'),again=$('retryCheckpoint');
  if(view){
    view.hidden=!report;
    view.onclick=report?()=>selectView('history',report):null;
  }
  if(again)again.hidden=!retry;
}
function journalError(e){journalFeedback('Archive needs attention · '+(e?.message||e),null,pendingSegments.size>0||written!==revision)}
function createStats(){return {skills:Object.create(null),buffs:Object.create(null),procs:Object.create(null)}}
function actorStats(map,name){
  if(!map.has(name)&&map.size>=96)return null;
  if(!map.has(name))map.set(name,createStats());
  return map.get(name);
}
function skillStats(stats,name){
  const skills=stats.skills;if(!skills[name]&&Object.keys(skills).length>=160)name='Other skills';
  return skills[name]??=( {damage:0,hits:0,direct:0,casts:0} );
}
function windows(stats,values,time,amount,effective=0){
  if(!values)return;
  String(values).split(',').slice(0,buffNames.length).forEach((s,i)=>{
    const key=buffNames[i],remaining=Math.max(0,Number(s)||0);
    if(!remaining&&!stats.buffs[key])return;
    const b=stats.buffs[key]??={covered:0,at:time,end:time,damage:0};
    b.covered+=Math.max(0,Math.min(b.end,time)-b.at);b.at=time;b.end=time+remaining;
    if(remaining){b.damage+=amount;addEffective(b,'effectiveDamage',effective)}
  });
}
function procStats(stats,key){return stats.procs[key]??={casts:0,damage:0}}
function freezeStats(stats,time){
  return {...stats,buffs:Object.fromEntries(Object.entries(stats.buffs).map(([k,b])=>[k,{ms:b.covered+Math.max(0,Math.min(b.end,time)-b.at),damage:b.damage,effectiveDamage:effectiveValue(b)}]))};
}
function journalSummary(){return Object.fromEntries([...huntAnalysis].map(([k,v])=>[k,freezeStats(v,elapsed())]))}
function benchActor(name){if(!bench.has(name)&&bench.size<96)bench.set(name,{stats:createStats(),role:'',weapon:'',kit:'',damage:0,hits:0});return bench.get(name)}
function recordWeaponRest({owner,family,slot,items,restMs,observedMs}){
  const actor=benchActor(owner);
  if(!actor)return;
  const readings=actor.weaponRest??=new Map(),key=JSON.stringify([family,slot]);
  if(!readings.has(key))readings.set(key,{family,slot,items:new Set(),restMs:0,observedMs:0});
  const reading=readings.get(key);
  for(const item of items)reading.items.add(item);
  reading.restMs+=restMs;
  reading.observedMs+=observedMs;
  revision++;
}
// Keep full per-segment evidence for the archive. The live dashboard only needs
// a recent window of individual casts and the cumulative totals for older ones.
const liveCastWindows=new WeakMap();
function rememberLiveCast(stats,casts,key){
  let windows=liveCastWindows.get(stats);
  if(!windows)liveCastWindows.set(stats,windows=new Map());
  const [skill]=JSON.parse(key.slice(6));
  let keys=windows.get(skill);
  if(!keys)windows.set(skill,keys=[]);
  keys.push(key);
  if(keys.length<=128)return;
  const oldest=keys.shift(),prior=casts[oldest];
  delete casts[oldest];
  const earlier=stats.earlierBuffs??=Object.create(null);
  const total=earlier[skill]??={damage:0,casts:0,healing:0};
  total.damage+=prior.damage;
  total.casts+=prior.casts;
  total.healing+=prior.healing||0;
  addEffective(total,'effectiveDamage',prior.effectiveDamage);
}
function recordBuff(caster,key,damage,cast=false,healing=0,effective=damage===0?0:null){
  if(!caster||!key?.startsWith('skill:'))return;
  const summary=actorStats(huntAnalysis,caster);
  // Ordinary-room checkpoints discard buff details. Avoid accumulating a second
  // copy during long stays there. Keep evidence while the room is unresolved.
  const segment=context&&currentSentryRoom()===false?null:benchActor(caster)?.stats;
  for(const stats of [segment,summary].filter(Boolean)){
    const casts=stats.buffCasts??=Object.create(null);
    if(stats===summary&&!casts[key])rememberLiveCast(stats,casts,key);
    const entry=casts[key]??={damage:0,casts:0};
    entry.damage+=damage;addEffective(entry,'effectiveDamage',effective);if(healing)entry.healing=(entry.healing||0)+healing;if(cast)entry.casts=1;
  }
  revision++;updated=true;
}
function recordWayfare(actor,automatic){
  if(activeCave===''||!actor||actor!==poetName)return;
  const row=benchActor(actor);
  if(!row)return;
  const counts=row.stats.wayfare??={auto:0,manual:0};
  counts[automatic?'auto':'manual']++;
  revision++;
}
function journalEvent(kind,[actor,label,remaining]){
  if(!actor||!label||activeCave==='')return;
  const b=benchActor(actor),time=elapsed();
  for(const s of [b?.stats,actorStats(huntAnalysis,actor)].filter(Boolean)){
    if(kind==='cast'||kind==='ambush'){skillStats(s,label).casts++;windows(s,remaining,time,0)}
    else{procStats(s,kind).casts++;procStats(s,kind+'|'+label).casts++}
  }
  revision++;updated=true;
}
// Separate from skill/proc totals. One row per source, item and position,
// including attempts that never generate a damage event.
function positionSource(hit,b){
  if(typeof tierWeaponBucket!=='function'||hit.skill==='Leaf charge')return;
  const bucket=tierWeaponBucket(hit.skill);
  if(!bucket||nonWeapons.has(bucket.id))return;
  const family=bucket.id,check=b.weaponCheck;
  if(family==='hand_drum')return {family,item:family,slot:'hand',number:0,rarity:'legendary'};
  const held=check?.key&&tierFamily(check.key)===family||b.weapon&&tierFamily(b.weapon)===family;
  const rarity=held?check?.rarity||'':'';
  if(hit.companion>0||b.position>0||hit.role&&hit.role!=='Player'){
    const number=hit.companion||b.position;
    return {family,item:held?b.weapon:family,slot:'recruit',number:number||0,rarity};
  }
  const bags=b.weaponBags||[];
  const matches=bags.filter(bag=>tierFamily(bag.key)===family);
  const index=hit.procIndex;
  const bag=index>0?bags[index-1]:null;
  if(bag&&matches.includes(bag))return {family,item:bag.item,slot:'bag',number:bag.position,rarity:'legendary'};
  if(index===0||hit.effectSlot==='main'||held&&!matches.length&&b.weaponBags&&!(index>0)&&hit.effectSlot!=='bag')
    return {family,item:held?b.weapon:family,slot:'main',number:0,rarity};
  if(matches.length===1&&(!held||hit.effectSlot==='bag')&&!(index>0))
    return {family,item:matches[0].item,slot:'bag',number:matches[0].position,rarity:'legendary'};
  return {family,item:family,slot:matches.length&&!held?'bag':'unknown',number:0,
    rarity:matches.length&&!held?'legendary':rarity};
}
function positionEntry(stats,source){
  const id=JSON.stringify([source.family,source.item,source.slot,source.number,source.rarity]);
  return (stats.positions??={})[id]??={...source,damage:0,effectiveDamage:0,direct:0,effectiveDirect:0,forced:0,effectiveForced:0,
    support:0,effectiveSupport:0,turns:0,fired:0,denied:0,targets:0,lost:0};
}
function observeWeaponTurn(actor,key,number,targets,lost,room){
  if(!actor||!key||activeCave===''||context!==room||!(number>0))return;
  const b=benchActor(actor);
  if(!b)return;
  const source=positionSource({skill:'Weapon · '+key,companion:number},b);
  if(!source)return;
  for(const stats of [b.stats,actorStats(huntAnalysis,actor)].filter(Boolean)){
    const row=positionEntry(stats,source);
    row.turns++;row.targets+=targets;row.lost+=lost;
    if(targets)row.fired++;
    else if(lost)row.denied++;
  }
  updated=true;revision++;
}
function journalHit(hit){
  if(hit.side!=='Outgoing'){
    if(activeCave==='')return false;
    if(hit.side==='Incoming')observeCombat(elapsed());
    const b=benchActor(poetName||hit.actor);if(!b)return;
    b.other??=Object.create(null);const key=JSON.stringify([hit.side,hit.skill]);
    const row=b.other[key]??={side:hit.side,skill:hit.skill,damage:0,hits:0};row.damage+=hit.amount;row.hits++;revision++;return
  }
  const time=observeBoundary(hit.room,hit.stamp,elapsed()),weapon=hit.item|| (hit.weapon?'Effect · '+hit.weapon:'');
  if(activeCave==='')return false;
  const prior=bench.get(hit.actor);
  if((context&&hit.room&&hit.room!=='|'&&context!==hit.room)||(partySize&&hit.room&&hit.room!=='|'&&lineup!==hit.lineup)||
     (prior?.hits&&((weapon&&prior.weapon&&prior.weapon!==weapon)||(hit.kit!==undefined&&prior.kit!==hit.kit)))){
    rotateSegment(time);
  }
  if(hit.room&&hit.room!=='|'){context=hit.room;lineup=hit.lineup||'';partySize=lineup?lineup.split(' / ').length+1:1;for(const name of lineup.split(' / ').filter(Boolean))benchActor(name);if(hit.poet)benchActor(hit.poet)}
  if(!hit.support)observeCombat(time);
  observeMana(hit.poet,hit.mana,hit.maxMana,time);
  const b=benchActor(hit.actor);if(!b)return;
  b.role=hit.role||b.role;b.weapon=weapon||b.weapon;b.kit=hit.kit??b.kit;b.rawDamage=(b.rawDamage||0)+(hit.support?0:(hit.rawAmount??hit.amount));if(hit.support)b.supportDamage=(b.supportDamage||0)+hit.amount;b.damage+=hit.amount;if(!hit.support)b.hits++;
  const effective=hit.amount===0?0:hit.effectiveAmount;
  const source=positionSource(hit,b);
  if(source&&source.slot!=='recruit'&&source.slot!=='unknown')hit.effectSlot=source.slot;
  addEffective(b,'effectiveDamage',effective);
  addEffective(b,'effectiveSupportDamage',hit.support?effective:0);
  addEffective(b,'effectiveRawDamage',hit.support?0:hit.effectiveRawAmount);
  for(const s of [b.stats,actorStats(huntAnalysis,hit.actor)].filter(Boolean)){
    if(source){
      const row=positionEntry(s,source);
      const field=hit.support?'support':hit.origin==='forced'?'forced':'';
      row.damage+=hit.amount;addEffective(row,'effectiveDamage',effective);
      if(!hit.support){row.direct+=hit.amount;addEffective(row,'effectiveDirect',effective)}
      if(field){
        row[field]+=hit.amount;
        addEffective(row,hit.support?'effectiveSupport':'effectiveForced',effective);
      }
    }
    const sk=skillStats(s,hit.skill);sk.damage+=hit.amount;
    // This is a subset of credited damage, including split support. Never
    // add it to totals again or claim that the second roll caused a proc.
    if(hit.luckyBreak){
      sk.luckyBreakGross=(sk.luckyBreakGross||0)+hit.amount;
      if(!hit.support)sk.luckyBreakHits=(sk.luckyBreakHits||0)+1;
    }
    if(hit.effectSlot&&hit.amount>0){const slots=sk.slots??={};slots[hit.effectSlot]=(slots[hit.effectSlot]||0)+hit.amount}
    addEffective(sk,'effectiveDamage',effective);
    if(!hit.support)sk.effectivePeak=sk.effectivePeak===null||!Number.isFinite(effective)?null:Math.max(sk.effectivePeak||0,effective);
    if(hit.effectSlot&&hit.amount>0)addEffective(sk.effectiveSlots??={},hit.effectSlot,effective);
    if(!hit.support){sk.peak=Math.max(sk.peak||0,hit.amount);sk.hits++;}if(hit.direct)sk.direct++;
    if(hit.origin)for(const key of [hit.origin,hit.origin+'|'+(hit.procWeapon||hit.weapon)]){
      const proc=procStats(s,key);proc.damage+=hit.amount;addEffective(proc,'effectiveDamage',effective);
    }
    windows(s,hit.windows,time,hit.amount,effective);
  }
  revision++;
}
function currentSentryRoom(){
  return sentryMaps.get(context.split('|')[0])??catalogSentryRoom(context);
}
function sentryPartyTotals(time,effective=false){
  let damage=effective?closedEffectiveSentryDamage:closedSentryDamage,ms=confirmedSentryMs;
  if(currentSentryRoom()===true){
    ms+=Math.max(0,time-began);
    for(const actor of bench.values())damage+=effective?(effectiveValue(actor)??NaN):actor.damage;
  }
  return {damage,ms};
}
function liveSentryMs(time){
  const open=roomSentryMs(currentSentryRoom(),Math.max(0,time-began));
  return closedSentryMs===null||open===null?null:closedSentryMs+open;
}
function segmentRecords(time){
  const duration=Math.max(0,time-began),sentryRoom=currentSentryRoom(),sentryMs=roomSentryMs(sentryRoom,duration);
  if(!context)return [];
  const lootDrops=[...segmentLootDrops.values()].map(drop=>({...drop}));
  return [...bench].map(([actor,b],index)=>sentryArchiveRun({
    ...(!index&&segmentFloors.size&&{palace:true,palaceFloors:[...segmentFloors.values()].map(palaceCheckpoint)}),
    ...(!index&&huntXpCapped&&{xpCapped:true}),
    ...(!index&&segmentXpCap&&{xpCap:segmentXpCap}),
    ...(!index&&segmentDebuffs&&{mobDebuffs:debuffCheckpoint()}),
    ...(!index&&segmentWeaponBuffs&&{weaponBuffs:{observedMs:Math.round(segmentWeaponBuffs.observedMs),
      ...(segmentWeaponBuffs.slotMs&&{slotMs:JSON.parse(JSON.stringify(segmentWeaponBuffs.slotMs))}),
      effects:Object.fromEntries(Object.entries(segmentWeaponBuffs.effects).map(([family,ms])=>[family,Math.round(ms)]))}}),
    ...(!index&&segmentTargetRules!==undefined&&{targetRules:segmentTargetRules}),
    ...(!index&&segmentXpProgress&&{xpProgress:xpProgressCheckpoint(segmentXpProgress,Math.floor(started+time))}),
    ...(poetManaRange&&{poetManaRange}),archiveSentryOnly:true,standardDamage:b.damage,effectiveStandardDamage:effectiveValue(b),effectiveDamage:effectiveValue(b),
    effectiveSupportDamage:b.effectiveSupportDamage??(b.supportDamage?null:0),effectiveRawDamage:b.effectiveRawDamage??(b.rawDamage?null:0),
    id:segmentId+'|'+actor,hunt:huntId,actor,player:poetName||undefined,weapon:b.weapon||'Unknown weapon',kit:b.kit,role:b.role,
    portrait:live.people.get(actor)?.portrait||undefined,bagReading:b.bagReading,...(b.defensiveSlots&&{defensiveSlots:b.defensiveSlots}),
    ...(b.weaponRest&&{weaponRest:[...b.weaponRest.values()].map(reading=>({...reading,items:[...reading.items]}))}),
    room:context==='|'?'':context,roomName:roomNames.get(context.split('|')[0])||'',lineup,size:partySize,partyMode,duration,sentryRoom,sentryMs,supportDamage:b.supportDamage||0,damage:b.damage,rawDamage:b.rawDamage||0,hits:b.hits,
    ...(b.role==='Player'&&segmentVortexBuild&&{vortexBuild:segmentVortexBuild}),
    position:b.position,control:loadoutSignature,heldControl,maxVita:heldVita,kills:segmentKills,ambers:segmentAmbers,amberTypes:{...segmentAmberTypes},lootDrops,rawGold:segmentRawGold,gatheredGold:segmentGatheredGold,combatMs:combatAt(time),activeProc:b.activeProc,weaponCheck:b.weaponCheck,segment:segmentId,offsetMs:began,cave:currentCaveTitle()||null,xp:segmentXp,charmXp:segmentCharmXp,started,mana:manaSummary(time),other:sentryRoom?Object.values(b.other||{}):undefined,stats:sentryRoom?freezeStats(b.stats,time):b.stats,date:Date.now(),source:'Capture',lfg:6
  }));
}
function rotateSegment(time,finished=false,complete=false){
  const records=segmentRecords(time);if(records.length){
    if(pendingSegments.size>=16){journalError(Error('Archive storage is falling behind. Recording paused.'));if(ready)queueMicrotask(()=>{if(ready)disconnect('Archive backlog full. Check available storage.')});return}
    if(finished){
      records[0].finished=true;
      if(typeof trialCheckpoint==='function')records[0].trial=trialCheckpoint(huntId,poetName,complete,records[0].date);
    }
    if(complete){
      records[0].huntComplete=true;
      if(live.xpBar)records[0].endXpBar=live.xpBar;
    }
    pendingSegments.set(segmentId,structuredClone(records));
  }
  closedEffectiveSentryDamage=sentryPartyTotals(time,true).damage;
  ({damage:closedSentryDamage,ms:confirmedSentryMs}=sentryPartyTotals(time));
  closedSentryMs=liveSentryMs(time);
  if(records.length)segmentXpCap=undefined;
  segmentDebuffs=null;segmentWeaponBuffs=null;previousDebuffFrame=null;
  segmentAmberTypes={};segmentLootDrops.clear();
  segmentFloors.clear();
  segmentTargetRules=undefined;
  // A room or loadout change preserves the last level reading until the next observation.
  const player=segmentXpProgress?.player;
  segmentXpProgress=!finished&&player?{buckets:new Map(),player,at:Math.floor(started+time)}:null;
  bench.clear();segmentVortexBuild=undefined;heldControl='';heldVita=null;segmentKills=0;segmentAmbers=0;segmentRawGold=tracksRawGold?0:null;segmentGatheredGold=tracksGatheredGold?0:null;combatMs=0;lastCombat=null;loadoutSignature='';bagObservation=null;segmentXp=0;segmentCharmXp=0;mana=null;poetManaRange=null;partySize=0;partyMode=undefined;context='';lineup='';began=time;segmentId=crypto.randomUUID();revision++;if(finished||pendingSegments.size>=8)flushJournal();
}
let flushRequested=false;
async function flushJournal(){
  if(busy){flushRequested=true;return}
  if(!pendingSegments.size&&written===revision)return;
  busy=true;const version=revision,ids=[...pendingSegments.keys()];
  try{
    const current=segmentRecords(elapsed());
    const records=[...ids.flatMap(id=>pendingSegments.get(id)),...current];
    if(records.length){
      if(records.some(r=>r.finished))journalFeedback('Saving hunt on this device…');
      await writeRuns(structuredClone(records),false,{liveHunt:current[0]?.hunt??null,finished:records.some(r=>r.finished)});
      await recordProfiles(records.map(r=>({name:r.actor,role:r.role,bagReading:r.bagReading})));
    }
    const finished=new Set(records.filter(r=>r.finished).map(r=>r.hunt));
    for(const id of finished)saveHuntReview(id).catch(journalError);
    const completed=records.findLast(r=>r.huntComplete);
    if(completed)showCompletedHunt(completed.hunt);
    for(const id of ids)pendingSegments.delete(id);written=version;
    const last=records.findLast(r=>r.finished);
    if(last)journalFeedback(last.huntComplete?'Completed hunt saved on this device.':
      'Partial hunt saved on this device. Recent Hunts shows completed runs.',last.hunt);
    else if(records.length)journalFeedback('Saved on this device · '+new Date().toLocaleTimeString());
  }catch(e){journalError(e)}finally{
    busy=false;
    if((pendingSegments.size||flushRequested)&&revision!==version)queueMicrotask(flushJournal);
    flushRequested=false;
  }
}
function journalStop(complete=false){
  const time=elapsed();
  if(!bench.size&&!pendingSegments.size)journalFeedback('No new hunt data to save.');
  rotateSegment(time,true,complete);
  for(const s of huntAnalysis.values())windows(s,'0,0,0,0,0',time,0);
}
function journalReset(){journalStop(true);huntAnalysis.clear();newHuntIdentity();began=0}
setInterval(()=>{if(ready&&bench.size)revision++;flushJournal()},15000);

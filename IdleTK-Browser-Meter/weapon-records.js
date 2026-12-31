// One archived row is a wielder's checkpoint for one segment. The runs store already
// merges repeated saves of that checkpoint. Keep hunt identity until peaks are selected.
const weaponRecordRoles = {
  main: 'Poet main hand', hand:'Worn hand', bag: 'Poet bag relic', recruit: 'Recruit weapons', armor:'Poet body armor', helm:'Poet helm', defensive:'Defensive gear · slot unverified', unknown: 'Unresolved slot'
};
const weaponTriggerNames={natural:'Natural',overcharge:'Overcharge',retribution:'Retribution',forced:'Unresolved forced'};
const activationOrigins={'Natural':'natural','Bag natural':'natural','Overcharge':'overcharge','Retribution':'retribution'};

function weaponTrigger(reading,origin){
  return reading.triggers[origin]??={count:null,ms:0,timed:0,damage:null,pairedDamage:0,pairedCasts:0,
    observed:null,linked:0,points:0,represented:0,targets:0,immediateDamage:0};
}

function triggerPpm(reading,origin){
  const t=reading.triggers[origin];
  return t?.ms>0?t.timed*60000/t.ms:null;
}

function addTriggerCounts(reading,origin,count,ms){
  if(!Number.isFinite(count))return;
  const t=weaponTrigger(reading,origin);
  t.count=(t.count??0)+count;
  if(ms>0){t.ms+=ms;t.timed+=count}
}

function recordTriggerCounts(reading,natural,forced,ms,forcedOrigin,tagged={}){
  if(natural==null&&forced==null)return;
  reading.natural=natural??0;reading.forced=forced??0;reading.hasCounts=true;
  if(ms>0){reading.countMs=ms;reading.timedProcs=reading.natural+reading.forced}
  addTriggerCounts(reading,'natural',natural,ms);
  if(forced==null)return;
  if(ms>0){reading.forcedMs=ms;reading.timedForced=forced}
  // A named sample and the historical forced counter may describe the same activation.
  const counts={...tagged};
  const remainder=forced-(counts.overcharge||0)-(counts.retribution||0);
  if(remainder>0||forcedOrigin!=='forced'||!Object.keys(counts).length){
    counts[forcedOrigin]=(counts[forcedOrigin]||0)+Math.max(0,remainder);
  }
  for(const [origin,count] of Object.entries(counts))addTriggerCounts(reading,origin,count,ms);
}

function recordTriggerDamage(reading,origin,damage,casts){
  if(!Number.isFinite(damage))return;
  const t=weaponTrigger(reading,origin);
  t.damage=(t.damage??0)+damage;
  if(casts>0){t.pairedDamage+=damage;t.pairedCasts+=casts}
}

function recordActivationSample(reading,origin,sample){
  const t=weaponTrigger(reading,activationOrigins[origin]);
  if(!Number.isFinite(sample.count)||!Number.isFinite(sample.linked)||sample.linked>sample.count)return;
  t.observed=(t.observed??0)+sample.count;t.linked+=sample.linked;
  const points=(sample.points||[]).filter(p=>Array.isArray(p)&&p[0]>0&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
  if(!points.length||!(sample.linked>0))return;
  // Each retained point represents its share of the linked casts in this segment.
  const weight=sample.linked/points.length;
  for(const [targets,damage] of points){t.targets+=targets*weight;t.immediateDamage+=damage*weight}
  t.represented+=sample.linked;t.points+=points.length;
}

function emptyWeaponReading(){
  return {direct:0,support:0,manaDamage:null,manaMissing:false,ratedDamage:null,hasDirect:false,hasSupport:false,partial:0,natural:0,forced:0,countMs:0,timedProcs:0,hasCounts:false,
    triggers:{},forcedMs:0,timedForced:0,unassignedTriggerDamage:null,bagRolls:null,bagSuccesses:0};
}

function addEffectTime(reading,kind,source){
  const total=(reading.uptime??={})[kind]??={activeMs:0,observedMs:0,sampledMs:0,effects:{}};
  total.activeMs+=source.activeMs;
  total.observedMs+=source.observedMs;
  total.sampledMs+=source.sampledMs;
  for(const [name,ms] of Object.entries(source.effects))total.effects[name]=(total.effects[name]||0)+ms;
}

function uptimePercent(reading,kind){
  const time=reading.uptime?.[kind];
  return time?.observedMs>0?100*time.activeMs/time.observedMs:null;
}

function weaponRestPercent(reading){
  return reading.restObservedMs>0?100*reading.restMs/reading.restObservedMs:null;
}

function addWeaponRest(reading,restMs,observedMs){
  reading.restMs=(reading.restMs??0)+restMs;
  reading.restObservedMs=(reading.restObservedMs??0)+observedMs;
}

const genericWeaponDebuffs={
  'Weapon armor break':['winter_scepter','cursed_staff','corrupted_staff','chung_ryong_scale','fates_blade','staff_of_elements'],
  'Blade curse':['tainted_blade','cursed_blade','corrupted_blade','forsaken_blade'],
  'Mage curse':['crystal_staff'],Sunder:['bluestones_cutlass'],Venom:['bluestones_cutlass'],
  Sleep:['midnight_sword','musical_charm'],Stun:['destiny_spear'],Blind:['faerie_light'],
  Charm:['chung_ryong_casque'],'Attack slow':['sea_witchs_blade','cyclone_robes'],Tragedy:['midnight_cutlass']
};

// A party snapshot is repeated on restored actor rows. Resolve its family and
// slot once per segment before combining with any other hunt or loadout.
function segmentEffectTimes(segment,kind){
  const checkpoint=kind==='buff'?segment.buffs:segment.debuffs,readings=[];
  const sampledMs=checkpoint?.observedMs;
  if(!Number.isFinite(sampledMs)||sampledMs<=0)return readings;
  const effectsByFamily=new Map();
  for(const [name,ms] of Object.entries(checkpoint.effects||{})){
    const family=kind==='buff'?name:debuffWeaponKey(name);
    if(!family)continue;
    if(!effectsByFamily.has(family))effectsByFamily.set(family,{});
    effectsByFamily.get(family)[name]=ms;
  }
  const unions=kind==='debuff'?checkpoint.weaponMs||{}:{};
  const unassigned=new Set();
  if(kind==='debuff')for(const [name,ms] of Object.entries(checkpoint.effects||{})){
    if(ms>0&&Object.hasOwn(genericWeaponDebuffs,name))for(const family of genericWeaponDebuffs[name])unassigned.add(family);
  }
  const keys=new Set([...segment.sources.keys(),...effectsByFamily.keys(),...Object.keys(unions)]);
  for(const key of keys){
    const effects=effectsByFamily.get(key)||{},times=Object.values(effects);
    if(times.some(ms=>!Number.isFinite(ms)||ms<0||ms>sampledMs))continue;
    if(!times.length&&!Object.hasOwn(unions,key)&&(kind==='buff'||!trackedWeaponDebuffs.has(key)))continue;
    if(unassigned.has(key)&&!Object.hasOwn(unions,key)&&!times.some(ms=>ms>0))continue;
    // Historical checkpoints sometimes retained each rider but not their union.
    const active=unions[key]??(times.length<=1?times[0]||0:null);
    const measured=Number.isFinite(active)&&active>=0&&active<=sampledMs;
    const sources=segment.sources.get(key);
    if(!sources?.size&&!times.some(ms=>ms>0)&&!(active>0))continue;
    const observedSlots=checkpoint.slotMs?.[key];
    if(measured&&observedSlots&&Object.keys(observedSlots).length){
      const parts=new Map();
      function part(slot){
        if(!parts.has(slot))parts.set(slot,{activeMs:0,effects:{}});
        return parts.get(slot);
      }
      // A shared window uses the unknown row once. Time exclusive to one
      // provider stays with that slot even if its relic was swapped meanwhile.
      function distribute(total,field){
        let remaining=total;
        for(const [slot,row] of Object.entries(observedSlots)){
          if(!Object.hasOwn(weaponRecordRoles,slot))continue;
          const raw=field?row.effects?.[field]:row.activeMs;
          if(!(Number.isFinite(raw)&&raw>0))continue;
          const ms=Math.min(raw,remaining);remaining-=ms;
          if(field)part(slot).effects[field]=ms;else part(slot).activeMs=ms;
        }
        if(remaining>0.51){if(field)part('unknown').effects[field]=remaining;else part('unknown').activeMs+=remaining}
      }
      distribute(active);
      for(const [name,time] of Object.entries(effects))distribute(time,name);
      for(const [,slot] of sources?.values()||[])if(slot!=='unknown')part(slot);
      for(const [slot,amounts] of parts){
        const matching=[...(sources?.values()||[])].filter(([,s])=>s===slot);
        const family=matching.length===1?matching[0][0]:key;
        readings.push({family,slot,time:{...amounts,sampledMs,observedMs:sampledMs}});
      }
      continue;
    }
    const [family,slot]=sources?.size===1?[...sources.values()][0]:[key,'unknown'];
    readings.push({family,slot,time:{sampledMs,effects,activeMs:measured?active:0,observedMs:measured?sampledMs:0}});
  }
  return readings;
}

function addWeaponReading(total,reading){
  for(const [kind,time] of Object.entries(reading.uptime||{}))addEffectTime(total,kind,time);
  if(reading.restObservedMs>0)addWeaponRest(total,reading.restMs,reading.restObservedMs);
  for(const field of ['direct','support','partial','natural','forced','countMs','timedProcs','forcedMs','timedForced']){
    total[field]+=reading[field];
  }
  total.hasCounts||=reading.hasCounts;
  total.hasDirect||=reading.hasDirect;
  total.hasSupport||=reading.hasSupport;
  total.manaMissing||=reading.manaMissing;
  if(reading.manaDamage!=null)total.manaDamage=(total.manaDamage??0)+reading.manaDamage;
  if(reading.ratedDamage!=null)total.ratedDamage=(total.ratedDamage??0)+reading.ratedDamage;
  if(reading.unassignedTriggerDamage!=null){
    total.unassignedTriggerDamage=(total.unassignedTriggerDamage??0)+reading.unassignedTriggerDamage;
  }
  if(reading.bagRolls!==null){
    total.bagRolls=(total.bagRolls??0)+reading.bagRolls;total.bagSuccesses+=reading.bagSuccesses;
  }
  for(const [origin,source] of Object.entries(reading.triggers)){
    const t=weaponTrigger(total,origin);
    for(const [field,value] of Object.entries(source))if(value!==null)t[field]=(t[field]??0)+value;
  }
}

function recordDamage(reading){
  return reading.hasDirect||reading.hasSupport?reading.direct+reading.support:null;
}

function contributedDps(reading){
  return reading.ratedDamage!=null&&reading.dpsMs>0?1000*reading.ratedDamage/reading.dpsMs:null;
}

function recordPpm(reading){
  return reading.countMs>0?reading.timedProcs*60000/reading.countMs:null;
}
function recordForcedPpm(reading){
  return reading.forcedMs>0?reading.timedForced*60000/reading.forcedMs:null;
}

function summarizeWeaponRecordHunt(rows){
  const lines=new Map(),players=new Set(),recruits=new Set(),caves=new Set(),segments=new Map();
  const captures=rows.filter(r=>r.source==='Capture');
  const segmentKey=row=>row.segment||row.id.slice(0,-(row.actor.length+1));
  let date=null;
  for(const row of captures){
    if(row.player)players.add(row.player);
    if(row.role==='Player')players.add(row.actor);
    for(const name of (row.lineup||'').split(' / ').filter(Boolean))recruits.add(name);
    const start=row.started??row.date;
    if(Number.isFinite(start)&&(date===null||start<date))date=start;
    const id=segmentKey(row);
    if(!segments.has(id))segments.set(id,{cave:caveLabel(row.room,row.cave,row.roomName),ms:row.duration,covered:true,sources:new Map(),
      leaderOther:0,recruitOther:0,otherDamageMissing:false});
    const segment=segments.get(id);
    segment.covered&&=Number.isFinite(segment.ms)&&segment.ms>0&&hasWeaponDamage(row,segment.ms);
  }
  for(const row of captures){
    if(!evidenceActor(row))continue;
    const segment=segments.get(segmentKey(row));
    const poet=players.has(row.actor)||(!players.size&&isSoniaName(row.actor));
    if(!poet&&!recruits.has(row.actor)&&!row.role)continue;
    const other=row.stats?.skills?otherAttackDamage(row.stats,row.damage):row.weaponStats?.otherDamage;
    if(!Number.isFinite(other))segment.otherDamageMissing=true;
    else segment[poet?'leaderOther':'recruitOther']+=other;
  }
  for(const row of captures){
    const segment=segments.get(segmentKey(row));
    const cave=segment.cave;
    caves.add(cave);
    segment.debuffs=fullestDebuffCheckpoint(segment.debuffs,row.mobDebuffs);
    segment.buffs=fullestDebuffCheckpoint(segment.buffs,row.weaponBuffs);
    for(const timer of Array.isArray(row.weaponRest)?row.weaponRest:[]){
      if(!timer)continue;
      const {family,slot,items,restMs,observedMs}=timer;
      if(typeof family!=='string'||!family||!['main','bag','recruit'].includes(slot)||!Number.isFinite(observedMs)||observedMs<=0||
        !Number.isFinite(restMs)||restMs<0||restMs>observedMs)continue;
      const key=JSON.stringify(['rest',cave,family,slot]);
      if(!lines.has(key))lines.set(key,{cave,family,slot,timerOnly:true,items:[],...emptyWeaponReading()});
      const reading=lines.get(key);
      for(const item of Array.isArray(items)?items:[])if(typeof item==='string'&&!reading.items.includes(item))reading.items.push(item);
      addWeaponRest(reading,restMs,observedMs);
    }
    for(const [family,slots] of Object.entries(row.defensiveSlots||{})){
      if(!Array.isArray(slots))continue;
      if(!segment.sources.has(family))segment.sources.set(family,new Map());
      for(const slot of slots.filter(s=>['bag','armor','helm'].includes(s))){
        segment.sources.get(family).set(JSON.stringify([family,slot]),[family,slot]);
      }
    }
    if(!evidenceActor(row))continue;
    const poet=players.has(row.actor)||(!players.size&&isSoniaName(row.actor));
    const recruit=!poet&&(recruits.has(row.actor)||!!row.role);
    const complete=hasWeaponDamage(row,row.duration);
    for(const [family,e] of weaponActorEvidence(row)){
      if(!family)continue;
      const mixed=poet&&(e.held&&e.bag||e.sharedEffect);
      const defensive=poet&&['ice_robes','musical_charm'].includes(family);
      const slot=family==='hand_drum'?'hand':poet?(mixed?'unknown':e.bag?'bag':e.held?'main':defensive?'defensive':'unknown'):recruit?'recruit':'unknown';
      const effect=e.held&&historyWeaponKey(row.weaponCheck?.key)||family;
      if(!segment.sources.has(effect))segment.sources.set(effect,new Map());
      if(!defensive||!row.defensiveSlots?.[family]?.length)
        segment.sources.get(effect).set(JSON.stringify([family,slot]),[family,slot]);
      const itemList=e.items.length?[...new Set(e.items)]:[];
      const placed=new Set();
      function save(slot,items,reading,itemFamily=family){
        const key=JSON.stringify([itemFamily,slot,cave,row.actor,items,row.role||'']);
        if(!lines.has(key))lines.set(key,{family:itemFamily,slot,cave,actor:row.actor,items,role:row.role||'',...emptyWeaponReading()});
        const line=lines.get(key);
        for(const p of Object.values(weaponHistoryStats(row)?.positions||{})){
          if(placed.has(p)||p.family!==family||p.slot!==slot)continue;
          placed.add(p);
          const label=positionLabel(p);
          const pos=((line.positions??={})[label]??={damage:0,turns:0,denied:0,lost:0,targets:0});
          for(const k of Object.keys(pos))pos[k]+=p[k];
        }
        if(segment.covered){
          reading.ratedDamage=recordDamage(reading);
          if(slot==='main'&&!segment.manaAssigned&&itemFamily===historyWeaponKey(row.weaponCheck?.item||row.weapon)){
            segment.manaAssigned=true;
            reading.manaDamage=segmentWeaponManaDamage(row,segment);
            reading.manaMissing=reading.manaDamage==null;
            if(reading.manaDamage)reading.ratedDamage=(reading.ratedDamage??0)+reading.manaDamage;
          }
        }else if(slot==='main')reading.manaMissing=true;
        if(slot==='bag'||slot==='recruit')reading.manaDamage=0;
        addWeaponReading(lines.get(key),reading);
      }
      const reading=emptyWeaponReading();
      // Named damage survives some partial checkpoints. Proc damage overlaps direct hits.
      const direct=e.direct??e.procDamage;
      reading.direct=direct??0;
      reading.support=e.support??0;
      reading.hasDirect=complete||direct!=null;
      reading.hasSupport=complete||e.support!=null;
      reading.partial=Number(!complete);
      for(const [observed,damage] of Object.entries(e.slotDamage||{})){
        if(observed===slot)continue;
        const attributed=emptyWeaponReading();
        for(const [field,flag] of [['direct','hasDirect'],['support','hasSupport']]){
          attributed[field]=damage[field];attributed[flag]=damage[field]>0;
          reading[field]-=damage[field];
        }
        attributed.partial=Number(!complete);
        const items=observed==='bag'?(recordedBagItems(row,true)||[]).filter(i=>historyWeaponKey(i)===family):
          observed==='main'&&e.held?itemList:[];
        save(observed,items,attributed);
      }
      if(e.slotDamage&&!e.held&&!e.bag&&!e.natural&&!e.forced&&!reading.direct&&!reading.support)continue;
      const forcedOrigin=poet||e.bag?'overcharge':recruit?'retribution':'forced';
      const samples=e.triggerSamples||[],tagged={};
      for(const [name,s] of samples){
        const origin=activationOrigins[name];
        if(origin!=='natural'&&Number.isFinite(s.count))tagged[origin]=(tagged[origin]||0)+s.count;
      }
      const bag=e.bagStats;
      const natural=(e.counted&&!e.naturalCountMissing)||e.sampleNatural!=null||Number.isFinite(bag?.natural)?e.natural:null;
      const forced=(e.counted&&!e.forcedCountMissing)||e.sampleForced!=null||Number.isFinite(bag?.overcharges)?e.forced:null;
      let bagReading=reading;
      if(poet&&e.sharedHeld){
        // The separately keyed effect owns all shared hits and triggers.
        if(e.direct!=null||e.support!=null)save(slot,itemList,reading);
        continue;
      }else if(mixed){
        // Damage is stored by actor and family. Only separately counted activations
        // can be divided when the main hand and relic have the same effect.
        const heldReading=emptyWeaponReading();
        bagReading=emptyWeaponReading();
        const sampleCount=name=>{
          const rows=samples.filter(([origin,s])=>origin===name&&Number.isFinite(s.count));
          return rows.length?rows.reduce((sum,[,s])=>sum+s.count,0):null;
        };
        const bagNatural=bag?.natural??sampleCount('Bag natural'),bagForced=bag?.overcharges??null;
        const mainNatural=e.counted&&natural!=null&&bagNatural!=null?natural-bagNatural:sampleCount('Natural');
        const mainForced=e.counted&&forced!=null&&bagForced!=null?forced-bagForced:null;
        recordTriggerCounts(bagReading,bagNatural,bagForced,bag?.ms??row.duration,'overcharge');
        recordTriggerCounts(heldReading,mainNatural,mainForced,row.duration,'overcharge');
        const remainingNatural=(natural??0)-(mainNatural??0)-(bagNatural??0);
        const remainingForced=(forced??0)-(mainForced??0)-(bagForced??0);
        recordTriggerCounts(reading,remainingNatural>0?remainingNatural:null,remainingForced>0?remainingForced:null,0,'overcharge');
        for(const [origin,s] of samples){
          const target=origin==='Bag natural'?bagReading:origin==='Natural'?heldReading:reading;
          recordActivationSample(target,origin,s);
        }
        recordTriggerDamage(reading,'natural',e.naturalDamage,natural);
        recordTriggerDamage(reading,'overcharge',e.forcedDamage,forced);
        const heldItem=row.weaponCheck?.item||row.weapon;
        heldReading.partial=bagReading.partial=1;
        save('main',[heldItem],heldReading,historyWeaponKey(heldItem));
      }else{
        recordTriggerCounts(reading,natural,forced,e.ms,forcedOrigin,tagged);
        for(const [origin,s] of samples)recordActivationSample(reading,origin,s);
        recordTriggerDamage(reading,'natural',e.naturalDamage,natural);
        const sources=Object.keys(reading.triggers).filter(k=>k!=='natural'&&reading.triggers[k].count>0);
        if(sources.length>1)reading.unassignedTriggerDamage=e.forcedDamage??null;
        else recordTriggerDamage(reading,sources[0]||forcedOrigin,e.forcedDamage,forced);
      }
      if(Number.isFinite(bag?.rolls)&&Number.isFinite(bag.natural)){
        bagReading.bagRolls=bag.rolls;bagReading.bagSuccesses=bag.natural;
      }
      if(mixed)save('bag',(recordedBagItems(row,true)||[]).filter(item=>historyWeaponKey(item)===family),bagReading);
      save(slot,itemList,reading);
    }
  }
  const clocks=new Map();
  for(const segment of segments.values()){
    const cave=segment.cave;
    if(segment.covered)clocks.set(cave,(clocks.get(cave)||0)+segment.ms);
    for(const kind of ['buff','debuff'])for(const {family,slot,time} of segmentEffectTimes(segment,kind)){
      const key=JSON.stringify(['uptime',cave,family,slot]);
      if(!lines.has(key))lines.set(key,{cave,family,slot,timerOnly:true,items:[],...emptyWeaponReading()});
      addEffectTime(lines.get(key),kind,time);
    }
  }
  return {hunt:captures[0]?.hunt,date,caves:[...caves],clocks:[...clocks],lines:[...lines.values()]};
}

function collectWeaponRecords(records,cave=''){
  const groups=new Map();
  for(const record of records){
    // The same party clock serves all wielders, including intervals after a swap.
    const dpsMs=record.clocks.reduce((ms,[name,duration])=>ms+(!cave||name===cave?duration:0),0);
    for(const line of record.lines){
      if(cave&&cave!==line.cave)continue;
      const id=JSON.stringify([line.slot,line.family]);
      if(!groups.has(id))groups.set(id,{id,family:line.family,slot:line.slot,dpsMs:0,items:new Set(),hunts:new Map(),...emptyWeaponReading()});
      const group=groups.get(id);
      for(const item of line.items)group.items.add(item);
      if(!group.hunts.has(record.hunt)){
        group.hunts.set(record.hunt,{id:record.hunt,date:record.date,dpsMs,lines:[],caves:new Set(),...emptyWeaponReading()});
      }
      const hunt=group.hunts.get(record.hunt);
      hunt.caves.add(line.cave);
      if(!line.timerOnly)hunt.lines.push(line);
      addWeaponReading(hunt,line);
      addWeaponReading(group,line);
    }
  }
  for(const group of groups.values()){
    let dpsSum=0;
    group.dpsHunts=0;
    group.bestTrigger={};
    group.hunts=[...group.hunts.values()].sort((a,b)=>(b.date??0)-(a.date??0)||a.id.localeCompare(b.id));
    for(const hunt of group.hunts){
      const dps=contributedDps(hunt),ppm=recordPpm(hunt);
      if(dps!==null){
        group.dpsMs+=hunt.dpsMs;
        dpsSum+=dps;
        group.dpsHunts++;
        if(!group.bestDps||dps>contributedDps(group.bestDps))group.bestDps=hunt;
      }
      if(ppm!==null&&(!group.bestPpm||ppm>recordPpm(group.bestPpm)))group.bestPpm=hunt;
      for(const origin of Object.keys(hunt.triggers)){
        const rate=triggerPpm(hunt,origin);
        if(rate!==null&&rate>(group.bestTrigger[origin]?.rate??-1))group.bestTrigger[origin]={rate,hunt:hunt.id};
      }
    }
    group.averageDps=group.dpsHunts?dpsSum/group.dpsHunts:null;
  }
  return [...groups.values()];
}

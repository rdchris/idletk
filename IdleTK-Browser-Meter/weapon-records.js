// One archived row is a wielder's checkpoint for one segment. The runs store already
// merges repeated saves of that checkpoint. Keep hunt identity until peaks are selected.
const weaponRecordRoles = {
  main: 'Poet main hand', bag: 'Poet bag relic', recruit: 'Recruit weapons', unknown: 'Unresolved slot'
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
  return {direct:0,support:0,ratedDamage:null,hasDirect:false,hasSupport:false,partial:0,natural:0,forced:0,countMs:0,timedProcs:0,hasCounts:false,
    triggers:{},forcedMs:0,timedForced:0,unassignedTriggerDamage:null,bagRolls:null,bagSuccesses:0};
}

function addWeaponReading(total,reading){
  for(const field of ['direct','support','partial','natural','forced','countMs','timedProcs','forcedMs','timedForced']){
    total[field]+=reading[field];
  }
  total.hasCounts||=reading.hasCounts;
  total.hasDirect||=reading.hasDirect;
  total.hasSupport||=reading.hasSupport;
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
    if(!segments.has(id))segments.set(id,{cave:caveLabel(row.room,row.cave,row.roomName),ms:row.duration,covered:true,families:new Set(),debuffs:null});
    const segment=segments.get(id);
    segment.covered&&=Number.isFinite(segment.ms)&&segment.ms>0&&hasWeaponDamage(row,segment.ms);
  }
  for(const row of captures){
    const segment=segments.get(segmentKey(row));
    const cave=segment.cave;
    caves.add(cave);
    segment.debuffs=fullestDebuffCheckpoint(segment.debuffs,row.mobDebuffs);
    if(!evidenceActor(row))continue;
    const poet=players.has(row.actor)||(!players.size&&isSoniaName(row.actor));
    const recruit=!poet&&(recruits.has(row.actor)||!!row.role);
    const complete=hasWeaponDamage(row,row.duration);
    for(const [family,e] of weaponActorEvidence(row)){
      if(!family)continue;
      segment.families.add(family);
      const mixed=poet&&(e.held&&e.bag||e.sharedEffect);
      const slot=poet?(mixed?'unknown':e.bag?'bag':e.held?'main':'unknown'):recruit?'recruit':'unknown';
      const itemList=e.items.length?[...new Set(e.items)]:[];
      function save(slot,items,reading,itemFamily=family){
        const key=JSON.stringify([itemFamily,slot,cave,row.actor,items,row.role||'']);
        if(!lines.has(key))lines.set(key,{family:itemFamily,slot,cave,actor:row.actor,items,role:row.role||'',...emptyWeaponReading()});
        if(segment.covered)reading.ratedDamage=recordDamage(reading);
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
  // A named debuff may be the only surviving evidence of a weapon in an older hunt.
  const clocks=new Map();
  for(const {cave,ms,covered,families,debuffs} of segments.values()){
    if(covered)clocks.set(cave,(clocks.get(cave)||0)+ms);
    if(!(debuffs?.observedMs>0))continue;
    for(const [effect,ms] of Object.entries({...debuffs.effects,...debuffs.weaponMs})){
      const family=debuffWeaponKey(effect);
      if(!family||!(ms>0)||families.has(family))continue;
      lines.set(JSON.stringify(['debuff',cave,family]),{cave,family,slot:'unknown',actor:'Debuff observed',role:'',items:[],...emptyWeaponReading(),partial:1});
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
      hunt.lines.push(line);
      addWeaponReading(hunt,line);
      addWeaponReading(group,line);
    }
  }
  for(const group of groups.values()){
    group.bestTrigger={};
    group.hunts=[...group.hunts.values()].sort((a,b)=>(b.date??0)-(a.date??0)||a.id.localeCompare(b.id));
    for(const hunt of group.hunts){
      const dps=contributedDps(hunt),ppm=recordPpm(hunt);
      if(dps!==null){
        group.dpsMs+=hunt.dpsMs;
        if(!group.bestDps||dps>contributedDps(group.bestDps))group.bestDps=hunt;
      }
      if(ppm!==null&&(!group.bestPpm||ppm>recordPpm(group.bestPpm)))group.bestPpm=hunt;
      for(const origin of Object.keys(hunt.triggers)){
        const rate=triggerPpm(hunt,origin);
        if(rate!==null&&rate>(group.bestTrigger[origin]?.rate??-1))group.bestTrigger[origin]={rate,hunt:hunt.id};
      }
    }
  }
  return [...groups.values()];
}

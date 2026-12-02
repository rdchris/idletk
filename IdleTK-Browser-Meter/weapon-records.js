// One archived row is a wielder's checkpoint for one segment. The runs store already
// merges repeated saves of that checkpoint. Keep hunt identity until peaks are selected.
const weaponRecordRoles = {
  main: 'Poet main hand', bag: 'Poet offhand', recruit: 'Recruit weapons', unknown: 'Unresolved slot'
};

function emptyWeaponReading(){
  return {direct:0,support:0,hasDirect:false,hasSupport:false,partial:0,natural:0,forced:0,countMs:0,timedProcs:0,hasCounts:false};
}

function addWeaponReading(total,reading){
  for(const field of ['direct','support','partial','natural','forced','countMs','timedProcs']){
    total[field]+=reading[field];
  }
  total.hasCounts||=reading.hasCounts;
  total.hasDirect||=reading.hasDirect;
  total.hasSupport||=reading.hasSupport;
}

function recordDamage(reading){
  return reading.hasDirect||reading.hasSupport?reading.direct+reading.support:null;
}

function recordPpm(reading){
  return reading.countMs>0?reading.timedProcs*60000/reading.countMs:null;
}

function summarizeWeaponRecordHunt(rows){
  const lines=new Map(),players=new Set(),recruits=new Set(),caves=new Set(),segments=new Map();
  const captures=rows.filter(r=>r.source==='Capture');
  let date=null;
  for(const row of captures){
    if(row.player)players.add(row.player);
    if(row.role==='Player')players.add(row.actor);
    for(const name of (row.lineup||'').split(' / ').filter(Boolean))recruits.add(name);
    const start=row.started??row.date;
    if(Number.isFinite(start)&&(date===null||start<date))date=start;
  }
  for(const row of captures){
    const cave=caveLabel(row.room,row.cave,row.roomName);
    caves.add(cave);
    const segmentId=row.segment||row.id.slice(0,-(row.actor.length+1));
    if(!segments.has(segmentId))segments.set(segmentId,{cave,families:new Set(),debuffs:null});
    const segment=segments.get(segmentId);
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
      function counts(target,natural,forced,ms){
        target.natural=natural;
        target.forced=forced;
        target.hasCounts=true;
        if(ms>0){target.countMs=ms;target.timedProcs=natural+forced}
      }
      if(poet&&e.sharedHeld){
        // The separately keyed effect owns all shared hits and triggers.
        if(e.direct!=null||e.support!=null)save(slot,itemList,reading);
        continue;
      }else if(mixed){
        // Damage is stored by actor and family. Only separately counted activations
        // can be divided when the main hand and relic have the same effect.
        const bag=e.bagStats,bagReading=emptyWeaponReading(),heldReading=emptyWeaponReading();
        const split=Number.isFinite(bag?.natural)&&Number.isFinite(bag?.overcharges);
        if(split){
          counts(bagReading,bag.natural,bag.overcharges,bag.ms);
          if(e.counted)counts(heldReading,e.natural-bag.natural,e.forced-bag.overcharges,row.duration);
        }else if(e.timed)counts(reading,e.natural,e.forced,0);
        const heldItem=row.weaponCheck?.item||row.weapon;
        heldReading.partial=bagReading.partial=1;
        save('main',[heldItem],heldReading,historyWeaponKey(heldItem));
        save('bag',(recordedBagItems(row,true)||[]).filter(item=>historyWeaponKey(item)===family),bagReading);
      }else if(e.timed)counts(reading,e.natural,e.forced,e.ms);
      save(slot,itemList,reading);
    }
  }
  // A named debuff may be the only surviving evidence of a weapon in an older hunt.
  for(const {cave,families,debuffs} of segments.values()){
    if(!(debuffs?.observedMs>0))continue;
    for(const [effect,ms] of Object.entries({...debuffs.effects,...debuffs.weaponMs})){
      const family=debuffWeaponKey(effect);
      if(!family||!(ms>0)||families.has(family))continue;
      lines.set(JSON.stringify(['debuff',cave,family]),{cave,family,slot:'unknown',actor:'Debuff observed',role:'',items:[],...emptyWeaponReading(),partial:1});
    }
  }
  return {hunt:captures[0]?.hunt,date,caves:[...caves],lines:[...lines.values()]};
}

function collectWeaponRecords(records,cave=''){
  const groups=new Map();
  for(const record of records){
    for(const line of record.lines){
      if(cave&&cave!==line.cave)continue;
      const id=JSON.stringify([line.slot,line.family]);
      if(!groups.has(id))groups.set(id,{id,family:line.family,slot:line.slot,items:new Set(),hunts:new Map(),...emptyWeaponReading()});
      const group=groups.get(id);
      for(const item of line.items)group.items.add(item);
      if(!group.hunts.has(record.hunt)){
        group.hunts.set(record.hunt,{id:record.hunt,date:record.date,lines:[],caves:new Set(),...emptyWeaponReading()});
      }
      const hunt=group.hunts.get(record.hunt);
      hunt.caves.add(line.cave);
      hunt.lines.push(line);
      addWeaponReading(hunt,line);
      addWeaponReading(group,line);
    }
  }
  for(const group of groups.values()){
    group.hunts=[...group.hunts.values()].sort((a,b)=>(b.date??0)-(a.date??0)||a.id.localeCompare(b.id));
    for(const hunt of group.hunts){
      const damage=recordDamage(hunt),ppm=recordPpm(hunt);
      if(damage!==null&&(!group.bestDamage||damage>recordDamage(group.bestDamage)))group.bestDamage=hunt;
      if(ppm!==null&&(!group.bestPpm||ppm>recordPpm(group.bestPpm)))group.bestPpm=hunt;
    }
  }
  return [...groups.values()];
}

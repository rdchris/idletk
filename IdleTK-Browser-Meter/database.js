// IndexedDB is local to this extension and this Chrome profile.
let databasePromise;
const compactArchiveStores=['huntEvidence','huntRevisions'];
const widgetOverkillPrefix='ledger-widget-hide-overkill-';
const overkillPreference='ledger-hide-overkill';
let hideOverkill=globalThis.localStorage?.getItem(overkillPreference)==='true';

function recordedPoetMana(segments){
  let low=Infinity,high=0;
  for(const row of segments){
    const mana=row.mana;
    const values=row.poetManaRange??[mana?.capMin,mana?.capMax,mana?.cap];
    for(const value of values)if(Number.isFinite(value)&&value>0){
      low=Math.min(low,value);high=Math.max(high,value);
    }
  }
  return high?[low,high]:null;
}
function formatPoetMana(range){
  if(!range)return '—';
  const [low,high]=range;
  if(low===high)return meterNumber(low);
  const a=meterNumber(low),b=meterNumber(high);
  return a===b?low.toLocaleString()+'–'+high.toLocaleString():a+'–'+b;
}
// Null in storage means at least one positive hit had no verified target health.
// A zero gross amount is always exactly zero on either basis.
function effectiveValue(row,field='damage'){
  const gross=row[field],key='effective'+field[0].toUpperCase()+field.slice(1);
  const value=row[key];
  return gross===0?0:Number.isFinite(value)&&value>=0&&value<=gross?value:null;
}
function addEffective(row,key,amount){
  if(row[key]===null)return;
  row[key]=Number.isFinite(amount)?(row[key]||0)+amount:null;
}
function projectDamageEntry(row){
  const entry={...row};
  for(const field of ['damage','peak','hitPeak','supportDamage','rawDamage','standardDamage']){
    if(field in row)entry[field]=effectiveValue(row,field)??NaN;
  }
  if(row.slots)entry.slots={...row.effectiveSlots};
  return entry;
}
function effectiveStats(stats){
  if(!stats)return stats;
  const result={...stats};
  if('otherDamage' in stats)result.otherDamage=effectiveValue(stats,'otherDamage');
  for(const key of ['skills','procs','buffs','buffCasts','earlierBuffs']){
    if(stats[key])result[key]=Object.fromEntries(Object.entries(stats[key]).map(([id,entry])=>[id,projectDamageEntry(entry)]));
  }
  if(stats.positions)result.positions=Object.fromEntries(Object.entries(stats.positions).map(([key,p])=>[key,
    {...p,damage:effectiveValue(p)??NaN,direct:effectiveValue(p,'direct')??NaN,forced:effectiveValue(p,'forced')??NaN,support:effectiveValue(p,'support')??NaN}]));
  if(stats.activations)result.activations=Object.fromEntries(Object.entries(stats.activations).map(([id,s])=>
    [id,{...s,points:(s.points||[]).map(([count,,effective])=>[count,Number.isFinite(effective)?effective:NaN])}]));
  return result;
}
function displayRun(row,effective=hideOverkill){
  return effective?effectiveRun(row):row;
}
function effectiveRun(row){
  const result=projectDamageEntry(row);
  result.stats=effectiveStats(row.stats);
  if(row.weaponStats)result.weaponStats=effectiveStats(row.weaponStats);
  if(!Number.isFinite(result.damage))result.effectiveUnavailable=true;
  return result;
}
function archiveDB(){
  if(!databasePromise)databasePromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open('IdleTK character archive',8);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains('shareQueue'))db.createObjectStore('shareQueue');
      if(!db.objectStoreNames.contains('shareState'))db.createObjectStore('shareState');
      if(!db.objectStoreNames.contains('profiles'))db.createObjectStore('profiles',{keyPath:'name'});
      const runs=db.objectStoreNames.contains('runs')?req.transaction.objectStore('runs'):db.createObjectStore('runs',{keyPath:'id'});
      for(const [name,key] of [['actor','actor'],['hunt','hunt'],['captureDate',['source','date']],['performance',['actor','weapon','room','started']],['encounter',['room','started']]]){
        if(!runs.indexNames.contains(name))runs.createIndex(name,key);
      }
      if(!db.objectStoreNames.contains('reviews'))db.createObjectStore('reviews',{keyPath:'id'});
      if(!db.objectStoreNames.contains('excludedHunts'))db.createObjectStore('excludedHunts');
      const needsEvidence=compactArchiveStores.some(name=>!db.objectStoreNames.contains(name));
      for(const name of compactArchiveStores){
        if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:'id'});
      }
      if(needsEvidence)rebuildCompactEvidence(req.transaction,runs);
    };
    req.onsuccess=()=>{
      req.result.onversionchange=()=>{req.result.close();databasePromise=null};
      if(typeof backfillHuntTargeting==='function'){
        backfillHuntTargeting(req.result).then(()=>resolve(req.result),err=>{req.result.close();databasePromise=null;reject(err)});
      }else resolve(req.result);
    };
    req.onerror=()=>{databasePromise=null;reject(req.error)};
  });
  return databasePromise;
}
async function transact(store,mode,action){
  const db=await archiveDB();return new Promise((resolve,reject)=>{
    const names=store==='profiles'&&mode==='readwrite'?[store,'shareQueue']:store;
    const tx=db.transaction(names,mode);let result;
    tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error||Error('Archive write cancelled'));
    try{result=action(tx.objectStore(store))}catch(e){tx.abort();reject(e)}
  });
}
// The local beta has no sharing worker. Keep its database schema compatible.
const localBeta=globalThis.chrome?.runtime?.getManifest?.()?.name==='Poet companion (Local beta)';
const restoreState={unchanged:0,updated:1,added:2};
function queuedArchivePut(store, row, key) {
  store.put(row);
  if(!localBeta)store.transaction.objectStore('shareQueue').put(crypto.randomUUID(), [store.name, key]);
}
function recordProfiles(records,{fillMissing=false}={}){
  return transact('profiles','readwrite',s=>{
    const merged=new Map();
    for(const p of records){if(!p.name)continue;const row=merged.get(p.name)||{name:p.name};
      for(const k of ['role','portrait','celebratePortrait','kit','weapon','bagReading'])if(p[k])row[k]=p[k];merged.set(p.name,row)}
    for(const row of merged.values()){const q=s.get(row.name);q.onsuccess=()=>{
      const old=q.result;
      if(fillMissing&&old)for(const key of Object.keys(row))if(key!=='name'&&old[key]!=null)delete row[key];
      const changed=Object.keys(row).filter(k=>k!=='name'&&row[k]!==old?.[k]);
      if(old&&!changed.length)return;
      const fieldTimes={...old?.fieldTimes};
      for(const k of changed)fieldTimes[k]=Math.max(Date.now(),(fieldTimes[k]||0)+1);
      queuedArchivePut(s,{...old,...row,fieldTimes},row.name);
    }}
  });
}
// A single palace segment disqualifies the entire hunt, including earlier checkpoints.
const towerRooms=new Set(['earth palace','sea palace','labyrinth','sun palace','earth stripes','sun splash','elancia','cross palace','rose palace','sun heart','last remorse']);
function isPalaceRun(row){
  if(row.palace===true)return true;
  const location=[row.cave,row.roomName,row.room].filter(Boolean).join('|').toLowerCase().replace(/[’']/g,'').replace(/[_-]/g,' ');
  return /\btigers?\s*(?:palace|steps)\b/.test(location)||location.split('|').some(part=>{
    const key=part.trim();
    return /^tk(?:00022[0-9]|000230|060219)$/.test(key)||towerRooms.has(key);
  });
}
async function excludedHuntKeys(){
  let keys;
  await transact('excludedHunts','readonly',s=>{const q=s.getAllKeys();q.onsuccess=()=>{keys=q.result}});
  return keys;
}
async function visitEvidenceIndex(index,range,visit,effective=hideOverkill){
  const db=await archiveDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['runs','excludedHunts'],'readonly');
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Archive read cancelled'));
    const keys=tx.objectStore('excludedHunts').getAllKeys();
    keys.onsuccess=()=>{
      const excluded=new Set(keys.result),q=tx.objectStore('runs').index(index).openCursor(range);
      q.onsuccess=()=>{const c=q.result;if(c){const row=c.value;if(!excluded.has(row.hunt))visit(displayRun(archiveEvidenceRun(row),effective));c.continue()}};
    };
  });
}
function fullestDebuffCheckpoint(preferred,other){
  const before=preferred?.observedMs??0,after=other?.observedMs??0;
  return after>before||after===before&&other?.slotMs&&!preferred?.slotMs?other:preferred;
}
function fullestWeaponRestCheckpoint(preferred,other){
  if(!Array.isArray(other))return preferred;
  if(!Array.isArray(preferred))return other;
  const observed=readings=>readings.reduce((sum,reading)=>sum+(reading?.observedMs||0),0);
  return observed(other)>observed(preferred)?other:preferred;
}
function sameIntervalWeaponStats(kept,other){
  return kept.weaponStats??(!kept.stats&&kept.sentryRoom!==true&&kept.duration===other.duration?
    other.weaponStats??weaponCheckpointStats(other.stats,other.damage):undefined);
}
// For the same checkpoint, prefer the copy that still contains its target-health measurements.
function richerDamageCheckpoint(a,b){
  if(a.duration!==b.duration||a.damage!==b.damage||a.standardDamage!==b.standardDamage||a.hits!==b.hits)return null;
  // Ordinary-room damage is retained in standardDamage even when the Sentry total is zero.
  for(const field of ['standardDamage','damage']){
    const aKnown=effectiveValue(a,field)!==null,bKnown=effectiveValue(b,field)!==null;
    if(aKnown!==bKnown)return aKnown?a:b;
  }
  const aHealth=Object.hasOwn(a,'effectiveDamage'),bHealth=Object.hasOwn(b,'effectiveDamage');
  return aHealth===bHealth?null:aHealth?a:b;
}
// Floor totals span loadout segments. Never sum multiple versions of one attempt.
function collectPalaceFloors(attempts,floors){
  if(!Array.isArray(floors))return;
  for(const floor of floors){
    if(!floor?.key||!Number.isInteger(floor.number)||!Number.isFinite(floor.start)||
       !Number.isFinite(floor.end)||!Array.isArray(floor.members))continue;
    const prior=attempts.get(floor.key);
    if(!prior||floor.sequence>prior.sequence)attempts.set(floor.key,floor);
  }
}
function mergePalaceFloors(kept,other){
  if(!other)return kept;
  if(!kept)return other;
  const attempts=new Map();
  collectPalaceFloors(attempts,kept);
  collectPalaceFloors(attempts,other);
  return attempts.size===kept.length&&kept.every(f=>attempts.get(f?.key)===f)?kept:[...attempts.values()];
}
function mergeRunCheckpoint(old,row,restoring){
  if(!old)return row;
  // Elapsed time grows within a captured segment. A close and a periodic save
  // can arrive in either order, including within one restore batch.
  const timed=old.source==='Capture'&&row.source==='Capture';
  const newer=timed&&old.duration!==row.duration?row.duration>old.duration:
    restoring?(row.date??0)>(old.date??0):(row.date??0)>=(old.date??0);
  const kept=richerDamageCheckpoint(old,row)??(newer?row:old);
  const other=kept===row?old:row;
  const targetingNote=kept.targetingNote??other.targetingNote,targetRules=kept.targetRules??other.targetRules;
  const mobDebuffs=fullestDebuffCheckpoint(kept.mobDebuffs,other.mobDebuffs);
  const weaponBuffs=fullestDebuffCheckpoint(kept.weaponBuffs,other.weaponBuffs);
  const weaponRest=fullestWeaponRestCheckpoint(kept.weaponRest,other.weaponRest);
  const weaponStats=sameIntervalWeaponStats(kept,other);
  const palaceFloors=mergePalaceFloors(kept.palaceFloors,other.palaceFloors);
  if(kept===old&&targetingNote===old.targetingNote&&targetRules===old.targetRules&&mobDebuffs===old.mobDebuffs&&weaponBuffs===old.weaponBuffs&&weaponRest===old.weaponRest&&weaponStats===old.weaponStats&&(!row.finished||old.finished)&&(!row.huntComplete||old.huntComplete)&&
    palaceFloors===old.palaceFloors&&(!cappedHuntXp(row)||cappedHuntXp(old))&&(!row.xpCap||old.xpCap)&&(!row.trial||old.trial)&&(!row.endXpBar||old.endXpBar)&&(!isPalaceRun(row)||isPalaceRun(old)))return old;
  return {...kept,finished:old.finished||row.finished,huntComplete:old.huntComplete||row.huntComplete,
    ...(palaceFloors&&{palaceFloors}),
    ...(mobDebuffs&&{mobDebuffs}),
    ...(weaponBuffs&&{weaponBuffs}),
    ...(weaponRest&&{weaponRest}),
    ...(weaponStats&&{weaponStats}),
    ...(targetingNote&&{targetingNote}),...(targetRules&&{targetRules}),
    ...((kept.trial||other.trial)&&{trial:(row.huntComplete&&row.trial)||(old.huntComplete&&old.trial)||kept.trial||other.trial}),
    ...((cappedHuntXp(old)||cappedHuntXp(row))&&{xpCapped:true}),
    ...((kept.xpCap||other.xpCap)&&{xpCap:kept.xpCap??other.xpCap}),
    endXpBar:kept.endXpBar??old.endXpBar??row.endXpBar,
    palace:isPalaceRun(old)||isPalaceRun(row)||undefined};
}
const partyCheckpointChannel='idletk-party-checkpoints';
function announceArchiveChange(changedHunts,liveHunt,finished=false){
  if(!changedHunts.length&&liveHunt===undefined)return;
  const channel=new BroadcastChannel(partyCheckpointChannel);
  channel.postMessage(liveHunt===undefined?{changedHunts}:{changedHunts,liveHunt,finished});
  channel.close();
}
function sentryArchiveRun(row){
  if(row.archiveSentryOnly!==true||row.source!=='Capture')return null;
  if(row.sentryRoom===true)return row;
  const {stats,other,contributed,...timing}=row;
  const weaponStats=timing.weaponStats??weaponCheckpointStats(stats,row.damage);
  return {...timing,...(weaponStats&&{weaponStats}),damage:0,rawDamage:0,supportDamage:0,hits:0,
    ...(Object.hasOwn(row,'effectiveDamage')&&{effectiveDamage:0,effectiveRawDamage:0,effectiveSupportDamage:0})};
}
// Retain the weapon ledger outside Sentry without adding ordinary-room hits to Sentry reports.
const itemDamageLabel=label=>/^pas:(echo|war_drum|escort|thornbloom|high_tide)$/.test(label)||/^(?:Weapon (?:support )?· |proc:)/.test(label)||['Cleave','Radiance','Leaf charge'].includes(label);
function otherAttackDamage(stats,damage,effective=false){
  if(!stats?.skills)return null;
  let total=0,other=0;
  for(const [label,skill] of Object.entries(stats.skills)){
    if(!Number.isFinite(skill.damage)||skill.damage<0)return null;
    total+=skill.damage;
    if(!itemDamageLabel(label)){
      const amount=effective?effectiveValue(skill):skill.damage;
      if(!Number.isFinite(amount))return null;
      other+=amount;
    }
  }
  return Number.isFinite(damage)&&Math.abs(total-damage)>Math.max(1,damage)*1e-9?null:other;
}
function weaponCheckpointStats(stats,damage){
  if(!stats)return;
  return {positions:stats.positions,procs:stats.procs,bags:stats.bags,activations:stats.activations,otherDamage:otherAttackDamage(stats,damage),
    effectiveOtherDamage:otherAttackDamage(stats,null,true),
    skills:stats.skills&&Object.fromEntries(Object.entries(stats.skills).filter(([label])=>itemDamageLabel(label)))};
}

function weaponRiderFamily(name){
  if(name==='Spear Trap · Pin'||name==='Spear Trap · Bleed')return 'destiny_spear';
  if(name==='Sect Zap · Drench'||name==='staff_of_elements')return 'staff_of_elements';
  if(name==='destiny_spear')return name;
}
function isSoniaName(name){
  return typeof name==='string'&&name.toLowerCase()==='sonia';
}
function isSoniaHunt(rows){
  let sonia=false;
  for(const row of rows){
    const player=row.player||(row.role==='Player'?row.actor:row.xpProgress?.player);
    if(player&&!isSoniaName(player))return false;
    // Older captures only measured mana for the local Sonia character.
    sonia||=isSoniaName(player)||row.mana?.cap>0;
  }
  return sonia;
}
// Keep historical source records intact. Only a physically confirmed legacy segment can
// contribute combat to Sentry measurements. Its room timing and XP remain available either way.
function archiveEvidenceRun(row){
  if(row.source!=='Capture'||row.archiveSentryOnly===true)return row;
  const sentryRoom=typeof row.sentryRoom==='boolean'?row.sentryRoom:catalogSentryRoom(row.room);
  const confirmed=!!row.segment&&(row.sentryRoom===true||
    (sentryRoom===true&&Number.isFinite(row.duration)&&row.duration>0&&row.sentryMs===row.duration));
  return sentryArchiveRun({...row,archiveSentryOnly:true,sentryRoom:confirmed?true:sentryRoom===false?false:null,
    sentryMs:confirmed?row.duration:sentryRoom===false?0:null,sentryDamageUnavailable:!confirmed});
}

function compactEvidenceRow(source){
  const row=archiveEvidenceRun(source),stats=row.stats;
  const {id,hunt,source:kind,actor,role,portrait,weapon,kit,room,roomName,lineup,size,partyMode,segment,offsetMs,cave,
    duration,archiveSentryOnly,sentryRoom,sentryMs,sentryDamageUnavailable,started,date,mana,lfg,lfgObserved,standardDamage,damage,rawDamage,supportDamage,
    hits,control,heldControl,maxVita,kills,xp,charmXp,ambers,amberTypes,lootDrops,rawGold,gatheredGold,combatMs,other,finished,huntComplete,palace}=row;
  let healing=stats?.healing;
  if(stats?.buffCasts)for(const cast of Object.values(stats.buffCasts)){
    if(Number.isFinite(cast.healing))healing=(healing??0)+cast.healing;
  }
  return {...(Object.hasOwn(row,'effectiveDamage')&&{effectiveDamage:row.effectiveDamage,effectiveRawDamage:row.effectiveRawDamage,
    effectiveStandardDamage:row.effectiveStandardDamage,effectiveSupportDamage:row.effectiveSupportDamage}),id,hunt,source:kind,actor,role,player:row.player,position:row.position,poetManaRange:row.poetManaRange,portrait,weapon,bagReading:row.bagReading,kit,room,roomName,lineup,size,partyMode,segment,offsetMs,cave,
    duration,archiveSentryOnly,sentryRoom,sentryMs,sentryDamageUnavailable,started,date,mana,lfg,lfgObserved,standardDamage,damage,rawDamage,supportDamage,
    hits,control,heldControl,maxVita,kills,xp,charmXp,ambers,amberTypes,lootDrops,rawGold,gatheredGold,combatMs,other,finished,huntComplete,palace,...(row.trial&&{trial:row.trial}),...(row.xpCapped&&{xpCapped:true}),...(row.xpCap&&{xpCap:row.xpCap}),...(row.endXpBar&&{endXpBar:row.endXpBar}),
    ...(row.mobDebuffs&&{mobDebuffs:row.mobDebuffs}),
    ...(row.weaponBuffs&&{weaponBuffs:row.weaponBuffs}),...(row.defensiveSlots&&{defensiveSlots:row.defensiveSlots}),
    ...(row.targetRules&&{targetRules:row.targetRules}),...(row.targetingNote&&{targetingNote:row.targetingNote}),
    ...(row.xpProgress&&{xpProgress:row.xpProgress}),
    stats:stats?{positions:stats.positions,bags:stats.bags,skills:stats.skills,buffs:stats.buffs,procs:stats.procs,wayfare:stats.wayfare,healing}:undefined};
}

function putCompactEvidence(tx,id,rows,excluded){
  tx.objectStore('huntEvidence').put({id,rows});
  const trial=rows.find(row=>row.huntComplete&&row.trial)?.trial??rows.find(row=>row.trial)?.trial;
  tx.objectStore('huntRevisions').put({id,revision:crypto.randomUUID(),excluded,...(trial&&{trial})});
  if(excluded)tx.objectStore('excludedHunts').put(true,id);
}

function rebuildCompactEvidence(tx,runs){
  let id,rows=[],excluded=false;
  const store=tx.objectStore('excludedHunts'),keys=store.getAllKeys();
  keys.onsuccess=()=>{
    const known=new Set(keys.result),request=runs.index('hunt').openCursor();
    request.onsuccess=()=>{
      const cursor=request.result,row=cursor?.value;
      if(id&&(id!==row?.hunt))putCompactEvidence(tx,id,rows,excluded||known.has(id));
      if(!cursor)return;
      if(id!==row.hunt){id=row.hunt;rows=[];excluded=false}
      if(id){rows.push(compactEvidenceRow(row));excluded||=isPalaceRun(row)}
      cursor.continue();
    };
  };
}

// Raw and compact evidence commit in the same transaction, including imports.
function trackCompactChanges(tx,queue){
  const changes=new Map(),store=tx.objectStore('huntEvidence'),revisions=tx.objectStore('huntRevisions');
  function mark(row){
    if(!row.hunt)return;
    let updates=changes.get(row.hunt);
    if(!updates){
      updates=new Map();changes.set(row.hunt,updates);
      const saved=store.get(row.hunt),prior=revisions.get(row.hunt);
      prior.onsuccess=()=>{
        const merged=new Map((saved.result?.rows||[]).map(r=>[r.id,r]));
        let excluded=prior.result?.excluded===true;
        for(const replacement of updates.values()){
          merged.set(replacement.id,compactEvidenceRow(replacement));excluded||=isPalaceRun(replacement);
        }
        const rows=[...merged.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
        putCompactEvidence(tx,row.hunt,rows,excluded);
        // Early rows can precede a reading that identifies the local character.
        if(queue&&!localBeta&&saved.result&&!isSoniaHunt(saved.result.rows)&&isSoniaHunt(rows)){
          for(const priorRow of saved.result.rows){
            if(!updates.has(priorRow.id))queue.put(crypto.randomUUID(),['runs',priorRow.id]);
          }
        }
      };
    }
    updates.set(row.id,row);
  }
  return {mark,changes};
}

async function visitCompactEvidenceHunts(visit,{includeExcluded=false,ids,effective=hideOverkill,reuseSummary}={}){
  const db=await archiveDB();
  // Keep one consistent transaction, but release each hunt's detailed rows
  // before reading the next. Never queue a get for the entire archive at once.
  await new Promise((resolve,reject)=>{
    const tx=db.transaction(compactArchiveStores,'readonly');
    const store=tx.objectStore('huntEvidence'),revisions=tx.objectStore('huntRevisions');
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error||Error('Archive read cancelled'));
    function load(meta,next){
      if(!meta||(meta.excluded&&!includeExcluded)){next();return}
      const view=effective?{...meta,revision:meta.revision+'-effective'}:meta;
      // Only a matching revision and damage basis may skip the large evidence record.
      try{if(reuseSummary?.(view)){next();return}}
      catch(error){reject(error);tx.abort();return}
      const query=store.get(meta.id);
      query.onsuccess=()=>{
        try{
          const rows=query.result?.rows||[];
          visit(effective?rows.map(effectiveRun):rows,view);
          next();
        }catch(error){reject(error);tx.abort()}
      };
    }
    if(ids){
      const keys=new Set(ids).values();
      function next(){
        const key=keys.next();
        if(key.done)return;
        const query=revisions.get(key.value);
        query.onsuccess=()=>load(query.result,next);
      }
      next();
    }else{
      const query=revisions.openCursor();
      query.onsuccess=()=>{
        const cursor=query.result;
        if(cursor)load(cursor.value,()=>cursor.continue());
      };
    }
  });
}
function isDragonSix(cave){
  return /^dragon[ _]*6$/i.test(String(cave||'').trim());
}
function archiveDamageMs(row){
  if(row.sentryDamageUnavailable)return 0;
  return row.archiveSentryOnly?(recordedSentryMs(row)||0):row.duration;
}
async function writeRuns(records,restoring=false,{announce=true,liveHunt,finished=false,restoreCounts}={}){
  const db=await archiveDB();
  return new Promise((resolve,reject)=>{
    const restored=new Map();
    const stores=['runs','excludedHunts','shareQueue',...compactArchiveStores];
    const tx=db.transaction(stores,'readwrite'),runs=tx.objectStore('runs'),excluded=tx.objectStore('excludedHunts');
    const compact=trackCompactChanges(tx,tx.objectStore('shareQueue'));
    tx.oncomplete=()=>{
      if(restoreCounts)for(const [id,state] of restored){
        restoreCounts.set(id,Math.max(state,restoreCounts.get(id)??0));
      }
      const changedHunts=[...compact.changes.keys()];
      if(announce)announceArchiveChange(changedHunts,liveHunt,finished);
      resolve(changedHunts);
    };
    tx.onabort=()=>reject(tx.error||Error('Archive write cancelled'));
    const palaceIds=new Set();
    const unique=new Map();
    for(const record of records){
      const r=sentryArchiveRun(record);
      if(!r)continue;
      if(isPalaceRun(r))palaceIds.add(r.hunt);
      unique.set(r.id,mergeRunCheckpoint(unique.get(r.id),r,restoring));
    }
    for(const r of unique.values()){
      const q=runs.get(r.id);
      q.onsuccess=()=>{
        const next=mergeRunCheckpoint(q.result,r,restoring);
        if(restoreCounts){
          // The evidence lookup runs before this batch writes its compact records.
          const state=next===q.result?restoreState.unchanged:restoreState.updated;
          if(!restored.has(r.hunt)){
            const prior=tx.objectStore('huntRevisions').getKey(r.hunt);
            prior.onsuccess=()=>{if(prior.result===undefined)restored.set(r.hunt,restoreState.added)};
          }
          restored.set(r.hunt,Math.max(state,restored.get(r.hunt)??0));
        }
        if(next!==q.result){
          queuedArchivePut(runs,next,r.id);
          compact.mark(next);
        }
      };
    }
    for(const id of palaceIds)excluded.put(true,id);
  });
}
function scanArchive(store,actor,visit){
  return transact(store,'readonly',s=>{
    const q=actor?s.index('actor').openCursor(IDBKeyRange.only(actor)):s.openCursor();
    q.onsuccess=()=>{const c=q.result;if(c){visit(c.value);c.continue()}};
  });
}
function readableItem(value){return String(value||'Unknown weapon').replaceAll('_',' ')}

// An empty array is an observed empty active slot. Missing evidence stays unknown.
function recordedBagItems(row,includePlayer=false){
  if(row.player && row.actor && row.actor!==row.player)return;
  const legacy=(row.actor||row.name)?.toLowerCase()==='sonia';
  if(!legacy&&!(includePlayer===true&&(row.role==='Player'||(row.actor&&row.actor===row.player))))return;
  let items;
  try{
    if(row.bagReading!==undefined)items=JSON.parse(row.bagReading);
    else if(row.control)items=JSON.parse(row.control)?.[0];
  }catch{/* Older or imported rows may have no readable loadout. */}
  if(Array.isArray(items)&&items.every(item=>typeof item==='string'&&item.length>0))return items;
  if(row.bagReading===undefined&&row.stats?.bags){
    const observed=Object.keys(row.stats.bags);
    if(observed.length)return observed;
  }
}
function addBagObservation(member,row){
  const items=recordedBagItems(row,true);
  if(!items)return;
  const observed=member.bagItems??=[];
  const copies=new Map();
  for(const item of items.length?items:['']){
    const count=(copies.get(item)||0)+1;
    copies.set(item,count);
    if(observed.filter(value=>value===item).length<count)observed.push(item);
  }
}
function rememberBagReading(member,row,time){
  if(time<(member.bagAt??-Infinity))return;
  const items=recordedBagItems(row,true);
  if(items){member.bagReading=JSON.stringify(items);member.bagAt=time}
}
function identifiedPartyWeapon(weapon){
  return typeof weapon==='string'&&weapon.length>0&&weapon!=='Unknown weapon'&&!weapon.startsWith('Effect · ');
}
function weaponObservations(check,stats){
  const key=check.key;
  if(check.passive){
    if(key!=='war_axe')return '';
    const hits=(stats?.skills?.['Weapon · '+key]?.hits||0)+(stats?.skills?.['proc:'+key]?.hits||0);
    return meterNumber(hits)+' sweep '+(hits===1?'hit':'hits')+' observed';
  }
  const count=(stats?.procs?.['natural|'+key]?.casts||0)+(stats?.procs?.['forced|'+key]?.casts||0);
  return meterNumber(count)+' '+(count===1?'activation':'activations')+' observed';
}
function weaponCheckText(check,stats){
  const text=[readableItem(check.item)];
  if(check.rarity)text.push(check.rarity);
  if(check.key){
    text.push(check.label||readableItem(check.key));
    const observed=weaponObservations(check,stats);
    if(observed)text.push(observed+' this hunt');
  }
  return text.join(' · ');
}
function metricTable(root,headers,rows,sortConfig){
  const table=document.createElement('table'),head=table.createTHead().insertRow();
  for(const x of headers){const th=document.createElement('th');th.textContent=x;head.append(th)}
  const body=table.createTBody();
  for(const values of rows){
    const row=body.insertRow();
    for(const value of values){
      const cell=row.insertCell();
      if(typeof value==='number'){
        cell.dataset.sortValue=String(value);
        cell.dataset.sortType='number';
        cell.textContent=meterNumber(value);
      }else cell.textContent=value;
    }
  }
  root.append(table);
  sortableTable(table,sortConfig);
}

function renderActivationSamples(root,actors){
  const rows=[];
  for(const [actor,stats] of actors){
    for(const [id,v] of Object.entries(stats?.activations||{})){
      const [origin,key]=id.split('|');
      const typical=index=>v.linked&&v.points.length&&v.points.every(p=>Number.isFinite(p[index]))?meterNumber(median(v.points.map(p=>p[index]))):'—';
      rows.push([actor,readableItem(key),origin,v.linked+' / '+v.count,typical(0),typical(1)]);
    }
  }
  if(!rows.length)return;
  metricTable(root,['Character','Weapon','Trigger','Direct-hit samples / activations','Median unique targets','Median direct damage'],rows);
  const note=document.createElement('small');note.textContent='Medians use up to 256 sampled activations with linked immediate hits. Delayed ticks and separate support credits are excluded.';root.append(note);
}
function partyAnalysis(actors){
  const combined={skills:Object.create(null),buffs:Object.create(null),procs:Object.create(null),bags:Object.create(null)};
  function add(table,key,entry,fields){
    const row=table[key]??={};
    for(const field of fields)row[field]=(row[field]||0)+(entry[field]||0);
  }
  for(const [actor,stats] of actors){
    for(const [key,entry] of Object.entries(stats.skills||{}))add(combined.skills,key,entry,['casts','direct','damage','hits','luckyBreakHits','luckyBreakGross']);
    // Two characters can have the same buff simultaneously. Keep each uptime on its own clock.
    for(const [key,entry] of Object.entries(stats.buffs||{}))combined.buffs[actor+' · '+key]=entry;
    const procs=Object.entries(stats.procs||{}),named=procs.filter(([key])=>key.includes('|'));
    for(const [key,entry] of named.length?named:procs){
      add(combined.procs,key.includes('|')?key:key+'|Unknown weapon',entry,['casts','damage']);
    }
    for(const [key,entry] of Object.entries(stats.bags||{}))add(combined.bags,key,entry,['ms','natural','overcharges','rolls']);
  }
  return combined;
}
function renderAnalysis(root,stats,actor,ms,actors=[[actor,stats]]){
  root.replaceChildren();if(!stats){root.textContent=actor?'No advanced measurements for this character.':'Select a character.';return}
  const f=n=>Number.isFinite(n)?meterNumber(n, 1):'—';
  const evidence=damageEvidence(stats),sum=Object.values(evidence).reduce((a,b)=>a+b,0);
  if(sum)metricTable(root,['Damage attribution','Damage','Share'],Object.entries(evidence).map(([kind,value])=>[
    {measured:'Measured · identified source',estimated:'Estimated · support credit',unresolved:'Unresolved effect'}[kind],f(value),f(100*value/sum)+'%']));
  renderActivationSamples(root,actors);
  const bags=Object.entries(stats.bags||{});
  if(bags.length)metricTable(root,['Bagged weapon','Observed min','Natural','Overcharges','Activations/min','Eligible natural rolls','Natural success'],bags.map(([k,b])=>[
    readableItem(k),f(b.ms/60000),b.natural,b.overcharges,b.ms?f((b.natural+b.overcharges)*60000/b.ms):'—',b.rolls,b.rolls?f(100*b.natural/b.rolls)+'%':'—']));
  const skills=Object.entries(stats.skills).filter(([,s])=>s.damage||s.casts||s.direct).sort((a,b)=>b[1].damage-a[1].damage);
  if(skills.length)metricTable(root,['Damage source','Damage','Hits','Casts','Direct targets / cast','Damage / cast'],skills.map(([k,s])=>[k,f(s.damage||0),Number.isFinite(s.hits)?f(s.hits):'—',s.casts||0,s.casts&&s.direct?f(s.direct/s.casts):'—',s.casts&&s.damage?f(s.damage/s.casts):'—']));
  const lucky=Object.entries(stats.skills).filter(([,s])=>s.luckyBreakHits||s.luckyBreakGross);
  if(lucky.length)metricTable(root,['During Lucky break · source','Hits','Gross damage incl. base'],lucky.map(([k,s])=>[k,s.luckyBreakHits||0,f(s.luckyBreakGross||0)]));
  const buffs=Object.entries(stats.buffs);if(buffs.length)metricTable(root,['Observed buff','Est. active seconds','Uptime','Damage while active'],buffs.map(([k,b])=>[k,f(b.ms/1000),ms?f(100*b.ms/ms)+'%':'—',f(b.damage)]));
  const named=Object.entries(stats.procs).filter(([key])=>key.includes('|'));const procs=named.length?named:Object.entries(stats.procs);if(procs.length)metricTable(root,['Weapon trigger','Activations','Directly attributed damage'],procs.map(([k,p])=>[(k.startsWith('forced')?'Forced / overcharge':'Natural roll')+(k.includes('|')?' · '+readableItem(k.split('|')[1]):''),p.casts,f(p.damage)]));
  if(!root.childElementCount)root.textContent='No advanced measurements recorded for this selection.';
}

// Return destinations and timer state may survive travel. Classify the occupied map.
function roomSentryMs(sentryRoom,ms){
  if(ms===0)return 0;
  if(!Number.isFinite(ms)||ms<0||typeof sentryRoom!=='boolean')return null;
  return sentryRoom?ms:0;
}
function recordedSentryMs(row){
  if(row.duration===0)return 0;
  if(row.source!=='Capture')return null;
  const sentryRoom=typeof row.sentryRoom==='boolean'?row.sentryRoom:catalogSentryRoom(row.room);
  return roomSentryMs(sentryRoom,row.duration);
}
// Older named snapshots have only a last room and an unverified aggregate.
function snapshotSentryMs(snapshot){
  return snapshot.sentryTiming==='physical-map'?snapshot.sentryMs:null;
}
function totalSentryMs(segments){
  let total=0;
  for(const segment of segments){
    if(!Number.isFinite(segment.sentryMs))return null;
    total+=segment.sentryMs;
  }
  return total;
}
function sentryPercent(sentryMs,elapsedMs){
  return Number.isFinite(sentryMs)&&sentryMs>=0&&Number.isFinite(elapsedMs)&&elapsedMs>0
    ?100*Math.min(sentryMs/elapsedMs,1):null;
}
function formatSentryPercent(value){
  if(!Number.isFinite(value))return '—';
  if(value>0&&value<0.05)return '<0.1%';
  if(value<100&&value>=99.95)return '>99.9%';
  return Number(value.toFixed(1))+'%';
}

function renderBuffs(root,actors,ms){
  const previous=root.querySelector('select')?.value;
  let page=Number(root.dataset.page)||0;
  root.replaceChildren();
  const casts=[],groups=new Map();
  let trimmed=false;
  for(const [caster,stats] of actors){
    for(const [skill,total] of Object.entries(stats.earlierBuffs||{})){
      const key=JSON.stringify([caster,skill]);
      groups.set(key,{key,caster,skill,...total});
      trimmed=true;
    }
    for(const [key,result] of Object.entries(stats.buffCasts||{})){
      if(!key.startsWith('skill:'))continue;
      let identity;try{identity=JSON.parse(key.slice(6))}catch{continue}
      if(!Array.isArray(identity)||typeof identity[0]!=='string'||!Number.isFinite(identity[1]))continue;
      const [skill,time]=identity;
      casts.push({caster,skill,time,...result});
    }
  }
  if(!casts.length){root.textContent='No buff casts recorded for this hunt. Cast details are available from captures made with buff tracking enabled.';return}
  for(const cast of casts){
    const key=JSON.stringify([cast.caster,cast.skill]);
    if(!groups.has(key))groups.set(key,{key,caster:cast.caster,skill:cast.skill,damage:0,casts:0,healing:0});
    const group=groups.get(key);group.healing+=cast.healing||0;group.damage+=cast.damage;group.casts+=cast.casts;
  }
  const format=n=>Number.isFinite(n)?meterNumber(Math.round(n)):'—';
  const rows=[...groups.values()].sort((a,b)=>b.damage-a.damage||a.caster.localeCompare(b.caster));
  const measured=skill=>['Retribution','Scourge','Awe','Requiem','Ju Jak Curse','Vex','Wind Master','Hyun Moo Spite','Valor','Inspire',"Hyun Moo's Revival"].includes(skill);
  metricTable(root,['Caster','Buff','Casts','Cast impact damage','Cast impact DPS','Damage per cast','Healing'],rows.map(r=>[
    r.caster,r.skill,r.casts,measured(r.skill)?format(r.damage):'Unmeasured',measured(r.skill)&&ms?format(r.damage*1000/ms):'—',measured(r.skill)&&r.casts?format(r.damage/r.casts):'—',r.healing?format(r.healing):'—']));
  const label=document.createElement('label'),select=document.createElement('select'),detail=document.createElement('div');
  label.textContent=trimmed?'Latest 128 casts per skill · totals include earlier casts ':'Individual casts ';for(const row of rows)select.add(new Option(row.caster+' · '+row.skill,row.key));
  if(groups.has(previous))select.value=previous;
  label.append(select);root.append(label,detail);
  function show(){
    const list=casts.filter(c=>JSON.stringify([c.caster,c.skill])===select.value);
    const orderKey=(root.closest('[id]')?.id||'buffs')+'-casts';
    sortedBy(orderKey,list,[c=>c.time,c=>measured(c.skill)?c.damage:null,c=>c.healing||null],(a,b)=>b.time-a.time);
    detail.replaceChildren();
    page=Math.min(page,Math.floor((list.length-1)/50));root.dataset.page=page;
    if(list.length>50){
      for(const [text,step] of [['Previous page',-1],['Next page',1]]){
        const button=document.createElement('button');button.textContent=text;button.disabled=step<0?page===0:(page+1)*50>=list.length;
        button.onclick=()=>{page+=step;show()};detail.append(button);
      }
    }
    metricTable(detail,['Cast time','Added damage','Healing'],list.slice(page*50,(page+1)*50).map(c=>[new Date(c.time).toLocaleTimeString(),measured(c.skill)?format(c.damage):'Unmeasured',c.healing?format(c.healing):'—']),{key:orderKey,initial:{col:0,desc:true},descending:[0,1,2],refresh:()=>{page=0;show()}});
  }
  select.onchange=()=>{page=0;show()};show();
  const note=document.createElement('p');
  note.textContent='Retribution’s cast impact includes forced weapon hits credited to the wielder as Personal damage and spent charges credited to the caster as Support damage. Scourge uses the damage difference on traced hits after armor caps and overlapping effects. Inspire counts chorus hits. Cooldown resets, haste, healing and damage prevention have no damage estimate.';
  root.append(note);
}

// Each outgoing hit is divided once at capture. Old "contributed" totals also
// included direct procs, so reconstruct older splits from the recorded sources.
function supportDamageForRow(row,label=row.skill){
  if(Number.isFinite(row.supportDamage))return row.supportDamage;
  if(Number.isNaN(row.damage))return null;
  if(!row.damage)return 0;
  if(label==='Other sources'||label==='Other skills')return row.contributed===0?0:null;
  return /^(Weapon|Skill) support · /.test(label)?row.damage:0;
}
function addSupportDamage(previous,next){
  return previous===null||next===null?null:previous+next;
}
function archivedSupportDamage(run){
  if(Number.isFinite(run.supportDamage))return run.supportDamage;
  if(run.effectiveUnavailable)return null;
  if(run.damage===0)return 0;
  if(!run.stats?.skills)return null;
  let recorded=0,support=0;
  for(const [skill,row] of Object.entries(run.stats.skills)){
    recorded+=row.damage;
    support=addSupportDamage(support,supportDamageForRow(row,skill));
  }
  return Math.abs(recorded-run.damage)<=Math.max(1,run.damage)*1e-12?support:null;
}
const damageMetricHeaders=['Total DPS','Personal DPS','Support DPS','Total damage','Personal damage','Support damage'];
function damageMetrics(total,support,ms){
  const personal=Number.isFinite(total)&&Number.isFinite(support)?total-support:null;
  const amounts=[total,personal,support];
  return [...amounts.map(n=>ms>0&&Number.isFinite(n)?n*1000/ms:null),...amounts];
}
function formattedDamageMetrics(total,support,ms,format){
  return damageMetrics(total,support,ms).map(n=>Number.isFinite(n)?format(n):'—');
}

function killXpPerHour(xp,ms){
  return Number.isFinite(xp)&&ms>0?xp*3600000/ms:null;
}
function charmFreeXp(segment){
  if(segment.xp===0)return 0;
  const {xp,charmXp}=segment;
  return Number.isFinite(xp)&&Number.isFinite(charmXp)&&charmXp>=0&&charmXp<=xp?xp-charmXp:null;
}
function cappedHuntXp(row){
  return row.xpCapped===true||row.endXpBar?.remaining===0;
}
// XP and time belong to a single segment even when the marker is on a different actor row.
function noteXpCap(segment,row){
  segment.xpCapped ||= cappedHuntXp(row);
  segment.xpCap ??= row.xpCap;
}

function xpRankingSegments(segments){
  const captured=[...segments];
  if(!captured.some(s=>s.xpCapped||s.xpCap))return captured;
  const offsetKnown=captured.every(s=>Number.isFinite(s.offsetMs));
  const position=s=>offsetKnown?s.offsetMs:s.date??0;
  const ordered=captured.sort((a,b)=>position(a)-position(b)||(a.offsetMs??0)-(b.offsetMs??0)||(a.date??0)-(b.date??0));
  const exact=ordered.findIndex(s=>Number.isFinite(s.xpCap?.ms)&&s.xpCap.ms>=0&&s.xpCap.ms<=s.duration);
  if(exact>=0){
    const segment=ordered[exact],{ms:duration,xp,charmXp,mana,startedFull}=segment.xpCap;
    return startedFull?[]:[...ordered.slice(0,exact),{...segment,duration,xp,charmXp,mana}];
  }
  // Legacy checkpoints record the first full-bar segment. Keep its aggregate
  // if it has kill XP. With no XP in that segment, use the last segment with XP.
  const flagged=ordered.findIndex(s=>s.xpCapped);
  if(flagged<0)return [];
  const last=ordered.slice(0,flagged+1).findLastIndex(s=>s.xp>0);
  return ordered.slice(0,last+1);
}

function huntRankingXp(segments){
  const sample=xpRankingSegments(segments);
  const ms=sample.reduce((sum,s)=>sum+(s.duration||0),0);
  let area=0,covered=0,low=Infinity,high=-Infinity;
  for(const {mana,duration} of sample){
    const cap=mana?.capMean??(mana?.capMin===mana?.capMax?mana?.capMax:null);
    if(!Number.isFinite(cap)||!(cap>0)||!(mana.ms>0)||!(duration>0))continue;
    const measured=Math.min(duration,mana.ms);
    area+=cap*measured;covered+=measured;
    low=Math.min(low,mana.capMin??cap);high=Math.max(high,mana.capMax??cap);
  }
  return {ms,xp:huntExperience(sample),rankXp:huntExperience(sample,true),
    cap:ms>0&&covered>=ms*.95?area/covered:null,low,high};
}

function huntExperience(segments,withoutCharms=false){
  let sum=0,count=0;
  for(const s of segments){
    const value=withoutCharms?charmFreeXp(s):s.xp;
    if(!Number.isFinite(value))return null;
    sum+=value;count++;
  }
  return count?sum:null;
}

// Runs in the game scene. Map IDs repeat, including across distinct attempts at the same floor.
function makePalaceReader(){
  const ids=new WeakMap();
  let serial=0;
  return (scene,target,snapshot)=>{
    const tower=scene?._towerSys;
    if(!tower||tower._destroyed||!Number.isInteger(tower.floor)||tower.floor<1)return '';
    if(!ids.has(tower))ids.set(tower,++serial);
    const frame={id:ids.get(tower),floor:tower.floor,phase:tower.phase,mode:tower.mode,
      at:Date.now(),deadline:tower.deadlineWall||0};
    if(snapshot){
      const bosses=(tower.mobs||[]).filter(m=>m.type?.isBoss);
      frame.kind=tower.plan?.kind;
      const mobs=tower.mobs||[];
      frame.floorHp=mobs.length?mobs.reduce((n,m)=>n+(m.alive?Math.max(0,m.currentHp):0),0):null;
      frame.names=[...new Set(bosses.map(m=>m.type.label).filter(Boolean))];
      frame.hp=bosses.length?bosses.reduce((n,m)=>n+(m.alive?Math.max(0,m.currentHp):0),0):null;
    }else{
      frame.boss=target&&tower.mobs?.includes(target)?!!target.type?.isBoss:null;
    }
    return JSON.stringify(frame);
  };
}

const palaceAttempts=new Map();
let palaceActive=null,palaceLatest=null,palaceVisible=true;

function endPalaceAttempt(){
  if(palaceActive)palaceActive.closed=true;
  palaceActive=null;
}

function palaceAttempt(frame){
  const key=[typeof huntId==='undefined'?'':huntId,generation,frame.id,frame.floor].join('-');
  let floor=palaceAttempts.get(key);
  if(!floor){
    endPalaceAttempt();
    floor={key,number:frame.floor,members:new Map(),bossStart:null,last:frame.at,unknown:0,sequence:0};
    palaceAttempts.set(key,floor);
    // Saved attempts live on the hunt rows. Keep only a bounded live picker.
    if(palaceAttempts.size>100){
      const oldest=palaceAttempts.values().next().value;
      oldest.option?.remove();
      palaceAttempts.delete(oldest.key);
    }
    palaceLatest=palaceActive=floor;
    palaceVisible=true;
  }
  if(frame.at>=floor.last){
    const fighting=['trash','boss','hold'].includes(frame.phase);
    const finished=['clear','failed'].includes(frame.phase);
    if(fighting)floor.start??=frame.at;
    if(floor.start!=null&&!floor.result&&(fighting||finished)){
      floor.end=frame.at;
      if(floor.phase==='boss')floor.bossEnd=frame.at;
      if(finished)floor.result=frame.phase;
      if(typeof segmentFloors!=='undefined'){
        segmentFloors.set(key,floor);
        if(finished){
          revision++;
          queueMicrotask(flushJournal);
        }
      }
    }
    floor.phase=frame.phase;
    floor.mode=frame.mode;
    floor.last=frame.at;
    floor.deadline=frame.deadline;
    if(frame.kind)floor.kind=frame.kind;
    if(Number.isFinite(frame.floorHp))floor.floorHp=frame.floorHp;
    if(frame.phase==='boss'){
      floor.bossStart??=frame.at;
      floor.bossEnd=frame.at;
    }
    if(frame.names?.length){
      floor.names=frame.names;floor.hp=frame.hp;
      const left=(frame.deadline-frame.at)/1000;
      if(frame.phase==='boss'&&left>0&&floor.hp>0){
        floor.lastRequired=floor.hp/left;
        floor.lastSeconds=left;
      }
    }
  }
  floor.sequence++;
  return floor;
}

function palaceMember(floor,name){
  if(!floor.members.has(name))floor.members.set(name,{name,damage:0,boss:0,phaseDamage:0,unverified:0});
  return floor.members.get(name);
}

// Cumulative per attempt. A loadout change can split one attempt across rows.
// Copy scalars only so checkpoints never retain picker options or live maps.
function palaceCheckpoint(floor){
  return {key:floor.key,number:floor.number,start:floor.start,end:floor.end,sequence:floor.sequence,
    result:floor.result,mode:floor.mode,kind:floor.kind,names:floor.names?.slice(),
    bossMs:floor.bossStart==null?null:floor.bossEnd-floor.bossStart,
    members:Array.from(floor.members.values(),({bossSkills,...member})=>bossSkills
      ? {...member,bossSkills:Array.from(bossSkills.values(),entry=>({...entry}))}
      : member)};
}

function observePalaceRoom(info,roster){
  if(!info)return;
  if(info.cave!=='tiger_palace'){endPalaceAttempt();palaceVisible=!info.cave;return}
  if(!info.palace)return;
  const floor=palaceAttempt(JSON.parse(info.palace));
  for(const member of roster)if(member.name)palaceMember(floor,member.name);
}

function recordPalaceHit(frame,rows,verified){
  if(!['trash','boss','hold'].includes(frame.phase))return;
  const floor=palaceAttempt(frame);
  if(floor.result)return;
  for(const row of rows){
    const member=palaceMember(floor,row.actor);
    const known=verified&&typeof frame.boss==='boolean'&&Number.isFinite(row.effectiveAmount);
    member.damage+=row.amount;
    if(frame.phase==='boss'){
      member.phaseDamage+=row.amount;
      if(!known)member.unverified+=row.amount;
    }
    if(!known)floor.unknown+=row.amount;
    else if(frame.boss&&row.effectiveAmount>0){
      // Use the same HP-capped, support-split credit for totals and the breakdown.
      const damage=row.effectiveAmount;
      member.boss+=damage;
      const skills=member.bossSkills??=new Map();
      const skill=row.skill||'Unidentified';
      let entry=skills.get(skill);
      if(!entry){
        entry={skill,damage:0,events:0,peak:0};
        skills.set(skill,entry);
      }
      entry.damage+=damage;
      entry.events++;
      entry.peak=Math.max(entry.peak,damage);
    }
  }
}

function drawPalace(){
  const panel=$('palacePanel');
  panel.hidden=!palaceLatest||!palaceVisible;
  if(panel.hidden)return;
  const select=$('palaceFloor');
  for(const floor of palaceAttempts.values()){
    if(!floor.option){
      floor.option=new Option('Floor '+floor.number+' · '+new Date(floor.last).toLocaleTimeString(),floor.key);
      select.add(floor.option,1);
    }
  }
  select.onchange=drawPalace;
  const floor=palaceAttempts.get(select.value)||palaceLatest;
  const current=floor===palaceActive&&!floor.closed;
  const now=current?Math.min(Date.now(),floor.last+2500):floor.last;
  const end=current&&floor.phase==='boss'?now:floor.bossEnd;
  const seconds=floor.bossStart!==null?(end-floor.bossStart)/1000:0;
  const members=[...floor.members.values()].sort((a,b)=>b.boss-a.boss||b.damage-a.damage);
  const bossDamage=members.reduce((n,m)=>n+m.boss,0);
  const number=n=>Number.isFinite(n)?meterNumber(n,0):'—';
  const left=(floor.deadline-now)/1000;
  const pace=seconds>0?bossDamage/seconds:null;
  const needed=current&&floor.phase==='boss'&&left>0&&floor.hp>0?floor.hp/left:null;
  $('palaceStatus').textContent='Floor '+floor.number+' · '+[floor.mode,floor.kind==='trash'?'regular floor':floor.kind,floor.phase==='trash'?'clearing mobs':floor.phase].filter(Boolean).join(' · ')+
    (floor.names?.length?' · '+floor.names.join(', '):'')+(current?'':' · capture ended');
  const parts=[];
  if(floor.bossStart!==null)parts.push('Observed boss DPS '+number(pace));
  if(floor.phase==='trash'&&floor.floorHp>0&&left>0&&current){
    parts.push(number(floor.floorHp)+' mob HP at last reading',Math.ceil(left)+'s left',
      number(floor.floorHp/left)+(floor.kind==='trash'?' DPS needed to clear':' DPS to clear mobs by timeout'));
    if(floor.kind&&floor.kind!=='trash')parts.push('The boss shares this clock');
  }
  if(floor.hp!=null)parts.push(number(floor.hp)+' boss HP at last reading');
  if(needed!==null){
    parts.push(Math.ceil(left)+'s left',number(needed)+' DPS needed');
    if(pace!==null)parts.push(pace>=needed?'On pace':number(needed-pace)+' DPS short');
  }
  if(needed===null&&floor.lastRequired&&floor.phase!=='clear')
    parts.push(number(floor.lastRequired)+' DPS needed at last boss reading ('+Math.ceil(floor.lastSeconds)+'s left)');
  if(floor.unknown)parts.push(number(floor.unknown)+' floor damage with unverified target');
  $('palacePace').textContent=parts.join(' · ');
  const body=$('palaceMembers');
  body.replaceChildren(...members.map(m=>{
    const tr=document.createElement('tr');
    for(const value of [m.name,number(m.damage),number(m.boss),number(seconds>0?m.boss/seconds:null)]){
      const td=document.createElement('td');td.textContent=value;tr.append(td);
    }
    return tr;
  }));
}

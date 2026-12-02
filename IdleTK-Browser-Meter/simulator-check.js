// Saved forecasts contain setup and assumptions only. Completed-hunt damage never trains its own check.
const simForecastKey='simulator-forecasts-v1';
const simReviewVersion=1;
function simRosterKey(members){
  return JSON.stringify(members.map(m=>JSON.stringify([m.role,m.weapon,...m.kit])).sort());
}
async function saveSimForecast(settings,size,cave,members){
  const entry={at:Date.now(),version:simReviewVersion,size,cave,settings:{...settings},roster:simRosterKey(members)};
  await transact('reviews','readwrite',store=>{
    const req=store.get(simForecastKey);
    req.onsuccess=()=>store.put({id:simForecastKey,items:[entry,...(req.result?.items||[])].slice(0,32)});
  });
}
function simObservedParts(row,weapon,kit,priced,effective){
  const skills=row.stats?.skills;
  if(!skills||!Number.isFinite(archivedSupportDamage(row)))return null;
  const out={skill:0,swing:0,weapon:0};
  let recorded=0;
  for(const [label,s] of Object.entries(skills)){
    if(!Number.isFinite(s.damage)||s.damage<0)return null;
    recorded+=s.damage;
    let part;
    if(label==='Basic swing'||label==='Swing / on-hit')part='swing';
    else if(simDirectMoves.has(label)&&(kit.includes(label)||(label==='Ambush'&&String(row.role).toLowerCase()==='rogue')))part='skill';
    else if(priced){const bucket=tierWeaponBucket(label);if(bucket?.id===weapon&&!bucket.support)part='weapon'}
    if(part)out[part]+=effective?(effectiveValue(s)??NaN):s.damage;
  }
  if(Math.abs(recorded-row.damage)>Math.max(1,row.damage)*1e-10)return null;
  return Object.values(out).every(Number.isFinite)?out:null;
}
function checkSimHunt(rows,forecasts,effective=false){
  const only=rows.filter(r=>r.source==='Capture');
  const result={version:simReviewVersion,groups:[],skipped:0,effective};
  if(!only.some(r=>r.huntComplete)||only.some(isPalaceRun))return result;
  const started=only.reduce((min,r)=>Math.min(min,r.started||Infinity),Infinity),segments=new Map(),groups=new Map();
  for(const row of only){
    if(!(archiveDamageMs(row)>0))continue;
    const id=row.segment||row.id.slice(0,-(row.actor.length+1));
    if(!segments.has(id))segments.set(id,[]);
    segments.get(id).push(row);
  }
  for(const segment of segments.values()){
    const leader=segment.find(r=>r.role==='Player'||r.actor.toLowerCase()==='sonia');
    const members=segment.filter(r=>Object.hasOwn(buildSlots,String(r.role).toLowerCase())).map(row=>{
      const role=row.role.toLowerCase(),weapon=identifiedPartyWeapon(row.weapon)?tierFamily(row.weapon):null;
      return {row,role,weapon,kit:orderedHuntKit(role,row.kit)};
    });
    const cap=leader&&stableMana(leader),size=leader?.size,cave=leader&&exactRoomCave(leader.room,leader.cave);
    const complete=members.length===size-1&&members.every(m=>m.kit&&m.weapon);
    const roster=complete?simRosterKey(members):null;
    const forecast=roster&&Number.isFinite(started)&&forecasts.find(f=>f.version===simReviewVersion&&f.at<started&&f.size===size&&f.roster===roster&&(!f.cave||f.cave===cave)&&f.settings.mana===cap&&(!leader.maxVita||f.settings.vita===leader.maxVita));
    for(const {row,role,weapon,kit} of members){
      if(!size||!cave||!kit||!weapon||row.lfg!==6||!(cap>0)||!(row.duration>0)){result.skipped++;continue}
      const priced=Object.hasOwn(huntWeaponModels,weapon),obs=simObservedParts(row,weapon,kit,priced,effective);
      if(!obs){result.skipped++;continue}
      const key=JSON.stringify([row.actor,role,weapon,kit,row.room,size,cap,leader.maxVita||null,forecast?.at||0]);
      if(!groups.has(key))groups.set(key,{actor:row.actor,role,weapon,kit,room:roomLabel(row.room,row.cave,row.roomName),size,cap,vita:leader.maxVita,forecast,priced,ms:0,natural:0,forced:0,procMs:0,obs:{skill:0,swing:0,weapon:0}});
      const g=groups.get(key);g.ms+=row.duration;
      const p=row.stats?.procs,normal=p?.['natural|'+weapon],forced=p?.['forced|'+weapon];
      if(normal||forced){g.procMs+=row.duration;g.natural+=normal?.casts||0;g.forced+=forced?.casts||0;}
      for(const k of Object.keys(obs))g.obs[k]+=obs[k];
    }
  }
  for(const g of groups.values()){
    const settings=g.forecast?.settings||{...huntSimDefaults,mana:g.cap,vita:g.vita||huntSimDefaults.vita,seconds:Math.max(1,Math.min(3600,g.ms/1000))};
    const model=huntSimCatalog(settings,g.size,[g.weapon]).find(r=>r.role===g.role&&r.kit.every((v,i)=>v===g.kit[i]));
    const components=[['Skills',model.skill,g.obs.skill],['Swings',model.swing,g.obs.swing]];
    if(g.priced)components.push(['Weapon hits',model.natural+model.forced,g.obs.weapon]);
    const parts=components.map(([label,expected,damage])=>({label,expected,actual:damage*1000/g.ms}));
    const expected=parts.reduce((n,p)=>n+p.expected,0),actual=parts.reduce((n,p)=>n+p.actual,0);
    const delta=actual-expected,largest=parts.reduce((a,b)=>Math.abs(a.actual-a.expected)>=Math.abs(b.actual-b.expected)?a:b);
    let explanation=largest.label==='Swings'?'Check swing uptime and the assumed base swing DPS.':largest.label==='Skills'?'Check cast frequency, skill targets and the skill damage multiplier.':'Check target count and credited damage per activation.';
    if(largest.label==='Weapon hits'&&g.priced&&g.procMs===g.ms){
      const counts=huntProcCounts(weaponData[g.weapon],1/settings.swings,settings.forceSec,settings.seconds);
      const measured=n=>(n*60000/g.ms).toFixed(1),predicted=n=>(n*60/settings.seconds).toFixed(1);
      explanation='Activations/min, recorded vs projected: natural '+measured(g.natural)+' vs '+predicted(counts.natural)+', forced '+measured(g.forced)+' vs '+predicted(counts.forced)+'. '+explanation;
    }
    result.groups.push({explanation,actor:g.actor,room:g.room,weapon:g.weapon,kit:g.kit,ms:g.ms,priced:g.priced,actual,expected,delta,
      basis:g.forecast?'Saved forecast':'Default scenario',verdict:g.ms<60000?'Short sample':expected<=0?'No positive baseline':Math.abs(delta)<=expected*.10?'Within 10%':delta>0?'Above model':'Below model',
      largest:largest.label,partDelta:largest.actual-largest.expected,parts});
  }
  return result;
}
async function reviewSimHunt(id,effective=hideOverkill){
  const rows=[];
  const [saved]=await Promise.all([tierRecord(simForecastKey),visitRunIndex('hunt',IDBKeyRange.only(id),r=>rows.push(r),false)]);
  return checkSimHunt(rows,saved?.items||[],effective);
}
function renderSimCheck(root,check){
  const section=document.createElement('section'),title=document.createElement('h3'),note=document.createElement('p');
  title.textContent='Simulator accuracy';section.append(title,note);root.append(section);
  if(!check.groups.length){
    note.textContent='Insufficient coverage for a comparison. The check needs a known cave, rank-six recruit kit and weapon, stable leader mana, and a reconciled skill ledger.'+
      (check.effective?' HP-capped checks also need target HP for the modeled hits.':'');
    return;
  }
  const f=n=>Math.round(n).toLocaleString(),sign=n=>(n>0?'+':'')+f(n);
  const matched=check.groups.filter(g=>g.verdict==='Within 10%').length;
  note.textContent=matched+' of '+check.groups.length+' loadout comparisons were within 10% of projected direct DPS. '+(check.skipped?check.skipped+' recruit segments lacked comparable data. ':'')+'Short samples are under one minute.'+
    (check.effective?' Recorded DPS is capped at remaining target HP. The model projects full hits, so overkill can account for part of the difference.':'');
  const gap=check.groups.filter(g=>g.verdict==='Above model'||g.verdict==='Below model').sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))[0];
  if(gap){const finding=document.createElement('p');finding.textContent=gap.actor+' in '+gap.room+' had the largest difference ('+sign(gap.delta)+' DPS). '+gap.largest+' accounted for '+sign(gap.partDelta)+' DPS. '+gap.explanation;section.append(finding)}
  const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Predicted and recorded DPS by loadout';details.append(summary);section.append(details);
  const table=document.createElement('div');table.className='tablewrap';details.append(table);
  metricTable(table,['Recruit and loadout','Room','Scenario','Projected DPS','Recorded DPS','Difference','Result','Largest component difference'],check.groups.map(g=>[
    g.actor+' · '+readableItem(g.weapon)+' · '+g.kit.join(' / '),g.room,g.basis,f(g.expected),f(g.actual),sign(g.delta),g.verdict,
    g.largest+' '+sign(g.partDelta)+' DPS. '+g.explanation+(g.priced?'':' Weapon effect unpriced.')]));
  const method=document.createElement('p');method.textContent='Each row compares the same direct skills, swings and priced weapon hits. A saved forecast must precede the hunt and match the lineup, format and pools. Other rows use model defaults with the recorded loadout, duration (up to one hour) and measured pools where available. Differences in swing uptime, cast cadence, defenses and proc targets can explain a gap. Support, healing and unpriced effects stay outside the comparison.';details.append(method);
}

const simPartySizes=[4,9,10];

function simPartySegment(rows){
  const first=rows[0],size=first.size;
  const player=rows.find(r=>r.role==='Player')||rows.find(r=>r.actor.toLowerCase()==='sonia');
  if(!player||!simPartySizes.includes(size)||!first.room||!(first.duration>0))return null;
  const recruits=(first.lineup||'').split(' / ').filter(Boolean).sort();
  if(recruits.length!==size-1||new Set([player.actor,...recruits]).size!==size)return null;
  const byName=new Map(rows.map(row=>[row.actor,row]));
  const members=[player,...recruits.map(name=>byName.get(name))];
  if(members.some(r=>!r||r.duration!==first.duration||r.lineup!==first.lineup||r.size!==size||
      !Number.isFinite(r.damage)||r.damage<0||!identifiedPartyWeapon(r.weapon)))return null;
  if(new Set(members.slice(1).map(row=>tierFamily(row.weapon))).size!==recruits.length)return null;
  const partyDamage=rows.reduce((total,row)=>total+row.damage,0);
  return Number.isFinite(partyDamage)?{members,cap:stableMana(player),lfg:player.lfg,ms:first.duration,size,partyDamage}:null;
}

// Reduce one archived hunt at a time. Every segment contributes elapsed time once.
function huntSimRecord(rows) {
  if(!rows.some(r=>r.huntComplete===true)||rows.some(isPalaceRun))return null;
  const summary=newHuntSummary(rows[0].hunt),segments=new Map(),sizes=new Set(),caves=new Set();
  for(const r of rows){
    addHuntRow(summary,r);
    if(!(archiveDamageMs(r)>0))continue;
    sizes.add(r.size);caves.add(exactRoomCave(r.room,r.cave));
    const key=r.segment||r.id.slice(0,-(r.actor.length+1));
    if(!segments.has(key))segments.set(key,[]);
    segments.get(key).push(r);
  }
  const h=summarizeHunt(summary),size=[...sizes][0],cave=[...caves][0];
  if(h.damageMs<60000||sizes.size!==1||!simPartySizes.includes(size)||caves.size!==1||!cave)return null;
  const configs=new Map();
  for(const group of segments.values()){
    const part=simPartySegment(group);
    if(!part||part.lfg!==6)continue;
    const key=JSON.stringify(part.members.map(r=>[r.actor,r.role,r.weapon,r.kit]));
    let config=configs.get(key);
    if(!config){config={ms:0,parts:[]};configs.set(key,config)}
    config.ms+=part.ms;config.parts.push(part);
  }
  const setups=[...configs.values()].filter(c=>c.ms>=60000).sort((a,b)=>b.ms-a.ms);
  const record={id:h.id,date:h.date,size,cave,ms:h.ms,sentryPct:h.sentryPct,dps:h.dps,loadouts:setups.map(config=>simLoadout(config))};
  return record;
}
function simLoadout(best) {
  const first=best.parts[0].members;
  const members=first.slice(1).map(r=>({actor:r.actor,role:r.role,weapon:tierFamily(r.weapon),item:r.weapon,
    kit:orderedHuntKit(r.role,r.kit),damage:0,support:0,supportMs:0}));
  const conditions={},density={ordinary:[],forced:[]};
  let manaArea=0,manaTime=0,vitaArea=0,vitaTime=0,swingHits=0,swingDamage=0,swingMs=0;
  let areaHits=0,areaCasts=0,volcanicHits=0,volcanicCasts=0,castSeconds=0,skillTime=0;
  let creditedSpell=0,rawSpell=0,creditedWeapon=0,rawWeapon=0,forceTime=0,forceCount=0;
  for(const {ms,cap,members:group} of best.parts){
    if(cap>0){manaArea+=cap*ms;manaTime+=ms}
    if(group[0].maxVita>0){vitaArea+=group[0].maxVita*ms;vitaTime+=ms}
    group.slice(1).forEach((r,i)=>{
      const m=members[i];m.damage+=r.damage;
      const credit=weaponCredit(r,m.weapon);
      if(credit){m.support+=credit.support;m.supportMs+=ms}
      const swings=['Basic swing','Swing / on-hit'].map(label=>r.stats?.skills?.[label]).filter(Boolean);
      if(swings.length)swingMs+=ms;
      for(const swing of swings){swingHits+=swing.hits||0;swingDamage+=swing.damage||0}
      if(cap>0&&m.kit){
        const active=r.stats?.buffs?.Ascent?.ms;
        const ascent=m.kit.includes('Ju Jak Ascent')?1+.65*(Number.isFinite(active)?Math.min(ms,active)/ms:7/24):1;
        for(const [move,rest] of [['Inferno',15],['Hellfire',10],['Hailstorm',12],['Volcanic Blast',10]]){
          if(!m.kit.includes(move))continue;
          const observed=r.stats?.skills?.[move];
          skillTime+=ms;castSeconds+=(observed?.casts||0)*rest;
          if(move==='Inferno'){areaHits+=observed?.hits||0;areaCasts+=observed?.casts||0}
          if(move==='Volcanic Blast'){volcanicHits+=observed?.hits||0;volcanicCasts+=observed?.casts||0}
        }
        for(const [move,coef] of [['Inferno',.255],['Hailstorm',.465],['Volcanic Blast',.285],['Hellfire',.3]]){
          const hit=r.stats?.skills?.[move];if(!hit?.hits)continue;
          creditedSpell+=hit.damage;rawSpell+=hit.hits*cap*coef*ascent;
        }
      }
      if(!Object.hasOwn(huntWeaponModels,m.weapon))return;
      const procs=r.stats?.procs;
      if(procs){
        forceTime+=ms;forceCount+=procs['forced|'+m.weapon]?.casts||0;
        const natural=procs['natural|'+m.weapon];
        if(m.weapon==='white_moon_axe'&&cap>0&&natural?.casts){
          creditedWeapon+=natural.damage;rawWeapon+=cap*2.5*natural.casts;
        }
      }
      for(const [type,key] of [['ordinary','Natural'],['forced','Retribution']]){
        if(type==='ordinary'&&huntWeaponModels[m.weapon][2]!==Infinity)continue;
        const sample=r.stats?.activations?.[key+'|'+m.weapon];
        if(!sample?.points?.length)continue;
        const weight=(sample.linked||sample.points.length)/sample.points.length;
        for(const [targets] of sample.points)if(Number.isFinite(targets))density[type].push([targets,weight]);
      }
    });
  }
  const round=(n,digits=2)=>Number(n.toFixed(digits));
  if(manaTime>=best.ms*.95)conditions.mana=Math.round(manaArea/manaTime);
  if(vitaTime>=best.ms*.95)conditions.vita=Math.round(vitaArea/vitaTime);
  if(swingMs&&swingHits){conditions.swings=round(swingHits*1000/swingMs);conditions.swingDps=Math.round(swingDamage*1000/swingMs)}
  if(forceCount>0)conditions.forceSec=round(forceTime/1000/forceCount);
  if(areaCasts>=10)conditions.nearby=Math.max(1,round((areaHits/areaCasts-.65)/.35));
  if(volcanicCasts>=10)conditions.cardinal=Math.max(1,Math.min(5,round(volcanicHits/volcanicCasts)));
  if(castSeconds>0&&skillTime)conditions.castRate=round(castSeconds*1000/skillTime);
  if(rawSpell>0)conditions.skillScale=round(creditedSpell/rawSpell,3);
  if(rawWeapon>0)conditions.weaponScale=round(creditedWeapon/rawWeapon,3);
  for(const [key,input] of [['ordinary','targets'],['forced','forcedTargets']]){
    const points=density[key],count=points.reduce((v,p)=>v+p[1],0);
    if(count)conditions[input]=round(points.reduce((v,[n,w])=>v+n*w,0)/count);
  }
  // Linked forced and ordinary samples can see different numbers of enemies.
  for(const m of members){
    m.dps=m.damage*1000/best.ms;
    m.weaponSupport=m.supportMs>=best.ms*.95?m.support*1000/best.ms:null;
  }
  return {leader:first[0].actor,item:first[0].weapon,ms:best.ms,dps:best.parts.reduce((sum,p)=>sum+p.partyDamage,0)*1000/best.ms,members,conditions};
}
const simWeaponEvidence=new Map();
function simEvidenceKey(role,weapon,kit,cap,size,cave){return JSON.stringify([role,weapon,kit,cap,size,cave])}
function collectSimEvidence(rows,evidence){
  if(!rows.some(r=>r.huntComplete)||rows.some(isPalaceRun))return;
  const groups=new Map();
  for(const r of rows){
    if(!identifiedPartyWeapon(r.weapon))continue;
    const weapon=tierFamily(r.weapon),role=String(r.role).toLowerCase(),kit=orderedHuntKit(role,r.kit),cap=stableMana(r);
    if(!kit||r.lfg!==6||!(cap>0)||!(archiveDamageMs(r)>0))continue;
    const credit=weaponCredit(r,weapon);if(!credit)continue;
    const cave=exactRoomCave(r.room,r.cave);
    for(const scope of new Set(['',...(cave?[cave]:[])])){
      const key=simEvidenceKey(role,weapon,kit,cap,r.size,scope),g=groups.get(key)||{ms:0,direct:0,support:0};
      g.ms+=r.duration;g.direct+=credit.direct;g.support+=credit.support;groups.set(key,g);
    }
  }
  for(const [key,g] of groups){if(g.ms<60000)continue;
    const e=evidence.get(key)||{ms:0,direct:0,support:0,hunts:0};
    e.ms+=g.ms;e.direct+=g.direct;e.support+=g.support;e.hunts++;evidence.set(key,e);
  }
}
async function bestSimulationRecords(evidence=new Map(),weapons=new Set()){
  const records=new Map();let rows=[];
  function finish(){
    if(!rows.length)return;
    collectSimEvidence(rows,evidence);
    for(const r of rows)if(identifiedPartyWeapon(r.weapon))weapons.add(tierFamily(r.weapon));
    const record=huntSimRecord(rows);rows=[];
    if(!record||!Number.isFinite(record.dps))return;
    const key=JSON.stringify([record.size,record.cave]),best=records.get(key);
    if(!best||record.dps>best.dps||(record.dps===best.dps&&record.date>best.date))records.set(key,record);
  }
  await visitRunIndex('hunt',null,r=>{
    if(r.source!=='Capture')return;
    if(rows.length&&rows[0].hunt!==r.hunt)finish();
    rows.push(r);
  });
  finish();return [...records.values()].sort((a,b)=>b.dps-a.dps);
}

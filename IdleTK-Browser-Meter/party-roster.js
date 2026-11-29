// Nov 29 Dragon 6 projections at the archived 4,217,421 mana baseline and
// the four Dark Staff milestones. Only Sonia's own hand excludes a family.
function partyBagPicks(size,weapon){
  const scenarios=size===4?[
    ['4.22M',['bluestones_cutlass','destiny_spear','zibong_staff']],
    ['10M or 15M',['bluestones_cutlass','white_moon_axe','destiny_spear']],
    ['20M or 30M',['bluestones_cutlass','destiny_spear','winter_scepter']]
  ]:[
    ['4.22M',['bluestones_cutlass','winter_scepter','destiny_spear']],
    ['10M, 15M, 20M, 30M',['bluestones_cutlass','spectral_leaf','winter_scepter']]
  ];
  const held=tierFamily(weapon||'');
  return scenarios.map(([mana,ranked])=>{
    const [pick,backup]=ranked.filter(id=>id!==held);
    return {mana,pick,backup};
  });
}

// Roster sightings and measured performance have different evidence requirements.
function recruitClass(role){
  const name=String(role||'').toLowerCase();
  return Object.hasOwn(buildSlots,name)?name:'';
}

function collectRecruitHunt(rows){
  if(!rows.length || rows.some(isPalaceRun))return null;
  const sightings=new Map(), samples=new Map(), segments=new Map();
  let start=0,end=0,leader=null;
  for(const row of rows){
    start=Math.max(start,row.started||0);
    end=Math.max(end,row.date||row.started||0);
    if(!row.lineup)continue;
    const segment=row.segment || row.id?.slice(0,-(row.actor.length+1));
    if(!segment)continue;
    if(!segments.has(segment))segments.set(segment,[]);
    segments.get(segment).push(row);
  }
  function observe(person,actor,row,seen){
    person=person||{actor,seen:0,weapon:'',weaponSeen:0};
    person.seen=Math.max(person.seen,seen);
    const role=recruitClass(row?.role);
    if(role && seen>=(person.roleSeen||0)){
      person.role=role;
      person.roleSeen=seen;
    }
    if(identifiedPartyWeapon(row?.weapon) && seen>=person.weaponSeen){
      person.weapon=row.weapon;
      person.weaponSeen=seen;
    }
    return person;
  }
  function measure(sample,row,moves){
    sample.ms+=row.duration;
    sample.damage+=row.damage;
    if(!Number.isFinite(row.supportDamage))sample.support=null;
    else if(sample.support!==null)sample.support+=row.supportDamage;
    if(!moves)return;
    const kit=moves.join(' / ');
    const reading=sample.kits.get(kit)||{role:recruitClass(row.role),ms:0,damage:0};
    reading.ms+=row.duration;
    reading.damage+=row.damage;
    sample.kits.set(kit,reading);
  }
  for(const members of segments.values()){
    const first=members[0], byName=new Map(members.map(r=>[r.actor,r]));
    const seen=Math.max(...members.map(r=>r.date||r.started||0));
    const poet=members.find(r=>r.role==='Player')||byName.get('Sonia');
    if(poet)leader=observe(leader,poet.actor,poet,seen);
    const mana=poet?stableMana(poet):null,cap=mana>0?mana:null;
    const names=new Set(first.lineup.split(' / ').filter(Boolean));
    for(const actor of names){
      if(actor===poet?.actor || actor.toLowerCase()==='sonia')continue;
      const row=byName.get(actor);
      sightings.set(actor,observe(sightings.get(actor),actor,row,seen));
      if(!row || !(row.duration>0) || !Number.isFinite(row.damage) || row.damage<0)continue;
      const size=row.size||names.size+1, weapon=identifiedPartyWeapon(row.weapon)?row.weapon:'';
      const key=JSON.stringify([actor,size,weapon]);
      const sample=samples.get(key)||{actor,size,weapon,ms:0,damage:0,support:0,kits:new Map(),byMana:new Map()};
      const moves=weapon?orderedHuntKit(recruitClass(row.role),row.kit):null;
      measure(sample,row,moves);
      if(size===4){
        const group=sample.byMana.get(cap)||{size,weapon,ms:0,damage:0,support:0,kits:new Map()};
        measure(group,row,moves);
        sample.byMana.set(cap,group);
      }
      samples.set(key,sample);
    }
  }
  return {id:rows[0].hunt,start,end,leader,sightings,complete:rows.some(r=>r.huntComplete),
    finished:rows.some(r=>r.finished),samples:[...samples.values()].filter(s=>s.ms>=60000)};
}

function recentRecruitPool(hunts){
  const people=new Map();
  let leader=null,latestStart=0;
  for(const hunt of hunts)latestStart=Math.max(latestStart,hunt.start);
  for(const hunt of hunts){
    if(hunt.leader && (!leader || hunt.leader.seen>leader.seen))leader=hunt.leader;
    for(const sighting of hunt.sightings.values()){
      const person=people.get(sighting.actor)||{...sighting,samples:[]};
      person.seen=Math.max(person.seen,sighting.seen);
      if(sighting.role && sighting.roleSeen>=(person.roleSeen||0)){
        person.role=sighting.role;
        person.roleSeen=sighting.roleSeen;
      }
      if(sighting.weapon && sighting.weaponSeen>=person.weaponSeen){
        person.weapon=sighting.weapon;
        person.weaponSeen=sighting.weaponSeen;
      }
      people.set(person.actor,person);
    }
    // Older checkpoints have no completion flag. A later hunt proves capture moved on.
    if(!hunt.complete && (hunt.finished || !hunt.end || hunt.end>=latestStart))continue;
    for(const sample of hunt.samples)people.get(sample.actor).samples.push({...sample,hunt:hunt.id});
  }
  const recruits=[...people.values()].sort((a,b)=>b.seen-a.seen||a.actor.localeCompare(b.actor)).slice(0,10);
  return {leader,recruits};
}

function partySizeScope(measured,requested){
  if(measured===requested)return 0;
  return (measured>4)===(requested>4)?1:2;
}

function recruitEvidence(person,weapon,size){
  const buckets=[[],[],[]];
  for(const sample of person.samples){
    if(sample.weapon!==weapon)continue;
    const scope=partySizeScope(sample.size,size);
    buckets[scope].push(sample);
  }
  const scope=buckets.findIndex(b=>b.length);
  if(scope<0)return {scope:3,hunts:0,total:null,personal:null,support:null,basis:'No timed sample'};
  const samples=buckets[scope],hunts=new Set(),sizes=new Set();
  let damage=0,support=0,ms=0;
  for(const s of samples){
    damage+=s.damage;ms+=s.ms;hunts.add(s.hunt);sizes.add(s.size);
    if(s.support===null)support=null;
    else if(support!==null)support+=s.support;
  }
  const basis=[...sizes].sort((a,b)=>a-b).join('/')+'-person';
  return {scope,hunts:hunts.size,total:damage*1000/ms,personal:support===null?null:(damage-support)*1000/ms,
    support:support===null?null:support*1000/ms,basis};
}

function modeledPartySkills(role,size){
  if(!role)return {kit:'',basis:'Recruit class unknown'};
  // Weapon proc damage is constant across kits for a fixed weapon in the simulator.
  const builds=simulatedKits(role).map(moves=>{
    const {skill,swing}=huntKitDamage(role,moves,huntSimDefaults,size);
    return {moves,dps:skill+swing};
  }).sort((a,b)=>b.dps-a.dps);
  const best=builds[0],tied=builds.filter(b=>b.dps===best.dps);
  const alternatives=best.moves.flatMap((move,i)=>
    buildSlots[role][i].filter(other=>other!==move && tied.some(b=>b.moves[i]===other)));
  const basis='Modeled damage'+(alternatives.length?' · equal damage with '+alternatives.join(' or '):'');
  return {kit:best.moves.join(' / '),basis};
}

function recommendedPartySkills(person,weapon,size){
  const builds=new Map();
  for(const sample of person.samples){
    if(sample.weapon!==weapon)continue;
    for(const [kit,reading] of sample.kits){
      if(reading.role!==person.role || reading.ms<60000)continue;
      const key=JSON.stringify([sample.size,kit]);
      const build=builds.get(key)||{kit,size:sample.size,scope:partySizeScope(sample.size,size),rates:[]};
      build.rates.push(reading.damage*1000/reading.ms);
      builds.set(key,build);
    }
  }
  if(!builds.size)return modeledPartySkills(person.role,size);
  const ranked=[...builds.values()].map(b=>({...b,hunts:b.rates.length,dps:median(b.rates)}))
    .sort((a,b)=>a.scope-b.scope || Number(b.hunts>=3)-Number(a.hunts>=3) ||
      b.dps-a.dps || b.hunts-a.hunts || a.kit.localeCompare(b.kit) || a.size-b.size);
  const best=ranked[0],count=best.hunts;
  return {kit:best.kit,basis:(count<3?'Provisional':'Recorded')+' · '+best.size+'-person · '+count+' hunt'+(count===1?'':'s')};
}

function buildRecentParty(pool,format){
  const {size,current,cap}=format;
  function fourEvidence(person,weapon){
    const groups=new Map();
    for(const sample of person.samples){
      if(sample.weapon!==weapon)continue;
      for(const [mana,group] of sample.byMana){
        if(group.ms<60000)continue;
        if(!groups.has(mana))groups.set(mana,[]);
        groups.get(mana).push({...group,hunt:sample.hunt});
      }
    }
    if(!groups.size)return {person:{...person,samples:person.samples.filter(sample=>sample.size!==4)},fourPriority:2,manaDistance:0};
    const known=[...groups.keys()].filter(mana=>mana>0);
    const distance=mana=>cap>0?Math.abs(mana-cap):0;
    const evidenceCap=known.sort((a,b)=>distance(a)-distance(b)||a-b)[0]??null;
    return {person:{...person,samples:groups.get(evidenceCap)},evidenceCap,
      fourPriority:evidenceCap===null?1:0,manaDistance:distance(evidenceCap)};
  }
  const recentNames=new Set(pool.recruits.map(r=>r.actor));
  const tested=current?.hunts>=3 && current.members.slice(1).every(m=>recentNames.has(m.actor))?current:null;
  const fixed=new Map(tested?.members.slice(1).map(m=>[m.actor,m])||[]);
  const ranked=pool.recruits.map(person=>{
    const weapon=fixed.get(person.actor)?.weapon||person.weapon;
    const {person:evidence,evidenceCap,fourPriority=0,manaDistance=0}=size===4?fourEvidence(person,weapon):{person};
    return {actor:person.actor,weapon,seen:person.seen,evidenceCap,fourPriority,manaDistance,
      skills:recommendedPartySkills(evidence,weapon,size),...recruitEvidence(evidence,weapon,size)};
  }).sort((a,b)=>a.fourPriority-b.fourPriority || a.manaDistance-b.manaDistance ||
    (a.evidenceCap??0)-(b.evidenceCap??0) || a.scope-b.scope || b.total-a.total ||
    b.hunts-a.hunts || b.seen-a.seen || a.actor.localeCompare(b.actor));
  const used=new Map(),core=[];
  const capacity=size===4?3:size-2;
  function pick(row,slot,reason){
    row.slot=slot;row.reason=reason;
    used.set(tierFamily(row.weapon),row.actor);
    if(slot==='Core')core.push(row);
  }
  for(const row of ranked){
    if(fixed.has(row.actor))pick(row,'Core','Played in the selected core across '+tested.hunts+' qualifying hunts.');
  }
  let tester=null;
  for(const [index,row] of ranked.entries()){
    if(row.slot)continue;
    row.slot='Bench';
    if(!row.weapon){row.reason='Equipped weapon unknown. A legal recruit slot requires an identified weapon.';continue}
    const owner=used.get(tierFamily(row.weapon));
    if(owner){row.reason='Shares a weapon family with '+owner+'.';continue}
    if(core.length<capacity){
      if(size===4&&(row.fourPriority>0||row.evidenceCap!==cap)){
        row.provisional=row.evidenceCap>0?'Provisional · recorded at '+row.evidenceCap.toLocaleString()+' max mana':
          row.fourPriority===1?'Provisional · four-person hunt with unknown max mana':
          row.hunts?'Trial pick · '+row.basis+' evidence only':'Trial pick · recent sighting';
        pick(row,'Core',row.provisional+'.');
      }else{
        pick(row,'Core',row.hunts?'Ranked #'+(index+1)+' with '+row.basis+' evidence and fills a fixed slot with a distinct weapon.':
          'Trial pick by recency. A timed contribution is still needed.');
      }
    }else if(size>4 && !tester){
      pick(row,'Test slot',row.hunts?'Highest-ranked remaining recruit with an unused weapon family.':
        'Available to test with an unused weapon family. Contribution is unmeasured.');
      tester=row;
    }else{
      row.reason=tested?'The tested core holds its places until a matched swap qualifies.':
        core.at(-1).actor+' took the last fixed slot at a higher rank.';
      if(tester)row.reason+=' '+tester.actor+' has the rotation slot.';
    }
  }
  return {size,cap,tested,leader:tested?.members[0]||pool.leader||{actor:'Sonia',weapon:''},core,tester,capacity,ranked};
}

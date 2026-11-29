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

// Scale only damage with a verified mana-dependent source. The remainder still contributes at its recorded value.
const manaPartyHits=new Set(['Leaf charge',
  'Skill support · Retribution','Skill support · Wind Master','Weapon support · spectral leaf']);
const manaPartyProcs=new Set(['flameblade','stone_axe','zibong_blade','zibong_staff','vortex_dagger','sea_witchs_blade',
  'big_axe','frost_sabre','fates_blade','white_moon_axe','faerie_light','dark_staff','staff_of_elements','yongsang',
  'sun_moon_sword','spectral_leaf','nimble_blade','chung_ryong_scale','cursed_staff','corrupted_staff','zinte_club']);

function partyManaDamage(row){
  let personal=0,support=0;
  for(const [label,hit] of Object.entries(row.stats?.skills||{})){
    if(!Number.isFinite(hit.damage)||hit.damage<=0)continue;
    const weapon=tierWeaponBucket(label);
    const modeledProc=weapon&&!weapon.support&&manaPartyProcs.has(weapon.id)&&!weaponData[weapon.id]?.floorPct;
    const scaled=manaPartyHits.has(label)||simDirectMoves.has(label)||modeledProc;
    if(!scaled)continue;
    if(weapon?.support||label.startsWith('Skill support · '))support+=hit.damage;
    else personal+=hit.damage;
  }
  const knownSupport=Number.isFinite(row.supportDamage)?Math.max(0,Math.min(row.damage,row.supportDamage)):null;
  support=Math.min(knownSupport??row.damage,support);
  personal=Math.min(row.damage-(knownSupport??support),personal);
  return {damage:personal+support,support};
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
  function measure(sample,row,moves,mana){
    sample.ms+=row.duration;
    sample.damage+=row.damage;
    sample.lastSample=Math.max(sample.lastSample||0,row.date||row.started||0);
    if(Number.isFinite(row.supportDamage))sample.supportMs=(sample.supportMs||0)+row.duration;
    const healing=row.stats?.healing??(row.stats?.buffCasts&&Object.values(row.stats.buffCasts)
      .reduce((amount,cast)=>amount+(cast.healing||0),0));
    if(Number.isFinite(healing)){
      sample.healingMs=(sample.healingMs||0)+row.duration;
      sample.healing=(sample.healing||0)+healing;
    }
    if(mana){
      sample.manaDamage=(sample.manaDamage||0)+mana.damage;
      sample.manaSupport=(sample.manaSupport||0)+mana.support;
    }
    if(sample.buffs&&row.stats?.buffs){
      sample.buffMs=(sample.buffMs||0)+row.duration;
      for(const [label,buff] of Object.entries(row.stats.buffs)){
        if(Number.isFinite(buff.ms))sample.buffs.set(label,(sample.buffs.get(label)||0)+Math.min(buff.ms,row.duration));
      }
    }
    if(!Number.isFinite(row.supportDamage))sample.support=null;
    else if(sample.support!==null)sample.support+=row.supportDamage;
    if(!moves)return;
    const kit=moves.join(' / ');
    const reading=sample.kits.get(kit)||{role:recruitClass(row.role),ms:0,damage:0};
    reading.ms+=row.duration;
    reading.damage+=row.damage;
    if(mana)reading.manaDamage=(reading.manaDamage||0)+mana.damage;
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
      if(!row || !(row.duration>0) || archiveDamageMs(row)<=0 || !Number.isFinite(row.damage) || row.damage<0)continue;
      const size=row.size||names.size+1, weapon=identifiedPartyWeapon(row.weapon)?row.weapon:'';
      const key=JSON.stringify([actor,size,weapon]);
      const sample=samples.get(key)||{actor,size,weapon,ms:0,damage:0,support:0,kits:new Map(),byMana:new Map(),buffs:new Map()};
      const moves=weapon?orderedHuntKit(recruitClass(row.role),row.kit):null;
      measure(sample,row,moves);
      if(size===4){
        const group=sample.byMana.get(cap)||{size,weapon,ms:0,damage:0,support:0,kits:new Map()};
        measure(group,row,moves,cap>0?partyManaDamage(row):null);
        sample.byMana.set(cap,group);
      }
      samples.set(key,sample);
    }
  }
  return {id:rows[0].hunt,start,end,leader,sightings,complete:rows.some(r=>r.huntComplete),
    finished:rows.some(r=>r.finished),samples:[...samples.values()].filter(s=>s.ms>=60000)};
}

function recentRecruitPool(hunts,liveHunt){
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
    const live=hunt.id===liveHunt&&!hunt.complete&&!hunt.finished&&hunt.start===latestStart;
    if(!live&&!hunt.complete&&(hunt.finished||!hunt.end||hunt.end>=latestStart))continue;
    for(const sample of hunt.samples)people.get(sample.actor).samples.push({...sample,hunt:hunt.id,live});
  }
  const recruits=[...people.values()].sort((a,b)=>b.seen-a.seen||a.actor.localeCompare(b.actor));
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
    buckets[partySizeScope(sample.size,size)].push(sample);
  }
  const scope=buckets.findIndex(bucket=>bucket.length);
  if(scope<0)return {scope:3,hunts:0,huntIds:[],ms:0,lastSample:null,total:null,observed:null,
    personal:null,support:null,median:null,low:null,high:null,manaCoverage:null,supportCoverage:null,healing:null,buffs:[],
    basis:'No timed sample'};
  const samples=buckets[scope],hunts=new Map(),sizes=new Set(),ratesByHunt=new Map(),buffs=new Map();
  let damage=0,observed=0,support=0,ms=0,normalizedMs=0,unknownManaMs=0,lastSample=0,live=false;
  let supportMs=0,healing=0,healingMs=0,buffMs=0;
  for(const sample of samples){
    const timed=sample.normalizedMs??sample.ms;
    damage+=sample.damage;observed+=sample.observed??sample.damage;ms+=sample.ms;normalizedMs+=timed;
    unknownManaMs+=sample.unknownManaMs||0;lastSample=Math.max(lastSample,sample.lastSample||0);
    supportMs+=sample.knownAdjustedSupportMs??sample.supportMs??0;
    healing+=sample.healing||0;healingMs+=sample.healingMs||0;
    buffMs+=sample.buffMs||0;
    for(const [label,time] of sample.buffs||[])buffs.set(label,(buffs.get(label)||0)+time);
    hunts.set(sample.hunt,Math.max(hunts.get(sample.hunt)||0,sample.lastSample||0));
    sizes.add(sample.size);live||=sample.live===true;
    if(timed>0){
      if(sample.support===null)support=null;
      else if(support!==null)support+=sample.support;
      const rate=ratesByHunt.get(sample.hunt)||{ms:0,damage:0};
      rate.ms+=timed;rate.damage+=sample.damage;ratesByHunt.set(sample.hunt,rate);
    }
  }
  const rates=[...ratesByHunt.values()].map(rate=>rate.damage*1000/rate.ms);
  const huntIds=[...hunts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([id])=>id);
  const basis=[...sizes].sort((a,b)=>a-b).join('/')+'-person';
  return {scope,hunts:hunts.size,huntIds,ms,lastSample,normalizedHunts:rates.length,unknownManaMs,live,
    total:normalizedMs?damage*1000/normalizedMs:null,observed:observed*1000/ms,
    personal:support!==null&&normalizedMs?(damage-support)*1000/normalizedMs:null,
    support:support!==null&&normalizedMs?support*1000/normalizedMs:null,
    median:median(rates),low:rates.length?Math.min(...rates):null,high:rates.length?Math.max(...rates):null,
    manaCoverage:size===4&&scope===0?1-unknownManaMs/ms:null,
    supportCoverage:normalizedMs?supportMs/normalizedMs:null,healing:healingMs?healing*60000/healingMs:null,
    buffs:[...buffs].map(([label,time])=>({label,uptime:time/buffMs})).sort((a,b)=>b.uptime-a.uptime),basis};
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
        const build=builds.get(key)||{kit,size:sample.size,scope:partySizeScope(sample.size,size),rates:[],live:false};
      build.rates.push(reading.damage*1000/reading.ms);build.live||=sample.live===true;
      builds.set(key,build);
    }
  }
  if(!builds.size)return modeledPartySkills(person.role,size);
  const ranked=[...builds.values()].map(b=>({...b,hunts:b.rates.length,dps:median(b.rates)}))
    .sort((a,b)=>a.scope-b.scope || Number(b.hunts>=3)-Number(a.hunts>=3) ||
      b.dps-a.dps || b.hunts-a.hunts || a.kit.localeCompare(b.kit) || a.size-b.size);
  const best=ranked[0],count=best.hunts;
  return {kit:best.kit,basis:(count<3||best.live?'Provisional':'Recorded')+' · '+best.size+'-person · '+count+' hunt'+(count===1?'':'s')+
    (best.live?' · Includes live hunt':'')};
}

function weightedFourSample(sample,cap){
  if(sample.size!==4)return sample;
  const unknownManaMs=sample.byMana.get(null)?.ms||0;
  if(!(cap>0))return {...sample,unknownManaMs};
  const weighted={...sample,observed:sample.damage,damage:0,support:0,kits:new Map(),normalizedMs:0,
    knownAdjustedSupportMs:0,unknownManaMs};
  for(const [mana,group] of sample.byMana){
    if(!(mana>0))continue;
    const change=cap/mana-1;
    weighted.normalizedMs+=group.ms;
    weighted.damage+=group.damage+change*(group.manaDamage||0);
    weighted.knownAdjustedSupportMs+=group.supportMs||0;
    if(group.support===null)weighted.support=null;
    else if(weighted.support!==null)weighted.support+=group.support+change*(group.manaSupport||0);
    for(const [kit,reading] of group.kits){
      const total=weighted.kits.get(kit)||{role:reading.role,ms:0,damage:0};
      total.ms+=reading.ms;
      total.damage+=reading.damage+change*(reading.manaDamage||0);
      weighted.kits.set(kit,total);
    }
  }
  // Observed kits remain useful when none of the current loadout has measured mana.
  if(!weighted.normalizedMs)weighted.kits=sample.kits;
  return weighted;
}

function rankRecentRecruit(a,b){
  const strong=row=>row.hunts>=3&&!row.live&&row.total!==null&&(row.manaCoverage===null||row.normalizedHunts>=3);
  return a.scope-b.scope || Number(strong(b))-Number(strong(a)) ||
    Number(b.total!==null)-Number(a.total!==null) || (b.median??b.observed??-1)-(a.median??a.observed??-1) ||
    b.hunts-a.hunts || b.seen-a.seen || a.actor.localeCompare(b.actor);
}

function buildRecentParty(pool,format,unavailable=new Set()){
  const {size,current,cap}=format;
  const capacity=size===4?3:size-2;
  const established=current?.hunts>=3?current:null;
  function withWeapon(person,weapon){
    return {actor:person.actor,role:person.role,seen:person.seen,weapon,
      skills:recommendedPartySkills(person,weapon,size),...recruitEvidence(person,weapon,size)};
  }
  const ranked=pool.recruits.map(person=>{
    const evidence=size===4?{...person,samples:person.samples.map(sample=>weightedFourSample(sample,cap))}:person;
    const currentWeapon=person.weapon;
    const fixedWeapon=established?.members.find(member=>member.actor===person.actor)?.weapon;
    const weapon=fixedWeapon||currentWeapon;
    const row=withWeapon(evidence,weapon);
    const weapons=new Set(person.samples.map(sample=>sample.weapon).filter(item=>item&&item!==weapon));
    if(currentWeapon&&currentWeapon!==weapon)weapons.add(currentWeapon);
    row.alternates=[...weapons].map(item=>withWeapon(evidence,item)).sort(rankRecentRecruit);
    row.unavailable=unavailable.has(person.actor);
    row.lastSeenWeapon=currentWeapon;
    row.status=row.live?'Includes live hunt':row.scope===3?'Sighting only':row.scope>0?'Other party size':
      row.total===null?'Mana unavailable':row.hunts<3||(row.manaCoverage!==null&&row.normalizedHunts<3)?'Trial evidence':'Repeated samples';
    return row;
  }).sort(rankRecentRecruit);
  const byActor=new Map(ranked.map(row=>[row.actor,row]));
  const used=new Map(),core=[],suggestedCore=[];
  const fixed=established?.members.slice(1)||[];
  const available=ranked.filter(row=>!row.unavailable&&row.weapon);
  for(const row of available){
    const weapon=tierFamily(row.weapon);
    if(suggestedCore.some(member=>tierFamily(member.weapon)===weapon))continue;
    if(suggestedCore.length>=capacity)break;
    suggestedCore.push(row);
  }
  let tester=null;
  function pick(row,slot,reason){
    row.slot=slot;row.reason=reason;
    used.set(tierFamily(row.weapon),row.actor);
    if(slot==='Core')core.push(row);
    if(slot==='Test slot')tester=row;
  }
  for(const member of fixed){
    const row=byActor.get(member.actor);
    if(row&&!row.unavailable)pick(row,'Core','Member of the established lineup across '+established.hunts+' qualifying hunts.');
  }
  for(const row of ranked){
    if(row.slot)continue;
    row.slot='Bench';
    if(row.unavailable){row.reason='Marked unavailable.';continue}
    if(!row.weapon){row.reason='Equipped weapon unknown. A legal recruit slot requires an identified weapon.';continue}
    const owner=used.get(tierFamily(row.weapon));
    if(owner){row.reason='Shares a weapon family with '+owner+'.';continue}
    if(core.length<capacity){
      if(row.scope>0||row.hunts<3||row.total===null||row.live)row.provisional=row.hunts?'Trial pick · '+row.basis+' evidence':'Trial pick · recent sighting';
      pick(row,'Core',row.provisional?row.provisional+'.':'Highest-ranked available recruit with a distinct weapon family.');
    }else if(size>4&&!tester){
      pick(row,'Test slot',row.hunts?'Highest-ranked remaining recruit with an unused weapon family.':
        'Available to test with an unused weapon family. Contribution is unmeasured.');
    }else{
      row.reason=established?'The tested core holds its places while challenger evidence is collected.':
        'Higher-ranked recruits filled the fixed slots.';
    }
  }
  const tested=established&&fixed.every(member=>core.some(row=>row.actor===member.actor&&row.weapon===member.weapon))?established:null;
  const fixedAndTester=[...core,...(tester?[tester]:[])];
  const legal=(challenger,incumbent)=>!fixedAndTester.some(other=>other!==incumbent&&
    (other.actor===challenger.actor||tierFamily(other.weapon)===tierFamily(challenger.weapon)));
  for(const row of ranked)for(const alternate of row.alternates){
    const member=core.find(other=>other.actor===row.actor);
    alternate.legal=legal(alternate,member);
    alternate.lastSeen=alternate.weapon===row.lastSeenWeapon;
  }
  const challenges=(format.challenges||[]).filter(challenge=>challenge.after.every(member=>!unavailable.has(member.actor)));
  let trial=null;
  if(tested){
    const historical=challenges.find(({evidence})=>evidence.pairs<3);
    if(historical)trial={...historical,rows:historical.after.slice(1)};
    if(!trial){
      const lowerRanked=[...core].sort(rankRecentRecruit).reverse();
      const options=available.flatMap(row=>[row,...row.alternates.filter(alternate=>alternate.hunts)]).sort(rankRecentRecruit);
      for(const challenger of options){
        const fixedMember=core.find(member=>member.actor===challenger.actor);
        const incumbent=fixedMember||lowerRanked.find(member=>legal(challenger,member));
        if(!incumbent||incumbent===challenger||!legal(challenger,incumbent)||challenger.scope>incumbent.scope||
            challenger.median===null||challenger.median<=(incumbent.median??-1))continue;
        const historical=challenges.find(change=>change.incumbent.actor===incumbent.actor&&
          change.challenger.actor===challenger.actor&&change.challenger.weapon===challenger.weapon);
        if(historical)continue;
        trial={incumbent,challenger,changes:partyChanges({members:[incumbent]},{members:[challenger]}),evidence:null,
          rows:core.map(row=>row===incumbent?challenger:row)};
        break;
      }
    }
  }
  return {size,cap,tested,established,leader:established?.members[0]||pool.leader||{actor:'Sonia',weapon:''},
    core,tester,capacity,ranked,suggestedCore,challenges,trial};
}

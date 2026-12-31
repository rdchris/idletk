// One family per cave and hunt. Actor rows share a segment clock.
const trackedWeaponDebuffs=new Set(['winter_scepter','chung_ryong_scale','cursed_staff','corrupted_staff',
  'fates_blade','staff_of_elements','crystal_staff','bluestones_cutlass','midnight_sword','musical_charm',
  'sea_witchs_blade','cyclone_robes','faerie_light','midnight_cutlass','chung_ryong_casque','destiny_spear',
  'tainted_blade','cursed_blade','corrupted_blade','forsaken_blade']);
const eruptionWeapons=new Set(('flameblade stone_axe midnight_broadsword zibong_blade zibong_staff vortex_dagger '+
  'sea_witchs_blade bluestones_cutlass big_axe sevenleaf_sword frost_sabre fates_blade white_moon_axe destiny_spear '+
  'faerie_light dark_staff staff_of_elements yongsang sun_moon_sword spectral_leaf nimble_blade chung_ryong_scale '+
  'cursed_staff corrupted_staff zangzes_club zinte_club cimmerian_steel molten_blade midnight_cutlass baronial_kagum_xu '+
  'serpent_fan winter_scepter might_spear dark_scimitar kajangs_blade').split(' '));

function historyWeaponKey(item){
  if(typeof item!=='string')return '';
  const name=item.replace(/^Effect · /,'').trim();
  return identifiedPartyWeapon(name)?tierFamily(name):'';
}
function debuffWeaponKey(name){
  return weaponRiderFamily(name)||(/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(name)?historyWeaponKey(name):'');
}
function weaponHistoryStats(row){return row.weaponStats||row.stats}
function hasWeaponDamage(row,ms){
  if(row.effectiveUnavailable||row.weaponStats&&Object.values(row.weaponStats.skills||{}).some(s=>!Number.isFinite(s.damage)))return false;
  if(row.duration!==ms||!weaponHistoryStats(row)?.skills)return false;
  if(row.weaponStats||!Number.isFinite(row.damage))return true;
  const saved=Object.values(row.stats.skills).reduce((sum,s)=>sum+s.damage,0);
  return Math.abs(saved-row.damage)<=Math.max(1,row.damage)*1e-9;
}
function weaponHistoryTotals(){
  return {observed:0,natural:0,forced:0,countMs:0,bagMs:0,bagNatural:0,bagForced:0,rolls:0,bagReadings:0,
    direct:0,support:0,up:0,polled:0,items:[],slots:[]};
}
function addHistoryLabel(list,label){if(label&&!list.includes(label))list.push(label)}
function weaponActorEvidence(row){
  const families=new Map(),stats=weaponHistoryStats(row);
  function entry(family){
    if(!families.has(family))families.set(family,{natural:0,forced:0,bag:false,held:false,items:[],slots:[]});
    return families.get(family);
  }
  const item=row.weaponCheck?.item||row.weapon;
  const held=identifiedPartyWeapon(item)?historyWeaponKey(item):'';
  const proc=historyWeaponKey(row.weaponCheck?.key);
  if(held){
    const e=entry(held);
    e.held=true;e.items.push(row.weaponCheck?.item||row.weapon);e.slots.push(row.role==='Player'?'Main hand':'Held');
  }
  if(!held){
    const effect=historyWeaponKey(row.activeProc||(item?.startsWith('Effect · ')?item:''));
    if(effect)entry(effect);
  }
  // An item whose catalog proc has a different name still owns its measured hits.
  const familyOf=key=>historyWeaponKey(key)===proc&&held&&!families.get(proc)?.bag?held:historyWeaponKey(key);
  for(const item of recordedBagItems(row,true)||[]){
    const family=historyWeaponKey(item);if(!family)continue;
    const e=entry(family);e.bag=true;e.items.push(item);e.slots.push('Bag');
  }
  for(const [key,b] of Object.entries(stats?.bags||{})){
    const family=historyWeaponKey(key);if(!family)continue;
    const e=entry(family);e.bag=true;e.bagStats=b;addHistoryLabel(e.slots,'Bag');
  }
  // A tagged activation can identify the relic even on rows without a bag inventory.
  for(const key of Object.keys(stats?.activations||{})){
    const [origin,item]=key.split('|');
    if(origin==='Bag natural'&&historyWeaponKey(item)){
      const e=entry(historyWeaponKey(item));e.bag=true;addHistoryLabel(e.slots,'Bag');
    }
  }
  for(const [label,skill] of Object.entries(stats?.skills||{})){
    // A recipient's Leaf swing cannot identify the provider. Use the named support bucket.
    if(label==='Leaf charge')continue;
    const bucket=tierWeaponBucket(label);
    if(!bucket||!Number.isFinite(skill.damage))continue;
    const e=entry(familyOf(bucket.id)),field=bucket.support?'support':'direct';
    e[field]=(e[field]||0)+skill.damage;
    const slots=Object.entries(skill.slots||{});
    if(slots.length&&slots.every(([slot,amount])=>['armor','helm','bag','main','hand','recruit','unknown'].includes(slot)&&Number.isFinite(amount)&&amount>=0)&&
      slots.reduce((sum,[,amount])=>sum+amount,0)<=skill.damage){
      for(const [slot,amount] of slots){
        const detail=((e.slotDamage??={})[slot]??={direct:0,support:0});
        detail[field]+=amount;
      }
    }
  }
  for(const [key,p] of Object.entries(stats?.procs||{})){
    const [origin,item]=key.split('|');
    if(!item||!['natural','forced'].includes(origin))continue;
    const e=entry(familyOf(item));
    if(Number.isFinite(p.casts))e[origin]+=p.casts;
    else e[origin+'CountMissing']=true;
    if(Number.isFinite(p.damage)){
      e.procDamage=(e.procDamage||0)+p.damage;
      e[origin+'Damage']=(e[origin+'Damage']||0)+p.damage;
    }
  }
  for(const [key,sample] of Object.entries(stats?.activations||{})){
    const [origin,item]=key.split('|');if(!item)continue;
    if(!['Natural','Bag natural','Overcharge','Retribution'].includes(origin))continue;
    const e=entry(familyOf(item)),field=['Overcharge','Retribution'].includes(origin)?'sampleForced':'sampleNatural';
    e[field]=(e[field]||0)+(sample.count||0);
    (e.triggerSamples??=[]).push([origin,sample]);
  }
  const unnamed=stats?.procs&&!Object.keys(stats.procs).some(k=>k.includes('|'))&&
    (stats.procs.natural||stats.procs.forced);
  for(const [family,e] of families){
    const b=e.bagStats;
    e.sharedEffect=family===proc&&proc!==held&&!!held&&e.bag;
    e.sharedHeld=family===held&&proc!==held&&families.get(proc)?.bag;
    const unambiguous=unnamed&&family===held&&families.size===1&&row.role!=='Player'&&row.actor!==row.player&&!isSoniaName(row.actor);
    if(unambiguous){
      for(const origin of ['natural','forced']){
        const p=stats.procs[origin];
        if(Number.isFinite(p?.damage)){
          e[origin+'Damage']=p.damage;e.procDamage=(e.procDamage||0)+p.damage;
        }
        if(p&&!Number.isFinite(p.casts))e[origin+'CountMissing']=true;
      }
    }
    e.natural=Math.max(e.natural,e.sampleNatural||0,b?.natural||0,unambiguous?unnamedCount('natural'):0);
    e.forced=Math.max(e.forced,e.sampleForced||0,b?.overcharges||0,unambiguous?unnamedCount('forced'):0);
    e.counted=!!(stats?.procs&&(!unnamed||unambiguous));
    e.timed=!!(e.counted||b||e.sampleNatural||e.sampleForced);
    // Bag time is sampled directly. Older explicit loadouts still establish segment exposure.
    e.ms=e.bag&&!e.held&&Number.isFinite(b?.ms)?b.ms:row.duration;
  }
  function unnamedCount(origin){return stats.procs[origin]?.casts||0}
  return families;
}

function summarizeWeaponHunt(rows){
  const caves=new Map(),segments=new Map();
  for(const row of rows){
    if(row.source!=='Capture')continue;
    const id=row.segment||row.id.slice(0,-(row.actor.length+1));
    if(!segments.has(id))segments.set(id,[]);
    segments.get(id).push(row);
  }
  for(const group of segments.values()){
    const first=group[0],cave=caveLabel(first.room,first.cave),ms=Math.max(...group.map(r=>r.duration||0));
    let record=caves.get(cave);
    if(!record){record={cave,hunt:first.hunt,date:first.started||first.date,ms:0,covered:0,weapons:new Map()};caves.set(cave,record)}
    const covered=group.every(r=>hasWeaponDamage(r,ms));
    record.ms+=ms;if(covered)record.covered+=ms;
    let debuffs;
    const present=new Set();
    function weapon(key){
      present.add(key);
      if(!record.weapons.has(key))record.weapons.set(key,weaponHistoryTotals());
      return record.weapons.get(key);
    }
    for(const r of group){
      debuffs=fullestDebuffCheckpoint(debuffs,r.mobDebuffs);
      for(const [key,e] of weaponActorEvidence(r)){
        const w=weapon(key);
        for(const item of e.items)addHistoryLabel(w.items,item);
        for(const slot of e.slots)addHistoryLabel(w.slots,slot);
        w.observed+=e.ms||0;
        if(e.timed){
          w.countMs+=e.ms||0;w.natural+=e.natural;w.forced+=e.forced;
          w.hasCounts=true;
        }
        if(covered){w.direct+=e.direct||0;w.support+=e.support||0}
        const b=e.bagStats;
        if(b&&[b.ms,b.natural,b.overcharges,b.rolls].every(Number.isFinite)){
          w.bagMs+=b.ms;w.bagNatural+=b.natural;w.bagForced+=b.overcharges;w.rolls+=b.rolls;w.bagReadings++;
        }
      }
    }
    if(!(debuffs?.observedMs>0))continue;
    const times=new Map();
    for(const [name,time] of Object.entries(debuffs.effects||{})){
      const key=debuffWeaponKey(name);
      if(!key||!(time>0))continue;
      if(!times.has(key))times.set(key,[]);
      times.get(key).push(time);weapon(key);
    }
    for(const key of present){
      const effects=times.get(key)||[];
      // A generic status or another actor's debuff cannot identify this weapon.
      if(!effects.length&&!trackedWeaponDebuffs.has(key))continue;
      const active=debuffs.weaponMs?.[key]??(effects.length<=1?(effects[0]||0):null);
      if(!Number.isFinite(active)||active<0||active>debuffs.observedMs)continue;
      const w=record.weapons.get(key);w.up+=active;w.polled+=debuffs.observedMs;
    }
  }
  return [...caves.values()].map(r=>({...r,weapons:[...r.weapons]}));
}

function combineWeaponHistory(records){
  const groups=new Map();
  for(const rec of records)for(const [family,w] of rec.weapons){
    const id=JSON.stringify([rec.cave,family]);
    let g=groups.get(id);
    if(!g){g={...weaponHistoryTotals(),id,family,cave:rec.cave,hunts:0,fullHunts:0,ms:0,covered:0,fullMs:0,fullDamage:0};groups.set(id,g)}
    g.hunts++;g.ms+=rec.ms;g.covered+=rec.covered;
    for(const key of ['observed','natural','forced','countMs','bagMs','bagNatural','bagForced','rolls','bagReadings','direct','support','up','polled'])g[key]+=w[key];
    g.hasCounts||=w.hasCounts;
    for(const item of w.items)addHistoryLabel(g.items,item);
    for(const slot of w.slots)addHistoryLabel(g.slots,slot);
    if(rec.ms>0&&rec.covered===rec.ms){g.fullHunts++;g.fullMs+=rec.ms;g.fullDamage+=w.direct+w.support}
  }
  return [...groups.values()];
}

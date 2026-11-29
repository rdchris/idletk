function dragonMean(table, key, fallback) {
  const v = table.get(key);
  return v?.weight ? v.sum / v.weight : fallback;
}
function dragonDistribution(hist, fallback) {
  const total = [...hist.values()].reduce((a,b) => a+b,0);
  return total ? [...hist].sort(([a],[b]) => a-b).map(([v,w]) => [v,w/total]) : [[fallback,1]];
}
function dragonExpected(dist, cap = Infinity) {
  return dist.reduce((n,[value,p]) => n + Math.min(value,cap)*p,0);
}
function dragonProfile(sessions, size) {
  const matched = sessions.filter(h => h.size === size);
  const sourceSize = matched.length ? size : [size === 9 ? 10 : 9,4,10,2].find(n => sessions.some(h => h.size === n));
  const source = sessions.filter(h => h.size === sourceSize).sort((a,b) => a.date-b.date || a.id.localeCompare(b.id));
  if (!source.length) return null;
  const rooms = new Map(), settings = new Map(), procRates = new Map();
  for (const h of source) for (const r of h.rooms.values()) {
    const weight = r.ms/h.ms/source.length;
    if (!rooms.has(r.key)) rooms.set(r.key,{name:r.name,weight:0,rates:new Map(),worlds:[],natural:new Map(),forced:new Map(), hits:new Map()});
    const group = rooms.get(r.key);
    group.weight += weight;
    group.worlds.push({r,weight});
    for (const [k,v] of r.settings) addDragonValue(settings,k,v.sum/v.weight,weight);
    for (const [k,v] of r.helmRates) if (matched.length) addDragonValue(procRates,k,v.sum/v.weight,weight);
    for (const type of ['natural','forced']) for (const [n,count] of r[type]) {
      group[type].set(n,(group[type].get(n)||0)+count);
    }
    for (const [key,stat] of r.hits) addDragonValue(group.hits,key,stat.sum/stat.weight,stat.weight);
    if (matched.length) for (const [key,stat] of r.rates) {
      // A heavily sampled hunt can contribute at most one independent observation per room.
      addDragonValue(group.rates,key,stat.sum/stat.weight,Math.min(1,stat.weight/60000));
    }
  }
  const ref = {...huntSimDefaults,procRates};
  for (const key of Object.keys(ref)) if (key !== 'procRates') ref[key]=dragonMean(settings,key,ref[key]);
  for (const key of ['gearMana','gearVita','gearWill','spellDps','wornProc']) ref[key]=dragonMean(settings,key,0);
  ref.gearKnown=settings.has('gearMana');
  ref.leaderDps=dragonMean(settings,'leaderDps',null);
  ref.otherWill=dragonMean(settings,'otherWill',null);
  ref.wakeHit=ref.swingDps/Math.max(.1,ref.swings);
  const profiles=[...rooms.values()];
  for (const g of profiles) {
    g.naturalCount=[...g.natural.values()].reduce((a,b)=>a+b,0);
    g.forcedCount=[...g.forced.values()].reduce((a,b)=>a+b,0);
    g.naturalDist=dragonDistribution(g.natural,ref.targets);
    g.forcedDist=dragonDistribution(g.forced,ref.forcedTargets);
  }
  return {size,sourceSize,hunts:source.length,rooms:profiles,ref,source};
}
// Common deterministic samples for all arms. Every round includes every room;
// eventually every hunt-room contributes at its exact share of that session.
function dragonWorlds(group,budget) {
  if (group.worlds.length<=budget) return group.worlds;
  const out=new Map();let index=0,cumulative=group.worlds[0].weight;
  for(let i=0;i<budget;i++){
    const target=group.weight*(i+.5)/budget;
    while(index+1<group.worlds.length && target>cumulative) cumulative+=group.worlds[++index].weight;
    const r=group.worlds[index].r;
    out.set(r,(out.get(r)||0)+group.weight/budget);
  }
  return [...out].map(([r,weight])=>({r,weight}));
}
const dragonRests = {Inferno:15,Hailstorm:12,'Volcanic Blast':10,Whirlwind:11,Push:20,Tornado:12,'Drain Room':15};
// Ordinary footprints come from the item cards. Melee clusters use observed
// nearby occupancy, while Retribution applies the room-wide strike only once.
const dragonAdditionalWeapons={
  cursed_staff:[.3,0,1],cimmerian_steel:[0,.2,1,1250],chung_ryong_scale:[.6,0,5],
  yongsang:[.45,0,8],vortex_dagger:[.75,0,24],might_spear:[0,.75,80],
  staff_of_elements:[.75,0,1],fates_blade:[.6,0,1],sun_moon_sword:[.65,0,1]
};
function dragonSpecialProc(weapon,s,r,natural,forced){
  const def=weaponData[weapon];
  if(!def?.chance)return null;
  const counts=huntProcCounts(def,1/s.swings,s.forceSec,s.seconds);
  const rate=(counts.natural+counts.forced)/s.seconds;
  const net=(ordinary,retribution)=>(ordinary*counts.natural+retribution*counts.forced)*s.weaponScale/s.seconds;
  const alive=dragonExpected(natural,1);
  switch(weapon){
  case 'dark_staff':return net(.7*s.mana*s.targets/2,.7*s.mana*s.forcedTargets);
  case 'baronial_kagum_xu':return net((.5*s.mana+.2*s.vita)*(.75*alive+.25*s.targets),(.5*s.mana+.2*s.vita)*s.forcedTargets);
  case 'frost_sabre':return net(s.mana*natural.reduce((sum,[n,p])=>sum+p*(n>=2?2.21:n>0?.99:0),0),.99*s.mana*s.forcedTargets);
  case 'zibong_blade':
    // Five projectiles per activation. Count releases once; never multiply the five-wisp packet by room size.
    return 3*s.mana*s.weaponScale*rate*alive;
  case 'spectral_leaf':{
    // Each fresh application has three charges. At most one can be consumed per swing.
    const uses=Math.min(rate*3,s.swings)*alive;
    return uses*s.mana*(.6+.12*Math.max(0,Math.min(8,s.nearby-1))+.25*(s.partySize-1))*s.weaponScale;
  }
  case 'baekhos_fang':{
    const killRate=r.kills*1000/r.ms;
    const rampage=Math.min(11,5+killRate*5*2.1);
    const slams=Math.min(16*rate,Math.min(1,rate*rampage)*killRate);
    return slams*s.corpseNeighbours*.25*Math.max(s.vita,2*s.mana)*s.weaponScale;
  }
  case 'midnight_cutlass':{
    const life=r.kills?s.targets*r.ms/1000/r.kills:8;
    const ticks=Math.max(0,Math.min(4,Math.floor(life/2)));
    return Math.min(s.targets*.055*s.vita/2,net(ticks*.055*s.vita*s.targets,ticks*.055*s.vita*dragonExpected(forced)));
  }
  default:return null;
  }
}
function dragonKitExtras(move,s,r){
  const population=Math.max(1,s.targets), life=r.kills>0?population*r.ms/1000/r.kills:0;
  const enemyHp=r.kills>0?r.damage/r.kills:0;
  if(!enemyHp || !life)return 0;
  // A single maintained DoT. Shared or refreshed ticks are not multiplied by casts.
  if(move==='Frostbite')return Math.min(.04*enemyHp,.05625*s.mana*s.skillScale)/1.5*Math.min(1,life/9,20/9);
  if(move==='Venom Blade')return Math.min(enemyHp,.135*s.mana*s.skillScale)/1.5*Math.min(1,(6+Math.min(life,10))/18);
  if(move==='Set Trap')return Math.min(.022*enemyHp,.12*s.mana)*Math.floor(Math.min(10,life)/1.5)/20;
  return 0;
}
function dragonWorldModel(profile,group,r) {
  const s={...profile.ref};
  for(const [k,v] of r.settings) s[k]=v.sum/v.weight;
  // Compare every build at the same leader pools. The archive supplies encounter timing and reach.
  const manaRatio=profile.ref.mana/Math.max(1,s.mana);
  s.swingDps*=manaRatio;s.mana=profile.ref.mana;s.vita=profile.ref.vita;
  s.partySize=profile.size;
  s.swings=Math.max(.1,Math.min(20,s.swings));
  const natural=r.natural.size?dragonDistribution(r.natural):group.naturalDist;
  const forced=r.forced.size?dragonDistribution(r.forced):group.forcedDist;
  s.targets=dragonExpected(natural);s.forcedTargets=dragonExpected(forced);
  // The Fang hits one tile around the corpse. Use observed neighbours around
  // living mobs as a proxy for a death location. Legacy cardinal hits cover four
  // of the eight tiles, so extrapolate them and cap by room population.
  let neighbours=0,sampled=0;
  for(const {frame,weight} of r.frames){
    const mobs=frame.mobs;
    if(!mobs.length)continue;
    let pairs=0;
    for(let i=0;i<mobs.length;i++)for(let j=i+1;j<mobs.length;j++){
      if(Math.max(Math.abs(mobs[i][0]-mobs[j][0]),Math.abs(mobs[i][1]-mobs[j][1]))<=1)pairs+=2;
    }
    neighbours+=weight*pairs/mobs.length;sampled+=weight;
  }
  s.corpseNeighbours=sampled?neighbours/sampled:Math.min(8,Math.max(0,s.targets-1),2*Math.max(0,s.cardinal-1));
  const area={};
  for(const [move,coef] of Object.entries(dragonAreaMoves)){
    const local=r.hits.get(move), sample=local?.weight>=10?local:group.hits.get(move);
    if(sample?.weight>=10) area[move]=coef*sample.sum/sample.weight/dragonRests[move];
  }
  const kits=new Map(), weapons=new Map();
  function empirical(key,prior) {
    const e=group.rates.get(key);
    if(!e)return prior;
    const observed=e.sum/e.weight*s.mana;
    return prior===null?observed:(prior*2+observed*e.weight)/(2+e.weight);
  }
  return build=>{
    const {weapon,role,kit,kitKey,id}=build;
    if(!kits.has(kitKey)){
      const parts=huntKitDamage(role,kit,s,profile.size,area);
      const bonus=kit.reduce((n,k)=>n+empirical('s|'+k,dragonKitExtras(k,s,r)),0);
      kits.set(kitKey,empirical('k|'+kitKey,parts.skill+parts.swing+bonus));
    }
    if(!weapons.has(weapon)){
      let prior=null,vitaShare=0;
      const coefficients=huntWeaponModels[weapon]||dragonAdditionalWeapons[weapon];
      if(coefficients){
        const [m,v,cap,flat=0]=coefficients;
        const reach=cap===1||cap===Infinity?cap:Math.min(cap,['big_axe','chung_ryong_scale'].includes(weapon)?s.cardinal:s.nearby);
        const counts=huntProcCounts(weaponData[weapon],1/s.swings,s.forceSec,s.seconds);
        const exposure=(counts.natural*dragonExpected(natural,reach)+counts.forced*s.forcedTargets)/s.seconds;
        prior=exposure*(flat+m*s.mana+v*s.vita)*s.weaponScale;
        vitaShare=(v*s.vita)/(flat+m*s.mana+v*s.vita||1);
      } else if(weapon==='ghalebs_sword'||weapon==='war_axe'){
        const cleave=weapon==='ghalebs_sword';
        prior=s.swingDps*(cleave?.30:.15)*Math.min(cleave?4:1,Math.max(0,s.nearby-1));
      } else {
        prior=dragonSpecialProc(weapon,s,r,natural,forced);
        if(weapon==='midnight_cutlass'||weapon==='baekhos_fang'&&s.vita>2*s.mana)vitaShare=1;
        if(weapon==='baronial_kagum_xu')vitaShare=.2*s.vita/(.5*s.mana+.2*s.vita);
      }
      const value=empirical('w|'+weapon,prior);
      weapons.set(weapon,{value:value??0,unpriced:value===null,vitaShare});
    }
    const w=weapons.get(weapon), k=kits.get(kitKey);
    const total=empirical('b|'+id,k+w.value);
    const vital=w.value*w.vitaShare + (profile.size>4 && s.vita/2>s.mana?k:0);
    return {total,vital:total*vital/Math.max(1,k+w.value),unpriced:w.unpriced,exact:group.rates.has('b|'+id)};
  };
}
function dragonCandidates(weapons) {
  return weapons.flatMap(weapon=>Object.keys(buildSlots).flatMap(role=>simulatedKits(role).map(kit=>({
    id:dragonBuildId(role,kit,weapon),role,kit,kitKey:kit.join('|'),weapon
  }))));
}
function dragonFitBuilds(arms,profile,budget) {
  for(const a of arms)Object.assign(a,{base:0,vital:0,missing:0,exact:0});
  for(const group of profile.rooms)for(const {r,weight} of dragonWorlds(group,budget)){
    const model=dragonWorldModel(profile,group,r);
    for(const a of arms){
      const v=model(a);
      a.base+=weight*v.total;a.vital+=weight*v.vital;
      if(v.exact)a.exact+=weight;
      if(v.unpriced)a.missing+=weight;
    }
  }
  for(const a of arms){
    a.manaSlope=(a.base-a.vital)/profile.ref.mana;
    a.vitaSlope=a.vital/profile.ref.vita;
  }
}
function dragonScoreRound(arms,profile,gear,budget) {
  dragonFitBuilds(arms,profile,budget);
  for(const a of arms){
    a.score=-Infinity;
    for(const g of gear){
      const score=a.base+a.manaSlope*g.mana+a.vitaSlope*g.vita+g.leaderDelta;
      if(score>a.score){a.score=score;a.gear=g;}
    }
  }
  arms.sort((a,b)=>b.score-a.score||a.missing-b.missing||a.id.localeCompare(b.id));
}
// Per gear set, choose at most one recruit from each weapon family. For each
// seat count, an eleventh partial lineup cannot enter the final ten: the ten
// better ones can all take the same remaining recruits.
function dragonRankLineups(builds,gearSets,seats,limit=10){
  const order=(a,b)=>b.recruit-a.recruit||a.key.localeCompare(b.key);
  const byRoster=new Map();
  // All gear coefficients are nonnegative. Keep any gear that could win on
  // recruit mana, recruit vita, or the leader's change in damage.
  const frontier=[];
  const covers=(a,b)=>a.mana>=b.mana&&a.vita>=b.vita&&a.leaderDelta>=b.leaderDelta;
  for(const gear of gearSets){
    if(frontier.some(other=>covers(other,gear)))continue;
    for(let i=frontier.length-1;i>=0;i--)if(covers(gear,frontier[i]))frontier.splice(i,1);
    frontier.push(gear);
  }
  for(const gear of frontier){
    const families=new Map();
    for(const b of builds){
      const recruit=b.base+b.manaSlope*gear.mana+b.vitaSlope*gear.vita;
      if(!families.has(b.weapon))families.set(b.weapon,[]);
      families.get(b.weapon).push({key:b.id,recruit});
    }
    const choices=[...families.values()].map(f=>f.sort(order).slice(0,limit));
    choices.sort((a,b)=>order(a[0],b[0]));
    const partial=Array.from({length:seats+1},()=>[]);
    partial[0]=[{key:'',ids:[],recruit:0}];
    // If a family ranks below this cut, at least 'limit' as-good replacements
    // remain unused even when the other seats are occupied.
    for(const family of choices.slice(0,seats+limit-1)){
      for(let n=seats;n>=1;n--){
        const next=partial[n].slice();
        for(const prev of partial[n-1])for(const b of family){
          const ids=[...prev.ids,b.key].sort();
          next.push({ids,key:ids.join('~'),recruit:prev.recruit+b.recruit});
        }
        partial[n]=next.sort(order).slice(0,limit);
      }
    }
    for(const row of partial[seats]){
      const score=row.recruit+gear.leaderDelta,old=byRoster.get(row.key);
      if(!old||score>old.score)byRoster.set(row.key,{...row,gear,score});
    }
  }
  return [...byRoster.values()].sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key)).slice(0,limit);
}
function dragonHalving(weapons,profile,options,report) {
  const pairs=dragonHandPairs(), gear=dragonGearChoices(pairs,options,profile.ref);
  const arms=dragonCandidates(weapons), initial=arms.length, steps=[];
  let round=0, finalists, reserves=[];
  do {
    round++;
    const final=arms.length<=20;
    const budget=final?Infinity:2**(round-1);
    dragonScoreRound(arms,profile,gear.all,budget);
    if(round===1){
      const families=new Set();
      for(const a of arms)if(!families.has(a.weapon)){families.add(a.weapon);reserves.push(a);if(reserves.length===profile.size-1)break}
    }
    const kept=Math.min(arms.length,Math.max(10,Math.ceil(arms.length/2)));
    const cutoff=arms[kept-1].score;
    steps.push({round,tested:arms.length,kept,tied:arms.slice(kept).filter(a=>Math.abs(a.score-cutoff)<.01).length});
    finalists=arms.slice(0,10);
    report({round,initial,steps:[...steps],best:finalists,done:final});
    arms.length=kept;
  } while(arms.length>10);
  return {finalists,reserves,gear,steps,initial,gearCount:pairs.count*dragonBestGear.helm.length};
}
function dragonLineupScores(ids,profile,gear) {
  const builds=[...new Set(ids.flat())].map(id=>{
    const [role,...bits]=id.split('|'),weapon=bits.pop();
    return {id,role,kit:bits,kitKey:bits.join('|'),weapon};
  });
  dragonScoreRound(builds,profile,gear,Infinity);
  const byId=new Map(builds.map(a=>[a.id,a]));
  return ids.map(trio=>{
    const members=trio.map(id=>byId.get(id));
    let best=null;
    for(const g of gear){
      const recruit=members.reduce((sum,a)=>sum+a.base+a.manaSlope*g.mana+a.vitaSlope*g.vita,0);
      const score=recruit+g.leaderDelta;
      if(!best||score>best.score)best={score,recruit,gear:g,ids:trio};
    }
    return best;
  });
}
function dragonHoldout(profile){
  if(profile.sourceSize!==profile.size||profile.source.length<2)return null;
  const last=profile.source.at(-1);
  const previous=profile.source.slice(0,-1).filter(h=>h.date<=last.started);
  const training=dragonProfile(previous,profile.size);
  if(!training)return null;
  let error=0,actual=0,compared=0;
  for(const [key,room] of last.rooms){
    const g=training.rooms.find(v=>v.worlds[0].r.key===key);
    if(!g)continue;
    const models=g.worlds.map(({r,weight})=>({model:dragonWorldModel(training,g,r),weight:weight/g.weight}));
    for(const [key,stat] of room.rates){
      if(!key.startsWith('b|')||stat.weight<60000)continue;
      const id=key.slice(2),[role,...rest]=id.split('|'),weapon=rest.pop(),kit=rest;
      const build={id,role,weapon,kit,kitKey:kit.join('|')};
      const expected=models.reduce((n,m)=>n+m.weight*m.model(build).total,0)/training.ref.mana;
      error+=Math.abs(expected*stat.weight-stat.sum);
      actual+=stat.sum;compared++;
    }
  }
  return actual>0?{compared,error:error/actual,date:last.date,hunts:previous.length}:null;
}

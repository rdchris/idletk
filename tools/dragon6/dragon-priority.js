const dragonRules=['boss','highest','lowest','marked','quest'];
function dragonPolicies(prefix=[], available=dragonRules) {
  return [prefix,...available.flatMap(rule=>dragonPolicies([...prefix,rule],available.filter(x=>x!==rule)))];
}
function dragonTarget(mobs,hp,actor,reach,rules) {
  const [x,y,dir]=actor;
  const facing={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]}[dir];
  let best=-1,bestKey;
  for(let i=0;i<mobs.length;i++){
    const [mx,my,,boss,marked,quest]=mobs[i],dx=mx-x,dy=my-y,dist=Math.abs(dx)+Math.abs(dy);
    if(hp[i]<=0||dist>reach)continue;
    const key=[];
    for(const rule of rules){
      if(rule==='highest')key.push(-hp[i]);
      if(rule==='lowest')key.push(hp[i]);
      if(rule==='boss')key.push(boss?0:1);
      if(rule==='quest')key.push(quest?0:1);
      // Finish Marked prefers the lowest current HP among marked targets.
      if(rule==='marked')key.push(marked?0:1,marked?hp[i]:0);
    }
    if(reach===1)key.push(facing&&dx===facing[0]&&dy===facing[1]?0:1);
    key.push(dist);
    let j=0;
    while(bestKey&&j<key.length&&key[j]===bestKey[j])j++;
    if(!bestKey||j<key.length&&key[j]<bestKey[j]){best=i;bestKey=key;}
  }
  return best;
}
function dragonPriorityFrames(profile,options) {
  const frames=[];
  let observedShare=0,knownQuestShare=0,seed=72891;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  for(const group of profile.rooms){
    const saved=group.worlds.flatMap(({r,weight})=>r.frames.map(s=>({frame:s.frame,weight:s.weight/r.ms*weight})))
      .filter(s=>s.frame?.actors?.length===4&&Array.isArray(s.frame.mobs)&&s.weight>0);
    if(saved.length){
      observedShare+=group.weight;
      const total=saved.reduce((n,s)=>n+s.weight,0), count=Math.min(24,saved.length);
      let j=0,sum=saved[0].weight;
      for(let i=0;i<count;i++){
        const at=(i+.5)*total/count;
        while(j+1<saved.length&&at>sum)sum+=saved[++j].weight;
        const original=saved[j].frame;
        if(original.questKnown) knownQuestShare+=group.weight/count;
        const frame=original.questKnown?original:{...original,mobs:original.mobs.map(m=>[...m.slice(0,5),m[5]||random()<options.quest])};
        frames.push({frame,weight:group.weight/count});
      }
      continue;
    }
    const kills=group.worlds.reduce((n,s)=>n+s.r.kills,0);
    const hp=kills?group.worlds.reduce((n,s)=>n+s.r.damage,0)/kills:profile.ref.mana;
    // Legacy ledgers contain hit counts, not individual HP, facing or quest state.
    // Use identical seeded formations for all policies and all competing trios.
    for(let i=0;i<8;i++){
      const dist=group.naturalCount?group.naturalDist:group.forcedDist;
      let q=(i+.5)/8, n=dist.at(-1)[0];
      for(const [value,p] of dist){q-=p;if(q<=0){n=value;break}}
      const mobs=[];
      for(let j=0;j<Math.min(64,Math.round(n));j++){
        const boss=j===0&&random()>options.nonBoss;
        const x=j===0?1:Math.floor(random()*9)-4,y=j===0?0:Math.floor(random()*9)-4;
        mobs.push([x,y,Math.max(1,hp*(boss?4:1)*(.1+.9*random())),boss,random()<options.marked,random()<options.quest]);
      }
      frames.push({frame:{actors:[[0,0,'right'],[1,1,'up'],[-1,0,'right'],[0,-1,'down']],mobs},weight:group.weight/8});
    }
  }
  return {frames,observedShare,knownQuestShare};
}
function dragonGroups(result,profile) {
  const pool=[...result.finalists], groups=new Map();
  for(const a of result.reserves){
    if(new Set(pool.map(b=>b.weapon)).size>=3)break;
    if(!pool.some(b=>b.weapon===a.weapon))pool.push(a);
  }
  function put(ids,source){
    const key=ids.slice().sort().join('~');
    if(!groups.has(key))groups.set(key,{ids:key.split('~'),sources:[]});
    if(!groups.get(key).sources.includes(source))groups.get(key).sources.push(source);
  }
  for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++)for(let k=j+1;k<pool.length;k++){
    const trio=[pool[i],pool[j],pool[k]];
    if(new Set(trio.map(a=>a.weapon)).size===3)put(trio.map(a=>a.id),'Finalist pool');
  }
  if(profile.sourceSize===4)for(const h of profile.source)for(const ids of h.lineups.values())put(ids,'Recorded lineup');
  return [...groups.values()];
}
function dragonVolley(ids,ref){
  // A repeatable unit of comparison: one base attack for each member and one
  // eligible primary strike for kits that have one. Room-wide effects have no target choice.
  const swing=ref.wakeHit, volley=[{slot:0,reach:9,amount:swing}];
  ids.forEach((id,i)=>{
    const [role,...parts]=id.split('|'),slot=i+1;
    const weapon=parts.at(-1),model=huntWeaponModels[weapon]||dragonAdditionalWeapons[weapon],def=weaponData[weapon];
    let primaryProc=0;
    if(model?.[2]===1 && def?.chance>0){
      const counts=huntProcCounts(def,1/Math.max(.1,ref.swings),ref.forceSec,ref.seconds);
      primaryProc=counts.natural*(model[0]*ref.mana+model[1]*ref.vita+(model[3]||0))*ref.weaponScale/(Math.max(.1,ref.swings)*ref.seconds);
    }
    volley.push({slot,reach:1,amount:swing+primaryProc});
    const moves=new Set(parts.slice(0,3));
    if(role==='rogue')volley.push({slot,reach:4,amount:ref.mana*.675*ref.skillScale});
    for(const [name,coef,reach] of [['Hellfire',.3,8],['Son-Kal',1.315,1],['Desperate Attack',.825,1],['Lethal Strike',.5625,1]]){
      if(moves.has(name))volley.push({slot,reach,amount:coef*ref.mana*ref.skillScale});
    }
  });
  return volley;
}
function dragonReplayPolicy(volley,frames,rules) {
  let damage=0,kills=0,bossDamage=0,questKills=0;
  for(const {frame,weight} of frames){
    const hp=frame.mobs.map(m=>m[2]);
    const cycles=4;
    for(let cycle=0;cycle<cycles;cycle++)for(const shot of volley){
      const target=dragonTarget(frame.mobs,hp,frame.actors[shot.slot],shot.reach,rules);
      if(target<0)continue;
      const hit=Math.min(hp[target],shot.amount);
      const w=weight/cycles;
      hp[target]-=hit;damage+=w*hit;
      if(!hp[target]){kills+=w;if(frame.mobs[target][5])questKills+=w}
      if(frame.mobs[target][3])bossDamage+=w*hit;
    }
  }
  return {rules,damage,kills,bossDamage,questKills};
}

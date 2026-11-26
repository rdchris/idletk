// Group editions for display, while keeping enhancement fixed in matched swaps.
function tierFamily(id){
  const base=id.toLowerCase().replace(/[’']/g,'').replace(/[ -]+/g,'_')
    .replace(/^(?:(?:il|ee|sam|sa)_san_|enchanted_)+/,'').replace(/(?:_p+|\++)$/,'');
  return weaponAliases[base]||base;
}
function tierQuality(id){
  const rank=id.toLowerCase().replace(/[ -]+/g,'_').match(/^(?:(?:il|ee|sam|sa)_san_|enchanted_)+/);
  const plus=id.match(/(?:_(p+)|(\++))$/);
  return [rank?.[0]||'',plus?(plus[1]||plus[2]).length:0];
}
function tierEffect(id){
  const base=tierFamily(id);
  return Object.hasOwn(weaponData,base)||Object.hasOwn(weaponJudgments,base)?base:'';
}
function tierKey(kind,id){return JSON.stringify([kind,id])}
function tierLabel(score){return score>=.95?'S':score>=.85?'A':score>=.70?'B':score>=.50?'C':'D'}
function makeTierStudy({room='',basis='actor',weaponBasis='party',heldSettings=heldDefaults,heldActual={},now=Date.now(),asOf=Infinity}={}){
  const catalog=new Map(),cohorts=new Map(),rooms=new Set(),axeHunts=new Set();let excluded=0;
  const entry=(kind,id,label,role='')=>{
    const k=tierKey(role||kind,id);
    if(label&&catalog.has(k))catalog.get(k).label=label;
    if(!catalog.has(k))catalog.set(k,{kind,id,role,label:label||readableItem(id),hunts:0,damage:0,ms:0,natural:0,forced:0,direct:0,casts:0,scores:[],bestRepeat:0,early:null});
    return catalog.get(k);
  };
  function registerWeapon(id,label){
    const family=tierFamily(id);
    if(nonWeapons.has(family))return;
    if(family!==id)label=undefined;
    id=family;
    for(const role of roleOrder){
      if(role==='bag'&&!legendaryWeapons.has(tierEffect(id)||id))continue;
      entry('Weapon',id,label,role);
    }
  }
  for(const [id,label] of tierCatalog.Weapon)registerWeapon(id,label);
  for(const id of [...Object.keys(weaponData),...Object.keys(heldSwaps)])registerWeapon(id);
  for(const [id,label] of tierCatalog.Skill)entry('Skill',id,label);
  let active,rows=[];
  function process(){
    if(!rows.length)return;
    if(Number.isFinite(asOf)&&(rows.some(r=>r.date>asOf)||(!rows.some(r=>r.finished)&&rows.some(r=>!r.date||r.date>asOf-90000)))){rows=[];return}
    const finished=rows.some(r=>r.finished)||rows.every(r=>r.date&&r.date<now-90000);
    const segmentActors=new Map(),totals=new Map(),seen=new Set(),perHunt=new Map();
    for(const r of rows){const segment=r.segment||r.id.slice(0,-(r.actor.length+1));if(!segmentActors.has(segment))segmentActors.set(segment,[]);segmentActors.get(segment).push(r);totals.set(segment,(totals.get(segment)||0)+r.damage)}
    for(const r of rows){
      if(r.source!=='Capture'||['Troops','Spirits','Shared venom'].includes(r.actor))continue;
      const kit=(r.kit||'').split(' / ').filter(Boolean).sort(),item=r.weapon;
      const equipped=item&&item!=='Unknown weapon'&&!item.startsWith('Effect · ');
      const family=equipped?tierFamily(item):'',base=equipped?tierEffect(item):'';
      const procIds=Object.keys(r.stats?.procs||{}).filter(k=>k.includes('|')).map(k=>k.split('|')[1]);
      const conflict=equipped&&procIds.some(id=>tierFamily(id)!==family&&!r.stats?.bags?.[id]);
      const known=equipped&&!conflict;
      if(equipped&&!catalog.has(tierKey('held',family)))registerWeapon(item);
      for(const k of kit)entry('Skill',k,k);
      const skillRows=r.stats?.skills||{};
      const observed=Object.keys(skillRows).filter(n=>!n.startsWith('Skill support · ')&&!n.startsWith('Weapon support · ')&&!n.startsWith('Weapon · ')&&!n.startsWith('proc:')&&!['Unattributed recruit damage','Swing modifier','Swing / on-hit','Other sources','Unattributed','Venom tick · shared source'].includes(n));
      for(const k of observed)entry('Skill',k,k);
      if(r.room)rooms.add(r.room);
      if(!finished||!r.duration||(room&&room!==r.room))continue;
      if(conflict){excluded++;continue}
      if(base==='white_moon_axe')axeHunts.add(r.hunt);
      const cap=stableMana(r),segment=r.segment||r.id.slice(0,-(r.actor.length+1));
      function measure(kind,id,rest,eligible,role=''){
        const e=entry(kind,id,undefined,role),key=tierKey(role||kind,id);
        if(!seen.has(key)){seen.add(key);e.hunts++}
        e.ms+=r.duration;e.damage+=r.damage;
        if(kind==='Weapon'){e.support=(e.support||0)+(skillRows['Weapon support · '+(base||item).replaceAll('_',' ')]?.damage||0);e.natural+=r.stats?.procs?.natural?.damage||0;e.forced+=r.stats?.procs?.forced?.damage||0}
        else{e.direct+=skillRows[id]?.damage||0;e.casts+=skillRows[id]?.casts||0}
        if(!eligible||!(cap>0)||!r.room||!r.size||r.lfg!==6)return;
        let peerDamage=0,peerSetup='';
        const metric=role?weaponBasis:basis;
        if(role||metric==='allies'){
          if(kind!=='Weapon'||(metric==='allies'&&r.size<2))return;
          const members=segmentActors.get(segment).filter(m=>m.actor!==r.actor&&!['Troops','Spirits','Shared venom'].includes(m.actor));
          if(members.length!==r.size-1||members.some(m=>!m.weapon||m.weapon==='Unknown weapon'||m.weapon.startsWith('Effect · ')))return;
          peerSetup=JSON.stringify(members.map(m=>[m.actor,m.weapon,m.kit||'']).sort((a,b)=>a[0].localeCompare(b[0])));
          for(const m of members){
            // Captures from before support accounting already store the original hitter's damage.
            if(metric==='allies'&&m.rawDamage==null&&Object.keys(m.stats?.skills||{}).some(k=>k.startsWith('Weapon support · ')))return;
            peerDamage+=m.rawDamage??m.damage;
          }
        }
        const context=JSON.stringify([role||kind,r.actor,r.room,r.lineup||'',r.size,role==='held'&&r.heldControl?r.heldControl:cap,rest,peerSetup]);
        const token=JSON.stringify([context,id]);let v=perHunt.get(token);
        if(!v){v={context,id,kind,role,ms:0,damage:0,actor:r.actor,room:r.room,cap};perHunt.set(token,v)}
        v.ms+=r.duration;v.damage+=metric==='allies'?peerDamage:metric==='party'?totals.get(segment):metric==='direct'?(skillRows[id]?.damage||0):r.damage;
      }
      const role=ratingRole(r);
      if(known&&role&&!nonWeapons.has(item))measure('Weapon',family,[kit,role==='held'&&r.heldControl?'equipped':tierQuality(item)],true,role);
      for(const skill of new Set([...kit,...observed]))measure('Skill',skill,basis==='direct'?[item,...kit]:[item,...kit.filter(k=>k!==skill)],known&&(basis==='direct'?skillRows[skill]?.damage>0:kit.includes(skill)));
    }
    for(const v of perHunt.values()){
      if(v.ms<60000)continue;
      if(!cohorts.has(v.context))cohorts.set(v.context,new Map());
      const options=cohorts.get(v.context),sample=options.get(v.id)||{...v,ms:0,damage:0,n:0,samples:[]};
      sample.samples.push({hunt:active,start:rows[0]?.started||0,dps:v.damage*1000/v.ms});sample.ms+=v.ms;sample.damage+=v.damage;sample.n++;options.set(v.id,sample)
    }
    rows=[];
  }
  return {catalog,rooms,entry,add(r){if(r.hunt!==active){process();active=r.hunt}rows.push(r)},finish(){
    process();
    for(const options of cohorts.values()){
      const all=[...options.values()].map(s=>({...s,dps:s.damage*1000/s.ms})).sort((a,b)=>b.dps-a.dps);
      for(const v of all){
        const e=entry(v.kind,v.id,undefined,v.role),peer=all.find(x=>x.id!==v.id);e.bestRepeat=Math.max(e.bestRepeat,v.n);
        if(peer&&(!e.early||Math.min(v.n,peer.n)>Math.min(e.early.v.n,e.early.peer.n)))e.early={v,peer};
      }
      const peers=all.filter(s=>s.n>=3);
      if(peers.length<2||!peers[0].dps)continue;
      for(const v of peers){
        const peer=v===peers[0]?peers[1]:peers[0];
        entry(v.kind,v.id,undefined,v.role).scores.push({value:v.dps/peers[0].dps,v,peer})
      }
    }
    for(const e of catalog.values()){
      e.scores.sort((a,b)=>a.value-b.value);const n=e.scores.length;
      if(e.role)e.prior=roleVerdict(e,e.role,heldSettings,heldActual[e.id]);
      if(n){e.score=(e.scores[(n-1)>>1].value+e.scores[n>>1].value)/2;e.tier=tierLabel(e.score)}
      else if(e.prior?.grade){e.tier=e.prior.grade;e.score=e.prior.projection?.score}
    }
    return {catalog,rooms,axeHunts:axeHunts.size,excluded};
  }};
}

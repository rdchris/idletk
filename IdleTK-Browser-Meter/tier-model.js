// Group editions for display, while keeping enhancement fixed in matched swaps.
function tierFamily(id){
  const base=id.toLowerCase().replace(/[’']/g,'').replace(/[ -]+/g,'_')
    .replace(/^(?:(?:il|ee|sam|sa|oh|yuk|chil|pal|gu|sip)_san_|enchanted_)+/,'').replace(/(?:_p+|\++)$/,'');
  return weaponAliases[base]||base;
}
function tierQuality(id){
  const rank=id.toLowerCase().replace(/[ -]+/g,'_').match(/^(?:(?:il|ee|sam|sa|oh|yuk|chil|pal|gu|sip)_san_|enchanted_)+/);
  const plus=id.match(/(?:_(p+)|(\++))$/);
  return [rank?.[0]||'',plus?(plus[1]||plus[2]).length:0];
}
function tierEffect(id){
  const base=tierFamily(id);
  return Object.hasOwn(weaponData,base)||Object.hasOwn(weaponJudgments,base)?base:'';
}
function tierKey(kind,id){return JSON.stringify([kind,id])}
function tierLabel(score){return score>=.95?'S':score>=.85?'A':score>=.70?'B':score>=.50?'C':'D'}
// The published recommendation uses the same fixed assumptions in the archive and the end-of-hunt report.
function weaponRecommendation(entry){
  if(entry.tier)return {grade:entry.tier,source:entry.observedGrade?'Observed':'Matched',score:entry.score};
  const prior=entry.prior;
  if(prior?.grade)return {grade:prior.grade,source:'Predicted',score:prior.score??prior.projection?.score};
  // Some held effects have a known payoff in packs but no numeric coefficient in the swap model.
  const judgment=entry.role==='held'&&weaponJudgments[prior?.effect];
  if(judgment&&judgment[0][0]!=='-')return {grade:judgment[0][0],source:'Predicted',qualitative:true};
  return {source:'Unrated'};
}
// Skill buckets partition credited damage. Proc counters describe many of the same hits.
const tierPassives={
  'pas:echo':'archmagus_staff','pas:war_drum':'hand_drum','pas:escort':'demented_lance',
  'pas:thornbloom':'ardent_spear','pas:high_tide':'sea_staff','Cleave':'ghalebs_sword','Radiance':'life_lance','Leaf charge':'spectral_leaf'};
function tierWeaponBucket(label){
  const match=/^(Weapon support · |Weapon · |proc:)(.+)$/.exec(label);
  const source=match?.[2]||(Object.hasOwn(tierPassives,label)?tierPassives[label]:null);
  return source?{id:tierFamily(source),support:match?.[1]==='Weapon support · '}:null;
}
function weaponCredit(r,id,slot){
  if(!r.stats?.skills||!Number.isFinite(archivedSupportDamage(r)))return null;
  let direct=0,support=0,hasSupportSource=false;
  for(const [label,row] of Object.entries(r.stats.skills)){
    // The swing identifies the recipient. Only the source-tagged Leaf support bucket identifies the provider.
    if(label==='Leaf charge')continue;
    const bucket=tierWeaponBucket(label);
    if(bucket?.id!==id)continue;
    if(!Number.isFinite(row.damage)||row.damage<0)return null;
    const attributed=slot?Object.values(row.slots||{}).reduce((sum,amount)=>sum+amount,0):row.damage;
    if(attributed!==row.damage||(slot&&row.slots?.unknown>0))return null;
    const damage=slot?(row.slots?.[slot]??0):row.damage;
    if(bucket.support){support+=damage;hasSupportSource=true}else direct+=damage;
  }
  // A cast or a swing during Vanish alone cannot establish the damage added by the buff.
  return {direct,support,...(id==='do'&&!hasSupportSource&&{missingBuff:true})};
}
function relicSwapControl(row,items,family){
  let equipment;
  try{equipment=JSON.parse(row.heldControl)}catch{/* Legacy capture uses bag items only. */}
  const exact=Array.isArray(equipment?.[4]);
  const relics=exact?equipment[4]:items;
  const slot=relics.findIndex(item=>typeof item==='string'&&tierFamily(item)===family);
  if(slot<0)return null;
  const coRelics=[...relics];coRelics[slot]=null;
  return exact?[...equipment.slice(0,4),coRelics,...equipment.slice(5)]:coRelics;
}
function positionLabel(p){
  if(p.slot==='hand')return 'Worn hand';
  if(p.slot==='main')return 'Main hand';
  if(p.slot==='unknown')return 'Slot unknown';
  return (p.slot==='bag'?'Bag ':'Companion ')+(p.number||'?');
}
function weaponPositions(r,id,role){
  const slot=role==='held'?'main':role==='bag'?'bag':'recruit';
  return Object.values(r.stats?.positions||{}).filter(p=>p.family===id&&p.slot===slot);
}
function addPositionEvidence(entry,positions){
  for(const p of positions){
    const label=positionLabel(p);
    const total=(entry.positions??={})[label]??={damage:0,turns:0,denied:0,lost:0,targets:0};
    for(const k of Object.keys(total))total[k]+=p[k];
  }
}
// Compare each pair at the lower surviving fraction. Only discount the
// better-exposed eruption damage. Keep natural and support credit intact.
// With no usable baseline, withhold this comparison instead of grading a zero.
function orderDiscounts(pair){
  const turns=pair.map(m=>m.positions||[]);
  if(!turns.some(rows=>rows.some(p=>p.lost)))return [0,0];
  if(turns.some(rows=>rows.length!==1))return null;
  const [a,b]=turns.map(rows=>rows[0]);
  if(a.turns!==b.turns||!a.turns||[a,b].some((p,i)=>!p.number||p.fired<2||p.targets<3||
    !Number.isFinite(p.forced)||p.forced<=0||p.forced>pair[i].direct))return null;
  const exposure=[a,b].map(p=>p.targets/(p.targets+p.lost));
  const common=Math.min(...exposure);
  return [a,b].map((p,i)=>p.forced*(1-common/exposure[i]));
}
// Compare only shared intervals. Each hunt gets one vote per family.
function recordRecruitComparisons(segments,hunt,started){
  const pairs=new Map();
  for(const members of segments.values()){
    const counts=new Map();
    for(const m of members)counts.set(m.entry,(counts.get(m.entry)||0)+1);
    const unique=members.filter(m=>counts.get(m.entry)===1);
    for(let i=0;i<unique.length;i++){
      const a=unique[i];
      for(const b of unique.slice(i+1)){
        if(a.entry.role!==b.entry.role||a.ms!==b.ms||a.room!==b.room||a.lineup!==b.lineup||a.size!==b.size)continue;
        const ordered=a.entry.id<b.entry.id?[a,b]:[b,a];
        const discounts=orderDiscounts(ordered);
        if(!discounts){
          for(const member of ordered)member.entry.orderSkipped=(member.entry.orderSkipped||0)+1;
          continue;
        }
        const key=JSON.stringify([a.entry.role,...ordered.map(m=>m.entry.id)]);
        if(!pairs.has(key))pairs.set(key,{ms:0,sides:ordered.map(m=>({entry:m.entry,direct:0,support:0,discount:0}))});
        const pair=pairs.get(key);pair.ms+=a.ms;
        ordered.forEach((m,index)=>{pair.sides[index].direct+=m.direct;pair.sides[index].support+=m.support;pair.sides[index].discount+=discounts[index]});
      }
    }
  }
  const bestPeer=new Map();
  for(const {ms,sides} of pairs.values()){
    if(ms<60000)continue;
    sides.forEach((own,i)=>{
      const peer=sides[1-i],damage=own.direct+own.support,peerDamage=peer.direct+peer.support;
      if(!peerDamage)return;
      const relative=(damage-own.discount)/(peerDamage-peer.discount),previous=bestPeer.get(own.entry);
      if(!previous||relative<previous.relative||(relative===previous.relative&&ms>previous.ms))
        bestPeer.set(own.entry,{relative,value:Math.min(1,relative),ms,direct:own.direct,support:own.support,discount:own.discount,peerDiscount:peer.discount,peer:peer.entry.id,peerDamage});
    });
  }
  for(const [entry,sample] of bestPeer)(entry.fieldSamples??=[]).push({...sample,hunt,started});
}
function makeTierStudy({room='',basis='actor',testGroup='all',heldSettings=heldDefaults,heldActual={},now=Date.now(),asOf=Infinity}={}){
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
      entry('Weapon',id,label,role);
    }
  }
  for(const [id,label] of tierCatalog.Weapon)registerWeapon(id,label);
  for(const id of [...Object.keys(weaponData),...Object.keys(heldSwaps)])registerWeapon(id);
  for(const [id,label] of tierCatalog.Skill)entry('Skill',id,label);
  let active,buffer=[],latestStart=0;
  const pending=[],snapshotHunts=new Map();
  function process(rows,closedByLaterCapture){
    const ended=rows.some(r=>r.finished||r.huntComplete);
    if(Number.isFinite(asOf)&&(rows.some(r=>r.date>asOf)||(!ended&&rows.some(r=>!r.date||r.date>asOf-90000))))return;
    const finished=ended||rows.every(r=>r.date&&r.date<now-90000);
    const segmentActors=new Map(),totals=new Map(),seen=new Set(),perHunt=new Map(),recruits=new Map(),observations=new Map();
    for(const r of rows){const segment=r.segment||r.id.slice(0,-(r.actor.length+1));if(!segmentActors.has(segment))segmentActors.set(segment,[]);segmentActors.get(segment).push(r);totals.set(segment,(totals.get(segment)||0)+r.damage)}
    for(const r of rows){
      if(['Troops','Spirits','Shared venom'].includes(r.actor))continue;
      const kit=(r.kit||'').split(' / ').filter(Boolean).sort(),item=r.weapon;
      const equipped=item&&item!=='Unknown weapon'&&!item.startsWith('Effect · ');
      const family=equipped?tierFamily(item):'',base=equipped?tierEffect(item):'';
      const procIds=Object.keys(r.stats?.procs||{}).filter(k=>k.includes('|')).map(k=>k.split('|')[1]);
      if(r.role!=='Player'&&r.activeProc)procIds.push(r.activeProc);
      const conflict=equipped&&procIds.some(id=>tierFamily(id)!==family&&!r.stats?.bags?.[id]);
      const known=equipped&&!conflict;
      if(equipped&&!catalog.has(tierKey('held',family)))registerWeapon(item);
      for(const k of kit)entry('Skill',k,k);
      const skillRows=r.stats?.skills||{};
      const observed=Object.keys(skillRows).filter(n=>!n.startsWith('Skill support · ')&&!n.startsWith('Weapon support · ')&&!n.startsWith('Weapon · ')&&!n.startsWith('proc:')&&!n.includes(' + ')&&!['Basic swing','Inspire chorus','Ultimate Tornado','Vanish','Unattributed recruit damage','Swing modifier','Swing / on-hit','Other sources','Unattributed','Venom tick · shared source'].includes(n));
      for(const k of observed)entry('Skill',k,k);
      if(!finished||!(archiveDamageMs(r)>0)||!Number.isFinite(r.damage))continue;
      if(r.room)rooms.add(r.room);
      if(room&&room!==r.room)continue;
      if(conflict){excluded++;continue}
      if(base==='white_moon_axe')axeHunts.add(r.hunt);
      const cap=stableMana(r),segment=r.segment||r.id.slice(0,-(r.actor.length+1));
      function measure(kind,id,rest,eligible,role='',slot){
        const e=entry(kind,id,undefined,role),key=tierKey(role||kind,id);
        const raid=r.size>4||/raid/i.test([r.room,r.roomName,r.cave].join(' '));
        if(role&&(!(ended||closedByLaterCapture)||!(r.size>=2)||(testGroup!=='all'&&(raid?'raid':'group')!==testGroup)))return;
        if(!seen.has(key)){seen.add(key);e.hunts++}
        e.ms+=r.duration;e.damage+=r.damage;
        const credit=role?weaponCredit(r,id,slot):null;
        const positions=role?weaponPositions(r,id,role):[];
        if(role)addPositionEvidence(e,positions);
        if(kind==='Weapon'){
          if(credit){e.direct+=credit.direct;e.support=(e.support||0)+credit.support}
          e.natural+=r.stats?.procs?.natural?.damage||0;e.forced+=r.stats?.procs?.forced?.damage||0;
        }else{e.direct+=skillRows[id]?.damage||0;e.casts+=skillRows[id]?.casts||0}
        if(role&&!credit&&!(role==='held'&&slot&&Number.isFinite(archivedSupportDamage(r))))return;
        if(role){
          const tracksSupport=Number.isFinite(r.rawDamage)||Number.isFinite(r.supportDamage)||Object.keys(skillRows).some(k=>/^(Weapon|Skill) support · /.test(k));
          if(credit){
            const coverage=!tracksSupport?'directOnly':credit.missingBuff?'unmeasuredBuff':'recorded',obsKey=JSON.stringify([key,r.actor,coverage]);
            if(!observations.has(obsKey))observations.set(obsKey,{entry:e,coverage,ms:0,direct:0,support:0});
            const obs=observations.get(obsKey);
            obs.ms+=r.duration;obs.direct+=credit.direct;obs.support+=credit.support;
          }
          if(!tracksSupport||(credit?.missingBuff&&role!=='held'))return;
          if((role==='four'||role==='raid')&&r.room){
            if(!recruits.has(segment))recruits.set(segment,[]);
            recruits.get(segment).push({entry:e,ms:r.duration,room:r.room,lineup:r.lineup,size:r.size,positions,...credit});
          }
        }
        // A complete wipe before the weapon's turn provides no measured
        // eruption baseline even if another weapon occupied this same slot.
        if(positions.some(p=>p.lost&&!p.fired))return;
        if(!eligible||!(cap>0)||!r.room||!r.size||r.lfg!==6)return;
        // Held stats also change ordinary hits. A controlled swap keeps progression, other gear,
        // bag and autocasts fixed while allowing the weapon to change equipped mana and vita.
        if(role==='held'&&!r.heldControl)return;
        let peerDamage=0,peerSetup='';
        const metric=role?'weapon':basis;
        if(role||metric==='allies'){
          if(kind!=='Weapon'||(metric==='allies'&&r.size<2))return;
          const members=segmentActors.get(segment).filter(m=>m.actor!==r.actor&&!['Troops','Spirits','Shared venom'].includes(m.actor));
          if(members.length!==r.size-1||members.some(m=>!m.weapon||m.weapon==='Unknown weapon'||m.weapon.startsWith('Effect · ')))return;
          // Keep the complete formation fixed for matched swaps. Old
          // checkpoints without order remain comparable only with one another.
          peerSetup=JSON.stringify(members.map(m=>[m.actor,m.weapon,m.kit||'',m.position??null]).sort((a,b)=>a[0].localeCompare(b[0])));
          for(const m of members){
            // Captures from before support accounting already store the original hitter's damage.
            if(metric==='allies'&&m.rawDamage==null&&Object.keys(m.stats?.skills||{}).some(k=>k.startsWith('Weapon support · ')))return;
            peerDamage+=m.rawDamage??m.damage;
          }
        }
        // A physical Sentry map may serve several cave tiers.
        const cave=(r.cave||'').trim().toLowerCase().replace(/[_\s]+/g,' ').replace(/([a-z])(\d+)$/, '$1 $2');
        const context=JSON.stringify([role||kind,r.actor,r.room,cave,r.lineup||'',r.size,raid,role==='held'&&r.heldControl?r.heldControl:cap,rest,peerSetup,role?r.position??null:null]);
        const token=JSON.stringify([context,id]);let v=perHunt.get(token);
        if(!v){v={context,id,kind,role,ms:0,damage:0,direct:0,support:0,partyDamage:0,actor:r.actor,room:r.room,cave:r.cave,cap};perHunt.set(token,v)}
        if(credit){v.direct+=credit.direct;v.support+=credit.support}
        if(role)v.partyDamage+=totals.get(segment);
        v.ms+=r.duration;
        if(role==='held'||metric==='party')v.damage+=totals.get(segment);
        else if(credit)v.damage+=credit.direct+credit.support;
        else v.damage+=metric==='allies'?peerDamage:metric==='direct'?(skillRows[id]?.damage||0):r.damage;
      }
      const role=ratingRole(r);
      const timedRelics=Object.entries(r.stats?.bags||{});
      const relics=role==='held'?(recordedBagItems(r,true)??timedRelics.map(([key])=>key)):[];
      const bagFamilies=relics.map(tierFamily);
      if(known&&role&&!nonWeapons.has(family))measure('Weapon',family,
        [kit,role==='held'&&r.heldControl?'equipped':tierQuality(item)],true,role,bagFamilies.includes(family)?'main':undefined);
      if(known&&role==='held'){
        for(const id of new Set(bagFamilies)){
          if(nonWeapons.has(id)||!timedRelics.some(([key,stats])=>tierFamily(key)===id&&stats.ms>=.95*r.duration))continue;
          const rest=relicSwapControl(r,relics,id);
          const single=bagFamilies.filter(key=>key===id).length===1;
          measure('Weapon',id,[kit,item,rest],rest!==null&&single&&r.bagReading!==null,'bag',id===family?'bag':undefined);
        }
      }
      for(const skill of new Set([...kit,...observed]))measure('Skill',skill,basis==='direct'?[item,...kit]:[item,...kit.filter(k=>k!==skill)],known&&(basis==='direct'?skillRows[skill]?.damage>0:kit.includes(skill)));
    }
    for(const v of perHunt.values()){
      if(v.ms<60000)continue;
      if(!cohorts.has(v.context))cohorts.set(v.context,new Map());
      const options=cohorts.get(v.context),sample=options.get(v.id)||{...v,ms:0,damage:0,direct:0,support:0,partyDamage:0,n:0,samples:[]};
      sample.samples.push({hunt:rows[0].hunt,start:rows[0]?.started||0,dps:v.damage*1000/v.ms});sample.direct+=v.direct;sample.support+=v.support;sample.partyDamage+=v.partyDamage;sample.ms+=v.ms;sample.damage+=v.damage;sample.n++;options.set(v.id,sample)
    }
    const counted=new Set();
    for(const {entry,coverage,ms,direct,support} of observations.values()){
      if(ms<60000)continue;
      const total=entry[coverage]??={hunts:0,ms:0,direct:0,support:0};
      if(!counted.has(total)){counted.add(total);total.hunts++}
      total.ms+=ms;total.direct+=direct;total.support+=support;
    }
    recordRecruitComparisons(recruits,rows[0].hunt,rows[0].started);
  }
  function flush(){
    if(!buffer.length)return;
    const rows=buffer;buffer=[];
    if(rows.some(r=>r.finished||r.huntComplete)){process(rows,false);return}
    // Some older versions never wrote an end marker. A later capture with a
    // distinct start proves that the old checkpoint is no longer live.
    const end=rows.reduce((last,r)=>Math.max(last,r.date||0,r.started||0),0);
    if(end&&end<latestStart)process(rows,true);
    else pending.push({rows,end});
  }
  return {catalog,rooms,entry,add(r){
    if(r.source==='Legacy snapshot'&&!room&&testGroup==='all'){
      // Named snapshots can overlap each other or a capture. Preserve sightings
      // by family only; their damage and time must never enter a scored sample.
      for(const [label,row] of Object.entries(r.stats?.skills||{})){
        const bucket=tierWeaponBucket(label);
        if(!bucket||!(row.damage>0)||nonWeapons.has(bucket.id))continue;
        if(!snapshotHunts.has(bucket.id))snapshotHunts.set(bucket.id,new Set());
        snapshotHunts.get(bucket.id).add(r.hunt);
      }
    }
    if(r.source!=='Capture')return;
    if(r.started>latestStart&&r.started<=asOf)latestStart=r.started;
    if(r.hunt!==active){flush();active=r.hunt}buffer.push(r)
  },finish(){
    flush();
    for(const {rows,end} of pending)process(rows,end>0&&end<latestStart);
    pending.length=0;
    for(const id of snapshotHunts.keys())registerWeapon(id);
    for(const options of cohorts.values()){
      const all=[...options.values()].map(s=>({...s,dps:s.damage*1000/s.ms})).sort((a,b)=>b.dps-a.dps);
      for(const v of all){
        const e=entry(v.kind,v.id,undefined,v.role),peer=all.find(x=>x.id!==v.id);e.bestRepeat=Math.max(e.bestRepeat,v.n);
        if(peer&&(!e.early||Math.min(v.n,peer.n)>Math.min(e.early.v.n,e.early.peer.n)))e.early={v,peer};
      }
      const peers=all.filter(s=>s.n>=3&&(!s.role||s.damage>0));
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
      else if(e.fieldSamples?.length>=3&&e.fieldSamples.some(s=>s.direct+s.support>0)){
        e.fieldSamples.sort((a,b)=>a.value-b.value);
        const last=e.fieldSamples.length-1;
        e.score=(e.fieldSamples[last>>1].value+e.fieldSamples[(last+1)>>1].value)/2;
        e.tier=tierLabel(e.score);e.observedGrade=true;
      }

    }
    return {catalog,rooms,snapshotHunts,axeHunts:axeHunts.size,excluded};
  }};
}

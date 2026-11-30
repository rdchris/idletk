// Cross-window lock and a hunt-specific receipt keep retries and duplicate end events idempotent.
const cycleKey='tier-cycle-v1';
const tierReviewMetric='automatic-weapon-tiers-v2';
async function tierRecord(id){
  let result;
  await transact('reviews','readonly',s=>{const q=s.get(id);q.onsuccess=()=>{result=q.result}});
  return result;
}
function compareTierRatings(before,after,huntId){
  const changes=[];
  for(const [key,entry] of after.catalog){
    const prior=before.catalog.get(key);
    const old=entry.role?weaponRecommendation(prior||{role:entry.role,prior:entry.prior}):{grade:prior?.tier};
    const current=entry.role?weaponRecommendation(entry):{grade:entry.tier};
    const previous=old.grade||'Unrated',next=current.grade||'Unrated';
    const confirmed=entry.role&&old.source==='Predicted'&&!!entry.tier;
    if(previous===next&&!confirmed)continue;
    const match=entry.scores?.[Math.floor(entry.scores.length/2)];
    const metric=entry.role?'weapon contribution DPS':'wearer DPS';
    const f=n=>Math.round(n).toLocaleString();
    let reason='';
    if(match){
      const {v,peer}=match;
      const former=Number.isFinite(prior?.score)?(prior.score*100).toFixed(1)+'% previously':'previously based on '+(prior?.tier?'matched tests':'insufficient comparisons');
      reason='Median relative '+metric+' reached '+(entry.score*100).toFixed(1)+'% of the best matched option ('+former+'), in the '+next+' band. In '+caveLabel(v.room,v.cave)+' on '+v.actor+', '+entry.label+' averaged '+f(v.dps)+' '+metric+' over '+v.n+' hunts versus '+f(peer.dps)+' for '+readableItem(peer.id)+' over '+peer.n+'.';
    }else if(entry.observedGrade){
      reason='In '+entry.fieldSamples.length+' group or raid hunts, median weapon contribution was '+(entry.score*100).toFixed(1)+'% of the leading recruit weapon over shared combat time. That falls in the '+next+' band. Wearers and kits can differ.';
      const sample=entry.fieldSamples.find(s=>s.hunt===huntId);
      if(sample)reason+=' This hunt averaged '+f((sample.direct+sample.support)*1000/sample.ms)+' weapon DPS against '+f(sample.peerDamage*1000/sample.ms)+' for '+readableItem(sample.peer)+' over '+(sample.ms/60000).toFixed(1)+' shared minutes.';
    }else reason=current.source==='Predicted'?'The mechanics prediction applies until comparable hunts establish a measured grade.':'The available comparisons no longer establish a grade.';
    changes.push({kind:entry.kind,id:entry.id,role:entry.role,label:entry.label,name:(entry.role?weaponRoles[entry.role]+' · ':'')+entry.label,
      previous,next,source:current.source,previousSource:old.source,reason});
  }
  return changes;
}
async function restoredTierCycle(){
  for(;;){
    const marker=await tierRecord('restore-pending');
    if(!marker)return tierRecord(cycleKey);
    const captures=new Map();
    await visitEvidenceIndex('hunt',null,row=>{
      if(row.source!=='Capture')return;
      const hunt=captures.get(row.hunt)||{id:row.hunt,start:Infinity,end:0,timed:false,complete:false};
      hunt.start=Math.min(hunt.start,row.started||row.date||0);
      hunt.end=Math.max(hunt.end,row.date||0);
      hunt.complete||=row.huntComplete===true;
      hunt.timed||=row.duration>0;
      captures.set(row.hunt,hunt);
    });
    const hunts=[...captures.values()].filter(h=>h.complete&&h.timed).sort((a,b)=>a.end-b.end||a.id.localeCompare(b.id));
    const excludedIds=await excludedHuntKeys();
    const cycle=hunts.length?{id:cycleKey,count:hunts.length,pending:hunts.slice(-1).map(({id,end})=>({id,end})),
      asOf:Math.max(0,hunts[0].start-1),excludedIds,excludedCount:excludedIds.length}:null;
    let committed=false;
    await transact('reviews','readwrite',store=>{
      const check=store.get(marker.id);
      check.onsuccess=()=>{
        if(check.result?.version!==marker.version)return;
        store.clear();
        for(const hunt of hunts)store.put({id:'tier-receipt:'+hunt.id});
        if(cycle)store.put(cycle);
        committed=true;
      };
    });
    if(committed)return cycle;
  }
}
// Rebuild the old review cadence only when a newly excluded hunt had a completion receipt.
async function eligibleTierCycle(){
  const cycle=await restoredTierCycle();
  if(!cycle)return null;
  const excluded=await excludedHuntKeys();
  if((cycle.excludedCount||0)===excluded.length)return cycle;
  const previous=new Set(cycle.excludedIds||[]),added=excluded.filter(id=>!previous.has(id));
  const tracked=new Set();
  await transact('reviews','readonly',store=>{
    const q=store.getAllKeys(IDBKeyRange.bound('tier-receipt:','tier-receipt:\uffff'));
    q.onsuccess=()=>{for(const key of q.result)tracked.add(key.slice('tier-receipt:'.length))};
  });
  const counted=added.some(id=>tracked.has(id));
  if(counted){
    const times=new Map();
    await visitEvidenceIndex('hunt',null,r=>{
      if(!tracked.has(r.hunt))return;
      const old=times.get(r.hunt);
      times.set(r.hunt,{id:r.hunt,start:Math.min(old?.start??Infinity,r.started||r.date),end:Math.max(old?.end||0,r.date||0)});
    });
    const hunts=[...times.values()].sort((a,b)=>a.end-b.end||a.id.localeCompare(b.id));
    cycle.count=hunts.length;cycle.pending=hunts.slice(-1);
    cycle.asOf=hunts.at(-1)?.end??0;
  }
  // Earlier grade changes may also have used an excluded hunt as historical evidence.
  let affected=counted;
  if(cycle.last&&!affected){
    for(const id of added){
      await visitRunIndex('hunt',IDBKeyRange.only(id),r=>{if((r.date||r.started||0)<=cycle.asOf)affected=true});
      if(affected)break;
    }
  }
  if(affected)cycle.last=null;
  cycle.excludedCount=excluded.length;cycle.excludedIds=excluded;
  await transact('reviews','readwrite',s=>s.put(cycle));
  return cycle;
}
async function calculateTierReview(id,end,excludedCount){
  const before=makeTierStudy({now:end,asOf:end}),after=makeTierStudy({now:end,asOf:end});
  // Hold the archive and time cutoff fixed. Only this hunt differs between the two studies.
  await visitEvidenceIndex('hunt',null,row=>{if(row.hunt!==id)before.add(row);after.add(row)});
  return {id:'tier-result:'+id,metric:tierReviewMetric,batch:[id],end,excludedCount,changes:compareTierRatings(before.finish(),after.finish(),id)};
}
// Receipts from the old cadence may have several unpublished hunts. Drain them individually.
async function finishTierReviews(cycle){
  if(!cycle)return null;
  while(cycle.pending.length){
    const {id,end}=cycle.pending[0];
    const review=await calculateTierReview(id,end,cycle.excludedCount||0);
    cycle.pending.shift();review.number=cycle.count-cycle.pending.length;
    cycle.asOf=Math.max(cycle.asOf,end);
    if(cycle.last?.metric!==tierReviewMetric||end>=cycle.last.end)cycle.last=review;
    await transact('reviews','readwrite',s=>{s.put(cycle);s.put(review)});
  }
  return cycle;
}
// Reopening an old report also works for backups containing only raw captures.
async function reviewForTierHunt(id,report){
  if(report.excluded||!report.completed||!(report.duration>0))return null;
  return navigator.locks.request(cycleKey,async()=>{
    const saved=await tierRecord('tier-result:'+id);
    if(saved?.metric===tierReviewMetric&&saved.end===report.ended&&saved.excludedCount===report.excludedCount)return saved;
    const review=await calculateTierReview(id,report.ended,report.excludedCount);
    await transact('reviews','readwrite',s=>s.put(review));
    return review;
  });
}
function readTierCycle(){
  return navigator.locks.request(cycleKey,async()=>finishTierReviews(await eligibleTierCycle()));
}
function trackTierCompletion(id,report){
  if(report.excluded)return Promise.resolve(null);
  return navigator.locks.request(cycleKey,async()=>{
    let cycle=await eligibleTierCycle();
    if(!cycle){
      const excludedIds=await excludedHuntKeys();
      cycle={id:cycleKey,count:0,pending:[],asOf:Math.max(0,report.started-1),excludedIds,excludedCount:excludedIds.length};
    }
    if(!await tierRecord('tier-receipt:'+id)){
      cycle.count++;cycle.pending.push({id,end:report.ended});
      await transact('reviews','readwrite',s=>{s.put(cycle);s.put({id:'tier-receipt:'+id})});
    }
    return finishTierReviews(cycle);
  });
}
function cycleText(cycle){
  const last=cycle?.last;
  if(last?.metric!==tierReviewMetric)return 'Weapon recommendations update after each completed hunt.';
  const moves=last.changes.filter(c=>c.kind==='Weapon'&&c.previous!==c.next).length;
  return 'Last hunt reviewed · '+(moves?moves+' weapon tier change'+(moves===1?'':'s'):'Weapon tiers held')+'.';
}

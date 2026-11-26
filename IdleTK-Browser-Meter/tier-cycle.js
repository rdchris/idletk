// Cross-window lock and a hunt-specific receipt keep retries and duplicate end events idempotent.
const cycleKey='tier-cycle-v1';
const tierReviewInterval=10;
// Older archives can have a published review between two ten-hunt milestones.
function nextTierBatchSize(cycle){
  const reviewed=cycle.count-cycle.pending.length;
  return tierReviewInterval-reviewed%tierReviewInterval;
}
function remainingTierHunts(cycle){
  return Math.max(0,nextTierBatchSize(cycle)-cycle.pending.length);
}
async function tierRecord(id){
  let result;
  await transact('reviews','readonly',s=>{const q=s.get(id);q.onsuccess=()=>{result=q.result}});
  return result;
}
function compareTierRatings(before,after){
  const changes=[];
  for(const [key,entry] of after.catalog){
    const previous=before.catalog.get(key)?.tier||(entry.role?'Unconfirmed':'Unrated'),next=entry.tier||(entry.role?'Unconfirmed':'Unrated');
    if(previous===next)continue;
    const prior=before.catalog.get(key);
    const match=entry.scores?.[Math.floor(entry.scores.length/2)];
    const metric=entry.role?'weapon contribution DPS':'wearer DPS';
    const f=n=>Math.round(n).toLocaleString();
    let reason='';
    if(match){
      const {v,peer}=match;
      const former=Number.isFinite(prior?.score)?(prior.score*100).toFixed(1)+'% previously':'previously based on '+(prior?.tier?'matched tests':'insufficient comparisons');
      reason='Median relative '+metric+' reached '+(entry.score*100).toFixed(1)+'% of the best matched option ('+former+'), in the '+next+' band. In '+v.room.split('|')[0]+' on '+v.actor+', '+entry.label+' averaged '+f(v.dps)+' '+metric+' over '+v.n+' hunts versus '+f(peer.dps)+' for '+readableItem(peer.id)+' over '+peer.n+'.';
    }else if(entry.observedGrade){
      reason='In '+entry.fieldSamples.length+' group or raid hunts, median weapon contribution was '+(entry.score*100).toFixed(1)+'% of the leading recruit weapon over shared combat time. That falls in the '+next+' band. Wearers and kits can differ.';
    }else reason='The available comparisons no longer establish a grade.';
    changes.push({kind:entry.kind,name:(entry.role?weaponRoles[entry.role]+' · ':'')+entry.label,previous,next,reason});
  }
  return changes;
}
// A crash or an upgrade can leave a due batch behind a persisted receipt.
// Both the archive and the completion handler drain it under the same lock.
async function finishTierReviews(cycle){
  if(!cycle)return null;
  while(remainingTierHunts(cycle)===0){
    const batch=cycle.pending.slice(0,nextTierBatchSize(cycle));
    const end=Math.max(cycle.asOf,...batch.map(h=>h.end));
    const before=makeTierStudy({now:cycle.asOf,asOf:cycle.asOf}),after=makeTierStudy({now:end,asOf:end});
    await visitRunIndex('hunt',null,r=>{before.add(r);after.add(r)});
    const changes=compareTierRatings(before.finish(),after.finish());
    cycle.asOf=end;cycle.pending.splice(0,batch.length);
    cycle.last={metric:'weapon-contribution',batch:batch.map(h=>h.id),end,changes,number:cycle.count-cycle.pending.length};
    await transact('reviews','readwrite',s=>{s.put(cycle);s.put({id:'tier-result:'+batch.at(-1).id,...cycle.last})});
  }
  return cycle;
}
function readTierCycle(){
  return navigator.locks.request(cycleKey,async()=>finishTierReviews(await tierRecord(cycleKey)));
}
function trackTierCompletion(id,report){
  return navigator.locks.request(cycleKey,async()=>{
    const cycle=await tierRecord(cycleKey)||{id:cycleKey,count:0,pending:[],asOf:Math.max(0,report.started-1)};
    if(!await tierRecord('tier-receipt:'+id)){
      cycle.count++;cycle.pending.push({id,end:report.ended});
      await transact('reviews','readwrite',s=>{s.put(cycle);s.put({id:'tier-receipt:'+id})});
    }
    return finishTierReviews(cycle);
  });
}
function cycleText(cycle){
  if(!cycle)return 'Tier reviews run every '+tierReviewInterval+' completed hunts.';
  const left=remainingTierHunts(cycle);
  const last=cycle.last?.metric==='weapon-contribution'?cycle.last:null;
  return (last?'Review after hunt '+last.number+' · '+(last.changes.length?last.changes.map(c=>c.name+' '+c.previous+' → '+c.next).join(', '):'No weapon or skill changed tier.'):'First review pending.')+' '+left+' more completed hunt'+(left===1?'':'s')+' until the next review.';
}

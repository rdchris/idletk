// Test observed Dragon 6 lineups against whole-party outcomes.
const partySizes=[4,9,10];
const partyObjectives={xp:'Charm-free XP/hour',dps:'Party Sentry DPS'};
const partyEvidenceCache=new Map(),partyReplayCache=new Map();
const partyTrialMaxGap=7*24*60*60000;
function partyFormat(size){
  return size===10?'Sonia + nine recruits':size+'-person party';
}

function partySegment(rows){
  const first=rows[0],size=first.size;
  const player=rows.find(r=>r.role==='Player')||rows.find(r=>r.actor.toLowerCase()==='sonia');
  if(!player||!partySizes.includes(size)||!first.room||!(first.duration>0))return null;
  const recruits=(first.lineup||'').split(' / ').filter(Boolean).sort();
  if(recruits.length!==size-1||new Set([player.actor,...recruits]).size!==size)return null;
  const byName=new Map(rows.map(row=>[row.actor,row]));
  const members=[player,...recruits.map(name=>byName.get(name))];
  if(members.some(r=>!r||r.duration!==first.duration||r.lineup!==first.lineup||r.size!==size||
      !Number.isFinite(r.damage)||r.damage<0||!identifiedPartyWeapon(r.weapon)))return null;
  if(new Set(members.slice(1).map(row=>tierFamily(row.weapon))).size!==recruits.length)return null;
  const ms=first.duration,sentryMs=archiveDamageMs(player);
  const incoming=player.other?.filter(row=>row.side==='Incoming').reduce((sum,row)=>sum+(row.damage||0),0);
  return {members,player,room:first.room,cap:stableMana(player),lfg:player.lfg,
    ms,sentryMs,size,xp:charmFreeXp(player),kills:player.kills,combatMs:player.combatMs,incoming,
    damage:sentryMs>0?rows.reduce((total,row)=>total+(Number.isFinite(row.damage)?row.damage:0),0):0};
}

function partyTrialSetup(segment,tester){
  const {members,player,room,cap,lfg}=segment;
  if(!(cap>0)||!Number.isFinite(lfg)||!Number.isFinite(player.maxVita))return null;
  let control,held;
  try{
    control=JSON.parse(player.control);
    held=JSON.parse(player.heldControl);
  }catch{return null}
  if(!Array.isArray(control)||control.length!==3||!control.every(Array.isArray)||
      !Array.isArray(held)||held.length!==6||!Array.isArray(held[3])||!Array.isArray(held[4])||!Array.isArray(held[5]))return null;
  const lookups=new Map(control[2].filter(Array.isArray).map(([actor,weapon,kit])=>[actor,{weapon,kit}]));
  const builds=[];
  for(const member of members){
    const reading=lookups.get(member.actor);
    if(reading?.weapon!==member.weapon||!Array.isArray(reading?.kit)||(member!==player&&!reading.kit.length))return null;
    builds.push([member.actor,member.weapon,member.role,[...reading.kit].sort()]);
  }
  return {room,roomName:player.roomName,cap,lfg,assumedLfg:player.lfgObserved!==true,
    tester:tester?builds.find(build=>build[0]===tester.actor):null,
    leader:[player.maxVita,held,control.slice(0,2)],builds};
}

function addPartySegment(target,{ms,sentryMs,xp,damage,kills,combatMs,incoming}){
  if(xp!==null){target.xp+=xp;target.xpMs+=ms}
  if(Number.isFinite(kills)){target.kills+=kills;target.killMs+=ms}
  if(Number.isFinite(combatMs)){target.combatMs+=combatMs;target.combatObservedMs+=ms}
  if(Number.isFinite(incoming)){target.incoming+=incoming;target.incomingMs+=sentryMs}
  target.ms+=ms;target.sentryMs+=sentryMs;target.damage+=damage;
}
function newPartyTotals(){
  return {ms:0,sentryMs:0,xp:0,xpMs:0,damage:0,kills:0,killMs:0,combatMs:0,combatObservedMs:0,incoming:0,incomingMs:0};
}
function partyDiagnostics(sample){
  return {xpPerHour:partyOutcome(sample,'xp'),sentryDps:partyOutcome(sample,'dps'),
    killsPerMinute:sample.killMs===sample.ms?sample.kills*60000/sample.ms:null,
    combatShare:sample.combatObservedMs===sample.ms?sample.combatMs/sample.ms:null,
    sentryShare:sample.sentryMs/sample.ms,
    incomingDps:sample.incomingMs>0&&sample.incomingMs===sample.sentryMs?sample.incoming*1000/sample.incomingMs:null};
}
function partyOutcomeSummary(values){
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
  if(!sorted.length)return {hunts:0,median:null,low:null,high:null,lowerQuartile:null};
  const index=(sorted.length-1)/4,below=Math.floor(index),above=Math.ceil(index);
  return {hunts:sorted.length,median:median(sorted),low:sorted[0],high:sorted.at(-1),
    lowerQuartile:sorted[below]+(sorted[above]-sorted[below])*(index-below)};
}
function partyOutcome(sample,objective){
  if(objective==='xp')return sample.xpMs===sample.ms&&sample.ms>=60000?sample.xp*3600000/sample.ms:null;
  return sample.sentryMs>=60000?sample.damage*1000/sample.sentryMs:null;
}

function summarizePartyHunt(rows){
  if(!rows.some(r=>r.huntComplete)||rows.some(isPalaceRun))return null;
  const hunt={id:rows[0].hunt,start:Infinity,end:0,plans:new Map(),lineups:new Map()},segments=new Map();
  for(const row of rows){
    hunt.start=Math.min(hunt.start,row.started||row.date||0);
    hunt.end=Math.max(hunt.end,row.date||row.started||0);
    if(!partySizes.includes(row.size)||!row.segment)continue;
    if(!segments.has(row.segment))segments.set(row.segment,[]);
    segments.get(row.segment).push(row);
  }
  for(const rows of segments.values()){
    const segment=partySegment(rows);
    if(!segment)continue;
    const {members,cap,size}=segment;
    if(size===4&&!(cap>0))continue;
    const bag=recordedBagItems(segment.player);
    const lineupMembers=members.map(({actor,weapon,role})=>({actor,weapon,role}));
    const lineupKey=JSON.stringify([size,cap,segment.lfg,lineupMembers.map(m=>[m.actor,m.weapon]),bag]);
    const lineup=hunt.lineups.get(lineupKey)||{size,cap,lfg:segment.lfg,members:lineupMembers,bag,...newPartyTotals()};
    addPartySegment(lineup,segment);
    hunt.lineups.set(lineupKey,lineup);
    const testSlots=size===4?[null]:members.slice(1);
    for(const tester of testSlots){
      const core=members.filter(member=>member!==tester);
      const key=JSON.stringify([size,size===4?cap:null,core.map(member=>[member.actor,member.weapon])]);
      const roster=core.map(({actor,weapon,role})=>({actor,weapon,role}));
      const plan=hunt.plans.get(key)||{key,size,cap:size===4?cap:null,members:roster,amounts:core.map(()=>0),
        conditions:new Map(),...newPartyTotals()};
      hunt.plans.set(key,plan);
      addPartySegment(plan,segment);
      if(segment.sentryMs>0)core.forEach((member,index)=>plan.amounts[index]+=member.damage);
      const setup=partyTrialSetup(segment,tester);
      if(!setup)continue;
      const condition=partyConditionKey(setup),sample=plan.conditions.get(condition)||{setup,...newPartyTotals()};
      addPartySegment(sample,segment);plan.conditions.set(condition,sample);
    }
  }
  for(const [key,plan] of hunt.plans)if(plan.ms<60000)hunt.plans.delete(key);
  return hunt.plans.size?hunt:null;
}

function addPartySample(candidates,hunt,plan,objective){
  const candidate=candidates.get(plan.key)||{key:plan.key,size:plan.size,cap:plan.cap,members:plan.members,hunts:0,
    rates:[],xpRates:[],objectiveRates:[],huntIds:[],ms:0,sentryMs:0,amounts:plan.amounts.map(()=>0),
    conditions:new Map(),observations:new Map()};
  candidates.set(plan.key,candidate);
  const dps=partyOutcome(plan,'dps'),xp=partyOutcome(plan,'xp'),result=partyOutcome(plan,objective);
  if(dps!==null)candidate.rates.push(dps);
  if(xp!==null)candidate.xpRates.push(xp);
  if(result!==null){
    candidate.hunts++;
    candidate.objectiveRates.push(result);
    candidate.huntIds.push(hunt.id);
  }
  for(const [metric,value] of Object.entries(partyDiagnostics(plan))){
    if(!candidate.observations.has(metric))candidate.observations.set(metric,[]);
    candidate.observations.get(metric).push(value);
  }
  candidate.ms+=plan.ms;candidate.sentryMs+=plan.sentryMs;
  plan.amounts.forEach((number,index)=>candidate.amounts[index]+=number);
  for(const [key,condition] of plan.conditions){
    const value=partyOutcome(condition,objective);
    if(value===null)continue;
    const evidence=candidate.conditions.get(key)||{setup:condition.setup,samples:[]};
    evidence.samples.push({hunt:hunt.id,start:hunt.start,end:hunt.end,value,
      ms:objective==='xp'?condition.xpMs:condition.sentryMs,diagnostics:partyDiagnostics(condition)});
    candidate.conditions.set(key,evidence);
  }
}

function samePartyMember(a,b){
  return a.actor===b.actor&&a.weapon===b.weapon&&a.role===b.role;
}
function onePartyChange(before,after){
  if(before.members.length!==after.members.length||!samePartyMember(before.members[0],after.members[0]))return null;
  const remainingBefore=before.members.filter(member=>!after.members.some(other=>samePartyMember(member,other)));
  const remainingAfter=after.members.filter(member=>!before.members.some(other=>samePartyMember(member,other)));
  if(remainingBefore.length!==1||remainingAfter.length!==1)return null;
  return {incumbent:remainingBefore[0],challenger:remainingAfter[0]};
}
function partyConditionKey(setup,changed){
  return JSON.stringify([setup.room,setup.cap,setup.lfg,setup.assumedLfg,setup.tester,setup.leader,
    setup.builds.filter(build=>build[0]!==changed?.actor)]);
}

function pairPartyRuns(candidate,incumbent){
  const ids=new Set(incumbent.map(run=>run.hunt)),other=new Set(candidate.map(run=>run.hunt));
  const order=(a,b)=>a.start-b.start||a.end-b.end||a.hunt.localeCompare(b.hunt);
  const trials=candidate.filter(run=>!ids.has(run.hunt)).sort(order);
  const controls=incumbent.filter(run=>!other.has(run.hunt)).sort(order);
  const dates=[],gains=[];
  let a=0,b=0;
  while(a<trials.length&&b<controls.length){
    const trial=trials[a],baseline=controls[b];
    const [first,second]=trial.start<baseline.start?[trial,baseline]:[baseline,trial];
    if(second.start<first.end||second.start-first.end>partyTrialMaxGap){
      if(first===trial)a++;
      else b++;
      continue;
    }
    b++;
    if(baseline.value<=0)continue;
    a++;
    const gain=100*(trial.value/baseline.value-1);
    gains.push(gain);
    const detail=sample=>({hunt:sample.hunt,started:sample.start,ended:sample.end,value:sample.value,
      ms:sample.ms,...sample.diagnostics});
    dates.push({incumbent:detail(baseline),challenger:detail(trial),gain});
  }
  return {pairs:gains.length,wins:gains.filter(gain=>gain>0).length,ties:gains.filter(gain=>gain===0).length,
    gain:median(gains),low:gains.length?Math.min(...gains):null,high:gains.length?Math.max(...gains):null,dates};
}

function partyTrialEvidence(candidate,incumbent,change,objective){
  const controls=new Map();
  for(const group of incumbent.conditions.values()){
    const key=partyConditionKey(group.setup,change.incumbent);
    if(!controls.has(key))controls.set(key,[]);
    controls.get(key).push(group);
  }
  let best=null;
  for(const [key,{setup,samples}] of candidate.conditions){
    const matches=controls.get(partyConditionKey(setup,change.challenger))||[];
    for(const baseline of matches){
      const from=baseline.setup.builds.find(build=>build[0]===change.incumbent.actor);
      const to=setup.builds.find(build=>build[0]===change.challenger.actor);
      if(from[0]===to[0]&&JSON.stringify(from[3])!==JSON.stringify(to[3]))continue;
      const pair=pairPartyRuns(samples,baseline.samples);
      if(!pair.pairs)continue;
      const condition=JSON.stringify([JSON.stringify(baseline.setup),key]);
      if(!best||pair.pairs>best.pairs||(pair.pairs===best.pairs&&condition<best.condition)){
        const {room,roomName,cap,lfg,assumedLfg,tester}=setup;
        best={...pair,condition,room,roomName,cap,lfg,assumedLfg,tester,metric:partyObjectives[objective]};
      }
    }
  }
  return best;
}

function partyTrialPasses(evidence){
  return evidence?.pairs>=3&&evidence.gain>=5&&evidence.wins*3>=evidence.pairs*2;
}
function partyChanges(before,after){
  const byName=new Map(before.members.map(member=>[member.actor,member]));
  const incoming=after.members.filter(member=>!byName.has(member.actor));
  const left=before.members.filter(member=>!after.members.some(other=>other.actor===member.actor));
  const changes=incoming.map((member,index)=>'Replace '+left[index].actor+' ('+readableItem(left[index].weapon)+
    ') with '+member.actor+' ('+readableItem(member.weapon)+').');
  for(const member of after.members){
    const old=byName.get(member.actor);
    if(old&&old.weapon!==member.weapon)changes.push('Change '+member.actor+'’s weapon from '+readableItem(old.weapon)+' to '+readableItem(member.weapon)+'.');
  }
  return changes;
}

function partyChallenges(format,objective,candidates=format.candidates.values()){
  const incumbent=format.current;
  if(!incumbent||incumbent.hunts<3)return [];
  const challenges=[];
  for(const candidate of candidates){
    if(candidate===incumbent)continue;
    const change=onePartyChange(incumbent,candidate);
    if(!change)continue;
    const evidence=partyTrialEvidence(candidate,incumbent,change,objective);
    if(!evidence)continue;
    challenges.push({...change,candidate,evidence,after:candidate.members,changes:partyChanges(incumbent,candidate)});
  }
  return challenges.sort((a,b)=>b.evidence.pairs-a.evidence.pairs||a.candidate.key.localeCompare(b.candidate.key));
}

function newPartyFormat(size,cap,objective){
  return {size,cap,candidates:new Map(),current:null,lastChange:null,objective};
}
function replayPartyHunts(hunts,objective){
  const createFormat=(size,cap=null)=>newPartyFormat(size,cap,objective);
  const formats=new Map(partySizes.map(size=>[size,createFormat(size)])),fourFormats=new Map(),decisions=new Map();
  let latestFourMana=null;
  for(const hunt of hunts.slice().sort((a,b)=>a.end-b.end||a.id.localeCompare(b.id))){
    const touched=new Map();
    for(const plan of hunt.plans.values()){
      let format=formats.get(plan.size);
      if(plan.size===4){
        latestFourMana=plan.cap;
        if(!fourFormats.has(plan.cap))fourFormats.set(plan.cap,createFormat(4,plan.cap));
        format=fourFormats.get(plan.cap);
      }
      addPartySample(format.candidates,hunt,plan,objective);
      if(!touched.has(format))touched.set(format,new Set());
      touched.get(format).add(format.candidates.get(plan.key));
    }
    for(const [format,updated] of touched){
      const incumbent=format.current;
      let winner=incumbent,proof=null;
      if(!incumbent||incumbent.hunts<3){
        const pool=[...format.candidates.values()].filter(candidate=>candidate.hunts>0);
        winner=pool.sort((a,b)=>b.hunts-a.hunts||median(b.objectiveRates)-median(a.objectiveRates)||a.key.localeCompare(b.key))[0]||null;
      }else{
        const candidates=updated.has(incumbent)?format.candidates.values():updated;
        const qualified=partyChallenges(format,objective,candidates).filter(({evidence})=>partyTrialPasses(evidence));
        const best=qualified.sort((a,b)=>b.evidence.pairs-a.evidence.pairs||b.evidence.gain-a.evidence.gain)[0];
        if(best){winner=best.candidate;proof=best.evidence}
      }
      if(!incumbent&&winner)format.firstHunt=hunt.id;
      if(incumbent?.hunts>=3&&winner!==incumbent){
        const change={size:format.size,cap:format.cap,hunt:hunt.id,end:hunt.end,changes:partyChanges(incumbent,winner),
          proof,hunts:winner.hunts};
        format.lastChange=change;
        if(!decisions.has(hunt.id))decisions.set(hunt.id,[]);
        decisions.get(hunt.id).push(change);
      }
      format.current=winner;
    }
  }
  for(const format of [...formats.values(),...fourFormats.values()]){
    for(const candidate of format.candidates.values()){
      candidate.outcomes=Object.fromEntries([...candidate.observations].map(([metric,values])=>[metric,partyOutcomeSummary(values)]));
      delete candidate.observations;
    }
  }
  return {formats,fourFormats,decisions,latestFourMana};
}

function rankPartyHunts(hunts,fourMana,objective='xp'){
  let cached=partyReplayCache.get(objective);
  if(cached?.hunts.length!==hunts.length||hunts.some((hunt,index)=>hunt!==cached.hunts[index])){
    cached={hunts:hunts.slice(),study:replayPartyHunts(hunts,objective)};
    partyReplayCache.set(objective,cached);
  }
  const {formats,fourFormats,decisions,latestFourMana}=cached.study;
  const cap=fourMana===undefined?latestFourMana:fourMana;
  const selected=new Map(formats);
  selected.set(4,fourFormats.get(cap)||newPartyFormat(4,cap,objective));
  for(const [size,format] of selected){
    selected.set(size,{...format,challenges:partyChallenges(format,objective)});
  }
  return {formats:selected,fourFormats,decisions,objective};
}

function partyCharacterRates(rows){
  const characters=new Map();
  for(const row of rows){
    if(!isDragonSix(row.cave)&&!/^(?:hill[ _]+ogres|hamecho)[ _]*6$/i.test(String(row.cave||'').trim()))continue;
    if(!row.actor||row.sentryDamageUnavailable||!Number.isFinite(row.damage)||row.damage<0)continue;
    if(row.role!=='Player'&&row.actor.toLowerCase()!=='sonia'&&
        !row.lineup?.split(' / ').includes(row.actor)&&!recruitClass(row.role))continue;
    if(row.sentryRoom!==true&&!(row.sentryMs>0))continue;
    const ms=recordedSentryMs(row);
    if(!(ms>0))continue;
    const total=characters.get(row.actor)||{ms:0,damage:0};
    total.ms+=ms;
    total.damage+=row.damage;
    characters.set(row.actor,total);
  }
  return new Map([...characters].map(([actor,{ms,damage}])=>[actor,damage*1000/ms]));
}

function topPartyCharacters(hunts){
  const characters=new Map();
  for(const {rates} of hunts.slice().sort((a,b)=>b.end-a.end||a.id.localeCompare(b.id))){
    for(const [actor,dps] of rates){
      const total=characters.get(actor)||{actor,hunts:0,damageRate:0};
      if(total.hunts>=10)continue;
      total.hunts++;
      total.damageRate+=dps;
      characters.set(actor,total);
    }
  }
  return [...characters.values()].map(({actor,hunts,damageRate})=>({actor,hunts,dps:damageRate/hunts}))
    .sort((a,b)=>b.dps-a.dps||a.actor.localeCompare(b.actor)).slice(0,10);
}

function readPartyHunt(records){
  const rows=records.filter(row=>row.source==='Capture'&&row.hunt);
  if(!rows.length||rows.some(isPalaceRun))return null;
  const id=rows[0].hunt,end=rows.reduce((latest,row)=>Math.max(latest,row.date||row.started||0),0);
  const finished=rows.some(row=>row.finished===true),complete=rows.some(row=>row.huntComplete===true);
  const rates=complete?partyCharacterRates(rows):null;
  const accepted=rows.filter(row=>isDragonSix(row.cave))
    .map(row=>({...row,supportDamage:archivedSupportDamage(row)}));
  if(!accepted.length)return rates?.size?{id,end,rates}:null;
  // A hunt may finish after moving to another tier of the same cave family.
  accepted[0]={...accepted[0],finished,huntComplete:complete};
  const hunt=summarizePartyHunt(accepted),roster=collectRecruitHunt(accepted);
  if(hunt)hunt.end=end;
  if(roster)roster.end=end;
  const models=new Map(),wayfareRows=[];
  let latestMana=null;
  for(const row of accepted){
    rememberMemberModel(models,row,row.date||row.started||0);
    if(row.actor?.toLowerCase()!=='sonia')continue;
    const cap=stableMana(row),start=row.started||0,date=row.date||start,offset=row.offsetMs||0;
    if(cap>0&&laterPartyReading({start,offset,date},latestMana))latestMana={cap,start,offset,date};
    if(row.stats?.wayfare)wayfareRows.push({...row,cave:'Dragon 6',stats:{wayfare:row.stats.wayfare}});
  }
  return {id,end,finished,complete,hunt,roster,models,wayfareRows,latestMana,rates};
}
function laterPartyReading(a,b){
  return !b||a.start>b.start||(a.start===b.start&&(a.offset>b.offset||(a.offset===b.offset&&a.date>b.date)));
}

async function visitPartyHunts(visit){
  if(typeof visitCompactEvidenceHunts==='function'){
    const seen=new Set();
    await visitCompactEvidenceHunts((rows,meta)=>{
      seen.add(meta.id);
      const cached=partyEvidenceCache.get(meta.id);
      const result=cached?.revision===meta.revision?cached.result:readPartyHunt(rows);
      if(cached?.revision!==meta.revision)partyEvidenceCache.set(meta.id,{revision:meta.revision,result});
      if(result)visit(result);
    });
    for(const id of partyEvidenceCache.keys())if(!seen.has(id))partyEvidenceCache.delete(id);
    return;
  }
  let id,rows=[];
  function flush(){
    if(!rows.length)return;
    const result=readPartyHunt(rows);
    rows=[];
    if(result)visit(result);
  }
  await visitEvidenceIndex('hunt',null,row=>{
    if(row.hunt!==id){flush();id=row.hunt}
    rows.push(row);
  });
  flush();
}

async function loadPartyRecommendations(asOf=Infinity,reviewHuntId,liveHunt,{objective='xp',unavailable=[]}={}){
  if(!Object.hasOwn(partyObjectives,objective))objective='xp';
  const hunts=[],rosters=[],characterHunts=[],models=new Map(),wayfare=new Map(),closedHunts=new Set();
  let latestMana=null,priorMana=null;
  const includeRoster=asOf===Infinity||Boolean(reviewHuntId);
  await visitPartyHunts(result=>{
    if(result.end>asOf)return;
    if(result.hunt)hunts.push(result.hunt);
    if(includeRoster&&result.roster){
      rosters.push(result.roster);
      if(result.latestMana&&laterPartyReading(result.latestMana,latestMana))latestMana=result.latestMana;
      if(reviewHuntId&&result.id!==reviewHuntId&&result.latestMana&&laterPartyReading(result.latestMana,priorMana))priorMana=result.latestMana;
    }
    if(asOf!==Infinity)return;
    if(result.rates?.size)characterHunts.push(result);
    if(!result.models)return;
    for(const [actor,model] of result.models){
      if(model.role)rememberMemberModel(models,{actor,role:model.role},model.roleTime);
      if(model.bagReading)rememberMemberModel(models,{actor,bagReading:model.bagReading},model.bagAt);
      if(model.portrait)rememberMemberModel(models,{actor,portrait:model.portrait},model.portraitTime);
    }
    for(const row of result.wayfareRows)addWayfareSample(wayfare,row);
    if(result.finished||result.complete)closedHunts.add(result.id);
  });
  const study=rankPartyHunts(hunts,includeRoster?(latestMana?.cap??null):undefined,objective);
  if(reviewHuntId){
    const reviewed=hunts.find(hunt=>hunt.id===reviewHuntId);
    const plans=reviewed?[...reviewed.plans.values()]:[];
    study.reviewedSizes=partySizes.filter(size=>plans.some(plan=>plan.size===size));
    study.initialSizes=study.reviewedSizes.filter(size=>plans.some(plan=>plan.size===size&&
      (size===4?study.fourFormats.get(plan.cap):study.formats.get(size))?.firstHunt===reviewHuntId));
    const format=study.formats.get(4);
    const recommend=(source,settings)=>buildRecentParty(recentRecruitPool(source),settings).core.map(({actor,weapon})=>({actor,weapon}));
    const now=recommend(rosters,format);
    let changed=false;
    if(rosters.some(roster=>roster.id===reviewHuntId)){
      const previous=rankPartyHunts(hunts.filter(h=>h.id!==reviewHuntId),priorMana?.cap??null,objective).formats.get(4);
      const before=recommend(rosters.filter(h=>h.id!==reviewHuntId),previous);
      changed=now.length!==before.length||now.some(m=>!before.some(p=>p.actor===m.actor&&p.weapon===m.weapon));
    }
    study.fourReview={cap:format.cap,members:now,changed};
  }
  if(asOf===Infinity){
    study.models=models;study.wayfare=compareWayfare(wayfare,closedHunts);
    study.theoryHunts=hunts;
    study.topCharacters=topPartyCharacters(characterHunts);
    const pool=recentRecruitPool(rosters,liveHunt);
    const excluded=new Set(unavailable);
    study.recentParty={leader:pool.leader,recruits:pool.recruits.map(({actor,weapon,role})=>({actor,weapon,role}))};
    for(const format of study.formats.values())format.roster=buildRecentParty(pool,format,excluded);
  }
  return study;
}

function partyChangeEvidence(change){
  if(!change.proof)return 'First lineup recorded in '+change.hunts+' qualifying hunts. Its advantage over the provisional lineup is unmeasured.';
  const {pairs,wins,gain,low,high,metric,room,cap,assumedLfg}=change.proof;
  return '+'+gain.toFixed(1)+'% median '+(metric||'Party Sentry DPS')+', with '+wins+' wins in '+pairs+
    ' matched hunt pairs'+(room?' in '+roomLabel(room):'')+(cap?' at '+cap.toLocaleString()+' max mana':'')+
    (assumedLfg?' · LFG rank assumed':'')+(Number.isFinite(low)&&Number.isFinite(high)?' · Range '+low.toFixed(1)+'% to '+high.toFixed(1)+'%':'')+'.';
}
function renderPartyChange(root,change){
  const title=document.createElement('h3'),list=document.createElement('ul'),evidence=document.createElement('p');
  title.textContent=partyFormat(change.size)+(change.cap?' · matched lineup change at '+change.cap.toLocaleString()+' max mana':' · recommended change');
  for(const text of change.changes){const li=document.createElement('li');li.textContent=text;list.append(li)}
  evidence.textContent=partyChangeEvidence(change);root.append(title,list,evidence);
}

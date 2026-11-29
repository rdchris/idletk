// Rank only combinations actually fielded. Damage on a member row already includes credited support.
const partySizes=[4,9,10];
function partyFormat(size){
  return size===10?'Sonia + nine recruits':size+'-person party';
}
function partySegment(rows){
  const first=rows[0],size=first.size;
  const player=rows.find(r=>r.role==='Player')||rows.find(r=>r.actor.toLowerCase()==='sonia');
  if(!player||!partySizes.includes(size)||!first.room||!(first.duration>0))return null;
  const recruits=(first.lineup||'').split(' / ').filter(Boolean).sort();
  if(recruits.length!==size-1||new Set([player.actor,...recruits]).size!==size)return null;
  const members=[player,...recruits.map(name=>rows.find(r=>r.actor===name))];
  if(members.some(r=>!r||r.duration!==first.duration||r.lineup!==first.lineup||r.size!==size||
      !Number.isFinite(r.damage)||r.damage<0||!identifiedPartyWeapon(r.weapon)))return null;
  const families=recruits.map((_,i)=>tierFamily(members[i+1].weapon));
  if(new Set(families).size!==families.length)return null;
  return {members,room:first.room,cap:stableMana(size===4?player:first),lfg:first.lfg,ms:first.duration,size};
}
function summarizePartyHunt(rows){
  if(!rows.some(r=>r.huntComplete)||rows.some(isPalaceRun))return null;
  const hunt={id:rows[0].hunt,end:0,plans:new Map()},segments=new Map();
  for(const row of rows){
    hunt.end=Math.max(hunt.end,row.date||row.started||0);
    if(!partySizes.includes(row.size)||!row.segment)continue;
    if(!segments.has(row.segment))segments.set(row.segment,[]);
    segments.get(row.segment).push(row);
  }
  for(const rows of segments.values()){
    const segment=partySegment(rows);if(!segment)continue;
    const {members,room,cap,lfg,ms,size}=segment;
    if(size===4&&!(cap>0))continue;
    const testSlots=size===4?[null]:members.slice(1);
    for(const tester of testSlots){
      const core=members.filter(m=>m!==tester);
      const key=JSON.stringify([size,size===4?cap:null,core.map(m=>[m.actor,m.weapon])]);
      let plan=hunt.plans.get(key);
      if(!plan){
        plan={key,size,cap:size===4?cap:null,members:core.map(m=>({actor:m.actor,weapon:m.weapon,role:m.role})),ms:0,damage:0,amounts:core.map(()=>0),conditions:new Map()};
        hunt.plans.set(key,plan);
      }
      const damage=core.reduce((n,r)=>n+r.damage,0);
      plan.ms+=ms;plan.damage+=damage;
      core.forEach((r,i)=>plan.amounts[i]+=r.damage);
      if(!(cap>0)||!Number.isFinite(lfg))continue;
      const condition=JSON.stringify([room,cap,lfg,tester?[tester.actor,tester.weapon,tester.kit||'']:null]);
      const sample=plan.conditions.get(condition)||{ms:0,damage:0};
      sample.ms+=ms;sample.damage+=damage;plan.conditions.set(condition,sample);
    }
  }
  for(const [key,p] of hunt.plans)if(p.ms<60000||!p.damage)hunt.plans.delete(key);
  return hunt.plans.size?hunt:null;
}
function addPartySample(candidates,hunt,p){
  let c=candidates.get(p.key);
  if(!c){
    c={key:p.key,size:p.size,members:p.members,hunts:0,rates:[],ms:0,amounts:p.amounts.map(()=>0),conditions:new Map()};
    candidates.set(p.key,c);
  }
  c.hunts++;c.ms+=p.ms;c.rates.push(1000*p.damage/p.ms);
  p.amounts.forEach((n,i)=>c.amounts[i]+=n);
  for(const [key,v] of p.conditions){
    if(v.ms<60000)continue;
    if(!c.conditions.has(key))c.conditions.set(key,[]);
    c.conditions.get(key).push({hunt:hunt.id,start:hunt.end,dps:v.damage*1000/v.ms});
  }
}
function comparePartyPlans(candidate,incumbent){
  // Select the most replicated comparison independently of its outcome. Each hunt gets one vote.
  let best=null;
  for(const [condition,samples] of candidate.conditions){
    const baseline=incumbent.conditions.get(condition);if(!baseline)continue;
    if(Math.min(samples.length,baseline.length)<3)continue;
    const pair=pairedHunts(samples,baseline);
    if(pair.pairs<3)continue;
    if(!best||pair.pairs>best.pairs||(pair.pairs===best.pairs&&condition<best.condition))
      best={...pair,condition};
  }
  return best&&best.gain>=5&&best.wins*3>=best.pairs*2?best:null;
}
function partyChanges(before,after){
  const changes=[],byName=new Map(before.members.map(m=>[m.actor,m]));
  const incoming=after.members.filter(m=>!byName.has(m.actor));
  const left=before.members.filter(m=>!after.members.some(a=>a.actor===m.actor));
  for(let i=0;i<incoming.length;i++){
    changes.push('Replace '+left[i].actor+' ('+readableItem(left[i].weapon)+') with '+incoming[i].actor+' ('+readableItem(incoming[i].weapon)+').');
  }
  for(const m of after.members){
    const old=byName.get(m.actor);
    if(old&&old.weapon!==m.weapon)changes.push('Change '+m.actor+'’s weapon from '+readableItem(old.weapon)+' to '+readableItem(m.weapon)+'.');
  }
  return changes;
}
function rankPartyHunts(hunts,fourMana){
  const createFormat=(size,cap=null)=>({size,cap,candidates:new Map(),current:null,lastChange:null});
  const formats=new Map(partySizes.map(size=>[size,createFormat(size)])),fourFormats=new Map(),decisions=new Map();
  let latestFourMana=null;
  for(const hunt of hunts.sort((a,b)=>a.end-b.end||a.id.localeCompare(b.id))){
    const touched=new Set();
    for(const plan of hunt.plans.values()){
      let f=formats.get(plan.size);
      if(plan.size===4){
        latestFourMana=plan.cap;
        if(!fourFormats.has(plan.cap))fourFormats.set(plan.cap,createFormat(4,plan.cap));
        f=fourFormats.get(plan.cap);
      }
      addPartySample(f.candidates,hunt,plan);touched.add(f);
    }
    for(const f of touched){
      const incumbent=f.current;
      const observed=[...f.candidates.values()];
      let winner=incumbent,proof=null;
      if(!incumbent||incumbent.hunts<3){
        // Seed from the strongest sampled core. Retain that reference until a lineup repeats.
        const pool=incumbent?observed.filter(c=>c.hunts>=3):observed;
        if(pool.length)winner=pool.sort((a,b)=>b.hunts-a.hunts||median(b.rates)-median(a.rates)||a.key.localeCompare(b.key))[0];
      }else{
        for(const c of observed){
          if(c===incumbent||c.hunts<3||(!hunt.plans.has(c.key)&&!hunt.plans.has(incumbent.key)))continue;
          const match=comparePartyPlans(c,incumbent);
          if(match&&(!proof||match.pairs>proof.pairs||(match.pairs===proof.pairs&&match.gain>proof.gain))){
            winner=c;proof=match;
          }
        }
      }
      if(!incumbent&&winner)f.firstHunt=hunt.id;
      f.current=winner;
      if(incumbent&&winner!==incumbent){
        const change={size:f.size,cap:f.cap,hunt:hunt.id,end:hunt.end,changes:partyChanges(incumbent,winner),proof,hunts:winner.hunts};
        f.lastChange=change;
        if(!decisions.has(hunt.id))decisions.set(hunt.id,[]);
        decisions.get(hunt.id).push(change);
      }
    }
  }
  const cap=fourMana===undefined?latestFourMana:fourMana;
  formats.set(4,fourFormats.get(cap)||createFormat(4,cap));
  return {formats,fourFormats,decisions};
}
async function loadPartyRecommendations(asOf=Infinity,reviewHuntId,liveHunt){
  const hunts=[],rosters=[],models=new Map(),wayfare=new Map(),closedHunts=new Set();
  let huntMeta,rows=[],latestMana=null;
  const includeRoster=asOf===Infinity||Boolean(reviewHuntId);
  function flush(){
    const accepted=rows;
    rows=[];
    if(!accepted.length||huntMeta.excluded||huntMeta.end>asOf)return;
    // A hunt can finish in another tier of the same cave family.
    Object.assign(accepted[0],{finished:huntMeta.finished,huntComplete:huntMeta.complete});
    const hunt=summarizePartyHunt(accepted);
    if(hunt){hunt.end=huntMeta.end;hunts.push(hunt)}
    if(includeRoster){
      const roster=collectRecruitHunt(accepted);
      if(roster){roster.end=huntMeta.end;rosters.push(roster)}
      for(const row of accepted){
        if(row.actor?.toLowerCase()!=='sonia')continue;
        const cap=stableMana(row),start=row.started||0,end=row.date||start,offset=row.offsetMs||0;
        if(cap>0&&(!latestMana||start>latestMana.start||
          (start===latestMana.start&&(offset>latestMana.offset||(offset===latestMana.offset&&end>latestMana.end))))){
          latestMana={cap,start,end,offset};
        }
      }
    }
    if(asOf===Infinity&&(huntMeta.finished||huntMeta.complete))closedHunts.add(huntMeta.id);
  }
  await visitEvidenceIndex('hunt',null,r=>{
    if(r.source!=='Capture'||!r.hunt)return;
    if(r.hunt!==huntMeta?.id){
      flush();
      huntMeta={id:r.hunt,end:0,finished:false,complete:false,excluded:false};
    }
    huntMeta.end=Math.max(huntMeta.end,r.date||r.started||0);
    huntMeta.finished||=r.finished===true;
    huntMeta.complete||=r.huntComplete===true;
    huntMeta.excluded||=isPalaceRun(r);
    // Dragon tiers share map IDs, so only an explicitly captured tier qualifies.
    if(!isDragonSix(r.cave))return;
    if(asOf===Infinity){
      rememberMemberModel(models,r,r.date||r.started||0);
      addWayfareSample(wayfare,r.cave==='Dragon 6'?r:{...r,cave:'Dragon 6'});
    }
    if(!(archiveDamageMs(r)>0))return;
    // Drop large event tables as the cursor advances.
    const {id:rowId,hunt,actor,role,weapon,kit,lineup,size,segment,room,roomName,cave,lfg,mana,duration,date,started,offsetMs,damage}=r;
    const supportDamage=includeRoster?archivedSupportDamage(r):null;
    const stats=includeRoster&&size===4?{skills:r.stats?.skills}:undefined;
    rows.push({id:rowId,hunt,actor,role,weapon,kit,lineup,size,segment,room,roomName,cave,lfg,mana,duration,date,started,offsetMs,damage,supportDamage,stats});
  });
  flush();
  const study=rankPartyHunts(hunts,includeRoster?(latestMana?.cap??null):undefined);
  if(reviewHuntId){
    const reviewed=hunts.find(hunt=>hunt.id===reviewHuntId);
    const plans=reviewed?[...reviewed.plans.values()]:[];
    study.reviewedSizes=partySizes.filter(size=>plans.some(plan=>plan.size===size));
    study.initialSizes=study.reviewedSizes.filter(size=>plans.some(plan=>plan.size===size&&
      (size===4?study.fourFormats.get(plan.cap):study.formats.get(size))?.firstHunt===reviewHuntId));
    if(rosters.find(r=>r.id===reviewHuntId)?.samples.some(sample=>sample.size===4)){
      const format=study.formats.get(4);
      const recommend=source=>buildRecentParty(recentRecruitPool(source),format).core.map(({actor,weapon})=>({actor,weapon}));
      const now=recommend(rosters),before=recommend(rosters.filter(r=>r.id!==reviewHuntId));
      const key=members=>members.map(m=>[m.actor,m.weapon]).sort().map(pair=>JSON.stringify(pair)).join('|');
      study.fourReview={cap:format.cap,members:now,changed:key(now)!==key(before)};
    }
  }
  if(asOf===Infinity){
    study.models=models;study.wayfare=compareWayfare(wayfare,closedHunts);
    const pool=recentRecruitPool(rosters,liveHunt);
    study.recentParty={leader:pool.leader,recruits:pool.recruits.map(({actor,weapon,role})=>({actor,weapon,role}))};
    for(const format of study.formats.values())format.roster=buildRecentParty(pool,format);
  }
  return study;
}
function partyChangeEvidence(change){
  if(!change.proof)return 'First lineup recorded in '+change.hunts+' qualifying hunts. Its advantage over the provisional lineup is unmeasured.';
  const {pairs,wins,gain,condition}=change.proof,[room,cap]=JSON.parse(condition);
  return '+'+gain.toFixed(1)+'% median fixed-roster DPS, with '+wins+' wins in '+pairs+' matched hunt pairs in '+room.split('|').filter(Boolean).join(' / ')+' at '+cap.toLocaleString()+' max mana.';
}
function renderPartyChange(root,change){
  const title=document.createElement('h3'),list=document.createElement('ul'),evidence=document.createElement('p');
  title.textContent=partyFormat(change.size)+(change.cap?' · matched lineup change at '+change.cap.toLocaleString()+' max mana':' · recommended change');
  for(const text of change.changes){const li=document.createElement('li');li.textContent=text;list.append(li)}
  evidence.textContent=partyChangeEvidence(change);root.append(title,list,evidence);
}

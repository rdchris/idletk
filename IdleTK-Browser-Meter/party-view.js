let partyStudy=null,livePartyHunt=null,partyRefresh=null,partyRefreshQueued=false;

function recommendedBag(size,weapon){
  const names=new Map(tierCatalog.Weapon);
  const panel=document.createElement('div'),label=document.createElement('strong');
  panel.className='recommendedBag';
  label.textContent='Restless Relic · one active bag slot';
  panel.append(label);
  const table=document.createElement('table');
  const header=table.createTHead().insertRow();
  for(const heading of ['Max mana','Put in bag','Backup']){
    const th=document.createElement('th');th.scope='col';th.textContent=heading;header.append(th);
  }
  const body=table.createTBody();
  for(const {mana,pick,backup} of partyBagPicks(size,weapon)){
    const row=body.insertRow();
    for(const value of [mana,names.get(pick),names.get(backup)])row.insertCell().textContent=value;
  }
  const note=document.createElement('small');
  note.textContent=size===10?'Dragon 6 projection using the nine-person raid model.':'Dragon 6 projection.';
  note.textContent+=' Mana uses Sa San Dark Staff+++ and Immortality Charm++. The model credits damage from armor breaks.';
  if(!identifiedPartyWeapon(weapon))note.textContent+=' If the pick is in your main hand, use the backup.';
  panel.append(table,note);
  return panel;
}

function recommendedIdentity(actor,main=false){
  const name=document.createElement('span');name.className='recommendedIdentity';
  const saved=partyStudy.profiles.get(actor),observed=partyStudy.models.get(actor);
  const profile={portrait:saved?.portrait||observed?.portrait,role:saved?.role||observed?.role};
  name.append(memberAvatar({name:actor,role:main?'Player':undefined},profile,64),document.createTextNode(actor));
  return name;
}

function partySkillDetail(skills,showLabel=false){
  const detail=document.createElement('span');detail.className='partySkills';
  if(showLabel){
    const label=document.createElement('b');label.textContent='Skills 1–3';
    detail.append(label,' · ');
  }
  detail.append(skills.kit||'Skills unknown');
  const basis=document.createElement('small');basis.textContent=skills.basis;
  detail.append(basis);
  return detail;
}

function displayedParty(format){
  if($('partyBasis').value!=='theory')return format.roster;
  return format.theory??=projectParty(partyStudy.recentParty,format.size,partyStudy.profiles);
}

function showPartyPlan(root,format){
  const {leader,core,tester,capacity,tested,size,cap,unrestricted}=displayedParty(format);
  const status=document.createElement('p'),headline=document.createElement('strong');
  headline.textContent=unrestricted?'Theoretical lineup':tested?'Tested core':'Provisional lineup';
  status.append(headline);
  if(tested){
    status.append(' · '+tested.hunts+' hunts · '+Math.round(median(tested.rates)).toLocaleString()+' median core DPS');
  }else{
    status.append(' · '+core.length+' of '+capacity+' fixed recruits selected');
  }
  if(size===4&&cap!==undefined){
    status.append(cap>0?' · Sonia’s latest stable max mana '+cap.toLocaleString():' · Awaiting a stable max mana capture from Sonia');
  }
  const members=document.createElement('ul');
  function addMember(label,member){
    const {actor,weapon,skills}=member||{};
    const item=document.createElement('li'),name=document.createElement('strong');
    if(actor)name.append(recommendedIdentity(actor,label==='Main Poet'));
    else name.textContent='Open';
    item.className=actor?'recommendedSlot':'openSlot';
    item.append(name,' · '+label+(weapon?' · '+readableItem(weapon):''));
    if(member?.provisional)item.append(' · '+member.provisional);
    if(member?.live)item.append(' · Includes live hunt');
    if(skills)item.append(partySkillDetail(skills,true));
    if(member?.grade)item.append('Weapon tier '+member.grade);
    if(label==='Main Poet')item.append(recommendedBag(size,weapon));
    members.append(item);
  }
  addMember('Main Poet',leader);
  for(const member of core)addMember(member.provisional?'Suggested recruit':'Core',member);
  if(core.length<capacity){
    const vacancies=document.createElement('li'),n=capacity-core.length;
    vacancies.textContent=n+' open core slot'+(n===1?'':'s')+(unrestricted?' awaiting rated recruits with distinct weapons.':' awaiting distinct recruit weapons.');
    members.append(vacancies);
  }
  if(size>4)addMember('Test slot',tester);
  root.replaceChildren(status,members);
  if(unrestricted){
    const details=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent='Highest simulated damage with unrestricted gear';
    const note=document.createElement('p');
    note.textContent='One build per quantified weapon family. Recruits may share a class. The subtotal covers recruits only and excludes unpriced support.';
    const list=document.createElement('ol');
    for(const build of unrestricted){
      const item=document.createElement('li');
      item.textContent=build.role+' · '+readableItem(build.weapon)+' · '+build.kit.join(' / ')+' · '+formatPartyDps(build.total)+' DPS';
      list.append(item);
    }
    const subtotal=document.createElement('p');
    subtotal.textContent='Projected recruit subtotal · '+formatPartyDps(unrestricted.reduce((sum,row)=>sum+row.total,0))+' DPS';
    details.append(summary,note,list,subtotal);root.append(details);
  }
  if(format.lastChange && tested){
    const history=document.createElement('details'),label=document.createElement('summary');
    label.textContent='Latest tested change · '+new Date(format.lastChange.end).toLocaleString();
    history.append(label);renderPartyChange(history,format.lastChange);root.append(history);
  }
}

function formatPartyDps(value){return value==null?'Unpriced':Math.round(value).toLocaleString()}

function drawPartyRankings(){
  if(!partyStudy)return;
  const size=Number($('partyRankSize').value),format=partyStudy.formats.get(size);
  const clan=$('clanPlan');clan.hidden=size!==10;
  if(!clan.hidden)showPartyPlan(clan,format);
  const {ranked,unrestricted}=displayedParty(format),table=$('partyRankings');
  table.replaceChildren();
  if(unrestricted){
    $('partyRankNote').textContent=ranked.length?'Weapon tier for this party size comes first. Within a tier, quantified builds sort by projected direct DPS, then unpriced builds sort by name.':
      'Record a group outside Tiger Palace to rank named recruits. Unrestricted builds are available above.';
    if(!ranked.length)return;
    metricTable(table,['Rank','Recruit','Last-seen weapon','Modeled skills (slots 1-3)','Selection','Why','Weapon tier','Projected direct DPS'],
      ranked.map((r,i)=>[i+1,r.actor,readableItem(r.weapon),r.skills.kit,r.slot,r.reason,r.grade||'Unrated',formatPartyDps(r.projected)]),
      {key:'party-theory-'+size,initial:{col:0,desc:false},descending:[7]});
  }else{
    $('partyRankNote').textContent=ranked.length
      ? size===4?'Four-person picks pool recorded hunts and estimate DPS at Sonia’s latest stable max mana. Damage from verified mana-driven sources is scaled. Damage with unknown scaling or unknown recorded mana is used as observed.':
        ranked.length+' of 10 recent recruits · '+size+'-person picks. Same-size evidence comes first, then total DPS within each evidence group. Fewer than three hunts is provisional.'
      : 'No recruit sightings yet. A recorded group outside Tiger Palace will populate both lineups.';
    if(!ranked.length)return;
    const rate=value=>value===null?'—':Math.round(value).toLocaleString();
    const adjusted=size===4&&format.cap>0;
    const dpsColumns=adjusted?['Adjusted DPS','Observed DPS','Personal DPS (adjusted)','Support DPS (adjusted)']:
      ['Total DPS','Personal DPS','Support DPS'];
    metricTable(table,['Rank','Recruit','Weapon','Recommended skills (slots 1–3)','Selection','Why',...dpsColumns,'Evidence'],
      ranked.map((r,i)=>{
        const observedOnly=adjusted&&r.hunts&&r.scope>0;
        const basis=r.hunts?r.basis+' · '+r.hunts+' hunt'+(r.hunts===1?'':'s')+
          (observedOnly?' · Trial only':r.unknownManaMs?' · Includes unknown mana':'')+
          (r.live?' · Includes live hunt':''):r.basis;
        const dps=adjusted?[observedOnly?'—':rate(r.total),rate(r.observed),observedOnly?'—':rate(r.personal),observedOnly?'—':rate(r.support)]:
          [rate(r.total),rate(r.personal),rate(r.support)];
        return [i+1,r.actor,readableItem(r.weapon),r.skills.kit,r.provisional?'Suggested':r.slot,r.reason,...dps,basis];
      }),
      {key:'party-ranks-'+size,initial:{col:0,desc:false},descending:adjusted?[6,7,8,9]:[6,7,8]});
  }
  for(const row of table.querySelectorAll('tbody tr')){
    const recruit=ranked[Number(row.cells[0].textContent)-1];
    row.cells[3].replaceChildren(partySkillDetail(recruit.skills));
    const cell=row.cells[1];cell.replaceChildren(recommendedIdentity(cell.textContent));
  }
}

function drawPartyRecommendations(){
  const theory=$('partyBasis').value==='theory',note=$('partyTheoryNote');
  note.hidden=!theory;
  if(theory){
    const s=huntSimDefaults;
    note.textContent='Recent recruits keep their last-seen weapons. Skills use the rank-six damage model at '+s.mana.toLocaleString()+' mana, '+s.vita.toLocaleString()+' vita, '+s.targets+' targets, '+s.nearby+' nearby and Retribution every '+s.forceSec+'s. Weapon tiers account for utility. Projected direct DPS covers swings, skills and quantified procs.';
  }
  if(!partyStudy)return;
  renderWayfareRecommendations($('wayfareRecommendations'),partyStudy.wayfare);
  showPartyPlan($('fourPlan'),partyStudy.formats.get(4));
  showPartyPlan($('raidPlan'),partyStudy.formats.get(9));
  drawPartyRankings();
}

function partyViewVisible(){
  return $('parties').open&&!document.hidden&&!window.frameElement?.hidden;
}
async function loadVisiblePartyPlans(){
  if(!partyStudy)$('partyStatus').textContent='Reading recorded groups…';
  try{
    const study=await loadPartyRecommendations(Infinity,undefined,livePartyHunt);
    const rosters=[...study.formats.values()].map(({roster})=>[roster.leader,...roster.ranked].map(r=>({name:r.actor})));
    study.profiles=new Map();
    await loadLineupProfiles(rosters,study.profiles);
    if(!partyViewVisible())return;
    for(const {size,roster} of study.formats.values()){
      for(const recruit of roster.ranked){
        if(recruit.skills.kit)continue;
        const role=recruitClass(study.profiles.get(recruit.actor)?.role);
        if(role)recruit.skills=modeledPartySkills(role,size);
      }
    }
    partyStudy=study;
    drawPartyRecommendations();
    $('partyStatus').textContent='';
  }catch(e){
    $('partyStatus').textContent='Could not load party recommendations · '+e.message;
  }
}
async function refreshPartyPlans(){
  if(!partyViewVisible())return;
  if(partyRefresh){
    partyRefreshQueued=true;
    return partyRefresh;
  }
  partyRefresh=(async()=>{
    do {
      partyRefreshQueued=false;
      await loadVisiblePartyPlans();
    }while(partyRefreshQueued&&partyViewVisible());
  })();
  try{await partyRefresh}finally{partyRefresh=null}
}
const partyBasisKey='ledger-party-recommendation-basis';
$('partyBasis').value=localStorage.getItem(partyBasisKey)==='theory'?'theory':'evidence';
$('partyBasis').onchange=()=>{
  localStorage.setItem(partyBasisKey,$('partyBasis').value);
  drawPartyRecommendations();
};
$('partyRankSize').onchange=drawPartyRankings;
$('parties').ontoggle=refreshPartyPlans;
$('refresh').addEventListener('click',refreshPartyPlans);
const partyCheckpoints=new BroadcastChannel(partyCheckpointChannel);
partyCheckpoints.onmessage=event=>{
  livePartyHunt=event.data?.liveHunt??null;
  return refreshPartyPlans();
};
document.addEventListener('visibilitychange',refreshPartyPlans);
if(window.frameElement)new MutationObserver(refreshPartyPlans).observe(window.frameElement,{attributeFilter:['hidden']});

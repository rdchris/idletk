let partyViewVersion=0,partyStudy=null;

function recommendedIdentity(actor,main=false){
  const name=document.createElement('span');name.className='recommendedIdentity';
  const saved=partyStudy.profiles.get(actor),observed=partyStudy.models.get(actor);
  const profile={portrait:saved?.portrait||observed?.portrait,role:saved?.role||observed?.role};
  name.append(memberAvatar({name:actor,role:main?'Player':undefined},profile,64),document.createTextNode(actor));
  return name;
}

function showPartyPlan(root,format){
  const {leader,core,tester,capacity,tested,size}=format.roster;
  const status=document.createElement('p'),headline=document.createElement('strong');
  headline.textContent=tested?'Tested core':'Provisional lineup';
  status.append(headline);
  if(tested){
    status.append(' · '+tested.hunts+' hunts · '+Math.round(median(tested.rates)).toLocaleString()+' median core DPS');
  }else{
    status.append(' · '+core.length+' of '+capacity+' fixed recruits selected');
  }
  const members=document.createElement('ul');
  function addMember(label,actor,weapon){
    const item=document.createElement('li'),name=document.createElement('strong');
    if(actor)name.append(recommendedIdentity(actor,label==='Main Poet'));
    else name.textContent='Open';
    item.className=actor?'recommendedSlot':'openSlot';
    item.append(name,' · '+label+(weapon?' · '+readableItem(weapon):''));
    members.append(item);
  }
  addMember('Main Poet',leader.actor,leader.weapon);
  for(const member of core)addMember('Core',member.actor,member.weapon);
  if(core.length<capacity){
    const vacancies=document.createElement('li'),n=capacity-core.length;
    vacancies.textContent=n+' open core slot'+(n===1?'':'s')+' awaiting distinct recruit weapons.';
    members.append(vacancies);
  }
  if(size>4)addMember('Test slot',tester?.actor,tester?.weapon);
  root.replaceChildren(status,members);
  if(format.lastChange && tested){
    const history=document.createElement('details'),label=document.createElement('summary');
    label.textContent='Latest tested change · '+new Date(format.lastChange.end).toLocaleString();
    history.append(label);renderPartyChange(history,format.lastChange);root.append(history);
  }
}

function drawPartyRankings(){
  if(!partyStudy)return;
  const size=Number($('partyRankSize').value),format=partyStudy.formats.get(size);
  const clan=$('clanPlan');clan.hidden=size!==10;
  if(!clan.hidden)showPartyPlan(clan,format);
  const {ranked}=format.roster,table=$('partyRankings');
  table.replaceChildren();
  $('partyRankNote').textContent=ranked.length
    ? ranked.length+' of 10 recent recruits · '+size+'-person picks. Same-size evidence comes first, then total DPS within each evidence group. Fewer than three hunts is provisional.'
    : 'No recruit sightings yet. A recorded group outside Tiger Palace will populate both lineups.';
  if(!ranked.length)return;
  const rate=value=>value===null?'—':Math.round(value).toLocaleString();
  metricTable(table,['Rank','Recruit','Weapon','Selection','Why','Total DPS','Personal DPS','Support DPS','Evidence'],
    ranked.map((r,i)=>[i+1,r.actor,readableItem(r.weapon),r.slot,r.reason,rate(r.total),rate(r.personal),rate(r.support),
      r.hunts?r.basis+' · '+r.hunts+' hunt'+(r.hunts===1?'':'s'):r.basis]),
    {key:'party-ranks-'+size,initial:{col:0,desc:false},descending:[5,6,7]});
  for(const row of table.querySelectorAll('tbody tr')){
    const cell=row.cells[1];cell.replaceChildren(recommendedIdentity(cell.textContent));
  }
}

async function refreshPartyPlans(){
  if(!$('parties').open)return;
  const version=++partyViewVersion;
  $('partyStatus').textContent='Reading recorded groups…';
  try{
    const study=await loadPartyRecommendations();
    const rosters=[...study.formats.values()].map(({roster})=>[roster.leader,...roster.ranked].map(r=>({name:r.actor})));
    study.profiles=new Map();
    await loadLineupProfiles(rosters,study.profiles);
    if(version!==partyViewVersion)return;
    partyStudy=study;
    showPartyPlan($('fourPlan'),study.formats.get(4));
    showPartyPlan($('raidPlan'),study.formats.get(9));
    drawPartyRankings();
    $('partyStatus').textContent='';
  }catch(e){
    if(version===partyViewVersion)$('partyStatus').textContent='Could not load party recommendations · '+e.message;
  }
}
$('partyRankSize').onchange=drawPartyRankings;
$('parties').ontoggle=refreshPartyPlans;
$('refresh').addEventListener('click',refreshPartyPlans);
tierUpdates.addEventListener('message',refreshPartyPlans);

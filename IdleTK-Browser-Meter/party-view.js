let partyViewVersion=0,partyStudy=null;
function showPartyPlan(root,format){
  root.replaceChildren();
  const plan=format.current,status=document.createElement('p');
  root.append(status);
  if(!plan){
    status.textContent='Awaiting a completed hunt with one minute of recorded members and equipped weapons.';
    return;
  }
  const summary=document.createElement('strong');
  summary.textContent=plan.hunts<3?'Provisional lineup':'Recommended lineup';
  status.append(summary,' · '+plan.hunts+' qualifying hunt'+(plan.hunts===1?'':'s')+' · '+Math.round(median(plan.rates)).toLocaleString()+' median fixed-roster DPS');
  const table=document.createElement('div');table.className='tablewrap';root.append(table);
  const rows=plan.members.map((member,i)=>[i===0?'Main Poet':'Core',member.actor,readableItem(member.weapon),Math.round(1000*plan.amounts[i]/plan.ms).toLocaleString()]);
  if(format.size>4)rows.push(['Test slot','Open','Any unused recruit weapon','—']);
  metricTable(table,['Slot','Character','Equipped weapon','Mean total DPS'],rows);
  if(format.lastChange){
    const history=document.createElement('details'),label=document.createElement('summary');
    label.textContent='Latest change · '+new Date(format.lastChange.end).toLocaleString();history.append(label);
    renderPartyChange(history,format.lastChange);root.append(history);
  }
}
function drawPartyPlans(){
  if(!partyStudy)return;
  const select=$('raidPartySize');
  const full=partyStudy.formats.get(9).current,clan=partyStudy.formats.get(10).current;
  if(!select.dataset.selected)select.value=full||!clan?'9':'10';
  showPartyPlan($('fourPlan'),partyStudy.formats.get(4));
  showPartyPlan($('raidPlan'),partyStudy.formats.get(Number(select.value)));
}
async function refreshPartyPlans(){
  if(!$('parties').open)return;
  const version=++partyViewVersion;
  $('partyStatus').textContent='Reading completed hunts…';
  try{
    const study=await loadPartyRecommendations();
    if(version!==partyViewVersion)return;
    partyStudy=study;drawPartyPlans();$('partyStatus').textContent='';
  }catch(e){if(version===partyViewVersion)$('partyStatus').textContent='Could not load party recommendations · '+e.message}
}
$('raidPartySize').onchange=e=>{e.target.dataset.selected='true';drawPartyPlans()};
$('parties').ontoggle=refreshPartyPlans;
$('refresh').addEventListener('click',refreshPartyPlans);
tierUpdates.addEventListener('message',refreshPartyPlans);

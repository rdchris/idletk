let partyStudy=null,livePartyHunt=null,partyRefresh=null,partyRefreshQueued=false;
const partyCompact=new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:2});
const partyChoices=new Set();
const partyPrefsKey='ledger-party-shortlist';
const partyConfigKey='ledger-party-format';
const partyGoalKey='ledger-party-objective';
const partyBasisKey='ledger-party-recommendation-basis';
const partyPrefs=readPartyPreferences();
let lastPartyUpdate=0,partyLimit=30;

function readPartyPreferences(){
  try{
    const saved=JSON.parse(localStorage.getItem(partyPrefsKey));
    if(saved&&Array.isArray(saved.pinned)&&Array.isArray(saved.unavailable))return saved;
  }catch{}
  return {pinned:[],unavailable:[],tests:{}};
}

function partyNode(tag,text,className){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(className)node.className=className;
  return node;
}

function partyButton(label,focus,action){
  const button=partyNode('button',label);
  button.type='button';button.dataset.partyFocus=focus;button.onclick=action;
  return button;
}

function partyDetails(label,key){
  const details=partyNode('details');
  details.dataset.partyKey=key;
  const summary=partyNode('summary',label);
  summary.dataset.partyFocus=key;
  details.append(summary);
  return details;
}

function partyFigure(value,suffix=''){
  return Number.isFinite(value)?partyCompact.format(value)+suffix:'—';
}

function partyMinutes(ms){
  return Number.isFinite(ms)?Math.max(0,ms/60000).toLocaleString(undefined,{maximumFractionDigits:1})+' min':'—';
}

function partyCoverage(value){
  return Number.isFinite(value)?Math.round(value*100)+'%':'—';
}

function partyDate(time){
  return Number.isFinite(time)&&time>0?new Date(time).toLocaleDateString():'—';
}

function recommendedBag(size,weapon){
  const names=new Map(tierCatalog.Weapon);
  const panel=partyNode('div','','recommendedBag');
  panel.append(partyNode('strong','Restless Relic · one active bag slot'));
  const table=document.createElement('table'),header=table.createTHead().insertRow();
  for(const heading of ['Max mana','Put in bag','Backup']){
    const th=partyNode('th',heading);th.scope='col';header.append(th);
  }
  const body=table.createTBody();
  for(const {mana,pick,backup} of partyBagPicks(size,weapon)){
    const row=body.insertRow();
    for(const value of [mana,names.get(pick),names.get(backup)])row.insertCell().textContent=value||'—';
  }
  let note=size===10?'Dragon 6 projection using the nine-person raid model.':'Dragon 6 projection.';
  note+=' Mana uses Sa San Dark Staff+++ and Immortality Charm++. The model credits damage from armor breaks.';
  if(!identifiedPartyWeapon(weapon))note+=' If the pick is in your main hand, use the backup.';
  panel.append(table,partyNode('small',note));
  return panel;
}

function recommendedIdentity(actor,main=false){
  const name=partyNode('span','','recommendedIdentity');
  const saved=partyStudy.profiles?.get(actor),observed=partyStudy.models?.get(actor);
  const profile={portrait:saved?.portrait||observed?.portrait,role:saved?.role||observed?.role};
  name.append(memberAvatar({name:actor,role:main?'Player':undefined,
    bagItems:latestBagItems(actor,saved,observed),bagSource:'Last observed bag'},profile),partyNode('strong',actor));
  return name;
}

function partySkillDetail(skills){
  const detail=partyNode('span','','partySkills');
  detail.append(partyNode('b','Skills 1–3'),' · '+(skills.kit||'Unknown'),partyNode('small',skills.basis));
  return detail;
}

function activePartyFormat(){
  return partyStudy?.formats.get(Number($('partyRankSize').value)||4);
}

function displayedParty(format){
  if($('partyBasis').value!=='theory')return format.roster;
  return format.theory??=projectParty(partyStudy.recentParty,format.size,partyStudy.profiles,partyPrefs.unavailable);
}

function partyBadge(text,tone='muted'){
  const badge=partyNode('span',text,'partyBadge');
  badge.dataset.tone=tone;
  return badge;
}

const partyOutcomeLabels=[
  ['xpPerHour','Charm-free XP/hour'],['sentryDps','Sentry DPS'],['killsPerMinute','Kills/min'],
  ['sentryShare','Sentry time'],['combatShare','Active combat time'],['incomingDps','Incoming DPS']
];
function partyOutcomeValue(key,value){
  return key.endsWith('Share')?partyCoverage(value):partyFigure(value);
}

function showPartyPlan(root,plan,format){
  const {leader,core,tester,capacity,tested,unrestricted}=plan;
  const summary=partyNode('div','','partyPlanStatus');
  summary.append(partyBadge(unrestricted?'Modeled lineup':tested?'Tested core':'Provisional lineup',tested?'good':'muted'));
  summary.append(tested?tested.hunts+' qualifying hunts':core.length+' of '+capacity+' core recruits selected');
  const rates=tested?.objectiveRates?.filter(Number.isFinite);
  if(rates?.length)summary.append(' · '+partyFigure(median(rates))+' median '+
    ($('partyGoal').value==='xp'?'charm-free XP/hour':'Sentry DPS'));
  if(format.size===4&&format.cap>0)summary.append(' · Sonia’s max mana '+format.cap.toLocaleString());
  const members=partyNode('ul','','partyRoster');
  function addMember(label,member){
    const item=partyNode('li','','recommendedSlot');
    if(member?.actor){
      const wrapper=partyNode('div');
      wrapper.append(recommendedIdentity(member.actor,label==='Lead'));
      const meta=partyNode('small',(member.weapon?readableItem(member.weapon):'Weapon unknown')+
        (member.live?' · live evidence':'')+(member.grade?' · tier '+member.grade:''));
      wrapper.append(meta);item.append(wrapper);
    }else item.append(partyNode('strong','Open'));
    item.append(partyBadge(label,label==='Test slot'?'warning':'muted'));
    members.append(item);
  }
  addMember('Lead',leader);
  for(const member of core)addMember(member.provisional?'Trial pick':'Core',member);
  if(core.length<capacity){
    const vacancies=capacity-core.length;
    members.append(partyNode('li',vacancies+' open core slot'+(vacancies===1?'':'s')+' · recruit weapon families must be distinct','partyVacancies'));
  }
  if(format.size>4)addMember('Test slot',tester);
  root.replaceChildren(summary);
  if(!tested&&plan.established)root.append(partyNode('p','The established lineup has unavailable recruits. The available lineup is provisional.'));
  root.append(members);
  const loadouts=[leader,...core,tester].filter(member=>member?.skills?.kit);
  if(loadouts.length){
    const skills=partyDetails('Lineup skills','lineup-skills');
    const list=partyNode('ul','','partyEvidenceList');
    for(const member of loadouts){
      const item=partyNode('li');
      item.append(partyNode('strong',member.actor),partySkillDetail(member.skills));list.append(item);
    }
    skills.append(list);root.append(skills);
  }
  if(tested?.outcomes){
    const metrics=partyDetails('Recorded lineup outcomes','lineup-outcomes');
    const values=partyNode('dl','','partyEvidenceValues');
    for(const [key,label] of partyOutcomeLabels){
      const outcome=tested.outcomes[key];
      if(!outcome?.hunts)continue;
      const display=value=>partyOutcomeValue(key,value);
      const range=outcome.hunts>1?' · '+display(outcome.low)+'–'+display(outcome.high):'';
      const lower=outcome.hunts>=4?' · Lower quartile '+display(outcome.lowerQuartile):'';
      values.append(partyNode('dt',label),partyNode('dd',display(outcome.median)+' median · '+
        outcome.hunts+(outcome.hunts===1?' hunt':' hunts')+range+lower));
    }
    if(values.children.length){metrics.append(values);root.append(metrics)}
  }
  if(unrestricted?.length){
    const details=partyDetails('Highest simulated damage with unrestricted gear','unrestricted');
    const list=partyNode('ol');
    for(const build of unrestricted)list.append(partyNode('li',build.role+' · '+readableItem(build.weapon)+' · '+build.kit.join(' / ')+' · '+partyFigure(build.total,' DPS')));
    details.append(list,partyNode('p','Projected recruit subtotal '+partyFigure(unrestricted.reduce((sum,row)=>sum+row.total,0),' DPS')+
      '. Uses one build per weapon family. Some support effects are unpriced.'));
    root.append(details);
  }
  if(format.lastChange&&tested){
    const history=partyDetails('Latest tested change · '+partyDate(format.lastChange.end),'tested-change');
    renderPartyChange(history,format.lastChange);
    root.append(history);
  }
}

function savePartyPreferences(){
  localStorage.setItem(partyPrefsKey,JSON.stringify(partyPrefs));
}

function changePartyPreference(field,actor){
  const values=new Set(partyPrefs[field]);
  if(values.has(actor))values.delete(actor);else values.add(actor);
  partyPrefs[field]=[...values];savePartyPreferences();
  if(field==='unavailable'){
    for(const format of partyStudy?.formats.values()||[])delete format.theory;
    refreshPartyPlans();
  }
  drawPartyRecommendations();
}

function trialDescription(trial){
  if(!trial)return '';
  return Array.isArray(trial.changes)?trial.changes.join(' '):trial.changes||
    [trial.incumbent?.actor,trial.challenger?.actor].filter(Boolean).join(' → ');
}

function showPartyTrial(plan,size){
  const root=$('partyTrial'),panel=$('partyTrialPanel'),trial=plan.unrestricted?null:plan.trial;
  const key=size+'/'+$('partyGoal').value;
  const tracked=partyPrefs.tests?.[key];
  panel.hidden=Boolean(plan.unrestricted);
  root.replaceChildren();
  if(panel.hidden)return;
  const label=trialDescription(trial);
  if(tracked&&tracked!==label){
    root.append(partyNode('p','Tracked test · '+tracked),
      partyButton('Clear tracked test','clear-test',()=>{delete partyPrefs.tests[key];savePartyPreferences();drawPartyRecommendations()}));
  }
  if(!trial){
    const hold=plan.challenges?.find(({evidence})=>evidence.pairs>=3);
    if(hold){
      root.append(partyNode('p','Keep the tested lineup. '+trialDescription(hold)),
        partyNode('p',swapSummary(hold.evidence)));
    }else{
      root.append(partyNode('p',plan.tested?'No matched swap is ready. Keep the room and loadout stable when recording the next hunt.':
        'Repeat the provisional lineup in three qualifying hunts with the same setup to establish a baseline.'));
    }
    return;
  }
  const evidence=trial.evidence;
  root.append(partyNode('p',label,'partyTrialChange'));
  const counter=partyNode('div','','partyTrialProgress');
  const pairCount=evidence?.pairs||0;
  counter.append(partyBadge(pairCount>=3?pairCount+' matched pairs':pairCount+' of 3 matched pairs',pairCount>=3?'good':'warning'));
  if(evidence?.pairs){
    counter.append(partyNode('span',evidence.wins+(evidence.wins===1?' win':' wins')+(evidence.ties?' · '+evidence.ties+' ties':'')+
      (Number.isFinite(evidence.gain)?' · '+(evidence.gain>=0?'+':'')+evidence.gain.toFixed(1)+'% median change':'')+
      (evidence.assumedLfg?' · LFG rank assumed':'')));
  }
  root.append(counter);
  if(evidence?.room){
    const name=evidence.roomName||(catalogSentryRoom(evidence.room)?'Sentry Room':'');
    const known=[roomLabel(evidence.room,'Dragon 6',name),evidence.cap>0?partyFigure(evidence.cap)+' max mana':'',
      Number.isFinite(evidence.lfg)?'LFG rank '+evidence.lfg:''].filter(Boolean);
    if(evidence.tester?.[0])known.push('Test slot '+evidence.tester[0]);
    root.append(partyNode('p','Matched setup · '+known.join(' · ')));
  }
  if(evidence?.dates?.length){
    const history=partyDetails('Matched source hunts','trial-source-hunts');
    const pairs=partyNode('ol','','partyEvidenceList');
    for(const {incumbent,challenger,gain} of evidence.dates){
      const item=partyNode('li',Number.isFinite(gain)?(gain>=0?'+':'')+gain.toFixed(1)+'% · ':'');
      for(const [label,side] of [['Current',incumbent],['Trial',challenger]]){
        if(side?.hunt)item.append(partyButton(label+' '+partyDate(side.started||side.ended),'trial-hunt-'+label+'-'+side.hunt,
          ()=>openRecordedHunt(side.hunt).catch(fail)));
      }
      const comparisons=partyOutcomeLabels.filter(([key])=>Number.isFinite(incumbent[key])&&Number.isFinite(challenger[key]));
      if(comparisons.length){
        const metrics=partyNode('dl','','partyEvidenceValues');
        for(const [key,label] of comparisons){
          metrics.append(partyNode('dt',label),partyNode('dd',partyOutcomeValue(key,incumbent[key])+
            ' → '+partyOutcomeValue(key,challenger[key])));
        }
        item.append(metrics);
      }
      pairs.append(item);
    }
    history.append(pairs);root.append(history);
  }
  root.append(partyNode('p','Keep the room, Sonia’s max mana, LFG rank, and other loadouts fixed. Aim for at least three independent pairs. A change needs a 5% median gain and wins in at least two thirds of the pairs.'));
  const button=partyButton(tracked===label?'Stop tracking this test':'Track this test','track-test',()=>{
    partyPrefs.tests??={};
    if(tracked===label)delete partyPrefs.tests[key];else partyPrefs.tests[key]=label;
    savePartyPreferences();drawPartyRecommendations();
  });
  root.append(button);
}

function partyEvidenceLabel(row){
  if(row.status)return row.status;
  if(!row.hunts)return 'Sighting only';
  if(row.live)return 'Includes live capture';
  if(row.scope>0)return 'Other-size evidence';
  return row.hunts<3?'Limited evidence':'Repeated evidence';
}

function recruitEvidenceDetail(row){
  const details=partyDetails('Evidence and skills','evidence-'+row.actor);
  details.classList.add('partyRecruitEvidence');
  details.ontoggle=()=>{
    if(details.open&&details.children.length===1)fillRecruitEvidence(details,row);
  };
  return details;
}
function fillRecruitEvidence(details,row){
  if(row.reason)details.append(partyNode('p',row.reason));
  if(row.skills)details.append(partySkillDetail(row.skills));
  const values=partyNode('dl','','partyEvidenceValues');
  for(const [label,value] of [
    ['Hunts',(row.hunts??0).toLocaleString()],['Sampled Sentry time',partyMinutes(row.ms)],
    ['Latest timed sample',partyDate(row.lastSample)],['Last seen',partyDate(row.seen)],
    ['Observed DPS',partyFigure(row.observed)],['Personal DPS',partyFigure(row.personal)],
    ['Credited support DPS',partyFigure(row.support)],['Median hunt DPS',partyFigure(row.median)],
    ['Observed hunt DPS range',Number.isFinite(row.low)&&Number.isFinite(row.high)?partyFigure(row.low)+'–'+partyFigure(row.high):'—'],
    ['Mana coverage',partyCoverage(row.manaCoverage)],['Support coverage',partyCoverage(row.supportCoverage)],
    ['Recorded healing/min',partyFigure(row.healing)]
  ])values.append(partyNode('dt',label),partyNode('dd',value));
  details.append(values);
  if(row.buffs?.length){
    const list=partyNode('ul','','partyEvidenceList');
    for(const buff of row.buffs)list.append(partyNode('li',buff.label+' · '+partyCoverage(buff.uptime)+' tracked uptime'));
    details.append(partyNode('strong','Tracked buff uptime'),list);
  }
  if(row.alternates?.length){
    const alternatives=partyNode('ul','','partyEvidenceList');
    for(const loadout of row.alternates){
      const item=partyNode('li',readableItem(loadout.weapon)+' · '+partyFigure(loadout.total,' DPS')+' · '+(loadout.hunts??0)+' hunts'+
        (loadout.lastSeen?' · Last seen':'')+(loadout.legal===false?' · Conflicts with this lineup':''));
      addPartyHuntLinks(item,loadout.huntIds,row.actor,loadout.weapon);
      alternatives.append(item);
    }
    details.append(partyNode('strong','Other recorded weapons'),alternatives);
  }
  addPartyHuntLinks(details,row.huntIds,row.actor);
}

function addPartyHuntLinks(root,ids,actor,weapon=''){
  if(!ids?.length)return;
  const details=partyDetails('Source hunts ('+ids.length+')','hunts-'+actor+'-'+weapon);
  const list=partyNode('ul','','partyEvidenceList');
  for(const [index,entry] of ids.entries()){
    const hunt=typeof entry==='string'?entry:entry.hunt;
    if(!hunt)continue;
    const item=partyNode('li');
    const label=typeof entry==='string'?'Open hunt '+(index+1):'Open hunt · '+partyDate(entry.date||entry.end);
    item.append(partyButton(label,'hunt-'+actor+'-'+weapon+'-'+hunt,()=>openRecordedHunt(hunt,{actor}).catch(fail)));
    list.append(item);
  }
  details.append(list);root.append(details);
}

function selectionButtons(row){
  const buttons=partyNode('div','','partyRowActions');
  const pinned=partyPrefs.pinned.includes(row.actor),unavailable=partyPrefs.unavailable.includes(row.actor);
  const pin=partyButton(pinned?'Unpin':'Pin','pin-'+row.actor,()=>changePartyPreference('pinned',row.actor));
  pin.setAttribute('aria-label',pin.textContent+' '+row.actor);
  const availability=partyButton(unavailable?'Mark available':'Mark unavailable','available-'+row.actor,()=>changePartyPreference('unavailable',row.actor));
  availability.setAttribute('aria-label',availability.textContent+' '+row.actor);
  const compare=partyButton(partyChoices.has(row.actor)?'Remove from compare':'Compare','compare-'+row.actor,()=>{
    if(partyChoices.has(row.actor))partyChoices.delete(row.actor);
    else if(partyChoices.size<2)partyChoices.add(row.actor);
    drawPartyRecommendations();
    if(partyChoices.size===2)$('partyCompare').scrollIntoView({block:'nearest'});
  });
  compare.setAttribute('aria-label',compare.textContent+' '+row.actor);
  compare.setAttribute('aria-pressed',String(partyChoices.has(row.actor)));
  compare.disabled=partyChoices.size===2&&!partyChoices.has(row.actor);
  buttons.append(compare,pin,availability);
  return buttons;
}

function showPartyComparison(plan,format){
  const root=$('partyCompare');
  const map=new Map(plan.ranked.map(row=>[row.actor,row]));
  for(const actor of partyChoices)if(!map.has(actor))partyChoices.delete(actor);
  const chosen=[...partyChoices].map(actor=>map.get(actor));
  root.hidden=!chosen.length;
  root.replaceChildren();
  if(!chosen.length)return;
  root.append(partyNode('h3','Compare recruits'),
    partyButton('Clear comparison','clear-comparison',()=>{partyChoices.clear();drawPartyRecommendations()}));
  if(chosen.length<2){
    root.append(partyNode('p',chosen[0].actor+' selected. Choose one more recruit.'));
    return;
  }
  const theory=Boolean(plan.unrestricted);
  const wrap=partyNode('div','','tablewrap');
  metricTable(wrap,['Measurement',...chosen.map(row=>row.actor)],[
    ['Weapon',...chosen.map(row=>row.weapon?readableItem(row.weapon):'—')],
    ['Skills',...chosen.map(row=>row.skills?.kit||'—')],
    [theory?'Modeled direct DPS':'Sentry DPS',...chosen.map(row=>partyFigure(theory?row.projected:row.total))],
    ['Evidence',...chosen.map(row=>theory?'Modeled':partyEvidenceLabel(row))],
    ['Timed hunts',...chosen.map(row=>String(row.hunts??'—'))],
    ['Sampled time',...chosen.map(row=>partyMinutes(row.ms))],
    ['Tracked support DPS',...chosen.map(row=>partyFigure(row.support))],
    ['Recorded healing/min',...chosen.map(row=>partyFigure(row.healing))]
  ],{skip:[0,1,2]});
  const evidenceRows=theory?chosen.map(row=>format.roster.ranked.find(candidate=>candidate.actor===row.actor)||row):chosen;
  const action=partyButton('Compare matched hunts','open-matched-comparison',()=>openRecordedBuildComparison(evidenceRows,format.size).catch(fail));
  root.append(wrap,action);
}

function drawPartyRankings(plan,format){
  const ranked=plan.ranked,table=$('partyRankings'),needle=$('partyRecruitSearch').value.trim().toLocaleLowerCase();
  const theory=Boolean(plan.unrestricted);
  const visible=ranked.map((row,index)=>({row,rank:index+1}))
    .filter(({row})=>!needle||[row.actor,row.weapon&&readableItem(row.weapon)].some(value=>value?.toLocaleLowerCase().includes(needle)))
    .sort((a,b)=>Number(partyPrefs.pinned.includes(b.row.actor))-Number(partyPrefs.pinned.includes(a.row.actor))||a.rank-b.rank);
  const page=visible.slice(0,partyLimit),more=$('partyMore');
  table.replaceChildren();more.hidden=page.length>=visible.length;
  $('partyRankNote').textContent=ranked.length?
    page.length+' of '+ranked.length+' recruits · '+(theory?'Modeled damage with last-seen weapons':
      format.size===4&&format.cap>0?'Sentry DPS adjusted to Sonia’s max mana where scaling is verified':'Same-size Sentry evidence ranks first'):
    'No Dragon 6 recruits recorded. Connect the meter and capture a group hunt to build the shortlist.';
  showPartyComparison(plan,format);
  if(!visible.length){
    if(ranked.length)table.append(partyNode('p','No recruits match your search.'));
    return;
  }
  const rate=row=>theory?row.projected:row.total;
  metricTable(table,['Rank','Recruit','Lineup','DPS','Evidence'],page.map(({row,rank})=>[
    rank,row.actor,row.slot,partyFigure(rate(row)),theory?'Modeled':partyEvidenceLabel(row)
  ]),{key:'party-shortlist-'+(theory?'theory':'recorded')+'-'+format.size,descending:[3],skip:[2,4]});
  for(const [index,tr] of [...table.querySelectorAll('tbody tr')].entries()){
    const {row,rank}=page[index],recruit=tr.cells[1],dps=tr.cells[3];
    const unavailable=partyPrefs.unavailable.includes(row.actor);
    const lineup=unavailable?'Unavailable':row.provisional?'Trial pick':row.slot==='Core'?'Core':row.slot||'Bench';
    const evidence=theory?'Modeled':partyEvidenceLabel(row);
    const sub=partyNode('small',(row.weapon?readableItem(row.weapon):'Weapon unknown')+
      (row.lastSeenWeapon&&row.lastSeenWeapon!==row.weapon?' · Last seen with '+readableItem(row.lastSeenWeapon):''),'partyRecruitWeapon');
    recruit.replaceChildren(recommendedIdentity(row.actor),sub);
    if(partyPrefs.pinned.includes(row.actor))recruit.append(partyBadge('Pinned'));
    recruit.append(partyNode('small','#'+rank+' · '+lineup+' · '+evidence,'partyCompactStatus'),selectionButtons(row),recruitEvidenceDetail(row));
    tr.cells[2].replaceChildren(partyBadge(lineup,unavailable?'muted':lineup==='Core'?'good':'warning'));
    tr.cells[4].replaceChildren(partyNode('strong',evidence),partyNode('small',theory?(row.grade?'Tier '+row.grade:'Unrated'):
      [(row.hunts??0)+' hunts',Number.isFinite(row.ms)?partyMinutes(row.ms):'',row.basis||''].filter(Boolean).join(' · ')));
    dps.dataset.sortValue=Number.isFinite(rate(row))?String(rate(row)):'';
    dps.dataset.sortType='number';
    if(Number.isFinite(rate(row)))dps.title=Math.round(rate(row)).toLocaleString()+' DPS';
  }
}

function preservePartyInteraction(render){
  const root=$('parties'),active=document.activeElement;
  const focus=active?.dataset.partyFocus;
  const sortTable=active?.closest('table')?.dataset.sortKey;
  const sortColumn=active?.closest('th')?.cellIndex;
  const details=new Map([...root.querySelectorAll('[data-party-key]')].map(node=>[node.dataset.partyKey,node.open]));
  const scrollX=$('partyRankings').scrollLeft,scrollY=window.scrollY;
  render();
  for(const node of root.querySelectorAll('[data-party-key]')){
    node.open=details.get(node.dataset.partyKey)||false;
    if(node.open)node.ontoggle?.();
  }
  for(const node of root.querySelectorAll('.partyRecruitEvidence [data-party-key]')){
    node.open=details.get(node.dataset.partyKey)||false;
  }
  $('partyRankings').scrollLeft=scrollX;
  if(window.scrollY!==scrollY)window.scrollTo({top:scrollY});
  if(!active?.isConnected){
    const next=focus?[...root.querySelectorAll('[data-party-focus]')].find(node=>node.dataset.partyFocus===focus):
      [...root.querySelectorAll('table[data-sort-key]')].find(table=>table.dataset.sortKey===sortTable)
        ?.tHead.rows[0].cells[sortColumn]?.querySelector('button');
    next?.focus({preventScroll:true});
  }
}

function drawPartyRecommendations(){
  const format=activePartyFormat();
  if(!format)return;
  const theory=$('partyBasis').value==='theory',note=$('partyTheoryNote');
  note.hidden=!theory;$('partyGoalControl').hidden=theory;
  if(theory){
    const s=huntSimDefaults;
    note.textContent='Uses last-seen weapons and the rank-six model at '+partyFigure(s.mana)+' mana, '+partyFigure(s.vita)+' vita and '+s.targets+' targets.';
  }
  const plan=displayedParty(format);
  preservePartyInteraction(()=>{
    showRecommendedTrio(displayedParty(partyStudy.formats.get(4)),theory);
    showRankedCombos($('partyCombos'),plan,format,theory,partyPrefs.unavailable);
    showPartyPlan($('partyPlan'),plan,format);
    showPartyTrial(plan,format.size);
    drawPartyRankings(plan,format);
    if($('partySetup').open)drawPartySetup();
    $('partyUpdated').textContent=lastPartyUpdate?'Updated '+new Date(lastPartyUpdate).toLocaleTimeString()+
      (livePartyHunt?' · Live hunt can inform trial picks':' · Recorded evidence'):'';
  });
}

function showRecommendedTrio(plan,theory){
  const root=$('partyTrio'),list=partyNode('ul','','partyRoster');
  const basis=theory?'Modeled damage':plan.tested?'Tested lineup · '+partyObjectives[$('partyGoal').value]:'Provisional lineup from recorded recruits';
  root.replaceChildren(partyNode('p','Dragon 6 · Sonia + three recruits · '+basis));
  for(const member of plan.core){
    const slot=partyNode('li','','recommendedSlot');
    slot.append(recommendedIdentity(member.actor),partyNode('strong',readableItem(member.weapon)));
    if(theory){
      slot.append(partyNode('small',Number.isFinite(member.projected)?partyFigure(member.projected,' modeled DPS'):'Modeled weapon tier '+member.grade));
    }else{
      const reading=Number.isFinite(member.median)?partyFigure(member.median,' median DPS')+' · ':'';
      slot.append(partyNode('small',reading+partyEvidenceLabel(member)));
    }
    list.append(slot);
  }
  root.append(list);
  if(plan.core.length<3)root.append(partyNode('p',plan.core.length?
    'More available recruits with distinct, identified weapons are needed to fill this group.':
    'No eligible recruits with identified weapons have been recorded yet.'));
}

function drawPartySetup(){
  const format=activePartyFormat();
  if(!format||!$('partySetup').open)return;
  $('partyBag').replaceChildren(recommendedBag(format.size,displayedParty(format).leader.weapon));
  renderWayfareRecommendations($('wayfareRecommendations'),partyStudy.wayfare);
}

function partyViewVisible(){
  return $('parties').open&&!document.hidden&&!window.frameElement?.hidden;
}

async function loadVisiblePartyPlans(){
  if(!partyStudy)$('partyStatus').textContent='Reading recorded groups…';
  try{
    const options={objective:$('partyGoal').value||'xp',unavailable:[...partyPrefs.unavailable]};
    const study=await loadPartyRecommendations(Infinity,undefined,livePartyHunt,options);
    const rosters=[...study.formats.values()].map(({roster})=>[roster.leader,...roster.ranked].map(row=>({name:row.actor})));
    study.profiles=new Map();
    await loadLineupProfiles(rosters,study.profiles);
    if(!partyViewVisible())return;
    for(const {size,roster} of study.formats.values()){
      for(const recruit of roster.ranked){
        if(recruit.skills?.kit)continue;
        const role=recruitClass(study.profiles.get(recruit.actor)?.role);
        if(role)recruit.skills=modeledPartySkills(role,size);
      }
    }
    partyStudy=study;lastPartyUpdate=Date.now();drawPartyRecommendations();
    $('partyStatus').textContent='';
  }catch(error){
    $('partyStatus').textContent='Could not load party recommendations · '+error.message;
  }
}

async function refreshPartyPlans(){
  if(!partyViewVisible())return;
  if(partyRefresh){
    partyRefreshQueued=true;
    return partyRefresh;
  }
  partyRefresh=(async()=>{
    do{
      partyRefreshQueued=false;
      await loadVisiblePartyPlans();
    }while(partyRefreshQueued&&partyViewVisible());
  })();
  try{await partyRefresh}finally{partyRefresh=null}
}

$('partyBasis').value=localStorage.getItem(partyBasisKey)==='theory'?'theory':'evidence';
$('partyBasis').onchange=()=>{
  localStorage.setItem(partyBasisKey,$('partyBasis').value);drawPartyRecommendations();
};
const savedPartySize=localStorage.getItem(partyConfigKey);
if(['4','9','10'].includes(savedPartySize))$('partyRankSize').value=savedPartySize;
$('partyRankSize').onchange=()=>{
  localStorage.setItem(partyConfigKey,$('partyRankSize').value);drawPartyRecommendations();
};
$('partyGoal').value=localStorage.getItem(partyGoalKey)==='dps'?'dps':'xp';
$('partyGoal').onchange=()=>{
  localStorage.setItem(partyGoalKey,$('partyGoal').value);refreshPartyPlans();
};
$('partyRecruitSearch').oninput=()=>{partyLimit=30;drawPartyRecommendations()};
$('partyMore').onclick=()=>{partyLimit+=30;drawPartyRecommendations()};
$('partySetup').ontoggle=drawPartySetup;
$('parties').ontoggle=refreshPartyPlans;
$('refresh').addEventListener('click',refreshPartyPlans);
const partyCheckpoints=new BroadcastChannel(partyCheckpointChannel);
partyCheckpoints.onmessage=event=>{
  if(event.data&&Object.hasOwn(event.data,'liveHunt'))livePartyHunt=event.data.liveHunt??null;
  return refreshPartyPlans();
};
document.addEventListener('visibilitychange',refreshPartyPlans);
if(window.frameElement)new MutationObserver(refreshPartyPlans).observe(window.frameElement,{attributeFilter:['hidden']});

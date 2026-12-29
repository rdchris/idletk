const archivePageSize=30;
// Keep only list entries, never raw runs. IndexedDB remains authoritative.
const archiveListCache=new Map();
function archiveLocalDay(run){
  const time=huntArchiveDate(run);
  if(!time)return '';
  const date=new Date(time);
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
let recentHuntId='';
let preferredRecentScope=localStorage.getItem('ledger-recent-hunt-scope')==='all'?'all':'cave';
const archiveEntries=new WeakMap(),archiveCaveOrders=new WeakMap();
let huntArchive=null,huntArchiveArt=new Map(),huntArchiveProfiles=new Map();
let selectedArchiveCave='',archiveHuntLimit=archivePageSize,archiveSort='sentryDps';
let archiveRequest=0,archiveCaveFocus=false;

function caveArchiveUrl(key){
  return '#history'+(key?'/'+encodeURIComponent(key):'');
}
function archiveCaveArt(parent,caveName){
  const art=lineupElement(parent,'span','archiveCaveArt');
  art.setAttribute('aria-hidden','true');
  const source=huntArchiveArt.get(caveName)?.cover;
  if(!source)return art;
  const image=lineupElement(art,'img');
  image.alt='';image.loading='lazy';image.src=source;
  image.onerror=()=>image.remove();
  return art;
}
function archiveCaveLink(parent,caveKey,caveName){
  if(!caveKey)return lineupElement(parent,'strong','archiveCaveLink',caveName);
  const link=lineupElement(parent,'a','archiveCaveLink',caveName);
  link.href=caveArchiveUrl(caveKey);
  link.onclick=event=>{
    if(location.hash!==link.hash||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();archiveCaveFocus=true;renderArchiveCaveHunts();
  };
  return link;
}
function orderedPartyMembers(roster){
  const leader=m=>m.role==='Player'||(!m.role&&m.name==='Sonia');
  return [...roster].sort((a,b)=>Number(leader(b))-Number(leader(a))||a.name.localeCompare(b.name));
}
const byArchiveMemberDps=(a,b)=>(b.dps??-1)-(a.dps??-1)||a.name.localeCompare(b.name);
function recentPartyPositions(roster){
  const leader=roster.find(member=>member.role==='Player')||roster.find(member=>!member.role&&member.name.toLowerCase()==='sonia');
  // Reserve position zero for the player even when a historical row has no leader.
  return [leader,...roster.filter(member=>member!==leader).sort(byArchiveMemberDps)];
}
function usesWholeHuntDamage(run){
  return run.confirmedSentryMs===0&&Number.isFinite(run.totalDamage)&&run.roster.some(m=>Number.isFinite(m.wholeDamage));
}
function recentMembers(run){
  return recentPartyPositions(usesWholeHuntDamage(run)?
    run.roster.map(member=>({...member,dps:member.wholeDps,damage:member.wholeDamage})):run.roster);
}
function partyDamageCaption(parent,damage,dps,scope=''){
  const caption=lineupElement(parent,'div','partyDamageCaption');
  lineupElement(caption,'small','',(scope?scope+' · ':'')+archiveNumber(dps)+' DPS · '+archiveNumber(damage)+' damage');
}
function renderArchiveParty(parent,run,recent){
  const {room,monster}=archiveRoomScene(huntArchiveArt.get(run.caveName),run.id);
  if(room){
    parent.style.setProperty('--cave-ground','url("'+room.ground+'")');
    if(room.map)parent.title=roomLabel(room.map,run.caveName);
  }
  const cast=lineupElement(parent,'div','archiveSceneCast');
  if(monster&&!recent){
    const foe=lineupElement(cast,'div','archiveMonster');
    const image=lineupElement(foe,'img');
    image.src=monster;image.alt='Monster from '+run.caveName;image.loading='lazy';
  }
  const group=lineupElement(cast,'div','archiveParty');
  group.setAttribute('aria-label','Hunt party');
  if(!run.roster.length){lineupElement(group,'span','','Party lineup unavailable');return}
  const whole=usesWholeHuntDamage(run);
  const members=recent?.members??(whole?recentMembers(run):orderedPartyMembers(run.roster));
  for(const [position,member] of members.entries()){
    if(!member)continue;
    const figure=lineupElement(group,'figure','archivePartyMember');
    const portrait=linkHuntReport(lineupElement(figure,'a','archiveStandingModel'),run.id,member.name);
    portrait.setAttribute('aria-label','Show recorded skills for '+member.name);
    portrait.append(memberAvatar(member,huntArchiveProfiles.get(member.name),'bottom',false));
    if(recent||whole){
      renderRecentMemberDps(figure,member,position,recent?.baseline?.[position],whole);
      continue;
    }
    const caption=lineupElement(figure,'figcaption','',member.name);
    if(Number.isFinite(member.dps)){
      const rank=1+members.filter(other=>other.dps>member.dps).length;
      lineupElement(caption,'div','','Party #'+rank);
      caption.title=format(member.dps)+' Sentry DPS';
      if(member.personalCaveRank){
        const standing=lineupElement(caption,'div','','Own #'+member.personalCaveRank+'/'+member.personalCaveCount);
        standing.title='This performance among '+member.name+"'s measured hunts in "+run.caveName;
      }
    }else lineupElement(caption,'div','','Unranked');
    partyDamageCaption(figure,hideOverkill?member.effectiveDamage:member.damage,member.dps);
  }
  partyDamageCaption(parent,whole?run.totalDamage:run.sentryDamage,whole?run.standardDps:run.sentryDps,whole?'Whole hunt':'Sentry');
}
const archiveCompactFormat = {format: n => meterNumber(n, 2)};
const archiveNumber=value=>Number.isFinite(value)?archiveCompactFormat.format(value):'—';
function renderRecentMemberDps(figure,member,position,reference,whole=false){
  const measured=Number.isFinite(member.dps);
  const label=position&&measured?'#'+position+' '+member.name:member.name;
  const caption=lineupElement(figure,'figcaption','',label);
  const comparable=measured&&Number.isFinite(reference?.dps)&&(position!==0||member.name===reference.name);
  const higher=comparable&&member.dps>reference.dps,lower=comparable&&member.dps<reference.dps;
  const direction=higher?' above':lower?' below':'';
  const arrow=higher?'▲ ':lower?'▼ ':'';
  const value=lineupElement(caption,'div','recentMemberDps'+direction,arrow+archiveNumber(member.dps));
  lineupElement(caption,'div','',archiveNumber(whole?member.wholeDamage:hideOverkill?member.effectiveDamage:member.damage)+' damage');
  if(!measured)return;
  value.title=format(member.dps)+(whole?' whole-hunt DPS':' Sentry DPS');
  if(comparable){
    const comparison=higher?'Higher than':lower?'Lower than':'Equal to';
    value.title+=' · '+comparison+' '+reference.name+' in the current hunt ('+format(reference.dps)+' DPS)';
  }
}
function archiveVerdict(parent,actual,baseline,unit='DPS'){
  if(!Number.isFinite(actual)||!Number.isFinite(baseline))return;
  const difference=actual-baseline;
  const direction=difference>0?'above':difference<0?'below':'level';
  const distance=baseline>0?Math.abs(100*difference/baseline):null;
  const amount=distance===null?archiveNumber(Math.abs(difference))+' '+unit:
    distance>0&&distance<0.1?'<0.1%':distance.toLocaleString(undefined,{maximumFractionDigits:1})+'%';
  lineupElement(parent,'b','archiveVerdict '+direction,difference?amount+' '+direction:'On target');
}
const archiveTrendMetrics=[
  {key:'sentryDps',label:'Party Sentry DPS',column:'Party DPS',unit:'DPS'},
  {key:'sentryDpsPerMana',label:'DPS / 1M player mana',column:'DPS / 1M',unit:'DPS'},
  {key:'rate',label:'XP/hour with charms',column:'XP/hour with charms',unit:'XP/hour'},
  {key:'rankRate',label:'XP/hour without charms',column:'XP/hour without charms',unit:'XP/hour'}
];
function renderArchiveTrends(parent,run){
  const history=run.previous||[],table=lineupElement(parent,'table','archiveTrendTable');
  table.setAttribute('aria-label','This hunt compared with prior runs');
  const head=lineupElement(lineupElement(table,'thead'),'tr');
  for(const title of ['Metric','This hunt','Prior avg','Change'])lineupElement(head,'th','',title).scope='col';
  const body=lineupElement(table,'tbody');
  for(const {key,label,unit} of archiveTrendMetrics){
    const row=lineupElement(body,'tr');
    lineupElement(row,'th','',label).scope='row';
    const actual=run[key],value=lineupElement(row,'td','archiveTrendCurrent',archiveNumber(actual));
    if(Number.isFinite(actual))value.title=format(actual);
    const readings=history.map(h=>h[key]).filter(Number.isFinite);
    const mean=readings.length?readings.reduce((sum,n)=>sum+n,0)/readings.length:null;
    const avg=lineupElement(row,'td','',archiveNumber(mean));
    if(readings.length!==history.length)lineupElement(avg,'small','',readings.length+' of '+history.length);
    const change=lineupElement(row,'td','','—');
    if(!Number.isFinite(actual)||mean===null)continue;
    const diff=actual-mean;
    change.dataset.direction=diff>0?'up':diff<0?'down':'even';
    const pct=mean>0?Math.abs(diff/mean)*100:null;
    const amount=pct===null?archiveNumber(Math.abs(diff))+' '+unit:
      (pct>0&&pct<0.1?'<0.1':pct.toLocaleString(undefined,{maximumFractionDigits:1}))+'%';
    change.textContent=(diff>0?'+':diff<0?'−':'')+amount;
  }
  if(!history.length)lineupElement(parent,'small','archiveMetricNote','No comparable prior runs');
}
function renderArchivePastRuns(parent,run){
  if(!run.previous?.length)return;
  const details=lineupElement(parent,'details','archivePastRuns');
  lineupElement(details,'summary','','Previous '+run.previous.length+(run.previous.length===1?' run':' runs')+' · oldest first');
  const table=lineupElement(lineupElement(details,'div','tablewrap'),'table');
  const head=lineupElement(lineupElement(table,'thead'),'tr');
  lineupElement(head,'th','','Run ended');
  lineupElement(head,'th','','Poet max mana');
  for(const {column} of archiveTrendMetrics)lineupElement(head,'th','',column);
  const body=lineupElement(table,'tbody');
  for(const prior of run.previous){
    const row=lineupElement(body,'tr');
    lineupTime(lineupElement(row,'td'),prior.ended);
    lineupElement(row,'td','',formatPoetMana(prior.manaRange));
    for(const {key} of archiveTrendMetrics)
      lineupElement(row,'td','',Number.isFinite(prior[key])?format(prior[key]):'—');
  }
}
function renderArchiveBenchmark(parent,title,actual,expected,detail){
  const box=lineupElement(parent,'div','archiveBenchmark');
  lineupElement(box,'strong','archiveMetricLabel',title);
  if(Number.isFinite(actual)||Number.isFinite(expected)){
    archiveVerdict(box,actual,expected);
    const high=Math.max(1,Number.isFinite(actual)?actual:0,Number.isFinite(expected)?expected:0);
    for(const [label,value] of [['Actual',actual],['Expected',expected]]){
      const row=lineupElement(box,'div','archiveGauge');
      lineupElement(row,'small','',label);
      const track=lineupElement(row,'span');
      if(Number.isFinite(value))lineupElement(track,'i').style.width=value/high*100+'%';
      const amount=lineupElement(row,'b','',archiveNumber(value));
      if(Number.isFinite(value))amount.title=format(value)+' DPS';
    }
  }
  lineupElement(box,'small','archiveMetricNote',detail);
}
let archiveReports=new Map();
async function archiveRunReport(run){
  if(!run.complete||run.excluded||run.locations.length!==1||!(run.confirmedSentryMs>0))return {};
  if(!archiveReports.has(run.id)){
    const promise=(async()=>{
      const saved=(await tierRecord(run.id))?.report;
      const current=!hideOverkill&&saved?.schema===12&&!saved.excluded&&saved.completed&&saved.ended===run.ended&&
        saved.total===run.sentryDamage&&saved.damageMs===run.confirmedSentryMs&&saved.duration===run.ms;
      const check=!hideOverkill&&current&&saved.simCheck?.version===simReviewVersion?saved.simCheck:await reviewSimHunt(run.id);
      const baseline=current?saved:await matchedPartyExpectation(run.id,(await readHuntMeasures(run.id)).slices);
      return {expected:baseline.expected,count:baseline.partyHunts,theory:archiveTheoryResult(check,run.confirmedSentryMs)};
    })();
    archiveReports.set(run.id,promise);
  }
  return archiveReports.get(run.id);
}
function renderArchiveBenchmarks(parent,run){
  parent.setAttribute('aria-busy','true');
  lineupElement(parent,'small','archiveMetricNote','Reading hunt comparisons…');
  archiveRunReport(run).then(({expected,count,theory})=>{
    parent.replaceChildren();
    let basis='No matched encounter history';
    if(Number.isFinite(expected))basis='Same room, party size, LFG rank and max mana · '+count+' prior '+(count===1?'hunt':'hunts');
    else{
      const rates=(run.previous||[]).map(h=>h.sentryDpsPerMana).filter(Number.isFinite);
      if(run.sentryCap>0&&rates.length){
        expected=rates.reduce((a,b)=>a+b,0)/rates.length*run.sentryCap/1e6;
        basis='At this mana · average efficiency of '+rates.length+' prior '+(rates.length===1?'hunt':'hunts');
      }
    }
    renderArchiveBenchmark(parent,'Party expectation',run.sentryDps,expected,basis);
    renderArchiveBenchmark(parent,'Recruit theory',theory?.actual,theory?.expected,theory?
      theory.names.join(', ')+' · '+(hideOverkill?'HP-capped actual / full-hit model':'modeled direct DPS')+' · '+theory.bases.join(' / ').toLowerCase():
      'No matched recruit model for this capture');
  }).catch(()=>{
    parent.replaceChildren();lineupElement(parent,'small','archiveMetricNote','Hunt comparison could not be read.');
  }).finally(()=>parent.setAttribute('aria-busy','false'));
}
async function pickArchivedHunt(side,id){
  let hunt;
  await visitHuntSummaries(result=>{hunt=result},true,{ids:[id],includeExcluded:false});
  if(!hunt)return;
  $('huntDuel').open=true;
  pickHunt(side,hunt);
}
function archivedHuntRoute(id,actor){
  return 'history/hunt/'+encodeURIComponent(id)+(actor?'/'+encodeURIComponent(actor):'');
}
function linkHuntReport(link,id,actor){
  link.dataset.huntReport=archivedHuntRoute(id,actor);
  link.href='#'+link.dataset.huntReport;
  link.onclick=event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    openArchivedHunt(id,{actor,trigger:link}).catch(fail);
  };
  return link;
}
function bindHuntReportButton(button,id){
  button.dataset.huntReport=archivedHuntRoute(id);
  button.onclick=()=>openArchivedHunt(id,{trigger:button}).catch(fail);
}
function saveHuntReportOrigin(trigger){
  const row=trigger?.closest('[data-hunt-entry],[data-rank-entry]');
  const origin={route:location.hash,scroll:window.scrollY};
  if(row?.parentElement.id){
    origin.list=row.parentElement.id;
    origin.entry=row.dataset.rankEntry??row.dataset.huntEntry;
    origin.offset=row.getBoundingClientRect().top;
    origin.report=trigger.dataset.huntReport;
    origin.action=trigger.dataset.rankAction;
  }
  history.replaceState({...history.state,huntReportOrigin:origin},'');
}
function restoreHuntReportOrigin(origin,heading){
  const list=origin.list&&$(origin.list);
  const row=list&&[...list.children].find(el=>(el.dataset.rankEntry??el.dataset.huntEntry)===origin.entry);
  if(!row){
    window.scrollTo(0,origin.scroll);
    heading.tabIndex=-1;
    heading.focus({preventScroll:true});
    return;
  }
  const report=[...row.querySelectorAll('[data-hunt-report]')].find(el=>
    el.dataset.huntReport===origin.report&&el.dataset.rankAction===origin.action&&el.getClientRects().length);
  const target=report||row.querySelector('summary,button,a');
  window.scrollTo(0,window.scrollY+row.getBoundingClientRect().top-origin.offset);
  if(target){
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
  }
}
async function openArchivedHunt(id,{actor,trigger}={}){
  const route=archivedHuntRoute(id,actor);
  const current=location.hash;
  const fromReport=current.startsWith('#history/hunt/');
  const source=(fromReport?history.state?.archiveReportReturn:current)||'#history';
  if(current!=='#'+route){
    if(!fromReport)saveHuntReportOrigin(trigger);
    const depth=fromReport?(history.state?.archiveReportDepth||0):0;
    const state=fromReport&&!depth?null:{archiveReportReturn:source,archiveReportDepth:depth+1};
    if(navigateArchiveView(route,state))return;
  }
  await showArchivedHunt(id,{actor});
}
async function showArchivedHunt(id,{actor}={}){
  const target=$('huntDetails');
  target.hidden=false;
  target.replaceChildren();
  const loading=lineupElement(target,'p','archiveEmptyState','Reading hunt…');
  loading.setAttribute('role','status');
  target.setAttribute('aria-busy','true');
  $('archiveTitle').focus({preventScroll:true});
  window.scrollTo(0,0);
  const version=detailVersion+1;
  try{await showHunt(id,{actor})}
  finally{
    if(version===detailVersion){
      loading.remove();
      target.removeAttribute('aria-busy');
    }
  }
}
const openRecordedHunt=openArchivedHunt;
const mobDebuffPercent=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1});
function mobDebuffSource(name){
  const family=weaponRiderFamily(name);
  const key=family||(/^[a-z0-9_+]+$/.test(name)?name:null);
  const weapon=key&&rankWeapon(key);
  if(!weapon?.icon)return {label:readableItem(name)};
  const proc=Object.hasOwn(weaponData,weapon.icon)?weaponData[weapon.icon]:null;
  const rider=family&&family!==name?name:null;
  return {weapon,rider,description:proc?.summary,label:[weapon.label,rider||proc?.label].filter(Boolean).join(' · ')};
}
function renderMobDebuffs(parent,run){
  const strip=lineupElement(parent,'div','mobDebuffStrip');
  const data=run.mobDebuffs;
  if(!data?.observedMs){
    lineupElement(strip,'small','mobDebuffMissing','Debuff uptime · Unrecorded');
    return;
  }
  const duration=ms=>ms>0&&ms<1000?ms+' ms':ms<60000?ms/1000+'s':comparisonDuration(ms);
  const percent=ms=>mobDebuffPercent.format(ms/data.observedMs);
  const sampled=duration(data.observedMs);
  const details=lineupElement(strip,'details','mobDebuffDetails');
  const summary=lineupElement(details,'summary');
  lineupElement(summary,'span','','Debuff uptime');
  lineupElement(summary,'strong','',percent(data.anyMs));
  lineupElement(summary,'span','mobDebuffTime',duration(data.anyMs));
  const note='Time with any debuff on a living mob. Overlapping effects count once in the total. Sampled '+sampled+' of '+duration(run.ms)+'.';
  summary.title=note;
  lineupElement(details,'p','',note);
  const entries=Object.entries(data.effects).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  if(!entries.length){lineupElement(details,'p','',data.anyMs?'Individual effects were not recorded.':'No debuffs observed.');return}
  const chips=lineupElement(summary,'span','mobDebuffEffects');
  const list=lineupElement(details,'ul');
  for(const [name,ms] of entries){
    const {weapon,rider,label,description}=mobDebuffSource(name);
    const uptime=percent(ms),active=duration(ms);
    const chip=lineupElement(chips,'span','mobDebuffChip');
    chip.title=[label,uptime+' uptime on living mobs ('+active+' of '+sampled+' sampled).',description].filter(Boolean).join('\n');
    if(weapon){
      const image=weaponImage(weapon);
      image.alt=weapon.label;
      chip.append(image);
      if(rider)lineupElement(chip,'span','',rider.split(' · ').at(-1));
    }else lineupElement(chip,'span','',label);
    lineupElement(chip,'strong','',uptime);
    const item=lineupElement(list,'li');
    lineupElement(item,'span','',label);
    lineupElement(item,'strong','',uptime);
    lineupElement(item,'span','mobDebuffTime',active);
    if(description)lineupElement(item,'small','mobDebuffDescription',description);
  }
}
function renderArchiveBag(parent,roster){
  const player=roster.find(member=>member.role==='Player')||roster.find(member=>!member.role&&isSoniaName(member.name));
  const bag=lineupElement(parent,'div','archiveBag');
  lineupElement(bag,'span','',(player?.name||'Player')+'’s bag');
  bag.append(soniaBagBadge(player?.bagItems));
}
function renderArchiveHunt(parent,run,recent){
  const card=lineupElement(parent,'article','archiveHuntCard');
  card.dataset.huntEntry=run.id;
  const meta=lineupElement(card,'div','archiveHuntMeta');
  const identity=lineupElement(meta,'div','archiveIdentity');
  if(recent)archiveCaveLink(identity,run.caveKey,run.caveName);
  else lineupElement(identity,'strong','archiveCaveLink',run.caveName);
  const date=lineupElement(identity,'div','archiveHuntDate');
  if(run.ended||run.date)lineupTime(date,run.ended||run.date);
  else date.textContent='Undated capture';
  const rank=run.caveRank?('Cave DPS rank #'+run.caveRank+' of '+run.caveRankedCount):'Unranked by DPS';
  const rankLabel=lineupElement(identity,'span','archiveHuntRank',rank);
  if(run.caveRank)rankLabel.title='Rank by total Sentry DPS in '+run.caveName;
  const time=lineupElement(identity,'span','archiveSentryTime','Sentry Room time ');
  lineupElement(time,'strong','',formatSentryDuration(run.sentryMs));
  if(Number.isFinite(run.sentryPct))lineupElement(time,'span','',' · '+formatSentryPercent(run.sentryPct));
  lineupElement(identity,'small','archiveTargeting',run.targeting);
  lineupElement(identity,'small','archiveMana','Poet max mana · '+formatPoetMana(run.manaRange));
  renderHuntLoot(lineupElement(identity,'details','huntLoot'),run,(recent?'recent:':'cave:')+run.id,false);
  const actions=lineupElement(meta,'div','archiveHuntActions');
  const open=lineupElement(actions,'button','','View hunt');open.type='button';
  open.setAttribute('aria-label','View hunt in '+run.caveName+' · '+date.textContent);
  bindHuntReportButton(open,run.id);
  if(!recent&&!run.excluded){
    for(const side of ['A','B']){
      const pick=lineupElement(actions,'button','','Set '+side);pick.type='button';
      pick.setAttribute('aria-label','Set comparison hunt '+side+' · '+date.textContent);
      pick.onclick=()=>pickArchivedHunt(side,run.id).catch(fail);
    }
  }
  const scene=lineupElement(card,'div','archiveReportScene');
  renderArchiveParty(lineupElement(scene,'div','archivePartyStage'),run);
  renderArchiveBag(scene,run.roster);
  const history=lineupElement(card,'div','archiveHistoryScores');
  const heading=lineupElement(history,'div','archiveScoreHeading');
  lineupElement(heading,'strong','','This hunt vs. last five');
  if(run.size>0)lineupElement(heading,'span','',run.size+'-person · '+run.caveName);
  renderArchiveTrends(history,run);
  renderArchivePastRuns(history,run);
  const benchmarks=lineupElement(card,'div','archiveBenchmarks');
  renderArchiveBenchmarks(benchmarks,run);
  const panel=lineupElement(card,'div','archiveContributions');
  const whole=usesWholeHuntDamage(run);
  const dps=whole?run.standardDps:run.sentryDps,cap=whole?run.cap:run.sentryCap;
  const perMana=rate=>Number.isFinite(rate)&&cap>0?rate*1e6/cap:null;
  const title=whole?'Whole-hunt contributions':'Sentry contributions';
  lineupElement(panel,'strong','',title);
  const table=lineupElement(panel,'table');
  table.setAttribute('aria-label',title);
  const header=lineupElement(lineupElement(table,'thead'),'tr');
  for(const label of ['Member','DPS','Per 1M mana'])lineupElement(header,'th','',label);
  if(!whole)lineupElement(header,'th','','Cave rank');
  const footer=lineupElement(lineupElement(table,'tfoot'),'tr');
  lineupElement(footer,'th','','Party total');
  lineupElement(footer,'td','',Number.isFinite(dps)?format(dps):'—');
  lineupElement(footer,'td','',archiveNumber(perMana(dps)));
  if(!whole)lineupElement(footer,'td','',run.caveRank?'#'+run.caveRank:'—');
  const body=lineupElement(table,'tbody');
  const roster=whole?recentMembers(run).filter(Boolean):run.roster;
  for(const member of [...roster].sort(byArchiveMemberDps)){
    const row=lineupElement(body,'tr');
    lineupElement(row,'td','',member.name);
    lineupElement(row,'td','',Number.isFinite(member.dps)?format(member.dps):'—');
    lineupElement(row,'td','',archiveNumber(perMana(member.dps)));
    if(!whole){
      const rank=lineupElement(row,'td','',member.personalCaveRank?'#'+member.personalCaveRank:'—');
      rank.title='All-time rank for '+member.name+' in this cave';
    }
  }
  renderMobDebuffs(card,run);
}
function archiveHuntTimestamp(parent,ended){
  const time=lineupElement(parent,'time');
  time.dateTime=new Date(ended).toISOString();
  lineupElement(time,'span','',archiveHuntDayFormat.format(ended));
  lineupElement(time,'span','',archiveHuntClockFormat.format(ended));
}
function renderArchiveXpLeaders(){
  const leaders=huntArchive.xpLeaders, rows=$('archiveXpRows');
  rows.replaceChildren();
  $('archiveXpLeaders').hidden=!huntArchive.caves.length;
  $('archiveXpTable').hidden=!leaders.length;
  $('archiveXpEmpty').hidden=!!leaders.length;
  let rank=0;
  for(const [index,run] of leaders.entries()){
    if(!index||run.rate!==leaders[index-1].rate)rank=index+1;
    const row=lineupElement(rows,'tr',rank===1?'xpWinner':'');
    row.dataset.huntEntry=run.id;
    lineupElement(row,'td','','#'+rank);
    const heading=lineupElement(row,'th');
    heading.scope='row';
    const link=lineupElement(heading,'a','archiveXpLink');
    if(run.locations.length===1)archiveCaveArt(link,run.locations[0].name);
    const identity=lineupElement(link,'span','',run.locations.map(c=>c.name).join(' / '));
    linkHuntReport(link,run.id);
    const date=huntArchiveDate(run);
    if(date)archiveHuntTimestamp(identity,date);
    lineupElement(row,'td','archiveXpRate',archiveNumber(run.rate)).title=format(run.rate);
    lineupElement(row,'td','',archiveNumber(run.xp)).title=format(run.xp);
    lineupElement(row,'td','',comparisonDuration(run.ms));
    lineupElement(row,'td','',formatSentryDuration(run.sentryMs));
  }
}
function renderArchiveCaves(){
  const gallery=$('archiveCaves');gallery.replaceChildren();
  for(const cave of huntArchive.caves){
    const card=lineupElement(gallery,'a','archiveCaveCard');
    card.href=caveArchiveUrl(cave.key);
    archiveCaveArt(card,cave.name);
    const label=lineupElement(card,'span','archiveCaveCaption');
    lineupElement(label,'strong','',cave.name);
    lineupElement(label,'span','',cave.hunts.length+' '+(cave.hunts.length===1?'hunt':'hunts'));
  }
}
function renderArchiveCaveHunts(){
  const cave=huntArchive?.caves.find(c=>c.key===selectedArchiveCave);
  $('archiveCaveLibrary').hidden=!!cave||!huntArchive?.caves.length;
  $('archiveCavePanel').hidden=!cave;
  if(!cave)return;
  $('archiveCaveTitle').textContent=cave.name;
  const totalLabel=cave.hunts.length+' '+(cave.hunts.length===1?'hunt':'hunts')+' · '+cave.rankedCount+' ranked by Sentry DPS';
  const rows=$('archiveCaveHunts');rows.replaceChildren();
  let orders=archiveCaveOrders.get(cave);
  if(!orders)archiveCaveOrders.set(cave,orders=new Map());
  if(!orders.has(archiveSort))orders.set(archiveSort,archiveSort==='sentryDps'?cave.hunts:
    archiveSort==='oldest'?sortHuntArchive(cave.hunts,'date',false):sortHuntArchive(cave.hunts,archiveSort));
  const day=$('archiveDay').value;
  $('archiveClearDay').hidden=!day;
  const ordered=orders.get(archiveSort);
  const matches=day?ordered.filter(run=>archiveLocalDay(run)===day):ordered;
  const shown=matches.slice(0,archiveHuntLimit);
  $('archiveCaveCount').textContent=totalLabel+' · Showing '+shown.length+' of '+matches.length+(day?' on this date':'');
  for(const run of shown)renderArchiveHunt(rows,run,false);
  if(!matches.length)lineupElement(rows,'p','','No hunts ended on this date. Choose All dates to see the full cave history.');
  $('archiveMoreHunts').hidden=matches.length<=archiveHuntLimit;
  if(archiveCaveFocus){
    archiveCaveFocus=false;$('archiveCaveTitle').focus({preventScroll:true});
    $('archiveCavePanel').scrollIntoView({block:'start'});
  }
}
function renderHuntArchive(){
  if(!$('recent-hunts').hidden){
    const focus=huntArchive.latest,option=$('recentScopeCave'),scope=$('recentScope');
    option.disabled=!focus?.caveKey;
    option.textContent=option.disabled?'Same cave':'Same cave · '+focus.caveName;
    scope.value=option.disabled?'all':preferredRecentScope;
    const {recent}=huntArchive.recentScopes[scope.value];
    $('recentStatus').hidden=!!focus;
    $('recentStatus').textContent=focus?'':'Finish a hunt while connected to see it here. Stopped early? Find partial captures in Archived Hunts.';
    $('recentReports').hidden=!recent.length;
    $('recentCaveTitle').textContent=recent.length?'Last '+recent.length+(recent.length===1?' hunt':' hunts')+
      (scope.value==='cave'?' in '+focus.caveName:' across all caves'):'Recent hunt reports';
    $('archiveRecentHunts').replaceChildren();
    if($('recentReports').open)renderRecentReports();
    renderRecentComparison();
  }else if(!$('history').hidden){
    $('archiveEmpty').hidden=huntArchive.caves.length>0;
    renderArchiveXpLeaders();
    renderArchiveCaves();
    renderArchiveCaveHunts();
  }
}
function orderRecentHunts(runs){
  return $('recentOrder').value==='poetMaxMana'?sortHuntArchive(runs,'poetMaxMana'):runs;
}
function renderRecentReports(){
  const list=$('archiveRecentHunts');
  if(!$('recentReports').open||list.children.length||!huntArchive)return;
  const recent=huntArchive.recentScopes[$('recentScope').value].recent;
  for(const run of orderRecentHunts(recent))renderArchiveHunt(list,run,true);
}
$('recentReports').ontoggle=renderRecentReports;

const archiveHuntDayFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'});
const archiveHuntClockFormat=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
function recentScores(run,includeCharms,weighted){
  const hunt=huntBoardMeasurements(run);
  return ['dps','totalDps',includeCharms?'xp':'rankXp','rate','rankRate'].map(key=>huntScore(hunt,key,weighted));
}
function showRecentDelta(cell,current,reference){
  const delta=recapDifference(current,reference);
  cell.textContent=(delta>0?'+':'')+archiveNumber(delta);
  if(delta===null)return;
  cell.dataset.direction=delta>0?'up':delta<0?'down':'even';
  cell.title=signedHuntNumber(delta);
}
function scorecardMetric(list,label,value){
  const metric=lineupElement(list,'div');
  lineupElement(metric,'dt','',label);
  return lineupElement(metric,'dd','',value);
}
const recentScoreLabels=['Party Sentry DPS','Total DPS','Kill XP','XP/hour with charms','XP/hour without charms'];
function renderRecentShares(panel,roster,whole){
  const members=roster.filter(Boolean);
  if(!members.length||members.some(m=>!Number.isFinite(m.dps)||m.dps<0))return;
  const total=members.reduce((sum,m)=>sum+m.dps,0);
  if(!total)return;
  const group=lineupElement(panel,'div','recentShares');
  lineupElement(group,'strong','',whole?'Member whole-hunt DPS share':'Member Sentry DPS share');
  const bar=lineupElement(group,'div','recentShareBar');
  bar.setAttribute('aria-hidden','true');
  const legend=lineupElement(group,'ul');
  for(const member of members){
    const share=member.dps/total;
    const label=member.name+' '+(share*100).toFixed(1)+'%';
    const segment=lineupElement(bar,'span');
    segment.style.width=share*100+'%';
    segment.title=label;
    lineupElement(legend,'li','',label);
  }
}
function renderRecentDifference(rows,currentParty,scores,benchmark,benchmarkRank,includeCharms,weighted){
  const row=lineupElement(rows,'section','recentDifference');
  const heading=lineupElement(row,'h4','','Difference');
  lineupElement(heading,'small','','This hunt − all-time #'+benchmarkRank);
  const list=lineupElement(row,'div','recentDeltaParty');
  const referenceParty=recentMembers(benchmark);
  for(const [position,member] of currentParty.entries()){
    if(!member)continue;
    const sameBasis=usesWholeHuntDamage(huntArchive.latest)===usesWholeHuntDamage(benchmark);
    const reference=sameBasis&&(position!==0||member.name===referenceParty[0]?.name)?referenceParty[position]:null;
    const pair=lineupElement(list,'span');
    pair.title=reference?member.name+' vs '+reference.name:'No matching party position';
    lineupElement(pair,'span','',position?'#'+position+' '+member.name:member.name);
    showRecentDelta(lineupElement(pair,'strong'),member.dps,reference?.dps);
  }
  if(!list.children.length)list.textContent='—';
  const baseline=recentScores(benchmark,includeCharms,weighted);
  if(weighted)lineupElement(row,'small','recentScoreBasis','DPS and XP differences per 1M player max mana');
  const metrics=lineupElement(row,'dl','recentDeltaMetrics');
  scores.forEach((score,i)=>showRecentDelta(scorecardMetric(metrics,recentScoreLabels[i],''),score,baseline[i]));
}
function renderRecentComparison(){
  if(!huntArchive?.leaders)return;
  const {latest,recentScopes,leaders}=huntArchive, rows=$('recapRunRows');
  const latestRow=$('recentLatestHunt');
  const manaOrder=$('recentOrder').value==='poetMaxMana';
  latestRow.replaceChildren();
  latestRow.hidden=!latest||manaOrder;
  rows.replaceChildren();
  $('recapRuns').hidden=!latest;
  refreshRecentPair();
  if(!latest){hideRecentPodium();return}
  const metric=$('recentMetric').value,weighted=$('recentBasis').value==='mana';
  const includeCharms=$('recentIncludeCharms').checked;
  const scope=$('recentScope').value;
  const pool=scope==='cave'?leaders.filter(h=>h.run.caveKey===latest.caveKey):leaders;
  const ranked=rankHuntScores(huntBoardXp(pool,includeCharms),metric,weighted);
  const winners=ranked.slice(0,3);
  const caveBest=latest.caveKey && ranked.find(h=>h.run.caveKey===latest.caveKey);
  const ranks=huntPlacements(ranked,metric,weighted);
  const podiumRanks=new Map(winners.map(h=>[h.id,ranks.get(h.id)]));
  const latestRank=ranks.get(latest.id);
  if(latestRank<=3){
    // A focused hunt can share third place beyond the three comparison rows.
    podiumRanks.set(latest.id,latestRank);
    renderRecentPodium(latest,latestRank,metric,weighted,includeCharms,scope);
  }else hideRecentPodium();
  const benchmark=winners.find(h=>h.id!==latest.id);
  $('recentRankStatus').hidden=!!benchmark;
  $('recentRankStatus').textContent=winners.length?'This hunt is the only qualifying hunt in this ranking.':'No qualifying hunts for this ranking.';
  const ordered=new Map([[latest.id,latest]]);
  for(const run of [...winners.map(h=>h.run),caveBest?.run,...recentScopes[scope].prior]){
    if(run&&!ordered.has(run.id))ordered.set(run.id,run);
  }
  const currentParty=recentMembers(latest);
  if(benchmark)renderRecentDifference(rows,currentParty,recentScores(latest,includeCharms,weighted),benchmark.run,ranks.get(benchmark.id),includeCharms,weighted);
  for(const run of orderRecentHunts([...ordered.values()])){
    const scores=recentScores(run,includeCharms,weighted);
    const current=run===latest,rank=podiumRanks.get(run.id),best=run.id===caveBest?.id;
    const row=lineupElement(current&&!manaOrder?latestRow:rows,'article',((best||rank?'recentWinner ':'')+(current?'recentLatest':'')).trim());
    row.dataset.huntEntry=run.id;
    const heading=lineupElement(row,'div','recentCardHeader');
    const open=lineupElement(heading,'button','recentRankLink');
    open.type='button';
    lineupElement(open,'strong','',run.caveName||run.cave||'Unknown cave');
    const when=huntArchiveDate(run);
    if(when){
      archiveHuntTimestamp(open,when);
    }
    lineupElement(open,'span','recentOpenLabel','View report');
    bindHuntReportButton(open,run.id);
    const disclosure=lineupElement(heading,'button','compactParty','Show party and loot');
    disclosure.type='button';
    disclosure.setAttribute('aria-expanded','false');
    disclosure.onclick=()=>{
      const expanded=disclosure.getAttribute('aria-expanded')!=='true';
      disclosure.setAttribute('aria-expanded',String(expanded));
      disclosure.textContent=expanded?'Hide party and loot':'Show party and loot';
    };
    if(current)lineupElement(heading,'span','recentLatestLabel',recentHuntId===run.id?'This hunt':'Latest hunt');
    if(best)lineupElement(heading,'span','recentWinnerLabel','Cave best');
    if(rank)lineupElement(heading,'span','recentWinnerLabel','All-time #'+rank);
    const party=lineupElement(row,'div','recentCardParty');
    const members=current?currentParty:recentMembers(run);
    renderArchiveParty(lineupElement(party,'div','archivePartyStage recentPartyStage'),run,{
      members,baseline:current||usesWholeHuntDamage(run)!==usesWholeHuntDamage(latest)?null:currentParty
    });
    renderArchiveBag(party,run.roster);
    const panel=lineupElement(row,'div','recentCardScores');
    if(weighted)lineupElement(panel,'small','recentScoreBasis','DPS and XP per 1M player max mana');
    const metrics=lineupElement(panel,'dl','recentScoreMetrics');
    scores.forEach((score,i)=>{
      const cell=scorecardMetric(metrics,recentScoreLabels[i],archiveNumber(score));
      if(Number.isFinite(score))cell.title=format(score);
    });
    scorecardMetric(metrics,'Capture time',formatSentryDuration(run.ms));
    scorecardMetric(metrics,'Whole-hunt damage',archiveNumber(run.totalDamage));
    scorecardMetric(metrics,'Sentry damage',archiveNumber(run.sentryDamage));
    scorecardMetric(metrics,'Poet max mana',formatPoetMana(run.manaRange));
    if(Number.isFinite(run.rate)&&run.rankRate>0){
      scorecardMetric(metrics,'Charm XP multiplier',(run.rate/run.rankRate).toFixed(2)+'×');
    }
    renderRecentShares(panel,members,usesWholeHuntDamage(run));
    const detailCell=lineupElement(row,'footer','recentCardDetails');
    renderMobDebuffs(detailCell,run);
    renderHuntLoot(lineupElement(detailCell,'details','huntLoot'),run,'comparison:'+run.id,false);

  }
}
// The completion checkpoint, review and navigation can all request the same scan.
let archiveRefresh=null;
function refreshHuntArchive(){
  archiveRequest++;
  if(!archiveRefresh){
    archiveRefresh=Promise.resolve().then(async()=>{
      try{
        let request;
        do{
          request=archiveRequest;
          await readHuntArchive(request);
        }while(request!==archiveRequest);
      }catch(error){
        $('archiveProgress').hidden=false;
        $('archiveProgress').textContent='Could not finish loading hunts. '+error.message;
        throw error;
      }finally{archiveRefresh=null}
    });
  }
  return archiveRefresh;
}
async function readHuntArchive(request){
  const entries=[],sprites=new Map(),recentVisible=!$('recent-hunts').hidden;
  const leaders=[],seen=new Set(),progress=$('archiveProgress');
  progress.hidden=false;
  progress.textContent='Reading saved hunts…';
  function append(entry,leader){
    seen.add(entry.id);
    if(request!==archiveRequest)return;
    for(const member of entry.roster){
      if(!member.portrait)continue;
      const shared=sprites.get(member.portrait);
      if(shared)member.portrait=shared;
      else sprites.set(member.portrait,member.portrait);
    }
    entries.push(entry);
    if(entries.length===1||entries.length%10===0)
      progress.textContent='Reading saved hunts… '+entries.length+' found';
    if(recentVisible){
      if(leader){
        const location=entry.locations.length===1?entry.locations[0]:null;
        leaders.push({...leader,run:{...entry,caveKey:location?.key,
          caveName:location?.name||entry.locations.map(c=>c.name).join(' / ')}});
      }
    }
  }
  await visitHuntSummaries((hunt,segments,meta)=>{
    let entry=archiveEntries.get(hunt);
    if(!entry){entry=huntArchiveEntry(hunt,segments);archiveEntries.set(hunt,entry)}
    const leader=huntBoardEntry(hunt);
    if(meta?.revision)archiveListCache.set(meta.id,{revision:meta.revision,entry,leader});
    append(entry,leader);
  },true,{reuseSummary(meta){
    const cached=archiveListCache.get(meta.id);
    if(!cached||cached.revision!==meta.revision)return false;
    append(cached.entry,cached.leader);
    return true;
  }});
  if(request!==archiveRequest)return;
  for(const id of archiveListCache.keys())if(!seen.has(id))archiveListCache.delete(id);
  const next=buildHuntArchive(entries,recentVisible?recentHuntId:'');
  next.leaders=leaders;
  const cave=next.caves.find(c=>c.key===selectedArchiveCave);
  const roster=recentVisible?[]:(cave?.hunts||[]).map(run=>run.roster);
  if(recentVisible){
    for(const {recent,prior} of Object.values(next.recentScopes)){
      for(const run of [...recent,...prior])roster.push(run.roster);
    }
    for(const {run} of leaders)roster.push(run.roster);
  }
  const portraits=new Map();
  const [art]=await Promise.all([
    loadCaveArt(next.caves.map(c=>c.name)),
    loadLineupProfiles(roster,portraits)
  ]);
  if(request!==archiveRequest)return;
  progress.hidden=!entries.length;
  const days=entries.map(archiveLocalDay).filter(Boolean).sort();
  progress.textContent=entries.length+' saved hunts'+(days.length?' · '+days[0]+' through '+days.at(-1):'');
  huntArchive=next;huntArchiveArt=art;huntArchiveProfiles=portraits;archiveReports=new Map();
  renderHuntArchive();
}
for(const id of ['recentMetric','recentBasis','recentIncludeCharms'])$(id).onchange=renderRecentComparison;
$('recentOrder').onchange=renderHuntArchive;
$('recentScope').onchange=()=>{
  preferredRecentScope=$('recentScope').value;
  localStorage.setItem('ledger-recent-hunt-scope',preferredRecentScope);
  renderHuntArchive();
};
function openHuntArchive(route){
  let cave='';
  try{cave=decodeURIComponent(route||'')}catch{}
  if(selectedArchiveCave!==cave){
    $('archiveDay').value='';
    selectedArchiveCave=cave;archiveHuntLimit=archivePageSize;archiveCaveFocus=!!cave;
    $('huntDetails').hidden=true;detailVersion++;
  }
  if(huntArchive)renderArchiveCaveHunts();
  return refreshHuntArchive().catch(fail);
}
$('archiveDay').onchange=()=>{archiveHuntLimit=archivePageSize;renderArchiveCaveHunts()};
$('archiveClearDay').onclick=()=>{$('archiveDay').value='';$('archiveDay').onchange()};
$('archiveHuntSort').onchange=event=>{
  archiveSort=event.target.value;archiveHuntLimit=archivePageSize;renderArchiveCaveHunts();
};
$('archiveMoreHunts').onclick=()=>{
  archiveHuntLimit+=archivePageSize;renderArchiveCaveHunts();
};
let archiveUpdateTimer;
function refreshVisibleHuntArchive(){
  if($('history').hidden && $('recent-hunts').hidden)return;
  clearTimeout(archiveUpdateTimer);
  archiveUpdateTimer=setTimeout(()=>refreshHuntArchive().catch(fail),60);
}
const archiveReviewUpdates=new BroadcastChannel('idletk-hunt-reviews');
archiveReviewUpdates.onmessage=refreshVisibleHuntArchive;
const archiveCheckpoints=new BroadcastChannel(partyCheckpointChannel);
archiveCheckpoints.onmessage=({data})=>{
  if(data?.finished||(data?.changedHunts?.length&&!Object.hasOwn(data,'liveHunt'))){
    refreshVisibleHuntArchive();
    refreshHuntRanks();
  }
};

globalThis.chrome?.storage?.onChanged?.addListener((changes,area)=>{
  if(area==='local'&&Object.keys(changes).some(key=>key.startsWith(caveArtPrefix)))refreshVisibleHuntArchive();
});

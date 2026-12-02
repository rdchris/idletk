const archivePageSize=30;
let recentHuntId='';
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
  const leader=m=>m.role==='Player'||m.name==='Sonia';
  return [...roster].sort((a,b)=>Number(leader(b))-Number(leader(a))||a.name.localeCompare(b.name));
}
const byArchiveMemberDps=(a,b)=>(b.dps??-1)-(a.dps??-1)||a.name.localeCompare(b.name);
function recentPartyPositions(roster){
  const sonia=roster.find(member=>member.name.toLowerCase()==='sonia')||roster.find(member=>member.role==='Player');
  return [sonia,...roster.filter(member=>member!==sonia).sort(byArchiveMemberDps)];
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
  const members=recent?.members??orderedPartyMembers(run.roster);
  for(const [position,member] of members.entries()){
    if(!member)continue;
    const figure=lineupElement(group,'figure','archivePartyMember');
    lineupElement(figure,'div','archiveStandingModel').append(memberAvatar(member,huntArchiveProfiles.get(member.name),'bottom',false,recent?56:undefined));
    if(recent){
      renderRecentMemberDps(figure,member,position,recent.baseline?.[position]);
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
  }
}
const archiveCompactFormat=new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:2});
const archiveNumber=value=>Number.isFinite(value)?archiveCompactFormat.format(value):'—';
function renderRecentMemberDps(figure,member,position,reference){
  const measured=Number.isFinite(member.dps);
  const label=position&&measured?'#'+position+' '+member.name:member.name;
  const caption=lineupElement(figure,'figcaption','',label);
  const comparable=measured&&Number.isFinite(reference?.dps);
  const higher=comparable&&member.dps>reference.dps,lower=comparable&&member.dps<reference.dps;
  const direction=higher?' above':lower?' below':'';
  const arrow=higher?'▲ ':lower?'▼ ':'';
  const value=lineupElement(caption,'div','recentMemberDps'+direction,arrow+archiveNumber(member.dps));
  if(!measured)return;
  value.title=format(member.dps)+' Sentry DPS';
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
  {key:'sentryDpsPerMana',label:'DPS / 1M Sonia mana',column:'DPS / 1M',unit:'DPS'},
  {key:'rate',label:'Kill XP/hour',column:'XP/hour',unit:'XP/hour'}
];
function renderArchiveTrends(parent,run){
  const history=run.previous||[], columns=lineupElement(parent,'div','archiveTrends');
  for(const {key,label,unit} of archiveTrendMetrics){
    const block=lineupElement(columns,'div','archiveTrend');
    lineupElement(block,'strong','archiveMetricLabel',label);
    const value=lineupElement(block,'div','archiveMetricValue',archiveNumber(run[key]));
    if(Number.isFinite(run[key]))value.title=format(run[key]);
    const previous=history.map(h=>h[key]).filter(Number.isFinite);
    const mean=previous.length?previous.reduce((a,b)=>a+b,0)/previous.length:null;
    archiveVerdict(block,run[key],mean,unit);
    const note=mean!==null?'Prior '+previous.length+(previous.length!==history.length?' of '+history.length:'')+' avg '+archiveNumber(mean):
      history.length?'Prior readings unavailable':'No comparable prior runs';
    lineupElement(block,'small','archiveMetricNote',note);
  }
}
function renderArchivePastRuns(parent,run){
  if(!run.previous?.length)return;
  const details=lineupElement(parent,'details','archivePastRuns');
  lineupElement(details,'summary','','Previous runs · oldest first');
  const table=lineupElement(lineupElement(details,'div','tablewrap'),'table');
  const head=lineupElement(lineupElement(table,'thead'),'tr');
  lineupElement(head,'th','','Run ended');
  for(const {column} of archiveTrendMetrics)lineupElement(head,'th','',column);
  const body=lineupElement(table,'tbody');
  for(const prior of run.previous){
    const row=lineupElement(body,'tr');
    lineupTime(lineupElement(row,'td'),prior.ended);
    for(const {key} of archiveTrendMetrics)
      lineupElement(row,'td','',Number.isFinite(prior[key])?format(prior[key]):'—');
  }
}
function renderArchiveBenchmark(parent,title,actual,expected,detail){
  const box=lineupElement(parent,'div','archiveBenchmark');
  lineupElement(box,'strong','archiveMetricLabel',title);
  if(Number.isFinite(actual)&&Number.isFinite(expected)){
    archiveVerdict(box,actual,expected);
    const high=Math.max(1,actual,expected);
    for(const [label,value] of [['Actual',actual],['Expected',expected]]){
      const row=lineupElement(box,'div','archiveGauge');
      lineupElement(row,'small','',label);
      const track=lineupElement(row,'span');
      lineupElement(track,'i').style.width=value/high*100+'%';
      lineupElement(row,'b','',archiveNumber(value)).title=format(value)+' DPS';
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
      const current=saved?.schema===12&&!saved.excluded&&saved.completed&&saved.ended===run.ended&&
        saved.total===run.sentryDamage&&saved.damageMs===run.confirmedSentryMs&&saved.duration===run.ms;
      const check=current&&saved.simCheck?.version===simReviewVersion?saved.simCheck:await reviewSimHunt(run.id);
      return {expected:current?saved.expected:null,count:current?saved.partyHunts:0,theory:archiveTheoryResult(check,run.confirmedSentryMs)};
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
      theory.names.join(', ')+' · modeled direct DPS · '+theory.bases.join(' / ').toLowerCase():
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
async function openArchivedHunt(id,{actor}={}){
  if(location.hash.split('/')[0]!=='#history'){
    location.hash='history';
    openArchivePage();
  }
  const target=$('huntDetails');
  target.hidden=false;
  const version=detailVersion+1;
  await showHunt(id,{actor});
  if(target.hidden||version!==detailVersion)return;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'start'});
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
      const image=lineupElement(chip,'img');
      image.alt=weapon.label;image.loading='lazy';
      image.onerror=()=>image.replaceWith(weapon.label);
      image.src='weapon-icons/'+weapon.icon+'.png';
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
function renderArchiveHunt(parent,run,recent){
  const card=lineupElement(parent,'article','archiveHuntCard');
  const meta=lineupElement(card,'div','archiveHuntMeta');
  const identity=lineupElement(meta,'div','archiveIdentity');
  if(recent)archiveCaveLink(identity,run.caveKey,run.caveName);
  else lineupElement(identity,'strong','archiveCaveLink',run.caveName);
  const date=lineupElement(identity,'div','archiveHuntDate');
  if(run.ended||run.date)lineupTime(date,run.ended||run.date);
  else date.textContent='Undated capture';
  const rank=run.caveRank?('Cave rank #'+run.caveRank+' of '+run.caveRankedCount):'Unranked';
  const rankLabel=lineupElement(identity,'span','archiveHuntRank',rank);
  if(run.caveRank)rankLabel.title='Rank by total Sentry DPS in '+run.caveName;
  const sonia=run.roster.find(m=>m.name.toLowerCase()==='sonia');
  if(sonia){
    const bag=lineupElement(meta,'div','archiveBag');
    lineupElement(bag,'span','','Sonia’s bag');
    bag.append(soniaBagBadge(sonia.bagItems));
  }
  const actions=lineupElement(meta,'div','archiveHuntActions');
  const open=lineupElement(actions,'button','','View hunt');open.type='button';
  open.setAttribute('aria-label','View hunt in '+run.caveName+' · '+date.textContent);
  open.onclick=()=>openArchivedHunt(run.id).catch(fail);
  if(!recent&&!run.excluded){
    for(const side of ['A','B']){
      const pick=lineupElement(actions,'button','','Set '+side);pick.type='button';
      pick.setAttribute('aria-label','Set comparison hunt '+side+' · '+date.textContent);
      pick.onclick=()=>pickArchivedHunt(side,run.id).catch(fail);
    }
  }
  const stage=lineupElement(card,'div','archivePartyStage');
  renderArchiveParty(stage,run);
  const history=lineupElement(card,'div','archiveHistoryScores');
  const heading=lineupElement(history,'div','archiveScoreHeading');
  lineupElement(heading,'strong','','This hunt vs. last five');
  if(run.size>0)lineupElement(heading,'span','',run.size+'-person · '+run.caveName);
  renderArchiveTrends(history,run);
  if(run.sentryCap>0)lineupElement(history,'small','archiveMana','Sonia’s max mana · '+format(run.sentryCap));
  renderArchivePastRuns(history,run);
  const benchmarks=lineupElement(card,'div','archiveBenchmarks');
  renderArchiveBenchmarks(benchmarks,run);
  const panel=lineupElement(card,'div','archiveContributions');
  lineupElement(panel,'strong','','Sentry contributions');
  const table=lineupElement(panel,'table');
  table.setAttribute('aria-label','Sentry DPS and each member’s all-time rank in this cave');
  const header=lineupElement(lineupElement(table,'thead'),'tr');
  for(const label of ['Member','DPS','Per 1M mana','Cave rank'])lineupElement(header,'th','',label);
  const footer=lineupElement(lineupElement(table,'tfoot'),'tr');
  lineupElement(footer,'th','','Party total');
  lineupElement(footer,'td','',Number.isFinite(run.sentryDps)?format(run.sentryDps):'—');
  lineupElement(footer,'td','',archiveNumber(run.sentryDpsPerMana));
  lineupElement(footer,'td','',run.caveRank?'#'+run.caveRank:'—');
  const body=lineupElement(table,'tbody');
  for(const member of [...run.roster].sort(byArchiveMemberDps)){
    const row=lineupElement(body,'tr');
    lineupElement(row,'td','',member.name);
    lineupElement(row,'td','',Number.isFinite(member.dps)?format(member.dps):'—');
    lineupElement(row,'td','',archiveNumber(Number.isFinite(member.dps)&&run.sentryCap>0?member.dps*1e6/run.sentryCap:null));
    const rank=lineupElement(row,'td','',member.personalCaveRank?'#'+member.personalCaveRank:'—');
    rank.title='All-time rank for '+member.name+' in this cave';
  }
  renderMobDebuffs(card,run);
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
  $('archiveCaveLibrary').hidden=!!cave;
  $('archiveCavePanel').hidden=!cave;
  if(!cave)return;
  $('archiveCaveTitle').textContent=cave.name;
  $('archiveCaveCount').textContent=cave.hunts.length+' '+(cave.hunts.length===1?'hunt':'hunts')+' · '+cave.rankedCount+' ranked by Sentry DPS';
  const rows=$('archiveCaveHunts');rows.replaceChildren();
  let orders=archiveCaveOrders.get(cave);
  if(!orders)archiveCaveOrders.set(cave,orders=new Map());
  if(!orders.has(archiveSort))orders.set(archiveSort,archiveSort==='sentryDps'?cave.hunts:sortHuntArchive(cave.hunts,archiveSort));
  for(const run of orders.get(archiveSort).slice(0,archiveHuntLimit))renderArchiveHunt(rows,run,false);
  $('archiveMoreHunts').hidden=cave.hunts.length<=archiveHuntLimit;
  if(archiveCaveFocus){
    archiveCaveFocus=false;$('archiveCaveTitle').focus({preventScroll:true});
    $('archiveCavePanel').scrollIntoView({block:'start'});
  }
}
function renderHuntArchive(){
  if(!$('recent-hunts').hidden){
    const recent=huntArchive.recent,latest=recent[0],list=$('archiveRecentHunts');
    $('recentCaveTitle').textContent=latest?'Last '+recent.length+(recent.length===1?' hunt':' hunts')+' in '+latest.caveName:'Latest completed hunts';
    $('recentStatus').hidden=!!huntArchive.latest;
    $('recentStatus').textContent=huntArchive.latest?'':'No completed hunts yet.';
    $('recentReports').hidden=!latest;
    renderRecentRecap(huntArchive);
    const option=$('recentScopeCave'),focus=huntArchive.latest;
    option.disabled=!focus?.caveKey;
    option.textContent=focus?.caveKey?focus.caveName:'Latest hunt’s cave';
    if(option.disabled)$('recentScope').value='all';
    list.replaceChildren();
    if($('recentReports').open)renderRecentReports();
    renderRecentComparison();
  }else if(!$('history').hidden){
    $('archiveEmpty').hidden=huntArchive.caves.length>0;
    renderArchiveCaves();
    renderArchiveCaveHunts();
  }
}
function renderRecentReports(){
  const list=$('archiveRecentHunts');
  if(!$('recentReports').open||list.children.length||!huntArchive)return;
  for(const run of huntArchive.recent)renderArchiveHunt(list,run,true);
}
$('recentReports').ontoggle=renderRecentReports;

function rankInWindow(standing){
  return standing.rank===null?'—':(standing.tied?'Tied #':'#')+standing.rank+' of '+(standing.count+1);
}
function renderRecentRecap({latest,prior,comparable}){
  const box=$('recentRecap');box.replaceChildren();
  $('recapTitle').textContent=latest?'Hunt result · '+(latest.caveName||latest.cave||'Unknown cave'):'Latest hunt';
  if(!latest)return;
  const head=lineupElement(box,'div','recapInfo');
  lineupTime(head,huntArchiveDate(latest));
  if(latest.size>0)lineupElement(head,'span','',latest.size+'-person party');
  const open=lineupElement(head,'button','recentRankLink','View hunt report');
  open.type='button';open.onclick=()=>openArchivedHunt(latest.id).catch(fail);
  renderArchiveParty(lineupElement(box,'div','archivePartyStage'),latest);
  renderMobDebuffs(box,latest);
  const note=!comparable?(latest.excluded?'Tiger Palace is excluded from rankings.':'This capture has no single identifiable cave tier.'):
    prior.length?'Compared with the previous '+prior.length+' completed '+(prior.length===1?'hunt':'hunts')+' in this cave.':'No earlier completed hunts in this cave to compare.';
  lineupElement(box,'p','recapNote',note);
  const metrics=lineupElement(box,'div','recapMetrics');
  for(const [key,label] of [['sentryDps','Party Sentry DPS'],['sentryDpsPerMana','DPS / 1M Sonia mana'],['rate','Kill XP/hour']]){
    const metric=lineupElement(metrics,'div','recapMetric');
    lineupElement(metric,'span','archiveMetricLabel',label);
    const value=lineupElement(metric,'strong','archiveMetricValue',archiveNumber(latest[key]));
    if(Number.isFinite(latest[key]))value.title=format(latest[key]);
    const standing=recentStanding(latest[key],prior.map(h=>h[key]));
    if(standing.rank!==null){
      lineupElement(metric,'b','',rankInWindow(standing));
      if(standing.average>0)archiveVerdict(metric,latest[key],standing.average);
      lineupElement(metric,'small','archiveMetricNote','Prior average '+archiveNumber(standing.average));
    }
  }
  lineupElement(box,'h4','','Member contributions');
  const table=lineupElement(box,'table','recapMembers');
  table.setAttribute('aria-label','Contributed Sentry DPS and personal standing across these hunts');
  const header=lineupElement(lineupElement(table,'thead'),'tr');
  for(const name of ['Member','Contributed DPS','Prior average','Personal rank'])lineupElement(header,'th','',name);
  const body=lineupElement(table,'tbody');
  for(const member of latest.roster){
    const standing=recentStanding(member.dps,prior.map(h=>h.roster.find(m=>m.name===member.name)?.dps));
    const row=lineupElement(body,'tr');
    lineupElement(row,'th','',member.name).setAttribute('scope','row');
    lineupElement(row,'td','',huntNumber(member.dps));
    lineupElement(row,'td','',huntNumber(standing.average));
    const first=comparable&&Number.isFinite(member.dps)&&!standing.count;
    lineupElement(row,'td','',first?'First reading':rankInWindow(standing));
  }
  if(!latest.roster.length)lineupElement(box,'p','recapNote','Member readings unavailable.');
  else lineupElement(box,'p','recapNote','DPS includes credited support. Each member ranks against their own measured appearances in the comparison window.');
}
const recentHuntDayFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'});
const recentHuntClockFormat=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
function renderRecentComparison(){
  if(!huntArchive?.leaders)return;
  const {latest,prior,leaders}=huntArchive, rows=$('recapRunRows');
  rows.replaceChildren();
  $('recapRuns').hidden=$('recentJump').hidden=!latest;
  if(!latest)return;
  const metric=$('recentMetric').value,weighted=$('recentBasis').value==='mana';
  const includeCharms=$('recentIncludeCharms').checked;
  const pool=$('recentScope').value==='cave'?leaders.filter(h=>h.run.caveKey===latest.caveKey):leaders;
  const winners=rankHuntScores(huntBoardXp(pool,includeCharms),metric,weighted).slice(0,3);
  const ranks=new Map(winners.map((h,i)=>[h.id,i+1]));
  $('recentRankStatus').hidden=!!winners.length;
  const runs=new Map([latest,...prior].map(run=>[run.id,run]));
  for(const {run} of winners)if(!runs.has(run.id))runs.set(run.id,run);
  const scores=huntBoardXp([...runs.values()].map(huntBoardMeasurements),includeCharms);
  const currentParty=recentPartyPositions(latest.roster);
  for(const hunt of scores){
    const run=runs.get(hunt.id),current=run===latest,rank=ranks.get(hunt.id);
    const row=lineupElement(rows,'tr',((rank?'recentWinner ':'')+(current?'recentLatest':'')).trim());
    const heading=lineupElement(row,'th');
    heading.setAttribute('scope','row');
    const open=lineupElement(heading,'button','recentRankLink');
    open.type='button';
    lineupElement(open,'strong','',run.caveName||run.cave||'Unknown cave');
    const when=huntArchiveDate(run);
    if(when){
      const time=lineupElement(open,'time');
      time.dateTime=new Date(when).toISOString();
      lineupElement(time,'span','',recentHuntDayFormat.format(when));
      lineupElement(time,'span','',recentHuntClockFormat.format(when));
    }
    open.onclick=()=>openArchivedHunt(hunt.id).catch(fail);
    if(current)lineupElement(heading,'span','recentLatestLabel',recentHuntId===run.id?'This hunt':'Latest hunt');
    if(rank)lineupElement(heading,'span','recentWinnerLabel','All-time #'+rank);
    const party=lineupElement(row,'td');
    renderArchiveParty(lineupElement(party,'div','archivePartyStage recentPartyStage'),run,{
      members:current?currentParty:recentPartyPositions(run.roster),baseline:current?null:currentParty
    });
    for(const key of Object.keys(rankMetricNames)){
      const score=huntScore(hunt,key,weighted);
      const cell=lineupElement(row,'td','',archiveNumber(score));
      if(Number.isFinite(score))cell.title=format(score);
    }
    const detailRow=lineupElement(rows,'tr','recentDebuffRow');
    const detailCell=lineupElement(detailRow,'td');
    detailCell.colSpan=row.children.length;
    renderMobDebuffs(detailCell,run);
  }
}
async function refreshHuntArchive(){
  const request=++archiveRequest,entries=[],recentVisible=!$('recent-hunts').hidden;
  const leaders=[];
  await visitHuntSummaries((hunt,segments)=>{
    let entry=archiveEntries.get(hunt);
    if(!entry){entry=huntArchiveEntry(hunt,segments);archiveEntries.set(hunt,entry)}
    entries.push(entry);
    if(recentVisible){
      const leader=huntBoardEntry(hunt);
      if(leader){
        const location=entry.locations.length===1?entry.locations[0]:null;
        leaders.push({...leader,run:{...entry,caveKey:location?.key,
          caveName:location?.name||entry.locations.map(c=>c.name).join(' / ')}});
      }
    }
  },true);
  if(request!==archiveRequest)return;
  const next=buildHuntArchive(entries,recentVisible?recentHuntId:'');
  next.leaders=leaders;
  const cave=next.caves.find(c=>c.key===selectedArchiveCave);
  const roster=(recentVisible?next.recent:cave?.hunts||[]).map(run=>run.roster);
  if(recentVisible){
    if(next.latest)roster.push(next.latest.roster);
    for(const run of next.prior)roster.push(run.roster);
    for(const {run} of leaders)roster.push(run.roster);
  }
  const portraits=new Map();
  const [art]=await Promise.all([
    loadCaveArt(next.caves.map(c=>c.name)),
    loadLineupProfiles(roster,portraits)
  ]);
  if(request!==archiveRequest)return;
  huntArchive=next;huntArchiveArt=art;huntArchiveProfiles=portraits;archiveReports=new Map();
  renderHuntArchive();
}
for(const id of ['recentMetric','recentBasis','recentScope','recentIncludeCharms'])$(id).onchange=renderRecentComparison;
$('recentJump').onclick=()=>{
  $('recapRuns').open=true;
  const title=$('recapRunsTitle');
  title.focus({preventScroll:true});title.scrollIntoView({block:'start'});
};
function openHuntArchive(route){
  let cave='';
  try{cave=decodeURIComponent(route||'')}catch{}
  if(selectedArchiveCave!==cave){
    selectedArchiveCave=cave;archiveHuntLimit=archivePageSize;archiveCaveFocus=!!cave;
    $('huntDetails').hidden=true;detailVersion++;
  }
  if(huntArchive)renderArchiveCaveHunts();
  return refreshHuntArchive().catch(fail);
}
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

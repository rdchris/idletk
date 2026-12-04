function huntScore(h,metric,weighted){
  if(!Number.isFinite(h[metric]))return null;
  if(!weighted||metric==='sentryMs')return h[metric];
  if(metric==='dps')return h.sentryDpsPerMana??null;
  const cap=['xp','rate'].includes(metric)&&h.xpSample?h.xpSample.cap:h.cap;
  return cap>0?h[metric]*1e6/cap:null;
}
const huntNumber=value=>Number.isFinite(value)?format(value):'—';
const huntDate=h=>h.date?new Date(h.date).toLocaleString():'Undated capture';
const picks={A:null,B:null};
function pickHunt(side,hunt){
  if(hunt.excluded)return;
  const other=side==='A'?'B':'A';
  if(picks[other]?.id===hunt.id)picks[other]=null;
  picks[side]=hunt;
  renderHuntDuel();
  if(picks.A&&picks.B)$('huntDuel').scrollIntoView({block:'start'});
}
async function refreshHuntDuel(){
  const selected={...picks},ids=Object.values(selected).filter(Boolean).map(hunt=>hunt.id);
  if(!ids.length)return;
  const next=new Map(),effective=hideOverkill;
  await visitHuntSummaries(hunt=>next.set(hunt.id,hunt),true,{ids,includeExcluded:false,effective});
  if(effective!==hideOverkill)return;
  for(const side of ['A','B'])if(picks[side]===selected[side]&&picks[side])picks[side]=next.get(picks[side].id)??null;
  renderHuntDuel();
}
function renderHuntDuel(){
  const labels=$('huntPicks'),box=$('huntDuelTable');
  labels.replaceChildren();box.replaceChildren();
  for(const side of ['A','B']){
    const h=picks[side],card=lineupElement(labels,'div','duelPick recentCardParty');
    const heading=lineupElement(card,'div','duelPickHeading');
    lineupElement(heading,'strong','','Hunt '+side+' · '+(h?h.cave||'Unknown cave':'Choose a hunt'));
    if(!h)continue;
    lineupElement(heading,'span','',huntDate(h));
    lineupElement(heading,'span','','Poet max mana · '+formatPoetMana(h.manaRange));
    const roster=rankedHuntRoster(h,true);
    renderArchiveParty(lineupElement(card,'div','archivePartyStage recentPartyStage'),
      {...h,caveName:h.cave,roster},{members:recentPartyPositions(roster)});
  }
  const {A,B}=picks;if(!A||!B)return;
  const rows=[];
  function compare(label,a,b){
    const diff=Number.isFinite(a)&&Number.isFinite(b)?b-a:null;
    rows.push([label,huntNumber(a),huntNumber(b),diff===null?'—':(diff>0?'+':'')+format(diff)]);
  }
  compare('Sentry DPS',A.sentryDps,B.sentryDps);
  compare('Full-hunt XP/hour',A.rate,B.rate);
  compare('Sentry damage',A.sentryDamage,B.sentryDamage);
  compare('Full-hunt kill XP',A.xp,B.xp);
  const timeDifference=Number.isFinite(A.sentryMs)&&Number.isFinite(B.sentryMs)?B.sentryMs-A.sentryMs:null;
  rows.push(['Sentry Room time',formatSentryDuration(A.sentryMs),formatSentryDuration(B.sentryMs),
    timeDifference===null?'—':(timeDifference>0?'+':timeDifference<0?'−':'')+formatSentryDuration(Math.abs(timeDifference))]);
  compare('Sentry seconds with damage coverage',A.confirmedSentryMs/1000,B.confirmedSentryMs/1000);
  compare('DPS per 1M Sonia max mana',A.sentryDpsPerMana,B.sentryDpsPerMana);
  rows.push(['Cave / rooms',A.cave||A.rooms||'—',B.cave||B.rooms||'—','—']);
  compare('Full-hunt average max mana',A.cap,B.cap);
  const summary=lineupElement(box,'div','duelScores tablewrap');
  const headers=['Metric','Hunt A','Hunt B','B − A'];
  metricTable(summary,headers,rows.slice(0,4));
  for(const row of summary.querySelectorAll('tbody tr')){
    const cell=row.cells[3];
    if(/^[+−-]/.test(cell.textContent))cell.dataset.direction=cell.textContent.startsWith('+')?'up':'down';
  }
  const context=lineupElement(box,'details','duelContext');
  lineupElement(context,'summary','','Timing, mana and rooms');
  metricTable(lineupElement(context,'div','tablewrap'),headers,rows.slice(4));
  const partyRows=[];
  for(const [side,hunt] of [['A',A],['B',B]]){
    const {actors,supportByActor,weapons}=hunt.sentry;
    for(const [name,damage] of actors){
      const [dps,personalDps,supportDps,total,personal,support]=formattedDamageMetrics(damage,supportByActor.get(name),hunt.confirmedSentryMs,format);
      partyRows.push({name,side,damage,model:hunt.models.get(name),values:[name,side,total,dps,personalDps,supportDps,personal,support,
        [...(weapons.get(name)||[])].join(', ')||'—']});
    }
  }
  if(!partyRows.length)return;
  partyRows.sort((a,b)=>b.damage-a.damage||a.name.localeCompare(b.name)||a.side.localeCompare(b.side));
  const details=lineupElement(box,'details','duelMembers');
  lineupElement(details,'summary','','Member breakdown');
  const members=lineupElement(details,'div','tablewrap');
  metricTable(members,['Character','Hunt','Sentry damage','Sentry DPS','Personal DPS','Support DPS','Personal damage','Support damage','Sentry weapons'],
    partyRows.map(r=>r.values),{key:'huntDuelSentry',initial:{col:2,desc:true},descending:[2,3,4,5,6,7]});
  [...members.querySelectorAll('tbody tr')].forEach((row,i)=>{
    const {name,model}=partyRows[i];
    row.cells[0].prepend(memberAvatar({name,...model},profiles.get(name)));
  });
}
function huntBoardMeasurements(h){
  const {id,date,cave,ms,sentryMs,sentryPct,confirmedSentryMs,sentryDps:dps,standardDps:totalDps,sentryDpsPerMana,xp,rate,rankXp,rankRate,cap}=h;
  return {id,date,ended:h.ended||date,excluded:h.excluded,xpCapped:h.xpCapped,xpSample:h.xpSample,cave,ms,sentryMs,sentryPct,confirmedSentryMs,dps,totalDps,sentryDpsPerMana,xp,rate,rankXp,rankRate,totalXpRate:rate,cap};
}
function huntBoardEntry(h,metric){
  if(h.excluded||!h.complete||!meetsHuntMinimum(h.ms)||!meetsPartyRankMinimum(partyRankClock(h,metric)))return null;
  return huntBoardMeasurements(h);
}
function withoutRankCharms(h){
  return {...h,xp:h.rankXp,rate:h.rankRate};
}
function huntBoardXp(hunts,includeCharms){
  return includeCharms?hunts:hunts.map(withoutRankCharms);
}
function rankHuntScores(hunts,metric,weighted){
  const score=h=>huntScore(h,metric,weighted);
  return hunts.filter(h=>score(h)!==null).sort((a,b)=>score(b)-score(a)||b.date-a.date||a.id.localeCompare(b.id));
}
function huntPlacements(sorted,metric,weighted){
  const ranks=new Map();
  let previous,place;
  sorted.forEach((hunt,index)=>{
    const score=huntScore(hunt,metric,weighted);
    if(score!==previous)place=index+1;
    ranks.set(hunt.id,place);
    previous=score;
  });
  return ranks;
}
let bestHuntFilters;
let rankedHunts=[],latestCompletedHunt=null,rankProfiles=new Map(),rankVersion=0,rankLimit=30,rankDescending=false;
async function loadHuntRanks(){
  const version=++rankVersion,all=[],portraits=new Map(),fallbacks=new Map();
  let latest=null,latestContext=null;
  const contexts=[];
  $('rankStatus').textContent='Reading completed hunts.';
  await visitHuntSummaries((h,segments,meta,rows)=>{
    const context=bestHuntFilters && bestHuntCaptureContext(rows,meta?.trial?.gear?.mode);
    if(context)contexts.push(context);
    if(h.complete&&(!latest||newestHunt(h,latest)<0)){
      latest=h;
      latestContext=context;
    }
    const entry=huntBoardEntry(h)||huntBoardEntry(h,'sentryMs');
    if(!entry)return;
    const roster=rankedHuntRoster(h,true);
    // Many hunts share an identical sprite for the same equipped character.
    for(const member of roster)if(member.portrait){
      const existing=portraits.get(member.portrait);
      if(existing)member.portrait=existing;
      else portraits.set(member.portrait,member.portrait);
    }
    all.push({...entry,roster,context,revision:meta?.revision});
  },true);
  if(version!==rankVersion)return;
  await loadLineupProfiles(all.map(h=>h.roster),fallbacks);
  if(version!==rankVersion)return;
  rankProfiles=fallbacks;rankedHunts=all;
  latestCompletedHunt=latest&&{...huntBoardMeasurements(latest),context:latestContext};
  if($('hunt-leaderboard').hidden)return;
  bestHuntFilters?.setRecords(contexts);
  renderHuntRanks();
}

function boardValue(metric,score){
  return metric==='sentryMs'?formatSentryDuration(score):leaderboardScore(score);
}

function boardMetricLabel(metric,weighted,includeCharms){
  if(metric==='sentryMs')return rankMetricNames[metric];
  const label=metric==='rate'?(includeCharms?totalXpRateLabel:'XP/hour without charms'):rankMetricNames[metric];
  return label+(weighted?' / 1M mana':'');
}

function rankHuntCard(h,rank,metric,weighted,includeCharms){
  const card=rankElement('article','huntRankCard'),head=rankElement('div','rankHeadline');
  const title=rankElement('h3','rankCave',h.cave||'Unknown cave');
  const identity=rankElement('div','rankIdentity');
  const open=rankElement('button','rankHuntLink',huntDate(h));
  open.type='button';
  open.setAttribute('aria-label','Open '+title.textContent+' hunt from '+huntDate(h));
  open.onclick=()=>openArchivedHunt(h.id).catch(fail);
  identity.append(title,open);
  const primary=rankElement('div','rankPrimary');
  const score=huntScore(h,metric,weighted),value=linkHuntReport(rankElement('a','metricReportLink',boardValue(metric,score)),h.id);
  if(metric!=='sentryMs')value.title=comparisonNumber.format(score);
  primary.append(rankElement('span','',boardMetricLabel(metric,weighted,includeCharms)),value);
  head.append(rankElement('span','rankPlace','#'+rank),identity,primary);
  const meta=rankElement('dl','rankFacts');
  function fact(label,value){
    const pair=rankElement('div','');
    pair.append(rankElement('dt','',label),rankElement('dd','',value));
    meta.append(pair);
  }
  if(weighted||!includeCharms)fact(totalXpRateLabel,leaderboardScore(h.totalXpRate));
  for(const key of Object.keys(rankMetricNames)){
    if(key!==metric)fact(boardMetricLabel(key,weighted,includeCharms),boardValue(key,huntScore(h,key,weighted)));
  }
  fact('Captured',comparisonDuration(h.ms));
  if(h.confirmedSentryMs!==h.sentryMs)fact('Sentry time with damage coverage',comparisonDuration(h.confirmedSentryMs));
  fact('Sentry time %',formatSentryPercent(h.sentryPct));
  fact('Poet max mana',formatPoetMana(h.context?.manaRange));
  const vita=h.context?.vita;
  fact('Max vita',vita ? (vita.low===vita.high ? huntNumber(vita.low) : huntNumber(vita.low)+'–'+huntNumber(vita.high)) : 'Insufficient coverage');
  card.append(head,meta);
  renderHuntParty(card,{members:h.roster},rankProfiles,'Sentry DPS',{bagBelowWeapon:true});
  if(h.context)renderBestHuntBreakdown(card,h.id,h.context,h.revision,rank===1);
  return card;
}

function latestHuntStanding(h,ranks,metric,matches){
  if(h.excluded)return 'Unranked · Tiger Palace hunts are excluded.';
  if(!meetsHuntMinimum(h.ms))return 'Unranked · Hunts must last at least 15 minutes.';
  const time=partyRankClock(h,metric);
  if(!Number.isFinite(time))return 'Unranked · Sentry Room time was unrecorded.';
  if(!meetsPartyRankMinimum(time)){
    return 'Unranked · '+comparisonDuration(time)+' of the 10m required in Sentry Rooms.';
  }
  if(h.xpCapped&&['xp','rate'].includes(metric)&&h.xpSample?.ms===0)return 'Unranked · No captured XP time before the cap.';
  if(!matches(h))return 'Outside the selected Best Hunts filters.';
  if(ranks.has(h.id))return '#'+ranks.get(h.id)+' of '+ranks.size;
  if(Number.isFinite(h[metric])){
    return 'Unranked · This ranking requires 95% max mana coverage'+(metric==='dps'?' in Sentry Rooms.':'.');
  }
  if(Number.isFinite(latestCompletedHunt[metric])){
    return 'Unranked · Charm bonus XP was unrecorded. Select “Include charm bonus XP” to use the recorded XP.';
  }
  return 'Unranked · '+rankMetricNames[metric]+' was unrecorded.';
}

function renderLatestRank(ranks,metric,weighted,includeCharms,matches){
  $('rankLatest').hidden=!latestCompletedHunt;
  if(!latestCompletedHunt)return;
  const h=includeCharms?latestCompletedHunt:withoutRankCharms(latestCompletedHunt);
  const finished=h.ended?new Date(h.ended).toLocaleString():'Undated capture';
  $('rankLatestOpen').textContent=(h.cave||'Unknown cave')+' · '+finished;
  $('rankLatestOpen').onclick=()=>openArchivedHunt(h.id).catch(fail);
  const score=huntScore(h,metric,weighted);
  const parts=[];
  if(metric==='rate'&&!weighted&&includeCharms)parts.push(totalXpRateText(h.totalXpRate));
  else{
    if(score!==null)parts.push(boardValue(metric,score)+' '+boardMetricLabel(metric,weighted,includeCharms));
    parts.push(totalXpRateText(h.totalXpRate));
  }
  parts.push(latestHuntStanding(h,ranks,metric,matches));
  $('rankLatestStatus').textContent=parts.join(' · ');
}

function readHuntRankSettings(){
  const metric=$('huntMetric').value;
  const weighted=metric!=='sentryMs'&&$('huntBasis').value==='mana';
  $('huntBasisLabel').hidden=metric==='sentryMs';
  return {metric,weighted,includeCharms:$('rankIncludeCharms').checked};
}

function renderHuntRanks(){
  const {metric,weighted,includeCharms}=readHuntRankSettings(),order=$('rankOrder').value;
  const filters=bestHuntFilters?.read();
  const matches=h=>!filters||matchesBestHunt(h.context,filters);
  const qualifying=rankedHunts.filter(h=>matches(h)&&meetsPartyRankMinimum(partyRankClock(h,metric)));
  const hunts=huntBoardXp(qualifying,includeCharms);
  const eligible=rankHuntScores(hunts,metric,weighted);
  const ranks=huntPlacements(eligible,metric,weighted);
  $('rankExplanation').textContent=partyRankExplanation(metric,weighted);
  renderLatestRank(ranks,metric,weighted,includeCharms,matches);
  const value=h=>order==='rank'?ranks.get(h.id):h[order];
  eligible.sort((a,b)=>compareValues(value(a),value(b),rankDescending)||ranks.get(a.id)-ranks.get(b.id));
  const rows=eligible.slice(0,rankLimit);
  $('rankTable').replaceChildren(...rows.map(h=>rankHuntCard(h,ranks.get(h.id),metric,weighted,includeCharms)));
  $('rankMore').hidden=rows.length>=eligible.length;
  $('rankSort').hidden=!rows.length;
  let direction=rankDescending?'Descending':'Ascending';
  if(order==='rank')direction=rankDescending?'Lowest score first':'Highest score first';
  if(order==='sentryMs'||(order==='rank'&&metric==='sentryMs')){
    const longestFirst=order==='rank'?!rankDescending:rankDescending;
    direction=longestFirst?'Longest first':'Shortest first';
  }
  $('rankDirection').textContent=direction;
  $('rankStatus').textContent=eligible.length?rows.length+' of '+eligible.length+' qualifying hunts':
    qualifying.length?'No completed hunts have the measurements for this ranking.':
    rankedHunts.some(h=>meetsPartyRankMinimum(partyRankClock(h,metric)))?
      'No ranked hunts match these filters. Clear filters to see eligible hunts.':
    'No completed hunts at least 15 minutes with at least 10 minutes of confirmed Sentry time.';
}
let characterRankVersion=0;
async function refreshCharacterRanks(){
  const version=++characterRankVersion;
  if($('hunt-leaderboard').hidden||!$('recentCharacterRanks').open)return;
  const rows=await recentCharacterRanks();
  if(version!==characterRankVersion)return;
  const profiles=new Map();
  await loadLineupProfiles([rows.map(r=>({name:r.actor}))],profiles);
  if(version!==characterRankVersion)return;
  const root=$('recentCharacterTable');
  root.replaceChildren();
  if(!rows.length){root.textContent='No completed Dragon 6 or Hill Ogres 6 hunts with measured Sentry DPS.';return}
  metricTable(root,['Rank','Character','Avg. Sentry DPS','Hunts'],rows.map((r,i)=>[
    i+1,r.actor,leaderboardScore(r.dps),r.hunts
  ]),{skip:[0,1,2,3]});
  for(const [i,tr] of [...root.querySelectorAll('tbody tr')].entries()){
    const name=rows[i].actor,profile=profiles.get(name);
    tr.cells[1].prepend(memberAvatar({name,bagItems:latestBagItems(name,profile),bagSource:'Last observed bag'},profile));
    tr.cells[2].title=Math.round(rows[i].dps).toLocaleString()+' DPS';
  }
}
$('recentCharacterRanks').ontoggle=()=>refreshCharacterRanks().catch(fail);
function refreshHuntRanks(){
  if(!$('hunt-leaderboard').hidden)loadHuntRanks().catch(fail);
  refreshCharacterRanks().catch(fail);
}
$('rankIncludeCharms').onchange=()=>{rankLimit=30;if(!$('hunt-leaderboard').hidden)renderHuntRanks()};
$('refresh').addEventListener('click',refreshHuntRanks);
for(const id of ['huntBasis','huntMetric'])$(id).onchange=()=>{
  $('rankOrder').value='rank';rankDescending=false;rankLimit=30;
  if(!$('hunt-leaderboard').hidden)renderHuntRanks();
};
$('rankOrder').onchange=()=>{
  rankDescending=!['rank','cave'].includes($('rankOrder').value);renderHuntRanks();
};
$('rankDirection').onclick=()=>{rankDescending=!rankDescending;renderHuntRanks()};
$('rankMore').onclick=()=>{rankLimit+=30;renderHuntRanks()};
renderHuntDuel();

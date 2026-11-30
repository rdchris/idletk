function huntScore(h,metric,weighted){
  if(!Number.isFinite(h[metric]))return null;
  if(!weighted)return h[metric];
  if(metric==='dps')return h.sentryDpsPerMana??null;
  return h.cap>0?h[metric]*1e6/h.cap:null;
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
function renderHuntDuel(){
  const labels=$('huntPicks'),box=$('huntDuelTable');
  labels.replaceChildren();box.replaceChildren();
  for(const side of ['A','B']){
    const h=picks[side],label=document.createElement('span');
    label.textContent='Hunt '+side+' · '+(h?huntDate(h):'Choose a hunt');labels.append(label);
  }
  const {A,B}=picks;if(!A||!B)return;
  const rows=[];
  function compare(label,a,b){
    const diff=Number.isFinite(a)&&Number.isFinite(b)?b-a:null;
    rows.push([label,huntNumber(a),huntNumber(b),diff===null?'—':(diff>0?'+':'')+format(diff)]);
  }
  compare('Sentry damage',A.sentryDamage,B.sentryDamage);
  compare('Sentry DPS',A.sentryDps,B.sentryDps);
  compare('Confirmed Sentry seconds',A.confirmedSentryMs/1000,B.confirmedSentryMs/1000);
  compare('DPS per 1M Sonia max mana',A.sentryDpsPerMana,B.sentryDpsPerMana);
  rows.push(['Cave / rooms',A.cave||A.rooms||'—',B.cave||B.rooms||'—','—']);
  for(const [key,label] of [['xp','Full-hunt kill XP'],['rate','Full-hunt XP / hour'],['cap','Full-hunt average max mana']])compare(label,A[key],B[key]);
  metricTable(box,['Metric','Hunt A','Hunt B','B − A'],rows);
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
  const members=document.createElement('div');box.append(members);
  metricTable(members,['Character','Hunt','Sentry damage','Sentry DPS','Personal DPS','Support DPS','Personal damage','Support damage','Sentry weapons'],
    partyRows.map(r=>r.values),{key:'huntDuelSentry',initial:{col:2,desc:true},descending:[2,3,4,5,6,7]});
  [...members.querySelectorAll('tbody tr')].forEach((row,i)=>{
    const {name,model}=partyRows[i];
    row.cells[0].prepend(memberAvatar({name,...model},profiles.get(name)));
  });
}
const rankMetricNames={dps:'Sentry DPS',xp:'Kill XP',rate:'XP/hour'};
function huntBoardEntry(h){
  if(h.excluded||!h.complete||!meetsPartyRankMinimum(h.confirmedSentryMs))return null;
  const {id,date,cave,ms,sentryPct,confirmedSentryMs,sentryDps:dps,sentryDpsPerMana,xp,rate,rankXp,rankRate,cap}=h;
  return {id,date,cave,ms,sentryPct,confirmedSentryMs,dps,sentryDpsPerMana,xp,rate,rankXp,rankRate,cap};
}
function huntBoardXp(hunts,includeCharms){
  return includeCharms?hunts:hunts.map(h=>({...h,xp:h.rankXp,rate:h.rankRate}));
}
function rankHuntScores(hunts,metric,weighted){
  const score=h=>huntScore(h,metric,weighted);
  return hunts.filter(h=>score(h)!==null).sort((a,b)=>score(b)-score(a)||b.date-a.date||a.id.localeCompare(b.id));
}
let rankedHunts=[],rankProfiles=new Map(),rankVersion=0,rankLimit=30,rankDescending=false;
async function loadHuntRanks(){
  const version=++rankVersion,all=[],portraits=new Map(),fallbacks=new Map();
  $('rankStatus').textContent='Reading completed hunts.';
  await visitHuntSummaries(h=>{
    const entry=huntBoardEntry(h);
    if(!entry)return;
    const roster=rankedHuntRoster(h);
    // Many hunts share an identical sprite for the same equipped character.
    for(const member of roster)if(member.portrait){
      const existing=portraits.get(member.portrait);
      if(existing)member.portrait=existing;
      else portraits.set(member.portrait,member.portrait);
    }
    all.push({...entry,roster});
  },true);
  if(version!==rankVersion)return;
  await loadLineupProfiles(all.map(h=>h.roster),fallbacks);
  if(version!==rankVersion)return;
  rankProfiles=fallbacks;rankedHunts=all;renderHuntRanks();
}

function rankHuntCard(h,rank,metric,weighted){
  const card=rankElement('article','huntRankCard'),head=rankElement('div','rankHeadline');
  const title=rankElement('h3','rankCave',h.cave||'Unknown cave');
  const identity=rankElement('div','rankIdentity');
  const open=rankElement('button','rankHuntLink',huntDate(h));
  open.type='button';
  open.setAttribute('aria-label','Open '+title.textContent+' hunt from '+huntDate(h));
  open.onclick=()=>openArchivedHunt(h.id).catch(fail);
  identity.append(title,open);
  const unit=weighted?' / 1M mana':'';
  const primary=rankElement('div','rankPrimary');
  primary.append(rankElement('span','',rankMetricNames[metric]+unit),rankElement('strong','',huntNumber(huntScore(h,metric,weighted))));
  head.append(rankElement('span','rankPlace','#'+rank),identity,primary);
  const meta=rankElement('dl','rankFacts');
  function fact(label,value){
    const pair=rankElement('div','');
    pair.append(rankElement('dt','',label),rankElement('dd','',value));
    meta.append(pair);
  }
  for(const [key,label] of Object.entries(rankMetricNames)){
    if(key!==metric)fact(label+unit,huntNumber(huntScore(h,key,weighted)));
  }
  fact('Captured',comparisonDuration(h.ms));
  fact('Confirmed Sentry time',comparisonDuration(h.confirmedSentryMs));
  fact('Sentry time %',formatSentryPercent(h.sentryPct));
  fact('Avg max mana',huntNumber(h.cap));
  card.append(head,meta);
  renderHuntParty(card,{members:h.roster},rankProfiles);
  return card;
}

function renderHuntRanks(){
  const weighted=$('huntBasis').value==='mana',metric=$('huntMetric').value,order=$('rankOrder').value;
  const hunts=huntBoardXp(rankedHunts,$('rankIncludeCharms').checked);
  const eligible=rankHuntScores(hunts,metric,weighted);
  const ranks=new Map(eligible.map((h,i)=>[h.id,i+1]));
  const value=h=>order==='rank'?ranks.get(h.id):Object.hasOwn(rankMetricNames,order)?huntScore(h,order,weighted):h[order];
  eligible.sort((a,b)=>compareValues(value(a),value(b),rankDescending)||ranks.get(a.id)-ranks.get(b.id));
  const rows=eligible.slice(0,rankLimit);
  $('rankTable').replaceChildren(...rows.map(h=>rankHuntCard(h,ranks.get(h.id),metric,weighted)));
  $('rankMore').hidden=rows.length>=eligible.length;
  $('rankSort').hidden=!rows.length;
  $('rankDirection').textContent=rankDescending?'Descending':'Ascending';
  $('rankStatus').textContent=eligible.length?rows.length+' of '+eligible.length+' qualifying hunts':rankedHunts.length?'No completed hunts have the measurements for this ranking.':'No completed hunts with at least 10 minutes of confirmed Sentry time.';
}
function refreshHuntRanks(){if($('leaderboard').open)loadHuntRanks().catch(fail)}
$('leaderboard').ontoggle=refreshHuntRanks;
$('rankIncludeCharms').onchange=()=>{rankLimit=30;renderHuntRanks()};
$('refresh').addEventListener('click',refreshHuntRanks);
for(const id of ['huntBasis','huntMetric'])$(id).onchange=()=>{
  $('rankOrder').value='rank';rankDescending=false;rankLimit=30;renderHuntRanks();
};
$('rankOrder').onchange=()=>{
  rankDescending=!['rank','cave'].includes($('rankOrder').value);renderHuntRanks();
};
$('rankDirection').onclick=()=>{rankDescending=!rankDescending;renderHuntRanks()};
$('rankMore').onclick=()=>{rankLimit+=30;renderHuntRanks()};
renderHuntDuel();

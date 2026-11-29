function huntScore(h,metric,weighted){
  if(!Number.isFinite(h[metric]))return null;
  if(!weighted)return h[metric];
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
  const rows=[['Cave / rooms',A.cave||A.rooms||'—',B.cave||B.rooms||'—','—']];
  function compare(label,a,b){
    const diff=Number.isFinite(a)&&Number.isFinite(b)?b-a:null;
    rows.push([label,huntNumber(a),huntNumber(b),diff===null?'—':(diff>0?'+':'')+format(diff)]);
  }
  compare('Captured seconds',A.ms/1000,B.ms/1000);
  const difference=recapDifference(B.sentryPct,A.sentryPct);
  rows.push(['Sentry time',formatSentryPercent(A.sentryPct),formatSentryPercent(B.sentryPct),difference===null?'—':signedHuntNumber(difference)+' pp']);
  for(const [key,label] of [['damage','Party damage'],['dps','Party DPS'],['xp','Total kill XP'],['rate','Kill XP / hour'],['cap','Sonia’s average max mana']])compare(label,A[key],B[key]);
  for(const [key,label] of [['dps','Party DPS'],['xp','Kill XP'],['rate','XP / hour']])compare(label+' per 1M mana',huntScore(A,key,true),huntScore(B,key,true));
  metricTable(box,['Metric','Hunt A','Hunt B','B − A'],rows);
  const names=[...new Set([...A.actors.keys(),...B.actors.keys()])].sort();
  const partyRows=[];
  for(const name of names){
    for(const [side,hunt] of [['A',A],['B',B]]){
      if(!hunt.actors.has(name))continue;
      partyRows.push([name,side,...formattedDamageMetrics(hunt.actors.get(name),hunt.supportByActor.get(name),hunt.ms,format),
        [...(hunt.members.get(name)||[])].join(', ')||'—']);
    }
  }
  metricTable(box,['Character','Hunt',...damageMetricHeaders,'Weapons'],partyRows);

}
const rankMetricNames={dps:'Party DPS',xp:'Kill XP',rate:'XP/hour'};
let rankedHunts=[],rankProfiles=new Map(),rankVersion=0,rankLimit=30,rankDescending=false;
async function loadHuntRanks(){
  const version=++rankVersion,all=[],portraits=new Map(),fallbacks=new Map();
  $('rankStatus').textContent='Reading completed hunts.';
  await visitHuntSummaries(h=>{
    if(h.excluded||!h.complete||!meetsHuntMinimum(h.ms))return;
    const {id,date,cave,ms,sentryPct,dps,xp,rate,rankXp,rankRate,cap}=h;
    const roster=rankedHuntRoster(h);
    // Many hunts share an identical sprite for the same equipped character.
    for(const member of roster)if(member.portrait){
      const existing=portraits.get(member.portrait);
      if(existing)member.portrait=existing;
      else portraits.set(member.portrait,member.portrait);
    }
    all.push({id,date,cave,ms,sentryPct,dps,xp,rate,rankXp,rankRate,cap,roster});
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
  open.onclick=async()=>{
    try{
      location.hash='history';openArchivePage();await showHunt(h.id);
      $('huntDetails').focus();$('huntDetails').scrollIntoView({block:'start'});
    }catch(error){fail(error)}
  };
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
  fact('Sentry time',formatSentryPercent(h.sentryPct));
  fact('Avg max mana',huntNumber(h.cap));
  card.append(head,meta);
  renderHuntParty(card,{members:h.roster},rankProfiles,true);
  return card;
}

function renderHuntRanks(){
  const weighted=$('huntBasis').value==='mana',metric=$('huntMetric').value,order=$('rankOrder').value;
  const score=h=>huntScore(h,metric,weighted);
  const hunts=$('rankIncludeCharms').checked?rankedHunts:rankedHunts.map(h=>({...h,xp:h.rankXp,rate:h.rankRate}));
  const eligible=hunts.filter(h=>score(h)!==null).sort((a,b)=>score(b)-score(a)||b.date-a.date||a.id.localeCompare(b.id));
  const ranks=new Map(eligible.map((h,i)=>[h.id,i+1]));
  const value=h=>order==='rank'?ranks.get(h.id):Object.hasOwn(rankMetricNames,order)?huntScore(h,order,weighted):h[order];
  eligible.sort((a,b)=>compareValues(value(a),value(b),rankDescending)||ranks.get(a.id)-ranks.get(b.id));
  const rows=eligible.slice(0,rankLimit);
  $('rankTable').replaceChildren(...rows.map(h=>rankHuntCard(h,ranks.get(h.id),metric,weighted)));
  $('rankMore').hidden=rows.length>=eligible.length;
  $('rankSort').hidden=!rows.length;
  $('rankDirection').textContent=rankDescending?'Descending':'Ascending';
  $('rankStatus').textContent=eligible.length?rows.length+' of '+eligible.length+' qualifying hunts':rankedHunts.length?'No completed hunts have the measurements for this ranking.':'No completed hunts with at least 15 minutes of capture.';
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
tierUpdates.addEventListener('message',refreshHuntRanks);
renderHuntDuel();

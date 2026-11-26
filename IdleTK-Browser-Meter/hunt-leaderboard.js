function huntScore(h,metric,weighted){
  if(!Number.isFinite(h[metric]))return null;
  if(!weighted)return h[metric];
  return h.cap>0?h[metric]*1e6/h.cap:null;
}
const huntNumber=value=>Number.isFinite(value)?format(value):'—';
const huntDate=h=>h.date?new Date(h.date).toLocaleString():'Undated capture';
const picks={A:null,B:null};
function pickHunt(side,hunt){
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
  for(const [key,label] of [['damage','Party damage'],['dps','Party DPS'],['xp','Total kill XP'],['rate','Kill XP / hour'],['cap','Sonia’s average max mana']])compare(label,A[key],B[key]);
  for(const [key,label] of [['dps','Party DPS'],['xp','Kill XP'],['rate','XP / hour']])compare(label+' per 1M mana',huntScore(A,key,true),huntScore(B,key,true));
  metricTable(box,['Metric','Hunt A','Hunt B','B − A'],rows);
  const names=[...new Set([...A.actors.keys(),...B.actors.keys()])].sort();
  function actorRates(h,name){
    if(!h.ms||!h.actors.has(name))return ['—','—'];
    const contributed=h.contributions.get(name)||0;
    return [format((h.actors.get(name)-contributed)*1000/h.ms),format(contributed*1000/h.ms)];
  }
  metricTable(box,['Character','A · personal DPS','A · support + proc DPS','B · personal DPS','B · support + proc DPS','A · weapons','B · weapons'],names.map(name=>[name,...actorRates(A,name),...actorRates(B,name),[...(A.members.get(name)||[])].join(', ')||'—',[...(B.members.get(name)||[])].join(', ')||'—']));

}
let rankedHunts=[],rankVersion=0,rankLimit=30;
async function loadHuntRanks(){
  const version=++rankVersion,all=[];
  $('rankStatus').textContent='Reading completed hunts…';
  await visitHuntSummaries(({actors,members,contributions,...summary})=>{
    if(summary.complete&&summary.ms>0)all.push(summary);
  },true);
  if(version!==rankVersion)return;
  rankedHunts=all;renderHuntRanks();
}
function renderHuntRanks(){
  const weighted=$('huntBasis').value==='mana',metric=$('huntMetric').value;
  const score=h=>huntScore(h,metric,weighted);
  const eligible=rankedHunts.filter(h=>score(h)!==null).sort((a,b)=>score(b)-score(a)||b.date-a.date||a.id.localeCompare(b.id));
  const ranks=new Map(eligible.map((h,i)=>[h.id,i+1]));
  const fields=[h=>ranks.get(h.id),h=>h.date,h=>h.cave,h=>h.ms,...['dps','xp','rate'].map(k=>h=>huntScore(h,k,weighted)),h=>h.cap];
  sortedBy('rankTable',eligible,fields,(a,b)=>ranks.get(a.id)-ranks.get(b.id));
  const rows=eligible.slice(0,rankLimit),box=$('rankTable');
  box.replaceChildren();$('rankMore').hidden=rows.length>=eligible.length;
  $('rankStatus').textContent=eligible.length?rows.length+' of '+eligible.length+' qualifying hunts':rankedHunts.length?'No completed hunts have the measurements for this ranking.':'No completed hunts recorded yet.';
  if(!rows.length)return;
  const unit=weighted?' / 1M mana':'';
  metricTable(box,['Rank','Hunt','Cave','Minutes','DPS'+unit,'Kill XP'+unit,'XP/hr'+unit,'Avg max mana'],rows.map((h,i)=>[
    ranks.get(h.id),huntDate(h),h.cave||'—',format(h.ms/60000),...['dps','xp','rate'].map(k=>huntNumber(huntScore(h,k,weighted))),huntNumber(h.cap)]),{key:'rankTable',descending:[1,3,4,5,6,7],initial:{col:0,desc:false},refresh:renderHuntRanks});
  [...box.querySelectorAll('tbody tr')].forEach((tr,i)=>{
    const button=document.createElement('button');button.textContent=huntDate(rows[i]);
    button.onclick=async()=>{try{location.hash='history';openArchivePage();await showHunt(rows[i].id);$('huntDetails').scrollIntoView()}catch(error){fail(error)}};
    tr.cells[1].replaceChildren(button);
  });
}
function refreshHuntRanks(){if($('leaderboard').open)loadHuntRanks().catch(fail)}
$('leaderboard').ontoggle=refreshHuntRanks;
$('refresh').addEventListener('click',refreshHuntRanks);
for(const id of ['huntBasis','huntMetric'])$(id).onchange=()=>{ledgerOrders.delete('rankTable');rankLimit=30;renderHuntRanks()};
$('rankMore').onclick=()=>{rankLimit+=30;renderHuntRanks()};
tierUpdates.addEventListener('message',refreshHuntRanks);
renderHuntDuel();

const archivePageSize=30;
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
  const source=huntArchiveArt.get(caveName);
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
function renderArchiveParty(parent,run){
  const group=lineupElement(parent,'div','archiveParty');
  group.setAttribute('aria-label','Hunt party');
  if(!run.roster.length){lineupElement(group,'span','','Party lineup unavailable');return}
  const members=[...run.roster].sort((a,b)=>Number(b.role==='Player'||b.name==='Sonia')-Number(a.role==='Player'||a.name==='Sonia')||a.name.localeCompare(b.name));
  for(const member of members){
    const figure=lineupElement(group,'figure','archivePartyMember');
    lineupElement(figure,'div','archiveStandingModel').append(memberAvatar(member,huntArchiveProfiles.get(member.name),128,'bottom'));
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
function archiveHuntMetrics(parent,run){
  const metrics=lineupElement(parent,'dl','archiveHuntMetrics');
  for(const [label,value] of [['Sentry DPS',run.sentryDps],['Sentry DPS per 1M max mana',run.sentryDpsPerMana]]){
    const metric=lineupElement(metrics,'div');
    lineupElement(metric,'dt','',label);
    lineupElement(metric,'dd','',Number.isFinite(value)?format(value):'—');
  }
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
function renderArchiveHunt(parent,run,recent){
  const card=lineupElement(parent,'article','archiveHuntCard');
  const meta=lineupElement(card,'div','archiveHuntMeta');
  if(recent)archiveCaveLink(meta,run.caveKey,run.caveName);
  const date=lineupElement(meta,'div','archiveHuntDate');
  if(run.ended||run.date)lineupTime(date,run.ended||run.date);
  else date.textContent='Undated capture';
  const rank=run.caveRank?('Cave rank #'+run.caveRank+' of '+run.caveRankedCount):'Unranked';
  const rankLabel=lineupElement(meta,'span','archiveHuntRank',rank);
  if(run.caveRank)rankLabel.title='Rank by total Sentry DPS in '+run.caveName;
  archiveHuntMetrics(meta,run);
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
  archiveCaveArt(stage,run.caveName);
  renderArchiveParty(stage,run);
  const panel=lineupElement(card,'div','archiveContributions');
  lineupElement(panel,'strong','','Total contributed DPS');
  const table=lineupElement(panel,'table');
  table.setAttribute('aria-label','Sentry DPS and each member’s all-time rank in this cave');
  const header=lineupElement(lineupElement(table,'thead'),'tr');
  for(const label of ['Member','DPS','All-time rank'])lineupElement(header,'th','',label);
  const footer=lineupElement(lineupElement(table,'tfoot'),'tr');
  lineupElement(footer,'th','','Party total');
  lineupElement(footer,'td','',Number.isFinite(run.sentryDps)?format(run.sentryDps):'—');
  lineupElement(footer,'td','',run.caveRank?'#'+run.caveRank:'—');
  const body=lineupElement(table,'tbody');
  for(const member of [...run.roster].sort((a,b)=>(b.dps??-1)-(a.dps??-1)||a.name.localeCompare(b.name))){
    const row=lineupElement(body,'tr');
    lineupElement(row,'td','',member.name);
    lineupElement(row,'td','',Number.isFinite(member.dps)?format(member.dps):'—');
    const rank=lineupElement(row,'td','',member.personalCaveRank?'#'+member.personalCaveRank:'—');
    rank.title='All-time rank for '+member.name+' in this cave';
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
  const list=$('archiveRecentHunts');list.replaceChildren();
  $('archiveEmpty').hidden=huntArchive.recent.length>0;
  for(const run of huntArchive.recent)renderArchiveHunt(list,run,true);
  renderArchiveCaves();
  renderArchiveCaveHunts();
}
async function refreshHuntArchive(){
  const request=++archiveRequest,entries=[];
  await visitHuntSummaries((hunt,segments)=>{
    let entry=archiveEntries.get(hunt);
    if(!entry){entry=huntArchiveEntry(hunt,segments);archiveEntries.set(hunt,entry)}
    entries.push(entry);
  },true);
  if(request!==archiveRequest)return;
  const next=buildHuntArchive(entries);
  const cave=next.caves.find(c=>c.key===selectedArchiveCave);
  const roster=[...next.recent,...(cave?.hunts||[])].map(run=>run.roster);
  const portraits=new Map();
  const [art]=await Promise.all([
    loadCaveArt(next.caves.map(c=>c.name)),
    loadLineupProfiles(roster,portraits)
  ]);
  if(request!==archiveRequest)return;
  huntArchive=next;huntArchiveArt=art;huntArchiveProfiles=portraits;
  renderHuntArchive();
}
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
  if($('history').hidden)return;
  clearTimeout(archiveUpdateTimer);
  archiveUpdateTimer=setTimeout(()=>refreshHuntArchive().catch(fail),60);
}
const archiveReviewUpdates=new BroadcastChannel('idletk-hunt-reviews');
archiveReviewUpdates.onmessage=refreshVisibleHuntArchive;
const archiveCheckpoints=new BroadcastChannel(partyCheckpointChannel);
archiveCheckpoints.onmessage=({data})=>{
  if(data?.finished||(data?.changedHunts?.length&&!Object.hasOwn(data,'liveHunt')))refreshVisibleHuntArchive();
};

globalThis.chrome?.storage?.onChanged?.addListener((changes,area)=>{
  if(area==='local'&&Object.keys(changes).some(key=>key.startsWith(caveArtPrefix)))refreshVisibleHuntArchive();
});

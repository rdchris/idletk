const huntDateFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
const lineupNumber=n=>Number.isFinite(n)?Math.round(n).toLocaleString():'—';
function lineupElement(parent,tag,className,text){
  const el=document.createElement(tag);
  if(className)el.className=className;
  if(text!==undefined)el.textContent=text;
  parent.append(el);return el;
}
function lineupTime(parent,ended){
  const time=lineupElement(parent,'time','',huntDateFormat.format(ended));
  time.dateTime=new Date(ended).toISOString();
}
function renderHuntParty(parent,run,profiles,compact=false){
  const party=lineupElement(parent,'div',compact?'huntParty rankedParty':'huntParty');
  if(!run.members.length){lineupElement(party,'span','','Party lineup unavailable');return}
  const members=[...run.members].sort((a,b)=>Number(b.role==='Player')-Number(a.role==='Player')||a.name.localeCompare(b.name));
  for(const member of members){
    const profile=profiles.get(member.name);
    const role=String(member.role==='Player'?profile?.role||member.role:member.role||profile?.role||'').toLowerCase();
    const fallback=(['warrior','rogue','mage','poet'].includes(role)?role:member.name==='Sonia'?'poet':'ally')+'.png';
    const png=value=>typeof value==='string'&&value.startsWith('data:image/png;base64,');
    const saved=png(member.portrait),latest=!saved&&png(profile?.portrait);
    const tile=lineupElement(party,'figure','huntMember'),art=lineupElement(tile,'div','huntModel');
    const img=lineupElement(art,'img');
    img.alt='';img.loading='lazy';
    art.title=saved?'Model captured during this hunt':latest?'Latest archived model':'Class portrait';
    const frame=compact?80:128;
    img.onerror=()=>{img.onerror=null;showPortrait(img,fallback,false,frame)};
    showPortrait(img,saved?member.portrait:latest?profile.portrait:fallback,false,frame);
    const caption=lineupElement(tile,'figcaption');
    lineupElement(caption,'strong','',member.name);
    for(const item of member.items.length?member.items:['Unknown weapon']){
      const weapon=lineupElement(caption,'span','huntWeapon');
      if(identifiedPartyWeapon(item)){
        const base=tierFamily(item);
        if(/^[a-z0-9_]+$/.test(base)&&tierCatalog.Weapon.some(([id])=>id===base)){
          const icon=lineupElement(weapon,'img');
          icon.alt='';icon.loading='lazy';icon.onerror=()=>icon.remove();icon.src='weapon-icons/'+base+'.png';
        }
      }
      lineupElement(weapon,'span','',readableItem(item));
    }
    lineupElement(caption,'span','memberRate',Number.isFinite(member.dps)?lineupNumber(member.dps)+' DPS':'DPS unavailable');
  }
}
function renderLineupRow(parent,run,current,profiles){
  const active=run.id===current.id;
  const row=lineupElement(parent,'article','huntLineupRow'+(active?' currentHunt':''));
  const heading=lineupElement(row,'div','lineupHeading');
  const identity=lineupElement(heading,'div','lineupIdentity');
  if(active)lineupElement(identity,'strong','','This hunt');
  lineupTime(identity,run.ended);
  const pace=lineupElement(heading,'div','lineupPace');
  lineupElement(pace,'strong','',lineupNumber(run.xpRate));lineupElement(pace,'span','',' XP/hr');
  renderHuntParty(row,run,profiles);
  const metrics=lineupElement(row,'div','lineupMetrics');
  for(const text of [comparisonDuration(run.duration),lineupNumber(run.xp)+' kill XP',lineupNumber(run.dps)+' party DPS'])
    lineupElement(metrics,'span','',text);
  if(!active&&Number.isFinite(current.xpRate)&&Number.isFinite(run.xpRate)){
    const delta=current.xpRate-run.xpRate;
    const diff=lineupElement(metrics,'span','paceDifference','This hunt '+signedHuntNumber(Math.round(delta))+' XP/hr');
    diff.dataset.direction=delta>0?'up':delta<0?'down':'even';
  }
}
function renderHuntLeaders(parent,current,history){
  const board=lineupElement(parent,'details','huntLeaders');
  board.open=!window.matchMedia('(max-width:900px)').matches;
  lineupElement(board,'summary','','All-time leaders');
  const controls=lineupElement(board,'div','leaderControls');
  lineupElement(controls,'span','','Kill XP per hour');
  const select=lineupElement(controls,'select');select.setAttribute('aria-label','Leaderboard cave');
  select.add(new Option('All caves','all'));
  if(history.cave)select.add(new Option(history.cave,'cave'));
  const list=lineupElement(board,'ol','huntRanks');
  const known=new Map([current,...history.hunts].map(h=>[h.id,h]));
  function draw(){
    const leaders=select.value==='cave'?history.caveLeaders:history.leaders;
    list.replaceChildren();
    let rank=0;
    leaders.forEach((run,i)=>{
      if(!i||run.xpRate!==leaders[i-1].xpRate)rank=i+1;
      const li=lineupElement(list,'li',run.id===current.id?'rankCurrent':'');
      li.value=rank;
      const details=lineupElement(li,'details','rankDetails'),summary=lineupElement(details,'summary','rankSummary');
      summary.title='Show character models';
      lineupElement(summary,'span','huntRank',String(rank).padStart(2,'0'));
      const entry=lineupElement(summary,'span','rankEntry');
      lineupElement(entry,'strong','',run.cave||'Unknown cave');
      lineupTime(entry,run.ended);
      if(run.id===current.id)lineupElement(entry,'span','rankMarker','This hunt');
      lineupElement(summary,'strong','rankRate',lineupNumber(run.xpRate));
      li.append(rankMemberList(run.roster));
      details.ontoggle=async()=>{
        if(!details.open||details.childElementCount>1)return;
        const body=lineupElement(details,'div','rankPartyBody','Loading party…');
        try{
          if(!known.has(run.id)){
            const party=caveHuntResult((await readHuntMeasures(run.id)).report);
            await loadLineupProfiles([party],history.profiles);
            known.set(run.id,party);
          }
          const models=new Map(known.get(run.id).members.map(m=>[m.name,m]));
          const members=run.roster.map(m=>({...models.get(m.name),...m}));
          body.replaceChildren();renderHuntParty(body,{members},history.profiles,true);
        }catch{body.textContent='Party details could not be loaded.';details.addEventListener('toggle',()=>body.remove(),{once:true})}
      };
    });
    if(!leaders.length)lineupElement(list,'li','rankEmpty','No qualifying hunts with recorded XP yet.');
  }
  select.onchange=draw;draw();
}
function renderCaveHistory(root,report,history){
  const {cave,hunts,profiles,priorBest}=history,current=caveHuntResult(report);
  const panel=document.createElement('section');panel.className='huntComparison';root.prepend(panel);
  lineupElement(panel,'h2','',(cave?cave+' · ':'')+'Party history');
  if(brokeHuntRecord(current,priorBest)){
    const notice=lineupElement(panel,'p','huntRecord');notice.setAttribute('role','status');
    lineupElement(notice,'strong','','New all-time XP/hr record!');
    notice.append(' '+lineupNumber(current.xpRate)+' XP/hr, up from '+lineupNumber(priorBest.xpRate)+'.');
  }
  const columns=lineupElement(panel,'div','huntColumns'),lineups=lineupElement(columns,'div','huntLineups');
  renderLineupRow(lineups,current,current,profiles);
  renderHuntLeaders(columns,current,history);
  const previous=lineupElement(lineups,'div','pastHunts');
  if(!hunts.length){
    const text=current.duration<=caveHistoryMinMs?'Comparisons count completed hunts over 5 minutes.':
      cave?'No earlier qualifying hunts in '+cave+'.':'The archive could not identify a single cave and tier for comparison.';
    lineupElement(previous,'p','lineupNote',text);
  }else{
    const toolbar=lineupElement(previous,'div','previousLineups');
    lineupElement(toolbar,'h3','','Previous parties');
    const sort=lineupElement(toolbar,'select');
    sort.setAttribute('aria-label','Sort previous parties');
    for(const [key,label] of [['ended','Most recent'],['xpRate','Highest XP/hr'],['dps','Highest party DPS'],['xp','Most kill XP'],['duration','Longest hunt']])
      sort.add(new Option(label,key));
    const measured=hunts.filter(h=>Number.isFinite(h.xp));
    const time=measured.reduce((sum,h)=>sum+h.duration,0);
    if(time){
      const pace=measured.reduce((sum,h)=>sum+h.xp,0)*3600000/time;
      lineupElement(previous,'p','lineupNote',lineupNumber(pace)+' XP/hr pooled across '+measured.length+' previous '+(measured.length===1?'hunt':'hunts')+'.');
    }
    const rows=lineupElement(previous,'div','previousLineupRows');
    function draw(){
      rows.replaceChildren();
      const key=sort.value;
      for(const run of [...hunts].sort((a,b)=>(b[key]??-Infinity)-(a[key]??-Infinity)||newestHunt(a,b)))
        renderLineupRow(rows,run,current,profiles);
    }
    sort.onchange=draw;draw();
  }
  if([current,...hunts].some(run=>run.members.some(m=>!m.portrait)))
    lineupElement(previous,'p','lineupNote','Missing hunt models use the latest archived portrait or a class icon. Weapons shown are from each hunt.');
}

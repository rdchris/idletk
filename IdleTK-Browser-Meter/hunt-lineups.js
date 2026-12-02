const huntDateFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
const lineupNumber=n=>Number.isFinite(n)?Math.round(n).toLocaleString():'—';
const leaderboardNumber=new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:1});
const leaderboardScore=n=>Number.isFinite(n)?leaderboardNumber.format(n):'—';
const totalXpRateLabel='Total XP/hour';
const totalXpRateText=rate=>totalXpRateLabel+' · '+leaderboardScore(rate);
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
function renderHuntParty(parent,run,profiles,dpsLabel='DPS',{compact=false,bagBelowWeapon=compact}={}){
  const party=lineupElement(parent,'div','huntParty');
  if(!run.members.length){lineupElement(party,'span','','Party lineup unavailable');return}
  const members=[...run.members].sort((a,b)=>Number(b.role==='Player')-Number(a.role==='Player')||a.name.localeCompare(b.name));
  for(const member of members){
    const tile=lineupElement(party,'figure','huntMember'),art=lineupElement(tile,'div','huntModel');
    art.append(memberAvatar(member,profiles.get(member.name),undefined,!bagBelowWeapon,compact?56:undefined));
    const caption=lineupElement(tile,'figcaption');
    lineupElement(caption,'strong','',member.name);
    const items=member.items.filter(identifiedPartyWeapon);
    for(const item of items){
      const {label,icon}=rankWeapon(item);
      const weapon=lineupElement(caption,'span','huntWeapon');
      if(icon){
        const img=lineupElement(weapon,'img');
        img.alt='';img.loading='lazy';img.onerror=()=>img.remove();img.src='weapon-icons/'+icon+'.png';
      }
      lineupElement(weapon,'span','',label);
    }
    if(!items.length||items.length<member.items.length)
      lineupElement(caption,'span','huntWeapon',items.length?'Partial weapon readings':'Weapon unrecorded');
    if(bagBelowWeapon&&isSoniaName(member.name)&&(!compact||member.bagItems?.length))
      caption.append(soniaBagBadge(member.bagItems,member.bagSource));
    if(!compact&&Object.hasOwn(member,'effectiveDamage')){
      const reading=(damage,dps)=>leaderboardScore(dps)+' '+dpsLabel+' · '+leaderboardScore(damage)+' damage';
      if(!hideOverkill)lineupElement(caption,'small','memberRate','With overkill · '+reading(member.damage,member.dps));
      lineupElement(caption,'small','memberRate','Without overkill · '+reading(member.effectiveDamage,member.effectiveDps));
    }else if(!compact)lineupElement(caption,'span','memberRate',Number.isFinite(member.dps)?comparisonNumber.format(member.dps)+' '+dpsLabel:dpsLabel+' unavailable');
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
  for(const text of [comparisonDuration(run.duration),lineupNumber(run.xp)+' kill XP',lineupNumber(run.dps)+' Sentry DPS','Sentry time '+formatSentryPercent(run.sentryPct)])
    lineupElement(metrics,'span','',text);
  if(!active&&Number.isFinite(current.xpRate)&&Number.isFinite(run.xpRate)){
    const delta=current.xpRate-run.xpRate;
    const diff=lineupElement(metrics,'span','paceDifference','This hunt '+signedHuntNumber(Math.round(delta))+' XP/hr');
    diff.dataset.direction=delta>0?'up':delta<0?'down':'even';
  }
}
function renderHuntLeaders(parent,current,history,notice){
  const board=lineupElement(parent,'details','huntLeaders');
  board.open=!window.matchMedia('(max-width:900px)').matches;
  lineupElement(board,'summary','','Leaderboard');
  const qualification=lineupElement(board,'p','lineupNote');
  const controls=lineupElement(board,'div','leaderControls');
  const metricLabel=lineupElement(controls,'label','','Rank by ');
  const metric=lineupElement(metricLabel,'select');
  for(const key of ['rate','dps','totalDps','sentryMs'])metric.add(new Option(rankMetricNames[key],key));
  const label=lineupElement(controls,'label','');
  const toggle=lineupElement(label,'input','');toggle.type='checkbox';toggle.checked=true;
  label.append(' Include charm bonus XP');
  const select=lineupElement(controls,'select');select.setAttribute('aria-label','Leaderboard cave');
  select.add(new Option('All caves','all'));
  if(history.cave)select.add(new Option(history.cave,'cave'));
  const explanation=lineupElement(board,'p','lineupNote');
  const list=lineupElement(board,'ol','huntRanks');
  function draw(){
    const xp=metric.value==='rate',key=xp?'xpRate':metric.value;
    const basis=xp?(toggle.checked?history.withCharms:history):history[key];
    explanation.textContent=partyRankExplanation(metric.value);
    const time=partyRankClock(current,metric.value);
    qualification.hidden=meetsPartyRankMinimum(time);
    if(!qualification.hidden)qualification.textContent=Number.isFinite(time)?
      'This hunt recorded '+comparisonDuration(time)+' of the 10 minutes of confirmed Sentry time required to rank.':
      'Sentry Room time was unrecorded for this hunt.';
    label.hidden=!xp;
    const leaders=select.value==='cave'?basis.caveLeaders:basis.leaders;
    const rankRate=toggle.checked?current.xpRate:current.rankRate;
    notice.hidden=!xp||!brokeHuntRecord({...current,rankRate},basis.priorBest);
    if(!notice.hidden){
      const basisName=toggle.checked?'including':'excluding';
      notice.textContent='New all-time XP/hr record '+basisName+' charm bonuses! '+leaderboardScore(rankRate)+' XP/hr, up from '+leaderboardScore(basis.priorBest.xpRate)+'.';
    }
    list.replaceChildren();
    let rank=0;
    leaders.forEach((run,i)=>{
      if(!i||run[key]!==leaders[i-1][key])rank=i+1;
      const li=lineupElement(list,'li',run.id===current.id?'rankCurrent':'');
      li.value=rank;
      const summary=lineupElement(li,'div','rankSummary');
      lineupElement(summary,'span','huntRank',String(rank).padStart(2,'0'));
      const entry=lineupElement(summary,'span','rankEntry');
      lineupElement(entry,'strong','',run.cave||'Unknown cave');
      lineupTime(entry,run.ended);
      const share=Number.isFinite(run.sentryPct)?' ('+formatSentryPercent(run.sentryPct)+')':'';
      if(key!=='sentryMs')lineupElement(entry,'span','','Sentry Room time '+formatSentryDuration(run.sentryMs)+share);
      const totalIsScore=xp&&toggle.checked;
      if(!totalIsScore)lineupElement(entry,'span','',totalXpRateText(run.totalXpRate));
      if(run.id===current.id)lineupElement(entry,'span','rankMarker','This hunt');
      let score=leaderboardScore(run[key])+' DPS';
      if(xp)score=totalIsScore?totalXpRateText(run.totalXpRate):leaderboardScore(run.xpRate)+' XP/hr without charms';
      if(key==='sentryMs')score=formatSentryDuration(run.sentryMs);
      lineupElement(summary,'strong','rankRate',score);
      renderHuntParty(li,{members:run.roster},history.profiles,'Sentry DPS');
    });
    if(!leaders.length){
      const missing=xp&&!toggle.checked?'verified charm-free XP':'recorded '+rankMetricNames[metric.value];
      lineupElement(list,'li','rankEmpty','No qualifying hunts with '+missing+' yet.');
    }
  }
  select.onchange=draw;toggle.onchange=draw;metric.onchange=draw;draw();
}
const smallRecapNumber=new Intl.NumberFormat(undefined,{maximumSignificantDigits:2});
function recapNumber(n){
  if(!Number.isFinite(n))return '—';
  return n!==0&&Math.abs(n)<0.1?smallRecapNumber.format(n):comparisonNumber.format(n);
}
function recapSigned(n){
  if(n===null)return '—';
  return (n>0?'+':n<0?'−':'')+recapNumber(Math.abs(n));
}
function recapDirection(delta){
  return delta===null?'unknown':delta>0?'up':delta<0?'down':'even';
}
function renderRecentComparison(panel,current,history){
  const {cave,hunts}=history;
  const summary=lineupElement(panel,'div','recentComparison');
  if(!hunts.length){
    const message=cave?'No earlier qualifying hunts in '+cave+'. Completed hunts count from 15 minutes.':
      'A same-cave comparison needs a recorded cave and tier.';
    lineupElement(summary,'p','recentNote',message);
    return;
  }
  const count=hunts.length;
  const title=count===1?'This hunt vs. the previous hunt':'This hunt vs. the last '+count+' hunts';
  lineupElement(summary,'h3','',title);
  const standing=lineupElement(summary,'p','recentStanding');standing.hidden=true;
  const metrics=lineupElement(summary,'div','recapMetrics');
  for(const metric of recapMetrics){
    const {rate,average,delta,percent,count:measured,ahead,tied}=recentHuntComparison(current,hunts,metric);
    const card=lineupElement(metrics,'div','recapMetric');
    card.dataset.direction=recapDirection(delta);
    lineupElement(card,'h4','',metric.label);
    if(delta!==null){
      const move=delta>0?'▲':delta<0?'▼':'＝';
      const headline=lineupElement(card,'div','recapChange');
      lineupElement(headline,'span','recapArrow',move).setAttribute('aria-hidden','true');
      lineupElement(headline,'strong','',metric.share||percent===null?recapSigned(delta)+' '+metric.unit:recapSigned(percent)+'%');
      const direction=delta>0?'Above average':delta<0?'Below average':'Matched average';
      lineupElement(card,'div','recapDetail',direction+(metric.share||percent===null?'':' · '+recapSigned(delta)+' '+metric.unit));
    }else{
      lineupElement(card,'strong','recapMissing',rate===null?'Unrecorded this hunt':'No prior readings');
    }
    const values=lineupElement(card,'dl','recapValues');
    const value=metric.share?formatSentryPercent:recapNumber;
    lineupElement(values,'dt','','This hunt');lineupElement(values,'dd','',value(rate));
    const label=measured<count?'Prior avg ('+measured+'/'+count+')':'Prior avg';
    lineupElement(values,'dt','',label);lineupElement(values,'dd','',value(average));
    if(metric.key==='xp'&&delta!==null){
      const rank=1+measured-ahead-tied;
      standing.textContent=(tied?'Tied for #':'Ranked #')+rank+' of '+(measured+1)+' hunts with recorded XP/hr';
      standing.hidden=false;
    }
  }
  lineupElement(summary,'p','recentNote','Prior averages are weighted by captured time in '+cave+'.');
  const details=lineupElement(summary,'details','recapBreakdown');
  lineupElement(details,'summary','','Compare individual hunts');
  const wrap=lineupElement(details,'div','recapTableWrap'),table=lineupElement(wrap,'table');
  const caption=table.createCaption();caption.textContent='Differences show this hunt minus each previous hunt.';
  const head=table.createTHead().insertRow();
  for(const label of ['Previous hunt','XP/hr change','Sentry DPS change','Kills/min change','Sentry time change (pp)']){
    const th=lineupElement(head,'th','',label);th.scope='col';
  }
  const body=table.createTBody();
  for(const hunt of hunts){
    const row=body.insertRow(),date=lineupElement(row,'th');date.scope='row';date.dataset.sortValue=String(hunt.ended);lineupTime(date,hunt.ended);
    for(const metric of recapMetrics){
      const delta=recapDifference(recapRate(current,metric),recapRate(hunt,metric));
      const cell=row.insertCell();cell.dataset.direction=recapDirection(delta);
      cell.textContent=recapSigned(delta);cell.dataset.sortValue=delta===null?'':String(delta);
      if(delta===null)cell.setAttribute('aria-label','Measurement unavailable');
    }
  }
  sortableTable(table,{key:'recap-individual-hunts',initial:{col:0,desc:true},descending:[0,1,2,3,4]});
}
function renderCaveHistory(root,report,history){
  const {cave,hunts,profiles,current,completionScreen}=history;
  const panel=document.createElement('section');panel.className='huntComparison';root.prepend(panel);
  if(completionScreen){
    lineupElement(panel,'h2','',[cave||report.caves.join(' / '),'Hunt parties'].filter(Boolean).join(' · '));
    const lineups=lineupElement(panel,'div','completionParties');
    renderLineupRow(lineups,current,current,profiles);
    if(hunts.length){
      lineupElement(lineups,'h3','',hunts.length===1?'Previous hunt':'Last '+hunts.length+' hunts');
      for(const run of hunts)renderLineupRow(lineups,run,current,profiles);
      renderRecentComparison(panel,current,history);
    }else if(!report.excluded){
      lineupElement(lineups,'p','lineupNote',cave?'No earlier completed hunts in '+cave+'.':'The cave and tier could not be identified for comparison.');
    }
  }
  if(completionScreen||!meetsHuntMinimum(report.duration)){
    if(report.excluded)return;
    const notice=lineupElement(panel,'p','huntRecord');notice.setAttribute('role','status');
    renderHuntLeaders(panel,current,history,notice);
    return;
  }
  lineupElement(panel,'h2','',(cave?cave+' · ':'')+'Hunt comparison');
  renderRecentComparison(panel,current,history);
  const notice=lineupElement(panel,'p','huntRecord');notice.setAttribute('role','status');
  const columns=lineupElement(panel,'div','huntColumns'),lineups=lineupElement(columns,'div','huntLineups');
  renderLineupRow(lineups,current,current,profiles);
  renderHuntLeaders(columns,current,history,notice);
  const previous=lineupElement(lineups,'div','pastHunts');
  if(hunts.length){
    const toolbar=lineupElement(previous,'div','previousLineups');
    lineupElement(toolbar,'h3','','Previous parties');
    const sort=lineupElement(toolbar,'select');
    sort.setAttribute('aria-label','Sort previous parties');
    for(const [key,label] of [['ended','Most recent'],['xpRate','Highest XP/hr'],['dps','Highest Sentry DPS'],['xp','Most kill XP'],['duration','Longest hunt'],['sentryPct','Highest Sentry time %']])
      sort.add(new Option(label,key));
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

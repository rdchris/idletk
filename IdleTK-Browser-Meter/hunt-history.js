let detailVersion=0,archiveHuntDetail=null;
function refreshHuntDamageDetails(){
  const detail=archiveHuntDetail;
  if(detail&&detail.effective!==hideOverkill&&!$('huntDetails').hidden)showHunt(detail.id,{actor:detail.actor}).catch(fail);
}
function mergeStats(to,from){
  for(const section of ['skills','buffs','procs','buffCasts']){
    for(const [key,fields] of Object.entries(from?.[section]||{})){
      to[section]??=Object.create(null);
      const row=to[section][key]??=Object.create(null);
      for(const [field,n] of Object.entries(fields))if(Number.isFinite(n)||Number.isNaN(n))row[field]=field==='peak'?Math.max(row[field]??0,n):(row[field]??0)+n;
    }
  }
}
function archivedShareCharts(party,total,selectActor,selectSkill){
  const panel=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='Damage share';panel.open=true;
  const charts=document.createElement('div');charts.className='shareOverview';panel.append(summary,charts);
  function chart(){
    const figure=document.createElement('figure'),label=document.createElement('figcaption'),canvas=document.createElement('canvas');
    canvas.width=canvas.height=640;canvas.setAttribute('role','img');
    const selection=document.createElement('small');
    figure.append(label,canvas,selection);charts.append(figure);
    return (title,rows,damage,prefix,focus,onSelect)=>{
      label.textContent=title;
      canvas.setAttribute('aria-label',title+(damage?'. Values in the breakdown table.':'. No skill damage was recorded.'));
      selection.textContent=sharePieLabel(focus,damage);
      const at=drawSharePie(canvas,rows,damage,prefix);
      canvas.onpointermove=e=>{
        const slice=at(e);
        canvas.title=slice?slice.name+' · '+format(slice.damage)+' damage · '+(100*slice.damage/damage).toFixed(1)+'%':'';
      };
      canvas.onclick=e=>{const slice=at(e);if(slice)onSelect(slice)};
    };
  }
  const paintParty=chart(),paintSkills=chart();
  let selected=null,skills=[],skillTotal=0,skill=null;
  function drawSkills(){
    paintSkills(selected.name+' · Recorded skill share',skills,skillTotal,'skill',skill,choice=>selectSkill(choice.name));
  }
  function draw(){
    if(!panel.open||!selected)return;
    paintParty('Party damage share',party,total,'actor',selected,selectActor);drawSkills();
  }
  panel.ontoggle=draw;
  return {panel,selectSkill(name){
    skill=skills.find(row=>row.name===name);if(panel.open&&selected)drawSkills();
  },select(actor){
    selected=actor;
    skills=Object.entries(actor.stats.skills).filter(([,value])=>Number.isFinite(value.damage))
      .map(([name,value])=>({name,damage:value.damage})).sort((a,b)=>b.damage-a.damage);
    skill=skills[0];skillTotal=skills.reduce((sum,s)=>sum+s.damage,0);draw();
  }};
}
async function showHunt(id,{actor}={}){
  const selection=archiveHuntDetail={id,actor,effective:hideOverkill};
  let legacySplit=false,legacyTiming=false;
  const targetReadings=new Map();
  const token=++detailVersion,situations=new Map(),actors=new Map(),segments=new Map(),wayfare=new Map(),db=await archiveDB();
  await new Promise((resolve,reject)=>{
    const q=db.transaction('runs').objectStore('runs').index('hunt').openCursor(IDBKeyRange.only(id));
    q.onerror=()=>reject(q.error);q.onsuccess=()=>{
      const c=q.result;if(!c){resolve();return}const r=displayRun(archiveEvidenceRun(c.value),selection.effective);legacySplit||=!Number.isFinite(r.supportDamage)&&!Number.isFinite(r.contributed);
      legacyTiming||=r.sentryDamageUnavailable===true;
      addTargetReading(targetReadings,r);
      const key=r.segment||(r.source==='Capture'?r.id.slice(0,-(r.actor.length+1)):id);
      addReportSegment(segments,key,r);addMemberSituation(situations,r,key);
      const setting=wayfareSetting(r);
      if(setting&&r.source==='Capture'&&r.duration>0){
        const label=wayfareLabel(setting),totals=wayfare.get(label)||{ms:0,tracked:0,auto:0,manual:0};
        totals.ms+=r.duration;
        if(r.stats?.wayfare){
          totals.tracked+=r.duration;
          totals.auto+=r.stats.wayfare.auto||0;totals.manual+=r.stats.wayfare.manual||0;
        }
        wayfare.set(label,totals);
      }
      if(!actors.has(r.actor))actors.set(r.actor,{name:r.actor,role:r.role||'',damage:0,supportDamage:0,weapons:new Set(),activeProcs:new Set(),kits:new Set(),stats:{skills:Object.create(null),buffs:Object.create(null),procs:Object.create(null)},other:new Map()});
      const a=actors.get(r.actor);
      addBagObservation(a,r);
      if(r.portrait&&(r.offsetMs||0)>=(a.portraitOffset??-1)){a.portrait=r.portrait;a.portraitOffset=r.offsetMs||0}
      if(typeof r.activeProc==='string')a.activeProcs.add(r.activeProc);a.damage+=r.damage;a.supportDamage=addSupportDamage(a.supportDamage,archivedSupportDamage(r));a.weapons.add(readableItem(r.weapon));if(r.kit)a.kits.add(r.kit);
      if(r.weaponCheck){a.weaponChecks??=new Map();a.weaponChecks.set(r.weaponCheck.item,r.weaponCheck)}
      mergeStats(a.stats,r.stats);
      for(const o of r.other||[]){const k=o.side+' · '+o.skill;a.other.set(k,(a.other.get(k)||0)+o.damage)}
      c.continue()
    };
  });
  if(token!==detailVersion)return;
  const box=$('huntDetails');box.replaceChildren();
  if(!actors.size){
    lineupElement(box,'p','archiveEmptyState','This hunt is unavailable in the local archive.');
    return;
  }
  const slices=[...segments.values()],ms=slices.reduce((a,b)=>a+b.ms,0),parts=slices.map(s=>s.mana).filter(Boolean);
  const time=parts.reduce((a,b)=>a+b.ms,0),avg=time?parts.reduce((a,b)=>a+b.ms*b.mean,0)/time:parts[0]?.mean;
  const mp=parts.length?'Sonia’s current mana '+format(avg)+' avg ('+format(Math.min(...parts.map(m=>m.min)))+'–'+format(Math.max(...parts.map(m=>m.max)))+'). Max mana '+format(Math.min(...parts.map(m=>m.capMin)))+'–'+format(Math.max(...parts.map(m=>m.capMax)))+'. Coverage '+format(time/1000)+' s.':'Sonia’s mana was unavailable for this hunt.';
  const xp=huntExperience(slices);
  const withCharms=killXpPerHour(xp,ms),withoutCharms=killXpPerHour(huntExperience(slices,true),ms);
  const damageMs=slices.reduce((n,s)=>n+s.damageMs,0),sentryMs=totalSentryMs(slices),sentry=formatSentryPercent(sentryPercent(sentryMs,ms));
  const identity=lineupElement(box,'div','huntReportIdentity');
  const caves=new Set(slices.map(s=>caveLabel(s.room,s.cave,s.roomName)));
  lineupElement(identity,'h3','',[...caves].join(' / '));
  const start=slices.reduce((earliest,s)=>s.start>0?Math.min(earliest,s.start):earliest,Infinity);
  if(Number.isFinite(start)){
    const date=lineupElement(identity,'div','huntReportStarted','Started');
    archiveHuntTimestamp(date,start);
  }
  const metrics=lineupElement(box,'dl','reportMetrics');
  for(const [label,value,exact] of [
    ['Capture time',formatSentryDuration(ms)],
    ['Sentry Room time',sentry==='—'?sentry:formatSentryDuration(sentryMs)+' · '+sentry],
    ['Kill XP',archiveNumber(xp),xp],
    ['XP/hour with charms',archiveNumber(withCharms),withCharms],
    ['XP/hour without charms',archiveNumber(withoutCharms),withoutCharms]
  ]){
    const metric=lineupElement(metrics,'div');
    lineupElement(metric,'dt','',label);
    const reading=lineupElement(metric,'dd','',value);
    if(Number.isFinite(exact))reading.title=format(exact);
  }
  lineupElement(box,'p','huntReportMana',mp);
  const loot=document.createElement('details');loot.className='huntLoot';box.append(loot);
  renderHuntLoot(loot,huntLootTotals(slices),'detail:'+id);
  const comparisons=lineupElement(box,'div','huntReportComparisons');
  if(legacyTiming){const note=document.createElement('p');note.textContent='Some older segments have timing and XP only because their Sentry damage could not be verified.';box.append(note)}
  lineupElement(box,'small','archiveTargeting',huntTargetingText(targetReadings));
  if(wayfare.size){
    const note=document.createElement('p');
    note.textContent='Sonia’s Wayfare · '+[...wayfare].map(([label,w])=>label+' for '+comparisonDuration(w.ms)+
      (w.tracked?' · '+w.auto+' auto / '+w.manual+' manual enemy casts'+(w.tracked<w.ms?' in '+comparisonDuration(w.tracked)+' of tracked time':''):' · cast counts unavailable')).join(' | ');
    box.append(note);
  }
  if(legacySplit){const note=document.createElement('p');note.textContent='This hunt includes older records. Support reflects the effects those records tracked. A dash means the damage breakdown is unavailable.';box.append(note)}
  const party=[...actors.values()].sort((a,b)=>b.damage-a.damage),total=party.reduce((a,p)=>a+p.damage,0);
  const colors=distinctPartyColors(party);
  for(const member of party)member.sliceColor=colors.get(member.name);
  const shares=archivedShareCharts(party,total,inspect,highlightSkill);
  if(total)box.append(shares.panel);
  if(hideOverkill&&party.some(p=>!Number.isFinite(p.damage))){
    lineupElement(box,'p','partyCreditNote','A dash means the capture lacks the target HP needed to calculate damage without overkill.');
  }
  metricTable(box,['Character','Weapons',...damageMetricHeaders,'Share'],party.map(p=>[
    p.name,[...p.weapons].join(' / '),...formattedDamageMetrics(p.damage,p.supportDamage,damageMs,format),total?format(100*p.damage/total)+'%':'—'
  ]));
  const detail=document.createElement('div');box.append(detail);
  const memberButtons=new Map(),skillButtons=new Map();
  function markSelection(buttons,selected){
    for(const [key,button] of buttons){
      button.setAttribute('aria-pressed',String(key===selected));
      button.closest('tr').classList.toggle('selected',key===selected);
    }
  }
  function shareButton(cell,name,sliceColor,action){
    const button=document.createElement('button'),swatch=document.createElement('i');
    button.type='button';button.className='archiveShareButton';button.onclick=action;
    swatch.className='swatch';swatch.setAttribute('aria-hidden','true');
    swatch.style.setProperty('--c',sliceColor);
    button.append(swatch,document.createTextNode(name));cell.replaceChildren(button);
    return button;
  }
  function highlightSkill(name){
    shares.selectSkill(name);markSelection(skillButtons,name);
  }
  function inspect(p){
    selection.actor=p.name;
    shares.select(p);skillButtons.clear();detail.replaceChildren();
    markSelection(memberButtons,p);
    const hero=document.createElement('div'),identity=document.createElement('div');
    hero.className='selectedHero';
    const im=memberAvatar(p,profiles.get(p.name));
    const name=document.createElement('strong'),kit=document.createElement('span');
    name.textContent=p.name;kit.textContent=[...p.kits].join(' | ');identity.append(name,kit);
    hero.append(im,identity);detail.append(hero);
    for(const check of p.weaponChecks?.values()||[]){
      const observed=document.createElement('p');observed.textContent=weaponCheckText(check,p.stats);detail.append(observed);
    }
    if(p.activeProcs.size){
      const observed=document.createElement('p');
      observed.textContent='Configured weapon proc · '+[...p.activeProcs].map(key=>key?(weaponData[key]?.label||readableItem(key)):'None active').join(' / ');
      detail.append(observed);
    }
    const skills=Object.entries(p.stats.skills).sort((a,b)=>b[1].damage-a[1].damage);
    if(skills.length){
      metricTable(detail,['Skill or effect','Damage','Character share','Hits','Largest hit'],skills.map(([k,v])=>[k,
        formatReportNumber(v.damage),p.damage>0&&Number.isFinite(v.damage)?format(100*v.damage/p.damage)+'%':'—',formatReportNumber(v.hits),v.peak?format(v.peak):'—']));
      for(const row of detail.querySelector('tbody').rows){
        const cell=row.cells[0],skill=cell.textContent;
        skillButtons.set(skill,shareButton(cell,skill,color('skill'+skill),()=>highlightSkill(skill)));
      }
      markSelection(skillButtons,skills[0][1].damage>0?skills[0][0]:null);
    }
    const sub=document.createElement('div');detail.append(sub);renderAnalysis(sub,p.stats,p.name,damageMs);
    if(p.other.size)metricTable(detail,['Incoming damage or self cost','Amount'],[...p.other].map(([k,v])=>[k,format(v)]));
  }
  [...box.querySelectorAll('tbody tr')].forEach((row,i)=>{
    const member=party[i];
    const button=shareButton(row.cells[0],member.name,member.sliceColor,()=>inspect(member));
    button.prepend(memberAvatar(member,profiles.get(member.name)));
    memberButtons.set(member,button);
  });
  if(party.length)inspect(actors.get(actor)||party[0]); box.insertBefore(renderMemberSituations(situations),shares.panel.parentNode===box?shares.panel:detail);
  const sources=document.createElement('div');
  sources.className='damageViews';
  box.insertBefore(sources,detail);
  const sourceRows=party.flatMap(p=>Object.entries(p.stats.skills).map(([skill,value])=>({skill,damage:value.damage,hits:value.hits})));
  const drawSources=mountDamageViews(sources,()=>drawSources(sourceRows,damageMs,total),format);
  const casts=document.createElement('button');casts.type='button';casts.textContent='Inspect buff casts in simulator';
  casts.onclick=()=>openSimulatorHunt(id);box.append(casts);
  if(slices.some(s=>Number.isFinite(s.offset))){
    const visits=[];
    for(const s of slices.sort((a,b)=>a.offset-b.offset)){
      const prev=visits.at(-1);if(prev&&prev.room===s.room&&prev.cave===s.cave){prev.ms+=s.ms;prev.xp=Number.isFinite(prev.xp)&&Number.isFinite(s.xp)?prev.xp+s.xp:null}
      else visits.push({...s});
    }
    const panel=document.createElement('details'),title=document.createElement('summary');title.textContent='Room history · '+visits.length+' visits';panel.append(title);
    metricTable(panel,['Room','Entered (s)','Time (s)','Kill XP'],visits.map(v=>[roomLabel(v.room,v.cave,v.roomName),format(v.offset/1000),format(v.ms/1000),Number.isFinite(v.xp)?format(v.xp):'—']));box.append(panel);
  }
  if(!(ms>0))return;
  const report=await readHuntReview(id,total,ms);if(token!==detailVersion||(!report.completed&&!meetsHuntMinimum(ms)))return;
  const review=document.createElement('section');
  (total?shares.panel:comparisons).after(review);
  renderPerformance(review,{...report,roomYields:roomYields(slices)},comparisons);
}

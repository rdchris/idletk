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
      if(section==='skills')row.supportDamage=addSupportDamage('supportDamage' in row?row.supportDamage:0,supportDamageForRow(fields,key));
      for(const [field,n] of Object.entries(fields)){
        if(section==='skills'&&field==='supportDamage')continue;
        if(Number.isFinite(n)||Number.isNaN(n))row[field]=field==='peak'?Math.max(row[field]??0,n):(row[field]??0)+n;
      }
    }
  }
}
function archivedShareCharts(party,selectActor,selectSkill,onBack,whole){
  const panel=document.createElement('details');
  lineupElement(panel,'summary','',whole?'Whole-hunt damage share':'Damage share');
  panel.open=true;
  const chart=lineupElement(panel,'div','archiveDamageChart');
  const header=lineupElement(chart,'div','archiveChartHeader');
  const title=lineupElement(header,'strong');
  const back=lineupElement(header,'button','','Back to party');
  back.type='button';
  const modes=lineupElement(header,'div','archiveChartModes');
  modes.setAttribute('role','group');modes.setAttribute('aria-label','Damage share metric');
  let member=null,mode='Total',skill='';
  for(const name of ['Total','Personal','Support']){
    if(whole&&name!=='Total')continue;
    const button=lineupElement(modes,'button','',name);
    button.type='button';button.onclick=()=>{mode=name;draw()};
  }
  const canvas=lineupElement(chart,'canvas');
  canvas.width=canvas.height=640;canvas.setAttribute('role','img');
  const legend=lineupElement(chart,'ul');
  const status=lineupElement(chart,'small');
  const value=row=>mode==='Total'?row.damage:!Number.isFinite(row.supportDamage)?null:
    mode==='Support'?row.supportDamage:row.damage-row.supportDamage;
  function draw(){
    title.textContent=member?member.name+' · Skills and effects':'Party damage share';
    back.hidden=!member;
    for(const button of modes.children)button.setAttribute('aria-pressed',String(button.textContent===mode));
    const source=member?Object.entries(member.stats.skills).map(([name,row])=>({
      name,damage:row.damage,supportDamage:row.supportDamage,sliceColor:color('skill'+name)
    })):party;
    const measured=source.every(row=>Number.isFinite(value(row)));
    const rows=measured?source.map(row=>({...row,damage:value(row)})).filter(row=>row.damage>0).sort((a,b)=>b.damage-a.damage):[];
    const total=rows.reduce((sum,row)=>sum+row.damage,0);
    canvas.hidden=!total;
    canvas.title='';
    canvas.setAttribute('aria-label',title.textContent+' · '+mode+' damage');
    const unit=mode==='Total'?'damage':mode.toLowerCase()+' damage';
    const pct=n=>(100*n/total).toLocaleString(undefined,{maximumFractionDigits:1})+'%';
    status.textContent=!measured?'This capture lacks the '+unit+' breakdown.':!total?
      (member&&whole?'This hunt saved damage totals per member. Skill damage was only recorded in Sentry rooms.':member?'No '+unit+' by skill was recorded for '+member.name+'.':'No '+unit+' was recorded.'):
      member?'Shares of recorded '+unit+' by skill for '+member.name+'.':'Select a party member to see their skills and effects.';
    legend.replaceChildren();
    function activate(row){
      if(member){selectSkill(row.name);return}
      selectActor(party.find(actor=>actor.name===row.name));
      back.focus({preventScroll:true});
    }
    for(const row of rows){
      const button=lineupElement(lineupElement(legend,'li'),'button','archiveShareButton');
      button.type='button';button.onclick=()=>activate(row);button.dataset.name=row.name;
      if(member)button.setAttribute('aria-pressed',String(row.name===skill));
      const swatch=lineupElement(button,'i','swatch');swatch.style.setProperty('--c',row.sliceColor);
      lineupElement(button,'span','',row.name);
      lineupElement(button,'strong','',pct(row.damage));
      button.title=format(row.damage)+' '+unit;
    }
    const at=drawSharePie(canvas,rows,total,member?'skill':'actor');
    canvas.onpointermove=e=>{const row=at(e);canvas.title=row?row.name+' · '+format(row.damage)+' '+unit+' · '+pct(row.damage):''};
    canvas.onclick=e=>{const row=at(e);if(row)activate(row)};
  }
  back.onclick=()=>{
    const name=member.name;member=null;skill='';onBack();draw();
    ([...legend.querySelectorAll('button')].find(button=>button.dataset.name===name)||modes.firstElementChild).focus({preventScroll:true});
  };
  draw();
  return {panel,select(actor){member=actor;skill='';draw()},selectSkill(name){
    skill=name;
    for(const button of legend.querySelectorAll('button'))if(member)button.setAttribute('aria-pressed',String(button.dataset.name===name));
  }};
}
function palaceRates(floor){
  const ms=floor.end-floor.start;
  const rate=(damage,time)=>time>0&&Number.isFinite(damage)?damage*1000/time:null;
  const members=floor.members.slice().sort((a,b)=>b.damage-a.damage);
  const total={name:'Party',damage:0,boss:0,phaseDamage:0,unverified:0};
  for(const member of members){
    for(const key of ['damage','boss','phaseDamage','unverified'])total[key]+=member[key];
  }
  return [total,...members].map(m=>({...m,dps:rate(m.damage,ms),
    bossDps:m.unverified&&!m.boss?null:rate(m.boss,floor.bossMs),
    phaseDps:rate(m.phaseDamage,floor.bossMs)}));
}

function renderPalaceSkills(detail,members,bossMs){
  const credited=members.filter(m=>m.boss>0).sort((a,b)=>b.boss-a.boss);
  if(!credited.length)return;
  lineupElement(detail,'h4','','Boss damage by ability');
  if(!credited.some(m=>m.bossSkills?.length)){
    lineupElement(detail,'p','','This attempt predates ability tracking. Only member totals are available.');
    return;
  }
  lineupElement(detail,'p','','Share is relative to each member’s verified boss damage. Events count damaging hits or support credits, not casts. DPS uses the entire observed boss phase.');
  for(const member of credited){
    const group=lineupElement(detail,'details','palaceSkills');
    const title=lineupElement(group,'summary');
    lineupElement(title,'strong','',member.name);
    lineupElement(title,'span','',archiveNumber(member.boss)+' damage');
    const entries=[...(member.bossSkills||[])].sort((a,b)=>b.damage-a.damage);
    const rows=entries.map(({skill,damage,events,peak})=>{
      const source=damageSource(skill);
      const name=source?source.name+(source.support?' (support)':''):skill;
      return [name,damage,bossMs>0?damage*1000/bossMs:'—',
        (100*damage/member.boss).toFixed(2)+'%',events,damage/events,peak];
    });
    const missing=member.boss-entries.reduce((sum,e)=>sum+e.damage,0);
    if(missing>0)lineupElement(group,'p','',archiveNumber(missing)+' damage has no saved ability detail.');
    if(rows.length)metricTable(lineupElement(group,'div','palaceTable'),
      ['Ability or weapon','Damage','Boss DPS','Share','Events','Avg / event','Peak'],rows);
    group.open=member===credited[0];
  }
}

function renderPalaceHistory(box,attempts){
  const panel=lineupElement(box,'section','reportViewPanel palaceHistory');
  lineupElement(panel,'h3','','Tiger’s Steps · Floor history');
  if(!attempts.size){
    lineupElement(panel,'p','','This capture has no saved floor observations. Room names alone cannot identify tower floors or retries.');
    return;
  }
  lineupElement(panel,'p','','Floor DPS uses captured time and credited damage, including support. Boss DPS counts verified HP damage to bosses only. Phase DPS includes all targets during the boss fight. A dash means unavailable.');
  const seconds=ms=>(ms/1000).toLocaleString(undefined,{maximumFractionDigits:2})+'s';
  const counts=new Map();
  for(const floor of [...attempts.values()].sort((a,b)=>a.start-b.start)){
    const attempt=(counts.get(floor.number)||0)+1;
    counts.set(floor.number,attempt);
    const rows=palaceRates(floor),party=rows[0],boss=floor.bossMs!=null;
    const detail=lineupElement(panel,'details','palaceFloor');
    const title=lineupElement(detail,'summary');
    const result=floor.result==='clear'?'Cleared':floor.result==='failed'?'Failed':'Partial';
    lineupElement(title,'strong','', 'Floor '+floor.number+(attempt>1?' · Attempt '+attempt:''));
    lineupElement(title,'span','',[result,seconds(floor.end-floor.start),archiveNumber(party.dps)+' DPS'].join(' · '));
    const bossRate=m=>archiveNumber(m.bossDps)+(m.unverified&&m.bossDps!=null?'*':'');
    if(boss)lineupElement(title,'span','palaceBoss',bossRate(party)+' boss DPS');
    detail.ontoggle=()=>{
      if(!detail.open||detail.children.length>1)return;
      const note=[new Date(floor.start).toLocaleTimeString(),floor.mode];
      if(boss)note.push((floor.names?.join(', ')||'Boss phase')+' · '+seconds(floor.bossMs));
      lineupElement(detail,'p','',note.filter(Boolean).join(' · '));
      const headers=['Member','Floor damage','Floor DPS'];
      if(boss)headers.push('Boss damage','Boss DPS','Phase DPS');
      const wrap=lineupElement(detail,'div','palaceTable');
      metricTable(wrap,headers,rows.map(m=>{
        const cells=[m.name,archiveNumber(m.damage),archiveNumber(m.dps)];
        if(boss)cells.push(m.unverified&&!m.boss?'—':archiveNumber(m.boss)+(m.unverified?'*':''),bossRate(m),archiveNumber(m.phaseDps));
        return cells;
      }),{skip:headers.map((_,i)=>i)});
      if(party.unverified)lineupElement(detail,'p','',archiveNumber(party.unverified)+' damage during the boss phase could not be verified. * Partial boss totals exclude those hits.');
      if(boss||party.boss)renderPalaceSkills(detail,rows.slice(1),floor.bossMs);
    };
    detail.open=counts.size===1&&attempt===1;
  }
}

async function showHunt(id,{actor}={}){
  const selection=archiveHuntDetail={id,actor,effective:hideOverkill};
  let legacySplit=false,legacyTiming=false,clubEquipped=false;
  const targetReadings=new Map();
  const palaceFloors=new Map();
  let palace=false;
  const token=++detailVersion,situations=new Map(),actors=new Map(),segments=new Map(),wayfare=new Map(),db=await archiveDB();
  await new Promise((resolve,reject)=>{
    const q=db.transaction('runs').objectStore('runs').index('hunt').openCursor(IDBKeyRange.only(id));
    q.onerror=()=>reject(q.error);q.onsuccess=()=>{
      const c=q.result;if(!c){resolve();return}const r=displayRun(archiveEvidenceRun(c.value),selection.effective);legacySplit||=!Number.isFinite(r.supportDamage)&&!Number.isFinite(r.contributed);
      legacyTiming||=r.sentryDamageUnavailable===true;
      clubEquipped||=holdsGoblinClub(r);
      addTargetReading(targetReadings,r);
      palace||=isPalaceRun(r);
      collectPalaceFloors(palaceFloors,r.palaceFloors);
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
      a.wholeDamage=addWholeHuntDamage(a.wholeDamage??0,r);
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
  const mp=parts.length?'Player current mana '+format(avg)+' avg ('+format(Math.min(...parts.map(m=>m.min)))+'–'+format(Math.max(...parts.map(m=>m.max)))+'). Max mana '+format(Math.min(...parts.map(m=>m.capMin)))+'–'+format(Math.max(...parts.map(m=>m.capMax)))+'. Coverage '+format(time/1000)+' s.':'Player mana was unavailable for this hunt.';
  const xp=huntExperience(slices);
  const withCharms=killXpPerHour(xp,ms),withoutCharms=killXpPerHour(huntExperience(slices,true),ms);
  const damageMs=slices.reduce((n,s)=>n+s.damageMs,0),sentryMs=totalSentryMs(slices),sentry=formatSentryPercent(sentryPercent(sentryMs,ms));
  const wholeDamage=[...actors.values()].reduce((sum,a)=>sum+a.wholeDamage,0);
  const whole=damageMs===0&&ms>0&&Number.isFinite(wholeDamage);
  const overview=lineupElement(box,'section','reportViewPanel');
  overview.id='reportOverviewPanel';
  const identity=lineupElement(overview,'div','huntReportIdentity');
  const caves=new Set(slices.map(s=>caveLabel(s.room,s.cave,s.roomName)));
  const caveTitle=lineupElement(identity,'h3','',[...caves].join(' / '));
  mountArchivePanelView(overview,{heading:caveTitle,label:'Hunt result',icon:'icons/compass.png'});
  const start=slices.reduce((earliest,s)=>s.start>0?Math.min(earliest,s.start):earliest,Infinity);
  if(Number.isFinite(start)){
    const date=lineupElement(identity,'div','huntReportStarted','Started');
    archiveHuntTimestamp(date,start);
  }
  const metrics=lineupElement(overview,'dl','reportMetrics');
  for(const [label,value,exact] of [
    ['Capture time',formatSentryDuration(ms)],
    ['Whole-hunt damage',archiveNumber(wholeDamage),wholeDamage],
    ['Poet max mana',formatPoetMana(recordedPoetMana(slices))],
    ['Sentry Room time',sentry==='—'?sentry:formatSentryDuration(sentryMs)+' · '+sentry],
    ['Kill XP',archiveNumber(xp),xp],
    ['XP/hour with charms',archiveNumber(withCharms),withCharms],
    ['XP/hour without charms',archiveNumber(withoutCharms),withoutCharms]
  ]){
    const metric=lineupElement(metrics,'div');
    if(label==='Kill XP'||label==='XP/hour without charms')metric.setAttribute('data-view-detail','');
    lineupElement(metric,'dt','',label);
    const reading=lineupElement(metric,'dd','',value);
    if(Number.isFinite(exact))reading.title=format(exact);
  }
  const mana=lineupElement(overview,'p','huntReportMana',mp);
  mana.setAttribute('data-view-detail','');
  if(palace||palaceFloors.size)renderPalaceHistory(box,palaceFloors);
  const lootBox=lineupElement(box,'section','reportViewPanel');
  lootBox.id='reportLootPanel';
  mountArchivePanelView(lootBox,{heading:lineupElement(lootBox,'h3','','Loot'),icon:'icons/amber.png'});
  const drops={...huntLootTotals(slices),clubEquipped};
  const lootSummary=lineupElement(lootBox,'div','reportLootReadings');
  const dropCount=group=>drops.lootDrops?.filter(item=>item.group===group).reduce((n,item)=>n+item.amount,0);
  renderLootReadings(lootSummary,[
    {icon:'amber',label:'Ambers',amount:drops.ambers},
    {icon:'raw-gold',label:Number.isFinite(drops.gatheredGold)?'Gold':'Kill gold',amount:drops.gatheredGold??drops.rawGold},
    {icon:'fried-egg',label:'Food',amount:dropCount('food')},
    {icon:'relic-pouch',label:'Items',amount:dropCount('items')}
  ]);
  const loot=lineupElement(lootBox,'details','huntLoot');
  loot.setAttribute('data-view-detail','');
  loot.setAttribute('data-view-open','');
  renderHuntLoot(loot,drops,'detail:'+id,!lootBox.hasAttribute('data-simple'));
  const comparisons=lineupElement(box,'div','huntReportComparisons');
  if(legacyTiming){const note=document.createElement('p');note.textContent='Some older segments have timing and XP only because their Sentry damage could not be verified.';box.append(note)}
  lineupElement(overview,'small','archiveTargeting',huntTargetingText(targetReadings)).setAttribute('data-view-detail','');
  if(wayfare.size){
    const note=document.createElement('p');
    note.textContent='Player Wayfare · '+[...wayfare].map(([label,w])=>label+' for '+comparisonDuration(w.ms)+
      (w.tracked?' · '+w.auto+' auto / '+w.manual+' manual enemy casts'+(w.tracked<w.ms?' in '+comparisonDuration(w.tracked)+' of tracked time':''):' · cast counts unavailable')).join(' | ');
    note.setAttribute('data-view-detail','');
    overview.append(note);
  }
  if(legacySplit){const note=document.createElement('p');note.textContent='This hunt includes older records. Support reflects the effects those records tracked. A dash means the damage breakdown is unavailable.';box.append(note)}
  const reviewDamage=[...actors.values()].reduce((sum,a)=>sum+a.damage,0);
  if(whole)for(const a of actors.values()){
    a.damage=a.wholeDamage;a.supportDamage=null;
  }
  const party=[...actors.values()].sort((a,b)=>b.damage-a.damage),total=party.reduce((a,p)=>a+p.damage,0);
  const colors=distinctPartyColors(party);
  for(const member of party)member.sliceColor=colors.get(member.name);
  const partyBox=lineupElement(box,'section','reportViewPanel');
  partyBox.id='reportPartyPanel';
  mountArchivePanelView(partyBox,{heading:lineupElement(partyBox,'h3','','Party and loadouts'),icon:'weapon-icons/war_axe.png'});
  const shares=archivedShareCharts(party,inspect,name=>{
    if(partyBox.hasAttribute('data-simple'))partyBox.querySelector('[data-view-toggle]').click();
    highlightSkill(name);skillButtons.get(name)?.focus();
  },()=>{selection.actor=null},whole);
  partyBox.append(shares.panel);
  if(hideOverkill&&party.some(p=>!Number.isFinite(p.damage))){
    lineupElement(box,'p','partyCreditNote','A dash means the capture lacks the target HP needed to calculate damage without overkill.');
  }
  const roster=lineupElement(partyBox,'div','reportRoster tablewrap');
  metricTable(roster,['Character','Weapons',...damageMetricHeaders,'Share'],party.map(p=>[
    p.name,[...p.weapons].join(' / '),...formattedDamageMetrics(p.damage,p.supportDamage,whole?ms:damageMs,format),total?format(100*p.damage/total)+'%':'—'
  ]));
  const detail=lineupElement(partyBox,'div');detail.setAttribute('data-view-detail','');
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
  function inspect(p,drill=true){
    selection.actor=drill?p.name:null;
    if(drill)shares.select(p);
    skillButtons.clear();detail.replaceChildren();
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
  [...roster.querySelectorAll('tbody tr')].forEach((row,i)=>{
    const member=party[i];
    const button=shareButton(row.cells[0],member.name,member.sliceColor,()=>{
      if(partyBox.hasAttribute('data-simple'))partyBox.querySelector('[data-view-toggle]').click();
      inspect(member);
    });
    button.prepend(memberAvatar(member,profiles.get(member.name)));
    memberButtons.set(member,button);
  });
  if(party.length)inspect(actors.get(actor)||party[0],actors.has(actor));
  if(actors.has(actor))shares.panel.scrollIntoView({block:'nearest'});
  const loadouts=renderMemberSituations(situations);
  loadouts.setAttribute('data-view-detail','');
  partyBox.insertBefore(loadouts,roster);
  const sources=document.createElement('div');
  sources.className='damageViews';
  sources.setAttribute('data-view-detail','');partyBox.insertBefore(sources,detail);
  const sourceRows=party.flatMap(p=>Object.entries(p.stats.skills).map(([skill,value])=>({skill,damage:value.damage,hits:value.hits})));
  const drawSources=mountDamageViews(sources,()=>drawSources(sourceRows,damageMs,total),format);
  const casts=document.createElement('button');casts.type='button';casts.textContent='Inspect buff casts in simulator';
  casts.onclick=()=>openSimulatorHunt(id);casts.setAttribute('data-view-detail','');partyBox.append(casts);
  const roomPanel=lineupElement(box,'section','reportViewPanel');
  roomPanel.id='reportRoomPanel';
  mountArchivePanelView(roomPanel,{heading:lineupElement(roomPanel,'h3','','Room performance'),icon:'icons/compass.png'});
  if(slices.some(s=>Number.isFinite(s.offset))){
    const visits=[];
    for(const s of slices.sort((a,b)=>a.offset-b.offset)){
      const prev=visits.at(-1);if(prev&&prev.room===s.room&&prev.cave===s.cave){prev.ms+=s.ms;prev.xp=Number.isFinite(prev.xp)&&Number.isFinite(s.xp)?prev.xp+s.xp:null}
      else visits.push({...s});
    }
    const panel=document.createElement('details'),title=document.createElement('summary');title.textContent='Room history · '+visits.length+' visits';panel.append(title);
    metricTable(panel,['Room','Entered (s)','Time (s)','Kill XP'],visits.map(v=>[roomLabel(v.room,v.cave,v.roomName),format(v.offset/1000),format(v.ms/1000),Number.isFinite(v.xp)?format(v.xp):'—']));roomPanel.append(panel);
  }
  roomPanel.hidden=!roomPanel.querySelector('details');
  if(!(ms>0))return;
  const report=await readHuntReview(id,reviewDamage,ms);if(token!==detailVersion||(!report.completed&&!meetsHuntMinimum(ms)))return;
  if(report.roster&&!report.excluded){
    renderRoomYields(roomPanel,roomYields(slices));
    roomPanel.hidden=!roomPanel.querySelector('details');
  }
  const review=lineupElement(box,'section','reportViewPanel');
  review.id='reportReviewPanel';
  const title=lineupElement(review,'h3','','Performance review');
  mountArchivePanelView(review,{heading:title});
  renderPerformance(review,report,comparisons,{heading:false});
  comparisons.id='reportComparisonPanel';
  const comparisonHeading=comparisons.querySelector('h2,h3');
  if(comparisonHeading)mountArchivePanelView(comparisons,{heading:comparisonHeading,label:'Hunt comparison'});
  review.hidden=!review.querySelector('.performanceSummary')&&review.children.length<=2;
}

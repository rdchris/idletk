function stableMana(r){
  const m=r.mana;
  return m&&m.ms>=r.duration*.95&&m.capMin===m.capMax?m.capMax:null;
}
async function visitRunIndex(index,range,visit){
  await transact('runs','readonly',store=>visitStoredRuns(store,index,range,visit));
}
function visitStoredRuns(store,index,range,visit,done){
  const request=store.index(index).openCursor(range);
  request.onsuccess=()=>{
    const cursor=request.result;
    if(cursor){visit(archiveEvidenceRun(cursor.value));cursor.continue()}
    else done?.();
  };
}
// Time and kill XP belong to the segment. Damage belongs to its individual actor rows.
function addReportSegment(segments,key,row){
  const existing=segments.get(key);
  const damage=(existing?.damage||0)+(row.damage||0);
  if(existing&&existing.ms>row.duration){existing.damage=damage;return}
  segments.set(key,{
    damage,damageMs:archiveDamageMs(row),kills:row.kills,ambers:row.ambers,combatMs:row.combatMs,control:row.control,ms:row.duration||0,sentryMs:recordedSentryMs(row),xp:row.xp,charmXp:row.charmXp,room:row.room,roomName:row.roomName,offset:row.offsetMs,
    cave:row.cave,mana:row.mana,size:row.size,cap:stableMana(row),start:row.started,lfg:row.lfg
  });
}
function roomYields(segments){
  const rooms=new Map();
  for(const segment of segments){
    const key=segment.room||'',group=JSON.stringify([key,segment.cave]),room=rooms.get(group)||{key,cave:segment.cave,roomName:segment.roomName,ms:0,damageMs:0,damage:0,xp:0,kills:0,ambers:0,combatMs:0};
    for(const field of ['kills','ambers','combatMs'])room[field]=Number.isFinite(room[field])&&Number.isFinite(segment[field])?room[field]+segment[field]:null;
    room.ms+=segment.ms;room.damageMs+=segment.damageMs;room.damage+=segment.damage;
    if(!room.roomName)room.roomName=segment.roomName;
    room.xp=Number.isFinite(room.xp)&&Number.isFinite(segment.xp)?room.xp+segment.xp:null;
    rooms.set(group,room);
  }
  return [...rooms.values()].sort((a,b)=>b.ms-a.ms||a.key.localeCompare(b.key));
}
function reportRoomLabel(room){
  return roomLabel(room.key,room.cave,room.roomName);
}
function renderRoomYields(root,rooms){
  if(!rooms?.some(r=>r.key))return;
  const panel=document.createElement('details'),title=document.createElement('summary');
  panel.className='roomYield';panel.open=rooms.length>1&&rooms.length<=6;title.textContent='Room performance';panel.append(title);
  const summary=document.createElement('p'),table=document.createElement('div');
  const eligible=rooms.filter(r=>r.key&&r.ms>=60000&&Number.isFinite(r.xp));
  eligible.sort((a,b)=>b.xp/b.ms-a.xp/a.ms);
  const best=eligible[0];
  const f=n=>Math.round(n).toLocaleString();
  if(eligible.length>=2&&best.xp/best.ms>eligible[1].xp/eligible[1].ms){
    summary.textContent=reportRoomLabel(best)+' had the highest observed XP/hour ('+f(best.xp*3600000/best.ms)+') among '+eligible.length+' rooms with at least one captured minute.';
  }else{
    summary.textContent='Room rates pool all captured time in each room. A comparison needs two rooms with recorded XP and at least one minute each.';
    if(eligible.length>=2)summary.textContent='The highest observed XP/hour was tied across rooms with at least one captured minute.';
  }
  summary.textContent+=' Combat time estimates the three seconds following each incoming or outgoing hit. Amber counts include observed raw amber drops of every color.';
  table.className='tablewrap';panel.append(summary,table);root.append(panel);
  const total=rooms.reduce((n,room)=>n+room.ms,0);
  metricTable(table,['Room','Captured','Hunt time','Party DPS','Kill XP','XP/hour','Kills/min','Amber drops/hr','Combat time','Between fights','Combat DPS'],rooms.map(r=>{
    const seconds=Math.floor(r.ms/1000);
    return [reportRoomLabel(r),Math.floor(seconds/60)+'m '+seconds%60+'s',total?(100*r.ms/total).toFixed(1)+'%':'—',
      r.damageMs?f(r.damage*1000/r.damageMs):'—',Number.isFinite(r.xp)?f(r.xp):'—',Number.isFinite(r.xp)&&r.ms?f(r.xp*3600000/r.ms):'—',
      r.ms&&Number.isFinite(r.kills)?(r.kills*60000/r.ms).toFixed(1):'—',
      r.ms&&Number.isFinite(r.ambers)?f(r.ambers*3600000/r.ms):'—',
      r.ms&&Number.isFinite(r.combatMs)?(100*r.combatMs/r.ms).toFixed(1)+'%':'—',
      Number.isFinite(r.combatMs)?f((r.ms-r.combatMs)/1000)+'s':'—',r.damageMs&&r.combatMs?f(r.damage*1000/r.combatMs):'—'];
  }));
}
function huntMeasurements(id){
  const groups=new Map(),actors=new Map(),segments=new Map();
  let total=0,hits=0,completed=false,ended=0,excluded=false;
  function add(r){
    excluded||=isPalaceRun(r);
    const seg=r.segment||(r.source==='Capture'?r.id.slice(0,-(r.actor.length+1)):id);
    completed||=r.source==='Capture'&&r.huntComplete===true;ended=Math.max(ended,r.date||0);hits+=r.hits||0;
    addReportSegment(segments,seg,r);total+=r.damage;
    const damageMs=archiveDamageMs(r);
    const character=!['Unassigned','Ally'].includes(r.role)&&!['Troops','Spirits','Shared venom'].includes(r.actor);
    if(character){
      const a=actors.get(r.actor)||{actor:r.actor,damage:0,ms:0,support:0,supportDamage:0,role:'',weapons:new Set()};
      addBagObservation(a,r);
      a.supportDamage=addSupportDamage(a.supportDamage,archivedSupportDamage(r));a.damage+=r.damage;a.ms+=damageMs;a.role=r.role||a.role;a.weapons.add(r.weapon);
      for(const [label,skill] of Object.entries(r.stats?.skills||{}))if(label.startsWith('Weapon support · '))a.support+=skill.damage;
      actors.set(r.actor,a);
      if(r.portrait&&(!a.portrait||(r.offsetMs||0)>=a.portraitOffset)){
        a.portrait=r.portrait;a.portraitOffset=r.offsetMs||0;
      }
    }
    const cap=stableMana(r),key=JSON.stringify([r.actor,r.weapon,r.kit,r.room,r.cave,r.size,r.lfg,cap,r.started,r.lineup]);
    if(!groups.has(key))groups.set(key,{actor:r.actor,weapon:r.weapon,kit:r.kit,room:r.room,cave:r.cave,roomName:r.roomName,size:r.size,lfg:r.lfg,cap,start:r.started,lineup:r.lineup,damage:0,ms:0,proc:0,forcedDamage:0,character,source:r.source});
    const g=groups.get(key);g.damage+=r.damage;g.ms+=damageMs;
    g.forcedDamage+=r.stats?.procs?.forced?.damage||0;
    for(const k of ['natural','forced'])g.proc+=r.stats?.procs?.[k]?.damage||0;
  }
  function finish(){
    const slices=[...segments.values()],duration=slices.reduce((n,s)=>n+s.ms,0);
    const roster=[...actors.values()].map(a=>({...a,weapons:[...a.weapons]})).sort((a,b)=>b.damage-a.damage||a.actor.localeCompare(b.actor));
    const xp=huntExperience(slices),damageMs=slices.reduce((n,s)=>n+s.damageMs,0);
    const caves=[...new Set(slices.map(s=>caveLabel(s.room,s.cave,s.roomName)))];
    const caps=slices.flatMap(s=>s.mana?[s.mana.capMin,s.mana.capMax].filter(Number.isFinite):[]);
    const report={id,excluded,completed,ended,rankXp:huntExperience(slices,true),started:Math.min(...slices.map(s=>s.start||ended)),hits,xp,caves,
      total,duration,damageMs,sentryMs:totalSentryMs(slices),roster,rows:[...groups.values()],roomYields:roomYields(slices),manaRange:caps.length?[Math.min(...caps),Math.max(...caps)]:null};
    return {report,slices};
  }
  return {add,finish};
}
async function readHuntMeasures(id){
  const measures=huntMeasurements(id);
  await visitRunIndex('hunt',IDBKeyRange.only(id),measures.add);
  return measures.finish();
}
async function huntPerformance(id){
  const {report,slices}=await readHuntMeasures(id);
  const excludedKeys=await excludedHuntKeys();
  report.excluded||=excludedKeys.includes(id);
  const {excluded,rows,roster,duration,damageMs,total}=report;
  if(!meetsHuntMinimum(duration))return {...report,excludedCount:excludedKeys.length};

  for(const g of rows){
    const prior=new Set();let damage=0,ms=0;
    if(!excluded&&g.source==='Capture'&&g.start&&g.ms>0&&g.cap!==null&&g.room&&g.size&&g.weapon!=='Unknown weapon'){
      const prefix=[g.actor,g.weapon,g.room];
      await visitEvidenceIndex('performance',IDBKeyRange.bound([...prefix,0],[...prefix,g.start],false,true),r=>{
        if(r.hunt===id||r.source!=='Capture'||r.date>g.start||!(archiveDamageMs(r)>0)||r.cave!==g.cave||r.size!==g.size||r.kit!==g.kit||r.lfg!==g.lfg||stableMana(r)!==g.cap)return;
        prior.add(r.hunt);damage+=r.damage;ms+=r.duration;
      });
    }
    g.n=prior.size;g.expected=ms?damage*1000/ms:null;
    g.dps=g.ms?g.damage*1000/g.ms:0;

  }
  const conditions=new Map(),partyHunts=new Set();
  for(const c of slices){
    if(!c.damageMs)continue;
    const key=JSON.stringify([c.room,c.cave,c.size,c.cap,c.start,c.lfg]);const prior=conditions.get(key);
    if(prior)prior.ms+=c.damageMs;else conditions.set(key,{...c,ms:c.damageMs});
  }
  let projected=0,covered=0;
  for(const c of conditions.values()){
    if(excluded||!c.room||!c.size||!c.start||c.cap===null||!c.ms)continue;
    const seen=new Set();let damage=0,ms=0;
    await visitEvidenceIndex('encounter',IDBKeyRange.bound([c.room,0],[c.room,c.start],false,true),r=>{
      if(r.hunt===id||r.source!=='Capture'||r.date>c.start||r.size!==c.size||r.lfg!==c.lfg||stableMana(r)!==c.cap||!(archiveDamageMs(r)>0)||r.cave!==c.cave||!r.segment)return;
      damage+=r.damage;partyHunts.add(r.hunt);
      if(!seen.has(r.segment)){ms+=r.duration;seen.add(r.segment)}
    });
    if(ms){projected+=damage/ms*c.ms;covered+=c.ms}
  }
  const suggestions=excluded||!slices.every(s=>isDragonSix(s.cave))?[]:await suggestHuntTests(roster,rows,damageMs,total);
  rows.sort((a,b)=>b.damage-a.damage);
  if(report.completed&&!report.excluded&&report.duration>0)report.simCheck=await reviewSimHunt(id);
  return {...report,schema:12,excludedCount:excludedKeys.length,loadoutFindings:excluded?[]:await loadoutFindings(id,slices),suggestions,
    expected:damageMs&&covered===damageMs?projected*1000/damageMs:null,partyHunts:partyHunts.size,leader:roster[0]&&[roster[0].actor,roster[0].damage]};
}
async function suggestHuntTests(roster,groups,duration,total){
  if(!duration||!total)return [];
  const suggestions=[];
  for(const a of roster.slice(-Math.min(3,Math.max(1,roster.length-1))).reverse()){
    const share=(100*a.damage/total).toFixed(1)+'%';
    const g=groups.filter(g=>g.actor===a.actor).sort((a,b)=>b.ms-a.ms)[0];
    const known=a.weapons.filter(identifiedPartyWeapon);
    let advice;
    if(a.ms<duration*.8)advice='Capture a full hunt with this character before testing a swap. They were present for '+Math.round(a.ms/duration*100)+'% of capture time.';
    else if(known.length>1)advice='Use one weapon for the full next hunt. This result includes '+known.length+' identified weapons.';
    else if(known.length===1&&known.length<a.weapons.length)advice='Only '+readableItem(known[0])+' was identified. Part of the hunt lacks an equipment reading. Confirm the weapon across a full capture before comparing loadouts.';
    else if(!identifiedPartyWeapon(g?.weapon))advice='Capture the equipped weapon before comparing loadouts.';
    else{
      const peers=new Map();
      if(g.cap>0&&g.start&&g.room){
        await visitEvidenceIndex('actor',IDBKeyRange.only(a.actor),r=>{
          if(r.source!=='Capture'||r.date>=g.start||r.room!==g.room||r.cave!==g.cave||r.lineup!==g.lineup||r.size!==g.size||r.kit!==g.kit||r.lfg!==g.lfg||stableMana(r)!==g.cap||!r.weapon||r.weapon===g.weapon||r.weapon==='Unknown weapon'||r.weapon.startsWith('Effect · ')||!(archiveDamageMs(r)>0))return;
          const sample=peers.get(r.weapon)||{damage:0,ms:0,hunts:new Set()};
          sample.damage+=r.damage;sample.ms+=r.duration;sample.hunts.add(r.hunt);peers.set(r.weapon,sample);
        });
      }
      const occupied=new Set(roster.filter(p=>p.actor!==a.actor&&p.role!=='Player').flatMap(p=>p.weapons.map(tierFamily)));
      const best=[...peers].filter(([item,s])=>(a.role==='Player'||!occupied.has(tierFamily(item)))&&s.hunts.size>=2&&s.ms>=120000&&s.damage/s.ms*1000>g.dps).sort((a,b)=>b[1].damage/b[1].ms-a[1].damage/a[1].ms)[0];
      if(best){const [item,s]=best;advice='Retest '+readableItem(item)+' against '+readableItem(g.weapon)+'. It averaged '+Math.round(s.damage*1000/s.ms).toLocaleString()+' wearer DPS across '+s.hunts.size+' comparable earlier hunts, versus '+Math.round(g.dps).toLocaleString()+' in this setup.'}
      else if(a.support||/poet|heal|sanctuary/i.test(a.role+' '+g.kit))advice='Keep '+readableItem(g.weapon)+' as the control. Try an offensive alternative on this character alone, then compare party DPS and XP/hour to see whether lost support offsets the gain.';
      else{
        advice='Test one alternate weapon against '+readableItem(g.weapon)+' while keeping the kit and lineup fixed. If the weapon stays, change one attack skill instead. Compare party DPS and XP/hour at similar mana.';
      }
    }
    suggestions.push({actor:a.actor,share,advice});
  }
  return suggestions;
}
function performanceText(report){
  const f=n=>Math.round(n).toLocaleString(),{leader,total,rows}=report,duration=report.damageMs??report.duration;
  if(!total||!duration)return 'No outgoing damage measured in this hunt.';
  const actual=total*1000/duration;
  const parts=['Party '+f(actual)+' DPS.'];
  if(leader)parts.push(leader[0]+' led with '+(leader[1]*100/total).toFixed(1)+'% of party damage.');
  const weapons=new Map();
  for(const r of rows)if(r.proc>0){const k=r.actor+' · '+readableItem(r.weapon);weapons.set(k,(weapons.get(k)||0)+r.proc)}
  const weapon=[...weapons].sort((a,b)=>b[1]-a[1])[0];
  if(weapon)parts.push(weapon[0]+' led directly attributed weapon procs with '+f(weapon[1])+' damage.');
  const above=rows.filter(r=>r.character&&r.n>=2&&r.expected>0&&r.dps>r.expected).sort((a,b)=>(b.dps-b.expected)-(a.dps-a.expected))[0];
  if(above)parts.push(above.actor+' with '+readableItem(above.weapon)+' gained the most over its matched baseline: +'+f(above.dps-above.expected)+' DPS across '+above.n+' prior hunts.');
  if(report.excluded)return parts.join(' ');
  if(report.expected!==null&&report.expected>0){const delta=100*(actual/report.expected-1);parts.push('Party expectation '+f(report.expected)+' DPS from '+report.partyHunts+' prior hunt(s) ('+(delta>=0?'+':'')+delta.toFixed(1)+'% observed).')}
  else parts.push('No comparable party baseline yet.');
  return parts.join(' ');
}
function huntFindings(report){
  const findings=[], f=n=>Math.round(n).toLocaleString();
  const eligible=report.rows.filter(g=>g.character&&g.source==='Capture'&&g.ms>=60000&&g.n>=2&&g.expected>0);
  const subject=g=>g.actor+' with '+readableItem(g.weapon)+' in '+caveLabel(g.room,g.cave,g.roomName);
  const comparison=g=>f(g.dps)+' wearer DPS versus '+f(g.expected)+' across '+g.n+' earlier hunts';
  const ranked=[...eligible].sort((a,b)=>(b.dps-b.expected)-(a.dps-a.expected));
  const above=ranked.find(g=>g.dps>1.10*g.expected);
  const below=ranked.slice().reverse().find(g=>g.dps<.90*g.expected);
  const repeat=eligible.filter(g=>Math.abs(g.dps/g.expected-1)<=.10).sort((a,b)=>b.n-a.n||b.ms-a.ms)[0];
  if(above)findings.push(['Above expectation',subject(above)+' delivered '+comparison(above)+' (+'+Math.round(100*(above.dps/above.expected-1))+'%).']);
  if(below)findings.push(['Below expectation',subject(below)+' delivered '+comparison(below)+' ('+Math.round(100*(below.dps/below.expected-1))+'%).']);
  if(repeat)findings.push(['Repeated result',subject(repeat)+' delivered '+comparison(repeat)+', within 10% of its baseline.']);
  const forced=new Map();
  for(const row of report.rows){
    if(!row.character||!(row.forcedDamage>0)||!row.weapon||row.weapon==='Unknown weapon')continue;
    const name=row.actor+' · '+readableItem(tierFamily(row.weapon));
    forced.set(name,(forced.get(name)||0)+row.forcedDamage);
  }
  const strongest=[...forced].sort((a,b)=>b[1]-a[1])[0];
  if(strongest)findings.push(['Confirmed Retribution proc',strongest[0]+' recorded '+f(strongest[1])+' damage from forced activations during this hunt.']);
  const supported=report.roster?.filter(a=>a.support>0).sort((a,b)=>b.support-a.support)[0];
  if(supported)findings.push(['Weapon support',supported.actor+' added an estimated '+f(supported.support)+' damage through tracked weapon effects.']);
  if(!eligible.length)findings.push(['Baseline', 'A repeatability check needs a minute in this setup and two comparable earlier hunts.']);
  return findings;
}
function renderHuntFindings(box,report){
  const findings=huntFindings(report);
  const list=document.createElement('ul');
  for(const [label,text] of findings){const li=document.createElement('li'),title=document.createElement('strong');title.textContent=label+' · ';li.append(title,text);list.append(li)}
  if(findings.length)box.append(list);
}
function renderTierReview(box,review){
  if(!review)return;
  const changes=review.changes.filter(c=>c.kind==='Weapon');
  const section=document.createElement('section'),title=document.createElement('h3');
  section.className='tierReview';title.textContent='Weapon and skill tier review';section.append(title);
  if(!changes.length){
    const p=document.createElement('p');p.textContent='Weapon tiers held.';section.append(p);
  }
  for(const c of changes){
    const card=document.createElement('article'),identity=document.createElement('div'),icon=new Image();
    const grades=['S','A','B','C','D'];
    const action=!grades.includes(c.next)?'Unrated':!grades.includes(c.previous)?'New grade':c.previous===c.next?'Confirmed':grades.indexOf(c.next)<grades.indexOf(c.previous)?'Promoted':'Demoted';
    card.className='tierMove';card.dataset.action=action;
    const name=document.createElement('strong'),role=document.createElement('small');
    name.textContent=c.label;role.textContent=weaponRoles[c.role]+' · '+c.source;identity.append(name,role);
    const route=document.createElement('div');route.className='tierRoute';
    route.setAttribute('aria-label',action+' from '+c.previous+' to '+c.next);
    const badge=grade=>{const b=document.createElement('b');b.textContent=grade;b.dataset.grade=grade;return b};
    const arrow=document.createElement('span');arrow.textContent=action==='Promoted'?'↗':action==='Demoted'?'↘':'→';
    route.append(badge(c.previous),arrow,badge(c.next));
    const status=document.createElement('strong');status.className='tierAction';status.textContent=action;
    const reason=document.createElement('p');reason.textContent=c.reason;
    icon.alt='';icon.src='weapon-icons/'+encodeURIComponent(c.id)+'.png';icon.onerror=()=>{icon.hidden=true};
    card.append(icon,identity,route,status,reason);section.append(card);
  }
  const skills=review.changes.filter(c=>c.kind==='Skill');
  const skillStatus=document.createElement('p');
  skillStatus.textContent=skills.length?'Skill tier changes':'Skill tiers held.';
  section.append(skillStatus);
  if(skills.length){
    const list=document.createElement('ul');
    for(const skill of skills){
      const row=document.createElement('li');
      row.textContent=skill.label+' · '+skill.previous+' → '+skill.next+'. '+skill.reason;list.append(row);
    }
    section.append(list);
  }
  openRecommendation(section,'tiers','View tier lists');
  box.append(section);
}
function openRecommendation(root,view,label){
  const button=document.createElement('button');button.type='button';button.textContent=label;
  button.onclick=()=>{
    const dialog=$('reportDialog');
    if(dialog){dialog.close();selectView(view)}
    else location.hash=view;
  };
  root.append(button);
}
function renderPartyReview(box,review){
  if(!review)return;
  const section=document.createElement('section'),title=document.createElement('h3');
  title.textContent='Party recommendation review';section.append(title);
  const changed=new Set([...review.initialSizes,...review.changes.map(change=>change.size)]);
  const sizes=review.four?review.sizes.filter(size=>size!==4):review.sizes;
  const initial=review.four?review.initialSizes.filter(size=>size!==4):review.initialSizes;
  if(review.four){
    const {cap,members,changed:picksChanged}=review.four;
    const note=document.createElement('p');
    const basis=cap>0?' at '+cap.toLocaleString()+' max mana':'';
    note.textContent='Four-person picks'+basis+(picksChanged?' updated.':' held.')+
      (members.length?' '+members.map(m=>m.actor+' ('+readableItem(m.weapon)+')').join(', ')+'.':'');
    section.append(note);
  }
  if(initial.length){
    const note=document.createElement('p');
    note.textContent='Started provisional lineups for '+initial.map(partyFormat).join(', ')+'.';section.append(note);
  }
  const held=sizes.filter(size=>!changed.has(size)).map(partyFormat);
  if(held.length||(!review.four&&!sizes.length)){
    const note=document.createElement('p');
    note.textContent=held.length?'Lineups held for '+held.join(', ')+'.':
      'No lineup qualified for an update. A sample needs at least one captured minute in Dragon 6 with a complete lineup and identified weapons in a supported party format.';
    section.append(note);
  }
  for(const change of review.changes)renderPartyChange(section,change);
  openRecommendation(section,'parties','View party recommendations');
  box.append(section);
}
function renderPerformance(box,report,comparisonRoot=box){
  if(report.excluded){
    const note=document.createElement('p');
    note.textContent='This hunt is excluded from rankings, comparisons and recommendations.';box.append(note);
  }else{
    renderPartyReview(box,report.partyReview);
    renderTierReview(box,report.tierReview);
  }
  if(!meetsHuntMinimum(report.duration)){
    if(report.caveHistory)renderCaveHistory(comparisonRoot,report,report.caveHistory);
    return;
  }
  if(report.simCheck)renderSimCheck(box,report.simCheck);
  const heading=document.createElement('h3');heading.textContent='Performance review';box.append(heading);
  const p=document.createElement('p');p.textContent=performanceText(report);box.append(p);
  if(!report.excluded)renderHuntFindings(box,report);
  const f=n=>Math.round(n).toLocaleString();
  if(report.roster){
    const context=document.createElement('p');
    context.textContent=report.caves.join(' · ');box.append(context);
    const metrics=document.createElement('dl');metrics.className='reportMetrics';
    for(const [label,value] of [
      ['Sentry DPS',report.damageMs?f(report.total*1000/report.damageMs):'—'],['Sentry damage',f(report.total)],
      ['Kill XP',report.xp===null?'—':f(report.xp)],['XP/hour',report.xp!==null&&report.duration?f(report.xp*3600000/report.duration):'—'],
      ['Capture time',Math.floor(report.duration/60000)+'m '+Math.floor(report.duration/1000%60)+'s'],['Sentry time',formatSentryPercent(sentryPercent(report.sentryMs,report.duration))],['Hits',f(report.hits)],
      ['Sonia’s max mana',report.manaRange?[...new Set(report.manaRange.map(f))].join('–'):'—']
    ]){const cell=document.createElement('div'),term=document.createElement('dt'),valueNode=document.createElement('dd');term.textContent=label;valueNode.textContent=value;cell.append(term,valueNode);metrics.append(cell)}
    box.prepend(metrics);
    if(report.previousHunt)renderPreviousHunt(comparisonRoot,report.previousHunt);
    if(report.caveHistory)renderCaveHistory(comparisonRoot,report,report.caveHistory);
    if(!report.excluded){
      renderRoomYields(box,report.roomYields);
      const study=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent='Weapon swaps and Sonia’s mana scaling';study.append(summary);box.append(study);
      const note=document.createElement('p');note.textContent='Compares party DPS across independent hunts with at least one minute in the same room, party, recorded skills and bag setup. Mana estimates hold equipped weapons fixed. Whole-loadout comparisons label changes in both weapon and mana.';
      study.append(note);
      if(report.loadoutFindings?.length)metricTable(study,['Room','Comparison','Observed change'],report.loadoutFindings);
      else study.append('Awaiting matched captures at two mana levels or with one weapon changed.');
    }
    const title=document.createElement('h3');title.textContent='Final contributions';box.append(title);
    const contributions=document.createElement('div');contributions.className='tablewrap';box.append(contributions);
    metricTable(contributions,['Character','Weapon',...damageMetricHeaders,'Party share','Weapon support'],report.roster.map(a=>[
      a.actor,a.weapons.map(readableItem).join(' / '),...formattedDamageMetrics(a.damage,a.supportDamage,report.damageMs,f),
      report.total?(100*a.damage/report.total).toFixed(1)+'%':'—',a.supportDamage===null?'—':f(a.support)
    ]));
    [...contributions.querySelectorAll('tbody tr')].forEach((row,i)=>{
      const member=report.roster[i];
      row.cells[0].prepend(memberAvatar({...member,name:member.actor},report.caveHistory?.profiles.get(member.actor),48));
    });
    const creditNote=document.createElement('p');creditNote.textContent='Support damage includes weapon support. A dash means the capture lacks enough detail for that figure.';box.append(creditNote);
    if(report.suggestions?.length){
      const h=document.createElement('h3');h.textContent='Loadout tests for the next hunt';box.append(h);
      const list=document.createElement('ul');
      for(const pick of report.suggestions){const li=document.createElement('li');li.textContent=pick.actor+' ('+pick.share+' of party damage) — '+pick.advice;list.append(li)}box.append(list);
    }
  }
  if(report.excluded)return;
  metricTable(box,['Character / weapon','Observed DPS','Expected DPS','Difference','Prior hunts','Proc damage'],report.rows.map(g=>[
    [g.actor,readableItem(g.weapon),g.kit].filter(Boolean).join(' · '),g.ms?f(g.dps):'—',g.expected===null?'—':f(g.expected),g.expected>0?((g.dps/g.expected-1)*100).toFixed(1)+'%':'—',g.n,f(g.proc)]));
  const method=document.createElement('small');method.textContent='Party expectations match encounter conditions across lineups. Loadout expected DPS is total damage divided by total time in earlier captures with the same character, weapon, kit, room, party size, LFG rank and stable maximum mana. One prior hunt is a preliminary estimate. Current mana and supporting recruits may differ.';box.append(method);
}

async function reviewPartyForHunt(report){
  if(!report.rows.some(r=>partySizes.includes(r.size)))return {sizes:[],initialSizes:[],changes:[]};
  const study=await loadPartyRecommendations(report.ended,report.id);
  return {sizes:study.reviewedSizes,initialSizes:study.initialSizes,changes:study.decisions.get(report.id)||[],four:study.fourReview};
}
async function saveHuntReview(id){
  const report=await huntPerformance(id);
  if(report.completed&&report.duration>0&&!report.excluded){
    const cycle=await trackTierCompletion(id,report);
    report.tierReview=cycle?.last?.metric===tierReviewMetric&&cycle.last.batch[0]===id?cycle.last:await reviewForTierHunt(id,report);
    report.partyReview=await reviewPartyForHunt(report);
  }
  if(report.rows.length)await transact('reviews','readwrite',store=>store.put({id,report}));
  if(report.rows.length){const channel=new BroadcastChannel('idletk-hunt-reviews');channel.postMessage(id);channel.close()}
  return report;
}

async function readHuntReview(id,total,duration){
  if(await tierRecord('restore-pending'))await readTierCycle();
  let cached;
  await transact('reviews','readonly',store=>{const q=store.get(id);q.onsuccess=()=>{cached=q.result?.report}});
  if((!cached?.completed||cached.excluded||cached.simCheck?.version===simReviewVersion)&&cached?.schema===12&&cached.total===total&&cached.duration===duration){
    const excluded=await excludedHuntKeys();
    if(cached.excludedCount===excluded.length&&cached.excluded===excluded.includes(id)){
      return withPreviousHunt({...cached,id,tierReview:await reviewForTierHunt(id,cached)});
    }
  }
  const report=await huntPerformance(id);
  report.tierReview=await reviewForTierHunt(id,report);
  if(!report.excluded&&report.completed&&report.duration>0)report.partyReview=await reviewPartyForHunt(report);
  return withPreviousHunt(report);
}

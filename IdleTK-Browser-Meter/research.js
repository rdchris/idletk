const fmt = {format: n => meterNumber(n, 0)};
function displayValue(n){return fmt.format(n)}
function setText(node,text){
  if(node.textContent!==text)node.textContent=text;
}
function setNumber(node,value){
  const exact=Number.isFinite(value)?value.toLocaleString():'—';
  setText(node,Number.isFinite(value)?displayValue(value):'—');
  if(node.title!==exact)node.title=exact;
}
const LIMIT={actors:96,rows:4096,bins:720};
const blank=()=>({rows:new Map(),people:new Map(),trend:new Map(),effectiveTrend:new Map(),activityIds:new Map(),activityKeys:[],activityBins:[],damageData:null,binSeconds:5,elapsed:0});
let combatPanel='partyPanel',trendPoint=null,trendIndex=null;
let live=blank(),since=null,selected='',skillFilter='',sampleSecond=-1;
function startTimer(){if(since===null)since=performance.now();updated=true}
function stopTimer(){if(since!==null){live.elapsed+=performance.now()-since;since=null}updated=true}
function elapsed(){return live.elapsed+(since===null?0:performance.now()-since)}
function trendBin(timeSeconds){
  while(timeSeconds/live.binSeconds>=LIMIT.bins){
    live.binSeconds*=2;
    for(const trend of [live.trend,live.effectiveTrend])for(const [series,bins] of trend){
      const merged=[];
      bins.forEach((v,i)=>{const j=Math.floor(i/2);merged[j]=(merged[j]??0)+v});
      trend.set(series,merged);
    }
    const merged=[];
    live.activityBins.forEach((ids,i)=>{
      const dest=merged[Math.floor(i/2)]??=new Set();
      for(const id of ids)dest.add(id);
    });
    live.activityBins=merged;
  }
  return Math.floor(timeSeconds/live.binSeconds);
}
function rememberActivity(side,actor,skill,bin=trendBin(elapsed()/1000)){
  if(!actor||!skill)return;
  let key=JSON.stringify([side,actor,skill]);
  if(!live.activityIds.has(key)&&live.activityIds.size>=LIMIT.rows){
    skill='Other sources';key=JSON.stringify([side,actor,skill]);
  }
  if(!live.activityIds.has(key)){
    live.activityIds.set(key,live.activityKeys.length);live.activityKeys.push([side,actor,skill]);
  }
  (live.activityBins[bin]??=new Set()).add(live.activityIds.get(key));
  live.damageData=null;updated=true;
}
function remember(hit){
  const credited=hit.side==='Outgoing'&&hit.support?hit.amount:0;
  if(!live.people.has(hit.actor)&&live.people.size>=LIMIT.actors)hit={...hit,actor:'Other combatants',skill:'Other sources',target:'',role:'Unassigned',kit:'',weapon:''};
  let key=JSON.stringify([hit.side,hit.actor,hit.skill,hit.target||'']);
  if(live.rows.size>=LIMIT.rows&&!live.rows.has(key)){
    hit={...hit,skill:'Other sources',target:''};key=JSON.stringify([hit.side,hit.actor,hit.skill,'']);
  }
  let r=live.rows.get(key);
  if(!r){r={side:hit.side,actor:hit.actor,skill:hit.skill,target:hit.target||'',damage:0,hits:0,peak:0};live.rows.set(key,r)}
  r.supportDamage=(r.supportDamage||0)+credited;r.damage+=hit.amount;if(!hit.support){r.hits++;r.peak=Math.max(r.peak,hit.amount)}
  if(hit.side==='Outgoing'){
    addEffective(r,'effectiveDamage',hit.effectiveAmount);
    addEffective(r,'effectiveSupportDamage',hit.support?hit.effectiveAmount:0);
    if(!hit.support){
      r.rawDamage=(r.rawDamage||0)+(hit.rawAmount??hit.amount);
      addEffective(r,'effectiveRawDamage',hit.effectiveRawAmount);
      const peak=(prior,amount)=>prior===null||!Number.isFinite(amount)?null:Math.max(prior||0,amount);
      r.effectivePeak=peak(r.effectivePeak,hit.effectiveAmount);
      r.effectiveHitPeak=peak(r.effectiveHitPeak,hit.effectiveRawAmount);
    }
  }
  const person=live.people.get(hit.actor)||{};if(hit.role && !(hit.role==='Player'&&person.roster))person.role=hit.role;
  if(hit.kit!==undefined)person.kit=hit.kit;if(hit.weapon!==undefined)person.weapon=hit.weapon;live.people.set(hit.actor,person);
  if(!hit.support)r.hitPeak=Math.max(r.hitPeak||0,hit.rawAmount??hit.amount);
  const bin=trendBin(elapsed()/1000);
  const series=JSON.stringify([hit.side,hit.actor]),bins=live.trend.get(series)||[];
  bins[bin]=(bins[bin]||0)+hit.amount;live.trend.set(series,bins);
  if(hit.side==='Outgoing'){
    const effectiveBins=live.effectiveTrend.get(series)||[];
    effectiveBins[bin]=(effectiveBins[bin]??0)+(hit.effectiveAmount??NaN);
    live.effectiveTrend.set(series,effectiveBins);
  }
  rememberActivity(hit.side,hit.actor,hit.skill,bin);
}
function snapshot(includeAnalysis=true){
  const time=elapsed();
  live.damageData??={rows:[...live.rows.values()],trend:Object.fromEntries(live.trend),effectiveTrend:Object.fromEntries(live.effectiveTrend),
    activity:{keys:live.activityKeys,bins:live.activityBins.map(ids=>[...ids])}};
  return {...(live.lastLocation??{cave:currentCaveTitle(),room:context}),kills:huntKills,ambers:huntAmbers,amberTypes:{...huntAmberTypes},lootDrops:[...(live.lootDrops?.values()??[])],rawGold:huntRawGold,gatheredGold:huntGatheredGold,xp:huntXp,charmXp:huntCharmXp,xpBar:live.xpBar,
    analysis:includeAnalysis?journalSummary():undefined,...live.damageData,people:Object.fromEntries(live.people),
    binSeconds:live.binSeconds,elapsed:time,sentryParty:sentryPartyTotals(time),sentryTiming:'physical-map',sentryMs:liveSentryMs(time)};
}
function group(rows,field){
  const map=new Map();
  for(const row of rows){const key=row[field],entry=map.get(key)||{name:key,damage:0,supportDamage:0,hits:0,peak:0};entry.supportDamage=addSupportDamage(entry.supportDamage,supportDamageForRow(row));entry.damage+=row.damage;entry.hits+=row.hits;entry.peak=Math.max(entry.peak,row.peak);map.set(key,entry)}
  return [...map.values()].sort((a,b)=>b.damage-a.damage||a.name.localeCompare(b.name));
}
const damageViewsByRows=new WeakMap(),noDamageRows=[];
function damageView(rows,side,effective=hideOverkill){
  let sides=damageViewsByRows.get(rows);
  if(!sides){sides=new Map();damageViewsByRows.set(rows,sides)}
  const basis=side+(effective?'-effective':'');
  if(sides.has(basis))return sides.get(basis);
  const selectedRows=[],byActor=new Map(),skills=new Map();
  for(const source of rows){
    if(source.side!==side)continue;
    const row=effective&&side==='Outgoing'?projectDamageEntry(source):source;
    selectedRows.push(row);
    if(!byActor.has(row.actor))byActor.set(row.actor,[]);
    byActor.get(row.actor).push(row);
  }
  const party=group(selectedRows,'actor'),total=party.reduce((sum,row)=>sum+row.damage,0);
  const supportDamage=party.reduce((sum,row)=>addSupportDamage(sum,row.supportDamage),0);
  const view={rows:selectedRows,byActor,party,total,supportDamage,skillsFor(actor){
    if(!skills.has(actor))skills.set(actor,group(actor?(byActor.get(actor)||noDamageRows):selectedRows,'skill'));
    return skills.get(actor);
  }};
  sides.set(basis,view);
  return view;
}
function rate(d,ms){return ms>0?d*1000/ms:0}
function duration(ms){const s=Math.floor(ms/1000);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,'0')).slice(s>=3600?0:1).join(':')}
const effectPercent=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1});
function effectShare(ms,sampled){return sampled>0?effectPercent.format(ms/sampled):'—'}
function effectDuration(ms){
  if(ms>0&&ms<1000)return Math.round(ms)+' ms';
  return ms<60000?Math.round(ms/100)/10+'s':duration(ms);
}
function liveEffectName(key){
  if(key==='spectral_leaf')return 'Leaf charges';
  if(key==='wisdom_of_the_ages')return 'Enlightened';
  return Object.hasOwn(weaponData,key)?weaponData[key].label:readableItem(key);
}
function compareLiveEffects(a,b){
  return liveEffectName(a).localeCompare(liveEffectName(b))||a.localeCompare(b);
}
function drawEffectChoices(kind,clock,ends,now,tracked){
  const list=$(kind+'UptimeChoices');
  const active=Object.keys(ends||{}).filter(key=>ends[key]>now);
  const keys=[...new Set([...Object.keys(clock.effects),...active,...tracked.keys()])].sort(compareLiveEffects);
  const signature=JSON.stringify(keys);
  if(list.dataset.effects!==signature){
    const focused=list.contains(document.activeElement)?document.activeElement.dataset.trackKey:undefined;
    list.dataset.effects=signature;
    list.replaceChildren(...keys.map(key=>{
      const label=document.createElement('label'),name=liveEffectName(key);
      label.append(trackingCheckbox(kind,key,name,'uptime'),name);
      return label;
    }));
    if(!keys.length)list.textContent=kind==='buff'?'No party buffs observed yet.':'No enemy debuffs observed yet.';
    restoreTrackingFocus(list,focused,$('widgetSettings').querySelector('.widgetSettingsActions button'));
  }
  keys.forEach((key,index)=>{list.children[index].firstElementChild.checked=tracked.has(key)});
}
function drawEffectGroup(kind,clock,ends,now,spriteRequests,tracked){
  const list=$(kind+'UptimeList'),sampled=clock.observedMs;
  const keys=[...tracked.keys()].sort(compareLiveEffects);
  list.parentElement.hidden=!keys.length;
  const signature=JSON.stringify(keys);
  if(list.dataset.effects!==signature){
    list.dataset.effects=signature;list.replaceChildren();
    for(const key of keys){
      const row=lineupElement(list,'li'),label=lineupElement(row,'span','effectLabel');
      const sprite=lineupElement(label,'img','effectSprite');
      sprite.alt='';sprite.hidden=true;
      const name=lineupElement(label,'span','',liveEffectName(key));
      if(Object.hasOwn(weaponData,key))name.title=rankWeapon(key).label;
      const badge=lineupElement(name,'small','effectActive','Active');
      badge.title='Active at the latest sample';
      lineupElement(row,'small');lineupElement(row,'strong');
    }
  }
  keys.forEach((key,index)=>{
    const [label,time,share]=list.children[index].children,ms=clock.effects[key]||0;
    const [sprite,name]=label.children;
    renderEffectSprite(sprite,kind,key,spriteRequests);
    name.lastElementChild.hidden=!(ends?.[key]>now);
    setText(time,sampled?effectDuration(ms):'—');setText(share,effectShare(ms,sampled));
  });
}
function renderLiveUptime(time,choosing=$('widgetSettings').open&&!$('uptimeEffectOptions').hidden){
  const buffs=trackedReadings('buff'),debuffs=trackedReadings('debuff');
  setDashboardPanelEmpty('uptimePanel',!buffs.size&&!debuffs.size);
  const readings=[];
  for(const [kind,tracked,clock] of [['Buff',buffs,huntBuffUptime],['Debuff',debuffs,huntDebuffUptime]]){
    for(const key of tracked.keys()){
      readings.push(kind+' · '+liveEffectName(key)+' '+effectShare(clock.effects[key]||0,clock.observedMs));
    }
  }
  const tracked=readings.join('  |  ')||'No effects selected';
  setText($('simpleUptime'),tracked);
  setText($('uptimeSummary'),tracked);
  const panel=$('uptimePanel');
  const detailed=$('liveUptime').open&&!panel.hasAttribute('data-simple')&&!panel.hasAttribute('data-panel-minimized');
  if(!choosing&&!detailed)return;
  const frame=previousDebuffFrame;
  const age=frame?time-frame.time:Infinity;
  const fresh=ready&&activeCave&&frame?.room===context&&frame.epoch===roomEpoch&&age>=0&&age<=1500;
  const now=fresh?frame.now+age:Infinity;
  if(choosing){
    drawEffectChoices('buff',huntBuffUptime,frame?.partyBuffEnds,now,buffs);
    drawEffectChoices('debuff',huntDebuffUptime,frame?.ends,now,debuffs);
  }
  if(!detailed)return;
  const spriteRequests=new Set();
  drawEffectGroup('buff',huntBuffUptime,frame?.partyBuffEnds,now,spriteRequests,buffs);
  drawEffectGroup('debuff',huntDebuffUptime,frame?.ends,now,spriteRequests,debuffs);
  requestEffectSprites(spriteRequests);
}
$('liveUptime').ontoggle=()=>{if($('liveUptime').open)renderLiveUptime(elapsed())};
function cells(tr,values){for(const value of values){tr.insertCell().textContent=value}}
function tdButton(tr,label,key,action,portrait){
  const td=tr.insertCell(),b=document.createElement('button');b.className='link';b.type='button';
  const sw=document.createElement('i');sw.className='swatch';tr.style.setProperty('--c',color(key));
  const name=document.createElement('span');name.className='rankName';name.append(sw,document.createTextNode(label));
  if(portrait){
    const im=document.createElement('img');im.className='portrait';im.alt='';
    const identity=document.createElement('span');identity.className='rankIdentity';
    identity.append(im,name);b.append(identity);
  }else b.append(name);
  b.onclick=action;td.append(b);return b;
}
function empty(body,message){const tr=body.insertRow(),c=tr.insertCell();c.colSpan=body.closest('table').tHead.rows[0].cells.length;c.className='empty';c.textContent=message}
const piePointers=new WeakMap(),paintedPies=new WeakMap();
function pie(id,data,total,prefix,onSelect,formulaFor,unit='damage',owner=''){
  const el=$(id);
  const focus=id==='partyPie'?data.find(d=>d.name===selected):data.find(d=>d.name===skillFilter)||data[0];
  let drawing=paintedPies.get(el);
  if(drawing?.data!==data||drawing.total!==total){
    drawing={data,total,at:drawSharePie(el,data,total,prefix)};
    paintedPies.set(el,drawing);
  }
  setText($(id+'Label'),owner?owner+' · Skills and effects':sharePieLabel(focus,total));
  const {at}=drawing;
  function showSlice(point){
    const slice=at(point);
    if(!slice){hideFormula();return}
    const amount=fmt.format(slice.damage)+' '+unit+' · '+(100*slice.damage/total).toFixed(1)+'% of '+(owner?owner+'’s ':prefix==='actor'||!selected?'party ':'character ')+unit;
    const body=formulaFor?amount+'\n'+formulaFor(slice.name):amount;
    showFormula(slice.name,body,point.clientX,point.clientY);
  }
  el.onpointermove=event=>{
    const point={clientX:event.clientX,clientY:event.clientY};
    piePointers.set(el,point);showSlice(point);
  };
  el.onpointerleave=el.onpointercancel=()=>{piePointers.delete(el);hideFormula()};
  // A live update can move a slice boundary underneath a stationary pointer.
  const point=piePointers.get(el);
  if(point&&!$('formulaTip').hidden)showSlice(point);
  el.onclick=e=>{const d=at(e);if(d)onSelect(d.name)};
}
function setCombatScope(name){
  selected=name;skillFilter='';trendPoint=null;trendIndex=null;
  hideFormula();
}
function showCombatStart(){
  const panel=$('combatBreakdown'),rect=panel.getBoundingClientRect();
  const inset=parseFloat(getComputedStyle(panel).scrollMarginTop)||0;
  if(rect.top<inset-1||rect.top+$('combatTabs').offsetHeight>innerHeight)panel.scrollIntoView({block:'start'});
}
function selectCombatPanel(panel){
  preferredCombatPanel=panel;
  localStorage.setItem('ledger-combat-tab',panel);
  combatPanel=panel;
  if(panel==='partyPanel')setCombatScope('');
  hideFormula();
  if($('combatPanel').hasAttribute('data-simple'))setPanelView(['combatPanel'],'detailed');
  else draw(true);
  showCombatStart();
}
function chooseActor(name){
  setCombatScope(name);
  selectCombatPanel('skillPanel');
  $('tab-skillPanel').focus({preventScroll:true});
}
const combatTabs=$('combatTabs');
const savedCombatPanel=localStorage.getItem('ledger-combat-tab');
let preferredCombatPanel=savedCombatPanel && [...combatTabs.children].some(tab=>tab.getAttribute('aria-controls')===savedCombatPanel)
  ? savedCombatPanel : 'partyPanel';
combatTabs.onclick=event=>{
  const tab=event.target.closest('[role=tab]');
  if(tab)selectCombatPanel(tab.getAttribute('aria-controls'));
};
combatTabs.onkeydown=event=>{
  const tabs=[...combatTabs.children].filter(tab=>!tab.hidden&&!tab.disabled);
  const index=tabs.indexOf(event.target);
  if(index<0)return;
  const last=tabs.length-1;
  const next={ArrowLeft:index?index-1:last,ArrowRight:index===last?0:index+1,Home:0,End:last};
  if(!Object.hasOwn(next,event.key))return;
  event.preventDefault();
  const tab=tabs[next[event.key]];tab.focus();tab.click();
};
bindChoiceButtons($('combatScope'),name=>{setCombatScope(name);draw(true);showCombatStart()});
bindChoiceButtons($('sourceKind'),()=>draw(true));
document.addEventListener('toggle',({target})=>{
  if(target.open&&target.matches('#memberBreakdowns > details,#combatBuffs'))draw(true);
},true);
function syncCombatPanels(party){
  if(!party.length)combatPanel='partyPanel';
  else if(combatPanel==='partyPanel')combatPanel=preferredCombatPanel;
  if(combatPanel==='partyPanel'&&selected)setCombatScope('');
  for(const tab of combatTabs.children){
    const id=tab.getAttribute('aria-controls'),active=id===combatPanel;
    tab.disabled=!party.length&&id!=='partyPanel';
    tab.setAttribute('aria-selected',String(active));
    tab.tabIndex=active?0:-1;
    $(id).hidden=!active;
  }
  const roster=combatPanel==='partyPanel';
  $('scopeControl').hidden=roster;
  if(roster)return;
  const picker=$('combatScope'),names=party.map(p=>p.name).sort((a,b)=>a.localeCompare(b));
  const key=JSON.stringify(names);
  if(picker.dataset.members!==key){
    picker.dataset.members=key;
    const focused=picker.contains(document.activeElement)?document.activeElement.value:undefined;
    const choices=[choiceButton('','Entire party'),...names.map(name=>choiceButton(name,name))];
    picker.replaceChildren(...choices);
    if(focused!==undefined)(choices.find(button=>button.value===focused)||choices[0]).focus({preventScroll:true});
  }
  if(pressedChoice(picker)!==selected)pressChoice(picker,selected);
}
function chooseSkill(name){skillFilter=skillFilter===name?'':name;updated=true;draw(true)}
// Keep controls and portraits mounted while values change during capture.
function rankTable(body,entries,{prefix,total,ms,meta,selectedName,action,side,colors}){
  const party=prefix==='actor';
  const old=new Map([...body.rows].map(tr=>[tr.dataset.key,tr]));
  let cursor=body.firstElementChild;
  const personal=x=>Number.isFinite(x.supportDamage)?x.damage-x.supportDamage:null;
  const support=x=>x.supportDamage,damage=x=>x.damage;
  const fields=party?[x=>x.name,damage,personal,support,damage]
    :[x=>x.name,damage,damage,damage,x=>x.hits];
  const ranked=sortedBy(body.id,[...entries],fields,(a,b)=>b.damage-a.damage||a.name.localeCompare(b.name));
  for(const item of ranked){
    const name=item.name,person=party?(meta[name]||{}):meta;
    const portrait=party&&((person.pose==='front-idle'&&person.portrait)||rosterClassIcon(name,person));
    let tr=old.get(name);
    if(!tr){
      tr=document.createElement('tr');tr.dataset.key=name;
      const button=tdButton(tr,name,prefix+name,()=>action(name),portrait);
      if(party){
        button.setAttribute('aria-controls','skillPanel');
        button.setAttribute('aria-label',name+' combat details');
        tr.onclick=event=>{
          if(!event.target.closest('button')&&!window.getSelection()?.toString())button.click();
        };
      }
      if(party){
        for(let i=0;i<3;i++)tr.insertCell();
      }else{tr.insertCell();tr.insertCell()}
      const shareCell=tr.insertCell(),label=document.createElement('span');
      const track=document.createElement('span');track.className='shareTrack';track.setAttribute('aria-hidden','true');
      shareCell.className='shareCell';shareCell.append(label,track);
      if(!party)tr.insertCell();
    }
    old.delete(name);
    if(cursor!==tr){
      if(tr.parentNode===body&&body.moveBefore)body.moveBefore(tr,cursor);
      else body.insertBefore(tr,cursor);
    }
    cursor=tr.nextElementSibling;
    const button=tr.cells[0].firstChild;
    if(party){
      tr.style.setProperty('--c',colors.get(name)??color('actor'+name));
      const im=button.querySelector('img.portrait');
      updatePortraitBag(im.parentElement,name,recordedBagItems(person,true));
      showPortrait(im,portrait);
      im.title=portrait.startsWith('data:')?'Character’s in-game sprite':'Illustrated class icon';
    }else{
      const description=formula(name,person,'skill',side);
      if(button.getAttribute('aria-description')!==description)bindFormula(button,name,description);
    }
    tr.classList.toggle('selected',name===selectedName);
    if(!party)button.setAttribute('aria-pressed',String(name===selectedName));
    const percent=Number.isFinite(total)&&Number.isFinite(item.damage)?(total>0?100*item.damage/total:0):null;
    if(party){
      const totals=pressedChoice($('rosterUnit'))==='damage',offset=totals?3:0;
      damageMetrics(item.damage,item.supportDamage,ms).slice(offset,offset+3).forEach((value,i)=>setNumber(tr.cells[i+1],value));
    }else{
      setNumber(tr.cells[1],rate(item.damage,ms));setNumber(tr.cells[2],item.damage);setNumber(tr.cells[4],item.hits);
    }
    const share=tr.cells[party?4:3];
    setText(share.firstChild,percent===null?'—':percent.toFixed(1)+'%');
    share.lastChild.style.setProperty('--share',(percent??0).toFixed(2)+'%');
  }
  for(const tr of old.values())tr.remove();
}

function drawMemberDamage(view,member,ms){
  $('memberDamage').hidden=$('memberBreakdowns').hidden=!member;
  if(!member)return;
  const {name,damage,supportDamage}=member;
  const totals=$('memberTotals');
  if(!totals.children.length){
    for(const label of ['Total','Personal','Support']){
      const term=document.createElement('dt'),value=document.createElement('dd');
      term.textContent=label;
      const rate=document.createElement('strong'),amount=document.createElement('small');
      rate.append(document.createElement('span'),' DPS');
      amount.append(document.createElement('span'),' damage');
      value.append(rate,amount);
      const pair=document.createElement('div');pair.append(term,value);totals.append(pair);
    }
  }
  const metrics=damageMetrics(damage,supportDamage,ms);
  Array.from(totals.children).forEach((pair,i)=>{
    const [rate,amount]=pair.lastElementChild.children;
    setNumber(rate.firstElementChild,metrics[i]);
    setNumber(amount.firstElementChild,metrics[3+i]);
  });
  const rows=view.byActor.get(name)||noDamageRows;
  const {damage:ownHitDamage,hits,average,peak}=memberHitReading(rows);
  const stats=[['Party damage share',damageShare(damage,view.total)],
    ['Party support share',damageShare(supportDamage,view.supportDamage)],
    ['Damage on own hits',ownHitDamage],['Recorded hits',hits],['Average hit',average],['Largest hit',peak]];
  const facts=$('memberMetrics');
  if(!facts.children.length){
    for(const [label] of stats){
      const pair=document.createElement('div'),term=document.createElement('dt');
      term.textContent=label;pair.append(term,document.createElement('dd'));facts.append(pair);
    }
  }
  stats.forEach(([,value],i)=>{
    const node=facts.children[i].lastElementChild;
    if(typeof value==='string')setText(node,value);
    else setNumber(node,value);
  });
  renderMemberBreakdowns(rows,damage,supportDamage);
}

const compactTopSkills=new WeakMap();
function drawCombatSummary(view,party,ms,people){
  setNumber($('compactDps'),ms>0?rate(view.total,ms):null);
  const share=value=>view.total>0&&Number.isFinite(value)?effectPercent.format(value/view.total):'—';
  setText($('compactSupport'),share(view.supportDamage));
  if(!compactTopSkills.has(view)){
    const skills=summarizeSources(view.rows,'skill');
    const top=skills.reduce((best,skill)=>!best||skill.damage>best.damage?skill:best,null);
    compactTopSkills.set(view,top?top.name+' · '+share(top.damage):'—');
  }
  setText($('compactSkill'),compactTopSkills.get(view));
  const {colors}=partyShareReading(view,'total');
  const list=$('compactShares');
  for(const [i,member] of party.entries()){
    let row=list.children[i];
    if(!row){
      row=document.createElement('li');
      const track=document.createElement('i');
      track.setAttribute('aria-hidden','true');
      const identity=document.createElement('button'), image=document.createElement('img');
      identity.className='compactIdentity';
      identity.type='button';
      identity.setAttribute('aria-controls','skillPanel');
      identity.onclick=()=>chooseActor(identity.dataset.actor);
      image.alt='';
      identity.append(image,document.createElement('span'));
      row.append(identity,track,document.createElement('b'));
      list.append(row);
    }
    const [image,name]=row.firstChild.children, person=people[member.name]||{};
    row.firstChild.dataset.actor=member.name;
    const source=(person.pose==='front-idle'&&person.portrait)||rosterClassIcon(member.name,person);
    if(image.getAttribute('src')!==source)image.src=source;
    setText(name,member.name);
    setText(row.lastChild,share(member.damage));
    row.style.setProperty('--fill',(view.total?100*member.damage/view.total:0)+'%');
    row.style.setProperty('--bar',colors.get(member.name)??color('actor'+member.name));
  }
  while(list.children.length>party.length)list.lastElementChild.remove();
}
function drawRoster(hunt,side,view,party){
  const body=$('party'),total=view.total;
  const {colors}=partyShareReading(view,'total');
  rankTable(body,party,{prefix:'actor',total,ms:hunt.elapsed,meta:hunt.people,action:chooseActor,side,colors});
  if(!party.length)empty(body,'Party members appear here when a hunt is captured.');
  $('shareOverview').hidden=!total;
  if(total)drawPartyShare(view,hunt.people);
}

function drawSkills(hunt,side,view,member,scopeDamage,skills){
  const focused=document.activeElement,focusRegion=focused?.closest?.('#skills,#loadout')?.id,focusLabel=focused?.textContent;
  const meta=hunt.people[selected]||{},load=$('loadout');
  const hero=$('selectedHero');hero.hidden=!selected;
  if(selected){
    const role=String(meta.role||'').toLowerCase(),im=$('selectedPortrait');
    const src=(meta.pose==='front-idle'&&meta.portrait)||(['warrior','rogue','mage','poet'].includes(role)?role:'ally')+'.png';
    showPortrait(im,src,'center',64);
    updatePortraitBag($('selectedRole'),selected,recordedBagItems(meta,true));
    setText($('selectedName'),selected);setText($('selectedRole'),meta.role||'');
    const procLine=$('selectedProc'),observed=!!meta.weaponCheck||typeof meta.activeProc==='string';
    procLine.hidden=!observed;
    if(meta.weaponCheck){
      const stats=huntAnalysis.get(selected);
      let slot='';
      if(meta.activeProc&&meta.activeProc!==meta.weaponCheck.key)slot=' · Active proc · '+(weaponData[meta.activeProc]?.label||readableItem(meta.activeProc));
      else if(meta.activeProc===''&&meta.role!=='Player'&&meta.weaponCheck.key&&!meta.weaponCheck.passive)slot=' · Proc slot empty';
      setText(procLine,weaponCheckText(meta.weaponCheck,stats)+slot);
    }else if(observed)setText(procLine,(meta.equipped?readableItem(meta.equipped)+' · ':'')+
      (meta.activeProc?'Active proc · '+(weaponData[meta.activeProc]?.label||readableItem(meta.activeProc)):'No active weapon proc'));
  }
  load.hidden=!(meta.weapon||meta.kit);
  const names=(meta.kit||'').split(' / ').filter(Boolean);
  const chips=[...(meta.weapon?[[meta.weapon,'weapon']]:[]),...names.map(name=>[name,'skill'])];
  const loadKey=JSON.stringify([selected,chips.map(([name,type])=>[name,formula(name,meta,type,side)])]);
  if(load.dataset.key!==loadKey){
    load.dataset.key=loadKey;load.replaceChildren();
  
    for(const [name,type] of chips){
      const chip=document.createElement('button');
      chip.type='button';chip.className='formula-label';chip.textContent=name;
      bindFormula(chip,name,formula(name,meta,type,side));load.append(chip);
    }
  }
  drawMemberDamage(view,member,hunt.elapsed);
  const sb=$('skills');
  rankTable(sb,skills,{prefix:'skill',total:scopeDamage,ms:hunt.elapsed,meta,selectedName:skillFilter,action:chooseSkill,side});
  if(!skills.length)empty(sb,selected?'No credited damage for this character yet.':'No credited damage for the party yet.');
  setText($('skillChartTitle'),(selected||'Party')+' skill share');
  $('skillChart').hidden=!scopeDamage;
  if(!$('skillChart').hidden)pie('skillPie',skills,scopeDamage,'skill',chooseSkill,name=>formula(name,meta,'skill',side));
  if(focusRegion&&focusLabel&&document.activeElement!==focused){const next=[...$(focusRegion).querySelectorAll('button')].find(b=>b.textContent===focusLabel);next?.focus({preventScroll:true})}
}

const drawSources=mountDamageViews($('damageViews'),()=>draw(true),displayValue,{activeKind:()=>pressedChoice($('sourceKind'))});
function meterBarEstimates(xpBar,perHour){
  const estimate=amount=>perHour>0&&Number.isFinite(amount)?Math.ceil(amount*3600/perHour)*1000:null;
  return {xpRemaining:xpBar?.remaining===0?0:estimate(xpBar?.remaining),xpFullTime:estimate(xpBar?.size)};
}
function renderMeterMetrics(field,{totalDamage,sentryDps,xp,charmXp,xpBar,ms,sentryMs}){
  const perHour=killXpPerHour(xp,ms);
  const readings={totalDps:ms>0?rate(totalDamage,ms):null,dps:sentryDps,xpPerHour:perHour,
    xpPerHourWithoutCharms:killXpPerHour(charmFreeXp({xp,charmXp}),ms),...meterBarEstimates(xpBar,perHour),
    elapsed:ms,sentryShare:sentryPercent(sentryMs,ms)};
  for(const key of ['totalDps','dps','xpPerHour','xpPerHourWithoutCharms'])setNumber(field(key),readings[key]);
  setText(field('xpRemaining'),readings.xpRemaining===0?'Full':Number.isFinite(readings.xpRemaining)?duration(readings.xpRemaining):'—');
  setText(field('xpFullTime'),Number.isFinite(readings.xpFullTime)?duration(readings.xpFullTime):'—');
  setText(field('elapsed'),Number.isFinite(ms)?duration(ms):'—');
  const share=readings.sentryShare;
  setText(field('sentryShare'),formatSentryPercent(share));
  const sentryDuration=field('sentryDuration');
  if(sentryDuration)setText(sentryDuration,share===null?'—':duration(sentryMs));
  field('sentryShare').title=share===null?'Room timing unavailable':duration(sentryMs)+' in Sentry Rooms / '+duration(ms)+' captured';
  return readings;
}
function liveDamageReadings(hunt,effective){
  const {total}=damageView(hunt.rows,'Outgoing',effective);
  const sentry=effective?sentryPartyTotals(hunt.elapsed,true):hunt.sentryParty;
  return {
    totalDamage:total,
    totalDps:hunt.elapsed>0?rate(total,hunt.elapsed):null,
    dps:sentry?.ms>0?rate(sentry.damage,sentry.ms):null
  };
}
function draw(force=false){
  if(document.hidden||$('liveView').hidden)return;
  const waiting=ready&&!activeCave;
  const time=waiting?performance.now():elapsed();
  const sec=Math.floor(time/1000);
  if(!force&&!updated&&sec===sampleSecond)return;
  updated=false;sampleSecond=sec;
  if(typeof drawPalace==='function')drawPalace();
  const hasHunt=Boolean(live.elapsed||live.rows.size||live.people.size);
  const idle=ready?!activeCave&&!live.rows.size:!hasHunt;
  $('meterIdle').hidden=!idle;
  $('huntDashboard').hidden=idle;
  $('uptimePanel').hidden=idle&&dashboardPanelPreferences.get('uptimePanel')!==false;
  $('combatPanel').hidden=idle;
  $('lootPanel').hidden=idle;
  const supplies=waiting?(live.idleSupplies?.generation===generation?live.idleSupplies:{}):live;
  renderExpCharms(supplies.charmMeter,time,supplies.manaFoods,supplies.mealSupply,supplies.vitaFoods,
    waiting?null:live.vitaFoodUsed,tracksVitaFood);
  renderLiveUptime(time);
  if(idle){
    setText($('meterIdleTitle'),ready?'Waiting for your next hunt':'Ready for your next hunt');
    setText($('meterIdleMessage'),ready?'Enter a cave in IdleTK to start tracking this hunt.':'Connect to IdleTK to track party damage, XP and loot.');
    renderIdleParty();
    return;
  }
  const hunt=snapshot(false),side='Outgoing';
  const partyEffective=widgetExcludesOverkill('huntResults');
  const {totalDamage,dps}=liveDamageReadings(hunt,partyEffective);
  const readings=renderMeterMetrics($,{totalDamage,sentryDps:dps,xp:hunt.xp,charmXp:hunt.charmXp,xpBar:hunt.xpBar,
    ms:hunt.elapsed,sentryMs:snapshotSentryMs(hunt)});
  renderOverviewRecords(readings,hunt.xpBar,partyEffective,exactRoomCave(hunt.room,hunt.cave));
  renderHuntLoot($('liveLoot'),hunt);
  const combatEffective=widgetExcludesOverkill('combatPanel');
  const view=damageView(hunt.rows,side,combatEffective),{total}=view;
  $('combatHpNote').hidden=!(combatEffective&&side==='Outgoing'&&!Number.isFinite(total));
  const absent=Object.entries(hunt.people).filter(([name,meta])=>meta.roster&&!view.byActor.has(name));
  const party=absent.length?[...view.party,...absent.map(([name])=>({name,damage:0,supportDamage:0,hits:0,peak:0}))]:view.party;
  if(selected&&!party.some(p=>p.name===selected)){selected='';skillFilter=''}
  if($('combatPanel').hasAttribute('data-simple')){
    drawCombatSummary(view,party,hunt.elapsed,hunt.people);
    return;
  }
  syncCombatPanels(party);
  if(combatPanel==='partyPanel'){
    drawRoster(hunt,side,view,party);
    return;
  }
  const actor=selected&&party.find(row=>row.name===selected);
  const scopeDamage=actor?actor.damage:total;
  if(combatPanel==='skillPanel'){
    drawSkills(hunt,side,view,actor,scopeDamage,view.skillsFor(selected));
    return;
  }
  if(combatPanel==='graph'){
    drawTrend(combatEffective?{...hunt,trend:hunt.effectiveTrend}:hunt,selected,side);
    return;
  }
  const memberStats=selected&&huntAnalysis.get(selected);
  const analysis=selected?(memberStats?[[selected,memberStats]]:[]):huntAnalysis;
  const scopeAnalysis=combatEffective?Array.from(analysis,([name,stats])=>[name,effectiveStats(stats)]):analysis;
  if(combatPanel==='legendPanel'){
    drawLegendary(scopeAnalysis,hunt.elapsed,combatEffective);
    if(typeof drawLiveVortex==='function')drawLiveVortex(selected?null:live.vortex,hunt.elapsed,total,combatEffective);
    return;
  }
  if(combatPanel==='sourcesPanel'){
    const rows=selected?(view.byActor.get(selected)||noDamageRows):view.rows;
    drawSources(rows,hunt.elapsed,scopeDamage,scopeAnalysis,`${revision}:${combatEffective}`,selected);
    return;
  }
  $('detail').hidden=!!actor;
  if(!actor)setText($('hitStats'),partyHitStatistics(view));
  const focused=document.activeElement,header=focused?.closest('#advancedStats th');
  const sortKey=header?.closest('table').dataset.sortKey;
  const actors=Array.from(scopeAnalysis,([name,stats])=>[name,freezeStats(stats,hunt.elapsed)]);
  const stats=selected?actors[0]?.[1]:partyAnalysis(actors);
  renderAnalysis($('advancedStats'),stats,selected||'Party',hunt.elapsed,actors);
  const buffs=$('combatBuffs'),buffStats=$('combatBuffStats');
  buffs.hidden=!actors.some(([,entry])=>Object.keys(entry.buffCasts||{}).length);
  if(!buffs.hidden&&buffs.open){
    const key=JSON.stringify([selected,revision,combatEffective,Math.floor(hunt.elapsed/1000)]);
    if(buffStats.dataset.reading!==key && !buffStats.contains(focused)){
      buffStats.dataset.reading=key;
      renderBuffs(buffStats,actors,hunt.elapsed);
    }
  }
  if(sortKey&&!focused.isConnected){
    const table=[...$('advancedStats').querySelectorAll('table')].find(t=>t.dataset.sortKey===sortKey);
    table?.tHead.rows[0].cells[header.cellIndex]?.querySelector('button')?.focus({preventScroll:true});
  }
}
function resetLiveHunt(){
  live=blank();since=ready?performance.now():null;state={};huntAnalysis.clear();
  selected='';skillFilter='';trendIndex=null;trendPoint=null;
  $('artStatus').textContent='';updated=true;
}
function syncLiveRoster(roster){
  if(activeCave===''){
    observePartyArt(roster);
    return;
  }
  const names=new Set(roster.map(p=>p.name));
  let needsArt=false;
  for(const [name,p] of live.people)if(p.roster&&!names.has(name))p.roster=false;
  for(const p of roster){
    if(!p.name||(!live.people.has(p.name)&&live.people.size>=LIMIT.actors))continue;
    const prev=live.people.get(p.name)||{};
    const missingModel=!prev.portrait||(p.item&&prev.portraitItem!==p.item);
    if(!prev.roster||p.item&&p.item!==prev.equipped||missingModel&&performance.now()>=artRetryAfter)needsArt=true;
    live.people.set(p.name,{...prev,name:p.name,bagReading:p.bagReading,role:prev.role||p.role,kit:p.kit??prev.kit,weapon:p.effect??prev.weapon,equipped:p.weaponCheck===null?'':p.item||prev.equipped,
      weaponCheck:p.weaponCheck===undefined?prev.weaponCheck:p.weaponCheck,activeProc:p.activeProc??prev.activeProc,roster:true});
  }
  updated=true;observePartyArt(roster,needsArt);
}
function partyHitStatistics(view){
  const {rows,total}=view;
  const count=rows.reduce((n,r)=>n+r.hits,0);
  if(!count)return total?'Only support credit was recorded.':'No party hits recorded.';
  const legacyPeak=rows.some(r=>r.hits&&!Number.isFinite(r.hitPeak))&&rows.some(r=>r.supportDamage>0||!r.hits&&r.damage>0);
  const peak=rows.reduce((n,r)=>Math.max(n,legacyPeak?r.peak:r.hitPeak??r.peak),0);
  const targets=group(rows.map(r=>({...r,target:r.target||'Unreported target'})),'target');
  return fmt.format(count)+(count===1?' hit':' hits')+' · Average hit '+(Number.isFinite(total)?fmt.format(total/count):'—')+' · '+(legacyPeak?'Largest recorded personal credit ':'Largest hit ')+(Number.isFinite(peak)?fmt.format(peak):'—')+
    (total?' · '+targets.map(t=>t.name+' '+(100*t.damage/total).toFixed(1)+'%').join(' / '):'');
}
function trendSeries(hunt,actor,side){
  const base=hunt.binSeconds||5,ms=hunt.elapsed;
  let factor=1;
  while(ms/1000/(base*factor)>=LIMIT.bins)factor*=2;
  const width=base*factor,bins=[];
  for(const [key,amounts] of Object.entries(hunt.trend||{})){
    const [dir,name]=JSON.parse(key);
    if(dir!==side||actor&&actor!==name)continue;
    amounts.forEach((amount,i)=>{
      const j=Math.floor(i/factor);bins[j]=(bins[j]??0)+(amount??0);
    });
  }
  const size=Math.max(1,bins.length,Math.ceil((hunt.activity?.bins.length||0)/factor),Math.ceil(ms/1000/width));
  const dps=Array.from({length:size},(_,i)=>rate(bins[i]??0,Math.min(width*1000,ms-i*width*1000)));
  return {width,factor,dps};
}
function intervalActivity(activity,actor,side,index,factor){
  if(!activity)return 'Skill timing was not recorded in this snapshot.';
  const names=new Map();
  for(let i=index*factor;i<(index+1)*factor&&i<activity.bins.length;i++){
    for(const id of activity.bins[i]||[]){
      const [dir,name,skill]=activity.keys[id];
      if(dir!==side||actor&&name!==actor)continue;
      if(!names.has(name))names.set(name,new Set());
      names.get(name).add(skill);
    }
  }
  if(!names.size)return 'No skills or effects recorded in this interval.';
  return [...names].sort(([a],[b])=>a.localeCompare(b)).map(([name,skills])=>
    (actor?'':name+' · ')+[...skills].sort().join(', ')).join('\n');
}
function drawTrend(hunt,actor,side){
  const {width,factor,dps}=trendSeries(hunt,actor,side),n=dps.length,peak=Math.max(...dps);
  const c=$('trend'),g=c.getContext('2d'),w=c.width,h=c.height,reading=$('trendReading');
  const clamp=i=>Math.max(0,Math.min(n-1,i));
  function paint(){
    g.clearRect(0,0,w,h);g.strokeStyle='#b9a686';g.lineWidth=1;
    for(let i=1;i<=3;i++){g.beginPath();g.moveTo(0,h*i/3-2);g.lineTo(w,h*i/3-2);g.stroke()}
    if(trendPoint!==null)trendIndex=clamp(Math.floor(trendPoint*n));
    if(trendIndex!==null){
      trendIndex=clamp(trendIndex);
      g.fillStyle='#caa97166';g.fillRect(trendIndex*w/n,0,Math.max(1,w/n),h);
    }
    g.fillStyle=actor?color('actor'+actor):'#745321';
    dps.forEach((v,i)=>{const level=peak?v/peak*(h-10):0;g.fillRect(i*w/n,h-level,Math.max(1,w/n-1),level)});
    reading.hidden=trendIndex===null;
    if(reading.hidden)return;
    const start=trendIndex*width*1000,end=Math.min(hunt.elapsed,start+width*1000);
    setText(reading,duration(start)+'–'+duration(end)+' · '+(Number.isFinite(dps[trendIndex])?fmt.format(dps[trendIndex]):'—')+' DPS\n'+intervalActivity(hunt.activity,actor,side,trendIndex,factor));
  }
  c.onpointermove=c.onpointerdown=e=>{
    const r=c.getBoundingClientRect();trendPoint=(e.clientX-r.left)/r.width;
    if(clamp(Math.floor(trendPoint*n))!==trendIndex)paint();
  };
  function clear(){trendPoint=null;trendIndex=null;paint()}
  c.onpointerleave=e=>{if(e.pointerType==='mouse'&&document.activeElement!==c)clear()};
  // Keep the inspected interval in place when focus moves to another control.
  c.onblur=()=>{trendPoint=null};
  c.onfocus=()=>{if(trendIndex===null){trendIndex=0;paint()}};
  c.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home','End','Escape'].includes(e.key))return;
    e.preventDefault();trendPoint=null;
    if(e.key==='Escape'){clear();return}
    trendIndex=clamp(e.key==='Home'?0:e.key==='End'?n-1:(trendIndex??0)+(e.key==='ArrowLeft'?-1:1));paint();
  };
  setText($('trendCaption'),duration(0)+'–'+duration(hunt.elapsed)+' · '+width+'s intervals · Peak '+(Number.isFinite(peak)?fmt.format(peak):'—')+' DPS');
  paint();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)draw(true)});
for(const key of ['party','skills']){
  sortableTable($(key).closest('table'),{key,initial:{col:key==='party'?1:2,desc:true},descending:[1,2,3,4],refresh:()=>draw(true)});
}
setInterval(draw,1000);

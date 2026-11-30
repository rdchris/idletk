const fmt=new Intl.NumberFormat(undefined,{maximumFractionDigits:0});
const shortNumber=new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:1});
const numberStyle=$('numberStyle'),chartSwitch=$('charts');
numberStyle.value=localStorage.getItem('ledger-numbers')==='exact'?'exact':'compact';
chartSwitch.setAttribute('aria-pressed',String(localStorage.getItem('ledger-charts-above')!=='false'));

function displayValue(n){
  return numberStyle.value==='compact'&&Math.abs(n)>=10000?shortNumber.format(n):fmt.format(n);
}
function setText(node,text){
  if(node.textContent!==text)node.textContent=text;
}
function setNumber(node,value){
  const exact=Number.isFinite(value)?fmt.format(value):'—';
  setText(node,Number.isFinite(value)?displayValue(value):'—');
  if(node.title!==exact)node.title=exact;
}
const LIMIT={actors:96,rows:4096,bins:720,hunts:12,saveBytes:3500000};
const blank=()=>({rows:new Map(),people:new Map(),trend:new Map(),damageData:null,binSeconds:5,elapsed:0});
let live=blank(),since=null,selected='',skillFilter='',sampleSecond=-1;
const storeKey='idletk-ledger-hunts-v1';
let saved=[];
function readSnapshots(){
  const items=JSON.parse(localStorage.getItem(storeKey)||'[]');
  return items.map(({recent,...summary})=>{
    for(const [name,person] of Object.entries(summary.people||{})){
      if(name.toLowerCase()!=='sonia'||person.bagReading!==undefined)continue;
      const items=recordedBagItems({name,stats:summary.analysis?.[name]});
      if(items)summary.people[name]={...person,name,bagReading:JSON.stringify(items)};
    }
    return {...summary,palace:isPalaceRun(summary)||isPalaceRun({roomName:summary.name})};
  });
}
try{saved=readSnapshots()}catch{status('Saved hunt history could not be read.')}
function refreshSnapshots(items){
  saved=items;updateMenus();updated=true;draw(true);
}
window.addEventListener('storage',event=>{
  if(event.key!==storeKey&&event.key!==null)return;
  try{refreshSnapshots(readSnapshots())}catch{status('Saved hunt history could not be read.')}
});
function editSnapshots(change){
  return navigator.locks.request(storeKey,()=>{
    const next=change(readSnapshots());
    localStorage.setItem(storeKey,JSON.stringify(next));refreshSnapshots(next);
  });
}
function startTimer(){if(since===null)since=performance.now();updated=true}
function stopTimer(){if(since!==null){live.elapsed+=performance.now()-since;since=null}updated=true}
function elapsed(){return live.elapsed+(since===null?0:performance.now()-since)}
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
  const person=live.people.get(hit.actor)||{};if(hit.role && !(hit.role==='Player'&&person.roster))person.role=hit.role;
  if(hit.kit!==undefined)person.kit=hit.kit;if(hit.weapon!==undefined)person.weapon=hit.weapon;live.people.set(hit.actor,person);
  const timeSeconds=elapsed()/1000;
  while(timeSeconds/live.binSeconds>=LIMIT.bins){
    live.binSeconds*=2;
    for(const [series,bins] of live.trend){const merged=[];bins.forEach((v,i)=>{const j=Math.floor(i/2);merged[j]=(merged[j]||0)+v});live.trend.set(series,merged)}
  }
  const series=JSON.stringify([hit.side,hit.actor]),bins=live.trend.get(series)||[];
  const bin=Math.floor(timeSeconds/live.binSeconds);bins[bin]=(bins[bin]||0)+hit.amount;live.trend.set(series,bins);
  live.damageData=null;
  updated=true;
}
function snapshot(includeAnalysis=true){
  const time=elapsed();
  live.damageData??={rows:[...live.rows.values()],trend:Object.fromEntries(live.trend)};
  return {...(live.lastLocation??{cave:currentCaveTitle(),room:context}),kills:huntKills,xp:huntXp,xpBar:live.xpBar,
    analysis:includeAnalysis?journalSummary():undefined,...live.damageData,people:Object.fromEntries(live.people),
    binSeconds:live.binSeconds,elapsed:time,sentryParty:sentryPartyTotals(time),sentryTiming:'physical-map',sentryMs:liveSentryMs(time)};
}
function group(rows,field){
  const map=new Map();
  for(const row of rows){const key=row[field],entry=map.get(key)||{name:key,damage:0,supportDamage:0,hits:0,peak:0};entry.supportDamage=addSupportDamage(entry.supportDamage,supportDamageForRow(row));entry.damage+=row.damage;entry.hits+=row.hits;entry.peak=Math.max(entry.peak,row.peak);map.set(key,entry)}
  return [...map.values()].sort((a,b)=>b.damage-a.damage||a.name.localeCompare(b.name));
}
const damageViewsByRows=new WeakMap(),noDamageRows=[];
function damageView(rows,side){
  let sides=damageViewsByRows.get(rows);
  if(!sides){sides=new Map();damageViewsByRows.set(rows,sides)}
  if(sides.has(side))return sides.get(side);
  const selectedRows=[],byActor=new Map(),skills=new Map();
  for(const row of rows){
    if(row.side!==side)continue;
    selectedRows.push(row);
    if(!byActor.has(row.actor))byActor.set(row.actor,[]);
    byActor.get(row.actor).push(row);
  }
  const party=group(selectedRows,'actor'),total=party.reduce((sum,row)=>sum+row.damage,0);
  const view={rows:selectedRows,byActor,party,total,skillsFor(actor){
    if(!skills.has(actor))skills.set(actor,group(byActor.get(actor)||noDamageRows,'skill'));
    return skills.get(actor);
  }};
  sides.set(side,view);
  return view;
}
function current(){return saved.find(s=>s.id===$('hunt').value)||snapshot(false)}
function updateMenus(){
  for(const id of ['hunt','compare']){const el=$(id),old=el.value;
    el.replaceChildren(new Option(id==='hunt'?'Current hunt':'None',''),...saved.filter(s=>id==='hunt'||!isPalaceRun(s)).map(s=>new Option(s.name,s.id)));
    el.value=[...el.options].some(o=>o.value===old)?old:''}
}
function rate(d,ms){return ms>0?d*1000/ms:0}
function duration(ms){const s=Math.floor(ms/1000);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,'0')).slice(s>=3600?0:1).join(':')}
function cells(tr,values){for(const value of values){tr.insertCell().textContent=value}}
function tdButton(tr,label,key,action,portrait){
  const td=tr.insertCell(),b=document.createElement('button');b.className='link';b.type='button';
  if(portrait){const im=document.createElement('img');im.className='portrait';showPortrait(im,portrait);im.alt='';im.title=portrait.startsWith('data:')?'Character’s in-game sprite':'Illustrated class icon';b.append(im)}
  const sw=document.createElement('i');sw.className='swatch';sw.style.setProperty('--c',color(key));b.append(sw,document.createTextNode(label));b.onclick=action;td.append(b);return b;
}
function empty(body,message){const tr=body.insertRow(),c=tr.insertCell();c.colSpan=9;c.className='empty';c.textContent=message}
const piePointers=new WeakMap(),paintedPies=new WeakMap();
function pie(id,data,total,prefix,onSelect,formulaFor){
  const el=$(id);
  const focus=id==='partyPie'?data.find(d=>d.name===selected):data.find(d=>d.name===skillFilter)||data[0];
  let drawing=paintedPies.get(el);
  if(drawing?.data!==data||drawing.focus!==focus){
    drawing={data,focus,at:drawShareRing(el,data,total,prefix,focus)};
    paintedPies.set(el,drawing);
  }
  const {at}=drawing;
  el.setAttribute('aria-label',id==='partyPie'?'Party damage. Values in adjacent character table.':'Skill damage. Values in adjacent skill table.');
  function showSlice(point){
    const slice=at(point);
    if(!slice){hideFormula();return}
    const amount=fmt.format(slice.damage)+' damage · '+(100*slice.damage/total).toFixed(1)+'% of '+(prefix==='actor'?'party damage':'character damage');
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
function chooseActor(name){selected=name;skillFilter='';updated=true;draw(true)}
function chooseSkill(name){skillFilter=skillFilter===name?'':name;$('detail').open=true;updated=true;draw(true)}
// Compare two non-overlapping sets of complete buckets. A partial last bucket can inflate burst rates.
function recentPace(hunt,side){
  const width=hunt.binSeconds;
  if(!(width>0)||!hunt.trend)return null;
  const count=Math.ceil(60/width),end=Math.floor(hunt.elapsed/(width*1000));
  if(end<count)return null;
  const seconds=count*width;
  let recent=0,prior=0,found=false;
  for(const [key,bins] of Object.entries(hunt.trend)){
    if(JSON.parse(key)[0]!==side)continue;
    found=true;
    for(let i=end-count;i<end;i++){
      recent+=bins[i]||0;
      if(end>=2*count)prior+=bins[i-count]||0;
    }
  }
  if(!found)return null;
  return {seconds,dps:recent/seconds,previous:end>=2*count?prior/seconds:null};
}

function showPace(hunt,side){
  const pace=side==='Outgoing'?null:recentPace(hunt,side);
  $('pace').hidden=!pace;
  if(!pace)return;
  setText($('paceLabel'),'Last '+pace.seconds+'s DPS');
  setNumber($('paceDps'),pace.dps);
  const delta=pace.dps-pace.previous;
  const change=$('paceChange');
  if(pace.previous===null){
    setText(change,'Waiting for a second full interval');
    change.dataset.change='';
  }else{
    const sign=delta>0?'+':'';
    const amount=pace.previous>0?sign+(100*delta/pace.previous).toFixed(1)+'%':sign+displayValue(delta)+' DPS';
    setText(change,amount+' vs previous '+pace.seconds+'s');
    change.dataset.change=delta>0?'up':delta<0?'down':'';
  }
}

// Keep controls and portraits mounted while values change during capture.
function rankTable(body,entries,{prefix,total,ms,meta,selectedName,base,ref,action,side}){
  const party=prefix==='actor',old=new Map([...body.rows].map(tr=>[tr.dataset.key,tr]));
  const baseline=new Map(base.map(entry=>[entry.name,entry]));
  function deltaFor(item){
    const prior=baseline.get(item.name);
    return ref&&prior?rate(item.damage,ms)-rate(prior.damage,ref.elapsed):null;
  }
  const personal=x=>Number.isFinite(x.supportDamage)?x.damage-x.supportDamage:null;
  const support=x=>x.supportDamage,damage=x=>x.damage;
  const fields=party?[x=>x.name,damage,personal,support,damage,personal,support,damage,deltaFor]
    :[x=>x.name,damage,damage,damage,x=>x.hits,deltaFor];
  const ranked=sortedBy(body.id,[...entries],fields,(a,b)=>b.damage-a.damage||a.name.localeCompare(b.name));
  for(const [index,item] of ranked.entries()){
    const name=item.name,person=party?(meta[name]||{}):meta;
    const role=String(person.role||'').toLowerCase();
    const portrait=party&&((person.pose==='front-idle'&&person.portrait)||(['warrior','rogue','mage','poet'].includes(role)?role:'ally')+'.png');
    let tr=old.get(name);
    if(!tr){
      tr=document.createElement('tr');tr.dataset.key=name;
      tdButton(tr,name,prefix+name,()=>action(name),portrait);
      if(party){
        for(let i=0;i<damageMetricHeaders.length;i++){
          const cell=tr.insertCell();
          if(i%3!==0)cell.className='splitDps';
        }
      }else{tr.insertCell();tr.insertCell()}
      const shareCell=tr.insertCell(),label=document.createElement('span');
      const track=document.createElement('span');track.className='shareTrack';track.setAttribute('aria-hidden','true');
      shareCell.className='shareCell';shareCell.append(label,track);
      if(!party)tr.insertCell();
      tr.insertCell().className='delta';
    }
    old.delete(name);
    if(body.rows[index]!==tr){
      if(tr.parentNode===body&&body.moveBefore)body.moveBefore(tr,body.rows[index]||null);
      else body.insertBefore(tr,body.rows[index]||null);
    }
    const button=tr.cells[0].firstChild;
    if(party){
      const im=button.firstChild;
      updatePortraitBag(im,name,recordedBagItems(person));
      if(im.getAttribute('src')!==portrait){
        showPortrait(im,portrait);im.title=portrait.startsWith('data:')?'Character’s in-game sprite':'Illustrated class icon';
      }
    }else{
      const description=formula(name,person,'skill',side);
      if(button.getAttribute('aria-description')!==description)bindFormula(button,name,description);
    }
    tr.classList.toggle('selected',name===selectedName);
    button.setAttribute('aria-pressed',String(name===selectedName));
    const percent=total?100*item.damage/total:0;
    if(party){
      damageMetrics(item.damage,item.supportDamage,ms).forEach((value,i)=>setNumber(tr.cells[i+1],value));
    }else{
      setNumber(tr.cells[1],rate(item.damage,ms));setNumber(tr.cells[2],item.damage);setNumber(tr.cells[4],item.hits);
    }
    const share=tr.cells[party?7:3];
    setText(share.firstChild,percent.toFixed(1)+'%');
    share.lastChild.style.setProperty('--share',percent.toFixed(2)+'%');
    const other=baseline.get(name),delta=tr.cells[tr.cells.length-1];
    if(ref&&other){
      const diff=rate(item.damage,ms)-rate(other.damage,ref.elapsed);
      setText(delta,(diff>0?'+':'')+displayValue(diff));delta.title=fmt.format(diff);
    }else{setText(delta,'—');delta.removeAttribute('title')}
  }
  for(const tr of old.values())tr.remove();
}

function drawBreakdown(hunt,side,ref,charts,view,party,baseParty,actorDamage,skills,baseSkills){
  const {total}=view;
  const focused=document.activeElement,focusRegion=focused?.closest?.('#party,#skills,#loadout')?.id,focusLabel=focused?.textContent;
  const body=$('party');
  rankTable(body,party,{prefix:'actor',total,ms:hunt.elapsed,meta:hunt.people,selectedName:selected,base:baseParty,ref,action:chooseActor,side});
  if(!party.length)empty(body,side==='Outgoing'?'Party members appear here when a hunt is captured.':'No '+side.toLowerCase()+' damage recorded.');
  $('shareOverview').hidden=!charts||!total;
  $('partyPie').hidden=!charts||!total;
  if(!$('partyPie').hidden)pie('partyPie',view.party,total,'actor',chooseActor);
  setText($('skillTitle'),'Skills and effects');
  const meta=hunt.people[selected]||{},load=$('loadout');
  const hero=$('selectedHero');hero.hidden=!selected;
  if(selected){
    const role=String(meta.role||'').toLowerCase(),im=$('selectedPortrait');
    const src=(meta.pose==='front-idle'&&meta.portrait)||(['warrior','rogue','mage','poet'].includes(role)?role:'ally')+'.png';
    showPortrait(im,src);
    updatePortraitBag(im,selected,recordedBagItems(meta));
    setText($('selectedName'),selected);setText($('selectedRole'),meta.role||'');
    const procLine=$('selectedProc'),observed=!!meta.weaponCheck||typeof meta.activeProc==='string';
    procLine.hidden=!observed;
    if(meta.weaponCheck){
      const stats=$('hunt').value?hunt.analysis?.[selected]:huntAnalysis.get(selected);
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
  const supportDamage=side==='Outgoing'?party.find(p=>p.name===selected)?.supportDamage:0;
  const insight=$('skillInsight');insight.hidden=!supportDamage;
  if(supportDamage){
    const dps=hunt.elapsed?displayValue(rate(supportDamage,hunt.elapsed))+' Support DPS · ':'';
    setText(insight,dps+selected+' added '+displayValue(supportDamage)+' damage through tracked buffs and debuffs ('+(100*supportDamage/actorDamage).toFixed(1)+'% of their credited damage).');
  }
  const sb=$('skills');
  rankTable(sb,skills,{prefix:'skill',total:actorDamage,ms:hunt.elapsed,meta,selectedName:skillFilter,base:baseSkills,ref,action:chooseSkill,side});
  if(!skills.length)empty(sb,selected?'No credited damage for this character yet.':'Select a party member to inspect their skills.');
  setText($('skillChartTitle'),selected?selected+' · Skill share':'Skill share');
  $('skillPie').hidden=!charts||!actorDamage;
  if(!$('skillPie').hidden)pie('skillPie',skills,actorDamage,'skill',chooseSkill,name=>formula(name,meta,'skill',side));
  if(focusRegion&&focusLabel&&document.activeElement!==focused){const next=[...$(focusRegion).querySelectorAll('button')].find(b=>b.textContent===focusLabel);next?.focus({preventScroll:true})}
}

const drawSources=mountDamageViews($('damageViews'),()=>draw(true),displayValue);
function renderMeterMetrics(field,{dps,xp,xpBar,ms,sentryMs}){
  const perMinute=ms>0&&Number.isFinite(xp)?xp*60000/ms:null;
  const estimate=amount=>perMinute>0&&Number.isFinite(amount)?duration(Math.ceil(amount*60/perMinute)*1000):'—';
  setNumber(field('dps'),dps);
  setNumber(field('xpRate'),perMinute);
  setNumber(field('xpPerHour'),perMinute===null?null:perMinute*60);
  setText(field('xpRemaining'),xpBar?.remaining===0?'Full':estimate(xpBar?.remaining));
  setText(field('xpFullTime'),estimate(xpBar?.size));
  setNumber(field('xp'),xp);
  setText(field('elapsed'),Number.isFinite(ms)?duration(ms):'—');
  const share=sentryPercent(sentryMs,ms);
  setText(field('sentryShare'),formatSentryPercent(share));
  field('sentryShare').title=share===null?'Room timing unavailable':duration(sentryMs)+' in Sentry Rooms / '+duration(ms)+' captured';
  return share;
}
function draw(force=false){
  if(document.hidden||$('liveView').hidden)return;
  const sec=Math.floor(elapsed()/1000);
  if(!force&&($('hunt').value||(!updated&&sec===sampleSecond)))return;
  updated=false;sampleSecond=sec;
  const hunt=current(),side=$('direction').value,ref=!isPalaceRun(hunt)&&saved.find(s=>s.id===$('compare').value&&!isPalaceRun(s));
  $('compare').disabled=isPalaceRun(hunt);
  const charts=chartSwitch.getAttribute('aria-pressed')==='true';
  document.body.classList.toggle('comparing',!!ref);
  setText($('snapshotTools').querySelector('summary'),ref?'Comparing with '+ref.name:'Hunt tools');
  $('partyPanel').classList.toggle('outgoing',side==='Outgoing');
  const view=damageView(hunt.rows,side),base=damageView(ref?.rows||noDamageRows,side);
  const {total}=view;
  const absent=side==='Outgoing'?Object.entries(hunt.people).filter(([name,meta])=>meta.roster&&!view.byActor.has(name)):[];
  const party=absent.length?[...view.party,...absent.map(([name])=>({name,damage:0,supportDamage:0,hits:0,peak:0}))]:view.party;
  if(!party.some(p=>p.name===selected)){selected=party[0]?.name||'';skillFilter=''}
  renderExpCharms(live.charmMeter,hunt.elapsed,live.pipeMeter,live.mealSupply);
  const partyDps=hunt.sentryParty?.ms>0?rate(hunt.sentryParty.damage,hunt.sentryParty.ms):null;
  const dps=side==='Outgoing'?partyDps:hunt.elapsed?rate(total,hunt.elapsed):null;
  const share=renderMeterMetrics($,{dps,xp:hunt.xp,xpBar:hunt.xpBar,ms:hunt.elapsed,sentryMs:snapshotSentryMs(hunt)});
  const prior=ref?sentryPercent(snapshotSentryMs(ref),ref.elapsed):null;
  const change=$('sentryChange');
  change.hidden=!ref;
  if(ref)setText(change,prior===null||share===null?'Comparison unavailable':signedHuntNumber(share-prior)+' pp vs. snapshot');
  setText($('dpsLabel'),side==='Outgoing'?'Party Sentry DPS':side==='Incoming'?'Incoming DPS':'Self cost / sec');
  showMeterCaveHistory(hunt,side);
  setText($('partyTitle'),side==='Outgoing'?'Party damage':side==='Incoming'?'Damage taken':'Self cost');
  setText($('partySummary'),$('partyTitle').textContent);
  $('damageViews').hidden=side!=='Outgoing';
  if(side==='Outgoing')drawSources(view.rows,hunt.elapsed,total,
    $('hunt').value?Object.entries(hunt.analysis||{}):huntAnalysis,$('hunt').value?hunt:revision,numberStyle.value);
  showPace(hunt,side);
  $('removeHunt').disabled=!$('hunt').value;
  $('export').disabled=!hunt.rows.length;$('save').disabled=!live.rows.size||!!$('hunt').value;
  const actorDamage=party.find(x=>x.name===selected)?.damage||0;
  if($('partyBreakdown').open){
    drawBreakdown(hunt,side,ref,charts,view,party,base.party,actorDamage,view.skillsFor(selected),base.skillsFor(selected));
  }
  $('trendActor').textContent=selected?' · '+selected:'';
  if($('graph').open)drawTrend(hunt,selected,side);
  $('logActor').textContent=[selected,skillFilter].filter(Boolean).join(' · ');

  if($('detail').open){
    const sub=view.byActor.get(selected)||noDamageRows;
    const subset=sub.filter(r=>!skillFilter||r.skill===skillFilter), targets=group(subset.map(r=>({...r,target:r.target||'Unreported target'})),'target');
    const sum=subset.reduce((a,r)=>a+r.damage,0),hitsOnly=subset.filter(r=>r.hits>0),count=hitsOnly.reduce((a,r)=>a+r.hits,0);
    const hitDamage=hitsOnly.reduce((a,r)=>a+r.damage,0);
    $('hitStats').textContent=count?'Average credited hit '+fmt.format(hitDamage/count)+'   ·   Largest hit '+fmt.format(Math.max(...subset.map(r=>r.peak)))+'   ·   '+targets.map(t=>t.name+' '+(100*t.damage/sum).toFixed(1)+'%').join('  /  '):sum?'Support credit is included in damage. The original attack carries the hit count.':'No hits in this selection.';
  }
  if($('advanced').open){
    const stats=$('hunt').value?hunt.analysis?.[selected]:huntAnalysis.has(selected)?freezeStats(huntAnalysis.get(selected),hunt.elapsed):null;
    renderAnalysis($('advancedStats'),stats,selected,hunt.elapsed);
  }


}
$('partyBreakdown').ontoggle=()=>{hideFormula();draw(true)};
$('graph').ontoggle=()=>draw(true);
$('detail').ontoggle=()=>draw(true);
for(const id of ['direction','hunt','compare'])$(id).onchange=()=>{if(id!=='compare'){selected='';skillFilter=''}updated=true;draw(true)};
$('save').onclick=()=>{$('saveDialog').returnValue='';$('huntName').value='Hunt '+new Date().toLocaleString();$('saveDialog').showModal();$('huntName').select()};
$('saveDialog').onclose=async()=>{
  if($('saveDialog').returnValue!=='save')return;
  const name=$('huntName').value.trim();if(!name)return;
  const item=structuredClone({...snapshot(),id:crypto.randomUUID(),name});
  try{
    await editSnapshots(items=>{
      const next=[item,...items];
      if(next.length>LIMIT.hunts||new Blob([JSON.stringify(next)]).size>LIMIT.saveBytes)throw Error('Saved hunt storage is full. Select an older snapshot and use Delete saved hunt to free space.');
      return next;
    });
    $('journalStatus').textContent='Saved snapshot · '+name;if(ready)flushJournal().catch(journalError);
  }catch(error){alert('Hunt could not be saved. '+error.message)}
};
$('removeHunt').onclick=async()=>{
  const item=saved.find(h=>h.id===$('hunt').value);if(!item||!confirm('Delete saved hunt “'+item.name+'”?'))return;
  try{await editSnapshots(items=>items.filter(h=>h.id!==item.id))}
  catch(error){alert('Snapshot could not be deleted. '+error.message)}
};
$('reset').onclick=()=>{if(live.rows.size&&!confirm('Start a new hunt? The archive keeps your measurements. Save a named snapshot first if you also want to revisit these live charts.'))return;
  journalReset();$('hunt').value='';resetLiveHunt();draw();if(ready)pollHunt()};
function resetLiveHunt(){
  live=blank();since=ready?performance.now():null;state={};huntAnalysis.clear();
  if(!$('hunt').value){selected='';skillFilter=''}
  $('artStatus').textContent='';updated=true;
}
function syncLiveRoster(roster){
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
  updated=true;if(needsArt)refreshPortraits();
}
$('export').onclick=()=>{
  const h=current(),heads=['hunt','direction','actor','skill','target','damage','hits','DPS','party_percent','actor_percent','average_hit','largest_hit','capture_seconds','class','weapon_proc','enabled_skills',...damageMetricHeaders.map(label=>label.toLowerCase().replace(' ','_').replace('dps','DPS')),'sentry_seconds','sentry_percent'];
  const sides=new Map(),actors=new Map();for(const r of h.rows){sides.set(r.side,(sides.get(r.side)||0)+r.damage);const k=JSON.stringify([r.side,r.actor]);actors.set(k,(actors.get(k)||0)+r.damage)}
  const values=h.rows.map(r=>{
    const metrics=damageMetrics(r.damage,r.side==='Outgoing'?supportDamageForRow(r):null,h.elapsed);
    const sideDamage=sides.get(r.side),actorDamage=actors.get(JSON.stringify([r.side,r.actor]));
    return [h.name||'Current hunt',r.side,r.actor,r.skill,r.target,r.damage,r.hits,metrics[0]??'',sideDamage?100*r.damage/sideDamage:0,actorDamage?100*r.damage/actorDamage:0,r.hits?r.damage/r.hits:'',r.peak,h.elapsed/1000,h.people[r.actor]?.role||'',h.people[r.actor]?.weapon||'',h.people[r.actor]?.kit||'',...metrics.map(n=>n??''),Number.isFinite(snapshotSentryMs(h))?h.sentryMs/1000:'',sentryPercent(snapshotSentryMs(h),h.elapsed)??''];
  });
  const quote=x=>'"'+String(typeof x==='string'&&/^[=+@-]/.test(x)?"'"+x:x).replaceAll('"','""')+'"';
  const url=URL.createObjectURL(new Blob([[heads,...values].map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='IdleTK-hunt-'+new Date().toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
};
function drawTrend(hunt,actor,side){
  let width=hunt.binSeconds||5;const ms=hunt.elapsed;
  let bins=hunt.trend?.[JSON.stringify([side,actor])]||[];
  while(ms/1000/width>=LIMIT.bins){width*=2;const merged=[];bins.forEach((v,i)=>{const j=Math.floor(i/2);merged[j]=(merged[j]||0)+(v||0)});bins=merged}
  const n=Math.max(1,Math.ceil(ms/1000/width),bins.length),c=$('trend'),g=c.getContext('2d'),w=c.width,h=c.height;
  const series=Array.from({length:n},(_,i)=>{const seconds=Math.min(width,ms/1000-i*width);return seconds>=1?(bins[i]||0)/seconds:0});
  const peak=Math.max(...series,0);g.clearRect(0,0,w,h);g.strokeStyle='#b9a686';g.lineWidth=1;
  for(let i=1;i<=3;i++){g.beginPath();g.moveTo(0,h*i/3-2);g.lineTo(w,h*i/3-2);g.stroke()}
  g.fillStyle=color('actor'+actor);series.forEach((v,i)=>{const level=peak?v/peak*(h-10):0;g.fillRect(i*w/n,h-level,Math.max(1,w/n-1),level)});
  $('trendCaption').textContent='0:00 – '+duration(ms)+' · '+width+'s intervals · Peak '+fmt.format(peak)+' DPS';
  c.onmousemove=e=>{const r=c.getBoundingClientRect(),i=Math.max(0,Math.min(n-1,Math.floor((e.clientX-r.left)/r.width*n)));c.title=duration(i*width*1000)+' · '+fmt.format(series[i])+' DPS'};
}
$('advanced').ontoggle=()=>draw(true);
const caveHistoryPanel=$('meterCaveHistory');
caveHistoryPanel.open=localStorage.getItem('ledger-cave-history-open')==='true';
caveHistoryPanel.ontoggle=()=>{
  localStorage.setItem('ledger-cave-history-open',String(caveHistoryPanel.open));
  if(caveHistoryPanel.open)draw(true);
};
numberStyle.onchange=()=>{localStorage.setItem('ledger-numbers',numberStyle.value);draw(true)};
chartSwitch.onclick=()=>{
  const enabled=chartSwitch.getAttribute('aria-pressed')!=='true';
  chartSwitch.setAttribute('aria-pressed',String(enabled));
  localStorage.setItem('ledger-charts-above',String(enabled));draw(true);
};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)draw(true)});
for(const key of ['party','skills']){
  sortableTable($(key).closest('table'),{key,initial:{col:key==='party'?1:2,desc:true},descending:key==='party'?[1,2,3,4,5,6,7,8]:[1,2,3,4,5],refresh:()=>draw(true)});
}
updateMenus();draw(true);setInterval(draw,1000);

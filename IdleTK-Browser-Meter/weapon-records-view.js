const weaponRecordCache=effective=>'weapon-slot-records-v10'+(effective?'-effective':'');
const weaponRecordOrders={
  name:{label:'Weapon',value:w=>weaponHistoryName(w.family)},
  averageDps:{label:'Average contributed DPS',value:w=>w.averageDps},
  bestDps:{label:'Best contributed DPS',value:w=>w.bestDps?contributedDps(w.bestDps):null},
  dps:{label:'Pooled contributed DPS',value:contributedDps},
  bestPpm:{label:'Best PPM',value:w=>w.bestPpm?recordPpm(w.bestPpm):null},
  damage:{label:'Total damage',value:recordDamage},
  support:{label:'Support damage',value:w=>w.hasSupport?w.support:null},
  mana:{label:'Est. mana damage',value:w=>w.manaDamage},
  slotForced:{label:'Forced PPM by slot',value:w=>w.slot==='unknown'?recordForcedPpm(w):triggerPpm(w,w.slot==='recruit'?'retribution':'overcharge')},
  ppm:{label:'Total PPM',value:recordPpm},
  buff:{label:'Buff uptime',value:w=>uptimePercent(w,'buff'),uptime:true},
  debuff:{label:'Debuff uptime',value:w=>uptimePercent(w,'debuff'),uptime:true},
  rest:{label:'Time resting',value:w=>w.restMs,format:uptimeDuration},
  restPct:{label:'Rest %',value:weaponRestPercent,format:weaponPercent}
};
for(const origin of ['natural','overcharge','retribution']){
  const label=weaponTriggerNames[origin]+' PPM';
  weaponRecordOrders[origin]={label,value:w=>triggerPpm(w,origin),origin};
  weaponRecordOrders['peak-'+origin]={label:'Best '+label,value:w=>w.bestTrigger[origin]?.rate??null,origin};
}
let weaponRecordIndex=new Map(),weaponRecordGroups=[],weaponRecordRole='',weaponRecordSelection='';
let weaponRecordsBusy=false,weaponRecordsChanged=false;
let weaponRecordDescending=true,weaponRecordRateColumn='bestDps';

async function refreshWeaponRecords(){
  if($('weapon-records').hidden)return;
  if(weaponRecordsBusy){weaponRecordsChanged=true;return}
  weaponRecordsBusy=true;
  const effective=hideOverkill,cache=weaponRecordCache(effective);
  try{
    const db=await archiveDB();
    const revisions=await weaponArchiveValues(db.transaction('huntRevisions').objectStore('huntRevisions'));
    const index=new Map();
    for(const meta of revisions){
      let entry=weaponRecordIndex.get(meta.id);
      if(entry?.id?.[0]!==cache){
        const [saved]=await weaponArchiveValues(db.transaction('reviews').objectStore('reviews'),null,[cache,meta.id]);
        entry=saved;
      }
      if(entry?.revision!==meta.revision){
        if(!weaponRecordIndex.size)$('wrStatus').textContent='Indexing hunt '+(index.size+1)+' of '+revisions.length+'…';
        const rows=await rawWeaponHunt(meta.id,effective);
        const record=qualifiesLeaderboardDuration(leaderboardCapture(rows).ms)?summarizeWeaponRecordHunt(rows):null;
        entry={id:[cache,meta.id],revision:meta.revision,record,vortex:vortexVisits(rows)};
        await transact('reviews','readwrite',store=>store.put(entry));
      }
      index.set(meta.id,{...entry,excluded:meta.excluded});
    }
    if(effective!==hideOverkill)return;
    weaponRecordIndex=index;
    const caves=list([...index.values()].flatMap(e=>[...(e.record?.caves||[]),...(e.vortex||[]).map(v=>v.cave)]));
    options($('wrCave'),caves.map(c=>[c,c]),'All caves');
    updateWeaponRecordScope();
  }catch(error){$('wrStatus').textContent='Could not read the hunt archive. '+error.message}
  finally{
    weaponRecordsBusy=false;
    if(weaponRecordsChanged){weaponRecordsChanged=false;refreshWeaponRecords()}
  }
}

function updateWeaponRecordScope(){
  const cave=$('wrCave').value;
  refreshVortex([...weaponRecordIndex.values()].filter(e=>!e.excluded).flatMap(e=>e.vortex||[]),cave,hideOverkill);
  const records=[...weaponRecordIndex.values()].map(e=>e.record).filter(r=>r?.hunt&&(!cave||r.caves.includes(cave)));
  weaponRecordGroups=collectWeaponRecords(records,cave);
  const families=new Set(weaponRecordGroups.map(w=>w.family)).size;
  $('wrScope').textContent=countWeaponLabel(families,'weapon family','weapon families')+' across '+countWeaponLabel(records.length,'archived hunt')+' longer than 15 minutes'+(cave?' in '+cave:'');
  showWeaponRecordBoards();
  if($('wrDialog').open){
    const selected=weaponRecordGroups.find(w=>w.id===weaponRecordSelection);
    if(selected)showWeaponRecordDetails(selected);
    else $('wrDialog').close();
  }
}

function countWeaponLabel(n,one,many=one+'s'){return meterNumber(n)+' '+(n===1?one:many)}
function weaponArt(parent,family){
  const frame=lineupElement(parent,'span','wrArt');
  frame.setAttribute('aria-hidden','true');
  const name=weaponHistoryName(family);
  frame.textContent=name.split(/\s+/).slice(0,2).map(word=>word[0]).join('');
  const weapon=rankWeapon(family);
  const icon=weapon.icon||(Object.hasOwn(weaponData,family)?family:null);
  if(icon)frame.append(weaponImage(weapon,icon));
}
function weaponValue(parent,label,value,format=archiveNumber){
  const cell=lineupElement(parent,'span','wrValue');
  lineupElement(cell,'small','',label);
  const number=lineupElement(cell,'strong','',format(value));
  number.title=weaponHistoryFormat(value);
  return cell;
}
function weaponDpsCalculation(reading){
  const dps=reading?contributedDps(reading):null;
  if(dps==null)return null;
  const mana=reading.manaDamage??0,seconds=reading.dpsMs/1000;
  const format=weaponHistoryFormat;
  // Total damage may also contain partial readings outside the DPS calculation.
  const recorded=format(reading.ratedDamage-mana)+' direct and support damage';
  const credit=mana>0?' + '+format(mana)+' est. mana damage':'';
  const manaDps=mana>0?' ('+format(mana/seconds)+' DPS from mana)':'';
  const coverage=reading.manaMissing?(reading.manaDamage==null?' Mana estimate unavailable.':' Mana estimate covers some segments.'):'';
  return '('+recorded+credit+') ÷ '+format(seconds)+' s = '+format(dps)+' DPS'+manaDps+'.'+coverage;
}
function orderWeaponRecords(rows,order){
  const value=weaponRecordOrders[order].value;
  return rows.sort((a,b)=>compareValues(value(a),value(b),weaponRecordDescending)||compareValues(recordDamage(a),recordDamage(b),true)||
    weaponHistoryName(a.family).localeCompare(weaponHistoryName(b.family))||a.slot.localeCompare(b.slot));
}
function showWeaponRecordBoards(){
  const root=$('wrBoards'),roleBar=$('wrRoles'),query=$('wrSearch').value.trim().toLowerCase(),order=$('wrSort').value;
  $('wrAverage').checked=weaponRecordRateColumn==='averageDps';
  const focusedHeader=document.activeElement.closest('.wrColumns button');
  const focusSlot=focusedHeader?.closest('.wrBoard').dataset.slot;
  const direction=weaponRecordDescending?'descending':'ascending';
  $('wrDirection').textContent=weaponRecordDescending?'↓':'↑';
  $('wrDirection').setAttribute('aria-label','Sorted '+direction+'. Reverse sort order');
  $('wrDirection').title='Sorted '+direction+'. Reverse sort order';
  const matches=orderWeaponRecords(weaponRecordGroups.filter(w=>!query||
    [weaponHistoryName(w.family),...Array.from(w.items,i=>rankWeapon(i).label)].some(name=>name.toLowerCase().includes(query))),order);
  const roles=Object.entries(weaponRecordRoles).filter(([key])=>['main','bag','recruit'].includes(key)||weaponRecordGroups.some(w=>w.slot===key));
  if(weaponRecordRole&&!roles.some(([key])=>key===weaponRecordRole))weaponRecordRole='';
  // Retain focus on a slot button when a filter or a live checkpoint updates the board.
  const focused=roleBar.contains(document.activeElement)?document.activeElement.dataset.slot:null;
  roleBar.replaceChildren();
  for(const [key,label] of [['','All slots'],...roles]){
    const b=lineupElement(roleBar,'button','',label);
    b.type='button';b.dataset.slot=key;b.setAttribute('aria-pressed',String(weaponRecordRole===key));
    lineupElement(b,'span','',String(key?matches.filter(w=>w.slot===key).length:matches.length));
    b.onclick=()=>{weaponRecordRole=key;showWeaponRecordBoards()};
    if(focused===key)b.focus({preventScroll:true});
  }
  const selected=matches.filter(w=>!weaponRecordRole||weaponRecordRole===w.slot);
  const hero=$('wrRecord');
  hero.replaceChildren();
  const high=order==='name'?null:weaponRecordDescending?selected[0]:selected.findLast(w=>weaponRecordOrders[order].value(w)!=null);
  const best=high&&weaponRecordOrders[order].value(high);
  hero.hidden=best==null;
  if(best!=null){
    const b=lineupElement(hero,'button','wrChampion');weaponArt(b,high.family);
    const caption=lineupElement(b,'span');
    lineupElement(caption,'small','',highRecordLabel(order));
    lineupElement(caption,'strong','',weaponHistoryName(high.family));
    const metric=weaponRecordOrders[order];
    const score=metric.format?metric.format(best):metric.uptime?weaponPercent(best):['bestDps','averageDps','dps'].includes(order)?archiveNumber(best)+' DPS':['damage','support','mana'].includes(order)?archiveNumber(best)+' damage':weaponHistoryFormat(best)+' PPM';
    lineupElement(caption,'span','',score+' · '+weaponRecordRoles[high.slot]);
    b.onclick=()=>openWeaponRecord(high);
  }
  root.replaceChildren();
  $('wrStatus').textContent=selected.length?'':!weaponRecordIndex.size?'Your first archived hunt will appear here.':'No weapons match these filters.';
  if(!selected.length&&(query||weaponRecordRole||$('wrCave').value)){
    const reset=lineupElement(root,'button','wrReset','Clear filters');
    reset.onclick=()=>{$('wrSearch').value='';$('wrCave').value='';weaponRecordRole='';updateWeaponRecordScope();$('wrSearch').focus()};
  }
  for(const [slot,label] of roles){
    const group=selected.filter(w=>w.slot===slot);
    if(!group.length)continue;
    const board=lineupElement(root,'section','wrBoard');board.dataset.slot=slot;
    const heading=lineupElement(board,'div','wrBoardHeading');
    lineupElement(heading,'h3','',label);
    lineupElement(heading,'span','',countWeaponLabel(group.length,'weapon'));
    const head=lineupElement(board,'div','wrColumns');
    const compactOrder=order==='name'?weaponRecordRateColumn:order;
    const compactMetric=weaponRecordOrders[compactOrder];
    const forced=slot==='recruit'?'retribution':slot==='unknown'?'forced':'overcharge';
    const columns=['name',weaponRecordRateColumn,'damage','support','mana','natural','slotForced','ppm','buff','debuff'];
    for(const key of columns){
      const label=key==='slotForced'?(forced==='forced'?'Forced':weaponTriggerNames[forced])+' PPM':weaponRecordOrders[key].label;
      const active=key===order||(key==='slotForced'&&order===forced);
      const button=lineupElement(head,'button','',label);
      button.type='button';button.dataset.order=key;
      button.setAttribute('aria-pressed',String(active));
      button.setAttribute('aria-label','Sort by '+label+(active?', currently '+direction:''));
      if(active)button.dataset.direction=direction;
      button.onclick=()=>{
        weaponRecordDescending=active?!weaponRecordDescending:key!=='name';
        $('wrSort').value=key;
        showWeaponRecordBoards();
      };
      if(key===focusedHeader?.dataset.order&&slot===focusSlot)button.focus({preventScroll:true});
    }
    lineupElement(head,'span','wrSummaryValue',compactMetric.label);
    const ol=lineupElement(board,'ol','wrList');
    group.forEach((w,i)=>{
      const b=lineupElement(lineupElement(ol,'li'),'button','wrRow');b.type='button';b.dataset.record=w.id;
      const identity=lineupElement(b,'span','wrIdentity');
      lineupElement(identity,'span','wrRank',String(i+1).padStart(2,'0'));
      weaponArt(identity,w.family);
      const title=lineupElement(identity,'span','wrName');
      lineupElement(title,'strong','',weaponHistoryName(w.family));
      lineupElement(title,'small','',countWeaponLabel(w.hunts.length,'hunt')+(w.partial?' · Partial data':''));
      for(const key of columns.slice(1,-2)){
        const metric=weaponRecordOrders[key],ppm=metric.label.includes('PPM');
        const label=key==='slotForced'?(forced==='forced'?'Forced':weaponTriggerNames[forced])+' PPM':metric.label;
        const cell=weaponValue(b,label,metric.value(w),metric.format||(ppm?weaponHistoryFormat:archiveNumber));
        if(key==='bestDps'||key==='dps'){
          const calculation=weaponDpsCalculation(key==='bestDps'?w.bestDps:w);
          if(calculation)cell.lastElementChild.title=calculation;
        }
        if(key==='mana'&&w.manaMissing)markPartialMana(cell,w);
      }
      for(const kind of ['buff','debuff']){
        const time=w.uptime?.[kind],label=weaponRecordOrders[kind].label;
        const cell=weaponValue(b,label,uptimePercent(w,kind),weaponPercent);
        cell.lastElementChild.title=time?.observedMs?uptimeDuration(time.activeMs)+' active / '+uptimeDuration(time.observedMs)+' sampled':'No measured '+kind+' uptime';
      }
      const metricFormat=compactMetric.format||(compactMetric.uptime?weaponPercent:compactMetric.label.includes('PPM')?weaponHistoryFormat:archiveNumber);
      weaponValue(b,compactMetric.label,compactMetric.value(w),metricFormat).classList.add('wrSummaryValue');
      b.onclick=()=>openWeaponRecord(w);
    });
  }
}

function highRecordLabel(order){
  const metric=weaponRecordOrders[order];
  if(metric.uptime)return 'Highest pooled '+metric.label.toLowerCase();
  if(metric.origin)return (order.startsWith('peak-')?'Highest single-hunt ':'Highest pooled ')+weaponTriggerNames[metric.origin]+' PPM';
  return {averageDps:'Highest average contributed DPS',bestDps:'Highest single-hunt contributed DPS',dps:'Highest pooled contributed DPS',bestPpm:'Highest hunt PPM',damage:'Most total damage',support:'Most support damage',mana:'Most estimated mana damage',slotForced:'Highest forced PPM',ppm:'Highest total PPM',rest:'Most time resting',restPct:'Highest rest percentage'}[order];
}

function markPartialMana(cell,w){
  const value=cell.lastElementChild;
  if(w.manaDamage!=null)value.textContent+='*';
  value.title=w.manaDamage==null?'Item mana or other attack damage unavailable':'Known mana damage only. Some segments lack a mana estimate.';
}

function uptimeDuration(ms){
  if(!Number.isFinite(ms))return '—';
  return ms>=60000?weaponHistoryFormat(ms/60000)+' min':ms>0&&ms<1000?weaponHistoryFormat(ms)+' ms':weaponHistoryFormat(ms/1000)+' s';
}

function weaponRestSummary(reading){
  return 'Cooldown · '+uptimeDuration(reading.restMs)+' resting of '+uptimeDuration(reading.restObservedMs)+
    ' sampled ('+weaponPercent(weaponRestPercent(reading))+')';
}

function weaponEffectLabel(key,kind){
  if(kind==='buff'){
    if(key==='spectral_leaf')return 'Leaf charges';
    if(key==='wisdom_of_the_ages')return 'Enlightened';
  }else{
    const family=debuffWeaponKey(key);
    if(family&&!key.includes(' · ')){
      const statuses=Object.entries(genericWeaponDebuffs).filter(([,weapons])=>weapons.includes(family))
        .map(([name])=>name==='Weapon armor break'?'Armor break':name);
      if(statuses.length)return statuses.join(' / ');
    }
  }
  return Object.hasOwn(weaponData,key)?weaponData[key].label:key;
}

function renderWeaponUptime(root,reading){
  const section=lineupElement(root,'div','wrProcSection wrUptime');
  lineupElement(section,'h3','','Buff and debuff uptime');
  if(!reading.uptime){
    lineupElement(section,'p','wrRolls','No weapon-attributed timers were recorded for this selection.');
    return;
  }
  const rows=[];
  for(const kind of ['buff','debuff']){
    const time=reading.uptime[kind];
    if(!time)continue;
    const label=kind==='buff'?'Buff':'Debuff';
    const effects=Object.entries(time.effects);
    const names=effects.map(([key])=>weaponEffectLabel(key,kind));
    const single=names.length===1&&time.observedMs===time.sampledMs&&time.activeMs===effects[0][1];
    const total=[label+(single?' · '+names[0]:' · Any effect'),weaponPercent(uptimePercent(reading,kind)),
      time.observedMs?uptimeDuration(time.activeMs):'—',time.observedMs?uptimeDuration(time.observedMs):'—'];
    rows.push(total);
    if(!single){
      effects.forEach(([,ms],i)=>rows.push([names[i],weaponPercent(100*ms/time.sampledMs),uptimeDuration(ms),uptimeDuration(time.sampledMs)]));
    }
    if(time.observedMs<time.sampledMs)lineupElement(section,'p','wrRolls',uptimeDuration(time.sampledMs-time.observedMs)+' of samples retained individual effects without a combined timer.');
  }
  procStatsTable(section,['Effect','Uptime','Active','Sampled'],rows);
}

function renderProcSection(root,reading,group){
  const origins=Object.keys(weaponTriggerNames).filter(k=>reading.triggers[k]);
  if(!origins.length&&reading.bagRolls===null)return;
  const section=lineupElement(root,'div','wrProcSection');
  if(origins.length){
    lineupElement(section,'h3','','Proc breakdown');
    const headers=['Source','Procs','PPM',...(group?['Best hunt PPM']:[]),'Timed min','Trigger damage','Damage / proc'];
    const values=origins.map(origin=>{
      const t=reading.triggers[origin];
      return [weaponTriggerNames[origin],weaponHistoryFormat(t.count),weaponHistoryFormat(triggerPpm(reading,origin)),
        ...(group?[group.bestTrigger[origin]??'—']:[]),weaponHistoryFormat(t.ms>0?t.ms/60000:null),
        archiveNumber(t.damage),archiveNumber(t.pairedCasts>0?t.pairedDamage/t.pairedCasts:null)];
    });
    procStatsTable(section,headers,values);
  }
  if(reading.unassignedTriggerDamage!=null){
    lineupElement(section,'p','wrRolls','The archive recorded '+weaponHistoryFormat(reading.unassignedTriggerDamage)+' forced damage across multiple sources without a damage split.');
  }
  if(reading.bagRolls!==null){
    const chance=reading.bagRolls>0?' · '+weaponHistoryFormat(100*reading.bagSuccesses/reading.bagRolls)+'% success':'';
    lineupElement(section,'p','wrRolls',weaponHistoryFormat(reading.bagSuccesses)+' natural relic procs from '+
      countWeaponLabel(reading.bagRolls,'eligible roll')+chance);
  }
  const sampled=origins.filter(origin=>reading.triggers[origin].observed!=null);
  if(!sampled.length)return;
  const detail=lineupElement(section,'details','wrSampleStats');
  lineupElement(detail,'summary','','Activation samples');
  procStatsTable(detail,['Source','Linked / observed','Retained samples','Avg targets','Avg immediate damage'],sampled.map(origin=>{
    const t=reading.triggers[origin];
    return [weaponTriggerNames[origin],weaponHistoryFormat(t.linked)+' / '+weaponHistoryFormat(t.observed),
      weaponHistoryFormat(t.points),weaponHistoryFormat(t.represented?t.targets/t.represented:null),
      archiveNumber(t.represented?t.immediateDamage/t.represented:null)];
  }));
  lineupElement(detail,'p','','A linked activation has an immediate hit. Averages weight each segment by its linked activations.');
}

function procStatsTable(root,headers,values){
  const table=lineupElement(root,'table','wrStatsTable');
  const head=table.createTHead().insertRow(),body=table.createTBody();
  for(const label of headers)lineupElement(head,'th','',label).scope='col';
  for(const row of values){
    const tr=body.insertRow();
    row.forEach((value,i)=>{
      const cell=lineupElement(tr,i?'td':'th');
      if(typeof value==='object'){
        const button=lineupElement(cell,'button','wrPeak',weaponHistoryFormat(value.rate));
        button.type='button';
        button.setAttribute('aria-label','Open best '+row[0]+' hunt at '+button.textContent+' PPM');
        button.onclick=()=>{
          const hunt=[...$('wrHunts').children].find(el=>el.dataset.hunt===value.hunt);
          if(hunt){hunt.open=true;hunt.querySelector('summary').focus();hunt.scrollIntoView({block:'center'})}
        };
      }else cell.textContent=value;
      if(i)cell.dataset.label=headers[i];else cell.scope='row';
    });
  }
}

function openWeaponRecord(w){
  weaponRecordSelection=w.id;
  const order=$('wrSort').value;
  const metric=weaponRecordOrders[order];
  $('wrHuntSort').value=metric.origin||(metric.uptime||metric.format?order:['bestPpm','ppm','slotForced'].includes(order)?'ppm':['mana','support','damage'].includes(order)?order:'dps');
  showWeaponRecordDetails(w);
  $('wrDialog').showModal();
  $('wrDialog').scrollTop=0;
}
function showWeaponRecordDetails(w){
  $('wrDetailTitle').textContent=weaponHistoryName(w.family);
  $('wrDetailSlot').textContent=weaponRecordRoles[w.slot]+' · '+countWeaponLabel(w.hunts.length,'hunt');
  const art=$('wrDetailArt');art.replaceChildren();weaponArt(art,w.family);
  const metrics=$('wrDetailMetrics');metrics.replaceChildren();
  weaponValue(metrics,'Total damage',recordDamage(w));
  weaponValue(metrics,'Total PPM',recordPpm(w),weaponHistoryFormat);
  const dpsMetric=$('wrAverage').checked?weaponRecordOrders.averageDps:weaponRecordOrders.bestDps;
  weaponValue(metrics,dpsMetric.label,dpsMetric.value(w));
  weaponValue(metrics,'Best hunt PPM',weaponRecordOrders.bestPpm.value(w),weaponHistoryFormat);
  const rest=$('wrRest');
  rest.hidden=!(w.restObservedMs>0);
  rest.textContent=rest.hidden?'':weaponRestSummary(w);
  const split=$('wrDamageSplit');split.replaceChildren();
  if(recordDamage(w)!==null){
    const bar=lineupElement(split,'div','wrBar');
    if(recordDamage(w)>0&&w.hasDirect&&w.hasSupport)lineupElement(bar,'span').style.width=(w.direct*100/recordDamage(w))+'%';
    else bar.hidden=true;
    lineupElement(split,'span','wrDirect','Direct '+weaponHistoryFormat(w.hasDirect?w.direct:null));
    lineupElement(split,'span','wrSupport','Support '+weaponHistoryFormat(w.hasSupport?w.support:null));
  }
  const mana=weaponValue(split,'Est. mana damage',w.manaDamage);
  if(w.manaMissing)markPartialMana(mana,w);
  if(w.partial)lineupElement(split,'p','','Partial damage coverage. Totals include the damage retained in these hunts.');
  if(w.dpsHunts)lineupElement(split,'p','','Average contributed DPS · '+archiveNumber(w.averageDps)+' across '+countWeaponLabel(w.dpsHunts,'measured hunt'));
  for(const [label,reading] of [['Best contributed DPS',w.bestDps],['Pooled contributed DPS',w]]){
    const calculation=weaponDpsCalculation(reading);
    if(!calculation)continue;
    const row=lineupElement(split,'p');
    lineupElement(row,'strong','',label+' ');
    row.append(calculation);
  }
  if(w.countMs>0)lineupElement(split,'p','','Total PPM uses '+weaponHistoryFormat(w.timedProcs)+' timed procs in '+weaponHistoryFormat(w.countMs/60000)+' wielder-minutes.');
  const procs=$('wrProcDetails'),samplesOpen=procs.dataset.record===w.id&&!!procs.querySelector('details[open]');
  procs.dataset.record=w.id;procs.replaceChildren();renderWeaponUptime(procs,w);renderProcSection(procs,w,w);
  if(w.slot==='unknown'&&w.uptime)lineupElement(procs,'p','wrRolls','These timers identify the weapon effect. The hunt could not resolve which slot supplied it.');
  if(w.slot!=='unknown'){
    const unresolved=weaponRecordGroups.find(g=>g.family===w.family&&g.slot==='unknown'&&g.uptime);
    if(unresolved){
      const link=lineupElement(procs,'button','wrPeak','View uptime with an unresolved slot');
      link.type='button';link.onclick=()=>openWeaponRecord(unresolved);
    }
  }
  if(samplesOpen&&procs.querySelector('details'))procs.querySelector('details').open=true;
  renderWeaponRecordHunts(w);
}

function renderWeaponRecordHunts(w){
  const root=$('wrHunts'),open=new Set([...root.querySelectorAll('details[open]')].filter(d=>d.dataset.record===w.id).map(d=>d.dataset.hunt));
  root.replaceChildren();
  const order=$('wrHuntSort').value;
  const rank=order==='recent'?h=>h.date:weaponRecordOrders[order].value;
  for(const h of [...w.hunts].sort((a,b)=>compareValues(rank(a),rank(b),true)||(b.date??0)-(a.date??0))){
    const details=lineupElement(root,'details','wrHunt');details.dataset.hunt=h.id;details.dataset.record=w.id;
    const summary=lineupElement(details,'summary');
    const name=lineupElement(summary,'span','wrHuntName');
    lineupElement(name,'strong','',[...h.caves].join(' / '));
    const date=h.date==null?'Date unavailable':huntDateFormat.format(h.date);
    lineupElement(name,'small','',date+(h.partial?' · Partial damage':''));
    const metric=weaponRecordOrders[order];
    if(metric?.format||metric?.uptime)weaponValue(summary,metric.label,rank(h),metric.format||weaponPercent);
    else if(['damage','support','mana'].includes(order))weaponValue(summary,metric.label,rank(h));
    else weaponValue(summary,'Contributed DPS',contributedDps(h));
    const origin=metric?.origin;
    weaponValue(summary,origin?metric.label:'Total PPM',origin?triggerPpm(h,origin):recordPpm(h),weaponHistoryFormat);
    const content=lineupElement(details,'div','wrEvidence');
    function fill(){
      if(content.childElementCount)return;
      const calculation=weaponDpsCalculation(h);
      if(calculation)lineupElement(content,'p','wrRolls',calculation);
      if(h.restObservedMs>0)lineupElement(content,'p','wrRolls',weaponRestSummary(h));
      renderProcSection(content,h);
      renderWeaponUptime(content,h);
      for(const l of h.lines){
        const entry=lineupElement(content,'div','wrWielder');
        lineupElement(entry,'strong','',[l.actor,l.role&&l.role!=='Player'?l.role:null].filter(Boolean).join(' · '));
        lineupElement(entry,'span','',l.items.length?l.items.map(i=>rankWeapon(i).label).join(' / '):'Edition unrecorded');
        lineupElement(entry,'span','','Direct '+weaponHistoryFormat(l.hasDirect?l.direct:null)+' · Support '+weaponHistoryFormat(l.hasSupport?l.support:null)+' · Est. mana '+weaponHistoryFormat(l.manaDamage));
        for(const [label,p] of Object.entries(l.positions||{})){
          const order=p.turns?' · '+p.denied+' of '+p.turns+' turns lost · '+p.lost+' targets lost':'';
          lineupElement(entry,'span','wrActorProcs',label+' · '+weaponHistoryFormat(p.damage)+' credited'+order);
        }
        const counts=Object.keys(weaponTriggerNames).filter(k=>l.triggers[k]?.count!=null).map(k=>
          weaponTriggerNames[k]+' '+weaponHistoryFormat(l.triggers[k].count)+' ('+weaponHistoryFormat(triggerPpm(l,k))+' PPM)');
        if(counts.length)lineupElement(entry,'span','wrActorProcs',counts.join(' · '));
      }
      const link=lineupElement(content,'a','','Open full hunt →');
      link.href='#history/hunt/'+encodeURIComponent(h.id);
      link.addEventListener('click',()=>{$('wrDialog').close()});
    }
    details.ontoggle=()=>{if(details.open)fill()};
    if(open.has(h.id)){details.open=true;fill()}
  }
}
function setupWeaponRecords(){
  $('wrSearch').oninput=showWeaponRecordBoards;
  $('wrCave').onchange=updateWeaponRecordScope;
  $('wrSort').onchange=()=>{
    const order=$('wrSort').value;
    weaponRecordDescending=order!=='name';
    if(order==='bestPpm'||order==='bestDps'||order==='averageDps'||order==='dps'||order.startsWith('peak-')||weaponRecordOrders[order].format)weaponRecordRateColumn=order;
    else if(weaponRecordOrders[order].origin)weaponRecordRateColumn='peak-'+order;
    showWeaponRecordBoards();
  };
  $('wrAverage').onchange=()=>{
    $('wrSort').value=$('wrAverage').checked?'averageDps':'bestDps';
    $('wrSort').onchange();
  };
  $('wrDirection').onclick=()=>{weaponRecordDescending=!weaponRecordDescending;showWeaponRecordBoards()};
  $('wrHuntSort').onchange=()=>{
    const w=weaponRecordGroups.find(w=>w.id===weaponRecordSelection);
    if(w)renderWeaponRecordHunts(w);
  };
  $('wrDialog').addEventListener('close',()=>{
    if(!$('weapon-records').hidden&&document.activeElement===document.body){
      [...$('wrBoards').querySelectorAll('[data-record]')].find(b=>b.dataset.record===weaponRecordSelection)?.focus({preventScroll:true});
    }
  });
  $('refresh').addEventListener('click',refreshWeaponRecords);
  archiveCheckpoints.addEventListener('message',({data})=>{if(data?.changedHunts?.length)refreshWeaponRecords()});
}

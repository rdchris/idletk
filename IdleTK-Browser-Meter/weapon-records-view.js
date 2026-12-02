const weaponRecordCache='weapon-slot-records-v1';
const weaponRecordOrders={
  bestDamage:{label:'Best hunt',value:w=>w.bestDamage?recordDamage(w.bestDamage):null},
  bestPpm:{label:'Best PPM',value:w=>w.bestPpm?recordPpm(w.bestPpm):null},
  damage:{label:'Total damage',value:recordDamage},
  ppm:{label:'Total PPM',value:recordPpm}
};
let weaponRecordIndex=new Map(),weaponRecordGroups=[],weaponRecordRole='',weaponRecordSelection='';
let weaponRecordsBusy=false,weaponRecordsChanged=false;

async function refreshWeaponRecords(){
  if($('weapon-records').hidden)return;
  if(weaponRecordsBusy){weaponRecordsChanged=true;return}
  weaponRecordsBusy=true;
  try{
    const db=await archiveDB();
    const revisions=await weaponArchiveValues(db.transaction('huntRevisions').objectStore('huntRevisions'));
    const index=new Map();
    for(const meta of revisions){
      let entry=weaponRecordIndex.get(meta.id);
      if(!entry){
        const [saved]=await weaponArchiveValues(db.transaction('reviews').objectStore('reviews'),null,[weaponRecordCache,meta.id]);
        entry=saved;
      }
      if(entry?.revision!==meta.revision){
        if(!weaponRecordIndex.size)$('wrStatus').textContent='Indexing hunt '+(index.size+1)+' of '+revisions.length+'…';
        const record=summarizeWeaponRecordHunt(await rawWeaponHunt(meta.id));
        entry={id:[weaponRecordCache,meta.id],revision:meta.revision,record};
        await transact('reviews','readwrite',store=>store.put(entry));
      }
      index.set(meta.id,entry);
    }
    weaponRecordIndex=index;
    const caves=list([...index.values()].flatMap(e=>e.record.caves));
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
  const records=[...weaponRecordIndex.values()].map(e=>e.record).filter(r=>r.hunt&&(!cave||r.caves.includes(cave)));
  weaponRecordGroups=collectWeaponRecords(records,cave);
  const families=new Set(weaponRecordGroups.map(w=>w.family)).size;
  $('wrScope').textContent=countWeaponLabel(families,'weapon family','weapon families')+' across '+countWeaponLabel(records.length,'archived hunt')+(cave?' in '+cave:'');
  showWeaponRecordBoards();
  if($('wrDialog').open){
    const selected=weaponRecordGroups.find(w=>w.id===weaponRecordSelection);
    if(selected)showWeaponRecordDetails(selected);
    else $('wrDialog').close();
  }
}

function countWeaponLabel(n,one,many=one+'s'){return n.toLocaleString()+' '+(n===1?one:many)}
function weaponArt(parent,family){
  const frame=lineupElement(parent,'span','wrArt');
  frame.setAttribute('aria-hidden','true');
  const name=weaponHistoryName(family);
  frame.textContent=name.split(/\s+/).slice(0,2).map(word=>word[0]).join('');
  const icon=rankWeapon(family).icon||(Object.hasOwn(weaponData,family)?family:null);
  if(!icon)return;
  const img=document.createElement('img');
  img.alt='';img.onerror=()=>img.remove();img.src='weapon-icons/'+encodeURIComponent(icon)+'.png';
  frame.append(img);
}
function weaponValue(parent,label,value,format=archiveNumber){
  const cell=lineupElement(parent,'span','wrValue');
  lineupElement(cell,'small','',label);
  const number=lineupElement(cell,'strong','',format(value));
  number.title=weaponHistoryFormat(value);
  return cell;
}
function orderWeaponRecords(rows,order){
  const value=weaponRecordOrders[order].value;
  return rows.sort((a,b)=>compareValues(value(a),value(b),true)||compareValues(recordDamage(a),recordDamage(b),true)||
    weaponHistoryName(a.family).localeCompare(weaponHistoryName(b.family))||a.slot.localeCompare(b.slot));
}
function showWeaponRecordBoards(){
  const root=$('wrBoards'),roleBar=$('wrRoles'),query=$('wrSearch').value.trim().toLowerCase(),order=$('wrSort').value;
  const matches=orderWeaponRecords(weaponRecordGroups.filter(w=>!query||
    [weaponHistoryName(w.family),...Array.from(w.items,i=>rankWeapon(i).label)].some(name=>name.toLowerCase().includes(query))),order);
  const roles=Object.entries(weaponRecordRoles).filter(([key])=>key!=='unknown'||weaponRecordGroups.some(w=>w.slot==='unknown'));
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
  const high=selected[0],best=high&&weaponRecordOrders[order].value(high);
  hero.hidden=best==null;
  if(best!=null){
    const b=lineupElement(hero,'button','wrChampion');weaponArt(b,high.family);
    const caption=lineupElement(b,'span');
    lineupElement(caption,'small','',{bestDamage:'Highest hunt damage',bestPpm:'Highest hunt PPM',damage:'Most total damage',ppm:'Highest total PPM'}[order]);
    lineupElement(caption,'strong','',weaponHistoryName(high.family));
    lineupElement(caption,'span','',(order==='ppm'||order==='bestPpm'?weaponHistoryFormat(best)+' PPM':archiveNumber(best)+' damage')+' · '+weaponRecordRoles[high.slot]);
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
    head.setAttribute('aria-hidden','true');
    const peakPpm=order==='bestPpm';
    const columns=['Weapon',peakPpm?'Best hunt PPM':'Best hunt damage','Total damage','Contributed','Total PPM'];
    for(const title of columns)lineupElement(head,'span','',title);
    const ol=lineupElement(board,'ol','wrList');
    group.forEach((w,i)=>{
      const b=lineupElement(lineupElement(ol,'li'),'button','wrRow');b.type='button';b.dataset.record=w.id;
      const identity=lineupElement(b,'span','wrIdentity');
      lineupElement(identity,'span','wrRank',String(i+1).padStart(2,'0'));
      weaponArt(identity,w.family);
      const title=lineupElement(identity,'span','wrName');
      lineupElement(title,'strong','',weaponHistoryName(w.family));
      lineupElement(title,'small','',countWeaponLabel(w.hunts.length,'hunt')+(w.partial?' · Partial data':''));
      weaponValue(b,columns[1],peakPpm?weaponRecordOrders.bestPpm.value(w):weaponRecordOrders.bestDamage.value(w),peakPpm?weaponHistoryFormat:archiveNumber);
      weaponValue(b,columns[2],recordDamage(w));
      weaponValue(b,columns[3],w.hasSupport?w.support:null);
      weaponValue(b,columns[4],recordPpm(w),weaponHistoryFormat);
      b.onclick=()=>openWeaponRecord(w);
    });
  }
}

function openWeaponRecord(w){
  weaponRecordSelection=w.id;
  $('wrHuntSort').value=$('wrSort').value==='bestPpm'||$('wrSort').value==='ppm'?'ppm':'damage';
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
  weaponValue(metrics,'Best hunt damage',weaponRecordOrders.bestDamage.value(w));
  weaponValue(metrics,'Best hunt PPM',weaponRecordOrders.bestPpm.value(w),weaponHistoryFormat);
  const split=$('wrDamageSplit');split.replaceChildren();
  if(recordDamage(w)!==null){
    const bar=lineupElement(split,'div','wrBar');
    if(recordDamage(w)>0&&w.hasDirect&&w.hasSupport)lineupElement(bar,'span').style.width=(w.direct*100/recordDamage(w))+'%';
    else bar.hidden=true;
    lineupElement(split,'span','wrDirect','Direct '+weaponHistoryFormat(w.hasDirect?w.direct:null));
    lineupElement(split,'span','wrSupport','Contributed '+weaponHistoryFormat(w.hasSupport?w.support:null));
  }
  if(w.partial)lineupElement(split,'p','','Partial damage coverage. Totals include the damage retained in these hunts.');
  if(w.hasCounts){
    lineupElement(split,'p','',weaponHistoryFormat(w.natural)+' natural + '+weaponHistoryFormat(w.forced)+' forced procs'+
      (w.countMs>0?' · PPM uses '+weaponHistoryFormat(w.timedProcs)+' timed procs in '+weaponHistoryFormat(w.countMs/60000)+' wielder-minutes.':' · Timing unavailable.'));
  }
  renderWeaponRecordHunts(w);
}

function renderWeaponRecordHunts(w){
  const root=$('wrHunts'),open=new Set([...root.querySelectorAll('details[open]')].filter(d=>d.dataset.record===w.id).map(d=>d.dataset.hunt));
  root.replaceChildren();
  const order=$('wrHuntSort').value;
  const rank=order==='damage'?recordDamage:order==='ppm'?recordPpm:h=>h.date;
  for(const h of [...w.hunts].sort((a,b)=>compareValues(rank(a),rank(b),true)||(b.date??0)-(a.date??0))){
    const details=lineupElement(root,'details','wrHunt');details.dataset.hunt=h.id;details.dataset.record=w.id;
    const summary=lineupElement(details,'summary');
    const name=lineupElement(summary,'span','wrHuntName');
    lineupElement(name,'strong','',[...h.caves].join(' / '));
    const date=h.date==null?'Date unavailable':huntDateFormat.format(h.date);
    lineupElement(name,'small','',date+(h.partial?' · Partial damage':''));
    weaponValue(summary,'Damage',recordDamage(h));weaponValue(summary,'PPM',recordPpm(h),weaponHistoryFormat);
    const content=lineupElement(details,'div','wrEvidence');
    function fill(){
      if(content.childElementCount)return;
      for(const l of h.lines){
        const entry=lineupElement(content,'div','wrWielder');
        lineupElement(entry,'strong','',[l.actor,l.role&&l.role!=='Player'?l.role:null].filter(Boolean).join(' · '));
        lineupElement(entry,'span','',l.items.length?l.items.map(i=>rankWeapon(i).label).join(' / '):'Edition unrecorded');
        lineupElement(entry,'span','','Direct '+weaponHistoryFormat(l.hasDirect?l.direct:null)+' · Contributed '+weaponHistoryFormat(l.hasSupport?l.support:null));
        lineupElement(entry,'span','','Natural '+weaponHistoryFormat(l.hasCounts?l.natural:null)+' · Forced '+weaponHistoryFormat(l.hasCounts?l.forced:null)+' · '+(l.countMs>0?weaponHistoryFormat(l.countMs/60000)+' measured min':'Timing unavailable'));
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
  $('wrSort').onchange=showWeaponRecordBoards;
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

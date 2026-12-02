const weaponHistoryName=key=>damageItemNames.get(key)||readableItem(key);
const weaponHistoryCache=effective=>'weapon-history-v4'+(effective?'-effective':'');
let weaponHistoryRecords=[],weaponHistoryLoading=false,weaponHistoryDirty=false,weaponSelection='',weaponDetailRequest=0;

function weaponArchiveValues(store,index,range){
  return new Promise((resolve,reject)=>{
    const q=(index?store.index(index):store).getAll(range);
    q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
  });
}
async function rawWeaponHunt(hunt,effective=hideOverkill){
  const db=await archiveDB();
  return (await weaponArchiveValues(db.transaction('runs').objectStore('runs'),'hunt',hunt)).map(row=>displayRun(row,effective));
}
async function refreshWeaponHistory(){
  if($('weapon-data').hidden)return;
  if(weaponHistoryLoading){weaponHistoryDirty=true;return}
  weaponHistoryLoading=true;
  const effective=hideOverkill,cache=weaponHistoryCache(effective);
  try{
    const db=await archiveDB();
    const tx=db.transaction(['huntRevisions','reviews']);
    const [revisions,cached]=await Promise.all([
      weaponArchiveValues(tx.objectStore('huntRevisions')),
      weaponArchiveValues(tx.objectStore('reviews'),null,IDBKeyRange.bound([cache],[cache,[]]))]);
    const byHunt=new Map(cached.map(c=>[c.id[1],c])),records=[];
    let done=0;
    for(const meta of revisions){
      let entry=byHunt.get(meta.id);
      if(entry?.revision!==meta.revision){
        if(!weaponHistoryRecords.length)$('weaponStatus').textContent='Reading archived hunts · '+(done+1)+' of '+revisions.length;
        const rows=await rawWeaponHunt(meta.id,effective);
        entry={id:[cache,meta.id],revision:meta.revision,records:summarizeWeaponHunt(rows)};
        await transact('reviews','readwrite',s=>s.put(entry));
      }
      records.push(...entry.records);done++;
    }
    if(effective!==hideOverkill)return;
    weaponHistoryRecords=records;
    const caves=list(records.map(r=>r.cave));
    options($('weaponCave'),caves.map(c=>[c,c]),'All caves');
    chooseWeaponCave();
  }catch(e){$('weaponStatus').textContent='Could not read weapon history. '+e.message}
  finally{
    weaponHistoryLoading=false;
    if(weaponHistoryDirty){weaponHistoryDirty=false;refreshWeaponHistory()}
  }
}
function weaponScope(){
  return weaponHistoryRecords.filter(r=>!$('weaponCave').value||r.cave===$('weaponCave').value);
}
function chooseWeaponCave(){
  const hunts=new Map(weaponScope().sort((a,b)=>b.date-a.date).map(r=>[r.hunt,
    new Date(r.date).toLocaleString()+' · '+r.cave+' · '+r.hunt.slice(0,8)]));
  options($('weaponHunt'),[...hunts],'All hunts');
  showWeaponHistory();
}
const weaponRate=(amount,ms,scale)=>ms>0?amount*scale/ms:null;
const weaponHistoryFormat=n=>Number.isFinite(n)?n.toLocaleString(undefined,{maximumFractionDigits:2}):'—';
const weaponDps=n=>Number.isFinite(n)?archiveNumber(n):'—';
const weaponPercent=n=>Number.isFinite(n)?weaponHistoryFormat(n)+'%':'—';
const weaponHistoryColumns=[
  ['Weapon',w=>weaponHistoryName(w.family)],['Cave',w=>w.cave],['Hunts',w=>w.hunts],
  ['Whole-hunt DPS',w=>weaponRate(w.fullDamage,w.fullMs,1000),weaponDps],
  ['Recorded DPS',w=>weaponRate(w.direct+w.support,w.covered,1000),weaponDps],
  ['Damage coverage',w=>weaponRate(w.covered,w.ms,100),weaponPercent],
  ['Observed min',w=>w.observed/60000],['Natural',w=>w.hasCounts?w.natural:null],
  ['Forced eruptions',w=>w.hasCounts?w.forced:null],['Activations/min',w=>weaponRate(w.natural+w.forced,w.countMs,60000)],
  ['Eligible bag rolls',w=>w.bagReadings?w.rolls:null],['Bag natural success',w=>weaponRate(w.bagNatural,w.rolls,100),weaponPercent],
  ['Debuff uptime',w=>weaponRate(w.up,w.polled,100),weaponPercent]
];
function selectedWeaponRecords(){
  const hunt=$('weaponHunt').value;
  return weaponScope().filter(r=>!hunt||r.hunt===hunt);
}
function showWeaponHistory(){
  const records=selectedWeaponRecords(),query=$('weaponFind').value.trim().toLowerCase();
  const rows=combineWeaponHistory(records).filter(w=>
    [weaponHistoryName(w.family),...w.items.map(item=>rankWeapon(item).label)].some(name=>name.toLowerCase().includes(query)));
  const initial=(a,b)=>compareValues(weaponHistoryColumns[3][1](a),weaponHistoryColumns[3][1](b),true)||
    compareValues(weaponHistoryColumns[4][1](a),weaponHistoryColumns[4][1](b),true)||a.family.localeCompare(b.family)||a.cave.localeCompare(b.cave);
  sortedBy('weapon-history',rows,weaponHistoryColumns.map(c=>c[1]),initial);
  const root=$('weaponResults');root.replaceChildren();
  const count=new Set(records.map(r=>r.hunt)).size;
  $('weaponStatus').textContent=count?count+' archived hunt'+(count===1?'':'s')+' · '+rows.length+' matching weapon and cave records.':'No archived hunts in this selection.';
  const selected=rows.find(w=>w.id===weaponSelection);
  if(!selected){weaponSelection='';$('weaponDetails').hidden=true;weaponDetailRequest++}
  if(!rows.length)return;
  const table=lineupElement(root,'table'),head=table.createTHead().insertRow(),body=table.createTBody();
  for(const [label] of weaponHistoryColumns)lineupElement(head,'th','',label);
  for(const w of rows){
    const tr=body.insertRow();
    for(const [i,[,value,display]] of weaponHistoryColumns.entries()){
      const cell=tr.insertCell(),v=value(w);
      if(i===0){
        const button=lineupElement(cell,'button','',v);
        button.type='button';button.setAttribute('aria-controls','weaponDetails');
        button.onclick=()=>{weaponSelection=w.id;showWeaponDetails(w,records);$('weaponDetailsTitle').focus()};
        button.dataset.weapon=w.id;
      }else cell.textContent=display?display(v):typeof v==='string'?v:weaponHistoryFormat(v);
      if(Number.isFinite(v))cell.title=v.toLocaleString(undefined,{maximumFractionDigits:3});
    }
  }
  sortableTable(table,{key:'weapon-history',initial:{col:3,desc:true},descending:weaponHistoryColumns.map((_,i)=>i).slice(2),refresh:showWeaponHistory});
  if(selected)showWeaponDetails(selected,records);
}

function weaponMechanics(family,hasEruption){
  const def=weaponData[family],curse={tainted_blade:12,cursed_blade:21,corrupted_blade:24,forsaken_blade:27}[family];
  const ordinary={
    winter_scepter:'Winter’s Spite strikes eligible enemies throughout the room for 8% of the wielder’s max vita plus 20% of max mana. It adds +8 enemy AC for 30 seconds. Another natural application refreshes the shared break.',
    destiny_spear:'Spear Trap strikes throughout the room for 60% of max mana. Ordinary survivors stay pinned for 2.5 seconds and can take adjacent Hyun Moo Spite hits. A surviving boss takes up to three 35%-mana bleed ticks.',
    spectral_leaf:'The wielder grants each recruit up to three 25%-mana swing charges for eight seconds. A new application refreshes the shared charges. A player wielder also strikes for 60% of max mana with a 12% adjacent splash and banks two more strikes.',
    sevenleaf_sword:'Death’s Door executes a non-boss at or below 35% vita. Otherwise its hit uses 160% max mana with a 12% non-boss max-vita floor.'
  }[family]||def?.summary||(curse?'A successful 4% roll spends mana to apply +'+curse+' enemy AC for ten seconds.':'The archive has no verified ordinary effect description for this item.');
  const extra={winter_scepter:'The eruption deals damage only. It neither applies nor refreshes Winter’s Spite.',
    destiny_spear:'Pin and boss bleed require a natural trap.',spectral_leaf:'Its weapon hit uses 150% mana with a 10.5% non-boss floor. It grants no Leaf charges.',
    sevenleaf_sword:'Its weapon hit uses 160% mana with a 12% non-boss floor. The execute requires a natural activation.'}[family]||'The ordinary effect’s status, charges and other riders require an ordinary activation.';
  const fired=eruptionWeapons.has(family)||hasEruption;
  const staff=personalProcStaves.has(family)?' This proc is available to players. Recruits receive the staff’s rare gear bonus.':'';
  return {natural:(def?.chance?'Base roll '+weaponPercent(100*def.chance)+' · '+weaponHistoryFormat(def.icdMs/1000)+' s rest. ':'')+ordinary+staff,
    forced:fired?'One damage hit per eligible living enemy within ten tiles of the wielder, including diagonals. The game uses the stronger of the weapon’s Overcharge hit and the common hit (75% mana or 30% max vita, with an 8% non-boss max-vita floor). '+extra:
    def||curse?'This effect has no damage Overcharge. Retribution can still reset a recruit’s ordinary weapon cooldown.':'Overcharge eligibility is unknown for this item.'};
}

function weightedWeaponMedian(points,index){
  const ordered=points.toSorted((a,b)=>a[index]-b[index]);
  const total=ordered.reduce((sum,p)=>sum+p[2],0);
  if(!total)return null;
  let seen=0;
  for(const [i,p] of ordered.entries()){
    seen+=p[2];
    if(Math.abs(seen-total/2)<1e-8&&i+1<ordered.length)return (p[index]+ordered[i+1][index])/2;
    if(seen>=total/2)return p[index];
  }
}
async function showWeaponDetails(w,records){
  const token=++weaponDetailRequest,root=$('weaponDetails');root.hidden=false;
  $('weaponDetailsTitle').textContent=weaponHistoryName(w.family)+' · '+w.cave;
  const rule=weaponMechanics(w.family,w.forced>0);
  $('weaponNatural').textContent=rule.natural;$('weaponOvercharge').textContent=rule.forced;
  const items=[...new Set(w.items.map(item=>rankWeapon(item).label))].join(' · ')||'Edition unrecorded';
  $('weaponEditions').textContent=items+(w.slots.length?' ('+w.slots.join(', ')+')':'');
  $('weaponCredit').textContent='Recorded direct DPS '+weaponDps(weaponRate(w.direct,w.covered,1000))+
    ' · Support DPS '+weaponDps(weaponRate(w.support,w.covered,1000))+' · '+w.fullHunts+' of '+w.hunts+' hunts with full damage coverage.';
  $('weaponUptime').textContent=w.polled?'Debuff active for '+weaponHistoryFormat(w.up/60000)+' of '+weaponHistoryFormat(w.polled/60000)+' polled minutes with this weapon present.':'No attributable debuff interval was recorded.';
  const bags=$('weaponBagStats');bags.replaceChildren();
  if(w.bagReadings)metricTable(bags,['Bag observed min','Natural','Overcharges','Activations/min','Eligible natural rolls','Natural success'],[[
    weaponHistoryFormat(w.bagMs/60000),w.bagNatural,w.bagForced,weaponHistoryFormat(weaponRate(w.bagNatural+w.bagForced,w.bagMs,60000)),w.rolls,weaponPercent(weaponRate(w.bagNatural,w.rolls,100))]]);
  const target=$('weaponTriggers');target.textContent='Reading trigger details…';
  const samples=new Map(),procs=new Map();
  try{
    for(const rec of records.filter(r=>r.cave===w.cave&&r.weapons.some(([key])=>key===w.family))){
      const rows=await rawWeaponHunt(rec.hunt);
      if(token!==weaponDetailRequest)return;
      for(const row of rows){
        if(caveLabel(row.room,row.cave)!==w.cave)continue;
        const stats=weaponHistoryStats(row);
        function trigger(groups,origin,item){
          const family=historyWeaponKey(item),proc=historyWeaponKey(row.weaponCheck?.key);
          if((family===proc?historyWeaponKey(row.weapon)||family:family)!==w.family)return;
          const key=JSON.stringify([row.actor,origin]);
          if(!groups.has(key))groups.set(key,{actor:row.actor,origin,points:[],damage:0,count:0,linked:0});
          return groups.get(key);
        }
        for(const [key,p] of Object.entries(stats?.procs||{})){
          const [origin,item]=key.split('|');if(!item)continue;
          const isPoet=row.role==='Player'||row.player===row.actor||(!row.player&&isSoniaName(row.actor));
          const forcedName=isPoet?'Overcharge':row.role||(row.lineup||'').split(' / ').includes(row.actor)?'Retribution':'Forced eruption';
          const t=trigger(procs,origin==='forced'?forcedName:'Natural',item);
          if(!t)continue;
          if(Number.isFinite(p.damage)){t.damage+=p.damage;t.hasDamage=true}
          if(Number.isFinite(p.casts)){t.count+=p.casts;t.hasCasts=true}
        }
        for(const [key,s] of Object.entries(stats?.activations||{})){
          const [origin,item]=key.split('|');if(!item)continue;
          const t=trigger(samples,origin,item);
          if(!t)continue;
          t.count+=s.count||0;t.linked+=s.linked||0;
          const points=(s.points||[]).filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
          for(const [targets,damage] of points)t.points.push([targets,damage,s.linked/points.length]);
        }
      }
    }
    target.replaceChildren();
    if(procs.size)metricTable(target,['Character','Weapon trigger','Activations','Directly attributed damage'],
      [...procs.values()].map(t=>[t.actor,t.origin,t.hasCasts?t.count:'—',t.hasDamage?weaponHistoryFormat(t.damage):'—']));
    if(samples.size)metricTable(target,['Character','Sample trigger','Direct-hit samples / activations','Median unique targets','Median direct damage'],
      [...samples.values()].map(t=>[t.actor,t.origin,t.linked+' / '+t.count,weaponHistoryFormat(weightedWeaponMedian(t.points,0)),weaponHistoryFormat(weightedWeaponMedian(t.points,1))]));
    if(!procs.size&&!samples.size)target.textContent='This selection has no named trigger details.';
  }catch(e){if(token===weaponDetailRequest)target.textContent='Could not read trigger details. '+e.message}
}
function setupWeaponHistory(){
  $('weaponBack').onclick=()=>{[...$('weaponResults').querySelectorAll('[data-weapon]')].find(b=>b.dataset.weapon===weaponSelection)?.focus()};
  $('weaponCave').onchange=chooseWeaponCave;$('weaponHunt').onchange=showWeaponHistory;$('weaponFind').oninput=showWeaponHistory;
  $('refresh').addEventListener('click',refreshWeaponHistory);
  archiveCheckpoints.addEventListener('message',({data})=>{if(data?.changedHunts?.length)refreshWeaponHistory()});
}

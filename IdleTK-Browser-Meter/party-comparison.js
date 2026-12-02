const compositionMetrics = [
  ['Damage','mean','Sentry DMG/min'], ['Damage','median','Median DMG/min'],
  ['Damage','low','Lowest DMG/min'], ['Damage','high','Highest DMG/min'],
  ['Damage','sentryDps','Sentry DPS'], ['Damage','standardDps','Total DPS'], ['Damage','partyDamage','Party damage'],
  ['Damage','perMana','Sentry DPS per 1M mana'],
  ['Experience and kills','xp','Kill XP'], ['Experience and kills','rate','XP/hour with charms'],
  ['Experience and kills','rankRate','XP/hour without charms'], ['Experience and kills','killCount','Kills'], ['Experience and kills','kills','Kills/min'],
  ['Time and loot','ms','Hunt duration','time'], ['Time and loot','sentryMs','Sentry time','time'],
  ['Time and loot','sentryPct','Sentry time %','percent'], ['Time and loot','debuffPct','Debuff uptime','percent'], ['Time and loot','gatheredGold','Gold gathered'],
  ['Time and loot','ambers','Amber drops'], ['Activity','count','Matching hunts'], ['Activity','ended','Last hunted','date']
];

function compositionRoster(gear, models = new Map()) {
  const mainHand = gear.equipped.find(([slot]) => String(slot)==='0');
  const leader = {name:gear.player, role:'Player', items:[mainHand?.[1]??'Unarmed'],
    bagItems:gear.bag.map(([id]) => id)};
  const builds = new Map(gear.build?.at(-1)?.map(([actor,role]) => [actor,role]));
  return [leader,...gear.recruits.map(([actor,weapon]) => ({name:actor,role:builds.get(actor) ?? models.get(actor)?.role,items:[weapon]}))]
    .map(member => ({...member,portrait:models.get(member.name)?.portrait}));
}

function compositionReadings(hunt,segments) {
  const rooms=[...segments.values()];
  const killCount=rooms.length && rooms.every(room=>Number.isFinite(room.kills))?
    rooms.reduce((sum,room)=>sum+room.kills,0):null;
  const kills=Number.isFinite(killCount)&&hunt.ms>0?killCount*60000/hunt.ms:null;
  const partyDamage=Number.isFinite(hunt.standardDps)&&hunt.ms>0?hunt.standardDps*hunt.ms/1000:null;
  const debuffPct=hunt.mobDebuffs?.observedMs>0?100*hunt.mobDebuffs.anyMs/hunt.mobDebuffs.observedMs:null;
  return {standardDps:hunt.standardDps,sentryCap:hunt.sentryCap,xp:hunt.xp,rate:hunt.rate,rankRate:hunt.rankRate,kills,killCount,partyDamage,debuffPct,
    ms:hunt.ms,sentryMs:hunt.sentryMs,sentryPct:hunt.sentryPct,gatheredGold:hunt.gatheredGold,ambers:hunt.ambers};
}

function compositionScores(group, hunts) {
  const {mean,median,low,high,samples,ended}=group;
  const readings=samples.map(s=>hunts.get(s.id));
  const normalized=samples.map(({rate,mana},i)=>{
    const cap=readings[i]?.sentryCap??mana;
    return Number.isFinite(rate)&&cap>0?rate/60*1e6/cap:null;
  });
  const result={mean,median,low,high,ended,count:group.matches,
    sentryDps:Number.isFinite(mean)?mean/60:null,
    perMana:normalized.every(Number.isFinite)?normalized.reduce((sum,n)=>sum+n,0)/samples.length:null};
  for(const [,key] of compositionMetrics) {
    if(Object.hasOwn(result,key))continue;
    // Keep the same denominator for every comparable metric, and preserve a recorded zero.
    result[key]=readings.every(h=>Number.isFinite(h?.[key]))?
      readings.reduce((sum,h)=>sum+h[key],0)/readings.length:null;
  }
  return result;
}

function compositionBagLabel(items) {
  return [...items].sort().map(id=>rankWeapon(id).label).join(' + ')||'No active relic';
}

function compositionSetupFields(roster) {
  const [leader,...recruits]=roster;
  return new Map([[leader.name+' · Main hand',rankWeapon(leader.items[0]).label],
    ['Active bag',compositionBagLabel(leader.bagItems)],
    ...recruits.map(member=>[member.name+' · Weapon',rankWeapon(member.items[0]).label])]);
}

function createCompositionComparison() {
  const scope=$('compositionScope'),metric=$('compositionMetric'),order=$('compositionOrder');
  const controls=$('compositionControls'),body=$('compositionBody'),status=$('compositionStatus');
  const sideA=$('compositionA'),sideB=$('compositionB');
  const metricByKey=new Map(compositionMetrics.map(m=>[m[1],m]));
  let category;
  for(const [section,key,label] of compositionMetrics){
    if(category?.label!==section){category=document.createElement('optgroup');category.label=section;metric.append(category)}
    category.append(new Option(label,key));
  }
  let source,contexts,entries=[], art, token=0, selectedScope, pickA, pickB;
  let column='mean',descending=true;
  const profileCache=new Map();
  const dateFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
  const decimal=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
  function display(value,type){
    if(!Number.isFinite(value))return '—';
    if(type==='date')return dateFormat.format(value);
    if(type==='time')return comparisonDuration(value);
    if(type==='percent')return decimal.format(value)+'%';
    return archiveNumber(value);
  }
  function difference(value,base,type){
    if(!Number.isFinite(value)||!Number.isFinite(base))return '—';
    const delta=value-base,sign=delta>0?'+':delta<0?'−':'';
    if(type==='percent')return sign+decimal.format(Math.abs(delta))+' pp';
    return sign+display(Math.abs(delta),type)+(base?' ('+sign+decimal.format(100*Math.abs(delta)/Math.abs(base))+'%)':'');
  }
  function reference(group){return group.samples.length===loadoutWindow && Number.isFinite(group.mean)}
  function setupLabel(entry){
    const [leader,...recruits]=entry.roster.map(m=>m.name+' · '+rankWeapon(m.items[0]).label);
    return [leader+' · Bag: '+compositionBagLabel(entry.roster[0].bagItems),...recruits].join(' / ');
  }
  function addDetail(parent,term,value) {
    lineupElement(parent,'dt','',term);lineupElement(parent,'dd','',value);
  }
  function describe(value) {
    if(Array.isArray(value))return value.map(describe).join(', ');
    if(value&&typeof value==='object')return Object.entries(value).map(([k,v])=>k+' '+describe(v)).join(' · ');
    return String(value).replaceAll('_',' ');
  }
  function buildFields(gear){
    const fields=new Map();
    if(!gear.build)return fields;
    const [,role,level,ascension,baseMana,baseVita,casts,rules,recruits]=gear.build;
    if(role&&Number.isFinite(level)&&Number.isFinite(ascension))fields.set(gear.player,role+' · Level '+level+' · Ascension '+ascension);
    if(gear.mode)fields.set('Hunt mode',gear.mode);
    if(Number.isFinite(gear.mana)&&Number.isFinite(gear.vita))fields.set('Equipped pools',format(gear.mana)+' mana · '+format(gear.vita)+' vita');
    const itemText=(id,work)=>rankWeapon(id).label+(work&&Object.keys(work).length?' ('+describe(work)+')':'');
    for(const [slot,id,work] of gear.equipped)fields.set(String(slot)==='0'?'Main hand':'Gear slot '+slot,itemText(id,work));
    fields.set('Active bag',gear.bag.map(([id,work])=>itemText(id,work)).join(' · ')||'Empty');
    if(Number.isFinite(baseMana)&&Number.isFinite(baseVita))fields.set('Base pools',format(baseMana)+' mana · '+format(baseVita)+' vita');
    if(casts?.length)fields.set('Autocasts',casts.map(([id,...settings])=>{
      const rank=settings.at(-1)??settings[0];
      return rankWeapon(id).label+(rank?' '+rank:'');
    }).join(' · '));
    if(rules)fields.set('Target priority',[...rules.map(id=>targetRuleLabels.get(id)||id),'Nearest'].join(' → '));
    for(const [actor,actorRole,skills,training] of recruits) {
      const equipment=gear.recruits.find(([name])=>name===actor)?.[2]||{};
      const items=Object.entries(equipment).map(([slot,id])=>[slot,typeof id==='string'?id:id?.framePrefix??id?.family])
        .filter(([,id])=>id).map(([slot,id])=>slot+' · '+rankWeapon(id).label);
      fields.set(actor+' · '+actorRole,[skills.map(([s,rank,disabled])=>rankWeapon(s).label+(rank?' '+rank:'')+(disabled?' (off)':'')).join(' / '),...items,training?'Training · '+describe(training):''].filter(Boolean).join(' · ')||'No active skills');
    }
    return fields;
  }
  function renderRoster(root, entry){
    const {group,roster}=entry;
    const [leader,...recruits]=roster;
    const stage=lineupElement(root,'div','archivePartyStage compositionStage');
    const room=archiveRoomScene(art,group.samples[0].id).room;
    if(room)stage.style.setProperty('--cave-ground','url("'+room.ground+'")');
    const members=[{...leader,bagItems:undefined},...recruits];
    renderHuntParty(stage,{members},profileCache,'DPS',{compact:true});
    const bag=lineupElement(stage,'div','compositionBag');
    lineupElement(bag,'span','',leader.name+'’s bag');
    bag.append(soniaBagBadge(leader.bagItems));
  }

  function renderCard(side, entry, score){
    const root=$('compositionCard'+side);
    const wasOpen=root.querySelector('details')?.open;
    root.replaceChildren();
    if(!entry){lineupElement(root,'p','archiveRankMethod','Waiting for a second composition in these hunt conditions.');return}
    const {group}=entry;
    renderRoster(root,entry);
    const values=lineupElement(root,'div','compositionCardScore');
    const [,key,label,type]=score;
    lineupElement(values,'strong','',display(entry.scores[key],type));
    lineupElement(values,'span','',label);
    lineupElement(values,'small','','Latest '+group.samples.length+' of '+group.matches+' matching hunts · '+dateFormat.format(group.ended));
    const details=lineupElement(root,'details','archivePastRuns compositionDetails');
    details.open=!!wasOpen;
    lineupElement(details,'summary','','Sampled hunts');
    if(entry.fields.size){
      lineupElement(details,'h4','','Latest sampled hunt build');
      const loadout=lineupElement(details,'dl');
      for(const [term,value] of entry.fields)addDetail(loadout,term,value);
    }
    const list=lineupElement(details,'ol');
    for(const sample of group.samples){
      const item=lineupElement(list,'li'),link=lineupElement(item,'a','archiveXpLink',dateFormat.format(sample.ended));
      link.href='#history/hunt/'+encodeURIComponent(sample.id);
      item.append(' · '+display(sample.rate)+' Sentry DMG/min');
    }
  }

  function render(){
    if(!entries.length)return;
    const a=entries.find(e=>e.group.key===pickA), b=entries.find(e=>e.group.key===pickB);
    const categoryMetric=metricByKey.get(metric.value);
    const score=categoryMetric[0]==='Activity'?metricByKey.get('mean'):categoryMetric;
    renderCard('A',a,score);renderCard('B',b,score);
    const [,key,label,type]=score;
    const diff=$('compositionDifference');
    diff.hidden=!b;
    if(b) {
      diff.replaceChildren();
      lineupElement(diff,'strong','','B − A');
      const value=lineupElement(diff,'b','',difference(b.scores[key],a.scores[key],type));
      if(Number.isFinite(b.scores[key])&&Number.isFinite(a.scores[key]))value.dataset.direction=b.scores[key]>a.scores[key]?'up':b.scores[key]<a.scores[key]?'down':'even';
      lineupElement(diff,'span','',label+(Math.min(a.scores.count,b.scores.count)<loadoutWindow?' · Partial sample':''));
    }
    const changes=$('compositionChanges');
    changes.hidden=!b;
    if(b){
      const left=compositionSetupFields(a.roster), right=compositionSetupFields(b.roster);
      const terms=[...new Set([...left.keys(),...right.keys()])].filter(k=>left.get(k)!==right.get(k));
      changes.querySelector('summary').textContent='Setup differences ('+terms.length+')';
      const rows=changes.querySelector('tbody');rows.replaceChildren();
      for(const term of terms){
        const row=rows.insertRow();lineupElement(row,'th','',term).scope='row';
        row.insertCell().textContent=left.get(term)??'—';row.insertCell().textContent=right.get(term)??'—';
      }
    }
    // Switching metric families changes the visible columns, while the primary score and baseline stay explicit.
    const columns=compositionMetrics.filter(m=>m[0]===categoryMetric[0] && !['ended','count'].includes(m[1]));
    if(!columns.length)columns.push(score);
    const table=$('compositionRankTable');
    const headers=[['setup','Party composition'],['count','Hunts'],...columns.map(([,k,l,t])=>[k,l,t]),['change','Δ vs A'],['ended','Last hunted','date']];
    const hasValue=n=>Number.isFinite(n);
    const read=(entry,field)=>{
      if(field==='setup')return entry.label;
      if(field==='change')return hasValue(entry.scores[key])&&hasValue(a.scores[key])?entry.scores[key]-a.scores[key]:null;
      return entry.scores[field];
    };
    const sorted=[...entries].sort((x,y)=>compareValues(read(x,column),read(y,column),descending)||y.group.ended-x.group.ended||x.label.localeCompare(y.label));
    const thead=table.tHead,tbody=table.tBodies[0];thead.replaceChildren();tbody.replaceChildren();
    const head=thead.insertRow();
    for(const [field,caption] of headers){
      const th=lineupElement(head,'th');th.scope='col';
      if(field===column)th.setAttribute('aria-sort',descending?'descending':'ascending');
      const button=lineupElement(th,'button','sortColumn',caption);
      button.type='button';button.title='Sort by '+caption;button.setAttribute('aria-label',button.title);
      button.onclick=()=>{
        descending=column===field?!descending:field!=='setup';
        column=field;
        if(metricByKey.has(field))metric.value=field;
        order.value=descending?'desc':'asc';render();
        [...thead.querySelectorAll('button')].find(el=>el.textContent===caption)?.focus();
      };
    }
    for(const entry of sorted){
      const row=tbody.insertRow();
      if(entry===a)row.className='recentLatest';
      else if(entry===b)row.className='recentWinner';
      const heading=lineupElement(row,'th');heading.scope='row';
      renderRoster(heading,entry);
      if(entry.variant)lineupElement(heading,'small','',entry.variant);
      const actions=lineupElement(heading,'div','archiveHuntActions');
      for(const side of ['A','B']){
        const selected=side==='A'?entry===a:entry===b;
        const button=lineupElement(actions,'button','',selected?'Setup '+side:'Set '+side);
        button.type='button';button.disabled=selected||entries.length===1;
        button.setAttribute('aria-label','Set '+entry.label+' as setup '+side);
        button.onclick=()=>choose(side,entry.group.key);
      }
      for(const [field,,kind] of headers.slice(1)){
        const value=read(entry,field),cell=row.insertCell();
        cell.textContent=field==='change'?(entry===a?'Baseline':difference(entry.scores[key],a.scores[key],type)):
          display(value,kind);
        if(typeof value==='number'&&kind!=='date')cell.title=format(value);
      }
    }
  }

  function choose(side,key){
    if(side==='A'){if(pickB===key)pickB=pickA;pickA=key}
    else {if(pickA===key)pickA=pickB;pickB=key}
    sideA.value=pickA;sideB.value=pickB;render();
  }
  sideA.onchange=()=>choose('A',sideA.value);
  sideB.onchange=()=>choose('B',sideB.value);
  metric.onchange=()=>{column=metric.value;descending=order.value==='desc';render()};
  order.onchange=()=>{descending=order.value==='desc';render()};

  async function load(){
    const version=++token;
    const groups=contexts.get(selectedScope);
    body.hidden=true;status.hidden=false;status.textContent='Reading composition averages…';
    const hunts=new Map(),models=new Map(), ids=groups.flatMap(g=>g.samples.map(s=>s.id));
    try{
      const [layers]=await Promise.all([loadCaveArt([groups[0].cave]),visitHuntSummaries((hunt,segments)=>{
        if(hunt.excluded||!hunt.complete)return;
        hunts.set(hunt.id,compositionReadings(hunt,segments));models.set(hunt.id,hunt.models);
      },true,{ids,includeExcluded:false})]);
      if(version!==token)return;
      const next=groups.map(group=>({group,fields:buildFields(group.gear),roster:compositionRoster(group.gear,models.get(group.samples[0].id)),
        scores:compositionScores(group,hunts)}));
      await loadLineupProfiles(next.map(e=>e.roster),profileCache);
      if(version!==token)return;
      entries=next;art=layers.get(groups[0].cave);
      const labels=new Map();
      for(const entry of entries){entry.label=setupLabel(entry);labels.set(entry.label,(labels.get(entry.label)||0)+1)}
      const duplicate=new Map();
      for(const entry of entries){
        if(labels.get(entry.label)>1){
          const n=(duplicate.get(entry.label)||0)+1;duplicate.set(entry.label,n);
          entry.variant='Variant '+n;
          entry.label+=' · '+entry.variant;
        }
      }
      const idsPresent=new Set(groups.map(g=>g.key));
      if(!idsPresent.has(pickA))pickA=(groups.find(reference)||groups[0]).key;
      if(!idsPresent.has(pickB)||pickB===pickA)pickB=(groups.find(g=>g.key!==pickA&&reference(g))||groups.find(g=>g.key!==pickA))?.key;
      for(const [select,chosen] of [[sideA,pickA],[sideB,pickB]]){
        select.replaceChildren(...entries.map(e=>new Option(e.label,e.group.key)));
        if(!chosen)select.replaceChildren(new Option('Awaiting another setup',''));
        select.value=chosen||'';select.disabled=entries.length<2;
      }
      render();status.hidden=true;body.hidden=false;
    }catch{
      if(version===token){source=null;status.textContent='Could not read the composition comparison. Open this tab again to retry.'}
    }
  }
  scope.onchange=()=>{selectedScope=scope.value;load()};
  return function update(groups){
    if(source===groups)return;
    source=groups;token++;
    contexts=Map.groupBy([...groups.values()],compositionScope);
    controls.hidden=!contexts.size;
    if(!contexts.size){
      body.hidden=true;status.hidden=false;status.textContent='Waiting for the first completed hunt with a verified setup.';
      return;
    }
    scope.replaceChildren(...Array.from(contexts,([key,[g]])=>new Option(g.cave+' · '+g.player,key)));
    if(!contexts.has(selectedScope))selectedScope=contexts.keys().next().value;
    scope.value=selectedScope;
    load();
  };
}


// Runs in the game scene. All deadlines use the Phaser clock, including while paused.
function readWeaponTimers(scene,weaponInfo,debuffs) {
  const player=scene?.player, now=scene?.time?.now;
  if (!player || !Number.isFinite(now) || !scene.sys.isActive() || scene._mapLoadFailed) return null;
  const rows=[];
  function add(actor,slot,cfg,item,readyAt,state,passive=false) {
    if (!cfg?.key) return;
    const key=cfg.key;
    rows.push({key,item:item||key,label:cfg.label||'',owner:actor.name,slot,passive,
      rest:Number.isFinite(readyAt)?Math.max(0,readyAt-now):null,
      active:key==='spectral_leaf' && state?.leafCharges>0 ? Math.max(0,state.leafUntil-now)||0 : 0,
      charges:key==='zinte_club' ? state?.zinteCharges??0 : null,
      lowVita:key==='white_moon_axe' && actor.currentHp<actor.maxHp*.25});
  }
  if (player.alive) {
    const held=weaponInfo?.(scene,player);
    const relics=player._bagBoonLegendaries?.()||[];
    const bag=relics.filter(r=>r.wproc);
    for (const [i,state] of (player._procSlots||[]).entries()) {
      if (!state?.cfg) continue;
      const current=state.key===state.cfg.key;
      const relic=i && bag[i-1]?.wproc.key===state.cfg.key ? bag[i-1] : null;
      add(player,i?'Bag '+(relic?relics.indexOf(relic)+1:i):'Main hand',state.cfg,i?relic?.def?.identifier:held?.item,
        current?state.readyAt:null,current?state:null);
    }
    if (player._curseBlade && held?.key && !rows.some(row=>row.slot==='Main hand')) {
      add(player,'Main hand',held,held.item,0,null);
      rows[rows.length-1].needsMana=player.mana<player._curseBlade.mana;
    }
    const hands={luck_amulet:'Lucky break',hand_drum:'War drum',spirit_mask:'Turned curse',
      daemon_heart:'Second heart',lurid_eye:'Dread gaze',steel_bracelet:'Iron grip'};
    for(const [key,label] of Object.entries(hands)){
      if(!player._vortexFx?.has?.(key))continue;
      const item=[4,5].map(i=>player.equipment?.[i]).map(piece=>typeof piece==='string'?piece:piece?.identifier)
        .find(id=>id?.includes(key));
      const end=key==='daemon_heart'?player._heartReadyAt:key==='luck_amulet'?player._luckReadyAt:null;
      add(player,'Worn hand',{key,label},item,end,null,true);
    }
    if (held?.passive) add(player,'Main hand',held,held.item,null,null,true);
    for (const relic of relics) if (relic.wpass && !relic.wproc)
      add(player,'Bag',relic.wpass,relic.def?.identifier,null,null,true);
  }
  for(const row of rows){
    if(row.owner!==player.name)continue;
    const end=row.key==='ceremonial_blade'?player._shadowSelfUntil:row.key==='luck_amulet'?player._luckyUntil:null;
    if(end>now)row.active=end-now;
  }
  for (const actor of scene._troopAllies||[]) {
    if (!actor?._isRecruit || !actor._alive) continue;
    const cfg=actor._weaponProc||actor._weaponPassive;
    if (cfg) add(actor,'Recruit',cfg,weaponInfo?.(scene,actor)?.item,actor._weaponProcReadyAt,
      actor._procState,!actor._weaponProc);
  }
  const frame=debuffs?.read(scene);
  for (const [key,end] of Object.entries(frame?.buffEnds||{})) {
    if (!(end>now)) continue;
    const matches=rows.filter(row=>row.key===key);
    const owners=frame.buffSlotEnds?.[key];
    for (const row of matches) {
      const slot=row.slot==='Recruit'?'recruit':row.slot==='Main hand'?'main':'bag';
      const peers=matches.filter(other=>(other.slot.startsWith('Bag')?'Bag':other.slot)===(row.slot.startsWith('Bag')?'Bag':row.slot));
      const expiry=owners ? (peers.length===1?owners[slot]:0) : matches.length===1?end:0;
      if (expiry>now) row.active=Math.max(row.active,expiry-now);
    }
  }
  const room=String(scene._mapId||'')+'|'+String(scene._sentryRoomTick?(scene._sentryReturnMapId||'Sentry'):'');
  return {now,room,rows};
}

function weaponTimerStatus(row) {
  if(row.slot==='Worn hand'&&row.active>0)return {state:'active',label:'Lucky streak',remaining:row.active};
  if(row.slot==='Worn hand'&&row.rest>0)return {state:'rest',label:row.key==='daemon_heart'?'Heart recovering':'Streak resting',remaining:row.rest};
  if(row.passive)return {state:'active',label:'Passive effect'};
  if(row.active>0)return {state:'active',label:'In effect',remaining:row.active};
  if(row.rest>0)return {state:'rest',label:'Resting',remaining:row.rest};
  if(row.lowVita)return {state:'waiting',label:'Needs 25% vita'};
  if(row.needsMana)return {state:'waiting',label:'Needs mana'};
  if(row.rest===null)return {state:'waiting',label:'Timer unavailable'};
  if(row.charges!==null&&row.charges<7)return {state:'waiting',label:'Charging'};
  return {state:'ready',label:'Ready to roll'};
}

// Confirm a new status across polls. Keep updating the countdown while its
// status agrees, and use a neutral reading if the samples keep disagreeing.
function confirmWeaponTimer(history,row,now){
  const reading=weaponTimerStatus(row);
  if(history.confirmed&&now-history.confirmedAt>=2000)history.confirmed=null;
  if(history.confirmed?.label===reading.label){
    history.pending=null;
  }else{
    if(history.pending?.label!==reading.label||now-history.pending.lastAt>1500){
      history.pending={label:reading.label,since:now};
    }
    history.pending.lastAt=now;
    if(now-history.pending.since<750)return history.confirmed??null;
  }
  history.confirmed={...reading,row};
  history.confirmedAt=now;
  history.pending=null;
  return history.confirmed;
}

function weaponTimerCard(row) {
  const weapon=rankWeapon(row.item);
  const card=rankElement('li','weaponTimer');
  card.title=row.owner+' · '+row.slot+' · '+weapon.label;
  const sprite=rankElement('span','weaponTimerArt');
  const icon=weapon.icon||(row.key && rankWeapon(row.key).icon);
  sprite.append(weaponImage(weapon,icon));
  const body=rankElement('div','weaponTimerBody');
  body.append(rankElement('small','',row.owner+' · '+row.slot),rankElement('strong','',weapon.label));
  body.append(rankElement('span'),rankElement('b','weaponTimerStatus'));
  const face=rankElement('img','loadoutFace');
  face.alt='';
  card.append(face,sprite,body);
  return card;
}

function updateWeaponTimerCard(card,row,reading){
  const state=reading?.state??'waiting', label=reading?.label??'Checking timer…';
  const status=reading?.remaining>0?label+' · '+Math.ceil(reading.remaining/1000)+'s':label;
  const detail=[row.label];
  const confirmed=reading?.row;
  if(confirmed&&confirmed.charges!==null)detail.push(confirmed.charges+'/8 charges');
  if(confirmed?.active>0&&confirmed.rest>0)detail.push('Rest '+Math.ceil(confirmed.rest/1000)+'s');
  const body=card.lastElementChild;
  if(card.dataset.state!==state)card.dataset.state=state;
  setText(body.children[2],detail.filter(Boolean).join(' · '));
  setText(body.children[3],status);
  if(body.children[2].title!==body.children[2].textContent)body.children[2].title=body.children[2].textContent;
}

// Group by wielder and effect family. Multiple slots can share the same credited hits.
function huntWeaponReadings(rows,analysis,equipped,ms,restTotals) {
  const entries=new Map();
  function entry(owner,key) {
    const family=tierFamily(key),id=JSON.stringify([owner,family]);
    if (!entries.has(id)) entries.set(id,{owner,family,direct:0,support:0,natural:0,forced:0,passive:false});
    return entries.get(id);
  }
  for(const reading of restTotals?.values()||[])Object.assign(entry(reading.owner,reading.family),reading);
  for (const row of equipped||[]) entry(row.owner,row.key).passive=row.passive;
  for (const row of rows) {
    // Leaf swings identify a recipient. Provider credit is recorded separately.
    const source=row.skill!=='Leaf charge'&&tierWeaponBucket(row.skill);
    if (source) entry(row.actor,source.id)[source.support?'support':'direct']+=row.damage;
  }
  for (const [owner,{procs,bags,activations}] of analysis) {
    for (const [family,e] of weaponActorEvidence({actor:owner,stats:{procs,bags,activations}})) {
      const reading=entry(owner,family);
      reading.natural=e.natural;
      reading.forced=e.forced;
    }
  }
  return [...entries.values()].map(r=>{
    const total=r.direct+r.support,casts=r.natural+r.forced;
    return {...r,total,dps:ms>0?total*1000/ms:null,ppm:ms>0&&(!r.passive||casts)?casts*60000/ms:null};
  }).sort((a,b)=>b.total-a.total||a.owner.localeCompare(b.owner)||a.family.localeCompare(b.family));
}

// Count only cooldown time confirmed by the earlier deadline. A new roll
// between polls starts contributing at its first observed resting frame.
function observeWeaponRest(totals,previous,frame) {
  const slots=new Map(),families=new Map(),archive=new Map();
  const dt=previous&&frame.now-previous.now;
  for(const row of frame.rows){
    if(row.passive||!Number.isFinite(row.rest))continue;
    const id=JSON.stringify([row.owner,row.slot,row.key,row.item]);
    slots.set(id,row.rest);
    if(!(dt>0&&dt<=3000)||!previous.slots.has(id))continue;
    const family=tierFamily(row.key),key=JSON.stringify([row.owner,family]);
    const rest=Math.min(dt,previous.slots.get(id));
    families.set(key,Math.max(families.get(key)||0,rest));
    if(!totals.has(key))totals.set(key,{owner:row.owner,family,restMs:0,observedMs:0});
    const slot=row.slot==='Main hand'?'main':row.slot==='Recruit'?'recruit':'bag';
    const itemFamily=historyWeaponKey(row.item);
    const archiveKey=JSON.stringify([row.owner,itemFamily||family,slot]);
    if(!archive.has(archiveKey))archive.set(archiveKey,{owner:row.owner,family:itemFamily||family,slot,items:new Set(),restMs:0,observedMs:dt});
    const reading=archive.get(archiveKey);
    if(itemFamily)reading.items.add(row.item);
    // Copies in the same slot group share a clock. Keep the union of their rests.
    reading.restMs=Math.max(reading.restMs,rest);
  }
  for(const [key,rest] of families){
    const reading=totals.get(key);
    reading.restMs+=rest;
    reading.observedMs+=dt;
  }
  for(const reading of archive.values())recordWeaponRest(reading);
  return {now:frame.now,slots};
}

function partyWeaponSummary(party,rows){
  const slots=rows.map(row=>{
    const weapon=rankWeapon(row.item);
    return {owner:row.owner,slot:row.slot,item:row.item,label:weapon.label,hasTimer:true,key:row.key,
      icon:weapon.icon||rankWeapon(row.key).icon};
  });
  const summary=[];
  for(const member of party){
    const items=[member.item,...(recordedBagItems(member,true)||[])];
    items.forEach((item,index)=>{
      if(!item)return;
      const weapon=rankWeapon(item);
      const match=slots.findIndex(row=>row.owner===member.name&&row.slot.startsWith('Bag')===Boolean(index)&&
        (row.item===item||weapon.name===rankWeapon(row.item).name));
      summary.push(match>=0?slots.splice(match,1)[0]:{
        owner:member.name,slot:index?'Bag '+index:'Held',item,label:weapon.label,icon:weapon.icon
      });
    });
  }
  return [...summary,...slots];
}

function loadoutWeaponLine({owner,slot,label,hasTimer,icon,item},member){
  const line=rankElement('span','arcWeapon');
  line.toggleAttribute('data-has-timer',!!hasTimer);
  line.title=owner+' · '+slot+' · '+label;
  if(!hasTimer){
    const art=member?rankElement('span','loadoutWeaponIcons'):line;
    if(member){
      const portrait=rankElement('img','loadoutFace');
      portrait.alt='';
      updateLoadoutFace(portrait,owner,member);
      art.append(portrait);
    }
    art.append(weaponImage(rankWeapon(item),icon));
    if(member)line.append(art);
  }
  const description=member?rankElement('span','loadoutWeaponLabel'):line;
  description.append(rankElement('b','',owner+' · '+(slot.startsWith('Bag')?slot+' · ':'')),document.createTextNode(label));
  if(member)line.append(description);
  return line;
}

function groupLoadoutMembers(party,weapons){
  const members=new Map(party.map(({name,role,face})=>[name,{name,role,face,weapons:[]}]));
  for(const weapon of weapons){
    if(!members.has(weapon.owner))members.set(weapon.owner,{name:weapon.owner,weapons:[]});
    members.get(weapon.owner).weapons.push(weapon);
  }
  return [...members.values()];
}

function updateLoadoutFace(portrait,name,member={}){
  const fallback=rosterClassIcon(name,member);
  const source=member.face||fallback;
  if(portrait.dataset.source===source&&portrait.dataset.fallback===fallback)return;
  portrait.dataset.source=source;
  portrait.dataset.fallback=fallback;
  portrait.onerror=member.face?()=>{portrait.onerror=null;portrait.src=fallback}:null;
  portrait.src=source;
}

function minimalLoadoutMember(member){
  const {name,weapons}=member;
  const line=rankElement('span','loadoutMember');
  line.title=[name,...weapons.map(({slot,label})=>slot+' · '+label)].join(' · ');
  const portrait=rankElement('img','loadoutFace');
  portrait.alt=name;
  updateLoadoutFace(portrait,name,member);
  line.append(portrait,rankElement('span','loadoutMemberName',name));
  for(const {item,icon,slot,label} of weapons){
    const equipped=rankElement('span','loadoutWeapon');
    equipped.title=slot+' · '+label;
    const graphic=weaponImage(rankWeapon(item),icon);
    graphic.alt=label;
    equipped.append(graphic,rankElement('span','loadoutWeaponName',label));
    line.append(equipped);
  }
  return line;
}

function weaponTimerKey({owner,slot,item,key}){
  return JSON.stringify([owner,slot,item,key]);
}

function detailedLoadoutMember(member,cards){
  const group=rankElement('li','detailedLoadoutMember');
  const identity=rankElement('div','loadoutIdentity');
  const face=rankElement('img','loadoutFace');
  face.alt='';
  updateLoadoutFace(face,member.name,member);
  identity.append(face,rankElement('strong','',member.name));
  group.append(identity);
  if(!member.weapons.length){
    group.append(rankElement('small','loadoutEmpty','No weapon recorded'));
    return group;
  }
  const weapons=rankElement('ul','memberWeaponRows');
  weapons.setAttribute('aria-label',member.name+' weapons');
  for(const weapon of member.weapons){
    const row=weapon.hasTimer?cards.get(weaponTimerKey(weapon)).element:weaponTimerCard(weapon);
    const body=row.lastElementChild;
    setText(body.firstElementChild,weapon.slot);
    weapons.append(row);
  }
  group.append(weapons);
  return group;
}

function bindWeaponTimers() {
  const panel=$('weaponTimers'),list=$('weaponTimerList'),message=$('weaponTimerMessage');
  const widget=$('legendaryPanel'),body=$('weaponHuntStats'),simple=$('simpleWeapons');
  let busy=false,lastStats='',lastLoadout='',previous=null;
  let displayGeneration,lastSeen=0,acceptedSlots=null,pendingSlots=null;
  const cards=new Map();
  function visible() {
    return !document.hidden&&!widget.closest('[hidden],[data-panel-minimized]');
  }
  function display(rows,now) {
    const note=!ready?'Connect to IdleTK to see your weapons.':!rows?'Waiting for the game scene.':!rows.length?'No active legendary weapons.':'';
    const hunt=snapshot(false);
    const damage=damageView(hunt.rows,'Outgoing',widgetExcludesOverkill(widget.id));
    const readings=huntWeaponReadings(damage.rows,huntAnalysis,rows,hunt.elapsed,live.weaponRest);
    const number=n=>Number.isFinite(n)?displayValue(n):'—';
    const lines=readings.map(r=>[rankWeapon(r.family).label,r.owner,number(r.total),number(r.direct),
      number(r.support),number(r.dps),r.passive&&!r.natural?'—':r.natural,r.passive&&!r.forced?'—':r.forced,
      Number.isFinite(r.ppm)?r.ppm.toFixed(1):'—',r.observedMs?effectDuration(r.restMs):'—',effectShare(r.restMs,r.observedMs)]);
    const statsKey=JSON.stringify([lines,note]);
    if (lastStats!==statsKey) {
      lastStats=statsKey;
      body.replaceChildren(...lines.map(values=>{
        const tr=document.createElement('tr');
        for (const value of values) tr.insertCell().textContent=value;
        return tr;
      }));
    }
    const party=displayedParty();
    const loadout=partyWeaponSummary(party,rows||[]);
    const mode=widget.dataset.viewMode;
    const minimal=mode==='minimal',normal=mode==='simple',detailed=!minimal&&!normal;
    const members=normal?new Map(party.map(member=>[member.name,member])):null;
    const entries=minimal||detailed?groupLoadoutMembers(party,loadout):loadout;
    const faces=normal?party.map(({name,role,face})=>[name,role,face]):null;
    const key=JSON.stringify([mode,entries,faces,note]);
    setText(message,note);
    message.hidden=!note;
    const seen=new Set();
    for(const row of rows||[]){
      const key=weaponTimerKey(row);
      let card=cards.get(key);
      if(!card){
        card={element:weaponTimerCard(row)};
        cards.set(key,card);
      }
      if(normal)updateLoadoutFace(card.element.firstElementChild,row.owner,members.get(row.owner));
      updateWeaponTimerCard(card.element,row,confirmWeaponTimer(card,row,now));
      seen.add(key);
    }
    for(const [key,card] of cards)if(!seen.has(key)){card.element.remove();cards.delete(key)}
    if(key!==lastLoadout){
      lastLoadout=key;
      if(detailed){
        simple.replaceChildren();
        list.replaceChildren(...entries.map(member=>detailedLoadoutMember(member,cards)));
      }else{
        simple.replaceChildren(...entries.map(minimal?minimalLoadoutMember:
          weapon=>loadoutWeaponLine(weapon,members.get(weapon.owner)||{})));
        if(!entries.length)simple.textContent=note||'Waiting for party loadout.';
        const timers=(rows||[]).map(row=>{
          const element=cards.get(weaponTimerKey(row)).element;
          setText(element.lastElementChild.firstElementChild,row.owner+' · '+row.slot);
          return element;
        });
        list.replaceChildren(...timers);
      }
    }
  }
  function unavailable(){
    if(!visible())return;
    pendingSlots=null;
    if(!cards.size)display(null);
    for(const card of cards.values()){
      card.pending=null;
      if(performance.now()-lastSeen<=4000)continue;
      card.confirmed=null;
      const {element}=card;
      setText(element.lastElementChild.children[2],'');
      setText(element.lastElementChild.children[3],'Awaiting reading');
      if(element.dataset.state!=='waiting')element.dataset.state='waiting';
    }
  }
  async function refresh() {
    if (busy) return;
    if(displayGeneration!==generation){
      displayGeneration=generation;acceptedSlots=pendingSlots=null;
      lastSeen=0;display(null);
    }
    if (!ready||!activeCave) {
      acceptedSlots=pendingSlots=null;
      previous=null;
      if(visible())display(null);
      return;
    }
    const token=generation,epoch=roomEpoch,segment=segmentId,room=context,capture=live;
    const sameCapture=()=>ready&&activeCave&&generation===token&&roomEpoch===epoch&&segmentId===segment&&context===room&&live===capture;
    busy=true;
    try {
      const expression='(()=>{const t=globalThis['+JSON.stringify(tag)+'];return ('+readWeaponTimers.toString()+')(t?.scene?.(),t?.weaponInfo,'+(visible()?'t?.debuffs':'null')+')})()';
      const reply=await cmd('Runtime.evaluate',{expression,returnByValue:true});
      const frame=reply.result?.value;
      if(sameCapture()&&frame?.room===room&&Number.isFinite(frame.now)&&Array.isArray(frame.rows)){
        const prior=previous?.capture===capture&&previous.segment===segment&&previous.epoch===epoch&&previous.token===token?previous:null;
        previous={...observeWeaponRest(capture.weaponRest??=new Map(),prior,frame),capture,segment,epoch,token};
        if(visible()){
          const slots=JSON.stringify(frame.rows.map(r=>[r.owner,r.slot,r.item,r.key]).sort());
          if(!prior||slots!==acceptedSlots){
            for(const card of cards.values())card.pending=null;
          }
          if(acceptedSlots===null||slots===acceptedSlots||slots===pendingSlots){
            acceptedSlots=slots;pendingSlots=null;lastSeen=performance.now();display(frame.rows,lastSeen);
          }else pendingSlots=slots;
        }
      }else{
        previous=null;unavailable();
      }
    } catch {previous=null;unavailable()}
    finally {busy=false}
  }
  panel.addEventListener('toggle',refresh);
  new MutationObserver(refresh).observe(widget,{attributes:true,attributeFilter:['data-view-mode','data-panel-minimized']});
  setInterval(refresh,500);
}
bindWeaponTimers();

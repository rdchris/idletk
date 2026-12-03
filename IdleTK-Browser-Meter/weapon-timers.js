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
      add(player,i?'Bag '+i:'Main hand',state.cfg,i?relic?.def?.identifier:held?.item,
        current?state.readyAt:0,current?state:null);
    }
    if (player._curseBlade && held?.key && !rows.some(row=>row.slot==='Main hand')) {
      add(player,'Main hand',held,held.item,0,null);
      rows[rows.length-1].needsMana=player.mana<player._curseBlade.mana;
    }
    if (held?.passive) add(player,'Main hand',held,held.item,null,null,true);
    for (const relic of relics) if (relic.wpass && !relic.wproc)
      add(player,'Bag',relic.wpass,relic.def?.identifier,null,null,true);
  }
  for (const actor of scene._troopAllies||[]) {
    if (!actor?._isRecruit || !actor._alive) continue;
    const cfg=actor._weaponProc||actor._weaponPassive;
    if (cfg) add(actor,'Recruit',cfg,weaponInfo?.(scene,actor)?.item,actor._weaponProcReadyAt,
      actor._procState,!actor._weaponProc);
  }
  const frame=debuffs?.read(scene);
  for (const [name,end] of Object.entries({...frame?.ends,...frame?.buffEnds})) {
    if (!(end>now)) continue;
    const key=name.startsWith('Spear Trap ·')?'destiny_spear':name==='Sect Zap · Drench'?'staff_of_elements':name;
    const matches=rows.filter(row=>row.key===key);
    const owners=frame.buffSlotEnds?.[name]||frame.slotEnds?.[name];
    for (const row of matches) {
      const slot=row.slot==='Recruit'?'recruit':row.slot==='Main hand'?'main':'bag';
      const peers=matches.filter(other=>(other.slot.startsWith('Bag')?'Bag':other.slot)===(row.slot.startsWith('Bag')?'Bag':row.slot));
      const expiry=owners ? (peers.length===1?owners[slot]:0) : matches.length===1?end:0;
      if (expiry>now) row.active=Math.max(row.active,expiry-now);
    }
  }
  return rows;
}

function weaponTimerCard(row) {
  const seconds=ms=>Math.ceil(ms/1000)+'s';
  const resting=row.rest>0;
  const waiting=row.lowVita||row.needsMana||(row.charges!==null&&row.charges<7);
  const state=row.passive||row.active>0?'active':resting?'rest':waiting||row.rest===null?'waiting':'ready';
  const status=row.passive?'Passive effect':row.active>0?'In effect · '+seconds(row.active):
    resting?'Resting · '+seconds(row.rest):row.lowVita?'Needs 25% vita':row.needsMana?'Needs mana':
    waiting?'Charging':row.rest===null?'Timer unavailable':'Ready to roll';
  const weapon=rankWeapon(row.item), family=rankWeapon(row.key);
  const card=rankElement('li','weaponTimer');
  card.dataset.state=state;
  const sprite=rankElement('span','weaponTimerArt');
  const icon=weapon.icon||family.icon;
  if (icon) {
    const img=document.createElement('img');
    img.alt='';img.src='weapon-icons/'+icon+'.png';sprite.append(img);
  } else sprite.append(lootIcon(null,row.item));
  const body=rankElement('div','weaponTimerBody');
  body.append(rankElement('small','',row.owner+' · '+row.slot),rankElement('strong','',weapon.label));
  const detail=[row.label];
  if (row.charges!==null) detail.push(row.charges+'/8 charges');
  if (row.active>0 && resting) detail.push('Rest '+seconds(row.rest));
  body.append(rankElement('span','',detail.filter(Boolean).join(' · ')),rankElement('b','weaponTimerStatus',status));
  card.append(sprite,body);
  return card;
}

function bindWeaponTimers() {
  const panel=$('weaponTimers'),list=$('weaponTimerList'),message=$('weaponTimerMessage');
  let timer,busy=false,last='';
  function display(rows) {
    const note=!ready?'Connect to IdleTK to see your weapons.':!rows?'Waiting for the game scene.':!rows.length?'No active legendary weapons.':'';
    const signature=note+JSON.stringify(rows,(key,value)=>['rest','active'].includes(key)&&value!==null?Math.ceil(value/1000):value);
    if (signature===last) return;
    last=signature;message.textContent=note;message.hidden=!note;list.replaceChildren(...(rows||[]).map(weaponTimerCard));
  }
  async function refresh() {
    if (!panel.open || document.hidden || panel.closest('[hidden]') || busy) return;
    if (!ready) {display(null);return}
    const token=generation,epoch=roomEpoch;
    busy=true;
    try {
      const expression='(()=>{const t=globalThis['+JSON.stringify(tag)+'];return ('+readWeaponTimers.toString()+')(t?.scene?.(),t?.weaponInfo,t?.debuffs)})()';
      const reply=await cmd('Runtime.evaluate',{expression,returnByValue:true});
      if (panel.open) display(token===generation&&epoch===roomEpoch?reply.result?.value:null);
    } catch {if (panel.open) display(null)}
    finally {busy=false}
  }
  panel.addEventListener('toggle',()=>{
    clearInterval(timer);
    display(null);
    if (panel.open) {refresh();timer=setInterval(refresh,500)}
  });
}
bindWeaponTimers();

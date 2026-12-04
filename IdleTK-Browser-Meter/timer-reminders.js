const timerTotemKey='timer-show-waking-totem';
const timerAlertsKey='timer-completion-alerts';
const timerIgnoreKey='timer-ignored-skills';
const timerCatalogKey='timer-known-skills';
// Unmodified client atlas frames: effect-113_8, effect-164_3 and effect-93_6.
const timerCastFrames=new Map([[113,'icons/spell-tornado.png'],[164,'icons/spell-inspire.png'],[93,'icons/spell-spite.png']]);

function timerSkillIds(key){
  try{
    const list=JSON.parse(localStorage.getItem(key));
    return Array.isArray(list)?list.filter(id=>typeof id==='string'):[];
  }catch{return []}
}
function timerSkillName(id){
  return id.replace(/_(poet|rogue|warrior|mage)$/,'').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
}

function updateTimerReminders(reading){
  const skills=reading?.skills;
  if(Array.isArray(skills)){
    const catalog=JSON.stringify([...new Set([...timerSkillIds(timerCatalogKey),...skills.map(s=>s.id)])].sort());
    if(localStorage.getItem(timerCatalogKey)!==catalog)localStorage.setItem(timerCatalogKey,catalog);
  }
  const ignored=new Set(timerSkillIds(timerIgnoreKey));
  const manual=(skills||[]).filter(s=>!s.auto&&!ignored.has(s.id)).sort((a,b)=>a.id.localeCompare(b.id));
  const requests=new Set();
  const totem=localStorage.getItem(timerTotemKey)==='false'?null:reading?.totem;
  const frame={mage:0,rogue:1,poet:2,warrior:3}[totem?.role];
  const flags=[];
  if(totem&&Number.isInteger(frame))flags.push({id:'totem',type:'totem'+(totem.on?'':' crossed'),label:'Waking Totem '+(totem.on?'on':'off')});
  for(const {id,effectId} of manual){
    const name=timerSkillName(id);
    const liveFrame=effectSpriteFor(effectId??id,requests);
    const image=liveFrame||timerCastFrames.get(effectId);
    flags.push({id,type:'manualSpell',label:name+' · Auto off',image,name,effectId,live:!!liveFrame});
  }
  requestEffectSprites(requests);
  const state=JSON.stringify([frame,flags.map(({id,type,label,effectId,live})=>[id,type,label,effectId,live])]);
  for(const rail of document.querySelectorAll('.timerFlags')){
    if(rail.dataset.state===state)continue;
    rail.dataset.state=state;
    rail.hidden=!flags.length;
    const focused=rail.contains(document.activeElement)?document.activeElement.dataset.flag:null;
    rail.replaceChildren();
    for(const {id,type,label,image,name} of flags){
      const icon=document.createElement('span');
      icon.className='timerFlag '+type;
      icon.dataset.flag=id;
      icon.tabIndex=0;
      icon.setAttribute('role','img');
      icon.setAttribute('aria-label',label);
      if(type==='manualSpell'){
        if(image){
          const art=document.createElement('img');art.alt='';art.src=image;icon.append(art);
        }else{
          icon.classList.add('spellNameOnly');
          icon.textContent=name;
        }
      }else icon.style.setProperty('--totem-offset',(-frame*28-3)+'px');
      const tip=document.createElement('span');
      tip.className='timerFlagTip';tip.textContent=label;
      tip.setAttribute('aria-hidden','true');
      icon.append(tip);
      rail.append(icon);
      if(focused===id)icon.focus({preventScroll:true});
    }
  }
}

document.addEventListener('DOMContentLoaded',()=>{
  const totem=document.getElementById('showTimerTotem'),choices=document.getElementById('timerSkillChoices');
  const alerts=document.getElementById('showTimerAlerts');
  if(!totem||!choices||!alerts)return;
  alerts.onchange=()=>localStorage.setItem(timerAlertsKey,String(alerts.checked));
  function sync(){
    alerts.checked=localStorage.getItem(timerAlertsKey)!=='false';
    totem.checked=localStorage.getItem(timerTotemKey)!=='false';
    const ids=timerSkillIds(timerCatalogKey);
    const ignored=new Set(timerSkillIds(timerIgnoreKey));
    choices.replaceChildren();
    if(!ids.length)choices.textContent='Connect the meter with autocast skills unlocked to choose skills.';
    for(const id of ids){
      const label=document.createElement('label'),input=document.createElement('input');
      input.type='checkbox';input.checked=!ignored.has(id);input.value=id;
      label.append(input,' '+timerSkillName(id));choices.append(label);
    }
  }
  choices.addEventListener('change',({target})=>{
    const ignored=new Set(timerSkillIds(timerIgnoreKey));
    if(target.checked)ignored.delete(target.value);else ignored.add(target.value);
    localStorage.setItem(timerIgnoreKey,JSON.stringify([...ignored]));
  });
  totem.onchange=()=>localStorage.setItem(timerTotemKey,String(totem.checked));
  window.addEventListener('storage',event=>{
    if(!event.key||[timerCatalogKey,timerTotemKey,timerIgnoreKey,timerAlertsKey].includes(event.key))sync();
  });
  sync();
});

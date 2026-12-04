const timerTotemKey='timer-show-waking-totem';
const timerIgnoreKey='timer-ignored-skills';
const timerCatalogKey='timer-known-skills';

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
    const catalog=JSON.stringify(skills.map(s=>s.id).sort());
    if(localStorage.getItem(timerCatalogKey)!==catalog)localStorage.setItem(timerCatalogKey,catalog);
  }
  const ignored=new Set(timerSkillIds(timerIgnoreKey));
  const manual=(skills||[]).filter(s=>!s.auto&&!ignored.has(s.id)).map(s=>timerSkillName(s.id)).sort();
  const totem=localStorage.getItem(timerTotemKey)==='false'?null:reading?.totem;
  const frame={mage:0,rogue:1,poet:2,warrior:3}[totem?.role];
  for(const rail of document.querySelectorAll('.timerFlags')){
    const flags=[];
    if(totem&&Number.isInteger(frame))flags.push(['totem'+(totem.on?'':' crossed'),'Waking Totem '+(totem.on?'on':'off')]);
    if(manual.length)flags.push(['skills crossed','Skills on Manual: '+manual.join(', ')]);
    const state=JSON.stringify([flags,frame]);
    if(rail.dataset.state===state)continue;
    rail.dataset.state=state;
    rail.hidden=!flags.length;
    const focused=rail.contains(document.activeElement)?document.activeElement.classList[1]:null;
    rail.replaceChildren();
    for(const [type,label] of flags){
      const icon=document.createElement('span');
      icon.className='timerFlag '+type;
      icon.tabIndex=0;
      icon.setAttribute('role','img');
      icon.setAttribute('aria-label',label);
      const tip=document.createElement('span');
      tip.className='timerFlagTip';tip.textContent=label;tip.hidden=true;
      tip.setAttribute('aria-hidden','true');
      icon.append(tip);
      if(type.startsWith('totem'))icon.style.setProperty('--totem-offset',(-frame*28-3)+'px');
      rail.append(icon);
      if(focused&&icon.classList.contains(focused))icon.focus({preventScroll:true});
    }
  }
}

document.addEventListener('DOMContentLoaded',()=>{
  const totem=document.getElementById('showTimerTotem'),choices=document.getElementById('timerSkillChoices');
  if(!totem||!choices)return;
  function sync(){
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
    if(!event.key||[timerCatalogKey,timerTotemKey,timerIgnoreKey].includes(event.key))sync();
  });
  sync();
});

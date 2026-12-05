const timerTotemKey='timer-show-waking-totem';
const timerAlertsKey='timer-completion-alerts';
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

// Polls can land between scenes. Confirm a changed skill list on two scene
// readings, rather than counting timer redraws as additional observations.
let skillSnapshot=null,pendingSkillState=null,skillSession=null;
function observeAutoSkills(reading,session){
  if(session!==skillSession){
    skillSession=session;skillSnapshot=null;pendingSkillState=null;
  }
  if(!Array.isArray(reading?.skills))return;
  const skills=reading.skills.map(({id,auto})=>({id,auto})).sort((a,b)=>a.id.localeCompare(b.id));
  const next={skills,totem:reading.totem};
  const signature=JSON.stringify(next);
  if(!skillSnapshot||signature===pendingSkillState)skillSnapshot=next;
  pendingSkillState=signature;
}

function updateTimerReminders(reading){
  const skills=reading?.skills;
  if(Array.isArray(skills)){
    const catalog=JSON.stringify([...new Set([...timerSkillIds(timerCatalogKey),...skills.map(s=>s.id)])].sort());
    if(localStorage.getItem(timerCatalogKey)!==catalog)localStorage.setItem(timerCatalogKey,catalog);
  }
  const ignored=new Set(timerSkillIds(timerIgnoreKey));
  const rail=document.getElementById('autoSkillReadings');
  if(!rail)return;
  const totem=localStorage.getItem(timerTotemKey)==='false'?null:reading?.totem;
  const state=JSON.stringify([skills,totem?.on,[...ignored],timerSkillIds('timer-reviewed-skills')]);
  if(rail.dataset.state===state)return;
  rail.dataset.state=state;
  const reviewed=new Set(timerSkillIds('timer-reviewed-skills'));
  const controls=[];
  if(totem)controls.push(skillChip('Waking Totem',totem.on));
  for(const {id,auto} of skills||[]){
    if(!auto&&ignored.has(id))continue;
    const chip=skillChip(timerSkillName(id),auto);
    {
      chip.classList.toggle('unreviewed',!reviewed.has(id));
      if(!reviewed.has(id))chip.append(action('Acknowledge',()=>{
        reviewed.add(id);localStorage.setItem('timer-reviewed-skills',JSON.stringify([...reviewed]));
      }));
      if(!auto)chip.append(action('Hide',()=>{
        ignored.add(id);localStorage.setItem(timerIgnoreKey,JSON.stringify([...ignored]));
      }));
    }
    controls.push(chip);
  }
  rail.replaceChildren(...controls);
  if(!controls.length)rail.textContent=skills?'No visible auto skills.':'Waiting for skill readings.';
  const restore=document.getElementById('restoreAutoSkills');
  restore.hidden=!ignored.size;
  restore.onclick=()=>{localStorage.setItem(timerIgnoreKey,'[]');updateTimerReminders(reading)};
  function skillChip(name,on){
    const chip=document.createElement('span');chip.className='arcSkill';
    chip.textContent=name+' · Auto '+(on?'on':'off');return chip;
  }
  function action(label,callback){
    const button=document.createElement('button');button.type='button';button.textContent=label;
    button.onclick=()=>{callback();updateTimerReminders(reading)};return button;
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

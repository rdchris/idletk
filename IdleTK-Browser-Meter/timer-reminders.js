const timerTotemKey='timer-show-waking-totem';
const legacyTimerAlertsKey='timer-completion-alerts';
const timerCompletionEffectKey='timer-completion-effect';
const timerDreamweaverKey='timer-show-dreamweaver';
const timerCompletionEffects=new Map([
  ['pixel-burst','Pixel burst'],['rune-sweep','Rune sweep'],['wisp-pulse','Wisp pulse'],['off','Off']
]);

function readHuntCompletionPreferences(){
  const saved=localStorage.getItem(timerCompletionEffectKey);
  const fallback=localStorage.getItem(legacyTimerAlertsKey)==='false'?'off':'pixel-burst';
  return {
    effect:timerCompletionEffects.has(saved)?saved:fallback,
    dreamweaver:localStorage.getItem(timerDreamweaverKey)!=='false'
  };
}

function bindHuntCompletionSettings(){
  const effect=document.getElementById('timerCompletionEffect');
  const dreamweaver=document.getElementById('showTimerDreamweaver');
  if(!effect||!dreamweaver)return;
  effect.replaceChildren(...[...timerCompletionEffects].map(([value,label])=>choiceButton(value,label)));
  function sync(){
    const saved=readHuntCompletionPreferences();
    pressChoice(effect,saved.effect);
    dreamweaver.checked=saved.dreamweaver;
  }
  function apply(){
    sync();
    if(typeof renderTimers==='function')renderTimers();
  }
  bindChoiceButtons(effect,value=>{
    localStorage.setItem(timerCompletionEffectKey,value);
    apply();
  });
  dreamweaver.onchange=()=>{
    localStorage.setItem(timerDreamweaverKey,String(dreamweaver.checked));
    apply();
  };
  window.addEventListener('storage',event=>{
    if(!event.key||[legacyTimerAlertsKey,timerCompletionEffectKey,timerDreamweaverKey].includes(event.key))apply();
  });
  sync();
}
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
  if(!Array.isArray(reading?.skills)&&!reading?.huntSettings)return;
  const skills=reading.skills?.map(({id,auto})=>({id,auto})).sort((a,b)=>a.id.localeCompare(b.id));
  const next={skills,totem:reading.totem,huntSettings:reading.huntSettings};
  const signature=JSON.stringify(next);
  if(!skillSnapshot||signature===pendingSkillState)skillSnapshot=next;
  pendingSkillState=signature;
}

const autoSkillAlertKey='auto-skill-panel-alert';
function autoSkillAlertMode(){
  const saved=localStorage.getItem(autoSkillAlertKey);
  return ['pulse','steady','off'].includes(saved)?saved:'colors';
}

// Runs in the connected game tab. Keep the notice independent of the game scene.
function showAutoSkillNotice(names,animated){
  const id='poet-companion-auto-skill-notice';
  document.getElementById(id)?.remove();
  const notice=document.createElement('div');
  notice.id=id;
  notice.setAttribute('role','status');
  notice.textContent='Hunt settings · '+names.join(', ');
  notice.style.cssText='position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;max-width:85vw;padding:7px 14px;border:2px solid #ffbf56;border-radius:4px;background:#231a15;color:#fff1ce;font:bold 14px/1.4 system-ui;text-align:center';
  (document.fullscreenElement||document.body).append(notice);
  if(animated&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    notice.animate([
      {translate:'0',boxShadow:'0 0 0 0 #ffbf56'},
      {translate:'-4px'},{translate:'4px'},{translate:'-2px'},
      {translate:'0',boxShadow:'0 0 0 12px transparent'}
    ],{duration:620,easing:'ease-out'});
  }
  setTimeout(()=>notice.remove(),4000);
}

const huntSettingFields=[['eye','Waking Eye'],['cycle','Cycling'],['sentry','Wait for Sentry'],['boss','Wait for Boss'],['immortal','Wait for Immortal'],['chest','Wait for Chest']];
const huntSettingPrefsKey='hunt-setting-preferences';
function huntSettingPrefs(){try{return JSON.parse(localStorage.getItem(huntSettingPrefsKey))||{}}catch{return {}}}
function huntSettingValue(settings,key){
  const value=settings?.[key];
  if(key==='eye'&&value==='locked')return 'locked';
  return value===true||value==='on'?'on':value===false||value==='off'?'off':'unknown';
}
function huntSettingMismatches(settings,prefs){
  if(!settings)return [];
  return huntSettingFields.flatMap(([key,label])=>{
    const expected=prefs[key]?.expected,actual=huntSettingValue(settings,key);
    return expected&&expected!=='any'&&['on','off'].includes(actual)&&actual!==expected?[label+' '+actual+' (expected '+expected+')']:[];
  });
}
function huntSettingsText(settings){
  if(!settings)return '';
  const {eye,cycle}=settings;
  const waits=[['sentry','Sentry'],['boss','Boss'],['immortal','Immortal'],['chest','Chest']];
  const waiting=waits.flatMap(([key,label])=>settings[key]===true?[label]:typeof settings[key]!=='boolean'?[label+' ?']:[]);
  return ['Waking Eye '+eye,'Cycling '+(cycle===true?'on':cycle===false?'off':'unknown'),
    'Wait: '+(waiting.join(', ')||'none')].join(' · ');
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
  const watchTotem=localStorage.getItem(timerTotemKey)!=='false';
  const alert=autoSkillAlertMode();
  const prefs=huntSettingPrefs();
  const settings=huntSettingsText(reading?.huntSettings);
  const mismatches=huntSettingMismatches(reading?.huntSettings,prefs);
  const state=JSON.stringify([skillSession,skills,settings,reading?.totem?.on,watchTotem,[...ignored],alert,prefs]);
  if(rail.dataset.state===state)return;
  rail.dataset.state=state;
  const controls=[];
  if(watchTotem && reading?.totem?.on===false){
    controls.push(offAlert('Waking Totem',()=>localStorage.setItem(timerTotemKey,'false')));
  }
  for(const {id,auto} of skills||[]){
    if(auto!==false || ignored.has(id))continue;
    controls.push(offAlert(timerSkillName(id),()=>{
      const hidden=new Set(timerSkillIds(timerIgnoreKey));
      hidden.add(id);
      localStorage.setItem(timerIgnoreKey,JSON.stringify([...hidden]));
    }));
  }
  rail.dataset.alert=controls.length||mismatches.length?alert:'off';
  setDashboardPanelEmpty('autoSkillsPanel',!settings&&!controls.length);
  const status=controls.length?'Watched skills appear in Hunt settings while auto casting is off.':
    skills?'No watched auto skills need attention.':'Waiting for skill readings.';
  const summary=document.getElementById('autoSkillSummary');
  const names=controls.map(chip=>chip.children[0].textContent);
  const active=alert==='off'?[]:[...names,...mismatches];
  const previous=rail.dataset.noticeSession===String(skillSession)?JSON.parse(rail.dataset.noticeNames||'[]'):[];
  rail.dataset.noticeSession=String(skillSession);
  rail.dataset.noticeNames=JSON.stringify(active);
  if(active.some(name=>!previous.includes(name))){
    const expression='('+showAutoSkillNotice.toString()+')('+JSON.stringify(active)+','+(alert!=='steady')+')';
    cmd('Runtime.evaluate',{expression}).catch(()=>{});
  }
  summary.hidden=!names.length&&!settings;
  document.getElementById('autoSkillCount').textContent=names.length?names.length+' off':skills?'Auto skills OK':'Auto skills —';
  document.getElementById('autoSkillNames').textContent=[settings,names.join(', ')].filter(Boolean).join(' · ');
  summary.title=[settings,...names,...mismatches].filter(Boolean).join(' · ');
  if(mismatches.length)document.getElementById('autoSkillCount').textContent=(names.length+mismatches.length)+(names.length+mismatches.length===1?' needs attention':' need attention');
  rail.replaceChildren(...controls);
  if(settings){
    const detail=document.createElement('div');detail.className='huntSettingDetails';
    for(const [key,label] of huntSettingFields){
      if(prefs[key]?.show===false)continue;
      const item=document.createElement('span');item.textContent=label+': '+huntSettingValue(reading.huntSettings,key);
      const mismatch=mismatches.find(message=>message.startsWith(label+' '));
      if(mismatch){item.className='huntSettingMismatch';item.textContent=mismatch}
      detail.append(item);
    }
    rail.prepend(detail);
  }else if(!controls.length)rail.textContent=status;
  document.getElementById('autoSkillStatus').textContent=status;
  const restore=document.getElementById('restoreAutoSkills');
  restore.hidden=!ignored.size && watchTotem;
  restore.onclick=()=>{
    localStorage.setItem(timerIgnoreKey,'[]');
    localStorage.setItem(timerTotemKey,'true');
    updateTimerReminders(reading);
  };
  function offAlert(name,hide){
    const chip=document.createElement('span');chip.className='arcSkill autoOff';
    const label=document.createElement('strong'),status=document.createElement('span');
    label.textContent=name;
    status.textContent='Auto off';
    const button=document.createElement('button');button.type='button';button.textContent='Hide';
    button.setAttribute('aria-label','Hide '+name+' alerts');
    button.onclick=()=>{hide();updateTimerReminders(reading)};
    chip.append(label,status,button);
    return chip;
  }
}

document.addEventListener('DOMContentLoaded',()=>{
  bindHuntCompletionSettings();
  const fields=document.getElementById('huntSettingChoices');
  if(fields){
    const prefs=huntSettingPrefs();
    for(const [key,name] of huntSettingFields){
      const row=document.createElement('div'),show=document.createElement('input'),label=document.createElement('label'),select=document.createElement('select');
      show.type='checkbox';show.checked=prefs[key]?.show!==false;
      label.append(show,' Show '+name);select.setAttribute('aria-label','Expected '+name);
      for(const [value,text] of [['any','Any'],['on','On'],['off','Off']]){
        const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);
      }
      select.value=prefs[key]?.expected||'any';
      const save=()=>{const current=huntSettingPrefs();current[key]={show:show.checked,expected:select.value};localStorage.setItem(huntSettingPrefsKey,JSON.stringify(current));renderTimers()};
      show.onchange=save;select.onchange=save;row.append(label,select);fields.append(row);
    }
    window.addEventListener('storage',event=>{
      if(!event.key||event.key===huntSettingPrefsKey){
        const current=huntSettingPrefs();
        [...fields.children].forEach((row,index)=>{
          const pref=current[huntSettingFields[index][0]];
          row.querySelector('input').checked=pref?.show!==false;
          row.querySelector('select').value=pref?.expected||'any';
        });
        renderTimers();
      }
    });
  }
  const alert=document.getElementById('autoSkillAlert');
  if(alert){
    alert.value=autoSkillAlertMode();
    alert.onchange=()=>{
      localStorage.setItem(autoSkillAlertKey,alert.value);
      renderTimers();
    };
    window.addEventListener('storage',event=>{
      if(!event.key||event.key===autoSkillAlertKey){
        alert.value=autoSkillAlertMode();
        renderTimers();
      }
    });
  }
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

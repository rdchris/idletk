// The scene observer reads the player's jobs without advancing or collecting them.
function crafterReaderBinding(source) {
  // Resolve the same order ETA and bench pace used in the game's crafting dialogs.
  const order = source.match(/_greetFromOrders\([^)]*\)\{.{0,550}?\.prepared\)\|\|0,[\w$]+=[\w$]+\([\w$]+\),[\w$]+=[\w$]+\(([\w$]+)\([\w$]+,[\w$]+\)\)/);
  const pace = source.match(/([\w$]+)\.craftPacing\([\w$]+\.player,([\w$]+),[\w$]+\);this\._perBeat=/);
  const paceFor = pace ? '(player,prof)=>'+pace[1]+'.craftPacing(player,'+pace[2]+',prof)' : 'null';
  return 'tracker.readCrafters=scene=>{try{return ('+readCrafterJobs.toString()+')(scene,'+
    (order?.[1] || 'null')+','+paceFor+')}catch{return null}};';
}

function readCrafterJobs(scene, orderTime, paceFor, now=Date.now()) {
  const player=scene?.player;
  if (!player) return null;
  // This reader also runs in the game tab as a standalone function.
  const quantity = new Intl.NumberFormat('en-US', {notation:'compact', maximumFractionDigits:1});
  const jobs=[];
  const stations={
    gemcutting:['Sel','sel','Gemcutting'], jewelry:['Sel','sel','Jewelry'],
    smelting:['Gruff','gruff','Smelting'], metalworking:['Beard Smith','beard-smith','Metalworking'],
    foodprep:['Min','min','Food preparation'], chef:['Min','min','Cooking']
  };
  const humanize=value=>String(value || '').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
  const count=value=>Number.isSafeInteger(value) && value>=0 ? value : null;
  function recipeLabel(job,profession,sweep) {
    if (sweep) return profession+' sweep';
    const fallback=humanize(job.recipeId) || profession;
    return scene._craftBatchLabel?.({profKey:job.profKey,recipeId:job.recipeId},{displayName:fallback}) || fallback;
  }
  function add(worker,sprite,task,detail,status,remaining=null,progress=null,durationMs=null) {
    jobs.push({worker,sprite,task,detail,status,progress,durationMs,remaining:Number.isFinite(remaining)?Math.max(0,remaining):null});
  }
  for (const [key,order] of Object.entries(player.craftOrders || {})) {
    if (!order) continue;
    const [worker,sprite,profession]=stations[key] || ['Crafter','',humanize(key)];
    const total=count(order.count), collected=count(order.collected??0), prepared=count(order.prepared??0);
    const left=total!==null && collected!==null && prepared!==null ? total-collected-prepared : null;
    if (left===0 && !prepared) continue;
    const task=recipeLabel(order,profession,order.legs?.length>1);
    const detail=[left>0 ? quantity.format(left)+' to prepare' : '',prepared>0 ? quantity.format(prepared)+' to collect' : ''].filter(Boolean).join(' · ');
    const atBench=scene._craftOrderWorking===key;
    const status=left===0 ? 'Ready to collect' : atBench ? 'Working at bench' : 'In progress';
    const remaining=left>0 && !atBench ? orderTime?.(player,order,now) : null;
    add(worker,sprite,task,detail,status,remaining,total>0 && left!==null ? (total-left)/total : null);
  }
  const batch=player.craftBatch;
  if (batch && batch.remaining>0) {
    const [host,sprite,profession]=stations[batch.profKey] || ['Crafter','',humanize(batch.profKey)];
    const legs=[batch,...(batch.sweep || [])];
    const left=legs.reduce((sum,leg)=>sum+leg.remaining,0);
    const pace=paceFor?.(player,batch.profKey);
    let remaining=null;
    if (batch.apprentice && pace?.attemptIntervalMs>0) {
      const step=pace.attemptIntervalMs;
      const partial=Number.isFinite(batch.tickAt) ? Math.max(0,Math.min(step-1,now-batch.tickAt)) : 0;
      remaining=left*step-partial;
    } else if (!batch.apprentice && pace?.perBeat>0 && pace.beatMs>0) {
      remaining=legs.reduce((sum,leg)=>sum+Math.ceil(leg.remaining/pace.perBeat),0)*pace.beatMs;
    }
    const done=count(batch.done);
    const elapsedMs=Number.isFinite(batch.startedAt) ? Math.max(0,now-batch.startedAt) : null;
    const estimatedDuration=elapsedMs!==null && remaining>0 ? elapsedMs+remaining : null;
    add(batch.apprentice ? 'Apprentice at '+host+'’s' : host,sprite,recipeLabel(batch,profession,legs.length>1),
      quantity.format(left)+' left','In progress',remaining,done!==null ? done/(done+left) : null,done===null ? estimatedDuration : null);
  }
  if (player.apprenticeReport) {
    const report=player.apprenticeReport;
    add('Apprentice','sel',report.label || 'Crafting report','At Sel’s bench','Report ready');
  }
  const anvil=player.anvilBatch;
  if (anvil) {
    const waiting=anvil.queue?.[anvil.i]?.where==='vault' && scene._smithVaultReach?.()===false;
    add(anvil.prep ? 'Beard Smith' : 'Anvil apprentice','beard-smith',anvil.stopName ? 'Refine to '+anvil.stopName : 'Refine weapons',
      quantity.format(anvil.done??0)+' of '+quantity.format(anvil.total)+' weapons at grade',waiting ? 'Waiting for vault' : 'No fixed ETA',null,anvil.total>0 ? (anvil.done??0)/anvil.total : null);
  }
  if (player.anvilReport) {
    add('Beard Smith','beard-smith','Refining report','At the anvil','Report ready');
  }
  const hire=player.diggerHire;
  if (hire) {
    const left=Number.isFinite(hire.leftMs) ? Math.max(0,hire.leftMs) : null;
    const paused=left>0 && !!player.digSession;
    const sinceTick=Number.isFinite(hire.tickAt) ? Math.max(0,now-hire.tickAt) : 0;
    const task=hire.depth ? humanize(hire.depth)+' mine' : 'Mining';
    add(hire.depth==='earth' ? 'Earth Miner' : 'Thane’s digger','thane',task,paused ? 'Paused while you dig' : left===0 ? 'Collect from Thane' : '',
      left===0 ? 'Ready to collect' : paused ? 'Paused' : 'In progress',
      left===null || left===0 ? null : paused ? left : Math.max(0,left-sinceTick),null,hire.hours>0 ? hire.hours*3600000 : null);
  }
  const hand=player.farmHand;
  if (hand) {
    const left=count(hand.leftMs), cuts=count(hand.tally?.cuts), watered=count(hand.tally?.watered);
    const detail=[
      cuts!==null ? quantity.format(cuts)+(cuts===1 ? ' crop cut' : ' crops cut') : '',
      watered!==null ? quantity.format(watered)+(watered===1 ? ' cell watered' : ' cells watered') : '',
      hand.full && left>0 ? 'Bag full' : ''
    ].filter(Boolean).join(' · ');
    add('Ssal’s farmhand','ssal','Tending fields',detail,left===0 ? 'Report ready' : 'In progress',
      left===0 ? null : left,null,hand.hours>0 ? hand.hours*3600000 : null);
  }
  return {at:now,jobs};
}

let timerReading=null;
function crafterCountdown(ms) {
  const total=Math.ceil(ms/1000);
  const hours=Math.floor(total/3600), minutes=Math.floor(total/60)%60, seconds=total%60;
  const parts=hours ? [hours+'h',String(minutes).padStart(2,'0')+'m'] : [minutes+'m'];
  parts.push(String(seconds).padStart(2,'0')+'s');
  return parts.join(' ');
}

function huntingTimerValue(reading) {
  if (!ready) return 'Connect to IdleTK';
  const bar=reading?.xpBar;
  if (!bar) return 'Awaiting XP bar';
  const hunting=!!activeCave && reading.cave===activeCave;
  const perHour=hunting ? killXpPerHour(huntXp,elapsed()) : null;
  const {xpRemaining}=meterBarEstimates(bar,perHour);
  if (xpRemaining===0) return 'Full';
  if (Number.isFinite(xpRemaining)) return crafterCountdown(xpRemaining);
  return hunting ? 'Measuring XP rate' : 'Awaiting hunt';
}

function orderCrafterJobs(jobs,age) {
  const finished=[],working=[];
  for (const job of jobs) {
    const complete=job.status==='Ready to collect' || job.status==='Report ready';
    const paused=job.status==='Paused';
    const remaining=job.remaining===null ? null : Math.max(0,job.remaining-(paused ? 0 : age));
    (complete ? finished : working).push({...job,complete,paused,remaining});
  }
  working.sort((a,b)=>Number(a.paused)-Number(b.paused) ||
    (a.remaining ?? Number.MAX_VALUE)-(b.remaining ?? Number.MAX_VALUE));
  const next=working[0];
  if (next && !next.paused && next.remaining!==null) {
    return [next,...finished,...working.slice(1)];
  }
  return [...finished,...working];
}

function crafterJobTimer(job) {
  if (job.remaining===null) return job.status;
  return job.remaining>0 ? crafterCountdown(job.remaining) : 'Finishing…';
}

const timerBarStyles = new Map([
  ['amber','Classic HUD'],
  ['totem-baekho','White Tiger'], ['totem-ju-jak','Red Phoenix'],
  ['totem-chung-ryong','Azure Dragon'], ['totem-hyun-moo','Black Tortoise'],
  ['fire','Forge fire'], ['lightning','Lightning'], ['tide','Tide']
]);
const timerBarCycle = [...timerBarStyles.keys()];
const timerBarStyleKey = 'ledger-timer-bar-styles';
const legacyTimerBarStyleKey = 'ledger-timer-bars';

function readTimerBarStyles() {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem(timerBarStyleKey)) || {})
      .filter(([,style])=>timerBarStyles.has(style)));
  } catch {
    return new Map();
  }
}

let savedTimerBarStyles = new Map(), legacyTimerBarStyle;
function timerBarStyle(key) {
  return savedTimerBarStyles.get(key) ??
    (timerBarStyles.has(legacyTimerBarStyle) ? legacyTimerBarStyle : timerBarCycle[0]);
}

function applyTimerBarStyle(bar) {
  const [progress,control]=bar.children;
  const style=timerBarStyle(bar.dataset.timerKey),name=timerBarStyles.get(style);
  if (bar.dataset.style!==style) bar.dataset.style=style;
  const reading=progress.hasAttribute('value') ? Math.round(progress.value*100)+'%' : 'Progress unavailable';
  control.title=name+' · '+reading+' · Click to change style';
  control.setAttribute('aria-label','Change '+progress.getAttribute('aria-label')+' style. Current style: '+name);
}

function refreshTimerBarStyles() {
  for (const bar of $('crafterTimers').querySelectorAll('.timerBar[data-timer-key]')) applyTimerBarStyle(bar);
}

function bindTimerBarControls() {
  savedTimerBarStyles=readTimerBarStyles();
  legacyTimerBarStyle=localStorage.getItem(legacyTimerBarStyleKey);
  $('crafterTimers').addEventListener('click',event=>{
    const control=event.target.closest('.timerBarControl');
    if (!control) return;
    const bar=control.parentElement,key=bar.dataset.timerKey;
    savedTimerBarStyles=readTimerBarStyles();
    const next=timerBarCycle[(timerBarCycle.indexOf(timerBarStyle(key))+1)%timerBarCycle.length];
    savedTimerBarStyles.set(key,next);
    localStorage.setItem(timerBarStyleKey,JSON.stringify(Object.fromEntries(savedTimerBarStyles)));
    refreshTimerBarStyles();
    setText($('timerBarAnnouncement'),bar.firstElementChild.getAttribute('aria-label')+': '+timerBarStyles.get(next));
  });
  window.addEventListener('storage',event=>{
    if (event.key!==timerBarStyleKey && event.key!==legacyTimerBarStyleKey && event.key!==null) return;
    savedTimerBarStyles=readTimerBarStyles();
    legacyTimerBarStyle=localStorage.getItem(legacyTimerBarStyleKey);
    refreshTimerBarStyles();
  });
}

function showTimerProgress(bar,value,label,key) {
  const progress=bar.firstElementChild,measured=Number.isFinite(value);
  if (progress.getAttribute('aria-label')!==label) progress.setAttribute('aria-label',label);
  if (measured) progress.value=Math.min(1,Math.max(0,value));
  else progress.removeAttribute('value');
  bar.dataset.timerKey=key;
  bar.toggleAttribute('data-measured',measured);
  bar.style.setProperty('--timer-progress',measured ? progress.value*100+'%' : '0%');
  applyTimerBarStyle(bar);
}

function crafterProgress(job) {
  if (job.complete) return 1;
  if (job.durationMs>0 && Number.isFinite(job.remaining)) return 1-job.remaining/job.durationMs;
  return job.progress;
}

function renderCrafterRows(list,items,template,updateRow) {
  // Keep the focused bar mounted when the jobs change order.
  const remainingRows=new Map();
  for (const row of list.children) {
    const key=row.dataset.timerKey,matching=remainingRows.get(key) ?? [];
    matching.push(row);
    remainingRows.set(key,matching);
  }
  let next=list.firstElementChild;
  for (const item of items) {
    const key=JSON.stringify([item.worker,item.task]);
    let row=remainingRows.get(key)?.shift();
    if (!row) {
      row=template.content.firstElementChild.cloneNode(true);
      row.dataset.timerKey=key;
      row.append($('timerJobBar').content.firstElementChild.cloneNode(true));
    }
    if (row===next) next=row.nextElementSibling;
    else if (row.parentNode===list && list.moveBefore) list.moveBefore(row,next);
    else list.insertBefore(row,next);
    const bar=row.lastElementChild;
    showTimerProgress(bar,crafterProgress(item),item.worker+' '+item.task+' bar',key);
    bar.toggleAttribute('data-paused',item.paused);
    row.toggleAttribute('data-ready',item.complete);
    updateRow(row,item);
  }
  for (const rows of remainingRows.values()) for (const row of rows) row.remove();
}

function renderTimerSummary(rows,xp,jobs) {
  $('timerSummaryConnection').hidden=ready;
  $('timerSummaryHunt').hidden=!ready;
  $('timerSummaryCraft').hidden=!ready;
  if (!ready) return;
  setText($('timerSummaryXp'),xp);
  setText($('timerSummaryCave'),activeCave?($('huntingTimerCave').textContent||$('huntingTimerBossName').textContent):'');
  $('timerSummaryElapsed').hidden=!activeCave;
  if (activeCave) setText($('timerSummaryHuntTime'),duration(elapsed()));

  const list=$('timerSummaryJobs'),empty=$('timerSummaryEmpty');
  empty.hidden=!!rows.length;
  if (!empty.hidden) setText(empty,jobs?'No crafting, digging, or farming jobs':'Waiting for jobs');
  renderCrafterRows(list,rows,$('timerSummaryJob'),(row,item)=>{
    row.dataset.crafterSprite=item.sprite || '';
    const [reading,task]=row.children;
    const [worker,timer]=reading.children;
    const [image,name]=worker.children;
    image.hidden=!item.sprite;
    if (item.sprite) {
      const src='crafter-sprites/'+item.sprite+'.png';
      if (image.getAttribute('src')!==src) image.src=src;
    }
    setText(name,item.worker);
    setText(task,item.task);
    setText(timer,(item.paused&&item.remaining!==null?'Paused · ':'')+crafterJobTimer(item));
  });
}

function renderTimers() {
  const now=Date.now();
  const reading=ready && timerReading?.generation===generation && now-timerReading.at<=8000 ? timerReading : null;
  const eye=huntSettingValue(reading,'eye');
  for(const id of ['huntWakingEye','detailedPartyEye','summaryPartyEye']){
    const badge=$(id);
    badge.hidden=!ready || (id!=='huntWakingEye' && !activeCave);
    if(!badge.hidden && badge.dataset.state!==eye){
      badge.dataset.state=eye;
      badge.textContent='Waking Eye '+eye.toUpperCase();
    }
  }
  updateTimerReminders(ready&&skillSession===generation?skillSnapshot:null);
  renderCooldowns(reading,now);
  const jobs=reading?.jobs;
  const rows=orderCrafterJobs(jobs || [],Math.max(0,now-(reading?.at ?? now)));
  const xp=huntingTimerValue(reading);
  const timers=$('crafterTimers');
  if ($('liveView').hidden || timers.hasAttribute('data-panel-minimized')) return;
  const {effect,dreamweaver}=readHuntCompletionPreferences();
  if (timers.dataset.completionEffect!==effect) timers.dataset.completionEffect=effect;
  const list=$('crafterJobs'), empty=$('crafterEmpty');
  renderHuntingEncounter();
  setText($('huntEnemyXp'),xp);
  const bar=reading?.xpBar;
  const hasProgress=bar?.size>0 && Number.isFinite(bar.remaining);
  const huntReading=!!activeCave && reading?.cave===activeCave;
  const xpFull=huntReading && hasProgress && bar.remaining===0;
  timers.toggleAttribute('data-dreamweaver',dreamweaver && xpFull);
  const bonus=reading?.charmBonus;
  const charmActive=huntReading && hasProgress && bar.remaining>0 && Number.isFinite(bonus) && bonus>0;
  for (const [progressId,bonusId] of [['huntXpProgress','huntXpCharm'],['summaryXpProgress','summaryXpCharm']]) {
    const track=$(progressId).parentElement,label=$(bonusId);
    track.hidden=!hasProgress;
    track.toggleAttribute('data-timer-complete',xpFull);
    track.toggleAttribute('data-xp-charm',charmActive);
    label.hidden=!charmActive;
    setText(label,charmActive?'+'+bonus+'% charm XP':'');
    if (hasProgress) showTimerProgress(track,1-bar.remaining/bar.size,'Hunt XP bar','hunt-xp');
  }
  $('timerBarHint').hidden=!rows.length && !(hasProgress && (timers.hasAttribute('data-simple') || activeCave));
  empty.hidden=!!jobs?.length;
  if (!empty.hidden) setText(empty,!ready?'Connect to IdleTK to see your character’s crafting, digging, and farming jobs.':
    !jobs?'Waiting for the game to report your character’s jobs.':'No crafting, digging, or farming jobs for this character.');
  renderTimerSummary(rows,xp,jobs);
  renderCrafterRows(list,rows,$('timerDetailedJob'),(row,item)=>{
    const [labels,portrait,timer]=row.children;
    const sprite=item.sprite || '';
    row.classList.toggle('minerJob',sprite==='thane');
    portrait.hidden=!sprite;
    if (row.dataset.crafterSprite!==sprite) row.dataset.crafterSprite=sprite;
    if (sprite) {
      const image=portrait.firstElementChild;
      const src='crafter-sprites/'+sprite+'.png';
      if (image.getAttribute('src')!==src) image.src=src;
    }
    setText(labels.children[0],item.worker);
    setText(labels.children[1],item.task);
    setText(labels.children[2],item.detail);
    setText(timer,crafterJobTimer(item));
    timer.classList.toggle('jobReady',item.complete);
  });
}

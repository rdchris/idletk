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

function showTimerProgress(bar,value,label) {
  bar.setAttribute('aria-label',label);
  if (Number.isFinite(value)) bar.value=Math.min(1,Math.max(0,value));
  else bar.removeAttribute('value');
  bar.title=Number.isFinite(value) ? label+' · '+Math.round(bar.value*100)+'%' : label+' · Progress unavailable';
}

function crafterProgress(job) {
  if (job.complete) return 1;
  if (job.durationMs>0 && Number.isFinite(job.remaining)) return 1-job.remaining/job.durationMs;
  return job.progress;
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
  if (!empty.hidden) setText(empty,jobs?'No crafting or digging jobs':'Waiting for jobs');
  for (const [index,item] of rows.entries()) {
    const row=list.children[index] || list.appendChild($('timerSummaryJob').content.firstElementChild.cloneNode(true));
    row.dataset.crafterSprite=item.sprite || "";
    const [reading,task,bar]=row.children;
    showTimerProgress(bar,crafterProgress(item),item.worker+' progress');
    const [worker,timer]=reading.children;
    const [image,name]=worker.children;
    image.hidden=!item.sprite;
    if(item.sprite){
      const src='crafter-sprites/'+item.sprite+'.png';
      if(image.getAttribute('src')!==src)image.src=src;
    }
    setText(name,item.worker);
    setText(task,item.task);
    setText(timer,(item.paused&&item.remaining!==null?'Paused · ':'')+crafterJobTimer(item));
    row.toggleAttribute('data-ready',item.complete);
  }
  while (list.children.length>rows.length) list.lastElementChild.remove();
}

function renderTimers() {
  const now=Date.now();
  const reading=ready && timerReading?.generation===generation && now-timerReading.at<=8000 ? timerReading : null;
  updateTimerReminders(ready&&skillSession===generation?skillSnapshot:null);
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
    const element=$(progressId),label=$(bonusId);
    element.hidden=!hasProgress;
    element.parentElement.toggleAttribute('data-timer-complete',xpFull);
    element.parentElement.toggleAttribute('data-xp-charm',charmActive);
    label.hidden=!charmActive;
    setText(label,charmActive?'+'+bonus+'% charm XP':'');
    if (hasProgress) showTimerProgress(element,1-bar.remaining/bar.size,'XP bar fill');
  }
  empty.hidden=!!jobs?.length;
  if (!empty.hidden) setText(empty,!ready?'Connect to IdleTK to see your character’s crafting and digging jobs.':
    !jobs?'Waiting for the game to report your character’s jobs.':'No crafting or digging jobs for this character.');
  renderTimerSummary(rows,xp,jobs);
  for (const [index,item] of rows.entries()) {
    let row=list.children[index];
    if (!row) {
      row=document.createElement('li');
      const portrait=document.createElement('figure'), image=document.createElement('img'), labels=document.createElement('div');
      portrait.className='crafterPortrait';
      image.alt='';
      portrait.append(image);
      labels.append(document.createElement('small'),document.createElement('strong'),document.createElement('span'));
      const progress=document.createElement('progress');
      progress.className='timerProgress';
      row.append(labels,portrait,document.createElement('b'),progress);
      list.append(row);
    }
    const [labels,portrait,timer,progress]=row.children;
    const sprite=item.sprite || '';
    showTimerProgress(progress,crafterProgress(item),item.worker+' progress');
    row.toggleAttribute('data-ready',item.complete);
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
  }
  while (list.children.length>rows.length) list.lastElementChild.remove();
}

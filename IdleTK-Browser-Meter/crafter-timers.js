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
  function add(worker,sprite,task,detail,status,remaining=null) {
    jobs.push({worker,sprite,task,detail,status,remaining:Number.isFinite(remaining)?Math.max(0,remaining):null});
  }
  for (const [key,order] of Object.entries(player.craftOrders || {})) {
    if (!order) continue;
    const [worker,sprite,profession]=stations[key] || ['Crafter','',humanize(key)];
    const total=count(order.count), collected=count(order.collected??0), prepared=count(order.prepared??0);
    const left=total!==null && collected!==null && prepared!==null ? total-collected-prepared : null;
    if (left===0 && !prepared) continue;
    const task=recipeLabel(order,profession,order.legs?.length>1);
    const detail=[left>0 ? left.toLocaleString('en-US')+' to prepare' : '',prepared>0 ? prepared.toLocaleString('en-US')+' to collect' : ''].filter(Boolean).join(' · ');
    const atBench=scene._craftOrderWorking===key;
    const status=left===0 ? 'Ready to collect' : atBench ? 'Working at bench' : 'In progress';
    const remaining=left>0 && !atBench ? orderTime?.(player,order,now) : null;
    add(worker,sprite,task,detail,status,remaining);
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
    add(batch.apprentice ? 'Apprentice at '+host+'’s' : host,sprite,recipeLabel(batch,profession,legs.length>1),
      left.toLocaleString('en-US')+' left','In progress',remaining);
  }
  if (player.apprenticeReport) {
    const report=player.apprenticeReport;
    add('Apprentice','sel',report.label || 'Crafting report','At Sel’s bench','Report ready');
  }
  const anvil=player.anvilBatch;
  if (anvil) {
    const waiting=anvil.queue?.[anvil.i]?.where==='vault' && scene._smithVaultReach?.()===false;
    add(anvil.prep ? 'Beard Smith' : 'Anvil apprentice','beard-smith',anvil.stopName ? 'Refine to '+anvil.stopName : 'Refine weapons',
      (anvil.done??0)+' of '+anvil.total+' weapons at grade',waiting ? 'Waiting for vault' : 'No fixed ETA');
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
    add('Thane’s digger','thane',task,paused ? 'Paused while you dig' : left===0 ? 'Collect from Thane' : '',
      left===0 ? 'Ready to collect' : paused ? 'Paused' : 'In progress',
      left===null || left===0 ? null : paused ? left : Math.max(0,left-sinceTick));
  }
  return {at:now,jobs};
}

let crafterReading=null;
function crafterCountdown(ms) {
  const total=Math.ceil(ms/1000);
  const hours=Math.floor(total/3600), minutes=Math.floor(total/60)%60, seconds=total%60;
  const parts=hours ? [hours+'h',String(minutes).padStart(2,'0')+'m'] : [minutes+'m'];
  parts.push(String(seconds).padStart(2,'0')+'s');
  return parts.join(' ');
}

function xpTimerRow(reading) {
  const bar=reading?.xpBar;
  const hunting=!!activeCave && reading?.cave===activeCave;
  const perHour=hunting ? killXpPerHour(huntXp,elapsed()) : null;
  const {xpRemaining}=meterBarEstimates(bar,perHour);
  let value;
  if (xpRemaining===0) value='Full';
  else if (Number.isFinite(xpRemaining)) value=crafterCountdown(xpRemaining);
  else if (!bar) value='Awaiting XP bar';
  else value=hunting ? 'Measuring XP rate' : 'Awaiting hunt';
  return {worker:reading?.name || 'Main character',task:'Time to full XP',
    detail:bar ? fmt.format(bar.remaining)+' XP remaining' : '',
    src:live.people.get(reading?.name)?.portrait || 'ally.png',value,complete:xpRemaining===0};
}

function renderCrafterTimers() {
  const panel=$('crafterTimers'), list=$('crafterJobs'), empty=$('crafterEmpty');
  const now=Date.now();
  const reading=ready && crafterReading?.generation===generation && now-crafterReading.at<=8000 ? crafterReading : null;
  const jobs=reading?.jobs;
  function remaining(job) {
    if (job.remaining===null) return null;
    return Math.max(0,job.remaining-(job.status==='Paused'?0:Math.max(0,now-reading.at)));
  }
  const readyCount=jobs?.filter(job=>job.status==='Ready to collect' || job.status==='Report ready').length;
  const next=jobs?.filter(job=>job.status==='In progress' && job.remaining!==null)
    .sort((a,b)=>a.remaining-b.remaining)[0];
  const summaryParts=[];
  if (jobs?.length) {
    summaryParts.push(jobs.length+(jobs.length===1?' job':' jobs'));
    if (readyCount) summaryParts.push(readyCount+' ready');
  } else {
    summaryParts.push(!ready?'Disconnected':!jobs?'Awaiting timers':'No active jobs');
  }
  setText($('crafterCount'),summaryParts.join(' · '));
  const nextLabel=next && (remaining(next)>0 ? next.worker+' in '+crafterCountdown(remaining(next)) : next.worker+' finishing…');
  setText($('crafterNext'),nextLabel ? ' · '+nextLabel : '');
  if (panel.hidden) return;
  empty.hidden=!!jobs?.length;
  if (!empty.hidden) setText(empty,!ready?'Connect to IdleTK to see your character’s timers.':
    !jobs?'Waiting for the game to report your character’s jobs.':'No crafting or digging jobs for this character.');
  const rows=(jobs || []).map(job=>{
    const ms=remaining(job);
    return {worker:job.worker,task:job.task,detail:job.detail,src:job.sprite && 'crafter-sprites/'+job.sprite+'.png',
      value:ms===null ? job.status : ms>0 ? crafterCountdown(ms) : 'Finishing…',
      complete:job.status==='Ready to collect' || job.status==='Report ready'};
  });
  if (ready) rows.push(xpTimerRow(reading));
  for (const [index,item] of rows.entries()) {
    let row=list.children[index];
    if (!row) {
      row=document.createElement('li');
      const image=document.createElement('img'), labels=document.createElement('div');
      image.alt='';
      labels.append(document.createElement('small'),document.createElement('strong'),document.createElement('span'));
      row.append(image,labels,document.createElement('b'));
      list.append(row);
    }
    const [image,labels,timer]=row.children;
    image.hidden=!item.src;
    if (item.src && image.getAttribute('src')!==item.src) image.src=item.src;
    setText(labels.children[0],item.worker);
    setText(labels.children[1],item.task);
    setText(labels.children[2],item.detail);
    setText(timer,item.value);
    timer.classList.toggle('jobReady',item.complete);
  }
  while (list.children.length>rows.length) list.lastElementChild.remove();
}
$('crafterToggle').addEventListener('click',event=>{
  const panel=$('crafterTimers');
  panel.hidden=!panel.hidden;
  event.currentTarget.setAttribute('aria-expanded',String(!panel.hidden));
  renderCrafterTimers();
});

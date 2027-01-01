const tabId=Number(new URLSearchParams(location.search).get('tab'));
const target={tabId}, tag='IdleTK meter '+crypto.randomUUID(), $=id=>document.getElementById(id);
async function withMeterTimeout(task,ms,message){
  let timer;
  try{
    return await Promise.race([task,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error(message)),ms);
    })]);
  }finally{clearTimeout(timer)}
}
// A thrown evaluation can return two remote handles even for a by-value read.
// Release only handles owned by this session. Portrait queries manage their own group.
function releaseRemoteObjects(objects){
  const ids=new Set();
  for(const object of objects)if(object?.objectId)ids.add(object.objectId);
  for(const objectId of ids)chrome.debugger.sendCommand(target,'Runtime.releaseObject',{objectId}).catch(()=>{});
}
function cmd(method,params={}){
  let task=chrome.debugger.sendCommand(target,method,params);
  if(method==='Runtime.evaluate'&&!params.objectGroup){
    task=task.then(reply=>{
      if(reply?.exceptionDetails||params.returnByValue)
        releaseRemoteObjects([reply?.result,reply?.exceptionDetails?.exception]);
      return reply;
    });
  }
  if(!pending)return task;
  // A stalled renderer must not hold Connect or Disconnect indefinitely.
  return withMeterTimeout(task,connected?15000:1500,'IdleTK stopped responding. Try Connect again.');
}
// Runs in the game page on connection. A closed meter may have lost its
// debugger before its cleanup command arrived, including on older releases.
function removeStaleTrackers(){
  const meterKey=/^IdleTK meter [\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
  for(const key of Object.getOwnPropertyNames(globalThis)){
    if(!meterKey.test(key))continue;
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);
    if(descriptor.configurable&&typeof descriptor.value?.consume==='function'&&typeof descriptor.value?.cast==='function')delete globalThis[key];
  }
}
function removeTracker(){
  return cmd('Runtime.evaluate',{expression:'delete globalThis['+JSON.stringify(tag)+']'}).catch(()=>{});
}
let connected=false,ready=false,pending=false,scriptId='',plan=null,state={},generation=0,updated=true;
let found=null;
let updatePause=null;
let heapTimer;
async function sampleGameHeap(token){
  let bytes;
  try{bytes=(await cmd('Runtime.getHeapUsage')).usedSize}catch{}
  if(token!==generation||!ready)return;
  const el=$('gameHeap');
  if(Number.isFinite(bytes)&&bytes>=0){
    const mib=Math.floor(bytes/1048576);
    el.dataset.level=mib>=1024?'high':mib>=512?'elevated':'low';
    el.textContent='JS heap '+mib.toLocaleString()+' MiB';
  }else{
    delete el.dataset.level;
    el.textContent='JS heap unavailable';
  }
  heapTimer=setTimeout(()=>sampleGameHeap(token),5000);
}
function status(message){
  const el=$('status');
  const text=ready||pending?message:'Not recording · '+message;
  if(el.textContent!==text)el.textContent=text;
  el.dataset.live=String(ready);
}
function controls(pendingLabel='Connecting…'){
  const button=$('connect');
  const connecting=pending&&pendingLabel==='Connecting…';
  button.classList.toggle('needsConnection',!ready&&!pending&&!updatePause);
  button.classList.toggle('connecting',connecting);
  button.textContent=connecting?pendingLabel:'Connect to IdleTK';
  const stopping=pending&&pendingLabel==='Disconnecting…';
  button.disabled=pending||ready||Boolean(updatePause);
  const stop=$('disconnect');
  stop.hidden=!ready&&!stopping;
  stop.disabled=pending||!ready;
  stop.textContent=pendingLabel==='Disconnecting…'?pendingLabel:'Disconnect';
}
function clearSession(){
  if(ready){
    clearTimeout(heapTimer);
    const el=$('gameHeap');
    delete el.dataset.level;
    el.textContent='JS heap —';
    live.lastLocation={room:context,cave:currentCaveTitle()};
    stopTimer();journalStop();
  }
  endPalaceAttempt();sceneProbeId='';caveMaps.clear();roomNames.clear();caveTitles.clear();sentryMaps.clear();stopTimer();
  ready=false;connected=false;pending=false;found=null;scriptId='';plan=null;state={};generation++;
}
async function disconnect(reason){
  const attached=connected;
  clearSession();
  if(attached){
    pending=true;controls('Disconnecting…');status('Disconnecting from the IdleTK tab…');
    try{
      await removeTracker();
      await chrome.debugger.detach(target);
    }catch{}
    pending=false;
  }
  controls();status(reason);
}
const scripts=url=>{try{const u=new URL(url);return u.origin===GAME_ORIGIN&&u.pathname==='/app.min.js'}catch{return false}};
chrome.debugger?.onDetach.addListener((t,reason)=>{if(t.tabId===tabId&&connected){clearSession();controls();status('Disconnected · '+reason+'. Totals retained.')}});
chrome.debugger?.onEvent.addListener((t,method,p)=>{
  if(t.tabId!==tabId||!connected)return;
  if(method==='Page.frameNavigated'&&!p.frame.parentId){disconnect('Page navigated. Reconnect to start observing this page.');return}
  if(method==='Debugger.scriptParsed'&&scripts(p.url)){found=p;return}
  // Only primitive values and stack locations are consumed by the meter.
  if(method==='Runtime.exceptionThrown'&&p.exceptionDetails?.exception?.objectId)
    releaseRemoteObjects([p.exceptionDetails.exception]);
  if(method==='Runtime.consoleAPICalled'&&p.args?.some(a=>a.objectId))releaseRemoteObjects(p.args);
  if(method!=='Runtime.consoleAPICalled'||!ready||p.type!=='debug'||p.args?.[0]?.value!==tag)return;
  const values=p.args.map(a=>a.value),frames=p.stackTrace?.callFrames||[];
  if(values[1]==='scene-ready'){if(sceneProbeId){cmd('Debugger.removeBreakpoint',{breakpointId:sceneProbeId}).catch(()=>{});sceneProbeId=''}pollHunt();if(typeof checkDailyPowerBoard==='function')checkDailyPowerBoard();return}
  if(values[1]==='room-ready'){roomEpoch++;receiveRoom(JSON.parse(values[2]),JSON.parse(values[3]));return}
  if(activeCave!==''){
    const [,kind,actor,label]=values;
    if(kind==='cast'||kind==='ambush')rememberActivity('Outgoing',actor,label);
    else if(kind==='wayfare-cast')rememberActivity('Outgoing',actor,'Wayfare');
    else if(kind==='buff-cast'&&label?.startsWith('skill:'))rememberActivity('Outgoing',actor,JSON.parse(label.slice(6))[0]);
    else if(kind==='forced'||kind==='natural'||kind==='player-weapon-fired'||kind==='curse-blade-fired'||kind.startsWith('staff-fired-')){
      if(label)rememberActivity('Outgoing',actor,'Weapon · '+readableItem(label));
    }
  }
  if(['heal-player','heal-ally','heal-group'].includes(values[1])){
    if(activeCave!=='')recordBuff(values[2],values[3],0,false,values[4]);
    return;
  }
  if(values[1]==='buff-cast'){
    if(activeCave!==''){
      recordBuff(values[2],values[3],0,true);
      if(JSON.parse(values[3].slice(6))[0]==='Retribution')state.retribution=values[3];
    }
    return;
  }
  if(values[1]==='kill-count'||values[1]==='amber-drops'||values[1]==='raw-gold'||values[1]==='loot-gold'){
    recordKillEvent(...values.slice(1));
    return;
  }
  if(values[1]==='item-drops'){recordItemDrops(values[2],JSON.parse(values[3]));return}
  if(values[1]==='vita-food'){recordVitaFood(...values.slice(2));return}
  if(values[1]==='weapon-turn'){observeWeaponTurn(...values.slice(2));return}
  if(['activation-sample','bag-roll','bag-overcharge'].includes(values[1])){observeActivation(values.slice(1));return}
  if(values[1]==='wayfare-cast'){recordWayfare(...values.slice(2));return}
  if(values[1]==='hunt-xp'){recordKillXp(...values.slice(2));return}
  // A staff reports from its own successful effect even if the equipment slot is empty or stale.
  if(values[1].startsWith('staff-fired-')||values[1]==='curse-blade-fired'){
    journalEvent('natural',values.slice(2));return
  }
  if(values[1]==='natural'||values[1]==='player-weapon-fired'){
    if(!staffEffects.some(([key])=>key===values[3]))journalEvent('natural',values.slice(2));
    return
  }
  if(advancedProbes.some(probe=>probe.kind===values[1])){journalEvent(values[1],values.slice(2));return}
  if(['spell-credit','spite-credit','wind-credit','chorus-credit','swing-credit','charge-credit','physical-credit'].includes(values[1])){
    state.support={actor:values[2],amount:values[3],shares:values[1]==='spell-credit'&&!values[5]&&!plan.directProcCall(frames,scriptId)?'':values[4],chargeAt:values[1]==='charge-credit'?values[5]:null,caller:frames.find(f=>f.scriptId===scriptId)?.functionName};return
  }
  const health=['party','player'].includes(values[1])?values.splice(-3):[];
  const luckyUntil=health.length?values.pop():0;
  const hit=inspectEvent(values[1],values.slice(2),frames,state,plan,scriptId);
  if(hit){
    const pending=state.support;state.support=null;
    const matched=hit.side==='Outgoing'&&pending?.actor===hit.actor&&pending.amount===hit.amount&&frames.some(f=>f.scriptId===scriptId&&f.functionName===pending.caller);
    const rows=splitSupport(hit,hit.supportShares||(matched&&pending.shares));
    const base=rows[0];
    const retributionKey=state.retribution;
    const charge=matched&&pending.chargeAt!=null&&retributionKey&&JSON.parse(retributionKey.slice(6))[2]===pending.chargeAt;
    if(charge&&hit.poet&&base.amount>0){
      rows.push({side:hit.side,room:hit.room,lineup:hit.lineup,stamp:hit.stamp,poet:hit.poet,mana:hit.mana,maxMana:hit.maxMana,
        actor:hit.poet,amount:base.amount,target:hit.target,skill:'Skill support · Retribution',buffKey:retributionKey,support:true});
      rows[0]={...base,rawAmount:base.rawAmount??base.amount,amount:0};
    }
    let palaceFrame,verified;
    if(hit.side==='Outgoing'){
      const hp=verifiedHitHealth(plan.healthSites,health[0],health[1],frames,scriptId);
      allocateEffectiveDamage(rows,hp,hit.amount);
      if(health[2]){palaceFrame=JSON.parse(health[2]);verified=hp!==null}
    }
    // Read at damage credit, before any new Lucky break triggered by the hit.
    for(const row of rows){
      if(Number.isFinite(luckyUntil)&&luckyUntil>0)row.luckyBreak=true;
      if(journalHit(row)===false)continue;
      // The first hit can change rooms and close the preceding journal segment.
      if(palaceFrame)recordPalaceHit(palaceFrame,[row],verified);
      remember(row);
      if(row.buffKey)recordBuff(row.actor,row.buffKey,row.amount,false,0,row.effectiveAmount);
      // The cast report also describes forced weapon hits. Their DPS credit belongs to the weapon owner.
      if(!row.support&&hit.origin==='forced'&&hit.role!=='Player'&&hit.poet&&retributionKey)recordBuff(hit.poet,retributionKey,row.amount,false,0,row.effectiveAmount);
    }
  }
});
async function attachGameDebugger(){
  // Two restored windows must not both try to reclaim the same attachment.
  if(globalThis.navigator?.locks)return navigator.locks.request('poet-attach-'+tabId,{ifAvailable:true},lock=>{
    if(!lock)throw Error('Another meter is connecting. Try Connect again in a moment.');
    return attachOrRecover();
  });
  return attachOrRecover();
}
async function attachOrRecover(){
  const busy=/another debugger is already attached/i;
  for(let attempt=0;attempt<3;attempt++){
    // Recheck the destination on retries in case the game tab navigated.
    const tab=await chrome.tabs.get(tabId);
    const url=tab.url || (await chrome.debugger.getTargets()).find(t=>t.type==='page'&&t.tabId===tabId)?.url;
    if(new URL(url||'about:blank').origin!==GAME_ORIGIN||scripts(url))throw Error('Open the meter from the IdleTK game tab.');
    try{return await chrome.debugger.attach(target,'1.3')}
    catch(error){if(!busy.test(error.message))throw error}
    if(attempt===2)break;
    status('Waiting for the IdleTK tab…');
    await new Promise(resolve=>setTimeout(resolve,attempt?500:250));
    if(attempt===0)continue;

    status('Recovering the previous Poet companion connection…');
    const handoff=await chrome.runtime.sendMessage({type:'request-meter-handoff',gameTab:tabId});
    if(!handoff?.ok)throw Error(handoff?.error||'Could not contact Poet companion. Reload the extension and try again.');
    // Chrome scopes detach to our extension ID and this target. An orphan
    // can survive a crashed window even when Runtime commands no longer work.
    await chrome.debugger.detach(target).catch(()=>{});
  }
  throw Error('Chrome still reports a busy game tab. Reload Poet companion in Extensions, then reconnect.');
}
async function connect(){
  if(connected||pending||updatePause)return;
  pending=true;controls();let token=++generation;
  try{
    if(!chrome.debugger)throw Error('Reload Poet companion in Chrome Extensions and approve its debugger permission.');
    status('Connecting to the IdleTK tab…');
    await attachGameDebugger();connected=true;found=null;
    await cmd('Page.enable');await cmd('Runtime.enable');
    // Capture only reads the live game bundle. Discard sources of collected polling scripts.
    await cmd('Debugger.enable',{maxScriptsCacheSize:0});
    for(let n=0;n<40&&!found&&generation===token;n++)await new Promise(resolve=>setTimeout(resolve,100));
    if(token!==generation)return;
    if(!found)throw Error('No IdleTK client bundle found in this tab.');
    scriptId=found.scriptId;
    const {scriptSource}=await cmd('Debugger.getScriptSource',{scriptId});
    const build=new URL(found.url).searchParams.get('v');
    let profile=clientProfile(build,scriptSource);
    const captureLayout=()=>layout(scriptSource,true,[...supportSites,...attributionSites(scriptSource,profile),...weaponDebuffSites(scriptSource),...insightSites(scriptSource),...weaponObservationSites,killXpProbe,sceneProbe,roomProbe],profile);
    try{plan=captureLayout()}
    catch(error){
      // Some deployments replace the bundle while retaining its previous version tag.
      if(!clientProfiles.has(build))throw error;
      const discovered=discoverClientProfile(scriptSource);
      if(!discovered)throw error;
      profile=discovered;
      plan=captureLayout();
    }
    const boardBinding=typeof PowerBoard==='undefined'?'':PowerBoard.readerBinding(scriptSource);
    const eyeBinding=wakingEyeBinding(scriptSource);
    const mealBinding=mealReaderBinding(scriptSource);
    const charmBonusBinding=xpCharmBonusBinding(scriptSource);
    const crafterBinding=crafterReaderBinding(scriptSource);
    const emoteBinding=emoteAtlasBinding(scriptSource);
    const trackerKey=JSON.stringify(tag);
    const tracker='globalThis['+trackerKey+']';
    await cmd('Runtime.evaluate',{expression:'('+removeStaleTrackers.toString()+')();'+tracker+'=('+buildSupportTracker.toString()+')((actor,key)=>console.debug('+trackerKey+',"buff-cast",actor,key),('+createMobDebuffReader.toString()+')());'+
      tracker+'.palace=('+makePalaceReader.toString()+')();'+tracker+'.hits=('+createHitReader.toString()+')();'+tracker+'.emit=(...args)=>console.debug('+trackerKey+',...args);'+tracker+'.activations=('+makeActivationObserver.toString()+')('+tracker+'.emit);'+tracker+'.huntDrops='+reportHuntDrops.toString()+';void 0'});

    const locationsToTrace=new Map();let vitaFoodTraced=false;
    for(const p of plan.sites){
      const start={scriptId,...p.location};
      const end={...start,columnNumber:start.columnNumber+p.anchor.length};
      const {locations}=await cmd('Debugger.getPossibleBreakpoints',{start,end,restrictToFunction:true});
      const optional=p.kind==='target-hp'||p.kind==='vita-food';
      if(!locations.length&&optional)continue;
      if(!locations.length)throw Error('No matching trace location for '+p.kind);
      const args=p.kind==='kit'?p.args+',tracker.consume(e,o)':p.args;
      let trace=p.action||('if('+p.when+')console.debug('+trackerKey+','+JSON.stringify(p.kind)+','+args+')');
      if(p.kind==='party'||p.kind==='player'){
        trace='if('+p.when+'){const hp=tracker.health;tracker.health=null;console.debug('+trackerKey+','+
          JSON.stringify(p.kind)+','+args+',hp?.site??-1,hp?.damage===e?hp.effective:null,tracker.palace('+
          (p.kind==='party'?profile.code('n._scene'):'this.scene')+',hp?.mob,false))}';
      }
      if(['spell-credit','spite-credit','wind-credit','chorus-credit','swing-credit','charge-credit','physical-credit'].includes(p.kind)){
        // Send the extra debugger message only when this hit has support to transfer.
        trace='if('+p.when+'){const payload=['+args+'];if(payload[2]||('+String(p.kind==='charge-credit')+'&&payload[3]!=null))console.debug('+trackerKey+','+JSON.stringify(p.kind)+',...payload)}';
      }
      if(p.kind==='natural')trace='tracker.activations.finish(this._procActor);'+trace;
      if(p.kind==='player-weapon-roll')trace="tracker.activations.begin(this,this._procSlots[0]===e?'Natural':'Bag natural',o.key);"+trace;
      if(p.kind==='player-weapon-fired')trace='tracker.debuffs.endRoll(this);if('+p.when+'){tracker.activations.finish(this);console.debug('+trackerKey+',"player-weapon-fired",'+p.args+')}';
      if(p.kind==='poet-retribution')trace='tracker.activations.resetOrder();'+trace;
      if(p.kind==='forced')trace=profile.code("try{tracker.activations.opportunity(n,e,t.key,s,a,who=>Pm(e,who,Ude))}catch{}if(a.length)tracker.activations.begin(n,n===e.player?'Overcharge':'Retribution',t.key);")+trace;
      if(p.kind==='spell-credit')trace=profile.code('tracker.activations.hit(n,e,l);','spell-credit')+trace;
      if(p.kind==='scene-ready')trace='if(!tracker.scene){const game=this.sys.game;tracker.scene=()=>game.scene.keys.GameScene;'+eyeBinding+boardBinding+mealBinding+charmBonusBinding+crafterBinding+emoteBinding+'tracker.weaponInfo='+profile.code(weaponReader,'room-ready')+';tracker.xpBarFor='+profile.code(xpBarReader)+';tracker.roomInfo=scene=>('+gameRoomInfo.toString()+profile.code(')(scene,ke,Oe,en)')+';console.debug('+trackerKey+',"scene-ready")}';
      const loc=locations[0],key=loc.lineNumber+':'+loc.columnNumber;
      if(loc.lineNumber!==start.lineNumber||loc.columnNumber>=end.columnNumber){
        if(optional)continue;
        throw Error('Trace location mismatch for '+p.kind);
      }
      const group=locationsToTrace.get(key)||{loc,traces:[],scene:false};
      // HP and attribution can observe the same call. Install one breakpoint at that position.
      group.traces.push('try{'+trace+'}catch{}');
      group.scene||=p.kind==='scene-ready';
      locationsToTrace.set(key,group);
      vitaFoodTraced||=p.kind==='vita-food';
    }
    for(const {loc,traces,scene} of locationsToTrace.values()){
      const condition='(()=>{const tracker='+tracker+';'+traces.join('')+'return false})()';
      const {actualLocation,breakpointId}=await cmd('Debugger.setBreakpoint',{location:loc,condition});
      if(scene)sceneProbeId=breakpointId;
      if(actualLocation.lineNumber!==loc.lineNumber||actualLocation.columnNumber!==loc.columnNumber)throw Error('Trace location mismatch');
    }
    if(token!==generation)return;
    tracksVitaFood=vitaFoodTraced;
    tracksRawGold=plan.sites.some(site=>site.kind==='raw-gold');
    tracksGatheredGold=tracksRawGold&&plan.sites.some(site=>site.kind==='loot-gold');
    ready=true;newHuntIdentity();resetLiveHunt();began=0;startTimer();pending=false;controls();status('Live · collecting combat events');pollHunt();sampleGameHeap(token);
    window.dispatchEvent(new Event('idletk-capture-connected'));
  }catch(e){
    const clientBuild=found?.url?.match(/[?&]v=([a-z0-9]+)/i)?.[1];
    const unsupported=/^(Unsupported client source at |Could not identify recruit skill dispatch|No matching trace location for |Trace location mismatch)/.test(e.message);
    const portrait=unsupported&&connected&&!localBeta?await unsupportedPlayerPortrait():null;
    if(token!==generation)return;
    await disconnect('Connection stopped · '+e.message);
    if(unsupported)window.dispatchEvent(new CustomEvent('idletk-unsupported-client',{detail:{portrait,clientBuild}}));
  }
}
$('connect').onclick=connect;
$('disconnect').onclick=()=>disconnect('Capture stopped.');
function finalCheckpointRows(){
  const finalSegment=ready?segmentRecords(elapsed()):[];
  if(finalSegment.length){
    finalSegment[0].finished=true;
    finalSegment[0].trial=trialCheckpoint(huntId,poetName,false,finalSegment[0].date);
  }
  return [...pendingSegments.values()].flat().concat(finalSegment);
}
async function pauseForExtensionUpdate(){
  if(pending)throw Error('Wait for the IdleTK connection to finish, then try Update again.');
  const rows=structuredClone(finalCheckpointRows());
  updatePause={reconnect:ready};
  await disconnect('Reloading Poet companion…');
  if(rows.length && !await chrome.runtime.sendMessage({type:'final-checkpoint',rows})){
    throw Error('The latest hunt could not be saved. Reload was stopped.');
  }
  return updatePause;
}
async function releaseMeter(expires){
  if(!Number.isFinite(expires)||Date.now()>expires)throw Error('Transfer expired. Try Connect again.');
  if(pending||updatePause)throw Error('The previous meter is busy. Try Connect again in a moment.');
  if(!connected)return {released:true};
  const rows=structuredClone(finalCheckpointRows());
  if(rows.length&&!await withMeterTimeout(chrome.runtime.sendMessage({type:'final-checkpoint',rows}),15000,
      'Saving the previous hunt timed out. Try Connect again.')){
    throw Error('The latest hunt could not be saved. The previous meter is still recording.');
  }
  if(Date.now()>expires)throw Error('Transfer expired. Try Connect again.');
  await disconnect('Capture transferred to another Poet companion window.');
  return {released:true};
}
chrome.tabs.getCurrent().then(meterTab=>{
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if(sender.id!==chrome.runtime.id || sender.tab || message?.meterTabId!==meterTab?.id)return;
    if(message.type==='meter-state'){
      reply({gameTab:tabId,active:connected||pending||Boolean(updatePause),pending});
      return;
    }
    if(message.type==='release-meter'&&message.gameTab===tabId){
      releaseMeter(message.expires).then(reply,error=>reply({error:error.message}));
      return true;
    }
    if(message.type==='pause-for-extension-update'){
      pauseForExtensionUpdate().then(reply,error=>reply({error:error.message}));
      return true;
    }
    if(message.type==='cancel-extension-update'&&updatePause){
      const {reconnect}=updatePause;
      updatePause=null;controls();
      if(reconnect)connect();
    }
  });
});
window.addEventListener('load',async()=>{
  const screen=new URL(location.href),nonce=screen.searchParams.get('updateResume');
  if(!nonce)return;
  screen.searchParams.delete('updateResume');
  history.replaceState(history.state,'',screen);
  const key='extension-update-reconnect:'+tabId;
  const handoff=(await chrome.storage.session.get(key))[key];
  if(!handoff||handoff.nonce!==nonce||handoff.expires<Date.now())return;
  await chrome.storage.session.remove(key);
  await connect();
  if(handoff.focus){
    try{
      const game=await chrome.tabs.update(tabId,{active:true});
      await chrome.windows.update(game.windowId,{focused:true});
    }catch{
      // The game tab or its window can close during reconnect.
    }
  }
},{once:true});
window.addEventListener('pagehide',()=>{
  const rows=finalCheckpointRows();
  if(rows.length)chrome.runtime.sendMessage({type:'final-checkpoint',rows}).catch(()=>{});
  if(connected){
    // Dispatch both commands while this window still exists.
    removeTracker();
    chrome.debugger.detach(target).catch(()=>{});
  }
});

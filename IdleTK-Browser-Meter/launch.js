importScripts('display-number.js','previous-hunt.js','hunt-simulator.js','simulator-check.js','cave-catalog.js','cave-labels.js','database.js','hunt-summary.js','hunt-insights.js','performance.js',
  'weapon-data.js','tier-catalog.js','held-model.js','role-ratings.js','tier-model.js','tier-cycle.js');
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(message?.type==='review-hunt'&&typeof message.id==='string'&&sender.url?.startsWith(chrome.runtime.getURL('meter.html')+'?')){
    saveHuntReview(message.id).then(()=>reply(true),()=>reply(false));return true;
  }
  if(message?.type!=='final-checkpoint'||!sender.url?.startsWith(chrome.runtime.getURL('meter.html')+'?'))return;
  const rows=message.rows.filter(row=>row.archiveSentryOnly===true);
  writeRuns(rows).then(()=>recordProfiles(rows.map(r=>({name:r.actor,role:r.role})))).then(()=>Promise.all([...new Set(rows.map(r=>r.hunt))].map(saveHuntReview))).then(()=>reply(true),()=>reply(false));
  return true;
});
importScripts('screen-reload.js');
if(!localBeta)importScripts('automatic-updates.js');
const archiveUrl=chrome.runtime.getURL('archive.html');
let openingArchive=Promise.resolve();
function openArchive(section){
  // Serialize opens so two quick clicks reuse the same window.
  const next=openingArchive.catch(()=>{}).then(async()=>{
    const url=archiveUrl+'#'+section;
    const contexts=await chrome.runtime.getContexts({contextTypes:['TAB']});
    const found=contexts.find(c=>c.frameId===0&&c.documentUrl?.split('#')[0]===archiveUrl&&c.tabId>=0);
    if(!found){await chrome.windows.create({url:section==='history'?archiveUrl:url,type:'popup',width:1060,height:800});return}
    await chrome.tabs.update(found.tabId,{active:true,url});
    await chrome.windows.update(found.windowId,{focused:true});
  });
  openingArchive=next;return next;
}
async function askMeter(context,type,ms,details={}){
  let timer;
  try{
    return await Promise.race([
      chrome.runtime.sendMessage({type,meterTabId:context.tabId,...details}),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms)})
    ]);
  }catch{return null}
  finally{clearTimeout(timer)}
}
const meterState=context=>askMeter(context,'meter-state',2000);
async function releasePreviousMeter(gameTab,requester){
  const contexts=await chrome.runtime.getContexts({contextTypes:['TAB']});
  for(const peer of contexts){
    if(peer.frameId!==0||peer.tabId===requester||boundGameTab(peer.documentUrl)!==gameTab)continue;
    const state=await meterState(peer);
    if(!state?.active)continue;
    if(state.pending)throw Error('The previous meter is still connecting. Try Connect again in a moment.');
    const result=await askMeter(peer,'release-meter',20000,{gameTab,expires:Date.now()+18000});
    if(!result?.released)throw Error(result?.error||'The previous meter could not save its capture. Try Connect again.');
  }
  return {ok:true};
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(message?.type!=='request-meter-handoff'||sender.id!==chrome.runtime.id||sender.frameId!==0||
     !sender.tab||!message.gameTab||boundGameTab(sender.url)!==message.gameTab)return;
  releasePreviousMeter(message.gameTab,sender.tab.id).then(reply,error=>reply({error:error.message}));
  return true;
});
async function openMeter(tab){
  const contexts=await chrome.runtime.getContexts({contextTypes:['TAB']});
  const meters=contexts.filter(c=>c.frameId===0&&boundGameTab(c.documentUrl)===tab.id);
  const states=await Promise.all(meters.map(meterState));
  // Prefer the recording window over a disconnected duplicate.
  const candidates=meters.map((context,i)=>({context,state:states[i]}))
    .filter(m=>m.state?.gameTab===tab.id).sort((a,b)=>Number(b.state.active)-Number(a.state.active));
  for(const {context} of candidates){
    try{
      const current=await chrome.tabs.update(context.tabId,{active:true});
      const win=await chrome.windows.get(current.windowId);
      if(win.state==='minimized')await chrome.windows.update(win.id,{state:'normal'});
      await chrome.windows.update(win.id,{focused:true});
      return;
    }catch{ /* Window closed while it was being restored. */ }
  }
  const url=chrome.runtime.getURL('meter.html')+'?tab='+tab.id;
  await chrome.windows.create({url,type:'popup',width:1240,height:780});
}
const openingMeters=new Map();
chrome.action.onClicked.addListener(async tab => {
  const game=new URL(tab.url||'about:blank').origin==='https://play.idletk.com';
  if(!game){await openArchive('history');return}
  if(!openingMeters.has(tab.id)){
    openingMeters.set(tab.id,openMeter(tab).finally(()=>openingMeters.delete(tab.id)));
  }
  return openingMeters.get(tab.id);
});

if(!localBeta)importScripts('shared-store.js','shared-github.js');

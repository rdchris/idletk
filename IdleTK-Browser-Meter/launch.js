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
chrome.action.onClicked.addListener(async tab => {
  const game=new URL(tab.url||'about:blank').origin==='https://play.idletk.com';
  if(!game){await openArchive('history');return}
  const url=chrome.runtime.getURL('meter.html')+'?tab='+tab.id;
  const existing=(await chrome.runtime.getContexts({contextTypes:['TAB']})).find(c=>{
    if(!c.documentUrl || c.frameId!==0)return false;
    const screen=new URL(c.documentUrl);
    return screen.origin+screen.pathname===chrome.runtime.getURL('meter.html')&&screen.searchParams.get('tab')===String(tab.id);
  });
  if(existing) await chrome.windows.update(existing.windowId,{focused:true});
  else await chrome.windows.create({url,type:'popup',width:1240,height:780});
});

if(!localBeta)importScripts('shared-store.js','shared-github.js');

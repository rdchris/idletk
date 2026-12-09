const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('IdleTK-Browser-Meter/automatic-updates.js','utf8');

function setup({permission=true, version='1.1', disk='1.0', failSave=false}={}) {
  const handlers={}, calls=[], zip=Buffer.from('package');
  class Bytes extends Uint8Array { static fromBase64(s){return Buffer.from(s,'base64')} toBase64(){return Buffer.from(this).toString('base64')} }
  const event = name => ({addListener:fn=>{handlers[name]=fn}});
  const context=vm.createContext({Uint8Array:Bytes,TextDecoder,AbortSignal,console:{warn:(...x)=>calls.push(['error',...x])},
    preparingReload:false,prepareExtensionReload:async v=>{calls.push(['save',v]);if(failSave)throw Error('save failed')},
    chrome:{runtime:{getManifest:()=>({version:'1.0'}),getURL:x=>x,onInstalled:event('installed'),onStartup:event('startup'),
      sendNativeMessage:async(_host,message)=>{calls.push(['install',message.version]);return {version:message.version}},reload:()=>calls.push(['reload'])},
      alarms:{create:(name,options)=>calls.push(['schedule',name,options.periodInMinutes]),onAlarm:event('alarm')},
      permissions:{contains:async()=>permission},storage:{local:{get:async()=>({extensionUpdateGitHubToken:'token'})}}},
    fetch:async url=>{
      if(url==='manifest.json')return {ok:true,json:async()=>({version:disk})};
      if(url.includes('/git/ref/'))return {ok:true,json:async()=>({ref:'refs/heads/main',object:{type:'commit',sha:'a'.repeat(40)}})};
      if(url.includes('/manifest.json?'))return {ok:true,json:async()=>({type:'file',encoding:'base64',content:Buffer.from(JSON.stringify({version})).toString('base64')})};
      if(url.includes('/contents/'))return {ok:true,json:async()=>({type:'file',sha:'b'.repeat(40),size:zip.length})};
      return {ok:true,blob:async()=>({size:zip.length,arrayBuffer:async()=>zip})};
    }});
  vm.runInContext(source,context);
  return {handlers,calls};
}
test('alarm installs a newer release and saves capture before reloading',async()=>{
  const {handlers,calls}=setup(); handlers.startup();
  await handlers.alarm({name:'check-published-companion-release'});
  assert.deepEqual(calls,[['schedule','check-published-companion-release',15],['install','1.1'],['save','1.1'],['reload']]);
});
test('no permission or no newer release leaves capture alone',async()=>{
  for(const options of [{permission:false},{version:'1.0'}]){
    const {handlers,calls}=setup(options);await handlers.alarm({name:'check-published-companion-release'});assert.deepEqual(calls,[]);
  }
});
test('an already installed update reloads only after saving; failed saves do not reload',async()=>{
  const {handlers,calls}=setup({disk:'1.2',failSave:true});
  await handlers.alarm({name:'check-published-companion-release'});
  assert.deepEqual(calls.slice(0,1),[['save','1.2']]);
  assert.equal(calls.some(call=>call[0]==='reload'),false);
});

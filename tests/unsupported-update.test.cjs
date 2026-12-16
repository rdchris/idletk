const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '../IdleTK-Browser-Meter/extension-updates.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

test('unsupported client checks GitHub, shows character B, retries and finds a newer Windows package', async () => {
  const elements = new Map(), events = {}, requests = [];
  let version = '1.0', online = true;
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      classList: {names:new Set(), add(name){this.names.add(name)}, remove(name){this.names.delete(name)}, toggle(){}},
      attributes:new Set(), setAttribute(name){this.attributes.add(name)}, removeAttribute(name){this.attributes.delete(name)},
      showModal(){this.open=true}, close(){this.open=false}, prepend(){}
    });
    return elements.get(id);
  }
  element('extensionSourceForm').elements = Object.assign([], {token:{}});
  const window = {addEventListener:(name,handler)=>{events[name]=handler}};
  window.top = window;
  const context = vm.createContext({window, TextDecoder, Uint8Array:{fromBase64:s=>Buffer.from(s,'base64')}, AbortSignal,
    document:{getElementById:element, createElement:element, querySelector:element, body:{insertAdjacentHTML(){}}},
    chrome:{runtime:{getManifest:()=>({version:'1.0'}),getURL:x=>x,getPlatformInfo:async()=>({os:'win'}),
      sendMessage:()=>assert.fail('must not reload the incompatible version')},
      permissions:{contains:async p=>!p.permissions,request:async()=>false},storage:{local:{get:async()=>({extensionUpdateGitHubToken:'test'})}}},
    fetch:async url=>{
      requests.push(url);
      if(url==='manifest.json')return {ok:true,json:async()=>({version:'1.0'})};
      if(!online)throw Error('Network unavailable');
      if(url.includes('/git/ref/'))return {ok:true,json:async()=>({ref:'refs/heads/main',object:{type:'commit',sha:'a'.repeat(40)}})};
      return {ok:true,json:async()=>({type:'file',encoding:'base64',content:Buffer.from(JSON.stringify({version})).toString('base64')})};
    }});
  vm.runInContext(source,context);
  const portrait={name:'Current player',image:'data:image/png;base64,test'};
  const checkAlert = expected => {
    assert.equal(element('button').classList.names.has('unsupportedUpdate'),expected);
    assert.equal(element('.extensionUpdateDialog').attributes.has('data-update-needed'),expected);
  };
  checkAlert(false);
  await events['idletk-unsupported-client']({detail:{portrait}});
  await settle();
  checkAlert(true);
  assert.equal(element('extensionUpdateStatus').textContent,'No Poet companion update available for this version of Idletk');
  assert.equal(element('unsupportedPlayer').src,portrait.image);
  assert.match(element('unsupportedPlayer').alt,/Current player/);
  const retry=element('extensionRetry');
  assert.equal(retry.textContent,'Check again');
  online=false;retry.onclick();await settle();
  assert.equal(element('extensionUpdateStatus').textContent,'Network unavailable');
  checkAlert(true);
  assert.equal(element('unsupportedPlayer').hidden,true);
  online=true;version='1.1';retry.onclick();await settle();
  assert.equal(requests.filter(u=>u.includes('/git/ref/')).length,3);
  assert.match(element('extensionUpdateStatus').textContent,/Allow access to the local update helper/);
  assert.equal(element('extensionDownload').hidden,false);
  checkAlert(true);
  events['idletk-capture-connected']();
  checkAlert(false);
  assert.equal(element('.extensionUpdateDialog').open,false);
});

test('Windows installs an available update automatically when helper access is granted', async () => {
  const elements=new Map(), events={}, calls=[];
  function element(id) {
    if(!elements.has(id)) elements.set(id,{classList:{add(){},remove(){},toggle(){}},setAttribute(){},
      removeAttribute(){},showModal(){this.open=true},prepend(){}});
    return elements.get(id);
  }
  element('extensionSourceForm').elements=Object.assign([],{token:{}});
  const window={addEventListener:(name,handler)=>events[name]=handler}; window.top=window;
  const zip=Buffer.from('test package');
  class Bytes extends Uint8Array { static fromBase64(s){return Buffer.from(s,'base64')} toBase64(){return Buffer.from(this).toString('base64')} }
  const context=vm.createContext({window,TextDecoder,Uint8Array:Bytes,AbortSignal,localStorage:{getItem:()=>null},
    document:{getElementById:element,createElement:element,querySelector:element,body:{insertAdjacentHTML(){}}},
    chrome:{runtime:{getManifest:()=>({version:'1.0'}),getURL:x=>x,getPlatformInfo:async()=>({os:'win'}),
      sendNativeMessage:async(name,request)=>{calls.push(['install',name,request.version]);return {version:request.version}},
      sendMessage:async message=>{calls.push(['reload',message.version]);return {ok:true}}},
      permissions:{contains:async()=>true},storage:{local:{get:async()=>({extensionUpdateGitHubToken:'test'})}}},
    fetch:async url=>{
      if(url==='manifest.json')return {ok:true,json:async()=>({version:'1.0'})};
      if(url.includes('/git/ref/'))return {ok:true,json:async()=>({ref:'refs/heads/main',object:{type:'commit',sha:'a'.repeat(40)}})};
      if(url.includes('/manifest.json?'))return {ok:true,json:async()=>({type:'file',encoding:'base64',content:Buffer.from('{"version":"1.1"}').toString('base64')})};
      if(url.includes('/contents/'))return {ok:true,json:async()=>({type:'file',sha:'b'.repeat(40),size:zip.length})};
      return {ok:true,blob:async()=>({size:zip.length,arrayBuffer:async()=>zip})};
    }});
  vm.runInContext(source,context);
  await events['idletk-unsupported-client']({detail:{}});
  await settle(); await settle();
  assert.deepEqual(calls,[['install','com.rdchris.idletk_updater','1.1'],['reload','1.1']]);
});

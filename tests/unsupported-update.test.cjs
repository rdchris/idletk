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
      classList: {add(){}, remove(){}, toggle(){}}, setAttribute(){}, removeAttribute(){},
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
      permissions:{contains:async()=>true},storage:{local:{get:async()=>({extensionUpdateGitHubToken:'test'})}}},
    fetch:async url=>{
      requests.push(url);
      if(url==='manifest.json')return {ok:true,json:async()=>({version:'1.0'})};
      if(!online)throw Error('Network unavailable');
      if(url.includes('/git/ref/'))return {ok:true,json:async()=>({ref:'refs/heads/main',object:{type:'commit',sha:'a'.repeat(40)}})};
      return {ok:true,json:async()=>({type:'file',encoding:'base64',content:Buffer.from(JSON.stringify({version})).toString('base64')})};
    }});
  vm.runInContext(source,context);
  const portrait={name:'Current player',image:'data:image/png;base64,test'};
  await events['idletk-unsupported-client']({detail:{portrait}});
  await settle();
  assert.equal(element('extensionUpdateStatus').textContent,'No Poet companion update available for this version of Idletk');
  assert.equal(element('unsupportedPlayer').src,portrait.image);
  assert.match(element('unsupportedPlayer').alt,/Current player/);
  const retry=element('extensionRetry');
  assert.equal(retry.textContent,'Check again');
  online=false;retry.onclick();await settle();
  assert.equal(element('extensionUpdateStatus').textContent,'Network unavailable');
  assert.equal(element('unsupportedPlayer').hidden,true);
  online=true;version='1.1';retry.onclick();await settle();
  assert.equal(requests.filter(u=>u.includes('/git/ref/')).length,3);
  assert.match(element('extensionUpdateStatus').textContent,/1\.1 is available/);
  assert.equal(element('extensionDownload').hidden,false);
  events['idletk-capture-connected']();
  assert.equal(element('.extensionUpdateDialog').open,false);
});

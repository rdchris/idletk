const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, '../IdleTK-Browser-Meter/meter.js'), 'utf8');
const game = 'https://play.idletk.com';

test('debugger recovery handles orphaned sessions, failed saves and navigation', async () => {
  async function run({owned=false, saveError=false, released=false, navigated=false}={}) {
    const calls=[];
    const event={addListener() {}};
    const context=vm.createContext({
      URL, URLSearchParams, crypto, GAME_ORIGIN:game, location:{search:'?tab=17'},
      document:{getElementById:()=>({dataset:{}})}, window:{addEventListener() {}}, setTimeout:fn=>fn(),
      chrome:{
        tabs:{getCurrent:async()=>({id:5}), get:async()=>({url:navigated&&calls.length?'https://example.org':game})},
        runtime:{onMessage:event,async sendMessage(message){
          assert.equal(message.gameTab,17);
          calls.push(message.type);
          return saveError?{error:'Save failed'}:{ok:true};
        }},
        debugger:{onDetach:event,onEvent:event,
          async attach(){
            calls.push('attach');
            if(!calls.includes('detach')&&!(released&&calls.length>1))
              throw Error('Another debugger is already attached to the tab with id: 17.');
          },
          async detach({tabId}){
            assert.equal(tabId,17);
            if(!owned)throw Error('Not attached');
            calls.push('detach');
          }
        }
      }
    });
    vm.runInContext(source,context);
    let message='';
    try{await context.attachGameDebugger()}catch(error){message=error.message}
    return {calls,message};
  }
  assert.deepEqual(await run({released:true}),{calls:['attach','attach'],message:''});
  const probe=['attach','attach','request-meter-handoff'];
  assert.deepEqual(await run({owned:true}),{calls:[...probe,'detach','attach'],message:''});
  const duplicate=await run({owned:true,saveError:true});
  assert.deepEqual(duplicate.calls,probe);
  assert.match(duplicate.message,/Save failed/);
  const external=await run();
  assert.deepEqual(external.calls,[...probe,'attach']);
  assert.match(external.message,/busy game tab/);
  assert.deepEqual((await run({navigated:true})).calls,['attach']);
});

test('closing a meter removes its tracker and reconnect recovers missed cleanup', async () => {
  const page = vm.createContext({});
  const support = readFileSync(path.join(__dirname, '../IdleTK-Browser-Meter/support.js'), 'utf8');
  const tracker = vm.runInNewContext(support + '\nbuildSupportTracker()');
  const other = 'IdleTK meter ' + crypto.randomUUID();
  page[other] = 'page-owned value';
  const calls = [];
  let close;
  const event = {addListener() {}};
  const meter = vm.createContext({
    crypto, URLSearchParams, location: {search: '?tab=17'},
    document: {getElementById: () => ({})},
    window: {addEventListener(name, handler) { if (name === 'pagehide') close = handler; }},
    pendingSegments: new Map(),
    chrome: {tabs: {getCurrent: async () => ({id: 5})}, runtime: {onMessage: event}, debugger: {
      onDetach: event, onEvent: event,
      async sendCommand(target, method, {expression}) { calls.push(method); vm.runInContext(expression, page); },
      async detach() { calls.push('detach'); }
    }}
  });
  vm.runInContext(source, meter);
  const tag = vm.runInContext('connected=true; tag', meter);
  page[tag] = tracker;
  close();
  assert.deepEqual(calls, ['Runtime.evaluate', 'detach']);
  assert.equal(Object.hasOwn(page, tag), false);
  for (let i = 0; i < 5; i++) page['IdleTK meter ' + crypto.randomUUID()] = tracker;
  vm.runInContext('(' + vm.runInContext('removeStaleTrackers.toString()', meter) + ')()', page);
  assert.deepEqual(Object.keys(page), [other]);
});

async function tryConnection(url, targets) {
  const attempts = [];
  const classes = new Map();
  const connect = {classList: {toggle(name, value) { classes.set(name, value); }}};
  const elements = {connect, disconnect: {}, status: {dataset: {}}};
  const event = {addListener() {}};
  const context = vm.createContext({
    URL, URLSearchParams, crypto, GAME_ORIGIN: game, location: {search: '?tab=17'},
    document: {getElementById: id => elements[id]}, window: {addEventListener() {}},
    endPalaceAttempt() {}, caveMaps: new Map(), roomNames: new Map(), caveTitles: new Map(), sentryMaps: new Set(), stopTimer() {},
    chrome: {
      tabs: {get: async () => ({id: 17, url}), getCurrent: async () => ({id: 5})},
      runtime: {onMessage: event},
      debugger: {
        onDetach: event, onEvent: event, getTargets: async () => targets,
        async attach({tabId}) { attempts.push(tabId); throw Error('Attachment attempted'); }
      }
    }
  });
  vm.runInContext(source, context);
  const attempt = connect.onclick();
  assert.equal(classes.get('needsConnection'), false);
  assert.equal(classes.get('connecting'), true);
  assert.equal(connect.disabled, true);
  assert.equal(elements.disconnect.disabled, true);
  assert.equal(connect.textContent, 'Connecting…');
  await attempt;
  assert.equal(classes.get('needsConnection'), true);
  assert.equal(classes.get('connecting'), false);
  assert.equal(connect.disabled, false);
  assert.equal(connect.textContent, 'Connect to IdleTK');
  assert.match(elements.status.textContent, /^Not recording · Connection stopped · /);
  return attempts;
}

test('a restored meter can attach to its original game tab when Chrome omits tab.url', async () => {
  assert.deepEqual(await tryConnection(undefined, [{type: 'page', tabId: 17, url: game}]), [17]);
  assert.deepEqual(await tryConnection(game, []), [17]);
});

test('a restored meter rejects a different tab, origin or target type', async () => {
  const wrongTargets = [
    {type: 'page', tabId: 18, url: game},
    {type: 'worker', tabId: 17, url: game},
    {type: 'page', tabId: 17, url: 'https://example.org/'}
  ];
  assert.deepEqual(await tryConnection(undefined, wrongTargets), []);
  assert.deepEqual(await tryConnection('https://example.org/', [{type: 'page', tabId: 17, url: game}]), []);
});

function launcher(states){
  const calls=[],listeners=[];
  let click;
  const page=id=>'chrome-extension://poet/meter.html?tab='+id;
  const runtime={id:'poet',getURL:name=>'chrome-extension://poet/'+name,
    onMessage:{addListener:fn=>listeners.push(fn)},onInstalled:{addListener(){}},
    getContexts:async()=>Object.keys(states).map(id=>({tabId:+id,frameId:0,documentUrl:page(states[id].gameTab)})),
    async sendMessage({meterTabId:id,type}){
      calls.push([type,id]);
      if(type==='release-meter')return {released:true};
      if(states[id].crashed)throw Error('No receiver');
      if(states[id].hung)return new Promise(()=>{});
      return states[id];
    }};
  const context=vm.createContext({URL,localBeta:true,clearTimeout,setTimeout:fn=>setTimeout(fn,10),
    chrome:{runtime,action:{onClicked:{addListener:fn=>click=fn}},
      tabs:{onUpdated:{addListener(){}},onRemoved:{addListener(){}},
        async update(id){calls.push(['tab',id]);return {windowId:88}}},
      windows:{get:async id=>({state:'minimized',id}),
        async update(id,options){calls.push([options.state||'focus',id])},
        async create({url}){calls.push(['create',url])}}}});
  const load=name=>vm.runInContext(readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter',name),'utf8'),context);
  context.importScripts=name=>{if(name==='screen-reload.js')load(name)};
  load('launch.js');
  return {calls,open:()=>click({url:game,id:17}),handoff:()=>new Promise(resolve=>{
    const sender={id:'poet',frameId:0,tab:{id:5},url:page(17)};
    assert.ok(listeners.some(fn=>fn({type:'request-meter-handoff',gameTab:17},sender,resolve)));
  })};
}

test('toolbar selects and restores the recording meter even behind a duplicate',async()=>{
  const app=launcher({5:{gameTab:17,active:false},6:{gameTab:17,active:true},7:{gameTab:18,active:true}});
  await app.open();
  assert.deepEqual(app.calls,[['meter-state',5],['meter-state',6],['tab',6],['normal',88],['focus',88]]);
});

test('double click opens one replacement for crashed and hung windows',async()=>{
  const app=launcher({5:{gameTab:17,crashed:true},6:{gameTab:17,hung:true}});
  await Promise.all([app.open(),app.open()]);
  assert.deepEqual(app.calls,[['meter-state',5],['meter-state',6],['create','chrome-extension://poet/meter.html?tab=17']]);
});

test('handoff only releases a responsive owner of this game, never the requester',async()=>{
  const app=launcher({5:{gameTab:17,active:true},6:{gameTab:17,active:true},7:{gameTab:18,active:true},8:{gameTab:17,crashed:true}});
  assert.equal((await app.handoff()).ok,true);
  assert.deepEqual(app.calls,[['meter-state',6],['release-meter',6],['meter-state',8]]);
  const busy=launcher({6:{gameTab:17,active:true,pending:true}});
  assert.match((await busy.handoff()).error,/still connecting/);
});

test('handoff checkpoints before disconnect and preserves capture on storage failure',async()=>{
  const calls=[],event={addListener(){}};
  let saved=false,listener;
  const ctx=vm.createContext({URLSearchParams,crypto,structuredClone,setTimeout,clearTimeout,location:{search:'?tab=17'},
    document:{getElementById:()=>({})},window:{addEventListener(){}},
    chrome:{tabs:{getCurrent:async()=>({id:6})},debugger:{onDetach:event,onEvent:event},
      runtime:{id:'poet',onMessage:{addListener:fn=>listener=fn},async sendMessage(msg){
        calls.push(msg.type);assert.equal(msg.rows[0].hunt,123);return saved;
      }}}});
  vm.runInContext(source,ctx);
  await Promise.resolve();
  ctx.finalCheckpointRows=()=>[{hunt:123}];
  ctx.disconnect=async()=>calls.push('disconnect');
  vm.runInContext('connected=ready=true',ctx);
  const release=(expires=Date.now()+18000)=>new Promise(resolve=>listener({type:'release-meter',meterTabId:6,gameTab:17,expires},{id:'poet'},resolve));
  assert.match((await release()).error,/still recording/);
  assert.deepEqual(calls,['final-checkpoint']);
  saved=true;
  assert.match((await release(1)).error,/expired/);
  assert.equal((await release()).released,true);
  assert.deepEqual(calls,['final-checkpoint','final-checkpoint','disconnect']);
});

test('raw client downloads cannot be attached as game pages',async()=>{
  const raw=game+'/app.min.js?check=321';
  assert.deepEqual(await tryConnection(raw,[]),[]);
  assert.deepEqual(await tryConnection(undefined,[{type:'page',tabId:17,url:raw}]),[]);
});

test('poll exceptions and console handles are released without touching portrait groups',async()=>{
  const released=[],event={addListener(){}};
  let onEvent;
  const ctx=vm.createContext({URLSearchParams,crypto,location:{search:'?tab=17'},
    document:{getElementById:()=>({})},window:{addEventListener(){}},
    chrome:{tabs:{getCurrent:async()=>({id:5})},runtime:{onMessage:event},debugger:{
      onDetach:event,onEvent:{addListener:fn=>onEvent=fn},
      async sendCommand(target,method,params){
        if(method==='Runtime.releaseObject'){released.push(params.objectId);return}
        if(params.objectGroup)return {result:{objectId:'portrait'}};
        return {result:{objectId:'error'},exceptionDetails:{exception:{objectId:'cause'}}};
      }
    }}});
  vm.runInContext(source,ctx);
  vm.runInContext('connected=true',ctx);
  await ctx.cmd('Runtime.evaluate',{returnByValue:true});
  await ctx.cmd('Runtime.evaluate',{objectGroup:'portrait-read'});
  const args=[{objectId:'console'},{objectId:'console'},{value:'plain'}];
  onEvent({tabId:18},'Runtime.consoleAPICalled',{args});
  onEvent({tabId:17},'Runtime.consoleAPICalled',{args});
  onEvent({tabId:17},'Runtime.exceptionThrown',{exceptionDetails:{exception:{objectId:'throw'}}});
  assert.deepEqual(released,['error','cause','console','throw']);
});

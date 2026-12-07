const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadMeter() {
  const context = vm.createContext({
    crypto, structuredClone, live: {people: new Map()}, roomNames: new Map(), sentryMaps: new Map(),
    currentCaveTitle: () => 'Dragon 6', caveLabel: (_room, cave) => cave,
    catalogSentryRoom: () => false,
    $: () => ({addEventListener() {}}), setInterval() {},
    MutationObserver: class {observe() {}}
  });
  for (const file of ['database', 'hunt-summary', 'journal', 'shared-store', 'role-ratings', 'tier-model', 'evidence-pickers',
    'weapon-history', 'weapon-mana', 'weapon-timers', 'weapon-records']) {
    vm.runInContext(readFileSync(path.join(__dirname, '../IdleTK-Browser-Meter', file+'.js'), 'utf8'), context);
  }
  return context;
}

test('cooldown samples survive checkpoints and pool by slot and wielder', () => {
  const meter = loadMeter();
  const reading = vm.runInContext(`
    context='ordinary|';activeCave='dragon';poetName='Sonia';busy=true;
    benchActor('Sonia').role='Player';
    const totals=new Map();
    const weapons=[
      {owner:'Sonia',slot:'Main hand',rest:200},
      {owner:'Sonia',slot:'Bag 1',rest:400},
      {owner:'Sonia',slot:'Bag 2',rest:100},
      {owner:'Alpha',slot:'Recruit',rest:300},
      {owner:'Beta',slot:'Recruit',rest:0},
      {owner:'Sonia',slot:'Bag',rest:500,passive:true}
    ].map(row=>({key:'flameblade',item:'flameblade',...row}));
    const first=observeWeaponRest(totals,null,{now:0,rows:weapons});
    const second=observeWeaponRest(totals,first,{now:500,rows:weapons.map(row=>({...row,rest:0}))});
    const older=segmentRecords(500);
    const third=observeWeaponRest(totals,second,{now:1000,rows:weapons});
    observeWeaponRest(totals,third,{now:5000,rows:weapons});
    const latest=segmentRecords(5000);
    const merged=latest.map((row,index)=>mergeRunCheckpoint(row,older[index],true));
    const shared=latest.map((row,index)=>sharedRun({...row,weaponRest:undefined},older[index]));
    const saved=collectWeaponRecords([summarizeWeaponRecordHunt(merged)]);
    const olderGroups=collectWeaponRecords([summarizeWeaponRecordHunt(shared)]);
    const breakdown=groups=>Object.fromEntries(groups.map(group=>[group.slot,[group.restMs,group.restObservedMs,weaponRestPercent(group)]]));
    rotateSegment(5000);
    context='newroom|';
    benchActor('Sonia');
    ({current:breakdown(saved),previous:breakdown(olderGroups),
      newSegment:segmentRecords(5500)[0].weaponRest});
  `, meter);
  assert.deepEqual(JSON.parse(JSON.stringify(reading.current)), {
    main: [200, 1000, 20], bag: [400, 1000, 40], recruit: [300, 2000, 15]
  });
  assert.deepEqual(JSON.parse(JSON.stringify(reading.previous)), {
    main: [200, 500, 40], bag: [400, 500, 80], recruit: [300, 1000, 30]
  });
  assert.equal(reading.newSegment, undefined);
});

test('unsampled hunts do not dilute cooldown percentage or turn missing readings into zero', () => {
  const meter = loadMeter();
  const result = vm.runInContext(`
    const original={id:'old|Alpha',hunt:'old',segment:'old',source:'Capture',duration:1200000,
      room:'ordinary|',cave:'Dragon 6',actor:'Alpha',role:'Warrior',weapon:'flameblade'};
    const sampled={...original,id:'new|Alpha',hunt:'new',segment:'new',cave:'Rat 3',
      weaponRest:[{family:'flameblade',slot:'recruit',items:['flameblade'],restMs:0,observedMs:500}]};
    const records=[summarizeWeaponRecordHunt([original]),summarizeWeaponRecordHunt([sampled])];
    ({all:weaponRestPercent(collectWeaponRecords(records)[0]),
      older:weaponRestPercent(collectWeaponRecords(records,'Dragon 6')[0])});
  `, meter);
  assert.equal(result.all, 0);
  assert.equal(result.older, null);
});

test('loadout summary keeps ordinary weapons and distinct relic slots without countdowns', () => {
  const meter=loadMeter();
  meter.rankWeapon=item=>({name:item,label:item});
  const party=[{name:'Sonia',item:'staff',bagReading:'["leaf","leaf"]'},{name:'Ally',item:'spear'}];
  const slots=[1200,3500].map((rest,i)=>({owner:'Sonia',slot:'Bag '+(i+1),item:'leaf',rest,active:0,charges:null}));
  const result=Array.from(meter.partyWeaponSummary(party,slots),r=>[r.owner,r.label,r.slot,Object.hasOwn(r,"status")]);
  assert.deepEqual(result,[['Sonia','staff','Held',false],['Sonia','leaf','Bag 1',false],['Sonia','leaf','Bag 2',false],['Ally','spear','Held',false]]);
});

test('loadout cards ignore momentary states and keep counting once a status is confirmed', () => {
  const meter=loadMeter(), history={};
  const read=(at,fields={})=>meter.confirmWeaponTimer(history,{rest:0,active:0,charges:null,...fields},at);

  assert.equal(read(0),null);
  assert.equal(read(500),null);
  assert.equal(read(1000).label,'Ready to roll');
  assert.equal(read(1250,{active:400}).label,'Ready to roll');
  assert.equal(read(1500).label,'Ready to roll');

  assert.equal(read(2000,{rest:5000}).label,'Ready to roll');
  assert.equal(read(2500,{active:700}).label,'Ready to roll');
  assert.equal(read(3000,{rest:4000}).label,'Ready to roll');
  assert.equal(read(3500,{active:700}),null);
  assert.equal(read(4000,{rest:3000}),null);
  assert.equal(read(4500,{rest:2500}),null);
  assert.equal(read(5000,{rest:2000}).label,'Resting');
  assert.equal(read(5500,{rest:1500}).remaining,1500);
});

test('a slot waiting on its new game timer cannot show a confirmed ready state', () => {
  const meter=loadMeter();
  const slot={key:'previous',cfg:{key:'flameblade'},readyAt:0};
  const scene={player:{name:'Sonia',alive:true,_procSlots:[slot]},time:{now:700},sys:{isActive:()=>true}};
  const row=()=>meter.readWeaponTimers(scene,()=>({item:'flameblade'})).rows[0];
  const history={};
  assert.equal(row().rest,null);
  assert.equal(meter.confirmWeaponTimer(history,row(),0),null);
  assert.equal(meter.confirmWeaponTimer(history,row(),2000),null);
  assert.equal(meter.confirmWeaponTimer(history,row(),2500),null);
  assert.equal(meter.confirmWeaponTimer(history,row(),3000).label,'Timer unavailable');
  slot.key=slot.cfg.key;
  assert.equal(meter.confirmWeaponTimer(history,row(),3500).label,'Timer unavailable');
  assert.equal(meter.confirmWeaponTimer(history,row(),4000).label,'Timer unavailable');
  assert.equal(meter.confirmWeaponTimer(history,row(),4500).label,'Ready to roll');
});

test('auto skills retain confirmed settings through scene gaps and reset on reconnect',()=>{
  const ctx=vm.createContext({document:{addEventListener(){}}});
  vm.runInContext(readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter/timer-reminders.js'),'utf8'),ctx);
  const value=()=>vm.runInContext('skillSnapshot?.skills[0]?.auto',ctx);
  const reading=auto=>({skills:[{id:'heal',auto}],totem:null});
  ctx.observeAutoSkills(reading(true),1);
  ctx.observeAutoSkills(null,1);
  ctx.observeAutoSkills(reading(false),1);
  assert.equal(value(),true);
  ctx.observeAutoSkills(reading(true),1);
  ctx.observeAutoSkills(reading(false),1);
  assert.equal(value(),true);
  ctx.observeAutoSkills(reading(false),1);
  assert.equal(value(),false);
  ctx.observeAutoSkills(null,2);
  assert.equal(value(),undefined);
});

test('auto skills reappear when a watched skill needs attention and minimize when it clears',()=>{
  const rail={dataset:{},replaceChildren(...children){this.children=children},prepend(child){this.children.unshift(child)}};
  const restore={},status={},summary={setAttribute(){}},count={},names={},storage=new Map();
  const states=[],notices=[];
  const ctx=vm.createContext({
    document:{
      addEventListener(){},
      getElementById:id=>({autoSkillSummary:summary,autoSkillCount:count,autoSkillNames:names,autoSkillReadings:rail,autoSkillStatus:status,restoreAutoSkills:restore})[id],
      createElement:()=>({setAttribute(){},append(...children){this.children=children}})
    },
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
    cmd:async(method,{expression})=>notices.push(expression),
    setDashboardPanelEmpty:(id,empty)=>states.push([id,empty])
  });
  vm.runInContext(readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter/timer-reminders.js'),'utf8'),ctx);
  ctx.updateTimerReminders({skills:[{id:'heal',auto:true}]});
  assert.deepEqual(rail.children,[]);
  assert.deepEqual(states.at(-1),['autoSkillsPanel',true]);

  const disabled={skills:[{id:'heal',auto:false}]};
  ctx.updateTimerReminders(disabled,'');
  assert.equal(count.textContent,'1 off');
  assert.equal(names.textContent,'Heal');
  assert.equal(rail.dataset.alert,'colors');
  ctx.updateTimerReminders(disabled,'tiger_palace');
  assert.equal(rail.dataset.alert,'colors');
  assert.equal(notices.length,1);
  assert.match(notices[0],/\["Heal"\],true/);
  storage.set('auto-skill-panel-alert','pulse');
  ctx.updateTimerReminders(disabled,'arctic');
  assert.equal(rail.dataset.alert,'pulse');
  assert.equal(rail.children[0].children[0].textContent,'Heal');
  assert.deepEqual(states.at(-1),['autoSkillsPanel',false]);
  rail.children[0].children[2].onclick();
  assert.deepEqual(states.at(-1),['autoSkillsPanel',true]);
  assert.equal(rail.dataset.alert,'off');
  assert.equal(summary.hidden,true);
  assert.equal(restore.hidden,false);
  restore.onclick();
  assert.deepEqual(states.at(-1),['autoSkillsPanel',false]);

  const huntSettings={eye:'on',cycle:true,sentry:true,boss:false,chest:true,immortal:false};
  ctx.updateTimerReminders({skills:[{id:'heal',auto:true}],huntSettings});
  assert.equal(summary.hidden,false);
  assert.equal(count.textContent,'Auto skills OK');
  assert.equal(names.textContent,'Waking Eye on · Cycling on · Wait: Sentry, Chest');
  assert.equal(rail.dataset.alert,'off');
  assert.deepEqual(states.at(-1),['autoSkillsPanel',false]);
  storage.set('hunt-setting-preferences',JSON.stringify({eye:{expected:'off',show:false},boss:{expected:'on'}}));
  ctx.updateTimerReminders({skills:[{id:'heal',auto:true}],huntSettings});
  assert.equal(rail.dataset.alert,'pulse');
  assert.equal(count.textContent,'2 need attention');
  assert.match(summary.title,/Waking Eye on \(expected off\)/);
  assert.equal(rail.children[0].children.some(item=>item.textContent.startsWith('Waking Eye:')),false);
  ctx.updateTimerReminders({skills:[{id:'heal',auto:true}],huntSettings:{...huntSettings,eye:'unknown',boss:undefined}});
  assert.equal(rail.dataset.alert,'off');
  storage.delete('hunt-setting-preferences');
  ctx.updateTimerReminders({...disabled,huntSettings:{...huntSettings,eye:'off',sentry:false,boss:true}});
  assert.equal(names.textContent,'Waking Eye off · Cycling on · Wait: Boss, Chest · Heal');
  assert.equal(count.textContent,'1 off');
  ctx.updateTimerReminders({skills:[{id:'heal',auto:true}]});
  assert.deepEqual(states.at(-1),['autoSkillsPanel',true]);
});

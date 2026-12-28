const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');

function meter({persist=false}={}){
  const ctx=vm.createContext({
    crypto,structuredClone,performance,generation:1,updated:false,setInterval(){},$:()=>({}),ready:false,state:{},live:{people:new Map()},now:0,plan:{sites:[]},
    elapsed:()=>ctx.now,syncLiveRoster(){},resetLiveHunt(){ctx.now=0},startTimer(){},stopTimer(){},captureCaveArt(){},
    writeRuns:async()=>{},recordProfiles:async()=>{}
  });
  for(const file of ['cave-catalog','cave-labels','database','hunt-summary','previous-hunt','performance','journal','hunt-capture']){
    vm.runInContext(readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);
  }
  if(!persist)ctx.flushJournal=()=>{}; // Keep pending rows available for timing assertions.
  return ctx;
}

test('Tiger’s Steps survives a journal round trip, retries, gear changes and out-of-order sync',()=>{
  const ctx=meter(),run=source=>vm.runInContext(source,ctx);
  ctx.queueMicrotask=queueMicrotask;
  run(readFileSync('IdleTK-Browser-Meter/tiger-palace.js','utf8'));
  const frame=(id,at,phase)=>({id,at,phase,floor:185,mode:'climb',names:phase==='boss'?['Guardian']:[]});
  function visit(id,at,phase){
    ctx.now=at;
    ctx.receiveRoom({room:'TK000220|',name:'Sonia',bags:[],roster:[{name:'Sonia',role:'Player'},{name:'Ari',role:'Mage'}]},
      {cave:'tiger_palace',title:'Tiger Palace',name:'Earth Palace',sentry:false,palace:JSON.stringify(frame(id,at,phase))});
  }
  visit(1,1000,'trash');
  ctx.recordPalaceHit({...frame(1,2000,'trash'),boss:false},[{actor:'Ari',amount:500,effectiveAmount:400}],true);
  visit(1,6000,'boss');
  ctx.rotateSegment(6000);
  const first=run('[...pendingSegments.values()][0]');
  assert.equal(first.filter(r=>r.palaceFloors).length,1);
  visit(1,7000,'boss');
  ctx.recordPalaceHit({...frame(1,8000,'boss'),boss:true},[
    {actor:'Sonia',skill:'Skill support · Wind Master',support:true,amount:300,effectiveAmount:200},
    {actor:'Ari',skill:'Inferno',amount:100,effectiveAmount:80}],true);
  ctx.recordPalaceHit({...frame(1,8100,'boss'),boss:false},[{actor:'Ari',amount:100,effectiveAmount:100}],true);
  const partial=ctx.segmentRecords(8100)[0];
  visit(1,11000,'failed');
  visit(1,14000,'failed');
  visit(2,15000,'boss');
  ctx.recordPalaceHit({...frame(2,16000,'boss'),boss:null},[{actor:'Sonia',amount:900}],false);
  visit(2,18000,'clear');
  visit(2,25000,'clear');
  const saved=JSON.parse(JSON.stringify(ctx.segmentRecords(25000)));
  assert.equal(saved[0].damage,0);
  assert.equal(saved[0].palaceFloors.length,2);
  assert.equal(first[0].palaceFloors[0].members[1].damage,500);
  const archive=vm.createContext({});
  for(const file of ['database','shared-store','hunt-history']){
    vm.runInContext(readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),archive);
  }
  const attempts=new Map();
  for(const row of [...saved,...first,partial])archive.collectPalaceFloors(attempts,row.palaceFloors);
  assert.equal(attempts.size,2);
  const [failed,retry]=attempts.values();
  assert.equal(failed.result,'failed');
  assert.equal(failed.bossMs,5000);
  assert.equal(failed.names[0],'Guardian');
  const [party,ari,sonia]=archive.palaceRates(failed);
  assert.equal(party.dps,100);
  assert.equal(ari.dps,70);
  assert.equal(ari.bossDps,16);
  assert.equal(ari.phaseDps,40);
  assert.equal(sonia.bossDps,40);
  assert.equal(party.bossDps,56);
  assert.deepEqual(ari.bossSkills,[{skill:'Inferno',damage:80,events:1,peak:80}]);
  assert.deepEqual(sonia.bossSkills,[{skill:'Skill support · Wind Master',damage:200,events:1,peak:200}]);
  assert.equal(retry.members[0].bossSkills,undefined);
  assert.equal(retry.end,18000);
  assert.equal(archive.palaceRates(retry)[0].bossDps,null);
  assert.equal(archive.palaceRates(retry)[0].phaseDps,300);
  for(const merge of [archive.sharedRun,archive.mergeRunCheckpoint]){
    for(const [a,b] of [[partial,saved[0]],[saved[0],partial]]){
      const merged=merge(a,b,true);
      assert.equal(merged.palaceFloors.length,2);
      assert.equal(merged.palaceFloors[0].result,'failed');
      assert.deepEqual(merged.palaceFloors[0].members[0].bossSkills,sonia.bossSkills);
    }
  }
});

test('the 100-attempt live picker limit does not trim archived floors on a reused map',()=>{
  const ctx=meter(),run=source=>vm.runInContext(source,ctx);
  ctx.queueMicrotask=queueMicrotask;
  run(readFileSync('IdleTK-Browser-Meter/tiger-palace.js','utf8'));
  for(let id=1;id<=125;id++){
    ctx.now=id*1000;
    ctx.receiveRoom({room:'TK000220|',name:'Sonia',bags:[],roster:[{name:'Sonia',role:'Player'}]},
      {cave:'tiger_palace',title:'Tiger Palace',name:'Earth Palace',sentry:false,
       palace:JSON.stringify({id,floor:id,at:ctx.now,phase:'trash'})});
  }
  assert.equal(run('palaceAttempts.size'),100);
  const stored=new Map();
  for(const row of run('[...pendingSegments.values()].flat().concat(segmentRecords(elapsed()))')){
    ctx.collectPalaceFloors(stored,row.palaceFloors);
  }
  assert.equal(stored.size,125);
  assert.equal([...stored.values()][0].number,1);
});

test('idle room polls refresh bag stock without creating hunt consumption history',()=>{
  const ctx=meter();
  const read=count=>ctx.receiveRoom({room:'town|',roster:[],
    manaFoods:[{id:'wine',count}],vitaFoods:[],expCharms:{count:2},mealSupply:{count:3}},
    {cave:'',name:'Town'});
  read(5);
  read(7);
  assert.equal(ctx.live.idleSupplies.manaFoods.items[0].count,7);
  assert.equal(ctx.live.idleSupplies.charmMeter.previous.count,2);
  assert.equal(ctx.live.idleSupplies.mealSupply.count,3);
  assert.equal(ctx.live.manaFoods,undefined);
  assert.equal(ctx.updated,true);
});

test('each cave exit includes the leaderboard refresh in its final checkpoint',async()=>{
  const ctx=meter({persist:true}),checkpoints=[];
  ctx.writeRuns=async(rows,_restoring,options)=>checkpoints.push({rows,options});
  ctx.recordProfiles=async()=>{};
  const reviews=[],navigation=[];
  ctx.saveHuntReview=async id=>{reviews.push(id)};
  ctx.showCompletedHunt=id=>navigation.push(id);
  function visit(room,cave,sentry){
    ctx.receiveRoom({room,name:'Sonia',roster:[{name:'Sonia',role:'Player'}],bags:[]},
      {cave,title:cave,name:room,sentry});
  }
  for(const ms of [599999,600000]){
    visit('guard|','dragon',true);
    ctx.now=ms;
    visit('outside|','',false);
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.equal(checkpoints.length,2);
  assert.deepEqual(navigation,checkpoints.map(c=>c.rows[0].hunt));
  assert.deepEqual(reviews,navigation);
  const [first,second]=checkpoints;
  assert.notEqual(first.rows[0].hunt,second.rows[0].hunt);
  for(const [index,{rows,options}] of checkpoints.entries()){
    assert.equal(rows[0].duration,[599999,600000][index]);
    assert.equal(rows[0].huntComplete,true);
    assert.equal(options.finished,true);
    assert.equal(options.liveHunt,null);
    assert.notEqual(options.announce,false);
  }
  visit('guard|','dragon',true);
  ctx.now=60000;ctx.journalStop(false);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(checkpoints.length,3);
  assert.equal(reviews.length,3);
  assert.equal(navigation.length,2);
});

test('idle Sentry visits, renewals, loadout changes, checkpoints and cave exits use one hunt clock',()=>{
  const ctx=meter(),roster=[{name:'Sonia',role:'Player'},{name:'Recruit',role:'Warrior'}];
  const visit=(time,room,control='A',sentry=false,cave='dragon')=>{
    ctx.now=time;
    ctx.receiveRoom({room,name:'Sonia',roster,control,stamp:time,bags:[]},{cave,title:cave,name:room,sentry});
  };
  visit(0,'hall|');
  visit(20000,'guard|hall','A',true);
  visit(27000,'guard|hall','B',true);
  visit(36000,'guard|hall','B',true);
  // The timer renewed, then stopped ticking while still on the physical Sentry map.
  visit(39000,'guard|','B',true);
  visit(50000,'hall|');
  visit(60000,'other|Sentry','A',false); // A stale timer in a regular room.
  ctx.now=80000;
  const summary=ctx.newHuntSummary('test'),report=ctx.huntMeasurements('test');
  const snapshots=vm.runInContext('[...pendingSegments.values()].flat().concat(segmentRecords(elapsed()))',ctx);
  for(const row of snapshots){ctx.addHuntRow(summary,row);report.add(row)}
  assert.equal(ctx.liveSentryMs(ctx.now),30000);
  assert.equal(ctx.summarizeHunt(summary).sentryPct,37.5);
  const captured=report.finish().report;
  assert.equal(captured.sentryMs,30000);
  assert.equal(captured.duration,80000);
  assert.equal(ctx.caveHuntResult(captured).sentryPct,37.5);
  assert.equal(ctx.liveSentryMs(ctx.now),30000);
  visit(80000,'outside|','B',false,'');
  assert.equal(ctx.liveSentryMs(0),0);
  assert.equal(ctx.sentryPercent(ctx.liveSentryMs(0),0),null);
});

test('old archive room intervals backfill while a last-room snapshot or missing interval stays unknown',()=>{
  const ctx=meter();
  function measure(rows){
    const summary=ctx.newHuntSummary('old'),measures=ctx.huntMeasurements('old');
    for(const [i,part] of rows.entries())for(const actor of ['Sonia','Recruit']){
      const row={hunt:'old',id:i+'|'+actor,source:'Capture',actor,damage:0,weapon:'staff',...part};
      ctx.addHuntRow(summary,row);measures.add(row);
    }
    const {report}=measures.finish();
    const result=ctx.summarizeHunt(summary);
    assert.equal(result.sentryMs,report.sentryMs);
    return result.sentryPct;
  }
  const hall='TK060253|TK060250',guard='TK060255|',boss='TK060258|Sentry';
  assert.equal(measure([{room:hall,duration:60000,sentryMs:60000},{room:guard,duration:30000,sentryMs:0},{room:boss,duration:10000,sentryMs:10000}]),30);
  assert.equal(measure([{room:hall,duration:60000}]),0);
  assert.equal(measure([{room:guard,duration:1000},{room:'',duration:0}]),100);
  assert.equal(measure([{room:guard,duration:30000},{room:'',duration:10000}]),null);
  assert.equal(measure([{room:guard,source:'Legacy snapshot',duration:60000,sentryMs:60000}]),null);
  assert.equal(measure([{room:'TK999999|Sentry',duration:60000,sentryMs:60000}]),null);
  assert.equal(measure([{room:'new-map|',sentryRoom:true,duration:60000}]),100);
  assert.equal(measure([{room:'new-map|Sentry',sentryRoom:false,duration:60000}]),0);
  assert.equal(measure([{room:guard,duration:0}]),null);
  assert.equal(ctx.snapshotSentryMs({room:guard,sentryMs:60000}),null);
  assert.equal(ctx.snapshotSentryMs({sentryTiming:'physical-map',sentryMs:30000}),30000);
  assert.equal(ctx.formatSentryPercent(99.99),'>99.9%');
  assert.equal(ctx.formatSentryPercent(100),'100%');
});

test('Sentry comparisons pool measured time, include true zeroes and report percentage-point changes',()=>{
  const ctx=meter(),metric=vm.runInContext("recapMetrics.find(m=>m.key==='sentryMs')",ctx);
  const now={duration:1000000,sentryMs:500000};
  const previous=[{duration:1000000,sentryMs:0},{duration:3000000,sentryMs:1000000},{duration:2000000,sentryMs:null}];
  const comparison=ctx.recentHuntComparison(now,previous,metric);
  assert.equal(comparison.count,2);
  assert.equal(comparison.rate,50);
  assert.equal(comparison.average,25);
  assert.equal(comparison.delta,25);
});

test('Dragon 6 room classification uses the occupied map with stale or absent timers',()=>{
  const ctx=meter(),familyOf=()=>({family:'dragon',tier:6});
  const rooms={TK060253:{caveSystem:'DRAGON_5'},TK060255:{caveSystem:'DRAGON_5'},TK060258:{caveSystem:'DRAGON_5'}};
  const caves={DRAGON_5:{name:'Dragon 5',sentryRoomId:'TK060255'}};
  for(const [id,sentry] of [['TK060253',false],['TK060255',true],['TK060258',false]]){
    for(const timer of [true,false]){
      const scene={_mapId:id,_sentryReturnMapId:'TK060253',_sentryRoomTick:timer};
      assert.equal(ctx.gameRoomInfo(scene,rooms,caves,familyOf).sentry,sentry);
      assert.equal(ctx.catalogSentryRoom(id+'|'+(timer?'TK060253':'')),sentry);
    }
  }
  assert.doesNotMatch(ctx.roomLabel('TK060258|Sentry','Dragon 6'),/Sentry/);
});

test('party DPS pools only confirmed Sentry visits and counts idle Sentry time',()=>{
  const ctx=meter(),roster=[{name:'Sonia',role:'Player'}];
  const visit=(time,room,sentry)=>{
    ctx.now=time;
    ctx.receiveRoom({room,name:'Sonia',roster,control:'A',stamp:time,bags:[]},
      {cave:'dragon',title:'Dragon',name:room,sentry});
  };
  visit(0,'hall|',false);
  ctx.benchActor('Sonia').damage=9000;
  visit(10000,'guard|',true);
  ctx.benchActor('Sonia').damage=240;
  ctx.benchActor('Recruit').damage=160;
  assert.deepEqual({...ctx.sentryPartyTotals(14000)},{damage:400,ms:4000});
  visit(18000,'hall|',false);
  ctx.benchActor('Sonia').damage=99999;
  assert.deepEqual({...ctx.sentryPartyTotals(25000)},{damage:400,ms:8000});
  visit(30000,'guard|',true);
  assert.deepEqual({...ctx.sentryPartyTotals(32000)},{damage:400,ms:10000});
});

test('carousel stops share a hunt across laps and finalize on leaving either cave or depth',()=>{
  for(const exit of ['town','ox','dragon7']){
    const ctx=meter();
    const caves={DRAGON_6:{name:'Dragon 6'},TIGER_1:{name:'Tiger',zoneKey:'tiger_zone'},DRAGON_7:{name:'Dragon 7'},OX_2:{name:'Ox 2'}};
    const rooms={dragon:{caveSystem:'DRAGON_6'},tiger:{caveSystem:'TIGER_1'},town:{safe:true},ox:{caveSystem:'OX_2'},dragon7:{caveSystem:'DRAGON_7'}};
    const parse=key=>({family:key.split('_')[0].toLowerCase(),tier:Number(key.split('_')[1])});
    const scene={player:{threadPerks:{mythic_carousel:1}},caveCycleEnabled:true,
      caveCarouselStops:[{family:'dragon',tier:6},{family:'tiger',tier:1}],_tierZoneKey:(f,t)=>f+t+'_zone',
      carouselStopLabel:({family,tier})=>family[0].toUpperCase()+family.slice(1)+' '+tier};
    function visit(id){
      scene._mapId=id;
      const info=ctx.gameRoomInfo(scene,rooms,caves,parse);
      ctx.receiveRoom({room:id+'|',name:'Poet',roster:[{name:'Poet',role:'Player'}],bags:[]},info);
      return vm.runInContext('huntId',ctx);
    }
    const first=visit('dragon');
    assert.deepEqual(Array.from(vm.runInContext('activeCycleStops',ctx),s=>s.zone),['dragon6_zone','tiger_zone']);
    for(const id of ['tiger','dragon','tiger']){ctx.now+=2000;assert.equal(visit(id),first)}
    if(exit==='dragon7')assert.equal(visit('dragon'),first);
    assert.notEqual(visit(exit),first);
    assert.equal(vm.runInContext('activeCycleStops',ctx),null);
    scene.caveCycleEnabled=false;
    const single=visit('dragon');
    assert.notEqual(visit('tiger'),single);
    scene.caveCycleEnabled=true;
    scene.caveCarouselStops.pop();
    assert.notEqual(visit('dragon'),visit('tiger'));
  }
});

test('Store Room return saves the hunt once even with a stale sentry return map',async()=>{
  const ctx=meter({persist:true}),saved=[],opened=[];
  ctx.writeRuns=async rows=>saved.push(...rows);
  ctx.recordProfiles=async()=>{};
  ctx.saveHuntReview=async()=>{};
  ctx.showCompletedHunt=id=>opened.push(id);
  const roster=[{name:'Sonia',role:'Player'}];
  ctx.receiveRoom({room:'guard|sheep',name:'Sonia',roster,bags:[]},
    {cave:'sheep',title:'Sheep 6',name:'Sentry Room',sentry:true});
  ctx.now=965000;
  const map='TK002988',name='Kugnae Palace Store Room';
  const info=ctx.gameRoomInfo({_mapId:map,_sentryReturnMapId:'sheep'},
    {[map]:{safe:true,zoneName:name},sheep:{caveSystem:'sheep'}},{sheep:{maps:['sheep']}});
  assert.equal(info.cave,'');
  for(let i=0;i<3;i++)ctx.receiveRoom({room:map+'|',name:'Sonia',roster,bags:[]},info);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(saved.length,1);
  assert.equal(saved[0].huntComplete,true);
  assert.equal(saved[0].duration,965000);
  assert.deepEqual(opened,[saved[0].hunt]);
});

test('long hunts bound live buff detail while preserving totals and segment evidence',()=>{
  const ctx=meter();
  for(let i=0;i<4096;i++){
    const key='skill:'+JSON.stringify(['Valor',i,i]);
    ctx.recordBuff('Sonia',key,0,true);
    ctx.recordBuff('Sonia',key,10,false,3,8);
  }
  ctx.recordBuff('Sonia','skill:["Inspire",5000,5000]',0,true);
  const full=ctx.benchActor('Sonia').stats;
  assert.equal(Object.keys(full.buffCasts).length,4097);
  assert.equal(full.earlierBuffs,undefined);
  const live=ctx.journalSummary().Sonia;
  const recent=Object.values(live.buffCasts);
  assert.equal(recent.length,129);
  assert.ok(live.buffCasts['skill:["Valor",4095,4095]']);
  for(const [key,expected] of [['casts',4097],['damage',40960],['healing',12288],['effectiveDamage',32768]]){
    assert.equal(recent.reduce((sum,row)=>sum+(row[key]||0),live.earlierBuffs.Valor[key]),expected);
  }
  assert.equal(ctx.effectiveStats(live).earlierBuffs.Valor.damage,(4096-128)*8);
});

test('ordinary rooms keep buff totals without collecting unused checkpoint casts',()=>{
  const ctx=meter();
  vm.runInContext("context='normal|';sentryMaps.set('normal',false)",ctx);
  ctx.recordBuff('Sonia','skill:["Valor",100,100]',5,true,2,4);
  assert.equal(ctx.benchActor('Sonia').stats.buffCasts,undefined);
  assert.equal(Object.values(ctx.journalSummary().Sonia.buffCasts)[0].damage,5);
  vm.runInContext("context='guard|';sentryMaps.set('guard',true)",ctx);
  ctx.recordBuff('Sonia','skill:["Valor",200,200]',8,true,0,7);
  assert.equal(Object.values(ctx.benchActor('Sonia').stats.buffCasts)[0].damage,8);
});

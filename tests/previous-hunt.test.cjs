const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');
const {compactArchive}=require('./support/compact-archive.cjs');

function archive(rows,excluded=[]){
  const ctx=vm.createContext({});
  for(const file of ['cave-catalog','cave-labels','database','hunt-summary','previous-hunt','performance']){
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);
  }
  ctx.IDBKeyRange={only:id=>id,bound:(low,high)=>({low,high})};
  ctx.excludedHuntKeys=async()=>excluded;
  ctx.visitCompactEvidenceHunts=compactArchive(()=>rows.map(ctx.compactEvidenceRow),excluded);
  ctx.transact=async(store,mode,read)=>{
    const pending=[];
    if(store==='profiles'){
      read({get:()=>{const request={};pending.push(()=>request.onsuccess());return request}});
      while(pending.length)pending.shift()();
      return;
    }
    read({index:name=>({openCursor:(range,direction)=>{
      let records;
      if(name==='captureDate'){
        assert.equal(direction,'prev');
        records=rows.filter(r=>r.source===range.high[0]&&r.date<=range.high[1]).sort((a,b)=>b.date-a.date);
      }else{
        assert.equal(name,'hunt');
        records=range===null?[...rows].sort((a,b)=>a.hunt.localeCompare(b.hunt)):rows.filter(r=>r.hunt===range);
      }
      const request={};
      function advance(){
        const value=records.shift();
        request.result=value?{value,continue:()=>pending.push(advance)}:null;
        request.onsuccess();
      }
      pending.push(advance);
      return request;
    }})});
    while(pending.length)pending.shift()();
  };
  return async (id,options)=>ctx.withPreviousHunt((await ctx.readHuntMeasures(id)).report,options);
}

function hunt(id,started,seconds,actors,options={}){
  const recruits=actors.map(a=>a[0]).filter(name=>!['Sonia','Shared venom'].includes(name)).sort();
  return actors.map(([actor,dps,support=0,weapon='sword',kit='three skills'],i)=>({
    actor,id:id+'|'+actor,hunt:id,segment:id,role:actor==='Sonia'?'Player':'warrior',damage:dps*seconds,
    supportDamage:support===null?undefined:support*seconds,kit,weapon,started,date:started+1000*seconds,duration:1000*seconds,
    source:'Capture',archiveSentryOnly:true,sentryRoom:true,huntComplete:i===0,room:'TK060255|',cave:'Dragon 6',xp:seconds*100,kills:seconds/2,
    size:recruits.length+1,lineup:recruits.join(' / '),...options
  }));
}
const first=hunt('first',1000,900,[['Sonia',100,20],['Core',50],['A',8],['B',2],['Shared venom',2]]);
const second=hunt('second',1002000,1200,[['Sonia',80,25],['Core',51],['C',20,10],['D',15,5],['Shared venom',6]]);

test('unequal captures isolate a two-recruit rotation and the largest offsetting changes',async()=>{
  const result=(await archive([...first,...second])('second')).previousHunt;
  assert.deepEqual([...result.left],['A','B']);assert.deepEqual([...result.joined],['C','D']);
  assert.deepEqual([...result.bottom],['B','A']);
  assert.equal(result.rotationDelta,25);assert.equal(result.focus.length,4);
  assert.deepEqual(Array.from(result.factors,f=>[f.name,f.delta]),[['Recruit rotation',25],['Sonia',-20],['Other credited sources',4]]);
  assert.equal(result.factors[0].detail,'personal +10, support +15');
  assert.equal(result.factors[1].detail,'personal -25, support +5');
  assert.deepEqual(Array.from(result.metrics,m=>Array.from(m)),[['Sentry DPS',162,172],['Kill XP/hour',360000,360000],['Kills/min',30,30],['Sentry time',100,100,'pp']]);
});

test('history skips intervening caves, incomplete captures, snapshots and exclusions',async()=>{
  const template=[['Sonia',10],['Ally 1',0]];
  const current=hunt('current',2000000,900,template);
  const later=hunt('later',3100000,900,template);
  const middle=opts=>hunt('middle',901000,900,template,opts);
  const run=async(extra,excluded=[])=>archive([...first,...extra,...current,...later],excluded)('current');
  for(const options of [{cave:'Dragon 5'},{cave:'Tiger Palace'},{cave:'dragon'},{cave:null,room:'TK999999|'},
    {huntComplete:false},{source:'Snapshot'}]){
    const result=await run(middle(options));
    assert.equal(result.previousHunt.ended,901000);
    assert.deepEqual(Array.from(result.caveHistory.hunts,h=>h.id),['first']);
  }
  assert.equal((await run(middle({}),['middle'])).previousHunt.ended,901000);
  assert.equal((await run([],['first'])).caveHistory.hunts.length,0);
  assert.equal((await archive([...first,...second])('first')).previousHunt,undefined);
  assert.equal((await archive([...first,...second.map(r=>({...r,huntComplete:false}))])('second')).previousHunt,undefined);
});

test('same recruits track prior low contributors, weapons, kits and missing measurements',async()=>{
  const next=hunt('next',1002000,900,[['Sonia',0],['Core',50],['A',9,null,'axe','new kit'],['B',2]],{kills:undefined,xp:undefined});
  const result=(await archive([...first,...next])('next')).previousHunt;
  assert.deepEqual([...result.joined,...result.left],[]);
  assert.deepEqual(Array.from(result.focus,m=>m.name),['B','A']);
  const member=result.factors.find(f=>f.name==='A');
  assert.match(member.detail,/sword → axe.*new kit/);assert.doesNotMatch(member.detail,/personal|support/);
  assert.equal(result.metrics[1][2],null);assert.equal(result.metrics[2][2],null);
});

test('same-cave room changes share a baseline and unstable lineups cannot imply a slot swap',async()=>{
  const later=second.map(r=>({...r,id:'extra|'+r.actor,segment:'extra',room:'TK060255|TK060251',lineup:'Core / D',size:3,huntComplete:false}));
  const result=(await archive([...first,...second,...later])('second')).previousHunt;
  assert.equal(result.cave,'Dragon 6');assert.equal(result.rotationKnown,false);
  assert.deepEqual(Array.from(result.focus,r=>r.name),['B','A']);assert.ok(result.context.some(t=>t.includes('50%')));
  assert.equal((await archive([...first,...second,...later.map(r=>({...r,cave:'Dragon 5'}))])('second')).previousHunt,undefined);
});

test('a single recruit swap retains the other prior low contributor and explains recorded proc DPS',async()=>{
  const next=hunt('next',1002000,900,[['Sonia',100,20],['Core',50],['A',8],['C',30]]);
  next.find(r=>r.actor==='C').stats={procs:{forced:{damage:18000},natural:{damage:4500}}};
  const result=(await archive([...first,...next])('next')).previousHunt;
  assert.deepEqual(Array.from(result.focus,r=>r.name),['B','C','A']);
  assert.equal(result.rotationDelta,28);
  assert.match(result.factors[0].detail,/recorded weapon proc DPS [+]25/);
});

test('the newest ten qualifying prior hunts are counted once and exactly fifteen minutes qualifies on both sides',async()=>{
  const party=[['Sonia',100],['Core',30]],rows=[];
  for(let i=1;i<=12;i++)rows.push(...hunt('old'+i,i*1e6,901,party));
  rows.push(...hunt('short',13e6,899.999,party),...hunt('exact',14e6,900,party),
    ...hunt('over',15e6,900.001,party),...hunt('current',16e6,900,party));
  const read=archive(rows);
  const short=await read('short');
  assert.equal(short.previousHunt,undefined);assert.equal(short.caveHistory.hunts.length,0);
  assert.ok((await read('exact')).previousHunt);
  const r=await read('current');
  assert.deepEqual(Array.from(r.caveHistory.hunts,h=>h.id),['over','exact','old12','old11','old10','old9','old8','old7','old6','old5']);
  assert.equal(r.previousHunt.ended,15e6+900001);
  assert.deepEqual(Array.from((await read('old3')).caveHistory.hunts,h=>h.id),['old2','old1']);
});

test('whole-hunt time and XP span rooms once and preserve swapped weapons and zero-damage members',async()=>{
  const a=hunt('multi',1000,510,[['Sonia',100,0,'white_moon_axe'],['Core',0,0,'staff']],{huntComplete:false});
  const b=hunt('multi',511000,450,[['Sonia',0,0,'dark_staff'],['Core',0,0,'staff']],{segment:'next room',room:'TK060251|',sentryRoom:false});
  const result=await archive([...a,...b,...second])('second');
  const [prior]=result.caveHistory.hunts;
  assert.equal(prior.duration,960000);assert.equal(prior.xp,96000);assert.equal(prior.xpRate,360000);
  assert.equal(prior.dps,100);assert.deepEqual(Array.from(prior.members,m=>[m.name,m.weapons,m.dps]),
    [['Sonia','white moon axe / dark staff',100],['Core','staff',0]]);
  assert.equal((await archive([...a.map(r=>({...r,cave:'Dragon 5'})),...b,...second])('second')).caveHistory.hunts.length,0);
});

test('Hunt Complete shows the four latest completed parties in the exact cave, including short hunts',async()=>{
  const rows=[];
  function add(id,i,seconds=80,options={}){
    rows.push(...hunt(id,i*1e6,seconds,[['Sonia',10],['Recruit '+id,0]],options));
  }
  add('baseline',1,900);
  for(let i=2;i<=6;i++)add('short'+i,i,80,{portrait:'portrait '+i});
  add('other tier',7,80,{cave:'Dragon 5'});
  add('unfinished',8,80,{huntComplete:false});
  add('excluded',9);
  add('snapshot',10,80,{source:'Snapshot'});
  add('overlap',10.95);
  add('now',11,60,{portrait:'current portrait',lineup:'Recruit now / Unmeasured'});
  add('later',12,900);
  const read=archive(rows,['excluded']);
  const {caveHistory:history,previousHunt}=await read('now',{completionScreen:true});
  assert.equal(previousHunt,undefined);
  assert.equal(history.current.id,'now');
  assert.deepEqual(Array.from(history.current.members,m=>[m.name,m.portrait,m.dps]),
    [['Sonia','current portrait',10],['Recruit now','current portrait',0],['Unmeasured',undefined,null]]);
  assert.deepEqual(Array.from(history.hunts,h=>[h.id,h.members[1].name,h.members[1].portrait,h.members[1].dps,h.xpRate]),
    [6,5,4,3].map(i=>['short'+i,'Recruit short'+i,'portrait '+i,0,360000]));
  const long=await read('later',{completionScreen:true});
  assert.equal(long.previousHunt.ended,1900000);
  assert.deepEqual(Array.from(long.caveHistory.leaders,r=>r.id),[]);
  assert.deepEqual(Array.from(long.caveHistory.withCharms.leaders,r=>r.id),['baseline','later']);
});

test('Hunt Complete keeps the current party for first, unknown and excluded caves',async()=>{
  for(const [opts,excluded] of [[{},[]],[{cave:'Dragon',room:'TK999999|'},[]],[{},['only']],[{cave:'Tiger Palace'},[]]]){
    const read=archive(hunt('only',1000,30,[['Sonia',0]],opts),excluded);
    const {caveHistory:history}=await read('only',{completionScreen:true});
    assert.deepEqual(Array.from(history.current.members,m=>m.name),['Sonia']);
    assert.equal(history.hunts.length,0);
  }
});

test('unknown XP and genuine zero XP remain distinct; overlapping hunts cannot be a baseline',async()=>{
  const party=[['Sonia',1]];
  const runs=[...hunt('missing',1000,901,party,{xp:undefined}),...hunt('zero',1000000,901,party,{xp:0}),
    ...hunt('overlap',2000000,901,party),...hunt('current',2400000,900,party)];
  // A partial row from the overlapping hunt falls before the current start.
  runs.push(...hunt('overlap',2000000,200,party,{segment:'checkpoint',huntComplete:false}));
  const result=await archive(runs)('current');
  assert.deepEqual(Array.from(result.caveHistory.hunts,h=>[h.id,h.xp,h.xpRate]),[['zero',0,0],['missing',null,null]]);
});

test('the all-time board includes older and other-cave records and preserves the record at finish',async()=>{
  const rows=[],party=[['Sonia',20],['Core',0]];
  const add=(id,i,xp,other={})=>rows.push(...hunt(id,i*1e6,900,party,{xp,charmXp:0,...other}));
  add('old champion',1,12000,{cave:'Dragon 5'});
  add('old cave best',2,11000);
  for(let i=3;i<=15;i++)add('ordinary'+i,i,6000);
  add('short',16,1e8,{duration:599999});
  add('unfinished',17,1e8,{huntComplete:false});
  add('palace',18,1e8,{cave:'Tiger Palace'});
  add('missing',19,undefined);
  add('excluded',20,1e8);
  add('boosted',18.1,100000,{charmXp:95000});
  add('old unknown bonus',18.2,1e8,{charmXp:undefined});
  add('current',21,30000,{charmXp:15000});
  add('later',22,20000);
  const {caveHistory:h}=await archive(rows,['excluded'])('current');
  assert.equal(h.hunts.length,10);
  assert.deepEqual(Array.from(h.leaders.slice(0,4),r=>r.id),['later','current','old champion','old cave best']);
  assert.deepEqual(Array.from(h.caveLeaders.slice(0,3),r=>r.id),['later','current','old cave best']);
  const champion=h.leaders.find(r=>r.id==='old champion');
  assert.deepEqual(Array.from(champion.roster,m=>[m.name,m.items[0],m.dps]),[['Sonia','sword',20],['Core','sword',0]]);
  assert.deepEqual(Array.from(h.caveLeaders[0].roster,m=>m.name),['Sonia','Core']);
  assert.equal(h.priorBest.id,'old champion');
  assert.equal(h.leaders.find(r=>r.id==='current').xpRate,60000);
  assert.equal(h.caveLeaders.find(r=>r.id==='current').totalXpRate,120000);
  assert.ok(!h.leaders.some(r=>r.id==='old unknown bonus'));
  assert.deepEqual(Array.from(h.withCharms.leaders.slice(0,3),r=>r.id),['old unknown bonus','boosted','current']);
  assert.equal(h.withCharms.priorBest.id,'old unknown bonus');
  assert.equal(h.withCharms.caveLeaders[0].id,'old unknown bonus');
  assert.equal(h.leaders.length,10);
  assert.equal(new Set(Array.from(h.leaders,r=>r.id)).size,10);
});
test('record notice requires a qualifying strictly higher measured rate and a previous record',()=>{
  const ctx=vm.createContext({});
  for(const file of ['hunt-summary','previous-hunt'])vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);
  for(const [now,prev,ms,expected] of [
    [42,null,600001,false],[42,42,600001,false],[41,42,600001,false],[null,0,600001,false],
    [43,42,599999,false],[43,42,600000,true],[1,0,600000,true],[0,0,600000,false]
  ])assert.equal(ctx.brokeHuntRecord({rankRate:now,confirmedSentryMs:ms},prev===null?null:{xpRate:prev}),expected);
});

test('hunt report ranks the party by measured damage over the selected room scope',async()=>{
  const party=[['Sonia',10],['Core',2]];
  const rows=[...hunt('fast Sentry',1e6,600,[['Sonia',80]]),...hunt('fast total',4e6,600,party),
    ...hunt('old',7e6,600,party)];
  for(const [id,damage] of [['fast Sentry',0],['fast total',120000],['old',undefined]]){
    rows.push(...hunt(id,rows.find(r=>r.hunt===id).started+600000,600,[['Sonia',0]],
      {segment:id+' outside',id:id+' outside|Sonia',sentryRoom:false,standardDamage:damage}));
  }
  const {caveHistory:h}=await archive(rows)('fast total');
  assert.deepEqual(Array.from(h.totalDps.caveLeaders,r=>[r.id,r.totalDps]),[['fast total',106],['fast Sentry',40]]);
  assert.deepEqual(Array.from(h.dps.leaders,r=>[r.id,r.dps]),[['fast Sentry',80],['fast total',12],['old',12]]);
  for(const board of [h.withCharms,h.dps,h.totalDps,h.sentryMs]){
    assert.equal(board.caveLeaders.find(r=>r.id==='fast total').totalXpRate,360000);
  }
});

test('both report boards count ten confirmed Sentry minutes across visits once per party',async()=>{
  const party=[['Sonia',1],['Core',1]];
  function segment(id,start,seconds,fields){
    return hunt(id,start,seconds,party,{charmXp:0,...fields}).map(row=>({...row,id:row.segment+'|'+row.actor}));
  }
  const rows=[
    ...segment('long',1e6,599.999,{}),
    ...segment('long',1e6,1800,{segment:'ordinary',sentryRoom:false}),
    ...segment('exact',5e6,240,{huntComplete:false}),
    ...segment('exact',5e6,360,{segment:'return'}),
    ...segment('exact',5e6,60,{segment:'unknown',sentryRoom:undefined,room:'TK999999|'}),
    ...segment('later',7e6,1,{})
  ];
  const read=archive(rows);
  for(const completionScreen of [false,true]){
    for(const id of ['long','exact','later']){
      const {caveHistory:h}=await read(id,{completionScreen});
      for(const board of [h,h.withCharms]){
        assert.deepEqual(Array.from(board.leaders,r=>[r.id,r.confirmedSentryMs]),[['exact',600000]]);
        assert.deepEqual(Array.from(board.caveLeaders,r=>r.id),['exact']);
      }
      if(id==='exact')assert.equal(h.current.confirmedSentryMs,600000);
    }
  }
});
test('the lineup keeps the last captured model for each member even when indexed rows arrive out of order',async()=>{
  const row=hunt('old',1000,450,[['Sonia',1],['Core',0]]);
  const changed=row.map(r=>({...r,segment:'swap',offsetMs:450000,weapon:'axe',portrait:'new '+r.actor}));
  const earlier=row.map(r=>({...r,portrait:'old '+r.actor}));
  const {caveHistory:h}=await archive([...changed,...earlier,...second])('second');
  assert.deepEqual(Array.from(h.hunts[0].members,m=>[m.name,m.portrait,Array.from(m.items)]),[
    ['Sonia','new Sonia',['axe','sword']],['Core','new Core',['axe','sword']]
  ]);
});

test('recap compares each rate with the time-weighted prior hunts and ranks ties',()=>{
  const ctx=vm.createContext({});
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/previous-hunt.js','utf8'),ctx);
  const metric={key:'xp',period:3600000},current={duration:900000,xp:250};
  const hunts=[{duration:900000,xp:250},{duration:2700000,xp:1500},{duration:900000,xp:0},{duration:900000,xp:null}];
  const compare=(now,prior)=>JSON.parse(JSON.stringify(ctx.recentHuntComparison(now,prior,metric)));
  assert.deepEqual(compare(current,hunts),{rate:1000,average:1400,delta:-400,percent:-400/1400*100,count:3,ahead:1,tied:1});
  assert.deepEqual(compare(current,[hunts[2]]),{rate:1000,average:0,delta:1000,percent:null,count:1,ahead:1,tied:0});
  assert.equal(compare(current,[hunts[0]]).delta,0);
  assert.equal(compare(current,[]).delta,null);
  assert.equal(compare(hunts[3],hunts).rate,null);
  assert.equal(compare(hunts[3],hunts).percent,null);
  assert.equal(ctx.recapDifference(0.1+0.2,0.3),0);
});

const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');

function archive(rows,excluded=[]){
  const ctx=vm.createContext({});
  for(const file of ['cave-catalog','cave-labels','database','previous-hunt','performance']){
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);
  }
  ctx.IDBKeyRange={only:id=>id,bound:(low,high)=>({low,high})};
  ctx.visitRunIndex=async(index,id,visit)=>rows.filter(r=>r.hunt===id).forEach(visit);
  ctx.excludedHuntKeys=async()=>excluded;
  ctx.transact=async(store,mode,read)=>{
    let request={},records;
    read({index:name=>{
      assert.equal(name,'captureDate');
      return {openCursor:({high},direction)=>{
        assert.equal(direction,'prev');
        records=rows.filter(r=>r.source===high[0]&&r.date<=high[1]).sort((a,b)=>b.date-a.date);
        return request;
      }};
    }});
    function next(){
      const value=records.shift();
      request.result=value?{value,continue:next}:null;request.onsuccess();
    }
    next();
  };
  return async id=>ctx.withPreviousHunt((await ctx.readHuntMeasures(id)).report);
}

function hunt(id,started,seconds,actors,options={}){
  const recruits=actors.map(a=>a[0]).filter(name=>!['Sonia','Shared venom'].includes(name)).sort();
  return actors.map(([actor,dps,support=0,weapon='sword',kit='three skills'],i)=>({
    actor,id:id+'|'+actor,hunt:id,segment:id,role:actor==='Sonia'?'Player':'warrior',damage:dps*seconds,
    supportDamage:support===null?undefined:support*seconds,kit,weapon,started,date:started+1000*seconds,duration:1000*seconds,
    source:'Capture',huntComplete:i===0,room:'TK060250|',cave:'Dragon 6',xp:seconds*100,kills:seconds/2,
    size:recruits.length+1,lineup:recruits.join(' / '),...options
  }));
}
const first=hunt('first',1000,60,[['Sonia',100,20],['Core',50],['A',8],['B',2],['Shared venom',2]]);
const second=hunt('second',62000,120,[['Sonia',80,25],['Core',51],['C',20,10],['D',15,5],['Shared venom',6]]);

test('unequal captures isolate a two-recruit rotation and the largest offsetting changes',async()=>{
  const result=(await archive([...first,...second])('second')).previousHunt;
  assert.deepEqual([...result.left],['A','B']);assert.deepEqual([...result.joined],['C','D']);
  assert.deepEqual([...result.bottom],['B','A']);
  assert.equal(result.rotationDelta,25);assert.equal(result.focus.length,4);
  assert.deepEqual(Array.from(result.factors,f=>[f.name,f.delta]),[['Recruit rotation',25],['Sonia',-20],['Other credited sources',4]]);
  assert.equal(result.factors[0].detail,'personal +10, support +15');
  assert.equal(result.factors[1].detail,'personal -25, support +5');
  assert.deepEqual(Array.from(result.metrics,m=>Array.from(m)),[['Party DPS',162,172],['Kill XP/hour',360000,360000],['Kills/min',30,30]]);
});

test('only the immediate earlier completion can qualify, including archived exclusions',async()=>{
  const template=[['Sonia',10],['Ally 1',0]];
  const later=hunt('later',300000,5,template);
  const middle=opts=>hunt('middle',61000,1,template,opts);
  const run=async(extra,excluded=[])=>archive([...first,...extra,...second,...later],excluded)('second');
  for(const options of [{cave:'Dragon 5'},{cave:'Tiger Palace'},{cave:'dragon'},{cave:null,room:'TK999999|'}])
    assert.equal((await run(middle(options))).previousHunt,undefined);
  assert.equal((await run([],['first'])).previousHunt,undefined);
  for(const options of [{huntComplete:false},{source:'Snapshot'}])
    assert.equal((await run(middle(options))).previousHunt.ended,61000);
  assert.equal((await archive([...first,...second])('first')).previousHunt,undefined);
  assert.equal((await archive([...first,...second.map(r=>({...r,huntComplete:false}))])('second')).previousHunt,undefined);
});

test('same recruits track prior low contributors, weapons, kits and missing measurements',async()=>{
  const next=hunt('next',62000,60,[['Sonia',0],['Core',50],['A',9,null,'axe','new kit'],['B',2]],{kills:undefined,xp:undefined});
  const result=(await archive([...first,...next])('next')).previousHunt;
  assert.deepEqual([...result.joined,...result.left],[]);
  assert.deepEqual(Array.from(result.focus,m=>m.name),['B','A']);
  const member=result.factors.find(f=>f.name==='A');
  assert.match(member.detail,/sword → axe.*new kit/);assert.doesNotMatch(member.detail,/personal|support/);
  assert.equal(result.metrics[1][2],null);assert.equal(result.metrics[2][2],null);
});

test('same-cave room changes share a baseline and unstable lineups cannot imply a slot swap',async()=>{
  const later=second.map(r=>({...r,id:'extra|'+r.actor,segment:'extra',room:'TK060251|',lineup:'Core / D',size:3,huntComplete:false}));
  const result=(await archive([...first,...second,...later])('second')).previousHunt;
  assert.equal(result.cave,'Dragon 6');assert.equal(result.rotationKnown,false);
  assert.deepEqual(Array.from(result.focus,r=>r.name),['B','A']);assert.ok(result.context.some(t=>t.includes('50%')));
  assert.equal((await archive([...first,...second,...later.map(r=>({...r,cave:'Dragon 5'}))])('second')).previousHunt,undefined);
});

test('a single recruit swap retains the other prior low contributor and explains recorded proc DPS',async()=>{
  const next=hunt('next',62000,60,[['Sonia',100,20],['Core',50],['A',8],['C',30]]);
  next.find(r=>r.actor==='C').stats={procs:{forced:{damage:1200},natural:{damage:300}}};
  const result=(await archive([...first,...next])('next')).previousHunt;
  assert.deepEqual(Array.from(result.focus,r=>r.name),['B','C','A']);
  assert.equal(result.rotationDelta,28);
  assert.match(result.factors[0].detail,/recorded weapon proc DPS [+]25/);
});

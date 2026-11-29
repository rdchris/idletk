const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');

function meter(){
  const ctx=vm.createContext({
    crypto,structuredClone,setInterval(){},$:()=>({}),ready:false,state:{},live:{},now:0,
    elapsed:()=>ctx.now,syncLiveRoster(){},resetLiveHunt(){ctx.now=0},stopTimer(){},
    writeRuns:async()=>{},recordProfiles:async()=>{}
  });
  for(const file of ['cave-catalog','cave-labels','database','hunt-summary','previous-hunt','performance','journal','hunt-capture']){
    vm.runInContext(readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);
  }
  ctx.flushJournal=()=>{}; // Inspect the same pending rows the writer would checkpoint.
  return ctx;
}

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
  visit(60000,'other|Sentry');
  ctx.now=80000;
  const summary=ctx.newHuntSummary('test'),report=ctx.huntMeasurements('test');
  const snapshots=vm.runInContext('[...pendingSegments.values()].flat().concat(segmentRecords(elapsed()))',ctx);
  for(const row of snapshots){ctx.addHuntRow(summary,row);report.add(row)}
  assert.equal(ctx.liveSentryMs(ctx.now),50000);
  assert.equal(ctx.summarizeHunt(summary).sentryPct,62.5);
  const captured=report.finish().report;
  assert.equal(captured.sentryMs,50000);
  assert.equal(captured.duration,80000);
  assert.equal(ctx.caveHuntResult(captured).sentryPct,62.5);
  assert.equal(ctx.liveSentryMs(ctx.now),50000);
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
  assert.equal(measure([{room:'a|',duration:60000},{room:'b|a',duration:30000},{room:'b|Sentry',duration:10000}]),40);
  assert.equal(measure([{room:'a|',duration:60000}]),0);
  assert.equal(measure([{room:'b|Sentry',duration:1000},{room:'',duration:0}]),100);
  assert.equal(measure([{room:'b|a',duration:30000},{room:'',duration:10000}]),null);
  assert.equal(measure([{room:'b|a',source:'Legacy snapshot',duration:60000}]),null);
  assert.equal(measure([{room:'b|a',sentryMs:null,duration:60000}]),null);
  assert.equal(measure([{room:'b|',sentryMs:60000,duration:60000}]),100);
  assert.equal(measure([{room:'b|a',duration:0}]),null);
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

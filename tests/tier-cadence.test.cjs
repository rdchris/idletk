const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function archive(saved){
  const records=new Map(), scans=[];
  if(saved)records.set('tier-cycle-v1',structuredClone(saved));
  const ctx=vm.createContext({
    navigator:{locks:{request:(_,work)=>work()}},
    excludedHuntKeys:async()=>[],visitEvidenceIndex:async()=>{scans.push(1)},visitRunIndex:async()=>{},
    makeTierStudy:()=>({finish:()=>({catalog:new Map()})}),
    transact:async(_,mode,work)=>work({put:row=>records.set(row.id,structuredClone(row))})
  });
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/tier-cycle.js','utf8'),ctx);
  ctx.tierRecord=async id=>structuredClone(records.get(id));
  const report=n=>({started:n*100,ended:n*100+50,completed:true,duration:50,excludedCount:0});
  const complete=n=>ctx.trackTierCompletion('h'+n,report(n));
  return {ctx,records,scans,complete,report};
}

test('each completed hunt publishes once and older reports retain their own review',async()=>{
  const {ctx,records,scans,complete,report}=archive();
  assert.match(ctx.cycleText(await ctx.readTierCycle()),/each completed hunt/);
  for(let n=1;n<=12;n++){
    const cycle=await complete(n);
    assert.equal(cycle.last.number,n);
    assert.deepEqual(records.get('tier-result:h'+n).batch,['h'+n]);
    assert.equal((await complete(n)).count,n);
  }
  assert.equal((await ctx.reviewForTierHunt('h1',report(1))).number,1);
  assert.equal(scans.length,12);
  assert.equal(await ctx.trackTierCompletion('tiger',{...report(13),excluded:true}),null);
  assert.equal(await ctx.reviewForTierHunt('ongoing',{...report(13),completed:false}),null);
  assert.equal(records.has('tier-receipt:tiger'),false);
});

test('drain an interrupted ten-hunt cycle into individual reviews exactly once',async()=>{
  const {ctx,complete,records,scans}=archive({id:'tier-cycle-v1',count:8,asOf:650,
    last:{metric:'weapon-contribution',number:6,end:650,changes:[]},pending:[{id:'h7',end:750},{id:'h8',end:850}]});
  const migrated=await ctx.readTierCycle();
  assert.deepEqual(records.get('tier-result:h7').batch,['h7']);
  assert.deepEqual(records.get('tier-result:h8').batch,['h8']);
  assert.equal(migrated.asOf,850);
  assert.equal(migrated.pending.length,0);
  assert.equal((await ctx.readTierCycle()).last.number,8);
  assert.equal((await complete(9)).last.number,9);
  assert.equal(scans.length,3);
});

test('individual historical reports rebuild from raw evidence and respect their cutoff',async()=>{
  const {ctx,report,records}=archive();
  records.set('tier-result:h2',{metric:'weapon-contribution',batch:['h1','h2'],end:250});
  const views=[];
  ctx.makeTierStudy=({asOf})=>{
    const rows=[];views.push(rows);
    return {add:r=>{if(r.date<=asOf)rows.push(r.hunt)},finish:()=>({catalog:new Map()})};
  };
  ctx.visitEvidenceIndex=async(_,range,add)=>[1,2,3].forEach(n=>add({hunt:'h'+n,date:n*100+50}));
  const actual=await ctx.reviewForTierHunt('h2',report(2));
  assert.deepEqual(views,[['h1'],['h1','h2']]);
  assert.deepEqual([...actual.batch],['h2']);
  assert.equal(records.has('tier-receipt:h2'),false);
});

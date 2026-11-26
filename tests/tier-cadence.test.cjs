const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function archive(saved){
  const records=new Map();
  if(saved)records.set('tier-cycle-v1',structuredClone(saved));
  const ctx=vm.createContext({
    navigator:{locks:{request:(_,work)=>work()}},
    excludedHuntKeys:async()=>[],visitEvidenceIndex:async()=>{},visitRunIndex:async()=>{},
    makeTierStudy:()=>({finish:()=>({catalog:new Map()})}),
    transact:async(_,mode,work)=>work({put:row=>records.set(row.id,structuredClone(row))})
  });
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/tier-cycle.js','utf8'),ctx);
  ctx.tierRecord=async id=>structuredClone(records.get(id));
  const complete=n=>ctx.trackTierCompletion('h'+n,{started:n*100,ended:n*100+50});
  return {ctx,records,complete};
}

test('publish at 10 and 20 distinct completions and report the correct countdown',async()=>{
  const {ctx,records,complete}=archive();
  assert.match(ctx.cycleText(await ctx.readTierCycle()),/10/);
  for(let n=1;n<=20;n++){
    const cycle=await complete(n);
    assert.equal(cycle.count,n);
    assert.equal(cycle.last?.number??0,n-n%10);
    assert.equal(ctx.remainingTierHunts(cycle),10-n%10);
    assert.equal(records.has('tier-result:h'+n),n%10===0);
    assert.equal((await complete(n)).count,n);
  }
  assert.equal(records.get('tier-result:h20').batch.length,10);
});

test('carry pending hunts from a three-hunt cycle to the next multiple of ten',async()=>{
  const {ctx,complete,records}=archive({id:'tier-cycle-v1',count:8,asOf:650,
    last:{metric:'weapon-contribution',number:6,changes:[]},pending:[{id:'h7',end:750},{id:'h8',end:850}]});
  assert.match(ctx.cycleText(await ctx.readTierCycle()),/2 more completed hunts/);
  assert.equal((await complete(9)).asOf,650);
  const cycle=await complete(10);
  assert.equal(cycle.asOf,1050);
  assert.deepEqual(records.get('tier-result:h10').batch,['h7','h8','h9','h10']);
  assert.equal(ctx.remainingTierHunts(cycle),10);
});

test('opening the board completes a due legacy or interrupted review exactly once',async()=>{
  const {ctx,records}=archive({id:'tier-cycle-v1',count:11,asOf:950,
    pending:[{id:'h10',end:1050},{id:'h11',end:1150}]});
  let cycle=await ctx.readTierCycle();
  assert.equal(cycle.last.number,10);
  assert.equal(cycle.asOf,1050);
  assert.deepEqual(records.get('tier-result:h10').batch,['h10']);
  assert.equal(ctx.remainingTierHunts(cycle),9);
  cycle=await ctx.readTierCycle();
  assert.equal(cycle.pending.length,1);
  assert.equal(records.size,2);
});

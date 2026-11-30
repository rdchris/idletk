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

test('each ten eligible hunts publish one review, and duplicates leave progress unchanged',async()=>{
  const {ctx,records,scans,complete,report}=archive();
  assert.match(ctx.cycleText(await ctx.readTierCycle()),/0\/10 completed hunts/);
  for(let n=1;n<=22;n++){
    const cycle=await complete(n);
    assert.equal(cycle.pending.length,n%10);
    assert.equal(cycle.last?.number,n<10?undefined:n-n%10);
    assert.equal(cycle.asOf,n<10?99:(n-n%10)*100+50);
    assert.equal((await complete(n)).count,n);
  }
  assert.equal(await ctx.reviewForTierHunt('h1',report(1)),null);
  assert.equal((await ctx.reviewForTierHunt('h10',report(10))).number,10);
  assert.deepEqual(records.get('tier-result:h20').batch,Array.from({length:10},(_,i)=>'h'+(11+i)));
  assert.equal(scans.length,2);
  assert.match(ctx.cycleText(await ctx.readTierCycle()),/2\/10 completed hunts/);
  assert.equal(await ctx.trackTierCompletion('tiger',{...report(13),excluded:true}),null);
  assert.equal(await ctx.trackTierCompletion('ongoing',{...report(13),completed:false}),null);
  assert.equal(records.has('tier-receipt:tiger'),false);
});

test('upgrade preserves the published cutoff and completes an interrupted batch',async()=>{
  const {ctx,complete,records,scans}=archive({id:'tier-cycle-v1',count:8,asOf:650,
    last:{metric:'weapon-contribution',number:6,changes:[]},pending:[{id:'h7',end:750},{id:'h8',end:850}]});
  const migrated=await ctx.readTierCycle();
  assert.equal(migrated.asOf,650);
  assert.equal(migrated.pending.length,2);
  assert.equal(scans.length,0);
  for(let n=9;n<=15;n++)await complete(n);
  assert.equal((await ctx.readTierCycle()).asOf,650);
  assert.equal((await complete(16)).last.number,16);
  assert.deepEqual(records.get('tier-result:h16').batch,Array.from({length:10},(_,i)=>'h'+(7+i)));
  assert.equal(scans.length,1);
});

test('the review compares the two published cutoffs and leaves newer hunt evidence pending',async()=>{
  const {ctx,report,records}=archive({id:'tier-cycle-v1',count:12,asOf:99,
    pending:Array.from({length:12},(_,i)=>({id:'h'+(i+1),end:(i+1)*100+50}))});
  const views=[];
  ctx.makeTierStudy=({asOf})=>{
    const rows=[];views.push(rows);
    return {add:r=>{if(r.date<=asOf)rows.push(r.hunt)},finish:()=>({catalog:new Map()})};
  };
  ctx.visitEvidenceIndex=async(_,range,add)=>Array.from({length:13},(_,n)=>add({hunt:'h'+n,date:n*100+50}));
  const cycle=await ctx.readTierCycle();
  assert.deepEqual(views,[['h0'],Array.from({length:11},(_,n)=>'h'+n)]);
  assert.equal(cycle.asOf,1050);
  assert.equal(cycle.pending.length,2);
  assert.equal((await ctx.reviewForTierHunt('h10',report(10))).batch.length,10);
  assert.equal(await ctx.reviewForTierHunt('h11',report(11)),null);
  assert.equal(records.has('tier-result:h11'),false);
});

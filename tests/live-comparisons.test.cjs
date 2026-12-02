const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

function meter(history=[]){
  const ctx=vm.createContext({
    $:()=>({addEventListener(){}}), BroadcastChannel:class {}
  });
  for(const file of ['database','hunt-summary','previous-hunt','live-comparisons']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter',file+'.js'),'utf8'),ctx);
  }
  ctx.visitHuntSummaries=async visit=>history.forEach(([hunt,segments])=>visit(hunt,segments));
  return ctx;
}

function hunt(id,ended,score,controls,options={}){
  return [{id,ended,standardDps:score,ms:900000,confirmedSentryMs:600000,complete:true,
    actors:new Map(),models:new Map(),members:new Map([['Sonia',new Set(['staff'])]]),...options},
    new Map(controls.map((control,i)=>[i,{duration:1000,control,size:1}]))];
}

test('last setup skips repeats and mixed hunts; the all-time comparison uses one eligible DPS record',async()=>{
  const ctx=meter([
    hunt('record',100,150,['A']),hunt('last',200,90,['B']),hunt('repeat',250,95,['C']),
    hunt('mixed',300,80,['C','B']),hunt('in-progress',301,600,['D'],{complete:false}),
    hunt('excluded',302,300,['E'],{excluded:true}),hunt('current',303,900,['C']),
    hunt('later-completion',400,160,['C']),hunt('short',450,800,['C'],{confirmedSentryMs:599999})
  ]);
  const refs=await ctx.readLiveReferences({control:'C',gear:[['Sonia','staff']]},'current',350);
  assert.equal(refs.last.id,'last');
  assert.equal(refs.best.id,'later-completion');
});

test('older captures need evidence of a party change when a full setup signature is missing',()=>{
  const ctx=meter(),[old,segments]=hunt('legacy',100,20,['']);
  assert.equal(ctx.differentRecordedSetup(old,segments,{gear:[['Sonia','staff']]}),false);
  assert.equal(ctx.differentRecordedSetup(old,segments,{gear:[['Sonia','mace']]}),true);
  assert.equal(ctx.differentRecordedSetup(old,segments,{gear:[['Solace','staff']]}),true);
  segments.get(0).size=undefined;
  assert.equal(ctx.differentRecordedSetup(old,segments,{gear:[['Solace','staff']]}),false);
});

test('each reference keeps its own recorded members, portraits and weapon changes',async()=>{
  const best=hunt('best',100,150,['A'],{
    members:new Map([['Sonia',new Set(['dark staff'])]]),
    models:new Map([['Sonia',{role:'Player',portrait:'saved Sonia'}]])
  });
  const last=hunt('last',200,90,['B'],{
    members:new Map([['Kardov',new Set(['war axe','flameblade'])],['Issar',new Set(['Unknown weapon'])]]),
    models:new Map([['Kardov',{role:'Warrior',portrait:'saved Kardov'}]])
  });
  const ctx=meter([best,last]),requests=[];
  ctx.transact=async(store,mode,read)=>read({get(name){requests.push(name);return {}}});
  const refs=await ctx.readLiveReferences({control:'C',gear:[]},'current',350);
  const lineup=ref=>Array.from(ref.members,m=>[m.name,m.portrait,Array.from(m.items)]);
  assert.deepEqual(lineup(refs.best),[['Sonia','saved Sonia',['dark staff']]]);
  assert.deepEqual(lineup(refs.last),[['Issar',undefined,['Unknown weapon']],['Kardov','saved Kardov',['war axe','flameblade']]]);
  assert.deepEqual(requests,['Issar']);
});

test('comparison deltas handle zero, missing readings, timer direction and percentage points',()=>{
  const ctx=meter();
  vm.runInContext("function duration(ms){return String(ms/1000)+'s'}; function displayValue(n){return String(n)}",ctx);
  const check=(k,a,b,text,tone)=>assert.deepEqual({...ctx.liveDifference(k,a,b)},{text,tone});
  check('totalDps',10,0,'+10','up');
  check('xpPerHourWithoutCharms',100,null,'—','even');
  check('xpRemaining',1000,3000,'−2s','up');
  check('xpFullTime',3000,1000,'+2s','down');
  check('elapsed',3999,3000,'0s','even');
  check('sentryShare',19.8,20,'−0.2 pp','down');
});

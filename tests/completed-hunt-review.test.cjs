const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function loadReview(){
  const calls=[];
  const context=vm.createContext({
    meetsHuntMinimum:duration=>duration>=900000,
    tierReviewMetric:'tiers',
    trackTierCompletion:async id=>{
      calls.push('tiers '+id);
      return {last:{metric:'tiers',batch:[id],changes:[]}};
    },
    transact:async (_table,mode,run)=>{if(mode==='readwrite')run({put:()=>{}})},
    BroadcastChannel:class {postMessage(id){calls.push('refreshed '+id)}close(){}},
    document:{createElement:element}
  });
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/performance.js','utf8'),context);
  return {context,calls};
}
function element(){
  return {textContent:'',children:[],append(...children){this.children.push(...children)}};
}
function text(node){
  return [node.textContent,...node.children.map(text)].join(' ');
}

test('a completed hunt saves its report and omits archived tier reviews',async()=>{
  const {context,calls}=loadReview();
  context.huntPerformance=async id=>({id,completed:true,ended:42,duration:120000,rows:[{size:4}]});
  const report=await context.saveHuntReview('hunt');
  assert.deepEqual(calls,['refreshed hunt']);
  assert.equal(report.tierReview,undefined);
  const box=element();
  context.renderPerformance(box,{...report,tierReview:{changes:[]}});
  assert.doesNotMatch(text(box),/tier review|tiers held/i);
});

test('an unfinished capture does not publish a recommendation review',async()=>{
  const {context,calls}=loadReview();
  context.huntPerformance=async id=>({id,completed:false,ended:42,duration:120000,rows:[{size:4}]});
  const report=await context.saveHuntReview('hunt');
  assert.equal(report.partyReview,undefined);
  assert.equal(report.tierReview,undefined);
  assert.deepEqual(calls,['refreshed hunt']);
});

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function loadReview(){
  const calls=[];
  const context=vm.createContext({
    meetsHuntMinimum:duration=>duration>=900000,
    partySizes:[4,9,10],
    partyFormat:size=>size+'-person party',
    tierReviewMetric:'tiers',
    trackTierCompletion:async id=>{
      calls.push('tiers '+id);
      return {last:{metric:'tiers',batch:[id],changes:[]}};
    },
    loadPartyRecommendations:async (ended,id)=>{
      calls.push('party '+id+' through '+ended);
      return {reviewedSizes:[4],initialSizes:[],decisions:new Map()};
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

test('a short completed hunt closing a batch publishes both recommendation reviews',async()=>{
  const {context,calls}=loadReview();
  context.huntPerformance=async id=>({id,completed:true,ended:42,duration:120000,rows:[{size:4}]});
  const report=await context.saveHuntReview('hunt');
  assert.deepEqual(calls,['tiers hunt','party hunt through 42','refreshed hunt']);
  const box=element();
  context.renderPerformance(box,report);
  assert.match(text(box),/Lineups held for 4-person party/);
  assert.match(text(box),/Weapon tiers held/);
  assert.match(text(box),/Skill tiers held/);
  assert.doesNotMatch(text(box),/Performance review/);
});

test('a completed hunt inside a batch still publishes the lineup review',async()=>{
  const {context,calls}=loadReview();
  context.huntPerformance=async id=>({id,completed:true,ended:42,duration:120000,rows:[{size:4}]});
  context.trackTierCompletion=async()=>({last:{metric:'tiers',batch:['previous'],changes:[]}});
  context.reviewForTierHunt=async()=>null;
  const report=await context.saveHuntReview('hunt');
  assert.equal(report.tierReview,null);
  assert.ok(report.partyReview);
  assert.deepEqual(calls,['party hunt through 42','refreshed hunt']);
});

test('an unfinished capture does not publish a recommendation review',async()=>{
  const {context,calls}=loadReview();
  context.huntPerformance=async id=>({id,completed:false,ended:42,duration:120000,rows:[{size:4}]});
  const report=await context.saveHuntReview('hunt');
  assert.equal(report.partyReview,undefined);
  assert.equal(report.tierReview,undefined);
  assert.deepEqual(calls,['refreshed hunt']);
});

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function archive(){
  const elements=new Map();
  const document={
    addEventListener(){},
    getElementById(id){
      if(!elements.has(id))elements.set(id,{value:'',hidden:true,options:[],addEventListener(){},replaceChildren(){}});
      return elements.get(id);
    }
  };
  const context=vm.createContext({
    document,window:{frameElement:null},localStorage:{getItem(){}},defaultCharacters:[],weaponData:{},
    scanArchive:async()=>{},roomLabel:room=>room
  });
  for(const file of ['hunt-insights','table-sort','archive']){
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),context);
  }
  return {context,document};
}

function condition(samples){
  const key=JSON.stringify(['Room',4,[],1e6,'Dragon 6',6]);
  return new Map([[key,{hunts:new Map(samples.map(([hunt,ms,damage],start)=>[hunt,{hunt,ms,damage,start}]))}]]);
}

test('a matched build headline needs three independent completed hunt pairs of at least one minute',()=>{
  const {context}=archive();
  let matches=context.buildConditionResults([
    condition([['a',1000,1000]]),condition([['b',1000,3000]])
  ],new Set(['a','b']));
  assert.match(context.buildComparisonVerdict(matches),/^Too few matched hunts.*0 of 3/);

  const first=condition([['a1',60000,60000],['a2',60000,60000],['a3',60000,60000],['shared',60000,60000]]);
  const second=condition([['b1',60000,90000],['b2',60000,90000],['b3',60000,90000],['shared',60000,90000]]);
  const complete=new Set(['a1','a2','a3','b1','b2','shared']);
  matches=context.buildConditionResults([first,second],complete);
  assert.match(context.buildComparisonVerdict(matches),/^Too few matched hunts.*2 of 3/);

  complete.add('b3');
  matches=context.buildConditionResults([first,second],complete);
  assert.match(context.buildComparisonVerdict(matches),/\+50.0% median Sentry DPS · 3 of 3 wins/);
});

test('comparison work begins when the recorded builds panel is visible',async()=>{
  const {context,document}=archive();
  await new Promise(resolve=>setImmediate(resolve));
  let loaded=0;
  context.loadSelections=async()=>{loaded++};
  await context.syncArchiveComparison();
  assert.equal(loaded,0);
  for(const id of ['simulator','simBuildComparison']){
    const el=document.getElementById(id);
    el.hidden=false;el.open=true;
  }
  await context.syncArchiveComparison();
  await context.syncArchiveComparison();
  assert.equal(loaded,1);
});

test('descending DPS sorts unavailable projections after measured scores',()=>{
  const {context}=archive();
  const values=['Unpriced','2,350,000','900,000'];
  for(const descending of [false,true]){
    values.sort((a,b)=>context.compareValues(context.sortableValue(a),context.sortableValue(b),descending));
    assert.equal(values.at(-1),'Unpriced');
  }
  assert.deepEqual(values,['2,350,000','900,000','Unpriced']);
});

test('head-to-head pools only equal-duration shared Sentry segments and counts each completed hunt once',()=>{
  const {context}=archive();
  const group=entries=>({segments:new Map(entries.map(([hunt,segment,ms,damage])=>
    [JSON.stringify([hunt,segment]),{hunt,ms,damage}]))});
  const a=group([['one','s1',30000,40],['two','s1',60000,120],['short','s1',59000,500],
    ['unequal','s1',60000,40],['unfinished','s1',60000,40],['disjoint','s1',60000,40]]);
  const b=group([['one','s1',30000,100],['two','s1',60000,120],['short','s1',59000,100],
    ['unequal','s1',61000,50],['unfinished','s1',60000,80],['disjoint','s2',60000,80]]);
  const matches=[{groups:[a,b]},{groups:[group([['one','s2',30000,30]]),group([['one','s2',30000,90]])]}];
  const result=context.sharedRecruitHunts(matches,new Set(['one','two','short','unequal','disjoint']));
  assert.deepEqual({...result},{count:2,aWins:0,bWins:1,ties:1,delta:1});
});

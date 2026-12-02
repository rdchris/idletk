const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

function meter(history=[]){
  const ctx=vm.createContext({
    $:()=>({addEventListener(){}}), BroadcastChannel:class {},
    meterBarEstimates:(_,rate)=>({xpRemaining:rate>0?600000/rate:null,xpFullTime:null})
  });
  for(const file of ['database','hunt-summary','previous-hunt','live-comparisons']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter',file+'.js'),'utf8'),ctx);
  }
  ctx.visitHuntSummaries=async (visit,_,{ids})=>history.filter(hunt=>!ids||ids.includes(hunt.id)).forEach(visit);
  return ctx;
}

function hunt(id,ended,score,options={}){
  return {id,ended,standardDps:score,ms:900000,confirmedSentryMs:600000,complete:true,
    actors:new Map(),models:new Map(),members:new Map([['Sonia',new Set(['staff'])]]),...options};
}

test('the all-time comparison uses one eligible completed DPS record and its saved lineup',async()=>{
  const ctx=meter([
    hunt('record',100,150),hunt('in-progress',301,600,{complete:false}),
    hunt('excluded',302,300,{excluded:true}),hunt('current',303,900),
    hunt('later-completion',400,160,{
      members:new Map([['Sonia',new Set(['dark staff','war axe'])]]),
      models:new Map([['Sonia',{role:'Player',portrait:'saved Sonia'}]])
    }),
    hunt('short',450,800,{confirmedSentryMs:599999})
  ]);
  ctx.loadLineupProfiles=async()=>{};
  const result=await ctx.readBestHunt('current',false);
  assert.equal(result.hunt.id,'later-completion');
  assert.deepEqual(Array.from(result.hunt.members,m=>[m.name,m.portrait,Array.from(m.items)]),
    [['Sonia','saved Sonia',['dark staff','war axe']]]);
});

test('the rolling dashboard uses the selected window and gives each hunt equal weight',async()=>{
  const ctx=meter([
    hunt('new',300,100,{ms:30000,sentryDps:null,rate:40}),
    hunt('old',250,300,{ms:120000,sentryDps:400,rate:20}),
    hunt('other',200,1000)
  ]);
  const group={samples:[{id:'new'},{id:'old'}]};
  const hunts=await ctx.readSetupHunts(group,true);
  assert.deepEqual([...hunts.keys()],['new','old']);
  const averaged=ctx.meanSetupReadings(group,hunts,{});
  assert.equal(averaged.totalDps,200);
  assert.equal(averaged.dps,null);
  assert.equal(averaged.elapsed,75000);
  assert.equal(averaged.xpPerHour,30);
  assert.equal(averaged.xpRemaining,22500);
});

test('comparison cards copy the accessible names of dashboard sections with h3 headings',()=>{
  const ctx=meter();
  const heading={tagName:'H3',textContent:'Party damage'};
  const metric={querySelector:tag=>tag==='strong'?{id:'totalDps'}:{textContent:'Total DPS'}};
  const source={
    getAttribute:name=>name==='aria-labelledby'?'damageHeading':null,
    querySelector:tag=>tag.toUpperCase()===heading.tagName?heading:null,
    querySelectorAll:()=>[metric]
  };
  const elements={meterMetrics:{children:[source]},damageHeading:heading};
  ctx.$=id=>elements[id];
  ctx.lineupElement=(parent,tag,className,textContent)=>{
    const node={tag,className,textContent,children:[]};
    parent.children.push(node);
    return node;
  };
  const grid={children:[]};
  const cells=ctx.createComparisonCells(grid);
  assert.equal(grid.children[0].children[0].textContent,'Party damage');
  assert.equal(cells.get('totalDps').cell.children[0].textContent,'Total DPS');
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

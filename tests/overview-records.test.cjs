const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');
const {compactArchive}=require('./support/compact-archive.cjs');

function meter(){
  const ctx=vm.createContext({BroadcastChannel:class {}});
  for(const file of ['cave-catalog','cave-labels','database','hunt-summary','hunt-insights','previous-hunt','overview-records']){
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);
  }
  return ctx;
}

function capture(id,cave,dps,options={}){
  return {id:id+'|Sonia',hunt:id,segment:id,actor:'Sonia',source:'Capture',huntComplete:true,
    cave,room:'TK060255|',sentryRoom:true,damage:60*dps,standardDamage:60*dps,
    duration:60000,xp:60*dps,charmXp:30*dps,...options};
}

test('cave medians use completed captures from the exact tier and omit missing readings',async()=>{
  const ctx=meter();
  const rows=[capture('short','Dragon 6',100),
    capture('long','Dragon 6',0,{sentryRoom:false,room:'TK060250|',duration:120000,damage:0,standardDamage:36000,xp:36000,charmXp:18000}),
    capture('old','dragon',500),capture('other','Dragon 5',600),capture('excluded','Dragon 6',700),
    capture('active','Dragon 6',800,{huntComplete:false}),capture('snapshot','Dragon 6',900,{source:'Snapshot'}),
    capture('mixed','Dragon 6',1000,{huntComplete:false}),
    capture('mixed','Dragon 5',1000,{id:'second|Sonia',segment:'second'})];
  ctx.visitCompactEvidenceHunts=compactArchive(()=>rows.map(ctx.compactEvidenceRow),['excluded']);
  const {best,caveMedians}=await ctx.readOverviewRecords(false);
  assert.equal(best.totalDps,1000);
  assert.deepEqual({...caveMedians.get('Dragon 6')},{totalDps:200,dps:100,xpPerHour:720000,xpPerHourWithoutCharms:360000,elapsed:90000,sentryShare:50});
  assert.equal(caveMedians.get('Dragon 5').totalDps,600);
  assert.equal(caveMedians.has('Dragon'),false);
});

test('Total DPS uses a neutral color below the record and still highlights a new record',async()=>{
  const ctx=meter();
  const field=()=>({textContent:'',attributes:new Set(),toggleAttribute(key,enabled){
    if(enabled)this.attributes.add(key);
    else this.attributes.delete(key);
  }});
  const live={totalDps:field(),dps:field()};
  const row=(key,isMedian=false)=>({dataset:{overviewRecord:key},hasAttribute:()=>isMedian,
    lastElementChild:{children:isMedian?[field()]:[field(),field()]}});
  const rows=[row('totalDps'),row('dps'),row('totalDps',true)];
  Object.assign(ctx,{document:{querySelectorAll:()=>rows,getElementById:key=>live[key]},
    displayValue:String,setText:(node,text)=>{node.textContent=text;}});
  vm.runInContext(`overviewRecordsByBasis.set(false,{records:{best:{totalDps:100,dps:80},
    caveMedians:new Map([['Dragon 6',{totalDps:75}],['Dragon 5',{totalDps:50}]])}})`,ctx);
  ctx.renderOverviewRecords({totalDps:90,dps:40},null,false,'Dragon 6');
  const [best,delta]=rows[0].lastElementChild.children;
  const [median]=rows[2].lastElementChild.children;
  assert.equal(best.textContent,'100');
  assert.equal(median.textContent,'75');
  assert.equal(delta.textContent,'10% lower');
  assert.equal(delta.attributes.has('data-behind'),false);
  assert.equal(live.totalDps.attributes.has('data-behind'),false);
  assert.equal(live.dps.attributes.has('data-behind'),true);
  ctx.renderOverviewRecords({totalDps:110},null,false,'Dragon 5');
  assert.equal(median.textContent,'50');
  assert.equal(live.totalDps.attributes.has('data-ahead'),true);
  ctx.renderOverviewRecords({totalDps:100},null,false,null);
  assert.equal(median.textContent,'—');
  assert.equal(live.totalDps.attributes.has('data-ahead'),false);
});

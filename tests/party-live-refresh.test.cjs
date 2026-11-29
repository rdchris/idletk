const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('visible party recommendations refresh automatically and coalesce overlapping checkpoints',async()=>{
  const calls=[],renders=[],elements=new Map();
  const $=id=>{
    if(!elements.has(id))elements.set(id,{open:true,addEventListener(){}});
    return elements.get(id);
  };
  const context=vm.createContext({$,localStorage:{getItem(){}},document:{hidden:false,addEventListener(){}},
    window:{frameElement:null},partyCheckpointChannel:'checkpoints',
    BroadcastChannel:class{},loadLineupProfiles:async()=>{}});
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/party-view.js','utf8'),context);
  let finishFirst;
  context.loadPartyRecommendations=async (_asOf,_review,hunt)=>{
    calls.push(hunt);
    if(calls.length===1)await new Promise(resolve=>{finishFirst=resolve});
    const formats=new Map([4,9].map(size=>[size,{size,roster:{leader:{actor:'Sonia'},ranked:[]}}]));
    return {hunt,formats};
  };
  context.drawPartyRecommendations=()=>{
    renders.push(vm.runInContext('[partyStudy.hunt, ...partyStudy.formats.keys()]',context).join(':'));
  };
  const channel=vm.runInContext('partyCheckpoints',context);
  const first=channel.onmessage({data:{liveHunt:'first'}});
  const second=channel.onmessage({data:{liveHunt:'second'}});
  assert.deepEqual(calls,['first']);
  finishFirst();
  await Promise.all([first,second]);
  assert.deepEqual(calls,['first','second']);
  assert.deepEqual(renders,['first:4:9','second:4:9']);
  $('parties').open=false;
  await channel.onmessage({data:{liveHunt:'latest'}});
  assert.deepEqual(calls,['first','second']);
  $('parties').open=true;
  await $('parties').ontoggle();
  assert.equal(renders.at(-1),'latest:4:9');
});

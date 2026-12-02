const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter/hunting-encounter.js'),'utf8');
const image='data:image/png;base64,iVBORw0KGgo=';

function reader(){
  const drawn=[];
  const canvas={
    getContext:()=>({drawImage(...args){drawn.push(args)}}),
    toDataURL:()=>image
  };
  const context=vm.createContext({document:{createElement:()=>canvas}});
  vm.runInContext(source,context);
  return {context,drawn};
}

test('the hunting timer uses the cave’s highest-level boss atlas before the boss spawns',()=>{
  const {context,drawn}=reader();
  const zone={mobs:{
    guard:{name:'Gate guard',isBoss:true,level:96},
    elder_dragon:{name:'Elder dragon',isBoss:true,level:99},
    sentry:{name:'Sentry',isBoss:true,isSentry:true,level:120},
    serpent:{name:'Serpent',level:120}
  }};
  const frame={source:{image:'boss sheet'},cutX:24,cutY:60,cutWidth:128,cutHeight:64};
  const keys=[];
  const scene={
    _mapId:'TK060252',currentZoneKey:()=>'dragon6_zone',
    cache:{json:{get(key){assert.equal(key,'dragon6_zone');return zone}}},
    monsters:[{alive:true,type:{identifier:'guard',isBoss:true}}],
    textures:{
      exists(key){keys.push(key);return true},
      get:()=>({has:name=>name==='FACE_LEFT_0',get:()=>frame})
    }
  };
  const art=context.readHuntingBoss.call(scene);
  assert.deepEqual({...art},{map:'TK060252',name:'Elder dragon',image});
  assert.deepEqual(keys,['elder_dragon']);
  assert.deepEqual(drawn,[['boss sheet',24,60,128,64,0,0,96,48]]);
});

test('the hunting timer requests a missing boss atlas once the game loader is free',()=>{
  const {context}=reader();
  const requested=[];
  let loading=true;
  const scene={
    _mapId:'tower',
    monsters:[{alive:true,type:{identifier:'warden',atlasKey:'warden_atlas',isBoss:true}}],
    textures:{exists:()=>false},
    load:{isLoading:()=>loading},
    ensureMobAtlasLoaded:key=>requested.push(key)
  };
  assert.equal(context.readHuntingBoss.call(scene),null);
  assert.deepEqual(requested,[]);
  loading=false;
  assert.equal(context.readHuntingBoss.call(scene),null);
  assert.deepEqual(requested,['warden_atlas']);
  scene.monsters[0].type.isBoss=false;
  assert.equal(context.readHuntingBoss.call(scene),null);
  assert.deepEqual(requested,['warden_atlas']);
});

test('the timer previews Bored while waiting and switches to standing art as soon as a hunt starts',()=>{
  const {context}=reader();
  const attributes=new Map(),children=[];
  const formation={children,append:image=>children.push(image),
    get lastElementChild(){return children.at(-1)},
    getAttribute:name=>attributes.get(name),setAttribute:(name,value)=>attributes.set(name,value)};
  const elements={huntingTimerParty:formation,huntingTimerBoss:{},huntingTimerBossPlaceholder:{},
    huntingTimerCave:{},huntingEncounter:{toggleAttribute:(name,set)=>attributes.set(name,set)}};
  Object.assign(context,{
    ready:true,activeCave:'',context:'',
    $:id=>elements[id],setText:(element,value)=>{element.textContent=value},
    document:{createElement:()=>({remove:()=>children.pop()})},
    displayedParty:()=>[
      {name:'Sonia',portrait:'standing',boredPortrait:'bored'},
      {name:'Recruit',portrait:'recruit'}
    ],
    showPortrait:(image,source,align,size)=>Object.assign(image,{source,align,size})
  });
  function render(expected,label,hunting){
    context.renderHuntingEncounter();
    assert.deepEqual(children.map(p=>[p.source,p.size]),expected);
    assert.equal(formation.getAttribute('aria-label'),label);
    assert.equal(attributes.get('data-in-cave'),hunting);
  }
  render([['bored',56]],'Sonia (Bored)',false);
  context.activeCave='dragon';
  render([['standing',64],['recruit',64]],'Sonia, Recruit',true);
  context.activeCave='';
  render([['bored',56]],'Sonia (Bored)',false);
});

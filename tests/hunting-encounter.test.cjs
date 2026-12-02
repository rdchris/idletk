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

test('the hunting timer uses the cave’s highest-level boss facing south before it spawns',()=>{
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
      get:()=>({
        has:name=>['FACE_LEFT_0','FACE_DOWN_0','WALK_DOWN_0'].includes(name),
        get:name=>{assert.equal(name,'FACE_DOWN_0');return frame}
      })
    }
  };
  const art=context.readHuntingBoss.call(scene);
  assert.deepEqual({...art},{map:'TK060252',name:'Elder dragon',image});
  assert.deepEqual(keys,['elder_dragon']);
  assert.deepEqual(drawn,[['boss sheet',24,60,128,64,0,0,96,48]]);
});

test('the boss reader accepts a south-facing walk frame and skips a side-only sprite',()=>{
  const {context}=reader();
  const side={source:{image:'side'},cutWidth:28,cutHeight:32};
  const south={source:{image:'south'},cutWidth:28,cutHeight:32};
  const frames=new Map([['FACE_LEFT_0',side],['WALK_DOWN_0',south]]);
  const scene={monsters:[{alive:true,type:{identifier:'boss',isBoss:true},
    sprite:{frame:side,texture:{has:name=>frames.has(name),get:name=>frames.get(name)}}}]};
  assert.equal(context.readHuntingBoss.call(scene).image,image);
  frames.delete('WALK_DOWN_0');
  assert.equal(context.readHuntingBoss.call(scene),null);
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

test('the timer keeps Bored between hunts and assigns stable, distinct emotes to the active party',async()=>{
  const {context}=reader();
  const attributes=new Map(),children=[];
  const formation={children,append:image=>children.push(image),
    get lastElementChild(){return children.at(-1)},
    getAttribute:name=>attributes.get(name),setAttribute:(name,value)=>attributes.set(name,value)};
  const elements={huntingTimerParty:formation,huntingTimerBoss:{},huntingTimerBossPlaceholder:{},
    huntingTimerCave:{},huntingEncounter:{toggleAttribute:(name,set)=>attributes.set(name,set)}};
  const requests=[],party=[
    {name:'Sonia',portrait:'standing',boredPortrait:'bored'},
    {name:'Recruit',portrait:'recruit'}
  ];
  Object.assign(context,{
    ready:true,activeCave:'',context:'',generation:1,huntId:'hunt',
    $:id=>elements[id],setText:(element,value)=>{element.textContent=value},
    document:{createElement:()=>({remove:()=>children.pop()})},
    displayedParty:()=>party,
    performance:{now:()=>0},readRosterArt(){},validCaveArt:()=>true,
    withGameScene:async (reader,wanted)=>{
      requests.push(wanted);
      return wanted.map(([name,emote])=>({name,emote,image:name+' emote'}));
    },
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
  render([['standing',96],['recruit',96]],'Sonia, Recruit',true);
  await new Promise(resolve=>setImmediate(resolve));
  const label=Array.from(requests[0],([name,emote])=>name+' ('+emote[0]+emote.slice(1).toLowerCase()+')').join(', ');
  assert.equal(new Set(requests[0].map(([,emote])=>emote)).size,2);
  assert.ok(requests[0].every(([,emote])=>emote!=='BORED'));
  render([['Sonia emote',96],['Recruit emote',96]],label,true);
  assert.equal(requests.length,1);
  context.activeCave='';
  render([['bored',56]],'Sonia (Bored)',false);
});

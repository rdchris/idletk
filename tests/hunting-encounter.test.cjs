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
  assert.deepEqual({...art},{map:'TK060252',name:'Elder dragon',frameWidth:128,image});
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

test('event timers rank legendary drops and base health before the boss spawns',()=>{
  const {context}=reader();
  const frame={source:{image:'sheet'},cutWidth:28,cutHeight:32};
  const drop=identifier=>({identifier});
  for(const key of ['haunted_house_zone','lostmines6_zone','new_event_zone']){
    const mobs={
      guard:{name:'Guard',vita:900,isBoss:true,drops:{rareLoot:[drop('ordinary')]}},
      ghost:{name:'Ghost',vita:100,drops:{rareLoot:[drop('amulet')]}},
      warden:{name:'Warden',vita:300,drops:{loot:[drop('sword')]}},
      cave_sentry:{vita:2000,drops:{loot:[drop('sword')]}}
    };
    const items=[{identifier:'amulet',rarityClass:'legendary'}];
    const zone={zone:{region:key==='new_event_zone'?'Event':undefined},mobs};
    const scene={currentZoneKey:()=>key,cache:{json:{get:k=>k==='items'?items:zone}},
      inventorySystem:{getByIdentifier:id=>id==='sword'?{rarityClass:'legendary'}:null},
      textures:{exists:()=>true,get:()=>({has:()=>true,get:()=>frame})}};
    assert.equal(context.readHuntingBoss.call(scene).name,'Warden');
    delete mobs.warden.drops;
    assert.equal(context.readHuntingBoss.call(scene).name,'Ghost');
    delete mobs.ghost.drops;
    assert.equal(context.readHuntingBoss.call(scene).name,'Guard');
  }
});

test('the hunting timer uses Chizao throughout the tomb before the boss spawns',()=>{
  const {context,drawn}=reader();
  const requested=[];
  const guard={name:'Gate guard',isBoss:true,vita:900,drops:{loot:[{identifier:'relic'}]}};
  const frame={source:{image:'Chizao atlas'},cutX:4,cutY:8,cutWidth:72,cutHeight:72};
  let loaded=false;
  const scene={
    _mapId:'TK004800',currentZoneKey:()=>'chizao_tomb_zone',
    cache:{json:{get:()=>({zone:{region:'Event'},mobs:{guard}})}},
    inventorySystem:{getByIdentifier:()=>({rarityClass:'legendary'})},
    monsters:[{alive:true,type:{identifier:'guard',isBoss:true}}],
    textures:{exists:key=>loaded && key==='tomb_chizao',get:()=>({has:()=>true,get:()=>frame})},
    ensureMobAtlasLoaded:key=>requested.push(key)
  };
  assert.equal(context.readHuntingBoss.call(scene),null);
  assert.deepEqual(requested,['tomb_chizao']);
  loaded=true;
  for(const [map,key] of [['TK004800','chizao_tomb_zone'],['TK004879','chizaotomb7_zone']]){
    scene._mapId=map;
    scene.currentZoneKey=()=>key;
    assert.deepEqual({...context.readHuntingBoss.call(scene)},{map,name:'Chizao',frameWidth:72,image});
  }
  assert.deepEqual(drawn,[['Chizao atlas',4,8,72,72,0,0,72,72],['Chizao atlas',4,8,72,72,0,0,72,72]]);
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

test('the crafting preview reads the main character’s live bench frames in the game’s draw order',()=>{
  const {context,drawn}=reader();
  const read=vm.runInContext('('+context.readCraftingPreview.toString()+')',context);
  const sprite=(name,frame)=>({texture:{key:name},x:0,y:0,displayOriginX:16,displayOriginY:28,
    frame:{name:frame,source:{image:name},x:6,y:4,cutX:10,cutY:20,cutWidth:12,cutHeight:18}});
  const body=sprite('armor','armor_SWING_RIGHT_0'),head=sprite('hair_h2','hair_SWING_RIGHT_0');
  const hidden={...sprite('shield','shield_SWING_RIGHT_0'),visible:false};
  let open=false;
  const overlay={isOpen:()=>open,_entry:{recipe:{label:'Cut amber'}},
    _doll:{_body:body,_head:head,_visualContainer:{list:[head,hidden,body]}}};
  const scene={scene:{get:key=>key==='UIScene'?{_craftingOverlay:overlay}:null},
    player:{craftBatch:{apprentice:true,remaining:10}}};
  assert.equal(read.call(scene,null,{draw:true}),null);
  open=true;
  assert.deepEqual({...read.call(scene,null,{draw:false})},{recipe:'Cut amber'});
  const first=read.call(scene,null,{draw:true});
  assert.equal(first.image,image);
  assert.deepEqual(drawn,[['hair_h2',10,20,12,18,18,26,12,18],['armor',10,20,12,18,18,26,12,18]]);
  assert.deepEqual({...read.call(scene,null,{draw:true,previousFrame:first.frameKey})},{recipe:'Cut amber'});
  assert.equal(drawn.length,2);
  body.frame={...body.frame,name:'armor_SWING_RIGHT_1',x:3};
  const next=read.call(scene,null,{draw:true,previousFrame:first.frameKey});
  assert.notEqual(next.frameKey,first.frameKey);
  assert.deepEqual(drawn.at(-1),['armor',10,20,12,18,15,26,12,18]);
  overlay._finished=true;
  assert.equal(read.call(scene,null,{draw:true}),null);
});

test('the timer shows three idle members with bored poses and assigns stable, distinct emotes to the active party',async()=>{
  const {context}=reader();
  const attributes=new Map(),children=[];
  const formation={children,append:image=>children.push(image),
    get lastElementChild(){return children.at(-1)},
    getAttribute:name=>attributes.get(name),setAttribute:(name,value)=>attributes.set(name,value)};
  const elements={
    huntingTimerParty:formation,
    timerSummaryParty:{...formation,children:[],append(node){
      this.children.push(node);
      node.remove=()=>this.children.splice(this.children.indexOf(node),1);
    },get lastElementChild(){return this.children.at(-1)}},
    timerSummaryBoss:{dataset:{},getAttribute(name){return this[name]}},
    huntingTimerBoss:{dataset:{},getAttribute(name){return this[name]}},
    huntingTimerBossPlaceholder:{},
    huntingTimerBossName:{},
    huntingTimerCave:{},
    huntingEncounter:{clientWidth:600,style:{setProperty(){}},toggleAttribute:(name,set)=>attributes.set(name,set)}
  };
  let bossArt=null;
  const requests=[],party=[
    {name:'Sonia',portrait:'standing',boredPortrait:'bored',item:'dark_staff',bagReading:'["winter_scepter"]'},
    {name:'Recruit',portrait:'recruit'},
    {name:'Third',portrait:'third'}
  ];
  Object.assign(context,{
    Math:Object.assign(Object.create(Math),{random:()=>0.75}),
    ready:true,activeCave:'',context:'',generation:1,huntId:'hunt',
    $:id=>elements[id],setText:(element,value)=>{element.textContent=value},
    roomNames:new Map(),currentCaveTitle:()=>'',caveLabel:()=>'Dragon 6',
    huntingBossArt:()=>bossArt,
    recordedBagItems:p=>JSON.parse(p.bagReading||'[]'),
    rankWeapon:id=>({name:id,label:id}),
    rankElement:(tag,klass,text)=>({textContent:text,setAttribute(){},append(){}}),
    document:{createElement:()=>({
      children:[],dataset:{},style:{setProperty(){}},
      append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},
      getAttribute(name){return this[name]},
      remove:()=>children.pop()
    })},
    getComputedStyle:()=>({getPropertyValue:()=>''}),
    displayedParty:()=>party,
    performance:{now:()=>0},readRosterArt(){},validCaveArt:()=>true,
    withGameScene:async (reader,wanted)=>{
      requests.push(wanted);
      return wanted.map(([name,emote])=>({name,emote,image:name+' emote'}));
    }
  });
  function render(expected,label,hunting){
    context.renderHuntingEncounter();
    assert.deepEqual(children.map(member=>member.children[0].src),expected);
    assert.deepEqual(elements.timerSummaryParty.children.map(member=>member.children[0].src),expected);
    assert.equal(formation.getAttribute('aria-label'),label);
    assert.equal(attributes.get('data-in-cave'),hunting);
  }
  const standing=['standing','recruit','third'];
  const names='Sonia, Recruit, Third';
  const posed=party.map(person=>person.name+' emote');
  render(['bored','recruit','third'],'Sonia (Bored), Recruit, Third',false);
  await new Promise(resolve=>setImmediate(resolve));
  render(posed,'Sonia (Bored), Recruit (Bored), Third (Bored)',false);
  assert.equal(requests.length,1);
  assert.equal(children[0].children.length,1,'the matchup only contains the portrait');
  context.activeCave='dragon';
  context.context='dragon|room';
  render(standing,names,true);
  assert.equal(elements.huntingTimerBossName.textContent,'Dragon 6');
  assert.equal(elements.huntingTimerCave.textContent,'');
  assert.equal(elements.huntingTimerBossPlaceholder.hidden,false);
  await new Promise(resolve=>setImmediate(resolve));
  const label=Array.from(requests[1],([name,emote])=>name+' ('+emote[0]+emote.slice(1).toLowerCase()+')').join(', ');
  assert.equal(new Set(requests[1].map(([,emote])=>emote)).size,3);
  bossArt={name:'Ancient dragon',image};
  render(posed,label,true);
  assert.equal(elements.huntingTimerBossName.textContent,'Ancient dragon');
  assert.equal(elements.huntingTimerCave.textContent,'Dragon 6');
  assert.equal(elements.huntingTimerBoss.alt,'Ancient dragon');
  assert.equal(elements.timerSummaryBoss.src,image);
  assert.equal(elements.huntingTimerBossPlaceholder.hidden,true);
  const extraImage=()=>({dataset:{},getAttribute(name){return this[name]},setAttribute(name){this[name]=true},
    hasAttribute(name){return !!this[name]}});
  context.document.createElement=extraImage;
  for(const first of [elements.huntingTimerBoss,elements.timerSummaryBoss]){
    first.after=extra=>{first.nextElementSibling=extra;extra.remove=()=>{first.nextElementSibling=null}};
  }
  context.activeCycleStops=[{label:'Dragon 6',zone:'dragon6_zone'},{label:'Tiger 1',zone:'tiger_zone'}];
  context.huntingBossArt=(_cave,zone)=>zone==='tiger_zone'?{name:'Tiger lord',image:'tiger sprite'}:bossArt;
  render(posed,label,true);
  assert.equal(elements.huntingTimerBossName.textContent,'Ancient dragon / Tiger lord');
  for(const first of [elements.huntingTimerBoss,elements.timerSummaryBoss]){
    assert.equal(first.nextElementSibling.src,'tiger sprite');
    assert.equal(first.nextElementSibling.alt,'Tiger lord');
  }
  context.activeCycleStops=null;
  render(posed,label,true);
  assert.equal(elements.huntingTimerBoss.nextElementSibling,null);
  context.activeCave='';
  context.Math.random=()=>0;
  render(['bored','recruit','third'],'Sonia (Bored), Recruit, Third',false);
  assert.equal(elements.huntingTimerBossName.textContent,'');
  assert.equal(elements.huntingTimerCave.textContent,'');
  await new Promise(resolve=>setImmediate(resolve));
  render(posed,'Sonia (Bored), Recruit (Bored), Third (Bored)',false);
  party.pop();
  render(posed.slice(0,2),'Sonia (Bored), Recruit (Bored)',false);
});

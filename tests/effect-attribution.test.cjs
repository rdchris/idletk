const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const env=vm.createContext({setInterval(){}});
for(const file of ['model','mob-debuffs','support','weapon-data','role-ratings','tier-model','cave-catalog','cave-labels','database','shared-store','evidence-pickers','weapon-history','weapon-history-view','held-model','performance','weapon-mana','weapon-records']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter',file+'.js'),'utf8'),env);
}

test('base swings, chorus, Ultimate Tornado and delayed wisps require the matching game call sites',()=>{
  const source=[
    'function kk(n,e,t=n?._scene?.time?.now??0){let s=Number(e)||0',
    'recordDamage(e,t){this.totalDamage+=e',
    '_applyKitHit(e,t,s,a){let o=Math.max(1,dt.applyDefenseModifiers(this._kitHit(t,a,e),e,a));return e.currentHp-=o,e.aggroFromHit?.(),this._creditDamage(o,a)',
    'taken(n,e="other"){if(!Dw)return','_fireKitMove(e,t,s){default:return!0}}_swingAt',
    'e.currentHp-=r,e.aggroFromHit?.(),kk(this,r,t)','f.currentHp-=u,f.aggroFromHit?.(),kk(this,u,t)',
    'tornado_poet:{cast(f,d,u){return h(f,d,u,e(f,"tornado_poet"),!1)},castUltimate(f,d,u,_=!1){return h(f,d,u,6,!0,!0,_)}}',
    'a(f,C,Math.max(w,M)*k,u,{color:7314800})','recordDamage:{value:a=>kk(e,a)}',
    'Ft(n,a,ro(n,a,t.dmgMult,t.floorPct,e.time.now),e,{color:13395711,honorAC:!1})'
  ];
  const plan=env.layout(source.join('\n')),frame=(i,needle,fn='')=>({scriptId:'game',lineNumber:i,columnNumber:source[i].indexOf(needle),functionName:fn});
  const credit=frame(0,'Number','kk');
  assert.equal(plan.swing([credit,frame(5,'kk')],'game'),'Basic swing');
  assert.equal(plan.swing([credit,frame(6,'kk')],'game'),'Inspire chorus');
  const tornado=frame(7,'h(f,d,u,6'),spell=frame(8,'a(');
  assert.equal(plan.untaggedPlayer([spell,tornado],'game'),'Ultimate Tornado');
  assert.equal(plan.untaggedPlayer([spell],'game'),'');assert.equal(plan.untaggedPlayer([tornado],'game'),'');
  const wisp=frame(10,'Ft');
  assert.equal(plan.delayedWeapon([frame(9,'kk'),wisp],'game'),'zibong_blade');
  assert.equal(plan.delayedWeapon([wisp],'game'),'');assert.equal(plan.untaggedPlayer([wisp],'game'),'proc:zibong_blade');
});

test('the same target retains a venom provider until an unknown or competing application overlaps',()=>{
  const reader=env.createHitReader(),mage={name:'Mage',_isRecruit:true,classId:'mage'},rogue={name:'Rogue',_isRecruit:true,classId:'rogue'};
  const player={name:'Sonia'},mob={playerVenomSource:player},other={playerVenomSource:player};
  const tick=target=>{reader.tick(target,40);return reader.takeTick(player,40)};
  reader.mark(mob,mage,'Frostbite',true);
  assert.equal(tick(mob),'');
  reader.mark(mob,mage,'Frostbite',false);reader.mark(mob,mage,'Frostbite',true);
  const owner=tick(mob);assert.deepEqual(JSON.parse(owner),['Mage','mage','Frostbite']);
  const args=['Sonia',40,'dot:venom','room','Mage / Rogue','staff','Sonia',100,100,1,false,owner];
  const hit=env.inspectEvent('player',args,[{scriptId:'g',functionName:'Enemy._playerVenomTick'}],{}, {},'g');
  assert.deepEqual([hit.actor,hit.skill,hit.amount,hit.item],['Mage','Frostbite',40,undefined]);
  assert.equal(env.inspectEvent('player',args,[],{}, {},'g').actor,'Shared venom');
  reader.mark(mob,rogue,'Venom Blade',true);assert.equal(tick(mob),'');
  reader.mark(other,rogue,'Venom Blade',false);assert.deepEqual(JSON.parse(tick(other)),['Rogue','rogue','Venom Blade']);
  reader.mark(mob,mage,'Frostbite',false);assert.equal(tick(mob),owner);
  assert.equal(reader.takeTick(player,40),'');
});

test('the recruit bonus reconciles active multipliers before assigning a single credited amount',()=>{
  const r=env.createHitReader(),actor={_ascentUntil:80,_ascentMult:1.65,_stealthMultAt:()=>1,_kit:[]};
  r.bonus(actor,50,1.65,65,'front');assert.equal(r.takeBonus(actor,65),'Ju Jak Ascent');
  assert.equal(r.takeBonus(actor,65),'');
  actor._berserkUntil=70;actor._berserkMult=1.5;
  r.bonus(actor,60,1.65*1.5,111,'front');assert.equal(r.takeBonus(actor,111),'Berserk + Ju Jak Ascent');
  r.bonus(actor,60,4,300,'front');assert.equal(r.takeBonus(actor,300),'');
});

test('source slots survive gear changes between cast, delayed support and checkpoint',()=>{
  const d=env.createMobDebuffReader(),tracker=env.buildSupportTracker(null,d),actor={name:'Sonia',_procSlots:[{cfg:{key:'dark_staff'}},{cfg:{key:'crystal_staff'}}],activeEffects:new Map()};
  const mob={mageCurseUntil:0,mageCurseAc:0};
  tracker.grant(mob,actor,'crystal_staff',0,6000,15,'mageCurse');
  mob.mageCurseAc=15;mob.mageCurseUntil=6000;actor._procSlots.pop();
  tracker.prepare(mob,4000,m=>100+m.mageCurseAc);
  const rows=env.splitSupport({actor:'Mage',skill:'Inferno',amount:115,side:'Outgoing'},tracker.consume(mob,115));
  assert.deepEqual(Array.from(rows,r=>[r.amount,r.effectSlot]),[[100,undefined],[15,'bag']]);
  d.defensiveCast(actor,'ice_robes',false);actor.activeEffects.set('robesSpite',{expiresAt:6000});d.bindRobes(actor);
  d.defensiveCast(actor,'ice_robes',true);assert.equal(d.damageSlot(actor,'proc:ice_robes'),'armor');
  actor.activeEffects.set('robesSpite',{expiresAt:10000});d.bindRobes(actor);
  assert.equal(d.damageSlot(actor,'proc:ice_robes'),'bag');
  d.defensiveCast(actor,'musical_charm',false);assert.equal(d.slotFor(actor,'musical_charm'),'helm');
  actor._procSlots=[{cfg:{key:'spectral_leaf'}},{cfg:{key:'spectral_leaf'}}];
  d.roll(actor,'spectral_leaf',actor._procSlots[1]);assert.equal(d.damageSlot(actor,'proc:spectral_leaf'),'bag');
  d.endRoll(actor);assert.equal(d.damageSlot(actor,'proc:spectral_leaf'),'unknown');
  const oldMark={alive:true,currentHp:1,mageCurseUntil:6000};d.mark(oldMark,'mageCurseUntil','crystal_staff',6000,'bag');
  const frame=d.read({time:{now:4000},_mapId:'arena',monsters:[oldMark]});
  assert.equal(frame.slotEnds.crystal_staff.bag,6000);
});

test('overlapping providers get one shared interval, with the remaining tail credited to its provider',()=>{
  const journal=fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter/journal.js'),'utf8');
  const context=vm.createContext({crypto:globalThis.crypto,weaponRiderFamily:env.weaponRiderFamily,setInterval(){}});
  vm.runInContext(journal,context);
  const clock={};
  context.addSlotIntervals(clock,{'Spear Trap · Pin':{bag:400,recruit:200},'Spear Trap · Bleed':{recruit:300}},end=>end);
  const slots=clock.slotMs.destiny_spear;
  assert.equal(slots.unknown.activeMs,300);assert.equal(slots.bag.activeMs,100);
  assert.equal(slots.recruit.activeMs,0);
  assert.equal(slots.recruit.effects['Spear Trap · Bleed'],300);
  assert.equal(slots.bag.effects['Spear Trap · Pin'],200);
});

test('overlapping room-wide sources and their union survive the archive without duplicate credit',()=>{
  const row={id:'s|Sonia',segment:'s',hunt:'h',source:'Capture',room:'arena',cave:'Dragon 6',actor:'Sonia',role:'Player',duration:1000,
    weapon:'dark_staff',stats:{procs:{},skills:{'Weapon support · crystal staff':{damage:15,slots:{bag:15}},'proc:ice_robes':{damage:80,slots:{armor:60,bag:20}}}},
    mobDebuffs:{observedMs:1000,effects:{winter_scepter:700},slotMs:{winter_scepter:{bag:{activeMs:400,effects:{winter_scepter:400}},unknown:{activeMs:300,effects:{winter_scepter:300}}}}}};
  const groups=env.collectWeaponRecords([env.summarizeWeaponRecordHunt([row])]);
  const at=(family,slot)=>groups.find(w=>w.family===family&&w.slot===slot);
  assert.equal(at('crystal_staff','bag').support,15);assert.equal(at('ice_robes','armor').direct,60);
  assert.equal(at('ice_robes','bag').direct,20);assert.equal(at('winter_scepter','bag').uptime.debuff.activeMs,400);
  assert.equal(at('winter_scepter','unknown').uptime.debuff.activeMs,300);
  assert.equal(groups.reduce((sum,w)=>sum+w.direct+w.support,0),95);
});

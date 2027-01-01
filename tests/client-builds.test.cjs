const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const meter = vm.createContext({});
for (const file of ['client-bindings.js', 'client-builds.js', 'model.js', 'support.js', 'hunt-insights.js']) {
  vm.runInContext(readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', file), 'utf8'), meter);
}

test('build profiles select their own recruit credit function and Wind Master recipient', () => {
  const {party, wind} = vm.runInContext("({party:probes[0],wind:supportSites.find(p=>p.kind==='wind-credit')})", meter);
  const current = meter.clientProfile('00dd2ff6f25e');
  const previous = meter.clientProfile('722672a1fed8');
  assert.match(current.site(party).prefix, /function Ek\(/);
  assert.match(previous.site(party).prefix, /function kk\(/);
  assert.match(current.site(wind).args, /^n\._scene\.player\.name,s,/);
  assert.match(previous.site(wind).args, /^n\._isSpirit\?/);
  assert.equal(current.code("r7,ts(item),obj.ts,'ts',m8,s8"), "u7,qt(item),obj.ts,'ts',I8,m8");
});

test('unversioned and retagged bundles use the matching party profile', () => {
  const probe = vm.runInContext('probes[0]', meter);
  for (const [id,helper] of [['722672a1fed8','kk'],['00dd2ff6f25e','Ek'],['c316a79ef396','Lk'],['90eec88e5d79','P2'],['9f6aeea5afea','fx'],['bd557f63090e','Dx'],['aa4fe554f42e','jx'],['00c2d493a42c','Qx'],['7314107697b7','uv'],['f1b2e63d5109','uv'],['ea86289d086c','_v'],['c050a5a5c018','Av'],['ea698342caa7','Cv'],['cb326bd771d8','eS'],['197f60b3326e','S7'],['d020a1439528','C7'],['d5fd8db9a041','kA']]) {
    const source = 'function '+helper+'(n,e,t=n?._scene?.time?.now??0){let s=Number(e)||0';
    const profile = meter.clientProfile(id);
    assert.equal(profile.site(probe).prefix+profile.site(probe).anchor, source);
    const player = profile.site(vm.runInContext("probes.find(site=>site.kind==='player')", meter));
    for (const build of ['future-build', null]) assert.equal(meter.clientProfile(build, source+';'+player.prefix+player.anchor), profile);
  }
  assert.equal(meter.clientProfile(null).code('kk'), 'rk');
  const swing=meter.clientProfile('ea86289d086c').site(vm.runInContext("supportSites.find(p=>p.kind==='physical-estimate')",meter));
  assert.equal(swing.prefix+swing.anchor,'E=k*b*w*g*h*v*T*M,I=n.applyDefenseModifiers(E,t,s)');
  assert.equal(meter.clientProfile('c316a79ef396').code('O,I', 'amber-drops'), 'I,C');
  assert.equal(meter.clientProfile('90eec88e5d79').code('O,I', 'amber-drops'), 'C,I');
});

test('December 23 client resolves party damage, staff effects, curses and weapon firing', () => {
  const party='function vM(n,e,t=n?._scene?.time?.now??0){let s=Number(e)||0';
  const player='recordDamage(e,t){let s=xet(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),this.totalDamage+=e';
  const profile=meter.clientProfile(null,party+player);
  assert.equal(profile,meter.clientProfile('sha256:138d2f6c14bd5228a4e3077762c07cd135f4d5edeaf4b139df8d69ed215570f9'));
  assert.equal(profile.code('Bz,BNe,KNe,H7t,z1'),'Bde,wdt,kdt,U0s,C2');
  const fired=profile.site(vm.runInContext("weaponObservationSites.find(p=>p.kind==='player-weapon-fired')",meter));
  assert.equal(fired.prefix+fired.anchor,'hw(this,e,o.key)}finally{Es.exit(r)');
});

test('December 22 afternoon client tracks party damage, healing, loot and staff effects', () => {
  const party='function uM(n,e,t=n?._scene?.time?.now??0){let s=Number(e)||0';
  const player='recordDamage(e,t){let s=BJe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),this.totalDamage+=e';
  const profile=meter.clientProfile(null,party+player);
  assert.equal(profile,meter.clientProfile('036e9fcf0566'));
  assert.equal(profile.code('Bz,BNe,KNe'),'gde,Hft,Bft');
  assert.equal(profile.code('O,R,I','amber-drops'),'L,A,O');
  const site=kind=>profile.site(vm.runInContext('[...supportSites,...weaponObservationSites]',meter).find(p=>p.kind===kind));
  assert.equal(site('heal-ally').when,'S>0');
  assert.match(site('scourge').action,/grant\(S,f,/);
  assert.equal(site('physical-estimate').prefix,'I=k*b*w*g*h*S*E*T,R=');
  assert.equal(site('player-weapon-fired').prefix+site('player-weapon-fired').anchor,'J3(this,e,o.key)}finally{Ts.exit(r)');
});

test('December 22 client resolves damage, loot and staff effects by source', () => {
  const party='function cT(n,e,t=n?._scene?.time?.now??0){let s=Number(e)||0';
  const player='recordDamage(e,t){let s=iXe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),this.totalDamage+=e';
  const profile=meter.clientProfile('retagged',party+player);
  assert.equal(profile,vm.runInContext('december22Profile',meter));
  assert.equal(profile.code('I,M,A','physical-estimate'),'C,R,E');
  assert.equal(profile.code('O,R,I','amber-drops'),'D,A,O');
  assert.equal(profile.code('Bz,BNe,KNe'),'tce,zot,Vot');
  const fired=profile.site(vm.runInContext("weaponObservationSites.find(p=>p.kind==='player-weapon-fired')",meter));
  assert.equal(fired.prefix+fired.anchor,'f3(this,e,o.key)}finally{vs.exit(r)');
});

test('December 17 client tracks credit, cooldown and separate staff armor values', () => {
  const profile = meter.clientProfile('d5fd8db9a041');
  const site = kind => profile.site(vm.runInContext('[...probes,...weaponObservationSites]',meter).find(p=>p.kind===kind));
  const player = site('player');
  assert.equal(player.prefix+player.anchor,'recordDamage(e,t){let s=QUe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),this.totalDamage+=e');
  const fired = site('player-weapon-fired');
  assert.equal(fired.prefix+fired.anchor,'Dy(this,e,o.key)}finally{ks.exit(r)');
  assert.equal(profile.code('Bz,BNe,KNe'), 'Cre,Rtt,Itt');
});

test('December 16 client maps player credit, cooldown and both staff effects', () => {
  const profile = meter.clientProfile('d020a1439528');
  const site = kind => profile.site(vm.runInContext('[...probes,...weaponObservationSites]',meter).find(p=>p.kind===kind));
  const player = site('player');
  assert.equal(player.prefix+player.anchor,'recordDamage(e,t){let s=XWe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),this.totalDamage+=e');
  const fired = site('player-weapon-fired');
  assert.equal(fired.prefix+fired.anchor,'Y1(this,e,o.key)}finally{Ls.exit(r)');
  assert.equal(profile.code('Bz,BNe,KNe'), 'xae,AQe,TQe');
});

test('December 14 weapon traces bracket the roll and observe its finally block', () => {
  const profile = meter.clientProfile('197f60b3326e');
  const sites = vm.runInContext('weaponObservationSites', meter);
  const roll = profile.site(sites.find(site => site.kind === 'player-weapon-roll'));
  const fired = profile.site(sites.find(site => site.kind === 'player-weapon-fired'));
  assert.equal(roll.prefix + roll.anchor, 'let i=(a?.alive?a:s[0])??null;if(o.run({player:this,scene:this.scene,now:t,primary:i,landed:s,state:e})');
  assert.equal(fired.prefix + fired.anchor, 'W1(this,e,o.key)}finally{Ls.exit(r)');
  assert.equal(profile.code('O,R,I', 'amber-drops'), 'N,A,O');
  assert.equal(profile.code('recordXp(b)', 'hunt-xp'), 'recordXp(b)');
});

test('December 7 client uses the awarded XP, rolled loot, and pre-defense swing damage', () => {
  const profile = meter.clientProfile('c050a5a5c018');
  const xp = profile.site(vm.runInContext('killXpProbe', meter));
  assert.equal(xp.anchor, 'recordXp(g)');
  assert.equal(xp.args.split(',')[0], 'g');
  const loot = profile.site(meter.insightSites().find(site=>site.kind==='amber-drops'));
  assert.equal(loot.anchor, 'this.noteKeyGrants(N),E&&this.addChatMessage');
  assert.match(loot.action, /,O,\{/);
  const swing = profile.site(vm.runInContext("supportSites.find(p=>p.kind==='physical-estimate')", meter));
  assert.equal(swing.prefix+swing.anchor, 'R=k*g*w*b*h*v*M*T,I=n.applyDefenseModifiers(R,t,s)');
});

test('the December clients trace player damage and report the rolled loot array', () => {
  const player = vm.runInContext("probes.find(p=>p.kind==='player')", meter);
  const drops = meter.insightSites('').find(p=>p.kind==='amber-drops');
  for (const [id, damage, grants, loot] of [
    ['00c2d493a42c', 'recordDamage(e,t){this.totalDamage+=e', 'O', 'M'],
    ['7314107697b7', 'recordDamage(e,t){let s=pDe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),this.totalDamage+=e', 'P', 'D'],
    ['f1b2e63d5109', 'recordDamage(e,t){let s=gDe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),this.totalDamage+=e', 'P', 'D']
  ]) {
    const profile = meter.clientProfile(id);
    const hit = profile.site(player);
    assert.equal(hit.prefix + hit.anchor, damage);
    const amber = profile.site(drops);
    assert.equal(amber.anchor, 'this.noteKeyGrants('+grants+'),R&&this.addChatMessage');
    assert.ok(amber.action.includes(','+loot+','));
  }
});

test('the previous client resolves party credit and direct weapon hits', () => {
  const source = [
    'function P2(n,e,t=n?._scene?.time?.now??0){let s=Number(e)||0;',
    'recordDamage(e,t){this.totalDamage+=e',
    '_applyKitHit(e,t,s,a){let o=Math.max(1,pt.applyDefenseModifiers(this._kitHit(t,a,e),e,a));return e.currentHp-=o,e.aggroFromHit?.(),this._creditDamage(o,a)',
    'taken(n,e="other"){if(!qw)return',
    '_fireKitMove(e,t,s){default:return!0}}_swingAt',
    '$t(n,e,_o(n,e,1))', '$t(n,e,_o(n,a,1))'
  ].join('\n');
  const profile = meter.clientProfile('90eec88e5d79');
  const plan = meter.layout(source, false, [], profile);
  const party = plan.sites.find(p => p.kind === 'party');
  assert.equal(party.index, source.indexOf('let s='));
  assert.equal(plan.allyHelper, 'P2');
  const directHit = lineNumber => plan.directProcCall([
    {scriptId:'game',functionName:'$t'}, {scriptId:'game',lineNumber,columnNumber:0}
  ], 'game');
  assert.equal(directHit(5), true);
  assert.equal(directHit(6), false);
  assert.throws(() => meter.layout(source+'\n'+source.split('\n')[0], false, [], profile), /Unsupported client source at party/);
});

test('the current client resolves direct hits and scheduled Destiny Spear damage', () => {
  const source = [
    'function fx(n,e,t=n?._scene?.time?.now??0){let s=Number(e)||0;',
    'recordDamage(e,t){this.totalDamage+=e',
    '_applyKitHit(e,t,s,a){let o=Math.max(1,_t.applyDefenseModifiers(this._kitHit(t,a,e),e,a));return e.currentHp-=o,e.aggroFromHit?.(),this._creditDamage(o,a)',
    'taken(n,e="other"){if(!Ak)return',
    '_fireKitMove(e,t,s){default:return!0}}_swingAt',
    '$t(n,e,wo(n,e,1))',
    'recordDamage:{value:a=>fx(e,a)}',
    '$t(n,c,wo(n,c,I_e,0,e.time.now),e,{color:13395524,honorAC:!1})'
  ].join('\n');
  const profile = meter.clientProfile('9f6aeea5afea');
  const plan = meter.layout(source, false, [], profile);
  assert.equal(plan.allyHelper, 'fx');
  const frame = lineNumber => ({scriptId:'game',lineNumber,columnNumber:0});
  assert.equal(plan.directProcCall([{scriptId:'game',functionName:'$t'},frame(5)],'game'),true);
  assert.equal(plan.delayedWeapon([frame(6),frame(7)],'game'),'destiny_spear');
  assert.equal(plan.delayedWeapon([frame(7)],'game'),'');
});

test('current Spite attribution uses the sleep state the damage call sees', () => {
  const sites = vm.runInContext("supportSites.filter(site=>site.kind.startsWith('spite-'))", meter);
  const [estimate,credit] = Array.from(sites,site=>meter.clientProfile('9f6aeea5afea').site(site));
  const source = 'let l;try{l=Math.max(1,_t.applyDefenseModifiers(i,t,s))}finally{a&&(t.sleep=r)}return t.currentHp-=l,e.recordDamage?.(l,"hyun_moo_spite_poet")';
  assert.ok(source.includes(estimate.prefix+estimate.anchor));
  assert.ok(source.includes(credit.prefix+credit.anchor));
  const tracker = meter.buildSupportTracker();
  const target = {sleep:2,_sleepUntil:100,procRendAc:4,procRendUntil:0};
  const sleeper = {name:'Sleeper'}, armorBreak = {name:'Armor Break'};
  tracker.grant(target,armorBreak,'cursed_staff',0,100,4);
  target.procRendUntil = 100;
  tracker.sleep(target,sleeper,'midnight_sword',2,1);
  const damage = vm.runInNewContext(
    '(t,i,s)=>{'+estimate.action+';const l=_t.applyDefenseModifiers(i,t,s);return ['+credit.args+']}',
    {tracker,_t:{applyDefenseModifiers:(raw,mob)=>(raw+mob.procRendAc)*mob.sleep},e:{name:'Poet'}}
  );
  const [actor,normalDamage,normalShares] = damage(target,100,10);
  assert.equal(actor,'Poet');
  assert.equal(normalDamage,208);
  assert.deepEqual(JSON.parse(normalShares),[['Armor Break','cursed_staff',4],['Sleeper','midnight_sword',104]]);
  // The client sets sleep to one during a keep-sleep hit and restores it afterward.
  target.sleep = 1;
  const [,preservedDamage,preservedShares] = damage(target,100,10);
  assert.equal(preservedDamage,104);
  assert.deepEqual(JSON.parse(preservedShares),[['Armor Break','cursed_staff',4]]);
});

test('a recruit summon owns one forwarded hit even when a free troop deals identical damage', () => {
  const plan = {allyHelper:'Ek'}, state = {};
  const frames = [{scriptId:'evaluation',functionName:''}, {scriptId:'game',functionName:'recordDamage'},
    {scriptId:'game',functionName:'Ek'}];
  const incoming = ['Poet', 44, 'ally:troop', 'room', 'Recruit', 'poet staff', 'Poet', 100, 100, 0];
  const owned = () => meter.inspectEvent('summon-owner', ['Recruit',44,'Trooper','Mage','ally:troop'], frames, state, plan, 'game');
  const forward = (stack = frames) => meter.inspectEvent('player', incoming, stack, state, plan, 'game');
  assert.equal(owned(), null);
  const hit = forward();
  assert.equal(hit.actor, 'Recruit');
  assert.equal(hit.skill, 'Summon · Trooper');
  assert.equal(hit.item, undefined);
  const free = forward();
  assert.equal(free.actor, 'Troops');
  assert.equal(free.amount + hit.amount, 88);
  owned();
  assert.equal(forward([frames[1], {scriptId:'other',functionName:'Ek'}]).actor, 'Troops');
});

test('raw gold observes only direct kill credits and requires a unique award site', () => {
  const kill='n>0&&(this.player.gold+=n,r||this.addChatMessage(`You receive ${n} gold.`,"#ffe566"))';
  const other='this.player.gold+=s,stats.recordGoldGain(s,"chest")';
  function site(source){return meter.insightSites(source).find(p=>p.kind==='raw-gold')}
  const gold=site(other+';'+kill);
  assert.ok(kill.includes(gold.prefix+gold.anchor));
  assert.equal(gold.resolved,true);
  assert.equal(gold.when,'n>0');
  assert.equal(vm.runInNewContext('(function(n){return ['+gold.args+']}).call({_mapId:"sentry"},37)',{tracker:{}})[1],37);
  assert.equal(site(other),undefined);
  assert.equal(site(kill+';'+kill),undefined);
});

test('gathered gold traces the credited amounts from hunt loot exactly once',()=>{
  const credits=[
    'p.gold+=x,stats.recordGoldGain(x,"spun")',
    'p.gold+=y,stats.recordGoldGain(y,"spun")',
    'p.gold+=z,stats.recordGoldGain(z,"bagfull")',
    'this.player.gold+=s,stats.recordGoldGain(s,"chest")',
    'p.gold+=v,stats.recordGoldGain(v,"sell")',
    'p.gold+=r,stats.recordGoldGain(r,"refund")'
  ];
  const firstClear='_payFirstClearChest(e){g>0&&p&&(p.gold=(Number(p.gold)||0)+g,i.push(`${g.toLocaleString("en-US")} gold`)),i.push(`${o.tokens} tower tokens`)}';
  const source=credits.join(';')+';'+firstClear;
  const sites=meter.huntLootGoldSites(source);assert.equal(sites.length,5);
  const scene={_mapId:'r',player:{name:'Sonia',gold:184000}};
  const ctx={tracker:{roomInfo:()=>({cave:'Dragon'})},x:1700,y:300,z:100,s:250,g:5000};
  const events=Array.from(sites,site=>vm.runInNewContext('(function(){return ['+site.args+']}).call(scene)',
    {...ctx,scene:site.args.includes('this.scene')?{scene}:scene}));
  assert.deepEqual(events.map(e=>e[1]),[1700,300,100,250,5000]);
  assert.ok(events.every(e=>e[0]==='r|'&&e[2]==='Sonia'&&e[3]==='Dragon'));
  assert.equal(meter.huntLootGoldSites(source+';'+credits[0]).length,0);
  assert.equal(meter.huntLootGoldSites(source+';other.recordGoldGain(lost,"bagfull")').length,0);
  assert.equal(meter.huntLootGoldSites(source.replace(' tower tokens',' medals')).length,0);
});

test('drop capture records raw ambers, food, and items across client builds', () => {
  const probe=meter.insightSites().find(p=>p.kind==='amber-drops');
  const raw=['amber','dark_amber','white_amber','yellow_amber','green_amber','tarnished_amber','dark_amber'];
  const items=[...raw,'crafted_white_amber','amber_bracelet','well_crafted_amber','tarnished_dark_amber']
    .map((identifier,i)=>({item:{identifier},amount:i+1}));
  items.push({item:null,amount:1},{item:{identifier:'vita_snack',name:'Vita snack'},amount:5},
    {item:{identifier:'cooked_meal',name:'Cooked meal',master_type:'food'},amount:2});
  for(const [build,loot] of [['722672a1fed8','I'],['00dd2ff6f25e','I'],['c316a79ef396','C'],['90eec88e5d79','I'],['9f6aeea5afea','R'],['bd557f63090e','R']]){
    const site=meter.clientProfile(build).site(probe),events=[];
    const scene={_mapId:'room',player:{_autoConsumeKind:item=>item.identifier==='vita_snack'?'hp':null}};
    vm.runInNewContext('(function(){'+site.action+'}).call(scene)',
      {scene,[loot]:items,tracker:{huntDrops:meter.reportHuntDrops,emit:(...args)=>events.push(args)}});
    assert.deepEqual(events.slice(0,-1),raw.map((type,i)=>['amber-drops','room|',i+1,type]));
    assert.deepEqual(events.at(-1).slice(0,2),['item-drops','room|']);
    const groups=JSON.parse(events.at(-1)[2]).map(drop=>[drop.id,drop.group,drop.amount]);
    assert.deepEqual(groups,[['crafted_white_amber','items',8],['amber_bracelet','items',9],
      ['well_crafted_amber','items',10],['tarnished_dark_amber','items',11],['vita_snack','food',5],['cooked_meal','food',2]]);
  }
});

test('the Vita use trace requires a successful use by the player with no meal',()=>{
  const source='_playEatAnimation(),pe.recordConsume(o.identifier);let p=meal&&isMeal(o.identifier)?startMeal():null;return{ok:!0,item:o,manaRestored:d,hpRestored:u,hpLost:h,meal:p}';
  const [site]=meter.vitaFoodSite(source);
  assert.equal(site.prefix+site.anchor,source);
  const counts=new Function('o','p','return '+site.when);
  const player={scene:{},_autoConsumeKind:item=>item.kind};
  player.scene.player=player;
  assert.equal(counts.call(player,{kind:'hp'},null),true);
  assert.equal(counts.call(player,{kind:'hp'},{}),false);
  assert.equal(counts.call(player,{kind:'mana'},null),false);
  assert.equal(counts.call({...player},{kind:'hp'},null),false);
  assert.equal(meter.vitaFoodSite(source+source).length,0);
});
test('unknown clients bind renamed helpers and tolerate a changed lead-in to damage credit', () => {
  const excerpts = readFileSync(path.join(__dirname, 'fixtures', 'client-binding-excerpts.txt'), 'utf8');
  const prefix = 'recordDamage(e,t){this.noteHealing(e),';
  const source = excerpts.replace(/\b(uv|pt|op)\b/g, name=>'future_'+name) + prefix+'this.totalDamage+=e';
  const profile = meter.clientProfile('unreleased', source);
  const player = profile.site(vm.runInContext("probes.find(site=>site.kind==='player')", meter));
  assert.equal(player.prefix, prefix);
  assert.equal(profile.code('kk(actor);pt.xpCap(actor)'), 'future_uv(actor);future_pt.xpCap(actor)');
  assert.match(player.args, /future_op/);
  // Two indistinguishable party declarations cannot establish which helper owns the credit.
  assert.equal(meter.discoverClientProfile(source+'\n'+'function otherParty(n,e,t=n?._scene?.time?.now??0){let s=Number(e)||0'), null);
});

test('binding signatures match literal punctuation and reject duplicate sites', () => {
  const pattern = '.procRendAc=Math.max(#,@)';
  const site = '.procRendAc=Math.max($new,x)';
  assert.equal(meter.uniqueClientBinding(site,pattern),'$new');
  assert.equal(meter.uniqueClientBinding(site+';'+site,pattern),null);
  assert.equal(meter.uniqueClientBinding(site.replace('Math.max','MathXmax'),pattern),null);
});

test('December 29 resolves party ownership, support, bag rolls and XP independently of the URL tag',()=>{
  const party='function I2(a,e,t=a?._scene?.time?.now??0){let s=Number(e)||0';
  const player='recordDamage(e,t){let s=n0t(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),this.totalDamage+=e';
  const profile=meter.clientProfile('retagged',party+player);
  assert.equal(profile,meter.clientProfile('sha256:c39eb365e1e86ba3e935b84b4c7941a2d24c51551633271d7770ff23ef7855f0'));
  const site=kind=>profile.site(vm.runInContext('[...probes,...supportSites,...insightSites(""),...weaponObservationSites,killXpProbe]',meter).find(p=>p.kind===kind));
  assert.match(site('party').args,/^a\.name/);
  assert.match(site('wind-credit').args,/^a\._scene/);
  assert.equal(site('bag-roll').anchor,'t<e.readyAt||!ng(this,o.chance)');
  assert.match(site('hunt-xp').prefix,/^y=gt\.grantXP/);
  assert.equal(profile.code('w','hunt-xp'),'y');
  assert.match(site('poet-awe').action,/modifier\(k,h,.*b,w\)/);
  assert.match(site('physical-credit').args,/consume\(_,p.damage\)/);
  assert.equal(profile.code('n._scene'),'a._scene');
  assert.equal(profile.code('a.length,n,t.key','forced'),'n.length,a,t.key');
  assert.equal(profile.code('n,e,l','spell-credit'),'a,e,l');
  assert.equal(profile.code('/^[a-z]+$/','room-ready'),'/^[a-z]+$/');
  assert.equal(profile.extra.length,3);
});

test('December 30 captures only retained Scavenge rolls, including amber and food',()=>{
  const profile=meter.clientProfile('sha256:0fd8db4680ffced2b25502daf1ab8a1033526d0e60f6105cf93382bba9773b12');
  assert.equal(profile.code('w,b,_','hunt-xp'),'k,g,b');
  assert.equal(profile.code('f,h','physical-credit'),'b,_');
  const source='function KXt(a,e,t){let s=qea(t);if(!s)return null;let n=`Scavenged: ${s}!`;a.addChatMessage?.(n,IN,Rt.FIND);}'+
    'this._guarded("scavenge find",()=>KXt(this,e,F.filter(ae=>D.includes(ae))));this.noteKeyGrants(ee),I&&this.addChatMessage';
  const probe=meter.insightSites(source).find(p=>p.kind==='amber-drops');
  assert.equal(probe.anchor,'this.noteKeyGrants(ee),I&&this.addChatMessage');
  const item={identifier:'sa_san_surge',name:'Sa san Surge'};
  const F=[{item,amount:2},{item,amount:5},{item:{identifier:'amber'},amount:3},{item:{identifier:'egg',master_type:'food'},amount:1}];
  const D=[{item,amount:7},F[0],F[2],F[3]],events=[];
  vm.runInNewContext('(function(){'+probe.action+'}).call(scene)',{scene:{_mapId:'room'},D,F,
    tracker:{huntDrops:meter.reportHuntDrops,emit:(...args)=>events.push(args)}});
  const notice=meter.insightSites(source).find(p=>p.kind==='scavenged-drops');
  assert.equal(notice.anchor,'a.addChatMessage?.(n,IN,Rt.FIND)');
  vm.runInNewContext(notice.action,{a:{_mapId:'room'},t:[...F.filter(x=>D.includes(x)),{item:{identifier:'single'}}],
    tracker:{huntDrops:meter.reportHuntDrops,emit:(...args)=>events.push(args)}});
  assert.equal(events.length,3);
  assert.deepEqual(events[2].slice(0,2),['item-drops','room|']);
  assert.deepEqual(events[0],['amber-drops','room|',3,'amber']);
  const drops=[...JSON.parse(events[1][2]),...JSON.parse(events[2][2])];
  assert.deepEqual(drops.filter(d=>d.group==='scavenged').map(d=>d.amount),[2,3,1,1]);
  assert.deepEqual(drops.filter(d=>d.group==='items').map(d=>d.amount),[7,2]);
});

test('renamed modern bundles resolve weapon rolls, staff effects and party ownership together',()=>{
  const excerpts=readFileSync(path.join(__dirname,'fixtures','client-binding-excerpts.txt'),'utf8');
  const source=excerpts.replace('function uv(n,e,t=n?', 'function newParty(a,e,t=a?')+[
    'recordDamage(e,t){this.totalDamage+=e',
    '"cursed_staff","corrupted_staff"]),weak=6,strong=8,duration=18e3',
    '.HASTE,table[i]??1.1,haste,p,{label:"Inspire"',
    ',p=rank(power,e(h,"valor_poet"));h.activeEffects',
    'function sunder(a,e,t,s){apply(a,e,t,s),a.curseMarkUntil=',
    '.length?pick(a,s):fallback(a,e,t)}function curse(a,e,t,s){sunder(a,e,t,s)}function next',
    'return e.venomUntil=t+poison,e.venomTickPct=',
    '_lastProcAt=e,fire(null,ally(this),s.key),!0',
    't<e.readyAt||!chance(this,o.chance)',
    'let m=rank(chant,e(h,"battle_chant_poet"));h.activeEffects?.set?.(effect,',
    'e(h,"rhyme_of_walsuk_poet");grant(h,types.RHYME,rank(rhyme,b)'
  ].join(';');
  const profile=meter.discoverClientProfile(source);
  assert.ok(profile);
  assert.equal(profile.code('kk(n,a)'), 'newParty(a,n)');
  assert.equal(profile.code('BNe,KNe,Bz,h4,y0e,T_'),'weak,strong,duration,sunder,curse,poison');
  assert.equal(profile.site({kind:'natural'}).anchor,'_lastProcAt=e,fire(null,ally(this),s.key),!0');
  assert.equal(profile.extra[1].anchor,'h.activeEffects?.set?.(effect,');
  assert.equal(meter.discoverClientProfile(source+';t<e.readyAt||!other(this,o.chance)'),null);
});

test('January 1 maps the current game tag and unversioned combat source to the same profile',()=>{
  const profile=meter.clientProfile('da250be06530');
  const party='function rk(s,e,t=s?._scene?.time?.now??0){let a=Number(e)||0';
  const player='recordDamage(e,t){let a=obt(this,e,this.scene?.time?.now??0);a>0&&this.applyHeal(a),this.totalDamage+=e';
  assert.equal(meter.clientProfile(null,party+player),profile);
  assert.equal(profile.code('Bm(n)'), 'd7(s)');
  assert.equal(profile.code('s.run({player:this._procActor'),'a.run({player:this._procActor');
  assert.equal(profile.code('/\\s*\\d+$/','room-ready'),'/\\s*\\d+$/');
  const site=kind=>profile.site(vm.runInContext('[...probes,...supportSites,...weaponObservationSites]',meter).find(x=>x.kind===kind));
  assert.equal(site('party').prefix+site('party').anchor,party);
  assert.equal(site('incoming').anchor,'if(!ZT||Bme)return');
  assert.equal(site('scourge').anchor,'z1e(S,_,OM[y]??6e4,w)');
  assert.equal(site('physical-estimate').prefix,'I=k*m*w*g*c*S*A*T,R=');
  assert.match(site('player-weapon-roll').anchor,/primary:i,landed:a/);
});

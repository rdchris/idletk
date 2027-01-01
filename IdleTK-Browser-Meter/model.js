// Target ownership is scoped to one continuous venom application. Multiple
// contributors share the native percentage and cap until that mark expires.
function createHitReader(){
  const marks=new WeakMap(),ticks=new WeakMap(),bonuses=new WeakMap();
  function mark(mob,actor,skill,active){
    const old=marks.get(mob);
    marks.set(mob,!active||old?.actor===actor&&old.skill===skill?{actor,skill}:null);
  }
  function tick(mob,amount){
    const player=mob.playerVenomSource,source=marks.get(mob);
    if(!player)return;
    ticks.delete(player);
    if(source?.actor?.name){
      const a=source.actor;
      ticks.set(player,{amount,value:JSON.stringify([a.name,a._isRecruit?a.classId:'Player',source.skill])});
    }
  }
  function take(map,actor,amount){
    const entry=map.get(actor);map.delete(actor);
    return entry?.amount===amount?entry.value:'';
  }
  function bonus(actor,now,combined,amount,relation){
    const factors=[];
    function add(label,mult){if(label&&mult>1)factors.push([label,mult])}
    if(now<actor._berserkUntil)add('Berserk',actor._berserkMult);
    if(now<actor._ascentUntil)add('Ju Jak Ascent',actor._ascentMult);
    add(now<actor._stealthUntil&&actor._stealthIsVanish?'Vanish':'Invisible',actor._stealthMultAt(now));
    const kit=(actor._kit||[]).filter(k=>!actor._kitDisabled?.has(k.id));
    const rage=kit.find(k=>k.kind==='rageClimb');
    add('Rage',rage?.stageMult?.[actor._rageStage]);
    const position=relation==='side'?'flank':relation==='back'?'backstab':'';
    const passive=kit.find(k=>k.kind==='passive'&&k.passive===position);
    if(passive)add(passive.label,passive.mult);
    const product=factors.reduce((v,[,mult])=>v*mult,1);
    const value=Math.abs(product-combined)<=1e-9*combined?factors.map(([label])=>label).join(' + '):'';
    bonuses.set(actor,{amount,value});
  }
  return {mark,tick,bonus,takeBonus:(a,n)=>take(bonuses,a,n),takeTick:(a,n)=>take(ticks,a,n)};
}
function attributionSites(source,profile){
  const sites=[];
  function site(kind,prefix,anchor,action){
    if(source.indexOf(prefix+anchor)<0||source.indexOf(prefix+anchor)!==source.lastIndexOf(prefix+anchor))return;
    sites.push({kind,resolved:true,prefix,anchor,action});
  }
  const relation=(profile?.code('dt')||'dt')+'.attackRelation(e,this)';
  if(profile?.code('kk')==='rk'){
    site('swing-bonus','let i=Math.max(1,Math.floor(n*(r-1)));e.currentHp-=i,','this._creditDamage(i,t)',
      'tracker.hits.bonus(this,t,r,i,'+relation+')');
    site('frostbite-mark','f.playerVenomMultiplier=1,','f.playerVenomSource=n.player',
      "tracker.hits.mark(f,this,'Frostbite',h)");
    site('venom-blade-mark','e.playerVenomMultiplier=1,','e.playerVenomSource=this._scene.player',
      "tracker.hits.mark(e,this,'Venom Blade',r)");
    site('player-venom-mark','i.playerVenomMultiplier=1,','i.playerVenomSource=s',
      "tracker.hits.mark(i,s,'blind_mage',u)");
  }else if(profile?.code('kk')==='I2'){
    site('swing-bonus','let i=Math.max(1,Math.floor(n*(r-1)));e.currentHp-=i,','this._creditDamage(i,t)',
      'tracker.hits.bonus(this,t,r,i,'+relation+')');
    site('frostbite-mark','c.playerVenomMultiplier=1,','c.playerVenomSource=n.player',
      "tracker.hits.mark(c,this,'Frostbite',f)");
    site('venom-blade-mark','e.playerVenomMultiplier=1,','e.playerVenomSource=this._scene.player',
      "tracker.hits.mark(e,this,'Venom Blade',n)");
    site('player-venom-mark','i.playerVenomMultiplier=1,','i.playerVenomSource=a',
      "tracker.hits.mark(i,a,'blind_mage',h)");
  }else{
    site('swing-bonus','let r=Math.max(1,Math.floor(a*(i-1)));e.currentHp-=r,','this._creditDamage(r,t)',
      'tracker.hits.bonus(this,t,i,r,'+relation+')');
    site('frostbite-mark','c.playerVenomMultiplier=1,','c.playerVenomSource=a.player',
      "tracker.hits.mark(c,this,'Frostbite',h)");
    site('venom-blade-mark','e.playerVenomMultiplier=1,','e.playerVenomSource=this._scene.player',
      "tracker.hits.mark(e,this,'Venom Blade',a)");
    site('player-venom-mark','r.playerVenomMultiplier=1,','r.playerVenomSource=n',
      "tracker.hits.mark(r,n,'blind_mage',f)");
  }
  site('shared-venom-tick','this.currentHp-=t,','this.playerVenomSource?.recordDamage?.(t,\"dot:venom\")',
    'tracker.hits.tick(this,t)');
  const writers=(source.match(/\.playerVenomSource\s*=(?!=)/g)||[]).length;
  if(writers!==3||sites.filter(s=>s.kind.endsWith('-mark')).length!==3)
    return sites.filter(s=>s.kind==='swing-bonus');
  return sites;
}
/* Source anchors apply only to the checked IdleTK client build. */
const GAME_ORIGIN='https://play.idletk.com';
const probes=[
  {kind:'party',prefix:'function kk(n,e,t=n?._scene?.time?.now??0){',anchor:'let s=Number(e)||0',when:'n?._isRecruit && e>0',args:"n.name||'Recruit',e,n._weaponProc?.key||n._weaponPassive?.key||'',n.classId||'',(n._kit||[]).filter(k=>!n._kitDisabled?.has(k.id)).map(k=>k.label).join(' / ')"},
  {kind:'player',prefix:'recordDamage(e,t){',anchor:'this.totalDamage+=e',when:"e>0 && t!=='ally:recruit'",args:"this.name||'Player',e,t??y_??'Unattributed'"},
  {kind:'kit',prefix:'_applyKitHit(e,t,s,a){let o=Math.max(1,dt.applyDefenseModifiers(this._kitHit(t,a,e),e,a));return e.currentHp-=o,e.aggroFromHit?.(),',anchor:'this._creditDamage(o,a)',when:'this._isRecruit && o>0',args:"this.name||'Recruit',o,e.type?.label||'',s"},
  {kind:'incoming',prefix:'taken(n,e="other"){',anchor:'if(!Dw)return',when:'n>0',args:"'Player',n,e"}
];
// All probe payloads consist exclusively of scalar values.
const buffFields=['_ascentUntil','_berserkUntil','_stealthUntil','_venomUntil','_immuneUntil'];
function windowsFor(actor,clock){return '['+buffFields.map(k=>'Math.max(0,('+actor+'.'+k+'||0)-('+clock+'))').join(',')+"].join(',')"}
const sceneFor='n._scene', clockFor='n._scene?.time?.now??0';
const roomFor=a=>"String("+a+"?._mapId||'')+'|'+String("+a+"?._sentryRoomTick?("+a+"._sentryReturnMapId||'Sentry'):'')";
const lineupFor=a=>"("+a+"?._troopAllies||[]).filter(x=>x._isRecruit).map(x=>x.name).sort().join(' / ')";
const weaponFor="(typeof ou==='function'?ou(n.name):null)?.gearIds?.weapon||n._scene?.player?.clanMembers?.find(x=>x.name===n.name)?.equipment?.weapon||(typeof ou==='function'?ou(n.name):null)?.legendaryId||''";
probes[0].args+=','+[weaponFor,roomFor(sceneFor),lineupFor(sceneFor),windowsFor('n',clockFor)].join(',');
probes[1].args+=','+[roomFor('this.scene'),lineupFor('this.scene'),"this.equipment?.[0]?.identifier||''"].join(',');
for(const [probe,scene,player] of [[probes[0],'n._scene','n._scene?.player'],[probes[1],'this.scene','this']]){
  probe.args+=','+[player+'?.name',player+'?.mana',player+'?.maxMana',scene+'?._sentryRoomTick?'+scene+'._sentryDeadlineWall||0:0'].join(',');
}
probes[0].args+=",n._weaponPassive?.key||''";
probes[1].args+=",this._weaponPassive?.cleave&&typeof YDe!=='undefined'&&this._weaponPassive.cleave===YDe.war_axe.cleave";
const killXpProbe={kind:'hunt-xp',prefix:'w=pt.grantXP(this.player,_,{live:!0,source:"kills"});this.player.',anchor:'recordXp(b)',when:'Number.isFinite(b)&&b>0',args:['b','this.player.name','this.player.mana','this.player.maxMana',roomFor('this'),lineupFor('this'),'this._sentryRoomTick?this._sentryDeadlineWall||0:0'].join(',')};
probes[0].args+=",tracker.hits.takeBonus(n,e),(n._scene?._troopAllies||[]).filter(x=>x._isRecruit).indexOf(n)+1";
probes[1].args+=",t==='dot:venom'?tracker.hits.takeTick(this,e):'',tracker.debuffs.damageSlot(this,t??y_??''),tracker.debuffs.rollIndex(this)";
probes[0].args+=",tracker.debuffs.luckyBreak(n._scene)";
probes[1].args+=",tracker.debuffs.luckyBreak(this.scene)";
const advancedProbes=[
  {kind:'cast',prefix:'this._fireKitMove(a,t,e)?(this._kitNextAt.',anchor:'set(a.id,e+a.everyMs',when:"this._isRecruit&&a.kind!=='ambush'&&(a.kind!=='rageClimb'||this._rageLastSwingAt===e)",args:"this.name,a.label,"+windowsFor('this','e')},
  {kind:'ambush',prefix:'s>=u&&(this.',anchor:'_applyKitHit(t,e.coeff*e.mult',when:'this._isRecruit',args:"this.name,e.label,''"},
  {kind:'natural',prefix:'this._weaponProcReadyAt=e+(s.icdMs??0),this.',anchor:'_lastProcAt=e,!0',when:'this._isRecruit',args:"this.name,s.key"},
  {kind:'forced',prefix:'function cV(n,e,t,s){let a=Pm(e,n,Ude);if(a.',anchor:'length===0)return!1;',when:'(n._isRecruit||n===e.player)&&a.length>0',args:"n.name,t.key"}
];
// Staff effects report success after direct damage, including when the hit kills the target before a rend.
const staffEffects=[['cursed_staff','Your Cursed staff curses'],['corrupted_staff','Your Corrupted staff corrupts']];
const weaponObservationSites=[
  ...staffEffects.map(([key,message])=>({kind:'staff-fired-'+key,prefix:'',anchor:'os(e,this.sfxId,`'+message+' ${a.label}!`)',
    when:'n?._isRecruit||n===e.player',args:'n.name,'+JSON.stringify(key)})),
  {kind:'player-weapon-roll',prefix:'let r=(a?.alive?a:s[0])??null;',anchor:'o.run({player:this,scene:this.scene,now:t,primary:r,landed:s,state:e})',
    action:'if(o.icdMs>0||e.readyAt!==t)(tracker.weaponAttempts??=new WeakSet()).add(e)'},
  {kind:'player-weapon-fired',prefix:'e.readyAt=t+o.icdMs)}finally{',anchor:'wn.exit(i)',
    when:'tracker.weaponAttempts?.delete(e)&&e.readyAt===t+o.icdMs',args:'this.name,o.key'},
  {kind:'curse-blade-fired',prefix:'return ',anchor:'t?.addCombatMessage?.(`You cast ${a.label}.`,"swing"),!0',
    when:'n===t?.player',args:"n.name,ts(n.equipment?.[0]?.identifier||n.itemDefinitionForInstance?.(n.equipment?.[0])?.identifier||'')"}
];
const moves={
  ringStrike:'Whirlwind',ambush:'Ambush',plusStrike:'Volcanic Blast',boltStrike:'Hellfire',
  pushSlam:'Push',lethalStrike:'Lethal Strike',desperateAttack:'Desperate Attack',
  drainRoom:'Drain Room',iceLance:'Hailstorm',lullaby:'Requiem',nearStrike:'Son-Kal'
};
// Read the pre-grant breakdown used by the game to print the charm bonus. Local
// variable names differ across builds. Preserve total XP if the split is unavailable.
function charmBonusArgument(source,start,anchor){
  const before=source.slice(Math.max(0,start-400),start);
  const match=/([\w$]+)=[\w$]+\.liveGrantBreakdown\(this\.player,[\w$]+\),([\w$]+)=\1\.total,[^;]*$/.exec(before);
  return match&&anchor==='recordXp('+match[2]+')'?match[1]+'.bonus':'null';
}
// Each site identifies a synchronous credit call and the target of its adjacent HP debit.
function healthCreditSites(source,profile,location,spellCredit){
  const credits=[];
  function add(index,call,target,amount,after){
    const site=credits.length,loc=location(index);
    credits.push({kind:'target-hp',location:loc,anchor:call,
      action:'tracker.health={site:'+site+',mob:'+target+',damage:'+amount+',effective:Math.max(0,Math.min('+amount+','+
        target+'.currentHp'+(after?'+'+amount:'')+'))}'});
  }
  const debit=/([\w$]+)\.currentHp-=([\w$]+),(?:\1\.aggroFromHit\?\.\(\),)?([\w$]+(?:(?:\?\.|\.)[\w$]+)*(?:\?\.)?\([^()]*\))/g;
  const ally=profile?.code('kk')||'kk';
  for(const match of source.matchAll(debit)){
    const [,target,amount,call]=match;
    if(!(call.includes('.recordDamage')||call.includes('._creditDamage')||call.startsWith(ally+'(')||
      call.includes('.venomCredit,')||call.includes('.tragedyCredit,')))continue;
    add(match.index+match[0].length-call.length,call,target,amount,true);
  }
  // The player's swing and cleaves credit before the subtraction.
  const pre=/(this\.recordDamage\(([\w$]+(?:\.[\w$]+)?),([^,;]{1,70}?)\)),(?:[\w$]+\(this,([\w$]+),\2,\3,[\w$]+\),)?([\w$]+)\.currentHp-=\2,/g;
  for(const match of source.matchAll(pre)){
    // A passive notification between credit and debit must name the same victim.
    if(!match[4]||match[4]===match[5])add(match.index,match[1],match[5],match[2],false);
  }
  // The helper has already debited the target. Reuse the uniquely resolved
  // attribution call so profile-specific source argument names stay in sync.
  if(spellCredit){
    const local=name=>profile?.code(name,'spell-credit')??name;
    add(spellCredit.index,spellCredit.anchor,local('e'),local('l'),true);
  }
  return credits;
}
function verifiedHitHealth(sites,index,value,frames,scriptId){
  const site=sites?.[index];
  if(!site||!Number.isFinite(value))return null;
  const {lineNumber,columnNumber}=site.location;
  return frames.some(f=>f.scriptId===scriptId&&f.lineNumber===lineNumber&&
    f.columnNumber>=columnNumber&&f.columnNumber<columnNumber+site.anchor.length)?value:null;
}
function layout(source,advanced=false,extra=[],profile) {
  const code=profile?.code??(text=>text);
  const lines=[0]; for(let i=0;i<source.length;i++) if(source.charCodeAt(i)===10)lines.push(i+1);
  function location(i){let lo=0,hi=lines.length;while(lo+1<hi){const mid=(lo+hi)>>1;if(lines[mid]<=i)lo=mid;else hi=mid}return {lineNumber:lo,columnNumber:i-lines[lo]}}
  const sites=(advanced?[...probes,...advancedProbes,...extra,...(profile?.extra||[])]:probes).map(base=>{
    const p=profile?.site&&!base.resolved?profile.site(base):base;
    const text=p.prefix+p.anchor, idx=source.indexOf(text);
    if(idx<0 || source.indexOf(text,idx+1)>=0)throw Error('Unsupported client source at '+p.kind);
    const args=p.kind==='hunt-xp'?p.args+','+charmBonusArgument(source,idx,p.anchor)+
      ',this.player.level,this.player.ascensionCount,'+code('w','hunt-xp')+',this.player.level>=99&&this.player.xp>='+code('pt.xpCap(this.player)'):p.args;
    return {...p,args,index:idx+p.prefix.length,location:location(idx+p.prefix.length)};
  });
  const spellCredit=sites.find(site=>site.kind==='spell-credit');
  const healthSites=advanced?healthCreditSites(source,profile,location,spellCredit):[];
  sites.push(...healthSites);
  const start=source.indexOf(code('_fireKitMove(e,t,s){')),end=source.indexOf('default:return!0}}_swingAt',start);
  if(start<0||end<start)throw Error('Could not identify recruit skill dispatch.');
  const ranges=[...source.slice(start,end).matchAll(/case"([^"]+)":/g)].map(m=>({kind:m[1],start:start+m.index}));
  function kindAt(frames,scriptId){
    for(const f of frames){if(f.scriptId!==scriptId)continue;
      const idx=lines[f.lineNumber]+f.columnNumber;
      if(idx>=start && idx<end){const which=ranges.findLast(r=>r.start<=idx);if(which)return which.kind;}
    }
    return '';
  }
  const run=source.indexOf(code('s.run({player:this._procActor')),runEnd=source.indexOf('})!==!1',run);
  const playerCall=code('o.run({player:this,scene:this.scene,now:t,primary:r,landed:s,state:e})','player-weapon-roll');
  const playerRun=source.indexOf(playerCall);
  const playerEnd=playerRun+playerCall.length-1;
  const staffHits=staffEffects.map(([key])=>{
    const def=source.indexOf(key+':{label:"'),method=source.indexOf('run({',def);
    const call=source.indexOf(code('Ft(n,s,ro(n,s,this.dmgMult,this.floorPct,t),e,{color:13395711,honorAC:!1})'),method);
    return {key,call:def>=0&&method>def&&call>=method&&call-method<150?call:-1};
  });
  const spellHelper=code('Ft'),forcedHelper=code('cV'),allyHelper=code('kk');
  function staffHit(frames,id){
    const helper=frames.findIndex(f=>f.scriptId===id&&f.functionName.split('.').pop()===spellHelper);
    const parent=helper>=0?frames[helper+1]:null;
    if(!parent||parent.scriptId!==id)return '';
    const pos=lines[parent.lineNumber]+parent.columnNumber;
    return staffHits.find(s=>s.call>=0&&pos>=s.call&&pos<s.call+3)?.key||'';
  }
  const axeCalls=['c(p,Math.max(1,Math.floor(r*_)),!1)','zm(n,t,o,d,Math.max(1,Math.floor(l*u)),"neutral",r)'].map(call=>source.indexOf(code(call,'axe-sweep'))).filter(pos=>pos>=0);
  function axeZap(frames,id){
    return frames.some(f=>f.scriptId===id&&axeCalls.includes(lines[f.lineNumber]+f.columnNumber));
  }
  function origin(frames,id){
    if(frames.some(f=>f.scriptId===id&&f.functionName.split('.').pop()===forcedHelper))return 'forced';
    if(frames.some(f=>f.scriptId===id&&lines[f.lineNumber]+f.columnNumber>=run&&lines[f.lineNumber]+f.columnNumber<=runEnd+2&&run>=0))return 'natural';
    if(playerRun>=0&&frames.some(f=>f.scriptId===id&&lines[f.lineNumber]+f.columnNumber>=playerRun&&lines[f.lineNumber]+f.columnNumber<=playerEnd))return 'natural';
    return '';
  }
  // For a pre-defended weapon hit require a direct helper call on the same actor and monster.
  const scalingHelpers=['ro','yh','E1','RDe'].map(name=>code(name));
  function directProcCall(frames,id){
    const position=frames.findIndex(f=>f.scriptId===id&&f.functionName.split('.').pop()===spellHelper);
    const caller=position>=0?frames[position+1]:null;
    if(!caller||caller.scriptId!==id)return false;
    const index=lines[caller.lineNumber]+caller.columnNumber;
    const call=/^([\w$]+)\(([\w$]+),([\w$]+),([\w$]+)\(\2,\3,/.exec(source.slice(index,index+160));
    return call?.[1]===spellHelper&&scalingHelpers.includes(call[4]);
  }
  // A scheduled hit has lost its activation frame. Identify the callback's own
  // damage call and verify the credit came through the recruit weapon proxy.
  const proxy=code('recordDamage:{value:a=>kk(e,a)}');
  const proxyStart=source.indexOf(proxy);
  const scheduled=[
    ['zibong_blade','Ft(n,a,ro(n,a,t.dmgMult,t.floorPct,e.time.now),e,{color:13395711,honorAC:!1})'],
    ['stone_axe','h(r[d]),u&&f()'],
    ['destiny_spear','Ft(n,r,ro(n,r,Ede,0,e.time.now),e,{color:13395524,honorAC:!1})'],
    ['staff_of_elements','Ft(n,t,ro(n,t,Lvt,Pvt,e.time.now),e,{color:a.color,honorAC:!1})'],
    ['chung_ryong_scale','ZS(n,e,this,r,e.time.now,6737151,6737151)'],
    ['zangzes_club','ZS(n,e,this,l,e.time.now,16764040,16764040,r*VL)'],
    ['zinte_club','Ft(n,u,ro(n,u,d,this.floorPct,e.time.now),e,{color:10083839,honorAC:!1})']
  ].flatMap(([weapon,signature])=>{
    const call=code(signature,weapon);
    const index=source.indexOf(call);
    return index>=0&&source.indexOf(call,index+1)<0?[{weapon,start:index,end:index+call.length}]:[];
  });
  function delayedWeapon(frames,id){
    if(proxyStart<0)return '';
    let viaProxy=false;
    for(const frame of frames){
      if(frame.scriptId!==id)continue;
      const index=lines[frame.lineNumber]+frame.columnNumber;
      if(index>=proxyStart&&index<proxyStart+proxy.length)viaProxy=true;
      else if(viaProxy){
        const hit=scheduled.find(s=>index>=s.start&&index<s.end);
        if(hit)return hit.weapon;
      }
    }
    return '';
  }
  function uniqueCall(call,prefix=''){
    const text=prefix+call,i=source.indexOf(text);
    return i<0||source.lastIndexOf(text)!==i?null:[i+prefix.length,i+text.length];
  }
  // Companion drum repeats use the regular ally credit helper with no source label.
  const drum=uniqueCall(allyHelper+'(s,a,n)','t.currentHp-=a,')||uniqueCall(allyHelper+'(a,s,n)','t.currentHp-=s,');
  const drumHit=(frames,id)=>frames.some(f=>inCall(f,id,drum));
  const basic=uniqueCall(allyHelper+'(this,i,t)','e.currentHp-=i,e.aggroFromHit?.(),')||uniqueCall(allyHelper+'(this,r,t)','e.currentHp-=r,e.aggroFromHit?.(),');
  const chorus=uniqueCall(allyHelper+'(this,u,t)','h.currentHp-=u,h.aggroFromHit?.(),')||uniqueCall(allyHelper+'(this,u,t)','f.currentHp-=u,f.aggroFromHit?.(),');
  const ultimate=/tornado_poet:\{cast\([\s\S]{1,350}?\},castUltimate\([^}]+?\)\{return ([\w$]+\([^}]+\))\}/.exec(source);
  const tornado=ultimate&&uniqueCall(ultimate[1],ultimate[0].slice(0,ultimate[0].lastIndexOf(ultimate[1])));
  const hitCalls=source.match(/\b[an]\([fh],[\w$]+,Math\.max\([wy],[\w$]+\)\*k,u,\{color:7314800\}\)/g);
  const tornadoHit=hitCalls?.length===1?uniqueCall(hitCalls[0]):null;
  const wisp=scheduled.find(s=>s.weapon==='zibong_blade');
  function inCall(f,id,range){
    const index=lines[f.lineNumber]+f.columnNumber;
    return range&&f.scriptId===id&&index>=range[0]&&index<range[1];
  }
  function swing(frames,id){
    const n=frames.findIndex(f=>f.scriptId===id&&f.functionName.split('.').pop()===allyHelper);
    const caller=n>=0&&frames[n+1];if(!caller)return '';
    return inCall(caller,id,basic)?'Basic swing':inCall(caller,id,chorus)?'Inspire chorus':'';
  }
  function untaggedPlayer(frames,id){
    if(wisp&&frames.some(f=>inCall(f,id,[wisp.start,wisp.end])))return 'proc:zibong_blade';
    return frames.some(f=>inCall(f,id,tornado))&&frames.some(f=>inCall(f,id,tornadoHit))?'Ultimate Tornado':'';
  }
  return {healthSites,sites,drumHit,kindAt,origin,directProcCall,delayedWeapon,staffHit,axeZap,allyHelper,swing,untaggedPlayer};
}
function partyLabel(kind,frames,weapon,color){
  const functions=frames.map(f=>f.functionName.split('.').pop());
  if(kind==='roomStrike')return color===16733474?'Inferno':color===8965290?'Tornado':'Room strike';
  if(moves[kind])return moves[kind];
  if(functions.includes('_pourRetribution'))return 'Retribution';
  if(functions.includes('_pourLeaf'))return 'Leaf charge';
  if(functions.includes('_cleaveArc'))return 'Cleave';
  if(functions.includes('_radiateHeal'))return 'Radiance';
  if(functions.includes('_rollLegendaryProc') && weapon)return 'Weapon · '+weapon;
  if(functions.some(f=>f==='_swingAt'))return functions.includes('_creditDamage')?'Swing modifier':'Swing / on-hit';
  return 'Unattributed recruit damage';
}
function inspectEvent(kind,args,frames,state,plan,scriptId){
  const [actor,amount,rawDetail,color]=args;
  const detail=kind==='player'&&rawDetail==='Unattributed'?(plan.untaggedPlayer?.(frames,scriptId)||rawDetail):rawDetail;
  if(typeof actor!=='string'||!Number.isFinite(amount)||amount<=0)return null;
  if(kind==='summon-owner'){
    state.summon={actor,amount,skill:'Summon · '+detail,role:color,source:args[4]};
    return null;
  }
  if(kind==='kit'){state.kit={actor,amount,target:detail,color,support:args[4]};return null}
  if(kind==='party'){
    const fromKit=frames.some(f=>f.functionName.endsWith('_applyKitHit'));
    const match=fromKit && state.kit?.actor===actor && state.kit.amount===amount?state.kit:null;
    state.kit=null;
    const staff=plan.staffHit?.(frames,scriptId),weapon=staff||detail;
    let origin=staff?'natural':plan.origin?.(frames,scriptId)||'',procWeapon;
    let skill=origin&&weapon?'Weapon · '+weapon:partyLabel(plan.kindAt(frames,scriptId),frames,weapon,match?.color);
    if(skill==='Swing / on-hit')skill=plan.swing?.(frames,scriptId)||skill;
    if(skill==='Swing modifier'&&args[14])skill=args[14];
    if(skill==='Cleave'&&args[13]==='war_axe')skill='Weapon · war_axe';
    if(skill==='Unattributed recruit damage'){
      const delayed=plan.delayedWeapon?.(frames,scriptId);
      if(delayed){skill='Weapon · '+delayed;procWeapon=delayed;origin='natural'}
    }
    if(plan.drumHit?.(frames,scriptId)){skill='pas:war_drum';origin='';procWeapon=undefined}
    return {supportShares:match?.support,poet:args[9],mana:args[10],maxMana:args[11],stamp:args[12],actor,amount,origin,procWeapon,companion:args[15],item:args[5]||'',room:args[6]||'',lineup:args[7]||'',windows:args[8]||'',direct:!!match||plan.kindAt(frames,scriptId)==='desperateAttack',role:args[3]||'Recruit',kit:args[4]||'',weapon:weapon||'',skill,target:match?.target||'',side:'Outgoing'};
  }
  if(kind==='incoming')return {actor,amount,skill:String(detail||'Unattributed'),side:detail==='self'?'Self cost':'Incoming',target:'Player'};
  if(kind==='player'){
    const summon=state.summon;state.summon=null;
    if(plan.drumHit?.(frames,scriptId))return {actor:summon?.actor||(detail==='ally:spirit'?'Spirits':'Troops'),role:summon?.role||'Ally',amount,
      skill:'pas:war_drum',side:'Outgoing',target:'',room:args[3],lineup:args[4],poet:args[6],stamp:args[9]};
    const creditFrame=summon?frames.findIndex(f=>f.scriptId===scriptId&&f.functionName.split('.').pop()==='recordDamage'):-1;
    const caller=creditFrame>=0?frames[creditFrame+1]:null;
    if(summon&&summon.amount===amount&&summon.source===detail&&caller?.scriptId===scriptId&&caller.functionName===plan.allyHelper){
      return {actor:summon.actor,role:summon.role,amount,skill:summon.skill,side:'Outgoing',target:'',
        room:args[3],lineup:args[4],poet:args[6],mana:args[7],maxMana:args[8],stamp:args[9]};
    }
    if(detail==='dot:venom'&&args[11]&&frames.some(f=>f.scriptId===scriptId&&f.functionName.split('.').pop()==='_playerVenomTick')){
      const [owner,role,skill]=JSON.parse(args[11]);
      return {actor:owner,role,skill,amount,side:'Outgoing',target:'',room:args[3],lineup:args[4],poet:args[6],mana:args[7],maxMana:args[8],stamp:args[9]};
    }
    const shared=detail==='dot:venom'||String(detail).startsWith('ally:');
    const staff=!shared&&plan.staffHit?.(frames,scriptId);
    const axe=!shared&&args[10]&&(detail==='pas:cleave'||plan.axeZap?.(frames,scriptId));
    const weapon=staff||(axe?'war_axe':String(detail).startsWith('proc:')?detail.slice(5):'');
    const origin=staff||rawDetail==='Unattributed'&&weapon==='zibong_blade'?'natural':weapon?plan.origin?.(frames,scriptId)||'':'';
    return {poet:args[6],mana:args[7],maxMana:args[8],stamp:args[9],item:shared?'':args[5]||'',room:args[3]||'',lineup:args[4]||'',actor:detail==='dot:venom'?'Shared venom':detail==='ally:spirit'?'Spirits':detail==='ally:troop'?'Troops':actor,amount,role:detail==='dot:venom'?'Unassigned':shared?'Ally':'Player',skill:detail==='dot:venom'?'Venom tick · shared source':weapon?'proc:'+weapon:String(detail),...(weapon?{origin,procWeapon:weapon,effectSlot:args[12],
      // Failed rolls can leave a stale index outside the synchronous frame.
      procIndex:frames.some(f=>f.scriptId===scriptId&&f.functionName.split('.').pop()==='_rollProcSlot')?args[13]:undefined}:{}),target:'',side:'Outgoing'};
  }
  return null;
}

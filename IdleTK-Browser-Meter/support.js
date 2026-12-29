// Installed in the selected game tab. All tracking is weakly keyed by the actual monster.
function buildSupportTracker(onCast,debuffs){
  const lastCast=new WeakMap();
  function cast(actor,label,now){
    if(!actor?.name)return '';
    let spells=lastCast.get(actor);
    if(!spells)lastCast.set(actor,spells=new Map());
    let cast=spells.get(label);
    if(cast?.now!==now){
      const key='skill:'+JSON.stringify([label,Date.now(),now]);
      spells.set(label,cast={key,now});onCast?.(actor.name,key);
    }
    return cast.key;
  }
  const grants=new WeakMap(),pending=new WeakMap();
  const sleeps=new WeakMap(),priorSleep=new WeakMap(),charges=new WeakMap(),enlightened=new WeakMap();
  const channels={
    procRend:['procRendAc','procRendUntil',8],mageCurse:['mageCurseAc','mageCurseUntil',Infinity],
    bladeCurse:['bladeCurseAc','bladeCurseUntil',Infinity],sundered:['sunderedAc','sunderedUntil',Infinity]
  };
  const modifiers=new WeakMap();
  function modifier(target,actor,item,field,until,now,amount){
    if(!(amount>1))return;
    const active=modifiers.get(target)||{};
    active[field]={actor:actor.name,item,until,amount};modifiers.set(target,active);
  }
  let proc=null;
  function grant(target,actor,item,now,ms,strength,channel='procRend'){
    if(!target||!actor?.name||!item||!(strength>0))return;
    const record=grants.get(target)||{},[field,until]=channels[channel];
    if(!(target[until]>now))debuffs?.clear(target,until);
    const slot=item.startsWith('skill:')?'':debuffs?.slotFor?.(actor,item);
    debuffs?.mark(target,until,item,now+ms,slot);
    if(item==='bluestones_cutlass')debuffs?.mark(target,'venomUntil',item,now+ms);
    const list=(record[channel]||[]).filter(g=>g.end>now&&target[until]>now);
    if(!list.length&&target[until]>now)list.push({strength:target[field],end:target[until]});
    const existing=list.find(g=>g.actor===actor.name&&g.strength===strength&&g.slot===slot&&
      (g.item===item||(item.startsWith('skill:')&&g.item?.startsWith('skill:')&&JSON.parse(item.slice(6))[0]===JSON.parse(g.item.slice(6))[0])));
    if(existing)existing.item=item;
    if(existing)existing.end=Math.max(existing.end,now+ms);
    else list.push({actor:actor.name,item,slot,strength,end:now+ms});
    record[channel]=list;grants.set(target,record);
  }
  function sleep(target,actor,item,level,old){
    if(!actor?.name)return;
    debuffs?.mark(target,'_sleepUntil',item,target._sleepUntil,item==='musical_charm'?debuffs?.slotFor?.(actor,item):undefined);
    old=Number(old??priorSleep.get(target))||1;
    priorSleep.delete(target);
    let layers=sleeps.get(target)||[];
    if(old<=1)layers=[];
    if(old<level)layers.push({actor:actor.name,item,slot:item==='musical_charm'?debuffs?.slotFor?.(actor,item):undefined,from:Math.max(1,old),to:level});
    sleeps.set(target,layers);
  }
  function prepare(target,now,calculate,amp){
    pending.delete(target);
    const record=grants.get(target),sleepLayers=sleeps.get(target);
    if(!record&&!sleepLayers&&!amp&&!modifiers.has(target))return;
    const steps=[],values={};
    for(const [field,effect] of Object.entries(modifiers.get(target)||{})){
      if(target[effect.until]>now&&target[field]===effect.amount){
        values[field]=1;steps.push({...effect,field,delta:effect.amount-1});
      }
    }
    for(const [key,list] of Object.entries(record||{})){
      const [field,until,cap]=channels[key];
      if(!(target[until]>now))continue;
      const active=list.filter(g=>g.end>now);
      const strength=Math.min(cap,target[field]||0);
      let point=1;
      while(point<=strength){
        const owner=active.find(g=>g.strength>=point);
        const end=Math.min(strength,owner?.strength??strength);
        if(owner?.actor){
          values[field]=(values[field]??strength)-(end-point+1);
          steps.push({...owner,field,delta:end-point+1});
        }
        point=end+1;
      }
    }
    if(target._sleepUntil>now&&sleepLayers?.length&&target.sleep===sleepLayers.at(-1).to){
      values.sleep=sleepLayers[0].from;
      for(const layer of sleepLayers)steps.push({...layer,field:'sleep',delta:layer.to-layer.from});
    }
    if(!steps.length&&!amp)return;
    const shadow=Object.create(target,{wake:{value(){}}});
    function at(raw){
      for(const [k,v] of Object.entries({...values,sleep:values.sleep??target.sleep,dmgShield:target.dmgShield}))
        Object.defineProperty(shadow,k,{configurable:true,writable:true,value:v});
      return calculate(shadow,raw);
    }
    let prior=at(amp?.raw);
    const shares=[];
    for(const step of steps){
      values[step.field]+=step.delta;
      const next=at(amp?.raw);
      if(next>prior)shares.push(step.slot?[step.actor,step.item,next-prior,step.slot]:[step.actor,step.item,next-prior]);
      prior=next;
    }
    if(amp){
      for(const stage of amp.stages||[amp]){
        const full=at(stage.after);
        if(full>prior)shares.push([stage.caster,stage.item||"wisdom_of_the_ages",full-prior]);
        prior=full;
      }
    }
    if(shares.length)pending.set(target,{amount:prior,shares});
  }
  function chargeSource(scene,actor,now){
    if(actor?.name){
      charges.set(scene,{caster:actor.name,start:now,slot:debuffs?.slotFor?.(actor,'spectral_leaf')});
      debuffs?.bindLeaf?.(scene,actor,now);
    }
  }
  function chargeCredit(scene,window,amount,target){
    const source=charges.get(scene);
    const other=JSON.parse(consume(target,amount)||'[]');
    if(!source||source.start!==window.startedAt)return JSON.stringify(other);
    const remaining=amount-other.reduce((sum,s)=>sum+s[2],0);
    if(remaining>0)other.push(source.slot?[source.caster,'spectral_leaf',remaining,source.slot]:[source.caster,'spectral_leaf',remaining]);
    return JSON.stringify(other);
  }
  function activeCast(actor,label,window){
    const record=lastCast.get(actor)?.get(label);
    return record&&record.now===window?.startedAt?record.key:null;
  }
  function sourced(actor,label,target,amount){
    const key=lastCast.get(actor)?.get(label)?.key;
    const shares=JSON.parse(consume(target,amount)||'[]');
    const rest=amount-shares.reduce((sum,row)=>sum+row[2],0);
    if(key&&rest>0)shares.push([actor.name,key,rest]);
    return JSON.stringify(shares);
  }
  function chorus(actor,window,target,amount){
    const shares=JSON.parse(consume(target,amount)||'[]'),key=activeCast(actor,'Inspire',window);
    const rest=amount-shares.reduce((sum,row)=>sum+row[2],0);
    if(key&&rest>0)shares.push([actor.name,key,rest]);
    return JSON.stringify(shares);
  }
  function partyAmps(scene,now){
    const player=scene?.player,stages=[];
    for(const [effect,label] of [['poetValor','Valor'],['battleChant','Battle Chant'],['rhymeOfWalsuk','Rhyme of Walsuk'],['groupRises',"Hyun Moo's Revival"]]){
      const window=player?.activeEffects?.get(effect),record=lastCast.get(player)?.get(label);
      if(window?.expiresAt>now&&record&&(effect!=='groupRises'||window.startedAt===record.now))
        stages.push({caster:player.name,item:record.key,effect});
    }
    if(!stages.length)return;
    let next;
    for(const stage of [...stages].reverse()){
      stage.after=next;
      const effects=new Map((next||scene).player.activeEffects);effects.delete(stage.effect);
      next=Object.create(scene,{player:{value:Object.create(player,{activeEffects:{value:effects}})}});
    }
    return {raw:next,stages};
  }
  let rawAmp=null;
  function markAmp(actor,target,now,rawWithoutBuff){
    rawAmp=null;
    const owner=enlightened.get(actor.scene?.player||actor._scene?.player||actor);
    if(owner&&owner.end>now&&actor._enlightenedUntil===owner.end)
      rawAmp={actor,target,now,caster:owner.caster,raw:rawWithoutBuff()};
  }
  function prepareProc(actor,target,now,calculate){
    const amp=rawAmp;rawAmp=null;
    proc=null;
    prepare(target,now,calculate,amp?.actor===actor&&amp.target===target&&amp.now===now?amp:null);
    const hit=pending.get(target);pending.delete(target);
    if(hit)proc={actor,target,now,hit};
  }
  function finishProc(actor,target,now,scaled){
    const match=proc;proc=null;pending.delete(target);
    if(!match||match.actor!==actor||match.target!==target||match.now!==now)return;
    const raw=match.hit.amount;
    if(!(raw>0&&scaled>0))return;
    const scale=scaled/raw,amount=Math.max(1,Math.floor(scaled));
    let remaining=raw,credited=amount;
    const shares=match.hit.shares.map(([caster,item,part,slot])=>{
      remaining-=part;
      const next=Math.max(1,Math.floor(remaining*scale));
      const share=credited-next;credited=next;
      return slot?[caster,item,share,slot]:[caster,item,share];
    }).filter(s=>s[2]>0);
    pending.set(target,{amount,shares});
  }
  function consume(target,amount){
    const hit=pending.get(target);pending.delete(target);
    return hit?.amount===amount?JSON.stringify(hit.shares):'';
  }
  return {debuffs,cast,modifier,partyAmps,chorus,sourced,grant,prepare,consume,prepareProc,finishProc,sleep,rememberSleep:t=>{if(t)priorSleep.set(t,t.sleep||1)},markAmp,enlighten:(p,a,end)=>{if(p&&a?.name)enlightened.set(p,{caster:a.name,end})},clearSleep:target=>{sleeps.delete(target);debuffs?.clear(target,'_sleepUntil')},chargeSource,chargeCredit};
}
const rendSites=[
  ['cursed_staff','s','t','Bz','BNe'],['corrupted_staff','s','t','Bz','KNe'],
  ['fates_blade','s','t','Ade','Sde'],['chung_ryong_scale','i','t','Ade','Sde'],
  ['winter_scepter','o','t','QNe','qNe'],['staff_of_elements','t','s','Nvt','Ovt']
].map(([item,mob,time,duration,ac])=>({
  kind:'rend-'+item,prefix:'',anchor:mob+'.procRendUntil=Math.max('+mob+'.procRendUntil??0,'+time+'+'+duration+'),'+mob+'.procRendAc=Math.max(Number('+mob+'.procRendAc)||0,'+ac+')',
  action:'tracker.grant('+[mob,'n',JSON.stringify(item),time,duration,ac].join(',')+')'
}));
const supportSites=[...rendSites,
  {kind:'wind-credit',prefix:'n._dealtTotal=(n._dealtTotal??0)+s}',anchor:'n?._scene?.player?.recordDamage?.(s,n._isRecruit?',when:'n?._isWindMaster&&s>0',args:"n._isSpirit?'Spirits':'Troops',s,tracker.sourced(n._scene.player,'Wind Master',null,s)"},
  {kind:'spite-estimate',prefix:'Math.floor((Number(a.maxMana)||0)*o*pf(a))),r=Math.max(1,',anchor:'dt.applyDefenseModifiers(i,e,s)',action:'tracker.prepare(e,s,m=>Math.max(1,dt.applyDefenseModifiers(i,m,s)))'},
  {kind:'spite-credit',prefix:'e.currentHp-=r,',anchor:'a.recordDamage?.(r,"hyun_moo_spite_poet")',when:'r>0',args:"a.name,r,tracker.sourced(a,'Hyun Moo Spite',e,r)"},
  {kind:'heal-player',prefix:'color:6741503})??0;',anchor:'c?.(f,u,f,g)',when:'g>0',args:"f.name,tracker.cast(f,'Sea Breeze',u.time.now),g"},
  {kind:'heal-ally',prefix:'v>0&&Ho(f,"vita_healed",v),',anchor:'c?.(f,u,k,v)',when:'v>0',args:"f.name,tracker.cast(f,'Sea Breeze',u.time.now),v"},
  {kind:'heal-group',prefix:'f.currentHp+d),d);',anchor:'u>0&&(a.showFloatingText',when:'u>0',args:'this.name,tracker.cast(this,e.label,s),u'},
  {kind:'call-wild',prefix:'if(p===0)return!1;',anchor:'let m=s(u,"cotw_poet")',action:"tracker.cast(f,'Call of the Wild',u.time.now)"},

  {kind:'inspire',prefix:'let m=u.time.now;return ',anchor:'C_(f,Bo.HASTE,B1[_]??1.1,h7,m',action:"tracker.cast(f,'Inspire',m)"},
  {kind:'chorus-estimate',prefix:'let d=Math.ceil(l*h*T1(s,t,f)),u=Math.max(1,',anchor:'dt.applyDefenseModifiers(d,f,t)',action:'tracker.prepare(f,t,(mob,scene)=>Math.max(1,dt.applyDefenseModifiers(Math.ceil((scene?(this._isRecruit||this._poetGroup?X7(scene.player,D1(scene.player)):scene.player.maxMana??0)*this._manaSwingCoeff*kr(scene.player)*i:l)*h*T1(scene||s,t,mob)),mob,t)),tracker.partyAmps(s,t))'},
  {kind:'chorus-credit',prefix:'f.currentHp-=u,f.aggroFromHit?.(),',anchor:'kk(this,u,t),s.showFloatingText',when:'this._isRecruit',args:'this.name,u,tracker.chorus(s.player,A1(s,Bo.HASTE.key,t),f,u)'},
  {kind:'revival',prefix:'filter(i=>i?._alive&&i._isRecruit);',anchor:'C_(n,Bo.EMPOWER,p7[a]??1.1,m8,s',action:`tracker.cast(n,"Hyun Moo's Revival",s)`},
  {kind:'valor',prefix:'let p=u.time.now,m=Dn(g2,e(f,"valor_poet"));',anchor:'f.activeEffects?.set?.(r7,',action:"tracker.cast(f,'Valor',p)"},
  {kind:'poet-sea-breeze',prefix:'let w=u.time.now;return ',anchor:'C_(f,Bo.SANCTUARY,j0[_]??.85,H1,w',action:"tracker.cast(f,'Sea Breeze',w)"},
  {kind:'ally-sea-breeze',prefix:'if(e.sanctuary&&i?.alive&&!h){',anchor:'C_(i,Bo.SANCTUARY,l,H1,s',action:"tracker.cast(this,e.label,s)"},
  {kind:'poet-spite',prefix:'return t(f,p,u)?(',anchor:'f.activeEffects?.set?.(j4,{expiresAt:_+l7',action:"tracker.cast(f,'Hyun Moo Spite',_)"},
  {kind:'wind-master',prefix:'expiresAt:g})?(',anchor:'f.activeEffects?.set?.(k2,{expiresAt:g',action:"tracker.cast(f,'Wind Master',_)"},

  {kind:'poet-retribution',prefix:'let y=Math.floor(g*Um);',anchor:'f.mana=g-y',action:"tracker.cast(f,'Retribution',m)"},
  {kind:'scourge',prefix:'for(let v of k)',anchor:'h4(v,_,T2[y]??6e4,w)',action:"tracker.grant(v,f,tracker.cast(f,'Scourge',_),_,T2[y]??6e4,w,'sundered')"},
  {kind:'poet-requiem',prefix:'for(let g of _){',anchor:'let y=g.stun?.(b,l0e',action:"tracker.rememberSleep(g);tracker.cast(f,'Requiem',b)"},
  {kind:'poet-requiem-effect',prefix:'g.fatigueUntil=b+(MV[p]??4e3),',anchor:'g.fatigueMult=EV[p]??1.04',action:"const key=tracker.cast(f,'Requiem',b);if(!g.type?.isDummy&&g.sleep===bV)tracker.sleep(g,f,key,bV);tracker.modifier(g,f,key,'fatigueMult','fatigueUntil',b,EV[p]??1.04)"},
  {kind:'ally-requiem-start',prefix:'case"lullaby":{if(!t?.alive||!o(e.rangeTiles))return!1;',anchor:'let i=t.stun?.(s,e.sleepMs',action:'tracker.rememberSleep(t)'},
  {kind:'ally-requiem',prefix:'&&(t.sleep=e.wakeMult),',anchor:'this.faceToward(t.gridCol,t.gridRow)',action:"const key=tracker.cast(this,e.label,s);if(!t.type?.isDummy&&t.sleep===e.wakeMult)tracker.sleep(t,this,key,e.wakeMult)"},
  {kind:'poet-awe',prefix:'k.type?.isBoss||(',anchor:'k._aweAmp=y,k._aweAmpUntil=b+g',action:"tracker.modifier(k,f,tracker.cast(f,'Awe',b),'_aweAmp','_aweAmpUntil',b,y)"},
  {kind:'ally-awe',prefix:'let c=Number(l._aweAmpUntil)>s;',anchor:'l._aweAmp=c?Math.max(Number(l._aweAmp)||1,e.amp):e.amp',action:"const key=tracker.cast(this,e.label,s);if(!c||e.amp>=(Number(l._aweAmp)||1))tracker.modifier(l,this,key,'_aweAmp','_aweAmpUntil',s,e.amp)"},
  {kind:'vex-room',prefix:'for(let d of c)',anchor:'y0e(d,a,f,H_[s])',action:"tracker.grant(d,n,tracker.cast(n,'Vex',a),a,f,H_[s],'sundered')"},
  {kind:'vex-target',prefix:'return xa(n,r,t)?(',anchor:'y0e(i,a,Y0[s]??Y0[1],H_[s]??H_[1])',action:"tracker.grant(i,n,tracker.cast(n,'Vex',a),a,Y0[s]??Y0[1],H_[s]??H_[1],'sundered')"},
  {kind:'ju-jak-curse',prefix:'for(let l of a)',anchor:'H7t(l,i,r,z1)',action:"tracker.grant(l,n,tracker.cast(n,'Ju Jak Curse',i),i,r,z1,'mageCurse')"},
  {kind:'crystal-curse',prefix:'for(let r of o){',anchor:'bSt(r,t);let l=Ms(r)',action:"tracker.grant(r,n,'crystal_staff',t,FDe,KDe,'mageCurse')"},
  {kind:'cutlass-sunder',prefix:'i.alive&&',anchor:'IL(n,i,t,this.dot.sunderAc,this.dot.tickPct)',action:"tracker.grant(i,n,'bluestones_cutlass',t,T_,this.dot.sunderAc,'sundered')"},
  {kind:'blade-curse',prefix:'let i=r=>{',anchor:'let l=(Number(r.bladeCurseUntil)||0)>s;',action:"tracker.grant(r,n,n.equipment?.[0]?.identifier,s,a.durationMs,a.ac,'bladeCurse')"},
  {kind:'sword-sleep-upgrade',prefix:'let o=Number(a?.sleep);',anchor:'a?.alive&&o>1&&o<R1&&e<(Number(a._sleepUntil??a._stunnedUntil)||0)',action:"if(a?.alive&&o>1&&o<R1&&e<(Number(a._sleepUntil??a._stunnedUntil)||0))tracker.sleep(a,n,'midnight_sword',R1,o)"},
  {kind:'remember-swing-sleep',prefix:'!t?.alive||!t.',anchor:'stun?.(e,qL,void 0,{sleep:!0})',action:'tracker.rememberSleep(t)'},
  {kind:'remember-room-sleep',prefix:'for(let o of s)o.',anchor:'stun?.(t,qL,void 0,{sleep:!0})',action:'tracker.rememberSleep(o)'},
  {kind:'remember-charm-sleep',prefix:'for(let o of s)!o?.alive||!o.',anchor:'stun?.(t,qL,void 0,{sleep:!0})',action:'tracker.rememberSleep(o)'},
  {kind:'sword-sleep',prefix:'||(t.sleep=',anchor:'R1,t._sleepFxId=ld)',action:"tracker.sleep(t,n,'midnight_sword',R1)"},
  {kind:'sword-room-sleep',prefix:'&&(o.sleep=',anchor:'R1,o._sleepFxId=ld,a++)',action:"tracker.sleep(o,n,'midnight_sword',R1)"},
  {kind:'charm-sleep',prefix:'||(o.sleep=',anchor:'F0,o._sleepFxId=ld,e.showFloatingText',action:"tracker.sleep(o,n,'musical_charm',F0)"},
  {kind:'wake',prefix:'function XR(n,e){',anchor:'n._sleepUntil=0;',action:'tracker.clearSleep(n)'},
  {kind:'leaf-given',prefix:'o&&(n===o||n?._isRecruit)&&',anchor:'C_(o,Bo.LEAF_POUR,s8(n,Zz),LNe,s',action:'tracker.chargeSource(e,n,s)'},
  {kind:'charge-estimate',prefix:'let r=Math.max(1,',anchor:'dt.applyDefenseModifiers(Math.ceil(s.pour),e,t)',action:'tracker.prepare(e,t,m=>Math.max(1,dt.applyDefenseModifiers(Math.ceil(s.pour),m,t)))'},
  {kind:'charge-credit',prefix:'this[o]=(this[o]??0)+1,e.currentHp-=r,e.aggroFromHit?.(),',anchor:'this._creditDamage(r,t)',when:'this._isRecruit',args:"this.name,r,a==='_leafWindowAt'?tracker.chargeCredit(i,s,r,e):tracker.consume(e,r),a==='_pourWindowAt'?s.startedAt:null"},
  {kind:'physical-estimate',prefix:'I=k*b*w*g*h*v*A*T,M=',anchor:'n.applyDefenseModifiers(I,t,s)',action:'tracker.prepare(t,s,m=>n.applyOutgoingBuffs(n.applyDefenseModifiers(I,m,s),e,s,t))'},
  {kind:'physical-credit',prefix:'if(this.',anchor:'recordDamage(f.damage,wn.currentSource()??"swing")',when:'this.name',args:'this.name,f.damage,tracker.consume(h,f.damage)'},
  {kind:'kit-estimate',prefix:'_applyKitHit(e,t,s,a){let o=',anchor:'Math.max(1,dt.applyDefenseModifiers(this._kitHit(t,a,e),e,a))',
   action:'tracker.prepare(e,a,(m,scene)=>{const actor=scene?Object.create(this,{_scene:{value:scene}}):this;return Math.max(1,dt.applyDefenseModifiers(actor._kitHit(t,a,m),m,a))},tracker.partyAmps(this._scene,a))'},
  {kind:'swing-estimate',prefix:'let d=l*T1(s,t,e);r=',anchor:'Math.max(1,dt.applyDefenseModifiers(Math.ceil(d),e,t))',
   action:'tracker.prepare(e,t,(m,scene)=>Math.max(1,dt.applyDefenseModifiers(Math.ceil((scene?(this._isRecruit||this._poetGroup?X7(scene.player,D1(scene.player)):scene.player.maxMana??0)*this._manaSwingCoeff*kr(scene.player)*i:l)*T1(scene||s,t,m)),m,t),this._swingFloor&&!o?Math.ceil((e.maxHp??1)*this._hpPct*i):0,this._swingFloor?Math.floor(dt.estimatePlayerSwingDamage(a,m,{liveArmorAt:t})*J$e*i):0),tracker.partyAmps(s,t))'},
  {kind:'swing-credit',prefix:'e.currentHp-=r,e.aggroFromHit?.(),',anchor:'kk(this,r,t),s.showFloatingText',
   when:'this._isRecruit&&this._manaSwingCoeff>0',args:'this.name,r,tracker.consume(e,r)'},
  {kind:'enlighten-full',prefix:'if(a<=0&&!r)return ',anchor:'n._enlightenedUntil=s+jde,gl(e,this.fxId,n)',action:"tracker.enlighten(e.player,n,s+jde)"},
  {kind:'enlighten-restore',prefix:'n.mana=Math.min(n.maxMana,(n.mana??0)+o),',anchor:'n._enlightenedUntil=s+jde,r){let c=Ms(t)',action:"tracker.enlighten(e.player,n,s+jde)"},
  {kind:'proc-scaling',prefix:'var ro=(n,e,t,s,a,o)=>',anchor:'yh(n,e,s8(n,t,o),s,a)',action:"tracker.markAmp(n,e,a,()=>s8(Object.create(n,{_enlightenedUntil:{value:0}}),t,o))"},
  {kind:'proc-estimate',prefix:'function yh(n,e,t,s,a){let o=',anchor:'dt.applyDefenseModifiers(t,e,a)',
   action:'tracker.prepareProc(n,e,a,(m,raw=t)=>Math.max(1,dt.applyDefenseModifiers(raw,m,a),s>0&&!e?.type?.isBoss?Math.ceil((e?.maxHp??0)*s):0))'},
  {kind:'spell-estimate',prefix:'e.aggroFromHit?.();let l=',anchor:'i7t(e,t,s,{honorAC:o})',
   action:'o?tracker.prepare(e,s?.time?.now??Date.now(),m=>dt.applyDefenseModifiers(t,m,s?.time?.now??Date.now())):tracker.finishProc(n,e,s?.time?.now??Date.now(),t)'},
  {kind:'spell-credit',prefix:'let l=i7t(e,t,s,{honorAC:o});return ',anchor:'n.recordDamage(l,i)',
   when:'n.name',args:'n.name,l,tracker.consume(e,l),o'}
];
// Direct damage lands first. Only the remaining HP can be credited to an added support effect.
function allocateEffectiveDamage(rows,healthDamage,total){
  const known=Number.isFinite(healthDamage)&&healthDamage>=0&&healthDamage<=total;
  const base=rows[0];
  base.effectiveRawAmount=known?healthDamage:null;
  base.effectiveAmount=known?Math.min(base.amount,healthDamage):base.amount===0?0:null;
  const bonus=total-base.amount,available=known?healthDamage-base.effectiveAmount:0;
  let gross=0,allocated=0;
  for(const row of rows.slice(1)){
    gross+=row.amount;
    const next=bonus?Math.round(available*(gross/bonus)):0;
    row.effectiveAmount=known?next-allocated:row.amount===0?0:null;
    allocated=next;
  }
}
function splitSupport(hit,encoded){
  if(!encoded||hit.side!=='Outgoing')return [hit];
  let shares;
  try{shares=JSON.parse(encoded)}catch{return [hit]}
  if(!Array.isArray(shares)||!shares.every(s=>Array.isArray(s)&&typeof s[0]==='string'&&s[0]&&typeof s[1]==='string'&&Number.isSafeInteger(s[2])&&s[2]>0))return [hit];
  const bonus=shares.reduce((sum,s)=>sum+s[2],0);
  if(bonus>hit.amount)return [hit];
  const rows=[{...hit,rawAmount:hit.amount,amount:hit.amount-bonus}];
  for(const [actor,item,amount,effectSlot] of shares){
    let skill='Weapon support · '+item.replaceAll('_',' '),buffKey;
    if(item.startsWith('skill:')){
      let label;
      try{[label]=JSON.parse(item.slice(6))}catch{return [hit]}
      if(typeof label!=='string'||!label)return [hit];
      skill='Skill support · '+label;buffKey=item;
    }
    rows.push({side:hit.side,room:hit.room,lineup:hit.lineup,stamp:hit.stamp,poet:hit.poet,mana:hit.mana,maxMana:hit.maxMana,
      actor,amount,target:hit.target,skill,buffKey,effectSlot,support:true});
  }
  return rows;
}

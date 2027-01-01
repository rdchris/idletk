const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

function ledger(){
  const context=vm.createContext({});
  for(const name of ['database','model','support','cave-catalog','cave-labels','hunt-summary']){
    const source=fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter',name+'.js'),'utf8');
    vm.runInContext(source,context);
  }
  return context;
}

test('HP is measured per target for both credit orders and matched to the originating call',()=>{
  const ctx=ledger();
  const code='e.currentHp-=r,e.aggroFromHit?.(),this._creditDamage(r,t),a.show();\n'+
    'if(this.recordDamage(l,a),e.currentHp-=l,e.flashHit(t))return;';
  const locate=i=>({lineNumber:i<code.indexOf('\n')?0:1,columnNumber:i<=code.indexOf('\n')?i:i-code.indexOf('\n')-1});
  const sites=ctx.healthCreditSites(code,null,locate);
  assert.equal(sites.length,2);
  const read=(i,hp,amount)=>{
    const args=vm.createContext({tracker:{},e:{currentHp:hp},r:amount,l:amount});
    vm.runInContext(sites[i].action,args);
    const sample=args.tracker.health;
    const frame={...sites[i].location,scriptId:'game'};
    assert.equal(ctx.verifiedHitHealth(sites,sample.site,sample.effective,[{...frame,scriptId:'other'}],'game'),null);
    return ctx.verifiedHitHealth(sites,sample.site,sample.effective,[frame],'game');
  };
  assert.deepEqual([read(0,-60,100),read(0,30,50),read(1,7,100),read(1,0,100)],[40,50,7,0]);
});

test('spell and weapon credit share the resolved HP call across client argument changes',()=>{
  const ctx=ledger();
  for(const file of ['client-bindings','client-builds'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter',file+'.js'),'utf8'),ctx);
  const spell=vm.runInContext("supportSites.find(p=>p.kind==='spell-credit')",ctx);
  const probes=vm.runInContext('[...probes,...advancedProbes]',ctx);
  for(const [build,arg,actor] of [['722672a1fed8','i','n'],['sha256:138d2f6c14bd5228a4e3077762c07cd135f4d5edeaf4b139df8d69ed215570f9','r','n'],['sha256:0fd8db4680ffced2b25502daf1ab8a1033526d0e60f6105cf93382bba9773b12','r','a'],[null,'r','s']]){
    const profile=ctx.clientProfile(build);
    const source=[...probes,spell,...profile.extra].map(p=>{
      const site=p.resolved?p:profile.site(p);
      return site.prefix+site.anchor;
    }).concat(profile.code('_fireKitMove(e,t,s){default:return!0}}_swingAt')).join('\n');
    const plan=ctx.layout(source,true,[spell],profile);
    const credit=plan.sites.find(site=>site.kind==='spell-credit');
    assert.equal(credit.anchor,actor+'.recordDamage(l,'+arg+')');
    const hp=plan.healthSites.find(site=>site.anchor===credit.anchor);
    assert.deepEqual(hp.location,credit.location);
    for(const [remaining,expected] of [[60,100],[-55,45],[-100,0]]){
      const tracker={};
      vm.runInNewContext(hp.action,{tracker,e:{currentHp:remaining},l:100});
      const {site,effective}=tracker.health;
      const frame={...credit.location,scriptId:'game'};
      const capped=ctx.verifiedHitHealth(plan.healthSites,site,effective,[frame],'game');
      const rows=[{amount:70},{amount:30,support:true}];
      ctx.allocateEffectiveDamage(rows,capped,100);
      assert.equal(rows[0].effectiveRawAmount,expected);
      assert.equal(rows[0].effectiveAmount,Math.min(70,expected));
      assert.equal(rows[1].effectiveAmount,Math.max(0,expected-70));
      assert.equal(ctx.verifiedHitHealth(plan.healthSites,site,effective,[],'game'),null);
    }
  }
});

test('support only receives the HP its bonus removed and rounded shares conserve damage',()=>{
  const ctx=ledger();
  function split(cap){
    const rows=[{amount:70},{amount:20,support:true},{amount:10,support:true}];
    ctx.allocateEffectiveDamage(rows,cap,100);
    return rows.map(r=>r.effectiveAmount);
  }
  assert.deepEqual(split(100),[70,20,10]);
  assert.deepEqual(split(30),[30,0,0]);
  assert.deepEqual(split(85),[70,10,5]);
  assert.deepEqual(split(71),[70,1,0]);
  assert.deepEqual(split(0),[0,0,0]);
  assert.deepEqual(split(null),[null,null,null]);
});

test('full and compact archive reads use the same basis and preserve the source records',()=>{
  const ctx=ledger();
  const stats={skills:{Swing:{damage:90,effectiveDamage:60,peak:90,effectivePeak:60}},procs:{},buffs:{}};
  const make=(segment,known=true)=>({id:segment+'|A',actor:'A',hunt:'hunt',source:'Capture',segment,weapon:'sword',
    archiveSentryOnly:true,sentryRoom:true,duration:10000,sentryMs:10000,standardDamage:90,damage:90,rawDamage:90,supportDamage:0,stats,
    ...(known?{effectiveDamage:60,effectiveRawDamage:60,effectiveStandardDamage:60,effectiveSupportDamage:0}:{})});
  const src=make('one');
  const summary=rows=>{
    const h=ctx.newHuntSummary('hunt');
    rows.forEach(r=>ctx.addHuntRow(h,ctx.displayRun(ctx.compactEvidenceRow(r))));
    return ctx.summarizeHunt(h);
  };
  assert.equal(summary([src]).sentryDps,9);
  vm.runInContext('hideOverkill=true',ctx);
  assert.equal(summary([src]).sentryDps,6);
  assert.equal(ctx.displayRun(src).stats.skills.Swing.peak,60);
  assert.equal(src.stats.skills.Swing.peak,90);
  const mixed=summary([src,make('two',false)]);
  assert.equal(mixed.standardDps,null);
  assert.equal(mixed.sentryDps,null);
  assert.equal(mixed.confirmedSentryMs,20000);
  const noHp=ctx.displayRun(make('two',false));
  assert.equal(ctx.archiveDamageMs(noHp),10000);
  assert.equal(ctx.archivedSupportDamage(noHp),0);
  assert.equal(ctx.rankedHuntRoster(mixed)[0].dps,null);
  assert.deepEqual([...mixed.members.get('A')],['sword']);
  assert.equal(ctx.effectiveValue({damage:0}),0);
  const ordinary=ctx.sentryArchiveRun({...src,sentryRoom:false});
  assert.equal(ctx.displayRun(ordinary).damage,0);
  assert.equal(ctx.displayRun(ordinary).standardDamage,60);
  assert.equal(ctx.displayRun(ordinary).weaponStats.otherDamage,60);
});

test('matched party forecasts use complete historical segments and keep their clocks',async()=>{
  const ctx=ledger();
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/performance.js','utf8'),ctx);
  const duration=120000,room='TK000516|',cave='Dragon 6',cap=8e6;
  const row={duration,room,cave,size:2,lfg:6,source:'Capture',archiveSentryOnly:true,sentryRoom:true,
    date:200000,mana:{capMin:cap,capMax:cap,ms:duration}};
  const rows=[
    {...row,hunt:'known',segment:'a',damage:2400,effectiveDamage:1200},
    {...row,hunt:'known',segment:'a',damage:1800,effectiveDamage:600},
    {...row,hunt:'partial',segment:'b',damage:12000,effectiveDamage:9000},
    {...row,hunt:'partial',segment:'b',damage:6000}
  ];
  ctx.IDBKeyRange={bound:()=>null};
  ctx.visitEvidenceIndex=async(index,range,visit)=>rows.forEach(r=>visit(ctx.displayRun(r)));
  const slices=[{damageMs:duration,room,cave,size:2,cap,lfg:6,start:300000}];
  const full=await ctx.matchedPartyExpectation('current',slices);
  assert.equal(full.expected,92.5);
  assert.equal(full.partyHunts,2);
  vm.runInContext('hideOverkill=true',ctx);
  const capped=await ctx.matchedPartyExpectation('current',slices);
  assert.equal(capped.expected,15);
  assert.equal(capped.partyHunts,1);
});

test('an incomplete capped party total keeps the timed review and known member DPS',async()=>{
  const ctx=ledger();
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/performance.js','utf8')+'\nhideOverkill=true;',ctx);
  const duration=900000,room='TK000516|',cave='Dragon 6',cap=8e6;
  const row={duration,room,cave,size:2,lfg:6,source:'Capture',archiveSentryOnly:true,sentryRoom:true,
    hunt:'current',segment:'current-room',started:2000000,date:2900000,mana:{capMin:cap,capMax:cap,ms:duration}};
  const rows=[{...row,id:'current-room|Sonia',actor:'Sonia',role:'Player',weapon:'sword',damage:1800,huntComplete:true},
    {...row,id:'current-room|Recruit',actor:'Recruit',role:'mage',weapon:'white_moon_axe',damage:9000,effectiveDamage:4500}];
  ctx.IDBKeyRange={only:id=>id,bound:()=>null};
  ctx.excludedHuntKeys=async()=>[];
  ctx.visitRunIndex=async(index,range,visit)=>rows.forEach(r=>visit(ctx.displayRun(r)));
  ctx.visitEvidenceIndex=async()=>{};
  ctx.loadoutFindings=async()=>[];
  ctx.reviewSimHunt=async()=>({groups:[]});
  const report=await ctx.huntPerformance('current');
  assert.equal(report.completed,true);
  assert.equal(report.damageMs,duration);
  assert.ok(Number.isNaN(report.total));
  assert.equal(report.rows.find(r=>r.actor==='Sonia').dps,null);
  assert.equal(report.rows.find(r=>r.actor==='Recruit').dps,5);
  assert.ok(report.simCheck);
  assert.match(ctx.performanceText(report),/incomplete target HP/);
});

test('HP credit handles a passive notification only for a matching target and amount',()=>{
  const ctx=ledger();
  const call='this.recordDamage(p.damage,ks.currentSource()??"swing")';
  const source=call+',nv(this,_,p.damage,ks.currentSource()??"swing",e),_.currentHp-=p.damage,';
  const sites=text=>ctx.healthCreditSites(text,null,i=>i);
  assert.equal(sites(source)[0].anchor,call);
  assert.equal(sites(source.replace('this,_','this,m')).length,0);
  assert.equal(sites(source.replace('_,p.damage','_,q.damage')).length,0);
});

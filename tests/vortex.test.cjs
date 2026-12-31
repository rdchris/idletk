const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
function context(){
  const env=vm.createContext({setInterval(){},$:()=>({addEventListener(){}}),MutationObserver:class{observe(){}}});
  for(const name of ['database','role-ratings','tier-model','cave-catalog','cave-labels','model','vortex'])
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+name+'.js','utf8'),env);
  return env;
}
const env=context();
test('all Vortex grades, armor variants and physical sentries are distinct from the old dagger',()=>{
  assert.equal(vm.runInContext('vortexIds.size',env),48);
  assert.equal(vm.runInContext("vortexIds.has('vortex_dagger')",env),false);
  assert.equal(env.tierFamily('chil_san_archmagus_staff_ppp'),'archmagus_staff');
  assert.equal(env.caveLabel('TK002960','VORTEXWATER_3'),'Vortex Water 3');
  assert.equal(env.caveLabel('TK002941'),'Vortex Earth');
  assert.equal(env.catalogSentryRoom('TK002948|TK002941'),true);
  assert.equal(env.catalogSentryRoom('TK002949'),false);
  assert.equal(vm.runInContext("Array.from(caveCatalog.values()).filter(r=>r.cave.startsWith('Vortex ')&&r.sentry).length",env),12);
});
test('game effect estimates respect caps and skill shares',()=>{
  assert.equal(env.vortexRate('steel_bracelet',{armor:-105}),.30);
  assert.equal(env.vortexRate('steel_bracelet',{armor:-50}),0);
  assert.equal(env.vortexRate('archmagus_staff',{spells:40}),.05);
  assert.equal(env.vortexRate('daemon_heart',{cover:0}),0);
  assert.equal(env.vortexRate('ardent_spear',{cover:100,mana:100,vita:250,targets:2,retained:50,dps:100}),.5);
  assert.equal(env.vortexRate('icebound_gown',{}),null);
  assert.equal(env.vortexGrade(null),'—');
  assert.equal(vm.runInContext('vortexRankMana.chil_san_archmagus_staff',env),3280000);
});
test('a companion repeat is a drum hit, not another weapon proc',()=>{
  const hit=env.inspectEvent('party',['Mage',40,'dark_staff','mage'],[],{},
    {kindAt:()=>'',drumHit:()=>true,origin:()=>'forced'},'a');
  assert.equal(hit.skill,'pas:war_drum');
  assert.equal(hit.origin,'');
  assert.equal(env.tierWeaponBucket(hit.skill).id,'hand_drum');
  for(const [key,id] of Object.entries({escort:'demented_lance',echo:'archmagus_staff',thornbloom:'ardent_spear',high_tide:'sea_staff'})){
    const label='pas:'+key;
    const stats=env.weaponCheckpointStats({skills:{[label]:{damage:12}}},12);
    assert.equal(stats.skills[label].damage,12);
    assert.equal(env.tierWeaponBucket(label).id,id);
  }
});
function visit(hunt,item,damage,other='robes'){
  const r={hunt,segment:hunt+'-s',source:'Capture',sentryRoom:true,sentryMs:100000,
    cave:'Vortex Water 2',room:'TK002960',size:2,lineup:'Mage',weapon:'staff',role:'Player',
    control:JSON.stringify([[],[],[['Sonia','staff'],['Mage','sword']]]),
    heldControl:JSON.stringify([10,20,99,[['1',other],['4',item]],[],[]])};
  return [{...r,actor:'Sonia',damage:damage-1000},{...r,actor:'Mage',role:'mage',weapon:'sword',
    damage:1000,stats:{skills:item==='hand_drum'?{'pas:war_drum':{damage:500}}:{}}}];
}
test('matched swaps use group time once and keep hunt, slot, build and tier controls',()=>{
  const rows=[...visit('a','hand_drum',12000),...visit('b','ring',10000),
    ...visit('c','ring',500,'different').slice(0,1),...visit('d','ring',6000,'different'),
    ...visit('e','ring',7000).map(r=>({...r,cave:'Vortex Water 3'}))];
  const v=env.vortexVisits(rows),r=env.vortexStudy(v).get('hand_drum');
  assert.equal(v.length,4);
  assert.equal(r.ms,100000);
  assert.equal(r.tagged,500);
  assert.equal(r.samples.length,1);
  assert.equal(r.samples[0].delta,20);
  assert.equal(r.samples[0].rate,.2);
  assert.equal(r.samples[0].m,1);
  assert.equal(env.vortexVisits(rows.map(s=>({...s,damage:NaN}))).length,0);
  assert.equal(env.vortexVisits(rows.map(s=>({...s,sentryMs:60000}))).length,0);
});
test('Vortex panel renders all equipment groups, including unsupported evidence',()=>{
  const c=context(),els={};
  function node(){
    return {set id(key){els[key]=this},children:[],append(e){this.children.push(e);if(e.id)els[e.id]=e},replaceChildren(){this.children=[]},
      checkValidity:()=>true,get valueAsNumber(){return Number(this.value)},addEventListener(){}};
  }
  c.document={createElement:node};c.window=node();c.$=id=>els[id]??=node();
  c.$('vxType').value='Legendaries';c.$('vxRank').value='';c.$('vortexPanel').open=true;
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/vortex-view.js','utf8'),c);
  c.refreshVortex([], '',true);
  assert.equal(els.vxRows.children.length,12);
  c.$('vxType').value='All gear';c.$('vxRank').value='chil_san_';
  c.refreshVortex(c.vortexVisits(visit('a','hand_drum',2000)), '',false);
  assert.equal(els.vxRows.children.length,48);
  assert.match(els.vxSummary.textContent,/1 eligible hunt/);
});
test('a worn hand timer uses the real game clock and ignores inactive equipment',()=>{
  const c=context();
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/weapon-timers.js','utf8'),c);
  const player={name:'Poet',alive:true,equipment:{4:{identifier:'chil_san_daemon_heart_pp'}},
    _heartReadyAt:9000,_vortexFx:new Set(['daemon_heart'])};
  const scene={sys:{isActive:()=>true},time:{now:4000},player};
  const [row]=c.readWeaponTimers(scene).rows;
  assert.equal(row.item,'chil_san_daemon_heart_pp');
  assert.equal(c.weaponTimerStatus(row).remaining,5000);
  player._vortexFx.clear();
  assert.equal(c.readWeaponTimers(scene).rows.length,0);
});

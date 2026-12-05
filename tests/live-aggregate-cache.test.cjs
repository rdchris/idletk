const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function meter() {
  let now = 0, paints = 0;
  const controls = new Map();
  const canvasContext = {
    clearRect() { paints++; },
    beginPath() {}, moveTo() {}, arc() {}, closePath() {}, fill() {}, stroke() {}
  };
  const context = vm.createContext({
    $: id => {
      if (!controls.has(id)) controls.set(id, {
        children: [], setAttribute() {}, closest() {}, addEventListener() {}, contains() { return false; }, width: 640,
        getContext: () => canvasContext,
        getBoundingClientRect: () => ({left: 10, top: 20, width: 160, height: 160}),
        replaceChildren(...children) { this.children = children; },
        querySelector() { return this.children.find(child => child.getAttribute('aria-pressed') === 'true'); }
      });
      return controls.get(id);
    },
    localStorage: {getItem: () => null},
    window: {addEventListener() {}},
    document: {
      hidden: true,
      addEventListener() {},
      createElement() {
        const attributes = new Map();
        return {
          setAttribute: (key, value) => attributes.set(key, value),
          getAttribute: key => attributes.get(key)
        };
      }
    },
    performance: {now: () => now},
    setInterval() {}, mountDamageViews() {}, sortableTable() {},
    context: '', currentCaveTitle: () => 'Dragon 6', huntKills: 0, huntXp: 0, huntCharmXp: 0, huntAmbers: 0, huntAmberTypes: {}, huntRawGold: 0, huntGatheredGold: 0,
    liveSentryMs: time => time, sentryPartyTotals: time => ({damage:0,ms:time})
  });
  for (const file of ['display-number.js', 'database.js', 'tier-catalog.js', 'damage-views.js',
    'share-chart.js', 'roster-share.js', 'choice-buttons.js', 'research.js']) {
    if (file === 'research.js') vm.runInContext('mountDamageViews = () => {}', context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', file), 'utf8'), context);
  }
  return {
    advance: ms => { now += ms; },
    run: source => vm.runInContext(source, context),
    paints: () => paints
  };
}

test('live XP/hour displays both measured rates for the same time and preserves missing splits', () => {
  const ui=meter();
  const rates=(xp,bonus,ms)=>Array.from(ui.run(`
    renderMeterMetrics($,{xp:${xp},charmXp:${bonus},ms:${ms}});
    [$('xpPerHour').textContent,$('xpPerHourWithoutCharms').textContent]
  `));
  assert.deepEqual(rates(450,150,1800000),['900','600']);
  assert.deepEqual(rates(450,0,1800000),['900','900']);
  assert.deepEqual(rates(450,null,1800000),['900','—']);
  assert.deepEqual(rates(0,0,1800000),['0','0']);
  assert.deepEqual(rates(0,0,0),['—','—']);
});

test('live party DPS uses the full capture time independently of Sentry DPS', () => {
  const ui = meter();
  const readings = () => Array.from(ui.run(`(() => {
    const hunt = snapshot(false);
    const outgoing = damageView(hunt.rows,'Outgoing');
    renderMeterMetrics($,{totalDamage:outgoing.total,sentryDps:hunt.elapsed ? 75 : null,ms:hunt.elapsed});
    return [$('totalDps').textContent,$('dps').textContent];
  })()`));
  assert.deepEqual(readings(), ['—','—']);
  ui.run('startTimer()');
  ui.advance(1000);
  assert.deepEqual(readings(), ['0','75']);
  ui.run("remember({actor:'Sonia',side:'Outgoing',skill:'Swing',amount:200}); remember({actor:'Recruit',side:'Outgoing',skill:'Swing',amount:100})");
  ui.run("remember({actor:'Sonia',side:'Incoming',skill:'Claw',amount:90})");
  ui.advance(1000);
  assert.deepEqual(readings(), ['150','75']);
});

test('clock ticks reuse live aggregates and share pies until another hit arrives', () => {
  const ui = meter();
  ui.run("startTimer(); selected='Sonia'; remember({actor:'Sonia',side:'Outgoing',skill:'Direct',amount:100})");
  ui.advance(1000);
  ui.run("const first=snapshot(false), view=damageView(first.rows,'Outgoing'); pie('partyPie',view.party,view.total,'actor',()=>{})");
  ui.advance(1000);
  assert.equal(ui.run("const tick=snapshot(false); damageView(tick.rows,'Outgoing')===view"), true);
  assert.equal(ui.run("rate(view.total,tick.elapsed)"), 50);
  ui.run("pie('partyPie',view.party,view.total,'actor',()=>{})");
  assert.equal(ui.paints(), 1);

  ui.run("remember({actor:'Sonia',side:'Outgoing',skill:'Direct',amount:100}); const next=damageView(snapshot(false).rows,'Outgoing')");
  assert.equal(ui.run("next.total"), 200);
  assert.equal(ui.run("next.skillsFor('Sonia')[0].damage"), 200);
  ui.run("pie('partyPie',next.party,next.total,'actor',()=>{})");
  assert.equal(ui.paints(), 2);
});

test('live widgets can read both damage modes from the same snapshot', () => {
  const ui=meter();
  ui.run(`
    live.elapsed=2000;
    sentryPartyTotals=(_,effective)=>({damage:effective?25:100,ms:1000});
    remember({actor:'Sonia',side:'Outgoing',skill:'Swing',amount:200,effectiveAmount:50,effectiveRawAmount:50});
    const hunt=snapshot(false);
    const capped=damageView(hunt.rows,'Outgoing',true);
  `);
  assert.equal(ui.run('JSON.stringify(liveDamageReadings(hunt,true))'),'{"totalDamage":50,"totalDps":25,"dps":25}');
  assert.equal(ui.run('JSON.stringify(liveDamageReadings(hunt,false))'),'{"totalDamage":200,"totalDps":100,"dps":100}');
  assert.equal(ui.run("capped===damageView(hunt.rows,'Outgoing',true)"),true);
  assert.equal(ui.run("damageView(hunt.rows,'Outgoing',false).skillsFor('Sonia')[0].damage"),200);
});

test('live uptime shows chosen effects or an empty selection message', () => {
  const ui=meter();
  ui.run(`
    const tracked={buff:new Map(),debuff:new Map()};
    const panelState=new Map(), details=new Map(), choices=new Map();
    trackedReadings=kind=>tracked[kind];
    setDashboardPanelEmpty=(id,empty)=>panelState.set(id,empty);
    drawEffectGroup=(kind,clock,ends,now,sprites,selection)=>details.set(kind,[...selection.keys()]);
    drawEffectChoices=(kind,clock)=>choices.set(kind,Object.keys(clock.effects));
    requestEffectSprites=()=>{};
    const huntBuffUptime={effects:{wisdom_of_the_ages:2500,otherBuff:5000},observedMs:10000,anyMs:7500};
    const huntDebuffUptime={effects:{otherDebuff:5000},observedMs:10000,anyMs:5000};
    const previousDebuffFrame=null, ready=false;
    $('uptimePanel').hasAttribute=attribute=>attribute==='data-panel-minimized'&&panelState.get('uptimePanel');
    $('liveUptime').open=true;
    renderLiveUptime(10000,true);
  `);
  const reading=()=>Array.from(ui.run("[panelState.get('uptimePanel'),$('simpleUptime').textContent,$('uptimeSummary').textContent]"));
  assert.deepEqual(reading(),[true,'No effects selected','No effects selected']);
  assert.deepEqual(Array.from(ui.run("choices.get('buff')")),['wisdom_of_the_ages','otherBuff']);

  ui.run("tracked.buff.set('wisdom_of_the_ages','Enlightened'); renderLiveUptime(10000)");
  assert.deepEqual(reading(),[false,'Buff · Enlightened 25%','Buff · Enlightened 25%']);
  assert.deepEqual(Array.from(ui.run("details.get('buff')")),['wisdom_of_the_ages']);
  assert.deepEqual(Array.from(ui.run("details.get('debuff')")),[]);

  ui.run('tracked.buff.clear(); renderLiveUptime(10000)');
  assert.deepEqual(reading(),[true,'No effects selected','No effects selected']);
});

test('damage pie slices extend to the center and report the selected share', () => {
  const ui = meter();
  ui.run(`
    const data = [{name:'Sonia',damage:75},{name:'Kardov',damage:25}];
    let choice;
    pie('partyPie',data,100,'actor',name=>{choice=name});
  `);
  assert.equal(ui.run("$('partyPieLabel').textContent"), 'Whole party · 100%');
  ui.run("$('partyPie').onclick({clientX:86,clientY:96})");
  assert.equal(ui.run('choice'), 'Kardov');
  ui.run("selected=choice; pie('partyPie',data,100,'actor',name=>{choice=name})");
  assert.equal(ui.run("$('partyPieLabel').textContent"), 'Kardov · 25.0%');
  assert.equal(ui.paints(), 1);
  ui.run("choice=undefined; $('partyPie').onclick({clientX:11,clientY:21})");
  assert.equal(ui.run('choice'), undefined);
});

test('roster chart keeps measured damage splits and reserves slice badges for readable shares',()=>{
  const ui=meter();
  ui.run(`const members=[{name:'A',damage:990,supportDamage:80},{name:'B',damage:8,supportDamage:1},{name:'C',damage:2,supportDamage:0}];
    const view={party:members,supportDamage:81},chart=mode=>partyShareReading(view,mode);
    const positions=mode=>{
      const {slices,total}=chart(mode);
      return partyFacePositions(slices,total);
    };`);
  assert.equal(ui.run("chart('personal').total"),919);
  assert.equal(ui.run("chart('support').total"),81);
  assert.equal(ui.run("positions('support').has('C')"),false);
  assert.equal(ui.run("chart('total')===chart('total')"),true);
  assert.equal(ui.run("positions('total').has('A')"),true);
  assert.equal(ui.run("positions('total').has('B')"),false);
  assert.equal(ui.run("positions('total').has('C')"),false);
  assert.equal(ui.run("partyShareReading({party:members,supportDamage:null},'personal').total"),null);
  assert.equal(ui.run("partyShareReading({party:[{name:'A',damage:1,supportDamage:0}],supportDamage:0},'support').total"),0);
});

test('timeline filters party, actor and side, and retains cast-only skills across merged buckets and snapshots',()=>{
  const ui=meter();
  ui.run("startTimer();remember({side:'Outgoing',actor:'Sonia',skill:'Swing',amount:50});rememberActivity('Outgoing','Solace','Ascent')");
  ui.advance(5500);
  ui.run("remember({side:'Outgoing',actor:'Solace',skill:'Hailstorm',amount:100});remember({side:'Incoming',actor:'Sonia',skill:'Claw',amount:20})");
  ui.advance(4500);
  ui.run('const h=JSON.parse(JSON.stringify(snapshot(false)))');
  assert.equal(ui.run("JSON.stringify(trendSeries(h,'','Outgoing').dps)"),'[10,20]');
  assert.equal(ui.run("JSON.stringify(trendSeries(h,'Solace','Outgoing').dps)"),'[0,20]');
  assert.equal(ui.run("intervalActivity(h.activity,'','Outgoing',0,1)"),'Solace · Ascent\nSonia · Swing');
  assert.equal(ui.run("intervalActivity(h.activity,'Sonia','Incoming',1,1)"),'Claw');
  assert.match(ui.run("intervalActivity(undefined,'','Outgoing',0,1)"),/not recorded/);
  ui.advance(3590000);
  ui.run("rememberActivity('Outgoing','Solace','Ascent');const wide=snapshot(false)");
  assert.equal(ui.run('wide.binSeconds'),10);
  assert.equal(ui.run("trendSeries(wide,'','Outgoing').dps[0]"),15);
  assert.equal(ui.run("intervalActivity(wide.activity,'Solace','Outgoing',0,1)"),'Ascent, Hailstorm');
  assert.match(ui.run("intervalActivity(wide.activity,'Sonia','Outgoing',1,1)"),/^No skills/);
  const legacy=ui.run("trendSeries({trend:h.trend,binSeconds:5,elapsed:3600000},'','Outgoing').dps[0]");
  assert.equal(legacy,15);
});

test('party hit statistics count a supported attack once and retain its original peak',()=>{
  const ui=meter();
  ui.run("remember({side:'Outgoing',actor:'Solace',skill:'Swing',amount:30,rawAmount:100});remember({side:'Outgoing',actor:'Sonia',skill:'Ascent',amount:70,support:true});remember({side:'Outgoing',actor:'Sonia',skill:'Swing',amount:20})");
  assert.match(ui.run("partyHitStatistics(damageView(snapshot(false).rows,'Outgoing'))"),/2 hits · Average hit 60 · Largest hit 100/);
});

test('character hit readings follow their own hits and the selected overkill basis', () => {
  const ui = meter();
  ui.run(`
    remember({side:'Outgoing',actor:'Sonia',skill:'Swing',amount:100,rawAmount:160,effectiveAmount:80,effectiveRawAmount:80});
    remember({side:'Outgoing',actor:'Sonia',skill:'Skill support · Scourge',amount:40,support:true,effectiveAmount:30});
    remember({side:'Outgoing',actor:'Sonia',skill:'Swing',amount:40,effectiveAmount:40,effectiveRawAmount:40});
    remember({side:'Incoming',actor:'Sonia',skill:'Claw',amount:900});
    const memberHits = effective => memberHitReading(damageView(snapshot(false).rows,'Outgoing',effective).byActor.get('Sonia'));
  `);
  assert.deepEqual(JSON.parse(ui.run('JSON.stringify(memberHits(false))')), {damage:200,hits:2,average:100,peak:160});
  assert.deepEqual(JSON.parse(ui.run('JSON.stringify(memberHits(true))')), {damage:120,hits:2,average:60,peak:80});
  assert.equal(ui.run('memberHits(true)===memberHits(true)'), true);
  ui.run("remember({side:'Outgoing',actor:'Sonia',skill:'Swing',amount:30})");
  assert.deepEqual(JSON.parse(ui.run('JSON.stringify(memberHits(true))')), {damage:null,hits:3,average:null,peak:null});
});

test('support-only characters have credited damage without attributed hits', () => {
  const ui = meter();
  ui.run(`
    remember({side:'Outgoing',actor:'Sonia',skill:'Skill support · Scourge',amount:80,support:true,effectiveAmount:50});
    const view = damageView(snapshot(false).rows,'Outgoing',true);
  `);
  assert.equal(ui.run("damageShare(view.byActor.get('Sonia')[0].supportDamage,view.supportDamage)"), '100%');
  const result = JSON.parse(ui.run("JSON.stringify(memberHitReading(view.byActor.get('Sonia')))"));
  assert.deepEqual(result, {damage:0,hits:0,average:null,peak:null});
});

test('party scope pools skills and support within the chosen direction', () => {
  const ui=meter();
  ui.run(`
    remember({actor:'Sonia',side:'Outgoing',skill:'Swing',amount:100});
    remember({actor:'Kardov',side:'Outgoing',skill:'Swing',amount:70});
    remember({actor:'Kardov',side:'Outgoing',skill:'Weapon support · spectral_leaf',amount:30,support:true});
    remember({actor:'Sonia',side:'Incoming',skill:'Enemy attack',amount:400});
    const hunt=snapshot(false), party=damageView(hunt.rows,'Outgoing');
  `);
  assert.equal(ui.run('party.total'),200);
  assert.equal(ui.run('party.supportDamage'),30);
  assert.equal(ui.run("party.skillsFor('')[0].damage"),170);
  assert.equal(ui.run("party.skillsFor('Kardov')[0].damage"),70);
  assert.equal(ui.run("damageView([{actor:'A',side:'Outgoing',skill:'Other sources',damage:70,hits:1,peak:70}],'Outgoing').supportDamage"),null);
});

test('detail panes retain member scope across live rankings and reset when a pane becomes unavailable', () => {
  const ui=meter();
  ui.run(`
    const tabs=['partyPanel','skillPanel','sourcesPanel','graph','statsPanel'].map(id=>{
      const tab=$('tab-'+id);
      tab.getAttribute=()=>id;
      return tab;
    });
    combatTabs.children=tabs;
    $('combatScope').dataset={};
    const members=[{name:'Sonia'},{name:'Kardov'}];
    function hideFormula(){}
    combatPanel='skillPanel';selected='Kardov';syncCombatPanels(members);
    const originalButtons=$('combatScope').children;
    combatPanel='graph';syncCombatPanels([...members].reverse());
  `);
  assert.equal(ui.run("$('combatScope').children===originalButtons"),true);
  assert.equal(ui.run("pressedChoice($('combatScope'))"),'Kardov');
  assert.equal(ui.run("tabs.filter(tab=>tab.tabIndex===0).length"),1);
  assert.equal(ui.run("$('graph').hidden||!$('skillPanel').hidden"),false);
  ui.run("combatPanel='sourcesPanel';syncCombatPanels(members)");
  assert.equal(ui.run("combatPanel"),'sourcesPanel');
  ui.run("syncCombatPanels([])");
  assert.equal(ui.run("combatPanel"),'partyPanel');
  assert.equal(ui.run("selected"),'');
  assert.equal(ui.run("$('tab-sourcesPanel').disabled&&$('scopeControl').hidden"),true);
  assert.equal(ui.run("tabs.filter(tab=>!tab.disabled).length"),1);
  assert.equal(ui.run("$('tab-partyPanel').tabIndex"),0);
});

test('party analysis pools cast denominators while retaining separate buff windows and legacy triggers', () => {
  const ui=meter();
  ui.run(`
    const summary=partyAnalysis([
      ['Sonia',{skills:{Swing:{casts:2,direct:2,damage:30}},buffs:{Valor:{ms:700}},procs:{natural:{casts:1}}}],
      ['Kardov',{skills:{Swing:{casts:1,direct:2,damage:60}},buffs:{Valor:{ms:800}},procs:{natural:{casts:2},'natural|leaf':{casts:2}}}]
    ]);
  `);
  assert.equal(ui.run('summary.skills.Swing.damage/summary.skills.Swing.casts'),30);
  assert.equal(ui.run("summary.buffs['Kardov · Valor'].ms"),800);
  assert.equal(ui.run("summary.buffs['Sonia · Valor'].ms"),700);
  assert.equal(ui.run("Object.values(summary.procs).reduce((sum,row)=>sum+row.casts,0)"),3);
});

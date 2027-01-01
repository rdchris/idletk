const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const recentHuntRows=$=>[...$('recentLatestHunt').children,...$('recapRunRows').children].filter(row=>row.tag==='article');

function view(preferences = new Map()) {
  const elements = new Map(), channels = new Map();
  const element = tag => ({
    tag, children: [], textContent: '', dataset:{}, isConnected:true, style:{setProperty(k,v){this[k]=v;}},
    append(...children) { this.children.push(...children); },
    get firstElementChild() { return this.children.find(node=>node.tag); },
    get lastElementChild() { return this.children.findLast(node=>node.tag); },
    contains(target) { return this.children.some(child=>child===target || child.contains?.(target)); },
    replaceChildren(...children) { this.children = children; },
    querySelectorAll(selector) {
      return this.children.flatMap(node=>[
        ...((selector==='img[data-loot-item-id]'&&node.tag==='img'&&node.dataset.lootItemId)?[node]:[]),
        ...(node.querySelectorAll?.(selector)||[])
      ]);
    },
    addEventListener(type, callback) { if(type==='toggle') this.didToggle=callback; },
    hasAttribute(name) { return this[name]!==undefined; },
    setAttribute(name, value) { this[name] = value; },
    focus() { this.focused = true; },
    scrollIntoView() { this.scrolled = true; }
  });
  const $ = id => {
    if (!elements.has(id)) elements.set(id, element(id));
    return elements.get(id);
  };
  $('recent-hunts').hidden = true;
  $('recentReports').open = true;
  const archiveHtml = fs.readFileSync('IdleTK-Browser-Meter/archive.html', 'utf8');
  $('recentMetric').value = archiveHtml.match(/<select id="recentMetric">\s*<option value="([^"]+)"/)[1];
  const env = vm.createContext({
    localStorage: {getItem: key => preferences.get(key), setItem: (key,value) => preferences.set(key,value)},
    $, document: {activeElement:element('body'),createElement: element,createTextNode: text => ({textContent:text}),addEventListener() {}},
    window:{}, IntersectionObserver:class {
      constructor(callback) { env.podiumVisibility = visible => callback([{isIntersecting:visible}]); }
      observe() {}
    },
    navigator:{locks:{request:async (_key,callback)=>callback()}}, format: String, fail: error => { throw error; },
    loadLineupProfiles: async () => {},
    tierRecord:async()=>null, simReviewVersion:1,reviewSimHunt:async()=>({groups:[]}),
    setTimeout: callback => setImmediate(callback), clearTimeout: clearImmediate,
    BroadcastChannel: class { constructor(name) { channels.set(name, this); } }
  });
  for (const name of ['display-number', 'weapon-data','tier-catalog','hunt-rank-roster','portrait-view','database', 'table-sort', 'cave-catalog', 'cave-labels', 'cave-art','previous-hunt','hunt-insights','hunt-summary',
    'hunt-lineups', 'hunt-companions', 'best-hunt-context', 'hunt-archive-ranks', 'hunt-celebration', 'hunt-pair', 'hunt-pair-view', 'hunt-search', 'hunt-history', 'hunt-leaderboard']) {
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + name + '.js', 'utf8'), env);
  }
  env.replaceBestHuntCards=(root,cards)=>root.replaceChildren(...cards);
  env.memberAvatar=(member,profile,align,bag)=>({portrait:member.portrait||profile?.portrait,align,bag});
  env.loadCaveArt=async caves=>new Map(caves.map(name=>[name,{rooms:[{ground:'data:image/png;base64,terrain'}],monster:'data:image/png;base64,monster'}]));
  function capture(id, date, damage, cap, cave, duration=1000) {
    const hunt = env.newHuntSummary(id);
    for (const [actor, role, amount] of [['Sonia','Player',damage * .6],['Ari','Mage',damage * .4]]) {
      env.addHuntRow(hunt, {id: id + '|' + actor, hunt: id, segment: id, actor, role,
        portrait: 'data:image/png;base64,' + actor, room: 'TK060255', cave, weapon:'staff', damage:amount,
        archiveSentryOnly: true, source: 'Capture', sentryRoom: true, duration, date, size:4,huntComplete:true,
        mana: {capMin: cap, capMax: cap, mean: cap, ms: duration}});
    }
    return hunt;
  }
  return {env, $, channels, capture};
}

test('archived Tiger’s Steps shows attempt, member and boss results without invented legacy values',()=>{
  const {env,$}=view(),tables=[];
  env.metricTable=(_,headers,rows)=>tables.push({headers,rows});
  const floor={number:185,start:1000,end:11000,result:'failed',bossMs:5000,names:['Guardian'],
    members:[{name:'Sonia',damage:1200,boss:200,phaseDamage:400,unverified:100}]};
  env.renderPalaceHistory($('report'),new Map([[1,floor],[2,{...floor,start:13000,end:13000,bossMs:null,result:null}]]));
  const [, ,first,retry]=$('report').children[0].children;
  assert.equal(first.open,true);
  assert.match(retry.children[0].children[0].textContent,/Attempt 2/);
  first.ontoggle();first.ontoggle();
  assert.equal(tables.length,1);
  assert.match(first.children[1].textContent,/Guardian/);
  assert.equal(tables[0].rows[1][0],'Sonia');
  assert.equal(tables[0].rows[1][2],'120');
  assert.equal(tables[0].rows[1][4],'40*');
  assert.equal(tables[0].rows[1][5],'80');
  retry.open=true;retry.ontoggle();
  assert.equal(tables[1].headers.length,3);
  assert.equal(tables[1].rows[0][2],'—');
  env.renderPalaceHistory($('legacy'),new Map());
  assert.match($('legacy').children[0].children[1].textContent,/no saved floor/);
});

test('Poet max mana sorts recent cards and reports while retaining the latest highlight',async()=>{
  const {env,$,capture}=view();
  const hunts=[['latest',30000,120],['older',20000,100],['unknown',10000,null]]
    .map(([id,date,cap])=>capture(id,date,100,cap,'Dragon 6'));
  env.visitHuntSummaries=async visit=>{
    for(const hunt of hunts){
      const summary=env.summarizeHunt(hunt);
      if(summary.id==='older')summary.manaRange=[100,180];
      visit(summary,hunt.segments);
    }
  };
  $('recent-hunts').hidden=false;
  await env.refreshHuntArchive();
  $('recentOrder').value='poetMaxMana';
  $('recentOrder').onchange();
  const cards=recentHuntRows($);
  for(const list of [cards,$('archiveRecentHunts').children]){
    assert.deepEqual(list.map(card=>card.dataset.huntEntry),['older','latest','unknown']);
  }
  assert.match(cards[1].className,/recentLatest/);
  for(const card of cards){
    assert.deepEqual(card.children.map(el=>el.className),['recentCardHeader','recentCardParty','recentCardScores','recentCardDetails']);
  }
  const mana=cards.map(card=>card.children[2].children.find(el=>el.tag==='dl').children
    .find(metric=>metric.firstElementChild.textContent==='Poet max mana').lastElementChild.textContent);
  assert.deepEqual(mana,['100–180','120','—']);
});

test('Loot shows the counts and game icons of each collapsible group',async()=>{
  const {env,capture}=view(),root=env.document.createElement('details');
  const foodIcon='data:image/png;base64,YWJj',itemIcon='data:image/png;base64,ZGVm';
  const cached=new Map([['loot-icon:fried_egg',foodIcon]]);
  const requests=[];
  env.chrome={
    storage:{local:{
      get:async key=>({[key]:cached.get(key)}),
      set:async icons=>Object.entries(icons).forEach(([key,icon])=>cached.set(key,icon))
    }},
    runtime:{sendMessage:async message=>{
      requests.push(message.id);
      return message.id==='iron_ore'?itemIcon:null;
    }}
  };
  const hunt=capture('loot',30000,100,1e6,'Dragon 6');
  Object.assign(hunt.segments.get('loot'),{ambers:7,amberTypes:{dark_amber:3,white_amber:4},rawGold:1024,gatheredGold:7024,
    lootDrops:[{id:'fried_egg',name:'Fried egg',group:'food',amount:2},{id:'iron_ore',name:'Iron ore',group:'items',amount:4}]});
  const run=env.huntArchiveEntry(env.summarizeHunt(hunt),hunt.segments);
  env.renderHuntLoot(root,run);
  await new Promise(resolve=>setImmediate(resolve));
  const [heading,grid]=root.children,[amber,gold,food,items]=grid.children;
  const summary=panel=>{
    const [title,count]=panel.children[0].children[0].children;
    return [...title.children.map(node=>node.src||node.textContent),count.textContent];
  };
  const contents=panel=>panel.lastElementChild.children.map(({children:[name,quantity]})=>
    [...name.children.map(child=>child.src||child.textContent),...(quantity&&!quantity.hidden?[quantity.textContent]:[])]);
  assert.equal(heading.tag,'summary');assert.equal(heading.textContent,'Loot');
  assert.equal(root.open,true);assert.equal(amber.open,false);assert.equal(food.open,false);
  assert.deepEqual(summary(amber),['icons/amber.png','Ambers','7']);
  assert.deepEqual(summary(gold),['icons/raw-gold.png','Gold','7K']);
  assert.deepEqual(summary(food),['icons/fried-egg.png','Food','2']);
  assert.deepEqual(summary(items),['icons/relic-pouch.png','Items','4']);
  assert.deepEqual(contents(amber),[['icons/dark_amber.png','Dark amber','× 3'],['icons/white_amber.png','White amber','× 4']]);
  assert.deepEqual(contents(gold),[['icons/raw-gold.png','From kills','1K'],['icons/raw-gold.png','Chests and automatic sales','6K']]);
  assert.deepEqual(contents(food),[[foodIcon,'Fried egg','× 2']]);
  assert.deepEqual(contents(items),[[itemIcon,'Iron ore','× 4']]);
  assert.deepEqual(requests,['iron_ore']);
  assert.equal(cached.get('loot-icon:iron_ore'),itemIcon);
  const original=amber.lastElementChild.children[0];
  food.open=true;
  env.renderHuntLoot(root,run);
  assert.equal(amber.lastElementChild.children[0],original);
  assert.equal(food.open,true);
  root.open=false;
  env.renderHuntLoot(root,{ambers:5,rawGold:1024});
  assert.equal(root.open,false);assert.equal(root.children[0],heading);
  assert.deepEqual(summary(gold),['icons/raw-gold.png','Gold from kills','1K']);
  assert.deepEqual(contents(amber),[['Type unrecorded','× 5']]);
  assert.deepEqual(contents(food),[['Not recorded']]);
  env.renderHuntLoot(root,{ambers:0,lootDrops:[]});
  assert.deepEqual(contents(amber),[['No drops']]);
  assert.deepEqual(contents(items),[['No drops']]);
});

test('simple loot shows category icons and keeps tracked item sprites as quantities change',()=>{
  const prefs=new Map(),{env,$}=view(prefs);
  const root=$('liveLoot'),list=$('simpleLoot'),header=$('lootSummary');
  root.id='liveLoot';
  const drop={id:'roasted_chicken',name:'Roasted chicken',group:'food',amount:3};
  env.renderHuntLoot(root,{lootDrops:[drop]});
  assert.deepEqual(list.children.map(item=>item.children[0].src),
    ['icons/amber.png','icons/raw-gold.png','icons/fried-egg.png','icons/relic-pouch.png']);
  prefs.set('ledger-tracked-loot-Food',JSON.stringify([[drop.id,drop.name]]));
  env.renderHuntLoot(root,{lootDrops:[drop]});
  const [image,count]=list.children[0].children;
  assert.equal(image.dataset.lootItemId,drop.id);
  assert.equal(count.textContent,'Roasted chicken 3');
  assert.equal(header.children[0].lastElementChild.textContent,'Roasted chicken 3');
  env.renderHuntLoot(root,{lootDrops:[]});
  assert.equal(list.children[0].children[0],image);
  assert.equal(count.textContent,'Roasted chicken 0');
  assert.equal(header.children[0].lastElementChild.textContent,'Roasted chicken 0');
  env.renderHuntLoot(root,{});
  assert.equal(header.children[0].lastElementChild.textContent,'Roasted chicken —');
  prefs.delete('ledger-tracked-loot-Food');
  env.renderHuntLoot(root,{lootDrops:[]});
  assert.equal(header.children.length,0);
});

test('an unchanged, open loot list fills in its icons when the game connection becomes available',async()=>{
  const {env}=view(),root=env.document.createElement('details'),requests=[];
  const data='data:image/png;base64,YWJj';
  let now=0,online=false;
  env.Date=class extends Date {static now(){return now}};
  env.chrome={storage:{local:{get:async()=>({}),set:async()=>{}}},runtime:{
    sendMessage:async({id})=>{requests.push(id);return online?data:null}
  }};
  const hunt={lootDrops:[{id:'dark_staff',name:'Dark staff',group:'items',amount:1}]};
  env.renderHuntLoot(root,hunt);
  await new Promise(resolve=>setImmediate(resolve));
  const items=root.lastElementChild.children[3],row=items.lastElementChild.lastElementChild;
  const image=row.children[0].children[0];
  assert.equal(image.src,'weapon-icons/dark_staff.png');
  items.open=true;
  online=true;now=20000;
  env.renderHuntLoot(root,hunt);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(items.lastElementChild.lastElementChild,row);
  assert.equal(image.src,data);
  assert.deepEqual(requests,['dark_staff','dark_staff']);
});

test('Recent Hunts starts with Loot collapsed and preserves each section independently across archive refreshes',async()=>{
  const {env,$,capture}=view(),hunt=capture('loot',30000,100,1e6,'Dragon 6');
  env.visitHuntSummaries=async visit=>visit(env.summarizeHunt(hunt),hunt.segments);
  $('recent-hunts').hidden=false;
  const comparison=()=>recentHuntRows($)[0].lastElementChild.lastElementChild;
  const report=()=>$('archiveRecentHunts').children[0].children[0].children[0].lastElementChild;
  await env.refreshHuntArchive();
  for(const panel of [comparison(),report()]){
    assert.equal(panel.tag,'details');assert.equal(panel.open,false);
  }
  const itemGroup=panel=>panel.lastElementChild.children[3];
  itemGroup(comparison()).open=true;itemGroup(comparison()).ontoggle();
  comparison().open=true;comparison().ontoggle();
  await env.refreshHuntArchive();
  assert.equal(comparison().open,true);assert.equal(report().open,false);
  assert.equal(itemGroup(comparison()).open,true);assert.equal(itemGroup(report()).open,false);
  report().open=true;report().ontoggle();
  await env.refreshHuntArchive();
  assert.equal(comparison().open,true);assert.equal(report().open,true);
  $('history').hidden=false;$('recent-hunts').hidden=true;
  await env.openHuntArchive('dragon 6');
  const archive=()=>$('archiveCaveHunts').children[0].children[0].children[0].lastElementChild;
  assert.equal(archive().open,false);
  archive().open=true;archive().ontoggle();
  await env.refreshHuntArchive();
  assert.equal(archive().open,true);
});

test('Recent hunts shows the bag recorded for each party while the reports are collapsed', async()=>{
  const {env,$,capture}=view();
  const hunts=['swapped','empty','unknown'].map((id,i)=>capture(id,30000-i*10000,100,1e6,'Dragon 6'));
  const [swapped,empty]=hunts;
  function observe(hunt,fields){
    env.addHuntRow(hunt,{segment:hunt.id,actor:'Sonia',role:'Player',source:'Capture',...fields});
  }
  observe(swapped,{control:'[["ee_san_spectral_leaf_p"],[],[]]'});
  observe(swapped,{bagReading:'["winter_scepter"]'});
  observe(empty,{bagReading:'[]'});
  env.visitHuntSummaries=async visit=>hunts.forEach(hunt=>visit(env.summarizeHunt(hunt),hunt.segments));
  $('recent-hunts').hidden=false;
  $('recentReports').open=false;
  await env.refreshHuntArchive();
  const rows=recentHuntRows($);
  const labels=rows.map(row=>{
    const bag=row.children.find(el=>el.className==='recentCardParty').children[1];
    assert.equal(bag.children[0].textContent,'Sonia’s bag');
    const [items,pouch]=bag.children[1].children;
    assert.equal(pouch.className,'bagPouch');
    return items.children.filter(item=>item.className==='bagItem').map(item=>item.children.at(-1).textContent);
  });
  assert.deepEqual(labels,[['Ee San Spectral leaf+','Winter scepter'],['No active relic'],['Unrecorded']]);
});

test('all nine Cataclysm families keep distinct local art without a connected game',async()=>{
  const {env}=view();
  env.chrome={storage:{local:{get:async()=>({})}}};
  env.readGameLootIcon=async()=>null;
  const ids=['goblins_club','heavy_dragon_spear','dragonclaw','trident','moon_sword',
    'chillbane','dragon_tongue','blue_dragon_longsword','holy_sword'];
  const images=ids.map(id=>{
    const weapon=env.rankWeapon('sa_san_'+id+'_ppp');
    assert.equal(weapon.icon,id);
    assert.equal(weapon.rank,'Sa San +++');
    const img=env.weaponImage(weapon);
    assert.equal(img.src,'weapon-icons/'+id+'.png');
    return img;
  });
  await new Promise(resolve=>setImmediate(resolve));
  const files=images.map((img,i)=>{
    assert.equal(img.hidden,false);
    assert.equal(img.src,'weapon-icons/'+ids[i]+'.png');
    const bytes=fs.readFileSync('IdleTK-Browser-Meter/'+img.src);
    assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
    return bytes.toString('base64');
  });
  assert.equal(new Set(files).size,9);
});

test('Sonia shows both relic icons in either order and shares inventory art across editions',async()=>{
  const {env}=view(),requests=[];
  env.chrome={storage:{local:{get:async()=>({}),set:async()=>{}}}};
  const png='data:image/png;base64,AAAA';
  env.readGameLootIcon=async id=>{requests.push(id);return png};
  const bag=items=>env.soniaBagBadge(items).children[0].children.map(row=>row.children[0]);
  const first=bag(['sa_san_winter_scepter','sa_san_holy_sword']);
  const second=bag(['holy_sword_ppp','winter_scepter']);
  const copies=bag(['holy_sword','holy_sword']);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,['holy_sword']);
  assert.notEqual(copies[0],copies[1]);
  for(const [winter,holy] of [first,second.reverse()]){
    assert.equal(winter.src,'weapon-icons/winter_scepter.png');
    assert.equal(holy.src,png);
    holy.onload();
    assert.equal(holy.hidden,false);
    assert.equal(holy.className,'bagWeapon');
  }
  assert.deepEqual(copies.map(img=>img.src),[png,png]);
});

test('live timer, normal and minimal loadouts resolve the same second relic',()=>{
  const {env}=view();
  env.rosterClassIcon=()=>'poet.png';
  env.MutationObserver=class{observe(){}};
  env.setInterval=()=>{};
  const create=env.document.createElement;
  env.document.createElement=tag=>({...create(tag),toggleAttribute(){}});
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/weapon-timers.js','utf8'),env);
  const player={name:'Sonia',role:'Player',item:'dark_staff',
    bagReading:'["sa_san_winter_scepter","sa_san_holy_sword"]'};
  const weapons=env.partyWeaponSummary([player],[]);
  const holy=weapons[2];
  assert.equal(holy.slot,'Bag 2');
  const minimal=env.minimalLoadoutMember({...player,weapons});
  assert.equal(minimal.children[3].children[0].src,'weapon-icons/winter_scepter.png');
  for(const image of [minimal.children[4].children[0],
    env.loadoutWeaponLine(holy,player).children[0].children[1],
    env.weaponTimerCard(holy).children[1].children[0]]){
    assert.equal(image.dataset.lootItemId,'holy_sword');
  }
});

test('poet max mana uses equipped capacity and keeps changes across a hunt',()=>{
  const {env}=view();
  const range=env.recordedPoetMana([{mana:{mean:160,cap:11400000}},
    {poetManaRange:[12000000,12500000]}, {mana:{max:40000}}]);
  assert.equal(env.formatPoetMana(range),'11.4M–12.5M');
  assert.equal(env.formatPoetMana(env.recordedPoetMana([{mana:{mean:160,max:40000}}])),'—');
});

test('Recent Hunts shows one reading for each metric on the selected overkill basis', async()=>{
  async function readings(hideOverkill,effectiveDamage){
    const {env,$}=view(new Map([['ledger-hide-overkill',String(hideOverkill)]]));
    const hunt=env.newHuntSummary('damage');
    env.addHuntRow(hunt,env.displayRun({id:'damage|Sonia',hunt:'damage',segment:'damage',actor:'Sonia',role:'Player',
      room:'TK060255',cave:'Dragon 6',weapon:'staff',damage:120,effectiveDamage,archiveSentryOnly:true,
      source:'Capture',sentryRoom:true,duration:10000,date:30000,size:1,huntComplete:true}));
    env.visitHuntSummaries=async visit=>visit(env.summarizeHunt(hunt),hunt.segments);
    env.loadLineupProfiles=async()=>{};
    $('recent-hunts').hidden=false;
    await env.refreshHuntArchive();
    const stage=recentHuntRows($)[0].children[1].children[0];
    const [cast,partyReading]=stage.children;
    const member=cast.children[0].children[0].lastElementChild;
    return [member.children.map(el=>el.textContent),partyReading.children.map(el=>el.textContent)];
  }
  assert.deepEqual(await readings(false,80),[['12','120 damage'],['Sentry · 12 DPS · 120 damage']]);
  assert.deepEqual(await readings(true,80),[['8','80 damage'],['Sentry · 8 DPS · 80 damage']]);
  assert.deepEqual(await readings(true,undefined),[['—','— damage'],['Sentry · — DPS · — damage']]);
});

test('Recent Hunts shows whole-hunt party and member damage when no Sentry room was captured',async()=>{
  for(const capped of [false,true]){
    const {env,$}=view(new Map([['ledger-hide-overkill',String(capped)]]));
    const hunt=env.newHuntSummary('tomb');
    for(const [actor,amount,hp] of [['Sonia',9000,3000],['Ari',1000,1000]]){
      env.addHuntRow(hunt,env.displayRun({id:'tomb|'+actor,hunt:'tomb',segment:'tomb',actor,
        role:actor==='Sonia'?'Player':'warrior',room:'TK004800|',cave:'Tomb',size:2,
        source:'Capture',archiveSentryOnly:true,sentryRoom:false,sentryMs:0,damage:0,effectiveDamage:0,
        standardDamage:amount,effectiveStandardDamage:hp,duration:10000,date:30000,huntComplete:true}));
    }
    env.visitHuntSummaries=async visit=>visit(env.summarizeHunt(hunt),hunt.segments);
    $('recent-hunts').hidden=false;
    env.loadLineupProfiles=async()=>{};
    await env.refreshHuntArchive();
    const stage=recentHuntRows($)[0].children[1].children[0];
    assert.match(stage.children[1].children[0].textContent,capped?/Whole hunt · 400 DPS/:/Whole hunt · 1K DPS/);
    const member=stage.children[0].children[0].children[0].lastElementChild;
    assert.deepEqual(member.children.map(el=>el.textContent),capped?['300','3K damage']:['900','9K damage']);
    assert.equal(env.summarizeHunt(hunt).sentryDps,null);
  }
});

test('recent comparison rows and archived hunts expose the same compact mob debuff breakdown', async()=>{
  const {env,$,capture}=view();
  const hunt=capture('sample',10000,100,1e6,'Dragon 6',2000);
  hunt.segments.get('sample').mobDebuffs={observedMs:1000,anyMs:750,effects:{
    winter_scepter:500,Scourge:750,'Spear Trap · Bleed':300,'Spear Trap · Pin':200,
    'Sect Zap · Drench':100,enchanted_tainted_blade_pp:75,Charm:50}};
  env.visitHuntSummaries=async visit=>visit(env.summarizeHunt(hunt),hunt.segments);
  $('history').hidden=true;$('recent-hunts').hidden=false;
  await env.refreshHuntArchive();
  function verify(strip){
    const [details]=strip.children;
    assert.equal(details.tag,'details');
    const [summary,note,list]=details.children;
    assert.equal(summary.children[1].textContent,'75%');
    assert.match(note.textContent,/Sampled 1s of 2s/);
    const chips=summary.children[3].children;
    assert.deepEqual(chips.map(chip=>[chip.children[0].src||chip.children[0].textContent,chip.children.at(-1).textContent]),[
      ['Scourge','75%'],['weapon-icons/winter_scepter.png','50%'],['weapon-icons/destiny_spear.png','30%'],
      ['weapon-icons/destiny_spear.png','20%'],['weapon-icons/staff_of_elements.png','10%'],
      ['weapon-icons/tainted_blade.png','7.5%'],['Charm','5%']]);
    assert.deepEqual(chips.slice(2,5).map(chip=>chip.children[1].textContent),['Bleed','Pin','Drench']);
    assert.equal(chips[1].children[0].alt,'Winter scepter');
    assert.match(chips[1].title,/Winter scepter · Winter's Spite\n50% uptime on living mobs \(500 ms of 1s sampled\)/);
    assert.match(chips[1].title,/armor/);
    assert.match(chips[2].title,/Destiny spear · Spear Trap · Bleed/);
    assert.match(chips[5].title,/Enchanted Tainted blade\+\+/i);
    assert.deepEqual(list.children[0].children.map(el=>el.textContent),['Scourge','75%','750 ms']);
    assert.deepEqual(list.children[1].children.slice(0,3).map(el=>el.textContent),["Winter scepter · Winter's Spite",'50%','500 ms']);
    assert.match(list.children[1].children[3].textContent,/armor/);
  }
  const [card]=recentHuntRows($);
  verify(card.lastElementChild.children[0]);
  verify($('archiveRecentHunts').children[0].children.at(-1));
  $('history').hidden=false;$('recent-hunts').hidden=true;
  await env.openHuntArchive('dragon 6');
  verify($('archiveCaveHunts').children[0].children.at(-1));
});

test('debuff uptime distinguishes an unsampled hunt from a sampled hunt with no effects',()=>{
  const {env,$}=view(),parent=$('debuffs');
  env.renderMobDebuffs(parent,{ms:1000});
  assert.match(parent.children[0].children[0].textContent,/Unrecorded/);
  env.renderMobDebuffs(parent,{ms:1000,mobDebuffs:{observedMs:1000,anyMs:0,effects:{}}});
  const details=parent.children[1].children[0];
  assert.equal(details.children[0].children[1].textContent,'0%');
  assert.equal(details.children.at(-1).textContent,'No debuffs observed.');
});

test('the visible party leaderboard reranks on each committed hunt and loads missed finishes when reopened', async () => {
  const {env, $, channels, capture} = view();
  const hunts = [], table = $('rankTable'), board = $('hunt-leaderboard');
  let reads = 0;
  env.visitHuntSummaries = async visit => {
    reads++;
    for (const hunt of hunts) visit(env.summarizeHunt(hunt), hunt.segments);
  };
  env.rankHuntCard = h => h.id;
  board.hidden = false;
  $('history').hidden = true;
  $('huntMetric').value = 'dps';
  $('rankOrder').value = 'rank';
  const checkpoint = async data => {
    channels.get('idletk-party-checkpoints').onmessage({data});
    await new Promise(resolve => setImmediate(resolve));
  };
  hunts.push(capture('exact', 1, 100, 1e6, 'Dragon 6', 1200000));
  await checkpoint({changedHunts:['exact'], liveHunt:'exact', finished:false});
  assert.equal(reads, 0);
  await checkpoint({changedHunts:['exact'], liveHunt:null, finished:true});
  assert.deepEqual(table.children, ['exact']);
  hunts.push(capture('under', 2, 999, 1e6, 'Dragon 6', 599999));
  await checkpoint({changedHunts:['under'], liveHunt:null, finished:true});
  assert.equal(reads, 2);
  assert.deepEqual(table.children, ['exact']);
  assert.equal($('rankLatest').hidden, false);
  assert.match($('rankLatestStatus').textContent, /over 15 minutes or fill the XP bar/);
  let opened;
  env.openArchivedHunt = async id => { opened = id; };
  $('rankLatestOpen').onclick();
  assert.equal(opened, 'under');
  hunts.push(capture('imported', 3, 200, 1e6, 'Dragon 6', 1200000));
  await checkpoint({changedHunts:['imported']});
  assert.deepEqual(table.children, ['imported','exact']);
  board.hidden = true;
  hunts.push(capture('latest', 4, 300, 1e6, 'Dragon 6', 1200000));
  await checkpoint({changedHunts:['latest'], liveHunt:null, finished:true});
  assert.equal(reads, 3);
  board.hidden = false;
  env.refreshHuntRanks();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(table.children, ['latest','imported','exact']);
  assert.match($('rankLatestStatus').textContent, /#1 of 3/);
});

test('comparison keeps ranks compact and opens each party once with a separate relic row',()=>{
  const {env}=view();
  const create=env.document.createElement;
  env.document.createElement=tag=>{
    const el=create(tag);
    if(tag==='select')el.add=option=>{el.value??=option.value;el.append(option)};
    return el;
  };
  env.Option=class {constructor(text,value){Object.assign(this,{text,value})}};
  env.window.matchMedia=()=>({matches:false});
  const root=create('section'),notice=create('p');
  const run={id:'one',duration:1800000,ended:1000000,xpRate:500,totalXpRate:500,
    roster:[{name:'Sonia',role:'Player',items:['dark_staff'],bagItems:['winter_scepter'],dps:50}]};
  const basis={leaders:[run]};
  env.renderHuntLeaders(root,run,{withCharms:basis,profiles:new Map()},notice);
  const row=root.children[0].lastElementChild.children[0].children[0];
  assert.equal(row.tag,'details');
  assert.equal(row.children.length,1);
  assert.equal(row.children[0].tag,'summary');
  row.open=true;row.ontoggle();
  row.open=false;row.ontoggle();
  row.open=true;row.ontoggle();
  assert.equal(row.children.length,2);
  const party=row.children[1];
  assert.equal(party.children[0].className,'huntMember');
  assert.equal(party.children[1].className,'partyRelics');
  assert.equal(party.children[1].lastElementChild.className,'soniaBag');
});

test('party leaderboard cards retain the absolute XP/hour with charms for every score basis', async () => {
  const {env,$,capture}=view();
  const hunt=capture('party',1,1000,2e6,'Dragon 6',1200000);
  const segment=hunt.segments.get('party');
  Object.assign(segment,{xp:200,charmXp:40});
  env.visitHuntSummaries=async visit=>visit(env.summarizeHunt(hunt),hunt.segments);
  env.renderHuntParty=()=>{};
  $('huntMetric').value='rate';$('huntBasis').value='raw';$('rankIncludeCharms').checked=true;
  $('rankOrder').value='rank';
  function readings(){
    const [head,details]=$('rankTable').children[0].children;
    details.open=true;
    details.didToggle();
    const facts=details.children[1].children[0];
    const [score,label]=head.children[2].children;
    return [[label.textContent,score.textContent],...facts.children.map(pair=>pair.children.map(el=>el.textContent))];
  }
  const totals=()=>readings().filter(([label])=>label==='XP/hour with charms');
  await env.loadHuntRanks();
  assert.equal($('rankTable').children[0].children[1].children.length,1);
  assert.deepEqual(totals(),[['XP/hour with charms','600']]);
  assert.deepEqual(readings()[0],totals()[0]);
  $('huntMetric').value='dps';$('huntMetric').onchange();
  assert.deepEqual(totals(),[['XP/hour with charms','600']]);
  assert.match($('rankLatestStatus').textContent,/XP\/hour with charms · 600/);
  $('huntMetric').value='rate';$('huntBasis').value='mana';$('huntMetric').onchange();
  assert.deepEqual(totals(),[['XP/hour with charms','600']]);
  assert.deepEqual(readings()[0],['XP/hour with charms / 1M mana','300']);
  $('rankIncludeCharms').checked=false;$('rankIncludeCharms').onchange();
  assert.deepEqual(totals(),[['XP/hour with charms','600']]);
  assert.deepEqual(readings()[0],['XP/hour without charms / 1M mana','240']);
  $('huntMetric').value='sentryMs';$('huntMetric').onchange();
  for(const [xp,expected] of [[200,'600'],[0,'0'],[undefined,'—']]){
    Object.assign(segment,{xp,charmXp:undefined});
    await env.loadHuntRanks();
    assert.deepEqual(totals(),[['XP/hour with charms',expected]]);
  }
});

test('party standings rank whole-hunt DPS, Sentry DPS and XP/hour independently', async () => {
  const {env,$,capture}=view();
  const sentry=capture('sentry',2,120000,1e6,'Dragon 6',600000);
  const allRooms=capture('all rooms',1,60000,1e6,'Dragon 6',600000);
  const tied=capture('tie',3,90000,1e6,'Dragon 6',600000);
  const legacy=capture('legacy',4,180000,1e6,'Dragon 6',600000);
  for(const [h,outside,xp] of [[sentry,0,10],[allRooms,300000,20],[tied,30000,30],[legacy,null,100]]){
    h.segments.get(h.id).xp=xp;
    env.addHuntRow(h,{segment:'other',actor:'Sonia',role:'Player',source:'Capture',weapon:'staff',
      room:'ordinary',sentryRoom:false,archiveSentryOnly:true,duration:600000,damage:0,standardDamage:outside,xp:0,
      mana:{capMean:3e6,ms:600000}});
  }
  env.visitHuntSummaries=async visit=>[allRooms,sentry,tied,legacy].forEach(h=>visit(env.summarizeHunt(h),h.segments));
  env.rankHuntCard=(h,rank,metric,weighted)=>[rank,h.id,env.huntScore(h,metric,weighted)];
  $('rankIncludeCharms').checked=true;
  $('huntMetric').value='rate';$('rankOrder').value='rank';
  await env.loadHuntRanks();
  const rows=()=>$('rankTable').children;
  assert.deepEqual(rows().map(r=>r[1]),['legacy','tie','all rooms','sentry']);
  $('huntMetric').value='dps';$('huntMetric').onchange();
  assert.deepEqual(rows()[0],[1,'legacy',300]);
  $('huntMetric').value='totalDps';$('huntMetric').onchange();
  assert.deepEqual(rows(),[[1,'all rooms',300],[2,'tie',100],[2,'sentry',100]]);
  assert.match($('rankLatestStatus').textContent,/Total DPS was unrecorded/);
  assert.match($('rankExplanation').textContent,/across all rooms/);
  $('rankOrder').value='date';$('rankOrder').onchange();
  assert.deepEqual(rows().map(r=>r.slice(0,2)),[[2,'tie'],[2,'sentry'],[1,'all rooms']]);
  $('huntBasis').value='mana';$('huntBasis').onchange();
  assert.deepEqual(rows(),[[1,'all rooms',150],[2,'tie',50],[2,'sentry',50]]);
});

test('Top 10 characters reads only hunts that match all four Best Hunts filters',async()=>{
  const {env,$}=view();
  const context={cave:'Dragon 6',party:'4',mana:{low:30e6,high:30e6},vita:{low:13e6,high:13e6}};
  env.sampleHunts=[
    {id:'matching',context},
    {id:'other-cave',context:{...context,cave:'Dragon 5'}},
    {id:'other-party',context:{...context,party:'clan'}},
    {id:'other-mana',context:{...context,mana:{low:40e6,high:40e6}}},
    {id:'other-vita',context:{...context,vita:null}}
  ];
  env.sampleFilters={cave:'dragon 6',party:'4',mana:{low:29e6,high:31e6},vita:{low:12e6,high:14e6}};
  vm.runInContext('rankedHunts=sampleHunts; bestHuntFilters={read:()=>sampleFilters};',env);
  let requested;
  env.recentCharacterRanks=async ids=>{requested=Array.from(ids);return []};
  $('recentCharacterRanks').open=true;
  await env.refreshCharacterRanks();
  assert.deepEqual(requested,['matching']);
  assert.equal($('recentCharacterTable').hidden,true);
  assert.match($('recentCharacterStatus').textContent,/No matching completed hunts/);
});

test('latest completed hunt stays accessible past page one and explains missing ranking measurements', async () => {
  const {env, $, capture} = view();
  const hunts = Array.from({length:32}, (_,i) => capture('hunt-'+i, i+1, 3300-i*100, 1e6, 'Dragon 6', 1200000));
  const latest = hunts.at(-1);
  const segment = [...latest.segments.values()][0];
  segment.xp = 320;
  delete segment.mana;
  const active = capture('active', 33, 4000, 1e6, 'Dragon 6', 1200000);
  active.complete = false;
  env.visitHuntSummaries = async visit => [active, ...hunts.toReversed()].forEach(h => visit(env.summarizeHunt(h),h.segments));
  env.rankHuntCard = h => h.id;
  $('huntMetric').value = 'dps';
  $('rankOrder').value = 'rank';
  await env.loadHuntRanks();
  assert.equal($('rankTable').children.length, 30);
  assert.ok(!$('rankTable').children.includes(latest.id));
  assert.match($('rankLatestStatus').textContent, /#32 of 32/);
  $('huntBasis').value = 'mana';
  $('huntBasis').onchange();
  assert.match($('rankLatestStatus').textContent, /mana coverage/i);
  $('huntBasis').value = 'raw';
  $('huntMetric').value = 'xp';
  $('huntMetric').onchange();
  assert.match($('rankLatestStatus').textContent, /charm bonus/i);
  $('rankIncludeCharms').checked = true;
  $('rankIncludeCharms').onchange();
  assert.match($('rankLatestStatus').textContent, /#1 of 1/);
  latest.excluded = true;
  await env.loadHuntRanks();
  assert.match($('rankLatestStatus').textContent, /Tiger Palace/);
  env.visitHuntSummaries = async visit => visit(env.summarizeHunt(active),active.segments);
  await env.loadHuntRanks();
  assert.equal($('rankLatest').hidden, true);
});

test('cave route renders standing lineups, sorts by both DPS metrics and reranks after a saved hunt', async () => {
  const {env, $, channels, capture} = view();
  const hunts = [
    capture('a', 1000000, 120000, 4e6, 'Dragon 6',1000000),
    capture('b', 2000000, 60000, 1e6, 'Dragon 6',1000000),
    capture('c', 3000000, 150000, 2e6, 'Dragon 5',1000000)
  ];
  Object.assign(hunts[0].segments.get('a'), {xp:2000, charmXp:1000});
  Object.assign(hunts[1].segments.get('b'), {xp:3000, charmXp:2000});
  env.visitHuntSummaries = async visit => hunts.forEach(h => visit(env.summarizeHunt(h),h.segments));
  await env.openHuntArchive();
  assert.equal($('archiveCaves').children.length, 2);
  assert.equal($('archiveCavePanel').hidden, true);
  const recent = () => $('archiveRecentHunts').children;
  assert.equal(recent().length, 0);
  $('history').hidden = true;
  $('recent-hunts').hidden = false;
  await env.refreshHuntArchive();
  const meta = card => card.children[0].children[0].children;
  assert.equal(recent().length, 1);
  assert.equal(meta(recent()[0])[0].textContent, 'Dragon 5');
  hunts.push(capture('d', 4000000, 180000, 3e6, 'Dragon 6',1000000));
  channels.get('idletk-party-checkpoints').onmessage({data:{finished:true}});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal($('recentCaveTitle').textContent, 'Last 3 hunts in Dragon 6');
  assert.equal(meta(recent()[0])[2].textContent, 'Cave DPS rank #1 of 3');
  assert.equal(meta(recent()[1])[2].textContent, 'Cave DPS rank #3 of 3');
  const dragonMember = recent()[1].children[1].children[0].children[0].children[1].children[0].children[1];
  assert.deepEqual(dragonMember.children.map(label => label.textContent), ['Party #1', 'Own #3/3']);
  const scores = recent()[1].children[4].children[1].children[2].children;
  assert.deepEqual(scores.map(row => row.children.map(cell => cell.textContent)),
    [['Sonia','36','36','#3'], ['Ari','24','24','#3']]);
  const stage=recent()[0].children[1].children[0],stages=stage.children[0].children;
  assert.deepEqual(stages.map(item => item.className), ['archiveMonster', 'archiveParty']);
  assert.equal(stages[0].children[0].src, 'data:image/png;base64,monster');
  assert.match(stage.style['--cave-ground'],/terrain/);
  const trends=recent()[1].children[2].children[1].children[1].children;
  assert.deepEqual(trends.map(block=>block.children[3].textContent),['−50%','+100%','+50%','0%']);
  assert.deepEqual(trends.slice(0,2).map(block=>block.children[2].textContent),['120','30']);
  assert.equal(trends[2].children[2].textContent,'7.2K');
  assert.deepEqual(stages[1].children.map(member => member.children[0].children[0].portrait),
    ['data:image/png;base64,Sonia', 'data:image/png;base64,Ari']);
  for (const member of stages[1].children) {
    const avatar = member.children[0].children[0];
    assert.deepEqual([avatar.align,avatar.bag], ['bottom',false]);
  }

  $('history').hidden = false;
  $('recent-hunts').hidden = true;
  await env.openHuntArchive($('archiveCaves').children[1].href.split('/')[1]);
  assert.equal($('archiveCaveTitle').textContent, 'Dragon 6');
  const cards = $('archiveCaveHunts').children;
  const cardTrends = card => card.children[2].children[1].children[1].children;
  const listDps = () => $('archiveCaveHunts').children.map(card => cardTrends(card)[0].children[1].textContent);
  assert.deepEqual(listDps(), ['180', '120', '60']);
  assert.deepEqual(cardTrends(cards[2]).slice(2).map(block => block.children[0].textContent),
    ['XP/hour with charms', 'XP/hour without charms']);
  assert.deepEqual(cards.map(card => cardTrends(card)[2].children[1].title), [undefined,'7200','10800']);
  assert.deepEqual(cards.map(card => cardTrends(card)[3].children[1].title), [undefined,'3600','3600']);
  assert.equal(cardTrends(cards[0])[2].children[1].textContent,'—');
  const pastRuns = cards[2].children[2].children.find(child => child.className === 'archivePastRuns');
  const [head, body] = pastRuns.children[1].children[0].children;
  assert.deepEqual(head.children[0].children.slice(-2).map(cell=>cell.textContent),['XP/hour with charms','XP/hour without charms']);
  assert.deepEqual(body.children[0].children.slice(-2).map(cell=>cell.textContent),['7200','3600']);
  $('archiveHuntSort').onchange({target:{value:'sentryDpsPerMana'}});
  assert.deepEqual(listDps(), ['180', '60', '120']);

  hunts.push(capture('e', 5000000, 240000, 2e6, 'Dragon 6',1000000));
  channels.get('idletk-party-checkpoints').onmessage({data:{finished:true}});
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(listDps(), ['240','180', '60', '120']);
});

test('the cave selector switches both recent lists and remembers the choice when the archive reopens', async () => {
  const preferences = new Map();
  function open() {
    const {env,$,capture} = view(preferences);
    const hunts = ['Dragon 6','Dragon 5','Dragon 6','Dragon 5','Dragon 6'].map((cave,i) =>
      capture('hunt-'+i,(i+1)*2000,100,1e6,cave));
    let reads = 0;
    env.visitHuntSummaries = async visit => {
      reads++;
      hunts.forEach(hunt => visit(env.summarizeHunt(hunt),hunt.segments));
    };
    $('history').hidden = true;
    $('recent-hunts').hidden = false;
    const comparison = () => recentHuntRows($)
      .map(row => row.children[0].children[0].children[0].textContent);
    const reports = () => $('archiveRecentHunts').children.map(card => card.children[0].children[0].children[0].textContent);
    return {env,$,hunts,comparison,reports,reads:() => reads};
  }
  const page = open();
  await page.env.refreshHuntArchive();
  const same = ['Dragon 6','Dragon 6','Dragon 6'];
  const all = ['Dragon 6','Dragon 5','Dragon 6','Dragon 5','Dragon 6'];
  assert.deepEqual(page.comparison(),same);
  assert.deepEqual(page.reports(),same);
  page.$('recentReports').open = false;
  page.$('recentScope').value = 'all';
  page.$('recentScope').onchange();
  assert.deepEqual(page.comparison(),all);
  assert.deepEqual(page.reports(),[]);
  assert.equal(page.$('recentCaveTitle').textContent,'Last 5 hunts across all caves');
  page.$('recentReports').open = true;
  page.$('recentReports').ontoggle();
  assert.deepEqual(page.reports(),all);
  assert.equal(page.reads(),1);

  const reopened = open();
  await reopened.env.refreshHuntArchive();
  assert.equal(reopened.$('recentScope').value,'all');
  assert.deepEqual(reopened.reports(),all);
  reopened.$('recentScope').value = 'cave';
  reopened.$('recentScope').onchange();
  assert.deepEqual(reopened.comparison(),same);
  assert.deepEqual(reopened.reports(),same);

  const mixed = reopened.hunts.at(-1);
  mixed.segments.set('other-cave',{...mixed.segments.get(mixed.id),cave:'Dragon 5'});
  await reopened.env.refreshHuntArchive();
  assert.equal(reopened.$('recentScopeCave').disabled,true);
  assert.equal(reopened.$('recentScope').value,'all');
  assert.equal(reopened.reports()[0],'Dragon 6 / Dragon 5');
  reopened.hunts.pop();
  await reopened.env.refreshHuntArchive();
  assert.equal(reopened.$('recentScopeCave').disabled,false);
  assert.equal(reopened.$('recentScope').value,'cave');
  assert.deepEqual(reopened.reports(),['Dragon 5','Dragon 5']);
});

test('a saved matched expectation and simulator forecast compare against their own observed totals', async () => {
  const {env,$,capture}=view();
  const hunt=capture('b',120000,3600,1e6,'Dragon 6',60000);
  env.visitHuntSummaries=async visit=>visit(env.summarizeHunt(hunt),hunt.segments);
  env.tierRecord=async()=>({report:{schema:12,completed:true,ended:120000,total:3600,damageMs:60000,duration:60000,
    expected:50,partyHunts:3,simCheck:{version:1,groups:[{actor:'Ari',ms:60000,actual:9,expected:10,basis:'Saved forecast'}]}}});
  env.reviewSimHunt=()=>{throw Error('Current forecast should be reused')};
  $('history').hidden=true;$('recent-hunts').hidden=false;
  await env.refreshHuntArchive();await new Promise(resolve=>setImmediate(resolve));
  const [party,theory]=$('archiveRecentHunts').children[0].children[3].children;
  assert.equal(party.children[1].textContent,'20% above');
  assert.match(party.children.at(-1).textContent,/3 prior hunts/);
  assert.equal(theory.children[1].textContent,'10% below');
  assert.match(theory.children.at(-1).textContent,/Ari.*saved forecast/);
});

test('Hunt Archive lists the fastest completed hunts across caves by full-hunt kill XP/hour', async () => {
  const {env,$,capture}=view(), hunts=[];
  function add(id,date,duration,xp,cave='Dragon 6'){
    const hunt=capture(id,date,100,1e6,cave,duration);
    hunt.segments.get(id).xp=xp;
    hunts.push(hunt);
    return hunt;
  }
  env.visitHuntSummaries=async visit=>hunts.forEach(h=>visit(env.summarizeHunt(h),h.segments));
  await env.openHuntArchive();
  assert.equal($('archiveXpLeaders').hidden,true);
  add('legacy',10,1200000,undefined);
  add('active',11,1200000,10000).complete=false;
  add('palace',12,1200000,10000,'Tiger Palace').excluded=true;
  add('no time',13,0,10000);
  await env.refreshHuntArchive();
  assert.equal($('archiveXpEmpty').hidden,false);
  assert.equal($('archiveXpTable').hidden,true);

  add('no kills',14,1200000,0);
  await env.refreshHuntArchive();
  assert.equal($('archiveXpRows').children[0].children[2].textContent,'0');
  add('more total',15,2400000,120);
  add('fast/old',16,1200000,90,'Dragon 5').segments.get('fast/old').charmXp=80;
  add('fast new',17,1200000,90);
  add('lower',18,1200000,30);
  add('lowest',19,1200000,5);
  await env.refreshHuntArchive();
  assert.equal($('archiveXpTable').hidden,false);
  assert.equal($('archiveXpEmpty').hidden,true);
  const rows=$('archiveXpRows').children.map(row=>row.children);
  assert.deepEqual(rows.map(cells=>cells[0].textContent),['#1','#1','#3','#4','#5']);
  assert.deepEqual(rows.map(cells=>cells[1].children[0].href),
    ['fast new','fast/old','more total','lower','lowest'].map(id=>'#history/hunt/'+encodeURIComponent(id)));
  assert.deepEqual(rows[1].slice(2).map(cell=>cell.textContent),['270','90','20m 0s','20m 0s']);
  assert.deepEqual(rows[2].slice(2).map(cell=>cell.textContent),['180','120','40m 0s','40m 0s']);
  assert.deepEqual(rows[1].slice(2,4).map(cell=>cell.title),['270','90']);
});

test('Recent hunts highlights the selected all-time ranks alongside the latest hunt and up to nine prior runs', async () => {
  const {env,$,capture}=view();
  $('history').hidden=true;$('recent-hunts').hidden=false;
  const archiveHtml=fs.readFileSync('IdleTK-Browser-Meter/archive.html','utf8');
  assert.doesNotMatch(archiveHtml,/id="(?:recentRecap|recentJump|recapTitle)"/);
  assert.match(archiveHtml,/<h3 id="recapRunsTitle">Compare hunts<\/h3>/);
  const charmInput=archiveHtml.match(/<input\b[^>]*\bid="recentIncludeCharms"[^>]*>/)[0];
  $('recentIncludeCharms').checked=/\schecked(?:\s|>)/.test(charmInput);
  const hunts=[];
  env.visitHuntSummaries=async visit=>{
    for(const [hunt,metrics] of hunts)visit({...env.summarizeHunt(hunt),...metrics},hunt.segments);
  };
  function add(id,date,cave,dps,xp,rate,cap,extra={}){
    const hunt=capture(id,date*1800000,dps*1200,cap,cave,1200000);
    if(id==='old')hunt.members.set('Mina',new Set());
    hunts.push([hunt,{xp,rate,rankXp:xp,rankRate:rate,...extra}]);
  }
  env.loadLineupProfiles=async (rosters,profiles)=>{
    if(rosters.some(members=>members.some(m=>m.name==='Mina')))
      profiles.set('Mina',{portrait:'data:image/png;base64,Mina'});
  };
  await env.refreshHuntArchive();
  assert.equal($('recentStatus').hidden,false);
  assert.equal($('recentScopeCave').disabled,true);
  assert.equal($('recapRuns').hidden,true);
  add('old',1,'Dragon 6',150,50,40,2e6);
  add('other',2,'Dragon 5',90,300,100,1e6);
  for(let i=3;i<=8;i++)add('filler-'+i,i,'Dragon 6',1,1,1,1e6);
  add('charmed',9,'Dragon 6',80,400,400,4e6,{rankXp:10,rankRate:10});
  add('legacy',10,'Dragon 6',70,500,500,0,{rankXp:null,rankRate:null});
  add('efficient',11,'Dragon 6',75,70,95,.5e6);
  add('tied',12,'Dragon 6',75,60,60,1e6);
  add('short',13,'Dragon 6',900,900,900,1e6,{ms:599999,confirmedSentryMs:0});
  add('active',14,'Dragon 5',999,999,999,1e6,{complete:false});
  add('palace',15,'Tiger Palace',888,888,888,1e6,{excluded:true,complete:false});
  await env.refreshHuntArchive();
  assert.equal($('archiveRecentHunts').children.length,5);
  assert.equal($('recentScope').value,'cave');
  assert.equal($('recentScopeCave').textContent,'Same cave · Dragon 6');
  $('recentScope').value='all';$('recentScope').onchange();
  env.openArchivedHunt=async id=>{env.opened=id};
  const rows=()=>recentHuntRows($);
  const difference=()=>$('recapRunRows').children.find(row=>row.className==='recentDifference');
  function huntId(row){
    row.children[0].children[0].onclick();
    return env.opened;
  }
  function winners(){
    return rows().filter(row=>row.children[0].children.at(-1).textContent.startsWith('All-time #'))
      .sort((a,b)=>a.children[0].children.at(-1).textContent.localeCompare(b.children[0].children.at(-1).textContent))
      .map(huntId);
  }
  assert.equal($('recapRuns').hidden,false);
  assert.equal($('recentMetric').value,'rate');
  assert.deepEqual(winners(),['legacy','charmed','other']);
  assert.equal(huntId(rows()[0]),'short');
  assert.equal($('recentLatestHunt').firstElementChild.className,'recentLatest');
  assert.deepEqual($('recapRunRows').children.slice(0,2).map(row=>row.className),['recentDifference','recentWinner']);
  assert.equal(difference().children[0].children[0].textContent,'This hunt − all-time #1');
  assert.deepEqual(difference().lastElementChild.children.slice(-3).map(metric=>metric.lastElementChild.textContent),['+400','+400','—']);
  $('recentMetric').value='dps';$('recentMetric').onchange();
  assert.equal(rows()[0].children[0].children[2].textContent,'Latest hunt');
  assert.equal(rows()[1].children[0].children[2].textContent,'Cave best');
  assert.deepEqual(rows().map(huntId),['short','old','other','charmed','tied','efficient','legacy',
    'filler-8','filler-7','filler-6','filler-5','filler-4']);
  const old=rows()[1],figures=old.children[1].children[0].children[0].children[0].children;
  assert.deepEqual(figures.map(figure=>[figure.children[1].textContent,figure.children[0].children[0].align]),
    [['Sonia','bottom'],['#1 Ari','bottom'],['Mina','bottom']]);
  assert.equal(figures[2].children[0].children[0].portrait,'data:image/png;base64,Mina');
  const xpCells=id=>rows().find(row=>huntId(row)===id).children[2].children.find(el=>el.tag==='dl').children.slice(2,5).map(metric=>metric.lastElementChild.textContent);
  $('recentBasis').value='raw';$('recentMetric').value='rate';$('recentMetric').onchange();
  assert.deepEqual(winners(),['legacy','charmed','other']);
  assert.deepEqual(xpCells('legacy'),['500','500','—']);
  assert.deepEqual(xpCells('charmed'),['400','400','10']);
  $('recentIncludeCharms').checked=false;$('recentIncludeCharms').onchange();
  assert.deepEqual(xpCells('legacy'),['—','500','—']);
  assert.deepEqual(xpCells('charmed'),['10','400','10']);
  const rankings=[
    ['raw','dps',['old','other','charmed']],['raw','xp',['other','efficient','tied']],
    ['raw','rate',['other','efficient','tied']],['mana','dps',['efficient','other','tied']],
    ['raw','totalDps',['old','other','charmed']],['mana','totalDps',['efficient','other','tied']],
    ['mana','xp',['other','efficient','tied']],['mana','rate',['efficient','other','tied']]
  ];
  for(const [basis,metric,expected] of rankings){
    $('recentBasis').value=basis;$('recentMetric').value=metric;$('recentMetric').onchange();
    assert.deepEqual(winners(),expected);
    assert.deepEqual(rows().slice(0,4).map(huntId),['short',...expected]);
  }
  $('recentScope').value='cave';$('recentScope').onchange();
  const recent=$('archiveRecentHunts').children;
  $('recentBasis').value='raw';$('recentMetric').value='dps';$('recentBasis').onchange();
  assert.deepEqual(winners(),['old','charmed','tied']);
  $('recentIncludeCharms').checked=true;$('recentIncludeCharms').onchange();
  $('recentMetric').value='xp';$('recentMetric').onchange();
  assert.deepEqual(winners(),['legacy','charmed','efficient']);
  $('recentBasis').value='mana';$('recentBasis').onchange();
  assert.deepEqual(winners(),['efficient','charmed','tied']);
  assert.equal($('archiveRecentHunts').children,recent);
  add('latest-and-first',16,'Dragon 6',1000,1000,1000,1e6);
  await env.refreshHuntArchive();
  assert.equal(rows()[0].className,'recentWinner recentLatest');
  assert.deepEqual(rows()[0].children[0].children.slice(2).map(label=>label.textContent),['Latest hunt','Cave best','All-time #1']);
  assert.equal(rows().filter(row=>huntId(row)==='latest-and-first').length,1);
  assert.equal(difference().children[0].children[0].textContent,'This hunt − all-time #2');
  assert.equal(difference().lastElementChild.children[2].lastElementChild.textContent,'+860');

  // Keep the cave record even when the global winners and recent window omit it.
  $('recentScope').value='all';$('recentScope').onchange();
  $('recentBasis').value='raw';$('recentMetric').value='dps';
  for(let i=1;i<=3;i++)add('global-'+i,16+i,'Dragon 5',2000+i,1,1,1e6);
  for(let i=20;i<=30;i++)add('new-'+i,i,'Dragon 6',1,1,1,1e6);
  await env.refreshHuntArchive();
  assert.deepEqual(winners(),['global-3','global-2','global-1']);
  assert.deepEqual(rows().map(huntId),['new-30','global-3','global-2','global-1','latest-and-first','new-29','new-28','new-27','new-26','new-25',
    'new-24','new-23','new-22','new-21']);
  assert.equal(rows()[4].children[0].children.at(-1).textContent,'Cave best');

  add('first-in-cave',31,'Dragon 4',3000,1,1,1e6,{ms:599999,confirmedSentryMs:0});
  await env.refreshHuntArchive();
  assert.deepEqual(rows().map(huntId),['first-in-cave','global-3','global-2','global-1','new-30','new-29','new-28','new-27','new-26','new-25',
    'new-24','new-23','new-22']);
  assert.ok(rows().every(row=>row.children[0].children.every(label=>label.textContent!=='Cave best')));
});

test('podium XP/hour and table sorting use compact magnitudes',()=>{
  const {env,$}=view();
  env.renderRecentPodium({id:'trillions',roster:[],rate:29184189234206.3,caveName:'Dragon 6'},2,'rate',false,true,'cave');
  assert.equal($('podiumResult').textContent,'29.2T XP/hour · With charms · Dragon 6');
  for(const [number,label] of [[0,'0'],[32.3,'32.3'],[-12345,'-12.3K'],[999999,'1M'],[32.3e9,'32.3B'],[32.3e12,'32.3T'],[1e15,'1Qa']]){
    assert.equal(env.meterNumber(number),label);
  }
  assert.equal(env.sortableValue('29.2T'),29.2e12);
  assert.equal(env.sortableValue('−12.3K'),-12300);
});

test('Recent Hunts celebrates the focused hunt’s qualifying placement and plays the level-up sound once',async()=>{
  const preferences=new Map(), {env,$,capture}=view(preferences);
  $('history').hidden=true;$('recent-hunts').hidden=false;$('recentMetric').value='dps';
  const hunts=[], sounds=[];
  const add=(id,damage,duration=1200000)=>hunts.push(capture(id,(hunts.length+1)*900000,damage,1e6,'Dragon 6',duration));
  env.visitHuntSummaries=async visit=>hunts.forEach(h=>visit(env.summarizeHunt(h),h.segments));
  let blocked=false;
  env.Audio=class {
    constructor(src){this.src=src}
    async play(){if(blocked)throw new Error('User gesture required');sounds.push(this.src)}
  };
  const refresh=async()=>{await env.refreshHuntArchive();await new Promise(resolve=>setImmediate(resolve))};
  env.podiumVisibility(true);
  for(const [id,damage,rank] of [['gold',900,1],['silver',600,2],['bronze',300,3]]){
    add(id,damage);await refresh();
    assert.equal($('recentPodium').hidden,false);
    assert.equal($('podiumPlace').textContent,'All-time #'+rank);
    assert.equal($('podiumCongrats').textContent,'Congrats, Sonia!');
    assert.match($('podiumResult').textContent,/Sentry DPS · Dragon 6/);
    assert.equal(preferences.get('ledger-podium-chime:'+id),'1');
  }
  await refresh();
  assert.deepEqual(sounds,Array(3).fill('celebration/level-up.wav'));
  add('fourth',100);await refresh();assert.equal($('recentPodium').hidden,true);
  add('short',9000,599999);await refresh();assert.equal($('recentPodium').hidden,true);
  assert.equal(sounds.length,3);
  add('tie',300);blocked=true;await refresh();
  assert.equal($('podiumPlace').textContent,'All-time #3');assert.equal($('podiumPlay').hidden,false);
  assert.equal(preferences.has('ledger-podium-chime:tie'),false);
  blocked=false;await $('podiumPlay').onclick();await refresh();
  assert.equal($('podiumPlay').hidden,true);assert.equal(sounds.length,4);
  // Reopen the older hunt now sharing third from outside the three displayed winners.
  vm.runInContext("recentHuntId='bronze'",env);await refresh();
  assert.equal($('podiumPlace').textContent,'All-time #3');
  assert.equal(recentHuntRows($)[0].children[0].children.at(-1).textContent,'All-time #3');
  assert.equal(sounds.length,4);
});

test('Recent Hunts compares tied records to a distinct hunt and explains a missing benchmark',async()=>{
  const {env,$,capture}=view();
  $('history').hidden=true;$('recent-hunts').hidden=false;$('recentMetric').value='dps';
  const hunts=[capture('older',900000,60000,1e6,'Dragon 6',1200000)];
  env.visitHuntSummaries=async visit=>hunts.forEach(hunt=>visit(env.summarizeHunt(hunt),hunt.segments));
  const difference=()=>$('recapRunRows').children.find(row=>row.className==='recentDifference');
  await env.refreshHuntArchive();
  assert.equal(difference(),undefined);
  assert.equal($('recentRankStatus').hidden,false);
  assert.match($('recentRankStatus').textContent,/only qualifying hunt/);
  hunts.push(capture('latest',1800000,60000,1e6,'Dragon 6',1200000));
  await env.refreshHuntArchive();
  assert.equal($('recentRankStatus').hidden,true);
  assert.equal(difference().children[0].children[0].textContent,'This hunt − all-time #1');
  assert.equal(difference().lastElementChild.children[0].lastElementChild.textContent,'0');
  assert.equal(difference().lastElementChild.children[0].lastElementChild.dataset.direction,'even');
  assert.equal(recentHuntRows($).length,2);
});

test('paired hunts use one party clock and distinguish whole-hunt procs, Sentry skills and legacy readings',()=>{
  const {env}=view();
  const build=(id,ms,scale,legacy=false)=>{
    const h=env.pairHuntEvidence(id);
    const base={source:'Capture',hunt:id,archiveSentryOnly:true,room:'TK060255',cave:'Dragon 6',
      date:900000,started:1,duration:ms,size:2,lineup:'Ari',huntComplete:true};
    const p={damage:30*scale,casts:3*scale};
    h.add({...base,segment:'s',actor:'Sonia',role:'Player',sentryRoom:true,xp:100,kills:5,damage:60*scale,
      stats:{skills:{Strike:{damage:60*scale,hits:6*scale}},procs:legacy?{natural:p}:{natural:p,'natural|winter_scepter':p}}});
    h.add({...base,segment:'s',actor:'Ari',role:'Mage',sentryRoom:true,xp:100,kills:5,damage:0,
      stats:{skills:{},procs:{}}});
    h.add({...base,segment:'o',actor:'Sonia',role:'Player',lineup:'',sentryRoom:false,xp:50,kills:2,
      standardDamage:120*scale,damage:0,weaponStats:{procs:{'natural|winter_scepter':{damage:90*scale,casts:3*scale}}}});
    return h.finish();
  };
  const a=build('a',60000,1),b=build('b',120000,2,true);
  assert.equal(a.kills,7);assert.equal(a.hunt.xp,150);assert.equal(a.hunt.ms,120000);
  assert.equal(a.members.get('Sonia').whole,180);assert.equal(a.hunt.standardDps,1.5);
  const [proc]=env.pairSourceRows(a,b,'procs'),[all]=env.pairSourceRows(a,b,'wholeProcs');
  assert.match(proc.label,/Sonia · All weapons · natural/);
  assert.equal(proc.a.count,3);assert.equal(proc.b.count,6);assert.equal(proc.a.dps,.5);
  assert.equal(proc.delta,0);assert.equal(proc.b.perMin,3);
  assert.equal(all.a.dps,1);assert.equal(all.b.dps,1);assert.equal(all.a.count,6);
  const [skill]=env.pairSourceRows(a,b,'skills');
  assert.equal(skill.label,'Sonia · Strike');assert.equal(skill.a.dps,1);assert.equal(skill.delta,0);
  b.members.get('Sonia').procs.known=false;
  assert.equal(env.pairSourceRows(a,b,'procs')[0].b.count,null);
  assert.equal(env.pairSourceRows(a,b,'procs')[0].delta,null);
});

test('Recent hunts compares each recruit’s Sentry DPS by position and compares Sonia with Sonia', async () => {
  const {env,$}=view();
  $('recentMetric').value='dps';
  $('history').hidden=true;
  $('recent-hunts').hidden=false;
  function captureParty(id,date,party){
    const hunt=env.newHuntSummary(id),duration=1200000;
    for(const [actor,dps] of party){
      if(dps===null){
        hunt.members.set(actor,new Set());
        continue;
      }
      env.addHuntRow(hunt,{id:id+'|'+actor,hunt:id,segment:id,actor,role:actor==='Sonia'?'Player':'Mage',
        cave:'Dragon 6',room:'TK060255',source:'Capture',archiveSentryOnly:true,sentryRoom:true,
        duration,date,size:party.length,huntComplete:true,damage:dps*duration/1000});
    }
    return hunt;
  }
  const hunts=[
    captureParty('latest',2700000,[['Sonia',10],['Beck',65],['Ari',100],['Cora',40],['Zero',0]]),
    captureParty('prior',1800000,[['Sonia',20],['Ari',75],['Beck',120],['Dara',40],['Rey',3],['Zero',0],['Mina',null]]),
    captureParty('shorter-party',900000,[['Ari',0],['Zara',80]])
  ];
  env.visitHuntSummaries=async visit=>hunts.forEach(hunt=>visit(env.summarizeHunt(hunt),hunt.segments));
  env.loadLineupProfiles=async()=>{};
  await env.refreshHuntArchive();
  const [current,prior,shorter]=recentHuntRows($).map(row=>
    row.children.find(el=>el.className==='recentCardParty').children[0].children[0].children[0].children
      .map(figure=>figure.children[1]));
  function scores(captions){
    return captions.map(caption=>[caption.textContent,caption.children[0].textContent,caption.children[0].className]);
  }
  assert.deepEqual(scores(current),[
    ['Sonia','10','recentMemberDps'],['#1 Ari','100','recentMemberDps'],['#2 Beck','65','recentMemberDps'],
    ['#3 Cora','40','recentMemberDps'],['#4 Zero','0','recentMemberDps']
  ]);
  assert.deepEqual(scores(prior),[
    ['Sonia','▲ 20','recentMemberDps above'],['#1 Beck','▲ 120','recentMemberDps above'],['#2 Ari','▲ 75','recentMemberDps above'],
    ['#3 Dara','40','recentMemberDps'],['#4 Rey','▲ 3','recentMemberDps above'],['#5 Zero','0','recentMemberDps'],
    ['Mina','—','recentMemberDps']
  ]);
  assert.deepEqual(scores(shorter),[['#1 Zara','▼ 80','recentMemberDps below'],['#2 Ari','▼ 0','recentMemberDps below']]);
  assert.match(prior[0].children[0].title,/Higher than Sonia in the current hunt \(10 DPS\)/);
  assert.match(prior[2].children[0].title,/Higher than Beck in the current hunt \(65 DPS\)/);
  assert.match(shorter[0].children[0].title,/Lower than Ari in the current hunt \(100 DPS\)/);
  const memberDifferences=$('recapRunRows').children.find(row=>row.className==='recentDifference').children[1].children;
  assert.deepEqual(memberDifferences.map(pair=>pair.children[1].textContent),['-10','-20','-10','0','-3']);
  assert.equal(memberDifferences[1].title,'Ari vs Beck');
});

test('Sentry Room time ranks party visits once, includes timing-only hunts and sorts unknown clocks last', async () => {
  const {env, $, capture} = view();
  const short = capture('short', 3, 90000, 1e6, 'Dragon 6', 600000);
  const tie = capture('tie', 2, 1200, 3e6, 'Dragon 6', 600000);
  const partial = capture('partial', 4, 13000, 1e6, 'Dragon 6', 700000);
  const timing = env.newHuntSummary('clock only'), zero = env.newHuntSummary('hall');
  const add = (hunt, segment, room, duration, flags) => {
    for (const actor of ['Sonia','Ari']) env.addHuntRow(hunt, {actor, segment, room, duration,
      source:'Capture', cave:'Dragon 6', huntComplete:true, weapon:'staff', damage:0, ...flags});
  };
  for(const hunt of [short,tie,partial])add(hunt,'outside','TK060253',600000,{});
  add(timing, 'visit-1', 'TK060255', 3000000, {sentryDamageUnavailable:true});
  add(timing, 'hall', 'TK060253', 600000, {});
  add(timing, 'visit-2', 'TK060255', 754000, {sentryDamageUnavailable:true});
  add(zero, 'hall', 'TK060253', 900000, {});
  add(partial, 'unknown', '', 30000, {});
  env.loadLineupProfiles = async () => {};
  const hunts = [short, tie, partial, timing, zero];
  const entries = hunts.map(h => env.huntArchiveEntry(env.summarizeHunt(h),h.segments));
  assert.deepEqual(Array.from(env.sortHuntArchive(entries,'sentryMs'), h => h.id),
    ['clock only','short','tie','hall','partial']);
  assert.deepEqual(entries.map(h => env.formatSentryDuration(h.sentryMs)), ['10m 0s','10m 0s','—','1h 2m 34s','0m 0s']);
  assert.equal(entries[3].confirmedSentryMs,0);
  env.visitHuntSummaries = async visit => hunts.forEach(h => visit(env.summarizeHunt(h),h.segments));
  env.rankHuntCard = (h,rank,metric,weighted) => [h.id,rank,env.huntScore(h,metric,weighted)];
  $('huntBasis').value='mana';
  $('huntMetric').value='sentryMs';
  $('rankOrder').value='rank';
  await env.loadHuntRanks();
  assert.deepEqual($('rankTable').children,[['clock only',1,3754000],['short',2,600000],['tie',2,600000]]);
  assert.equal($('huntBasisLabel').hidden,true);
  $('huntMetric').value='dps';
  $('huntMetric').onchange();
  assert.equal($('huntBasisLabel').hidden,false);
  assert.deepEqual($('rankTable').children.map(r=>r[0]), ['short','partial','tie']);
  $('rankOrder').value='sentryMs';
  $('rankOrder').onchange();
  assert.deepEqual($('rankTable').children.map(r=>r[0]), ['short','tie','partial']);
});

test('member share legend follows the sprite order and skips incomplete or zero-total readings',()=>{
  const {env,$}=view(),panel=$('testShares');
  for(const values of [[null,50],[0,0],[30,70,0]]){
    env.renderRecentShares(panel,values.map((dps,i)=>({name:['Sonia','Beck','Ari'][i],dps})));
  }
  assert.equal(panel.children.length,1);
  assert.deepEqual(panel.children[0].lastElementChild.children.map(item=>item.textContent),
    ['Sonia 30.0%','Beck 70.0%','Ari 0.0%']);
});

test('completion, checkpoint and review refreshes never scan the archive concurrently',async()=>{
  const {env,$}=view();
  $('recent-hunts').hidden=false;
  let scans=0,active=0,peak=0,release;
  const blocked=new Promise(resolve=>{release=resolve});
  env.visitHuntSummaries=async()=>{
    scans++;
    peak=Math.max(peak,++active);
    await blocked;
    active--;
  };
  const first=env.refreshHuntArchive();
  await new Promise(resolve=>setImmediate(resolve));
  const pending=[env.refreshHuntArchive(),env.refreshHuntArchive()];
  release();
  await Promise.all([first,...pending]);
  assert.equal(peak,1);
  assert.equal(scans,2);
});

test('oldest first and hunt date include records beyond the first 30 without changing DPS rank',async()=>{
  const {env,$,capture}=view();
  const hunts=Array.from({length:35},(_,i)=>capture('day'+i,new Date(2026,10,27+i,12).getTime(),100000+i,1e6,'Dragon 6',1000000));
  env.visitHuntSummaries=async visit=>hunts.forEach(h=>visit(env.summarizeHunt(h),h.segments));
  await env.openHuntArchive('dragon 6');
  const rows=()=>$('archiveCaveHunts').children;
  assert.equal(rows().length,30);
  assert.equal(rows()[0].dataset.huntEntry,'day34');
  assert.match($('archiveProgress').textContent,/35 saved hunts/);
  $('archiveHuntSort').onchange({target:{value:'oldest'}});
  assert.equal(rows()[0].dataset.huntEntry,'day0');
  assert.match(rows()[0].children[0].children[0].children[2].textContent,/#35 of 35/);
  $('archiveDay').value='2026-11-28';
  $('archiveDay').onchange();
  assert.equal(rows().length,1);
  assert.equal(rows()[0].dataset.huntEntry,'day1');
  assert.equal($('archiveMoreHunts').hidden,true);
  $('archiveClearDay').onclick();
  $('archiveMoreHunts').onclick();
  assert.equal(rows().length,35);
});

test('archive list reuses only unchanged revisions and drops removed hunts',async()=>{
  const {env,$,capture}=view();
  let reads=0,revision='original',active=true;
  env.visitHuntSummaries=async(visit,only,options)=>{
    const meta={id:'one',revision};
    if(!active||options.reuseSummary(meta))return;
    const h=capture('one',12000000,25000,1e6,'Dragon 6',1000000);
    reads++;
    visit(env.summarizeHunt(h),h.segments,meta);
  };
  await env.openHuntArchive();
  await env.openHuntArchive('dragon 6');
  assert.equal(reads,1);
  assert.equal($('archiveCaveHunts').children.length,1);
  revision='original-effective';
  await env.refreshHuntArchive();
  revision='updated-effective';
  await env.refreshHuntArchive();
  assert.equal(reads,3);
  active=false;
  await env.refreshHuntArchive();
  assert.equal($('archiveCaves').children.length,0);
  active=true;
  await env.refreshHuntArchive();
  assert.equal(reads,4);
});

test('San versions share one tracked total, with a separate Goblin’s Club subtotal',()=>{
  const prefs=new Map([['ledger-tracked-loot-Items',JSON.stringify([['sa_san_surge','Sa san Surge'],['ee_san_surge','Ee san Surge']])]]);
  const {env,$}=view(prefs),root=$('liveLoot');
  root.id='liveLoot';
  const sa={id:'sa_san_surge',name:'Sa san Surge',group:'items',amount:2};
  const ee={id:'ee_san_surge_pp',name:'Ee san Surge++',group:'items',amount:3};
  const hunt=env.huntLootTotals([{lootDrops:[sa,{...sa,group:'scavenged'}]},{lootDrops:[ee]}]);
  const player={role:'Player',roster:true,equipped:'dark_staff',weapon:'goblins_club',bagReading:'["goblins_club"]'};
  hunt.people={Sonia:player,Mage:{role:'Mage',roster:true,equipped:'goblins_club'}};
  env.renderHuntLoot(root,hunt);
  assert.equal(root.lastElementChild.children[4].hidden,true);
  player.equipped='oh_san_goblins_club_ppp';
  env.renderHuntLoot(root,hunt);
  assert.equal(root.lastElementChild.children[4].hidden,false);
  assert.equal($('simpleLoot').lastElementChild.lastElementChild.textContent,"Goblin's Club 2");
  const [items,club]=root.lastElementChild.children.slice(3);
  assert.equal(items.lastElementChild.children.length,1);
  assert.equal(items.lastElementChild.firstElementChild.lastElementChild.textContent,'× 5');
  assert.equal(club.lastElementChild.firstElementChild.lastElementChild.textContent,'× 2');
  assert.equal($('lootSummary').children.length,1);
  assert.equal($('lootSummary').firstElementChild.lastElementChild.textContent,'Surge 5');
  assert.equal(hunt.lootDrops[0].name,'Sa san Surge');
  player.equipped='holy_sword';
  env.renderHuntLoot(root,hunt);
  assert.equal(club.hidden,true);
  assert.equal($('simpleLoot').children.length,1);
  assert.equal(hunt.lootDrops.length,3);
  player.equipped='goblins_club';
  env.renderHuntLoot(root,{lootDrops:[ee],people:hunt.people});
  assert.equal(club.hidden,false);
  assert.equal($('lootSummary').firstElementChild.lastElementChild.textContent,'Surge 3');
  assert.equal(club.lastElementChild.firstElementChild.firstElementChild.children.at(-1).textContent,'No recorded finds');
});

test('archived Scavenged panel follows the player weapon during that hunt',()=>{
  const {env,capture}=view(),root=env.document.createElement('details');
  const hunt=capture('club',30000,100,1e6,'Dragon 6');
  const draw=()=>env.renderHuntLoot(root,env.huntArchiveEntry(env.summarizeHunt(hunt),hunt.segments));
  draw();
  assert.equal(root.lastElementChild.children[4].hidden,true);
  env.addHuntRow(hunt,{id:'next|Sonia',hunt:'club',segment:'next',actor:'Sonia',role:'Player',
    weapon:'sa_san_goblins_club_pp',room:'TK060255',cave:'Dragon 6',source:'Capture',
    damage:50,duration:1000,sentryRoom:true,date:32000,size:4});
  draw();
  assert.equal(root.lastElementChild.children[4].hidden,false);
});

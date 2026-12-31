// Runs inside the game. A successful activation emits one summary of its immediate hits.
function makeActivationObserver(emit){
  const active=new WeakMap();
  function begin(actor,origin,key){
    active.set(actor,{origin,key,targets:new WeakSet(),count:0,damage:0,effective:0});
  }
  function hit(actor,target,damage){
    const sample=active.get(actor);
    if(sample&&damage>0){if(!sample.targets.has(target)){sample.targets.add(target);sample.count++}sample.damage+=damage;
      sample.effective+=Number.isFinite(target.currentHp)?Math.max(0,Math.min(damage,target.currentHp+damage)):NaN}
  }
  function finish(actor){
    const sample=active.get(actor);
    if(!sample)return;
    active.delete(actor);
    emit('activation-sample',actor.name,sample.origin,sample.key,sample.count,sample.damage,...(Number.isFinite(sample.effective)?[sample.effective]:[]));
  }
  // Snapshot reach before the first eruption. Count only deaths among
  // targets visited by earlier weapons in this synchronous cast.
  let casts=new WeakMap();
  function resetOrder(){casts=new WeakMap()}
  function opportunity(actor,scene,key,now,targets,inReach){
    if(!actor?._isRecruit)return;
    const roster=(scene._troopAllies||[]).filter(r=>r?._isRecruit);
    const index=roster.findIndex(r=>r===actor||r._procActor===actor);
    if(index<0)return;
    let cast=casts.get(scene);
    if(!cast||cast.now!==now||cast.last>=index){
      cast={now,last:-1,initial:new WeakMap(),visited:new WeakSet()};
      casts.set(scene,cast);
      for(const r of roster.slice(index+1)){
        if(r._alive&&r._procActor&&r._weaponProc)
          cast.initial.set(r,inReach(r._procActor));
      }
    }
    cast.last=index;
    const lost=(cast.initial.get(roster[index])||[]).filter(m=>cast.visited.has(m)&&m.alive===false).length;
    for(const mob of targets)cast.visited.add(mob);
    emit('weapon-turn',actor.name,key,index+1,targets.length,lost,
      String(scene._mapId||'')+'|'+String(scene._sentryRoomTick?scene._sentryReturnMapId||'Sentry':''));
  }
  return {begin,hit,finish,opportunity,resetOrder};
}
// This call occurs after a successful teleport toward an enemy. Ground clicks use a separate path.
const wayfareProbe={kind:'wayfare-cast',prefix:',',
  anchor:'t.showFloatingText?.(n.container.x,n.container.y-48,"WAYFARE",10092526)',
  when:'n===t.player',args:'n.name,!!t._castViaAuto'};
const rawAmberLabels={amber:'Plain',dark_amber:'Dark',white_amber:'White',yellow_amber:'Yellow',green_amber:'Green',tarnished_amber:'Tarnished'};
// The roll contains the original quantities, even if the game banks or sells a drop.
function reportHuntDrops(scene,room,drops,amberLabels,emit,findOnly=false){
  const items=[];
  for(const drop of drops){
    const {item}=drop;
    const amount=findOnly?Math.max(1,Number(drop.amount)||1):drop.amount;
    const id=item?.identifier;
    if(!id||!Number.isSafeInteger(amount)||amount<=0)continue;
    // The notification already contains only retained rewards. Ordinary loot
    // is counted separately, including the amber and food in this subset.
    if(findOnly){
      items.push({id,name:item.name||id.replaceAll('_',' '),amount,group:'scavenged'});
      continue;
    }
    if(Object.hasOwn(amberLabels,id)){
      emit('amber-drops',room,amount,id);
      continue;
    }
    const food=scene.player?._autoConsumeKind?.(item)||['food','mana'].includes(item.master_type);
    items.push({id,name:item.name||id.replaceAll('_',' '),amount,group:food?'food':'items'});
  }
  if(items.length)emit('item-drops',room,JSON.stringify(items));
}
// The final return follows the inventory decrement and exposes whether the food became a meal.
function vitaFoodSite(source){
  const matches=[...source.matchAll(/_playEatAnimation\(\),[\w$]+\.recordConsume\(([\w$]+)\.identifier\);let ([\w$]+)=[^;]{1,500};(return\{ok:!0,item:\1,manaRestored:[\w$]+,hpRestored:[\w$]+,hpLost:[\w$]+,meal:\2[,}])/g)];
  if(matches.length!==1)return [];
  const [text,item,meal,anchor]=matches[0];
  return [{kind:'vita-food',resolved:true,prefix:text.slice(0,-anchor.length),anchor,
    when:`this===this.scene?.player&&!${meal}&&this._autoConsumeKind?.(${item})==="hp"`,
    args:`${roomFor('this.scene')},${item}.identifier,${item}.name,tracker.roomInfo?.(this.scene)?.cave`}];
}
// Each trace runs immediately after the game credits the wallet. Both Spun Gold paths
// and chest overflow can fire in the same room or on the same kill.
function huntLootGoldSites(source){
  const credits=[...source.matchAll(/((?:this\.player|[\w$]+)\.gold\+=([\w$]+),)([\w$]+\.recordGoldGain\(\2,"(spun|bagfull|chest)"\))/g)];
  const calls=source.match(/\.recordGoldGain\([^(),]+,"(?:spun|bagfull|chest)"\)/g)||[];
  const kinds=new Set(credits.map(m=>m[4]));
  if(kinds.size!==3||credits.length!==calls.length)return [];
  function site(prefix,anchor,amount,scene){
    return {kind:'loot-gold',resolved:true,prefix,anchor,when:amount+'>0',
      args:roomFor(scene)+','+amount+','+scene+'.player?.name,tracker.roomInfo?.('+scene+')?.cave'};
  }
  const sites=credits.map(m=>site(m[1],m[3],m[2],'this'));
  if(source.includes('_payFirstClearChest(')){
    const tower=[...source.matchAll(/(([\w$]+)\.gold=\(Number\(\2\.gold\)\|\|0\)\+([\w$]+),)([\w$]+\.push\(\x60\$\{\3\.toLocaleString\("en-US"\)\} gold\x60\))\),[\w$]+\.push\(\x60\$\{[\w$]+\.tokens\} tower tokens/g)];
    if(tower.length!==1)return [];
    const [,prefix,,amount,anchor]=tower[0];
    sites.push(site(prefix,anchor,amount,'this.scene'));
  }
  return sites.every(p=>source.indexOf(p.prefix+p.anchor)===source.lastIndexOf(p.prefix+p.anchor))?sites:[];
}
function insightSites(source=''){
  const bonus=source.match(/_guarded\("scavenge find",\(\)=>[\w$]+\(this,e,([\w$]+)\.filter\(([\w$]+)=>([\w$]+)\.includes\(\2\)\)\)\)/);
  // Read the filtered array inside the notification function while it is in scope.
  const notice=bonus&&source.match(/function [\w$]+\(([\w$]+),[\w$]+,([\w$]+)\)\{let [\w$]+=[\w$]+\(\2\);if\(![\w$]+\)return null;let [\w$]+=\x60Scavenged: [^\x60]+\x60;(\1\.addChatMessage\?\.\([\w$]+,[\w$]+,[\w$]+\.FIND\))/);
  const anchor=wayfareProbe.prefix+wayfareProbe.anchor;
  const wayfare=source.includes(anchor)&&source.indexOf(anchor)===source.lastIndexOf(anchor);
  // Keep direct kill gold available separately for comparison with earlier captures.
  const goldAwards=[...source.matchAll(/([\w$]+)>0&&\((this\.player\.gold\+=\1,[\w$]+\|\|this\.addChatMessage\(`You receive \$\{\1\} gold\.`)/g)];
  const gold=goldAwards.length===1?goldAwards[0]:null;
  return [
  ...(gold?[{kind:'raw-gold',resolved:true,prefix:gold[1]+'>0&&(',anchor:gold[2],
    when:gold[1]+'>0',args:roomFor('this')+','+gold[1]+',this.player?.name,tracker.roomInfo?.(this)?.cave'}]:[]),
  ...huntLootGoldSites(source),
  ...vitaFoodSite(source),
  ...(wayfare?[wayfareProbe]:[]),
  {kind:'kill-count',prefix:'this._recordBossKillIfCapped(e),',anchor:'this.player.totalKills++',when:'true',args:roomFor('this')},
  ...(notice?[{kind:'scavenged-drops',resolved:true,prefix:notice[0].slice(0,-notice[3].length),anchor:notice[3],
    action:`tracker.huntDrops(${notice[1]},${roomFor(notice[1])},${notice[2]},null,tracker.emit,true)`}]:[]),
  bonus?{kind:'amber-drops',resolved:true,prefix:'',
    anchor:source.match(/this\.noteKeyGrants\([\w$]+\),[\w$]+&&this\.addChatMessage/)?.[0]??'missing loot anchor',
    action:`tracker.huntDrops(this,${roomFor('this')},${bonus[3]},${JSON.stringify(rawAmberLabels)},tracker.emit)`}:
  {kind:'amber-drops',prefix:'',anchor:'this.noteKeyGrants(O),R&&this.addChatMessage',
    action:`tracker.huntDrops(this,${roomFor('this')},I,${JSON.stringify(rawAmberLabels)},tracker.emit)`},
  {kind:'recruit-proc-start',prefix:'?!1:',anchor:'s.run({player:this._procActor',action:"tracker.activations.begin(this._procActor,'Natural',s.key)"},
  {kind:'forced-proc-end',prefix:'',anchor:'os(e,t.sfxId,`Your weapon OVERCHARGES:',action:'tracker.activations.finish(n)'},
  {kind:'bag-roll',prefix:'return}if(',anchor:'t<e.readyAt||Math.random()>=o.chance',when:'t>=e.readyAt&&this._procSlots[0]!==e',args:'this.name,o.key'},
  {kind:'bag-overcharge',prefix:'cV(this,this.scene,o,t)!==!1){',anchor:'e.overchargeReadyAt=t+EDe',when:'this._procSlots[0]!==e',args:'this.name,o.key'}
]}
function median(values){
  if(!values.length)return null;
  const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
function damageEvidence(stats){
  const sums={measured:0,estimated:0,unresolved:0};
  for(const [label,row] of Object.entries(stats?.skills||{})){
    const observedSupport=/^Skill support · (Retribution|Inspire|Wind Master|Hyun Moo Spite)$/.test(label)||label==='Weapon support · spectral leaf';
    const kind=!observedSupport&&/^(Skill|Weapon) support · /.test(label)?'estimated':
      /unattributed|shared source|other sources|other skills|swing modifier|swing \/ on-hit/i.test(label)?'unresolved':'measured';
    sums[kind]+=row.damage||0;
  }
  return sums;
}

// Pair chronologically within one matched setup, using each independent hunt at most once.
function pairedHunts(first,second){
  const sort=rows=>rows.slice().sort((a,b)=>a.start-b.start||String(a.hunt).localeCompare(String(b.hunt)));
  const ids=new Set(first.map(r=>r.hunt)),other=new Set(second.map(r=>r.hunt));
  const a=sort(first.filter(r=>!other.has(r.hunt))),b=sort(second.filter(r=>!ids.has(r.hunt)));
  const gains=[];
  for(let i=0;i<Math.min(a.length,b.length);i++){
    if(b[i].dps>0)gains.push(100*(a[i].dps/b[i].dps-1));
  }
  return {pairs:gains.length,wins:gains.filter(n=>n>0).length,ties:gains.filter(n=>n===0).length,gain:median(gains)};
}
function swapSummary(pair){
  if(!pair.pairs)return 'Awaiting independent hunt pairs.';
  return pair.wins+'/'+pair.pairs+' wins ('+(100*pair.wins/pair.pairs).toFixed(0)+'%), '+pair.ties+' ties · median '+(pair.gain>=0?'+':'')+pair.gain.toFixed(1)+'% · '+(2*pair.pairs)+' distinct hunts';
}
function weaponDifference(a,b){
  if(a[0].join('|')!==b[0].join('|')||JSON.stringify(a[1])!==JSON.stringify(b[1])||a[2].length!==b[2].length)return null;
  let swap=null;
  for(let i=0;i<a[2].length;i++){
    const [name,item,kit]=a[2][i],[peer,previous,otherKit]=b[2][i];
    if(name!==peer||!item||!previous||JSON.stringify(kit)!==JSON.stringify(otherKit))return null;
    if(item!==previous){if(swap)return null;swap={name,item,previous}}
  }
  return swap;
}
async function loadoutFindings(hunt,segments){
  const latestStart=segments.reduce((max,s)=>Math.max(max,s.start||0),0);
  const rooms=[...new Set(segments.filter(s=>s.control&&s.room&&s.cap>0).map(s=>s.room))],rows=[];
  for(const room of rooms){
    const byHunt=new Map();
    await visitEvidenceIndex('encounter',IDBKeyRange.bound([room,0],[room,latestStart]),r=>{
      if(typeof r.control!=='string'||!r.control||!r.segment||r.source!=='Capture'||!(archiveDamageMs(r)>0)||!stableMana(r))return;
      let parts=byHunt.get(r.hunt);if(!parts)byHunt.set(r.hunt,parts=new Map());
      addReportSegment(parts,r.segment,r);
    });
    const setups=new Map();
    for(const [id,parts] of byHunt){
      const groups=new Map();
      for(const s of parts.values()){
        const key=JSON.stringify([s.control,s.cap,s.size,s.lfg,s.cave]);
        const g=groups.get(key)||{...s,ms:0,damage:0};g.ms+=s.ms;g.damage+=s.damage;groups.set(key,g);
      }
      for(const [k,g] of groups){
        if(g.ms<60000||!Number.isFinite(g.damage))continue;
        let setup=setups.get(k);
        if(!setup){
          let config;
          try{config=JSON.parse(g.control)}catch{continue}
          if(!Array.isArray(config)||config.length!==3||!config.every(Array.isArray)||!config[2].every(p=>Array.isArray(p)&&p.length===3&&Array.isArray(p[2])))continue;
          setup={...g,config,samples:[]};
        }
        setup.samples.push({hunt:id,start:g.start,dps:g.damage*1000/g.ms});setups.set(k,setup);
      }
    }
    for(const a of setups.values()){
      if(!a.samples.some(r=>r.hunt===hunt)||a.config[2].some(p=>!p[1]))continue;
      for(const b of setups.values()){
        if(a===b||a.cave!==b.cave||a.size!==b.size||a.lfg!==b.lfg)continue;
        const label=roomLabel(room,a.cave,a.roomName);
        if(a.control===b.control&&a.cap!==b.cap){
          const first=a.samples.filter(x=>!b.samples.some(y=>y.hunt===x.hunt));
          const second=b.samples.filter(x=>!a.samples.some(y=>y.hunt===x.hunt));
          if(!first.length||!second.length)continue;
          const slope=(median(first.map(x=>x.dps))-median(second.map(x=>x.dps)))*100000/(a.cap-b.cap);
          rows.push([label,'Player · '+meterNumber(Math.min(a.cap,b.cap))+' → '+meterNumber(Math.max(a.cap,b.cap))+' max mana',
            (slope>=0?'+':'')+meterNumber(Math.round(slope))+' party DPS per +100k mana · '+first.length+' vs '+second.length+' hunts']);
        }else{
          const swap=weaponDifference(a.config,b.config);if(!swap)continue;
          const paired=pairedHunts(a.samples,b.samples);
          if(paired.pairs){
            const item=swap.name+' · '+readableItem(swap.item)+' vs '+readableItem(swap.previous);
            const change=a.cap===b.cap?item:item+' · '+meterNumber(a.cap)+' vs '+meterNumber(b.cap)+' mana (whole loadout)';
            rows.push([label,change,swapSummary(paired)]);
          }
        }
      }
    }
  }
  return rows;
}

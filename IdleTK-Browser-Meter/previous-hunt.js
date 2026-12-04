const caveHistoryLimit=10;
const completionHistoryLimit=4;

function exactRoomCave(key,cave){
  const [map,parent]=String(key||'').toUpperCase().split('|');
  if(!(locationName(cave)||caveCatalog.get(map)?.cave||caveCatalog.get(parent)?.cave))return null;
  const name=caveLabel(key,cave);
  // Older family-only captures cannot distinguish tiers that share a physical map.
  return /^(?:unknown cave|dog|dragon|horse|monkey|ox|pig|rabbit|rat|rooster|sheep|snake|tiger)$/i.test(name)?null:name;
}

function comparisonCave(report){
  if(!report.completed||report.excluded||!(report.duration>0)||!Number.isFinite(report.started))return null;
  const names=new Set();
  for(const room of report.roomYields||[]){
    if(!room.ms&&!room.damage)continue;
    const cave=exactRoomCave(room.key,room.cave);
    if(!cave)return null;
    names.add(cave);
  }
  return names.size===1?[...names][0]:null;
}

function keepTopHunts(list,run,limit,compare){
  list.push(run);
  list.sort(compare);
  if(list.length>limit)list.pop();
}
function newestHunt(a,b){return b.ended-a.ended||a.id.localeCompare(b.id)}

async function withPreviousHunt(report,{completionScreen=false}={}){
  if(!report.completed||!(report.duration>0))return report;
  const fullComparison=meetsHuntMinimum(report.duration);
  const excluded=new Set(await excludedHuntKeys());
  const isExcluded=report.excluded||excluded.has(report.id);
  if(isExcluded&&!completionScreen)return report;
  const cave=isExcluded?null:comparisonCave(report),current=caveHuntResult(report);
  const newBoard=()=>({leaders:[],caveLeaders:[],priorBest:null});
  const history={cave,completionScreen,hunts:[],...newBoard(),withCharms:newBoard(),dps:newBoard(),totalDps:newBoard(),sentryMs:newBoard()};
  const result={...report,excluded:isExcluded,caveHistory:history},recent=[];
  let priorBaseline=null;
  function rank(board,run,exactCave,key='xpRate'){
    if(!Number.isFinite(run[key]))return;
    const compare=(a,b)=>b[key]-a[key]||a.ended-b.ended||a.id.localeCompare(b.id);
    keepTopHunts(board.leaders,run,10,compare);
    if(cave&&exactCave===cave)keepTopHunts(board.caveLeaders,run,10,compare);
    if(key==='xpRate'&&run.id!==report.id&&run.ended<report.ended&&(!board.priorBest||compare(run,board.priorBest)<0))board.priorBest=run;
  }
  // Rank from one indexed scan. Keep only compact roster entries on the winning hunts.
  await visitHuntSummaries((h,segments)=>{
    const isCurrent=h.id===report.id;
    if(isCurrent){
      current.members=rankedHuntRoster(h);
      current.confirmedSentryMs=h.confirmedSentryMs;
    }
    if(isExcluded||!h.complete||h.excluded||excluded.has(h.id)||!(h.ms>0))return;
    const compare=fullComparison&&meetsHuntMinimum(h.ms);
    const rankEligible=meetsHuntMinimum(h.ms)&&meetsPartyRankMinimum(h.confirmedSentryMs);
    const timeEligible=meetsHuntMinimum(h.ms)&&meetsPartyRankMinimum(h.sentryMs);
    if(!rankEligible&&!timeEligible&&!compare&&!completionScreen)return;
    const roomYields=Array.from(segments.values(),s=>({key:s.room,cave:s.cave,ms:s.duration,damage:s.hasDamage}));
    const exact=comparisonCave({completed:true,duration:h.ms,started:0,roomYields});
    const run={id:h.id,manaRange:h.manaRange,ended:h.ended,cave:exact||h.cave,confirmedSentryMs:h.confirmedSentryMs,sentryMs:h.sentryMs,sentryPct:h.sentryPct,xpRate:h.rankRate,totalXpRate:h.rate,
      roster:isCurrent?current.members:rankedHuntRoster(h)};
    if(!isCurrent&&(completionScreen||compare)&&cave&&exact===cave&&h.ended<=report.started){
      keepTopHunts(recent,run,completionScreen?completionHistoryLimit:caveHistoryLimit,newestHunt);
      if(compare&&(!priorBaseline||newestHunt(run,priorBaseline)<0))priorBaseline=run;
    }
    if(!timeEligible&&!rankEligible)return;
    const entry=h.sentryOnly?run:{...run,roster:rankedHuntRoster(h,true)};
    if(timeEligible)rank(history.sentryMs,entry,exact,'sentryMs');
    if(rankEligible){
      rank(history,entry,exact);
      rank(history.withCharms,{...entry,xpRate:h.rate},exact);
      rank(history.dps,{...entry,dps:h.sentryDps},exact,'dps');
      rank(history.totalDps,{...entry,totalDps:h.standardDps},exact,'totalDps');
    }
  },true,isExcluded?{ids:[report.id]}:{});
  history.current=current;
  const previous=await Promise.all(recent.map(h=>readHuntMeasures(h.id)));
  for(const [i,{report:prior}] of previous.entries()){
    const hunt=caveHuntResult(prior);
    if(completionScreen)hunt.members=recent[i].roster;
    history.hunts.push(hunt);
  }
  if(priorBaseline){
    const baseline=previous.find(p=>p.report.id===priorBaseline.id)??await readHuntMeasures(priorBaseline.id);
    result.previousHunt=compareConsecutiveHunts(baseline.report,report,cave);
  }
  history.profiles=new Map();
  await loadLineupProfiles([current.members,...history.hunts.map(h=>h.members),
    ...[history,history.withCharms,history.dps,history.totalDps,history.sentryMs].flatMap(board=>[...board.leaders,...board.caveLeaders].map(h=>h.roster))],history.profiles);
  return result;
}

async function loadLineupProfiles(rosters,profiles){
  const missing=new Set();
  for(const members of rosters)for(const m of members){
    if(!m.portrait&&!profiles.has(m.name))missing.add(m.name);
  }
  if(missing.size)await transact('profiles','readonly',store=>{
    for(const name of missing){
      const request=store.get(name);
      request.onsuccess=()=>profiles.set(name,request.result);
    }
  });
}

function caveHuntResult(report){
  const {id,ended,duration,sentryMs,total,roster}=report;
  const {xp,rankXp,ms:xpMs}=report.xpSample??{xp:report.xp,rankXp:report.rankXp,ms:duration};
  const rooms=report.roomYields||[],damageMs=report.damageMs??duration;
  const kills=rooms.length&&rooms.every(r=>Number.isFinite(r.kills))?rooms.reduce((sum,r)=>sum+r.kills,0):null;
  return {id,ended,duration,damageMs,sentryMs,manaRange:report.manaRange,xpCapped:report.xpCapped,sentryPct:sentryPercent(sentryMs,duration),xp,xpMs,total,kills,rankRate:killXpPerHour(rankXp,xpMs),xpRate:killXpPerHour(xp,xpMs),dps:damageMs>0?total*1000/damageMs:null,
    members:roster.map(m=>({name:m.actor,role:m.role,portrait:m.portrait,bagItems:m.bagItems,items:m.weapons,
      weapons:m.weapons.map(readableItem).join(' / ')||'Unknown weapon',dps:damageMs>0?m.damage*1000/damageMs:null}))};
}

const recapMetrics=[
  {key:'xp',label:'Kill XP per hour',unit:'XP/hr',period:3600000,time:'xpMs'},
  {key:'total',label:'Sentry DPS',unit:'DPS',period:1000,time:'damageMs'},
  {key:'kills',label:'Kills per minute',unit:'kills/min',period:60000},
  {key:'sentryMs',label:'Sentry time',unit:'pp',period:100,share:true}
];

function recapRate(hunt,metric){
  const value=hunt[metric.key];
  const time=hunt[metric.time]??hunt.duration;
  return Number.isFinite(value)&&time>0?value*metric.period/time:null;
}
function recapDifference(current,prior){
  if(!Number.isFinite(current)||!Number.isFinite(prior))return null;
  const delta=current-prior;
  return Math.abs(delta)<=4*Number.EPSILON*Math.max(Math.abs(current),Math.abs(prior))?0:delta;
}
function recentHuntComparison(current,hunts,metric){
  const rate=recapRate(current,metric);
  let total=0,duration=0,count=0,ahead=0,tied=0;
  for(const hunt of hunts){
    const prior=recapRate(hunt,metric);
    if(prior===null)continue;
    total+=hunt[metric.key];duration+=hunt[metric.time]??hunt.duration;count++;
    const difference=recapDifference(rate,prior);
    if(difference>0)ahead++;
    if(difference===0)tied++;
  }
  const average=duration?total*metric.period/duration:null;
  const delta=recapDifference(rate,average);
  return {rate,average,delta,percent:delta!==null&&average>0?delta/average*100:null,count,ahead,tied};
}

function brokeHuntRecord(current,priorBest){
  return meetsHuntMinimum(current.duration)&&meetsPartyRankMinimum(current.confirmedSentryMs)&&Number.isFinite(current.rankRate)&&!!priorBest&&current.rankRate>priorBest.xpRate;
}

function comparisonMembers(report){
  const members=new Map(report.roster.map(member=>{
    const [dps,personal,support]=damageMetrics(member.damage,member.supportDamage,report.damageMs??report.duration);
    const known=member.weapons.filter(identifiedPartyWeapon);
    return [member.actor,{dps,personal,support,procDps:0,weapons:known.map(readableItem).sort().join(' / '),
      incompleteWeapon:known.length!==member.weapons.length,kits:new Set()}];
  }));
  const lineups=new Set();
  for(const row of report.rows){
    const member=members.get(row.actor);
    if(member){
      if(row.kit)member.kits.add(row.kit);
      const damageMs=report.damageMs??report.duration;
      if(damageMs>0)member.procDps+=(row.proc??0)*1000/damageMs;
    }
    if(!row.ms)continue;
    const names=(row.lineup||'').split(' / ').filter(Boolean).sort();
    if(row.size!==names.length+1||new Set(names).size!==names.length||names.some(name=>!members.has(name)))lineups.add(null);
    else lineups.add(JSON.stringify(names));
  }
  const lineup=lineups.size===1?[...lineups][0]:null;
  return {members,recruits:lineup?JSON.parse(lineup):null};
}

const comparisonNumber = {format: n => meterNumber(n, 1)};
function signedHuntNumber(n){
  return Number.isFinite(n)?(n>0?'+':'')+comparisonNumber.format(n):'—';
}

function comparisonDuration(ms){
  return Math.floor(ms/60000)+'m '+Math.floor(ms/1000%60)+'s';
}

function formatSentryDuration(ms){
  if(!Number.isFinite(ms))return '—';
  if(ms<3600000)return comparisonDuration(ms);
  return Math.floor(ms/3600000)+'h '+comparisonDuration(ms%3600000);
}

function compareConsecutiveHunts(previous,current,cave){
  const before=comparisonMembers(previous),after=comparisonMembers(current);
  const names=new Set([...before.members.keys(),...after.members.keys()]);
  const members=[...names].map(name=>{
    const old=before.members.get(name),now=after.members.get(name);
    return {name,old,now,delta:recapDifference(now?now.dps:0,old?old.dps:0)};
  });
  const byName=new Map(members.map(row=>[row.name,row]));
  const rotationKnown=!!(before.recruits&&after.recruits);
  const left=rotationKnown?before.recruits.filter(name=>!after.recruits.includes(name)):[];
  const joined=rotationKnown?after.recruits.filter(name=>!before.recruits.includes(name)):[];
  const rotated=new Set([...left,...joined]);
  const rotation=[...rotated].map(name=>byName.get(name));
  const rotationDelta=rotation.every(row=>Number.isFinite(row.delta))?rotation.reduce((sum,row)=>sum+row.delta,0):null;
  const bottom=(before.recruits||[]).filter(name=>Number.isFinite(byName.get(name).old.dps))
    .sort((a,b)=>byName.get(a).old.dps-byName.get(b).old.dps||a.localeCompare(b)).slice(0,2);
  const focus=[...new Set([...left,...joined,...bottom])].map(name=>byName.get(name));
  function contributionDetail(rows){
    let personal=0,support=0,proc=0,knownSplit=true;
    for(const {old,now} of rows){
      if(old?.personal===null||now?.personal===null)knownSplit=false;
      proc+=(now?.procDps??0)-(old?.procDps??0);
      personal+=(now?.personal||0)-(old?.personal||0);
      support+=(now?.support||0)-(old?.support||0);
    }
    const details=[];
    if(knownSplit)details.push('personal '+signedHuntNumber(personal)+', support '+signedHuntNumber(support));
    if(Math.abs(proc)>=0.05)details.push('recorded weapon proc DPS '+signedHuntNumber(proc));
    return details.join(' · ');
  }
  const factors=[];
  for(const {name,old,now,delta} of members){
    if(rotated.has(name)||!delta)continue;
    const notes=[];
    if(old&&now){
      if(old.weapons&&now.weapons&&old.weapons!==now.weapons)notes.push(old.weapons+' → '+now.weapons);
      if(old.incompleteWeapon||now.incompleteWeapon)notes.push('equipment coverage incomplete');
      const kits=m=>[...m.kits].sort().join(' | ');
      if(old.kits.size&&now.kits.size&&kits(old)!==kits(now))notes.push('kit changed from '+kits(old)+' to '+kits(now));
      const detail=contributionDetail([{old,now}]);
      if(detail)notes.push(detail);
    }else notes.push(old?'only recorded in the previous hunt':'only recorded in this hunt');
    factors.push({name,delta,detail:notes.join(' · ')});
  }
  if(rotationDelta)factors.push({name:'Recruit rotation',delta:rotationDelta,detail:contributionDetail(rotation)});
  const partyDps=r=>damageMetrics(r.total,null,r.damageMs??r.duration)[0];
  const otherDps=r=>damageMetrics(r.total-r.roster.reduce((sum,m)=>sum+m.damage,0),null,r.damageMs??r.duration)[0];
  const other=recapDifference(otherDps(current),otherDps(previous));
  if(other)factors.push({name:'Other credited sources',delta:other,detail:''});
  factors.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||a.name.localeCompare(b.name));

  const rate=(r,key,unit)=>{
    if(!r.roomYields.every(room=>Number.isFinite(room[key])))return null;
    return r.roomYields.reduce((sum,room)=>sum+room[key],0)*unit/r.duration;
  };
  const xpRate=r=>caveHuntResult(r).xpRate;
  const metrics=[['Sentry DPS',partyDps(previous),partyDps(current)],['Kill XP/hour',xpRate(previous),xpRate(current)],
    ['Kills/min',rate(previous,'kills',60000),rate(current,'kills',60000)],
    ['Sentry time',sentryPercent(previous.sentryMs,previous.duration),sentryPercent(current.sentryMs,current.duration),'pp']];
  const context=[];
  const caps=r=>r.manaRange&&[...new Set(r.manaRange)].map(n=>comparisonNumber.format(n)).join('–');
  if(caps(previous)!==caps(current))context.push('Sonia’s max mana '+(caps(previous)||'unrecorded')+' → '+(caps(current)||'unrecorded'));
  const oldCombat=rate(previous,'combatMs',100),newCombat=rate(current,'combatMs',100);
  if(oldCombat!==null&&newCombat!==null&&Math.abs(oldCombat-newCombat)>=1)
    context.push('in combat '+comparisonNumber.format(oldCombat)+'% → '+comparisonNumber.format(newCombat)+'% of capture time');
  const rooms=new Map();
  for(const [report,side] of [[previous,'old'],[current,'now']])for(const room of report.roomYields){
    const share=rooms.get(room.key)||{old:0,now:0,label:reportRoomLabel(room)};
    share[side]+=room.ms*100/report.duration;
    rooms.set(room.key,share);
  }
  const shift=[...rooms.values()].sort((a,b)=>Math.abs(b.now-b.old)-Math.abs(a.now-a.old))[0];
  if(shift&&Math.abs(shift.now-shift.old)>=1)context.push(shift.label+' took '+comparisonNumber.format(shift.old)+'% → '+comparisonNumber.format(shift.now)+'% of capture time');
  return {cave,oldMana:previous.manaRange,newMana:current.manaRange,ended:previous.ended,oldMs:previous.duration,newMs:current.duration,metrics,
    left,joined,bottom,rotationKnown,rotationDelta,focus,factors:factors.filter(f=>f.delta).slice(0,3),context};
}

function renderPreviousHunt(root,result){
  const panel=document.createElement('section');
  panel.className='previousHunt';
  panel.setAttribute('aria-label','Comparison with previous hunt');
  const add=(tag,text,parent=panel)=>{
    const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
  };
  add('h2',result.cave+' · vs. most recent qualifying hunt');
  add('p','Poet max mana · Previous '+formatPoetMana(result.oldMana)+' · This hunt '+formatPoetMana(result.newMana));
  add('p','Previous hunt ended '+new Date(result.ended).toLocaleString()+'. Captured '+comparisonDuration(result.oldMs)+' previously and '+comparisonDuration(result.newMs)+' this hunt.');
  const metrics=add('dl','');metrics.className='comparisonMetrics';
  for(const [label,old,now,unit] of result.metrics){
    const cell=add('div','',metrics);add('dt',label,cell);
    const both=Number.isFinite(old)&&Number.isFinite(now);
    const change=both?signedHuntNumber(now-old)+(unit==='pp'?' pp':old>0?' ('+signedHuntNumber(100*(now-old)/old)+'%)':''):'—';
    add('dd',change,cell);
    const number=n=>unit==='pp'?formatSentryPercent(n):Number.isFinite(n)?comparisonNumber.format(n):'—';
    add('small',number(old)+' → '+number(now),cell);
  }
  const swapped=result.left.length||result.joined.length;
  add('h3','Recruit rotation');
  if(swapped){
    const parts=[];
    if(result.left.length)parts.push('Out · '+result.left.join(', '));
    if(result.joined.length)parts.push('In · '+result.joined.join(', '));
    const change=Number.isFinite(result.rotationDelta)?signedHuntNumber(result.rotationDelta)+' combined DPS change':'Combined DPS change unavailable';
    add('p',parts.join('   /   ')+'   ·   '+change);
  }else add('p',result.rotationKnown?'The recruit lineup stayed the same.':'The recorded lineup changed within a hunt or was incomplete.');
  if(result.focus.length){
    if(result.bottom.length)add('p','Previous lowest '+(result.bottom.length===1?'contributor':'contributors')+' among recruits · '+result.bottom.join(', ')+'.');
    const table=add('div','');table.className='tablewrap';
    metricTable(table,['Recruit / weapon','Previous DPS','This hunt DPS','Δ total DPS'],result.focus.map(({name,old,now,delta})=>{
      let weapons=[...new Set([old?.weapons,now?.weapons].filter(Boolean))].join(' → ')||'Unknown weapon';
      if((old?.incompleteWeapon||now?.incompleteWeapon)&&weapons!=='Unknown weapon')weapons+=' (partial equipment readings)';
      const dps=member=>Number.isFinite(member?.dps)?comparisonNumber.format(member.dps):'—';
      return [name+' · '+weapons,dps(old),dps(now),signedHuntNumber(delta)];
    }));
  }
  add('h3','Biggest changes in party DPS');
  if(result.factors.length){
    const list=add('ul','');
    for(const factor of result.factors){
      const item=add('li','',list);
      add('strong',factor.name+' '+signedHuntNumber(factor.delta)+' DPS',item);
      if(factor.detail)item.append(' · '+factor.detail);
    }
  }else add('p',result.metrics[0].slice(1).every(Number.isFinite)?'All recorded contributions held steady.':'No DPS changes could be measured.');
  if(result.context.length)add('p','Hunt conditions · '+result.context.join('. ')+'.');
  root.prepend(panel);
}

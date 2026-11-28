const caveHistoryLimit=9;
const caveHistoryMinMs=5*60000;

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
function fastestHunt(a,b){return b.xpRate-a.xpRate||a.ended-b.ended||a.id.localeCompare(b.id)}
function newestHunt(a,b){return b.ended-a.ended||a.id.localeCompare(b.id)}

async function withPreviousHunt(report){
  if(!report.completed||report.excluded||!(report.duration>0))return report;
  const excluded=new Set(await excludedHuntKeys());
  if(excluded.has(report.id))return report;
  const cave=comparisonCave(report),current=caveHuntResult(report);
  const history={cave,hunts:[],leaders:[],caveLeaders:[],priorBest:null};
  const result={...report,caveHistory:history},recent=[];
  function consider(run,exactCave){
    if(run.duration<=caveHistoryMinMs)return;
    if(run.id!==report.id&&cave&&cave===exactCave&&run.ended<=report.started&&report.duration>caveHistoryMinMs)
      keepTopHunts(recent,run,caveHistoryLimit,newestHunt);
    if(!Number.isFinite(run.xpRate))return;
    keepTopHunts(history.leaders,run,10,fastestHunt);
    if(cave&&exactCave===cave)keepTopHunts(history.caveLeaders,run,10,fastestHunt);
    if(run.id!==report.id&&run.ended<report.ended&&(!history.priorBest||fastestHunt(run,history.priorBest)<0))history.priorBest=run;
  }
  // Read the hunt index once, keeping only segment totals for the active group.
  // Detailed actor rows are needed only for the nine most recent parties.
  let id=null,ended,completed,segments;
  function finish(){
    if(!completed)return;
    const rooms=roomYields(segments.values()),duration=rooms.reduce((n,r)=>n+r.ms,0);
    if(duration<=caveHistoryMinMs)return;
    const exact=comparisonCave({completed,duration,started:0,roomYields:rooms});
    const xp=rooms.every(r=>Number.isFinite(r.xp))?rooms.reduce((n,r)=>n+r.xp,0):null;
    const name=exact||[...new Set(rooms.map(r=>caveLabel(r.key,r.cave)))].join(' / ');
    consider({id,ended,cave:name,duration,xpRate:Number.isFinite(xp)?xp*3600000/duration:null},exact);
  }
  await visitRunIndex('hunt',null,r=>{
    if(r.source!=='Capture'||r.hunt===report.id||excluded.has(r.hunt))return;
    if(r.hunt!==id){finish();id=r.hunt;ended=0;completed=false;segments=new Map()}
    if(isPalaceRun(r)){excluded.add(id);completed=false;return}
    completed||=r.huntComplete===true;ended=Math.max(ended,r.date||0);
    addReportSegment(segments,r.segment||r.id.slice(0,-(r.actor.length+1)),r);
  });
  finish();
  consider({id:current.id,ended:current.ended,cave:cave||report.caves.join(' / '),duration:current.duration,xpRate:current.xpRate},cave);
  const previous=await Promise.all(recent.map(h=>readHuntMeasures(h.id)));
  for(const {report:prior} of previous){
    if(!history.hunts.length)result.previousHunt=compareConsecutiveHunts(prior,report,cave);
    history.hunts.push(caveHuntResult(prior));
  }
  history.profiles=new Map();
  await loadLineupProfiles([current,...history.hunts],history.profiles);
  return result;
}

async function loadLineupProfiles(hunts,profiles){
  const missing=new Set(hunts.flatMap(h=>h.members.filter(m=>!m.portrait&&!profiles.has(m.name)).map(m=>m.name)));
  if(missing.size)await transact('profiles','readonly',store=>{
    for(const name of missing){
      const request=store.get(name);
      request.onsuccess=()=>profiles.set(name,request.result);
    }
  });
}

function caveHuntResult(report){
  const {id,ended,duration,xp,total,roster}=report;
  return {id,ended,duration,xp,xpRate:Number.isFinite(xp)?xp*3600000/duration:null,dps:total*1000/duration,
    members:roster.map(m=>({name:m.actor,role:m.role,portrait:m.portrait,items:m.weapons,
      weapons:m.weapons.map(readableItem).join(' / ')||'Unknown weapon',dps:m.damage*1000/duration}))};
}

function brokeHuntRecord(current,priorBest){
  return current.duration>caveHistoryMinMs&&Number.isFinite(current.xpRate)&&!!priorBest&&current.xpRate>priorBest.xpRate;
}

function comparisonMembers(report){
  const members=new Map(report.roster.map(member=>{
    const [dps,personal,support]=damageMetrics(member.damage,member.supportDamage,report.duration);
    return [member.actor,{dps,personal,support,procDps:0,weapons:member.weapons.map(readableItem).sort().join(' / '),kits:new Set()}];
  }));
  const lineups=new Set();
  for(const row of report.rows){
    const member=members.get(row.actor);
    if(member){
      if(row.kit)member.kits.add(row.kit);
      member.procDps+=(row.proc||0)*1000/report.duration;
    }
    if(!row.ms)continue;
    const names=(row.lineup||'').split(' / ').filter(Boolean).sort();
    if(row.size!==names.length+1||new Set(names).size!==names.length||names.some(name=>!members.has(name)))lineups.add(null);
    else lineups.add(JSON.stringify(names));
  }
  const lineup=lineups.size===1?[...lineups][0]:null;
  return {members,recruits:lineup?JSON.parse(lineup):null};
}

const comparisonNumber=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
function signedHuntNumber(n){
  return (n>0?'+':'')+comparisonNumber.format(n);
}

function comparisonDuration(ms){
  return Math.floor(ms/60000)+'m '+Math.floor(ms/1000%60)+'s';
}

function compareConsecutiveHunts(previous,current,cave){
  const before=comparisonMembers(previous),after=comparisonMembers(current);
  const names=new Set([...before.members.keys(),...after.members.keys()]);
  const members=[...names].map(name=>{
    const old=before.members.get(name),now=after.members.get(name);
    return {name,old,now,delta:(now?.dps||0)-(old?.dps||0)};
  });
  const byName=new Map(members.map(row=>[row.name,row]));
  const rotationKnown=!!(before.recruits&&after.recruits);
  const left=rotationKnown?before.recruits.filter(name=>!after.recruits.includes(name)):[];
  const joined=rotationKnown?after.recruits.filter(name=>!before.recruits.includes(name)):[];
  const rotated=new Set([...left,...joined]);
  const rotationDelta=[...rotated].reduce((sum,name)=>sum+byName.get(name).delta,0);
  const bottom=before.recruits?[...before.recruits].sort((a,b)=>byName.get(a).old.dps-byName.get(b).old.dps||a.localeCompare(b)).slice(0,2):[];
  const focus=[...new Set([...left,...joined,...bottom])].map(name=>byName.get(name));
  function contributionDetail(rows){
    let personal=0,support=0,proc=0,knownSplit=true;
    for(const {old,now} of rows){
      if(old?.personal===null||now?.personal===null)knownSplit=false;
      proc+=(now?.procDps||0)-(old?.procDps||0);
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
      if(old.weapons!==now.weapons)notes.push(old.weapons+' → '+now.weapons);
      const kits=m=>[...m.kits].sort().join(' | ');
      if(old.kits.size&&now.kits.size&&kits(old)!==kits(now))notes.push('kit changed from '+kits(old)+' to '+kits(now));
      const detail=contributionDetail([{old,now}]);
      if(detail)notes.push(detail);
    }else notes.push(old?'only recorded in the previous hunt':'only recorded in this hunt');
    factors.push({name,delta,detail:notes.join(' · ')});
  }
  if(rotated.size)factors.push({name:'Recruit rotation',delta:rotationDelta,detail:contributionDetail([...rotated].map(name=>byName.get(name)))});
  const partyDps=r=>1000*r.total/r.duration;
  const otherDps=r=>1000*(r.total-r.roster.reduce((sum,m)=>sum+m.damage,0))/r.duration;
  const other=otherDps(current)-otherDps(previous);
  if(other)factors.push({name:'Other credited sources',delta:other,detail:''});
  factors.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||a.name.localeCompare(b.name));

  const rate=(r,key,unit)=>{
    if(!r.roomYields.every(room=>Number.isFinite(room[key])))return null;
    return r.roomYields.reduce((sum,room)=>sum+room[key],0)*unit/r.duration;
  };
  const xpRate=r=>Number.isFinite(r.xp)?r.xp*3600000/r.duration:null;
  const metrics=[['Party DPS',partyDps(previous),partyDps(current)],['Kill XP/hour',xpRate(previous),xpRate(current)],
    ['Kills/min',rate(previous,'kills',60000),rate(current,'kills',60000)]];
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
  return {cave,ended:previous.ended,oldMs:previous.duration,newMs:current.duration,metrics,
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
  add('p','Previous hunt ended '+new Date(result.ended).toLocaleString()+'. Captured '+comparisonDuration(result.oldMs)+' previously and '+comparisonDuration(result.newMs)+' this hunt.');
  const metrics=add('dl','');metrics.className='comparisonMetrics';
  for(const [label,old,now] of result.metrics){
    const cell=add('div','',metrics);add('dt',label,cell);
    const both=Number.isFinite(old)&&Number.isFinite(now);
    const change=both?signedHuntNumber(now-old)+(old>0?' ('+signedHuntNumber(100*(now-old)/old)+'%)':''):'—';
    add('dd',change,cell);
    const number=n=>Number.isFinite(n)?comparisonNumber.format(n):'—';
    add('small',number(old)+' → '+number(now),cell);
  }
  const swapped=result.left.length||result.joined.length;
  add('h3','Recruit rotation');
  if(swapped){
    const parts=[];
    if(result.left.length)parts.push('Out · '+result.left.join(', '));
    if(result.joined.length)parts.push('In · '+result.joined.join(', '));
    add('p',parts.join('   /   ')+'   ·   '+signedHuntNumber(result.rotationDelta)+' combined DPS change');
  }else add('p',result.rotationKnown?'The recruit lineup stayed the same.':'The recorded lineup changed within a hunt or was incomplete.');
  if(result.focus.length){
    if(result.bottom.length)add('p','Previous lowest '+(result.bottom.length===1?'contributor':'contributors')+' among recruits · '+result.bottom.join(', ')+'.');
    const table=add('div','');table.className='tablewrap';
    metricTable(table,['Recruit / weapon','Previous DPS','This hunt DPS','Δ total DPS'],result.focus.map(({name,old,now,delta})=>{
      const weapons=[...new Set([old?.weapons,now?.weapons].filter(Boolean))].join(' → ');
      return [name+' · '+weapons,old?comparisonNumber.format(old.dps):'—',now?comparisonNumber.format(now.dps):'—',signedHuntNumber(delta)];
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
  }else add('p','All recorded contributions held steady.');
  if(result.context.length)add('p','Hunt conditions · '+result.context.join('. ')+'.');
  root.prepend(panel);
}

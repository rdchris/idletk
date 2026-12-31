// Keep support transfers out of the direct-only combat view. A dash means
// that a hit lacked verified HP or that there was no useful baseline.
function legendaryRows(actors){
  const rows=[];
  for(const [actor,stats] of actors)for(const p of Object.values(stats.positions||{})){
    if(p.rarity!=='legendary'||(!p.turns&&p.direct===0))continue;
    const damage=p.direct;
    const estimate=p.lost&&p.targets>=3&&p.fired>=2&&p.forced>0?
      p.forced*p.lost/p.targets:null;
    rows.push({...p,actor,damage,estimate});
  }
  const order={main:0,bag:1,recruit:2,unknown:3};
  return rows.sort((a,b)=>order[a.slot]-order[b.slot]||a.number-b.number||a.actor.localeCompare(b.actor));
}
function drawLegendary(actors,ms,effective){
  const rows=legendaryRows(actors),root=$('legendRows');
  const fmt=value=>Number.isFinite(value)?meterNumber(Math.round(value)):'—';
  const total=rows.reduce((sum,p)=>sum+p.damage,0);
  setText($('legendTotal'),'Legendary weapons · '+fmt(total)+(effective?' effective':' gross')+' damage');
  root.replaceChildren();
  if(!rows.length){
    root.textContent='Waiting for a verified legendary weapon hit or Retribution turn.';
    return;
  }
  function add(parent,tag,text){
    const node=document.createElement(tag);
    if(text!=null)node.textContent=text;
    parent.append(node);return node;
  }
  for(const p of rows){
    const row=add(root,'article'),source=add(row,'div'),amount=add(row,'div'),turns=add(row,'div');
    turns.className='opportunities';
    add(source,'b',readableItem(p.item).replace(/ p+$/,plus=>'+'.repeat(plus.length-1)).replace(/\b[a-z]/g,c=>c.toUpperCase()));
    add(source,'small',p.actor+' · '+positionLabel(p));
    add(amount,'b',fmt(p.damage)+' damage');
    add(amount,'small',fmt(ms>0?p.damage*60000/ms:NaN)+' DMG/M');
    const recruit=p.slot==='recruit';
    add(amount,'small',(recruit?'Retribution ':'Overcharge ')+fmt(p.forced));
    if(!p.turns){
      add(turns,'small',recruit?'No Retribution turns observed':'Outside companion order');
      continue;
    }
    const empty=p.turns-p.fired-p.denied;
    add(turns,'b',p.fired+' fired · '+p.denied+' lost turn'+(p.denied===1?'':'s'));
    const possible=p.targets+p.lost;
    if(possible){
      const percent=100*p.lost/possible;
      const bar=add(turns,'span');bar.className='orderBar';
      add(bar,'i').style.width=percent+'%';
      add(turns,'small',p.lost+' of '+possible+' targets lost ('+percent.toFixed(1)+'%)');
    }
    if(empty)add(turns,'small',empty+' empty at start or unverified');
    if(p.lost)add(turns,'small',p.estimate==null?'Too few hits to estimate loss':'Est. '+fmt(p.estimate)+' damage displaced');
  }
}

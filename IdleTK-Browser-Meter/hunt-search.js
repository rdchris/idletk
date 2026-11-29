function matchesHunt(h,f){
  const normalize=text=>text.toLowerCase().replace(/['’]s\b/g,'').replaceAll('_',' ').replace(/([a-z])\s+(?=\d)/g,'$1').trim();
  const has=(text,term)=>normalize(text).includes(normalize(term));
  return has([h.rooms,h.cave,h.roomKeys].join(' '),f.room)&&(!f.xp||(h.xp!==null&&h.xp>=Number(f.xp)))&&
    ((!f.low&&!f.high)||(Number.isFinite(h.low)&&(!f.low||h.high>=Number(f.low))&&(!f.high||h.low<=Number(f.high))))&&
    ((!f.actor&&!f.weapon)||[...h.members].some(([name,weapons])=>has(name,f.actor)&&[...weapons].some(w=>has(w,f.weapon))));
}
let searchGeneration=0,huntLimit=30;
async function listHunts(reset){
  const token=++searchGeneration,form=$('huntFilters'),f=Object.fromEntries(new FormData(form));if(reset)huntLimit=30;else huntLimit+=30;
  if(f.low&&f.high&&Number(f.low)>Number(f.high)){$('huntMatches').textContent='Enter a maximum mana at least as large as the minimum.';return}
  const best=[];let count=0;
  const score=h=>h[f.order==='heading'?'date':f.order]??-Infinity;
  const fields=[h=>h.date||null,h=>h.cave,h=>h.sentryDps,h=>h.sentryDpsPerMana,h=>h.sentryDamage,h=>h.xp,h=>h.rate,
    h=>Number.isFinite(h.low)?h.low:null,h=>h.avg,h=>[...h.members.keys()].sort().join(' / '),h=>h.sentryPct];
  const fallback=(a,b)=>score(b)-score(a)||b.date-a.date||a.id.localeCompare(b.id);
  $('huntMatches').textContent='Searching hunts…';
  await visitHuntSummaries(h=>{
    if(!matchesHunt(h,f))return;
    count++;best.push(h);sortedBy('huntList',best,fields,fallback);
    if(best.length>huntLimit)best.pop();
  });
  if(token!==searchGeneration)return;
  const box=$('huntList');box.replaceChildren();$('moreHunts').hidden=count<=huntLimit;
  $('huntMatches').textContent=count?best.length+' of '+count+' hunts':'No matching hunts. Clear filters or record a hunt with the meter connected.';
  if(!count){$('huntDetails').replaceChildren();detailVersion++;return}
  const number=v=>v==null?'—':format(v);
  const orderColumns={date:0,sentryDps:2,sentryDpsPerMana:3,sentryDamage:4,xp:5,rate:6,sentryPct:10};
  metricTable(box,['Hunt','Cave','Total DPS','DPS per 1M Sonia max mana','Sentry damage','Kill XP','XP / hr','Max mana','Avg. current mana','Party and weapons','Sentry time','Compare'],best.map(h=>[
    h.date?new Date(h.date).toLocaleString():'Legacy hunt',h.cave||'—',number(h.sentryDps),number(h.sentryDpsPerMana),number(h.sentryDamage),number(h.xp),number(h.rate),
    Number.isFinite(h.low)?number(h.low)+(h.high!==h.low?'–'+number(h.high):''):'—',number(h.avg),
    [...h.members].map(([name,ws])=>name+' · '+[...ws].join(' / ')).join('\n'),formatSentryPercent(h.sentryPct),'']),{key:'huntList',skip:[11],descending:[0,2,3,4,5,6,7,8,10],
      initial:{col:orderColumns[f.order],desc:true},refresh:()=>{
      const select=form.elements.order,order=ledgerOrders.get('huntList');
      let custom=select.querySelector('option[value="heading"]');
      if(!custom){custom=new Option('','heading');select.add(custom)}
      custom.textContent=box.querySelectorAll('th')[order.col].textContent+' '+(order.desc?'↓':'↑');
      select.value='heading';return listHunts(true).catch(fail);
    }});
  [...box.querySelectorAll('tbody tr')].forEach((row,i)=>{const list=row.cells[9],text=list.textContent;
    for(const side of ['A','B']){
      const pick=document.createElement('button');pick.disabled=!!best[i].excluded;pick.title=pick.disabled?'Tiger Palace hunts are archived separately.':'';pick.textContent='Set '+side;pick.setAttribute('aria-label','Set hunt '+side+' to '+row.cells[0].textContent);pick.onclick=()=>pickHunt(side,best[i]);row.cells[11].append(pick)
    }
    if(best[i].members.size>2){const d=document.createElement('details'),title=document.createElement('summary'),items=document.createElement('p');
      d.className='partyLoadout';title.textContent=best[i].members.size+' members · view weapons';items.textContent=text;d.append(title,items);list.replaceChildren(d)}
    const b=document.createElement('button');b.textContent=row.cells[0].textContent;b.onclick=async()=>{try{await showHunt(best[i].id);$('huntDetails').focus();$('huntDetails').scrollIntoView({block:'start'})}catch(e){fail(e)}};row.cells[0].replaceChildren(b)});
}
$('huntFilters').onsubmit=e=>{e.preventDefault();$('huntDetails').replaceChildren();detailVersion++;listHunts(true).catch(fail)};
$('huntFilters').onreset=()=>{$('huntFilters').elements.order.querySelector('option[value=heading]')?.remove();ledgerOrders.delete('huntList');queueMicrotask(()=>listHunts(true).catch(fail))};

$('huntFilters').elements.order.onchange=e=>{if(e.target.value!=='heading'){ledgerOrders.delete('huntList');e.target.querySelector('option[value=heading]')?.remove()}listHunts(true).catch(fail)};

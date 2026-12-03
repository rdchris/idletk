// Shared by the live meter and archive. Model-backed tables sort before limiting results.
const ledgerOrders=new Map();
const ledgerCollator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
const numericParts=new Intl.NumberFormat().formatToParts(12345.6);
const groupMark=numericParts.find(p=>p.type==='group')?.value||',';
const decimalMark=numericParts.find(p=>p.type==='decimal')?.value||'.';
function sortableValue(value){
  if(typeof value!=='string')return Number.isFinite(value)?value:null;
  const text=value.trim();
  if(!text||['—','Unknown','Untested','Unmeasured','Unpriced'].includes(text))return null;
  const time=/^(\d+)m\s+(\d+)s$/.exec(text);
  if(time)return Number(time[1])*60+Number(time[2]);
  const compact=/^([+−-]?\d+(?:\.\d+)?)(K|M|B|T|Qa|Qi)$/.exec(text);
  if(compact)return Number(compact[1].replace('−','-')) * 1000 ** meterUnits.indexOf(compact[2]);
  const normalized=text.replaceAll(groupMark,'').replace(decimalMark,'.').replaceAll('−','-').replace(/%$/,'');
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized)?Number(normalized):text;
}
function compareValues(a,b,desc){
  if(a==null||b==null)return a==null?(b==null?0:1):-1;
  const result=typeof a==='number'&&typeof b==='number'?a-b:ledgerCollator.compare(String(a),String(b));
  return desc?-result:result;
}
function sortedBy(key,values,fields,fallback){
  const order=ledgerOrders.get(key),get=order&&fields[order.col];
  if(!get)return values.sort(fallback);
  return values.sort((a,b)=>compareValues(get(a),get(b),order.desc)||fallback(a,b));
}
function sortableTable(table,config={}){
  const heads=[...table.tHead.rows[0].cells],labels=heads.map(th=>th.textContent);
  const key=config.key||((table.closest('[id]')?.id||'ledger')+'|'+labels.join('|'));
  function mark(){
    const order=ledgerOrders.get(key)??config.initial;
    heads.forEach((th,col)=>{
      if(order?.col===col)th.setAttribute('aria-sort',order.desc?'descending':'ascending');
      else th.removeAttribute('aria-sort');
    });
  }
  function sortDom(){
    const order=ledgerOrders.get(key);if(!order)return;
    const body=table.tBodies[0],values=[...body.rows].map(tr=>{
      const cell=tr.cells[order.col];
      const value=cell?.dataset.sortValue??cell?.textContent;
      return {tr,value:cell?.dataset.sortType==='number'&&value?sortableValue(Number(value)):sortableValue(value)};
    });
    values.sort((a,b)=>compareValues(a.value,b.value,order.desc));
    for(const [i,{tr}] of values.entries())if(body.rows[i]!==tr)body.insertBefore(tr,body.rows[i]||null);
  }
  heads.forEach((th,col)=>{
    const label=labels[col];
    th.scope='col';
    if(config.skip?.includes(col))return;
    const button=document.createElement('button');button.type='button';button.className='sortColumn';
    button.textContent=label;button.title='Sort by '+label;th.replaceChildren(button);
    button.onclick=()=>{
      const prior=ledgerOrders.get(key)??config.initial;
      const first=table.tBodies[0]?.rows[0]?.cells[col]?.textContent;
      const descending=config.descending?.includes(col)??(typeof sortableValue(first)==='number');
      ledgerOrders.set(key,{col,desc:prior?.col===col?!prior.desc:descending});
      mark();
      if(config.refresh){
        const hadFocus=document.activeElement===button;
        Promise.resolve(config.refresh()).then(()=>{
          if(hadFocus&&!button.isConnected&&document.activeElement===document.body){
            const next=[...document.querySelectorAll('table')].find(t=>t.dataset.sortKey===key);
            next?.tHead.rows[0].cells[col].querySelector('button')?.focus({preventScroll:true});
          }
        });
      }else sortDom();
    };
  });
  table.dataset.sortKey=key;mark();
  if(!config.refresh)queueMicrotask(sortDom);
}

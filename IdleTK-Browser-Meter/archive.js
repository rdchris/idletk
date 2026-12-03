const $=id=>document.getElementById(id);
const profiles=new Map();
const format=n=>Number.isFinite(n)?n.toLocaleString(undefined,{maximumFractionDigits:1}):'—';
let refreshVersion=0;
function note(text){$('notice').textContent=text}
function fail(e){note('Archive could not complete the request · '+e.message)}
function options(el,items,first){
  const old=el.value;el.replaceChildren(...(first?[new Option(first,'')]:[]),...items.map(([key,label])=>new Option(label,key)));
  if([...el.options].some(o=>o.value===old))el.value=old;
}
function list(items){return [...new Set(items)].sort((a,b)=>a.localeCompare(b))}
// Older profiles predate bag readings. Look back through captures until Sonia has one.
let legacyProfileBag;
async function legacySoniaProfileBag(){
  const result={};
  await transact('runs','readonly',store=>{
    const range=IDBKeyRange.bound(['Capture',0],['Capture',Number.MAX_SAFE_INTEGER]);
    const request=store.index('captureDate').openCursor(range,'prev');
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor)return;
      const row=cursor.value,items=recordedBagItems(row);
      if(items){result.bagReading=JSON.stringify(items);return}
      cursor.continue();
    };
  });
  return result;
}
async function refresh(){
  const token=++refreshVersion;const next=new Map(defaultCharacters.map(name=>[name,{name}]));await scanArchive('profiles',null,p=>next.set(p.name,p));if(token!==refreshVersion)return;
  const sonia=[...next.values()].find(p=>p.name.toLowerCase()==='sonia');
  if(sonia&&!sonia.bagReading){
    legacyProfileBag??=legacySoniaProfileBag().catch(error=>{legacyProfileBag=null;throw error});
    Object.assign(sonia,await legacyProfileBag);
    if(token!==refreshVersion)return;
  }
  profiles.clear();for(const [name,p] of next)profiles.set(name,p);
}
$('refresh').onclick=()=>{refresh().catch(fail);refreshVisibleHuntArchive()};
refresh().catch(fail);

const vortexFields={
  dps:['Group DPS',334848558,1],mana:['Max mana',97052899,1],vita:['Max vita',84304703,1],
  armor:['Final armor',-80,-500,0],interval:['Seconds per roll',1,.01,120],
  player:['Player share %',74.6,0,100],spells:['Spell share of group %',50,0,100],
  eligible:['Repeatable damage %',80,0,100],cover:['Effect coverage %',75,0,100],
  wounds:['Average wounds',4,0,8],low:['Below-half exposure %',50,0,100],
  targets:['Bloom targets',2,0,100],retained:['Tick after defense %',70,0,100],
  scaling:['Mana-sensitive DPS %',80,0,100]
};
let vortexEvidence=[],vortexCave='',vortexEffective=false;
function refreshVortex(visits,cave,effective){
  vortexEvidence=visits.filter(v=>!cave||v.cave===cave);
  vortexCave=cave;vortexEffective=effective;
  if($('vortexPanel').open)drawVortex();
}
function vortexNode(parent,tag,text){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  parent.append(node);
  return node;
}
function drawVortex(){
  const p={};
  for(const key of Object.keys(vortexFields)){
    const input=$('vx-'+key);
    if(!input.checkValidity()||!Number.isFinite(input.valueAsNumber)){
      $('vxSummary').textContent='Check the model inputs before comparing gear.';
      $('vxRows').replaceChildren();return;
    }
    p[key]=input.valueAsNumber;
  }
  const data=vortexStudy(vortexEvidence),type=$('vxType').value,rank=$('vxRank').value;
  let cards={};
  try{cards=JSON.parse(localStorage.getItem(vortexManaKey))||{}}catch{}
  const fmt=n=>Number.isFinite(n)?Math.round(n).toLocaleString():'—';
  const signed=n=>n>0?'+'+fmt(n):fmt(n);
  const pct=n=>Number.isFinite(n)?(n>0?'+':'')+(100*n).toFixed(1)+'%':'—';
  const name=id=>id.replace(/_p+$/,s=>'+'.repeat(s.length-1)).replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
  const rows=vortexGear.filter(g=>type==='All gear'||type===(g.effect?'Legendaries':g.slot==='Armor'?'Armor':'Rares')).map(g=>{
    const r=data.get(g.id),sample=r?.samples[0];
    const effect=vortexRate(g.id,p);
    const card=g.slot==='Armor'?g.id:rank+g.id;
    const mana=cards[card]??vortexRankMana[card]??(rank==='oh_san_'?cards[g.id]:null);
    const stats=rank&&Number.isFinite(mana)?p.scaling/100*mana/p.mana:null;
    const theory=effect==null&&stats==null?null:(effect??0)+(stats??0);
    const tagged=r&&!r.unknown&&r.tagged>0?r.tagged*1000/r.ms:null;
    return {...g,r,sample,theory,tagged,stats};
  });
  const order=$('vxOrder').selectedIndex;
  const sort=r=>(order===1?r.sample?.rate:order===2?r.tagged:r.theory)??-Infinity;
  rows.sort((a,b)=>sort(b)-sort(a)||a.id.localeCompare(b.id));
  const count=new Set(vortexEvidence.map(v=>v.hunt)).size;
  $('vxSummary').textContent='Theory · '+fmt(p.dps)+' gross DPS baseline · '+(rank?'effect + available mana':'effects only')+
    '   /   '+(vortexCave||'All caves')+' · '+count+' eligible hunt'+(count===1?'':'s')+' · '+(vortexEffective?'effective':'gross')+' evidence'+
    (data.size?'':' · No Vortex gear recorded yet')+(!rank&&type!=='Legendaries'?' · Select a rank for stat estimates':'');
  const root=$('vxRows');root.replaceChildren();
  for(const g of rows){
    const d=vortexNode(root,'details'),head=vortexNode(d,'summary'),s=g.sample;
    const info=vortexNode(head,'span');
    vortexNode(info,'b',name(g.id));
    vortexNode(info,'small',g.cave+' · '+g.slot+(g.effect?' · '+g.effect:''));
    const metric=(label,value,detail)=>{
      const col=vortexNode(head,'span');
      vortexNode(col,'small',label);vortexNode(col,'b',value);vortexNode(col,'small',detail);
    };
    metric('Theory Δ DPS',g.theory==null?'—':signed(g.theory*p.dps),g.theory==null?'No projection':vortexGrade(g.theory)+' · '+pct(g.theory)+(rank&&g.stats==null?' · effect only':''));
    metric('Tagged DPS',fmt(g.tagged),g.r?fmt(g.r.ms/60000)+' min equipped':'No exposure');
    metric('Group DPS',g.r?fmt(g.r.damage*1000/g.r.ms):'—','While equipped');
    const rated=s&&s.n>=3&&s.m>=3&&(s.low>0||s.high<0);
    metric('Matched Δ DPS',s?signed(s.delta):'—',s?(rated?vortexGrade(s.rate):'Tentative')+' · '+pct(s.rate):'No matched swap');
    if(s)vortexNode(head,'small','vs '+name(s.other)+' · '+s.n+' / '+s.m+' hunts').className='vxCompare';
    vortexNode(d,'p',g.note+(rank?(g.stats==null?' No mana card available.':' Estimated mana contribution '+signed(g.stats*p.dps)+' DPS.'):''));
    if(g.r)for(const x of g.r.samples){
      vortexNode(d,'p',x.cave+' · '+x.slot+' · '+name(x.item)+' vs '+name(x.other)+' · '+x.n+' / '+x.m+
        ' hunts · '+signed(x.delta)+' DPS ('+pct(x.rate)+') · observed difference range '+signed(x.low)+' to '+signed(x.high));
    }
  }
}
for(const [key,[label,value,min,max]] of Object.entries(vortexFields)){
  const field=vortexNode($('vxInputs'),'label',label),input=vortexNode(field,'input');
  Object.assign(input,{id:'vx-'+key,type:'number',step:'any',required:true,value,min});
  if(max!=null)input.max=max;
}
$('vortexPanel').addEventListener('toggle',()=>{if($('vortexPanel').open)drawVortex()});
$('vortexPanel').addEventListener('change',drawVortex);
window.addEventListener('storage',e=>{if(e.key===vortexManaKey&&$('vortexPanel').open)drawVortex()});

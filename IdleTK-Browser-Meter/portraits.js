// Reads the active game scene. Only the detached canvas is drawn to.
function readRosterArt(){
  const scene=this;
  if(!scene)return [];
  let customNames=[];try{customNames=(localStorage.getItem('tk_fake_names')||'').split(',').map(n=>n.replace(/\s*\(\s*[mf]\s*\)\s*$/i,'').trim()).filter(Boolean).map(name=>({name}))}catch{}
  const actors=[scene.player,...(scene._troopAllies||[]).filter(a=>a?._isRecruit&&a._alive)];
  function portrait(doll){
    const look=doll?._appearance;if(!look?.body)return '';
    const family=doll._weaponFamily;
    const motion=family==='bow'?'BOW_WALK_DOWN':family?(doll._hasShield?'WALK_DOWN_WEAPON_SHIELD':'WALK_DOWN_WEAPON'):'WALK_DOWN';
    const index={WALK_DOWN:6,WALK_DOWN_WEAPON_SHIELD:18,WALK_DOWN_WEAPON:38,BOW_WALK_DOWN:58}[motion];
    const order=doll._drawOrders?.[index]||'bhws', parts=[];
    for(const code of order){
      const layer={b:'body',h:'head',w:'weapon',s:'shield'}[code];
      if(!layer||!look[layer])continue;
      const sprite=doll['_'+layer],tex=sprite?.texture,prefix=look[layer].framePrefix;
      if(!tex?.frames||!prefix){if(layer==='body'||layer==='head')return '';continue}
      const action=layer==='weapon'?(family==='bow'?'BOW_WALK_DOWN':'WALK_DOWN'):layer==='shield'?'WALK_DOWN':motion;
      const base=prefix+'_'+action;
      const f=tex.frames[base+'_0']||tex.frames[base+'_0_p0']||tex.frames[base];
      if(!f?.source?.image||f.rotated){if(layer==='body'||layer==='head')return '';continue}
      const meta=tex.customData?.meta;
      const ox=meta?.pivot&&meta?.cell?meta.pivot.x/meta.cell.w:(sprite.originX??0.5);
      const oy=meta?.pivot&&meta?.cell?meta.pivot.y/meta.cell.h:(sprite.originY??0.5);
      const x=(f.x||0)-ox*(f.realWidth||meta?.cell?.w||f.cutWidth);
      const y=(f.y||0)-oy*(f.realHeight||meta?.cell?.h||f.cutHeight);
      parts.push({image:f.source.image,f,sx:1,sy:1,x,y,x2:x+f.cutWidth,y2:y+f.cutHeight});
    }
    if(!parts.length)return '';
    const left=Math.min(...parts.map(p=>Math.min(p.x,p.x2))),top=Math.min(...parts.map(p=>Math.min(p.y,p.y2)));
    const right=Math.max(...parts.map(p=>Math.max(p.x,p.x2))),bottom=Math.max(...parts.map(p=>Math.max(p.y,p.y2)));
    if(!(right>left&&bottom>top))return '';
    const out=document.createElement('canvas');out.width=64;out.height=64;const ctx=out.getContext('2d');
    ctx.imageSmoothingEnabled=false;const scale=60/Math.max(right-left,bottom-top);
    ctx.translate((64-(right-left)*scale)/2,(64-(bottom-top)*scale)/2);ctx.scale(scale,scale);ctx.translate(-left,-top);
    for(const p of parts){const f=p.f;ctx.save();ctx.translate(p.x,p.y);ctx.scale(p.sx,p.sy);ctx.drawImage(p.image,f.cutX,f.cutY,f.cutWidth,f.cutHeight,0,0,f.cutWidth,f.cutHeight);ctx.restore()}
    return out.toDataURL('image/png');
  }
  return actors.slice(0,40).map(a=>{
    const spells={};
    if(a===scene.player)for(const [id,def] of (scene._spellDefs||[])){
      if(Object.keys(spells).length>=128)break;
      const description=def?.description||def?.cast?.description;
      if(typeof description==='string'&&a.knownSpells?.has(id))spells[id]=description.slice(0,450);
    }
    let image='';try{image=portrait(a.paperDoll)}catch{}
    return {members:a===scene.player?customNames.concat((scene.player.clanMembers||[]).map(m=>({name:m.name,role:m.classId||'',weapon:m.equipment?.weapon||m.legendaryId||''}))):undefined,name:a.name||'Player',role:a===scene.player?(a.baseClass||'Player'):(a.classId||'Recruit'),portrait:image,pose:"front-idle",spells,
      kit:(a._kit||[]).filter(k=>!a._kitDisabled?.has(k.id)).map(k=>k.label).join(' / '),weapon:a._weaponProc?.key||a._weaponPassive?.key||'',passive:a._weaponPassive?.summary||''};
  });
}
let artBusy=false;
async function refreshPortraits(){
  if(!ready||artBusy)return;
  artBusy=true;const token=generation,hunt=huntId;
  try{
    const roster=await withGameScene(readRosterArt);
    if(token!==generation||hunt!==huntId)return;
    if(!Array.isArray(roster)||!roster.length)throw Error('Roster unavailable');
    const members=roster[0]?.members||[];delete roster[0].members;
    recordProfiles([...members,...roster]).catch(journalError);
    for(const person of live.people.values())person.roster=false;
    for(const person of roster){const prev=live.people.get(person.name)||{};if(live.people.has(person.name)||live.people.size<LIMIT.actors)live.people.set(person.name,{...prev,...person,roster:true})}
    const count=roster.filter(p=>p.portrait).length;
    $('artStatus').textContent=count===roster.length?'':count+' of '+roster.length+' portraits available';updated=true;
  }catch{if(token===generation&&hunt===huntId)$('artStatus').textContent='Portraits unavailable in this scene. You can retry during a hunt.'}
  finally{artBusy=false;if(ready&&hunt!==huntId)refreshPortraits()}
}
const portraitButton=$('portraits');
portraitButton.setAttribute('aria-pressed',String(localStorage.getItem('ledger-party-portraits')!=='false'));
portraitButton.onclick=()=>{
  const show=portraitButton.getAttribute('aria-pressed')!=='true';
  portraitButton.setAttribute('aria-pressed',String(show));
  localStorage.setItem('ledger-party-portraits',String(show));
  if(show&&!$('hunt').value)refreshPortraits();
};

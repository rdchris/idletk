// Reads the active game scene. Only the detached canvas is drawn to.
function readRosterArt(weaponInfo){
  const scene=this;
  if(!scene)return [];
  let customNames=[];try{customNames=(localStorage.getItem('tk_fake_names')||'').split(',').map(n=>n.replace(/\s*\(\s*[mf]\s*\)\s*$/i,'').trim()).filter(Boolean).map(name=>({name}))}catch{}
  const actors=[scene.player,...(scene._troopAllies||[]).filter(a=>a?._isRecruit&&a._alive)];
  function characterArt(doll){
    const art={},look=doll?._appearance;
    if(!look)return art;
    const family=doll._weaponFamily;
    const motion=family==='bow'?'BOW_WALK_DOWN':family?(doll._hasShield?'WALK_DOWN_WEAPON_SHIELD':'WALK_DOWN_WEAPON'):'WALK_DOWN';
    function frame(layer,action){
      const prefix=look[layer]?.framePrefix,frames=doll['_'+layer]?.texture?.frames;
      if(!prefix||!frames)return;
      const base=prefix+'_'+action;
      const f=frames[base+'_0']||frames[base+'_0_p0']||frames[base];
      if(f?.source?.image&&!f.rotated&&f.cutWidth>0&&f.cutHeight>0)return f;
    }
    const head=frame('head',motion);
    const face=head||frame('head','WALK_DOWN');
    if(face){
      const {cutWidth:w,cutHeight:h}=face;
      // Pad the head so its full frame fits inside the chart's circular badge.
      const size=Math.ceil(Math.hypot(w,h))+2;
      const out=document.createElement('canvas');out.width=out.height=size;
      const ctx=out.getContext('2d');ctx.imageSmoothingEnabled=false;
      ctx.drawImage(face.source.image,face.cutX,face.cutY,w,h,Math.floor((size-w)/2),Math.floor((size-h)/2),w,h);
      art.face=out.toDataURL('image/png');
    }
    if(!look.body)return art;
    const index={WALK_DOWN:6,WALK_DOWN_WEAPON_SHIELD:18,WALK_DOWN_WEAPON:38,BOW_WALK_DOWN:58}[motion];
    const order=doll._drawOrders?.[index]||'bhws', parts=[];
    for(const code of order){
      const layer={b:'body',h:'head',w:'weapon',s:'shield'}[code];
      if(!layer||!look[layer])continue;
      const action=layer==='weapon'?(family==='bow'?'BOW_WALK_DOWN':'WALK_DOWN'):layer==='shield'?'WALK_DOWN':motion;
      const f=layer==='head'?head:frame(layer,action);
      if(!f){if(layer==='body'||layer==='head')return art;continue}
      const sprite=doll['_'+layer],meta=sprite.texture.customData?.meta;
      const ox=meta?.pivot&&meta?.cell?meta.pivot.x/meta.cell.w:(sprite.originX??0.5);
      const oy=meta?.pivot&&meta?.cell?meta.pivot.y/meta.cell.h:(sprite.originY??0.5);
      const x=Math.round((f.x||0)-ox*(f.realWidth||meta?.cell?.w||f.cutWidth));
      const y=Math.round((f.y||0)-oy*(f.realHeight||meta?.cell?.h||f.cutHeight));
      parts.push({layer,f,x,y});
    }
    if(!parts.length)return art;
    const left=Math.min(...parts.map(p=>p.x)),top=Math.min(...parts.map(p=>p.y));
    const right=Math.max(...parts.map(p=>p.x+p.f.cutWidth)),bottom=Math.max(...parts.map(p=>p.y+p.f.cutHeight));
    if(!(right>left&&bottom>top))return art;
    const out=document.createElement('canvas');out.width=right-left;out.height=bottom-top;
    const ctx=out.getContext('2d');ctx.imageSmoothingEnabled=false;
    for(const {f,x,y} of parts){
      ctx.drawImage(f.source.image,f.cutX,f.cutY,f.cutWidth,f.cutHeight,x-left,y-top,f.cutWidth,f.cutHeight);
    }
    art.portrait=out.toDataURL('image/png');
    return art;
  }
  return actors.slice(0,40).map(a=>{
    const spells={};
    if(a===scene.player)for(const [id,def] of (scene._spellDefs||[])){
      if(Object.keys(spells).length>=128)break;
      const description=def?.description||def?.cast?.description;
      if(typeof description==='string'&&a.knownSpells?.has(id))spells[id]=description.slice(0,450);
    }
    let art;try{art=characterArt(a.paperDoll)}catch{}
    const portraitItem=weaponInfo?.(scene,a)?.item||'';
    return {members:a===scene.player?customNames.concat((scene.player.clanMembers||[]).map(m=>({name:m.name,role:m.classId||'',weapon:m.equipment?.weapon||m.legendaryId||''}))):undefined,name:a.name||'Player',role:a===scene.player?(a.baseClass||'Player'):(a.classId||'Recruit'),...art,pose:"front-idle",spells,
      portraitItem,kit:(a._kit||[]).filter(k=>!a._kitDisabled?.has(k.id)).map(k=>k.label).join(' / '),weapon:a._weaponProc?.key||a._weaponPassive?.key||'',passive:a._weaponPassive?.summary||''};
  });
}
let artBusy=false,artRetryAfter=0;
async function refreshPortraits(){
  if(!ready||artBusy)return;
  artBusy=true;artRetryAfter=performance.now()+15000;const token=generation,hunt=huntId;
  try{
    const roster=await withGameScene(readRosterArt);
    if(token!==generation||hunt!==huntId)return;
    if(!Array.isArray(roster)||!roster.length)throw Error('Roster unavailable');
    const members=roster[0]?.members||[];delete roster[0].members;
    recordProfiles([...members,...roster]).catch(journalError);
    for(const person of live.people.values())person.roster=false;
    for(const person of roster){
      const prev=live.people.get(person.name)||{};
      if(live.people.has(person.name)||live.people.size<LIMIT.actors){
        if(person.portrait&&person.portrait!==prev.portrait)revision++;
        live.people.set(person.name,{...prev,...person,portrait:person.portrait||prev.portrait,face:person.face||(person.portrait?undefined:prev.face),
          portraitItem:person.portrait?person.portraitItem:prev.portraitItem,roster:true});
      }
    }
    const count=roster.filter(p=>p.portrait).length;
    $('artStatus').textContent=count===roster.length?'':count+' of '+roster.length+' portraits available';updated=true;
  }catch{if(token===generation&&hunt===huntId)$('artStatus').textContent='Portraits unavailable in this scene. You can retry during a hunt.'}
  finally{artBusy=false;if(ready&&hunt!==huntId)refreshPortraits()}
}

// Reuse the game's preload call so recruit emote atlases use the same hair dyes as the game.
function emoteAtlasBinding(source){
  const preload=source.match(/\.FACE_EMOTES&&([\w$]+)\(this,([\w$]+)\(this\.player\),([\w$]+)\(this\.player\)\)/);
  if(!preload)return '';
  const [,prepare,hair,dye]=preload;
  return 'tracker.prepareEmoteAtlas=(scene,actor)=>{try{'+prepare+'(scene,'+hair+'(actor),'+dye+'(actor))}catch{}};';
}

// Composites south-facing frames on a detached canvas.
function readRosterArt(weaponInfo,emoteChoices,prepareEmoteAtlas){
  const scene=this;
  if(!scene)return [];
  const actors=[scene.player,...(scene._troopAllies||[]).filter(a=>a?._isRecruit&&a._alive)].slice(0,40);
  function usableFrame(f){
    return f?.source?.image&&!f.rotated&&f.cutWidth>0&&f.cutHeight>0 ? f : null;
  }
  function part(f,sprite){
    const meta=sprite.texture.customData?.meta;
    const ox=meta?.pivot&&meta?.cell?meta.pivot.x/meta.cell.w:(sprite.originX??0.5);
    const oy=meta?.pivot&&meta?.cell?meta.pivot.y/meta.cell.h:(sprite.originY??0.5);
    const x=Math.round((f.x||0)-ox*(f.realWidth||meta?.cell?.w||f.cutWidth));
    const y=Math.round((f.y||0)-oy*(f.realHeight||meta?.cell?.h||f.cutHeight));
    return {f,x,y};
  }
  function composite(parts){
    if(!parts.length)return;
    const left=Math.min(...parts.map(p=>p.x)),top=Math.min(...parts.map(p=>p.y));
    const right=Math.max(...parts.map(p=>p.x+p.f.cutWidth)),bottom=Math.max(...parts.map(p=>p.y+p.f.cutHeight));
    if(!(right>left&&bottom>top))return;
    const out=document.createElement('canvas');out.width=right-left;out.height=bottom-top;
    const ctx=out.getContext('2d');ctx.imageSmoothingEnabled=false;
    for(const {f,x,y} of parts){
      ctx.drawImage(f.source.image,f.cutX,f.cutY,f.cutWidth,f.cutHeight,x-left,y-top,f.cutWidth,f.cutHeight);
    }
    return out.toDataURL('image/png');
  }
  function frame(doll,layer,action){
    const prefix=doll?._appearance?.[layer]?.framePrefix,frames=doll?.['_'+layer]?.texture?.frames;
    if(!prefix||!frames)return;
    const base=prefix+'_'+action;
    return usableFrame(frames[base+'_0']||frames[base+'_0_p0']||frames[base]);
  }
  function emoteArt(actor,emote,prepare){
    const doll=actor.paperDoll,head=doll?._appearance?.head;
    const body=frame(doll,'body','WALK_DOWN');
    if(!body||!head)return;
    const hair=/^hair_(\d+)(?:_h(\d+))?$/.exec(head.dyedAtlasKey||head.atlasKey||'');
    const id=Number(actor.hairId??hair?.[1]);
    const hairId=Number.isInteger(id)&&id>=0&&id<=101?id:51;
    const key='emote_'+hairId;
    const dye=Object.hasOwn(actor,'hairDye')?actor.hairDye:hair?.[2];
    const dyed=key+'_h'+dye,textures=scene.textures;
    if(prepare&&(!textures?.exists?.(key)||(dye!=null&&!textures.exists(dyed)))&&
        !scene._emoteLoadWaiters?.has(hairId)) prepare(scene,actor);
    const texture=textures?.exists?.(dyed)?textures.get(dyed):textures?.exists?.(key)?textures.get(key):null;
    const frames=texture?.frames;
    const face=usableFrame(frames?.[key+'_'+emote+'_0'] || (emote==='SLEEPING' && frames?.[key+'_SLEEP_0']));
    const meta=texture?.customData?.meta;
    if(face&&meta?.pivot&&meta.cell)return composite([part(body,doll._body),part(face,{texture})]);
  }
  if(emoteChoices){
    const wanted=new Map(emoteChoices), result=[];
    for(const actor of actors){
      const name=actor.name||'Player',emote=wanted.get(name);
      if(!emote)continue;
      let image;try{image=emoteArt(actor,emote,prepareEmoteAtlas)}catch{}
      if(image)result.push({name,emote,image});
    }
    return result;
  }
  function characterArt(actor){
    const doll=actor.paperDoll;
    const art={},look=doll?._appearance;
    if(!look)return art;
    const family=doll._weaponFamily;
    const motion=family==='bow'?'BOW_WALK_DOWN':family?(doll._hasShield?'WALK_DOWN_WEAPON_SHIELD':'WALK_DOWN_WEAPON'):'WALK_DOWN';
    const head=frame(doll,'head',motion);
    const face=head||frame(doll,'head','WALK_DOWN');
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
    if(actor===scene.player)art.boredPortrait=emoteArt(actor,'BORED');
    // The game's Celebrate pose uses body and head frames and hides held gear.
    const celebration=frame(doll,'body','CELEBRATE');
    const celebrationHead=celebration&&(frame(doll,'head','CELEBRATE')||frame(doll,'head','WALK_DOWN'));
    if(celebrationHead){
      const layers=[part(celebration,doll._body),part(celebrationHead,doll._head)];
      const order=doll._drawOrders?.[93];
      if(order?.includes('h')&&order.includes('b')&&order.indexOf('h')<order.indexOf('b'))layers.reverse();
      art.celebratePortrait=composite(layers);
    }
    const index={WALK_DOWN:6,WALK_DOWN_WEAPON_SHIELD:18,WALK_DOWN_WEAPON:38,BOW_WALK_DOWN:58}[motion];
    const order=doll._drawOrders?.[index]||'bhws', parts=[];
    for(const code of order){
      const layer={b:'body',h:'head',w:'weapon',s:'shield'}[code];
      if(!layer||!look[layer])continue;
      const action=layer==='weapon'?(family==='bow'?'BOW_WALK_DOWN':'WALK_DOWN'):layer==='shield'?'WALK_DOWN':motion;
      const f=layer==='head'?head:frame(doll,layer,action);
      if(!f){if(layer==='body'||layer==='head')return art;continue}
      parts.push(part(f,doll['_'+layer]));
    }
    art.portrait=composite(parts);
    return art;
  }
  let customNames=[];try{customNames=(localStorage.getItem('tk_fake_names')||'').split(',').map(n=>n.replace(/\s*\(\s*[mf]\s*\)\s*$/i,'').trim()).filter(Boolean).map(name=>({name}))}catch{}
  return actors.map(a=>{
    const spells={};
    if(a===scene.player)for(const [id,def] of (scene._spellDefs||[])){
      if(Object.keys(spells).length>=128)break;
      const description=def?.description||def?.cast?.description;
      if(typeof description==='string'&&a.knownSpells?.has(id))spells[id]=description.slice(0,450);
    }
    let art;try{art=characterArt(a)}catch{}
    let portraitItem='';
    try{portraitItem=weaponInfo?.(scene,a)?.item||''}catch{/* Keep the art and retry equipment on refresh. */}
    return {members:a===scene.player?customNames.concat((scene.player.clanMembers||[]).map(m=>({name:m.name,role:m.classId||'',weapon:m.equipment?.weapon||m.legendaryId||''}))):undefined,name:a.name||'Player',role:a===scene.player?(a.baseClass||'Player'):(a.classId||'Recruit'),...art,pose:"front-idle",spells,
      portraitItem,kit:(a._kit||[]).filter(k=>!a._kitDisabled?.has(k.id)).map(k=>k.label).join(' / '),weapon:a._weaponProc?.key||a._weaponPassive?.key||'',passive:a._weaponPassive?.summary||''};
  });
}
// A failed capture has no scene tracker. Read the player from the attached
// tab's live Phaser game, then release the temporary debugger handles.
async function unsupportedPlayerPortrait(){
  const objectGroup='unsupported-portrait-'+crypto.randomUUID();
  try{
    const {result}=await cmd('Runtime.evaluate',{expression:'globalThis.Phaser?.Game?.prototype',objectGroup});
    if(!result.objectId)return null;
    const {objects}=await cmd('Runtime.queryObjects',{prototypeObjectId:result.objectId,objectGroup});
    const reply=await cmd('Runtime.callFunctionOn',{objectId:objects.objectId,returnByValue:true,
      functionDeclaration:'function(){for(const game of this){const s=game.scene?.keys?.GameScene;if(!s?.sys?.isActive()||!s.player?.name)continue;return ('+readRosterArt.toString()+').call(s,null,[[s.player.name,"SAD"]])[0]||null}return null}'});
    const art=reply.result?.value;
    return art?.emote==='SAD'&&art.image?.startsWith('data:image/png;base64,')?art:null;
  }catch{return null}
  finally{await cmd('Runtime.releaseObjectGroup',{objectGroup}).catch(()=>{})}
}
let artBusy=false,artRetryAfter=0,partyArt=null;
function observePartyArt(roster,needsHuntArt=false){
  if(!ready)return;
  if(partyArt?.generation!==generation)partyArt={generation,roster:[],models:new Map()};
  const {roster:prior,models}=partyArt;
  const changed=roster.length!==prior.length||roster.some((member,index)=>
    member.name!==prior[index].name||member.item!==prior[index].item);
  partyArt.roster=roster;
  if(changed){
    const names=new Set(roster.map(member=>member.name));
    for(const name of models.keys())if(!names.has(name))models.delete(name);
    updated=true;
  }
  const retry=roster.length&&performance.now()>=artRetryAfter&&
    (roster.some(member=>!models.get(member.name)?.portrait)||!models.get(roster[0].name)?.boredPortrait);
  if(changed||needsHuntArt||retry)refreshPortraits();
}

function displayedParty(){
  if(!ready||partyArt?.generation!==generation)return [];
  return partyArt.roster.map(member=>({...member,...partyArt.models.get(member.name)}));
}

async function refreshPortraits(){
  if(!ready||artBusy)return;
  artBusy=true;artRetryAfter=performance.now()+15000;const token=generation,hunt=huntId;
  try{
    const roster=await withGameScene(readRosterArt);
    if(token!==generation||hunt!==huntId)return;
    if(!Array.isArray(roster)||!roster.length)throw Error('Roster unavailable');
    const members=roster[0]?.members||[];delete roster[0].members;
    const standing=roster.map(({boredPortrait,...person})=>{
      if(partyArt?.generation===token&&partyArt.roster.some(member=>member.name===person.name)){
        const previous=partyArt.models.get(person.name);
        partyArt.models.set(person.name,{portrait:person.portrait||previous?.portrait,
          face:person.face||previous?.face,boredPortrait:boredPortrait||previous?.boredPortrait});
      }
      return person;
    });
    recordProfiles([...members,...standing]).catch(journalError);
    updated=true;
    if(activeCave==='')return;
    for(const person of live.people.values())person.roster=false;
    for(const person of standing){
      const prev=live.people.get(person.name)||{};
      if(live.people.has(person.name)||live.people.size<LIMIT.actors){
        if(person.portrait&&person.portrait!==prev.portrait)revision++;
        live.people.set(person.name,{...prev,...person,portrait:person.portrait||prev.portrait,face:person.face||(person.portrait?undefined:prev.face),
          portraitItem:person.portrait?person.portraitItem:prev.portraitItem,roster:true});
      }
    }
    const count=standing.filter(p=>p.portrait).length;
    $('artStatus').textContent=count===standing.length?'':count+' of '+standing.length+' portraits available';
  }catch{if(token===generation&&hunt===huntId&&activeCave!=='')$('artStatus').textContent='Portraits unavailable in this scene. You can retry during a hunt.'}
  finally{artBusy=false;if(ready&&hunt!==huntId)refreshPortraits()}
}

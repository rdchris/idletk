// Use the game's looping status art, recruit and weapon proc effects, or spell definitions.
const effectSpriteSources={
  buff:{
    Ascent:36, Berserk:8, Stealth:2, Venom:0, Immunity:167,
    Inspire:115, 'The Group Rises':136, "Hyun Moo's Revival":136, Retribution:222,
    'Sea Breeze':'sea_breeze_poet', Sanctuary:'sea_breeze_poet', 'Harden Body':'harden_body_poet',
    Rage:35, Enchant:'enchant_warrior', Rampage:'rampage_warrior', Potence:'potence_warrior',
    Invincibility:167, 'Tree Bark':'tree_bark_rogue', "Tiger's Fury":'tigers_fury_rogue',
    "Baekho's Cunning":'baekhos_cunning', 'Shadow Figure':'shadow_figure_rogue', 'Venom Blade':'venom_blade_rogue',
    do:12, swift_sword:10, bear_helm:165, ice_robes:93, baekhos_fang:177, spectral_leaf:8, wisdom_of_the_ages:17
  },
  debuff:{
    Awe:230, Sleep:1, Requiem:1, musical_charm:1, midnight_sword:1, Taunt:145,
    Blind:'blind_mage', Charm:'endear_poet', Tragedy:'tragedy_poet', Fatigue:'requiem_poet',
    Scourge:'scourge_poet', Vex:'vex_mage', 'Ju Jak Curse':'ju_jak_curse_mage', 'Enchant sunder':'enchant_warrior',
    'Spear Trap · Pin':5, 'Spear Trap · Bleed':5, 'Sect Zap · Drench':199,
    staff_of_elements:47, sea_witchs_blade:159, cyclone_robes:9, faerie_light:96, midnight_cutlass:47,
    chung_ryong_casque:38, bluestones_cutlass:188, crystal_staff:36, winter_scepter:119,
    cursed_staff:33, corrupted_staff:52, fates_blade:0, chung_ryong_scale:0
  }
};

// Runs in the connected game tab, which already has the spell atlases loaded.
function readEffectSprites(_weaponInfo,sources){
  const scene=this;
  const spells=['poet','warrior','mage','rogue'].flatMap(role=>scene.cache?.json?.get(role+'_spells')?.spells??[]);
  const sample=document.createElement('canvas'),icon=document.createElement('canvas');
  const pixels=sample.getContext('2d',{willReadFrequently:true}),brush=icon.getContext('2d');
  if(!pixels||!brush)return [];
  function sprite(id){
    const key='spell_fx_'+id;
    const animation=scene.anims?.get(key+'_anim');
    const texture=scene.textures?.exists(key)?scene.textures.get(key):null;
    const frames=animation?.frames?.map(entry=>entry.frame)??texture?.getFrameNames().map(name=>texture.get(name))??[];
    // The opening frame can be blank. Pick a visible pose and crop the transparent margins.
    const candidates=new Set([0.25,0.5,0.75].map(at=>frames[Math.floor(at*frames.length)]));
    let best=0;
    for(const frame of candidates){
      if(!frame?.source?.image||frame.rotated||!(frame.cutWidth>0&&frame.cutHeight>0))continue;
      const scale=Math.min(1,64/Math.max(frame.cutWidth,frame.cutHeight));
      const width=Math.max(1,Math.round(frame.cutWidth*scale)),height=Math.max(1,Math.round(frame.cutHeight*scale));
      sample.width=width;sample.height=height;
      pixels.imageSmoothingEnabled=false;
      pixels.drawImage(frame.source.image,frame.cutX,frame.cutY,frame.cutWidth,frame.cutHeight,0,0,width,height);
      const data=pixels.getImageData(0,0,width,height).data;
      let left=width,right=-1,top=height,bottom=-1,score=0;
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const alpha=data[4*(y*width+x)+3];
        if(alpha<24)continue;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        score+=alpha;
      }
      if(score<=best)continue;
      best=score;
      icon.width=right-left+1;icon.height=bottom-top+1;
      brush.drawImage(sample,left,top,icon.width,icon.height,0,0,icon.width,icon.height);
    }
    return best?icon.toDataURL('image/png'):null;
  }
  const sprites=new Map(),results=[];
  for(const source of sources){
    const spell=typeof source==='string'?(scene._spellDefs?.get(source)??spells.find(def=>def.identifier===source)):null;
    const id=spell?.cast?.effectId??source;
    if(!Number.isInteger(id)||id<0)continue;
    if(!sprites.has(id)){
      try{sprites.set(id,sprite(id))}catch{sprites.set(id,null)}
    }
    if(sprites.get(id))results.push([source,sprites.get(id)]);
  }
  return results;
}

const effectSpriteCache=new Map();
function effectSpriteFor(source,requests){
  if(source===null)return null;
  const entry=effectSpriteCache.get(source);
  if(ready&&!entry?.image&&(entry?.generation!==generation||Date.now()>=entry.retryAt))requests.add(source);
  return entry?.image;
}
function renderEffectSprite(image,kind,key,requests){
  const sources=effectSpriteSources[kind];
  const sprite=effectSpriteFor(Object.hasOwn(sources,key)?sources[key]:null,requests);
  if(sprite&&image.getAttribute('src')!==sprite)image.src=sprite;
  image.hidden=!sprite;
}
function requestEffectSprites(requests){
  if(!requests.size)return;
  const token=generation,retryAt=Date.now()+15000;
  for(const source of requests)effectSpriteCache.set(source,{generation:token,retryAt});
  withGameScene(readEffectSprites,[...requests]).then(rows=>{
    if(token!==generation)return;
    for(const [source,image] of rows??[]){
      if(requests.has(source)&&typeof image==='string'&&image.length<=24000&&/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(image)){
        effectSpriteCache.set(source,{image});
        updated=true;
      }
    }
  }).catch(()=>{});
}

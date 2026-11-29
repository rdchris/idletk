// Keep the image content on its native pixel grid. Spare frame space is whole-pixel padding.
function showPortrait(image,source,featured=false,frame=featured?192:128,align='center'){
  if(image.getAttribute('src')===source&&image.dataset.frame===String(frame))return;
  image.classList.add('pixelPortrait');
  image.dataset.frame=String(frame);
  image.width=frame;image.height=frame;image.style.padding='0';
  function fit(){
    const w=image.naturalWidth,h=image.naturalHeight;
    if(!w||!h)return;
    const scale=Math.max(1,Math.floor(frame/Math.max(w,h)));
    image.width=w*scale;image.height=h*scale;
    const gapX=Math.max(0,frame-image.width),gapY=Math.max(0,frame-image.height);
    const left=Math.floor(gapX/2),top=align==='bottom'?gapY:Math.floor(gapY/2);
    image.style.padding=[top,gapX-left,gapY-top,left].map(n=>n+'px').join(' ');
  }
  image.onload=fit;
  if(image.getAttribute('src')!==source)image.src=source;
  if(image.complete)fit();
}

function memberAvatar(member,profile,frame,align){
  const img=document.createElement('img');
  img.alt='';img.loading='lazy';
  const classes=['warrior','rogue','mage','poet'];
  const role=[member.role,profile?.role].map(r=>String(r||'').toLowerCase()).find(r=>classes.includes(r));
  const fallback=(role||(member.role==='Player'||member.name==='Sonia'?'poet':'ally'))+'.png';
  const png=value=>typeof value==='string'&&value.startsWith('data:image/png;base64,');
  const saved=png(member.portrait),latest=png(profile?.portrait);
  img.title=saved?'Model captured during this hunt':latest?'Latest archived model':'Class portrait';
  img.onerror=()=>{img.onerror=null;img.title='Class portrait';showPortrait(img,fallback,false,frame,align)};
  showPortrait(img,saved?member.portrait:latest?profile.portrait:fallback,false,frame,align);
  return img;
}

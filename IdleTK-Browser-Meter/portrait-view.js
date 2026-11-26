// Keep the image content on its native pixel grid. Spare frame space is whole-pixel padding.
function showPortrait(image,source,featured=false){
  const frame=featured?192:128;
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
    const left=Math.floor(gapX/2),top=Math.floor(gapY/2);
    image.style.padding=[top,gapX-left,gapY-top,left].map(n=>n+'px').join(' ');
  }
  image.onload=fit;
  if(image.getAttribute('src')!==source)image.src=source;
  if(image.complete)fit();
}

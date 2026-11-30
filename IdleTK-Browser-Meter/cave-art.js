// Local room scenery is independent of hunt checkpoints and shared archives.
const caveArtPrefix = 'hunt-cave-art:';
const caveLayerPrefix = caveArtPrefix + 'rooms:';
const caveArtRoomLimit = 4;
const caveArtAttempts = new Map(), legacyArtCache = new Map();
const validCaveArt = image => typeof image === 'string' && image.length <= 85000 &&
  /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(image);

function caveLayers(value) {
  return {rooms: (Array.isArray(value?.rooms) ? value.rooms : []).filter(r =>
    typeof r?.map === 'string' && validCaveArt(r.ground)).slice(0,caveArtRoomLimit),
    monster: validCaveArt(value?.monster) ? value.monster : null};
}

// The original 192 × 96 postcard has a clean 64-pixel strip on either side.
// Retain the original center and reconstruct its repeating floor from those strips.
async function unpackCavePostcard(source) {
  const img = new Image();
  img.src = source;
  await img.decode();
  if (img.width !== 192 || img.height !== 96) return null;
  const canvas = document.createElement('canvas');
  canvas.width = img.width; canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img,0,0);
  const pixels = ctx.getImageData(0,0,192,96);
  const sample = (x,y) => (y*192+x)*4;
  const same = (a,b) => pixels.data[a] === pixels.data[b] && pixels.data[a+1] === pixels.data[b+1] &&
    pixels.data[a+2] === pixels.data[b+2];
  // Some maps alternate several tile variants. Remove exposed floor shades even
  // when a variant underneath the monster occurs at a different tile offset.
  const shade = i => ((pixels.data[i]>>3)<<10) | ((pixels.data[i+1]>>3)<<5) | (pixels.data[i+2]>>3);
  const floorShades=new Set();
  for(let y=0;y<96;y++)for(let x=0;x<192;x++)
    if(x<64||x>=128||y<16||y>=80)floorShades.add(shade(sample(x,y)));
  const exposed=new Uint8Array(64*64),queue=[];
  function visit(x,y){
    if(x<0||x>=64||y<0||y>=64)return;
    const i=y*64+x;
    if(exposed[i]||!floorShades.has(shade(sample(x+64,y+16))))return;
    exposed[i]=1;queue.push(i);
  }
  for(let i=0;i<64;i++){visit(i,0);visit(i,63);visit(0,i);visit(63,i)}
  for(let i=0;i<queue.length;i++){
    const x=queue[i]%64,y=queue[i]>>6;
    visit(x-1,y);visit(x+1,y);visit(x,y-1);visit(x,y+1);
  }
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const brush = sprite.getContext('2d'), mask = brush.createImageData(64,64);
  let left=64,top=64,right=-1,bottom=-1;
  for (let y=0;y<64;y++) for (let x=0;x<64;x++) {
    if(exposed[y*64+x])continue;
    const sx=x+64, sy=y+16, index=sample(sx,sy);
    let floor=false;
    for (let row=sy%16;!floor && row<96;row+=16) {
      for (let col=sx%16;col<192;col+=16) {
        if (col>=64 && col<128 && row>=16 && row<80) continue;
        if (same(index,sample(col,row))) {floor=true;break}
      }
    }
    if (floor) continue;
    mask.data.set(pixels.data.subarray(index,index+4),(y*64+x)*4);
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  let monster=null;
  if (right>=left) {
    brush.putImageData(mask,0,0);
    canvas.width=right-left+1; canvas.height=bottom-top+1;
    ctx.drawImage(sprite,-left,-top);
    monster=canvas.toDataURL();
  }
  canvas.width=64; canvas.height=96;
  ctx.drawImage(img,0,0,64,96,0,0,64,96);
  return {ground:canvas.toDataURL(),monster};
}

async function loadCaveArt(caves) {
  const storage = globalThis.chrome?.storage?.local;
  if (!storage || !caves.length) return new Map();
  const result = new Map();
  try {
    const names = [...new Set(caves)];
    const saved = await storage.get(names.flatMap(c => [caveArtPrefix+c,caveLayerPrefix+c]));
    await Promise.all(names.map(async name => {
      const art = caveLayers(saved[caveLayerPrefix+name]), old = saved[caveArtPrefix+name];
      if (validCaveArt(old) && (!art.rooms.length || !art.monster)) {
        if (!legacyArtCache.has(old)) legacyArtCache.set(old,unpackCavePostcard(old).catch(()=>null));
        const legacy = await legacyArtCache.get(old);
        if (legacy) {
          if (!art.rooms.length) art.rooms.push({map:'',ground:legacy.ground});
          art.monster ||= legacy.monster;
        }
      }
      art.cover = validCaveArt(old) ? old : art.rooms[0]?.ground;
      if(art.cover||art.monster)result.set(name,art);
    }));
  } catch {}
  return result;
}

// Serialized by withGameScene. Ground and creature are sampled on separate canvases.
function readCaveArtFrame() {
  const scene = this, tile=16, cols=12, rows=6;
  const {width,height}=scene._mapData||{};
  const startCol=Math.max(0,Math.min((scene.player.gridCol||0)-cols/2,(width||cols)-cols));
  const startRow=Math.max(0,Math.min((scene.player.gridRow||0)-rows/2,(height||rows)-rows));
  const canvas=document.createElement('canvas');
  canvas.width=cols*tile;canvas.height=rows*tile;
  const ctx=canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled=false;
  ctx.fillStyle='#231e1b';ctx.fillRect(0,0,canvas.width,canvas.height);
  let ground=null, monster=null, drewGround=false;
  for(let row=0;row<rows;row++) for(let col=0;col<cols;col++){
    const art=scene._groundTileArt?.(startCol+col,startRow+row);
    if(!art?.img || !(art.size>0)) continue;
    ctx.drawImage(art.img,art.x,art.y,art.size,art.size,col*tile,row*tile,tile,tile);
    drewGround=true;
  }
  if(drewGround) ground=canvas.toDataURL('image/png');
  const sprite=scene.monsters?.find(m=>m?.alive&&m.sprite?.visible&&m.sprite.frame?.source?.image)?.sprite;
  const f=sprite?.texture?.has?.('FACE_DOWN_0')?sprite.texture.get('FACE_DOWN_0'):sprite?.frame;
  if(f?.source?.image && !f.rotated && f.cutWidth>0 && f.cutHeight>0){
    const scale=Math.min(1,128/Math.max(f.cutWidth,f.cutHeight));
    canvas.width=Math.max(1,Math.round(f.cutWidth*scale));canvas.height=Math.max(1,Math.round(f.cutHeight*scale));
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(f.source.image,f.cutX,f.cutY,f.cutWidth,f.cutHeight,0,0,canvas.width,canvas.height);
    monster=canvas.toDataURL('image/png');
  }
  return ground||monster?{map:scene._mapId,ground,monster}:null;
}

async function captureCaveArt(room,info) {
  if(!info?.cave || !ready || !globalThis.chrome?.storage?.local) return;
  const cave=caveLabel(room,info.title||info.cave,info.name).replace(/([A-Za-z])(\d+)$/,'$1 $2');
  const key=caveLayerPrefix+cave, map=room.split('|')[0], attempt=JSON.stringify([cave,map]);
  const now=performance.now();
  if ((caveArtAttempts.get(attempt)??-Infinity)>now) return;
  caveArtAttempts.set(attempt,Infinity);
  const token=generation,epoch=roomEpoch,storage=chrome.storage.local;
  let next=now+15000;
  const current=()=>token===generation&&epoch===roomEpoch&&context===room;
  const hasRoom=art=>art.rooms.length>=caveArtRoomLimit||art.rooms.some(r=>r.map===map);
  async function save(){
    if(!current())return;
    const art=caveLayers((await storage.get(key))[key]);
    if(art.monster&&hasRoom(art)){next=Infinity;return}
    const frame=await withGameScene(readCaveArtFrame);
    if(!current()||frame?.map!==map)return;
    let changed=false;
    if(!hasRoom(art)&&validCaveArt(frame.ground)){art.rooms.push({map,ground:frame.ground});changed=true}
    if(!art.monster&&validCaveArt(frame.monster)){art.monster=frame.monster;changed=true}
    if(changed)await storage.set({[key]:art});
    if(art.monster&&hasRoom(art))next=Infinity;
  }
  try{
    if(globalThis.navigator?.locks)await navigator.locks.request(key,save);
    else await save();
  }catch{}finally{caveArtAttempts.set(attempt,next)}
}

function archiveRoomScene(art,id) {
  if(!art)return {};
  // Stable pseudorandom room per hunt, including when the list is sorted or resized.
  let hash=2166136261;
  for(const c of id)hash=Math.imul(hash^c.charCodeAt(0),16777619);
  return {room:art.rooms[(hash>>>0)%art.rooms.length],monster:art.monster};
}

// One small image per cave, independent of hunt checkpoints and shared archives.
const caveArtPrefix = 'hunt-cave-art:';
const caveArtAttempts = new Map();
const validCaveArt = image => typeof image === 'string' && image.length <= 85000 &&
  image.startsWith('data:image/png;base64,');

async function loadCaveArt(caves) {
  const storage = globalThis.chrome?.storage?.local;
  const keys = [...new Set(caves)].map(cave => caveArtPrefix + cave);
  if (!storage || !keys.length) return new Map();
  try {
    const saved = await storage.get(keys);
    return new Map(Object.entries(saved).filter(([, image]) => validCaveArt(image))
      .map(([key, image]) => [key.slice(caveArtPrefix.length), image]));
  } catch {
    return new Map();
  }
}

// Serialized by withGameScene. Draw only to a detached canvas and use the
// game's own ground-art reader for tilemaps and rooms with flat backgrounds.
function readCaveArtFrame() {
  const scene = this;
  const tile = 16, cols = 12, rows = 6;
  const {width, height} = scene._mapData || {};
  const startCol = Math.max(0, Math.min((scene.player.gridCol || 0) - cols / 2, (width || cols) - cols));
  const startRow = Math.max(0, Math.min((scene.player.gridRow || 0) - rows / 2, (height || rows) - rows));
  const canvas = document.createElement('canvas');
  canvas.width = cols * tile;
  canvas.height = rows * tile;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#1b181e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let ground = false;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const art = scene._groundTileArt?.(startCol + col, startRow + row);
      if (!art?.img || !(art.size > 0)) continue;
      ctx.drawImage(art.img, art.x, art.y, art.size, art.size, col * tile, row * tile, tile, tile);
      ground = true;
    }
  }

  const sprite = scene.monsters?.find(monster => monster?.alive && monster.sprite?.visible &&
    monster.sprite.frame?.source?.image && !monster.sprite.frame.rotated)?.sprite;
  const frame = sprite?.texture?.has?.('FACE_DOWN_0')
    ? sprite.texture.get('FACE_DOWN_0')
    : sprite?.frame;
  const critter = frame?.source?.image && !frame.rotated && frame.cutWidth > 0 && frame.cutHeight > 0;
  if (critter) {
    const scale = Math.min(2, 64 / Math.max(frame.cutWidth, frame.cutHeight));
    const w = Math.round(frame.cutWidth * scale), h = Math.round(frame.cutHeight * scale);
    ctx.drawImage(frame.source.image, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight,
      Math.round((canvas.width - w) / 2), canvas.height - h - tile, w, h);
  }
  return ground || critter ? {map: scene._mapId, image: canvas.toDataURL('image/png')} : null;
}

async function captureCaveArt(room, info) {
  if (!info?.cave || !ready || !globalThis.chrome?.storage?.local) return;
  const cave = caveLabel(room, info.title || info.cave, info.name);
  const now = performance.now();
  if ((caveArtAttempts.get(cave) ?? -Infinity) > now) return;
  caveArtAttempts.set(cave, Infinity);
  let nextAttempt = now + 15000;
  const key = caveArtPrefix + cave, token = generation, epoch = roomEpoch;
  const storage = chrome.storage.local;
  try {
    if (validCaveArt((await storage.get(key))[key])) {
      nextAttempt = Infinity;
      return;
    }
    const frame = await withGameScene(readCaveArtFrame);
    if (token !== generation || epoch !== roomEpoch || context !== room ||
      frame?.map !== room.split('|')[0] || !validCaveArt(frame.image)) return;
    await storage.set({[key]: frame.image});
    nextAttempt = Infinity;
  } catch {
    // The game scene or a room texture can still be loading. Retry on a later poll.
  } finally {
    caveArtAttempts.set(cave, nextAttempt);
  }
}

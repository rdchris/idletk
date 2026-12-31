// Saved captures before 1.25 kept a family key, even when several tiers shared the map.
const legacyCaveNames = {
  arctic: 'Snow Dungeon', tiger_palace: 'Tiger Palace', nagnag: 'Tiger Clan Hall',
  kugrat: 'Kugnae Rat Cave', kugserene: 'Serene Valley', kugsnake: 'Kugnae Snake Cave',
  kugfox: 'Fox Cave', kugslime: 'Kugnae Haunted House', kugspider: "Spider's Web",
  hamflats: 'Grim Ogres', hamrings: 'Marsh Ogres', hamecho: 'Hill Ogres',
  buyrat: 'Buya Rat Cave', buysnake: 'Buya Snake Cave', buydeer: 'Buya Radiant Valley',
  buyfox: 'Buya Fox Landscape', buyslime: 'Buya Haunted House', buyscorpion: 'Buya Sand Glen',
  wildrat: 'Wilderness Rat Cave', wildiron: 'Iron Labyrinth', wildlobster: 'Lobster Cave',
  lostmines: 'Lost Mines', hauntedhouse: 'Sonhi Haunted House', chizaotomb: "Chizao's Tomb",
  pirateinvasion: 'Pirate Invasion', bluestonewar: "Bluestone's War", winterwonderland: 'Winter Wonderland',
  thanksgivingfeast: "DokSoo's Feast", blackskeleton: 'Black Skeleton Cave', valesnow: 'Vale Snow Cave'
};

function locationName(value) {
  if (!value || /\bTK\d+\b/i.test(value)) return '';
  return String(value).replaceAll('_', ' ');
}

function caveLabel(room, cave, roomName) {
  const [map, parent] = String(room || '').split('|');
  const known = caveCatalog.get(map.toUpperCase()) || caveCatalog.get(parent?.toUpperCase());
  if (cave && locationName(cave)) {
    const vortex=/^vortex[ _]?([a-z]+)(?:[ _]?(\d))?$/i.exec(cave);
    if(vortex)return 'Vortex '+vortex[1][0].toUpperCase()+vortex[1].slice(1).toLowerCase()+(vortex[2]?' '+vortex[2]:'');
    const alias = Object.hasOwn(legacyCaveNames, cave.toLowerCase()) && legacyCaveNames[cave.toLowerCase()];
    if (alias) return alias;
    const label = locationName(cave);
    if (known?.cave && label.toLowerCase() === known.cave.toLowerCase()) return known.cave;
    if (/^[A-Z_\d]+$/.test(cave)) return label.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
    return label.charAt(0).toUpperCase() + label.slice(1);
  }
  return known?.cave || locationName(roomName) || known?.name || locationName(map) || 'Unknown cave';
}

function roomLabel(room, cave, roomName) {
  const [map, parent] = String(room || '').split('|');
  const caveName = caveLabel(room, cave, roomName);
  const name = locationName(roomName) || caveCatalog.get(map.toUpperCase())?.name || locationName(map);
  const parts = new Set([caveName]);
  if (name) parts.add(name);
  if (parent && parent !== map && catalogSentryRoom(room) === true) {
    const origin = caveCatalog.get(parent.toUpperCase())?.name || locationName(parent);
    if (origin && origin !== 'Sentry') parts.add('from ' + origin);
    else parts.add('Sentry');
  }
  return [...parts].join(' · ');
}

// A room filter still selects the physical encounter, which can have more than one observed tier.
function addRoomChoice(choices, row) {
  if (!row.room) return;
  let labels = choices.get(row.room);
  if (!labels) choices.set(row.room, labels = new Set());
  labels.add(roomLabel(row.room, row.cave, row.roomName));
}

function roomChoiceLabel(choices, key) {
  const labels = choices.get(key);
  return labels ? [...labels].sort().join(' / ') : roomLabel(key);
}

function roomChoices(choices, keys = choices.keys()) {
  const options = [...keys].map(key => [key, roomChoiceLabel(choices, key)]);
  return options.sort((a, b) => a[1].localeCompare(b[1], undefined, {numeric: true}) || a[0].localeCompare(b[0]));
}

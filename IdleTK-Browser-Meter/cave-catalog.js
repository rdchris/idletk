// Physical rooms in IdleTK build 722672a1fed8. Several difficulty tiers reuse each map.
// The ungrouped entries are locations with a zone name only.
const caveCatalog = new Map();
function indexCaveRooms(cave, rooms) {
  for (const [map, name] of Object.entries(rooms)) caveCatalog.set(map, {cave, name});
}

indexCaveRooms("", {
  TK000000: "Kugnae",
  TK000041: "Mythic Nexus",
  TK000114: "Hamgyong Nam-Do",
  TK000137: "Arctic Land",
  TK000330: "Buya",
  TK000356: "Mountain Arena",
  TK000360: "Sire Pit",
  TK000517: "Icebound",
  TK000518: "Ice Palace",
  TK001000: "Koguryo Valley",
  TK001001: "Buya Valley",
  TK001003: "Northern Pass",
  TK001004: "Dae Shore",
  TK001005: "Vale",
  TK001008: "Islets",
  TK001011: "Kugnae Gathering",
  TK001015: "Wilderness Valley",
  TK001016: "Vale Valley",
  TK001020: "Islet valley",
  TK001120: "Sanhae Pass",
  TK001121: "Sanhae Valley",
  TK001127: "Sanhae Hall",
  TK001229: "Bon-Hwa",
  TK002055: "Chilly Crossroads",
  TK002058: "Snowy Caverns",
  TK002068: "Frozen River's Way",
  TK002200: "Cemetery",
  TK002205: "Oh-mudum crypt",
  TK002210: "Hallowed Pass",
  TK002534: "Mythic Market",
  TK002988: "Kugnae Palace Store Room",
  TK003009: "Arctic Arena",
  TK003502: "Palace Prison",
  TK003534: "Chaos Altar",
  TK003694: "Stronghold Arena",
  TK003811: "Arctic Village",
  TK003812: "Arctic Tavern",
  TK003813: "Othotsk Blacksmith",
  TK003911: "Heavens Hall",
  TK003920: "Sun Moon Entrance",
  TK003921: "Sun Moon Main Hall",
  TK003922: "Sun Moon Arena",
  TK003923: "Sun Moon Primogen Room",
  TK003924: "Sun Moon Shop",
  TK003925: "Sun Moon Meeting Room",
  TK003926: "Sun Moon Jail",
  TK003927: "Sun Moon Lounge",
  TK003928: "Sun Moon Crafting Room",
  TK003931: "Bear Hall",
  TK003941: "Phoenix Hall",
  TK003951: "Enigma Hall",
  TK003961: "Lost Kingdom Hall",
  TK003971: "Dharma Hall",
  TK004503: "Palace Tribunal",
  TK004504: "Kugnae Palace Courtyard",
  TK004505: "Palace Corridor",
  TK004506: "Kugnae Throne Room",
  TK004508: "Palace Gallery",
  TK004509: "Royal Chamber",
  TK004513: "Palace Baths",
  TK004604: "Buya Palace Hall",
  TK004606: "Buya Throne Room",
  TK004701: "Museum",
  TK004702: "Main Gallery",
  TK004703: "The Mighty Totems",
  TK004704: "Nexus Wildlife",
  TK004705: "Shipwreck Shore",
  TK004706: "Conflicts through time",
  TK004707: "Continuing Conflicts",
  TK004708: "The Shattering",
  TK004709: "Caretaker's room",
  TK006308: "Frozen Lake",
  TK980001: "Hollow Burrow",
  TK980002: "Test Garden",
  TK980004: "Subpath Circle",
  TK990151: "Mythic Nexus (3.0)",
  TK990190: "Mythic Rat Cave",
  TK990191: "Mythic Rat Cave",
  TK990192: "Mythic Rat Cave",
  TK990193: "Mythic Rat Cave",
  TK990194: "Mythic Rat Cave",
  TK990195: "Mythic Rat Cave",
  TK990196: "Mythic Rat Cave",
  TK990197: "Mythic Rat Cave",
  TK990198: "Mythic Rat Cave",
  TK990199: "Mythic Rat Cave",
  TK990200: "Mythic Rat Cave",
  TK990201: "Mythic Rat Cave",
  TK990202: "Mythic Rabbit",
  TK990203: "Mythic Rabbit Cave (Boss Room)",
  TK990204: "Mythic Rabbit Cave (Boss Room)",
  TK990205: "Mythic Rabbit Cave",
  TK990206: "Mythic Rabbit Cave",
  TK990207: "Mythic Rabbit",
  TK990208: "Mythic Rabbit Cave",
  TK990209: "Mythic Rabbit Cave",
  TK990210: "Mythic Rabbit Cave",
  TK990211: "Mythic Rabbit Cave",
  TK990212: "Mythic Rooster Cave",
  TK990213: "Mythic Rooster Cave",
  TK990214: "Mythic Rooster Cave (Boss Room)",
  TK990215: "Mythic Rooster Cave",
  TK990216: "Mythic Rooster Cave",
  TK990217: "Mythic Rooster Cave",
  TK990218: "Mythic Rooster Cave",
  TK990219: "Mythic Rooster Cave",
  TK990220: "Mythic Snake Cave",
  TK990221: "Mythic Snake Cave",
  TK990222: "Mythic Snake Cave",
  TK990223: "Mythic Snake Cave",
  TK990224: "Mythic Snake Cave",
  TK990225: "Mythic Snake",
  TK990226: "Mythic Snake Cave",
  TK990227: "Mythic Snake Cave",
  TK990228: "Mythic Snake Cave",
  TK990229: "Mythic Snake Cave",
  TK990230: "Mythic Snake",
  TK990231: "Mythic Snake Cave",
  TK990232: "Mythic Snake Cave",
  TK990233: "Mythic Snake Cave",
  TK990234: "Mythic Snake Cave",
  TK990235: "Mythic Monkey Cave",
  TK990236: "Mythic Monkey Cave",
  TK990237: "Mythic Monkey Cave",
  TK990238: "Mythic Monkey Cave",
  TK990239: "Mythic Monkey Cave",
  TK990240: "Mythic Monkey Cave",
  TK990241: "Mythic Monkey",
  TK990242: "Mythic Monkey Cave",
  TK990243: "Mythic Monkey Cave",
  TK990244: "Mythic Monkey Cave",
  TK990245: "Mythic Monkey Cave",
  TK990246: "Mythic Monkey Cave (Elders)",
  TK990247: "Mythic Ox Cave",
  TK990248: "Mythic Ox Cave",
  TK990249: "Mythic Ox Cave",
  TK990250: "Mythic Ox Cave",
  TK990251: "Mythic Ox Cave",
  TK990252: "Mythic Ox Cave",
  TK990253: "Mythic Ox Cave",
  TK990254: "Mythic Ox Cave",
  TK990255: "Mythic Ox Cave (Boss Room)",
  TK990256: "Mythic Ox Cave",
  TK990257: "Mythic Pig Cave",
  TK990258: "Mythic Pig Cave",
  TK990259: "Mythic Pig Cave",
  TK990260: "Mythic Pig Cave",
  TK990261: "Mythic Pig Cave",
  TK990262: "Mythic Pig Cave",
  TK990263: "Mythic Pig Cave",
  TK990264: "Mythic Pig Cave",
  TK990265: "Mythic Pig Cave",
  TK990266: "Mythic Pig Cave",
  TK990267: "Mythic Pig Cave",
  TK991021: "Mythic Carnage Hall",
  TK991022: "Carnage Arena",
  TK991023: "Carnage Arena",
  TK999001: "Animated SObject Test"
});

indexCaveRooms("Black Skeleton Cave", {
  TK000501: "Dirge",
  TK000502: "Bone Feet",
  TK000503: "Lost Pen",
  TK000504: "Bone Finger",
  TK000505: "Muffled Drum",
  TK000506: "Torn Shroud",
  TK000507: "Vile Pit",
  TK000508: "Death March"
});

indexCaveRooms("Bluestone's War", {
  TK004720: "Main Island",
  TK004721: "Bluestone's Tunnel",
  TK004722: "Smugglers' Run",
  TK004723: "Powder Store",
  TK004724: "HanXin's Command",
  TK004725: "Han Landing",
  TK004726: "Han Encampment",
  TK004728: "Han Barracks",
  TK004736: "Great Crevasse",
  TK004738: "Bluestone's Hold",
  TK061620: "Blacksails' Deck",
  TK061621: "Blacksails' Mess",
  TK061622: "Blacksails' Forge",
  TK061623: "Blacksails' Hold",
  TK984701: "Museum",
  TK984702: "Main Gallery",
  TK984703: "The Mighty Totems",
  TK984704: "Nexus Wildlife",
  TK984705: "Shipwreck Shore",
  TK984706: "Conflicts through time",
  TK984707: "Continuing Conflicts",
  TK984708: "The Shattering",
  TK984709: "Caretaker's room"
});

indexCaveRooms("Buya Fox Landscape", {
  TK000390: "Buya Fox Landscape",
  TK000391: "Barren Cave",
  TK000392: "Lush Tunnels",
  TK000393: "Lava Cave",
  TK000394: "Wolf Cavern",
  TK000395: "Raven's Roost",
  TK000396: "Tall Tunnels",
  TK000397: "Winding Cavern",
  TK000398: "Water Hole",
  TK000399: "Twenty-eight Tails"
});

indexCaveRooms("Buya Haunted House", {
  TK000384: "Gangrel Cave",
  TK000385: "Bear Chamber",
  TK000386: "Curtain Den",
  TK000387: "Winding Cave",
  TK000388: "Cub Cavern",
  TK000389: "Paw Catacomb",
  TK000450: "Old Shanty",
  TK000451: "Dagger House",
  TK000452: "Wicked Yard",
  TK000453: "Condemned",
  TK000454: "Broken Floor",
  TK000455: "Sorrow Well",
  TK000456: "Sorrow Yard",
  TK000457: "Ruined House",
  TK000458: "Dagger Yard",
  TK000459: "Wicked House"
});

indexCaveRooms("Buya Radiant Valley", {
  TK000400: "Buya Radiant Valley",
  TK000401: "Deer Field",
  TK000402: "Barren Slopes",
  TK000403: "Grazing Rows",
  TK000404: "Warm Sands",
  TK000405: "Deer Edge",
  TK000406: "Disturbed Nests",
  TK000407: "Narrow Pass",
  TK000408: "Albino Way",
  TK000409: "Prey"
});

indexCaveRooms("Buya Rat Cave", {
  TK000370: "Dirt Cave",
  TK000371: "Vermin Cavern",
  TK000372: "Rat Race",
  TK000373: "Sonar Central",
  TK000374: "Thousand Legs",
  TK000375: "Rat Burrough"
});

indexCaveRooms("Buya Sand Glen", {
  TK000410: "Buya Sand Glen",
  TK000411: "Sand Edge",
  TK000412: "Scorpion Tail",
  TK000413: "Sting",
  TK000414: "Venom Den",
  TK000415: "Stream Sands",
  TK000416: "Sand Den",
  TK000417: "Desert Claw",
  TK000418: "South Sand Den",
  TK000419: "Green's End"
});

indexCaveRooms("Buya Snake Cave", {
  TK000376: "Foul Pond",
  TK000377: "Coil Cave",
  TK000378: "Sick Man Pond",
  TK000379: "Fang Gouge",
  TK000380: "Serpent Secret",
  TK000381: "Serpent Cove",
  TK000382: "Serpent Falls",
  TK000383: "Cromlech"
});

indexCaveRooms("Chizao's Tomb", {
  TK004790: "Fire Gate",
  TK004791: "Heaven Gate",
  TK004799: "Long Descent",
  TK004800: "Tomb Camp",
  TK004801: "Earth Gate",
  TK004802: "Wind Gate",
  TK004803: "Mountain Gate",
  TK004804: "Thunder Gate",
  TK004805: "Pond Gate",
  TK004810: "Water Gate",
  TK004879: "Inner Tomb",
  TK004883: "Shadow Hall",
  TK004898: "Chizao Chamber",
  TK980005: "Tomb Mouth"
});

indexCaveRooms("Dog", {
  TK000191: "Dog Prowl 1",
  TK000192: "Run 1",
  TK000193: "Mongrel Snack 1",
  TK000194: "Mongrel Gateway 1",
  TK000195: "Dog's Den 1",
  TK000196: "Alarm 1",
  TK000197: "Rabid Mongrel 1",
  TK000198: "Chaser 1",
  TK000199: "Gnawed Bones 1",
  TK000200: "Drool 1",
  TK060191: "Dog Prowl 5",
  TK060192: "Run 5",
  TK060193: "Mongrel Snack 5",
  TK060194: "Mongrel Gateway 5",
  TK060195: "Dog's Den 5",
  TK060196: "Alarm 5",
  TK060197: "Rabid Mongrel 5",
  TK060198: "Chaser 5",
  TK060199: "Gnawed Bones 5",
  TK060200: "Drool 5"
});

indexCaveRooms("DokSoo's Feast", {
  TK060360: "Sire Pit",
  TK063612: "Preparation Room",
  TK063686: "Farming Lands",
  TK063687: "Green Grounds",
  TK063691: "Slaughter Room",
  TK063819: "Clear Lake"
});

indexCaveRooms("Dragon", {
  TK000250: "Hatchery 1",
  TK000251: "Hot Beds 1",
  TK000252: "Dragon Maze 1",
  TK000253: "Dragon Death 1",
  TK000254: "Dragon's Gold 1",
  TK000255: "Scales 1",
  TK000256: "Dragon's Mist 1",
  TK000257: "Dragon's Breath 1",
  TK000258: "Jeweled Dragon 1",
  TK060250: "Hatchery 5",
  TK060251: "Hot Beds 5",
  TK060252: "Dragon Maze 5",
  TK060253: "Dragon Death 5",
  TK060254: "Dragon's Gold 5",
  TK060255: "Scales 5",
  TK060256: "Dragon's Mist 5",
  TK060257: "Dragon's Breath 5",
  TK060258: "Jeweled Dragon 5"
});

indexCaveRooms("Fox Cave", {
  TK000070: "Fox Crossroads",
  TK000071: "Coal Cells",
  TK000072: "Green Pastures",
  TK000073: "Fire Den",
  TK000074: "Misplaced Roost",
  TK000075: "Greener Pastures",
  TK000076: "Fox Gauntlet",
  TK000077: "Dark Den",
  TK000078: "Buck Bridge",
  TK000079: "Fox Plateau",
  TK060070: "Fox Crossroads 5",
  TK060071: "Coal Cells 5",
  TK060072: "Green Pastures 5",
  TK060073: "Fire Den 5",
  TK060074: "Misplaced Roost 5",
  TK060075: "Greener Pastures 5",
  TK060076: "Fox Gauntlet 5",
  TK060077: "Dark Den 5",
  TK060078: "Buck Bridge 5",
  TK060079: "Fox Plateau 5"
});

indexCaveRooms("Grim Ogres", {
  TK000141: "Grim Ogres",
  TK000142: "Amber Ponds",
  TK000143: "Lime Canals",
  TK000144: "Northern Reaches",
  TK000145: "Northern Mines",
  TK000146: "Northern Hordes",
  TK000147: "Southern Reaches",
  TK000148: "Southern Mines",
  TK000149: "Southern Hordes",
  TK000150: "Petrified",
  TK060141: "Grim Ogres 5",
  TK060142: "Amber Ponds 5",
  TK060143: "Lime Canals 5",
  TK060144: "Northern Reaches 5",
  TK060145: "Northern Mines 5",
  TK060146: "Northern Hordes 5",
  TK060147: "Southern Reaches 5",
  TK060148: "Southern Mines 5",
  TK060149: "Southern Hordes 5",
  TK060150: "Petrified 5"
});

indexCaveRooms("Hill Ogres", {
  TK000111: "Zin-te",
  TK000112: "Dim",
  TK000113: "Marsh Divide",
  TK000117: "Hill Ogres",
  TK060111: "Zin-te 5",
  TK060112: "Dim 5",
  TK060113: "Marsh Divide 5",
  TK060117: "Hill Ogres 5"
});

indexCaveRooms("Horse", {
  TK000240: "Muddy Pasture 1",
  TK000241: "Prancing Path 1",
  TK000242: "Horse Valley 1",
  TK000243: "Island of Light 1",
  TK000244: "Horse Passage 1",
  TK000245: "Clovers 1",
  TK000246: "Dirt Fields 1",
  TK000247: "Hooved Sands 1",
  TK000248: "Horse Stand 1",
  TK060240: "Muddy Pasture 5",
  TK060241: "Prancing Path 5",
  TK060242: "Horse Valley 5",
  TK060243: "Island of Light 5",
  TK060244: "Horse Passage 5",
  TK060245: "Clovers 5",
  TK060246: "Dirt Fields 5",
  TK060247: "Hooved Sands 5",
  TK060248: "Horse Stand 5"
});

indexCaveRooms("Inner Mines", {
  TK060410: "Inner Mines",
  TK060413: "Leech Nest",
  TK060419: "The Sealed Hollow"
});

indexCaveRooms("Iron Labyrinth", {
  TK001301: "Iron Labyrinth I",
  TK001302: "Iron Labyrinth IV",
  TK001303: "Iron Labyrinth II",
  TK001304: "Iron Labyrinth V",
  TK001305: "Iron Labyrinth III",
  TK001306: "Iron Labyrinth VI",
  TK001307: "Iron Treasure Room",
  TK001308: "Gim Yi's Den"
});

indexCaveRooms("Kugnae Haunted House", {
  TK000121: "Slime Field",
  TK000122: "Witches' Brew",
  TK000123: "Death's Playground",
  TK000124: "Mover's Nightmare",
  TK000125: "Final Rest",
  TK000126: "Worm Eaten",
  TK000127: "Ghoul's Block",
  TK000128: "Crying Room",
  TK000129: "Dogrun Death",
  TK000130: "Scream Dream",
  TK060121: "Slime Field 5",
  TK060122: "Witches' Brew 5",
  TK060123: "Death's Playground 5",
  TK060124: "Mover's Nightmare 5",
  TK060125: "Final Rest 5",
  TK060126: "Worm Eaten 5",
  TK060127: "Ghoul's Block 5",
  TK060128: "Crying Room 5",
  TK060129: "Dogrun Death 5",
  TK060130: "Scream Dream 5"
});

indexCaveRooms("Kugnae Rat Cave", {
  TK000050: "Cat's Fright",
  TK000051: "Cat's Delight",
  TK000052: "Bat Cave",
  TK000053: "Rat Maze",
  TK000054: "Rat Den",
  TK000055: "Bats and Rats",
  TK060050: "Cat's Fright 5",
  TK060051: "Cat's Delight 5",
  TK060052: "Bat Cave 5",
  TK060053: "Rat Maze 5",
  TK060054: "Rat Den 5",
  TK060055: "Bats and Rats 5"
});

indexCaveRooms("Kugnae Snake Cave", {
  TK000056: "Worm Pits",
  TK000057: "Muddy Delta",
  TK000058: "Golden Soil",
  TK000059: "EarthWorks",
  TK000060: "Ringworm",
  TK000061: "Tremor",
  TK060056: "Worm Pits 5",
  TK060057: "Muddy Delta 5",
  TK060058: "Golden Soil 5",
  TK060059: "EarthWorks 5",
  TK060060: "Ringworm 5",
  TK060061: "Tremor 5"
});

indexCaveRooms("Lobster Cave", {
  TK001311: "Washed Shores",
  TK001312: "Lobster Maze",
  TK001313: "Sandy Burrow",
  TK001314: "Lobster Claw",
  TK001315: "Sandy Niche",
  TK001316: "Sandy Mounds",
  TK001317: "Sand Trap"
});

indexCaveRooms("Lost Mines", {
  TK060411: "Flooded Seam",
  TK060414: "Flooded Seam",
  TK060416: "Flooded Seam",
  TK060418: "The Lightless Deep",
  TK061701: "Howling Shaft",
  TK061702: "Molten Ore",
  TK061703: "Boiling Tube",
  TK061704: "Ore Chamber",
  TK061705: "Hidden Reservoir",
  TK061706: "Magma Reaches",
  TK061707: "Slagheap",
  TK061708: "Abyssinia",
  TK061709: "Troll Mountain",
  TK061710: "Subterrena",
  TK061711: "Elder Monkey Map",
  TK061712: "Mine Descent",
  TK061713: "Zenith Nadir",
  TK061714: "Spiral Nightmare",
  TK061741: "Howling Shaft 3",
  TK061742: "Molten Ore 3",
  TK061743: "Boiling Tube 3",
  TK061744: "Ore Chamber 3",
  TK061745: "Hidden Reservoir 3",
  TK061746: "Magma Reaches 3",
  TK061747: "Slagheap 3",
  TK061748: "Abyssinia 3",
  TK061749: "Troll Mountain 3",
  TK061750: "Subterrena 3",
  TK061751: "Elder Monkey Map 3",
  TK061752: "Mine Descent 3",
  TK061753: "Zenith Nadir 3",
  TK061754: "Spiral Nightmare 3",
  TK061799: "The Large Hole"
});

indexCaveRooms("Marsh Ogres", {
  TK000115: "Marsh Ogres",
  TK000116: "Decayed Forest",
  TK000118: "Twilight Wall",
  TK000119: "Zangze's Parlor",
  TK000120: "Zangze",
  TK060115: "Marsh Ogres 5",
  TK060116: "Decayed Forest 5",
  TK060118: "Twilight Wall 5",
  TK060119: "Zangze's Parlor 5",
  TK060120: "Zangze 5"
});

indexCaveRooms("Monkey", {
  TK000160: "Monkey Curl 1",
  TK000161: "Monkey Crest 1",
  TK000162: "Monkey Swamp 1",
  TK000163: "Monkey Flow 1",
  TK000164: "Monkey Dance 1",
  TK000165: "Monkey Mountain 1",
  TK000166: "Monkey Blood 1",
  TK000167: "Monkey Wasteland 1",
  TK000168: "Monkey Divide 1",
  TK000169: "Monkey Barracks 1",
  TK060160: "Monkey Curl 5",
  TK060161: "Monkey Crest 5",
  TK060162: "Monkey Swamp 5",
  TK060163: "Monkey Flow 5",
  TK060164: "Monkey Dance 5",
  TK060165: "Monkey Mountain 5",
  TK060166: "Monkey Blood 5",
  TK060167: "Monkey Wasteland 5",
  TK060168: "Monkey Divide 5",
  TK060169: "Monkey Barracks 5"
});

indexCaveRooms("Ox", {
  TK000170: "Red Bull 1",
  TK000171: "Rice Fields 1",
  TK000172: "Oxen Pull 1",
  TK000173: "Deep Furrow 1",
  TK000174: "Dry Plantings 1",
  TK000175: "Bull's Song 1",
  TK000176: "Ox Fury 1",
  TK000177: "Sunset 1",
  TK000178: "Ox Path 1",
  TK000179: "Bull's Fury 1",
  TK000180: "Ox Pasture 1",
  TK060170: "Red Bull 5",
  TK060171: "Rice Fields 5",
  TK060172: "Oxen Pull 5",
  TK060173: "Deep Furrow 5",
  TK060174: "Dry Plantings 5",
  TK060175: "Bull's Song 5",
  TK060176: "Ox Fury 5",
  TK060177: "Sunset 5",
  TK060178: "Ox Path 5",
  TK060179: "Bull's Fury 5",
  TK060180: "Ox Pasture 5"
});

indexCaveRooms("Pig", {
  TK000181: "Pig Path 1",
  TK000182: "Mudbath 1",
  TK000183: "Mud Fields 1",
  TK000184: "Fire Clove 1",
  TK000185: "Pig Mound 1",
  TK000186: "Grub Hunt 1",
  TK000187: "Clove Hill 1",
  TK000188: "Pig's Pen 1",
  TK000189: "Boar Rise 1",
  TK000190: "Boar Fields 1",
  TK060181: "Pig Path 5",
  TK060182: "Mudbath 5",
  TK060183: "Mud Fields 5",
  TK060184: "Fire Clove 5",
  TK060185: "Pig Mound 5",
  TK060186: "Grub Hunt 5",
  TK060187: "Clove Hill 5",
  TK060188: "Pig's Pen 5",
  TK060189: "Boar Rise 5",
  TK060190: "Boar Fields 5"
});

indexCaveRooms("Pirate Invasion", {
  TK061601: "Pirate Dae Shore",
  TK061610: "Ship's Deck",
  TK061611: "Ship's Mess",
  TK061612: "Ship's Forge",
  TK061613: "Ship's Bilge",
  TK061614: "Pirate Island",
  TK061615: "Cave Cheju",
  TK061616: "Cave Tsu",
  TK061617: "Cave Koje",
  TK061618: "Cave Osu",
  TK061619: "Cave Takara",
  TK061653: "Bluestone Found",
  TK061670: "The Pirates' Garden"
});

indexCaveRooms("Rabbit", {
  TK000201: "Mythic Waters 1",
  TK000202: "Golden Warren 1",
  TK000203: "Rabbit Hole 1",
  TK000204: "Rabbit Leap 1",
  TK000205: "Foraged Fields 1",
  TK000206: "Hare Depression 1",
  TK000207: "Mythic Owsla 1",
  TK000208: "Hare Summit 1",
  TK060201: "Mythic Waters 5",
  TK060202: "Golden Warren 5",
  TK060203: "Rabbit Hole 5",
  TK060204: "Rabbit Leap 5",
  TK060205: "Foraged Fields 5",
  TK060206: "Hare Depression 5",
  TK060207: "Mythic Owsla 5",
  TK060208: "Hare Summit 5"
});

indexCaveRooms("Rat", {
  TK000151: "Rat Trap 1",
  TK000152: "Pestilence 1",
  TK000153: "Night Watchmen 1",
  TK000154: "Rat Ear 1",
  TK000155: "Rat Eyes 1",
  TK000156: "Gnash 1",
  TK000157: "Gnaw 1",
  TK000158: "Plague 1",
  TK000159: "Nibble 1",
  TK060151: "Rat Trap 5",
  TK060152: "Pestilence 5",
  TK060153: "Night Watchmen 5",
  TK060154: "Rat Ear 5",
  TK060155: "Rat Eyes 5",
  TK060156: "Gnash 5",
  TK060157: "Gnaw 5",
  TK060158: "Plague 5",
  TK060159: "Nibble 5"
});

indexCaveRooms("Rooster", {
  TK000210: "Stained Isle 1",
  TK000211: "Fox Den 1",
  TK000212: "Peck 1",
  TK000213: "Rooster Rows 1",
  TK000214: "Swarmed Steps 1",
  TK000215: "Rooster Terraces 1",
  TK000216: "Chicken Conquest 1",
  TK000217: "Rooster Gateway 1",
  TK000218: "Angry Roost 1",
  TK060210: "Stained Isle 5",
  TK060211: "Fox Den 5",
  TK060212: "Peck 5",
  TK060213: "Rooster Rows 5",
  TK060214: "Swarmed Steps 5",
  TK060215: "Rooster Terraces 5",
  TK060216: "Chicken Conquest 5",
  TK060217: "Rooster Gateway 5",
  TK060218: "Angry Roost 5"
});

indexCaveRooms("Serene Valley", {
  TK000080: "Serene Valley",
  TK000081: "Sparse Grazing",
  TK000082: "Hare Glen",
  TK000083: "Rock Forest",
  TK000084: "Hare Sands",
  TK000085: "Sheep Refuge",
  TK000086: "Deadly Aerie",
  TK000087: "Guarded Pass",
  TK000088: "Mantis Trap",
  TK000089: "Insect's Bane",
  TK060080: "Serene Valley 5",
  TK060081: "Sparse Grazing 5",
  TK060082: "Hare Glen 5",
  TK060083: "Rock Forest 5",
  TK060084: "Hare Sands 5",
  TK060085: "Sheep Refuge 5",
  TK060086: "Deadly Aerie 5",
  TK060087: "Guarded Pass 5",
  TK060088: "Mantis Trap 5",
  TK060089: "Insect's Bane 5"
});

indexCaveRooms("Sheep", {
  TK000470: "Sheep Chasm 1",
  TK000471: "Good Grazing 1",
  TK000472: "Woolen Squeeze 1",
  TK000473: "Blood Wool 1",
  TK000474: "Spinning 1",
  TK000475: "Sheep Patrol 1",
  TK000476: "Ewe Haven 1",
  TK000477: "Ram 1",
  TK000478: "Sheep Sacrifice 1",
  TK000479: "Sheep Stronghold 1",
  TK000480: "Green Pass 1",
  TK000481: "Sheep Bridge 1",
  TK060470: "Sheep Chasm 5",
  TK060471: "Good Grazing 5",
  TK060472: "Woolen Squeeze 5",
  TK060473: "Blood Wool 5",
  TK060474: "Spinning 5",
  TK060475: "Sheep Patrol 5",
  TK060476: "Ewe Haven 5",
  TK060477: "Ram 5",
  TK060478: "Sheep Sacrifice 5",
  TK060479: "Sheep Stronghold 5",
  TK060480: "Green Pass 5",
  TK060481: "Sheep Bridge 5"
});

indexCaveRooms("Snake", {
  TK000231: "Venom 1",
  TK000232: "Fang 1",
  TK000233: "Snake Sleep 1",
  TK000234: "Sidewinder 1",
  TK000235: "Slither Patch 1",
  TK000236: "Snake Fields 1",
  TK000237: "Final Rest 1",
  TK000238: "Molten Viper 1",
  TK000239: "Conscience 1",
  TK060231: "Venom's Bite 5",
  TK060232: "Fang 5",
  TK060233: "Snake Sleep 5",
  TK060234: "Sidewinder 5",
  TK060235: "Slither Patch 5",
  TK060236: "Snake Fields 5",
  TK060237: "Final Rest 5",
  TK060238: "Molten Viper 5",
  TK060239: "Conscience's Bite 5"
});

indexCaveRooms("Snow Dungeon", {
  TK000138: "Northern Ogre Caves",
  TK000511: "Snow Dungeon",
  TK000512: "Stone Frost",
  TK000513: "Rock Ice",
  TK000514: "Frozen Fire",
  TK000515: "Latitudes",
  TK000516: "Snow Blind",
  TK000546: "Frost fields"
});

indexCaveRooms("Sonhi Haunted House", {
  TK061801: "Haunted Hall",
  TK061802: "Empty Quarters",
  TK061803: "Stair of Whispers",
  TK061804: "Ember Cellar",
  TK061805: "Hollow Below",
  TK061806: "House Graveyard",
  TK061807: "Drowned Cross",
  TK061808: "Hall of Urns",
  TK061809: "Spirit Tree",
  TK980003: "Spirit Grove"
});

indexCaveRooms("Spider's Web", {
  TK000090: "Spider's Web",
  TK000091: "Glow Spider",
  TK000092: "Bug's Bane",
  TK000093: "Spider Bite",
  TK000095: "Spider Climb",
  TK000096: "Spider Nest",
  TK060090: "Spider's Web 5",
  TK060091: "Glow Spider 5",
  TK060092: "Bug's Bane 5",
  TK060093: "Spider Bite 5",
  TK060095: "Spider Climb 5",
  TK060096: "Spider Nest 5"
});

indexCaveRooms("The Forever Tree", {
  TK001228: "The Forever Tree"
});

indexCaveRooms("Tiger", {
  TK000100: "Restless Cage 1",
  TK000101: "Tiger Pelt 1",
  TK000102: "Undergrowth 1",
  TK000103: "Jungle Prowl 1",
  TK000104: "Tiger Stretch 1",
  TK000105: "Tiger's Revenge 1",
  TK000106: "Dark Stripes 1",
  TK000107: "Declawed 1",
  TK000108: "Pounce 1",
  TK000109: "Dark Pen 1",
  TK000110: "Tiger Guardroom 1",
  TK060100: "Restless Cage 5",
  TK060101: "Tiger Pelt 5",
  TK060102: "Undergrowth 5",
  TK060103: "Jungle Prowl 5",
  TK060104: "Tiger Stretch 5",
  TK060105: "Tiger's Revenge 5",
  TK060106: "Dark Stripes 5",
  TK060107: "Declawed 5",
  TK060108: "Pounce 5",
  TK060109: "Dark Pen 5",
  TK060110: "Tiger Guardroom 5"
});

indexCaveRooms("Tiger Clan Hall", {
  TK005011: "Tiger Clan Hall"
});

indexCaveRooms("Tiger Palace", {
  TK000220: "Earth Palace",
  TK000221: "Sea Palace",
  TK000222: "Labyrinth",
  TK000223: "Sun Palace",
  TK000224: "Earth Stripes",
  TK000225: "Sun Splash",
  TK000226: "Elancia",
  TK000227: "Cross Palace",
  TK000228: "Rose Palace",
  TK000229: "Sun Heart",
  TK000230: "Last Remorse",
  TK060219: "Tiger's Steps"
});

indexCaveRooms("Vale Snow Cave", {
  TK001271: "White Pine Valley",
  TK001272: "Pyramid Mountain",
  TK001273: "Frost Valley",
  TK001274: "Twin Passes",
  TK001275: "Lake Placid",
  TK001276: "Frozen Plateau",
  TK001277: "Secret Snow"
});

indexCaveRooms("Wilderness", {
  TK001002: "Wilderness"
});

indexCaveRooms("Wilderness Rat Cave", {
  TK001351: "Inner Niche",
  TK001352: "Winding Passage",
  TK001353: "Cracked Root",
  TK001354: "Echo Cavern",
  TK001355: "Fissure Crossroads",
  TK001356: "Basin Viaduct",
  TK001357: "Upper Peninsula",
  TK001358: "Fractured Terrace",
  TK001359: "Grotto Triad"
});

indexCaveRooms("Winter Wonderland", {
  TK062040: "Winter Wonderland",
  TK062041: "Frost Glade",
  TK062044: "Frozen Ponds",
  TK062045: "Icebound Stream",
  TK062046: "Drift Terraces",
  TK062048: "Yeti Den",
  TK062070: "Frostwater Flats",
  TK062072: "Lantern Lake",
  TK062073: "Holly Crossroads"
});

// Physical Sentry rooms from the cave definitions (client bundle SHA-256 prefix c04973bfef45).
for (const id of [
  'TK000052', 'TK000057', 'TK000076', 'TK000087', 'TK000095', 'TK000110',
  'TK000112', 'TK000118', 'TK000125', 'TK000138', 'TK000146', 'TK000154',
  'TK000169', 'TK000180', 'TK000183', 'TK000196', 'TK000208', 'TK000217',
  'TK000235', 'TK000244', 'TK000255', 'TK000374', 'TK000383', 'TK000391',
  'TK000404', 'TK000413', 'TK000454', 'TK000479', 'TK000508', 'TK001277',
  'TK001305', 'TK001317', 'TK001357', 'TK004736', 'TK004883', 'TK060052',
  'TK060057', 'TK060076', 'TK060087', 'TK060095', 'TK060110', 'TK060112',
  'TK060118', 'TK060125', 'TK060146', 'TK060154', 'TK060169', 'TK060180',
  'TK060183', 'TK060196', 'TK060208', 'TK060217', 'TK060235', 'TK060244',
  'TK060255', 'TK060360', 'TK060413', 'TK060479', 'TK061670', 'TK061714',
  'TK061754', 'TK061807', 'TK062048'
]) caveCatalog.get(id).sentry = true;

function catalogSentryRoom(room) {
  const map = typeof room === 'string' && caveCatalog.get(room.split('|')[0].toUpperCase());
  return map ? map.sentry === true : null;
}

// Vortex depths share physical rooms. Only the live cave system identifies depth.
for(const [tribe,start,guard,names] of [
  ['Assassin',2801,2808,"Tranquil Pool|Solemn Stones|Meandering River|Dragonfly Fjords|Rocky Gathering|Giveni's Pond|Lilly Pools|Sandy Retreat"],
  ['Magus',2811,2818,"Marble Crypt|Deception Valley|Jagged Pass|Marbled Maze|Magicians Den|SimDan's Sanctum|DimSan's Cave|Perilous Cliffs"],
  ['Hunter',2821,2829,"Shadowed Forest|Deadly Glen|Haunted Grove|Darkened Meadow|Shivering Glade|Acrid Woods|Dusky Plains|Dangerous Fields|Shrouded Pasture"],
  ['Hillmen',2831,2840,"Grassy Trenches|Forgotten Steps|Treacherous Ascent|Green Downs|Ribbed Passage|Maulers Hills|Troubled Fault|Snake's Rift|Mazed Ridge|Fearful Summit"],
  ['Anchorite',2841,2848,"Barren Cave|Fists Cave|Minion Domain|Battle Passage|Storp Alley|Desolate Clearing|Oak's Hope|Hope's End|Leap of Faith|Drone's Plateau"],
  ['Wind',2851,2852,"Shansi Plateau|Crimson Dream|Spiked Crater|Striped Pass|Fiery Gardens|Kenshuans Valley|Mirrored Den"],
  ['Shadow',2861,2863,"Shadow Halls|Darkened Corridor|Hidden Hall|Secret Storeroom|Meeting Room|Ninja's Alley|Back room|Rogues Tribunal|Eternal Secret"],
  ['Bandit',2871,2880,"Forbidden Steps|Deadly Descent|Grassy Gorge|Thugs Retreat|Twin Tunnels|Kings Valley|Inner Retreat|Royal Sanctum|Golden Glen|Regal Hills"],
  ['Dread',2881,2889,"Crystal Waters|Reflective Ponds|Muddy Banks|Watery Rows|Bridge of Delatine|Horseshoe Bend|Yahk Isles|Molteen Delta|Alluvial Streams"],
  ['Greyhand',2891,2896,"Endless Ridges|Velvet Basin|Quiltar Passage|Sunken Holes|Undulating Hills|Yarsins Valley"],
  ['Earth',2941,2948,"Memory Grove|Clouded Garden|Forgotten Garden|Misty Garden|Midnight's Garden|Immortal Garden|Divine Garden|Aged Garden|Fabled Garden"],
  ['Water',2951,2960,"Violet Cove|Purple Maze|Mystic Shores|Coral Depths|Ancient Shells|Starfish Reef|Hidden Cove|Urchin Hideaway|Seahorse Pass|Sea Storm"]
]){
  names.split('|').forEach((name,i)=>caveCatalog.set('TK00'+(start+i),{name,cave:'Vortex '+tribe,sentry:start+i===guard}));
}
indexCaveRooms('',{TK002961:'First Gateway',TK002962:'Second Gateway',TK002963:'Third Gateway',TK002964:'Vortex',TK003528:'Bodhi Sanctum'});

// Judgment for clearing populated hunt rooms. Columns follow the four role controls.
const weaponRoles = {
  held: 'Main Poet · held',
  bag: 'Poet bag · proc only',
  four: 'Recruit · four-person party',
  raid: 'Recruit · raid'
};
// Eligibility and effect aliases from the client item catalog.
const legendaryWeapons=new Set(["flameblade", "fates_blade", "dark_staff", "stone_axe", "frost_sabre", "ilbon_knife", "white_sword", "wisdom_of_the_ages", "white_moon_axe", "zibong_blade", "destiny_spear", "faerie_light", "big_axe", "staff_of_elements", "sevenleaf_sword", "do", "legendary_season_leaf", "legendary_season_do", "yongsang", "sun_moon_sword", "spectral_leaf", "ghalebs_sword", "zangzes_club", "zinte_club", "life_lance", "nimble_blade", "chung_ryong_scale", "midnight_sword", "legendary_season_flameblade", "legendary_season_yong", "legendary_season_light", "midnight_broadsword", "legendary_season_zinte", "cimmerian_steel", "light_sword", "molten_blade", "midnight_cutlass", "baronial_kagum_xu", "might_spear", "dark_scimitar", "gim_yi_spirit_blade", "legendary_season_lance", "legendary_season_cimmerian", "kajangs_blade", "giasomo_stick", "baekhos_fang", "crystal_staff", "zibong_staff", "legendary_season_spectral", "founders_blade", "vortex_dagger", "serpent_fan", "swift_sword", "winter_scepter", "bluestones_cutlass", "sea_witchs_blade", "legendary_season_stoneaxe", "legendary_season_crystal"]);
const weaponAliases={
  "legendary_season_leaf": "sevenleaf_sword",
  "legendary_season_do": "do",
  "legendary_season_flameblade": "flameblade",
  "legendary_season_yong": "yongsang",
  "legendary_season_light": "faerie_light",
  "legendary_season_zinte": "zinte_club",
  "legendary_season_lance": "life_lance",
  "legendary_season_cimmerian": "cimmerian_steel",
  "legendary_season_spectral": "spectral_leaf",
  "founders_blade": "ghalebs_sword",
  "legendary_season_stoneaxe": "stone_axe",
  "legendary_season_crystal": "crystal_staff"
};
const roleNotes = {
  held: 'Includes wielded effects. Wind Master copies the leader weapon. Item grade and bonus mana can also affect the party.',
  bag: 'Restless Relic carries one active effect. The Ignite-only model assumes one eligible roll every 1.2 seconds. New captures report observed bag rolls and activations in the character analysis.',
  four: 'Assumes three recruits and rank-six Retribution. A forced direct strike can hit every living foe once. An already room-wide strike gains no second target multiplier.',
  raid: 'Assumes a populated raid room and rank-six Retribution. More allies can use shared damage buffs and armor breaks. Overlapping Scourge can reduce their incremental value.'
};
// A dash marks an unverified bag trigger or a held-only effect.
const weaponJudgments = {
  corrupted_blade:['BABA','A 4% application raises neighboring enemy armor by 24 for ten seconds. Its damage depends on follow-up party hits and overlap with Scourge.'],
  forsaken_blade:['BABA','A 4% application raises neighboring enemy armor by 27 for ten seconds. Raid focus fire can exploit that window, while capped armor break removes the gain.'],
  spectral_leaf:['SSSS','Three 60%-mana charges give the user burst. Three swings at 25% per recruit add up to 2.25 mana pools with three recipients or 6.75 with nine, if every charge lands. Short pulls waste charges.'],
  white_moon_axe:['BBSS','One 250%-mana hit favors a forced room-wide eruption. At 7M mana, that is 17.5M before defenses on one foe or 350M across 20 living foes. The natural proc hits one target and costs current vita.'],
  flameblade:['BBAA','At 7M mana Hellfire starts at 7M per target. Retribution can spread that single hit to a whole pack, while the natural hit and its six-second rest favor frequent bursts on one foe.'],
  zibong_staff:['ASSS','Annihilate already hits the room. At 7M mana and 20 targets it delivers 70M before defenses per activation, including natural activations between Retribution casts.'],
  destiny_spear:['ASAS','At 20 targets the initial strike totals 12 mana pools. Pinning survivors protects the party. Boss bleed replaces the pin and improves single-target value.'],
  winter_scepter:['AAAS','The room-wide break lasts 30s. Many allies can exploit one application, but frequent Scourge or another scepter reduces the benefit of a second copy.'],
  crystal_staff:['AABS','The +15 armor curse lasts six seconds. Its value depends on how much party damage lands inside that window and how much armor break other sources already supply.'],
  bluestones_cutlass:['SSAS','Room-wide direct damage, persistent venom and a ten-second armor break offer three ways to help. Enemies that die immediately leave little time for the last two.'],
  sea_witchs_blade:['AAAA','A room-wide 48%-mana hit is close to Zibong’s 50%. The slow trades a little raw damage for fewer incoming swings from survivors.'],
  zibong_blade:['SAAA','Five 60%-mana wisps give three mana pools of potential direct damage and healing. Wisp targeting and overkill determine how much lands.'],
  dark_staff:['AABB','Hits half the enemies within ten tiles for 70% mana. With 20 eligible enemies, the ordinary activation yields seven mana pools versus ten for Zibong.'],
  chung_ryong_scale:['AABA','Three area pulses and an 18-second break reward clustered survivors. A larger group can capitalize on the break, particularly without other sunder coverage.'],
  corrupted_staff:['BBBB','A 45%-mana hit and +8 armor for 18 seconds concentrate value on one surviving target. Group focus fire improves its support contribution.'],
  cursed_staff:['CCCC','The 30%-mana hit and +6 armor for 18 seconds are both smaller than Corrupted Staff’s with the same base chance and rest.'],
  do:['ABBB','A caster can double casts during its three-second window. Rogue Invisible changes the payoff and timing, so a rogue can outperform the general recruit grade.'],
  stone_axe:['BBBB','Up to eight nearby hits at half a mana pool make four pools per ordinary activation. A twenty-second rest and target cap limit dense-room output.'],
  midnight_broadsword:['BBBB','Up to eight nearby foes take half a vita pool each. Stronger on a vita-heavy wearer, with a twenty-second natural rest.'],
  vortex_dagger:['BBBB','75% mana per nearby foe is strong when surrounded. The two-tile range and current-vita cost make results sensitive to positioning and health.'],
  big_axe:['BBBB','A 65%-mana hit also reaches adjacent foes. Splitting the pack removes those secondary hits.'],
  sevenleaf_sword:['AAAA','The 160%-mana fallback gives strong forced damage and the execute can finish ordinary enemies. Bosses remove the execute payoff.'],
  frost_sabre:['BBBB','The 221%-mana payload splits over two targets. One target receives 99%, so multiplying 221% by every target would inflate the estimate.'],
  fates_blade:['BBBB','Alternating outcomes make damage less reliable. Mana restoration helps when casts stall, while armor break needs subsequent hits.'],
  wisdom_of_the_ages:['ABCC','Mana recovery and ten seconds of stronger spells benefit a busy Poet. Its long rest makes it a less direct source of recruit burst.'],
  faerie_light:['CCCC','A quick six-second rest favors repeated chances, but a 55%-mana single hit is modest. Blind pays off only if the target survives to attack.'],
  staff_of_elements:['BBBB','A 75%-mana initial hit is reliable once triggered. The random secondary element makes chain and armor-break gains variable.'],
  yongsang:['BBBB','Adjacent targets each take 45% mana. A distant caster or spread-out pack gives it less ordinary coverage than room-wide alternatives.'],
  sun_moon_sword:['BBBB','Only the sun activation deals the 130%-mana hit. The moon half gains value when mana or an injured recruit constrains uptime.'],
  nimble_blade:['CCCC','A 14% base chance and six-second rest help frequency, but the 35%-mana payload gives a weak forced eruption compared with Flameblade.'],
  midnight_sword:['A-BA','Its held wake multiplier rises from 1.3 to 1.6. Requiem and regular sleepers supply opportunities, while bosses resist sleep. The bag trigger is unresolved.'],
  zangzes_club:['BBBB','A clustered aftershock and up to 48% swing momentum reward sustained contact. Room changes and movement can cut that payoff.'],
  zinte_club:['A-AB','Eight landed swings fuel the chain. Inspire and dense packs help, while sparse rooms limit the fading hops. Bag charge behavior is unverified.'],
  cimmerian_steel:['CCCC','The natural payload adds only 20% max vita plus 1,250 on one target. High vita and forced activations improve its case.'],
  light_sword:['AAAA','Room-wide percentage damage and execute scale with enemy health. Boss resistance and the remaining-health threshold reduce value on some pulls.'],
  molten_blade:['BBBB','Hits every enemy for 15.5% vita. Its pull can improve adjacent follow-ups, with less benefit on immovable bosses.'],
  midnight_cutlass:['BBBB','Four bleed ticks can total 22% vita per enemy. Rapid kills and new applications can leave ticks unrealized.'],
  baronial_kagum_xu:['BBBB','The mixed vita and mana strike gains room coverage on one in four ordinary activations. Pool balance matters to the recruit comparison.'],
  serpent_fan:['CCBB','A single strike converts 35% of each pool. Retribution adds coverage that ordinary Poet activations lack.'],
  swift_sword:['BBBA','Six seconds of group damage reduction has the greatest payoff when raid deaths or healing downtime limit clears. A safe room gives little offensive benefit.'],
  might_spear:['BBBB','75% vita within four tiles rewards clustered pulls and high vita. Knockback can cost subsequent melee uptime.'],
  dark_scimitar:['BBAA','150% vita makes a strong recruit eruption. Overkill can cascade, but the refund requires a kill and the result depends on remaining enemy health.'],
  kajangs_blade:['AAAA','75% of fresh target vita plus forward spill can dominate an opener. Late hits, poor facing, a 3% base chance and the 5% boss coefficient curb consistency.'],
  gim_yi_spirit_blade:['AAAA','Twelve spirits attack using monster health, making durable non-boss packs attractive. Boss immunity and short-lived targets sharply reduce the return.'],
  baekhos_fang:['SAAA','Repeated kills extend Rampage and cause corpse splash. A long single-target fight removes the chain that justifies its pack grade.'],
  ilbon_knife:['BBBB','Up to three captains supply continuing attacks. Summon uptime, movement and unassigned troop damage make the gain hard to isolate.'],
  giasomo_stick:['AAAA','A bird can explode on up to eight close enemies using a vita-or-mana health pool. It must first be struck, so a fast clear can waste the summon.'],
  white_sword:['D-DD','Halving self-costs aids specific warrior skills. It adds little to a typical Poet damage rotation.'],
  life_lance:['A-BB','Radiance converts twice the actual healing into adjacent damage. Frequent healing of injured allies can beat the grade, while full health yields zero.'],
  ghalebs_sword:['B-BB','Four extra targets at 30% can add 1.2 swing equivalents per swing or zap. Facing and target density decide how much lands.'],
  war_axe:['C-CC','One additional target at 15% gives at most 0.15 swing equivalents, markedly less than Ghaleb’s four-target cleave.']
};
const roleOrder = Object.keys(weaponRoles);
const nonWeapons = new Set(['tiger_skull_helm','musical_charm','bear_helm','chung_ryong_casque','turtle_shield','honor_shield','cyclone_robes','ice_robes']);
const raidSnapshot = {
  white_moon_axe:['CNightmare',6557775],zinte_club:['vonbob',3275235],zibong_staff:['Solace',15804861],
  spectral_leaf:['Kardov',6772456],flameblade:['Bakko',7495635],baronial_kagum_xu:['Vales',4785140],
  winter_scepter:['MistPrince',9340217],do:['Flobonz',7969432],nimble_blade:['imded',6704499]
};
function ratingRole(r) {
  if(r.role==='Player')return 'held';
  if(!(r.lineup||'').split(' / ').includes(r.actor))return '';
  if(/raid/i.test([r.cave,r.room,r.roomName].join(' '))||r.size>4)return 'raid';
  return r.size===4?'four':'';
}
// Archived loadouts observed on Nov 26. Proc DPS includes natural and forced damage.
const archiveFindings={
  four:{
    white_moon_axe:'Sa san White Moon Axe averaged 2.81M credited proc DPS in 13 wearer-minutes. Its eruption ceiling earns the burst grade, but the observed four-person sample favors Zibong for sustained clears.',
    destiny_spear:'Sa san Destiny Spear+ averaged 3.68M credited proc DPS in 12 wearer-minutes. Its ordinary room coverage beat the axe in these recordings.',
    zibong_staff:'Sam san Zibong Staff+ averaged 10.90M credited proc DPS over four wearer-minutes. Room-wide natural hits between Retribution casts make this an S candidate for sustained pack damage. This is the shortest of the three samples.'
  },
  raid:{
    white_moon_axe:'Sa san White Moon Axe averaged 18.72M credited proc DPS over 112 wearer-minutes. Its high forced-hit coefficient and the strongest sustained figure among the heavily sampled raid weapons support S.',
    zibong_staff:'Zibong Staff++ averaged 12.78M credited proc DPS over 108 wearer-minutes. Substantial damage between forced eruptions supports S for populated raid rooms.',
    destiny_spear:'Sa san Destiny Spear averaged 12.93M credited proc DPS over 99 wearer-minutes, close to Zibong Staff++. Pinning ordinary survivors adds utility beyond the recorded damage.',
    flameblade:'Sa san Flameblade averaged 3.58M credited proc DPS over 98 wearer-minutes, well below the axe and Zibong in these raid loadouts. Its forced room-wide cast keeps it competitive.',
    spectral_leaf:'Sa san Spectral Leaf recorded 5.53M proc DPS over 108 wearer-minutes. The proc counter alone misses value consumed on other recruits’ swings, which is why its raid grade also considers recipients.',
    zinte_club:'Sa san Zin-te Club averaged 2.42M credited proc DPS over 109 wearer-minutes. Its reliance on landed swings and fading chain hits make it less consistent here than Destiny or Zibong.'
  }
};
const bagComparisons={
  destiny_spear:'Sonia’s earlier 20-foe Ignite-only projection was 644M damage/min. It keeps her shield in the bag setup. Fewer living foes reduce its value almost proportionately.',
  spectral_leaf:'The earlier Ignite-only projection rose from 477M damage/min with four people to 734M with nine. That puts it below the 20-foe Destiny projection with four people and above it with nine, if charges land.',
  zibong_blade:'The earlier Ignite-only projection was 296M damage/min assuming all five wisps land. It needs fewer targets than a room-wide effect to deliver its payload.'
};
function roleVerdict(entry,role) {
  const effect=tierEffect(entry.id)||entry.id,judgment=weaponJudgments[effect];
  const grade=judgment?.[0][roleOrder.indexOf(role)];
  if(role==='held'&&entry.id==='dark_staff')return {grade:'S',effect,reason:'Sonia’s recorded Sa san +++ edition keeps Immortality Charm++ and reaches 9.40M mana. Her regular two-handed Destiny swap modeled 174M less damage/min in four-person hunts despite a stronger proc.'};
  if(role==='held'&&heldSwaps[entry.id]&&!judgment){
    return {grade:'C',effect,reason:'The recorded swap model prices the change in mana and direct proc damage. Its projected loss against Sonia’s staff makes this a low-priority damage swap. Unpriced utility may matter in harder rooms.'};
  }
  return {grade:grade==='-'?null:grade,reason:judgment?.[1],effect};
}

// Sonia’s Nov 24 Scales 6 swap study. Each value is
// [off-hand scenario, resulting max mana, four-person delta, clan delta] in M damage/min.
const heldSwaps = {
  big_axe: [["If shield kept",8869159,-348,-475],["If shield removed",8278534,-590,-858]],
  chaos_blade: [["If shield kept",8869293,-580,-707],["If shield removed",8278659,-807,-1074]],
  charm: [["If shield kept",8877184,-577,-702],["If shield removed",8286034,-804,-1070]],
  chung_ryong_scale: [["If shield kept",8870336,-357,-484],["If shield removed",8279634,-598,-866]],
  corrupted_blade: [["If shield kept",8869159,-580,-707],["If shield removed",8278534,-807,-1074]],
  corrupted_staff: [["If shield kept",8877719,-543,-668],["If shield removed",8286534,-772,-1038]],
  cursed_staff: [["If shield kept",8871513,-557,-683],["If shield removed",8280734,-785,-1052]],
  dark_staff: [["shield kept",8883069,-220,-344]],
  dark_staff_p: [["shield kept",8885156,-219,-343]],
  enchanted_dark_staff_p: [["shield kept",8901152,-213,-332]],
  il_san_dark_staff_p: [["shield kept",8920348,-205,-319]],
  ee_san_dark_staff_p: [["shield kept",8971537,-183,-286]],
  sam_san_dark_staff_p: [["shield kept",9073914,-140,-218]],
  sa_san_dark_staff_p: [["shield kept",9278669,-53,-82]],
  sa_san_dark_staff_pp: [["shield kept",9332084,-30,-47]],
  sa_san_dark_staff_ppp: [["shield kept",9403303,0,0]],
  destiny_spear: [["shield removed",8279534,-174,-442]],
  flameblade: [["If shield kept",8869159,-489,-616],["If shield removed",8278534,-722,-989]],
  sa_san_flameblade_ppp: [["If shield kept",8869159,-489,-616],["If shield removed",8278534,-722,-989]],
  flamefang: [["If shield kept",8869587,-580,-707],["If shield removed",8278934,-807,-1074]],
  forsaken_blade: [["If shield kept",8869159,-580,-707],["If shield removed",8278534,-807,-1074]],
  frost_sabre: [["If shield kept",8869159,-468,-596],["If shield removed",8278534,-702,-970]],
  frozen_spear: [["shield removed",8278534,-807,-1074]],
  ice_sabre: [["If shield kept",8869560,-580,-707],["If shield removed",8278909,-807,-1074]],
  jolt_trident: [["shield removed",8281134,-806,-1073]],
  ju_jak_staff: [["If shield kept",8890559,-572,-694],["If shield removed",8298534,-799,-1062]],
  ee_san_ju_jak_staff_pp: [["If shield kept",9047207,-512,-597],["If shield removed",8444934,-743,-971]],
  midnight_cutlass: [["If shield kept",8869587,-491,-618],["If shield removed",8278934,-718,-985]],
  might_spear: [["shield removed",8278634,-644,-911]],
  molten_blade: [["If shield kept",8869159,-518,-645],["If shield removed",8278534,-744,-1012]],
  nimble_blade: [["If shield kept",8869534,-545,-672],["If shield removed",8278884,-774,-1042]],
  serpent_fan: [["If shield kept",8869320,-560,-687],["If shield removed",8278684,-788,-1055]],
  spectral_leaf: [["If shield kept",8871834,-245,-371],["If shield removed",8281034,-494,-761]],
  spike: [["If shield kept",8869159,-580,-707],["If shield removed",8278534,-807,-1074]],
  star_staff: [["shield removed",8281534,-806,-1073]],
  stone_axe: [["If shield kept",8872904,-411,-537],["If shield removed",8282034,-649,-916]],
  sun_moon_sword: [["If shield kept",8869480,-536,-663],["If shield removed",8278834,-766,-1033]],
  surge: [["If shield kept",8878254,-577,-702],["If shield removed",8287034,-804,-1069]],
  swift_sword: [["If shield kept",8869266,-580,-707],["If shield removed",8278634,-807,-1074]],
  titanium_lance: [["shield removed",8281034,-806,-1073]],
  wand_of_fire: [["If shield kept",8885209,-574,-697],["If shield removed",8293534,-801,-1065]],
  white_moon_axe: [["If shield kept",8870229,-472,-599],["If shield removed",8279534,-706,-974]],
  winter_scepter: [["If shield kept",8873439,-445,-571],["If shield removed",8282534,-678,-945]],
  winter_scepter_ppp: [["If shield kept",8875579,-444,-569],["If shield removed",8284534,-678,-944]],
  enchanted_winter_scepter_ppp: [["If shield kept",8879431,-442,-567],["If shield removed",8288134,-676,-941]],
  il_san_winter_scepter_ppp: [["If shield kept",8884569,-440,-564],["If shield removed",8292936,-674,-938]],
  ee_san_winter_scepter_ppp: [["If shield kept",8893234,-437,-558],["If shield removed",8301034,-671,-933]],
  sam_san_winter_scepter_ppp: [["If shield kept",8917309,-427,-543],["If shield removed",8323534,-662,-919]],
  sa_san_winter_scepter_ppp: [["If shield kept",8965459,-408,-512],["If shield removed",8368534,-644,-890]],
  yongsang: [["If shield kept",8879324,-319,-444],["If shield removed",8288034,-563,-828]],
  zangzes_club: [["If shield kept",8869159,-463,-590],["If shield removed",8278534,-698,-965]]
};
function heldEstimate(id){
  const rows=heldSwaps[id];
  if(!rows)return null;
  const note=rows.map(([shield,mana,four,clan])=>shield+' ('+mana.toLocaleString()+' max mana), '+four+'M/min in four-person hunts and '+clan+'M/min in clan hunts').join('. ');
  return 'Sonia’s Scales 6 model versus Sa san Dark Staff+++ and Immortality Charm++. '+note+'. Assumes 20 living enemies and one eligible event per second. Unpriced support, survival and newer trigger estimates can change the result.';
}

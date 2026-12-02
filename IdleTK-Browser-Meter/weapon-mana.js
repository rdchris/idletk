// Unforged max mana on enchanted, Il, Ee, Sam and Sa cards, from client c316a79ef396.
// Regular editions use heldItemPools. Named editions keep their own identifiers.
const rankedWeaponMana = {
  viper_stick: [0, 0, 0, 0, 0],
  maxcaliber: [0, 0, 0, 0, 0],
  flameblade: [0, 0, 0, 0, 0],
  fates_blade: [0, 0, 0, 0, 0],
  chaos_blade: [250, 400, 800, 1600, 3200],
  dark_staff: [26000, 41600, 83200, 166400, 332800],
  blood: [32000, 51200, 102400, 204800, 409600],
  charm: [12000, 18001, 27003, 40506, 60760],
  cursed_blade: [0, 0, 0, 0, 0],
  corrupted_blade: [0, 0, 0, 0, 0],
  forsaken_blade: [0, 0, 0, 0, 0],
  cursed_staff: [6600, 10560, 21120, 42240, 84480],
  hoof_sabre: [0, 0, 0, 0, 0],
  spike: [0, 0, 0, 0, 0],
  surge: [17000, 27200, 54400, 108800, 217600],
  stone_axe: [7000, 11200, 22400, 44800, 89600],
  swift_dagger: [0, 0, 0, 0, 0],
  frost_sabre: [0, 0, 0, 0, 0],
  ilbon_knife: [0, 0, 0, 0, 0],
  tainted_blade: [0, 0, 0, 0, 0],
  rusty_shortsword: [0, 0, 0, 0, 0],
  fox_blade: [0, 0, 0, 0, 0],
  moonblade: [0, 0, 0, 0, 0],
  white_sword: [0, 0, 0, 0, 0],
  wisdom_of_the_ages: [1800, 2880, 5760, 11520, 23040],
  white_moon_axe: [3000, 4800, 9600, 19200, 38400],
  bekyuns_spear: [1350, 2160, 4320, 8640, 17280],
  zibong_blade: [0, 0, 0, 0, 0],
  electra: [0, 0, 0, 0, 0],
  steelthorn: [0, 0, 0, 0, 0],
  destiny_spear: [2000, 3200, 6400, 12800, 25600],
  long_spear: [2400, 3840, 7680, 15360, 30720],
  frozen_spear: [0, 0, 0, 0, 0],
  jolt_trident: [5200, 8320, 16640, 33280, 66560],
  deaths_head: [2100, 3360, 6720, 13440, 26880],
  wicked_staff: [2700, 4320, 8640, 17280, 34560],
  titanium_lance: [5000, 8000, 16000, 32000, 64000],
  faerie_light: [75000, 120000, 240000, 480000, 960000],
  big_axe: [0, 0, 0, 0, 0],
  hunangs_axe: [0, 0, 0, 0, 0],
  flamefang: [800, 1280, 2560, 5120, 10240],
  corrupted_staff: [16000, 25600, 51200, 102400, 204800],
  staff_of_elements: [30000, 48000, 96000, 192000, 384000],
  sevenleaf_sword: [48000, 76800, 153600, 307200, 614400],
  ice_sabre: [750, 1200, 2400, 4800, 9600],
  war_axe: [1000, 1600, 3200, 6400, 12800],
  do: [0, 0, 0, 0, 0],
  starry_fan: [2400, 3840, 7680, 15360, 30720],
  star_staff: [6000, 9600, 19200, 38400, 76800],
  meteor_fan: [8000, 12800, 25600, 51200, 102400],
  wand_of_fire: [30000, 48000, 96000, 192000, 384000],
  ju_jak_staff: [40000, 64000, 128000, 256000, 512000],
  fury_fan: [0, 0, 0, 0, 0],
  yongsang: [19000, 30400, 60800, 121600, 243200],
  sun_moon_sword: [600, 960, 1920, 3840, 7680],
  spectral_leaf: [5000, 8000, 16000, 32000, 64000],
  ghalebs_sword: [0, 0, 0, 0, 0],
  fan: [400, 640, 1280, 2560, 5120],
  runed_dagger: [0, 0, 0, 0, 0],
  zangzes_club: [0, 0, 0, 0, 0],
  zinte_club: [10400, 21000, 31501, 62000, 124000],
  life_lance: [8000, 13000, 22500, 45000, 90000],
  nimble_blade: [2400, 4200, 9600, 19200, 38400],
  chung_ryong_scale: [4200, 10200, 16500, 33000, 66000],
  midnight_sword: [1500, 9000, 18000, 36000, 72000],
  midnight_broadsword: [2500, 4000, 8000, 16000, 32000],
  poet_whip: [400, 640, 1280, 2560, 5120],
  evening_fan: [200, 320, 640, 1280, 2560],
  iron_sword: [0, 0, 0, 0, 0],
  cimmerian_steel: [0, 0, 0, 0, 0],
  light_sword: [100, 160, 320, 640, 1280],
  molten_blade: [0, 0, 0, 0, 0],
  midnight_cutlass: [800, 1280, 2560, 5120, 10240],
  baronial_kagum_xu: [0, 0, 0, 0, 0],
  might_spear: [200, 320, 640, 1280, 2560],
  dark_scimitar: [0, 0, 0, 0, 0],
  gim_yi_spirit_blade: [0, 0, 0, 0, 0],
  kajangs_blade: [600, 960, 1920, 3840, 7680],
  giasomo_stick: [3300, 9000, 15000, 30000, 60000],
  zibong_staff: [5000, 8000, 16000, 32000, 64000],
  vortex_dagger: [3000, 4800, 9600, 19200, 38400],
  serpent_fan: [2400, 3601, 8400, 13800, 27600],
  swift_sword: [1200, 6000, 10800, 21600, 43200],
  winter_scepter: [6400, 9601, 15000, 30000, 60000],
  bluestones_cutlass: [2400, 3840, 7680, 15360, 30720],
  sea_witchs_blade: [1600, 2560, 5120, 10240, 20480]
};

function archivedWeaponMana(item){
  if(typeof item!=='string')return null;
  const key=item.toLowerCase().replace(/[’']/g,'').replace(/[ -]+/g,'_').replace(/\++$/,s=>'_'+'p'.repeat(s.length));
  const match=/^(?:(enchanted|il_san|ee_san|sam_san|sa_san)_)?(.+?)(?:_(p{1,3}))?$/.exec(key);
  if(!match)return null;
  const [,tier,family,plus]=match;
  const index=['enchanted','il_san','ee_san','sam_san','sa_san'].indexOf(tier);
  const base=tier?rankedWeaponMana[family]?.[index]:heldItemPools[family]?.[0];
  if(!Number.isFinite(base))return null;
  let mana=base;
  for(let i=0;base>0&&i<(plus?.length||0);i++)mana=Math.max(mana+1,Math.ceil(base*[1.15,1.3,1.5][i]));
  return mana;
}

// Apply the held model's mana-sensitive share to the non-weapon damage of this segment.
// Both sides of the comparison use the same party, attacks and equipped off hand.
function segmentWeaponManaDamage(leader,segment){
  const check=leader.weaponCheck;
  const itemMana=check?.equippedItemMana??archivedWeaponMana(check?.item||leader.weapon);
  if(itemMana===0)return 0;
  const cap=stableMana(leader);
  if(!segment.covered||segment.otherDamageMissing||!(cap>0)||!Number.isFinite(itemMana)||itemMana>cap)return null;
  const without=cap-itemMana;
  const floor=check?.recruitManaFloor??(leader.size>4?(leader.maxVita||0)/2:0);
  const shared=Math.max(cap,floor);
  return heldDefaults.manaShare/100*(segment.leaderOther*itemMana/cap+
    segment.recruitOther*(shared-Math.max(without,floor))/shared);
}

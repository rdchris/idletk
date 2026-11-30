// November 30, 2026 Scales 6 reference with Sonia, three recruits, and 14.6M max mana.
// Whole DPS values from the recruit weapon study. Range values are modeled unless labeled as recorded.
const recruitDpsReference = {
  label: 'Scales 6 reference',
  setup: 'Nov 30, 2026 · Sonia and three recruits · LFG rank 6 · 14.6M max mana · Bambule’s mage kit.',
  scope: 'Weapon effects in that setup. Gear changes and additional spell casts from mana recovery are outside the estimate.'
};

// Natural, Retribution, support/passive, low, high, basis, comparable hunts, assumptions, and optional recordings.
const recruitDpsByFamily = {
  baekhos_fang: [11225389, 0, 0, 2954860, 25702574, "Kill-chain model", 0, "Recruit starts Sonia’s Rampage. Deaths extend the window and pulse nearby foes. Uses the capture kill rate and a 16-death cap."],
  baronial_kagum_xu: [2153340, 3347984, 0, 2948569, 8938902, "Modeled", 0, "Mixed-pool hit. One quarter of natural triggers affect the room."],
  big_axe: [2422541, 3347984, 0, 2865818, 10395753, "Modeled", 0, "Hits the primary and occupied cardinal tiles."],
  bluestones_cutlass: [6297267, 3347984, 489270, 5134286, 17161591, "Modeled", 0, "Initial hit plus surviving venom ticks. +10 sunder shares Scourge’s channel, so the estimate values gaps in Scourge."],
  chung_ryong_scale: [1689532, 3347984, 605346, 2673480, 10534701, "Modeled", 0, "One initial and up to two later hits on the primary and adjacent foes. +6 proc rend uses gaps under Winter Scepter."],
  cimmerian_steel: [279852, 3347984, 0, 1928236, 5976212, "Modeled", 0, "Flat 1,250 plus 20% wearer max vita. Shared Retribution fallback usually supplies the stronger hit."],
  corrupted_staff: [563177, 3347984, 275702, 2405331, 6604945, "Modeled", 0, "One hit and 18 seconds of proc rend. Estimates incremental armor damage during Winter Scepter gaps."],
  crystal_staff: [0, 0, 2972105, 2779745, 3042225, "Modeled", 0, "Distinct +15 mage-curse channel. Uses hit coverage and average remaining target life."],
  cursed_staff: [375452, 3347984, 206776, 2203122, 6289151, "Modeled", 0, "One hit and 18 seconds of proc rend. Estimates incremental armor damage during Winter Scepter gaps."],
  dark_scimitar: [1261039, 5998372, 0, 3866091, 11901581, "Modeled", 0, "Natural damage can cascade on overkill. Low-vita failures or exhausted targets reduce delivered damage."],
  dark_staff: [2424220, 3347984, 0, 3357956, 9095556, "Modeled", 1, "Each foe within ten tiles has a 50% chance to take the natural hit."],
  destiny_spear: [8664383, 3347984, 0, 6479298, 19747364, "Modeled", 7, "Natural hit across the room and pins survivors. Boss-only bleed falls outside Scales 6."],
  do: [0, 0, 2915711, 2358992, 3546414, "Modeled", 0, "Recruit Vanish uses 3× eligible swings for three seconds. Rogue Invisible interactions fall outside Bambule’s mage kit."],
  faerie_light: [858915, 3347984, 0, 2340786, 6767458, "Modeled", 0, "One hit with a blind. The estimate values the hit."],
  fates_blade: [713754, 5356775, 98909, 3316957, 10279020, "Modeled", 0, "Damage chance is 45% while below max mana and 100% at full. Uses proc-rend gaps under Winter Scepter."],
  flameblade: [1561663, 4463979, 0, 3417741, 9592316, "Modeled", 0, "One Hellfire hit. The 10% target-vita floor applies."],
  frost_sabre: [1962385, 4439427, 0, 3632661, 10150870, "Modeled", 0, "Two targets split 221% mana. Lone target and each Retribution target use about 99% mana."],
  ghalebs_sword: [0, 0, 1574208, 360444, 3840976, "Modeled", 0, "Up to four secondary targets at 30% of landed swing damage, followed by their defenses."],
  giasomo_stick: [819093, 0, 0, 140035, 2674507, "Damage floor", 0, "Detonation value is conditional on the bird being struck or replaced. Its ordinary swings are unpriced."],
  gim_yi_spirit_blade: [1816844, 0, 0, 763371, 3345098, "Summon model", 0, "Twelve spirits can each strike once. Assumes 3–12 contacts on non-bosses. Shared troop slots can reduce that count."],
  ilbon_knife: [418033, 0, 0, 173008, 799547, "Summon model", 0, "Models basic captain attacks from the target-vita branch and 4–16 swings per summon. Live troop slots and player-swing floor add uncertainty."],
  kajangs_blade: [1662912, 3347984, 0, 2355627, 9809023, "Modeled", 0, "Uses the primary’s remaining vita and copies the hit to occupied fan tiles. Forced 5% competes with the shared fallback."],
  life_lance: [0, 0, 0, 0, 0, "Kit dependent", 0, "Radiance uses actual heals. Bambule’s selected mage kit has no active heal. A healing recruit needs its own estimate."],
  light_sword: [1292251, 0, 0, 528048, 2471483, "Modeled", 0, "Room drain hits for 2% target vita before defenses and can execute below 10%. Execute chances are modeled."],
  midnight_broadsword: [1932835, 3347984, 0, 2824612, 8905258, "Modeled", 0, "Whirlwind strikes up to eight nearby foes for 50% of wearer max vita."],
  midnight_cutlass: [1758293, 3347984, 0, 2751890, 8745961, "Modeled", 0, "Immediate room hit plus surviving bleed ticks. Four ticks are possible over eight seconds."],
  midnight_sword: [0, 0, 5011056, 2386981, 9126349, "Wake model", 0, "Repeated wake hits on the swing path plus occasional room Nocturne. Competing sleeps and wake order drive the range."],
  might_spear: [2335061, 3347984, 0, 2998701, 9840116, "Modeled", 0, "Radius-four vita burst. Knockback may shift follow-up range."],
  molten_blade: [2017663, 3347984, 0, 3118091, 8895463, "Modeled", 0, "Room-wide vita hit. Pull can change later coverage and is outside the damage estimate."],
  nimble_blade: [585073, 3347984, 0, 2147140, 6387853, "Modeled", 0, "Single hit. Retribution normally uses the shared stronger fallback."],
  sea_witchs_blade: [6974902, 3347984, 0, 5504027, 17007354, "Modeled", 0, "Room-wide strike plus attack slow. The estimate values the hit."],
  serpent_fan: [580224, 3347984, 0, 2137328, 6377983, "Modeled", 0, "Single mixed-pool hit. The shared Retribution fallback competes with that hit."],
  sevenleaf_sword: [1340909, 7142366, 0, 4634855, 13945390, "Modeled", 0, "Natural Death’s Door deals the target’s remaining vita to execute non-bosses at or below 35%. The model assumes a 15–50% execute rate. Retribution uses the 160% mana hit and 12% non-boss vita floor per target. There is no recorded Sevenleaf hunt in the study."],
  spectral_leaf: [0, 2356683, 1687621, 3478253, 4280712, "Recorded in the reference hunt", 1,
    "Natural activations grant up to three charges per recruit, including the wearer. Their landed damage appears under support. Geroz’s 45 Retribution eruptions averaged 3.8 targets in the reference hunt.",
    {rangeLabel:'Recorded across four reference segments', date:'Nov 29, 2026', mana:6582041, ms:600532.3,
      retributionDamage:7016662013, supportDamage:446459440, hits:525, casts:26}],
  staff_of_elements: [1352127, 3347984, 74581, 2591470, 7770866, "Modeled", 0, "Equal elemental branches. Chain and delayed drench use survival assumptions. Sunder branch uses proc-rend gaps."],
  stone_axe: [2319440, 3347984, 0, 2965636, 9290371, "Modeled", 0, "The client selects up to eight targets in ten tiles. Staggered hits can miss dead targets."],
  sun_moon_sword: [756955, 5803173, 0, 3528918, 10722532, "Modeled", 0, "Alternates damage and recovery on natural activations. Each forced hit uses 130% mana."],
  swift_sword: [0, 0, 0, 0, 0, "Utility only", 0, "Defensive party buff. DPS from reduced deaths or healing downtime needs a controlled trial."],
  vortex_dagger: [3405714, 3347984, 0, 3337595, 12412565, "Modeled", 0, "Radius-two burst. Natural proc submits 10% current vita as a cost."],
  war_axe: [0, 0, 257598, 86506, 520390, "Modeled", 0, "Up to one secondary target at 15% of landed swing damage, followed by its defenses."],
  white_moon_axe: [2010832, 11159947, 0, 7196457, 21355276, "Recorded in the reference hunt", 8, "Natural strike needs at least 25% current vita and pays a vita cost. The base uses Bambule’s recorded hit damage."],
  white_sword: [0, 0, 0, 0, 0, "Utility only", 0, "Halved self-costs have no direct damage term for Bambule’s mage kit."],
  winter_scepter: [1498670, 3810080, 5528704, 7044345, 15172436, "Credited in the reference hunt", 6, "Natural room-wide hit and +8 proc rend. Base uses SpiritOfFire’s credited damage and support to avoid counting his own rend twice."],
  wisdom_of_the_ages: [179750, 0, 2025000, 1704135, 2842652, "Modeled", 0, "Overflow hits once. Enlightened boosts eligible attacks across the party. The model uses 2.7 Invokes per minute and about 40% buff uptime."],
  yongsang: [2515715, 3347984, 0, 2909547, 10504888, "Modeled", 0, "Adjacent-fire coverage depends on positioning. Uses no mage player Ascent bonus."],
  zangzes_club: [3592470, 3347984, 0, 2857933, 16153395, "Modeled", 0, "Natural momentum builds with successful procs and lapses after a swing gap. The aftershock needs survivors."],
  zibong_blade: [4767187, 3347984, 0, 4322169, 13047128, "Modeled", 0, "Five healing wisps. Apply a landing factor for unavailable targets."],
  zibong_staff: [7265523, 3347984, 0, 5661326, 17482918, "Modeled", 3, "Natural Annihilate strikes the room. Retribution uses its own range and damage rule."],
  zinte_club: [4401179, 4285420, 0, 4004795, 15746904, "Modeled", 1, "Eight landed swings bank charges. One primary hit plus up to twelve fading hops. Uses a charge-based cadence."],
};

// Catalog weapons outside the client’s recruit proc and passive tables.
const recruitDpsNoEffect = new Set([
  "baronial_kagum_huan", "baroque_jangchang_chun", "baroque_jangchang_kui", "bekyuns_spear",
  "blood", "chaos_blade", "charm", "concealed_jingum_jian",
  "concealed_jingum_xie", "corrupted_blade", "covert_jingum_jian", "covert_jingum_xie",
  "cryptic_jingum_jian", "cryptic_jingum_xie", "cursed_blade", "deaths_head",
  "electra", "evening_fan", "exalted_kagum_huan", "exalted_kagum_xu",
  "fan", "flamefang", "forsaken_blade", "fox_blade",
  "frozen_spear", "fury_fan", "gaudy_jangchang_chun", "gaudy_jangchang_kui",
  "gilded_jangchang_chun", "gilded_jangchang_kui", "han_kagum_xu", "honorable_kagum_huan",
  "honorable_kagum_xu", "hoof_sabre", "hunangs_axe", "ice_sabre",
  "iron_sword", "jeweled_jangchang_chun", "jeweled_jangchang_kui", "jolt_trident",
  "ju_jak_staff", "long_spear", "magnetic_jipanee_tai", "magnetic_jipanee_xun",
  "maxcaliber", "meteor_fan", "military_fork", "moonblade",
  "mystic_jipanee_tai", "mystic_jipanee_xun", "noble_kagum_huan", "noble_kagum_xu",
  "obscure_jingum_jian", "obscure_jingum_xie", "ornate_jangchang_chun", "ornate_jangchang_kui",
  "poet_whip", "regal_kagum_huan", "regal_kagum_xu", "runed_dagger",
  "runic_jipanee_tai", "runic_jipanee_xun", "rusty_shortsword", "spike",
  "star_staff", "starry_fan", "steelthorn", "surge",
  "swift_dagger", "tainted_blade", "titanium_lance", "unearthly_jipanee_tai",
  "unearthly_jipanee_xun", "veiled_jingum_jian", "veiled_jingum_xie", "viper_stick",
  "wand_of_fire", "wicked_staff", "wonderous_jipanee_tai", "wonderous_jipanee_xun",
  "wooden_saber",
]);

function recruitDpsFor(id) {
  const family = tierFamily(id);
  if (Object.hasOwn(recruitDpsByFamily, family)) {
    const [natural, retribution, support, low, high, basis, hunts, note, sample] = recruitDpsByFamily[family];
    const recording = sample && {...sample, dps: (sample.retributionDamage + sample.supportDamage) * 1000 / sample.ms};
    return {natural, retribution, support, total: natural + retribution + support, low, high, basis, hunts, note, recording};
  }
  if (recruitDpsNoEffect.has(family)) return {
    natural: 0, retribution: 0, support: 0, total: 0,
    basis: 'No recruit proc or passive in the reference build'
  };
}

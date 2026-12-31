// Weapon effects cross-checked against the December 2 IdleTK client (9f6aeea5afea).
const personalProcStaves=new Set(['cursed_staff','corrupted_staff']);
const weaponData = {
  ceremonial_blade:{label:'Shadow self',chance:.10,icdMs:12000,summary:'Repeat eligible player and group attacks at half damage for 8 seconds.'},
  "do": {
    "label": "Vanish",
    "chance": 0.05,
    "icdMs": 3000,
    "summary": "5% on a hit or cast: blink invisible for 3s; swings strike from stealth for x9 weapon damage; a caster's spell casts strike for x2 spell damage; over a rogue's own Invisible it deepens that shroud x2 instead"
  },
  "flameblade": {
    "label": "Hellfire",
    "chance": 0.12,
    "icdMs": 6000,
    "floorPct": 0.1,
    "summary": "Erupts with Hellfire: 100% of max mana as spell damage"
  },
  "stone_axe": {
    "label": "Cave-in",
    "chance": 0.1,
    "icdMs": 20000,
    "floorPct": 0.04,
    "summary": "Brings the roof down: up to 8 nearby enemies each crushed for 50% of max mana"
  },
  "ilbon_knife": {
    "label": "Employ Troop",
    "chance": 0.1,
    "icdMs": 30000,
    "summary": "Calls Ilbon captains to fight beside you (up to 3) for 30s each"
  },
  "giasomo_stick": {
    "label": "Calling Giasomo",
    "chance": 0.12,
    "icdMs": 10000,
    "summary": "Calls a volatile Giasomo bird (up to 3) whose health is 35% of your vita or of twice your mana, whichever is larger: struck, it bursts for all of it on up to 8 enemies within 2 tiles, less each one's armor"
  },
  "midnight_broadsword": {
    "label": "Whirlwind",
    "chance": 0.1,
    "icdMs": 20000,
    "floorPct": 0.04,
    "summary": "Spins a Whirlwind: up to 8 nearby enemies each struck for 50% of your MAX vita"
  },
  "zibong_blade": {
    "label": "Consume Soul",
    "chance": 0.14,
    "icdMs": 5000,
    "floorPct": 0.05,
    "summary": "Looses 5 soul wisps: each strikes for 60% of max mana and heals 5% of your vita"
  },
  "zibong_staff": {
    "label": "Annihilate",
    "chance": 0.1,
    "icdMs": 12000,
    "floorPct": 0.05,
    "summary": "A dark blast strikes every foe in the room for 50% of max mana"
  },
  "vortex_dagger": {
    "label": "Vortex",
    "chance": 0.1,
    "icdMs": 12000,
    "floorPct": 0.05,
    "summary": "A Vortex tears at every foe within 2 tiles for 75% of max mana, costing 10% of current vita"
  },
  "sea_witchs_blade": {
    "label": "Tidal Wave",
    "chance": 0.1,
    "icdMs": 12000,
    "floorPct": 0.045,
    "summary": "A tidal wave sweeps the room: every foe is struck for 48% of max mana, and every survivor's swings are slowed by 30% for 6s"
  },
  "bluestones_cutlass": {
    "label": "Plague of the Seven Seas",
    "chance": 0.1,
    "icdMs": 12000,
    "floorPct": 0.02,
    "summary": "Venom and scourge sweep the room: every foe is struck for 40% of max mana, then poisoned for 0.5% of its vita every 1.5s and its armor broken by 10 for 10s"
  },
  "big_axe": {
    "label": "Steel Storm",
    "chance": 0.1,
    "icdMs": 8000,
    "floorPct": 0.04,
    "summary": "Steel Storm: 65% of max mana to the target and adjacent foes"
  },
  "sevenleaf_sword": {
    "label": "Death's Door",
    "chance": 0.08,
    "icdMs": 10000,
    "floorPct": 0.12,
    "summary": "Death’s Door executes non-bosses at or below 35% vita for their remaining vita. Its other hit uses 160% of max mana with a 12% non-boss vita floor. Poet Retribution uses that mana hit on each eligible target."
  },
  "frost_sabre": {
    "label": "Hailstorm",
    "chance": 0.1,
    "icdMs": 15000,
    "floorPct": 0.03,
    "summary": "The blade casts rank-6 Hailstorm: a lance carrying 221% of max mana split across up to 2 targets; a lone target eats 99%"
  },
  "fates_blade": {
    "label": "Fate's Chance",
    "chance": 0.12,
    "icdMs": 10000,
    "floorPct": 0.1,
    "summary": "Fate flips: restore 60% mana, or strike for 120% and armor-break"
  },
  "wisdom_of_the_ages": {
    "label": "Invoke",
    "chance": 0.1,
    "icdMs": 22000,
    "floorPct": 0.06,
    "summary": "Invokes: restores 50% of max mana for 10% of current vita, and Enlightens: spell and proc damage +10% for 10s; mana past your cap lashes out"
  },
  "white_moon_axe": {
    "label": "Afterlife's Embrace",
    "chance": 0.07,
    "icdMs": 15000,
    "floorPct": 0.15,
    "summary": "Embrace hits one foe for 250% of max mana. A natural activation requires at least 25% max vita and spends 20% of current vita. An Overcharge carries the full hit to each target in reach."
  },
  "destiny_spear": {
    "label": "Spear Trap",
    "chance": 0.08,
    "icdMs": 10000,
    "floorPct": 0.05,
    "summary": "Spear Trap hits every foe for 60% of max mana. Ordinary survivors are pinned for 2.5 seconds and can take adjacent Hyun Moo Spite hits while held. A surviving boss takes up to three 35%-mana bleed ticks."
  },
  "faerie_light": {
    "label": "Flare",
    "chance": 0.12,
    "icdMs": 6000,
    "floorPct": 0.06,
    "summary": "Flares: 55% of max mana and blinds the target (-30% accuracy, 6s)"
  },
  "dark_staff": {
    "label": "The Shattering",
    "chance": 0.1,
    "icdMs": 15000,
    "floorPct": 0.05,
    "summary": "Shatters the room: half of all enemies within 10 tiles take 70% of max mana"
  },
  "staff_of_elements": {
    "label": "Sect Zap",
    "chance": 0.12,
    "icdMs": 8000,
    "floorPct": 0.08,
    "summary": "Random element: 75% of max mana, then chains, breaks armor, spikes, or drenches"
  },
  "yongsang": {
    "label": "Phoenix Flames",
    "chance": 0.1,
    "icdMs": 8000,
    "floorPct": 0.05,
    "summary": "Fire wreathes you: every adjacent enemy burns for 45% of max mana"
  },
  "sun_moon_sword": {
    "label": "Sun and Moon",
    "chance": 0.1,
    "icdMs": 9000,
    "floorPct": 0.1,
    "summary": "Alternates: the sun scorches for 130% of max mana; the moon restores 10% of your vita and mana. On a poet's recruit, the vita mends the most wounded of the group"
  },
  "spectral_leaf": {
    "label": "Retribution",
    "chance": 0.1,
    "icdMs": 8000,
    "floorPct": 0.035,
    "summary": "A natural proc gives each recruit up to three 25%-max-mana swing charges for 8s. A player wielder also strikes for 60% max mana plus 12% adjacent splash and banks two more such hits. Rank-six Poet Retribution fires one 150%-max-mana hit per eligible target, with a 10.5% non-boss vita floor."
  },
  "nimble_blade": {
    "label": "Ignite",
    "chance": 0.14,
    "icdMs": 6000,
    "floorPct": 0.03,
    "summary": "A swift Ignite: 35% of your max mana seared into the struck foe"
  },
  "chung_ryong_scale": {
    "label": "Dragon's Breath",
    "chance": 0.12,
    "icdMs": 9000,
    "floorPct": 0.02,
    "summary": "The Azure Dragon breathes: 20% of max mana, 3 times over, to the foe and the four tiles around it, and rends all of their armor by +6 for 18s"
  },
  "cursed_staff": {
    "label": "Curse",
    "chance": 0.12,
    "icdMs": 9000,
    "floorPct": 0.05,
    "summary": "A Curse: 30% of your max mana to the foe, plus +6 to its armor for 18s so your spells bite deeper"
  },
  "corrupted_staff": {
    "label": "Corrupt",
    "chance": 0.12,
    "icdMs": 9000,
    "floorPct": 0.05,
    "summary": "A Corrupt: 45% of your max mana to the foe, plus +8 to its armor for 18s so your spells bite deeper"
  },
  "midnight_sword": {
    "label": "Nocturne",
    "chance": 0.05,
    "icdMs": 20000,
    "summary": "Every swing lulls the struck foe asleep, and while the sword is held every sleeper in the room wakes to a x1.6 hit instead of x1.3, whatever put it to sleep (bosses resist); on rare nights the whole room drifts off for 8s"
  },
  "zangzes_club": {
    "label": "Assault",
    "chance": 0.11,
    "icdMs": 9000,
    "floorPct": 0.04,
    "summary": "A brute Assault: 50% of max mana or 20% of max vita, whichever is greater, to the foe and the four tiles around it, then an Aftershock at half strength; momentum while swinging winds it up to +48%"
  },
  "zinte_club": {
    "label": "Lightning Storm",
    "chance": 1,
    "icdMs": 12000,
    "floorPct": 0.04,
    "summary": "Every landed swing banks a static charge; at 8 the storm erupts: 96% of max mana to the foe, then arcing mob to mob, fading each hop"
  },
  "cimmerian_steel": {
    "label": "Son-Kal",
    "chance": 0.12,
    "icdMs": 6000,
    "floorPct": 0.03,
    "summary": "A Son-Kal: 1250 plus 20% of your max vita in one strike"
  },
  "light_sword": {
    "label": "Drain",
    "chance": 0.15,
    "icdMs": 8000,
    "summary": "Drains the room like a rank-1 Drain Room: 2% of every enemy's max vita (bosses less), all of it mends you, and a foe left under 10% is drunk dry (each feeding you at most 10% of your max vita)"
  },
  "molten_blade": {
    "label": "Blood Tornado",
    "chance": 0.1,
    "icdMs": 12000,
    "floorPct": 0.03,
    "summary": "A Blood Tornado: every enemy in the room is struck for 15.5% of your max vita and dragged up to 3 tiles toward you (bosses hold their ground)"
  },
  "midnight_cutlass": {
    "label": "Blood Tragedy",
    "chance": 0.1,
    "icdMs": 12000,
    "floorPct": 0.02,
    "summary": "A Blood Tragedy: every enemy in the room bleeds 5.5% of your max vita every 2 seconds for 8 seconds"
  },
  "baronial_kagum_xu": {
    "label": "Lethal Strike",
    "chance": 0.1,
    "icdMs": 8000,
    "floorPct": 0.04,
    "summary": "A Lethal Strike from 40% of your pools: 20% of your max vita plus 50% of your max mana; one sting in 4 is a Massacre on the whole room"
  },
  "serpent_fan": {
    "label": "Rend",
    "chance": 0.1,
    "icdMs": 8000,
    "floorPct": 0.04,
    "summary": "A Rend: 35% of your max vita plus 35% of your max mana, torn into one blow"
  },
  "swift_sword": {
    "label": "Sacred Verse",
    "chance": 0.1,
    "icdMs": 20000,
    "summary": "Sings the Muse's Sacred Verse: for 6 seconds you and your allies take 50% less damage"
  },
  "winter_scepter": {
    "label": "Winter's Spite",
    "chance": 0.1,
    "icdMs": 12000,
    "floorPct": 0.02,
    "summary": "Winter's Spite: every enemy in the room is struck for 8% of your max vita plus 20% of your max mana, and its armor is broken by +8 for 30s"
  },
  "might_spear": {
    "label": "Push",
    "chance": 0.05,
    "icdMs": 20000,
    "floorPct": 0.05,
    "summary": "A Push: a slam for 75% of your max vita on everything within 4 tiles, and the nearest foe is shoved back"
  },
  "dark_scimitar": {
    "label": "Berserk",
    "chance": 0.1,
    "icdMs": 12000,
    "floorPct": 0.08,
    "summary": "A Berserk: 150% of your max vita, the overkill cascades through the room; costs 20% of your current vita, never below 30%; a kill pays the cost back"
  },
  "kajangs_blade": {
    "label": "Bladestorm",
    "chance": 0.03,
    "icdMs": 10000,
    "summary": "A Bladestorm under the target: 75% of ITS current vita (5% on a boss), and that loss is hurled at the pack in front of it"
  },
  "gim_yi_spirit_blade": {
    "label": "Gim Yi's Wrath",
    "chance": 0.15,
    "icdMs": 25000,
    "summary": "Summons 12 Gim Yi to swarm your foes for 5s, each striking for 10% of a monster's health (not bosses)"
  },
  "baekhos_fang": {
    "label": "Rampage",
    "chance": 1,
    "icdMs": 20000,
    "summary": "Every 20s your next strike (swing, spell or zap) opens a Rampage for 5s, held 2.1s past each death in the room (at most 11s). Every death heals you 1% of your max vita, and the corpse slams the monsters around it for 25% of your vita (or twice your mana)"
  },
  "crystal_staff": {
    "label": "Ju Jak Curse",
    "chance": 0.1,
    "icdMs": 20000,
    "summary": "10% on a hit or cast: the Vermilion Bird curses every enemy within 10 tiles (+15 armor for 6s, so every blow on them lands harder); rests 20s"
  },
  "tiger_skull_helm": {
    "label": "Tiger's Spite",
    "chance": 0.1,
    "icdMs": 20000,
    "summary": "When struck: banks the punishment (all of a curse's extra damage, 20% of the rest), then roars it back onto every enemy within 3 tiles"
  },
  "musical_charm": {
    "label": "Lullaby",
    "chance": 0.1,
    "icdMs": 20000,
    "summary": "When struck: sings the room to sleep; enemies within 8 tiles sleep for 8s (bosses resist) and the waking hit lands x1.3"
  },
  "bear_helm": {
    "label": "Bear's Hide",
    "chance": 0.1,
    "icdMs": 15000,
    "summary": "When struck: the bear's hide closes over the wound, mends 12% of your max vita and for 8 seconds you take 29% less damage"
  },
  "chung_ryong_casque": {
    "label": "Endear",
    "chance": 0.1,
    "icdMs": 30000,
    "summary": "When you or an ally is struck (10%): the Azure Dragon's gaze charms the attacker for 18s; it fights the room for you at triple speed and stops attacking you; a boss is never charmed, so the nearest monster turns instead; rests 30s"
  },
  "turtle_shield": {
    "label": "Turtle's Guard",
    "chance": 0.1,
    "icdMs": 15000,
    "summary": "When struck: withdraws into the shell, a 3s Harden Body (full damage immunity)"
  },
  "honor_shield": {
    "label": "Atone",
    "chance": 0.04,
    "icdMs": 20000,
    "summary": "When struck: a rare chance to atone; strips Venom, Blind and the boss curse, and refills your mana (paid in vita, never below 20%)"
  },
  "cyclone_robes": {
    "label": "Cold Snap",
    "chance": 1,
    "icdMs": 60000,
    "summary": "When a blow drops you under 50% vita: a nova of 60% of your vita (or twice your mana) on every enemy within 3 tiles, survivors chilled; rests 60s"
  },
  "ice_robes": {
    "label": "Hyun Moo Spite",
    "chance": 0.1,
    "icdMs": 20000,
    "summary": "When you or an ally is struck (10%): the black tortoise turns its shell outward for 6s; every monster that hits you or an ally takes 8% of your vita (or twice your mana) back, less its armor; rests 20s"
  },
  "white_sword": {
    "label": "Baekho's Grace",
    "summary": "While held: every self-inflicted cost is halved: the vita burned by Slash, Whirlwind and Berserk, the life Rage takes when it ends, and the armor Rage sheds while it burns. Mana costs are unchanged."
  },
  "life_lance": {
    "label": "Radiance",
    "summary": "While held: every heal you cast (Soothe, Heal, Sea Breeze) strikes the four tiles around whoever it lands on, you or a group member, for 2x the vita it restored. A heal on a full bar strikes nothing. No proc, no mana: this is the whole lance."
  },
  "ghalebs_sword": {
    "label": "Cleaving Arc",
    "summary": "While held: every swing cleaves: up to 4 more monsters in front of you are struck for 30% of your swing damage. A caster's zap is its swing: the arc lands on the monsters beside the one it struck, for 30% of the zap."
  },
  "war_axe": {
    "label": "Sweeping Blow",
    "summary": "While held: every swing sweeps: one more monster in front of you is struck for 15% of your swing damage. A caster's zap sweeps a monster beside the one it struck."
  }
};

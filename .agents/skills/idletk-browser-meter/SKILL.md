---
name: idletk-browser-meter
description: Maintain and use the IdleTK Chrome Browser Meter in rdchris/idletk. Use for combat capture, hunt reports and history, damage or buff attribution, build simulations, weapon and skill tiers, party recommendations, and changes to the live meter or offline archive.
---

# IdleTK Browser Meter

Start in `IdleTK-Browser-Meter/`. Read `manifest.json` for the extension entry points, `README.txt` for capture and archive behavior, and the relevant module and tests for current rules. Distinguish an observed hunt, a matched comparison, and a model projection in every answer. For questions about a specific recruit or hunt, read the actual saved sample or supplied export. Catalog membership alone establishes neither stats nor performance.

## Capture a hunt

Load this directory unpacked in Chrome. On the existing play.idletk.com tab open the extension and select **Connect to IdleTK**. Verify **Live**. Check the origin and supported client build before changing capture paths. Keep observation passive and bound per-event work. Start with `launch.js`, `meter.js`, `hunt-capture.js` and `journal.js`.

Keep room transitions and Sentry renewals under the same cave visit. Record the room, time and loadout segment. Display the cave name through `cave-labels.js` (for example, Dragon 6). Cave exit finishes the visit. Distinguish a manual new hunt, disconnect checkpoint, and reconnect from a room change. Measure from connection, include connected idle time and preserve zero-damage members. Avoid full archive reads or tier recomputation on room transitions.

Use `database.js`, `hunt-history.js` and `backup.js` for persistence. Replace prior checkpoints for the same record and merge restored records by ID. Count time and kill XP once across the roster. Keep named snapshots distinct from automatic archive records. For upgrades retain the unpacked path and Chrome profile. Use archive backup/export for actual hunt data. The source repository alone cannot reproduce a player's local archive.

## Reconcile the damage ledger

Trace the credited hit through `model.js`, `support.js` and the live and archived damage views. Report **Total, Personal, Support** in that order for both damage and DPS. Divide all three by the same captured duration. Transfer the incremental tracked bonus from the hit to its provider. Sum the resulting personal and support amounts to reconcile party damage to the original hits. For a 1,300 wake hit on a 1,000 baseline, credit 1,000 personal and 300 support when the sleeper is known and sleep is the only modifier.

Use the implemented order for overlapping armor breaks, sleep, Enlighten and charge credit. Check ownership, expiry, target and hit path. Preserve shared venom, unresolved amounts and missing historical splits. Keep incoming damage and self-cost separate. Inspect buff contribution by cast for Scourge and Retribution. A Retribution-triggered direct proc stays with its wielder, and the cast-impact view describes that same event. Keep natural and forced activations distinct. In projections apply room-wide targeting once, including for weapons such as Destiny's Spear that already hit the room. Check equipped weapons of every rarity and distinguish a successful activation, a hit, and a killing blow.

## Compare builds and recommend changes

- Use `performance.js`, `records.js` and `research.js` for time-weighted rates and matched comparisons. Pool damage and time before dividing. Require at least 60 seconds for DPS records. Inspect the same wearer, room, party size, supporting roster and kit when testing a weapon. Use stable Sonia maximum mana and at least 95% coverage when required. Label DPS per million mana as observed efficiency. Show missing XP or mana as unknown.
- Use `build-explorer.js`, `held-model.js`, `tier-model.js` and `weapon-data.js` for theory. State the role (main Poet, recruit or bag), kit, proc opportunities, targets, cooldowns, mana and other assumptions that drive the estimate. Separate direct damage, support and uncertain utility.
- Keep **Theory** and **Tested** boards separate. Combine San editions under one weapon family. Rank tested weapons by attributable direct plus credited support damage. Prefer matched same-wearer swaps. For recruit peer evidence require three distinct eligible group or raid captures and at least a minute of shared time per comparison. Use older checkpoints when a later hunt establishes completion. Label pre-support damage as partial evidence. Leave unsupported grades unconfirmed. Main-hand Poet and bag comparisons require appropriate swaps. Inspect `tiers.js`, `tier-cycle.js` and legacy-tier tests for exact eligibility.
- Exclude the entire hunt from analytical decisions when any segment was in Tiger Palace. Retain it for historical inspection. Review tiers after each eligible completed timed hunt. Publish the role-specific mechanics prediction until measured evidence qualifies. Report promotions, demotions and same-grade confirmations for that hunt. A room change or checkpoint cannot trigger a review. For a post-hunt report, explain what the measured contribution supports, what moved, why, and which controlled swap to try next.
- Use `party-plans.js` for four-person and raid lineups. Count Sonia in the four and the nine. Keep eight fixed in a nine-person raid and reserve one recruit for testing. Distinguish the clan format of Sonia plus nine recruits. Require known equipment and distinct recruit weapon families. The main Poet may share a recruit's family. Keep candidates provisional until three qualifying hunts. For replacement, match room, maximum mana, LFG rank and test-slot conditions. Require a median gain of at least 5% and wins in two thirds of at least three independent pairs. Inspect the fixed members' total contribution and report an accepted change after the hunt.

## Change and verify the extension

Keep live and archived totals consistent. Use expandable party, weapon, skill and cast views. Place readable share charts above sortable tables, with labeled slices and selection linked to character details. Sort the eligible data before limiting rows. Preserve integer scaling for portraits and complete weapon sprites. Check both the meter and offline archive when they share a component.

Run `node --test tests/*.test.cjs` from the repository root. Choose additional checks for the changed behavior, such as replaying a legacy snapshot, reconciling a buffed hit, crossing a room boundary, or comparing the ninth test slot across raids. For extension releases, verify the unpacked manifest, script load order and packaged extension contents. Follow the repository's AGENTS.md to commit only the completed change, push it and verify the remote branch.

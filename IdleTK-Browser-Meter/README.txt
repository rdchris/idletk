Poet companion • Chrome
=======================

1. Extract the ZIP. In Chrome, open chrome://extensions and enable Developer mode if needed.
2. Choose Load unpacked and select the extracted IdleTK-Browser-Meter folder (the folder containing manifest.json).
3. In your existing play.idletk.com game tab, open the Extensions menu and click Poet companion.
4. In the separate meter window, click Connect to IdleTK. Chrome requires debugger permission when loading the extension.
   The game tab can stay open throughout. By default, Chrome displays its debugging banner while attached.
5. Live Dashboard always returns to the meter. Open Hunts for recent hunts, comparisons, rankings and the hunt archive. Open Theory for weapon and skill tiers. The Live hunt clock measures observed time in the current cave across room changes. Connecting partway through a hunt starts timing from connection.

Live Dashboard panels start visible. Use the minus button on a panel to minimize it. Click its name in the row at the top to restore it. Your layout is saved in this Chrome profile. In Timers, Hunting’s XP countdown stays on the left. To its right, the job closest to finishing comes first, followed by jobs ready to collect and the remaining work in order of time left.

Same setup in this cave averages the five latest completed hunts with the same party members, each member’s weapon, the Poet’s main hand, and active bagged relics in that cave tier. Compare parties uses the same setups for side-by-side comparisons and rankings. Both use all matching hunts when fewer than five are available. The badge counts all verified matching hunts. It is red below five, yellow at five, green above five when all five sampled hunts finished within 24 hours, and yellow when any of those five is older.
6. Select a combatant to see their outgoing damage for the current hunt. Click Disconnect or close the meter to stop.
   Disconnect to checkpoint your measurements before closing.

In Live Hunt, expand Buff and debuff uptime above the roster to see effects on the party and on living enemies.
Percentages use sampled time in the current hunt across room and loadout changes. Overlapping effects count once
in each group total. Active marks effects still present at the latest reading.

Reloading the extension at chrome://extensions refreshes open meter and archive windows in place.
Each returns to its selected section. Live capture stops on reload. To keep the latest measurements,
disconnect before reloading, then use Connect to IdleTK to start the next capture.

The Chrome extension button and the Windows taskbar button for the meter and archive use the Charm weapon.
After the first icon update, close and reopen the popup from the extension button so Chrome refreshes its Windows icon.
For hands-free Windows updates, run Install-IdleTK-Updates.cmd from the development checkout once. It updates the folder already loaded in Chrome every five minutes using a committed local build or a newer GitHub release. A local build can run on a managed detached revision while your main branch is preserved. After setup, Chrome activates version changes on its five-minute check once all ledger windows are closed and the game is detached.

The live meter and the hunt cards in Recent hunts and Hunt archive show XP/hour with and without charms.
Both divide kill XP by the same captured time. The second rate subtracts only the recorded charm bonus.
A dash means the rate is unavailable. A recorded zero bonus gives the same rate in both readings.

XP progress records kill XP per hour and time-weighted max mana at level 99. Use the daily totals
to see how your pace changes, and the cave comparison to see the same measures by cave tier.
The charts show daily XP/hour, with dots on recorded dates and dashed lines across gaps.
Use the cave filter to focus the chart and table on one cave.
All recorded days opens with every saved level 99 day for the character. For a date with more
than one ascension, each has its own row and chart series. Choose an ascension to focus the view.
Earlier captures have an unknown ascension. XP and mana time for a historical segment that crossed
midnight are split proportionally across the affected days and marked Estimated.

Combat ledger 1.15.0
Select a party member to inspect their skills and the portion of credited damage supplied by their
weapon support. Open Compare recruits and expand Buff contribution by cast for individual spell casts.
The live meter uses compact numbers. Hover a total for its exact value. The Roster and Skills tabs show
pie charts for their damage shares. Above the roster, switch between Total, Personal and Support to compare
each member’s share. A slice shows the full standing model when it fits at native scale or larger. Smaller
slices show faces, with portraits beside the names in the legend for the narrowest slices. Click a portrait,
slice or character name to select the character and inspect their skills. Open Combat breakdown settings
to switch the roster table between damage per second and damage totals. Click a column heading to sort.
Archived hunt details also show both charts and the selected character’s portrait.
Click again to reverse direction. Hunt history, leaderboard, records and cast pages sort across
the eligible results before applying the display limit.

The Hunt leaderboard shows a group portrait of every recorded party member, their equipped weapons across the hunt,
and each member's Sentry DPS. Member DPS stays in raw units on mana rankings.
A measured zero appears as 0 DPS. Incomplete damage or equipment readings are labeled.
Rank by selects the score used for every place on the board. Display order lets you browse the same standings by date or cave. Select a hunt date to open the detailed report.
The latest completed hunt appears above the standings with its finish time and a link to its report. Its score and standing follow the selected ranking. Unranked hunts show the reason.
The all-time board and the Leaderboard section in each hunt report include XP charm bonuses by default.
Clear Include charm bonus XP to see charm-free scores. Other XP bonuses stay in both views.
Total XP/hour always shows the party's kill XP, including charm bonuses, divided by the full captured hunt time. It stays visible on DPS, Sentry time and mana-adjusted rankings.
Leaderboard scores use shorthand such as 27.5T.
Older hunts with unknown charm contributions qualify for the inclusive XP view and for DPS.
“All EXP charms in the bag” shows the total usable charm count and estimated hunting time. It counts the active charm’s remaining charge once, along with every usable spare.
The meter measures charge spent over the last three minutes, with the first estimate after ten seconds of observation and measured drain. Supply estimates of 24 hours or more use days and whole hours.
Mana foods in bag lists each mana consumable you currently carry. Stacks of the same food share a count and an estimated time remaining based on observed use. The estimate starts fresh for that food when you restock it. The last serving disappearing removes the food from the list.
Meal time includes the active portion and bag servings of your standing meal at your farming rank. With no standing meal selected, it shows the time available from eating your bag meals manually. Use the gear next to the Consumables minimize button to set the two supply thresholds. By default, a supply is green (Good) at 24 hours or more, yellow (Medium) from 2 hours to under 24 hours, and red (Low) below 2 hours. The collapsed panel shows the lowest known level and alerts you when any supply is low. Estimates still being measured have no level.
Both leaderboards show character models alongside each score. Under Leaderboard, expand Top 10 characters to see average Sentry DPS from each character’s ten most recent completed Dragon 6 or Hill Ogres 6 hunts.

Open Room performance in a final report or archived hunt for time-weighted room DPS, kill XP
and XP/hour, including repeat visits. Each segment contributes time and XP once across the party.
Sentry time counts time on the cave’s designated Sentry map, including idle time and short visits, divided by all captured hunt time. In Dragon 6, only Scales 6 counts. Archived damage and DPS use confirmed Sentry Room visits.
Comparisons show differences in percentage points (pp). Prior averages pool Sentry and capture time across eligible
hunts with room timing. A dash means the room timing was unavailable. Older captures with timed room segments
can be calculated when opened.
When you connect or a loadout changes, the ledger checks each equipped weapon, including rares.
Select a character to see the item, its rarity and the number of observed activations this hunt.
Curse and Corrupt are recorded when the staff effect actually fires, even with an empty recruit
proc slot. A killing hit still counts. A zero means the ledger saw no activations during capture.
Rare curse blades count successful applications. The War Axe lists credited sweep hits.
The highest-rate callout requires two rooms with known XP and at least a minute captured in each.

Collection starts when the meter says Live. The debugger uses non-pausing conditional breakpoints that emit
short debug messages for credited hits. The meter never patches game functions, changes game data, simulates
input, or sends events to an external service. Tracepoints carry some overhead in busy fights.
Chrome's debugger permission is powerful. This extension checks the selected game origin and exact bundle
version. You can remove it in chrome://extensions after use.

Outgoing shares use the client’s credited damage, including overkill if the game credits it. Recruit skill
labels come from the executing combat code. The client can combine venom sources and some weapon effects.
New captures identify Ultimate Tornado, primary recruit swings, active swing bonuses and delayed Zibong soul wisps. Venom ticks retain their provider when one observed application owns the mark. Overlapping providers stay shared. The archive preserves supported item slots through delayed damage and shows shared timer intervals once. The meter preserves those shared or unresolved categories. Incoming tracks the main player's damage taken.
Live damage shares use the party or selected combatant’s outgoing total. Only aggregate statistics are retained during capture. If DevTools or another debugger takes over, reconnect in the meter.
The meter supports IdleTK client 9f6aeea5afea and the earlier checked builds 90eec88e5d79,
c316a79ef396, 00dd2ff6f25e, and 722672a1fed8. It checks the loaded client's trace locations when it connects.
In 00dd2ff6f25e the client credits Wind Master hits to the Poet and groups a recruit’s leashed troop
with its owner. The meter follows those credits and counts each forwarded hit once.

Party and hunt research (1.1.0)
The live meter opens on Roster. Select a character or a share-chart slice to open their Skills tab.
Use Details for to switch characters or select Entire party. Sources separates weapon and named-skill
damage. Timeline shows DPS over time. Stats shows attribution and cast efficiency for outgoing damage.
Party hit statistics count each original hit once. Open Hunts > Hunt archive for earlier hunts.
In Timeline, hover or tap a column to inspect the recorded skills and effects. Keyboard users can focus the chart and use the
arrow keys. DPS uses connected time with idle
time included; disconnecting pauses the clock. Outgoing, incoming and self-cost totals remain separate.
Personal damage includes your attacks, skills and direct weapon procs after tracked support is credited.
Support damage is the extra damage credited to your tracked buffs, debuffs and support effects. Total damage adds both.
All three DPS columns divide by the same captured time. A dash means the capture lacks enough detail to calculate the split.
The simulator’s cast detail shows recorded cast impact. Retribution can trigger a recruit’s weapon, whose direct hits stay in the wielder’s Personal damage.
The meter keeps per-target totals throughout the capture.
Hunt archive cards show the active targeting priorities in order, ending with the Nearest fallback.
A slash separates configurations observed within the same hunt. Player-confirmed historical settings
are labeled in the archive and included in backups.

On connection the meter reads the loaded front-facing standing frames from character atlases and assembles portraits on a
detached canvas at native resolution. Roster rows use compact standing portraits, and the chart shows faces from the same models.
Show party portraits in Combat breakdown settings controls the party images on the dashboard. An illustrated class icon stands
in when sprite art is unavailable. The recorded kit and weapon proc reflect the latest observed loadout.
For clean comparisons, start a new hunt after changing gear. Shared venom uses its own row.

Hover a skill name, skill-chart slice, or weapon label to inspect its formula. Names also support keyboard
focus. Older snapshots without standing portraits use class icons. Client-tagged events that combine
multiple effects show their attribution limits. Weapon trigger chances describe ordinary activation.

Long hunts retain only aggregate damage, counts, maximum hits and compact timelines. Timelines merge
older resolution into wider intervals and hold at most 720 buckets per series. After 96 combatants or
4,096 distinct detail rows, additional combinations share overflow totals.

Character archive (1.3.0)
Open Hunt archive from the Hunts tab or click the extension from a tab outside the game.
The archive works locally with the game closed. Its directory starts with the 92 default names in this
client build. The meter also discovers custom names, your clan, and observed party members. A name in
the directory does not imply any particular loadout or measured DPS.

For a weapon trial, start a new hunt, collect a sample, disconnect, then repeat with the second weapon.
Select the same character on both sides and choose different weapons. The comparison uses the common
rooms and party sizes. The optional supporting-recruits filter also matches the remaining recruit names.
Choose a kit to hold skills constant. The shorter capture in each common condition supplies its weight.
The displayed hunt count counts distinct sessions in the selection, and time includes idle time. Room,
roster and weapon transitions are detected at observed damage events, so start a fresh hunt at a swap
for precise boundaries. Pick a row under Recorded samples to inspect its advanced measurements.
The offline form adds character details. Damage comes from the meter’s Sentry Room captures.

The archive checkpoints approximately every 15 seconds, on disconnect, and at observed loadout or
context changes. The same checkpoint replaces its previous totals. Close after disconnect and after
the archive status updates to keep the final interval. Chrome extension data is specific to the profile and extension ID.
Keep the same unpacked directory when upgrading. The archive grows on disk with recorded hunts. The
live meter keeps bounded aggregates without retaining recent hits.

Casts are successful scheduled recruit skill uses. Ambush counts damaging strikes. Targets per cast
counts resolved direct damaging targets, including Desperate Attack spill. Shared ticks, buffs, healing
and indirect effects do not have target counts. Buff uptime estimates active time from observed client
expirations and the capture clock. Damage while active is credited damage during that window, including
the underlying damage that would have occurred without the buff. Natural and Retribution counts are
separate. Proc damage covers synchronous hits that the client stack can attribute to the activation.
Use Archive backup to export and restore a portable local file, including profiles, aggregate measurements
and portraits. Restore accepts Sentry-only archive backups and merges records by their original IDs.
The archive preserves existing captures and profiles when upgrading. Older captures with unverified
combat scope retain their hunt timing and XP. Only confirmed Sentry Room segments supply DPS.

Restore checks the entire backup before importing records and rebuilds tier-review milestones from
eligible completed hunts. Restoring an older checkpoint preserves the longest captured interval.

Automatic hunt history (1.4.0)
While connected, the meter follows one cave visit across room changes and Sentry timer renewals. Leaving the cave closes the hunt and clears live totals. Room history lists each visit in order.
Reconnecting also starts a new record. Weapon, kit and party changes within a room
produce separate loadout samples under the same hunt. Hunt history keeps the roster, room timing and
kill XP for every cave. It records credited damage, incoming damage and self costs in confirmed
Sentry Rooms, including idle time in the Sentry DPS denominator.
Open Character archive → All hunts, select a run, then a character to inspect its skills and procs.
The archive checkpoints every 15 seconds and requests a final write when closing normally.

Sonia’s current and maximum mana are read from the player during outgoing combat events and sampled
approximately every two seconds while connected. The current-mana average uses elapsed time between
observations. The default comparison requires identical observed maximum mana and at least 95%
mana coverage in each loadout sample. Average current mana is also displayed. Older hunts remain in
history and can be compared by turning off the mana filter. Local backups include the new fields.

Hunt reviews and all-time records (1.5.0)
New hunts rebuild the live party list from the current game roster. Old runs stay in the archive.
All connected hunts save automatically. Completed, timed hunts count toward the next weapon and
skill tier review. Open View hunt report for the detailed analysis. The full
performance report requires 15 minutes. Historical baselines only use preceding, non-overlapping
captures at the same stable maximum mana with at least 95% mana coverage. Loadout baselines also
match character, weapon and skill kit. Party baselines match room, party size and LFG rank.

Open DPS records to see each recruit’s all-time best. Damage credit defaults to Total (all support).
Choose Personal + debuffs to count personal damage and the extra damage the character enabled on
traced hits through armor breaks, curses, sleep or other tracked enemy debuffs. Personal only
uses the character’s personal damage. Both options use the archived split and apply to raw and
mana-normalized rankings. A setup with a missing split can still qualify for Total.
The Debuff DPS column shows the contribution over the same sampled seconds. Select a recruit for a dated
history of every recorded hunt they joined, or select Main Poet for the player’s hunts. Each hunt
shows its best qualifying setup. Hunts without a qualifying reading still appear in the history.
Filter by room, weapon or minimum seconds, or rank by DPS per million mana using stable maximum
mana or time-weighted average current mana. The normalized score is
1,000,000 × DPS / mana. It describes observed efficiency and does not model how damage scales.
Segments in one hunt under the same conditions are pooled before choosing records. Minimum seconds
can exclude brief bursts. Raw DPS includes unknown-mana runs. All records derive from the persistent
local hunt database and are recoverable from an archive backup.

Weapon and skill tiers (1.6.0)
Choose Tier lists in the live meter or Weapon and skill tiers in the offline Character archive.
Open December 2 Poet weapon recommendations for current loadouts, or Sonia’s November 30 main-hand study for historical Dim 6 projections at 11.42M, 20M and 50M max mana.
Recommended opens automatically with a role-specific prediction for each weapon with a known model. A qualifying measured grade supersedes the prediction. Tested and Theory are also available.
The board derives its ratings from saved local hunts when opened and refreshes an open board after
a hunt review saves. The seed catalog includes the client weapon items, four classes' spell IDs and
recruit kit skills. Newly recorded item variants and credited skill names are added automatically.
Weapon editions share a family entry. Tested main-hand swaps compare full party Sentry DPS with the same wearer, progression, other equipment, bag and build. This includes changes to Sonia’s ordinary damage from the held stats. Bag and recruit grades use direct weapon damage plus credited support. A bag swap holds the other relics fixed and compares one active copy of each candidate. Duplicate copies retain their loadout identity and contribute combined family damage and proc counts. Matched swaps on the same wearer take priority. Recruit weapons can also earn an
observed grade after three distinct group or raid captures with a minute of shared time against
another weapon. The comparison uses only segments in which both recruits fought together. Each
capture contributes one score relative to its strongest eligible peer, and the median determines
the grade. Each row shows the basis for its grade. Predicted held swaps show estimated party DPS gained or lost against Sonia’s reference staff and charm. Expand a row for the assumptions, damage, recorded time and comparison counts. Search looks across the full catalog, including ungraded entries. Under Filters and sorting, choose Seen in my hunts to narrow the list to recorded loadouts, or Full catalog to browse every item. Matched swaps keep the recorded cave tier fixed when a physical Sentry map is shared.

The held, bag, and four-person recruit views show Scales 6 reference DPS. Held and bag
tiers name the damage added by Vanish, Enlightened and recruit Leaf charges. The held swap grade includes this damage alongside direct hits, debuffs and equipped stats. In Poet swap assumptions, reduce Buff value realized when charges expire, casts miss a window or another source already supplies the buff. A matched whole-party reading already includes the hits that benefited.
Held and bag breakdowns use Sonia’s overcharges. The recruit breakdown uses Poet Retribution. Held details
also show the DPS from Sonia’s mana-scaled spells, other pool-scaled damage and the net swap against Sa san Dark staff+++. The held contribution compares against an empty main hand with the charm equipped. Weapon hits already use the resulting equipped pools.
Expand a weapon to compare the three roles and see its assumptions and evidence. Held and bag predictions use Sonia’s 23.04M max mana pre-patch Scales 6 capture from December 2. The recruit reference uses the 14.6M max mana November 30 setup. Restless Relic can activate two bag procs independently, including two copies of the same weapon. The estimates price one copy and keep its support assumptions visible. Cursed and Corrupted Staff give a recruit the rare gear bonus. Their weapon procs are available to the player. Full catalog includes weapons without a bag proc.

The archive automatically includes older checkpoints once a later hunt proves capture moved on.
Records from before support tracking show their named direct damage as partial evidence.
Conflicting weapon identities, snapshots with unknown group composition and character-only DPS
cannot establish a weapon grade. Main Poet and bag grades require comparable equipped swaps.

Weapon support (1.8.1)
Select a character on the Roster tab and look for “Weapon support” in the skill breakdown. Each row names the item that supplied the bonus. The original attack still counts as one hit across the party. Live and archived character totals use the same damage split.
The meter tracks the target and caster of armor breaks from the rend weapons, Crystal Staff, Bluestone’s Cutlass and the curse-blade family. It also tracks wake damage from Midnight Sword and Musical Charm, Spectral Leaf charges spent by recruits, and Enlighten on verified mana-scaled weapon procs. The estimate honors target defenses, floors and expiration on the traced hit paths. Overlapping AC points in a channel belong to the earliest still-active source covering those points. When different effects multiply, armor channels are applied first, followed by sleep and Enlighten. A charge provider gets the remaining charge damage.
Supported receiving attacks include primary physical swings, mana-based recruit swings, recruit kit strikes, charge hits and verified spell and weapon damage helpers. Untraced hits retain their original credit. Effects already active when recording began have unknown ownership.
Open Tier lists, choose Weapon and select Tested to see recorded weapon DPS split into direct hits and credited support. Winter scepter’s armor-break DPS includes extra damage dealt by allies. The predicted held grade also includes the armor-break estimate for the selected party. Expand a matched swap to see whole-party DPS.

Hunt XP and archive navigation (1.8.0)
Kill XP is the amount the client credits to the player's hunt meter after calculating live kill bonuses.
Capture starts on connection. Each segment stores one running total, and the archive counts it once
regardless of roster size or checkpoints. XP per hour uses connected capture time. Historical hunts
without this measurement show a dash. XP fields travel with the existing NDJSON archive backup.

Completing a hunt on the Live meter opens Compare hunts in Recent hunts. It shows standing character
sprites for that hunt, up to nine earlier completed hunts and the all-time top three.
The Caves selector filters the comparison, rankings and five recent hunt reports together. Same cave
uses the selected hunt’s cave tier. Choose All caves to include other caves. The meter remembers your choice.
Each sprite shows the member's Sentry DPS. Green means higher than the recruit at the same DPS rank in the current
hunt and red means lower. Sonia is compared with Sonia. Equal or unmatched readings use the default color.
The latest hunt comes first. The Difference row subtracts the highest-ranked other hunt in the selected scope
from the latest hunt. The all-time top three follow in rank order, then the cave best if it is outside that group,
and then the remaining recent hunts from newest to oldest.
The latest hunt is highlighted in green and all-time ranks in gold. Each hunt appears once and keeps all its labels.
Recent hunts ranks by Kill XP/hour by default. You can also select Sentry DPS, Total DPS or Total kill XP. Choose overall or per million Sonia max mana.
XP includes charm bonuses by default. Older hunts use their saved XP total when the charm breakdown is unavailable.
Clear Include charm bonus XP to compare hunts with a known charm-free total. The five recent hunt reports have full details.
Hunt Archive lists the five highest kill XP/hour rates across completed hunts above the cave library.
Rates include charm bonuses and use the full captured time. Tiger Palace hunts are excluded.
Select a ranked hunt to open its report, or select a cave to see
its hunts and sort by total Sentry DPS, DPS per million of Sonia’s max mana, or date. Rank is based
on total Sentry DPS and updates when the meter finishes saving a hunt. Captures with unknown or
mixed caves and Tiger Palace runs remain in the archive without a cave rank. Each hunt shows the
party standing together and compares its full-hunt XP/hour with up to five previous runs. Archive rates include
charm bonuses. Cave rankings also include them by default. The meter caches cave art locally on the next visit to each cave.

The navigation below the meter title switches views inside the meter window. Clicking the extension on a non-game tab opens Hunt history.

Build explorer (1.9.0)
Open Build explorer from the meter or the offline archive. Select a class, recruit, room and
weapon to see all eight three-slot recruit kits. Captured damage and duration are pooled for
each kit. DPS per million uses only samples with reliable, stable Sonia max-mana readings.
Open Compare recruits to pick two portraits and their weapons. Compare personal, support, and total Sentry DPS. The head-to-head counts each completed hunt once after both recruits share at least one minute of measured Sentry segments.

Post-hunt report and tier reviews
Finishing a cave opens the final report in the meter. A disconnect shows a capture summary. Room transitions within the cave stay in the same hunt. Reopen the last report in the meter or select the hunt in Offline database → Hunt history. Character DPS uses the entire hunt duration. The suggested experiments look at low contribution, participation time, recorded support, and historical weapon alternatives. Party DPS and XP/hour help evaluate a swap.
Hunt Complete shows this party first, followed by up to four earlier completed hunts in the same cave and tier, newest first. Short hunts count. Each row shows the members’ portraits, recorded weapons and DPS alongside the hunt duration, kill XP, XP/hour and Sentry DPS. If a hunt lacks a captured portrait, the meter uses the latest archived portrait or a class icon. A positive XP/hr difference means the current party was faster.

The archive’s detailed comparison uses hunts with at least 15 minutes of captured time. It compares up to ten earlier qualifying parties. The comparison shows signed changes in kill XP/hour, Sentry DPS and kills/minute against the prior time-weighted averages. The XP/hour rank includes this hunt and earlier hunts with known XP. Expand Compare individual hunts to see this hunt minus each earlier result.
The leaderboard refreshes when a hunt is saved. A completed hunt outside Tiger Palace qualifies once it has 10 minutes of confirmed Sentry Room time across all visits. Rank by kill XP/hour (the default), Sentry DPS, Total DPS, total kill XP or Sentry Room time. The archive can also order hunts within a cave by Sentry duration or percentage. Duration includes idle time on the Sentry map, counting each party visit once. Hunts with unknown room timing show a dash. Sentry DPS uses only damage and time in confirmed Sentry Rooms. Total DPS divides all recorded party damage by the full captured hunt time, including idle time. Hunts missing whole-hunt damage can still rank for other recorded metrics. Equal scores share a place. The hunt report shows the top ten across all caves or in the selected cave and marks new all-cave XP/hour records.
The detailed comparison uses the most recent qualifying hunt. It names incoming and outgoing recruits, shows their combined DPS change, and tracks the previous hunt's two lowest-contributing recruits. The largest changes use credited damage over each full capture, including support. Differences in mana, combat uptime or room mix can also affect the result. Tiger Palace hunts are excluded.
Every ten completed, timed hunts outside Tiger Palace, the meter re-evaluates weapon recommendations
and skill tiers using all eligible evidence through the batch. The tenth hunt’s report shows grade
changes by role and their supporting comparisons. Testing that confirms a prediction at the same
grade is marked Confirmed. Existing archives keep their published cutoff on upgrade. Checkpoints
and room changes do not count toward the next review.

Tiger Palace (the Tiger’s Steps tower floors) is archived for inspection. An entire hunt containing a palace segment is excluded from the evidence used for tiers, records, comparisons, and post-hunt advice.

Private GitHub hunt sync
Open Utilities > Backups and sync > Private GitHub hunt sync. Connect each Chrome profile with a
fine-grained token for Sonia’s private archive, rdchris/idletk-sonia-hunts. The meter merges existing
Sonia hunts and sends new captures automatically. See the repository README for token permissions.

Dragon 6 target formations are recorded with eligible four-person hunts for offline analysis.

Use the gear next to a live widget’s minimize button to change its settings. Party damage, Combat breakdown,
and Same setup in this cave each save their own Include overkill setting.
The archive uses the Overkill switch in its toolbar. On counts full hits. Off caps damage at the enemy’s remaining HP.
Direct damage uses the available HP first. When multiple support effects share the rest, their shares keep the recorded proportions. Sentry and whole-hunt readings keep their original clocks.
The archive retains full damage and the HP-capped amounts together. Earlier positive totals without target HP have no exact capped value. Overkill coverage in Hunt archive includes historical and restored records. Backups and private sync keep the original evidence in either display mode.

# WWIII: Pacific Front — spec

Single-player 2D top-down war. You are the US (blue, west). The AI is China (red, east).
Open `index.html` in a browser. No build, no server, no dependencies. `node test.js` runs the checks.
Ideas (not code) for armour, fires, support powers and a watch-AI mode came from the owner's Broadside game.

## Win / lose
- Destroy the enemy Headquarters (HQ) = you take over the country = win. Lose yours = defeat.
- "Watch AI vs AI" on the start screen runs both sides by AI so you can just look.

## Map (9600 x 5400, nine times the area of the first version)
- West = US territory, east = China. A sea runs north-south in the middle (x 4200-5400).
- Three land **bridges** (y 1400, 2700, 4000, each +-100) are the only land crossings. Ships sail under them.
- Land units auto-route through the bridge on their way. Ships stay in the sea. Air and missiles go anywhere.
- The view starts zoomed out to the **whole battlefield**; M toggles whole map / your base; wheel zooms.
- Ground and sea units move 1.6x faster than their table speed because the map is large; speed goes to 8x.
- Terrain (same every game): **forests** slow vehicles (x0.6) and infantry (x0.85) and cut direct-fire damage taken (inf x0.65, vehicles x0.85);
  **hills** slow ground units and give +70 range to land weapons with range over 150. Bombs, missiles and railguns ignore forest cover.
- **Day and night**: 10-minute cycle starting at dawn. Night darkens the screen, spoils aim (up to -15% hit chance) and, with fog on, cuts sight by up to 40%.

## Bases and things on the battlefield
- HQ = builds land units. Airfield = air. Naval Yard = ships (on the sea shore). Missile Silo = missiles.
- If a factory is destroyed, its queue halts.
- Each base also has 6 SAM sites, 4 bunkers, 3 flak towers, 2 artillery posts (long range, splash) and 2 radar stations (sight 1400, useful with fog on).
- 15 oil derricks (+10 $/s) and 14 towns (+6 $/s): stand a land unit next to one for 4 s to capture it.

## Economy
- Start $2000. Base income $30/s + derrick and town income. Unit cap 200 per side (missiles exempt).

## Units (all rows in `data.js`, 69 types)
- Land 31: infantry (rifle, anti-tank, MANPADS, special forces, sniper, mortar, exo-trooper, MG team, combat engineer, field medic),
  vehicles (jeep, MRAP, recon, APC, IFV, light and heavy tank, flame tank, combat walker, robot, tank hunter), artillery
  (self-propelled, howitzer, MLRS, railgun), air defence (SAM, Patriot, flak tank, laser, anti-ballistic).
  Engineers mend vehicles and buildings, medics mend infantry (within about 160, automatic).
- Air 18: drone, UCAV, scout helicopter, attack helicopter, gunship, A-10, fighters (F-15C, F-18, F-22, F-35, F-47), strike fighter,
  SEAD (anti-radiation missiles on SAMs), kamikaze swarm, AWACS, three bombers (B-1B, B-2, B-52).
- Sea 13: patrol boat, missile boat, corvette, frigate, destroyer, stealth destroyer, cruiser, attack sub, missile sub, amphibious ship,
  carrier, railgun battleship, submarine.
- Missiles 7: cruise, cluster (huge area, light damage), ballistic, bunker buster (buildings), hypersonic, orbital strike, tactical nuke.
- Each weapon type has a damage multiplier per target class (inf, veh, air, ship, bld, msl) — see `MULT`.
- Many units have a second weapon with its own target (tank machine gun, destroyer SAMs, IFV missile, helicopter cannon).
- Direct-fire shots can miss (worse at long range); artillery scatters; lasers never miss.
- Small calibres do less to big armoured targets (`armor` in sim.js).
- Heavy hits can start fires; torpedoes slow a ship; anti-tank missiles slow a vehicle. Kills earn up to 3 veteran ranks (+20% damage each).
- SAM, flak, laser and ABM units shoot down incoming missiles. Missiles are launched by selecting one and right-clicking.

## Support powers (cost + cooldown; Z / X / C, then click the map)
- Air strike (bomber run, $600, 60 s), EMP pulse (stuns enemy units 8 s and kills missiles in flight, $400, 75 s),
  artillery barrage ($500, 50 s). The AI uses them too.

## Movement and feel
- You decide where units go. New units wait at the factory (guarding), unless you set a rally point (R, click the map; Shift+R clears it).
- Smart units: an attack-move (default right-click) stops to fight and chases enemies seen outside weapon range instead of walking past;
  armed enemies are shot before harmless buildings. Idle units chase what they see (within 700 of their post), then walk back.
  Shift+right-click = plain move (run past, no stopping).
- Drive one unit: select one unit, press F (or double-click it). WASD moves it, the mouse aims, holding left-click fires at the enemy
  nearest the cursor, F/Esc releases it. A driven unit still shoots at things in range by itself and obeys terrain (no driving into the sea).
- Buttons: ATTACK (whole army at the enemy HQ), fire all missiles at HQ, select army, whole map, fog toggle.
- Look: painted terrain, real silhouettes per unit, travelling bullets and shells, burning wrecks, dust, wakes,
  screen shake and flash on a nuke. Blue = you (US, west), red = China (east), shown in the top bar.

## Fog
- Off by default so you can see the whole battlefield. V turns it on: enemies then show only inside your units' sight.

## AI (China)
- Sends spare light units to capture free oil and towns (not under enemy guns). Buys a weighted mix as the clock advances (3x more of what counters your army: anti-air vs many aircraft, anti-tank vs many vehicles,
  anti-ship vs many ships), rallies land units, sends waves, launches missiles, uses support powers.
- Home defence: when your units come within 1900 of its HQ, all its idle land and air units attack-move onto them.
- Difficulty: Easy 0.8x, Normal 1x, Hard 1.4x income and tempo.

## Controls
- Left-drag select, right-click go-and-fight / attack (Shift = plain move; missiles: strike), A then click = attack-move, S stop,
  F drive one unit (WASD + mouse), R rally point,
  E select army, arrows pan, wheel zoom, 1-4 build tabs (Shift+click = buy 5), Space pause, +/- speed,
  M whole map, V fog, Z/X/C powers.

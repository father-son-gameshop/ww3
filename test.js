// Run: node test.js — checks the data table, key rules, and a full AI-vs-AI match.
const fs = require('fs'), assert = require('assert');
const src = ['data.js', 'sim.js'].map(f => fs.readFileSync(__dirname + '/' + f, 'utf8')).join('\n');
const { Sim, UNITS, MULT, W, H, SEA_X0, SEA_X1, armor, POWERS, terAt, FEATS, BRIDGES } = new Function(src + ';return {Sim,UNITS,MULT,W,H,SEA_X0,SEA_X1,armor,POWERS,terAt,FEATS,BRIDGES}')();
const run = (s, secs, dt = .1) => { for (let i = 0; i < secs / dt; i++) s.step(dt); };
const my = H / 2;

// 1. data table sanity
for (const u of Object.values(UNITS)) {
  assert(['land', 'air', 'sea', 'missile'].includes(u.dom), u.id + ' domain');
  assert(['hq', 'airfield', 'port', 'silo'].includes(u.fac), u.id + ' factory');
  assert(MULT[u.wp], u.id + ' weapon');
  if (u.w2) assert(MULT[u.w2.wp] && u.w2.dmg > 0 && u.w2.cd > 0 && u.w2.rng > 0, u.id + ' second weapon');
  assert(u.cost > 0 && u.hp > 0 && u.spd > 0 && u.t > 0, u.id + ' numbers');
}
console.log('units:', Object.keys(UNITS).length, ' map:', W + 'x' + H);

// 2. damage rules
assert(!MULT.aa.veh && !MULT.amraam.bld && !MULT.torp.veh, 'aa/air-to-air/torpedo restrictions');
assert(MULT.atgm.veh > MULT.small.veh, 'ATGM beats small arms on vehicles');
assert(armor(7, { cls: 'bld', hpMax: 4000 }) < .2, 'rifle bullets barely scratch an HQ');
assert.equal(armor(60, { cls: 'veh', hpMax: 550 }), 1, 'tank shell fully hurts a tank');
assert.equal(armor(7, { cls: 'inf', hpMax: 60 }), 1, 'infantry has no armour');

// 3. buying and building
let s = new Sim({ seed: 1 });
const m0 = s.money.us;
assert(s.buy('us', 'tank') && s.money.us === m0 - UNITS.tank.cost, 'buy deducts');
s.money.us = 0; assert(!s.buy('us', 'tank'), 'cannot buy without money');
const n0 = s.ents.filter(e => e.type === 'tank' && e.side === 'us').length;
run(s, 13); assert.equal(s.ents.filter(e => e.type === 'tank' && e.side === 'us').length, n0 + 1, 'tank spawned');

// 3b. a bought unit waits for orders; with a rally point it walks there
s = new Sim({ seed: 8 }); s.ai.cn = false; s.money.us = 5000; s.buy('us', 'rifle'); run(s, 4);
const newbie = s.ents.filter(e => e.side === 'us' && e.type === 'rifle').pop(), bx = newbie.x;
run(s, 20); assert(Math.abs(newbie.x - bx) < 60, 'new unit stays put until ordered: ' + bx + ' -> ' + newbie.x);
s.setRally('us', 1800, my); s.buy('us', 'rifle'); run(s, 40);
const rr = s.ents.filter(e => e.side === 'us' && e.type === 'rifle').pop();
assert(Math.hypot(rr.x - 1800, rr.y - my) < 200, 'rally unit arrived: ' + rr.x + ',' + rr.y);

// 3c. smart: an attack-move tank goes after an enemy seen outside its range instead of driving past it
s = new Sim({ seed: 11 }); s.ai.cn = false;
const hunter = s.mk('us', 'tank', 1500, 600), prey = s.mk('cn', 'rifle', 1500, 600 + UNITS.tank.rng + 60);
s.order([hunter.id], 'amove', 1500, 2400); run(s, 30);
assert(prey.dead, 'attack-move tank hunted the rifleman in sight');

// 3d. a unit left alone guards its post: it chases what it sees, then walks back
s = new Sim({ seed: 12 }); s.ai.cn = false;
const guard = s.mk('us', 'tank', 1500, 600), hx = guard.x, bait = s.mk('cn', 'rifle', 1500, 600 + UNITS.tank.rng + 60);
run(s, 25); assert(bait.dead, 'idle tank killed what came into sight'); assert(Math.hypot(guard.x - hx, guard.y - 600) < 120, 'and went back to its post');

// 3e. driving by hand: WASD moves it, click fires at the enemy near the cursor, it obeys terrain
s = new Sim({ seed: 13 }); s.ai.cn = false;
const car = s.mk('us', 'tank', 1500, 600), foe = s.mk('cn', 'tank', 1500, 600 + UNITS.tank.rng - 40);
for (let i = 0; i < 20; i++) { s.control(car.id, 1, 0, foe.x, foe.y, true); s.step(.1); }
assert(car.x > 1500 + UNITS.tank.spd, 'driven unit moved ' + car.x); assert(foe.hp < foe.hpMax || foe.dead, 'driven unit fired at the cursor target');
for (let i = 0; i < 400; i++) { s.control(car.id, 1, 0, 0, 0, false); s.step(.1); }
assert(car.x <= SEA_X0 + 1, 'driven tank cannot drive into the sea, x=' + car.x);
s.release(car.id); assert(!car.ctl, 'released');

// 3f. the new battlefield: bigger, three bridges, forests slow vehicles
assert(W >= 9600 && BRIDGES.length === 3 && FEATS.forests.length > 50 && FEATS.hills.length > 15, 'big map with terrain');
s = new Sim({ seed: 14 }); s.ai.cn = false;
let fx = null; for (const f of FEATS.forests) if ([-60, 0, 60].every(d => terAt(f.x + d, f.y) === 1)) { fx = f; break; }
let ox = null; for (let x = 300; x < 4000 && ox === null; x += 50) if ([0, 100, 200].every(d => terAt(x + d, 300) === 0)) ox = x;
assert(fx && ox !== null, 'found forest and open ground');
const inForest = s.mk('us', 'tank', fx.x - 60, fx.y); s.go(inForest, fx.x + 60, fx.y, .5, 1);
const inOpen = s.mk('us', 'tank', ox, 300); s.go(inOpen, ox + 200, 300, .5, 1);
assert(inForest.x - (fx.x - 60) < (inOpen.x - ox) * .8, 'forest slows vehicles: ' + (inForest.x - (fx.x - 60)) + ' vs ' + (inOpen.x - ox));

// 3g. engineers repair, flame tanks roast infantry, towns pay
s = new Sim({ seed: 15 }); s.ai.cn = false;
const hurtTank = s.mk('us', 'tank', 1500, 600); hurtTank.hp = 100; s.mk('us', 'engineer', 1520, 600); run(s, 6);
assert(hurtTank.hp > 150, 'engineer repaired the tank: ' + hurtTank.hp);
s = new Sim({ seed: 16 }); s.ai.cn = false;
s.mk('us', 'flame', 1500, 600); const pl = s.mk('cn', 'rifle', 1500, 700); run(s, 4); assert(pl.dead, 'flame tank killed the infantry');
s = new Sim({ seed: 17 }); s.ai.cn = false; run(s, 1); const inc0 = s.inc.us, tn = s.ents.find(e => e.type === 'town' && e.x < W / 2);
s.mk('us', 'rifle', tn.x, tn.y); run(s, 8); assert(tn.side === 'us' && s.inc.us > inc0, 'captured town pays: ' + inc0 + ' -> ' + s.inc.us);

// 4. land unit crosses the sea by the bridge, ship stays in the sea
s = new Sim({ seed: 2 }); s.ai.cn = false;
const inf = s.mk('us', 'rifle', 3600, 2000), ship = s.mk('us', 'patrol', 4800, 600);
s.order([inf.id], 'move', 6200, 2000); s.order([ship.id], 'move', 100, 3500);
run(s, 120); assert(inf.x > 6150, 'infantry crossed bridge, x=' + inf.x);
assert(ship.x > SEA_X0 && ship.x < SEA_X1, 'ship stayed in sea');

// 5. killing the HQ ends the game
s = new Sim({ seed: 3 }); s.hurt(s.find('cn', 'hq'), 1e9);
assert.equal(s.winner, 'us', 'US wins when China HQ falls');

// 6. SAM shoots down a flying missile
s = new Sim({ seed: 4 });
const sam = s.mk('cn', 'sam', 6000, my), msl = s.mk('us', 'cruise', 5300, my);
s.order([msl.id], 'strike', 6800, my); run(s, 5);
assert(msl.dead && !sam.dead, 'missile intercepted');

// 7. second weapon: a destroyer shoots aircraft with its SAMs (its main gun cannot)
s = new Sim({ seed: 6 });
const dd = s.mk('us', 'destroyer', 4800, 1000), drone = s.mk('cn', 'drone', 4800, 1250);
run(s, 6); assert(drone.hp < drone.hpMax || drone.dead, 'destroyer anti-air hit the drone');

// 8. support powers
s = new Sim({ seed: 9 }); s.ai.cn = false; s.money.us = 5000;
const t1 = s.mk('cn', 'tank', 2000, my);
assert(s.power('us', 'emp', 2000, my) && t1.stun > 0, 'EMP stuns');
assert(!s.power('us', 'emp', 2000, my), 'EMP on cooldown');
const t2 = s.mk('cn', 'tank', 2600, my); s.power('us', 'airstrike', 2600, my); run(s, 5);
assert(t2.dead || t2.hp < t2.hpMax, 'air strike hurt the tank');

// 9. kamikaze drone dies when it hits
s = new Sim({ seed: 10 }); s.ai.cn = false;
const k = s.mk('us', 'kamikaze', 2000, my), t3 = s.mk('cn', 'tank', 2020, my); run(s, 3);
assert(k.dead && t3.hp < t3.hpMax, 'kamikaze exploded on the tank');

// 10. full AI-vs-AI match, no NaN, something happens
s = new Sim({ seed: 5, aiUs: true });
run(s, 1500);
const bad = s.ents.filter(e => !isFinite(e.x + e.y + e.hp));
assert.equal(bad.length, 0, 'no NaN');
console.log('AI vs AI after', Math.round(s.t), 's: winner =', s.winner, 'lost', s.lost, 'ents', s.ents.length);
assert(s.lost.us + s.lost.cn > 20, 'war actually happened');
console.log('ALL OK');

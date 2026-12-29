// sim.js — headless simulation (no DOM). Used by the browser (main.js) and by Node (test.js).
const CAP = 200;
const other = s => s === 'us' ? 'cn' : 'us';
const canHit = (wp, t) => !!(MULT[wp] && MULT[wp][t.cls]);
const mkq = () => ({ hq: [], airfield: [], port: [], silo: [] });
const zone = x => x < SEA_X0 ? -1 : x > SEA_X1 ? 1 : 0;
// small calibres do less to big armoured targets (idea from Broadside)
const armor = (dmg, t) => (t.cls === 'veh' || t.cls === 'ship' || t.cls === 'bld') ? Math.min(1, dmg / (6 + t.hpMax * .01)) : 1;
const FIRE_WP = ['cannon', 'he', 'bomb', 'missile', 'atgm', 'rail', 'naval', 'nuke'];
// support powers: click a spot on the map
const POWERS = { airstrike: { n: 'Air strike', cost: 600, cd: 60 }, emp: { n: 'EMP pulse', cost: 400, cd: 75 }, barrage: { n: 'Artillery barrage', cost: 500, cd: 50 } };

// [unit id, weight, earliest second] — what the AI may buy
const AI_POOL = [['rifle', 3, 0], ['atteam', 2, 60], ['manpads', 1, 120], ['sf', 1, 120], ['jeep', 1, 0], ['apc', 2, 40], ['ifv', 3, 90], ['tank', 4, 120],
  ['arty', 2, 180], ['mlrs', 1, 300], ['sam', 2, 150], ['drone', 1, 120], ['fighter', 2, 200], ['strike', 2, 240], ['heli', 2, 200], ['gunship', 1, 420],
  ['bomber', 1, 400], ['b52', 1, 500], ['patrol', 1, 60], ['destroyer', 2, 200], ['cruiser', 1, 400], ['sub', 1, 300], ['carrier', .3, 700],
  ['cruise', 2, 150], ['ballistic', 1, 400], ['hyper', .7, 600], ['nuke', .2, 900],
  ['sniper', 1, 100], ['mortar', 1, 100], ['exo', 1, 300], ['robot', 1, 250], ['ltank', 2, 60], ['htank', 1, 500], ['atv', 1, 200], ['aagun', 1, 150],
  ['laser', .5, 500], ['abm', .4, 500], ['rail', .4, 700], ['a10', 1, 250], ['f47', 1, 600], ['kamikaze', 1, 200], ['frigate', 1, 100], ['battleship', .4, 700], ['orbital', .2, 800],
  ['engineer', 1, 120], ['medic', 1, 150], ['mgteam', 2, 60], ['recon', 1, 40], ['mrap', 1.5, 90], ['howitzer', 1, 220], ['flame', 1, 200], ['patriot', .6, 350], ['mech', .4, 800],
  ['f35', 1, 450], ['f18', 1.5, 250], ['f15c', 1.5, 200], ['b1', .6, 500], ['ucav', 1, 250], ['growler', .7, 350], ['kiowa', .7, 100],
  ['corvette', 1.5, 90], ['mboat', 1, 150], ['zumwalt', .5, 600], ['asub', .5, 550], ['ssgn', .3, 800], ['lhd', .3, 700],
  ['cluster', 1, 200], ['bbuster', .6, 450]];

// what the AI buys more of when it sees a lot of one thing on the other side
const AA_COUNTER = ['sam', 'aagun', 'manpads', 'fighter', 'laser', 'f47', 'patriot', 'f15c', 'f18'];
const AT_COUNTER = ['atteam', 'tank', 'htank', 'ltank', 'heli', 'gunship', 'a10', 'strike', 'atv', 'f35', 'mech'];
const SEA_COUNTER = ['sub', 'destroyer', 'strike', 'bomber', 'frigate', 'asub', 'zumwalt', 'mboat', 'b1'];

class Sim {
  constructor(o = {}) {
    this.rand = mulberry32(o.seed || 7);
    this.t = 0; this.ents = []; this.map = new Map(); this.fx = []; this.ev = []; this.snd = []; this.nid = 1; this.delayed = [];
    this.money = { us: 2000, cn: 2000 }; this.diff = o.diff || 1; this.ai = { us: !!o.aiUs, cn: true }; this.winner = null;
    this.q = { us: mkq(), cn: mkq() }; this.inc = { us: 30, cn: 30 }; this.last = {}; this.lost = { us: 0, cn: 0 }; this.visT = 0; this.pw = { us: {}, cn: {} }; this.rally = { us: null, cn: null };
    this.aiT = { us: { buy: 2, wave: 130, msl: 100, pw: 150, def: 5 }, cn: { buy: 2, wave: 130, msl: 100, pw: 150, def: 5 } };
    this.layout();
  }

  // ---------- setup ----------
  add(e) { this.ents.push(e); this.map.set(e.id, e); return e; }
  byId(i) { return this.map.get(i); }
  find(s, type) { return this.ents.find(e => e.side === s && e.type === type && !e.dead); }
  mk(side, id, x, y) {
    const d = UNITS[id];
    return this.add({ id: this.nid++, side, type: id, def: d, x, y, hp: d.hp, hpMax: d.hp, r: d.r, cls: d.cls, dom: d.dom,
      ang: side === 'us' ? 0 : Math.PI, cd: 0, acq: 0, tgt: null, order: null, isS: false, flying: false, home: { x, y }, ctl: null });
  }
  addS(side, type, x, y, extra) {
    const d = STRUCTS[type];
    return this.add({ id: this.nid++, side, type, def: d, x, y, hp: d.hp, hpMax: d.hp, r: d.r, cls: 'bld', dom: 'bld', ang: 0,
      cd: 0, acq: 0, tgt: null, order: null, isS: true, seen: false, cap: 0, capS: null, ...extra });
  }
  layout() {
    for (const s of ['us', 'cn']) {
      const f = s === 'us', X = x => f ? x : W - x, my = H / 2;
      this.addS(s, 'hq', X(700), my); this.addS(s, 'airfield', X(700), my - 950); this.addS(s, 'silo', X(700), my + 950);
      this.addS(s, 'port', f ? SEA_X0 - 70 : W - SEA_X0 + 70, f ? 800 : H - 800, { sx: f ? SEA_X0 + 200 : W - SEA_X0 - 200, sy: f ? 800 : H - 800 });
      for (const [x, y] of [[1200, my - 500], [1200, my + 500], [900, my - 1000], [900, my + 1000], [1000, my - 1500], [1000, my + 1500]]) this.addS(s, 'samsite', X(x), y);
      for (const y of [my - 250, my + 250, my - 900, my + 900]) this.addS(s, 'bunker', X(2000), y);
      for (const y of [my - 1500, my + 1500]) this.addS(s, 'radar', X(1400), y);
      for (const y of [my - 550, my + 550]) this.addS(s, 'artpost', X(1700), y);
      for (const [x, y] of [[1400, my - 250], [1400, my + 250], [1000, my]]) this.addS(s, 'flak', X(x), y);
      for (const y of [800, H - 800]) this.addS(s, 'derrick', X(1900), y, { side: s });
      const hq = this.find(s, 'hq'), d = f ? 1 : -1;
      ['tank', 'tank', 'sam', 'rifle', 'rifle', 'rifle', 'rifle', 'atteam'].forEach((id, i) => this.mk(s, id, hq.x + d * (130 + (i % 2) * 45), hq.y + (i - 3.5) * 45));
      const p = this.find(s, 'port'); this.mk(s, 'patrol', p.sx, p.sy);
    }
    // neutral oil and towns, mirrored so neither side has the better half; 15 oil + 14 towns
    for (const [x, y] of [[3100, 1700], [3100, 3700], [2500, 2700], [2400, 500], [2400, 4900], [3600, 900], [3600, 4500]]) { this.addS('n', 'derrick', x, y); this.addS('n', 'derrick', W - x, y); }
    for (const [x, y] of [[3400, 2100], [3400, 3300], [3900, 500], [3900, 4900], [2300, 1500], [2300, 3900], [3000, 2700]]) { this.addS('n', 'town', x, y); this.addS('n', 'town', W - x, y); }
    this.addS('n', 'derrick', W / 2, H / 2);
  }

  // ---------- player API ----------
  buy(s, id) {
    const u = UNITS[id], q = this.q[s][u.fac];
    if (!u || q.length >= 8 || this.money[s] < u.cost || !this.find(s, u.fac)) return false;
    this.money[s] -= u.cost; q.push({ id, t: u.t }); return true;
  }
  power(s, k, x, y) {
    const p = POWERS[k]; if (!p || this.winner || this.money[s] < p.cost || (this.pw[s][k] || 0) > this.t) return false;
    this.money[s] -= p.cost; this.pw[s][k] = this.t + p.cd; const f = other(s);
    if (k === 'airstrike') {
      const a = this.rand() * 6.28, ca = Math.cos(a), sa = Math.sin(a);
      for (let i = 0; i < 8; i++) { const o = (i - 3.5) * 55; this.delayed.push({ t: .6 + i * .18, x: x + ca * o, y: y + sa * o, r: 90, dmg: 240, wp: 'bomb', side: s }); }
      this.fx.push({ k: 'jet', x1: x - ca * 900, y1: y - sa * 900, x2: x + ca * 900, y2: y + sa * 900, t: 2.2, T: 2.2, side: s, ang: a });
      this.alert(f, 'pw' + k, 'Enemy air strike incoming!');
    } else if (k === 'barrage') {
      for (let i = 0; i < 12; i++) this.delayed.push({ t: .5 + i * .35, x: x + (this.rand() - .5) * 320, y: y + (this.rand() - .5) * 320, r: 65, dmg: 120, wp: 'he', side: s });
      this.alert(f, 'pw' + k, 'Enemy artillery barrage incoming!');
    } else {
      this.fx.push({ k: 'emp', x, y, r: 380, t: .9, T: .9 });
      for (const e of this.ents) {
        if (e.dead || e.side === s || e.side === 'n' || Math.hypot(e.x - x, e.y - y) > 380) continue;
        if (e.cls === 'msl') { if (e.flying) this.kill(e); continue; }
        e.stun = 8;
      }
      this.alert(f, 'pw' + k, 'Enemy EMP pulse!');
    }
    return true;
  }
  clampDest(e, x, y) {
    x = Math.max(20, Math.min(W - 20, x)); y = Math.max(20, Math.min(H - 20, y));
    if (e.dom === 'land' && x > SEA_X0 && x < SEA_X1 && !onBridge(y)) x = (x - SEA_X0 < SEA_X1 - x) ? SEA_X0 - 20 : SEA_X1 + 20;
    if (e.dom === 'sea') x = Math.max(SEA_X0 + 30, Math.min(SEA_X1 - 30, x));
    return [x, y];
  }
  // k: move | amove | attack | stop. Missiles always strike.
  order(ids, k, x, y, target) {
    const es = ids.map(i => this.byId(i)).filter(e => e && !e.dead && !e.isS), n = es.length;
    es.forEach((e, i) => {
      if (e.dom === 'missile') { if (k !== 'stop') e.order = { k: 'strike', x, y, target }; return; }
      if (k === 'stop') { e.order = null; e.tgt = null; e.home = { x: e.x, y: e.y }; return; }
      const tg = target && this.byId(target);
      if (k === 'attack' && tg && canHit(e.def.wp, tg)) { e.order = { k: 'attack', target, x, y }; return; }
      let ox = x, oy = y;
      if (n > 1) { const c = Math.ceil(Math.sqrt(n)); ox += ((i % c) - (c - 1) / 2) * 36; oy += (Math.floor(i / c) - (c - 1) / 2) * 36; }
      [ox, oy] = this.clampDest(e, ox, oy);
      e.order = { k: k === 'attack' ? 'move' : k, x: ox, y: oy, r: 6 };
    });
  }

  // Direct control of one unit: move = -1..1 on each axis, (ax, ay) = where the mouse points, fire = button held.
  // The unit keeps shooting at things in range on its own; firing picks the enemy nearest the cursor.
  control(id, mx, my, ax, ay, fire) {
    const e = this.byId(id); if (!e || e.dead || e.isS || e.dom === 'missile') return false;
    e.order = null; e.ctl = { mx, my, ax, ay, fire }; return true;
  }
  release(id) { const e = this.byId(id); if (e) { e.ctl = null; e.order = null; e.home = { x: e.x, y: e.y }; } }
  setRally(s, x, y) { this.rally[s] = x == null ? null : { x, y }; }

  // ---------- movement ----------
  pass(e, x, y) {
    if (x < 10 || y < 10 || x > W - 10 || y > H - 10) return false;
    if (e.dom === 'land') return !(x > SEA_X0 && x < SEA_X1 && !onBridge(y));
    if (e.dom === 'sea') return x > SEA_X0 + 25 && x < SEA_X1 - 25;
    return true;
  }
  // land units cross the sea only by the bridge: pick the next waypoint
  route(e, x, y) {
    if (e.dom !== 'land') return [x, y];
    const a = zone(e.x), b = zone(x);
    if (a === b) return [x, y];
    const by = bridgeNear(a === 0 ? e.y : (e.y + y) / 2); // the bridge on the way
    if (a === 0) return [b < 0 ? SEA_X0 - 40 : SEA_X1 + 40, by];
    const ex = a < 0 ? SEA_X0 - 40 : SEA_X1 + 40;
    if (Math.hypot(e.x - ex, e.y - by) > 50) return [ex, by];
    return [a < 0 ? SEA_X1 + 40 : SEA_X0 - 40, by];
  }
  go(e, x, y, dt, stop) {
    if (Math.hypot(x - e.x, y - e.y) <= stop) return true;
    const [wx, wy] = this.route(e, x, y), dx = wx - e.x, dy = wy - e.y, d = Math.hypot(dx, dy) || 1, m = Math.min(e.def.spd * (e.slow > 0 ? .5 : 1) * this.terSpeed(e) * dt, d);
    const nx = e.x + dx / d * m, ny = e.y + dy / d * m;
    if (this.pass(e, nx, ny)) { e.x = nx; e.y = ny; } else if (this.pass(e, nx, e.y)) e.x = nx; else if (this.pass(e, e.x, ny)) e.y = ny;
    e.ang = Math.atan2(dy, dx);
    if (this.fx.length < 400 && this.rand() < dt * 6) {
      if (e.dom === 'sea') this.fx.push({ k: 'foam', x: e.x - Math.cos(e.ang) * e.r, y: e.y - Math.sin(e.ang) * e.r, t: 1.6, T: 1.6, r: e.r * .5 });
      else if (e.dom === 'land' && e.cls === 'veh') this.fx.push({ k: 'dust', x: e.x - Math.cos(e.ang) * e.r, y: e.y - Math.sin(e.ang) * e.r, t: 1.2, T: 1.2, r: e.r * .6 });
    }
    return false;
  }
  // forests and hills slow ground units; vehicles suffer more than infantry
  terSpeed(e) { if (e.dom !== 'land') return 1; const t = terAt(e.x, e.y); return t === 1 ? (e.cls === 'veh' ? .6 : .85) : t === 2 ? (e.cls === 'veh' ? .75 : .8) : 1; }
  // weapons reach a bit further from high ground
  reach(e) { return e.def.rng + (e.dom === 'land' && e.def.rng > 150 && terAt(e.x, e.y) === 2 ? 70 : 0); }
  nudge(e, dx, dy) { if (this.pass(e, e.x + dx, e.y + dy)) { e.x += dx; e.y += dy; } }
  separate() {
    const a = this.ents.filter(e => !e.isS && (e.dom === 'land' || e.dom === 'sea'));
    for (let i = 0; i < a.length; i++) {
      const p = a[i];
      for (let j = i + 1; j < a.length; j++) {
        const q = a[j]; if (p.dom !== q.dom) continue;
        const dx = q.x - p.x, dy = q.y - p.y, m = p.r + q.r;
        if (dx > m || dx < -m || dy > m || dy < -m) continue;
        const d = Math.hypot(dx, dy) || .01; if (d >= m) continue;
        const k = Math.min((m - d) / 2, 1.5) / d; this.nudge(p, -dx * k, -dy * k); this.nudge(q, dx * k, dy * k);
      }
    }
  }

  // ---------- combat ----------
  findTarget(e, range = this.reach(e), wp = e.def.wp) {
    let best = null, bd = 1e9;
    for (const t of this.ents) {
      if (t.dead || t.side === e.side || t.side === 'n') continue;
      if (t.cls === 'msl' && !t.flying) continue;
      if (!canHit(wp, t)) continue;
      const dist = Math.hypot(t.x - e.x, t.y - e.y) - t.r, score = dist - (t.def.dmg ? 150 : 0);
      if (dist <= range && score < bd) { bd = score; best = t; }
    }
    return best;
  }
  autoTarget(e, dt) {
    e.acq -= dt;
    if (e.tgt && (e.tgt.dead || Math.hypot(e.tgt.x - e.x, e.tgt.y - e.y) - e.tgt.r > this.reach(e) + 15)) e.tgt = null;
    if (!e.tgt && e.acq <= 0) { e.acq = .25 + this.rand() * .1; e.tgt = this.findTarget(e); }
    return e.tgt;
  }
  // w = weapon (the unit def for the main gun, def.w2 for the second), slot = which cooldown to set
  fire(e, t, w = e.def, slot = 'cd') {
    e[slot] = w.cd;
    const dx = t.x - e.x, dy = t.y - e.y, dist = Math.max(0, Math.hypot(dx, dy) - t.r);
    e.tur = Math.atan2(dy, dx); e.flash = .1; e.tf = this.t;
    const T = Math.max(.12, Math.min(.9, Math.hypot(dx, dy) / (w.wp === 'small' ? 1600 : w.wp === 'laser' ? 6000 : w.spl ? 500 : 1000)));
    let tx = t.x, ty = t.y, hit = true;
    if (w.spl) { const sc = dist / Math.max(1, w.rng) * 30; tx += (this.rand() - .5) * 2 * sc; ty += (this.rand() - .5) * 2 * sc; }
    else if (w.wp !== 'laser') { hit = this.rand() < Math.max(.3, .95 - .35 * dist / Math.max(1, w.rng) - .15 * this.dark()); if (!hit) { tx += (this.rand() - .5) * 70; ty += (this.rand() - .5) * 70; } }
    this.fx.push({ k: 'shot', x1: e.x, y1: e.y, x2: tx, y2: ty, t: T, T, wp: w.wp, arc: w.wp === 'he' || w.wp === 'rail' && w.spl > 0 });
    this.snd.push('shot');
    const dmg = w.dmg * (1 + .2 * (e.vet || 0));
    if (w.spl) this.splash(tx, ty, w.spl, dmg, w.wp, e.side, e);
    else if (hit) this.hurt(t, dmg * MULT[w.wp][t.cls] * armor(w.dmg, t), e, w.wp);
    if (e.def.suicide && slot === 'cd') { e.dead = true; this.map.delete(e.id); }
  }
  splash(x, y, r, dmg, wp, side, src) {
    this.fx.push({ k: 'boom', x, y, r, t: r > 200 ? 1.2 : .5, T: r > 200 ? 1.2 : .5 });
    this.snd.push(r > 200 ? 'nuke' : 'boom');
    for (const t of this.ents) {
      if (t.dead || t.side === side || t.side === 'n') continue;
      const m = MULT[wp][t.cls]; if (!m) continue;
      const d = Math.max(0, Math.hypot(t.x - x, t.y - y) - t.r);
      if (d < r) this.hurt(t, dmg * m * armor(dmg, t) * (1 - .6 * d / r), src, wp);
    }
  }
  alert(side, key, msg, kind = 'warn') {
    if (this.t - (this.last[side + key] ?? -99) < 8) return;
    this.last[side + key] = this.t; this.ev.push({ side, msg, kind });
  }
  hurt(t, amt, src, wp) {
    if (t.dead) return;
    if (t.dom === 'land' && !t.isS && wp !== 'bomb' && wp !== 'missile' && wp !== 'nuke' && wp !== 'rail' && wp !== 'pen' && terAt(t.x, t.y) === 1) amt *= t.cls === 'inf' ? .65 : .85;
    t.hp -= amt;
    // heavy hits start fires; torpedoes flood a ship and slow it; anti-tank missiles cripple a vehicle's drive
    if (t.dom !== 'missile' && t.cls !== 'inf' && amt >= t.hpMax * .12 && FIRE_WP.includes(wp) && this.rand() < .35) t.fire = Math.max(t.fire || 0, 6);
    if (wp === 'torp' && t.dom === 'sea') t.slow = 10;
    if (wp === 'atgm' && t.cls === 'veh') t.slow = 5;
    if (t.type === 'hq') this.alert(t.side, 'hq', t.side === 'us' ? 'Your HQ is under attack!' : 'Enemy HQ is being hit!', t.side === 'us' ? 'warn' : 'info');
    else if (t.isS && t.side === 'us') this.alert('us', 'bld' + t.type, t.def.n + ' under attack!');
    if (t.hp <= 0) {
      if (src && !src.isS && src.dom !== 'missile') { src.kills = (src.kills || 0) + 1; src.vet = Math.min(3, Math.floor(src.kills / 3)); }
      this.kill(t);
    }
  }
  kill(e) {
    if (e.dead) return;
    e.dead = true; this.map.delete(e.id);
    if (e.side !== 'n') this.lost[e.side]++;
    this.fx.push({ k: 'boom', x: e.x, y: e.y, r: e.isS ? 70 : e.dom === 'sea' ? 45 : 22, t: .5, T: .5 });
    this.snd.push('boom');
    if (e.dom !== 'missile') this.fx.push({ k: 'burn', x: e.x, y: e.y, t: e.isS ? 14 : 7, T: e.isS ? 14 : 7, r: e.r });
    if (e.type === 'hq') { this.winner = other(e.side); this.ev.push({ side: this.winner, msg: 'Headquarters destroyed!', kind: 'info' }); }
  }

  // ---------- per-entity steps ----------
  // nearest enemy to a point that e's weapon can reach (used when the player aims by hand)
  nearTo(e, x, y) {
    let best = null, bd = 220;
    for (const t of this.ents) {
      if (t.dead || t.side === e.side || t.side === 'n' || (t.cls === 'msl' && !t.flying) || !canHit(e.def.wp, t)) continue;
      const d = Math.hypot(t.x - x, t.y - y); if (d < bd && Math.hypot(t.x - e.x, t.y - e.y) - t.r <= e.def.rng) { bd = d; best = t; }
    }
    return best;
  }
  // look for an enemy inside sight; remembered for a moment so we do not scan every frame
  seekFoe(e, dt) {
    if ((e.sk = (e.sk || 0) - dt) <= 0) { e.sk = .6; e.seek = this.findTarget(e, e.def.sight); }
    return e.seek && !e.seek.dead ? e.seek : null;
  }
  stepUnit(e, dt) {
    const d = e.def; e.cd = Math.max(0, e.cd - dt); if (e.flash > 0) e.flash -= dt;
    const c = e.ctl;
    let tgt = null;
    if (c && c.fire) tgt = this.nearTo(e, c.ax, c.ay);
    if (!tgt && e.order && e.order.k === 'attack') { tgt = this.byId(e.order.target); if (!tgt || tgt.dead) { e.order = null; tgt = null; } }
    if (!tgt) tgt = this.autoTarget(e, dt);
    let inRange = false;
    if (tgt && d.dmg) {
      inRange = Math.hypot(tgt.x - e.x, tgt.y - e.y) - tgt.r <= this.reach(e);
      if (inRange) { e.ang = Math.atan2(tgt.y - e.y, tgt.x - e.x); if (e.cd <= 0) this.fire(e, tgt); }
    }
    const w2 = d.w2; // second weapon picks its own target
    if (w2) {
      e.cd2 = Math.max(0, (e.cd2 || 0) - dt);
      if (e.cd2 <= 0 && ((e.acq2 = (e.acq2 || 0) - dt) <= 0)) { e.acq2 = .3 + this.rand() * .1; const t2 = this.findTarget(e, w2.rng, w2.wp); if (t2 && !e.dead) this.fire(e, t2, w2, 'cd2'); }
    }
    if (e.dead) return;
    if (d.heal && (e.hl = (e.hl || 0) - dt) <= 0) { // engineers mend vehicles and buildings, medics mend infantry
      e.hl = .5;
      for (const t of this.ents) if (!t.dead && t.side === e.side && t !== e && t.hp < t.hpMax && d.heal.cls.includes(t.cls) && Math.hypot(t.x - e.x, t.y - e.y) < d.heal.range) t.hp = Math.min(t.hpMax, t.hp + d.heal.amt * .5);
    }
    if (c) { // hand-driven: WASD-style input, same speed and terrain rules as an ordered move
      const l = Math.hypot(c.mx, c.my);
      if (l > 0) {
        const m = d.spd * (e.slow > 0 ? .5 : 1) * this.terSpeed(e) * dt / l, nx = e.x + c.mx * m, ny = e.y + c.my * m;
        if (this.pass(e, nx, ny)) { e.x = nx; e.y = ny; } else if (this.pass(e, nx, e.y)) e.x = nx; else if (this.pass(e, e.x, ny)) e.y = ny;
        if (!inRange) e.ang = Math.atan2(c.my, c.mx);
      }
      return;
    }
    const o = e.order;
    if (!o) { // guard stance: chase enemies that come into sight, then walk back to the post
      const foe = tgt && !inRange ? tgt : !tgt && d.dmg && Math.hypot(e.x - e.home.x, e.y - e.home.y) < 700 ? this.seekFoe(e, dt) : null;
      if (foe) this.go(e, foe.x, foe.y, dt, d.rng * .8);
      else if (!tgt && Math.hypot(e.x - e.home.x, e.y - e.home.y) > 60) this.go(e, e.home.x, e.home.y, dt, 40);
      return;
    }
    if (o.k === 'attack') { if (!inRange && tgt) this.go(e, tgt.x, tgt.y, dt, d.rng * .8); return; }
    if (o.k === 'amove') { // fight on the way: stop to shoot, and go after anything seen instead of walking past it
      if (inRange) return;
      const foe = tgt || (d.dmg ? this.seekFoe(e, dt) : null); // a target just out of reach counts too
      if (foe) { this.go(e, foe.x, foe.y, dt, d.rng * .8); return; }
    }
    if (this.go(e, o.x, o.y, dt, o.r || 8)) { e.order = null; e.home = { x: e.x, y: e.y }; }
  }
  stepS(e, dt) {
    const d = e.def; if (!d.dmg) return;
    e.cd = Math.max(0, e.cd - dt);
    const t = this.autoTarget(e, dt);
    if (t && e.cd <= 0 && Math.hypot(t.x - e.x, t.y - e.y) - t.r <= d.rng) this.fire(e, t);
  }
  stepMsl(e, dt) {
    const o = e.order; if (!o || o.k !== 'strike') return;
    e.flying = true;
    let tx = o.x, ty = o.y; const t = o.target && this.byId(o.target);
    if (t && !t.dead) { tx = t.x; ty = t.y; }
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy), m = e.def.spd * dt;
    e.ang = Math.atan2(dy, dx);
    if (this.rand() < .5) this.fx.push({ k: 'smoke', x: e.x, y: e.y, t: .6, T: .6 });
    if (d <= m + 6) { this.splash(tx, ty, e.def.spl, e.def.dmg, e.def.wp, e.side, e); e.dead = true; this.map.delete(e.id); return; }
    e.x += dx / d * m; e.y += dy / d * m;
  }

  // ---------- economy ----------
  capture(dt) {
    const n = { us: 0, cn: 0 };
    const land = this.ents.filter(e => !e.isS && (e.cls === 'inf' || e.cls === 'veh'));
    for (const d of this.ents) {
      if (!d.def.inc || d.dead) continue;
      if (d.side !== 'n') n[d.side] += d.def.inc;
      const near = { us: 0, cn: 0 };
      for (const u of land) if (Math.hypot(u.x - d.x, u.y - d.y) < 100) near[u.side]++;
      const s = near.us && !near.cn ? 'us' : near.cn && !near.us ? 'cn' : null;
      if (s && s !== d.side) {
        if (d.capS !== s) { d.capS = s; d.cap = 0; }
        d.cap += dt;
        if (d.cap >= 4) { d.side = s; d.cap = 0; d.seen = true; this.ev.push({ side: s, msg: s === 'us' ? 'Oil derrick captured' : 'Enemy captured a derrick', kind: s === 'us' ? 'info' : 'warn' }); }
      } else d.cap = Math.max(0, d.cap - dt);
    }
    for (const s of ['us', 'cn']) { this.inc[s] = (30 + n[s]) * (s === 'cn' ? this.diff : 1); this.money[s] += this.inc[s] * dt; }
  }
  produce(dt) {
    for (const s of ['us', 'cn']) {
      const count = this.ents.filter(e => e.side === s && !e.isS && e.dom !== 'missile').length;
      for (const fac in this.q[s]) {
        const q = this.q[s][fac]; if (!q.length) continue;
        const f = this.find(s, fac); if (!f) continue;
        const it = q[0]; it.t -= dt;
        if (it.t > 0) continue;
        const u = UNITS[it.id]; if (u.dom !== 'missile' && count >= CAP) { it.t = 0; continue; }
        const j = () => (this.rand() - .5), d = s === 'us' ? 1 : -1;
        let x, y;
        if (fac === 'port') { x = f.sx + j() * 60; y = f.sy + j() * 120; }
        else if (fac === 'hq') { x = f.x + d * 95; y = f.y + j() * 160; }
        else { x = f.x + j() * 60; y = f.y + j() * 60; }
        const nu = this.mk(s, it.id, x, y); q.shift();
        // the player's units wait at the factory until ordered (or sent to the rally point if one is set)
        if (s === 'us' && !this.ai.us) {
          const r = this.rally.us;
          if (r && u.dom !== 'missile') { const [rx, ry] = this.clampDest(nu, r.x + (this.rand() - .5) * 160, r.y + (this.rand() - .5) * 160); nu.order = { k: 'amove', x: rx, y: ry, r: 20 }; }
          if (u.dom !== 'missile') this.ev.push({ side: 'us', msg: u.n.us + ' ready', kind: 'info' });
        }
      }
    }
  }
  // 0 = day, 1 = night. Ten-minute cycle that starts at dawn. Night shortens sight (fog on) and spoils aim.
  dark() { return Math.min(1, Math.max(0, (1 - Math.cos(this.t / 600 * 6.2832)) * .7 - .25)); }
  computeVis() {
    const mine = this.ents.filter(e => e.side === 'us'), k = 1 - .4 * this.dark();
    for (const e of this.ents) {
      if (e.side === 'us' || e.side === 'n') { e.vis = true; continue; }
      e.vis = mine.some(f => Math.hypot(f.x - e.x, f.y - e.y) <= (f.def.sight || 350) * k);
      if (e.vis) e.seen = true;
    }
  }

  // ---------- AI ----------
  aiBuy(s) {
    // scout the enemy army and favour what beats it (3x more likely)
    const foes = this.ents.filter(e => e.side === other(s) && !e.isS), n = f => foes.filter(f).length, boost = new Set();
    if (n(e => e.dom === 'air') >= 3) AA_COUNTER.forEach(i => boost.add(i));
    if (n(e => e.dom === 'land' && e.cls === 'veh') >= 4) AT_COUNTER.forEach(i => boost.add(i));
    if (n(e => e.dom === 'sea') >= 3) SEA_COUNTER.forEach(i => boost.add(i));
    for (let k = 0; k < 2; k++) {
      const c = AI_POOL.filter(([id, w, mt]) => { const u = UNITS[id];
        return this.t >= mt && this.money[s] >= u.cost && this.q[s][u.fac].length < 2 && this.find(s, u.fac) && !(u.dom === 'missile' && this.countMsl(s) >= 3); });
      if (!c.length) return;
      const wt = x => x[1] * (boost.has(x[0]) ? 3 : 1);
      let r = this.rand() * c.reduce((a, x) => a + wt(x), 0);
      for (const x of c) { r -= wt(x); if (r <= 0) { this.buy(s, x[0]); break; } }
    }
  }
  countMsl(s) { return this.ents.filter(e => e.side === s && e.dom === 'missile').length + this.q[s].silo.length; }
  aiWave(s, army) {
    const f = other(s), hq = this.find(f, 'hq'), port = this.find(f, 'port');
    if (!hq) return;
    const grp = dom => army.filter(e => e.dom === dom).map(e => e.id);
    this.order(grp('land'), 'amove', hq.x, hq.y);
    const sp = this.ents.filter(e => e.side === f && e.isS && e.type !== 'derrick');
    const t = sp[(this.rand() * sp.length) | 0] || hq;
    this.order(grp('air'), 'amove', t.x, t.y);
    this.order(grp('sea'), 'amove', port ? port.sx : hq.x, port ? port.sy : hq.y);
  }
  aiTick(s, dt) {
    const a = this.aiT[s], mul = s === 'cn' ? this.diff : 1, f = other(s);
    a.buy -= dt; a.wave -= dt; a.msl -= dt; a.pw -= dt;
    if (a.buy <= 0) { a.buy = 1.5 / mul; this.aiBuy(s); }
    const mine = this.ents.filter(e => e.side === s && !e.isS);
    for (const e of mine) if (!e.order && !e.rallied && e.dom === 'land') { e.rallied = true; e.order = { k: 'amove', x: s === 'us' ? SEA_X0 - 700 : W - SEA_X0 + 700, y: H / 2 + (this.rand() - .5) * 1800, r: 30 }; }
    if ((a.def -= dt) <= 0) { // home defence: enemies near our HQ pull every idle unit onto them
      a.def = 2; const hq = this.find(s, 'hq');
      const inv = hq && this.ents.find(u => u.side === f && !u.isS && u.dom !== 'missile' && Math.hypot(u.x - hq.x, u.y - hq.y) < 1900);
      if (inv) this.order(mine.filter(e => e.dom !== 'missile' && e.dom !== 'sea' && !e.order).map(e => e.id), 'amove', inv.x, inv.y);
    }
    if ((a.cap = (a.cap ?? 10) - dt) <= 0) { // grab oil and towns: send a spare light unit to the nearest one nobody owns
      a.cap = 15 / mul;
      const free = this.ents.filter(t => t.def.inc && t.side !== s && !t.dead), spare = mine.filter(e => e.dom === 'land' && !e.order && (e.cls === 'inf' || e.type === 'jeep' || e.type === 'mrap' || e.type === 'recon') && e.def.dmg);
      for (const u of spare.slice(0, 2)) { let best = null, bd = 1e9; for (const t of free) { const d = Math.hypot(t.x - u.x, t.y - u.y); if (d < bd && !this.ents.some(q => q.side === f && q.isS && q.def.dmg && Math.hypot(q.x - t.x, q.y - t.y) < q.def.rng)) { bd = d; best = t; } } if (best) this.order([u.id], 'amove', best.x, best.y); }
    }
    if (a.wave <= 0) {
      const army = mine.filter(e => e.dom !== 'missile' && !e.order);
      if (army.length < 6) a.wave = 8; else { a.wave = Math.max(30, 60 / mul); this.aiWave(s, army); }
    }
    if (a.msl <= 0) {
      a.msl = Math.max(20, 45 / mul) * (.7 + this.rand() * .6);
      const m = mine.find(e => e.dom === 'missile' && !e.flying && !e.order);
      if (m) {
        const foes = this.ents.filter(e => e.side === f), sp = foes.filter(e => e.isS && e.type !== 'derrick'), un = foes.filter(e => !e.isS && e.dom === 'land');
        let t = m.type === 'nuke' ? this.find(f, 'hq') : (this.rand() < .5 && sp.length ? sp[(this.rand() * sp.length) | 0] : (un[(this.rand() * un.length) | 0] || sp[0]));
        if (t) { m.order = { k: 'strike', x: t.x, y: t.y, target: t.id }; this.alert(f, 'msl', 'Enemy missile launched!'); }
      }
    }
    if (a.pw <= 0) { // support powers on a clump of enemy ground troops
      a.pw = Math.max(40, 75 / mul) * (.8 + this.rand() * .4);
      const un = this.ents.filter(e => e.side === f && !e.isS && e.dom === 'land'), t = un[(this.rand() * un.length) | 0];
      if (t) { const near = un.filter(u => Math.hypot(u.x - t.x, u.y - t.y) < 300).length; if (near >= 5) this.power(s, near >= 8 && this.rand() < .5 ? 'emp' : 'airstrike', t.x, t.y); }
    }
  }

  // ---------- main step ----------
  step(dt) {
    if (this.winner) return;
    this.t += dt;
    this.capture(dt); this.produce(dt);
    for (const d of this.delayed) d.t -= dt;
    const due = this.delayed.filter(d => d.t <= 0); this.delayed = this.delayed.filter(d => d.t > 0);
    for (const d of due) this.splash(d.x, d.y, d.r, d.dmg, d.wp, d.side, null);
    for (const e of this.ents) {
      if (e.dead) continue;
      if (e.fire > 0) { e.fire -= dt; e.hp -= e.hpMax * .02 * dt; if (e.hp <= 0) { this.kill(e); continue; } }
      if (e.slow > 0) e.slow -= dt;
      if (e.stun > 0) { e.stun -= dt; continue; }
      if (e.isS) this.stepS(e, dt); else if (e.dom === 'missile') this.stepMsl(e, dt); else this.stepUnit(e, dt);
    }
    this.separate();
    this.ents = this.ents.filter(e => !e.dead);
    for (const s of ['us', 'cn']) if (this.ai[s]) this.aiTick(s, dt);
    for (const f of this.fx) f.t -= dt;
    this.fx = this.fx.filter(f => f.t > 0);
    if (this.fx.length > 500) this.fx.splice(0, this.fx.length - 500);
    if ((this.visT -= dt) <= 0) { this.visT = .25; this.computeVis(); }
  }
}

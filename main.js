// main.js — rendering, input and UI. All rules live in sim.js.
const $ = id => document.getElementById(id);
const cv = $('c'), ctx = cv.getContext('2d'), mmc = $('mm'), mctx = mmc.getContext('2d');
const COL = { us: '#4aa3ff', cn: '#ff5a4a', n: '#b8c0c8' };
const BODY = { us: '#4f86c6', cn: '#c4503f', n: '#8a8f94' }, LIGHT = { us: '#9cc8ff', cn: '#ffa092', n: '#c8ccd0' };
const FAC_NAME = { hq: 'Headquarters', airfield: 'Airfield', port: 'Naval Yard', silo: 'Missile Silo' };
const TABS = [['land', 'Land', 'hq'], ['air', 'Air', 'airfield'], ['sea', 'Sea', 'port'], ['missile', 'Missiles', 'silo']];
let sim = null, sel = new Set(), cam = { x: 0, y: 300, z: .8 }, mode = null, speed = 1, paused = true, tab = 'land';
let fogOn = false, shake = 0, flash = 0, drv = null, firing = false; // drv = id of the unit you are driving by hand
let vw, vh, dpr, drag = null, mouse = { x: 0, y: 0 }, keys = {}, ac = null, lastSnd = 0, marks = [], terr = null, NOW = 0, FDT = .016;

function resize() { dpr = devicePixelRatio || 1; vw = innerWidth; vh = innerHeight; cv.width = vw * dpr; cv.height = vh * dpr; cv.style.width = vw + 'px'; cv.style.height = vh + 'px'; clampCam(); }
function clampCam() { // zoom out far enough to see the whole battlefield; if it fits, centre it
  cam.z = Math.min(1.8, Math.max(Math.min(vw / W, vh / H), cam.z));
  const a = vw / cam.z, b = vh / cam.z;
  cam.x = a >= W ? (W - a) / 2 : Math.max(0, Math.min(W - a, cam.x)); cam.y = b >= H ? (H - b) / 2 : Math.max(0, Math.min(H - b, cam.y));
}
function wholeMap() { cam.z = 0; clampCam(); }
const toWorld = (sx, sy) => [cam.x + sx / cam.z, cam.y + sy / cam.z];
const visible = e => !fogOn || e.side === 'us' || e.side === 'n' || (e.isS ? e.seen : e.vis);

// ---------- sound (tiny, generated) ----------
function sfx(kind) {
  if (!ac) return;
  const now = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.connect(g); g.connect(ac.destination);
  if (kind === 'shot') { o.type = 'square'; o.frequency.setValueAtTime(420, now); o.frequency.exponentialRampToValueAtTime(120, now + .06); g.gain.setValueAtTime(.015, now); g.gain.exponentialRampToValueAtTime(.001, now + .07); o.start(now); o.stop(now + .08); }
  else { const big = kind === 'nuke'; o.type = 'sawtooth'; o.frequency.setValueAtTime(big ? 70 : 110, now); o.frequency.exponentialRampToValueAtTime(30, now + (big ? 1.2 : .35)); g.gain.setValueAtTime(big ? .25 : .06, now); g.gain.exponentialRampToValueAtTime(.001, now + (big ? 1.3 : .38)); o.start(now); o.stop(now + (big ? 1.3 : .4)); }
}

// ---------- terrain (painted once) ----------
function buildTerrain() {
  const k = .35, c = document.createElement('canvas'); c.width = W * k; c.height = H * k;
  const g = c.getContext('2d'); g.scale(k, k); const R = mulberry32(98), my = H / 2;
  let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#4f6e3e'); gr.addColorStop(1, '#41603a'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1500; i++) { g.fillStyle = `hsla(${70 + R() * 50},${20 + R() * 25}%,${26 + R() * 16}%,.22)`; g.beginPath(); g.ellipse(R() * W, R() * H, 100 + R() * 300, 60 + R() * 180, R() * 3, 0, 7); g.fill(); }
  for (const f of FEATS.hills) { // hills: lighter ground with contour rings
    g.fillStyle = 'rgba(160,150,95,.5)'; g.beginPath(); g.ellipse(f.x, f.y, f.r * f.k, f.r, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(90,80,45,.45)'; g.lineWidth = 5; for (const q of [.72, .45, .2]) { g.beginPath(); g.ellipse(f.x, f.y, f.r * f.k * q, f.r * q, 0, 0, 7); g.stroke(); }
  }
  for (const f of FEATS.forests) { // forests: dense tree blobs (these cells slow vehicles and give cover)
    for (let j = 0; j < 55; j++) { const a = R() * 6.283, d = Math.sqrt(R()); g.fillStyle = `hsl(${105 + R() * 25},${35 + R() * 15}%,${14 + R() * 10}%)`; g.beginPath(); g.arc(f.x + Math.cos(a) * d * f.r * f.k, f.y + Math.sin(a) * d * f.r, 10 + R() * 14, 0, 7); g.fill(); }
  }
  for (const side of [0, 1]) { // concrete base pads + roads: HQ to each bridge, the port, the oil
    const X = x => side ? W - x : x, port = side ? [W - SEA_X0 + 70, H - 800] : [SEA_X0 - 70, 800];
    g.fillStyle = 'rgba(170,170,160,.28)'; g.fillRect(Math.min(X(300), X(1400)), my - 1250, 1100, 2500);
    g.strokeStyle = '#8b7d5e'; g.lineWidth = 40; g.lineCap = 'round'; g.beginPath();
    g.moveTo(X(700), my - 950); g.lineTo(X(700), my + 950);
    for (const by of BRIDGES) { g.moveTo(X(700), my); g.lineTo(side ? SEA_X1 : SEA_X0, by); }
    g.moveTo(X(700), my); g.lineTo(port[0], port[1]); g.moveTo(X(700), my - 950); g.lineTo(X(1900), 800); g.moveTo(X(700), my + 950); g.lineTo(X(1900), H - 800); g.stroke();
  }
  gr = g.createLinearGradient(SEA_X0, 0, SEA_X1, 0); gr.addColorStop(0, '#1a557f'); gr.addColorStop(.5, '#1b4a73'); gr.addColorStop(1, '#1a557f'); g.fillStyle = gr; g.fillRect(SEA_X0, 0, SEA_X1 - SEA_X0, H);
  g.fillStyle = 'rgba(210,190,130,.85)'; g.fillRect(SEA_X0 - 14, 0, 14, H); g.fillRect(SEA_X1, 0, 14, H);
  for (const by of BRIDGES) {
    g.fillStyle = '#5d6166'; g.fillRect(SEA_X0 - 10, by - BRIDGE_H, SEA_X1 - SEA_X0 + 20, BRIDGE_H * 2);
    g.fillStyle = '#3d4044'; g.fillRect(SEA_X0, by - BRIDGE_H, SEA_X1 - SEA_X0, 8); g.fillRect(SEA_X0, by + BRIDGE_H - 8, SEA_X1 - SEA_X0, 8);
    g.strokeStyle = '#e8e8e8'; g.lineWidth = 4; g.setLineDash([30, 24]); g.beginPath(); g.moveTo(SEA_X0, by); g.lineTo(SEA_X1, by); g.stroke(); g.setLineDash([]);
  }
  return c;
}

// ---------- sprites ----------
let S = 10;
function poly(pts) {
  ctx.beginPath(); ctx.moveTo(pts[0][0] * S, pts[0][1] * S);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * S, pts[i][1] * S);
  for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0] * S, -pts[i][1] * S);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}
const rect = (x, y, w, h) => { ctx.fillRect(x * S, y * S, w * S, h * S); ctx.strokeRect(x * S, y * S, w * S, h * S); };
const dot = (x, y, r) => { ctx.beginPath(); ctx.arc(x * S, y * S, r * S, 0, 7); ctx.fill(); ctx.stroke(); };
const line = (x1, y1, x2, y2, w = .12) => { ctx.lineWidth = w * S; ctx.beginPath(); ctx.moveTo(x1 * S, y1 * S); ctx.lineTo(x2 * S, y2 * S); ctx.stroke(); ctx.lineWidth = 1.5 / cam.z; };
const AIR_SHAPES = {
  fighter: [[1.4, 0], [.5, .18], [-.1, 1], [-.55, 1], [-.4, .25], [-1, .5], [-1.1, .2], [-1, 0]],
  strike:  [[1.3, 0], [.5, .2], [-.1, 1.1], [-.6, 1.1], [-.45, .25], [-1, .55], [-1.1, .2], [-1, 0]],
  bomber:  [[.9, 0], [-.9, 1.7], [-.6, 1.1], [-.85, .8], [-.7, 0]],
  b52:     [[1.5, 0], [.8, .12], [-.1, 1.4], [-.45, 1.4], [-.4, .15], [-1.3, .35], [-1.4, 0]],
  gunship: [[1.3, 0], [.6, .12], [.1, 1.3], [-.25, 1.3], [-.2, .15], [-1, .5], [-1.1, 0]],
  drone:   [[1.2, 0], [.3, .1], [-.2, 1.3], [-.4, 1.3], [-.5, .1], [-1, .5], [-1, 0]],
  a10:     [[1.2, 0], [.6, .15], [.1, 1.3], [-.3, 1.3], [-.3, .2], [-.9, .5], [-1, 0]],
  f47:     [[1.5, 0], [-.2, 1.1], [-1, .7], [-.9, 0]],
  kamikaze:[[1, 0], [-.6, .8], [-.8, 0]],
  awacs:   [[1.4, 0], [.9, .14], [.1, 1.3], [-.3, 1.3], [-.3, .2], [-1.2, .5], [-1.3, 0]],
  f35:     [[1.4, 0], [.5, .2], [-.1, 1], [-.7, 1], [-.5, .25], [-1, .45], [-1.1, 0]],
  f18:     [[1.35, 0], [.5, .18], [-.1, 1.05], [-.6, 1.05], [-.4, .3], [-1, .5], [-1.1, .15], [-1, 0]],
  f15c:    [[1.45, 0], [.5, .16], [-.2, 1.1], [-.7, 1.1], [-.5, .25], [-1.1, .5], [-1.2, 0]],
  b1:      [[1.1, 0], [.3, .15], [-.2, 1.3], [-.6, 1.3], [-.5, .2], [-1.2, .4], [-1.3, 0]],
  ucav:    [[1.1, 0], [-.9, 1.2], [-.7, .3], [-1, 0]],
  growler: [[1.35, 0], [.5, .2], [-.1, 1.1], [-.6, 1.1], [-.45, .25], [-1, .55], [-1.1, .2], [-1, 0]],
};
const HELIS = ['heli', 'kiowa'], SUBS = ['sub', 'asub', 'ssgn'];
function drawUnit(e, rr) {
  S = rr; const t = e.type, b = BODY[e.side], l = LIGHT[e.side];
  ctx.fillStyle = b; ctx.strokeStyle = '#10161c'; ctx.lineWidth = 1.5 / cam.z;
  const aim = e.tf !== undefined && sim.t - e.tf < 3;
  if (AIR_SHAPES[t]) {
    ctx.fillStyle = b; poly(AIR_SHAPES[t]); ctx.fillStyle = l; dot(.5, 0, .14);
    if (t === 'awacs') { ctx.fillStyle = l; dot(-.2, 0, .55); }
    if (t === 'a10') { ctx.fillStyle = '#2a3036'; dot(-.55, .35, .22); dot(-.55, -.35, .22); }
    return;
  }
  if (HELIS.includes(t)) {
    ctx.fillStyle = b; ctx.beginPath(); ctx.ellipse(0, 0, S, S * .38, 0, 0, 7); ctx.fill(); ctx.stroke(); line(-.8, 0, -1.9, 0, .14); ctx.fillStyle = l; dot(.55, 0, .2);
    ctx.strokeStyle = 'rgba(230,230,230,.6)'; const a = NOW * .04; line(Math.cos(a) * 1.4, Math.sin(a) * 1.4, -Math.cos(a) * 1.4, -Math.sin(a) * 1.4, .08); line(Math.cos(a + 1.57) * 1.4, Math.sin(a + 1.57) * 1.4, -Math.cos(a + 1.57) * 1.4, -Math.sin(a + 1.57) * 1.4, .08); return;
  }
  if (e.dom === 'sea') {
    if (SUBS.includes(t)) { ctx.fillStyle = '#27323d'; ctx.beginPath(); ctx.ellipse(0, 0, S * 1.7, S * .45, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = b; rect(-.3, -.22, .7, .44); return; }
    const L = { carrier: 2.4, lhd: 2.3, battleship: 2.3, zumwalt: 1.9, cruiser: 2, frigate: 1.5, corvette: 1.4, patrol: 1.3, mboat: 1.1 }[t] || 1.8, Wd = t === 'carrier' || t === 'lhd' ? .9 : t === 'battleship' ? .65 : t === 'mboat' ? .35 : .55;
    ctx.fillStyle = '#8b949c'; poly([[L, 0], [L * .65, Wd], [-L * .9, Wd], [-L, Wd * .7]]);
    if (t === 'carrier' || t === 'lhd') { ctx.fillStyle = '#6d757c'; rect(-L * .85, -Wd * .8, L * 1.7, Wd * 1.6); ctx.fillStyle = b; rect(.2, Wd * .1, .55, Wd * .7); ctx.strokeStyle = '#fff'; line(-L * .8, 0, L * .7, 0, .05); ctx.strokeStyle = '#10161c'; return; }
    ctx.fillStyle = b; rect(-.5, -.25, 1, .5);
    const ta = (aim ? e.tur : e.ang) - (e.va ?? e.ang); ctx.save(); ctx.rotate(ta); ctx.fillStyle = l; dot(.8, 0, .22); line(.8, 0, 1.6, 0, .1);
    if (t === 'battleship') { dot(-.9, 0, .25); line(-.9, 0, -.1, 0, .1); }
    ctx.restore(); return;
  }
  if (e.dom === 'missile') {
    ctx.fillStyle = '#d8dde2'; rect(-1.2, -.28, 2, .56); ctx.fillStyle = b; poly([[1.8, 0], [.8, .28]]); rect(-1.2, -.7, .5, 1.4);
    if (e.flying) { ctx.fillStyle = `rgba(255,${150 + Math.random() * 90 | 0},40,.9)`; ctx.beginPath(); ctx.arc(-1.5 * S, 0, S * (.5 + Math.random() * .3), 0, 7); ctx.fill(); } return;
  }
  if (e.cls === 'inf') {
    const q = t === 'exo' ? .65 : .5;
    ctx.fillStyle = t === 'sf' || t === 'exo' ? '#2b3640' : b; dot(-.5, -.7, q); dot(.6, 0, q); dot(-.4, .75, q); ctx.fillStyle = l;
    if (t === 'exo') dot(.6, 0, .3);
    if (t === 'atteam' || t === 'manpads' || t === 'mortar') line(0, 0, 1.5, 0, t === 'mortar' ? .35 : .2);
    if (t === 'sniper') line(0, 0, 2.2, 0, .1);
    if (t === 'mgteam') line(0, 0, 1.5, 0, .14);
    if (t === 'medic') { ctx.fillStyle = '#fff'; dot(.6, 0, .34); ctx.fillStyle = '#e33'; rect(.45, -.07, .3, .14); rect(.53, -.15, .14, .3); }
    if (t === 'engineer') { ctx.fillStyle = '#ffd24a'; dot(.6, 0, .3); }
    return;
  }
  // ground vehicles
  const ta = (aim ? e.tur : e.ang) - (e.va ?? e.ang);
  if (t === 'jeep' || t === 'mrap' || t === 'recon') { ctx.fillStyle = '#10161c'; for (const [x, y] of [[-.7, -.8], [.7, -.8], [-.7, .8], [.7, .8]]) rect(x - .25, y - .15, .5, .3); ctx.fillStyle = b; rect(-1, -.65, 2, 1.3); ctx.fillStyle = l; rect(.2, -.5, .5, 1); return; }
  if (t === 'robot') { ctx.fillStyle = '#2a2f35'; for (const [x, y] of [[-.7, -.7], [.7, -.7], [-.7, .7], [.7, .7]]) rect(x - .25, y - .12, .5, .24); ctx.fillStyle = b; rect(-.8, -.45, 1.6, .9); ctx.fillStyle = '#8ff'; dot(.7, 0, .18); return; }
  ctx.fillStyle = '#2a2f35'; rect(-1, -1, 2, .35); rect(-1, .65, 2, .35); ctx.fillStyle = b; rect(-.95, -.65, 1.9, 1.3);
  if (t === 'apc') { ctx.fillStyle = l; rect(-.3, -.35, 1, .7); return; }
  if (t === 'abm') { ctx.fillStyle = l; ctx.save(); ctx.rotate(-.5); rect(-.9, -.3, 2.2, .6); ctx.restore(); return; }
  if (t === 'mlrs' || t === 'atv') { ctx.fillStyle = '#3a4250'; rect(-.9, -.55, 1.6, 1.1); ctx.fillStyle = l; for (const y of [-.35, 0, .35]) rect(-.8, y - .1, 1.5, .2); return; }
  if (t === 'mech') { ctx.fillStyle = '#2a2f35'; for (const [x, y] of [[-.6, -1], [-.6, 1], [.6, -1], [.6, 1]]) dot(x, y, .45); ctx.fillStyle = b; rect(-.85, -.65, 1.7, 1.3); ctx.save(); ctx.rotate(ta); ctx.fillStyle = l; dot(0, 0, .55); line(0, 0, 1.8, 0, .2); ctx.restore(); return; }
  if (t === 'sam' || t === 'patriot') { ctx.fillStyle = l; for (const y of [-.4, .4]) rect(-.6, y - .15, 1.5, .3); return; }
  ctx.save(); ctx.rotate(ta); ctx.fillStyle = l; dot(0, 0, t === 'tank' ? .5 : .4);
  ctx.strokeStyle = '#10161c'; line(0, 0, { arty: 2.1, howitzer: 2.3, rail: 2.9, htank: 1.9, tank: 1.7, aagun: 1.3, flame: .9 }[t] || 1.2, 0, t === 'arty' || t === 'rail' || t === 'howitzer' ? .22 : .16);
  if (t === 'aagun') { line(0, .25, 1.3, .25, .1); line(0, -.25, 1.3, -.25, .1); }
  if (t === 'laser') { ctx.fillStyle = '#8ff'; dot(.4, 0, .25); }
  if (e.flash > 0) { ctx.fillStyle = t === 'laser' ? '#f55' : t === 'flame' ? '#ff7a2a' : '#ffd24a'; dot(t === 'flame' ? 1.4 : 2, 0, t === 'flame' ? .7 : .4); }
  ctx.restore();
}
function drawStruct(e, rr) {
  S = rr; const b = BODY[e.side], l = LIGHT[e.side]; ctx.strokeStyle = '#10161c'; ctx.lineWidth = 1.5 / cam.z;
  switch (e.type) {
    case 'hq': ctx.fillStyle = '#3d444b'; rect(-1, -1, 2, 2); ctx.fillStyle = '#5a6670'; rect(-.75, -.75, 1.5, 1.5); ctx.fillStyle = b; rect(-.75, -.1, 1.5, .25);
      ctx.fillStyle = '#2a3036'; for (const [x, y] of [[-1, -1], [.8, -1], [-1, .8], [.8, .8]]) rect(x, y, .2, .2); line(.85, -.85, .85, -1.7, .06); ctx.fillStyle = b; rect(.85, -1.7, .7, .4); break;
    case 'airfield': ctx.fillStyle = '#2c3238'; rect(-1, -.3, 2, .6); ctx.strokeStyle = '#ddd'; ctx.setLineDash([S * .25, S * .2]); line(-.9, 0, .9, 0, .04); ctx.setLineDash([]); ctx.strokeStyle = '#10161c';
      ctx.fillStyle = '#6a737c'; rect(-.7, -1, .9, .55); ctx.fillStyle = b; rect(-.7, -1, .9, .15); ctx.fillStyle = '#6a737c'; rect(.5, .45, .3, .45); break;
    case 'port': ctx.fillStyle = '#6b7076'; rect(-1, -.55, 2, 1.1); ctx.fillStyle = b; rect(-1, -.55, .3, 1.1); ctx.strokeStyle = '#2a3036'; line(.2, -.55, .2, -1.1, .08); line(.2, -1.1, .9, -.7, .08); ctx.strokeStyle = '#10161c'; break;
    case 'silo': ctx.fillStyle = '#6b7076'; dot(0, 0, 1); ctx.fillStyle = '#2a3036'; dot(0, 0, .65); ctx.fillStyle = b; ctx.fillRect(-.65 * S, -.06 * S, 1.3 * S, .12 * S); ctx.strokeStyle = b; ctx.beginPath(); ctx.arc(0, 0, S * .92, 0, 7); ctx.stroke(); break;
    case 'derrick': ctx.fillStyle = e.side === 'n' ? '#8a8f94' : b; rect(-.8, .1, 1.6, .7); ctx.strokeStyle = '#2a3036'; const sw = Math.sin(NOW * .004) * .25; line(-.5, -.1, .6, -.1 + sw, .12); line(-.1, .1, -.1, -.6, .1); ctx.fillStyle = '#222'; dot(.7, -.1 + sw, .2); break;
    case 'samsite': ctx.fillStyle = '#6b6350'; dot(0, 0, 1); ctx.fillStyle = b; for (const a of [0, 1.57, 3.14, 4.71]) { ctx.save(); ctx.rotate(a + .3); rect(.1, -.15, .9, .3); ctx.restore(); } break;
    case 'town': ctx.fillStyle = e.side === 'n' ? '#9a8f7a' : b; for (const [x, y, w, h] of [[-.9, -.9, .8, .6], [.1, -.8, .8, .8], [-.8, .0, .7, .7], [.0, .2, .9, .6], [-.3, -.4, .3, .3]]) rect(x, y, w, h);
      ctx.fillStyle = '#4a4338'; rect(-.9, -.3, 1.8, .1); break;
    case 'radar': ctx.fillStyle = '#6b7076'; dot(0, 0, .9); ctx.fillStyle = b; dot(0, 0, .35); ctx.strokeStyle = '#dfe8f0'; ctx.save(); ctx.rotate(NOW * .003); line(0, 0, 1.6, 0, .1); line(1.6, -.5, 1.6, .5, .1); ctx.restore(); ctx.strokeStyle = '#10161c'; break;
    case 'artpost': ctx.fillStyle = '#6b6350'; dot(0, 0, 1); ctx.fillStyle = '#4a5058'; dot(0, 0, .6); ctx.fillStyle = b; line(0, 0, 1.5, 0, .25); break;
    case 'flak': ctx.fillStyle = '#6b6350'; dot(0, 0, 1); ctx.fillStyle = b; dot(0, 0, .5); line(0, -.2, 1.3, -.2, .12); line(0, .2, 1.3, .2, .12); break;
    case 'bunker': ctx.fillStyle = '#6b6350'; dot(0, 0, 1); ctx.fillStyle = '#4a5058'; dot(0, 0, .7); ctx.fillStyle = b; rect(.3, -.15, .7, .3); break;
  }
}
function drawShape(e, rr, selected) {
  if (e.va === undefined) e.va = e.ang;
  const d = ((e.ang - e.va + 9.42) % 6.283) - 3.1416; e.va += d * Math.min(1, FDT * 9);
  if (cam.z < .6 && !e.isS) { ctx.fillStyle = COL[e.side] + '55'; ctx.beginPath(); ctx.arc(e.x, e.y, rr * 1.5, 0, 7); ctx.fill(); } // halo so units read when zoomed out
  ctx.save(); ctx.translate(e.x, e.y);
  if (e.dom === 'air') { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(8, 12, rr, rr * .45, 0, 0, 7); ctx.fill(); }
  if (e.isS) drawStruct(e, rr); else { ctx.rotate(e.va); drawUnit(e, rr); }
  ctx.restore();
  if (e.type === 'hq') {
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(11, rr * .7)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText({ hq: 'HQ', airfield: '', port: '', silo: '' }[e.type], e.x, e.y + rr * .4);
  }
  if (e.fire > 0) { ctx.fillStyle = `rgba(255,${120 + Math.random() * 100 | 0},20,.85)`; ctx.beginPath(); ctx.arc(e.x + (Math.random() - .5) * rr, e.y - rr * .3, rr * (.35 + Math.random() * .25), 0, 7); ctx.fill(); }
  if (e.stun > 0) { ctx.fillStyle = '#8ff'; ctx.font = `bold ${Math.max(12, rr)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('⚡', e.x, e.y - rr * 1.6); }
  if (e.vet) { ctx.fillStyle = '#ffd24a'; ctx.font = `bold ${Math.max(9, rr * .7)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('▲'.repeat(e.vet), e.x, e.y + rr * 1.9); }
  if (selected) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 / cam.z; ctx.beginPath(); ctx.arc(e.x, e.y, rr * 1.3 + 3 / cam.z, 0, 7); ctx.stroke();
    const o = e.order; if (o && o.x !== undefined) { ctx.strokeStyle = 'rgba(125,255,154,.5)'; ctx.setLineDash([8 / cam.z, 6 / cam.z]); ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(o.x, o.y); ctx.stroke(); ctx.setLineDash([]); }
  }
  if (selected || e.hp < e.hpMax) {
    const w = Math.max(rr * 2, 16 / cam.z), y = e.y - rr * 1.3 - 7 / cam.z, h = 3 / cam.z;
    ctx.fillStyle = '#300'; ctx.fillRect(e.x - w / 2, y, w, h); ctx.fillStyle = e.hp / e.hpMax > .4 ? '#4f4' : '#f84'; ctx.fillRect(e.x - w / 2, y, w * Math.max(0, e.hp / e.hpMax), h);
  }
  if (e.def.inc && e.cap > 0) { ctx.strokeStyle = COL[e.capS]; ctx.lineWidth = 3 / cam.z; ctx.beginPath(); ctx.arc(e.x, e.y, rr + 8 / cam.z, -1.57, -1.57 + 6.28 * e.cap / 4); ctx.stroke(); }
}

// ---------- scene ----------
const LAYER = { sea: 1, bld: 1, land: 2, air: 4, missile: 3 };
function drawFx() {
  for (const f of sim.fx) {
    const p = 1 - f.t / f.T;
    if (f.k === 'shot') {
      const q = Math.min(1, p), lift = f.arc ? Math.sin(q * Math.PI) * 90 : 0, tq = Math.max(0, q - (f.arc ? .1 : .18));
      const hx = f.x1 + (f.x2 - f.x1) * q, hy = f.y1 + (f.y2 - f.y1) * q - lift, tx = f.x1 + (f.x2 - f.x1) * tq, ty = f.y1 + (f.y2 - f.y1) * tq - (f.arc ? Math.sin(tq * Math.PI) * 90 : 0);
      ctx.strokeStyle = f.wp === 'laser' ? '#ff4d4d' : f.wp === 'flame' ? '#ff7a2a' : f.wp === 'rail' ? '#d6c8ff' : f.wp === 'aa' || f.wp === 'amraam' ? '#8ff' : f.wp === 'naval' || f.wp === 'he' ? '#ffb347' : '#ffe27a'; ctx.lineWidth = 2.2 / cam.z; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
      if (q > .9) { ctx.fillStyle = 'rgba(255,230,150,.9)'; ctx.beginPath(); ctx.arc(f.x2, f.y2, 6 / cam.z, 0, 7); ctx.fill(); }
    } else if (f.k === 'boom') {
      const big = f.r > 200, g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * (.4 + .6 * p));
      g.addColorStop(0, `rgba(255,245,190,${(1 - p) * .95})`); g.addColorStop(.45, `rgba(255,140,40,${(1 - p) * .8})`); g.addColorStop(1, 'rgba(90,30,10,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (.4 + .6 * p), 0, 7); ctx.fill();
      if (p < .5 || big) { ctx.strokeStyle = `rgba(255,255,255,${(1 - p) * .5})`; ctx.lineWidth = 3 / cam.z; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (.2 + 1.1 * p), 0, 7); ctx.stroke(); }
    } else if (f.k === 'smoke') { ctx.globalAlpha = (1 - p) * .5; ctx.fillStyle = '#ddd'; ctx.beginPath(); ctx.arc(f.x, f.y, 5, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    else if (f.k === 'foam') { ctx.globalAlpha = (1 - p) * .55; ctx.fillStyle = '#e8f6ff'; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 + p), 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    else if (f.k === 'dust') { ctx.globalAlpha = (1 - p) * .35; ctx.fillStyle = '#b8a47c'; ctx.beginPath(); ctx.arc(f.x, f.y - p * 8, f.r * (1 + p * 1.5), 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    else if (f.k === 'jet') {
      const x = f.x1 + (f.x2 - f.x1) * p, y = f.y1 + (f.y2 - f.y1) * p;
      ctx.save(); ctx.translate(x, y); ctx.rotate(f.ang); S = 36; ctx.fillStyle = BODY[f.side]; ctx.strokeStyle = '#10161c'; ctx.lineWidth = 2 / cam.z; poly(AIR_SHAPES.b52); ctx.restore();
    }
    else if (f.k === 'emp') { ctx.strokeStyle = `rgba(120,220,255,${1 - p})`; ctx.lineWidth = 6 / cam.z; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * p, 0, 7); ctx.stroke(); }
    else if (f.k === 'burn') {
      const a = Math.min(1, f.t / 3); ctx.fillStyle = `rgba(20,20,20,${.55 * a})`; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * .9, 0, 7); ctx.fill();
      for (let i = 0; i < 3; i++) { const ph = (NOW * .0006 + i / 3) % 1; ctx.fillStyle = `rgba(60,60,60,${(1 - ph) * .45 * a})`; ctx.beginPath(); ctx.arc(f.x + Math.sin(i * 2 + NOW * .002) * f.r * .4, f.y - ph * f.r * 2.5, f.r * (.4 + ph * .6), 0, 7); ctx.fill(); }
      if (f.t > 2) { ctx.fillStyle = `rgba(255,${100 + Math.random() * 80 | 0},20,${.6 * a})`; ctx.beginPath(); ctx.arc(f.x + (Math.random() - .5) * f.r * .4, f.y, f.r * (.2 + Math.random() * .2), 0, 7); ctx.fill(); }
    }
  }
}
function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#0b1015'; ctx.fillRect(0, 0, vw, vh);
  ctx.setTransform(cam.z * dpr, 0, 0, cam.z * dpr, -cam.x * cam.z * dpr, -cam.y * cam.z * dpr);
  if (shake > 0) ctx.translate((Math.random() - .5) * shake * 30 / cam.z, (Math.random() - .5) * shake * 30 / cam.z);
  if (terr) ctx.drawImage(terr, 0, 0, W, H);
  ctx.strokeStyle = 'rgba(200,230,255,.12)'; ctx.lineWidth = 2 / cam.z; ctx.beginPath(); // drifting waves
  for (let y = 0; y < H; y += 90) { const o = (NOW * .02 + y * 3) % 120; for (let x = SEA_X0 + 20 + o % 60; x < SEA_X1 - 40; x += 120) { ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 20, y - 8, x + 40, y); } } ctx.stroke();
  if (!sim) return;
  const x0 = cam.x - 100, y0 = cam.y - 100, x1 = cam.x + vw / cam.z + 100, y1 = cam.y + vh / cam.z + 100;
  const list = sim.ents.filter(e => e.x > x0 && e.x < x1 && e.y > y0 && e.y < y1 && visible(e)).sort((a, b) => LAYER[a.dom] - LAYER[b.dom]);
  for (const e of list) {
    ctx.globalAlpha = e.isS && e.side !== 'us' && e.side !== 'n' && !e.vis ? .55 : 1;
    drawShape(e, Math.max(e.r, 6.5 / cam.z), sel.has(e.id));
  }
  ctx.globalAlpha = 1; drawFx();
  marks = marks.filter(m => (m.t -= FDT) > 0);
  for (const m of marks) { ctx.strokeStyle = m.c; ctx.lineWidth = 2.5 / cam.z; ctx.globalAlpha = m.t / .8; ctx.beginPath(); ctx.arc(m.x, m.y, 10 + (.8 - m.t) * 50, 0, 7); ctx.stroke(); } ctx.globalAlpha = 1;
  const du = drv && sim.byId(drv);
  if (du) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2 / cam.z; ctx.setLineDash([8 / cam.z, 6 / cam.z]); ctx.beginPath(); ctx.arc(du.x, du.y, du.r + 14 / cam.z, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    const [mx, my] = toWorld(mouse.x, mouse.y), q = 12 / cam.z; ctx.lineWidth = 1.5 / cam.z; ctx.beginPath(); ctx.arc(mx, my, q, 0, 7); ctx.moveTo(mx - q * 1.6, my); ctx.lineTo(mx + q * 1.6, my); ctx.moveTo(mx, my - q * 1.6); ctx.lineTo(mx, my + q * 1.6); ctx.stroke(); }
  if (sim.rally.us) { const r = sim.rally.us; ctx.strokeStyle = '#7dff9a'; ctx.lineWidth = 2 / cam.z; ctx.beginPath(); ctx.arc(r.x, r.y, 24 / cam.z, 0, 7); ctx.moveTo(r.x, r.y - 24 / cam.z); ctx.lineTo(r.x, r.y - 60 / cam.z); ctx.stroke(); }
  if (drag && drag.moved) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.strokeStyle = '#7dff9a'; ctx.lineWidth = 1; ctx.strokeRect(drag.sx, drag.sy, mouse.x - drag.sx, mouse.y - drag.sy); }
  const dk = sim.dark(); if (dk > .02) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = `rgba(6,12,34,${dk * .5})`; ctx.fillRect(0, 0, cv.width, cv.height); }
  if (flash > 0) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = `rgba(255,255,255,${flash})`; ctx.fillRect(0, 0, cv.width, cv.height); }
}
function drawMM() {
  const k = mmc.width / W; mctx.fillStyle = '#4a6a3b'; mctx.fillRect(0, 0, mmc.width, mmc.height);
  mctx.fillStyle = '#1b4a73'; mctx.fillRect(SEA_X0 * k, 0, (SEA_X1 - SEA_X0) * k, mmc.height);
  mctx.fillStyle = '#7a7d80'; for (const by of BRIDGES) mctx.fillRect(SEA_X0 * k, (by - BRIDGE_H) * k, (SEA_X1 - SEA_X0) * k, BRIDGE_H * 2 * k);
  mctx.fillStyle = 'rgba(25,60,25,.7)'; for (const f of FEATS.forests) mctx.fillRect((f.x - f.r * f.k * .6) * k, (f.y - f.r * .6) * k, f.r * f.k * 1.2 * k, f.r * 1.2 * k);
  mctx.fillStyle = 'rgba(150,135,80,.7)'; for (const f of FEATS.hills) mctx.fillRect((f.x - f.r * f.k * .6) * k, (f.y - f.r * .6) * k, f.r * f.k * 1.2 * k, f.r * 1.2 * k);
  if (sim) for (const e of sim.ents) { if (!visible(e)) continue; mctx.fillStyle = COL[e.side]; const s = e.isS ? 5 : 2.5; mctx.fillRect(e.x * k - s / 2, e.y * k - s / 2, s, s); }
  mctx.strokeStyle = '#fff'; mctx.strokeRect(cam.x * k, cam.y * k, vw / cam.z * k, vh / cam.z * k);
}

// ---------- selection & orders ----------
function pick(wx, wy, pred) {
  let best = null, bd = 1e9;
  for (const e of sim.ents) { if (!pred(e)) continue; const d = Math.hypot(e.x - wx, e.y - wy) - Math.max(e.r, 6 / cam.z); if (d < 10 / cam.z && d < bd) { bd = d; best = e; } }
  return best;
}
const mine = () => [...sel].map(i => sim.byId(i)).filter(e => e && !e.dead);
function issue(wx, wy, forceMove, run) {
  const ids = mine().filter(e => !e.isS).map(e => e.id); if (!ids.length) return;
  const foe = !forceMove && pick(wx, wy, e => e.side === 'cn' && visible(e));
  if (foe) { sim.order(ids, 'attack', foe.x, foe.y, foe.id); marks.push({ x: foe.x, y: foe.y, t: .8, c: '#ff5a4a' }); }
  else { sim.order(ids, run ? 'move' : 'amove', wx, wy); marks.push({ x: wx, y: wy, t: .8, c: run ? '#7dff9a' : '#ffd24a' }); }
}
// ---------- driving one unit by hand ----------
function driveToggle(id) {
  if (drv) { sim.release(drv); drv = null; firing = false; toast('Released: the unit guards where it stopped', 'info'); return; }
  const u = id ? sim.byId(id) : mine().length === 1 ? mine()[0] : null;
  if (!u || u.dead || u.isS || u.dom === 'missile') return toast('Select ONE unit first (click it), then press F to drive it', 'warn');
  drv = u.id; sel.clear(); sel.add(u.id); mode = null; cam.z = Math.max(cam.z, .9);
  toast('Driving ' + u.def.n.us + ': WASD move · mouse aims · hold left-click to fire · F or Esc to release', 'info');
}
function driveFrame() {
  const u = sim.byId(drv);
  if (!u || u.dead) { drv = null; firing = false; toast('The unit you were driving was destroyed', 'warn'); return; }
  const kd = k => keys[k] || keys[k.toUpperCase()], [ax, ay] = toWorld(mouse.x, mouse.y);
  sim.control(drv, (kd('d') ? 1 : 0) - (kd('a') ? 1 : 0), (kd('s') ? 1 : 0) - (kd('w') ? 1 : 0), ax, ay, firing);
  cam.x = u.x - vw / cam.z / 2; cam.y = u.y - vh / cam.z / 2; clampCam();
}
function mmWorld(ev) { const r = mmc.getBoundingClientRect(), k = W / mmc.width; return [(ev.clientX - r.left) * k, (ev.clientY - r.top) * k]; }
function attackAll() {
  if (!sim) return; const army = sim.ents.filter(e => e.side === 'us' && !e.isS && e.dom !== 'missile');
  if (!army.length) return toast('You have no army yet — buy units first', 'warn');
  sim.aiWave('us', army); const hq = sim.find('cn', 'hq'); marks.push({ x: hq.x, y: hq.y, t: .8, c: '#ff5a4a' });
  toast(`Army of ${army.length} sent to attack the enemy HQ`, 'info');
}
function fireMissiles() {
  if (!sim) return; const hq = sim.find('cn', 'hq'); const ms = sim.ents.filter(e => e.side === 'us' && e.dom === 'missile' && !e.flying && !e.order);
  if (!ms.length) return toast('No missiles ready — build some in the Missiles tab', 'warn');
  ms.forEach(m => m.order = { k: 'strike', x: hq.x, y: hq.y, target: hq.id }); toast(`${ms.length} missile(s) launched at the enemy HQ!`, 'info');
}

cv.addEventListener('contextmenu', e => e.preventDefault());
mmc.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('mousedown', e => {
  if (!sim) return; const [wx, wy] = toWorld(e.clientX, e.clientY);
  if (mode && mode.startsWith('power:')) { // targeting a support power: left click fires it, right click cancels
    if (e.button === 0) { const k = mode.slice(6); if (sim.power('us', k, wx, wy)) { marks.push({ x: wx, y: wy, t: .8, c: '#ffd24a' }); toast(POWERS[k].n + ' called in', 'info'); } else toast('Not ready yet, or not enough money', 'warn'); }
    mode = null; return;
  }
  if (drv) { if (e.button === 0) firing = true; return; }
  if (e.button === 2) { mode = null; issue(wx, wy, false, e.shiftKey); return; }
  if (mode === 'rally') { sim.setRally('us', wx, wy); marks.push({ x: wx, y: wy, t: 1.2, c: '#7dff9a' }); toast('Rally point set: new units walk there', 'info'); mode = null; return; }
  if (mode === 'amove') { const ids = mine().filter(u => !u.isS).map(u => u.id); sim.order(ids, 'amove', wx, wy); marks.push({ x: wx, y: wy, t: .8, c: '#ffd24a' }); mode = null; return; }
  drag = { sx: e.clientX, sy: e.clientY, moved: false };
});
addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; if (drag && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true; });
addEventListener('mouseup', e => {
  if (e.button === 0) firing = false;
  if (!drag || !sim) return; const d = drag; drag = null; if (e.button !== 0) return;
  if (!e.shiftKey) sel.clear();
  if (d.moved) {
    const [ax, ay] = toWorld(d.sx, d.sy), [bx, by] = toWorld(e.clientX, e.clientY);
    for (const u of sim.ents) if (u.side === 'us' && !u.isS && u.x > Math.min(ax, bx) && u.x < Math.max(ax, bx) && u.y > Math.min(ay, by) && u.y < Math.max(ay, by)) sel.add(u.id);
  } else { const [wx, wy] = toWorld(e.clientX, e.clientY), u = pick(wx, wy, t => t.side === 'us'); if (u) { sel.add(u.id); if (e.detail === 2 && sel.size === 1) driveToggle(u.id); } }
});
cv.addEventListener('wheel', e => {
  e.preventDefault(); const [wx, wy] = toWorld(e.clientX, e.clientY);
  cam.z *= Math.exp(-e.deltaY * .001); clampCam(); cam.x = wx - e.clientX / cam.z; cam.y = wy - e.clientY / cam.z; clampCam();
}, { passive: false });
let mmDown = false;
mmc.addEventListener('mousedown', e => {
  if (!sim) return; const [wx, wy] = mmWorld(e);
  if (e.button === 2) { issue(wx, wy, true, e.shiftKey); return; }
  mmDown = true; cam.x = wx - vw / cam.z / 2; cam.y = wy - vh / cam.z / 2; clampCam();
});
mmc.addEventListener('mousemove', e => { if (mmDown) { const [wx, wy] = mmWorld(e); cam.x = wx - vw / cam.z / 2; cam.y = wy - vh / cam.z / 2; clampCam(); } });
addEventListener('mouseup', () => mmDown = false);

addEventListener('keydown', e => {
  keys[e.key] = true; if (!sim) return;
  const k = e.key.toLowerCase();
  if (k === 'f') driveToggle();
  else if (drv && e.key === 'Escape') driveToggle();
  else if (drv && 'wasd'.includes(k)) e.preventDefault(); // WASD belong to the unit you are driving (A / S are not hotkeys then)
  else if (k === 'a') mode = 'amove';
  else if (k === 's') sim.order(mine().map(u => u.id), 'stop');
  else if (k === 'r') { if (e.shiftKey) { sim.setRally('us'); toast('Rally point cleared: new units wait at the factory', 'info'); } else keydownR(); }
  else if (k === 'e') selectArmy();
  else if (k === 'm') toggleMap();
  else if (k === 'v') toggleFog();
  else if (k === 'z') armPower('airstrike'); else if (k === 'x') armPower('emp'); else if (k === 'c') armPower('barrage');
  else if (k === ' ') { paused = !paused; e.preventDefault(); }
  else if (k === '+' || k === '=') speed = Math.min(8, speed * 2);
  else if (k === '-') speed = Math.max(.5, speed / 2);
  else if ('1234'.includes(k) && k) { tab = TABS[+k - 1][0]; buildList(); }
  else if (e.key.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => delete keys[e.key]);
addEventListener('resize', resize);
function keydownR() { mode = 'rally'; toast('Rally point: click the map (Shift+R clears it)', 'info'); }
function armPower(k) { if (!sim) return; mode = 'power:' + k; toast(`${POWERS[k].n}: click the map to target it (right-click cancels)`, 'info'); }
function toggleFog() { fogOn = !fogOn; toast(fogOn ? 'Fog of war ON: you only see what your units see' : 'Fog of war OFF: whole battlefield visible', 'info'); }
let zoomedOut = true;
function toggleMap() {
  if (zoomedOut) { const hq = sim && sim.find('us', 'hq'); cam.z = .6; if (hq) { cam.x = hq.x - 400; cam.y = hq.y - vh / cam.z / 2; } clampCam(); } else wholeMap();
  zoomedOut = !zoomedOut;
}
function selectArmy() { sel.clear(); sim.ents.forEach(u => { if (u.side === 'us' && !u.isS && u.dom !== 'missile') sel.add(u.id); }); }

// ---------- UI ----------
function buildTabs() {
  $('tabs').innerHTML = TABS.map(([id, n], i) => `<button data-t="${id}">${i + 1} ${n}</button>`).join('');
  $('tabs').onclick = e => { const t = e.target.dataset.t; if (t) { tab = t; buildList(); } };
  $('bAtk').onclick = attackAll; $('bMsl').onclick = fireMissiles; $('bSel').onclick = () => sim && selectArmy(); $('bDrive').onclick = () => sim && driveToggle(); $('bRally').onclick = () => sim && keydownR();
  $('bMap').onclick = () => sim && toggleMap(); $('bFog').onclick = toggleFog;
  document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => armPower(b.dataset.p));
}
function buildList() {
  [...$('tabs').children].forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  $('list').innerHTML = Object.values(UNITS).filter(u => u.dom === tab).map(u => {
    const hits = Object.keys(MULT[u.wp]).join(' ');
    return `<button class="ub" data-id="${u.id}"><span class="c">$${u.cost}</span><b>${u.n.us}</b><small>HP ${u.hp} · ${u.rng ? 'range ' + u.rng + ' · ' : ''}${u.wp} → ${hits}</small><span class="q" style="display:none"></span></button>`;
  }).join('');
  $('list').onclick = e => { const b = e.target.closest('.ub'); if (!b || !sim) return; let n = 0; for (let i = 0; i < (e.shiftKey ? 5 : 1); i++) if (sim.buy('us', b.dataset.id)) n++; if (!n) toast('Cannot buy: not enough money, or the factory is gone', 'warn'); };
}
function updateUI() {
  if (!sim) return;
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  $('money').textContent = Math.floor(sim.money.us); $('inc').textContent = `+${sim.inc.us.toFixed(0)}/s`;
  $('clock').textContent = fmt(sim.t) + (sim.dark() > .5 ? ' 🌙' : ' ☀'); $('der').textContent = sim.ents.filter(e => e.def.inc && e.side === 'us').length + '/' + sim.ents.filter(e => e.def.inc).length;
  $('bFog').textContent = 'Fog: ' + (fogOn ? 'ON' : 'off') + ' (V)';
  document.querySelectorAll('[data-p]').forEach(b => {
    const P = POWERS[b.dataset.p], cd = (sim.pw.us[b.dataset.p] || 0) - sim.t;
    b.querySelector('small').textContent = cd > 0 ? Math.ceil(cd) + 's' : '$' + P.cost; b.classList.toggle('no', cd > 0 || sim.money.us < P.cost); b.classList.toggle('on', mode === 'power:' + b.dataset.p);
  });
  $('cnt').textContent = sim.ents.filter(e => e.side === 'us' && !e.isS && e.dom !== 'missile').length + '/' + CAP;
  $('spd').textContent = speed + 'x'; $('paused').style.display = paused && !$('ov').style.display ? 'block' : 'none';
  const fac = TABS.find(t => t[0] === tab)[2], f = sim.find('us', fac), q = sim.q.us[fac];
  $('fac').innerHTML = f ? `<b>${FAC_NAME[fac]}</b> online${q.length ? ` — building ${UNITS[q[0].id].n.us} (${Math.max(0, Math.ceil(q[0].t))}s), ${q.length} queued` : ''}`
    : `<b style="color:#ff8a7a">${FAC_NAME[fac]} destroyed — production halted</b>`;
  for (const b of $('list').children) {
    const u = UNITS[b.dataset.id], n = q.filter(x => x.id === u.id).length;
    b.classList.toggle('no', !f || sim.money.us < u.cost); const qq = b.querySelector('.q'); qq.style.display = n ? '' : 'none'; qq.textContent = n;
  }
  const m = mine(), cnt = {}; m.forEach(u => cnt[u.def.n.us] = (cnt[u.def.n.us] || 0) + 1);
  const army = sim.ents.filter(e => e.side === 'us' && !e.isS && e.dom !== 'missile').length;
  $('bDrive').textContent = drv ? '🎮 Release (F)' : '🎮 Drive unit (F)'; $('bDrive').classList.toggle('on', !!drv);
  $('info').innerHTML = drv ? '<b>Driving:</b> WASD move · aim with the mouse · hold left-click to fire · F or Esc to release' : m.length ? `<b>Selected ${m.length}</b>: ` + Object.entries(cnt).map(([n, c]) => `${n}×${c}`).join(', ') + (m.some(u => u.dom === 'missile') ? '<br>Right-click a target to launch the missile.' : m.length === 1 ? '<br>Press <b>F</b> (or double-click it) to drive it yourself.' : '')
    : (mode === 'amove' ? '<b>Attack-move:</b> click the target area' : `You have <b>${army}</b> units. New units wait at the factory: drag a box around them and right-click where to go (or press <b>R</b> to set a rally point).`);
  for (const ev of sim.ev.splice(0)) if (ev.side === 'us') toast(ev.msg, ev.kind);
  if (sim.winner) endGame();
}
function toast(msg, kind) { const d = document.createElement('div'); d.className = 't ' + kind; d.textContent = msg; $('toasts').appendChild(d); setTimeout(() => d.remove(), 4500); while ($('toasts').children.length > 4) $('toasts').firstChild.remove(); }
function endGame() {
  if ($('ov').dataset.over) return; $('ov').dataset.over = 1; const win = sim.winner === 'us';
  $('ov').style.display = 'flex';
  $('ov').innerHTML = `<div class="m box"><div class="r" style="color:${win ? '#7dff9a' : '#ff6a5a'}">${win ? 'VICTORY' : 'DEFEAT'}</div><p>${win ? "China's headquarters has fallen. The war is won." : 'Washington has fallen. The war is lost.'}</p><p>Time ${$('clock').textContent} · you lost ${sim.lost.us}, they lost ${sim.lost.cn}</p><button onclick="location.reload()">Play again</button></div>`;
}

// ---------- main loop ----------
$('ov').onclick = e => {
  const d = e.target.dataset.d; if (!d) return;
  ac = new (window.AudioContext || window.webkitAudioContext)();
  const spec = !!e.target.dataset.spec; // spectator: watch the two AIs fight
  sim = new Sim({ diff: +d, seed: Date.now() % 100000, aiUs: spec }); paused = false; $('ov').style.display = 'none';
  wholeMap(); zoomedOut = true;
  toast(spec ? 'Spectating: the whole battlefield is shown. Scroll to zoom in, speed up with +' : 'You are BLUE (west). Buy units, drag a box around them, right-click where they go. Select one and press F to drive it. M zooms to your base.', 'info');
};
let prev = performance.now(), uiT = 0;
function frame(now) {
  const dt = Math.min(.05, (now - prev) / 1000); prev = now; NOW = now; FDT = dt;
  const pan = 1500 / cam.z * dt;
  if (keys.ArrowLeft) cam.x -= pan; if (keys.ArrowRight) cam.x += pan; if (keys.ArrowUp) cam.y -= pan; if (keys.ArrowDown) cam.y += pan; clampCam();
  if (sim && drv && !paused && !sim.winner) driveFrame();
  if (sim && !paused && !sim.winner) { const n = Math.ceil(speed); for (let i = 0; i < n; i++) sim.step(dt * speed / n); }
  if (sim) for (const s of sim.snd.splice(0)) { if (s === 'nuke') { flash = .9; shake = 1; } if (s === 'shot' && now - lastSnd < 60) continue; lastSnd = now; sfx(s); }
  shake = Math.max(0, shake - dt * 1.2); flash = Math.max(0, flash - dt * 1.5);
  draw(); drawMM();
  if ((uiT -= dt) <= 0) { uiT = .12; updateUI(); }
  requestAnimationFrame(frame);
}
terr = buildTerrain(); buildTabs(); buildList(); resize(); requestAnimationFrame(frame);

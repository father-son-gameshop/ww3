// data.js — all game content. To add a unit, add one U(...) row.
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 9600 x 5400: 9x the area of the first version. A sea runs down the middle, crossed by three bridges.
const W = 9600, H = 5400, SEA_X0 = 4200, SEA_X1 = 5400, BRIDGES = [1400, 2700, 4000], BRIDGE_H = 100;
const bridgeNear = y => BRIDGES.reduce((b, v) => Math.abs(v - y) < Math.abs(b - y) ? v : b);
const onBridge = y => BRIDGES.some(b => Math.abs(y - b) <= BRIDGE_H);

// Terrain, the same every game: forests (cover, slow vehicles), hills (high ground, slow), towns (capturable income).
// TER is a coarse grid, 0 = open, 1 = forest, 2 = hill. Read with terAt(x, y).
const TCELL = 80, TW = Math.ceil(W / TCELL), TH = Math.ceil(H / TCELL), TER = new Uint8Array(TW * TH);
const terAt = (x, y) => TER[Math.max(0, Math.min(TH - 1, (y / TCELL) | 0)) * TW + Math.max(0, Math.min(TW - 1, (x / TCELL) | 0))];
const FEATS = { forests: [], hills: [] };
(function () {
  const R = mulberry32(99), clear = (x, y, r) => (x + r > SEA_X0 - 80 && x - r < SEA_X1 + 80) || ((x < 1500 || x > W - 1500) && Math.abs(y - H / 2) < 1500);
  const stamp = (list, kind, n, r0, r1) => { for (let i = 0; i < n; i++) {
    const f = { x: R() * W, y: R() * H, r: r0 + R() * (r1 - r0), k: 1 + R() * .5 }; if (clear(f.x, f.y, f.r)) continue; list.push(f);
    for (let cy = Math.max(0, ((f.y - f.r) / TCELL) | 0); cy < Math.min(TH, (f.y + f.r) / TCELL + 1); cy++) for (let cx = Math.max(0, ((f.x - f.r * f.k) / TCELL) | 0); cx < Math.min(TW, (f.x + f.r * f.k) / TCELL + 1); cx++)
      if (Math.hypot((cx * TCELL - f.x) / f.k, cy * TCELL - f.y) < f.r) TER[cy * TW + cx] = kind;
  } };
  stamp(FEATS.forests, 1, 220, 120, 300); stamp(FEATS.hills, 2, 70, 180, 420);
})();

// damage multiplier: weapon -> target class. Missing = cannot hit.
const MULT = {
  small:   { inf: 1, veh: .25, air: .1, ship: .1, bld: .2 },
  cannon:  { inf: .7, veh: 1, ship: .6, bld: .8 },
  atgm:    { inf: .3, veh: 1.6, air: .4, ship: .8, bld: .6 },
  aa:      { air: 1.5, msl: 2 },
  amraam:  { air: 1.5 },
  he:      { inf: 1.4, veh: .8, ship: .5, bld: 1 },
  bomb:    { inf: 1.2, veh: 1, ship: .7, bld: 1.8 },
  torp:    { ship: 2, bld: .2 },
  naval:   { inf: 1, veh: .8, ship: 1, bld: 1.2 },
  missile: { inf: 1, veh: 1, ship: 1.3, bld: 2 },
  nuke:    { inf: 1, veh: 1, ship: 1, bld: 1, air: .5 },
  sniper:  { inf: 3, veh: .1, bld: .05 },
  laser:   { air: 1.2, msl: 3, inf: .6, veh: .25 },   // never misses
  abm:     { msl: 5, air: .7 },                       // anti-ballistic interceptor
  rail:    { inf: 1, veh: 2, ship: 2, bld: 2 },       // electromagnetic railgun
  flame:   { inf: 2.5, veh: .4, bld: .9, ship: .2 },  // flamethrower: cooks infantry at point-blank range
  harm:    { bld: 2.5, veh: .5, inf: .3 },            // anti-radiation missile: hunts SAM sites and air-defence vehicles
  cluster: { inf: 2.2, veh: .7, bld: .5, ship: .5 },  // cluster warhead: huge area, light damage
  pen:     { bld: 3, veh: .6, ship: .6, inf: .5 },    // bunker buster: only really good against buildings
};

const UNITS = {};
// id, name US, name CN, domain, class, factory, cost, build secs, hp, speed, range, dmg, cooldown, weapon, splash, radius
function U(id, nu, nc, dom, cls, fac, cost, t, hp, spd, rng, dmg, cd, wp, spl, r, ext) {
  UNITS[id] = { id, n: { us: nu, cn: nc }, dom, cls, fac, cost, t, hp, spd, rng, dmg, cd, wp, spl, r, sight: Math.max(rng + 100, 320), ...ext };
  if (dom === "land" || dom === "sea") UNITS[id].spd = spd * 1.6; // the map is big: ground and sea units move faster
}
// secondary weapon, fires on its own target: W2(unit, weapon, damage, cooldown, range, splash)
const W2 = (id, wp, dmg, cd, rng, spl = 0) => { UNITS[id].w2 = { wp, dmg, cd, rng, spl }; };
// land (HQ)
U('rifle',   'Rifle Squad',   'PLA Infantry',   'land', 'inf', 'hq',  50,  3,  60, 45, 110,  7, .7, 'small',  0, 8);
U('atteam',  'Javelin Team',  'HJ-12 Team',     'land', 'inf', 'hq',  90,  4,  70, 40, 230, 45, 2.5,'atgm',   0, 8);
U('manpads', 'Stinger Team',  'QW-18 Team',     'land', 'inf', 'hq', 100,  4,  60, 40, 280, 30, 1.8,'aa',     0, 8);
U('sf',      'Delta Force',   'Special Forces', 'land', 'inf', 'hq', 180,  6, 100, 60, 150, 14, .5, 'small',  0, 8);
U('jeep',    'Humvee',        'Dongfeng Jeep',  'land', 'veh', 'hq', 100,  4, 110,115, 140,  9, .35,'small',  0, 11);
U('apc',     'Stryker APC',   'ZBL-08 APC',     'land', 'veh', 'hq', 160,  6, 240, 85, 150, 10, .4, 'small',  0, 13);
U('ifv',     'Bradley IFV',   'ZBD-04 IFV',     'land', 'veh', 'hq', 240,  8, 300, 80, 300, 22, .8, 'cannon', 0, 14);
U('tank',    'M1 Abrams',     'Type 99A',       'land', 'veh', 'hq', 400, 12, 550, 60, 330, 60, 1.4,'cannon',14, 16);
U('arty',    'M109 Paladin',  'PLZ-05',         'land', 'veh', 'hq', 450, 10, 260, 45, 560, 48, 3,  'he',    70, 14);
U('mlrs',    'M270 MLRS',     'PHL-16 MLRS',    'land', 'veh', 'hq', 700, 14, 300, 50, 700, 90, 4.5,'he',   120, 15);
U('sam',     'Avenger SAM',   'HQ-17 SAM',      'land', 'veh', 'hq', 350,  8, 280, 65, 420, 70, 1.2,'aa',     0, 14);
// air (Airfield)
U('drone',   'MQ-9 Reaper',   'Wing Loong',     'air',  'air', 'airfield', 350,  8, 150,130, 280, 40, 1.6,'atgm',   0, 12);
U('fighter', 'F-22 Raptor',   'J-20',           'air',  'air', 'airfield', 800, 14, 350,260, 420, 55, 1,  'amraam', 0, 14);
U('strike',  'F-15E Strike Eagle','J-16',       'air',  'air', 'airfield', 900, 15, 400,230, 380, 40, .8, 'atgm',   0, 15);
U('heli',    'AH-64 Apache',  'Z-10',           'air',  'air', 'airfield', 700, 12, 380,140, 320, 35, .6, 'atgm',   0, 15);
U('gunship', 'AC-130 Spectre','Y-9 Gunship',    'air',  'air', 'airfield', 900, 16, 700,150, 360, 16, .25,'cannon', 0, 20);
U('bomber',  'B-2 Spirit',    'H-20',           'air',  'air', 'airfield',1500, 24, 500,200,  40,260, 2,  'bomb', 110, 22);
U('b52',     'B-52 Stratofortress','H-6K',      'air',  'air', 'airfield',1100, 20, 650,160,  40,200, 1.5,'bomb', 150, 24);
// sea (Naval Yard)
U('patrol',  'Patrol Boat',   'Type 022',       'sea',  'ship','port',  250,  6,  280, 95, 360, 16, .5, 'cannon', 0, 18);
U('destroyer','Arleigh Burke','Type 052D',      'sea',  'ship','port',  900, 14, 1100, 60, 600, 70, 1.2,'naval', 30, 26);
U('cruiser', 'Ticonderoga',   'Type 055',       'sea',  'ship','port', 1400, 20, 1700, 55, 780, 95, 1.2,'naval', 45, 30);
U('sub',     'Virginia Sub',  'Type 093 Sub',   'sea',  'ship','port', 1000, 16,  800, 55, 480,120, 2.5,'torp',   0, 24);
U('carrier', 'Nimitz Carrier','Fujian Carrier', 'sea',  'ship','port', 3000, 40, 4000, 35, 820, 60, .8, 'missile',60, 44);
// missiles (Silo): launched by selecting + right-click
U('cruise',  'Tomahawk',      'CJ-10',          'missile','msl','silo', 200,  6,  20,380, 0, 220, 0, 'missile',100, 6);
U('ballistic','ATACMS',       'DF-15',          'missile','msl','silo', 450, 10,  30,520, 0, 500, 0, 'missile',160, 6);
U('hyper',   'Hypersonic Glide','DF-17',        'missile','msl','silo', 800, 14,  40,1100,0, 700, 0, 'missile',130, 6);
U('nuke',    'Tactical Nuke', 'DF-31 Nuke',     'missile','msl','silo',3500, 40,  60,450, 0,5000, 0, 'nuke',  420, 8);

// ---- World War III hardware: near-future and experimental systems ----
U('sniper',  'Sniper Team',   'Sniper Team',    'land', 'inf', 'hq', 140,  5,  70, 40, 430, 95, 3.2,'sniper', 0, 8);
U('mortar',  'Mortar Team',   'PP-87 Mortar',   'land', 'inf', 'hq', 120,  5,  70, 38, 380, 40, 2.2,'he',    45, 8);
U('exo',     'Exo-Trooper',   'PLA Exo-Soldier','land', 'inf', 'hq', 320,  7, 240, 80, 200, 16, .4, 'small',  0, 9);
U('robot',   'Combat Robot',  'Wolf UGV',       'land', 'veh', 'hq', 300,  6, 380,100, 260, 18, .2, 'small',  0, 11);
U('ltank',   'Stryker MGS',   'ZTQ-15 Light Tank','land','veh','hq', 280,  7, 350, 90, 300, 40, 1.1,'cannon', 0, 13);
U('htank',   'M1A3 Abrams X', 'Type 100 MBT',   'land', 'veh', 'hq', 800, 16,1000, 58, 380, 95, 1.5,'cannon',20, 17);
U('atv',     'Spike Tank Hunter','HJ-10 Tank Hunter','land','veh','hq',500, 9, 260, 70, 600,130, 4,  'atgm',   0, 14);
U('aagun',   'SPAAG Flak Tank','PGZ-09 SPAAG',  'land', 'veh', 'hq', 380,  8, 300, 65, 360, 14, .13,'aa',     0, 14);
U('laser',   'Laser Defense Vehicle','LW-30 Laser','land','veh','hq', 900, 12, 300, 55, 480, 22, .1, 'laser',  0, 15);
U('abm',     'THAAD ABM Launcher','HQ-29 ABM',  'land', 'veh', 'hq',1200, 14, 350, 45, 950,200, 3,  'abm',    0, 16);
U('rail',    'Railgun Artillery','Type 08 Railgun','land','veh','hq',1600, 18, 320, 40,1100,420, 6,  'rail',   30, 15);
U('a10',     'A-10 Warthog',  'JH-7 Attacker',  'air',  'air', 'airfield', 750, 12, 700,170, 260, 26, .12,'cannon', 0, 16);
U('f47',     'F-47 Sixth-Gen Fighter','J-36 Sixth-Gen','air','air','airfield',1700, 20, 500,320, 520, 90, .9,'amraam', 0, 15);
U('kamikaze','Switchblade Swarm','Harpy Swarm', 'air',  'air', 'airfield', 120,  3,  40,230,  30,150, 3,  'he',    60, 9, { suicide: true });
U('awacs',   'E-7 AWACS',     'KJ-500 AWACS',   'air',  'air', 'airfield',1000, 16, 500,140,   0,  0, 1,  'small',  0, 24, { sight: 1200 });
U('frigate', 'Frigate',       'Type 054A',      'sea',  'ship','port',  500,  9, 550, 75, 520, 30, .8, 'naval',  0, 20);
U('battleship','Railgun Battleship','Type 076 Dreadnought','sea','ship','port',2600, 30,3500, 40,1100,260, 4,'rail',50, 36);
U('orbital', 'Orbital Strike','Orbital Strike', 'missile','msl','silo',2500, 30,  60,1500, 0,1800, 0, 'missile',220, 7);
// ---- round 3: more of everything. heal: {amt per second, classes it mends, range} ----
// ground
U('engineer','Combat Engineer','PLA Sapper',        'land', 'inf', 'hq', 120,  5,  70, 42,  90,  5, .7, 'small',  0, 8,  { heal: { amt: 28, cls: ['veh', 'bld'], range: 160 } });
U('medic',   'Field Medic',   'PLA Medic',          'land', 'inf', 'hq', 100,  4,  60, 45,   0,  0, 1,  'small',  0, 8,  { heal: { amt: 22, cls: ['inf'], range: 170 } });
U('mgteam',  'M240 MG Team',  'QJY-88 MG Team',     'land', 'inf', 'hq', 110,  4,  65, 36, 330, 11, .16,'small',  0, 8);
U('recon',   'LAV-25 Recon',  'ZBL-08 Recon',       'land', 'veh', 'hq', 180,  5, 200,120, 220, 12, .3, 'small',  0, 12, { sight: 1000 });
U('mrap',    'MRAP',          'CS/VP-3 MRAP',       'land', 'veh', 'hq', 200,  5, 380, 95, 160, 14, .3, 'small',  0, 13);
U('howitzer','M777 Howitzer', 'PLL-01 Howitzer',    'land', 'veh', 'hq', 600, 12, 180, 30, 900, 70, 4,  'he',    90, 13);
U('flame',   'Flame Tank',    'Type 63 Flame Tank', 'land', 'veh', 'hq', 450, 10, 520, 55, 150, 12, .1, 'flame',  0, 15);
U('patriot', 'Patriot SAM',   'HQ-9 SAM',           'land', 'veh', 'hq', 900, 12, 300, 45, 850,120, 2,  'aa',     0, 15);
U('mech',    'Combat Walker', 'Titan Walker',       'land', 'veh', 'hq',1300, 16,1500, 70, 330, 50, .6, 'cannon', 0, 20);
// air
U('f35',     'F-35 Lightning II','J-35',            'air',  'air', 'airfield',1100, 16, 420,270, 400, 45, .9, 'atgm',   0, 14);
U('f18',     'F/A-18 Super Hornet','J-15',          'air',  'air', 'airfield', 700, 12, 330,250, 380, 40, .9, 'amraam', 0, 14);
U('f15c',    'F-15C Eagle',   'J-11B',              'air',  'air', 'airfield', 500, 10, 300,270, 400, 42, 1,  'amraam', 0, 15);
U('b1',      'B-1B Lancer',   'H-6N Bomber',        'air',  'air', 'airfield',1300, 22, 450,300,  40,230, 1.2,'bomb',  120, 22);
U('ucav',    'XQ-58 Valkyrie','GJ-11 Sharp Sword',  'air',  'air', 'airfield', 450,  8, 120,240, 300, 50, 1.4,'atgm',   0, 11);
U('growler', 'EA-18G Growler (SEAD)','J-16D (SEAD)','air', 'air', 'airfield', 800, 12, 330,240, 520,130, 3,  'harm',   0, 15);
U('kiowa',   'OH-58 Kiowa Scout','Z-19 Scout',      'air',  'air', 'airfield', 300,  6, 160,150, 250, 10, .2, 'small',  0, 11, { sight: 900 });
// sea
U('corvette','Freedom LCS',   'Type 056 Corvette',  'sea',  'ship','port', 350,  7, 400,100, 450, 25, .7, 'naval',  0, 18);
U('mboat',   'Fast Missile Boat','Type 022 Missile Boat','sea','ship','port',450, 7, 220,120, 650, 90, 3.5,'missile',40, 15);
U('zumwalt', 'Zumwalt Stealth Destroyer','Type 055B','sea', 'ship','port',1700, 22,1500, 60, 900,120, 2,  'naval',  50, 28);
U('asub',    'Seawolf Attack Sub','Type 095 Sub',   'sea',  'ship','port',1500, 20,1000, 65, 560,180, 2.2,'torp',   0, 24);
U('ssgn',    'Ohio Missile Sub','Type 094 Missile Sub','sea','ship','port',2200, 26,1200, 45,1500,300, 7,  'missile',110, 28);
U('lhd',     'Amphibious Assault Ship','Type 075 LHD','sea','ship','port',1800, 24,2600, 45, 450, 40, .8, 'missile',40, 36);
// missiles
U('cluster', 'Cluster Tomahawk','CJ-10K Cluster',   'missile','msl','silo', 300,  8,  20,380, 0, 120, 0, 'cluster',260, 6);
U('bbuster', 'Bunker Buster', 'DF-21 Penetrator',   'missile','msl','silo', 900, 14,  30,700, 0,1400, 0, 'pen',    90, 7);
W2('mech', 'small', 10, .1, 200);       W2('f35', 'amraam', 45, 1.2, 420);
W2('f18', 'atgm', 30, 2, 350);          W2('zumwalt', 'aa', 60, 1.5, 700);
W2('lhd', 'aa', 50, .8, 600);
W2('tank', 'small', 6, .2, 170);       W2('htank', 'small', 8, .2, 190);
W2('ifv', 'atgm', 50, 4, 450);          W2('robot', 'atgm', 40, 5, 300);
W2('destroyer', 'aa', 60, 1.5, 600);    W2('cruiser', 'aa', 70, 1.2, 800);
W2('frigate', 'aa', 45, 1.5, 480);      W2('battleship', 'aa', 60, 1, 700);
W2('carrier', 'aa', 40, .5, 600);       W2('strike', 'amraam', 45, 1.2, 380);
W2('f47', 'atgm', 45, 1.5, 450);        W2('heli', 'small', 8, .15, 200);
W2('gunship', 'he', 60, 3, 400, 40);    W2('a10', 'atgm', 40, 2.5, 400);

const STRUCTS = {
  hq:       { n: 'Headquarters', hp: 4000, r: 50, sight: 450, dmg: 0 },
  airfield: { n: 'Airfield',     hp: 1800, r: 44, sight: 380, dmg: 0 },
  port:     { n: 'Naval Yard',   hp: 1800, r: 40, sight: 380, dmg: 0 },
  silo:     { n: 'Missile Silo', hp: 1800, r: 36, sight: 380, dmg: 0 },
  derrick:  { n: 'Oil Derrick',  hp: 900,  r: 28, sight: 300, dmg: 0, inc: 10 },
  town:     { n: 'Town',         hp: 800,  r: 34, sight: 300, dmg: 0, inc: 6 },
  radar:    { n: 'Radar Station',hp: 600,  r: 26, sight: 1400, dmg: 0 },
  artpost:  { n: 'Artillery Post', hp: 700, r: 26, sight: 800, wp: 'he',    rng: 760, dmg: 50, cd: 3,   spl: 70 },
  flak:     { n: 'Flak Tower',   hp: 500,  r: 22, sight: 560, wp: 'aa',     rng: 520, dmg: 20, cd: .15, spl: 0 },
  samsite:  { n: 'SAM Site',     hp: 700,  r: 24, sight: 520, wp: 'aa',     rng: 480, dmg: 70, cd: 1.1, spl: 0 },
  bunker:   { n: 'Bunker',       hp: 900,  r: 26, sight: 420, wp: 'cannon', rng: 360, dmg: 30, cd: .7,  spl: 0 },
};

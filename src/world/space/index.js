import * as THREE from 'three';
import { G } from '../../core/shaderlib.js';
import { O as TO } from '../terrain.js';
import { layout, makeMap, terrainTile, makeUniforms, createFrame, EARTH_W, KM } from './common.js';
import { createBackdrop } from './backdrop.js';
import { createStars } from './stars.js';
import { createBodies } from './bodies.js';
import { createRocks } from './rocks.js';
import { createDust } from './dust.js';
import { createGlow } from './glow.js';
import { createGround, radiusAt, hollowAt, lakeRadius } from './surface.js';
import { createLava, riverSpots, createFlow } from './rivers.js';
import { createVehicles } from './vehicles.js';
import { createHole } from './hole.js';
import { createSights } from './sights.js';
import { createWake } from './wake.js';
import { createPlume } from './plume.js';
import { createBramble } from './bramble.js';
import { GIANTS } from '../../game/giants.js';
import { createGuide } from './guide.js';
import { createFauna, MINIS } from './fauna.js';
import { createWampo, SHELL, DOG_SIZE } from './wampo.js';
import { pondFrame } from './ponds.js';
import { reachyBalls } from './reachy.js';

const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const wrapE = (v) => v - EARTH_W * Math.floor((v + EARTH_W * 0.5) / EARTH_W);   // into one period of the Earth, around 0
const EARTH_R = 600000;   // the Earth's radius once its curve is full (main.js: uCurve = 1 / (2 * 600 km) above 12 km)
// In a world's frame the ball's ground under the duck is at y = Y0, and y - Y0 is the height above it. Y0 is well
// above the game's sea level (0): the deepest hollow (150 m, on the Cheese Moon) stays far above it.
export const Y0 = 256;
const DEEP = 131072;      // far from everything, the game's height is brought down by whole steps of this (metres)

export function createSpace(ctx) {
  const { Q, scene } = ctx;
  const t0 = performance.now();
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const L = layout(), U = makeUniforms(L), F = createFrame();
  U.uMap.value = makeMap();
  // spheres the duck bounces off, in the game's coordinates: the worlds and the giant, then the boulders and the
  // nearest ring rocks (rocks.js)
  // (after them: the giant Reachy Mini, a few dozen balls, and the shell of cloud round Lake Wampo while it is closed)
  const wampoB = L.worlds.find((w) => w.id === 'wampo'), shellBall = { c: wampoB.c, r: wampoB.r + SHELL };
  const reachyB = reachyBalls(L.reachy);
  const balls = [...L.worlds, L.giant, ...reachyB, shellBall];
  const bodies = balls.map((B) => ({ x: B.c.x, y: B.c.y, z: B.c.z, r: B.r }));
  const camUni = { uCR: { value: new THREE.Vector3() }, uCU: { value: new THREE.Vector3() }, uCF: { value: new THREE.Vector3() } };
  const backdrop = createBackdrop({ Q, camU: camUni }, U, terrainTile(Q.tier > 1 ? 1 : 4));
  const stars = createStars(ctx, U, L);
  const big = createBodies(ctx, U, L);
  const rocks = createRocks(ctx, U, L, bodies, F);
  const dust = createDust(ctx, U);
  const glow = createGlow(ctx, U, L);
  const hole = createHole(ctx, U, L, F), sights = createSights(U, F, L);
  const wake = createWake(F);
  group.add(backdrop.mesh, stars.mesh, ...big.meshes, hole.mesh, ...rocks.meshes, dust.mesh, sights.mesh, glow.mesh, wake.mesh);
  scene.add(hole.veil);   // not in the group: its white still fades once the duck is back low over the Earth

  const goal = L.goal.clone();   // where the star waits, in the game's coordinates (this object is moved in place)
  const dbg = { cover: -1, small: -1, off: false, holeReset: () => hole.reset(), sights: sights.items };   // tests: force the planet's cross-fade and the small islands (0..1; -1 = by altitude); off hides space
  let beacon = 0.4, heat = 0, warm = 1;
  const camU = new THREE.Vector3(), pU = new THREE.Vector3(), homeU = new THREE.Vector3(), v = new THREE.Vector3(), v2 = new THREE.Vector3();
  const hv = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  // what is handed to warp() and warped(): never used as scratch elsewhere (the game may keep reading them)
  const wq = new THREE.Quaternion(), wt = new THREE.Vector3();

  // ---- the worlds the duck can land on (common.js, layout): balls with hollows, in the universe's coordinates
  // g: gravity next to the Earth's (the jump); air: 0 = none (wings find nothing to push on; stars from the ground)
  const worlds = L.worlds.map((B, i) => {
    const wd = { id: B.id, name: B.name, c: B.c, r: B.r, g: B.g, air: 0, lat: B.lat, look: B.look, locked: !!B.locked, pace: B.pace || 1, body: bodies[i], hIn: Math.min(Math.max(B.r, 16000), 120000), alt: 1e9, cg: B.c.clone() };   // hIn: the game's coordinates become this world's below that height (16 km at least: the game needs the room to slow the duck down)
    wd.hOut = wd.hIn * 1.25;
    // the ground as the game's flat-world code wants it: the height at (x, z), slopes left in terrain.js's O
    wd.ground = createGround(wd, F, THREE.Vector3);
    if (B.lat.riv && !B.lat.riv.water) { const lv = createLava(wd, F, THREE.Vector3, TO); wd.lava = lv.lava; wd.lavaEdge = lv.lavaEdge; }
    else if (B.lat.riv) wd.flow = createFlow(wd, F, THREE.Vector3);   // Lake Wampo's rivers of water
    return wd;
  });
  let cur = null, frameDt = 0, gearK = 0, earthAlt = 1e9;
  const flowG = new THREE.Vector3(), homeG = new THREE.Vector3(), carry = new THREE.Vector3(), lastCarry = new THREE.Vector3(), toyL = new THREE.Vector3(), toyN = new THREE.Vector3(), toyU = new THREE.Vector3(); let carryT = 0;   // the current that carries the duck (the game's axes, m/s); the game's home; a river's current alone (for the speed shown); the river's current as the duck left it (over a waterfall's edge)

  // ---- places worth an arrow: home, then every world and the giant, found or not (the game draws the arrows
  // and saves which are found)
  const place = (id, name, kind, u, r) => ({ id, name, kind, pos: new THREE.Vector3(), r, found: false, u });
  const places = [place('home', 'Home', 'home', null, 3000), ...L.worlds.map((B) => place(B.id, B.name, B.r >= 100000 ? 'planet' : 'moon', B.c, B.r)),
    place('giant', 'Ringed Giant', 'giant', L.giant.c, L.giant.r), place('hole', 'Black Hole', 'hole', L.hole.c, 2500 * KM),
    place('reachy', 'Giant Reachy Mini', 'giant', L.reachy.c.clone().addScaledVector(L.reachy.up, 190 * KM), 150 * KM)];
  places[0].found = true;
  places.find((p) => p.id === 'wampo').locked = true;   // no light, no name, not found, until the game opens it (api.wampo.open)
  // a few words on what waits there, for the game's HUD (the guide's target: a reason to go). What there is to drive
  // on a world is a surprise: its words say it only once the duck has been there (two hints: before, after).
  { const H = { moon: GIANTS ? ['grey plains, a ring of rocks', 'a rover to drive'] : ['a star waits', 'a rover, a star'], bramble: 'everything is too big', moon2: ['red dust, wide plains', 'a car to drive'], pebble: ['a tiny world', 'a tiny world, a scooter'],
      cheese: ['a moon full of holes', 'a train to ride'], snow: 'ice, and something hums',
      ember: 'a volcano', bonbon: 'a sweet as big as a planet', nest: 'your ducklings', giant: 'rings of rocks', hole: 'no way back?', reachy: 'it sleeps', wampo: 'the lake, at last' };
    for (const p of places) { const h = H[p.id] || ''; if (typeof h === 'string') p.hint = h; else Object.defineProperty(p, 'hint', { get: () => (p.found ? h[1] : h[0]), enumerable: true, configurable: true }); } }
  // "nothing out here", for the game's HUD: true once the duck has flown 8 s more than 3,000 km from every place and
  // towards none of them (none within 50 degrees of its way), with the nearest place to land on (home or a world).
  // Nothing is done to the duck.
  const beyond = { on: false, id: null, name: '', dist: 0, pos: new THREE.Vector3() };
  const lastU = new THREE.Vector3(), wayU = new THREE.Vector3(), toP = new THREE.Vector3(); let haveU = false, beyondT = 0;
  function outThere(pU, P, dt) {
    const moved = haveU ? wayU.copy(pU).sub(lastU).length() : 0, flying = dt > 0 && moved > 1000 * dt && moved < 5e6 * dt;   // (a jump is not a flight)
    if (flying) wayU.multiplyScalar(1 / moved);
    lastU.copy(pU); haveU = true;
    let best = null, bd = 1e30, bl = 1e30, ahead = false;   // bd: to the nearest place of any kind; best, bl: the nearest one to land on (home, a world)
    for (const p of places) {
      const dd = toP.copy(p.pos).sub(P.pos).length(), d = dd - p.r; if (d < bd) bd = d;
      if (d < bl && p.kind !== 'giant' && p.kind !== 'hole') { bl = d; best = p; }
      if (flying && dd > 1 && F.dirToUniverse(toP.multiplyScalar(1 / dd)).dot(wayU) > 0.64) ahead = true;
    }
    if (flying) beyondT = bd > 3000 * KM && !ahead ? beyondT + dt : 0;   // (standing still: as it was)
    beyond.on = beyondT > 8 && bd > 3000 * KM && !!best;
    if (best) { beyond.id = best.id; beyond.name = best.name; beyond.dist = Math.max(0, bl); beyond.pos.copy(best.pos); }
  }
  // the guide: a light on each of them, and a trail of star dust from the duck to one target (guide.js)
  const lightR = { hole: 2 * L.hole.rs };   // (the hole's light is as wide as the hole is drawn: hole.size, each frame)
  const guide = createGuide(U, F, places, lightR, balls);
  group.add(guide.mesh);
  const reactorU = new THREE.Vector3(), spots = { reactor: new THREE.Vector3(), blackhole: new THREE.Vector3(), volcano: new THREE.Vector3(), nest: new THREE.Vector3(), nestPond: new THREE.Vector3(), cheeseHole: new THREE.Vector3() };
  // the Nest: the ducklings' ground is the shoulder of its hill at the point that faces home (where the duck comes
  // down), 70 m from the middle of the pond
  const nestU = new THREE.Vector3(), pondU = new THREE.Vector3();
  { const B = L.worlds.find((w) => w.id === 'nest'), V = B.lat.volc, n = B.c.clone().multiplyScalar(-1).normalize();
    nestU.copy(n).multiplyScalar(radiusAt(n.x, n.y, n.z, B.r, B.lat)).add(B.c); pondU.set(V.mx, V.my, V.mz).multiplyScalar(V.lake).add(B.c); }
  // the bottom of Ember's volcano: the middle of its lake of lava (a dry island), 1.5 m up
  const volcanoU = new THREE.Vector3();
  { const E = L.worlds.find((w) => w.id === 'ember'), V = E.lat.volc; volcanoU.set(V.mx, V.my, V.mz).multiplyScalar(V.lake + 1.5).add(E.c); }
  // the smoke that rises from its lake, 7 km high: the volcano shows from far
  const plume = createPlume(U, F, { footU: volcanoU.clone(), axisU: volcanoU.clone().sub(L.worlds.find((w) => w.id === 'ember').c).normalize(), height: 7000, r0: 380, r1: 2100, embers: ctx.Q.tier > 1 ? 240 : 640,
    lakeR: (() => { const V = L.worlds.find((w) => w.id === 'ember').lat.volc; return Math.sqrt(Math.max(0, V.Rc * V.Rc - (V.Dc - V.lake) * (V.Dc - V.lake))); })() });
  group.add(plume.mesh, plume.embers);
  // the star (what makes the duck a giant) waits on the Ring Moon too, 6 m above the floor of the big hollow
  // nearest the point that faces home: to take it the duck has to come down on another world
  const starU = new THREE.Vector3();
  { const wd = L.worlds[0], n = L.moon.c.clone().multiplyScalar(-1).normalize(), e1 = new THREE.Vector3(n.z, 0, -n.x).normalize(), e2 = new THREE.Vector3().crossVectors(n, e1);
    let bd = 1e30;
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
      v.copy(n).multiplyScalar(wd.r).addScaledVector(e1, i * 200).addScaledVector(e2, j * 200).normalize();
      const H = hollowAt(v.x, v.y, v.z, wd.r, wd.lat, 0); if (!H) continue;
      const d = Math.hypot(H.mx - n.x, H.my - n.y, H.mz - n.z) * wd.r;
      if (d < bd && H.a > 60) { bd = d; starU.set(H.mx, H.my, H.mz); }
    }
    if (bd > 1e29) starU.copy(n);
    starU.multiplyScalar(radiusAt(starU.x, starU.y, starU.z, wd.r, wd.lat) + 6).add(wd.c); }

  // ---- vehicles the duck finds on the worlds (vehicles.js): what is seen and where they stand; the game drives
  const veh = createVehicles(U, F, worlds, bodies);
  let railStations = null;   // the stations on the train's rail: their places are kept live for the game (handOver)
  // a place to stand one: near the direction n (from wd's centre), on flat ground, clear of hollows and boulders
  function freeSpot(wd, n, clear) {
    const e1 = new THREE.Vector3(n.z, 0, -n.x).normalize(), e2 = new THREE.Vector3().crossVectors(n, e1), p = new THREE.Vector3(), q = new THREE.Vector3();
    const B = rocks.bouldersNear(wd, n.x * wd.r, n.y * wd.r, n.z * wd.r, 260);
    for (let ring = 0; ring < 12; ring++) for (let k = 0; k < Math.max(1, ring * 6); k++) {
      const a = k / Math.max(1, ring * 6) * Math.PI * 2, d = ring * 14;
      p.copy(n).multiplyScalar(wd.r).addScaledVector(e1, Math.cos(a) * d).addScaledVector(e2, Math.sin(a) * d).normalize();
      let ok = true;
      for (let j = 0; j < 9 && ok; j++) {
        q.copy(p).multiplyScalar(wd.r); if (j) q.addScaledVector(e1, Math.cos(j * 0.785) * clear).addScaledVector(e2, Math.sin(j * 0.785) * clear);
        q.normalize(); if (radiusAt(q.x, q.y, q.z, wd.r, wd.lat) < wd.r - 0.01) ok = false;
      }
      for (const b of B) if (ok && Math.hypot(p.x * wd.r - b[0], p.y * wd.r - b[1], p.z * wd.r - b[2]) < b[3] + clear) ok = false;
      if (ok) return p.clone();
    }
    return n.clone();
  }
  { const wd = worlds.find((w) => w.id === 'snow'), at = freeSpot(wd, wd.c.clone().multiplyScalar(-1).normalize(), 10);
    reactorU.copy(at).multiplyScalar(radiusAt(at.x, at.y, at.z, wd.r, wd.lat) + 1.5).add(wd.c); }
  { // the rover: on the Ring Moon, where the duck comes down from home, its nose towards the star's hollow
    const wd = worlds[0], n = L.moon.c.clone().multiplyScalar(-1).normalize(), at = freeSpot(wd, n, 7);
    veh.make('rover', 'rover', wd, at, starU.clone().sub(wd.c).normalize().sub(at)); }
  // a car on the Red Moon and a scooter on Pebble, where the duck comes down from home
  for (const [id, kind, wid] of [['car', 'car', 'moon2'], ['scooter', 'scooter', 'pebble']]) {
    const wd = worlds.find((w) => w.id === wid), n = wd.c.clone().multiplyScalar(-1).normalize(), at = freeSpot(wd, n, 6);
    veh.make(id, kind, wd, at, new THREE.Vector3(n.z, 0, -n.x));
  }
  // a semi-trailer on Bonbon, and a train on the Cheese Moon whose rail goes all the way round it
  for (const [id, kind, wid] of [['truck', 'truck', 'bonbon'], ['train', 'train', 'cheese']]) {
    const wd = worlds.find((w) => w.id === wid), n = wd.c.clone().multiplyScalar(-1).normalize(), at = kind === 'train' ? n : freeSpot(wd, n, 12);
    const v = veh.make(id, kind, wd, at, new THREE.Vector3(n.z, 0, -n.x));
    if (v.rail) {
      wd.railN = new THREE.Vector3().crossVectors(v.rail.n0, v.rail.e1);   // no stones on the rail (rocks.js)
      wd.stations = v.rail.stations;                                       // nor on its stations
      const g0 = wd.ground; wd.ground = (x, z) => veh.platform(wd, x, z, g0(x, z));   // a platform is ground to walk on
      railStations = v.rail.stations;
    }
  }
  // the floor of the Cheese Moon's steepest hole (its wall leaves the rim at 70 degrees): a place to test a walker
  const cheeseHoleU = new THREE.Vector3();
  { const wd = worlds.find((w) => w.id === 'cheese'); let bq = 0;
    for (let i = 0; i < 6000; i++) {
      const y = 1 - 2 * (i + 0.5) / 6000, rr = Math.sqrt(1 - y * y), t = i * 2.399963;
      const H = hollowAt(rr * Math.cos(t), y, rr * Math.sin(t), wd.r, wd.lat, 0);
      if (H && H.q + 1e-4 * H.a > bq) { bq = H.q + 1e-4 * H.a; cheeseHoleU.set(H.mx, H.my, H.mz); }
    }
    cheeseHoleU.multiplyScalar(radiusAt(cheeseHoleU.x, cheeseHoleU.y, cheeseHoleU.z, wd.r, wd.lat) + 1.5).add(wd.c); }
  group.add(...veh.groups, ...veh.beams);
  // Bramble's giant things (bramble.js): they share the vehicles' material
  const brambleW = worlds.find((w) => w.id === 'bramble'), brambleSrc = veh.list.length && veh.list[0].group.children.find((o) => o.isMesh);
  const bramble = brambleW && brambleSrc ? createBramble({ wd: brambleW, F, src: brambleSrc, bodies, lite: ctx.Q.tier > 1 }) : null;
  if (bramble) { group.add(bramble.group); spots.bramble = new THREE.Vector3(); }
  // the creatures of the worlds, and the star whales (fauna.js): they keep clear of the toys, the rail and the reactor
  const fauna = createFauna(U, F, worlds, L, { vehicles: veh.list, keep: [{ u: reactorU, r: 30 }] });
  group.add(fauna.group);
  // ---- Lake Wampo and its giant (wampo.js): made when a player first comes within 2,600 km of the giant, not before.
  // The lake's world is one of the worlds from the start (its ground, its place), but it is not drawn from that far.
  const wampoW = worlds.find((w) => w.id === 'wampo'), wampoP = places.find((p) => p.id === 'wampo'), reachyP = places.find((p) => p.id === 'reachy');
  let wampo = null, minis = null;
  { const g0 = wampoW.ground; wampoW.ground = (x, z) => { const y = g0(x, z); return wampo ? wampo.groundO(x, z, y, TO) : y; }; }
  // a place to stand by the lake: on the beach of the big pond, on the side away from the giant, 60 m from the water
  const shoreU = new THREE.Vector3();
  { const V = wampoW.lat.volc, m = new THREE.Vector3(V.mx, V.my, V.mz), f0 = L.reachy.f.clone().addScaledVector(m, -L.reachy.f.dot(m)).normalize();
    const n = pondFrame(THREE.Vector3, wampoW, V, m, f0, DOG_SIZE).beach;
    shoreU.copy(n).multiplyScalar(Math.max(radiusAt(n.x, n.y, n.z, wampoW.r, wampoW.lat), V.lake + 0.3) + 1.5).add(wampoW.c); }   // (the land round the ponds is at the water's level)
  spots.wampo = new THREE.Vector3(); spots.wampoDog = new THREE.Vector3(); spots.wampoOver = new THREE.Vector3(); spots.wampoSecret = new THREE.Vector3(1e12, 1e12, 1e12);
  const dogU = new THREE.Vector3(wampoW.lat.volc.mx, wampoW.lat.volc.my, wampoW.lat.volc.mz).multiplyScalar(wampoW.lat.volc.lake + 120).add(wampoW.c);
  // 22 km over the lake's middle: where the way from space leads first (the whole lake, the dog and the giant in view)
  const overU = dogU.clone().sub(wampoW.c).normalize().multiplyScalar(wampoW.r + 22000).add(wampoW.c);

  function makeLake() {
    wampo = createWampo(ctx, U, L, F, big, wampoW); group.add(wampo.group); dbg.wampo = wampo; minis = createFauna(U, F, worlds, L, { cast: MINIS }); group.add(minis.group); dbg.minis = minis.api;
    if (ctx.gl && ctx.gl.warmLater) { ctx.gl.warmLater(wampo.group); ctx.gl.warmLater(minis.group); }   // (its shaders built now, a few a frame, thousands of km before it is reached: gl.js)
  }
  const api = {
    group, update, goal,
    // the game, behind its still first screen: an open lake within its range is made now (34 ms), and its programs built a
    // few a frame behind the menu, not at the first climb above 6 km (one 50 to 67 ms frame there)
    prepareLake() { if (!wampo && api.wampo.open && camU.distanceToSquared(L.reachy.c) < 9e6 * 9e6) makeLake(); return !!wampo; }, goalWorld: bramble ? 'bramble' : 'moon', bramble, bodies, warped, travel, world: null, earthAlt: 0, clearance: 1e9, places, spots, worlds,
    vehicles: veh.list, park: veh.park, drive: veh.drive, reactorWorld: 'snow', volcanoWorld: 'ember',
    comets: glow.comets,   // the comets' live places, for the game to read (glow.js)
    // The creatures of the other worlds (fauna.js), shaped like the game's own creatures so that its list and its
    // album take them: list = [{ id, name, rarity, how, icon }]; near = the ids seen this frame (close, in the
    // picture, nothing in between); inView(camera, W, H) = [{ c, px, py, ph }], those standing well in a picture.
    fauna: fauna.api,
    // Lake Wampo: the game sets wampo.open (all the gems are found). Until then its world is wrapped in solid cloud and
    // has no light and no name; the giant sleeps. wampo.awake, wampo.clear (0..1): how far the giant has woken, how far
    // the cloud has opened. spots.wampo: the beach (a walker's place, facing the sleeper), spots.wampoDog: over its back; spots.wampoOver: 22 km over the lake.
    // wampo.pet: the hand that strokes the sleeper (dogpet.js), null until the lake is made: { near, on, busy, start(), stop(), point(), cam() }
    // found: the game says its secret was found; find(): the moment it is (the bone rises in a burst of light, the ear flicks).
    // spots.wampoSecret: where it lies (wampo_secret.js), once Lake Wampo is made
    wampo: { open: false, awake: 0, clear: 0, world: 'wampo', pet: null, found: false, find() { if (wampo) { wampo.secret.burst(); wampo.poke(); } } },
    nestWorld: 'nest', nestPondR: lakeRadius(L.worlds.find((w) => w.id === 'nest').lat.volc),
    // a vehicle brought to the duck (null: it cannot): onto the world the game is in, or, low over the Earth, onto
    // the Earth, once the game has given its ground: space.earthGround = (x, z) => y, in the game's coordinates
    earthGround: null,
    // the ids of the vehicles the player has driven (a Set or an array, from the game's save): those lose the light
    // column that marks a vehicle nobody has driven yet
    driven: null,
    summon: (id, pos, yaw) => {
      let w = cur;
      if (!w && api.earthGround && !F.turned && earthAlt < 9000) { w = veh.earth; w.ground = api.earthGround; }
      const v = veh.summon(id, w, pos, yaw);
      if (v) { const par = v.wd.flat ? scene : group; par.add(v.group); for (const t of v.tail) par.add(t.group); }
      return v;
    },
    onFound: null,
    // the markers (home's rings of light and its pillar, the lights on the worlds and the trail of star dust): 0..1, set
    // by the game each frame. The opening view keeps them out of its far part, so that the planet reads clean
    marks: 1,
    // the black hole (hole.js): hole.state 'far' | 'pull' | 'fall' | 'tunnel', hole.pull 0..1, hole.tunnel 0..1.
    // The game sets the two calls: onSwallowed() at the point of no return, onTunnelEnd() when the tunnel ends
    // (the game then puts the duck back over home; not set: the duck is put 30 km over home here).
    // scene: 'hole' from the moment the duck is swallowed until it is out in the Earth's sky and the tunnel's last
    // light has cleared (about 8.5 s), else null: the game holds every word and gem while it is set, and gives the
    // gem in onSceneEnd(id), called at that moment. sights: the lights beside the way to the hole (sights.js).
    // recentre(dx, dz): set by the game if it has things of its own laid in space (its rings): called at the tunnel's
    // end in place of shift(dx, dz), which it must then call itself.
    hole: hole.st, onSwallowed: null, onTunnelEnd: null, scene: null, onSceneEnd: null, recentre: null, sights: sights.st,
    beyond,   // { on, id, name, dist (metres to its ground), pos (the game's coordinates, live) }: see outThere above
    labs: { holeEnd: false, comets: false },
    guideTo: undefined, guide: guide.state,
    carry,   // a river's current carrying the duck now (the game's axes, m/s; zero out of the rivers): the speed shown counts it
    gravity: 1,   // how strongly a moon or a planet draws a flying duck that is near it (0: not at all)
    setFound(ids) { for (const p of places) if (ids && ids.includes(p.id)) p.found = true; },
    // the game wrapped the duck round its periodic Earth: everything here moves with it
    shift: (dx, dz) => { F.ex = wrapE(F.ex + dx); F.ez = wrapE(F.ez + dz); warped(wq.identity(), wt.set(dx, 0, dz)); },
    // the Earth turns under a duck high up (daynight.js spin): the duck (moved by the game) and everything in space go
    // dx metres along x over the Earth's ground; what stands on that ground stays (the vehicles parked there)
    turn(dx) { api.shift(dx, 0); veh.stay(dx); },
    // the game gives the lane in its own coordinates
    clearLane: (ax, ay, az, bx, by, bz, rad) => { F.toUniverse(v.set(ax, ay, az)); F.toUniverse(v2.set(bx, by, bz)); return rocks.clearLane(v.x, v.y, v.z, v2.x, v2.y, v2.z, rad); },
    toLocal: (p) => F.toGame(p),          // a universe point into the game's coordinates, in place
    toUniverse: (p) => F.toUniverse(p),   // and back
    frame: F, layout: L, U, dbg, Y0,
    stats: () => { const r = rocks.stats(); return { loadMs: +loadMs.toFixed(1), rocks: r.shown, tris: r.tris + stars.tris + dust.tris + glow.tris + big.tris + 1, calls: 8 + rocks.meshes.filter((m) => m.visible).length }; },
  };

  api.labs.rivers = false;   // rivers of lava on Ember, for the boat (rivers.js)
  api.lavaSpots = (() => { const wd = worlds.find((w) => w.lat.riv && !w.lat.riv.water); return wd ? riverSpots(wd, THREE.Vector3, (n) => radiusAt(n.x, n.y, n.z, wd.r, wd.lat)) : []; })();

  // what the game reads, in its coordinates of this instant
  function handOver() {
    for (let i = 0; i < balls.length; i++) { const b = bodies[i]; F.toGame(hv.copy(balls[i].c)); b.x = hv.x; b.y = hv.y; b.z = hv.z; b.r = balls[i].r; }
    for (const wd of worlds) wd.cg.set(wd.body.x, wd.body.y, wd.body.z);
    if (cur) { cur.body.r = 0; cur.body.y = -1e9; }   // the world the duck is at is the ground, not a sphere to bounce off
    F.toGame(goal.copy(bramble ? bramble.gemU : starU));
    if (bramble) F.toGame(spots.bramble.copy(bramble.gemU));
    F.toGame(spots.reactor.copy(reactorU));
    F.toGame(spots.blackhole.copy(L.hole.c));
    F.toGame(spots.volcano.copy(volcanoU));
    F.toGame(spots.nest.copy(nestU)); F.toGame(spots.nestPond.copy(pondU));
    F.toGame(spots.cheeseHole.copy(cheeseHoleU));
    F.toGame(spots.wampo.copy(shoreU)); F.toGame(spots.wampoDog.copy(dogU)); F.toGame(spots.wampoOver.copy(overU)); if (wampo) F.toGame(spots.wampoSecret.copy(wampo.secret.at));
    if (railStations) for (const st of railStations) F.toGame(st.pos.copy(st.u));
    for (const p of places) {
      if (p.u) F.toGame(p.pos.copy(p.u));
      else F.toGame(p.pos.set(pU.x + wrapE(homeU.x - pU.x), 0, pU.z + wrapE(homeU.z - pU.z)));   // the nearest home
    }
  }
  // ---- the game's coordinates have just been turned by q, then moved by t (game' = q * game + t)
  function warped(q, t) {
    F.warped(q, t);
    rocks.warped(q, t);
    veh.warped(q, t);
    handOver();
    U.uFQ.value.set(F.q.x, F.q.y, F.q.z, F.q.w);
  }

  // ---- once a frame, before the player moves: where the duck is among the worlds; the game's coordinates are
  // re-based (warp) when it comes close to one, as it moves over it, and when it leaves
  // The lake frame (a world whose lake can be gone down into: Lake Wampo). Over that lake the spot of the WATER'S
  // LEVEL under the duck becomes y = 0, re-based every 120 m: the game's own sea code (swimming, the boat, the water's
  // light, which all take y = 0 for the sea's level) then works there as it is. world.sea says so to the game.
  const seaV = new THREE.Vector3();
  function seaY0(wd, pU) {
    const V = wd.lat.volc; if (!V || V.floor !== 0) return Y0;
    seaV.copy(pU).sub(wd.c); const d = seaV.length(), ca = (seaV.x * V.mx + seaV.y * V.my + seaV.z * V.mz) / d;
    const ra = V.lake * Math.sqrt(Math.max(1 - ca * ca, 0));
    return ca > 0 && ra < lakeRadius(V) + (wd.sea ? 330 : 220) && d - V.lake < (wd.sea ? 4500 : 4000) ? wd.r - V.lake : Y0;
  }
  let curY0 = Y0;
  function rebase(wd, P, warp, y0 = Y0) {   // the spot under the duck becomes (0, y0, 0), wd's up becomes +y
    F.toGame(wt.copy(wd.c)); v2.copy(P.pos).sub(wt).normalize();
    wq.setFromUnitVectors(v2, UP);
    wt.applyQuaternion(wq).multiplyScalar(-1); wt.y += y0 - wd.r;
    curY0 = y0; wd.sea = y0 !== Y0;
    warp(wq, wt);
  }
  // Ember's rivers of lava, on or off (labs.rivers): read each frame, before the duck moves on the ground
  const rivW = worlds.find((w) => w.lat.riv && !w.lat.riv.water);
  function rivers() {
    const R = rivW && rivW.lat.riv, on = !!api.labs.rivers; if (!R || R.on === on) return;
    R.on = on; R.u.x = on ? 1 : 0; rocks.again(); fauna.again();
  }
  function travel(P, warp) {
    rivers();
    F.toUniverse(pU.copy(P.pos));
    api.earthAlt = pU.y;
    let best = null, bd = 1e30;
    for (const wd of worlds) { const d = pU.distanceTo(wd.c) - wd.r; wd.alt = d; if (d < bd) { bd = d; best = wd; } }
    api.clearance = Math.max(0, Math.min(bd, pU.distanceTo(L.giant.c) - L.giant.r, pU.y));
    // (the giant Reachy Mini counts as ground too: the duck slows as it comes near, it was flown round at full speed)
    if (pU.distanceToSquared(reachyB[0].c) < 1.2e12) { let rd = 1e30; for (const b of reachyB) rd = Math.min(rd, pU.distanceTo(b.c) - b.r); api.clearance = Math.max(0, Math.min(api.clearance, rd)); }
    const dtT = Math.min(frameDt, 0.1);   // the game's own step, as update() last had it (travel is not given one)
    if (warp) {
      if (bd < best.hIn && best !== cur && (!cur || bd < cur.alt)) { if (cur) cur.sea = false; cur = best; api.world = best; rebase(best, P, warp, seaY0(best, pU)); }   // coming close to a world (from space, or from another world)
      else if (cur && cur.alt > cur.hOut) {
        // back to the Earth's frame: the universe's axes, x and z inside one period of the Earth
        wq.copy(F.qi); wt.copy(F.t).applyQuaternion(wq).multiplyScalar(-1);
        wt.x += wrapE(pU.x + F.ex) - pU.x; wt.z += wrapE(pU.z + F.ez) - pU.z;   // (over the ground it is over: F.ex, the Earth's turn)
        cur.sea = false; cur = null; api.world = null; warp(wq, wt);
      } else if (cur) {
        const y0 = seaY0(cur, pU), lim = y0 !== Y0 ? 120 : Math.max(0.006 * (cur.r + cur.alt), 1.5);
        if (y0 !== curY0 || P.pos.x * P.pos.x + P.pos.z * P.pos.z > lim * lim) rebase(cur, P, warp, y0);
      } else if (!F.turned && (P.pos.y > 240000 || (F.t.y < -1 && P.pos.y < 90000))) {
        // Far from everything: the game's height is kept between 90 and 240 km, by whole steps (the picture does
        // not change). The game's numbers stay small enough for single precision, and its own rules for "high
        // up" still hold. The true height above the Earth is space.earthAlt.
        const ty = -DEEP * Math.max(0, Math.floor((pU.y - 100000) / DEEP));
        if (Math.abs(ty - F.t.y) > 1) warp(wq.identity(), wt.set(0, ty - F.t.y, 0));
      }
    }
    // on a world the room to move is the height above its ground: a volcano rises 1.8 km over the ball, a hollow
    // goes below it
    if (cur) api.clearance = Math.max(0, P.pos.y - cur.ground(P.pos.x, P.pos.z));
    flowG.set(0, 0, 0); carry.set(0, 0, 0);
    if (api.gravity > 0 && dtT > 0 && !hole.busy && (P.mode === 'jet' || P.mode === 'fly') && !P.hover && P.boostHeld && !P.grounded) {
      const R = Math.min(best.r, 120000), alt = cur === best ? Math.max(0, P.pos.y - best.ground(P.pos.x, P.pos.z)) : bd;
      if (alt < R && alt > 0.5) {
        const s = 1 - alt / R, vv = Math.min(Math.max(20, Math.min(450, 0.006 * best.r)) * s * s, 6 + 0.04 * alt) * api.gravity;
        v.copy(best.cg).sub(P.pos).normalize().multiplyScalar(vv); P.pos.addScaledVector(v, dtT); flowG.copy(v);
      }
    }
    // the black hole: its pull, the fall, the tunnel
    if (warp) { hole.travel(P, pU, dtT, warp, api, homeG); flowG.add(hole.flow); }
    // Lake Wampo's rivers carry whoever is in them, on foot, swimming or in the boat, towards the lake (rivers.js)
    if (cur && cur.flow && dtT > 0 && !hole.busy && (P.mode === 'walk' || P.mode === 'swim' || P.mode === 'boat')
      && P.pos.y - Math.max(cur.ground(P.pos.x, P.pos.z), cur.sea ? 0 : -1e9) < 2.5 && cur.flow(P.pos.x, P.pos.z, v) > 0) { P.pos.addScaledVector(v, dtT); flowG.add(v); carry.copy(v); lastCarry.copy(v); carryT = 0; }
    // (over a waterfall's edge the current throws the walker out with the water, for as long as the fall lasts: it fell
    // straight down the cliff's face, inside its rock as drawn, the camera with it)
    else if (cur && cur.flow && dtT > 0 && P.mode === 'walk' && !P.grounded && !hole.busy && carryT < 6 && lastCarry.lengthSq() > 0) { carryT += dtT; P.pos.addScaledVector(lastCarry, dtT); flowG.add(lastCarry); carry.copy(lastCarry); }
    else lastCarry.set(0, 0, 0);
    // Lake Wampo's big finds on its floor are solid (under.js): pushed out of their skin, as from a rock
    if (wampo && cur && cur.id === 'wampo' && !hole.busy) {
      F.toUniverse(toyL.copy(P.pos)).sub(wampo.dogO); toyL.set(toyL.dot(wampo.dx), toyL.dot(wampo.m), toyL.dot(wampo.dz));
      const rad = 0.5 * P.size, d = wampo.under.solid(toyL, toyN);
      if (d < rad) {
        F.dirToGame(toyU.set(0, 0, 0).addScaledVector(wampo.dx, toyN.x).addScaledVector(wampo.m, toyN.y).addScaledVector(wampo.dz, toyN.z));
        P.pos.addScaledVector(toyU, rad - d); const vn = P.vel.dot(toyU); if (vn < 0) P.vel.addScaledVector(toyU, -vn);
      }
    }
    handOver();
    if (api.scene) { beyondT = 0; beyond.on = false; haveU = false; } else outThere(pU, P, dtT);
    // found: the duck has come within a radius of its ground (a small world: within 3 km)
    for (let i = 1; i < places.length; i++) {
      const p = places[i]; if (p.found || p.locked) continue;
      if (pU.distanceTo(p.u) - p.r < Math.max(p.r, 3000)) { p.found = true; if (api.onFound) api.onFound(p); }
    }
    // Lake Wampo's cloud is solid while the lake is closed (never for whoever is already under it)
    { const o = api.wampo.open; wampoP.locked = !o; reachyP.hint = o ? 'it is awake' : 'it sleeps';
      shellBall.r = o || pU.distanceTo(wampoB.c) < wampoB.r + SHELL - 30 ? 0 : wampoB.r + SHELL; }
    guide.choose(pU, api.guideTo);
  }

  function update(dt, camera, P, env) {
    // The game wraps the duck round its periodic Earth after it has set the camera: on that frame the camera is
    // still where it was, a whole number of periods away from its own place (P.cam.pos, which the game did move).
    // Space is seen from where the camera belongs (what is drawn here only takes the camera's turn from its
    // matrix); without this every wrap flashed the moons and the giant 65 km out of place for one frame.
    { const me = camera.matrixWorld.elements, th = Math.tan(camera.fov * Math.PI / 360);   // (the game has just updated the camera's matrix)
      camUni.uCR.value.set(me[0], me[1], me[2]).multiplyScalar(th * camera.aspect); camUni.uCU.value.set(me[4], me[5], me[6]).multiplyScalar(th); camUni.uCF.value.set(-me[8], -me[9], -me[10]); }
    camU.copy(camera.position);
    if (P.cam && P.cam.pos) {
      const ex = P.cam.pos.x - camU.x, ez = P.cam.pos.z - camU.z, kx = Math.round(ex / EARTH_W), kz = Math.round(ez / EARTH_W);
      if ((kx || kz) && Math.abs(ex - kx * EARTH_W) < 4 && Math.abs(ez - kz * EARTH_W) < 4) { camU.x += kx * EARTH_W; camU.z += kz * EARTH_W; }
    }
    F.toUniverse(camU);
    // home, in the universe: read every frame, low down too (the game settles its home on the nearest village
    // when the duck first comes within 1.3 km of it: the Home place followed the old spot, 82 m away, until the
    // duck was back above 6 km)
    if (env && env.home && !F.turned) F.toUniverse(homeU.copy(env.home));
    if (env && env.home) homeG.copy(env.home);
    frameDt = dt;
    hole.veilUpdate();
    const ak = camU.y / 1000;     // the camera's height above the Earth's ground, km
    // The very first frame (drawn behind the loading screen) draws everything once, whatever the altitude: the
    // GPU builds a shader's pipeline at its first draw, and that must not happen in the middle of the climb.
    const warming = warm > 0; if (warming) warm--;
    earthAlt = camU.y;
    // the vehicles brought to the Earth show low over it, where the rest of space is not drawn
    const vehE = !!api.earthGround && !cur && !F.turned && ak < 9 && veh.onEarth();
    if (vehE) veh.earth.ground = api.earthGround;
    const on = (ak > 6 || warming) && !dbg.off; group.visible = on;
    if (!on) {
      U.uSp.value.set(0, 0, 0, 0);
      if (vehE || veh.onEarth()) veh.update(dt, camera, null, vehE);
      return;
    }
    const sp = sstep(9, 30, ak), time = G.uTime.value;   // out of the Earth's air (the game's env.space, from the true height)
    const cover = dbg.cover >= 0 ? dbg.cover : sstep(28, 44, ak);
    U.uSp.value.set(cover, sstep(6, 8.5, ak), sp, 0.14 * sstep(6, 9, ak) + 0.86 * sstep(0, 0.7, sp));
    beacon += ((env.size > 1.5 ? 1 : 0.4) - beacon) * Math.min(1, dt * 2);
    // the game's own small islands dot the planet's sea under the duck; from very far they are finer than a
    // pixel and sink away
    U.uSp2.value.set(dbg.small >= 0 ? dbg.small : 1 - sstep(180, 420, ak), beacon * api.marks, 0, 0);
    // home, as seen from the camera. The game's Earth repeats every EARTH_W metres: the nearest home is the one,
    // and it fades out before the next one would take over (the game's arrow still points to it).
    { const dx = wrapE(homeU.x - camU.x), dz = wrapE(homeU.z - camU.z);
      U.uHome.value.set(dx, 0, dz, 1 - sstep(26000, 31500, Math.max(Math.abs(dx), Math.abs(dz)))); }
    // seen from the camera, worked out here in double precision
    F.dirToGame(v.copy(L.moon.c).sub(camU)); U.uMoon.value.set(v.x, v.y, v.z, L.moon.r);
    U.uUcam.value.copy(camU);
    U.uEcam.value.set(wrapE(camU.x + F.ex), 0, wrapE(camU.z + F.ez));
    U.uFine.value.set(camU.x - 512 * Math.round(camU.x / 512), camU.y - 512 * Math.round(camU.y / 512), camU.z - 512 * Math.round(camU.z / 512));
    // the Earth's ball, as the game bends its own sea and islands (uCurve, set from the camera's height); by a
    // moon the game's coordinates are the moon's, and the Earth is its full self
    const RE = F.turned || G.uCurve.value < 1e-9 ? EARTH_R : 0.5 / G.uCurve.value, ke = RE / (RE + Math.max(camU.y, 0));
    F.dirToGame(v.set(0, -1, 0)); U.uEarth.value.set(v.x, v.y, v.z, ke);
    U.uBall.value.set(RE / 1000, ak, 0, 0);
    U.uLim.value = camera.far * 0.92;
    U.uVel.value.copy(P.vel).add(flowG);
    big.update(F, camU); hole.update(camU); lightR.hole = 2 * L.hole.rs * hole.size; plume.update(camera, camU);
    // the world nearest the camera: its shadow falls on the stones on its ground, which are made of it
    let nw = null, nd = 1e30;
    for (const wd of worlds) { const d = camU.distanceTo(wd.c) - wd.r; if (d < nd) { nd = d; nw = wd; } }
    F.dirToGame(v.copy(nw.c).sub(camU)); U.uNear.value.set(v.x, v.y, v.z, nw.r);
    { const k = nw.look.stoneTint || nw.look.tint; U.uStone.value.set(k[0] * 0.92, k[1] * 0.92, k[2] * 0.92, nw.look.snow || 0); }
    { const sk = EARTH_R / (EARTH_R + Math.max(nw.c.y, 0)); U.uNight.value = nd < 5000 ? (1 - sk * sk) * (nw.look.sky ? 1 + 4 * nw.look.sky[3] : 1) : 0; }   // as bodies.js lights that world's ground (more under a sky of its own)
    // (made only once the camera is really up here, above 6 km: open, the lake is in range from home, and the loading
    // screen's warming frame, drawn from the ground, made it and had its ~31 programs built before the first screen, for
    // every finished game. A game left in space still makes it there, behind the loading screen; a finished game at home
    // has it made behind its still first screen, prepareLake() below, or here at the first climb)
    { const far = api.wampo.open ? 9e6 : 2.6e6; big.setFar('wampo', far);   // (open: the giant and its world are seen from home; closed: nothing is made or drawn before 2,600 km)
      if (!wampo && ak > 6 && camU.distanceToSquared(L.reachy.c) < far * far) makeLake(); }
    if (wampo) { const s = wampo.update(dt, camera, camU, time, api.wampo, pU); api.wampo.awake = s.awake; api.wampo.clear = s.open; reachyB.pose(wampo.reachy.pose.x, wampo.reachy.pose.y); api.wampo.pet = wampo.pet;
      if (wampo.pet.busy) api.scene = 'pet'; else if (api.scene === 'pet') api.scene = null; }   // (stroking the sleeper: the picture is the hand's, the game's words wait)
    const ang = rocks.update(camera, P, time, camU, nd < 2000 ? nw : null);
    big.ringU.uTurn.value.set(Math.cos(ang), Math.sin(ang));
    // the dive home through the top of the air heats the dust into sparks
    F.dirToUniverse(v.copy(P.vel));
    const hot = sstep(-900, -4500, v.y) * sstep(90, 60, ak) * sstep(12, 22, ak);
    heat += (hot - heat) * Math.min(1, dt * 3);
    gearK += ((F.turned || P.brk ? 0 : Math.max(0, (P.gear || 1) - 1)) - gearK) * Math.min(1, dt * 4);
    dust.update(camU, U.uVel.value.length(), sstep(7, 12, ak) * (1 + 0.55 * gearK) * (1 - (P.calm || 0)), heat, 0.03 * (1 + 0.6 * gearK));   // (none on the black hole's rim, a calm moment: game/discsail.js)
    // the boat that sails among the stars (the game's P.sky) leaves a wake of star dust
    wake.update(dt, P, (P.sky ? 1 : 0) * sstep(7, 12, ak));
    glow.update(time, F, camU, camU.y, beacon * api.marks, cover, api.labs.comets);
    sights.update(dt, camU, pU, P.speed || 0);
    guide.update(dt, camU, pU, P, camera, sp * api.marks, cur ? sstep(150, 600, api.clearance) : 1);
    veh.update(dt, camera, cur, vehE, api.driven);
    fauna.update(dt, camera, camU, pU, P, nw, nd, time);
    if (bramble) bramble.update(dt, camera, cur, P);
    if (minis) minis.update(dt, camera, camU, pU, P, nw, nd, time);
    if (dbg.frame) dbg.frame(dt);
    if (warming) { rocks.warm(); dust.mesh.visible = true; fauna.warm(); }
  }
  handOver();   // places, spots and spheres are right from the start, before the game ever moves its coordinates
  const loadMs = performance.now() - t0;
  return api;
}

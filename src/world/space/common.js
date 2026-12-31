import * as THREE from 'three';
import { G } from '../../core/shaderlib.js';
import { makeNoiseTextures, WORLD } from '../terrain.js';
import { lattice, volcano, radiusAt, lakeRadius } from './surface.js';
import { rivers, riverPoint, WATER } from './rivers.js';
import { pondFrame, pondSD } from './ponds.js';
import { GIANTS } from '../../game/giants.js';

export const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;
export const KM = 1000;
export const EARTH_W = WORLD;   // the game's Earth repeats every EARTH_W metres in x and z (the main terrain)

// ---------------------------------------------------------------- the map of space (metres, fixed at load)
// Everything is laid out from the sun's direction, so the lighting is right wherever the game puts its sun:
// the trip goes away from the sun's side of the sky (the moon and its rocks are lit from above and behind the
// duck, never seen against the glare), and the ring around the moon shows its sunlit face to home.
export function layout() {
  const S = G.uSun0.value, up = new THREE.Vector3(0, 1, 0);
  const sunAz = new THREE.Vector3(S.x, 0, S.z).normalize();          // towards the sun, along the ground
  const a = sunAz.clone().multiplyScalar(-1);                        // away from it
  const p = new THREE.Vector3(-a.z, 0, a.x);                         // across
  const at = (ka, ku, kp) => new THREE.Vector3().addScaledVector(a, ka * KM).addScaledVector(up, ku * KM).addScaledVector(p, kp * KM);
  // the big moon, its ring of rocks, and the star in the ring's clear lane at the point nearest home
  const moon = { c: at(95, 135, 18), r: 16 * KM };
  const toHome = moon.c.clone().multiplyScalar(-1).normalize();
  const ringN = toHome.clone().add(S).normalize();                   // faces both home and the sun
  const lane = toHome.clone().addScaledVector(ringN, -toHome.dot(ringN)).normalize();
  const ring = { n: ringN, u: lane, v: new THREE.Vector3().crossVectors(ringN, lane), r0: 24 * KM, r1: 60 * KM, lane: 45 * KM, laneW: 2.2 * KM, thick: 0.9 * KM };
  const goal = moon.c.clone().addScaledVector(lane, ring.lane);
  // a small red moon on the other side of the sky, and a ringed giant far away, low over the horizon
  const moon2 = { c: at(-70, 210, -150), r: 7 * KM };
  const giant = { c: at(520, 640, 2450), r: 300 * KM, n: new THREE.Vector3(0.36, 0.86, -0.36).normalize(), r0: 1.32, r1: 2.25 };
  // ---- the worlds the duck can land on. Near ones for the jetpack (up to 216 km/s), far ones for the reactor.
  // look: tint (rgb, how much of the second colour shows in wide patches), tint2 (rgb), snow (1: the ground is
  // snow: pale under the stars on its night side, light wraps round its bumps, it sparkles close by), cap (rgb, the latitude
  // the polar caps start at: 2 = none), glow (rgb, strength: cracks and the floor of hollows shine by themselves),
  // air (rgb, strength: a thin shell of air glowing at the edge), bands (strength, how many, gloss, painted
  // craters), floor (what the floor of a hollow does to the ground's colour), rocks (how many cells of 256 hold a
  // pebble, a boulder), meadow (flowers in the grass, its lake is water). lat: the hollows (surface.js).
  // g: gravity next to the Earth's.
  const W = (id, name, c, r, g, look, lat) => ({ id, name, c, r, g, look, lat: lattice(r, lat) });
  const gu = new THREE.Vector3().crossVectors(giant.n, up).normalize();   // across the giant's rings
  const worlds = [
    W('moon', 'Ring Moon', moon.c, moon.r, 0.3, { tint: [0.47, 0.45, 0.43, 1], tint2: [0.42, 0.44, 0.50], floor: [0.74, 0.74, 0.78] }, { seed: 1 }),
    W('moon2', 'Red Moon', moon2.c, moon2.r, 0.2, { tint: [0.52, 0.27, 0.17, 1], tint2: [0.55, 0.42, 0.40], cap: [0.82, 0.86, 0.92, 0.74], floor: [0.72, 0.62, 0.6] }, { seed: 2 }),
    // a world small enough to run round in a minute, floating just above the dark gap of the ring. Gravity 0.2 (was
    // 0.08: a jump on foot hung about 10 s in the air and rose 23 m, far too slow; now about 4 s and 9 m, still floaty)
    W('pebble', 'Pebble', moon.c.clone().addScaledVector(ring.u, 33.5 * KM * Math.cos(0.75)).addScaledVector(ring.v, 33.5 * KM * Math.sin(0.75)).addScaledVector(ring.n, 3.2 * KM), 450, 0.2,
      { tint: [0.56, 0.47, 0.36, 0.6], tint2: [0.62, 0.56, 0.5], bands: [0, 0, 0, 0.8], floor: [0.7, 0.66, 0.6] }, { seed: 3, cell1: 240, cell2: 55, q0: 0.2, q1: 0.34 }),
    // the moon is made of cheese, after all: deep round holes
    W('cheese', 'Cheese Moon', at(-330, 260, 300), 5 * KM, 0.2,
      { tint: [0.86, 0.64, 0.15, 0.35], tint2: [0.84, 0.62, 0.3], bands: [0, 0, 0.12, 0.45], floor: [0.6, 0.42, 0.22] }, { seed: 4, dens1: 235, dens2: 215, q0: 0.45, q1: 0.7, q2: 0.4, q3: 0.65 }),
    // a ball of ice that goes round the ringed giant
    W('snow', 'Snowball', giant.c.clone().addScaledVector(gu, 1050 * KM).addScaledVector(giant.n, 120 * KM), 40 * KM, 0.35,
      { tint: [0.46, 0.56, 0.70, 0.7], tint2: [0.60, 0.80, 1.0], snow: 1, cap: [0.60, 0.66, 0.75, 0.45], air: [0.45, 0.75, 1, 0.5], bands: [0, 0, 0.6, 0.35], floor: [0.62, 0.8, 1], stone: [1, 0.35] }, { seed: 5, dens1: 70, dens2: 60, q0: 0.1, q1: 0.18, q2: 0.1, q3: 0.16 }),
    // far out: black rock with fire in its cracks, and a striped sweet with mint at its poles
    W('ember', 'Ember', at(-9000, 14000, -6000), 150 * KM, 0.5,
      { tint: [0.17, 0.13, 0.12, 0.8], tint2: [0.5, 0.4, 0.38], glow: [1, 0.28, 0.035, 1], air: [1, 0.35, 0.1, 0.25], bands: [0, 0, 0.1, 0.7], floor: [0.5, 0.36, 0.34] }, { seed: 6, dens1: 170, dens2: 150 }),
    W('bonbon', 'Bonbon', at(30000, 22000, -25000), 200 * KM, 0.45,
      { tint: [0.78, 0.27, 0.44, 0], tint2: [0.80, 0.72, 0.64], cap: [0.40, 0.72, 0.60, 0.8], air: [1, 0.6, 0.8, 0.45], bands: [1, 17, 0.25, 0.2], floor: [0.9, 0.85, 0.8], stoneTint: [0.95, 0.8, 0.3] }, { seed: 7, dens1: 110, dens2: 100, q0: 0.14, q1: 0.24 }),
  ];
  // a volcano on Ember, 12 km from the point that faces home: 1.8 km high, 12 km across, a bowl 3 km across and
  // 600 m deep in its top, a lake of lava 1.4 km across at the bottom
  { const E = worlds.find((w) => w.id === 'ember'), nh = E.c.clone().multiplyScalar(-1).normalize(), e1 = new THREE.Vector3().crossVectors(nh, up).normalize();
    E.lat.volc = volcano(E.r, nh.clone().multiplyScalar(Math.cos(0.08)).addScaledVector(e1, Math.sin(0.08)).normalize(), { h: 1800, foot: 6000, bowl: 2000, bottom: 1100, lake: 120 });
    // rivers of lava from far out on the plain up to that lake; one of them runs beside the point that faces home
    E.lat.riv = rivers(E.lat.volc, E.r, lakeRadius(E.lat.volc), nh); }
  { const c = at(40, 58, -12), r = 1500, nh = c.clone().multiplyScalar(-1).normalize(), e1 = new THREE.Vector3().crossVectors(nh, up).normalize(), e2 = new THREE.Vector3().crossVectors(nh, e1);
    const m = nh.clone().multiplyScalar(Math.cos(0.047)).addScaledVector(e1, Math.sin(0.047)).normalize();   // the pond's middle, 70 m from the point that faces home
    // the first pattern of dells that leaves the hill's ground whole
    let lat = null; const q = new THREE.Vector3();
    for (let seed = 8; seed < 80 && !lat; seed++) {
      const Lt = lattice(r, { seed, dens1: 90, dens2: 0, q0: 0.045, q1: 0.075 }); let free = true;
      for (let ring = 0; ring <= 6 && free; ring++) for (let k = 0; k < 16 && free; k++) {
        q.copy(m).multiplyScalar(r).addScaledVector(e1, Math.cos(k * 0.3927) * ring * 40).addScaledVector(e2, Math.sin(k * 0.3927) * ring * 40).normalize();
        if (radiusAt(q.x, q.y, q.z, r, Lt) < r - 0.01) free = false;
      }
      if (free) lat = Lt;
    }
    if (!lat) lat = lattice(r, { seed: 8, dens1: 0, dens2: 0 });
    lat.volc = volcano(r, m, { h: 8, foot: 160, bowl: 140, bottom: 3, lake: 3, sink: 0.32, round: true });
    worlds.push({ id: 'nest', name: 'The Nest', c, r, g: 0.25, lat,
      look: { tint: [0.24, 0.46, 0.15, 0.75], tint2: [1.35, 1.2, 0.7], air: [0.5, 0.78, 1, 0.6], bands: [0, 0, 0, 0], floor: [0.82, 1.05, 0.74], stoneTint: [0.62, 0.6, 0.56], rocks: [60, 36], meadow: [1, 1] } }); }
  // Bramble: a small green world where everything is too big for the duck (bramble.js puts the giant trees, flowers,
  // mushrooms, grass and acorns on it). The Amount gem waits there: it makes the duck a giant. Gentle dells, a meadow.
  // (After the Nest: the others are counted on by their place in the list.)
  if (GIANTS) { const c = at(-38, 62, 26), r = 600;
    worlds.push({ id: 'bramble', name: 'Bramble', c, r, g: 0.3, lat: lattice(r, { seed: 11, dens1: 46, dens2: 0, q0: 0.035, q1: 0.06 }),
      look: { tint: [0.19, 0.48, 0.11, 0.7], tint2: [1.25, 1.3, 0.55], air: [0.55, 0.85, 1, 0.55], bands: [0, 0, 0, 0], floor: [0.85, 1.05, 0.7], stoneTint: [0.6, 0.58, 0.55], rocks: [24, 14], meadow: [1, 1] } }); }
  // The giant Reachy Mini and the small world it watches over, Lake Wampo (the place that opens
  // when all the gems are found). The giant stands upright on the side of the sky away from the sun, 4,400 km out,
  // facing the sun's side (home's); 1 mm of the real robot is 1 km (reachy.js). The world floats 300 km in front of
  // its chest, where its lowered head looks. The sun is high over every world's top and never moves: the lake is on
  // the world's top (8 degrees towards the giant, whose head then stands over the far shore), in full day.
  const reachy = { c: at(4200, 1000, -600), f: sunAz.clone(), up: up.clone() };
  { const r = 48 * KM, c = reachy.c.clone().addScaledVector(sunAz, 300 * KM).addScaledVector(up, 80 * KM);
    const m = up.clone().multiplyScalar(Math.cos(0.14)).addScaledVector(sunAz, -Math.sin(0.14)).normalize();
    const lat = lattice(r, { seed: 9, dens1: 0, dens2: 0 });
    // the lake's bowl: 5.6 km in radius and 340 m deep in its middle (a lake to go down into), a bank 350 m wide that
    // rises 50 m, then a very gentle hill down to the plain, 15 km out. The bowl sits on that rise, its floor 4 m above
    // the ball: all of its water is above the ball's own ground. Its water is two ponds, a big one and a small one,
    // with land at the water's level round them (ponds.js)
    lat.volc = volcano(r, m, { h: 520, foot: 15000, bowl: 1e6, bottom: 4, lake: 340, sink: 0.35, round: true, deep: true });
    // its rivers (rivers.js): from springs all over the world, 100 to 130 km out, they wind to the lake, run down the
    // bowl's bank in cascades and cross the land to the ponds; the first one passes beside the beach. Each ends where it
    // is 15 m into a pond (ends: metres from the axis; ponds.js: the dog's axes, 560 m to its unit, as wampo.js has them)
    { const V = lat.volc, lr = lakeRadius(V), f0 = sunAz.clone().addScaledVector(m, -sunAz.dot(m)).normalize(), pf = pondFrame(THREE.Vector3, null, V, m, f0, 560);
      const R = lat.riv = rivers(V, r, lr, pf.beach, WATER), q = {}, v = new THREE.Vector3();
      for (let i = 0; i < WATER.n; i++) for (let a = lr; a > 0; a -= 10) {
        riverPoint(R, i, a, q); v.set(q.x - m.x, q.y - m.y, q.z - m.z).multiplyScalar(V.lake);
        if (pondSD(v.dot(pf.dz) - pf.mid[1], v.dot(pf.dx) - pf.mid[0]) < -15) { R.ends[i] = a; break; }
      } }
    worlds.push({ id: 'wampo', name: 'Lake Wampo', c, r, g: 0.3, lat, locked: true, pace: 40,
      look: { tint: [0.42, 0.385, 0.365, 0.7], tint2: [0.52, 1.0, 0.58], snow: 0, air: [1.0, 0.84, 0.66, 0.3], bands: [0, 0, 0.04, 0], floor: [1, 1, 1],
        stoneTint: [0.93, 0.91, 0.88], rocks: [26, 0], meadow: [1, 1], sky: [0.80, 0.66, 0.50, 0.28], pond: [0.13, 0.55, 0.60, 1], far: 2.6e6 } }); }
  const hc = at(-6000, 11400, 7800), hh = hc.clone().multiplyScalar(-1).normalize();
  const hole = { c: hc, rs: 300 * KM, n: new THREE.Vector3().crossVectors(hh, p).normalize().addScaledVector(hh, 0.27).normalize(), r0: 1.6, r1: 5 };
  return { sunAz, a, p, at, moon, ring, goal, moon2, giant, worlds, hole, reachy };
}

// ---------------------------------------------------------------- noise
// A tileable noise tile of my own (256 px, 8 bit, mipmapped), built on the CPU at load (about 20 ms):
// r, g = two smooth fbm fields, b = billows (clouds), a = finer fbm.
export function makeMap() {
  const N = 256, d = new Uint8Array(N * N * 4), f = new Float32Array(N * N);
  let seed = 90210;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const octave = (per, amp, billow) => {
    const L = new Float32Array(per * per); for (let i = 0; i < L.length; i++) L[i] = rnd();
    const s = per / N;
    for (let j = 0; j < N; j++) {
      const y = (j + 0.5) * s, iy = Math.floor(y), ty = y - iy, fy = ty * ty * (3 - 2 * ty), r0 = (iy % per) * per, r1 = ((iy + 1) % per) * per;
      for (let i = 0; i < N; i++) {
        const x = (i + 0.5) * s, ix = Math.floor(x), tx = x - ix, fx = tx * tx * (3 - 2 * tx), c0 = ix % per, c1 = (ix + 1) % per;
        const A = L[r0 + c0], B = L[r0 + c1], C = L[r1 + c0], D = L[r1 + c1];
        let v = A + (B - A) * fx + (C - A + (A - B - C + D) * fx) * fy;
        if (billow) v = 1 - Math.abs(2 * v - 1);
        f[i + N * j] += v * amp;
      }
    }
  };
  const channel = (k, per, oct, billow) => {
    f.fill(0); let amp = 1; for (let o = 0; o < oct; o++) { octave(per << o, amp, billow); amp *= 0.5; }
    let lo = 1e9, hi = -1e9; for (let i = 0; i < f.length; i++) { if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; }
    for (let i = 0; i < f.length; i++) d[i * 4 + k] = Math.round(255 * (f[i] - lo) / (hi - lo));
  };
  channel(0, 4, 6, false); channel(1, 4, 6, false); channel(2, 5, 5, true); channel(3, 16, 4, false);
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
// The game's terrain noise again, as a copy of mine with mipmaps: the planet seen from space reads the same
// islands as the ground does (terrainD), without the sparkle a texture without mipmaps gives from far away.
export function terrainTile(aniso) {
  const t = makeNoiseTextures().smooth;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- the frame
// The universe has its own coordinates, fixed at load (the Earth's frame as it was then, without bounds, kept in
// double precision here). The game's coordinates can be moved and turned under it at any time: the game wraps
// the duck round its periodic Earth, and re-bases itself on a planet the duck comes close to. `warped(q, t)` is
// told every such change (game' = q * game + t), so that a universe point u is always at  q * u + t  in the game.
// Everything in space is then handed to the GPU as seen from the camera (small numbers: nothing trembles far out).
export function createFrame() {
  const q = new THREE.Quaternion(), qi = new THREE.Quaternion(), t = new THREE.Vector3();
  const F = {
    q, qi, t, rev: 0, turned: false,
    // the Earth's turn: a universe point (x, z) is over the point (x + ex, z + ez) of the Earth's ground (within one
    // period; whole periods, the wraps, change nothing). Moved with every shift (the Earth turning under a duck high
    // up, index.js turn; the tunnel's recentre)
    ex: 0, ez: 0,
    warped(dq, dt) { q.premultiply(dq).normalize(); t.applyQuaternion(dq).add(dt); qi.copy(q).invert(); F.turned = Math.abs(q.w) < 0.9999999; F.rev++; },
    toGame(v) { return (F.turned ? v.applyQuaternion(q) : v).add(t); },          // a universe point, in place
    toUniverse(v) { v.sub(t); return F.turned ? v.applyQuaternion(qi) : v; },    // a game point, in place
    dirToGame(v) { return F.turned ? v.applyQuaternion(q) : v; },
    dirToUniverse(v) { return F.turned ? v.applyQuaternion(qi) : v; },
  };
  return F;
}

// ---------------------------------------------------------------- uniforms shared by the space materials
export function makeUniforms(L) {
  return {
    uMap: { value: null },
    uSp: { value: new THREE.Vector4() },    // x the planet covers the game's sea, y horizon band, z out of the air (stars, sun), w far things show
    uSp2: { value: new THREE.Vector4(1, 0.4, 0, 0) }, // x the game's small islands show, y home beacon, z heat of the dive, w spare
    uHome: { value: new THREE.Vector4() },  // home on the Earth's ground, from the camera, in the universe's axes: x, z (metres); w = how much it shows
    uLim: { value: 3e6 },                   // just inside the camera's far plane
    uVel: { value: new THREE.Vector3() },   // the duck's velocity
    uMoon: { value: new THREE.Vector4(L.moon.c.x, L.moon.c.y, L.moon.c.z, L.moon.r) },  // the big moon's centre from the camera, its radius
    uEarth: { value: new THREE.Vector4(0, -1, 0, 1) },  // towards the Earth's centre, how much of its light reaches here
    uFQ: { value: new THREE.Vector4(0, 0, 0, 1) },      // the turn from the universe's axes to the game's (a quaternion)
    uUcam: { value: new THREE.Vector3() },  // the camera in the universe (for wide, slow patterns only)
    uEcam: { value: new THREE.Vector3() },  // the camera over the game's periodic Earth: x, z wrapped into one period (y unused)
    uFine: { value: new THREE.Vector3() },  // the camera from the nearest point of a 512 m grid in the universe: fine ground grain is read from there
    uBall: { value: new THREE.Vector4(600, 0, 0, 0) },  // the ball under the camera: its radius and the camera's height above it (km)
    uNear: { value: new THREE.Vector4(0, -1e9, 0, 1) }, // the world nearest the camera: its centre from the camera, its radius
    uStone: { value: new THREE.Vector4(0.4, 0.4, 0.4, 0) }, // the colour of the stones on that world's ground; w = how much of it is snow
    uLamp: { value: new THREE.Vector4() },  // the headlamps of the vehicle nearest the camera: where (the game's coordinates), how strong (0 = none)
    uLampDir: { value: new THREE.Vector3(0, 0, -1) },   // and which way they shine
    uNight: { value: 0 },                   // how much of the night light the things on the nearest world's ground get (index.js)
    uCars: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, // vehicles near the camera, in the game's coordinates: centre, radius of the shadow (0 = none)
  };
}

// (space's materials keep space's own sun, full and fixed: the Earth's day and night, src/game/daynight.js, is the
// Earth's. GLSL_COMMON's uSun and SUNC are the Earth's light; from here on they name space's sun.)
export const SPACE_GLSL = /* glsl */`
#undef SUNC
#define SUNC vec3(1.7, 1.6, 1.45)
#define uSun uSun0
uniform sampler2D uMap;
uniform vec4 uSp;
uniform vec4 uSp2;
uniform vec4 uHome;
uniform float uLim;
uniform vec3 uVel;
uniform vec4 uMoon;
uniform vec4 uEarth;
uniform vec4 uFQ;
uniform vec3 uUcam;
uniform vec3 uEcam;
uniform vec3 uFine;
uniform vec4 uBall;
uniform vec4 uNear;
uniform vec4 uStone;
uniform float uNight;   // on a world far from the Earth's shine: a soft light from all round, so that its night side can be walked on
const vec3 SHINE = vec3(.24, .52, .90);       // the light the planet throws back up
// the planet as the game bends it: radius in km (worked out in index.js, so that it holds in any frame)
float planetR() { return uBall.x; }
// Light on something floating in space: the sun (sh = 1 where nothing shades it), the Earth's blue-green shine
// from its side of the sky (weaker the further out), and a little starlight so that nothing is ever a black hole.
const vec3 NIGHT = vec3(.20, .21, .25);
vec3 spaceLight(vec3 n, float sh) {
  float dn = max(.5 + .5 * dot(n, uEarth.xyz), 0.);   // (never a hair under 0: its square root is taken)
  return SUNC * 2.4 * max(dot(n, uSun), 0.) * sh + SHINE * (1.5 * uEarth.w * uEarth.w * dn * sqrt(dn)) + vec3(.016, .019, .028) + NIGHT * uNight;
}
vec3 ownShine(vec3 alb) { float hi = max(alb.r, max(alb.g, alb.b)), lo = min(alb.r, min(alb.g, alb.b)); return mix(SHINE, vec3(.478), .75 * (hi - lo) / max(hi, .02)); }
float nightLift(vec3 alb) { return clamp(.3 / max(dot(alb, vec3(.3, .59, .11)), .02), 1., 2.2); }
// spaceLight for a thing of colour alb that lies on a world's ground
vec3 groundLight(vec3 alb, vec3 n, float sh) {
  float dn = max(.5 + .5 * dot(n, uEarth.xyz), 0.);
  return SUNC * 2.4 * max(dot(n, uSun), 0.) * sh + ownShine(alb) * (1.5 * uEarth.w * uEarth.w * dn * sqrt(dn)) + vec3(.016, .019, .028) + NIGHT * (uNight * nightLift(alb));
}
// In full sun a bright ground was far past white: an ice cap was a blank sheet, a cream band white, a yellow ground
// pale. s = the sun's light on a ground, times the ground's own colour: brought down by its own brightest channel,
// so its colour and its relief stay.
vec3 sunSoft(vec3 s) { return s / (1. + .45 * max(s.r, max(s.g, s.b))); }
// the big moon's shadow at p, a place counted from the camera (1 = in the sun)
float moonShade(vec3 p) {
  vec3 pc = uMoon.xyz - p; float a = dot(pc, uSun);
  if (a < 0.) return 1.;
  float d = sqrt(max(dot(pc, pc) - a * a, 0.));
  return ss(uMoon.w * .93, uMoon.w * 1.03, d);
}
// the nearest world's shadow at p, a place counted from the camera (1 = in the sun)
float nearShade(vec3 p) {
  vec3 pc = uNear.xyz - p; float a = dot(pc, uSun);
  if (a < 0.) return 1.;
  float d = sqrt(max(dot(pc, pc) - a * a, 0.));
  return ss(uNear.w * .985, uNear.w * 1.012, d);
}
// The game's sky has its bright horizon where a flat world ends; from high up the edge of the world lies lower.
// This is the game's sky with its heights counted from the true edge (the sun's place hardly moves).
vec3 skyDip(vec3 rd) {
  float R = planetR(), H = uBall.y + R;
  float sd = sqrt(max(1. - R * R / (H * H), 0.)), u = sat((rd.y + sd) / (1. + sd));
  float y = rd.y + sd * (1. - u) * (1. - u);
  return skyCol(vec3(normalize(rd.xz + vec2(1e-6, 0.)) * sqrt(max(1. - y * y, 0.)), y).xzy);
}
// far things through the thinning air: pale against the day sky first, then clear
vec3 throughAir(vec3 c, vec3 rd) { return mix(skyDip(rd), c, uSp.w); }
// A distance, squeezed to stay inside the far plane. Scaling a thing about the camera leaves its picture
// unchanged, so far things are drawn nearer than they are; the order of distances is kept.
float squeeze(float d) { float a = .5 * uLim; return d < a ? d : a + .9 * a * (1. - exp(-(d - a) / (.9 * a))); }
`;

// what a ray-traced body needs to write its own depth (three.js gives fragment shaders viewMatrix only);
// the place is counted from the camera
export const DEPTH_GLSL = /* glsl */`
uniform mat4 projectionMatrix;
float depthAt(vec3 rel) { vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.); return clamp(c.z / c.w * .5 + .5, 0., 1.); }
`;

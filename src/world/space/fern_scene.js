// ============================================================================
// Fernwood's places, drawn and moving: the table hill and its waterfall, the river, the canyon, the tar, the hills, the
// mushroom grove, the old bones, the calm spots; the T-rex on its walk, the great herd, the gliders, the little one that
// hatches. (fern_places.js: where they are and how the ground lies; fern_models.js: their shapes; fern_water.js: water.)
//
// What stands still is in three meshes (ground, things, water), placed from the clearing's own point, in the universe's
// axes; the walkers each have their place in the universe, put into the game's coordinates once a frame.
// ============================================================================
import * as THREE from 'three';
import { radiusAt } from './surface.js';
import { damp, clamp } from '../../core/math.js';
import { createChase } from './fern_chase.js';
import { kitMaterial } from './fern_kit.js';
import { longneckBody } from './longneck.js';
import * as M from './fern_models.js';
import { waterMaterial, disc, ribbon, beam, together } from './fern_water.js';
import { rex as rexModel, rexJaw, NECK, HINGE } from './fern_rex.js';
import { FALL, POOL, LAKE, SPRING, TAR, BONES, TREE, REX, HERD, SEATS, SHROOMS, FOSSILS, EGG, PATCHES, RW, riverLine, HILL, hillShape, waterAt, tarAt } from './fern_places.js';

const V3 = THREE.Vector3, { sin, cos, abs, min, max, hypot, atan2, PI, sqrt } = Math, TAU = 2 * PI, F32 = THREE.Float32BufferAttribute;
const GRASS = [0.105, 0.21, 0.05], GRASS2 = [0.16, 0.28, 0.065], EARTH = [0.24, 0.145, 0.075], SAND = [0.44, 0.35, 0.20], MUD = [0.085, 0.062, 0.045];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], st = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const lawn = (d, s) => mix(GRASS, GRASS2, 0.5 + 0.5 * sin(d * 0.21 + 2 * sin(s * 0.09)) * sin(s * 0.19 + 2 * sin(d * 0.07)));
// the colour of a patch of ground: where, how high, how level (1: flat)
const PAINT = {
  table(d, s, h, n) { const k = 0.5 + 0.5 * sin(h * 1.15 + 0.8 * sin(d * 0.12)), rock = mix([0.23, 0.20, 0.16], [0.36, 0.30, 0.22], k); return mix(rock, lawn(d, s), st(0.62, 0.86, n + (abs(d - FALL.d) < 12 && s < 420 ? -0.12 : 0))); },
  canyon(d, s, h, n) { const k = 0.5 + 0.5 * sin(h * 1.5 + 0.7 * sin(d * 0.1 + s * 0.08)), rock = mix([0.46, 0.20, 0.085], [0.66, 0.38, 0.17], k); return mix(mix(rock, [0.13, 0.26, 0.06], 0.7 * st(0.25, 0.75, sin(d * 0.37) * sin(s * 0.31 + h * 0.4))), lawn(d, s), st(0.7, 0.9, n)); },
  shore(d, s, h) { const w = waterAt(d, s); return mix(mix(EARTH, SAND, st(-0.6, 0.6, w)), lawn(d, s), st(1.6, 4.2, w)); },
  tar(d, s, h) { return mix(MUD, lawn(d, s), st(1.4, 4.2, tarAt(d, s))); },
};

export function createFernScene({ U, F, wd, src, bodies, lite = false }) {
  const r = wd.r, c = wd.c, lat = wd.lat, site = wd.site, group = new THREE.Group(), base = new THREE.Group(), UP = new V3(0, 1, 0);
  const n = new V3(), v = new V3(), w = new V3(), x = new V3(), y = new V3(), z = new V3(), g = new V3(), sc = new V3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), b3 = new THREE.Matrix4();
  const A = site.n0.clone().multiplyScalar(r), AU = A.clone().add(c);   // the clearing's point: what everything still is placed from
  const height = (p) => radiusAt(p.x, p.y, p.z, r, lat);
  const spot = (d, s, up = 0, out = new V3()) => { site.near(d, s, out); return out.multiplyScalar(height(out) + up); };   // from the world's middle
  const flat = (d, s, up, out = new V3()) => site.near(d, s, out).multiplyScalar(r + up);
  // standing at p (from the world's middle), its -z towards t
  function stand(p, t, size = 1, out = new THREE.Matrix4()) { y.copy(p).normalize(); z.copy(p).sub(t); z.addScaledVector(y, -z.dot(y)); if (z.lengthSq() < 1e-6) z.set(y.z, 0, -y.x); z.normalize(); x.crossVectors(y, z); return out.makeBasis(x, y, z).scale(sc.set(size, size, size)).setPosition(v.copy(p).sub(A)); }
  group.add(base);
  const mat = kitMaterial(src.material);

  // ---- the ground of the places: the very corners the feet read, coloured by height and slope
  {
    const P = [], N = [], C = [], I = [], e1 = new V3(), e2 = new V3();
    for (const p of PATCHES) {
      const { nd, ns, H, step } = p, id = new Int32Array(nd * ns).fill(-1), paint = PAINT[p.id];
      const corner = (i, j) => {
        const k = i + j * nd; if (id[k] >= 0) return id[k];
        const d = p.d0 + i * step, s = p.s0 + j * step, h = H[k], at = (a, b) => H[clamp(a, 0, nd - 1) + clamp(b, 0, ns - 1) * nd];
        const gd = (at(i + 1, j) - at(i - 1, j)) / (2 * step), gs = (at(i, j + 1) - at(i, j - 1)) / (2 * step), l = 1 / sqrt(1 + gd * gd + gs * gs);
        site.near(d, s, e1); e2.copy(e1).addScaledVector(site.w, -gd).addScaledVector(site.side, -gs).normalize(); e1.multiplyScalar(r + h).sub(A);
        id[k] = P.length / 3; P.push(e1.x, e1.y, e1.z); N.push(e2.x, e2.y, e2.z); C.push(...paint(d, s, h, l), 7); return id[k];
      };
      for (let j = 0; j < ns - 1; j++) for (let i = 0; i < nd - 1; i++) {
        const k = i + j * nd; if (!(H[k] > 0 || H[k + 1] > 0 || H[k + nd] > 0 || H[k + nd + 1] > 0)) continue;
        const a = corner(i, j), b = corner(i + 1, j), e = corner(i, j + 1), f = corner(i + 1, j + 1); I.push(a, e, b, b, e, f);
      }
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new F32(P, 3)); G.setAttribute('normal', new F32(N, 3)); G.setAttribute('aC', new F32(C, 4)); G.setAttribute('aW', new F32(new Float32Array(P.length / 3 * 4), 4)); G.setIndex(I);
    // (which side of a triangle is its face depends on the order of d, s and up: turned if it looks down)
    const i0 = I[0] * 3, i1 = I[1] * 3, i2 = I[2] * 3; e1.set(P[i1] - P[i0], P[i1 + 1] - P[i0 + 1], P[i1 + 2] - P[i0 + 2]); e2.set(P[i2] - P[i0], P[i2 + 1] - P[i0 + 1], P[i2 + 2] - P[i0 + 2]);
    if (e1.cross(e2).dot(site.n0) < 0) { for (let k = 0; k < I.length; k += 3) { const t = I[k]; I[k] = I[k + 1]; I[k + 1] = t; } G.setIndex(I); }
    const ground = new THREE.Mesh(G, mat); ground.name = 'fernwood ground'; base.add(ground);
  }

  // ---- what stands still, in one mesh
  const solids = [], caps = [], solid = (d, s, up, R) => solids.push({ u: spot(d, s, up).add(c), r: R, d: 0 });
  {
    const parts = [], add = (geo, M4) => parts.push([geo, M4]), p = new V3(), t = new V3();
    add(M.giantTree(), stand(spot(TREE.d, TREE.s, -0.6, p), spot(0, 0, 0, t), 1.15)); solid(TREE.d, TREE.s, 1, 4.6);
    add(M.bones(), stand(spot(BONES.d, BONES.s, 0, p), spot(-20, -150, 0, t), 1)); { site.near(-20, -150, t).sub(site.near(BONES.d, BONES.s, p)); const l = hypot(t.dot(site.w), t.dot(site.side)), ed = t.dot(site.w) / l, es = t.dot(site.side) / l; solid(BONES.d + ed * 9.6, BONES.s + es * 9.6, 1, 1.7); solid(BONES.d + ed * 11.8, BONES.s + es * 11.8, 0.8, 1.2); }
    for (const a of SEATS) add(M.seat(), stand(spot(a.d, a.s, 0, p), spot(a.to[0], a.to[1], 0, t), 1));
    const reds = [[[0.80, 0.13, 0.07], [0.97, 0.90, 0.75]], [[0.36, 0.20, 0.62], [0.80, 0.90, 0.98]], [[0.95, 0.50, 0.10], [1, 0.93, 0.70]]];
    SHROOMS.forEach(([d, s, h], i) => { add(M.shroom(...reds[i % 3]), stand(spot(d, s, 0, p), spot(d + 5 * sin(i * 2), s + 5 * cos(i * 2), 0, t), h)); solid(d, s, 0.6, 0.15 * h + 0.1); caps.push({ u: spot(d, s, h).add(c), R: 0.62 * h, h }); });
    for (const [d, s, a] of [[TAR[0].d + 5, TAR[0].s - 4, 0.4], [TAR[0].d - 6, TAR[0].s + 7, 2.2], [TAR[1].d + 2, TAR[1].s + 2, 4]]) add(M.log(), stand(flat(d, s, 0.1, p), flat(d + 9 * sin(a), s + 9 * cos(a), 0, t), 1.1));
    let count = 0; for (const [G] of parts) count += G.attributes.position.count;
    const P = new Float32Array(count * 3), N = new Float32Array(count * 3), C = new Float32Array(count * 4); let o = 0;
    for (const [G, M4] of parts) {
      const a = G.attributes.position, b = G.attributes.normal; C.set(G.attributes.aC.array, o * 4);
      for (let i = 0; i < a.count; i++, o++) { v.fromBufferAttribute(a, i).applyMatrix4(M4).toArray(P, o * 3); v.fromBufferAttribute(b, i).transformDirection(M4).toArray(N, o * 3); }
      G.dispose();
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new F32(P, 3)); G.setAttribute('normal', new F32(N, 3)); G.setAttribute('aC', new F32(C, 4)); G.setAttribute('aW', new F32(new Float32Array(count * 4), 4));
    const things = new THREE.Mesh(G, mat); things.name = 'fernwood things'; base.add(things);
  }

  // ---- the water, the tar: one mesh too (after the sky of this world, before the smoke)
  const wet = waterMaterial(U), once = (geo) => { const m = new THREE.InstancedMesh(geo, wet, 1); m.setMatrixAt(0, m4.identity()); m.frustumCulled = false; m.renderOrder = 6.7; return m; };
  {
    const lay = (o, up, k, R = o.R + 0.8) => [disc(k, R > 20 ? 56 : 32, R), stand(flat(o.d, o.s, up), flat(o.d + 50, o.s, up))], arr = (p) => v.copy(p).sub(A).toArray();
    // a ribbon along points [d, s, metres along], its half width and its height at each
    const run = (kind, L, half, up, fade, across) => ribbon(kind, L.map((p, i) => {
      const a = L[max(i - 1, 0)], b = L[min(i + 1, L.length - 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, ed = -(b[1] - a[1]) / l, es = (b[0] - a[0]) / l, h = half(i), hh = up(i, p);
      return { p: arr(flat(p[0] + ed * h, p[1] + es * h, hh, w)), q: arr(flat(p[0] - ed * h, p[1] - es * h, hh, w)), n: site.near(p[0], p[1], w).toArray(), al: p[2], h: fade(i, L.length) };
    }), across);
    const top = []; for (let i = 0; i <= 8; i++) top.push([SPRING.d + 1.4 * sin(i * 0.8) * (1 - i / 8), SPRING.s + (FALL.s - SPRING.s) * i / 8, 4 + i * 2.7]);
    const fall = (half, out, shift) => { const rows = []; for (let i = 0; i <= 16; i++) { const t = i / 16, s = FALL.s - (FALL.s - FALL.foot + out) * t, h = 0.25 + FALL.top * (1 - t * t) + (i ? 0 : 0.05), W = half * (1 + 0.25 * t);
      rows.push({ p: arr(flat(FALL.d + shift - W, s, h, w)), q: arr(flat(FALL.d + shift + W, s, h, w)), n: site.near(FALL.d, s, w).addScaledVector(site.side, -1.2).normalize().toArray(), al: 38 * t, h: t }); } return ribbon(2, rows, 4); };
    const foam = (d, s, R, up) => [disc(6, 24, R), stand(flat(d, s, up), flat(d + 50, s, up))];
    const water = once(together([lay(LAKE, 0.2, 1), lay(POOL, 0.21, 1), lay(SPRING, FALL.top + 0.16, 1, 5),
      [run(0, riverLine, () => RW + 0.5, () => 0.23, (i, l) => (i > l - 3 ? (l - 1 - i) / 2 : 1), 2), null], [run(0, top, (i) => 2.4 + 0.2 * i, () => FALL.top + 0.2, () => 1, 2), null],
      ...TAR.map((t) => lay(t, 0.16, 3)), foam(FALL.d, FALL.foot, 7.5, 0.34), foam(FALL.d - 3, FALL.foot + 1, 4.5, 0.6), foam(FALL.d + 3, FALL.foot + 1.5, 4.5, 0.75), [fall(4.3, 0, 0), null], [fall(2.4, 1.2, -0.6), null]]));
    water.name = 'fernwood water'; base.add(water);
  }

  // ---- slow bubbles in the tar
  const NBUB = 9, bubbles = new THREE.InstancedMesh(M.bubble(), mat, NBUB); bubbles.frustumCulled = false; bubbles.name = 'fernwood tar'; base.add(bubbles);
  const bub = Array.from({ length: NBUB }, (_, i) => { const t = TAR[i % 3], a = i * 2.4, R = t.R * (0.25 + 0.5 * ((i * 0.37) % 1)); return { M: stand(flat(t.d + R * cos(a), t.s + R * sin(a), 0.12), flat(t.d + 40, t.s, 0)), t: i * 0.61, s: 0.5 + 0.5 * ((i * 0.71) % 1) }; });

  // ---- the hills: one shape, 1 m wide each way and 1 m high, stretched for each
  const NH = 22, hills = (() => {
    const P = [], N = [], C = [], I = [], R = 22, S = 40, aw = 180, k0 = HILL * aw;   // aw: a usual width (what depends on it is small)
    const yOf = (t) => hillShape(t) - t * t / (2 * r * HILL);
    for (let i = 0; i <= R + 1; i++) {
      const t = min(i / R, 1), tw = t * (1 + HILL * aw * aw * hillShape(t) / r), e = 1e-3, dy = (yOf(min(t + e, 1)) - yOf(max(t - e, 0))) / (min(t + e, 1) - max(t - e, 0)), yy = yOf(t) - (i > R ? 0.08 : 0);
      for (let j = 0; j < S; j++) {
        const a = j / S * TAU, ca = cos(a), sa = sin(a); P.push(tw * ca, yy, tw * sa);
        v.set(-dy * k0 * ca / aw, 1 / (HILL * aw * aw), -dy * k0 * sa / aw).normalize(); N.push(v.x, v.y, v.z);
        const f = 0.5 + 0.5 * sin(3 * a + 7 * t) * sin(9 * t + 2 * sin(2 * a)); C.push(...mix(mix(GRASS, GRASS2, f), [0.24, 0.23, 0.11], 0.35 * st(0.3, 0.55, t) * st(0.9, 0.6, t) * f), 7);
        if (i) { const b = (j + 1) % S, p = (i - 1) * S, o = i * S; I.push(p + j, p + b, o + j, o + j, p + b, o + b); }
      }
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new F32(P, 3)); G.setAttribute('normal', new F32(N, 3)); G.setAttribute('aC', new F32(C, 4)); G.setAttribute('aW', new F32(new Float32Array(P.length / 3 * 4), 4)); G.setIndex(I);
    const m = new THREE.InstancedMesh(G, mat, NH); m.count = 0; m.frustumCulled = false; m.name = 'fernwood hills'; group.add(m); return m;
  })();
  const hillAt = new V3(1e9, 0, 0), hillA = new V3(), found = [];
  function lay(du) {
    if (hillAt.distanceTo(du) * r < 60) return; hillAt.copy(du); hillA.copy(du).multiplyScalar(r);
    site.places.hillsNear(du, 1900, found); found.sort((a, b) => a.n.distanceToSquared(du) - b.n.distanceToSquared(du));
    hills.count = min(found.length, NH); for (let i = 0; i < hills.count; i++) { const h = found[i]; hills.setMatrixAt(i, m4.compose(v.copy(h.n).multiplyScalar(r).sub(hillA), q.setFromUnitVectors(UP, h.n), sc.set(h.w, h.H, h.w))); }
    hills.instanceMatrix.needsUpdate = true;
  }

  // ---- soft round shadows under the big ones
  const NS = 24, shades = new THREE.InstancedMesh(disc(4, 24), wet, NS); shades.count = 0; shades.frustumCulled = false; shades.renderOrder = 6.65; shades.name = 'fernwood shades'; group.add(shades); let ns = 0;
  // under the direction n (of the universe), R metres wide each way
  const shade = (dir, R, up = 0.12) => { if (ns >= NS) return; const h = height(dir); shades.setMatrixAt(ns++, m4.compose(F.toGame(g.copy(dir).multiplyScalar(h + up).add(c)), q.setFromUnitVectors(UP, F.dirToGame(v.copy(dir))), sc.set(R, R, R))); };
  // a walker's place in the game: p (universe), looking along h (a direction), upright
  const Qu = new THREE.Quaternion();
  function basis(up, h, bank = 0) {   // the turn of something that looks along -z
    y.copy(up); z.copy(h).negate(); z.addScaledVector(y, -z.dot(y)).normalize(); x.crossVectors(y, z); Qu.setFromRotationMatrix(b3.makeBasis(x, y, z)); if (bank) Qu.multiply(q2.setFromAxisAngle(z.set(0, 0, 1), bank)); if (F.turned) Qu.premultiply(F.q); return Qu;
  }

  // ---- the T-rex: round its loop at a walk; now and then it stops, lifts its head and calls. It runs after the duck (fern_chase.js: what it has
  // in mind); to someone on the long-neck's back, or as tall as itself, it bows its head
  const rexMat = kitMaterial(src.material), RW8 = rexMat.uniforms.uWh.value, rexMesh = new THREE.Mesh(rexModel(), rexMat); rexMesh.frustumCulled = false; rexMesh.name = 'T-rex'; group.add(rexMesh);
  const jawMesh = new THREE.Mesh(rexJaw(), rexMat), neckAt = new V3(...NECK), hinge = new V3(...HINGE).sub(neckAt), Y1 = new V3(0, 1, 0); jawMesh.frustumCulled = false; jawMesh.name = 'T-rex jaw'; rexMesh.add(jawMesh);
  const chase = createChase(), mind = chase.o, X = { duck: [0, 0], cam: [0, 0], near: 1e9, prey: false, still: false, trees: [] };
  const rex = { u: new V3(), up: new V3(), pos: new V3(), mind, h: 0, lean: 0, run: 0, ph: 0, call: 0, wait: 16, neck: 0, yaw: 0, jaw: 0, near: 1e9, calls: 0, steps: 0, tall: 7.4, visible: false };
  const rexBody = [0, 1].map(() => { const b = { x: 0, y: -1e9, z: 0, r: 0 }; bodies.push(b); return b; }), HIP = 4.1, HIPZ = 0.5, X1 = new V3(1, 0, 0);
  const plane = (p, out) => { g.copy(p).sub(c).normalize(); const k = r / max(0.2, g.dot(site.n0)); out[0] = g.dot(site.w) * k; out[1] = g.dot(site.side) * k; return out; };
  const roar = () => { rex.wait = 26 + 20 * Math.random(); rex.call = 3.4; rex.calls++; };
  function rexStep(dt, time, pU, camU, show) {
    plane(camU, X.cam); plane(pU, X.duck); X.near = rex.near; X.still = rex.call > 0; X.prey = api.prey && pU.distanceTo(c) - height(g) < 9;   // (g: the way to the duck, from plane; not one that flies high)
    X.trees.length = 0; if (mind.mood === 2 || mind.mood === 4) for (const o of api.trunks) if (o.r > 0.8) X.trees.push([...plane(o.u, [0, 0]), o.r]);
    const seen = mind.seen; chase.step(dt, X); if (mind.seen !== seen) roar();
    const idle = mind.mood === 0, greet = idle && rex.near < 24 && !X.prey, after = mind.mood === 1 || mind.mood === 2, amp = min(1, mind.go / 2), p0 = rex.ph;
    const fast = rex.run = damp(rex.run, st(4, 10, mind.go), 6, dt); rex.ph += mind.go * dt * (0.85 - 0.2 * fast);
    if (mind.go > 0.6 && Math.floor(rex.ph / PI) !== Math.floor(p0 / PI)) rex.steps++;
    rex.wait -= dt; if (rex.wait < 0 && idle && !greet) roar(); if (show && rex.call <= 0) { rex.call = 3.4; rex.calls++; }
    rex.call = max(0, rex.call - dt);
    site.near(mind.d, mind.s, rex.up); const h = height(rex.up); rex.h = abs(h - rex.h) < 40 ? damp(rex.h, h, 12, dt) : h; rex.u.copy(rex.up).multiplyScalar(rex.h + 0.3 * fast * abs(sin(rex.ph))).add(c);
    w.copy(site.w).multiplyScalar(cos(mind.h)).addScaledVector(site.side, sin(mind.h)); const Q = basis(rex.up, w);
    F.toGame(rexMesh.position.copy(rex.u)); rexMesh.quaternion.copy(Q); rex.pos.copy(rexMesh.position); rex.near = rex.u.distanceTo(pU);
    // it leans forward to run and to bite, about its hips; its legs stay under it
    rex.lean = damp(rex.lean, -0.13 * fast, 4, dt); const lean = rex.lean - 0.33 * mind.lunge, sl = sin(lean), cl = cos(lean);
    rexMesh.position.add(v.set(0, HIP - (HIP * cl - HIPZ * sl), HIPZ - (HIP * sl + HIPZ * cl) + 0.2 * mind.lunge).applyQuaternion(Q)); rexMesh.quaternion.multiply(q2.setFromAxisAngle(X1, lean));
    const cry = rex.call > 0 ? st(3.4, 2.7, rex.call) * st(0, 0.6, rex.call) : 0; basis(rex.up, w); x.crossVectors(w, rex.up); v.copy(pU).sub(rex.u);
    const turn = atan2(-v.dot(x), v.dot(w)), side = greet ? clamp(turn, -0.8, 0.8) : after ? (abs(turn) < 2.4 ? clamp(turn, -0.95, 0.95) : 0) : 0.22 * sin(time * 0.4) + 0.34 * mind.sulk * sin(mind.t * 8);
    rex.yaw = damp(rex.yaw, side, after ? 5 : mind.sulk > 0 ? 9 : 1.6, dt); rex.neck = damp(rex.neck, greet ? -0.62 + 0.05 * sin(time * 2) : 0.42 * cry + 0.05 * sin(rex.ph * 2) * amp - 0.04 - 0.3 * mind.sulk, greet ? 1.3 : 3, dt); rex.jaw = damp(rex.jaw, cry > 0.3 ? 0.5 + 0.02 * sin(time * 31) : 0.04 * fast, 7, dt);
    const neck = rex.neck + 0.3 * mind.rear - 0.92 * mind.lunge, jaw = min(0.62, rex.jaw + 0.55 * mind.gape);
    for (const i of [0, 1]) { const f = rex.ph + i * PI; RW8[i].set(0, (0.42 + 0.16 * fast) * amp * sin(f) - lean, (0.3 + 0.25 * fast) * amp * max(0, cos(f)), 0); }
    RW8[2].set(0, (0.12 + 0.25 * fast) * sin(fast > 0.05 ? rex.ph * 2 : time * 1.7), 0, 0); RW8[4].set(rex.yaw, neck, 0.05 * amp * sin(rex.ph * 2), 0); RW8[5].set(0.13 * sin(rex.ph) * amp + 0.08 * sin(time * 0.6), 0.03 * sin(time * 0.8) - 0.1 * cry, 0, 0);
    // the jaw hangs at its hinge, at the back of the mouth, wherever the neck takes the head
    jawMesh.quaternion.setFromAxisAngle(Y1, rex.yaw).multiply(q2.setFromAxisAngle(X1, neck)); jawMesh.position.copy(hinge).applyQuaternion(jawMesh.quaternion).add(neckAt); jawMesh.position.y += RW8[4].z; jawMesh.quaternion.multiply(q2.setFromAxisAngle(X1, -jaw));
  }

  // ---- the great herd: five giants and two young ones, all along one loop round the meadow under the waterfall
  const long = longneckBody(), herdMats = [0, 1].map(() => kitMaterial(src.material)), herdMesh = herdMats.map((m, i) => { const o = new THREE.InstancedMesh(long, m, i ? 3 : 4); o.frustumCulled = false; o.name = 'great herd'; group.add(o); return o; });
  const HERDS = [[0, 2.4], [30, 2.1], [52, 1.05], [66, 2.5], [100, 2.2], [122, 0.95], [140, 2.35]].map(([back, size], i) => ({ back, size, i, u: new V3(), up: new V3(), pos: new V3(), side: 3.2 * sin(i * 2.6) }));
  const herd = { a: 1.4, go: 1.7, ph: 0, neck: [0, 0], sing: 0, near: 1e9, tall: 21, visible: false, members: HERDS, pos: new V3() };
  const LEG = [0, PI, PI * 1.5, PI * 0.5], pace = (a) => hypot(HERD.a * sin(a), HERD.b * cos(a));
  function herdStep(dt, time, pU) {
    herd.go = damp(herd.go, herd.sing > 0 ? 0 : 1.7, 0.9, dt); herd.sing = max(0, herd.sing - dt); herd.a += herd.go * dt / pace(herd.a); herd.ph += herd.go * dt * 0.42; herd.near = 1e9;
    const amp = min(1, herd.go / 1.3);
    herdMats.forEach((m, k) => { const W = m.uniforms.uWh.value, f = herd.ph + k * 1.9; LEG.forEach((o, i) => W[i].set(0, 0.27 * amp * sin(f + o), 0.14 * amp * max(0, cos(f + o)), 0));
      const lift = herd.sing > 0 ? 0.24 + 0.05 * sin(time * 1.3 + k * 2) : -0.1 - 0.22 * max(0, sin(time * 0.13 + k * 2.2)); herd.neck[k] = damp(herd.neck[k], lift, 0.9, dt); W[4].set((herd.sing > 0 ? 0.35 : 0.14) * sin(time * 0.35 + k * 2.4), herd.neck[k], 0.04 * amp * sin(f * 2), 0); W[5].set(0.12 * sin(time * 0.5 + k), 0.03 * sin(time * 0.7), 0, 0); });
    let a = herd.a, at = 0; const n2 = [0, 0];
    for (const o of HERDS) {
      while (at < o.back) { const s = min(4, o.back - at); a -= s / pace(a); at += s; }
      const ca = cos(a), sa = sin(a), l = pace(a); site.near(HERD.d + (HERD.a + o.side) * ca, HERD.s + (HERD.b + o.side) * sa, o.up); o.u.copy(o.up).multiplyScalar(height(o.up) - 0.05).add(c);
      w.copy(site.w).multiplyScalar(-HERD.a * sa / l).addScaledVector(site.side, HERD.b * ca / l); basis(o.up, w);
      const k = o.i & 1; herdMesh[k].setMatrixAt(n2[k]++, m4.compose(F.toGame(o.pos.copy(o.u)), Qu, sc.set(o.size, o.size, o.size))); const e = o.u.distanceTo(pU); if (e < herd.near) { herd.near = e; herd.pos.copy(o.pos); }
      shade(o.up, 2.9 * o.size);
    }
    herdMesh.forEach((m, k) => { m.count = n2[k]; m.instanceMatrix.needsUpdate = true; });
  }

  // ---- the gliders: over the waterfall, over the clearing, and a few that keep company with the duck wherever it goes
  const NG = 11, gl = new THREE.InstancedMesh(M.glider(), kitMaterial(src.material), NG), GW = gl.material.uniforms.uWh.value; gl.frustumCulled = false; gl.name = 'great gliders'; group.add(gl);
  const flocks = [{ n: site.near(-110, 440), h: 66, R: 62 }, { n: site.near(70, 40), h: 44, R: 85 }, { n: site.near(0, 0), h: 58, R: 74, with: true, k: 0 }], gliders = Array.from({ length: NG }, (_, i) => ({ f: i < 4 ? 0 : i < 7 ? 1 : 2, a: i * 2.1, i, R: 0.65 + 0.5 * ((i * 0.618) % 1), up: 14 * ((i * 0.37) % 1) - 4, s: 1.1 + 0.55 * ((i * 0.83) % 1), dir: i % 3 ? 1 : -1, u: new V3(), pos: new V3() }));
  const sky = { near: 1e9, pos: new V3(), tall: 2.6, visible: false, members: gliders };
  function glide(dt, time, pU, du) {
    const e = flocks[2]; { const d = e.n.distanceTo(du) * r; if (d > 900) { e.n.copy(du); e.k = 0; } else if (d > 40) e.n.lerp(du, min(1, 13 * dt / d)).normalize(); e.k = min(1, e.k + dt / 4); }
    const ground = max(height(e.n), height(du)) - r; sky.near = 1e9;
    const beat = max(0, sin(time * 0.33)) * sin(time * 5.2); GW[0].set(0, 0.06 + 0.32 * beat, 0, 0); GW[1].set(0, -0.06 - 0.32 * beat, 0, 0); GW[4].set(0.25 * sin(time * 0.5), 0, 0, 0);
    let k = 0;
    for (const o of gliders) {
      const f = flocks[o.f], R = f.R * o.R; o.a += o.dir * 11 * dt / R; n.copy(f.n); x.crossVectors(n, abs(n.y) < 0.9 ? UP : v.set(1, 0, 0)).normalize(); z.crossVectors(x, n); const X = x.clone(), Z = z.clone();
      o.u.copy(n).multiplyScalar(r + f.h + o.up + (f.with ? ground : 0) + 3 * sin(time * 0.4 + o.i)).addScaledVector(X, R * cos(o.a)).addScaledVector(Z, R * sin(o.a)); w.copy(X).multiplyScalar(-sin(o.a) * o.dir).addScaledVector(Z, cos(o.a) * o.dir);
      // it flies along its own +x, and leans into the turn
      y.copy(n); x.copy(w); z.crossVectors(x, y); Qu.setFromRotationMatrix(b3.makeBasis(x, y, z)).multiply(q2.setFromAxisAngle(v.set(1, 0, 0), o.dir * 0.34)); if (F.turned) Qu.premultiply(F.q);
      n.copy(o.u).normalize(); o.u.add(c); const s = o.s * (f.with ? f.k : 1); if (s < 0.02) continue;
      gl.setMatrixAt(k++, m4.compose(F.toGame(o.pos.copy(o.u)), Qu, sc.set(s, s, s))); const d = o.u.distanceTo(pU); if (d < sky.near) { sky.near = d; sky.pos.copy(o.pos); }
      if (d < 260) shade(n, 2.2 * s, 0.14);
    }
    gl.count = k; gl.instanceMatrix.needsUpdate = true;
  }

  // ---- things to find: five golden shells (mask: the ones already found), the egg; a beam of light stands on each
  const NF = FOSSILS.length, shells = new THREE.InstancedMesh(M.fossil(), mat, NF); shells.frustumCulled = false; shells.name = 'fernwood fossils'; group.add(shells);
  const beams = new THREE.InstancedMesh(beam(), wet, NF + 1); beams.frustumCulled = false; beams.renderOrder = 6.72; beams.name = 'fernwood beams'; group.add(beams);
  const egg = new THREE.Mesh(M.rareEgg(), mat); egg.name = 'rare egg'; base.add(egg); egg.applyMatrix4(stand(spot(EGG.d, EGG.s, -0.05), spot(FALL.d, 300)));
  const finds = FOSSILS.map((f) => ({ u: spot(f.d, f.s, f.up).add(c), up: site.near(f.d, f.s) })), eggU = spot(EGG.d, EGG.s, 0.6).add(c), eggN = eggU.clone().sub(c).normalize(), got = { mask: 0, egg: false };
  function shine(time) {
    let a = 0, b = 0;
    finds.forEach((o, i) => { if (got.mask >> i & 1) return; q.setFromUnitVectors(UP, F.dirToGame(v.copy(o.up))); q2.setFromAxisAngle(UP, time * 0.9 + i); F.toGame(g.copy(o.u)).addScaledVector(v, 0.12 * sin(time * 1.6 + i)); shells.setMatrixAt(a++, m4.compose(g, q2.premultiply(q), sc.set(1, 1, 1))); g.addScaledVector(v, -0.8); beams.setMatrixAt(b++, m4.compose(g, q, sc.set(0.55, 9, 0.55))); });
    if (!got.egg) { q.setFromUnitVectors(UP, F.dirToGame(v.copy(eggN))); beams.setMatrixAt(b++, m4.compose(F.toGame(g.copy(eggU)).addScaledVector(v, -0.5), q, sc.set(0.8, 6, 0.8))); }
    egg.visible = !got.egg; shells.count = a; beams.count = b; shells.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
  }

  // ---- who hatched: it trots after the duck, in Fernwood
  const pupMat = kitMaterial(src.material), PW = pupMat.uniforms.uWh.value, pup = new THREE.Mesh(M.hatchling(), pupMat); pup.frustumCulled = false; pup.visible = false; pup.name = 'hatchling'; group.add(pup);
  const baby = { n: new V3(), h: new V3(1, 0, 0), ph: 0, go: 0, hop: 0, fresh: true, pos: new V3() };
  function follow(dt, time, du) {
    if (baby.fresh || baby.n.distanceTo(du) * r > 70) { baby.fresh = false; baby.n.copy(du); baby.n.addScaledVector(site.side, 2.4 / r).normalize(); }
    v.copy(du).sub(baby.n); const d = v.length() * r; const want = d > 2.6 ? min(26, (d - 2.2) * 2.4) : 0; baby.go = damp(baby.go, want, 6, dt);
    if (d > 0.3) { v.normalize(); baby.h.lerp(v, 1 - Math.exp(-7 * dt)).normalize(); if (baby.go > 0.05) baby.n.addScaledVector(v, min(baby.go * dt, max(0, d - 1.6)) / r).normalize(); }
    baby.ph += (baby.go * 1.6 + (baby.go > 0.3 ? 4 : 0)) * dt; baby.hop = max(0, baby.hop - dt); const amp = min(1, baby.go / 2), jump = abs(sin(baby.ph)) * 0.16 * amp + (baby.hop > 0 ? abs(sin(baby.hop * 7)) * 0.7 : 0);
    basis(baby.n, baby.h); F.toGame(pup.position.copy(baby.n).multiplyScalar(height(baby.n) + jump).add(c)); baby.pos.copy(pup.position); pup.quaternion.copy(Qu);
    PW[0].set(0, 0.7 * amp * sin(baby.ph), 0, 0); PW[1].set(0, -0.7 * amp * sin(baby.ph), 0, 0); PW[4].set(0.25 * sin(time * 0.9), 0.12 * sin(time * 1.3), 0, 0); PW[5].set(0.5 * sin(time * 6) * (0.3 + 0.7 * amp), 0, 0, 0); shade(baby.n, 0.5, 0.06);
  }

  const du = new V3(); let warm = true;
  // once a frame. close: the duck is over this world's ground; pU: the duck, in the universe
  function update(dt, time, close, pU, camU) {
    du.copy(pU).sub(c).normalize(); const far = hypot(pU.x - AU.x, pU.y - AU.y, pU.z - AU.z), near = close && far < 2600, on = near || warm;
    base.visible = shells.visible = beams.visible = on; hills.visible = close || warm; gl.visible = sky.visible = close || warm; rexMesh.visible = rex.visible = on; herd.visible = on; for (const m of herdMesh) m.visible = on; pup.visible = warm || (close && got.egg); ns = 0;
    for (const b of rexBody) { b.y = -1e9; b.r = 0; }
    if (!(close || warm)) { shades.visible = false; rex.near = herd.near = sky.near = 1e9; return; }
    lay(du); F.toGame(hills.position.copy(hillA).add(c)); if (F.turned) hills.quaternion.copy(F.q); else hills.quaternion.identity();
    glide(dt, time, pU, du); if (got.egg) follow(dt, time, du); else baby.fresh = true;
    if (on) {
      F.toGame(base.position.copy(AU)); if (F.turned) base.quaternion.copy(F.q); else base.quaternion.identity();
      rexStep(dt, time, pU, camU, api.show > 0 && api.show < 0.1); shade(rex.up, 3.4); herdStep(dt, time, pU); shine(time);
      if (near && mind.solid) rexBody.forEach((b, i) => { v.set(i ? 1.1 : -1.1, 0.9, 0.4).applyQuaternion(rexMesh.quaternion).add(rexMesh.position); b.x = v.x; b.y = v.y; b.z = v.z; b.r = 1.0; });
      bub.forEach((o, i) => { const t = (time * 0.22 + o.t) % 1, k = o.s * st(0, 0.75, t) * (t > 0.94 ? 0 : 1); bubbles.setMatrixAt(i, m4.copy(o.M).scale(sc.set(max(k, 1e-3), max(k * 0.8, 1e-3), max(k, 1e-3)))); }); bubbles.instanceMatrix.needsUpdate = true;
    } else rex.near = herd.near = 1e9;
    // the wow moment: the flocks come low over the meadow
    api.show = max(0, api.show - dt); const f = flocks[0], k = api.show > 0 ? 1 : 0; f.h = damp(f.h, k ? 40 : 66, 0.5, dt); f.n.lerp(k ? lowN : highN, 1 - Math.exp(-0.5 * dt)).normalize();
    shades.count = ns; shades.visible = ns > 0; shades.instanceMatrix.needsUpdate = true; warm = false;
  }
  const highN = site.near(-110, 440), lowN = site.near(-122, 345);
  const place = (d, s) => spot(d, s).add(c);
  // prey: may the T-rex run after the duck now? trunks: the solid things near the duck (fernwood.js)
  const api = { group, update, solids, caps, rex, herd, sky, baby, got, finds, eggU, show: 0, prey: false, trunks: [], place,
    seats: SEATS.map((o) => ({ id: o.id, u: place(o.d, o.s), to: place(o.to[0], o.to[1]) })) };
  return api;
}

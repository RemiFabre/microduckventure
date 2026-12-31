import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { fbm, ihash } from '../../core/math.js';
import { OUT, SPACE_GLSL, KM } from './common.js';
import { ringDensity } from './bodies.js';
import { hashu, hollowAt } from './surface.js';
import { onRiver } from './rivers.js';

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 iA, iB, iC;   // centre as seen from the camera + radius, how it lies, (seed, kind, tumble speed, how much of the world's own colour: stones on the ground)
out vec3 vWp; out vec3 vN; out vec3 vOp; out vec3 vOn; flat out vec4 vM; flat out vec4 vQ; flat out vec4 vQ2;
void main() {
  float ang = uTime * iC.z;
  vec3 ax = normalize(vec3(hs(iC.x), hs(iC.x + .31), hs(iC.x + .73)) - .5);
  vec4 qs = vec4(ax * sin(ang * .5), cos(ang * .5));
  // how a rock lies is kept in the universe's axes: uFQ turns it into the game's
  vec3 wp = iA.xyz + qrot(uFQ, qrot(qs, qrot(iB, position))) * iA.w;
  float d = length(iA.xyz), k = squeeze(d) / d;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (wp * k), 1.);
  vWp = wp; vN = qrot(uFQ, qrot(qs, qrot(iB, normal))); vOp = position; vOn = normal; vM = iC; vQ = iB; vQ2 = qs;
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vOp; in vec3 vOn; flat in vec4 vM; flat in vec4 vQ; flat in vec4 vQ2;
// the rock detail texture read along the three axes: v = (slope, height, mottling), bump = the slope as a tilt
void tri(vec3 p, vec3 w, out vec4 v, out vec3 bump) {
  vec4 x = texture(uDetailTex, p.zy), y = texture(uDetailTex, p.xz), z = texture(uDetailTex, p.xy);
  v = x * w.x + y * w.y + z * w.z;
  vec2 a = x.rg * 2. - 1., b = y.rg * 2. - 1., c = z.rg * 2. - 1.;
  bump = vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z;
}
void main() {
  vec3 n = normalize(vN), on = normalize(vOn);
  vec3 w = abs(on); w *= w; w *= w; w /= (w.x + w.y + w.z);
  vec3 tp = vOp * (1.3 + vM.x) + vM.x * 17.;
  vec4 A, B; vec3 ba, bb;
  tri(tp * .30, w, A, ba); tri(tp * 1.3, w, B, bb);
  vec3 N = normalize(n + qrot(uFQ, qrot(vQ2, qrot(vQ, ba * .9 + bb * .6))) * .8);
  vec3 v = vWp; float d = length(v); vec3 rd = v / d;
  int kind = int(vM.y + .5);
  vec3 alb; float gloss = .08, shin = 12.;
  if (kind == 0) alb = mix(vec3(.17, .155, .14), vec3(.44, .37, .30), ss(.3, .7, A.a)) * (.45 + 1.1 * B.b);
  else if (kind == 1) { alb = mix(vec3(.50, .62, .74), vec3(.86, .92, .97), A.a) * (.6 + .6 * B.b); gloss = .9; shin = 60.; }
  else { alb = mix(vec3(.30, .20, .11), vec3(.62, .45, .22), ss(.35, .65, A.a)) * (.5 + .9 * B.b); gloss = .5; shin = 26.; }
  alb = mix(alb, uStone.rgb * (.5 + B.b) * (.7 + .6 * A.a), vM.w);   // a stone on a world's ground is made of that world
  float ao = .55 + .6 * A.b;
  float sh = moonShade(vWp) * nearShade(vWp) * ss(-.25, .2, dot(n, uSun));
  // (a stone on a world's ground takes the sun as that ground does, sunSoft: or it would be brighter than what it lies on)
  vec3 sun = alb * (SUNC * 2.4 * max(dot(N, uSun), 0.) * sh);
  vec3 c = (alb * groundLight(alb, N, sh) + (sunSoft(sun) - sun) * (vM.w * (1. - uStone.w))) * ao;
  vec3 Hh = normalize(uSun - rd);
  c += SUNC * 2.4 * sh * gloss * pow(max(dot(N, Hh), 0.), shin) * max(dot(N, uSun), 0.) * 1.5;
  if (kind == 1) c += SHINE * .25 * pow(sat(1. - dot(N, -rd)), 3.);   // ice takes the planet's blue at its edges
  fragColor = fin(throughAir(c, rd));
}`;

// a lumpy rock: a sphere pushed in and out by noise and a few flat dents, then squashed
function rockGeometry(detail, seed) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, nr = new Float32Array(p.count * 3);
  const dents = []; for (let i = 0; i < 6; i++) { const y = ihash(seed, i, 1) * 2 - 1, a = ihash(seed, i, 2) * 6.283, s = Math.sqrt(1 - y * y); dents.push([s * Math.cos(a), y, s * Math.sin(a), 0.80 + 0.14 * ihash(seed, i, 3), 0.22 + 0.25 * ihash(seed, i, 4)]); }
  const sq = [1, 0.70 + 0.2 * ihash(seed, 9, 5), 0.58 + 0.2 * ihash(seed, 9, 6)];
  const shape = (x, y, z) => {
    let r = 1 + 0.62 * (fbm(x * 1.25 + seed * 3.1, y * 1.25 + 7.7, z * 1.25 + 1.3, 3) - 0.5) + 0.10 * (fbm(x * 5 + 3.3, y * 5 + seed, z * 5 + 9.1, 2) - 0.5);
    for (const d of dents) { const c = x * d[0] + y * d[1] + z * d[2]; if (c > d[3]) r -= d[4] * (c - d[3]) / (1 - d[3]) * (0.6 + 0.4 * (c - d[3]) / (1 - d[3])); }
    return r;
  };
  const d = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), n = new THREE.Vector3(), E = 0.02;
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    t1.set(d.y, -d.x, 0); if (t1.lengthSq() < 0.01) t1.set(0, d.z, -d.y); t1.normalize(); t2.crossVectors(d, t1);
    const r = shape(d.x, d.y, d.z);
    n.copy(d).addScaledVector(t1, E).normalize(); const r1 = shape(n.x, n.y, n.z);
    n.copy(d).addScaledVector(t2, E).normalize(); const r2 = shape(n.x, n.y, n.z);
    n.copy(d).multiplyScalar(r).addScaledVector(t1, -(r1 - r) / E).addScaledVector(t2, -(r2 - r) / E);
    n.set(n.x / sq[0], n.y / sq[1], n.z / sq[2]).normalize();
    p.setXYZ(i, d.x * r * sq[0], d.y * r * sq[1], d.z * r * sq[2]);
    nr[i * 3] = n.x; nr[i * 3 + 1] = n.y; nr[i * 3 + 2] = n.z;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.deleteAttribute('uv');
  return g;
}

// Everything here is worked out in the universe's coordinates (double precision); what goes to the GPU is each
// rock as seen from the camera, in the game's axes. The solid spheres handed to the game are in its coordinates.
export function createRocks({ Q }, U, L, bodies, F) {
  // High: 2 shapes x 3 levels of detail (6 draw calls). Medium and Low: 1 shape x 2 levels (2 draw calls), so
  // that the whole of space stays within 10 calls there.
  const tier = Q.tier, NV = tier ? 1 : 2;
  const DET = tier > 1 ? [3, 0] : tier ? [4, 1] : [5, 2, 0], CAP = tier > 1 ? [24, 500] : tier ? [36, 640] : [36, 220, 1100], NL = DET.length;
  const mat = worldMaterial({ vert: VERT, frag: FRAG, uniforms: U });
  const lists = []; // [variant][lod]
  const meshes = [];
  for (let v = 0; v < NV; v++) {
    lists.push(DET.map((det, l) => {
      const g = rockGeometry(det, 11 + v * 23);
      const ig = new THREE.InstancedBufferGeometry(); ig.setAttribute('position', g.attributes.position); ig.setAttribute('normal', g.attributes.normal);
      const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(CAP[l] * 12), 12); buf.setUsage(THREE.DynamicDrawUsage);
      ig.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); ig.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); ig.setAttribute('iC', new THREE.InterleavedBufferAttribute(buf, 4, 8));
      ig.instanceCount = 0; ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
      const m = new THREE.Mesh(ig, mat); m.frustumCulled = false; m.visible = false; meshes.push(m);
      return { buf, a: buf.array, mesh: m, ig, n: 0, cap: CAP[l], tris: g.attributes.position.count / 3, range: { start: 0, count: 0 } };
    }));
  }
  let seed = 777;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const quat = (o, a) => { let x, y, z, w, l; do { x = rnd() * 2 - 1; y = rnd() * 2 - 1; z = rnd() * 2 - 1; w = rnd() * 2 - 1; l = x * x + y * y + z * z + w * w; } while (l > 1 || l < 0.01); l = Math.sqrt(l); a[o] = x / l; a[o + 1] = y / l; a[o + 2] = z / l; a[o + 3] = w / l; };

  // ---- the ring: slots on a square of side B in the ring's plane; each rock: its place in the square, how far
  // off the plane, its size, how it lies, (seed, kind, tumble)
  const R = L.ring, RG = { r0: R.r0 / KM, r1: R.r1 / KM, lane: R.lane / KM, laneW: R.laneW / KM };
  const NS = tier > 1 ? 700 : tier ? 1300 : 2400, B = (tier > 1 ? 22 : tier ? 26 : 30) * KM, OMEGA = 0.0035;
  const S = new Float32Array(NS * 12);
  for (let i = 0; i < NS; i++) {
    const o = i * 12, big = rnd();
    S[o] = rnd() * B; S[o + 1] = rnd() * B; S[o + 2] = (rnd() + rnd() + rnd() - 1.5) * 0.9;
    S[o + 3] = big < 0.04 ? 260 + 320 * rnd() : big < 0.25 ? 90 + 150 * rnd() : 22 + 60 * rnd();
    quat(o + 4, S);
    const k = rnd(); S[o + 8] = rnd(); S[o + 9] = k < 0.42 ? 1 : k < 0.52 ? 2 : 0; S[o + 10] = (rnd() < 0.5 ? -1 : 1) * (0.05 + 0.5 * rnd()) * (60 / (S[o + 3] + 40)); S[o + 11] = 0;
  }
  // ---- boulders on the way up: around the straight line from the islands to the star (the way a duck flies
  // when it aims at the star from the ground), never on it
  const NB = tier > 1 ? 20 : 38, Bd = new Float32Array(NB * 12), solid = [];
  {
    const D = L.goal.clone(), len = D.length(), dir = D.clone().normalize();
    const e1 = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(), e2 = new THREE.Vector3().crossVectors(dir, e1);
    const p = new THREE.Vector3();
    for (let i = 0; i < NB; i++) {
      const o = i * 12, r = 300 + 1900 * Math.pow(rnd(), 2.6);
      for (let tries = 0; tries < 20; tries++) {
        const s = 0.30 + 0.82 * rnd(), a = rnd() * 6.283, off = r + 2500 + 21000 * Math.pow(rnd(), 1.4);
        p.copy(dir).multiplyScalar(s * len).addScaledVector(e1, Math.cos(a) * off).addScaledVector(e2, Math.sin(a) * off);
        if (p.distanceTo(L.moon.c) > L.moon.r + r + 3000 && p.distanceTo(L.goal) > r + 5000 && p.y > 30 * KM) break;
      }
      Bd[o] = p.x; Bd[o + 1] = p.y; Bd[o + 2] = p.z; Bd[o + 3] = r; quat(o + 4, Bd);
      Bd[o + 8] = rnd(); Bd[o + 9] = rnd() < 0.2 ? 2 : rnd() < 0.3 ? 1 : 0; Bd[o + 10] = (rnd() < 0.5 ? -1 : 1) * (0.012 + 0.03 * rnd()); Bd[o + 11] = 0;
      const b = { x: p.x, y: p.y, z: p.z, r: r * 0.86 }; solid.push(b); bodies.push(b);
    }
  }
  const tv = new THREE.Vector3();
  const place = (b, o) => { F.toGame(tv.set(Bd[o], Bd[o + 1], Bd[o + 2])); b.x = tv.x; b.y = tv.y; b.z = tv.z; };
  // Keeps a straight lane free of boulders: any boulder nearer than `rad` to the segment a..b (surface to line)
  // is moved straight out of it. The game calls it when it lays a trail of rings to the star; returns how many moved.
  // (a and b in the universe's coordinates: index.js turns the game's into them)
  function clearLane(ax, ay, az, bx, by, bz, rad) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz || 1; let moved = 0;
    for (let i = 0; i < NB; i++) {
      const o = i * 12, r = Bd[o + 3], t = Math.max(0, Math.min(1, ((Bd[o] - ax) * dx + (Bd[o + 1] - ay) * dy + (Bd[o + 2] - az) * dz) / l2));
      const qx = ax + dx * t, qy = ay + dy * t, qz = az + dz * t;
      let ex = Bd[o] - qx, ey = Bd[o + 1] - qy, ez = Bd[o + 2] - qz, d = Math.sqrt(ex * ex + ey * ey + ez * ez);
      if (d >= rad + r) continue;
      if (d < 1) { ex = -dz; ey = 0; ez = dx; d = Math.sqrt(ex * ex + ez * ez); if (d < 1e-6) { ex = 1; d = 1; } }   // on the line itself: out sideways
      const k = (rad + r) / d;
      Bd[o] = qx + ex * k; Bd[o + 1] = qy + ey * k; Bd[o + 2] = qz + ez * k;
      place(solid[i], o); moved++;
    }
    return moved;
  }
  // the other likely way up: straight up from the islands, then a turn towards the star at about 21 km
  clearLane(0, 21 * KM, 0, L.goal.x, L.goal.y, L.goal.z, 2500);
  // the ring rocks nearest the duck are solid too
  const NK = 12, near = [], nearD = new Float32Array(NK);
  for (let i = 0; i < NK; i++) { const b = { x: 0, y: -1e9, z: 0, r: 0 }; near.push(b); bodies.push(b); }

  // ---- stones on the ground of the world the camera is near: boulders (solid) and pebbles. A cell of the world's
  // face lattice holds one or none (like the hollows, surface.js), so they are the same stones at every visit.
  const MAXS = 900, NG = 10, ST = { wd: null, ax: 1e30, ay: 0, az: 0, n: 0, pos: new Float64Array(MAXS * 4), dat: new Float32Array(MAXS * 12), seen: new Set() };
  const gsolid = []; for (let i = 0; i < NG; i++) { const b = { x: 0, y: -1e9, z: 0, r: 0 }; gsolid.push(b); bodies.push(b); }
  const gD = new Float32Array(NG), QP4 = Math.PI / 4;
  // one size of stones: cell (metres), how many cells hold one (of 256), within `reach` metres of (lx, ly, lz), a place counted from the world's centre
  const BOULDER = (a, b) => (b > 0.985 ? 14 + 16 * a : 2.4 + 9 * a * a * a);
  const ROCKS = [150, 105];   // how many cells of 256 hold a pebble, a boulder (a world's look.rocks says otherwise)
  function scatter(wd, lx, ly, lz, level, cell, dens, reach, size) {
    const r = wd.r, K = Math.max(2, Math.round(1.5708 * r / cell)), cw = 2 / K, h = 0.2775 * r * cw, R = Math.ceil(reach / h), seen = ST.seen;
    const il = 1 / Math.sqrt(lx * lx + ly * ly + lz * lz), nx = lx * il, ny = ly * il, nz = lz * il;
    // two directions along the ground
    let e1x, e1y, e1z; if (Math.abs(ny) < 0.9) { e1x = nz; e1y = 0; e1z = -nx; } else { e1x = 0; e1y = -nz; e1z = ny; }
    let l = 1 / Math.sqrt(e1x * e1x + e1y * e1y + e1z * e1z); e1x *= l; e1y *= l; e1z *= l;
    const e2x = ny * e1z - nz * e1y, e2y = nz * e1x - nx * e1z, e2z = nx * e1y - ny * e1x, k = wd.look.stone || [0, 0.85], VL = wd.lat.volc;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      if ((i * i + j * j) * h * h > reach * reach || ST.n >= MAXS) continue;
      const x = nx * r + (e1x * i + e2x * j) * h, y = ny * r + (e1y * i + e2y * j) * h, z = nz * r + (e1z * i + e2z * j) * h;
      const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); let f, u, v;
      if (ax >= ay && ax >= az) { f = x > 0 ? 0 : 1; u = y / ax; v = z / ax; } else if (ay >= az) { f = y > 0 ? 2 : 3; u = x / ay; v = z / ay; } else { f = z > 0 ? 4 : 5; u = x / az; v = y / az; }
      const si = Math.min(K - 1, Math.max(0, Math.floor((Math.atan(u) / QP4 + 1) / cw))), ti = Math.min(K - 1, Math.max(0, Math.floor((Math.atan(v) / QP4 + 1) / cw)));
      const key = ((level * 6 + f) * K + si) * K + ti; if (seen.has(key)) continue; seen.add(key);
      const hs = hashu(f + 8 * (2 + level) + 64 * wd.lat.seed, si, ti); if ((hs & 255) >= dens) continue;
      const a1 = ((hs >>> 8) & 1023) / 1023, a2 = ((hs >>> 18) & 1023) / 1023, a3 = (hs >>> 28) / 15;
      const tu = Math.tan(QP4 * (-1 + (si + 0.15 + 0.7 * a1) * cw)), tv = Math.tan(QP4 * (-1 + (ti + 0.15 + 0.7 * a2) * cw));
      let mx, my, mz; if (f < 2) { mx = f ? -1 : 1; my = tu; mz = tv; } else if (f < 4) { mx = tu; my = f === 3 ? -1 : 1; mz = tv; } else { mx = tu; my = tv; mz = f === 5 ? -1 : 1; }
      l = 1 / Math.sqrt(mx * mx + my * my + mz * mz); mx *= l; my *= l; mz *= l;
      const rad = size(a3, a1);
      // none on a volcano's mound or a pond's hill (they would sit inside it)
      if (VL && mx * VL.mx + my * VL.my + mz * VL.mz > Math.cos((VL.foot + rad) / r)) continue;
      if (wd.lat.land && wd.lat.land(mx, my, mz) > 0.02) continue;   // nor inside a hill
      if (wd.lat.riv && onRiver(wd.lat.riv, mx, my, mz, rad + 3)) continue;   // nor in a river of lava
      // none on a rail (wd.railN: the plane of a rail that goes round the world, index.js)
      if (wd.railN && Math.abs(mx * wd.railN.x + my * wd.railN.y + mz * wd.railN.z) * r < rad + 3.5) continue;
      // nor on a station (wd.stations: vehicles.js; foot: its ground, across and along the rail)
      if (wd.stations && wd.stations.some((st) => { const dx = (mx - st.up.x) * r, dy = (my - st.up.y) * r, dz = (mz - st.up.z) * r;
        const lx = dx * st.right.x + dy * st.right.y + dz * st.right.z, lz = dx * st.fw.x + dy * st.fw.y + dz * st.fw.z;
        return lx > st.foot.x0 - rad && lx < st.foot.x1 + rad && Math.abs(lz) < st.foot.z + rad; })) continue;
      // not in a hollow, nor on its lip
      let free = true;
      for (let q = 0; q < 2 && free; q++) { const H = hollowAt(mx, my, mz, r, wd.lat, q); if (H && Math.hypot(mx - H.mx, my - H.my, mz - H.mz) * r < H.a * 1.12 + rad) free = false; }
      if (!free) continue;
      const o = ST.n++, o4 = o * 4, o12 = o * 12, dd = r - 0.3 * rad, c = wd.c, D = ST.dat;
      ST.pos[o4] = c.x + mx * dd; ST.pos[o4 + 1] = c.y + my * dd; ST.pos[o4 + 2] = c.z + mz * dd; ST.pos[o4 + 3] = rad;
      // how it lies: any turn, from the hash
      const h2 = hashu(hs, 11, 5); let qx = (h2 & 255) - 127.5, qy = ((h2 >>> 8) & 255) - 127.5, qz = ((h2 >>> 16) & 255) - 127.5, qw = (h2 >>> 24) - 127.5;
      l = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw); D[o12 + 4] = qx * l; D[o12 + 5] = qy * l; D[o12 + 6] = qz * l; D[o12 + 7] = qw * l;
      D[o12 + 8] = a2; D[o12 + 9] = k[0]; D[o12 + 10] = 0; D[o12 + 11] = k[1];
    }
  }
  // the stones around the camera (lx.. = the camera from the world's centre); built again when it has moved on
  function stones(wd, lx, ly, lz) {
    const alt = wd ? Math.sqrt(lx * lx + ly * ly + lz * lz) - wd.r : 1e9;
    if (alt > 900) { ST.n = 0; ST.wd = null; return; }
    if (ST.wd === wd && Math.hypot(lx - ST.ax, ly - ST.ay, lz - ST.az) < 12) return;
    ST.wd = wd; ST.ax = lx; ST.ay = ly; ST.az = lz; ST.n = 0; ST.seen.clear();
    const rk = wd.look.rocks || ROCKS;
    scatter(wd, lx, ly, lz, 1, 6, rk[0], 60, (a, b) => 0.12 + 0.36 * a * a);                                // pebbles, round the duck
    scatter(wd, lx, ly, lz, 0, 46, rk[1], 560, BOULDER);    // boulders
  }
  // the boulders within `reach` metres of a place on wd's ground (lx.. counted from its centre), as [x, y, z,
  // radius] counted from the world's centre. For placing things: call it before the first frame only.
  function bouldersNear(wd, lx, ly, lz, reach) {
    ST.n = 0; ST.seen.clear();
    scatter(wd, lx, ly, lz, 0, 46, (wd.look.rocks || ROCKS)[1], reach, BOULDER);
    const out = [], c = wd.c; for (let i = 0; i < ST.n; i++) out.push([ST.pos[i * 4] - c.x, ST.pos[i * 4 + 1] - c.y, ST.pos[i * 4 + 2] - c.z, ST.pos[i * 4 + 3]]);
    ST.n = 0; ST.wd = null; ST.ax = 1e30; ST.seen.clear();
    return out;
  }

  let cx = 0, cy = 0, cz = 0, fx = 0, fy = 0, fz = 0, cosH = 0, px = 0, py = 0, pz = 0, shown = 0, tris = 0, rev = 0;
  let m0 = 1, m1 = 0, m2 = 0, m3 = 0, m4 = 1, m5 = 0, m6 = 0, m7 = 0, m8 = 1;   // the frame's turn, as a matrix
  // one rock into the list of its shape and distance (a full list hands it down to the coarser one)
  function put(src, o, x, y, z, rad) {
    const dx = x - cx, dy = y - cy, dz = z - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > rad * 800) return;
    const along = dx * fx + dy * fy + dz * fz;
    if (along < d * cosH - rad * 1.6) return;               // outside the view cone
    const s = rad / d; let l = NL > 2 ? (s > 0.05 ? 0 : s > 0.009 ? 1 : 2) : s > 0.03 ? 0 : 1;
    const Lv = lists[NV > 1 ? o / 12 & 1 : 0];
    while (l < NL && Lv[l].n >= Lv[l].cap) l++;
    if (l >= NL) return;
    const T = Lv[l], a = T.a, k = T.n++ * 12;
    // as seen from the camera, in the game's axes
    a[k] = m0 * dx + m1 * dy + m2 * dz; a[k + 1] = m3 * dx + m4 * dy + m5 * dz; a[k + 2] = m6 * dx + m7 * dy + m8 * dz; a[k + 3] = rad;
    for (let j = 4; j < 12; j++) a[k + j] = src[o + j];
  }
  const mc = L.moon.c, u = R.u, v = R.v, nn = R.n;
  // camU: the camera in the universe; nw: the world nearest the camera (or null)
  function update(camera, P, time, camU, nw) {
    const e = camera.matrixWorld.elements;
    cx = camU.x; cy = camU.y; cz = camU.z;
    F.dirToUniverse(tv.set(-e[8], -e[9], -e[10])); fx = tv.x; fy = tv.y; fz = tv.z;
    F.toUniverse(tv.copy(P.pos)); px = tv.x; py = tv.y; pz = tv.z;
    { const q = F.q, x = q.x, y = q.y, z = q.z, w = q.w;
      m0 = 1 - 2 * (y * y + z * z); m1 = 2 * (x * y - z * w); m2 = 2 * (x * z + y * w);
      m3 = 2 * (x * y + z * w); m4 = 1 - 2 * (x * x + z * z); m5 = 2 * (y * z - x * w);
      m6 = 2 * (x * z - y * w); m7 = 2 * (y * z + x * w); m8 = 1 - 2 * (x * x + y * y); }
    // the game's coordinates have moved: the solid boulders are handed over again
    if (rev !== F.rev) { rev = F.rev; for (let i = 0; i < NB; i++) place(solid[i], i * 12); }
    const th = Math.tan(camera.fov * Math.PI / 360); cosH = Math.cos(Math.atan(th * Math.hypot(1, camera.aspect)) + 0.05);
    for (const Lv of lists) for (const T of Lv) T.n = 0;
    for (let i = 0; i < NB; i++) { const o = i * 12; put(Bd, o, Bd[o], Bd[o + 1], Bd[o + 2], Bd[o + 3]); }
    // the ring: the camera's place in the ring's turning frame
    const rx = cx - mc.x, ry = cy - mc.y, rz = cz - mc.z;
    const u0 = rx * u.x + ry * u.y + rz * u.z, v0 = rx * v.x + ry * v.y + rz * v.z, w0 = rx * nn.x + ry * nn.y + rz * nn.z;
    const ang = time * OMEGA, ca = Math.cos(ang), sa = Math.sin(ang);
    const cu = u0 * ca + v0 * sa, cv = -u0 * sa + v0 * ca;
    nearD.fill(1e9); for (let j = 0; j < NK; j++) { near[j].r = 0; near[j].y = -1e9; }
    if (Math.abs(w0) < B * 0.6 && Math.hypot(cu, cv) < R.r1 + B * 0.6) {
      const hb = B * 0.5;
      for (let i = 0; i < NS; i++) {
        const o = i * 12, bu = S[o], bv = S[o + 1];
        const ku = Math.round((cu - bu) / B), kv = Math.round((cv - bv) / B);
        const su = bu + ku * B, sv = bv + kv * B, dens = ringDensity(Math.hypot(su, sv) / KM, RG);
        if (ihash(ku * 7 + i, kv * 13 + i * 3, 5) >= dens) continue;
        const edge = Math.max(Math.abs(su - cu), Math.abs(sv - cv)) / hb;        // 1 at the edge of the square
        const rad = S[o + 3] * (edge > 0.8 ? Math.max(0, (1 - edge) * 5) : 1);
        if (rad < 1) continue;
        const sw = S[o + 2] * R.thick, f1 = su * ca - sv * sa, f2 = su * sa + sv * ca;
        const x = mc.x + u.x * f1 + v.x * f2 + nn.x * sw, y = mc.y + u.y * f1 + v.y * f2 + nn.y * sw, z = mc.z + u.z * f1 + v.z * f2 + nn.z * sw;
        put(S, o, x, y, z, rad);
        // solid if among the nearest to the duck
        const ddx = x - px, ddy = y - py, ddz = z - pz, dd = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz) - rad;
        if (dd < 2500) {
          let worst = 0; for (let j = 1; j < NK; j++) if (nearD[j] > nearD[worst]) worst = j;
          if (dd < nearD[worst]) { nearD[worst] = dd; const b = near[worst]; b.x = x; b.y = y; b.z = z; b.r = rad * 0.86; }
        }
      }
    }
    // the stones on the ground of the nearest world; the boulders nearest the duck are solid
    stones(nw, nw ? cx - nw.c.x : 0, nw ? cy - nw.c.y : 0, nw ? cz - nw.c.z : 0);
    gD.fill(1e9); for (let j = 0; j < NG; j++) { gsolid[j].r = 0; gsolid[j].y = -1e9; }
    for (let i = 0; i < ST.n; i++) {
      const o4 = i * 4, x = ST.pos[o4], y = ST.pos[o4 + 1], z = ST.pos[o4 + 2], rad = ST.pos[o4 + 3];
      const dc = Math.hypot(x - cx, y - cy, z - cz), grow = rad < 1 ? (46 - dc) / 12 : (540 - dc) / 140;
      if (grow <= 0) continue;
      put(ST.dat, i * 12, x, y, z, grow < 1 ? rad * grow : rad);
      if (rad < 2) continue;
      const dd = Math.hypot(x - px, y - py, z - pz) - rad;
      if (dd < 120) {
        let worst = 0; for (let j = 1; j < NG; j++) if (gD[j] > gD[worst]) worst = j;
        if (dd < gD[worst]) { gD[worst] = dd; const b = gsolid[worst]; F.toGame(tv.set(x, y, z)); b.x = tv.x; b.y = tv.y; b.z = tv.z; b.r = rad * 0.8; }
      }
    }
    // the solid ring rocks, in the game's coordinates
    for (let j = 0; j < NK; j++) { const b = near[j]; if (b.r > 0) { F.toGame(tv.set(b.x, b.y, b.z)); b.x = tv.x; b.y = tv.y; b.z = tv.z; } }
    shown = 0; tris = 0;
    for (const Lv of lists) for (const T of Lv) {
      T.ig.instanceCount = T.n; T.mesh.visible = T.n > 0; shown += T.n; tris += T.n * T.tris;
      // only the part in use is sent; the one range object is put back each frame (nothing is allocated)
      if (T.n) { const ur = T.buf.updateRanges; T.range.start = 0; T.range.count = T.n * 12; ur.length = 0; ur.push(T.range); T.buf.needsUpdate = true; }
    }
    return ang;
  }
  // draws every list once (one rock of no size each) so that no shader is first built in mid-flight
  function warm() { for (const Lv of lists) for (const T of Lv) if (!T.n) { T.a.fill(0, 0, 12); T.ig.instanceCount = 1; T.mesh.visible = true; T.buf.needsUpdate = true; } }
  // the game's coordinates were just turned by dq and moved by dt: the solid spheres follow at once (the game
  // may test them before the next update)
  function warped(dq, dt) {
    rev = F.rev;
    for (let i = 0; i < NB; i++) place(solid[i], i * 12);
    for (let j = 0; j < NK; j++) { const b = near[j]; if (b.r > 0) { tv.set(b.x, b.y, b.z).applyQuaternion(dq).add(dt); b.x = tv.x; b.y = tv.y; b.z = tv.z; } }
    for (let j = 0; j < NG; j++) { const b = gsolid[j]; if (b.r > 0) { tv.set(b.x, b.y, b.z).applyQuaternion(dq).add(dt); b.x = tv.x; b.y = tv.y; b.z = tv.z; } }
  }
  const again = () => { ST.wd = null; };   // the ground has changed (Ember's rivers switched on or off): lay the stones again
  return { again, meshes, update, warm, warped, clearLane, bouldersNear, stats: () => ({ shown, tris }), calls: NV * NL };
}

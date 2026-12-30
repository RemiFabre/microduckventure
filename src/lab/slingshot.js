// ============================================================================
// EXPERIMENTAL (MicroDuckventure lab, idea 16 of the ideas page, batch 2): the gravity slingshot.
// In space, skim low and fast round a planet or a moon, turning round it, and come out faster: "Gravity assist ·
// +3 km/s", and the bent path you flew stays drawn as a glowing curve. (The real trick: a probe that swings round a
// planet leaves with more speed, taken from the planet's own motion round the Sun.) The game's worlds stand still,
// so the lab gives the extra speed as a reward for the skim: a surge of the game's own kind for 8 s, about half the
// speed again. Nothing pulls the duck in: the player chooses to dive at the world and steers round it.
// What counts: a world at least 20 km across, flown past at 600 m/s or more (near a world the game slows a duck to about 1 km/s), under a fifth of its radius above the
// ground at the lowest, and a turn of at least 25 degrees between going in and coming out.
//   const sling = createSlingshot({ scene, P, player, space }); sling.update(dt, camera, away)
//   sling.st { mode: 'free' | 'pass', assists, last: { world, turn, low, kms } }; sling.on = { start(w), assist(w, kms, turn), miss(w, why) }
// ============================================================================
import * as THREE from 'three';
import { G } from '../core/shaderlib.js';
import { max, min, hypot } from '../core/math.js';

const NPT = 700;
const V_TR = /* glsl */`
precision highp float;
uniform float uNow; uniform vec3 uCam;
in vec4 iA; in vec4 iB; out float vA; out float vU;
void main() {
  // a segment of the path, between two points, as a strip that faces the camera, as wide on screen near and far
  vec3 a = iA.xyz, b = iB.xyz, q = position.y > .5 ? b : a;
  float w = .0035 * length(q - uCam) + .4;
  vec3 side = normalize(cross(b - a + vec3(1e-4, 0., 0.), uCam - q + vec3(0., 1e-4, 0.))) * w * (position.x * 2. - 1.);
  float age = uNow - (position.y > .5 ? iB.w : iA.w);
  vA = step(0., iA.w) * step(0., iB.w) * step(length(b - a), 60000.) * clamp(1. - (age - 10.) / 6., 0., 1.); vU = position.x;
  gl_Position = projectionMatrix * viewMatrix * vec4(q + side, 1.);
}`;
const F_TR = /* glsl */`
precision highp float; in float vA; in float vU;
layout(location = 0) out highp vec4 fragColor;
void main() { float u = vU * 2. - 1., a = (1. - u * u) * vA; fragColor = vec4(vec3(.9, 1.7, 2.6) * a, 0.); }`;

export function createSlingshot({ scene, P, player, space }) {
  const st = { mode: 'free', assists: 0, passes: 0, world: null, low: 1e30, turn: 0, last: null, surgeT: 0, n: 0, lastT: -1e9 };
  const api = { st, on: {} };
  const big = (space.worlds || []).filter((w) => w.r >= 10000 && w.id !== 'wampo'); // (not Lake Wampo: its arrival is a calm one)
  // the path: a ring of points (game coordinates, and the time each was laid), drawn as segments i -> i+1
  const pts = new Float32Array(NPT * 4).fill(-1);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const aA = new THREE.InstancedInterleavedBuffer(pts, 4, 1); aA.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iA', new THREE.InterleavedBufferAttribute(aA, 4, 0)); g.instanceCount = 0;
  const U = { uNow: { value: 0 }, uCam: { value: new THREE.Vector3() } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_TR, fragmentShader: F_TR, uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation /* (added light: THREE.AdditiveBlending multiplies by alpha, and these write alpha 0) */, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.renderOrder = 28; mesh.visible = false; scene.add(mesh);
  // segment i joins point i and point i + 1: the B attribute reads the same array one point later
  const ptsB = new Float32Array(NPT * 4).fill(-1); const bB = new THREE.InstancedInterleavedBuffer(ptsB, 4, 1); bB.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iB', new THREE.InterleavedBufferAttribute(bB, 4, 0));
  const v = new THREE.Vector3(), C = new THREE.Vector3(), vIn = new THREE.Vector3(), lastP = new THREE.Vector3();
  function clearPath() { pts.fill(-1); ptsB.fill(-1); st.n = 0; aA.needsUpdate = bB.needsUpdate = true; }
  function lay(p, now) {
    if (st.n >= NPT) return;
    const i = st.n++; pts[i * 4] = p.x; pts[i * 4 + 1] = p.y; pts[i * 4 + 2] = p.z; pts[i * 4 + 3] = now;
    if (i > 0) { ptsB[(i - 1) * 4] = p.x; ptsB[(i - 1) * 4 + 1] = p.y; ptsB[(i - 1) * 4 + 2] = p.z; ptsB[(i - 1) * 4 + 3] = now; }
    g.instanceCount = max(0, st.n - 1); aA.needsUpdate = bB.needsUpdate = true; lastP.copy(p);
  }
  // space re-bases near a world: the drawn path moves with it
  const w0 = player.warp;
  player.warp = (q, t) => {
    w0(q, t);
    for (const A of [pts, ptsB]) for (let i = 0; i < NPT; i++) { if (A[i * 4 + 3] < 0) continue; v.fromArray(A, i * 4).applyQuaternion(q).add(t); A[i * 4] = v.x; A[i * 4 + 1] = v.y; A[i * 4 + 2] = v.z; }
    aA.needsUpdate = bB.needsUpdate = true; lastP.applyQuaternion(q).add(t);
  };

  const s0 = player.shift; // (the game wraps the duck round its periodic Earth: the path moves with it)
  player.shift = (dx, dz) => { s0(dx, dz); for (const A of [pts, ptsB]) for (let i = 0; i < NPT; i++) { if (A[i * 4 + 3] < 0) continue; A[i * 4] += dx; A[i * 4 + 2] += dz; } aA.needsUpdate = bB.needsUpdate = true; lastP.x += dx; lastP.z += dz; };
  api.update = (dt, camera, away) => {
    const now = G.uTime.value; U.uNow.value = now; U.uCam.value.copy(camera.position);
    mesh.visible = st.n > 1 && now - st.lastT < 16;
    if (st.surgeT > 0) { st.surgeT -= dt; P.surge = max(P.surge || 0, 1.5); }
    const sp = hypot(P.vel.x, P.vel.y, P.vel.z), flying = P.mode === 'jet' || P.mode === 'fly' || P.mode === 'boat';
    // the nearest big world, and how high above its ground the duck is
    let w = null, alt = 1e30;
    for (const wd of big) { C.copy(wd.c); space.toLocal(C); const a = C.distanceTo(P.pos) - wd.r; if (a < alt) { alt = a; w = wd; } }
    if (!w) return;
    if (st.mode === 'free') {
      // (near a world the game slows a fast duck down to about 1 km/s: the speeds here are the ones that really happen)
      if (flying && sp > 600 && alt < w.r * 0.45 && alt > 50) {
        C.copy(w.c); space.toLocal(C); v.copy(P.pos).sub(C);
        if (v.dot(P.vel) < 0) { st.mode = 'pass'; st.world = w; st.low = alt; st.turn = 0; vIn.copy(P.vel).normalize(); st.passes++; clearPath(); lay(P.pos, now); api.on.start?.(w); }
      }
      return;
    }
    // in a pass: the lowest point, the turn so far, the path drawn every 1/30 of the world's radius
    if (st.world !== w && alt < st.low) { st.mode = 'free'; return; }
    st.low = min(st.low, alt);
    if (sp > 1) { v.copy(P.vel).multiplyScalar(1 / sp); st.turn = Math.acos(Math.max(-1, Math.min(1, v.dot(vIn)))) * 180 / Math.PI; }
    if (P.pos.distanceTo(lastP) > st.world.r / 30) lay(P.pos, now);
    st.lastT = now;
    C.copy(st.world.c); space.toLocal(C); v.copy(P.pos).sub(C);
    // out: past the lowest point and climbing again by 8 % of the radius (or far up)
    const out = v.dot(P.vel) > 0 && (alt > st.low + st.world.r * 0.08 || alt > st.world.r * 0.5), landed = alt < 30 || !flying;
    if (out || landed) {
      lay(P.pos, now); st.mode = 'free';
      const low = st.low / st.world.r, ok = !landed && low < 0.2 && st.turn >= 25 && sp > 300;
      const kms = Math.round(Math.max(0.5, sp * 0.5 / 1000) * 10) / 10;
      st.last = { world: st.world.name, turn: Math.round(st.turn), low: Math.round(st.low / 1000), kms, ok };
      if (ok) { st.assists++; st.surgeT = 8; P.surge = max(P.surge || 0, 1.5); api.on.assist?.(st.world, kms, Math.round(st.turn)); }
      else api.on.miss?.(st.world, landed ? 'landed' : low >= 0.2 ? 'high' : 'straight');
    }
  };
  return api;
}

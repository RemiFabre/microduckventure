// ============================================================================
// The quest: one goal at a time. Each body part waits in a glowing beacon; finding it opens the next world.
//   webbed feet (swim)  ->  wings (fly)  ->  jetpack (space)  ->  the star (giant)  ->  home, as a giant
//   (with the Lab's giants' world, giants.js: the Amount gem on Bramble instead of the star)
// ============================================================================
import * as THREE from 'three';
import { G } from '../core/shaderlib.js';
import { terrain, O as TO , WORLD } from '../world/terrain.js';
import { sin, cos, hypot, PI, TAU, max, min, damp } from '../core/math.js';
import { GIANTS } from './giants.js';

const V_BEAM = /* glsl */`
out vec3 vP; out vec3 vW;
void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const F_BEAM = /* glsl */`
precision highp float; in vec3 vP; in vec3 vW; uniform float uTime; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn; uniform float uK; uniform float uFloor; uniform float uSolid; uniform vec3 uFar;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float h = clamp(vP.y / 90., 0., 1.);
  float a = atan(vP.z, vP.x);
  float streak = .55 + .45 * sin(a * 7. + uTime * 1.3 + vP.y * .12) * sin(a * 3. - uTime * .7);
  float pulse = .75 + .25 * sin(uTime * 2.2 - vP.y * .25);
  float d = length(vW - uCam) / uK;
  float fade = (1. - h) * (1. - h) * smoothstep(0., .03, h) * max(exp(-d * .012) * (.6 + 3.2 * exp(-d * .03)), uFloor);
  // from far, light added to a daytime sky (about 2.5 in this HDR picture) only gives white: there the column also
  // hides the sky behind it (uSolid), so that its own colour shows
  float I = streak * pulse * fade * uOn;
  fragColor = vec4(mix(uCol * 1.6 * I, uFar * 3.0 * clamp(I * 2.4, 0., 1.), uSolid), uSolid * clamp(I * 2.4, 0., .92));
}`;
const F_HALO = /* glsl */`
precision highp float; in vec3 vP; in vec3 vW; uniform float uTime; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn; uniform float uK; uniform float uFloor;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float r = length(vP.xy); float ring = exp(-pow((r - .72 - .08 * sin(uTime * 3.)) * 9., 2.)) + exp(-r * r * 6.) * .35;
  float d = length(vW - uCam) / uK;
  fragColor = vec4(uCol * ring * uOn * max((.5 + .9 * exp(-d * .03)) * exp(-d * .01), uFloor * .3), 0.);
}`;

export const PARTS = [
  { id: 'palms', label: 'webbed feet', can: 'swim', color: [1.0, 0.62, 0.12], hint: 'Something glows on the sea floor', got: 'Webbed feet! Now you can swim', how: ['Thumb to steer · tap the stick: faster', 'Arrows steer, up climbs · Shift goes fast · Space stops'] },
  { id: 'boat', label: 'boat', can: 'boat', color: [1.0, 0.8, 0.45], hint: 'A chain hangs from a boat · swim to it and touch it', got: 'A boat! All aboard', how: ['Tap the stick to sail fast · HOP to jump', 'Shift sails fast · Space hops'], r: 3.8 },
  { id: 'wings', label: 'wings', can: 'fly', beacon: true, farCol: [0.0, 0.6, 1.0], color: [0.55, 0.95, 1.0], hint: 'Something glows above the waves', got: 'Wings! Up you go', how: ['Push the stick to fly ahead · hold UP to climb · tap the stick to go faster', 'Flies ahead by itself · Up climbs · Shift goes faster · hold Space to stop and look around'], r: 4.2, mag: 26 },
  { id: 'jet', label: 'jetpack', can: 'jet', beacon: true, farCol: [1.0, 0.1, 0.05], color: [1.0, 0.35, 0.3], hint: 'Something waits on the island peak', got: 'Jetpack! The sky is not the limit', how: ['In the air, tap the stick, keep your thumb on it, and hold UP to rocket up', 'In the air, press Shift three times quickly, hold it, and climb to rocket up'], r: 9, mag: 60 },
  // (far, as the star was: a goal in space is not moved to the Earth's nearest repeat; without it the arrow and the
  // distance pointed a few km away under Bramble, 65 km off, and a newcomer bot circled there)
  // what makes the duck a giant: the Amount gem (the mole), on Bramble, the little world where everything is too big
  // (the Lab's giants' world, giants.js; otherwise the star). Drawn by the gems, not here: this goal only points the way, and the gem gives it
  GIANTS ? { id: 'giant', label: 'Amount gem', can: 'giant', color: [1.0, 0.3, 0.68], hint: 'Something glows on Bramble, where everything is too big', got: 'You are a GIANT', how: ['Dive home and walk on the islands · the Giant button, above JUMP, makes you tiny or giant at will', 'Dive home and walk on the islands · G makes you tiny or giant at will'], r: 0.001, bare: true, far: true }
    : { id: 'giant', label: 'star', can: 'giant', color: [1.0, 0.85, 0.3], hint: 'A star hums far above the sky', got: 'The star! You are a GIANT', how: ['Dive home and walk on the islands · the Giant button, above JUMP, makes you tiny or giant at will', 'Dive home and walk on the islands · G makes you tiny or giant at will'], r: 1500, mag: 14000, far: true },
  { id: 'home', label: 'home', can: 'home', color: [0.6, 1.0, 0.5], hint: 'Dive home and walk on the islands', got: 'A giant among tiny houses', how: ['Tap Tiny, above JUMP, to be tiny again', 'Press G to be tiny again'], r: 340, bare: true },
  { id: 'reactor', label: 'reactor', can: 'reactor', color: [0.45, 0.75, 1.0], hint: 'A reactor hums on the Ring Moon', got: 'The reactor! Two more gears', how: ['In space, tap the stick again and again: up to gear 5', 'In space, tap Shift again and again: up to gear 5'], r: 30, mag: 120, far: true, grow: true },
];

// the star: a spiky golden thing that glows
function makeStar() {
  const g = new THREE.Group(), geo = new THREE.OctahedronGeometry(0.05, 0), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, 0.9), toneMapped: false });
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 1.7);
  for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(geo, m); o.rotation.set(i === 1 ? PI / 2 : 0, 0, i === 2 ? PI / 2 : 0); o.frustumCulled = false; g.add(o); }
  return g;
}

export function createQuest({ scene, duck, makeIcon, extra = {} }) {
  const addBlend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide };
  const items = [];
  // where each part waits (found by reading the terrain around the start)
  const spots = {};
  { // webbed feet: a walk away on open sea floor, straight ahead of where the duck first looks
    let best = null;
    for (let a = -0.5; a <= 0.5; a += 0.1) for (const r of [52, 60, 68]) {
      const x = sin(a) * r, z = -cos(a) * r, y = terrain(x, z), sl = hypot(TO[1], TO[2]) + TO[3] * 5 + Math.abs(a) * 0.3;
      if (!best || sl < best.s) best = { x, y: y + 1.4, z, s: sl };
    }
    spots.palms = best;
  }
  { // wings: on top of the nearest tall rock mesa, a good swim away
    let best = null;
    for (let i = 0; i < 2400; i++) {
      const a = i * 2.39996, r = 220 + 500 * Math.sqrt(i / 2400), x = sin(a) * r, z = -cos(a) * r, y = terrain(x, z);
      if (TO[3] < 0.97 || TO[4] > 0.01 || y > -9 || y < -32) continue;
      const s = r * 0.02 - y * 0.6;
      if (!best || s < best.s) best = { x, y: y + 2.2, z, s };
    }
    spots.mesa = best || { x: 300, y: -15, z: -300 };
  }
  { // jetpack: the top of the nearest island
    let best = null;
    for (let i = 0; i < 6000; i++) {
      const a = i * 2.39996, r = 600 + 3000 * Math.sqrt(i / 6000), x = sin(a) * r, z = -cos(a) * r, y = terrain(x, z); // (inside the tropical home waters: the mountains start 4.5 km out)
      if (y < 28) continue;
      const s = r * 0.01 - y * 0.25;
      if (!best || s < best.s) best = { x, y, z, s };
    }
    if (best) { // climb to the local summit
      for (let k = 0; k < 200; k++) { terrain(best.x, best.z); const g = hypot(TO[1], TO[2]); if (g < 0.02) break; best.x += TO[1] / g * 6; best.z += TO[2] / g * 6; }
      best.y = terrain(best.x, best.z) + 2.5;
    }
    spots.jet = best || { x: 2000, y: 60, z: -2000 };
  }
  { // the boat: moored above that mesa (its chain hangs down towards the rock); the wings: hovering over open water on
    // the way to the jetpack's island, a short sail away, where the straight line from the boat is all water
    const m = spots.mesa, j = spots.jet, dx = j.x - m.x, dz = j.z - m.z, L = hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
    spots.boat = { x: m.x, y: -4.6, z: m.z };
    let w = null;
    for (let t = min(650, L * 0.5); t < L - 250 && !w; t += 40) {
      let ok = terrain(m.x + ux * t, m.z + uz * t) < -6;
      for (let q = 30; q < t && ok; q += 25) ok = terrain(m.x + ux * q, m.z + uz * q) < -1.5;
      if (ok) w = { x: m.x + ux * t, y: 2.6, z: m.z + uz * t };
    }
    spots.wings = w || { x: m.x + ux * 400, y: 2.6, z: m.z + uz * 400 };
  }
  spots.home = { x: spots.jet.x, y: spots.jet.y, z: spots.jet.z };
  Object.assign(spots, typeof extra === 'function' ? extra(spots) : extra);
  for (const p of PARTS) {
    const s = spots[p.id], g = new THREE.Group(); g.position.set(s.x, s.y, s.z);
    if (p.bare) { g.visible = false; scene.add(g); items.push({ ...p, group: g, icon: g, halo: g, u: { uOn: { value: 0 }, uK: { value: 1 } }, got: false, pos: g.position }); continue; }
    const u = { uTime: G.uTime, uCam: G.uCam, uCol: { value: new THREE.Vector3(...p.color) }, uOn: { value: 0 }, uK: { value: 1 }, uFloor: { value: p.beacon ? 1.4 : 0 }, uSolid: { value: 0 }, uFar: { value: new THREE.Vector3(...(p.farCol || p.color)) } };
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 0.9, 90, 20, 8, true).translate(0, 45, 0), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_BEAM, fragmentShader: F_BEAM, uniforms: u, ...addBlend, blendDst: THREE.OneMinusSrcAlphaFactor })); // (alpha 0 = light added, as before)
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_BEAM, fragmentShader: F_HALO, uniforms: u, ...addBlend }));
    halo.scale.setScalar(3.2);
    const icon = p.id === 'giant' ? makeStar() : makeIcon(p.id === 'reactor' ? 'jet' : p.id); icon.scale.setScalar(p.id === 'reactor' ? 14 : 9);
    beam.frustumCulled = halo.frustumCulled = false; beam.renderOrder = 30; halo.renderOrder = 31;
    if (p.far) { halo.material.depthTest = false; halo.renderOrder = 60; } // the star's glow shows through the rocks, the dust and the duck
    g.add(beam, halo, icon); scene.add(g);
    items.push({ ...p, group: g, icon, halo, beam, u, got: false, pos: g.position });
  }
  let current = 0, hasLast = false;
  const state = { goal: null, dist: 0, justGot: null };
  function load(got) { for (const it of items) { it.got = !!got[it.id]; if (it.got) it.group.visible = false; if (it.pulled) { it.pulled = false; const s = spots[it.id]; it.pos.set(s.x, s.y, s.z); } } current = items.findIndex((i) => !i.got); hasLast = false; }
  const last = new THREE.Vector3(), seg = new THREE.Line3(), near = new THREE.Vector3();
  function update(dt, P, camera, onGot) {
    const it = items[current];
    for (let i = 0; i < items.length; i++) {
      const o = items[i];
      // the Earth is periodic (terrain.js): a thing on it is met at its nearest image, so the short way round works
      if (!o.far && !o.got && !api.away) { o.pos.x += WORLD * Math.round((P.pos.x - o.pos.x) / WORLD); o.pos.z += WORLD * Math.round((P.pos.z - o.pos.z) / WORLD); }
      if (o.got || o.bare) continue;
      o.u.uOn.value = damp(o.u.uOn.value, i === current ? 1 - api.hush : 0, 2, dt);   // (hush: the New Year's countdown and finale fade the goal out, newyear.js)
      o.group.visible = o.u.uOn.value > 0.01 && (o.far || !api.away);
      if (o.far) { const k = max(1, o.pos.distanceTo(camera.position) / 105); o.group.scale.setScalar(k); o.u.uK.value = k; }
      else if (o.beacon) { const dc = o.pos.distanceTo(camera.position), k = min(max(1, dc / 400), 8), t = min(1, max(0, (dc - 160) / 340)); o.group.scale.setScalar(k); o.u.uK.value = k; o.u.uSolid.value = camera.position.y > 0 ? t * t * (3 - 2 * t) : 0; const w = 1 + 2 * o.u.uSolid.value; o.beam.scale.set(w, 1, w); } // (from far: 3 times as wide)
      o.icon.rotation.y += dt * 1.6; o.icon.position.y = 0.25 * sin(G.uTime.value * 1.7);
      o.halo.quaternion.copy(camera.quaternion);
    }
    if (!it) { state.goal = null; return state; }
    // swept test: at rocket speed the duck crosses many metres in one frame
    if (!hasLast || last.distanceToSquared(P.pos) > 4e8) last.copy(P.pos);
    hasLast = true; seg.set(last, P.pos); seg.closestPointToPoint(it.pos, true, near); last.copy(P.pos);
    let d = it.pos.distanceTo(P.pos), dn = near.distanceTo(it.pos);
    const reach = it.far && !it.grow ? 1 : max(1, P.size * 0.5);
    if (it.mag && !it.pulled && d < it.mag * reach) { it.pulled = true; it.pullT = 0; }
    if (it.pulled) { it.pullT += dt; it.pos.lerp(P.pos, 1 - Math.exp(-dt * (2 + 9 * it.pullT))); d = it.pos.distanceTo(P.pos); dn = min(dn, d); }
    state.goal = it; state.dist = d;
    const chain = it.id === 'boat' && P.pos.y < 4 && P.pos.y > it.pos.y - 6 && min(hypot(P.pos.x - it.pos.x, P.pos.z - it.pos.z), hypot(near.x - it.pos.x, near.z - it.pos.z)) < it.r;
    const ok = it.id === 'home' ? !api.away && P.size > 1.5 && P.mode === 'walk' && P.pos.y + 0.55 * P.size > 0 && hypot(P.pos.x - it.pos.x, P.pos.z - it.pos.z) < it.r : chain || dn < (it.r || 3.2) * reach;
    if (ok) { it.got = true; it.group.visible = false; current = items.findIndex((i) => !i.got); onGot(it); }
    return state;
  }
  // away: the duck is on another world (the game's coordinates are that world's): the Earth's things are not shown
  // warped: the game's coordinates turned and moved: everything placed here keeps its place
  const api = { items, update, load, state, spots, away: false, hush: 0, warped(q, t) { for (const o of items) o.pos.applyQuaternion(q).add(t); last.applyQuaternion(q).add(t); } };
  return api;
}

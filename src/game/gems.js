import * as THREE from 'three';
import { G } from '../core/shaderlib.js';
import { WORLD } from '../world/terrain.js';
import { sin, max, min, damp } from '../core/math.js';
import { GIANTS } from './giants.js';

// color: what the crystal and its beam glow with; css: the same for the screen's row and card
// the candela's gem (with the Lab's giants' world): at the bottom of a deep hole on the Cheese Moon; it unlocks a lantern
// and a candle colour in the room (light.js, petting/look.js)
const LIGHT_GEM = { id: 'light', name: 'Light', unit: 'candela', css: '#fff3c4', color: [1.0, 0.94, 0.7], farCol: [1.0, 0.62, 0.1], where: 'At the bottom of a deep hole on the Cheese Moon', power: 'A lantern and a candle colour for your duck' };
export const GEMS = [
  { id: 'pressure', name: 'Pressure', unit: 'pascal', css: '#2f62ff', color: [0.12, 0.3, 1.0], where: 'In a pit under the sea, near where you started', power: 'You swim faster' },
  { id: 'freedom', name: 'Freedom', unit: '', css: '#7fe8d8', color: [0.42, 0.95, 0.82], farCol: [0.05, 0.85, 0.62], where: 'High above a jump ramp, out at sea: take the boat', power: 'A third hop for the boat' },
  { id: 'current', name: 'Current', unit: 'ampere', css: '#ffe23a', color: [1.0, 0.86, 0.16], where: 'Inside a storm cloud', power: 'You catch rings from further away' },
  { id: 'temperature', name: 'Temperature', unit: 'kelvin', css: '#e9fbff', color: [0.8, 0.96, 1.0], farCol: [0.0, 0.5, 1.0], where: 'On the highest snowy summit', power: 'You run faster' },
  { id: 'distance', name: 'Distance', unit: 'metre', css: '#2fc46b', color: [0.16, 0.9, 0.4], farCol: [0.015, 0.8, 0.09], where: 'From space, look back at the Earth: a green beam far across the sea', power: 'A compass to the nearest gem' },
  { id: 'time', name: 'Time', unit: 'second', css: '#a45cf0', color: [0.62, 0.34, 1.0], where: 'One full lap on the Cheese Moon’s train', power: 'Your boost builds up twice as fast' },
  { id: 'energy', name: 'Energy', unit: 'joule', css: '#ff6a1f', color: [1.0, 0.4, 0.08], where: 'At the bottom of a volcano on Ember', power: 'Each boost starts with a burst' },
  { id: 'mass', name: 'Mass', unit: 'kilogram', css: '#8a5cff', color: [0.45, 0.28, 1.0], where: 'Inside the black hole', power: 'The giant’s landing shakes the ground' },
  ...(GIANTS ? [{ id: 'amount', name: 'Amount', unit: 'mole', css: '#ff5fb4', color: [1.0, 0.3, 0.68], farCol: [0.9, 0.05, 0.45], where: 'On Bramble, the little world where everything is too big', power: 'You grow into a giant' }] : []),
  ...(GIANTS ? [LIGHT_GEM] : []),
];


const V = /* glsl */`
out vec3 vP; out vec3 vW;
void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
// the beam's own: uLong (0 for a plain beam, 1 for one that shows from space): the column widens with the distance of each
// point of it, so that it stays the same few pixels wide from its foot to its top, however far
const V_BEAM = /* glsl */`
uniform vec3 uCam; uniform float uLong; uniform float uH;
out vec3 vP; out vec3 vW;
void main() {
  vP = position; vec3 p = position;
  if (uLong > .5) {
    vec3 ax = (modelMatrix * vec4(0., p.y, 0., 1.)).xyz;
    p.xz = normalize(p.xz) * (1. + 2.2 * min(1., p.y * uH / 320.) + .0090 * length(ax - uCam));
  }
  vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;
// (a long beam widens with distance, about 9 m per km: seen from space it reads as a bold line, not a thread)
// the crystal: flat facets that catch the light as it turns, a bright edge, lit from inside
const F_GEM = /* glsl */`
precision highp float; in vec3 vP; in vec3 vW; uniform float uTime; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn;
layout(location = 0) out highp vec4 fragColor;
void main() {
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))), v = normalize(uCam - vW);
  if (dot(n, v) < 0.) n = -n;
  vec3 l = normalize(vec3(.4, .8, .45));
  float fr = pow(max(1. - max(dot(n, v), 0.), 0.), 2.5), sp = pow(max(dot(reflect(-l, n), v), 0.), 24.), fac = .5 + .5 * dot(n, l);
  vec3 c = uCol * (.6 + 1.6 * fac * fac) + vec3(1.) * (fr * .8 + sp * 2.2);
  fragColor = vec4(c * (2. + .4 * sin(uTime * 2.4)) * uOn, 1.);
}`;
// the beam: a tall column of the gem's colour; uZone: from how far it shows
const F_BEAM = /* glsl */`
precision highp float; in vec3 vP; in vec3 vW; uniform float uTime; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn; uniform float uH; uniform float uZone; uniform float uAxis; uniform float uSolid; uniform vec3 uFar; uniform float uLong; uniform float uBw;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float h = clamp(vP.y, 0., 1.), a = atan(vP.z, vP.x); // (the column is 1 high, stretched to uH metres)
  float streak = .6 + .4 * sin(a * 5. + uTime * 1.1 + vP.y * abs(uH) * .07) * sin(a * 2. - uTime * .6);
  float d = length(vW - uCam);
  float fade = (1. - h * h) * smoothstep(0., .015, h) * (1. - smoothstep(uZone * .75, uZone, d)) * (1. + 1.2 * exp(-d * .02));
  // bright enough to read against a daytime sky (the picture is in HDR: the sky is about 2.5 there), with a pale core
  // (uAxis: dim when the eye is in the column, looking along it. uSolid: from far in daylight the column also hides
  // the sky behind it, so that its own colour shows instead of white)
  if (uLong > .5) {
    // a line seen from space: soft edges, no streaks (finer than a pixel from there), a foot that starts at the
    // ground, and nothing of the part that is seen end-on, from straight above
    vec3 v = uCam - vW; float c = abs(dot(normalize(vP.xz), v.xz / max(length(v.xz), 1e-3)));
    fade = (1. - h * h) * smoothstep(0., 5. / uH, h) * (1. + 1.2 * exp(-d * .02));
    streak = mix(streak, c * c * smoothstep(.015, .08, length(v.xz) / d), uSolid);
  }
  // a plain beam fades where it would look wide: its radius here (1 at the foot to 3.2 at the top, times uBw) against
  // its distance. Seen from beside its top while swimming down to the pit's gem, the column 16 m away was a hard
  // white wedge across a third of the screen; a beam seen as a line, from near or far, keeps all of its light
  if (uLong < .5) fade *= smoothstep(.07, .02, (1. + 2.2 * h) * uBw / max(d, 1.));
  float I = streak * fade * uOn * uAxis;
  fragColor = vec4(mix(mix(uCol, vec3(1.), .25) * 4.2, uFar * 3.4, uSolid) * I, uSolid * clamp(I * 2.2, 0., .92));
}`;
const F_HALO = /* glsl */`
precision highp float; in vec3 vP; in vec3 vW; uniform float uTime; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn; uniform float uZone; uniform float uGlow; uniform vec3 uFar;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float r = length(vP.xy), d = length(vW - uCam), e = (r - .7 - .06 * sin(uTime * 2.6)) * 8.;
  float g = exp(-r * r * 5.) * .9 + exp(-e * e) * .5;
  fragColor = vec4(uCol * g * uOn * (1. - smoothstep(uZone * .8, uZone * 1.1, d)) * (1.6 + .6 * exp(-d * .02)), 0.);
  // (uGlow: the wide ring round the foot of a beam seen from above; it hides what is under it, to keep its colour)
  if (uGlow > 0.) { float k = min(1., g * 1.5) * uGlow * uOn; fragColor = vec4(mix(fragColor.rgb, uFar * 3. * k, uGlow), k * .9); }
}`;

export function createGems({ scene, on = {} }) {
  const addBlend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide };
  const geo = new THREE.OctahedronGeometry(1, 0); { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 1.45); }
  const group = new THREE.Group(); scene.add(group);
  const items = GEMS.map((def) => {
    const g = new THREE.Group(); g.visible = false; group.add(g);
    const u = { uTime: G.uTime, uCam: G.uCam, uCol: { value: new THREE.Vector3(...def.color) }, uOn: { value: 0 }, uH: { value: 160 }, uZone: { value: 1500 }, uAxis: { value: 1 }, uSolid: { value: 0 }, uLong: { value: 0 }, uBw: { value: 1 }, uGlow: { value: 0 }, uFar: { value: new THREE.Vector3(...(def.farCol || def.color)) } };
    const mat = (frag, extra, vert = V) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, uniforms: u, ...extra });
    const cOn = { value: 0 };
    const crystal = new THREE.Mesh(geo, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V, fragmentShader: F_GEM, uniforms: { ...u, uOn: cOn }, transparent: true })); // (in the see-through pass, after the storm's puffs: it shows inside its cloud)
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(F_HALO, def.id === 'distance' ? { ...addBlend, blendDst: THREE.OneMinusSrcAlphaFactor } : addBlend));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1, 1, 16, 6, true).translate(0, 0.5, 0), mat(F_BEAM, { ...addBlend, blendDst: THREE.OneMinusSrcAlphaFactor }, V_BEAM)); // (alpha 0 = light added)
    crystal.frustumCulled = halo.frustumCulled = beam.frustumCulled = false; crystal.renderOrder = 29; beam.renderOrder = 30; halo.renderOrder = 31;
    g.add(beam, halo, crystal);
    return { def, id: def.id, group: g, crystal, halo, beam, u, cOn, pos: g.position, home: new THREE.Vector3(), placed: false, got: false, earth: true, live: null, upv: null, aim: null, need: null, r: 3.4, mag: 16, zone: 1500, beamH: 160, lift: 0, pulled: false, pullT: 0, saidAt: -1e9, seen: false };
  });
  const by = (id) => items.find((o) => o.id === id), tmp = new THREE.Vector3(), AY = new THREE.Vector3(0, 1, 0);

  function put(id, { x, y, z, ...opt }) { const o = by(id); Object.assign(o, { placed: true, earth: true, live: null }, opt); o.u.uLong.value = o.far ? 1 : 0; if (o.far && !o.long) { o.long = true; o.beam.geometry.dispose(); o.beam.geometry = new THREE.CylinderGeometry(1, 1, 1, 16, 48, true).translate(0, 0.5, 0); } o.home.set(x, y, z); o.pos.copy(o.home); o.pulled = false; }
  function track(id, live, opt = {}) { const o = by(id); Object.assign(o, { placed: true, earth: false, live }, opt); o.pulled = false; }
  function load(got = {}) { for (const o of items) { o.got = !!got[o.id]; if (o.got) o.group.visible = false; o.pulled = false; if (o.earth && o.placed) o.pos.copy(o.home); } }
  const count = () => items.reduce((n, o) => n + (o.got ? 1 : 0), 0);
  function give(id) { const o = by(id); if (!o || o.got) return false; o.got = true; o.group.visible = false; on.got?.(o.def, count()); return true; }
  // the nearest gem not taken yet that has a place and can be pointed at now (for the Distance gem's compass)
  // (a gem with no place of its own, the train's lap or the black hole, is pointed at through its `aim`)
  function nearest(P, away) {
    let best = null, bd = 1e30, bp = null;
    for (const o of items) {
      if (o.got) continue;
      const p = o.placed ? (o.here && !(o.earth && away) ? o.pos : null) : o.aim ? o.aim() : null; if (!p) continue;
      const d = p.distanceTo(P.pos); if (d < bd) { bd = d; best = o; bp = p; }
    }
    return best ? { item: best, dist: bd, pos: bp } : null;
  }

  // ---- a gem whose beam shows from space (far: true)
  // Its place: the Earth repeats every WORLD metres and the start is as far from four copies of it, so the nearest
  // one changed at every step there and the line jumped across the sky. It keeps its copy until another is clearly
  // nearer, then the line comes up again there. (The game's own jump of WORLD metres takes it along.)
  function farPlace(o, P) {
    const h = o.home, wr = (v) => WORLD * Math.round(v / WORLD); let moved = false;
    if (o.ox === undefined) { o.ox = wr(P.pos.x - h.x); o.oz = wr(P.pos.z - h.z); } else { o.ox += wr(P.pos.x - o.lx); o.oz += wr(P.pos.z - o.lz); }
    o.lx = P.pos.x; o.lz = P.pos.z;
    if (Math.abs(P.pos.x - h.x - o.ox) > WORLD * 0.56) { o.ox = wr(P.pos.x - h.x); moved = true; }
    if (Math.abs(P.pos.z - h.z - o.oz) > WORLD * 0.56) { o.oz = wr(P.pos.z - h.z); moved = true; }
    if (moved) { o.u.uOn.value = 0; o.on = 0; }
    o.gy = o.ground ? o.ground() : 0; o.pos.set(h.x + o.ox, h.y + o.gy, h.z + o.oz);
  }
  // where it is drawn: sunk with the planet's curve like the ground it stands on (the beam is thin: one sink for all of
  // it), and beside the camera's own copy of the Earth on the frame when only the duck has been moved. Its height grows
  // with the camera's, so that it is a long line from space too.
  function farStep(o, camera, P) {
    const c = camera.position, wr = (v) => WORLD * Math.round(v / WORLD);
    o.fx = wr(c.x - P.pos.x); o.fz = wr(c.z - P.pos.z);
    const dx = o.pos.x + o.fx - c.x, dz = o.pos.z + o.fz - c.z; o.drop = (dx * dx + dz * dz) * G.uCurve.value;
    o.alt = max(0, c.y - (o.gy || 0)); o.beamH = min(16000 + 0.85 * o.alt, 400000);
    o.beam.position.set(o.fx, -o.drop, o.fz);
    return Math.hypot(dx, o.pos.y - o.drop - c.y, dz);
  }
  // how it looks from far: its own colour over whatever is behind it, by day and in space; and from above, where the
  // line is seen end-on, a wide ring round its foot (drawn half-way to the eye, so that the hills do not cut it)
  function farLook(o, camera, dc) {
    const c = camera.position, t = min(1, max(0, (dc - 60) / 240)); o.u.uSolid.value = c.y > 0 ? t : 0;
    const st = min(1, max(0, (o.alt / max(dc, 1) - 0.3) / 0.4)) * min(1, max(0, (dc - 1500) / 3500)); o.u.uGlow.value = st;
    if (st > 0) {
      const S = o.halo.scale.x + (0.075 * dc - o.halo.scale.x) * st, m = 0.5 * st;
      o.halo.scale.setScalar(S * (1 - m)); tmp.copy(c).sub(o.pos); o.halo.position.lerp(tmp, m);
    }
  }

  // (clock: the gems' own time, for the refusal's cool-down)
  let clock = 0;
  // (marks, 0..1: how much of every gem shows. The opening view keeps them out of its far part: a far gem's beam seen
  // from straight above was a big green disc on the planet. Set by the game each frame; src/game/intro.js)
  let marks = 1;
  function update(dt, camera, P, away) {
    clock += dt;
    for (const o of items) {
      let here = o.placed && !o.got;
      // (on a world the way up is not +y everywhere: upv gives it where the gem is)
      const upv = here && o.upv ? o.upv() : null;
      if (here && o.live) { const p = o.live(); if (p) { if (!o.pulled) { o.pos.copy(p); if (upv) o.pos.addScaledVector(upv, o.lift); else o.pos.y += o.lift; } } else here = false; }
      if (here && o.earth) {
        if (away) here = false;
        else if (o.far && !o.pulled) farPlace(o, P);
        else if (!o.pulled) { o.pos.copy(o.home); o.pos.x += WORLD * Math.round((P.pos.x - o.pos.x) / WORLD); o.pos.z += WORLD * Math.round((P.pos.z - o.pos.z) / WORLD); }
      }
      o.here = here;
      if (!here) { o.group.visible = false; o.u.uOn.value = 0; o.on = 0; continue; }
      const d = o.pos.distanceTo(P.pos), dc = o.far ? farStep(o, camera, P) : o.pos.distanceTo(camera.position);
      o.on = damp(o.on ?? o.u.uOn.value, 1, 2.5, dt); o.group.visible = marks > 0; o.u.uOn.value = o.on * marks; o.cOn.value = o.on; o.u.uZone.value = o.far ? 1e8 : o.zone; o.u.uH.value = o.beamH;
      // from far it stays a bright point a few pixels wide; close, it is the size of the duck
      const k = min(max(1, dc / 55), 40) * (0.8 + 0.25 * max(1, P.size * 0.3));
      o.crystal.scale.setScalar(k); o.crystal.rotation.y += dt * 1.5; o.crystal.position.y = 0.35 * k * sin(G.uTime.value * 1.6 + o.pos.x);
      if (o.far) { o.crystal.position.x = o.fx; o.crystal.position.y -= o.drop; o.crystal.position.z = o.fz; }
      o.halo.scale.setScalar(3.4 * k); o.halo.quaternion.copy(camera.quaternion); o.halo.position.copy(o.crystal.position);
      const up = o.up ? !!o.up() : true;
      // (a negative height: the beam goes down, from a gem in the sky to the sea)
      if (upv) o.beam.quaternion.setFromUnitVectors(AY, upv); else o.beam.quaternion.identity();
      o.beam.visible = up && o.beamH !== 0;
      if (o.beam.visible) {
        const w = o.far ? 1 : min(max(1, dc / 170), 12); o.beam.scale.set(w, o.beamH, w); o.u.uBw.value = w;
        // how far the eye is from the column's axis
        tmp.copy(camera.position).sub(o.pos); const along = upv ? tmp.dot(upv) : tmp.y, side = Math.sqrt(max(0, tmp.lengthSq() - along * along));
        o.u.uAxis.value = 0.06 + 0.94 * min(1, max(0, (side - 3.5 * w) / (22 * w)));
        // in the Earth's daylight only: under the sea and in space the added light is what shows
        { const t = min(1, max(0, (dc - 200) / 500)); o.u.uSolid.value = !away && camera.position.y > 0 && camera.position.y < 9000 ? t * t * (3 - 2 * t) : 0; if (o.far) farLook(o, camera, dc); }
      }
      if (!o.seen && dc < o.zone * 0.8 && (!o.earth || (o.pos.y < 0) === (camera.position.y < 0))) {
        tmp.copy(o.pos).project(camera); if (tmp.z < 1 && Math.abs(tmp.x) < 0.8 && Math.abs(tmp.y) < 0.8) { o.seen = true; on.seen?.(o.def, d); }
      }
      // touched, or close enough for it to come to the duck by itself
      // (fast: it is taken only at that speed or more, in metres a second: the Freedom gem wants the ramp flat out)
      const size = max(1, P.size * 0.5), way = !o.need || P.mode === o.need, slow = way && o.fast && Math.hypot(P.vel.x, P.vel.y, P.vel.z) < o.fast, can = way && !slow;
      if (can && !o.pulled && d < o.mag * size) { o.pulled = true; o.pullT = 0; }
      if (o.pulled) { o.pullT += dt; o.pos.lerp(P.pos, 1 - Math.exp(-dt * (2 + 9 * o.pullT))); }
      if (can && o.pos.distanceTo(P.pos) < o.r * size) { give(o.id); continue; }
      if (!can && d < max(o.mag, o.near || 0) * size && clock - o.saidAt >= 8) { o.saidAt = clock; on.refused?.(o.def, slow ? 'slow' : o.need); }
    }
    crownStep(dt, P);
  }
  const crown = new THREE.Group(); crown.visible = false; scene.add(crown);
  const crownGems = GEMS.map((def) => {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V, fragmentShader: F_GEM, uniforms: { uTime: G.uTime, uCam: G.uCam, uCol: { value: new THREE.Vector3(...def.color) }, uOn: { value: 0.55 } } })); // (0.55: at full light the small gems all read white)
    m.frustumCulled = false; crown.add(m); return m;
  });
  let crownOn = false, crownT = 9;
  function setCrown(yes, arrive) { crownOn = !!yes; crownT = arrive ? 0 : 9; if (!yes) crown.visible = false; }
  function crownStep(dt, P) {
    if (!crownOn) return;
    crownT += dt; crown.visible = true;
    const S = P.size, k = min(1, crownT / 5), e = 1 - (1 - k) * (1 - k), t = G.uTime.value;
    // (the duck is 1.1 m tall in the game; on foot its place is at its feet, in flight at its middle)
    const r = (2.4 - 2.1 * e) * S, up = ((P.mode === 'walk' || P.mode === 'drive' || P.mode === 'boat' || P.mode === 'climb' ? 1.28 : 0.74) + 0.5 * (1 - e)) * S, sc = (0.13 - 0.075 * e) * S;
    crown.position.copy(P.pos);
    for (let i = 0; i < crownGems.length; i++) {
      const m = crownGems[i], a = t * (1.1 + 2.4 * (1 - e)) + i * 6.2832 / crownGems.length;
      m.position.set(Math.cos(a) * r, up + 0.03 * S * sin(t * 2.3 + i), Math.sin(a) * r); m.scale.setScalar(sc); m.rotation.y = t * 1.8 + i;
    }
  }
  // the game's coordinates turned and moved (a world's frame): the Earth's gems keep their own; the pulled ones follow
  const api = { group, items, put, track, load, give, count, nearest, update, by, total: GEMS.length, crown: setCrown, get marks() { return marks; }, set marks(k) { marks = k; },
    warped(q, t) { for (const o of items) if (o.pulled) o.pos.applyQuaternion(q).add(t); } };
  return api;
}

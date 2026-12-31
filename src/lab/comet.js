import * as THREE from 'three';
import { G } from '../core/shaderlib.js';
import { sin, cos, max, min, clamp, damp, atan2, hypot, PI } from '../core/math.js';

const NG = 220;          // glitter streaks around the boat
const V_GL = /* glsl */`
precision highp float;
uniform vec3 uC; uniform vec3 uD; uniform vec3 uS; uniform vec3 uU; uniform float uT; uniform float uOn; uniform float uRate;
in vec4 iS; out vec2 vUv; out float vA; out float vH;
void main() {
  // a streak flies from ahead of the boat to behind it, along the tail; it is a thin quad stretched along the way
  float k = fract(iS.x - uT * uRate * (.6 + .8 * iS.y));
  float ang = iS.z * 6.2831853, r = 2. + 34. * iS.w * iS.w;
  vec3 c = uC + (uS * cos(ang) + uU * sin(ang)) * r + uD * mix(-220., 160., k);
  vec3 a = c, b = c + uD * (6. + 22. * iS.y);
  vec3 q = position.y > .5 ? b : a;
  vec3 side = normalize(cross(uD, cameraPosition - q) + vec3(0., 1e-5, 0.)) * (.06 + .14 * iS.y) * (position.x * 2. - 1.);
  gl_Position = projectionMatrix * viewMatrix * vec4(q + side, 1.);
  vUv = position.xy; vA = sin(3.14159 * k) * uOn; vH = iS.y;
}`;
const F_GL = /* glsl */`
precision highp float; in vec2 vUv; in float vA; in float vH; uniform vec3 uCol;
layout(location = 0) out highp vec4 fragColor;
void main() { vec2 q = clamp(vUv, 0., 1.); float u = q.x * 2. - 1.; float a = max((1. - u * u) * vA * (.35 + .65 * q.y), 0.); // (clamped: no NaN)
  vec3 c = mix(uCol, vec3(.45, .7, 1.4), vH) * 1.6; fragColor = vec4(c * a, 0.); }`;

export function createCometSurf({ scene, P, space, player, can, hasBoat, boat, duck }) {
  const comets = space.comets || [];
  const st = { mode: 'free', rides: 0, best: 0, which: -1, x: 0, ox: 0, oy: 0, v: 0, cool: 0, km: 0, saidNear: -1, jumpEdge: false, camK: 0 };
  const api = { st, on: {}, comets };
  const head = comets.map(() => new THREE.Vector3());
  const tmp = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  // the frame across a tail: two directions square to it
  const across = (d) => { side.crossVectors(d, Math.abs(d.y) > 0.95 ? tmp.set(1, 0, 0) : Y).normalize(); up.crossVectors(side, d).normalize(); };
  const halfW = (c, x) => c.hw * 2 + (c.len * 0.15 - c.hw * 2) * clamp(x / c.len, 0, 1);  // the tail's half width, x from the head

  // glitter
  const g = new THREE.InstancedBufferGeometry(), pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
  { const s = new Float32Array(NG * 4); let seed = 5; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; for (let i = 0; i < NG * 4; i++) s[i] = r(); g.setAttribute('iS', new THREE.InstancedBufferAttribute(s, 4)); }
  g.instanceCount = NG;
  const U = { uC: { value: new THREE.Vector3() }, uD: { value: new THREE.Vector3(0, 1, 0) }, uS: { value: new THREE.Vector3(1, 0, 0) }, uU: { value: new THREE.Vector3(0, 0, 1) }, uT: { value: 0 }, uOn: { value: 0 }, uRate: { value: 1.6 }, uCol: { value: new THREE.Color(1, 0.95, 0.8) } };
  const glitter = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_GL, fragmentShader: F_GL, uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, side: THREE.DoubleSide })); // (one plus one: THREE.AdditiveBlending multiplies by alpha, and the streaks write alpha 0, so they never showed)
  glitter.frustumCulled = false; glitter.renderOrder = 27; glitter.visible = false; scene.add(glitter);

  // where each comet's head is now, in the game's coordinates (space.update has run this frame)
  function heads(camera) { for (let i = 0; i < comets.length; i++) head[i].copy(camera.position).add(comets[i].rel); }
  // the duck in a tail: which comet, how far from its head along it, and its place across it (or null)
  function inTail(p) {
    for (let i = 0; i < comets.length; i++) {
      const c = comets[i], d = c.dir; tmp.copy(p).sub(head[i]);
      const x = tmp.dot(d); if (x < 0 || x > c.len * 0.8) continue;
      const r2 = tmp.lengthSq() - x * x, w = halfW(c, x) * 0.55;
      if (r2 < w * w) return { i, x, r: Math.sqrt(r2) };
    }
    return null;
  }

  function ride(dt) {
    if (st.mode !== 'surf') return null;
    const c = comets[st.which], d = c.dir, pos = P.pos, vel = P.vel;
    across(d);
    // faster and faster up the tail; steering carves across it (the stick: left and right, up and down)
    st.v = min(st.v + dt * 3000, 16000); st.x -= st.v * dt;
    const w = halfW(c, st.x) * 0.45, I = st.I || {};
    st.ox = clamp(st.ox + (I.x || 0) * w * 0.9 * dt, -w, w); st.oy = clamp(st.oy + (I.y || 0) * w * 0.9 * dt, -w, w);
    const k = Math.hypot(st.ox, st.oy); if (k > w) { st.ox *= w / k; st.oy *= w / k; }
    tmp.copy(head[st.which]).addScaledVector(d, st.x).addScaledVector(side, st.ox).addScaledVector(up, st.oy);
    vel.copy(tmp).sub(pos).multiplyScalar(1 / dt); pos.copy(tmp);
    P.yaw = atan2(-d.x, d.z);                                  // the bow along the way to the head, seen from above
    P.hops = 9; P.water = P.swell = P.pop = 0; P.restT = -10;   // (no hop, no "shore" from the land far below)
    P.cam.shake = max(P.cam.shake, 0.3); st.km = (st.x0 - st.x) / 1000;
    if (st.x <= c.hw * 1.2 || (st.jumpEdge && st.km > 5)) end();
    return true;
  }
  function start(hit) {
    st.mode = 'surf'; st.which = hit.i; st.x = hit.x; st.x0 = hit.x; st.v = max(P.speed, 3000); st.rides++;
    const c = comets[hit.i]; across(c.dir); tmp.copy(P.pos).sub(head[hit.i]); st.ox = tmp.dot(side); st.oy = tmp.dot(up);
    U.uCol.value.setRGB(c.col[0], c.col[1], c.col[2]);
    can(true); player.setMode('boat'); P.spin = 0; P.spinRate = 0; P.hops = 9;
    api.on.start?.(c);
  }
  function end() {
    const c = comets[st.which], d = c.dir, turns = Math.floor(Math.abs(P.spin) / (2 * PI) + 0.18);
    st.mode = 'free'; st.cool = 4; st.best = max(st.best, turns);
    P.spin = 0; can(false);                                    // back to the chosen vehicle (the jetpack, up here)
    if (P.mode === 'boat') player.setMode(P.can.jet ? 'jet' : P.can.fly ? 'fly' : 'swim');
    // thrown on past the head, faster than it came
    P.vel.copy(d).multiplyScalar(-Math.max(st.v, 8000) * 1.25); P.surge = 1.5; P.cam.lag += 1.5;
    tmp.copy(d).multiplyScalar(-1); P.yaw = atan2(tmp.x, -tmp.z); P.pitch = clamp(Math.asin(clamp(tmp.y, -1, 1)), -1.5, 1.5);
    st.ended = true; api.on.end?.(turns, Math.round(st.km));
  }
  api.wrapRide = (next) => (dt, onWater) => { const r = ride(dt); return r === null ? (next ? next(dt, onWater) : false) : r; };
  api.frame = (I) => { st.I = I; st.jumpEdge = !!(I && I.jump); if (st.mode === 'surf') can(true); };

  api.update = (dt, camera, away) => {
    U.uT.value = G.uTime.value; st.cool = max(0, st.cool - dt);
    const live = comets.length && space.group.visible && !away && P.pos.y > 20000;
    if (live) heads(camera);
    if (st.mode === 'surf' && (!live || P.mode !== 'boat')) { st.mode = 'free'; can(false); }
    if (st.mode === 'free' && live && st.cool <= 0 && (P.mode === 'jet' || P.mode === 'fly')) {
      const hit = inTail(P.pos);
      if (hit) { if (hasBoat()) start(hit); else if (st.saidNear !== -2) { st.saidNear = -2; api.on.noBoat?.(); } }
      else {
        // a comet close by (its head within 60 km, or its tail within 25 km): say what to do, once
        for (let i = 0; i < comets.length; i++) {
          const c = comets[i]; tmp.copy(P.pos).sub(head[i]); const x = clamp(tmp.dot(c.dir), 0, c.len * 0.8), r = Math.sqrt(max(0, tmp.lengthSq() - x * x)) - halfW(c, x) * 0.55;
          if (r < 25000 && st.saidNear !== i) { st.saidNear = i; api.on.offer?.(c); break; }
        }
      }
    }
    // glitter and the camera, while surfing
    const on = st.mode === 'surf';
    st.camK = on ? min(1, st.camK + dt * 1.5) : max(0, st.camK - dt * 1.2);
    U.uOn.value = damp(U.uOn.value, on ? 1 : 0, 6, dt); glitter.visible = U.uOn.value > 0.01;
    if (glitter.visible && st.which >= 0) { const d = comets[st.which].dir; across(d); U.uC.value.copy(P.pos); U.uD.value.copy(d); U.uS.value.copy(side); U.uU.value.copy(up); U.uRate.value = 1.2 + st.v / 12000; }
    if (st.camK > 0 || st.camWas) {
      // the camera looks up the tail at the head (it is above the boat), from behind and below
      const X = P.cam.fx, el = st.which >= 0 ? Math.asin(clamp(-comets[st.which].dir.y, -1, 1)) : 0;
      X.pitch = clamp(el * 0.4 + 0.1, -1.2, 1.2) * st.camK; X.dist = 1 + 0.6 * st.camK; st.camWas = st.camK > 0;
      if (!st.camWas) { X.pitch = 0; X.dist = 1; }
    }
  };
  // the boat and the duck on it lean back along the tail, nose up the wave (turned about the duck, after the game
  // has placed them this frame: boat.update and the player have run)
  const qT = new THREE.Quaternion(), ax = new THREE.Vector3();
  function lean(o) { o.position.sub(P.pos).applyQuaternion(qT).add(P.pos); o.quaternion.premultiply(qT); }
  api.lean = () => {
    if (st.mode !== 'surf' || !boat || !duck) return;
    const d = comets[st.which].dir, el = Math.asin(clamp(-d.y, -1, 1));
    ax.set(cos(P.yaw), 0, sin(P.yaw));                         // the boat's right (its forward is (sin yaw, 0, -cos yaw))
    qT.setFromAxisAngle(ax, clamp(el, -1, 1) * 0.75 * min(1, st.camK * 2));
    lean(boat.group); lean(duck.root);
  };
  api.stats = () => ({ tris: NG * 2, calls: 1 });
  // the jump menu: a point beside a comet's tail, its head and way (null when space is not drawn yet)
  api.spotNear = (camera, i = 0) => { if (!comets.length) return null; heads(camera); const c = comets[i]; across(c.dir); return { head: head[i], dir: c.dir, side, up, len: c.len, hw: c.hw }; };
  return api;
}

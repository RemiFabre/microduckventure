// ============================================================================
// The beach ball: big, light, striped red, white and yellow. It waits on the first island's beach, where a new game
// starts. The duck pushes it by walking (swimming, sailing, flying) into it; it rolls, bounces off the ground, trees,
// rocks and houses with a boing, and floats on the sea. A push sends it a few metres. It stays by its island: a
// current washes it back to the beach, and a wave throws it back when it is taken too far out.
// Two draw calls (the ball, its soft shadow), two shader programs, built at load with the rest.
//   const ball = createBeachBall(ctx)   after the land, the quest and the boat exist
//   ball.start()                        puts the duck on the beach, facing the ball
//   ball.update(dt, away)               in the frame, after the player and the land
//   ball.mark(dt, hud)                  in the frame, after the goal's arrow: the ball's marker (ballmark.js)
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain, O as TO, WORLD } from '../world/terrain.js';
import { FLOAT } from './player.js';
import { createBallMark } from './ballmark.js';
import { sin, cos, min, max, abs, hypot, atan2, exp, clamp } from '../core/math.js';

const { ceil } = Math;
const R = 1.15;            // its radius, in metres (the duck stands 1.25 m)
const GRAV = 15;           // light: it falls slower than the duck
const SINK = 0.18;         // how much of it is under water when it floats
const TOP = 14;            // never faster than this, in m/s
const KICK = 7, KICK_SEA = 11;   // the most a push gives it, in m/s: on foot, and from the boat or in flight
const BOUNCE = 0.6, WALL = 0.8;
const SAND = 5;            // what the ground takes from its roll, in m/s each second: a push rolls it 4 or 5 m
const DRAG = 0.9;          // how fast the sea brings it to the current's own speed, each second
const FREE = 60, OUT = 150;      // metres from its place on the beach: past FREE the current grows, at OUT a wave throws it back
const LOST = 400;          // this far from the duck, it goes back to its beach

const VERT = /* glsl */`
${GLSL_COMMON}
out vec3 vWp; out vec3 vN; out vec3 vL;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWp = w.xyz; vN = mat3(modelMatrix) * normal; vL = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.);
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
in vec3 vWp; in vec3 vN; in vec3 vL;
vec3 panel(float i) {
  i = mod(i, 3.);
  return i < .5 ? vec3(.80, .035, .03) : i < 1.5 ? vec3(.88, .87, .84) : vec3(.95, .60, .03);
}
void main() {
  vec3 l = normalize(vL), n = normalize(vN), v = normalize(uCam - vWp);
  float k = (atan(l.z, l.x) + 3.14159265) * 6. / TAU, i = floor(k), f = k - i, w = clamp(fwidth(k), .002, .5);
  vec3 c = f < .5 ? mix(panel(i + 2.), panel(i), .5 + .5 * sat(f / w)) : mix(panel(i + 1.), panel(i), .5 + .5 * sat((1. - f) / w));
  float cap = abs(l.y), cw = max(fwidth(cap), .002);
  c = mix(c, vec3(.88, .87, .84), smoothstep(.955 - cw, .955 + cw, cap));
  float ndl = sat(dot(n, uSun)), wrap = sat(dot(n, uSun) * .6 + .4);
  vec3 h = normalize(uSun + v);
  vec3 col = c * (sunE(vWp.y) * mix(ndl, wrap, .35) * .62 + amb(vWp, n, 1.));
  col += sunE(vWp.y) * pow(sat(dot(n, h)), 90.) * .5;
  col += amb(vWp, reflect(-v, n), 1.) * .12 * pow(1. - sat(dot(n, v)), 4.);
  fragColor = fin(applyMedium(col, vWp));
}`;
const FRAG_SHADOW = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
in vec3 vWp; in vec3 vN; in vec3 vL;
uniform float uDark;
void main() { fragColor = vec4(0., 0., 0., uDark * ss(1., .25, length(vL.xz))); }`;

// save: the game's save. test: the address asks for another start. Returns true when the game begins on the beach: a new
// game, which then owns the webbed feet and the boat (the wings, the next thing to find, hover off this island).
export function beachStart(save, hasProgress, test) {
  if (test) return false;
  if (!hasProgress) { save.got.palms = save.got.boat = 1; save.beach = 1; delete save.at; }
  return !!save.beach && !Array.isArray(save.at);
}

export function createBeachBall({ scene, camera, P, player, land, quest, ramps, life, space, save, store, audio, toast, buzz, touchUI, keys, isMenu }) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 36, 24), worldMaterial({ vert: VERT, frag: FRAG }));
  const dark = { value: 0 };
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), worldMaterial({ vert: VERT, frag: FRAG_SHADOW, uniforms: { uDark: dark },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  shadow.renderOrder = 1;
  const group = new THREE.Group(); group.add(mesh, shadow); scene.add(group);

  const pos = mesh.position, vel = new THREE.Vector3(), spin = new THREE.Vector3(), axis = new THREE.Vector3(), dq = new THREE.Quaternion();
  const n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  let time = 0, near = [], spare = [], nearT = 0, nearX = 1e9, nearZ = 1e9, boingT = 0, kickT = 0, wet = false, keepT = 0, waveT = 0, waveSaid = false, strayT = 0;
  let settling = true, withDuck = false, hello = '', shown = false;
  const marker = createBallMark({ camera, P, pos, R });
  const slope = (x, z) => { const h = terrain(x, z); return { h, s: hypot(TO[1], TO[2]) }; };

  // ---- the beach: from the island's peak outwards, first towards the wings: the first shore with open water beyond it
  // and gentle ground behind it. (ox, oz): the way out to sea
  const home = (() => {
    const c = quest.spots.jet, w = quest.spots.wings, a0 = atan2(w.x - c.x, w.z - c.z);
    let best = null;
    for (let i = 0; i < 64; i++) {
      const da = (i & 1 ? 1 : -1) * ceil(i / 2) * 0.05, ox = sin(a0 + da), oz = cos(a0 + da), at = (t) => terrain(c.x + ox * t, c.z + oz * t);
      let shore = 0;
      for (let t = 24; t < 1400 && !shore; t += 8) if (at(t) < 0.2 && at(t + 35) < -1.2 && at(t + 60) < -2 && at(t + 100) < -2) shore = t;
      if (!shore) continue;
      for (let b = 18; b < 80; b += 4) {
        const g = slope(c.x + ox * (shore - b), c.z + oz * (shore - b)); if (g.h < 1.3 || g.h > 9 || g.s > 0.3) continue;
        const cost = abs(da) + b * 0.02 + g.s * 8;
        if (!best || cost < best.cost) best = { x: c.x + ox * (shore - b), z: c.z + oz * (shore - b), ox, oz, cost };
        if (g.s < 0.1) break;
      }
    }
    return best || { x: c.x, z: c.z, ox: sin(a0), oz: cos(a0) };
  })();
  // the duck looks along the beach and out to sea; the ball is 7 m ahead, a little to the right (not hidden behind it)
  const yaw = atan2(home.ox, -home.oz) + 0.45, fx = sin(yaw), fz = -cos(yaw), rx = cos(yaw), rz = sin(yaw);
  const spot = { x: home.x, z: home.z }, ballX = () => spot.x + fx * 7 + rx * 1.1, ballZ = () => spot.z + fz * 7 + rz * 1.1;

  function put(x, z, up = 0) {
    pos.set(x, max(terrain(x, z), 0) + R + up, z); vel.set(0, 0, 0); spin.set(0, 0, 0); nearT = 0; wet = false; waveT = strayT = 0;
    mesh.quaternion.setFromEuler(new THREE.Euler(0.45, 0.4, 0.5));
  }
  function placeDuck() {
    player.place(spot.x, spot.z); player.setMode('walk'); P.grounded = true; P.pitch = 0; P.yawRate = 0; P.yaw = P.cam.yaw = yaw; P.cam.pitch = -0.2;
  }
  function start() { put(ballX(), ballZ()); placeDuck(); withDuck = settling = true; }
  // the trees near the beach are known once the land has grown there: the spot then moves to the nearest clear place
  function settle() {
    if (!land.solidsNear(spot.x, spot.z, 32, spare)) return;
    settling = false;
    const clear = (x, z) => {
      const g = slope(x, z), b = slope(x + fx * 7 + rx * 1.1, z + fz * 7 + rz * 1.1);
      if (g.h < 1.1 || g.h > 10 || g.s > 0.3 || b.h < 0.9 || b.s > 0.13) return false;
      for (const s of spare) for (let t = -7; t <= 16; t += 2) if (hypot(s.x - x - fx * t, s.z - z - fz * t) < s.r + 2.4) return false;
      return true;
    };
    const x0 = home.x, z0 = home.z;
    for (let i = 0; i < 150; i++) {
      const a = i * 2.39996, d = 1.5 * Math.sqrt(i), x = x0 + cos(a) * d, z = z0 + sin(a) * d;
      if (!clear(x, z)) continue;
      const mine = hypot(pos.x - ballX(), pos.z - ballZ()) < 2; spot.x = x; spot.z = z;
      if (mine) put(ballX(), ballZ());
      break;
    }
    if (withDuck && isMenu()) placeDuck(); else if (withDuck && P.mode === 'walk' && hypot(P.pos.x - x0, P.pos.z - z0) < 4) placeDuck();
    withDuck = false;
  }

  const boing = (v) => { if (v < 1.2 || boingT > 0) return; boingT = 0.3; if (hypot(pos.x - P.pos.x, pos.z - P.pos.z) < 60 + 3 * P.size) audio.boing(1); };
  // the sea under the ball: a small lapping, and the surf waves the boat rides
  const seaAt = (x, z) => 0.09 * sin(time * 1.1 + x * 0.21) + 0.07 * sin(time * 1.7 - z * 0.27) + ramps.swellAt(x, z);

  // the duck against the ball: a circle on foot, a long oval in the boat
  function push(dt) {
    const S = P.size, boat = P.mode === 'boat', r = (boat ? 0.95 : P.mode === 'walk' ? 0.45 : 0.7) * S;
    if (abs(pos.y - P.pos.y) > R + 0.65 * S) return;
    let cx = P.pos.x, cz = P.pos.z;
    if (boat) { const bx = sin(P.yaw), bz = -cos(P.yaw), t = clamp((pos.x - cx) * bx + (pos.z - cz) * bz, -1.4, 1.5); cx += bx * t; cz += bz * t; }
    let dx = pos.x - cx, dz = pos.z - cz, d = hypot(dx, dz);
    if (d >= R + r) return;
    if (d < 0.05) { dx = sin(P.yaw); dz = -cos(P.yaw); d = 1; } else { dx /= d; dz /= d; }
    const out = min(R + r - d, (14 + P.speed) * dt); if (out > 0) { pos.x += dx * out; pos.z += dz * out; }
    // it leaves a little faster than the duck comes, up to a limit: a run or the boat does not send it out of sight
    const into = min((P.vel.x * dx + P.vel.z * dz) * 1.1, P.mode === 'walk' ? KICK : KICK_SEA) - (vel.x * dx + vel.z * dz); if (into <= 0) return;
    vel.x += dx * into; vel.z += dz * into;
    if (into > 2) { vel.y = max(vel.y, min(0.25 * into, 1.8)); if (kickT <= 0) { kickT = 0.35; boing(into); buzz(10); } }
  }

  function step(dt) {
    vel.y -= GRAV * dt;
    const sea = seaAt(pos.x, pos.z), sub = clamp((sea - pos.y + R) / (2 * R), 0, 1), air = exp(-0.12 * dt);
    if (sub > 0) {
      if (!wet && vel.y < -2.5) { audio.splash(min(0.7, -vel.y / 16)); life.burst(pos.x, -0.3, pos.z, 12, 1.4, 0.12); }
      wet = true; vel.y += GRAV * min(sub / SINK, 4) * dt;
      vel.y *= exp(-3.2 * min(1, sub * 4) * dt);
      // the current: hardly there by the beach, stronger further out, always towards the beach
      const hx = spot.x - pos.x, hz = spot.z - pos.z, d = hypot(hx, hz) || 1, c = 0.7 + 4.3 * clamp((d - FREE) / 60, 0, 1), k = 1 - exp(-DRAG * dt);
      vel.x += (hx / d * c - vel.x) * k; vel.z += (hz / d * c - vel.z) * k;
      if (d > OUT && waveT <= 0) {
        waveT = 3; vel.set(hx / d * 11, 6, hz / d * 11); audio.splash(0.6); life.burst(pos.x, -0.3, pos.z, 16, 1.6, 0.14);
        if (!waveSaid && !isMenu()) { waveSaid = true; toast('A wave!', 'It brings the ball back to the beach', 2800); }
      }
    } else if (pos.y - R > sea + 0.3) wet = false;
    vel.multiplyScalar(air);
    const sp = vel.length(); if (sp > TOP) vel.multiplyScalar(TOP / sp);
    pos.addScaledVector(vel, dt);

    // the ground: it bounces, or rolls
    const h = terrain(pos.x, pos.z); n.set(-TO[1], 1, -TO[2]).normalize();
    const gap = (pos.y - h) * n.y - R;
    if (gap < 0.02) {
      if (gap < 0) pos.addScaledVector(n, -gap);
      const vn = vel.dot(n);
      if (vn < -1.3) { vel.addScaledVector(n, -vn * (1 + BOUNCE)); vel.x *= 0.85; vel.z *= 0.85; boing(-vn); } else if (vn < 0) vel.addScaledVector(n, -vn);
      const v = vel.length(); if (v > 1e-4 && vn >= -1.3) vel.multiplyScalar(max(0, 1 - SAND * dt / v) * exp(-0.15 * dt));
      spin.crossVectors(n, vel).divideScalar(R);
    } else if (sub > 0) { axis.crossVectors(UP, vel).multiplyScalar(0.5 / R); spin.lerp(axis, 1 - exp(-2 * dt)); }

    // trees, rocks, houses: upright rounds
    for (const s of near) {
      if (pos.y - R * 0.6 > s.top) continue;
      let dx = pos.x - s.x, dz = pos.z - s.z, d = hypot(dx, dz); if (d >= s.r + R) continue;
      if (d < 1e-3) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
      pos.x = s.x + dx * (s.r + R); pos.z = s.z + dz * (s.r + R);
      // (a clear bounce, even at the end of a roll)
      const into = -(vel.x * dx + vel.z * dz); if (into > 0) { const b = into + (into > 0.8 ? max(into * WALL, 2) : 0); vel.x += dx * b; vel.z += dz * b; if (into > 1.2) vel.y += min(0.3 * into, 2); boing(into); }
    }
    const w = spin.length(); if (w > 1e-3) mesh.quaternion.premultiply(dq.setFromAxisAngle(axis.copy(spin).divideScalar(w), w * dt)).normalize();
  }

  // wading into the sea with the boat chosen: the duck hops aboard, so that it can go on after the ball
  function wade() {
    if (P.mode !== 'walk' || !P.can.boat || P.can.fly || P.size > 1.5 || P.pos.y > -0.5 || P.pos.y < -2.6 || terrain(P.pos.x, P.pos.z) > -1.2) return;
    player.setMode('boat'); P.pos.y = FLOAT; P.vel.y = 0; P.pitch = 0;
    audio.splash(0.5); audio.step(0.9); life.burst(P.pos.x, -0.4, P.pos.z, 14, 1.4, 0.14);
    if (!save.toldWade) { save.toldWade = 1; store(save); toast('All aboard', 'Sail into the ball to push it · ' + (touchUI() ? 'the \u2039 arrow top left' : 'key 1') + ' gets off', 4200); }
  }

  function update(dt, away) {
    const here = !away && P.pos.y < 3000 && abs((space.earthAlt ?? P.pos.y) - P.pos.y) < 1;
    group.visible = shown = here; if (!here) return;
    time += dt; boingT -= dt; kickT -= dt; waveT -= dt;
    // the Earth repeats: the ball is met at its nearest image, and so is its beach
    for (const o of [pos, home, spot]) { o.x += WORLD * Math.round((P.pos.x - o.x) / WORLD); o.z += WORLD * Math.round((P.pos.z - o.z) / WORLD); }
    if (settling && hypot(P.pos.x - home.x, P.pos.z - home.z) < 250) settle();
    if (hello && !isMenu()) {
      if (hello === 'new') toast('Beach ball', touchUI() ? 'Thumb in the circle, bottom left: walk into the ball' : `Arrows or ${keys()}: walk into the ball`, 9000);
      else toast('Beach ball', 'The ball is on the first island', 3600);
      hello = '';
    }
    if (!isMenu()) wade();

    const far = hypot(pos.x - P.pos.x, pos.z - P.pos.z);
    if (far > LOST && hypot(pos.x - ballX(), pos.z - ballZ()) > 5) put(ballX(), ballZ(), hypot(P.pos.x - ballX(), P.pos.z - ballZ()) < 150 ? 12 : 0); // (in sight, it drops from the sky)
    else if (far < LOST) {
      if ((nearT -= dt) <= 0 || hypot(pos.x - nearX, pos.z - nearZ) > 8) {
        const l = land.solidsNear(pos.x, pos.z, 16, spare); if (l) { spare = near; near = l; nearT = 0.5; nearX = pos.x; nearZ = pos.z; }
      }
      const k = clamp(ceil(max(dt / 0.017, vel.length() * dt / 0.4)), 1, 8);
      if (waveT <= 0) push(dt); for (let i = 0; i < k; i++) step(dt / k);
    }
    // left alone far from its beach (another shore, a hill, the far side of the island): it goes back there
    strayT = far > 45 && hypot(pos.x - spot.x, pos.z - spot.z) > 90 && hypot(vel.x, vel.z) < 0.6 ? strayT + dt : 0;
    if (strayT > 12) put(ballX(), ballZ());
    if ((keepT += dt) > 2) { keepT = 0; save.ball = [Math.round(pos.x), Math.round(pos.z)]; }

    const g = terrain(pos.x, pos.z), up = max(0, pos.y - R - g); shadow.visible = g > -0.05 && up < 12;
    if (shadow.visible) {
      n.set(-TO[1], 1, -TO[2]).normalize(); shadow.quaternion.setFromUnitVectors(UP, n); shadow.position.set(pos.x, g, pos.z).addScaledVector(n, 0.06);
      shadow.scale.setScalar(R * (1.15 + 0.08 * up)); dark.value = 0.55 * (1 - up / 12);
    }
  }

  // where it was left, unless that is far from everything
  { const b = save.ball; if (Array.isArray(b) && b.length === 2 && b.every(Number.isFinite)) put(b[0], b[1]); else put(ballX(), ballZ()); }
  return { mesh, group, pos, vel, spot, home, near: () => near, update, start, welcome(fresh) { hello = fresh ? 'new' : 'back'; },
    mark(dt, hud) { marker(dt, shown && !isMenu() && !space.scene, hud); } };
}

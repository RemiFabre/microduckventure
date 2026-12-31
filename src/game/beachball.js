// ============================================================================
// The beach ball: big, light, striped red, white and yellow. It waits on the first island's beach, where a new game
// starts. The duck pushes it by walking (swimming, sailing, flying) into it; it rolls, bounces off the ground, trees,
// rocks and houses with a boing, and floats on the sea. A push sends it a few metres. It stays by its island: a
// current washes it back to the beach, and a wave throws it back when it is taken too far out.
// Within 5.5 m of its centre, on any side, Space (or the KICK button) held charges a kick and let go shoots the ball at a
// giant target in the sky over the sea (skytarget.js), which is there while the duck is near the ball. The way the duck
// faces and how long the kick was charged decide where on the target it lands; a quick tap pops the ball up instead, and
// a shot while the ball is in the air is a volley, worth twice. Five shots make a round: its total shows in the sky, the
// best round is kept, a great round sets off fireworks and a perfect one (five bullseyes) makes the ball golden.
// The ball then drops back in front of the duck.
// Two draw calls (the ball, its soft shadow), two shader programs, built at load with the rest.
//   const ball = createBeachBall(ctx)   after the land, the quest and the boat exist
//   ball.start()                        puts the duck on the beach, facing the ball
//   ball.kick(I, byPlayer, dt)          in the frame, before the player: takes the Space that charges and kicks
//   ball.update(dt, away)               in the frame, after the player and the land
//   ball.mark(dt, hud)                  in the frame, after the goal's arrow: the ball's marker (ballmark.js)
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain, O as TO, WORLD } from '../world/terrain.js';
import { FLOAT } from './player.js';
import { createBallMark } from './ballmark.js';
import { createSkyTarget, SHOW, SHOW_ROUND } from './skytarget.js';
import { createBallFx } from './ballfx.js';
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
// the shot: its speed over the ground, its own light gravity (it stays in view all the way), the target's distance from
// the duck's place on the beach, and its middle's height over the ball there
const SHOT = 66, SHOT_G = 5, AWAY = 230, OVER = 30;
// where it lands on the target, in metres from the middle: SIDE for each radian the duck faces beside it, LIFT for the
// kick's power away from PBEST (up when stronger, down when weaker); never more than MOST each way, which can miss
const SIDE = 30, MOST = 40, LIFT = 64, PBEST = 0.62, LUCK = 0.7;
// the charge: Space (or KICK) held fills the power from 0 to 1 in FILL seconds; let go below TAP, it is a light kick
// that pops the ball up (for a volley), above it a shot at the target. VOLLEY: metres over the ground or the sea that
// make a shot a volley, worth twice its score
const FILL = 1.25, TAP = 0.22, VOLLEY = 0.35;
// rounds: ROUND shots, their scores added up; GREAT or more is a great round (fireworks), ROUND bullseyes a perfect one
const ROUND = 5, GREAT = 250;
const REACH = 5.5, REACH_SEA = 6.7, HIGH = 4.2;   // metres from the duck to the ball's centre to kick it: on foot, from the boat; up or down
const SEE = 16, UNSEE = 26;   // the same, to show the target, to hide it
const TILT = 0.2;          // how much the camera looks up while the target is there, in radians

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
uniform float uGold;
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
  // the golden ball, won with a perfect round: gold and cream panels, and a brighter shine
  c = mix(c, c.b > .5 ? vec3(1., .86, .45) : c.g > .3 ? vec3(.98, .70, .16) : vec3(.80, .46, .06), uGold);
  float ndl = sat(dot(n, uSun)), wrap = sat(dot(n, uSun) * .6 + .4);
  vec3 h = normalize(uSun + v);
  vec3 col = c * (sunE(vWp.y) * mix(ndl, wrap, .35) * .62 + amb(vWp, n, 1.));
  col += sunE(vWp.y) * pow(sat(dot(n, h)), mix(90., 40., uGold)) * (.5 + .5 * uGold);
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

export function createBeachBall({ scene, camera, P, player, land, quest, ramps, life, space, save, store, audio, toast, buzz, touchUI, keys, isMenu, gl }) {
  const gold = { value: save.ballGold ? 1 : 0 };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 36, 24), worldMaterial({ vert: VERT, frag: FRAG, uniforms: { uGold: gold } }));
  const dark = { value: 0 };
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), worldMaterial({ vert: VERT, frag: FRAG_SHADOW, uniforms: { uDark: dark },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  shadow.renderOrder = 1;
  const group = new THREE.Group(); group.add(mesh, shadow); scene.add(group);

  const pos = mesh.position, vel = new THREE.Vector3(), spin = new THREE.Vector3(), axis = new THREE.Vector3(), eye = new THREE.Vector3(), dq = new THREE.Quaternion();
  const n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  let time = 0, near = [], spare = [], nearT = 0, nearX = 1e9, nearZ = 1e9, boingT = 0, kickT = 0, wet = false, keepT = 0, waveT = 0, waveSaid = false, strayT = 0, dropT = 0;
  let settling = true, withDuck = false, hello = '', shown = false;
  const marker = createBallMark({ camera, P, pos, R });
  const target = createSkyTarget(scene, camera); gl.renderer.initTexture(target.picture); gl.warmLater(target.group);
  const fire = createBallFx(scene, (big) => { audio.boostKick(); if (big) audio.trail(); else if (Math.random() < 0.4) audio.chirp(); }); gl.warmLater(fire.points);
  // shot: the ball is on its way { t: seconds since the kick, end: when it was scored (-1: not yet), p: the kick's power,
  // volley: kicked in the air, hit: it bounced off the target }
  // keyAt: when Space was pressed. The ball listens for it itself: the game's jump forgets a press after a quarter of a
  // second, so a browser that draws slowly could miss the kick. holdKey, holdBtn: Space, KICK held down
  let shot = null, asked = false, keyAt = -1e9, seen = false, btnOn = null, aimYaw = 0, aimY = 0, holdKey = false, holdBtn = false;
  // charge: seconds the kick has been charging (-1: not charging); lastP: the last shot's power, marked on the bar
  let charge = -1, lastP = -1, powShown = -2, tricks = null;
  // the round: n shots kicked, done of them scored, their total, how many bullseyes; endT: seconds until its result shows
  const round = { n: 0, done: 0, total: 0, bulls: 0, endT: 0 };
  // the round on the screen while the target is there: a dot for each kick (gold: a bullseye), its points, the best round
  const board = document.getElementById('ballRound'), dots = board?.querySelector('.dots'), pts = board?.querySelector('.pts'), bestEl = board?.querySelector('.best');
  const marks = [];
  function tally() {
    if (!board) return;
    dots.innerHTML = Array.from({ length: ROUND }, (_, i) => `<i class="${i < round.done ? (marks[i] === 100 ? 'b' : marks[i] ? 'h' : 'm') : ''}"></i>`).join('');
    pts.textContent = round.done ? round.total + ' points' : ROUND + ' kicks a round';
    bestEl.textContent = save.ballRound ? 'Best round ' + save.ballRound : '';
  }
  let boardOn = null;
  const showBoard = (on) => { if (on !== boardOn && board) { boardOn = on; board.classList.toggle('on', on); } };
  tally();
  const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '');
  addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat && !isMenu() && !typing(e)) { keyAt = performance.now(); holdKey = true; } });
  addEventListener('keyup', (e) => { if (e.code === 'Space') holdKey = false; });
  addEventListener('blur', () => { holdKey = holdBtn = false; });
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
  // the duck looks along the beach and out to sea; the ball is 3.6 m ahead, a little to the right (not hidden behind
  // it), within a kick's reach: a new game's first Space kicks it (at 7 m the pill showed and the kick only quacked)
  const yaw = atan2(home.ox, -home.oz) + 0.45, fx = sin(yaw), fz = -cos(yaw), rx = cos(yaw), rz = sin(yaw);
  const spot = { x: home.x, z: home.z }, ballX = () => spot.x + fx * 3.6 + rx * 1.1, ballZ = () => spot.z + fz * 3.6 + rz * 1.1;

  // the target: out in front of the beach, a little to the right of where the duck looks at the start (so that a first
  // shot is not the best one), where no hill stands before it
  function aim() {
    const y0 = max(terrain(spot.x, spot.z), 0) + R; aimYaw = yaw + 0.08; aimY = y0 + OVER;
    for (const a of [0.08, -0.1, 0.22, -0.25, -0.45, 0.4, -0.65, 0.6]) {
      const sx = sin(yaw + a), sz = -cos(yaw + a); let free = true;
      for (let d = 20; d <= AWAY + 40 && free; d += 6) { const h = terrain(spot.x + sx * d, spot.z + sz * d); free = h < y0 + 1 + (OVER - 28) * min(1, d / AWAY) && (d < AWAY - 60 || h < 0); }
      if (free) { aimYaw = yaw + a; break; }
    }
  }

  function put(x, z, up = 0) {
    shot = null; mesh.scale.setScalar(1);
    pos.set(x, max(terrain(x, z), 0) + R + up, z); vel.set(0, 0, 0); spin.set(0, 0, 0); nearT = 0; wet = false; waveT = strayT = dropT = 0;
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
      if (mine && !shot) put(ballX(), ballZ());
      break;
    }
    aim();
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
      if (d > OUT && waveT <= 0 && !shot) {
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
      // (dropping back to the duck it bounces straight up and stays at its feet: on the beach's slope a bounce off the
      // ground's slant sent it rolling 4 m away, out of reach)
      if (vn < -1.3 && dropT > 0) { vel.y = -vel.y * BOUNCE; vel.x *= 0.3; vel.z *= 0.3; boing(-vn); }
      else if (vn < -1.3) { vel.addScaledVector(n, -vn * (1 + BOUNCE)); vel.x *= 0.85; vel.z *= 0.85; boing(-vn); } else if (vn < 0) vel.addScaledVector(n, -vn);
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

  // ---- the kick: hold Space (or KICK) to charge it, let go to kick. A light tap pops the ball up; a charged kick
  // shoots it at the target, the harder the higher. In the air (popped, bouncing, dropping back), it is a volley
  const button = document.getElementById('kick'), bar = button?.querySelector('.pow b'), tick = button?.querySelector('.pow u');
  button?.addEventListener('pointerdown', (e) => { e.preventDefault(); asked = true; holdBtn = true; button.classList.add('on'); });
  for (const e of ['pointerup', 'pointercancel', 'pointerleave']) button?.addEventListener(e, () => { holdBtn = false; button.classList.remove('on'); });
  const showKick = (on) => { if (on !== btnOn) { btnOn = on; document.getElementById('hud')?.classList.toggle('kick', on); } };
  // the power bar in the KICK pill: p from 0 to 1 while it charges (-1: not charging); the last shot's power is marked
  function power(p) {
    const q = p < 0 ? -1 : Math.round(p * 100) / 100; if (q === powShown) return; powShown = q;
    if (!button) return;
    button.classList.toggle('charging', q >= 0); button.classList.toggle('full', q >= 1);
    if (bar) bar.style.clipPath = `inset(0 ${((1 - max(0, q)) * 100).toFixed(1)}% 0 0 round 999px)`;
    if (tick) { tick.style.left = (lastP * 100).toFixed(1) + '%'; tick.style.opacity = lastP >= 0 && q >= 0 ? 1 : 0; }
  }
  const around = () => { const l = land.solidsNear(pos.x, pos.z, 16, spare); if (l) { spare = near; near = l; nearT = 0.5; nearX = pos.x; nearZ = pos.z; } };
  const kicker = () => P.size < 1.5 && P.mode !== 'drive' && P.mode !== 'climb';
  const ready = () => shown && !shot && waveT <= 0 && round.endT <= 0 && !isMenu() && !space.scene && kicker();
  const reach = () => (P.mode === 'boat' ? REACH_SEA : REACH);
  const nextTo = () => ready() && abs(pos.y - P.pos.y) < HIGH && hypot(pos.x - P.pos.x, pos.z - P.pos.z) < reach();
  // near enough to start charging (the pill shows): as near as a kick, and up to where a ball dropping back still is.
  // Wherever the pill shows, letting go kicks: a ball still overhead is kicked as it comes down into reach
  const nearBy = () => ready() && pos.y - P.pos.y < HIGH + 9 && P.pos.y - pos.y < HIGH && hypot(pos.x - P.pos.x, pos.z - P.pos.z) < reach();
  let pend = null;   // a kick let go while the ball was overhead: { p, t } (its power, how long it still waits)
  const turnTo = (a) => atan2(sin(a), cos(a)), bearing = () => atan2(target.at.x - P.pos.x, P.pos.z - target.at.z), luck = () => Math.random() * 2 - 1;
  const lift = () => pos.y - R - max(terrain(pos.x, pos.z), seaAt(pos.x, pos.z));
  // I: the player's input of this frame. The phone's JUMP still jumps beside the ball: KICK is its own button
  function kick(I, byPlayer, dt) {
    const now = performance.now(), fresh = asked || now - keyAt < 1500 || (byPlayer && I.jump && !I.btn2); asked = false; keyAt = -1e9;
    const held = holdKey || holdBtn || (byPlayer && !!I.brake && !I.btn2);
    if (pend) {
      pend.t -= dt;
      if (nextTo()) { const p = pend.p; pend = null; if (p < TAP) pop(); else shoot(p); return; }
      if (pend.t <= 0 || !nearBy()) { pend = null; audio.quack(0.5, -0.4); }
      return;
    }
    if (charge < 0) { if (!fresh || !nearBy()) return; charge = 0; } else charge += dt;
    if (!nearBy() && !nextTo()) { charge = -1; power(-1); return; }   // (walked off, or the ball went: no kick)
    I.jump = 0; I.brake = 0;                                          // (while it charges, Space is the kick's)
    const p = min(1, charge / FILL);
    if (held) { power(p); return; }
    charge = -1; power(-1);
    if (!nextTo()) { pend = { p, t: 1.2 }; return; }                    // (the ball still overhead: kicked as it comes down)
    if (p < TAP) pop(); else shoot(p);
  }
  // a light kick: the ball pops up in front of the duck, ready for a volley
  function pop() {
    let dx = pos.x - P.pos.x, dz = pos.z - P.pos.z; const d = hypot(dx, dz) || 1; dx /= d; dz /= d;
    pos.y += 0.1; vel.set(dx * 1.4, 8.2, dz * 1.4); spin.set(dz, 0, -dx).multiplyScalar(3); dropT = 2.5;
    audio.boing(1); buzz(12);
  }
  function shoot(p) {
    const volley = lift() > VOLLEY;
    if (round.n >= ROUND) { round.n = round.done = round.total = round.bulls = 0; }
    round.n++;
    shot = { t: 0, end: -1, p, volley, hit: false }; lastP = p; target.quiet(); pos.y += 0.15; mesh.scale.setScalar(1);
    // at the target: beside its middle as the duck faces, higher the harder the kick, lower the softer
    const dx = target.at.x - pos.x, dz = target.at.z - pos.z, d = hypot(dx, dz) || 1, T = d / SHOT;
    const ex = clamp(turnTo(P.yaw - bearing()) * SIDE, -MOST, MOST) + luck() * LUCK, ey = clamp((p - PBEST) * LIFT, -MOST, MOST) + luck() * LUCK;
    vel.set((dx - dz / d * ex) / T, (target.at.y + ey - pos.y) / T + SHOT_G * T / 2, (dz + dx / d * ex) / T); spin.crossVectors(UP, vel).multiplyScalar(0.2);
    audio.boostKick(); audio.boing(1 + p); buzz(volley ? [30, 30, 50] : [20, 30, 40]);
  }
  function scored(score, hint) {
    shot.end = shot.t;
    const v = shot.volley && score > 0, pts = score * (v ? 2 : 1);
    target.say(score, hint, v);
    if (score === 100) { audio.trail(); audio.pickup(-2); buzz([30, 40, 30, 40, 60]); }
    else if (score) { audio.ring(score === 50 ? 1046.5 : score === 20 ? 783.99 : 659.25, 1); buzz(25); } else audio.quack(0.85, -0.6);
    if (v) { audio.chirp(); after(SHOW - 0.2, () => tricks?.hit('ballvolley')); }
    if (score > (save.ballBest || 0)) { save.ballBest = score; store(save); }
    marks[round.done] = score; round.done++; round.total += pts; if (score === 100) round.bulls++;
    tally();
    if (round.done >= ROUND) round.endT = 1.7;
  }
  // something to do a little later, in the game's time, once the sky says nothing and no ball flies (a toast that
  // would cover what the sky says now)
  const later = [];
  function after(s, fn) { later.push({ t: time + s, fn }); }
  const quiet = () => !target.saying() && !shot;
  // the round's 5 shots are in: its total in the sky, the best round kept, and the rewards
  function endRound() {
    const best = save.ballRound || 0, t = round.total, perfect = round.bulls >= ROUND, great = t >= GREAT;
    if (t > best) { save.ballRound = t; store(save); }
    target.round(t, perfect ? 'Perfect round!' : t > best && best > 0 ? 'New best round!' : great ? 'Great round!' : best > t ? 'Best round: ' + best : '5 more kicks: beat it');
    if (perfect) {
      fire.show(target.at, 2); audio.trail();
      // (the sky already says "Perfect round!": the toast only gives the news of the golden ball, the first time; the
      // toasts wait until the round's total has gone from over the target, where they would cover it)
      if (!save.ballGold) { save.ballGold = 1; store(save); gold.value = 1; after(SHOW_ROUND - 0.2, () => toast('Golden beach ball!', 'Five bullseyes in one round', 6000)); }
      after(SHOW_ROUND - 0.1, () => { tricks?.hit('ballround'); tricks?.hit('ballperfect'); });
    } else if (great) {
      fire.show(target.at, 1); audio.trail();
      after(SHOW_ROUND - 0.2, () => tricks?.hit('ballround'));
    } else if (t > best) audio.ring(1318.5, 1);
    round.n = round.done = round.total = round.bulls = 0;
    tally();
  }
  // the ball on its way: through the air, over whatever stands there, until it has passed the target. On the target it
  // bounces off and falls
  function fly(dt) {
    const k = clamp(ceil(SHOT * dt / 0.7), 1, 24), h = dt / k;
    for (let i = 0; i < k; i++) {
      const s0 = target.side(pos); vel.y -= (shot.hit ? GRAV : SHOT_G) * h; pos.addScaledVector(vel, h); shot.t += h;
      if (shot.end < 0 && s0 > 0 && target.side(pos) <= 0) {
        const j = target.judge(pos); scored(j.score, j.hint);
        if (j.on) { shot.hit = true; const nx = target.nx(), nz = target.nz(), vn = vel.x * nx + vel.z * nz; vel.x -= nx * vn * 1.3; vel.z -= nz * vn * 1.3; vel.y = 2; pos.addScaledVector(vel, h); }
      }
      const g = max(terrain(pos.x, pos.z), 0) + R; if (pos.y < g) { pos.y = g; vel.y = max(vel.y, 0); }
    }
    const w = spin.length(); if (w > 1e-3) mesh.quaternion.premultiply(dq.setFromAxisAngle(axis.copy(spin).divideScalar(w), w * dt)).normalize();
    // (it grows a little on its way, to be seen against the target)
    mesh.scale.setScalar(1 + 1.2 * min(1, hypot(pos.x - P.pos.x, pos.z - P.pos.z) / AWAY));
  }
  // back to the duck: it drops from the sky a little ahead of it, onto free ground, and bounces: a volley for a quick
  // kick. To its own place when the duck now flies or drives
  function back() {
    if (!kicker()) { put(ballX(), ballZ()); return; }
    const x0 = P.pos.x, z0 = P.pos.z, d = P.mode === 'boat' ? 4.2 : 3.2, sea = terrain(x0, z0) < 0.2; land.solidsNear(x0, z0, 10, spare);
    // (to one side of the way the duck looks: dropping straight ahead it hid the target and its score from the camera)
    let bx = x0 + sin(P.yaw + 0.62) * d, bz = z0 - cos(P.yaw + 0.62) * d;
    for (const a of [0.62, -0.62, 0.9, -0.9, 1.2, -1.2, 0.35, -0.35, 1.7, -1.9, 2.5, 3.1]) {
      const x = x0 + sin(P.yaw + a) * d, z = z0 - cos(P.yaw + a) * d, g = slope(x, z);
      if ((!sea && (g.h < 0.2 || g.s > 0.32)) || spare.some((s) => hypot(s.x - x, s.z - z) < s.r + R + 0.2)) continue;
      bx = x; bz = z; break;
    }
    put(bx, bz, 6); vel.y = -2; dropT = 3; audio.chirp();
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
    group.visible = shown = target.group.visible = here;
    fire.update(dt, here);
    if (!here) { P.cam.tilt = P.cam.turn = P.cam.rise = 0; if (shot) put(ballX(), ballZ()); showKick(false); showBoard(false); charge = -1; power(-1); pend = null; return; }
    time += dt; boingT -= dt; kickT -= dt; waveT -= dt; dropT -= dt;
    if (later.length && quiet()) for (let i = later.length - 1; i >= 0; i--) if (later[i].t <= time) { const f = later[i].fn; later.splice(i, 1); f(); }
    if (round.endT > 0 && (round.endT -= dt) <= 0) endRound();
    // the Earth repeats: the ball is met at its nearest image, and so is its beach
    for (const o of [pos, home, spot]) { o.x += WORLD * Math.round((P.pos.x - o.x) / WORLD); o.z += WORLD * Math.round((P.pos.z - o.z) / WORLD); }
    if (settling && hypot(P.pos.x - home.x, P.pos.z - home.z) < 250) settle();
    if (hello && !isMenu()) {
      if (hello === 'new') toast('Beach ball', touchUI() ? 'Thumb in the circle, bottom left: walk to the ball · hold KICK, let go to shoot at the target · 5 kicks a round' : `Arrows or ${keys()}: walk to the ball · hold Space, let go to kick it at the target · 5 kicks a round`, 9000);
      else toast('Beach ball', 'The ball is on the first island', 3600);
      hello = '';
    }
    if (!isMenu()) wade();

    const far = hypot(pos.x - P.pos.x, pos.z - P.pos.z);
    if (shot) {
      fly(dt);
      if (shot.end < 0 && shot.t > 10) scored(0);
      if (shot.end >= 0 && shot.t - shot.end > (shot.hit ? 1.3 : 0.7)) back();
    } else if (far > LOST && hypot(pos.x - ballX(), pos.z - ballZ()) > 5) put(ballX(), ballZ(), hypot(P.pos.x - ballX(), P.pos.z - ballZ()) < 150 ? 12 : 0); // (in sight, it drops from the sky)
    else if (far < LOST) {
      if ((nearT -= dt) <= 0 || hypot(pos.x - nearX, pos.z - nearZ) > 8) around();
      const k = clamp(ceil(max(dt / 0.017, vel.length() * dt / 0.4)), 1, 8);
      if (waveT <= 0) push(dt); for (let i = 0; i < k; i++) step(dt / k);
    }
    // left alone far from its beach (another shore, a hill, the far side of the island): it goes back there
    strayT = !shot && far > 45 && hypot(pos.x - spot.x, pos.z - spot.z) > 90 && hypot(vel.x, vel.z) < 0.6 ? strayT + dt : 0;
    if (strayT > 12) put(ballX(), ballZ());
    if ((keepT += dt) > 2 && !shot) { keepT = 0; save.ball = [Math.round(pos.x), Math.round(pos.z)]; }
    // the target: there while the duck is near the ball, and until the shot's score has been read
    seen = !isMenu() && (!!shot || target.saying() || (P.size < 1.5 && hypot(pos.x - P.pos.x, pos.z - P.pos.z) < (seen ? UNSEE : SEE)));
    target.at.set(spot.x + sin(aimYaw) * AWAY, aimY, spot.z - cos(aimYaw) * AWAY); target.update(dt, seen, P.pos, !!shot);
    // the camera looks up a little, so that the whole target is in view. A duck that stands still sees its shot, whichever
    // way it faces: the view turns to the target and back; the duck does not move
    P.cam.tilt = seen && (P.mode === 'walk' || P.mode === 'boat') ? TILT : 0;
    P.cam.turn = seen && P.speed < 1 && (shot || target.saying()) ? turnTo(bearing() - P.yaw) : 0;
    // the score stands high over the target: the view rises to it just before the ball arrives, and comes down after it
    let rise = 0;
    if (seen && (target.saying() || (shot && shot.end < 0 && target.side(pos) < SHOT * 0.7)) && (P.speed < 1 || abs(turnTo(bearing() - P.yaw)) < 0.7)) {
      const c = camera.position, now = Math.asin(clamp(eye.set(0, 0, -1).applyQuaternion(camera.quaternion).y, -1, 1)) - P.cam.riseNow;
      rise = clamp(atan2(target.top() - c.y, hypot(c.x - target.at.x, c.z - target.at.z)) - Math.atan(0.74 * Math.tan(camera.fov * Math.PI / 360)) - now, 0, 0.8);
    }
    P.cam.rise = rise;
    showKick(nearBy() || charge >= 0 || !!pend); showBoard(seen && !space.scene);

    const g = terrain(pos.x, pos.z), up = max(0, pos.y - R - g); shadow.visible = g > -0.05 && up < 12;
    if (shadow.visible) {
      n.set(-TO[1], 1, -TO[2]).normalize(); shadow.quaternion.setFromUnitVectors(UP, n); shadow.position.set(pos.x, g, pos.z).addScaledVector(n, 0.06);
      shadow.scale.setScalar(R * (1.15 + 0.08 * up)); dark.value = 0.55 * (1 - up / 12);
    }
  }

  aim();
  // where it was left, unless that is far from everything
  { const b = save.ball; if (Array.isArray(b) && b.length === 2 && b.every(Number.isFinite)) put(b[0], b[1]); else put(ballX(), ballZ()); }
  return { mesh, group, pos, vel, spot, home, near: () => near, update, start, kick, target, fire, round, shot: () => shot, charging: () => charge >= 0, welcome(fresh) { hello = fresh ? 'new' : 'back'; },
    // the badges of the beach ball, in the journal's list of tricks
    useTricks(t) {
      tricks = t;
      t.add({ id: 'ballvolley', name: 'Volley', how: 'Beach ball: kick it at the target while it is in the air. A quick tap pops it up', icon: 'M9 8a5 5 0 1 0 .01 0M16.5 7.5h4.5M17.5 11.5h3.5M16.5 15.5h4.5' });
      t.add({ id: 'ballround', name: 'Great round', how: 'Beach ball: ' + GREAT + ' points or more in one round of 5 kicks', icon: 'M12 3a9 9 0 1 0 .01 0M12 7a5 5 0 1 0 .01 0M12 11a1 1 0 1 0 .01 0' });
      t.add({ id: 'ballperfect', name: 'Perfect round', how: 'Beach ball: five bullseyes in one round of 5 kicks. The ball turns golden' });
    },
    // (no marker over the shot, nor over its score)
    mark(dt, hud) { marker(dt, shown && !isMenu() && !space.scene && !shot && !target.saying(), hud); } };
}

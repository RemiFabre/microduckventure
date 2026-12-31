// ============================================================================
// The player: how the duck moves in each mode (walk, swim, fly, jet), at each size (itself, or a giant),
// and the camera that chases it.
// Speed and feel live here: instant boost kick, field of view that opens with speed, a camera that falls
// behind on the kick and catches up, the body banking into turns.
// ============================================================================
import * as THREE from 'three';
import { terrain, O as TO } from '../world/terrain.js';
import { sin, cos, max, min, abs, PI, damp, clamp, hypot, sstep, atan2, pow } from '../core/math.js';

export const DUCK_SCALE = 5;                 // the real duck is 0.25 m tall: the game's duck stands 1.25 m
export const GIANT = 40;                     // the giant duck stands 50 m
const STAND = 0.117 * DUCK_SCALE;            // trunk height above the soles
const R = 0.7;                               // collision radius while swimming or flying
// speeds in m/s: [cruise, boost]. The jetpack's speeds grow with altitude (thin air, then none).
export const SPEED = { walk: [6.2, 16], swim: [18, 46], boat: [24, 62], fly: [48, 165], jet: [150, 600] };
export const FLOAT = 0.705;
export const BOAT_CAM = { dist: 8.2, up: 3.3, pitch: -0.03 };
export const jetGain = (alt) => min(1 + max(alt, 0) / 2500, 40);
export const GEARS = [0.4, 0.7, 1];
export const SWIM_GEARS = [0.22, 0.54, 1];
export const FLY_GEARS = [0, 0.45, 1.3], WORLD_JET = [0.8, 1.25, 2], CALM = 25, CRUISE = 15;
export const GEAR_FORGET = 0.6;

export function createPlayer({ duck, camera, events = {}, solids = () => null }) {
  const pos = new THREE.Vector3(0, 0, 0), vel = new THREE.Vector3();
  const P = {
    pos, vel, yaw: 0, pitch: 0, roll: 0, yawRate: 0, pitchRate: 0, mode: 'walk', grounded: true, airborne: false, hopLeft: 0,
    can: { swim: false, boat: false, fly: false, jet: false }, // what the duck may do NOW: the parts it has, capped by the vehicle the player chose
    veh: null, drv: 0, vehRoll: 0,
    rev: 0, bow: 0, drop: false, // how far the boost has built up (boat, swimming); the boat's bow lifted by a brake; the boat falling in the air
    hops: 0, spin: 0, spinRate: 0, // the boat's hops since the water, and how far it has spun in the air
    water: 0, swell: 0, pop: 0, ride: null, // the boat's playground (ramps.js): height of what it rides, the swell's part of it, how hard a hop kicks here, and the hook that sets them
    dry: false, grav: 1, // on another world (the game sets them): no sea at y = 0, and its gravity next to the Earth's
    pow: { swim: 1, run: 1, hops: 2, magnet: 1, surge: 1, dash: 0, stomp: 0 }, dashT: 0, dashOn: false, // what the gems give (main.js)
    gear: 1, gearMax: 3, gearT: 9, gearOn: false, vmax: Infinity, // gears in space (see the jet's speed below); vmax: the game's cap on them near a world
    pace: 1, paceK: 1, // a world built to a giant's measure (the game sets pace: world.pace), and how far the duck has taken its pace
    lg: 1, lgT: 9, lgOn: false, gk: GEARS[0], gfx: GEARS[0], // the boost gears everywhere else (GEARS): which one, the time since the boost was let go, its part of the boost, the speed effects' share
    speed: 0, top: 11, surge: 0, hover: false, boost: 0, moving: 0, turn: 0, climb: 0, prone: 0, restT: 0, skimT: 0, boostHeld: false, runT: 0,
    size: 1, sizeT: 1, under: true,
    // fx: for films (the trailer): dist multiplies the distance, fov adds degrees, yaw and pitch orbit the duck, up lifts the camera (in duck sizes)
    cam: { yaw: 0, pitch: -0.12, dist: 4.6, lag: 0, fov: 58, shake: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), fx: { dist: 1, fov: 0, yaw: 0, pitch: 0, up: 0 },
      // aim: for a ride that climbs steeply (the comet surf): k = 1 looks exactly along yaw and pitch, from dist behind the duck and up above its line (in duck sizes); fx still turns it (the eye button)
      aim: { k: 0, yaw: 0, pitch: 0, dist: 7, up: 1.7 } },
    fwd: new THREE.Vector3(0, 0, -1), frozen: 0,
  };
  duck.root.scale.setScalar(DUCK_SCALE);
  duck.model.position.y = 0; // the root sits at the trunk; the player places it
  const qY = new THREE.Quaternion(), qX = new THREE.Quaternion(), qZ = new THREE.Quaternion(), qP = new THREE.Quaternion();
  const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
  const v = new THREE.Vector3(), n = new THREE.Vector3(), want = new THREE.Vector3(), prev = new THREE.Vector3();

  const ground = (x, z) => terrain(x, z);
  function place(x, z, y) { pos.set(x, y === undefined ? ground(x, z) + STAND * P.size : y, z); vel.set(0, 0, 0); P.cam.pos.set(x, pos.y + 2, z + 5); P.cam.lag = 0; }
  function setSize(s, now) { P.sizeT = s; if (now) P.size = s; }
  // the duck is moved by (dx, dz) without anything being seen to move (the periodic Earth's wrap)
  // up a chain whose top is at (tx, tz) on the surface, then a hop onto the deck at (cx, cz), ending aboard and facing yaw
  function board(tx, tz, cx, cz, yaw) {
    const a = pos.clone(), b = new THREE.Vector3(tx, -0.25 * P.size, tz), c = new THREE.Vector3(cx, FLOAT * P.size, cz);
    P.path = { a, b, c, yaw, t: 0, T: 0.75 + min(1.1, a.distanceTo(b) / 9), out: false }; setMode('climb'); P.grounded = false;
  }
  const wv = new THREE.Vector3(), wu = new THREE.Vector3(), wa = new THREE.Vector3(), wb = new THREE.Vector3();
  function turnDir(yaw, pitch, q, out) { const cp = cos(pitch); return out.set(sin(yaw) * cp, sin(pitch), -cos(yaw) * cp).applyQuaternion(q); }
  // LAB loops: with P.loops a flier's pitch is free past the vertical (wrapped to plus or minus pi: beyond a half pi
  // it flies upside down, back the way its yaw says). Elsewhere the same direction is written upright again.
  const wrapPi = (a) => a - 2 * PI * Math.round(a / (2 * PI)); // LAB
  const flipped = (yaw, pitch) => [yaw + PI, (pitch >= 0 ? PI : -PI) - pitch]; // LAB: the same way, written the other way up
  const camUp = (yaw, pitch, out) => out.set(-sin(yaw) * sin(pitch), cos(pitch), cos(yaw) * sin(pitch)); // LAB: the up of a view pitched that much
  const wo = new THREE.Vector3(), cu = new THREE.Vector3(0, 1, 0); // LAB
  function upright() { // LAB: the same direction, written the right way up (out of a loop: swimming, walking, loops off)
    [P.yaw, P.pitch] = flipped(P.yaw, P.pitch); P.pitchRate = -(P.pitchRate || 0);
    const C = P.cam; if (cos(C.pitch) < 0) [C.yaw, C.pitch] = flipped(C.yaw, C.pitch);
  }
  function warp(q, t) {
    const C = P.cam;
    pos.applyQuaternion(q).add(t); prev.applyQuaternion(q).add(t); vel.applyQuaternion(q);
    C.pos.applyQuaternion(q).add(t); C.look.applyQuaternion(q).add(t);
    if (P.path) { P.path.a.applyQuaternion(q).add(t); P.path.b.applyQuaternion(q).add(t); P.path.c.applyQuaternion(q).add(t); }
    const invP = P.loops && cos(P.pitch) < 0, invC = P.loops && cos(C.pitch) < 0; if (P.loops) camUp(C.yaw, C.pitch, wo).applyQuaternion(q); // LAB
    turnDir(P.yaw, P.pitch, q, wv); P.pitch = Math.asin(clamp(wv.y, -1, 1)); if (abs(wv.x) + abs(wv.z) > 1e-6) P.yaw = atan2(wv.x, -wv.z);
    if (invP) [P.yaw, P.pitch] = flipped(P.yaw, P.pitch); // LAB
    turnDir(C.yaw, C.pitch, q, wv); C.pitch = Math.asin(clamp(wv.y, -1, 1)); if (abs(wv.x) + abs(wv.z) > 1e-6) C.yaw = atan2(wv.x, -wv.z);
    if (invC) [C.yaw, C.pitch] = flipped(C.yaw, C.pitch); // LAB
    // the roll: the angle, about the line of sight, from the new up to the old up as it is now
    wu.set(0, 1, 0).applyQuaternion(q);
    wa.copy(wu).addScaledVector(wv, -wu.dot(wv)); wb.set(0, 1, 0).addScaledVector(wv, -wv.y);
    if (P.loops) { wa.copy(wo); camUp(C.yaw, C.pitch, wb); } // LAB: (the old up and the new up of the view itself: upside down too)
    if (wa.lengthSq() > 1e-8 && wb.lengthSq() > 1e-8) { const r = atan2(wv.dot(wu.crossVectors(wb, wa)), wa.dot(wb)); C.roll = (C.roll || 0) - r; }
    duck.root.position.copy(pos); camera.position.applyQuaternion(q).add(t);
  }
  function shift(dx, dz) {
    pos.x += dx; pos.z += dz; prev.x += dx; prev.z += dz; P.cam.pos.x += dx; P.cam.pos.z += dz; P.cam.look.x += dx; P.cam.look.z += dz;
    camera.position.x += dx; camera.position.z += dz; duck.root.position.x += dx; duck.root.position.z += dz;
  }

  // keeps a sphere out of the ground and out of solid things (the wreck, space rocks): pushes it out along the
  // surface normal and removes the speed into it
  function collide(r) {
    let hit = false;
    for (let k = 0; k < 2; k++) {
      const h = ground(pos.x, pos.z);
      if (pos.y >= h + r) break;
      n.set(-TO[1], 1, -TO[2]).normalize();
      const d = (h + r - pos.y) * n.y;
      pos.addScaledVector(n, d + 1e-3);
      const vn = vel.dot(n); if (vn < 0) vel.addScaledVector(n, -vn);
      hit = true;
    }
    // solid spheres: a swept test, so that at rocket speed (hundreds of metres a frame) nothing is tunnelled
    // through: where on this frame's path was the duck closest to the sphere?
    const L = solids();
    if (L) {
      const dx = pos.x - prev.x, dy = pos.y - prev.y, dz = pos.z - prev.z, dd = dx * dx + dy * dy + dz * dz;
      for (let i = 0; i < L.length; i++) {
        const s = L[i], rr = s.r + (s.r < 60 ? r * 0.65 : r);
        const ex = pos.x - s.x, ey = pos.y - s.y, ez = pos.z - s.z, e2 = ex * ex + ey * ey + ez * ez;
        if (e2 < rr * rr) { // ended inside: push out along the radius (this is what lets the duck slide round a rock)
          const d = Math.sqrt(e2); if (d > 1e-4) n.set(ex / d, ey / d, ez / d); else n.set(0, 1, 0);
          pos.addScaledVector(n, rr - d);
        } else { // ended outside: did the path cut through it?
          let t = dd > 1e-9 ? ((s.x - prev.x) * dx + (s.y - prev.y) * dy + (s.z - prev.z) * dz) / dd : 1;
          if (t <= 0 || t >= 1) continue;
          const qx = prev.x + dx * t - s.x, qy = prev.y + dy * t - s.y, qz = prev.z + dz * t - s.z, d2 = qx * qx + qy * qy + qz * qz;
          if (d2 >= rr * rr * 0.9) continue; // a graze is let through
          const d = Math.sqrt(d2); if (d > 1e-4) n.set(qx / d, qy / d, qz / d); else n.set(-dx, -dy, -dz).normalize();
          pos.set(s.x + n.x * rr, s.y + n.y * rr, s.z + n.z * rr);
        }
        // a glancing touch slides along and keeps most of the speed; only a head-on one bounces, softly
        const vn = vel.dot(n);
        if (vn < 0) {
          const sp = vel.length(), c = sp > 1e-3 ? -vn / sp : 1;
          if (c < 0.6) { vel.addScaledVector(n, -vn); const st = vel.length(); if (st > 1e-3) vel.multiplyScalar(sp * (1 - 0.35 * c) / st); }
          else vel.addScaledVector(n, -vn * 1.2);
        }
        // (not a place to stand: only the ground is. A duck that touched a rock in space was set walking in the void)
      }
    }
    return hit;
  }

  function drive(car) {
    P.veh = car; car.ridden = true; pos.copy(car.group.position); if (!car.rail) pos.y = ground(pos.x, pos.z); vel.set(0, 0, 0); v.set(0, 0, -1).applyQuaternion(car.group.quaternion);
    P.yaw = atan2(v.x, -v.z); P.pitch = 0; P.vehRoll = 0; P.drv = 0; P.railK = 0; P.yawRate = 0; P.grounded = true; P.fwd.set(sin(P.yaw), 0, -cos(P.yaw)); setMode('drive');
  }
  // out of it: the duck steps down on its left; returns where the vehicle was left (for space.park)
  function alight() {
    const car = P.veh; if (!car) return null; const w = ((car.size && car.size.width) || 1.6) * 0.5 + 1.3, at = { pos: pos.clone(), yaw: P.yaw, car };
    P.veh = null; car.ridden = false; pos.x -= cos(P.yaw) * w; pos.z -= sin(P.yaw) * w; pos.y = ground(pos.x, pos.z) + STAND * P.size; vel.set(0, 0, 0); P.pitch = 0; P.vehRoll = 0; P.grounded = true; setMode('walk');
    return at;
  }
  // On foot against solid spheres: out of them, and round them. Met at an angle, the part of the step along the thing is
  // kept; met head on, the duck still goes round at half its speed. The side is chosen once and held until it is clear,
  // so that it follows a row of rocks or the wreck's hull from bump to bump instead of settling in the notch between
  // two. Shut in all the same (under 0.7 m in 1 s with the key held), it walks through for a moment: never stuck.
  const hitX = new Float64Array(8), hitZ = new Float64Array(8);
  function touching(L, push = true) { // pushes the duck out of what it is in; how many things it touched, their outward ways in hitX, hitZ
    let c = 0;
    for (let i = 0; i < L.length; i++) {
      const s = L[i], rr = s.r + 0.28 * P.size, dy = pos.y + 0.3 * P.size - s.y; if (abs(dy) >= rr) continue;
      const rh = Math.sqrt(rr * rr - dy * dy), ex = pos.x - s.x, ez = pos.z - s.z, e = hypot(ex, ez);
      if (e < rh && e > 1e-4) { if (push) { pos.x = s.x + ex / e * rh; pos.z = s.z + ez / e * rh; } if (c < 8) { hitX[c] = ex / e; hitZ[c++] = ez / e; } }
    }
    return c;
  }
  function walkRound(L, wx, wz, step, dt, mag) {
    if (P.ghostT > 0) { P.ghostT -= dt; if (P.ghostT <= 0 && touching(L, false)) P.ghostT = 0.05; return; } // (until it is out on the other side)
    const c = touching(L); P.sideT = max(0, (P.sideT || 0) - dt);
    if (!mag) P.shutT = 0; if (!c || !mag || step < 1e-5) return;
    const vh = hypot(vel.x, vel.z), dx = vel.x / vh, dz = vel.z / vh;
    if (!(P.sideT > 0)) { P.side = dz * hitX[0] - dx * hitZ[0] >= 0 ? 1 : -1; P.shutT = 0; }
    P.sideT = 0.4;
    // along the thing whose edge leads into none of the others
    let bx = 0, bz = 0, best = -9;
    for (let i = 0; i < c; i++) {
      const tx = -hitZ[i] * P.side, tz = hitX[i] * P.side; let w = 9; for (let j = 0; j < c; j++) if (j !== i) w = min(w, tx * hitX[j] + tz * hitZ[j]);
      if (w > best) { best = w; bx = tx; bz = tz; }
    }
    const k = step * max(0.5, dx * bx + dz * bz); pos.x = wx + bx * k; pos.z = wz + bz * k; touching(L);
    if (!(P.shutT > 0) || hypot(pos.x - P.shutX, pos.z - P.shutZ) > 0.7) { P.shutT = 0; P.shutX = pos.x; P.shutZ = pos.z; }
    P.shutT += dt; if (P.shutT > 1) { P.shutT = 0; P.ghostT = 1; }
  }
  function setMode(m) { if (P.mode !== m) { const from = P.mode; P.mode = m; events.onMode?.(m, from); } }

  function update(dt, I) {
    if (P.frozen > 0) { P.frozen -= dt; I = { x: 0, y: 0, go: 0, boost: 0, idle: 1 }; }
    if (cos(P.pitch) < 0 && !(P.loops && (P.mode === 'fly' || P.mode === 'jet'))) upright(); // LAB loops
    if (P.size !== P.sizeT) { P.size = damp(P.size, P.sizeT, 1.4, dt); if (abs(P.size - P.sizeT) < 0.01 * P.sizeT) P.size = P.sizeT; }
    const S = P.size, Sw = pow(S, 0.36), Sf = pow(S, 0.4), slow = pow(S, 0.3), big = S > 1.5;
    P.paceK = damp(P.paceK || 1, max(1, (P.pace || 1) / S), 1.5, dt);
    const pF = pow(P.paceK, 0.4), pW = pow(P.paceK, 0.2);
    duck.root.scale.setScalar(DUCK_SCALE * S);
    const inWater = pos.y < 0 && !P.dry, deep = pos.y + 0.55 * S < 0 && !P.dry; // deep: the head is under water too
    const boostStart = I.boost && !P.boostHeld; P.boostHeld = !!I.boost;
    P.boost = damp(P.boost, I.boost && !P.brk ? 1 : 0, I.boost ? 9 : 4, dt);
    const fvA = vel.x * sin(P.yaw) - vel.z * cos(P.yaw);
    P.backMem = max(0, (P.backMem || 0) - dt);
    const goingBack = (P.mode === 'drive' && P.veh && P.veh.rail ? P.drv : fvA) < -0.5 || P.backMem > 0;
    const backTap = I.sg > 0 && goingBack && I.y < 0.2;
    const backIn = I.y < -0.6 || !!I.back || backTap;
    if (backIn && I.go) P.backMem = 0.8;
    // (at a wheel, a stick held even a little back never drives ahead, boost or not: on its way back it is no push ahead)
    const ahead = !!((I.boost && !backIn && !(P.mode === 'drive' && I.y < -0.2)) || I.y > 0.2 || I.cruise); P.ahead = ahead;
    P.rev = I.boost ? min(1, (P.rev || 0) + dt * P.pow.surge / 2.2) : max(0, (P.rev || 0) - dt / 0.6); // (the Time gem: the boost builds up twice as fast)
    const revK = P.rev * P.rev * (3 - 2 * P.rev);
    // The rocket too builds up, over about 5 s, under the edge of space (0 to 4,700 km/h in 4 s near the ground felt
    // like a jump cut); above 12 km the gears take over.
    P.revJ = I.boost && P.mode === 'jet' ? min(1, (P.revJ || 0) + dt * P.pow.surge / 5) : max(0, (P.revJ || 0) - dt / 0.8);
    const revJK = P.revJ * P.revJ * (3 - 2 * P.revJ);
    const C = P.cam;
    {
      const rail = P.mode === 'drive' && P.veh && P.veh.rail, geared = P.mode !== 'climb' && !rail, inSpace = P.mode === 'jet' && pos.y > 12000;
      const upB = P.upHeld = !!I.btn2 && (P.mode === 'fly' || P.mode === 'jet') && (pos.y < 12000 || !!P.upHeld);
      const brk = ((P.mode === 'swim' || P.mode === 'fly' || P.mode === 'jet' || rail) && I.brake && !upB) || ((P.mode === 'boat' || P.mode === 'drive') && !I.boost && I.y < -0.45 && fvA > 0.5);
      P.brk = brk;
      if (I.boost && !brk) {
        const sgFly = I.sg > 0 && (P.mode === 'fly' || P.mode === 'jet') && pos.y < 12000 && !P.sky && !P.drop ? 1 : 0;
        if (!P.lgOn) { P.lgOn = true; if (geared && !inSpace && !I.gear) { const g = I.sg > 0 ? min(3, I.sg + sgFly) : P.lgT < 0.6 && P.lg < 3 ? P.lg + 1 : P.lg, up = g > P.lg; P.lg = g; events.onShift?.(P.lg, up); } }
        P.lgT = 0;
      } else { P.lgOn = false; P.lgT += dt; if (P.lgT > GEAR_FORGET || brk) P.lg = 1; }
      if (inSpace) P.lg = 3; // (coming down from space with the boost held, the full boost holds)
      if (I.gear) P.lg = I.gear;
      P.gk = geared ? (P.mode === 'fly' || P.mode === 'jet' ? FLY_GEARS : P.mode === 'swim' ? SWIM_GEARS : GEARS)[P.lg - 1] : 1;
      P.gfx = damp(P.gfx, min(1, P.gk), 4, dt);
    }
    const gk = P.gk;

    // The player chooses the vehicle (the game sets P.can from it): a mode that is no longer allowed ends here.
    // Out of the boat with wings is a take-off; else into the water. No wings any more is a fall; no flippers is feet.
    if (P.mode === 'jet' && !P.can.jet) setMode(P.can.fly ? 'fly' : 'swim');
    if (P.mode === 'fly' && !P.can.fly) setMode('swim');
    if (P.mode === 'boat' && !P.can.boat) { if (P.can.fly) { setMode('fly'); pos.y = max(pos.y, 1); vel.y = max(vel.y, 11); P.pitch = max(P.pitch, 0.35); C.lag += 1; events.onBoost?.(); } else setMode('swim'); }
    if (P.mode === 'swim' && !P.can.swim) { setMode('walk'); P.grounded = false; }
    if (P.mode === 'climb' && !P.path) setMode('swim');
    if (P.mode === 'drive' && !P.veh) { setMode('walk'); P.grounded = false; }
    // the Energy gem: each new press of the boost gives a short burst (not on foot, where a boost is a run)
    P.dashT -= dt; if (P.pow.dash && I.boost && !P.dashOn && P.dashT <= 0 && P.mode !== 'walk') { P.surge = max(P.surge, 1); P.dashT = 2.2; events.onDash?.(); } P.dashOn = !!I.boost;

    if (P.mode === 'walk') {
      const back = backIn, mag = I.go && (ahead || back) ? 1 : 0; P.hover = false;
      // (a turn eases in, and stops at once when the hands let go: within 0.2 s. On foot it went on turning for half a
      // second, and the camera for a second more: the duck was hard to point, flying was fine)
      const yawT = I.x * 2.2 / pow(S, 0.15);
      P.yawRate = damp(P.yawRate, yawT, abs(yawT) < abs(P.yawRate) ? 24 : 9, dt); P.yaw += P.yawRate * dt;
      P.turn = damp(P.turn, clamp(I.x, -1, 1), 8, dt);
      const sp = (I.boost ? SPEED.walk[0] + (SPEED.walk[1] - SPEED.walk[0]) * gk : SPEED.walk[0]) * mag * Sw * pW * (back ? -0.5 : 1) * (I.boost ? P.pow.run : 1);
      want.set(sin(P.yaw) * sp, 0, -cos(P.yaw) * sp);
      vel.x = damp(vel.x, want.x, 12 / slow, dt); vel.z = damp(vel.z, want.z, 12 / slow, dt);
      ground(pos.x + vel.x * dt, pos.z + vel.z * dt);
      const vh = hypot(vel.x, vel.z), up = vh > 0.01 ? (vel.x * TO[1] + vel.z * TO[2]) / vh : 0, easy = big ? 1 : 1.25, stepK = up > easy ? easy / up : 1;
      const wx = pos.x, wz = pos.z, step = vh * dt * stepK;
      pos.x += vel.x * dt * stepK; pos.z += vel.z * dt * stepK;
      // the little duck walks round solid things (rocks, the wreck); the giant steps over them
      const L = big ? null : solids();
      if (L && L.length) walkRound(L, wx, wz, step, dt, mag);
      const h = ground(pos.x, pos.z) + STAND * S, g = (deep ? 7 : 24) * pow(S, 0.5) * P.grav;
      // Space: a jump (slow and high under water, where the duck half floats; a giant's jump shakes the ground when
      // it lands). A second press in the air pushes off into a swim (with webbed feet) or a flight (with wings).
      const swimOff = deep && P.can.swim && !big && I.go;
      if (I.jump && !swimOff) {
        // (a giant with a flying vehicle takes off at once too: it took many presses)
        if ((P.grounded || P.hopLeft > 0) && !(P.can.fly && (!deep || big))) { vel.y = (deep ? 6.2 : 9.5) * pow(S, 0.66); P.grounded = false; P.hopLeft = 0; events.onJump?.(deep); }
        else if ((!deep || big) && P.can.fly) { P.grounded = false; setMode('fly'); P.pitch = 0.45; vel.set(sin(P.yaw) * 26 * Sf, max(vel.y, 15 * Sf), -cos(P.yaw) * 26 * Sf); events.onBoost?.(); C.lag += 1.2; }
      }
      // little floaty hops when running under water. A jump pressed during one still jumps (hopLeft): running fast
      // under water the duck is in a hop most of the time, and a jump that waited for the ground was mostly lost
      if (P.hopLeft > 0) P.hopLeft -= dt;
      if (P.mode === 'walk' && !swimOff && P.grounded && I.boost && mag > 0.3 && deep && !big) { vel.y = 3.4; P.grounded = false; P.hopLeft = 1.2; events.onHop?.(); }
      if (P.grounded || !backIn) P.dropOk = !backIn;
      const drop = !P.grounded && backIn && P.dropOk && !deep && P.grav < 0.6 ? 45 * pow(S, 0.5) : 0;
      if (P.mode !== 'walk') { /* pushed off this frame: the swim or the flight takes over */ }
      else if (!P.grounded) { vel.y -= (g + drop) * dt; pos.y += vel.y * dt; if (pos.y <= h) { pos.y = h; const hard = min(1, -vel.y / (12 * Sw)); vel.y = 0; P.grounded = true; P.hopLeft = 0; events.onStep?.(0.5 + 0.5 * hard, true); if (big) C.shake = P.pow.stomp ? 2 : 1; } }
      // (the ground falls away sheer, more than 4 m at once: off a cliff, the duck falls; it slid down 55 m in a tenth of a
      // second over Lake Wampo's waterfalls, the camera left on the cliff top and then through the rock)
      else if (pos.y - h > 4 * S) { P.grounded = false; vel.y = min(vel.y, 0); }
      else { pos.y = damp(pos.y, h, 30 / slow, dt); if (pos.y < h - 0.02 * S) pos.y = h - 0.02 * S; }
      P.pitch = damp(P.pitch, 0, 8, dt); P.moving = damp(P.moving, mag * (I.boost ? 1 : 0.6), 10, dt);
      P.climb = 0; P.prone = damp(P.prone, 0, 10 / slow, dt);
      P.top = SPEED.walk[1] * Sw * pW * P.pow.run;
      P.runT = 0;
      if (P.mode !== 'walk') { /* took off with a second press of Space */ }
      else if (swimOff) {
        setMode('swim'); P.grounded = false;
        if (I.boost) { P.pitch = 0.55; vel.y = max(vel.y, 7); vel.x += sin(P.yaw) * 6; vel.z -= cos(P.yaw) * 6; events.onBoost?.(); C.lag += 1; }
        else { P.pitch = max(P.pitch, 0.3); vel.y = max(vel.y, 3.5); vel.x += sin(P.yaw) * 3; vel.z -= cos(P.yaw) * 3; }
      }

    } else if (P.mode === 'climb') {
      const q = P.path, up = 0.62; q.t = min(1, q.t + dt / q.T); prev.copy(pos);
      if (q.t < up) { const k = q.t / up; pos.lerpVectors(q.a, q.b, k * k * (3 - 2 * k)); pos.y += 0.12 * sin(k * 22) * (1 - k); P.pitch = damp(P.pitch, 1.25, 9, dt); }
      else { const h = (q.t - up) / (1 - up); if (!q.out) { q.out = true; events.onSplash?.(0.45, true); } pos.lerpVectors(q.b, q.c, h); pos.y += 1.5 * S * sin(PI * h); P.pitch = damp(P.pitch, 0.5 - h, 9, dt); }
      if (q.out) { let d = q.yaw - P.yaw; d = atan2(sin(d), cos(d)); P.yaw += d * min(1, dt * 7); }
      vel.set(0, 0, 0); P.yawRate = 0; P.pitchRate = 0; P.turn = damp(P.turn, 0, 8, dt); P.climb = 0; P.hover = false;
      P.moving = damp(P.moving, 1, 6, dt); P.prone = damp(P.prone, q.t < up ? 1 : 0, 8, dt); P.top = SPEED.swim[1];
      if (q.t >= 1) { P.path = null; setMode('boat'); pos.copy(q.c); events.onBoard?.(); }
    } else if (P.mode === 'drive' && P.veh) {
      const car = P.veh, top = car.top || 20, g = 24 * (0.35 + 0.5 * P.grav), back = backIn;
      // (backing up: 0.3 of the top; with a boost 0.6 of the speed ahead in that gear (gear 3: twice the plain reverse);
      // the train half its top, without the express's build-up)
      const wantV = !I.go || !(ahead || back) ? 0 : back ? -top * (I.boost ? (car.rail ? 0.5 : max(0.3, 0.6 * (0.5 + 0.5 * gk))) : 0.3) : I.boost ? top * (car.rail ? 1 : 0.5 + 0.5 * gk) : 0.5 * top;
      P.surge = max(0, P.surge - dt / (1.7 * P.pow.surge)); P.hover = false; P.top = top; P.prone = damp(P.prone, 0, 10, dt); P.moving = 0; P.climb = 0;
      prev.copy(pos);
      if (car.rail) {
        const hold = !!I.brake; P.railT = I.boost && !hold && wantV > 0 ? min(24, (P.railT || 0) + dt) : max(0, (P.railT || 0) - dt * (hold ? 12 : 3));
        P.railK = min(1, P.railT / 24);
        const wantR = wantV > 0 ? max(wantV, min(2400, top + 4.2 * P.railT * P.railT) * (I.boost ? 1 : 0)) : wantV;
        const drv0 = P.drv;
        P.drv = damp(P.drv, hold ? 0 : wantR, hold ? 5 : wantR > abs(P.drv) ? 2.5 : wantR ? 0.8 : 1.5, dt);
        const sts = car.rail.stations;
        if (sts && sts.length && car.rail.delta && abs(P.drv) < 45 && (!I.go || hold)) {
          let bd = 1e9, best = null; for (const q of sts) { const d = car.rail.delta(car.s || 0, q.s); if (abs(d) < abs(bd)) { bd = d; best = q; } }
          if (best && abs(bd) < 90) {
            if (abs(bd) < 0.4 && abs(drv0) < 3) { P.drv = 0; car.s = best.s; P.station = best; }      // at the platform
            // coming towards it: never faster than it was going, slowing at about 7 m/s2 to stop at the platform (in
            // its last 5 m a 1.5 m/s creep finishes the stop); a station behind the train is left alone
            else if (bd * drv0 > 0) P.drv = Math.sign(bd) * max(min(abs(drv0), Math.sqrt(2 * 7 * abs(bd)) + 0.5), abs(bd) < 5 ? 1.5 : 0);
          }
        }
        if (P.station && abs(P.drv) > 3) P.station = null;
        car.s = (car.s || 0) + P.drv * dt; car.rail.place(car.s);
        pos.copy(car.group.position); v.set(0, 0, -1).applyQuaternion(car.group.quaternion);
        P.yaw = atan2(v.x, -v.z); P.pitch = Math.asin(clamp(v.y, -1, 1)); P.yawRate = 0; P.vehRoll = 0;
        vel.copy(v).multiplyScalar(P.drv); P.fwd.copy(v); P.grounded = true;
      } else {
        const sz = car.size || {}, wb = sz.wheelbase || 2, tr = sz.track || 1.4;
        let fv = vel.x * P.fwd.x + vel.z * P.fwd.z;
        const stc = clamp(fv / 5, -1, 1), piv = P.grounded ? 0.75 * max(0, 1 - abs(fv) / 5) : 0, steer = abs(stc) >= piv ? stc : fv < -0.3 ? -piv : piv;
        P.yawRate = damp(P.yawRate, I.x * (P.grounded ? 1.9 : 0.6) * steer, 7, dt); P.yaw += P.yawRate * dt;
        P.fwd.set(sin(P.yaw), 0, -cos(P.yaw));
        if (P.grounded) {
          // along its wheels it answers the throttle; sideways it grips, less in a fast hard turn (a slide)
          const lx = vel.x - P.fwd.x * fv, lz = vel.z - P.fwd.z * fv;
          fv = damp(fv, wantV * (1 + 0.3 * min(P.surge, 1.5)), wantV ? 1.5 : 2.2, dt);
          const grip = Math.exp(-(I.boost && abs(I.x) > 0.5 ? 2.2 : 6) * dt);
          vel.x = P.fwd.x * fv + lx * grip; vel.z = P.fwd.z * fv + lz * grip;
        }
        // rocks: it goes round them
        const L = solids(), rad = (sz.width || 1.6) * 0.5 + 0.4;
        pos.x += vel.x * dt; pos.z += vel.z * dt;
        if (L) for (let i = 0; i < L.length; i++) {
          const s = L[i], rr = s.r + rad, dy = pos.y + 0.5 - s.y; if (abs(dy) >= rr) continue;
          const rh = Math.sqrt(rr * rr - dy * dy), ex = pos.x - s.x, ez = pos.z - s.z, e = hypot(ex, ez);
          if (e < rh && e > 1e-4) { pos.x = s.x + ex / e * rh; pos.z = s.z + ez / e * rh; const into = (vel.x * ex + vel.z * ez) / e; if (into < 0) { vel.x -= ex / e * into; vel.z -= ez / e * into; } }
        }
        // the ground under the wheels: it follows it, leaves it over a crest taken fast, and hops
        const hg = ground(pos.x, pos.z);
        if (P.grounded) {
          const sl = hypot(vel.x, vel.z), rise = clamp((hg - pos.y) / max(dt, 1e-3), -sl * 1.2 - 1, sl * 1.2 + 1);
          if (I.jump) { vel.y = max(rise, 0) * 0.6 + 5.5 + 0.12 * abs(fv); P.grounded = false; events.onJump?.(false); }
          else if (vel.y - rise > g * dt * 2.5 + 3) { P.grounded = false; }   // the ground fell away faster than it can fall: airborne
          else { vel.y = rise; pos.y = hg; }
        }
        if (!P.grounded) {
          vel.y -= g * dt; pos.y += vel.y * dt;
          if (pos.y <= hg) { pos.y = hg; if (vel.y < -4) { events.onStep?.(min(1, -vel.y / 12), true); C.shake = max(C.shake, 0.6); } vel.y = 0; P.grounded = true; }
        }
        // it lies on the slope (in the air it keeps its attitude)
        if (P.grounded) {
          const fx = P.fwd.x * wb * 0.5, fz = P.fwd.z * wb * 0.5, rx = cos(P.yaw) * tr * 0.5, rz = sin(P.yaw) * tr * 0.5;
          P.pitch = damp(P.pitch, atan2(ground(pos.x + fx, pos.z + fz) - ground(pos.x - fx, pos.z - fz), wb), 12, dt);
          P.vehRoll = damp(P.vehRoll, atan2(ground(pos.x + rx, pos.z + rz) - ground(pos.x - rx, pos.z - rz), tr), 12, dt);
        }
      }
      P.turn = damp(P.turn, clamp(P.yawRate / 1.5, -1, 1), 8, dt);
      qY.setFromAxisAngle(AY, -P.yaw); qX.setFromAxisAngle(AX, P.pitch); qZ.setFromAxisAngle(AZ, P.vehRoll);
      if (!car.rail) { car.group.position.copy(pos); car.group.quaternion.copy(qY).multiply(qX).multiply(qZ); }
    } else if (P.mode === 'boat') {
      // ---- the boat rides the surface. The same hands: left and right turn, go sails, a boost sails fast; the second
      // action is a hop. It cannot go where the water is too shallow: pushed against a shore, the duck steps out.
      const sp = SPEED.boat, onWater = pos.y <= (FLOAT + P.water + 0.06) * S, v0 = hypot(vel.x, vel.z), sf_ = min(1, v0 / sp[0]);
      P.yawRate = damp(P.yawRate, onWater ? I.x * (0.75 + 0.95 * sf_) : 0, 6, dt); P.yaw += P.yawRate * dt;
      P.pitch = damp(P.pitch, 0, 8, dt); P.fwd.set(sin(P.yaw), 0, -cos(P.yaw));
      P.surge = max(0, P.surge - dt / (1.7 * P.pow.surge));
      const pull = -I.y, back = (pull > 0.45 && pull > abs(I.x) * 0.8) || !!I.back || backTap, fv0 = vel.x * P.fwd.x + vel.z * P.fwd.z;
      P.bow = damp(P.bow, back && onWater ? min(1, max(0, fv0) / 14) : 0, back ? 7 : 4, dt);
      const target = (back ? (fv0 < 2.5 ? -(I.boost ? max(4.5, 0.5 * (sp[0] + (sp[1] - sp[0]) * gk * revK)) : 4.5) : 0) : I.boost ? sp[0] + (sp[1] - sp[0]) * gk * revK : I.go && ahead ? sp[0] : 0) * (1 + 0.38 * min(P.surge, 1.5)), k = back ? 2.6 : I.boost ? 2.3 : I.go && ahead ? 1.8 : 0.8;
      if (onWater) {
        // along its keel the boat answers the sail; sideways it slides, and slides more in a fast, hard turn
        const fv = vel.x * P.fwd.x + vel.z * P.fwd.z, lx = vel.x - P.fwd.x * fv, lz = vel.z - P.fwd.z * fv;
        const f2 = damp(fv, target, k, dt), grip = Math.exp(-(I.boost && abs(I.x) > 0.5 ? 1.15 : 2.6) * dt);
        vel.x = P.fwd.x * f2 + lx * grip; vel.z = P.fwd.z * f2 + lz * grip;
      } else {
        P.spinRate = damp(P.spinRate, I.x * 9, 9, dt); P.spin += P.spinRate * dt;
      }
      if (boostStart && onWater) { const kb = back ? -0.04 : 0.04; vel.x += P.fwd.x * sp[1] * kb; vel.z += P.fwd.z * sp[1] * kb; events.onBoost?.(); C.shake = 0.35; C.lag += 0.4; } // (a nudge, no kick: see P.rev)
      P.top = sp[1];
      // the shore: no sailing where the bottom is less than half a metre down
      // (looked for on the side it goes: backing up, behind the stern)
      const pk = fv0 < -0.5 ? -1.6 : 1.6, hs = ground(pos.x + vel.x * dt + P.fwd.x * pk, pos.z + vel.z * dt + P.fwd.z * pk);
      if (hs > -0.5) {
        const gx = TO[1], gz = TO[2], gl = hypot(gx, gz) || 1, into = (vel.x * gx + vel.z * gz) / gl;
        if (into > 0) { vel.x -= gx / gl * into; vel.z -= gz / gl * into; }
        vel.x *= 1 - min(1, 3 * dt); vel.z *= 1 - min(1, 3 * dt);
        // (the boat stays a boat against a shore: the duck steps out by choosing another vehicle, never by itself)
        P.restT += I.go ? dt : 0; if (P.restT > 1) { P.restT = -8; events.onShore?.(); }
      } else P.restT = 0;
      prev.copy(pos); pos.x += vel.x * dt; pos.z += vel.z * dt;
      // the hop, and one more in the air; a swell or a ramp under the boat may carry it (held) or make the hop higher (P.pop)
      let held = P.ride ? P.ride(dt, onWater) : false; const y0 = FLOAT * S + P.water, off = onWater || (P.pop > 0 && !P.hops);
      if (onWater) { P.hops = 0; P.spinRate = 0; P.spin = damp(P.spin, 0, 10, dt); }
      if (I.jump && (off || P.hops < P.pow.hops)) { vel.y = max(P.pop, (I.boost ? 10.5 : 8.5) * (off ? 1 : 0.9), off ? 0 : vel.y); P.hops = off ? 1 : P.hops + 1; held = false; if (off) P.spin = 0; events.onJump?.(false); }
      if (held) { /* its height is set by what it rides */ }
      else if (!onWater || vel.y !== 0) {
        vel.y -= 24 * dt; pos.y += vel.y * dt;
        if (pos.y <= y0 && vel.y < 0) {
          if (vel.y < -3) events.onSplash?.(min(1, -vel.y / 14), false);
          const turns = Math.floor(abs(P.spin) / (2 * PI) + 0.18); if (turns > 0) { P.surge = max(P.surge, 1 + 0.5 * turns); events.onTrick?.(turns); }
          P.spin -= 2 * PI * Math.round(P.spin / (2 * PI)); pos.y = y0; vel.y = 0; // what is left of the turn eases out on the water
        } else if (pos.y < y0) pos.y = y0; // a hop taken on a rising slope slides up it
      }
      else pos.y = damp(pos.y, y0, 12, dt);
      P.turn = damp(P.turn, clamp(P.yawRate / 1.5, -1, 1), 8, dt); P.climb = 0;
      P.moving = damp(P.moving, 0, 6, dt); P.prone = damp(P.prone, 0, 9, dt); P.hover = false;
    } else {
      // ---- swimming and flying: the stick steers the heading, the duck goes where it points
      const air = !inWater, flying = P.mode === 'fly' || P.mode === 'jet';
      const low = flying && air && !P.drop && !P.sky && !P.loops && pos.y < 12000;
      const upBtn = low && !!P.upHeld, tf = low && !!(I.stick && I.stick.on);
      const yRaw = I.flip ? -I.y : I.y;   // (the stick ahead is ahead, whatever the reversed setting says)
      const tAhead = tf ? max(0, yRaw) : 0, tBack = tf ? max(0, -yRaw) : 0;
      const vIn = (upBtn ? 1 : 0) - (tBack > 0.25 ? min(1, tBack) : 0);   // the phone's climb (+) and descent (-)
      const brake = !!I.brake && !P.upHeld, go = I.go && !brake, boost = I.boost && !brake;
      const hold = brake && flying && air && !low && !P.drop && !P.sky && !P.loops;
      if (hold) { if (!(P.stopT > 0)) { P.stopT = 1e-6; P.stopV = hypot(vel.x, vel.y, vel.z); } else P.stopT += dt; P.goT = 0; }
      else if (P.stopT > 0) { P.stopT = 0; P.goT = 1e-6; } else if (P.goT > 0) P.goT = P.goT > 1.6 ? 0 : P.goT + dt;
      // (swimming, left or right alone turns the duck on the spot, as on foot, in the boat and hovering: it swam ahead in a
      // circle. Up or down still swim, the nose that way; the boost swims ahead)
      const turnOnly = P.mode === 'swim' && !boost && abs(I.y) < 0.15;
      const hoverAir = low && !boost && (brake || I.idle || (!!I.touch && P.lgT > GEAR_FORGET));   // (I.idle: nobody at the controls, behind the title, the opening view or a frozen moment: it hovers, it never flies off alone)
      const cruiseT = hoverAir && tf && tAhead > 0.15 && !brake;   // (the stick pushed ahead at the lowest gear: a calm flight ahead)
      const vAxis = tf ? vIn : (abs(I.y) > 0.15 ? I.y : 0) + (upBtn ? 1 : 0);   // up (+) and down (-), as the player says it
      const sNow = hypot(vel.x, vel.y, vel.z), slowing = hoverAir && !cruiseT && sNow > 6 * Sf * pF && vAxis === 0 && vel.dot(P.fwd) > 0.7 * sNow;   // (slowing down from flight ahead to the hover: it still steers; up or down, it goes straight up or down)
      if (brake || (hoverAir && !cruiseT)) P.hover = true; else if (I.go || I.boost || low) P.hover = false;
      const gain = (P.mode === 'jet' ? jetGain(pos.y) : 1) * Sf * (P.mode !== 'swim' ? pF : P.lakeSwim ? 1 : pW);   // (pF, pW: a giant's pace, above; Lake Wampo's water has its own speeds already)
      const sp = P.mode === 'swim' && P.lakeSwim ? P.lakeSwim : SPEED[P.mode];   // (Lake Wampo's water has its own swimming speeds: main.js)
      const agile = (P.mode === 'swim' ? 1 : P.mode === 'fly' ? 0.85 : 0.7) / pow(S, 0.15);
      const drop = !!P.drop && flying && air;
      const free = (air && !flying) || drop;
      const quick = 1 + 0.4 * min(1, hypot(vel.x, vel.y, vel.z) / (60 * Sf * pF));
      P.yawRate = damp(P.yawRate, I.x * 2.0 * agile * quick * (free ? 0.4 : 1), 9, dt);
      const aheadT = tf && (boost || cruiseT || (!hoverAir && sNow > 6 * Sf * pF));   // (a stick flight going ahead: up and down raise and lower its nose)
      P.pitchRate = damp(P.pitchRate, (tf ? (aheadT ? vAxis : 0) : hoverAir ? 0 : I.y) * 1.6 * agile * (free ? 0.2 : 1), 9, dt);
      if (P.loops && flying) { P.yaw += P.yawRate * dt * (cos(P.pitch) < 0 ? -1 : 1); P.pitch = wrapPi(P.pitch + P.pitchRate * dt); } // LAB loops: over the top; upside down, left and right keep their sense on screen
      else { P.yaw += P.yawRate * dt; P.pitch = clamp(P.pitch + P.pitchRate * dt, -1.55, 1.55); } // nearly straight up and straight down (it stopped at 80 degrees) (LAB: braces)
      if (hoverAir && !cruiseT) P.pitch = damp(P.pitch, 0, 2.5, dt);   // (a hover holds its nose level)
      else if (aheadT && vAxis === 0) P.pitch = damp(P.pitch, 0, 1.5, dt);
      const cp = cos(P.pitch); P.fwd.set(sin(P.yaw) * cp, sin(P.pitch), -cos(P.yaw) * cp);
      P.surge = max(0, P.surge - dt / (1.7 * P.pow.surge));
      const high = P.mode === 'jet' && pos.y > 12000;
      // (the phone's stick says its gear itself, one more for each tap on it: I.sg, input.js; Shift is counted here)
      if (hold && high) { P.gearOn = true; P.gearT = 0; }   // (held in space: the gear stays as it was, and letting go does not count as a new press)
      else if (boost) { if (!P.gearOn) { P.gearOn = true; const g = I.sg > 0 ? min(P.gearMax, I.sg) : P.gearT < 0.6 && P.gear < P.gearMax ? P.gear + 1 : P.gear; if (high && g !== P.gear) { const upG = g > P.gear; P.gear = g; if (upG) { events.onGear?.(P.gear); C.shake = 1; C.lag += 2.5; } } } P.gearT = 0; }
      else { P.gearOn = false; P.gearT += dt; if (P.gearT > GEAR_FORGET || brake) P.gear = 1; }
      if (!high) P.gear = 1;
      // crossing into space with the boost held keeps the gear chosen below (tapped on the ground, it was lost: the
      // rocket stayed in gear 1 at a twentieth of its speed until the boost was let go and tapped again)
      else if (!P.wasHigh && boost) { const g = min(P.gearMax, max(P.gear, I.sg > 0 ? I.sg : P.lg || 1)); if (g > P.gear) { P.gear = g; events.onGear?.(P.gear); } }
      P.wasHigh = high;
      const gearK = P.gear > 1 ? max(1, min(pow(3, P.gear - 1), P.vmax / (sp[1] * gain))) : 1;
      const pw = P.mode === 'swim' ? P.pow.swim : 1; // (the Pressure gem)
      const jk = P.mode === 'jet' && !high ? 0.3 + 0.7 * revJK : 1;
      // (below space a gear's boost: its part of the way from the cruise to the full boost; the jetpack's build-up reaches
      // the lower gears' tops sooner)
      const gTop = high ? sp[1] * gearK : flying && P.lg === 1 ? CALM : sp[0] + (sp[1] - sp[0]) * gk;   // (flying, gear 1 is the calm pace: CALM)
      const target = (P.goT > 0 && high ? sstep(0, 1.6, P.goT) : 1) * (boost ? (P.mode === 'swim' ? sp[0] + (sp[1] - sp[0]) * gk * revK : high ? sp[1] * gearK * jk : min(gTop, (sp[0] + (sp[1] - sp[0]) * FLY_GEARS[2]) * jk)) : hoverAir ? (cruiseT ? CRUISE * min(1, tAhead) : 0) : low ? CRUISE : go && !tf && !turnOnly ? sp[0] : flying && !P.hover ? sp[0] * 0.5 : 0) * gain * pw * (1 + 0.38 * min(P.surge, 1.5));
      P.top = sp[1] * gain * gearK * pw;
      const capV = max(P.vmax, 120 * Sf * pF * (high ? 1 : WORLD_JET[P.lg - 1])), capped = P.mode === 'jet' && (P.dry || high || P.pace > 1) && target > capV;   // (Lake Wampo's lake too: over it the game is not dry)
      if (free) {
        // (the falling boat: the higher it is, the harder it is pulled, so that a fall from the edge of space lasts
        // about 9 s and one from 100 m about 3 s; its bow dips but it does not dive nose first)
        vel.y -= 22 * (drop ? 1 + max(0, pos.y) / 800 : 1) * dt; vel.x *= 1 - 0.2 * dt; vel.z *= 1 - 0.2 * dt;
        P.pitch = damp(P.pitch, drop ? clamp(atan2(vel.y, hypot(vel.x, vel.z)), -0.45, 0.3) : atan2(vel.y, hypot(vel.x, vel.z)), 6, dt);
      } else {
        want.copy(P.fwd).multiplyScalar(capped ? capV : target);
        if (hoverAir && !cruiseT) {   // (hovering: up and down climb and descend, 24 m/s at most; coming down, gently over the last metres to the ground)
          want.y += clamp(vAxis, -1, 1) * SPEED.fly[0] * 0.5 * Sf * pF;
          if (want.y < 0) want.y = max(want.y, -max(3 * S, (pos.y - max(ground(pos.x, pos.z), P.dry ? -1e9 : 0)) * 2));
        }
        const k = brake ? 4.5 : capped ? 4 : boost ? 3.2 : slowing ? 1.6 : go && (!hoverAir || cruiseT) ? 2.6 : P.hover ? 3 : flying ? 0.9 : 1.5;
        // the way it goes follows the way it points within about a seventh of a second; only the speed keeps its slow
        // build-up (the whole velocity used to lag a third of a second, so a fast turn slid wide into rocks and trees)
        const s0 = hypot(vel.x, vel.y, vel.z);
        if (hold) { const T = 0.45 + 0.75 * sstep(60 * Sf, 3000 * Sf, P.stopV), sT = P.stopV * (1 - sstep(0, T, P.stopT)); if (s0 > sT) vel.multiplyScalar(sT / s0); }
        else if (s0 > 2 && !brake && (!P.hover || slowing)) {
          const sN = damp(s0, want.length(), k, dt), a = 1 - Math.exp(-dt * 7);
          vel.divideScalar(s0); vel.x += (P.fwd.x - vel.x) * a; vel.y += (P.fwd.y - vel.y) * a; vel.z += (P.fwd.z - vel.z) * a;
          vel.normalize().multiplyScalar(sN);
        } else { vel.x = damp(vel.x, want.x, k, dt); vel.y = damp(vel.y, want.y, k, dt); vel.z = damp(vel.z, want.z, k, dt); }
        // the kick: a boost answers at once, and the camera is left behind for a moment
        // (in gears 1 and 2, never past the gear's own top: a lower gear is not thrown past its speed; gear 3 kicks as before)
        if (boostStart && !brake && !(P.goT > 0 && high)) { const soft = P.mode === 'swim', kick = sp[1] * gain * (soft ? 0.04 : P.mode === 'jet' && !high ? 0.08 : 0.3); vel.addScaledVector(P.fwd, high || gk >= 1 ? kick : min(kick, max(0, target - hypot(vel.x, vel.y, vel.z)))); events.onBoost?.(); C.shake = soft ? 0.35 : 1; C.lag += soft ? 0.4 : 1.5; }
      }
      const y0 = pos.y; prev.copy(pos);
      pos.addScaledVector(vel, dt);
      const hit = collide(R * S);
      // the surface
      if (y0 < 0 && pos.y >= 0) {
        if (P.can.fly && (vel.y > 4 || boost)) { setMode('fly'); events.onSplash?.(min(1, hypot(vel.x, vel.y, vel.z) / 40), true); }
        else if (vel.y > 7) { events.onSplash?.(min(1, vel.y / 30), true); vel.y = min(vel.y, 15); const hs = hypot(vel.x, vel.z); if (hs > 22) { vel.x *= 22 / hs; vel.z *= 22 / hs; } } // a leap: a dolphin jump, not a rocket
        else { pos.y = -0.7; vel.y = min(vel.y, 0); P.pitch = min(P.pitch, 0.1); }
      } else if (y0 >= 0 && pos.y < 0) {
        const sIn = hypot(vel.x, vel.y, vel.z);
        if (drop && !big) {
          // the falling boat lands on the sea: it stays on top, slowed (the game makes it a boat again this very frame)
          events.onSplash?.(1, false); pos.y = 0.4; vel.y = 0; const hs = hypot(vel.x, vel.z), cap = SPEED.boat[1]; if (hs > cap) { vel.x *= cap / hs; vel.z *= cap / hs; }
        } else if (big && flying) {
          if (vel.y < -6 * Sf) events.onSplash?.(1, false);
          pos.y = 0.02; vel.y = min(-vel.y * 0.3, 0.2 * sIn); P.pitch = max(P.pitch, 0.06);
        } else { events.onSplash?.(min(1, sIn / 40), false); if (flying) setMode('swim'); vel.multiplyScalar(0.8); }
      }
      if (P.mode === 'swim' && big) { setMode('walk'); P.grounded = false; vel.multiplyScalar(0.3); } // a giant stands in the sea
      const up = I.y > 0.25 && go; // told to climb
      // the boat is the chosen vehicle: a swimmer that comes up to the surface climbs in
      if (P.mode === 'swim' && P.can.boat && !big && pos.y > -1.0 && pos.y < 0.5 && ground(pos.x, pos.z) < -1.2) { setMode('boat'); pos.y = max(pos.y, 0); vel.y = clamp(vel.y, 3.5, 11); P.pitch = 0; events.onBoard?.(); } // a fast swimmer breaches: the boat lands with a splash
      if (P.mode === 'swim' && P.can.fly && pos.y > -1.5 && ((boost && P.pitch > -0.1) || (up && pos.y > -0.9))) { setMode('fly'); pos.y = max(pos.y, 0.3); vel.y = max(vel.y, 12); P.pitch = max(P.pitch, 0.35); events.onSplash?.(0.8, true); C.lag += 1; }
      else if (P.mode === 'swim' && pos.y > -0.7 && pos.y < 0.4 && vel.y < 7 && !P.airborne) { pos.y = -0.7; vel.y = min(vel.y, 0); P.pitch = min(P.pitch, 0.12); }
      // jet: once the jetpack is on, a boost in the air is a rocket; it stays a rocket until the duck has slowed
      if (P.mode === 'fly' && P.can.jet && boost) setMode('jet');
      else if (P.mode === 'jet' && !boost && !hold && (hypot(vel.x, vel.y, vel.z) < SPEED.fly[1] * Sf * pF * 1.2 || pos.y < 300)) setMode('fly');
      const landing = brake || (hoverAir && !cruiseT && vAxis < -0.15);
      if (!landing) P.landT = 0;
      if (flying && landing && pos.y < 12000) {
        const hg = ground(pos.x, pos.z);
        const stand = hg > -(big ? 0.8 : 0.3) * S || P.dry;
        if (stand && pos.y - hg < (R + 1.6) * S && hypot(vel.x, vel.y, vel.z) < 9 * Sw) { setMode('walk'); P.grounded = false; P.restT = 0; P.landT = 0; events.onStep?.(1, true); }
        else { P.landT = 0; if (brake && !stand && pos.y < (R + 1.6) * S && hypot(vel.x, vel.y, vel.z) < 9 * Sw) { P.deepT = (P.deepT || 0) + dt; if (P.deepT > 0.8) { P.deepT = -8; events.onDeep?.(); } } }
      }
      // (a flier that skims the land for a second is told once how to land)
      if (flying && hit && pos.y > 0.5 && !brake) { P.skimT += dt; if (P.skimT > 1) { P.skimT = -20; events.onSkim?.(); } } else if (P.skimT > 0) P.skimT = max(0, P.skimT - dt * 2);
      // touching down: slow on the ground with no thumb down means standing up
      if (P.mode !== 'walk' && hit && pos.y < 12000) {
        const s = hypot(vel.x, vel.y, vel.z);
        if (!go && s < 4 * Sw) { P.restT += dt; if (P.restT > 0.35) { setMode('walk'); P.grounded = true; P.restT = 0; } }
        else if (!flying && pos.y > 0.3 * S) { setMode('walk'); P.grounded = true; vel.multiplyScalar(0.3); events.onStep?.(1, true); }
        else P.restT = 0;
      } else P.restT = 0;
      P.turn = damp(P.turn, clamp(P.yawRate / 2, -1, 1), 10, dt);
      P.climb = damp(P.climb, clamp(P.pitchRate / 1.6, -1, 1), 10, dt);
      P.moving = damp(P.moving, go ? 1 : 0, 6, dt);
      // a duck stopped in the air hangs half upright, wings beating
      // (aboard the boat that sails in the sky, it stands on the deck)
      P.prone = damp(P.prone, P.sky ? 0 : flying && P.hover ? 1 - 0.5 * sstep(40 * Sf, 6 * Sf, hypot(vel.x, vel.y, vel.z)) : 1, flying && P.hover ? 4 : 7, dt);
    }
    P.speed = hypot(vel.x, vel.y, vel.z);
    P.airborne = pos.y > 0 && P.mode !== 'walk' && P.mode !== 'boat' && P.mode !== 'climb' && P.mode !== 'drive';
    P.under = (P.mode === 'walk' ? pos.y + 0.55 * S : pos.y) < 0 && !P.dry && !big; // (behind a giant the camera stays above the water: under it, it showed only blue, and never the way home)

    // ---- the duck's body: heading, pitch, bank into the turn, prone when swimming or flying
    const bank = P.mode === 'drive' ? P.vehRoll : P.mode === 'walk' ? -P.turn * 0.12 : P.mode === 'boat' ? -clamp(P.yawRate * 0.16, -0.2, 0.2) : -clamp(P.yawRate * 0.42, -0.9, 0.9);
    P.roll = damp(P.roll, bank, 7, dt);
    if (P.mode !== 'boat') P.spin = 0;
    if (P.mode === 'drive') P.roll = P.vehRoll;
    qY.setFromAxisAngle(AY, PI - P.yaw - P.spin); qX.setFromAxisAngle(AX, -P.pitch); qZ.setFromAxisAngle(AZ, -P.roll); qP.setFromAxisAngle(AX, P.prone * 1.12);
    duck.root.quaternion.copy(qY).multiply(qX).multiply(qZ).multiply(qP);
    duck.root.position.copy(pos);
    // at the wheel: it stands on the vehicle's seat (seatLocal: where its feet go, in the vehicle's own frame)
    if (P.mode === 'drive' && P.veh) { const sl = P.veh.seatLocal; v.set(sl ? sl.x : 0, (sl ? sl.y : 0.8) + STAND * S, sl ? sl.z : 0).applyQuaternion(P.veh.group.quaternion); duck.root.position.add(v); }

    // ---- the camera
    const portrait = camera.aspect < 1, walk = P.mode === 'walk';
    const still = 1 - (P.calm || 0);
    const drv = P.mode === 'drive', ek = (!drv ? 1 : P.veh && P.veh.rail ? min(1, max(0, Math.log(max(P.speed, 60) / 60) / Math.log(40))) : sstep(8, 45, P.speed)) * still;
    const sf = drv ? ek : sstep(0, 1, P.speed / (P.top || 1)) * still;
    if (walk) {
      // stays behind the duck as it turns: it turns with the duck, a few degrees behind, and stops with it (it used to
      // trail 30 degrees behind a full turn and catch up for a second after the duck had stopped)
      { let d = P.yaw - C.yaw; d = atan2(sin(d), cos(d)); C.yaw += P.yawRate * dt * 0.8 + d * min(1, dt * 5); }
      C.pitch = damp(C.pitch, big ? -0.3 : -0.2, 3, dt);
    } else {
      let d = P.yaw - C.yaw; d = atan2(sin(d), cos(d)); C.yaw += d * min(1, dt * (4.5 + 3 * sf));
      const ct = P.mode === 'drive' ? -0.24 : P.mode === 'boat' ? (P.sky ? -0.13 : BOAT_CAM.pitch) : (P.path && P.path.out) ? -0.2 : P.mode === 'climb' ? 0.22 : P.pitch * 0.85 - 0.1
        + (P.loops ? Math.sign(P.pitch) * 0.15 * PI * max(0, abs(P.pitch) - 1.55) / (PI - 1.55) : 0); // LAB loops: past the vertical, it catches the duck's pitch up (pi - 0.1 upside down)
      if (P.loops) C.pitch = wrapPi(C.pitch + damp(0, wrapPi(ct - C.pitch), 4 + 2 * sf, dt)); else // LAB loops: the short way round
      C.pitch = damp(C.pitch, ct, 4 + 2 * sf, dt);
    }
    const boat = P.mode === 'boat' || P.mode === 'climb' || P.sky, drive = P.mode === 'drive' && P.veh, long = drive ? 3.2 + 0.9 * ((P.veh.size && P.veh.size.behind) || 2) : 0;
    const baseDist = (walk ? 4.6 : drive ? 4.4 + long : P.sky ? 9 : P.mode === 'boat' ? BOAT_CAM.dist : boat ? 5.6 : P.mode === 'swim' ? 3.9 : P.mode === 'fly' ? 4.5 : 5.0) * (portrait ? 1.12 : 1) * S;
    // as the view opens with speed the camera moves in, so the duck keeps its size while the world stretches past
    C.dist = damp(C.dist, baseDist * (walk ? 1 : 1 - 0.3 * sf), 3, dt);
    C.lag = damp(min(C.lag, 2.4), 0, 2.4, dt) * still;
    const baseFov = portrait ? 68 : 56;
    // (the boost's own widening and shake grow with the gear: gear 3 gives all of it, as before the gears)
    C.fov = damp(C.fov, baseFov + 13 * sf * sf + 7 * P.boost * P.gfx * ek + 6 * min(P.surge, 1) * still, 3.5, dt);
    C.shake = damp(C.shake, P.boost * 0.35 * P.gfx * ek, 5, dt);
    const X = C.fx, cyw = C.yaw + X.yaw, cpt = P.loops ? wrapPi(C.pitch + X.pitch) : clamp(C.pitch + X.pitch, -1.5, 1.5), ccp = cos(cpt); // (LAB loops: no clamp)
    v.set(sin(cyw) * ccp, sin(cpt), -cos(cyw) * ccp); // where the camera looks
    // LAB loops: past the vertical the view's up turns with it (the world's up below 86 degrees, as before)
    if (P.loops) { camUp(cyw, cpt, wo); cu.set(0, 1, 0).lerp(wo, sstep(1.5, 1.7, abs(cpt))).normalize(); } else cu.set(0, 1, 0);
    C.look.copy(pos); C.look.addScaledVector(cu, (walk ? 0.55 : drive ? 1.3 : 0.25) * S); // (LAB: cu was +y)
    C.look.addScaledVector(v, (1.2 + 2.5 * sf) * S);
    want.copy(pos).addScaledVector(v, -(C.dist * X.dist + C.lag * S)); want.addScaledVector(cu, ((walk ? 1.5 : drive ? 2.4 + 0.12 * long : P.mode === 'boat' && !P.sky ? BOAT_CAM.up : boat ? 1.7 : 0.9) + 0.4 * sf + X.up) * S); // (LAB: cu was +y)
    const A = C.aim; if (A.k > 0) {
      let d = A.yaw + X.yaw - cyw; d = atan2(sin(d), cos(d)); const ay = cyw + d * A.k, ap = cpt + (A.pitch + X.pitch - cpt) * A.k, cp = cos(ap);
      v.set(sin(ay) * cp, sin(ap), -cos(ay) * cp); camUp(ay, ap, wo);
      n.copy(pos).addScaledVector(wo, A.up * S); C.look.lerp(wa.copy(n).addScaledVector(v, 4 * S), A.k);
      want.lerp(n.addScaledVector(v, -(A.dist * X.dist + C.lag) * S), A.k); cu.lerp(wo, A.k).normalize();
    }
    C.pos.copy(want);
    // keep the camera out of the ground and off the waterline
    // (a cliff right behind the duck, lifting the camera more than 6 m: it comes forward to just past the cliff's edge
    // instead, at its own height. Going over Lake Wampo's waterfalls it stayed on the cliff top, looking down the rock
    // at a duck far below)
    { const m = 0.5 * pow(S, 0.5); if (ground(C.pos.x, C.pos.z) + m - C.pos.y > 6 * S && ground(pos.x, pos.z) + m <= C.pos.y) {
      let a = 0, b = 1; for (let i = 0; i < 7; i++) { const t = (a + b) / 2; if (ground(C.pos.x + (pos.x - C.pos.x) * t, C.pos.z + (pos.z - C.pos.z) * t) + m > C.pos.y) a = t; else b = t; }
      const t = min(1, b + 3 * S / max(hypot(pos.x - C.pos.x, pos.z - C.pos.z), 1e-3)); C.pos.x += (pos.x - C.pos.x) * t; C.pos.z += (pos.z - C.pos.z) * t; } }
    const gh = ground(C.pos.x, C.pos.z) + 0.5 * pow(S, 0.5); if (C.pos.y < gh) C.pos.y = gh;
    if (P.under) { if (C.pos.y > -1.1) C.pos.y = -1.1; } else if (C.pos.y < 0.5 && !P.dry) C.pos.y = 0.5;
    camera.position.copy(C.pos);
    if (C.shake > 0.01 && still > 0.01) { const t = performance.now() * 0.001, a = 0.02 * C.shake * S * still; camera.position.x += sin(t * 71) * a; camera.position.y += sin(t * 83 + 1) * a; }
    camera.up.copy(cu); camera.lookAt(C.look); // (LAB loops: camera.up)
    // the camera leans into a turn with the duck (a little: the horizon tilts, the turn is felt)
    C.roll = damp(C.roll || 0, walk ? 0 : clamp(-P.yawRate * 0.11, -0.24, 0.24), 4, dt);
    if (abs(C.roll) > 1e-3) camera.rotateZ(C.roll);
    if (abs(camera.fov - (C.fov + X.fov)) > 0.01) { camera.fov = C.fov + X.fov; camera.updateProjectionMatrix(); }
    return P;
  }
  return { P, update, place, setMode, setSize, shift, warp, board, drive, alight, STAND };
}

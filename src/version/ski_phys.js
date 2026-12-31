// ============================================================================
// Ski Run: how the skis move. Plain numbers, no three.js (the tests run it in Node).
//
// The skill in it:
// - Carving: the skis point where the stick says, and the speed follows them as long as the turn is no tighter than
//   the edges can hold (GRIP m/s2: a wide turn at speed, a tight one when slow). Steer harder and the skis skid: the
//   speed sideways is scrubbed off, and the speed with it. So gentle, early turns are fast; late, hard ones are slow.
// - The tuck (Shift, or the stick pushed right up at speed): much less air in the way, so faster on the straights,
//   but the skis turn slower and hold less.
// - The snowplough (back): slows down hard.
// - Poling: pushed ahead while slow (the start), the duck pushes itself on.
// - Jumping (Space): a hop anywhere; on a kicker's last metres before the lip it is a pop, a much longer jump.
//   Land with the skis along the way you fly, or wobble and lose speed; land badly and it is a fall.
// - A tree or a rock at speed is a fall: a tumble, then up again where it happened, stopped.
// ============================================================================
export const SKI = {
  G: 13,              // gravity along the slope (a little more than the Earth's, so the run feels lively)
  MU: 0.045,          // snow's friction
  AIR: 0.0052, AIR_TUCK: 0.0021, AIR_PLOUGH: 0.012,
  GRIP: 15, GRIP_TUCK: 9.5,
  TURN: 1.85, TURN_FAST: 1.25, TURN_TUCK: 0.55,
  SKID: 1.25,         // how much a skid brakes (per m/s sideways)
  PLOUGH: 5.5,
  POLE: 3.2, POLE_TOP: 7,
  HOP: 4.0, POP: 3.5, POP_WINDOW: 0.38,
  CRASH_T: 1.05, UP_T: 0.45,
  HARD: 12, BREAK: 17,
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (x, y, k, dt) => x + (y - x) * (1 - Math.exp(-k * dt));

export function newSkier(x, y, z, yaw) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, yaw, yawRate: 0, grounded: true, airT: 0, crash: 0, up: 0, tuck: 0, plough: 0, slip: 0, skid: 0, pop: 0, popArmed: 0, lean: 0, ev: [] };
}
const g3 = [0, 0, 0];
// ground(x, z, o): o = [height, d/dx, d/dz]; kick(x, z): { toLip } when on a kicker's ramp; hit(x, z, yAbove): an
// obstacle the skier runs into ({ x, z, r }) or null; stand: the trunk's height over the soles
export function stepSkier(K, I, dt, { ground, kick, hit, stand }) {
  const ev = K.ev;
  const fx = Math.sin(K.yaw), fz = -Math.cos(K.yaw), rx = Math.cos(K.yaw), rz = Math.sin(K.yaw);
  let vx = K.vx, vz = K.vz;
  const sp = Math.hypot(vx, vz);
  // ---- a fall: tumbling, sliding to a stop; then up, stopped, facing down the slope
  if (K.crash > 0) {
    K.crash -= dt; const k = Math.exp(-3.5 * dt); vx *= k; vz *= k;
    K.x += vx * dt; K.z += vz * dt; ground(K.x, K.z, g3); K.y = g3[0] + stand * 0.45; K.vx = vx; K.vz = vz; K.vy = 0; K.grounded = true;
    if (K.crash <= 0) { K.up = SKI.UP_T; K.vx = K.vz = 0; ev.push('up'); }
    return;
  }
  if (K.up > 0) { K.up -= dt; ground(K.x, K.z, g3); K.y = g3[0] + stand; K.vx = K.vz = K.vy = 0; return; }
  const steer = clamp(I.x || 0, -1, 1);
  const plough = (I.y < -0.45 || I.back) && K.grounded ? 1 : 0;
  const tuckIn = !plough && (I.boost || (I.y > 0.55 && sp > SKI.POLE_TOP));
  K.tuck = damp(K.tuck, tuckIn ? 1 : 0, tuckIn ? 7 : 9, dt);
  K.plough = damp(K.plough, plough, 10, dt);
  // ---- steering: the skis turn; slower at speed and in a tuck
  const rate = (SKI.TURN + (SKI.TURN_FAST - SKI.TURN) * clamp(sp / 28, 0, 1)) * (1 - (1 - SKI.TURN_TUCK) * K.tuck) * (K.grounded ? 1 : 0.22);
  K.yawRate = damp(K.yawRate, steer * rate, 10, dt);
  K.yaw += K.yawRate * dt;
  const dx = Math.sin(K.yaw), dz = -Math.cos(K.yaw), nx = Math.cos(K.yaw), nz = Math.sin(K.yaw);
  ground(K.x, K.z, g3);
  if (K.grounded) {
    const gx = g3[1], gz = g3[2], q = 1 / (1 + gx * gx + gz * gz);
    // gravity down the slope; the edges hold its part across the skis
    const ax = -SKI.G * gx * q, az = -SKI.G * gz * q, along = ax * dx + az * dz;
    vx += dx * along * dt; vz += dz * along * dt;
    // the speed follows the skis as far as the edges can turn it (a carve); the rest is a skid that scrubs speed
    let vl = vx * dx + vz * dz, vt = vx * nx + vz * nz;
    const s2 = Math.hypot(vl, vt);
    if (s2 > 0.3 && vl > -0.5) {
      const slip = Math.atan2(vt, Math.max(vl, 0.01)), grip = (SKI.GRIP + (SKI.GRIP_TUCK - SKI.GRIP) * K.tuck) / Math.max(s2, 3);
      const turn = clamp(slip, -grip * dt, grip * dt), a = slip - turn;   // the part turned clean, the part left skidding
      vl = s2 * Math.cos(a); vt = s2 * Math.sin(a);
      const scrub = Math.min(Math.abs(vt), Math.abs(vt) * 6 * dt);
      const lost = SKI.SKID * Math.abs(vt) * dt;
      vt -= Math.sign(vt) * scrub; vl = Math.max(0, vl - lost);
      K.slip = a; K.skid = damp(K.skid, Math.abs(vt), 12, dt);
    } else { K.slip = 0; K.skid = damp(K.skid, 0, 8, dt); vt *= Math.exp(-6 * dt); }
    // friction, air, the plough, poling
    const sp2 = Math.hypot(vl, vt);
    const air = (SKI.AIR + (SKI.AIR_TUCK - SKI.AIR) * K.tuck + (SKI.AIR_PLOUGH - SKI.AIR) * K.plough) * sp2 * sp2;
    const dec = (SKI.MU * SKI.G + air + SKI.PLOUGH * K.plough) * dt;
    if (sp2 > 1e-4) { const k = Math.max(0, sp2 - dec) / sp2; vl *= k; vt *= k; }
    if (I.y > 0.2 && !plough && sp2 < SKI.POLE_TOP) vl += SKI.POLE * dt * (1 - sp2 / SKI.POLE_TOP);
    vx = dx * vl + nx * vt; vz = dz * vl + nz * vt;
    K.lean = damp(K.lean, clamp(-K.yawRate * sp2 / 16, -0.65, 0.65), 8, dt);
  } else {
    // in the air: a little air in the way, the skis turn slowly
    const s2 = Math.hypot(vx, vz), k = Math.max(0, 1 - SKI.AIR * 0.6 * s2 * dt); vx *= k; vz *= k;
    K.lean = damp(K.lean, 0, 3, dt);
  }
  // ---- jumping: a hop, or a pop in a kicker's last metres
  const kk = K.grounded ? kick(K.x, K.z) : null;
  if (I.jump && K.grounded) {
    const v = Math.hypot(vx, vz);
    if (kk && kk.toLip < Math.max(1.6, SKI.POP_WINDOW * v)) { K.popArmed = 1; ev.push('pop'); }
    else { K.vy = SKI.HOP; K.grounded = false; K.airT = 0; ev.push('hop'); }
  }
  // ---- move, then the ground: leave it where it falls away faster than gravity pulls (a lip, a bump's crest)
  const ox = K.x, oz = K.z, oy = K.y;
  K.x += vx * dt; K.z += vz * dt;
  ground(K.x, K.z, g3); const gy = g3[0] + stand;
  if (K.grounded) {
    const ny = oy + K.vy * dt - 0.5 * SKI.G * dt * dt;
    if (ny > gy + 0.04) { K.grounded = false; K.airT = 0; K.y = ny; K.vy -= SKI.G * dt; if (K.popArmed) { K.vy += SKI.POP; K.pop = 1; } ev.push('air'); }
    else { K.y = gy; K.vy = (gy - oy) / Math.max(dt, 1e-4); if (!kk) K.popArmed = 0; }
  } else {
    K.airT += dt; K.vy -= SKI.G * dt; K.y += K.vy * dt;
    if (K.y <= gy) {
      // landing: how hard against the slope, and are the skis along the way it flies
      const surf = (g3[1] * vx + g3[2] * vz), hard = surf - K.vy, v = Math.hypot(vx, vz);
      const slip = v > 2 ? Math.abs(Math.atan2(vx * nx + vz * nz, vx * dx + vz * dz)) : 0;
      K.y = gy; K.vy = surf; K.grounded = true;
      if (hard > SKI.BREAK || (slip > 0.75 && v > 9)) { K.crash = SKI.CRASH_T; ev.push('crash'); }
      else if (hard > SKI.HARD || slip > 0.4) { vx *= 0.78; vz *= 0.78; ev.push('wobble'); }
      else ev.push(K.airT > 0.55 ? (K.pop ? 'bigair' : 'land') : 'touch');
      K.pop = 0; K.popArmed = 0;
    }
  }
  // ---- trees and rocks
  const o = hit(K.x, K.z, K.y - gy);
  if (o) {
    const ex = K.x - o.x, ez = K.z - o.z, d = Math.hypot(ex, ez) || 1, ux = ex / d, uz = ez / d, push = o.r + 0.5 - d;
    K.x += ux * push; K.z += uz * push;
    const into = -(vx * ux + vz * uz), v = Math.hypot(vx, vz);
    if (v > 5 && into > 2.5) { K.crash = SKI.CRASH_T; vx = vx * 0.25 + ux * 2; vz = vz * 0.25 + uz * 2; ev.push('crash'); }
    else if (into > 0) { vx += ux * into; vz += uz * into; ev.push('bump'); }
  }
  K.vx = vx; K.vz = vz;
  K.dx = K.x - ox; K.dz = K.z - oz;
}

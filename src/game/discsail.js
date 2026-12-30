import * as THREE from 'three';
import { max, min, clamp, damp, sin, cos, atan2 } from '../core/math.js';

export function createDiscSail({ P, player, space, boat, duck, camera, can, hasBoat }) {
  const H = space.layout && space.layout.hole, F = space.frame;
  const st = { mode: 'free', rho: 0, th: 0, head: 0, v: 0, side: 1, h0: 0, land: 1, landT: 1, roll: 0, cool: 0, away: false, out: 0, told: false, rides: 0, camK: 0, rho0: 0, rhoT: 0, hop: 0, hv: 0, hops: 0, turnW: 0, lr: 1, camX: 0 };
  const api = { st, on: {} };
  if (!H || !F) { Object.assign(api, { frame() {}, update() {}, wrapRide: (n) => n }); return api; }
  const V3 = THREE.Vector3, RS = H.rs, KM = 1000, ax = new V3(), az = new V3(), Z = new V3(0, 0, 1);
  ax.crossVectors(H.n, Z).normalize(); az.crossVectors(ax, H.n);   // the disc's plane (universe axes), as hole.js draws it
  const g = new V3(), e = new V3(), pU = new V3(), tG = new V3(), inG = new V3(), nG = new V3(), hG = new V3(), v = new V3(), to = new V3(), look = new V3();
  const bx = new V3(), by = new V3(), bz = new V3(), cu = new V3(), cG = new V3(), mB = new THREE.Matrix4();
  const rx = new V3(), hP = new V3(), nP = new V3(), dH = new V3(), cb = new V3();
  const qT = new THREE.Quaternion(), qI = new THREE.Quaternion(), qU = new THREE.Quaternion(), qF = new THREE.Quaternion();
  let steer = 0, fwd = 0, go = 0, boost = 0, jumpEdge = false, jumpWas = false, lastH = 0, lastD = 0, seen = false;
  const RIM_V = 0.075, RIM_TURN = 0.015, RIM_SINK = 0.75;
  const live = () => !!(space.labs && space.labs.holeEnd);
  const hold = () => (space.hole && space.hole.holdR ? space.hole.holdR / RS : 0);   // in radii (0: no hold)
  // where the duck is round the hole: radius in radii of the shadow, angle in the disc, height off it
  function where() {
    g.copy(P.pos); F.toUniverse(g); e.copy(g).sub(H.c);
    const x = e.dot(ax), z = e.dot(az);
    return { rho: Math.hypot(x, z) / RS, th: atan2(z, x), h: e.dot(H.n) / RS };
  }
  // the boat on the disc at (rho, th), on its side of it, its bow `head` round from the way the disc turns towards the hole
  function put(vt, vi) {
    const c = cos(st.th), s = sin(st.th), k = st.land >= 1 ? 1 : st.land * st.land * (3 - 2 * st.land);
    pU.copy(H.c).addScaledVector(ax, c * st.rho * RS).addScaledVector(az, s * st.rho * RS).addScaledVector(H.n, (st.h0 + (st.side * 0.004 - st.h0) * k) * RS + st.side * st.hop);
    F.toGame(pU); P.pos.copy(pU);
    tG.copy(az).multiplyScalar(c).addScaledVector(ax, -s); F.dirToGame(tG);            // the way the disc turns
    inG.copy(ax).multiplyScalar(-c).addScaledVector(az, -s); F.dirToGame(inG);         // towards the hole
    nG.copy(H.n).multiplyScalar(st.side); F.dirToGame(nG);                            // up, off the disc, on the boat's side
    hG.copy(tG).multiplyScalar(cos(st.head)).addScaledVector(inG, sin(st.head));      // the bow
    P.yaw = atan2(hG.x, -hG.z); P.pitch = 0;
    P.vel.copy(tG).multiplyScalar(vt).addScaledVector(inG, vi);
  }
  function start(w, held) {
    // it keeps the way it came, as seen on the disc, and comes down onto the disc from where it is
    v.copy(P.vel); F.dirToUniverse(v); const c = cos(w.th), s = sin(w.th), vt = v.dot(az) * c - v.dot(ax) * s, vi = -v.dot(ax) * c - v.dot(az) * s, sp = Math.hypot(vt, vi);
    can(true); player.setMode('boat'); P.spin = 0; P.spinRate = 0; P.hops = 9;
    st.mode = 'sail'; st.rho = w.rho; st.th = w.th; st.side = w.h < 0 ? -1 : 1; st.h0 = w.h; st.land = 0; st.landT = clamp(Math.abs(w.h) * RS / (400 * KM), 0.4, 3);
    // (held by the hole: it comes down onto the rim just inside the hold, as far out as it is from the heart)
    st.rho0 = w.rho; st.rhoT = held ? clamp(Math.hypot(w.rho, w.h), H.r0 * 1.2, 2.9) : w.rho;
    if (held) st.landT = clamp(Math.hypot(st.rhoT - w.rho, w.h) * RS / (450 * KM), 0.8, 2.2);
    st.head = sp > 100 ? atan2(vi, vt) : 0.6; st.v = min(sp, RIM_V * st.rhoT * RS); st.roll = 0; st.rides++;
    st.hop = 0; st.hv = 0; st.hops = 0;
    put(0, 0); api.on.start?.(held);
  }
  function end(why) {
    if (st.mode !== 'sail') return;
    st.mode = 'free'; st.cool = 3; st.away = true; st.out = 0; P.hops = 9;
    can(false); if (P.mode === 'boat') player.setMode(P.can.jet ? 'jet' : P.can.fly ? 'fly' : 'jet');
    st.hop = 0; st.hv = 0;
    if (why === 'jump') { P.vel.copy(hG).multiplyScalar(max(st.v, 60 * KM)).addScaledVector(nG, 150 * KM); P.surge = max(P.surge || 0, 1.5); }
    else if (why === 'slip') P.vel.copy(inG).multiplyScalar(60 * KM);   // into the hole: its hold has the duck from here
    api.on.end?.(why);
  }
  api.frame = (I) => {
    const j = !!(I && I.jump); jumpEdge = j && !jumpWas; jumpWas = j;
    steer = I ? clamp(I.x || 0, -1, 1) : 0; fwd = I ? clamp(I.y || 0, -1, 1) : 0; go = I ? max(0, I.go || 0) : 0; boost = I && I.boost ? 1 : 0;
    if (st.mode !== 'free') { if (P.mode !== 'boat') { st.mode = 'free'; can(false); } return; }
    st.cool -= 1 / 60;
    const hs = space.hole ? space.hole.state : 'far', w = where(), d = Math.hypot(w.rho, w.h), ah = Math.abs(w.h);
    const crossed = seen && lastH * w.h < 0 && Math.abs(lastH - w.h) < 1, down = seen && ah < Math.abs(lastH), coming = seen && d < lastD;
    lastH = w.h; lastD = d; seen = true;
    const on = w.rho > H.r0 * 1.06 && w.rho < H.r1 * 0.99, near = on && ah < 0.25;
    // (a duck that left the disc is not taken back from just above it until it has been clear of it for a second)
    st.out = near ? 0 : st.out + 1 / 60; if (st.away && st.out > 1) st.away = false;
    if (d > 12) st.told = false;
    if (!live() || st.cool > 0 || !hasBoat() || (hs !== 'far' && hs !== 'pull') || !(P.mode === 'jet' || P.mode === 'fly' || P.mode === 'boat' || P.sky)) return;
    if (!st.told && st.rides < 2 && coming && d < 9 && d > 3.2) { st.told = true; api.on.offer?.(); }
    if (space.hole && space.hole.hold >= 0.999 && d > H.r0 * 1.2 && !st.away) { start(w, true); return; }   // held: onto the rim
    if (on && (ah < 0.08 || crossed || (near && down && !st.away))) start(w);
  };
  function ride(dt) {
    if (st.mode !== 'sail') return null;
    st.land = min(1, st.land + dt / st.landT);
    const hr = hold(), held = !!(hr && st.rho < hr && space.hole.sink), d = st.rho * RS, q = H.r1 / st.rho;
    // calm: the boat sails where the stick points on the screen (right and left round the hole, up towards it), its bow
    // turning there as a boat's does; let go, it slows and the disc drifts it round
    rx.crossVectors(inG, nG); const sr = rx.dot(tG) < 0 ? -1 : 1;              // which way round the hole is the screen's right
    const ax_ = steer * sr, ay_ = fwd, amt = min(1, Math.hypot(ax_, ay_));
    let turn = 0;
    if (amt > 0.12) {
      let dh = atan2(ay_, ax_) - st.head; dh = atan2(sin(dh), cos(dh));
      turn = clamp(dh, -2.2 * dt, 2.2 * dt); st.head += turn; st.head = atan2(sin(st.head), cos(st.head));
      st.v = damp(st.v, amt * max(0, cos(dh)) * RIM_V * d * (boost ? 1.6 : 1), 1.6, dt);
    } else st.v = damp(st.v, 0, 1.2, dt);
    st.turnW = dt > 0 ? turn / dt : 0;
    st.roll = damp(st.roll, 0.18 * clamp(st.turnW / 2, -1, 1) * st.lr, 4, dt);
    const own = st.v * sin(st.head);                                           // its sailing towards the hole, m/s
    let vi = held ? RIM_SINK * space.hole.sink(d, clamp(-own / (150 * KM), -1, 1))   // held: the hole's law (diving hastens, sailing out slows)
      : own + 30 * KM * q * q;                                                 // free: its sailing, and a drift inwards
    const vt = st.v * cos(st.head) + RIM_TURN * Math.sqrt(q) * d;
    // the hop: off the disc and back onto it, as at sea (and one more in the air); outside the hold the one in the air leaves the disc
    let leave = false;
    if (jumpEdge && st.land >= 1) {
      if (st.hop > 0 && !held) leave = true;
      else if (st.hop <= 0 || st.hops < ((P.pow && P.pow.hops) || 2)) {
        st.hv = (boost ? 10.5 : 8.5) * (st.hop > 0 ? 0.9 : 1) * Math.sqrt(P.size || 1); st.hops = st.hop > 0 ? st.hops + 1 : 1; st.hop = max(st.hop, 0.001); api.on.hop?.();
      }
    }
    if (st.hop > 0) {
      st.hv -= 24 * dt; st.hop += st.hv * dt;
      if (st.hop <= 0) { if (st.hv < -3) api.on.land?.(min(1, -st.hv / 14)); st.hop = 0; st.hv = 0; st.hops = 0; }
    }
    if (st.land < 1 && st.rhoT !== st.rho0) { const k = st.land * st.land * (3 - 2 * st.land); st.rho = st.rho0 + (st.rhoT - st.rho0) * k; vi = 0; }   // coming down onto the rim
    else st.rho -= vi * dt / RS;
    st.th += vt * dt / d;
    P.hops = 9; P.water = P.swell = P.pop = 0; P.spin = 0; P.restT = -10;
    put(st.v * cos(st.head), vi);   // (the speed shown, and the star streaks: its own way over the disc, without the disc's turn)
    if (st.rho <= H.r0 * 1.02) { end('slip'); return false; }
    if (st.rho >= H.r1) { end('rim'); return false; }
    if (leave) { end('jump'); return false; }
    return true;
  }
  api.wrapRide = (next) => (dt, onWater) => { const r = ride(dt); return r === null ? (next ? next(dt, onWater) : false) : r; };
  function lean(o) { o.position.sub(P.pos).applyQuaternion(qT).add(P.pos); o.quaternion.premultiply(qT); }
  api.update = (dt = 1 / 60) => {
    const on = st.mode === 'sail';
    // the calm (P.calm, 0..1, read by the game's camera, post, sound, space dust and speed shown): on the disc, and while
    // the hole holds the duck, sailing or not, then through its fall and its number; it eases off as the tunnel opens
    const hs = space.hole ? space.hole.state : 'far', calmT = on || (hs === 'pull' && space.hole.hold >= 0.999) || hs === 'fall' ? 1 : 0;
    P.calm = (P.calm || 0) + (calmT - (P.calm || 0)) * min(1, dt * 2.5); if (!calmT && P.calm < 0.002) P.calm = 0;
    st.camK = on ? min(1, st.camK + dt * 1.4) : max(0, st.camK - dt * 2.5);
    if (!on && st.camK <= 0) return;
    if (on && boat && boat.group) {
      // the boat exactly on the disc: its bow along its heading, its mast off the disc (leaning a little into a turn)
      // (on a hop the bow lifts as it rises and dips as it comes down; lr: which way it leans into a turn of its bow)
      dH.copy(inG).multiplyScalar(cos(st.head)).addScaledVector(tG, -sin(st.head)); bx.crossVectors(hG, nG); st.lr = bx.dot(dH) < 0 ? -1 : 1;
      const pt = st.hop > 0 ? clamp(st.hv * 0.035, -0.22, 0.3) : 0;
      hP.copy(hG).multiplyScalar(cos(pt)).addScaledVector(nG, sin(pt)); nP.copy(nG).multiplyScalar(cos(pt)).addScaledVector(hG, -sin(pt));
      bx.crossVectors(hP, nP).normalize(); by.copy(nP).multiplyScalar(cos(st.roll)).addScaledVector(bx, sin(st.roll)); bx.crossVectors(hP, by).normalize(); bz.copy(hP).negate();
      mB.makeBasis(bx, by, bz); qT.setFromRotationMatrix(mB); qT.multiply(qI.copy(boat.group.quaternion).invert());
      lean(boat.group); if (duck && duck.root) lean(duck.root);
    }
    // the camera: behind the boat on the side away from the hole, a little up off the disc, looking at the hole over it
    // (at the hole's heart, so that the hole stays in the middle while the boat glides down; the player's code sets
    // camera.up again each frame)
    if (camera && P.cam && P.cam.look) {
      const k = st.camK * st.camK * (3 - 2 * st.camK), S = P.size || 1;
      if (space.spots && space.spots.blackhole) cG.copy(space.spots.blackhole).sub(P.pos).normalize(); else cG.copy(inG);
      cb.copy(P.pos).addScaledVector(nG, -st.hop);   // (from the disc under the boat: a hop rises in the picture)
      // on the disc the boat slides across the picture as it sails left or right: the camera follows it a little late
      rx.crossVectors(cG, nG).normalize();
      const lat = on ? P.vel.dot(rx) / max(1, RIM_V * st.rho * RS) : 0;   // its own sailing across the screen, in cruises
      st.camX = damp(st.camX, -clamp(lat, -1.6, 1.6) * 3.4 * S, 1.5, dt);
      to.copy(cb).addScaledVector(cG, -9.5 * S).addScaledVector(nG, 3.4 * S).addScaledVector(tG, -1.5 * S).addScaledVector(rx, st.camX);
      look.copy(cb).addScaledVector(cG, 40 * S).addScaledVector(nG, 7 * S);
      camera.position.lerp(to, k); look.lerp(P.cam.look, 1 - k);
      qF.setFromUnitVectors(cu.copy(camera.up).normalize(), nG); qU.identity().slerp(qF, k);
      camera.up.applyQuaternion(qU).normalize(); camera.lookAt(look);
    }
  };
  return api;
}

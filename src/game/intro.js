import * as THREE from 'three';

export const INTRO_AWAY = 6 * 3600 * 1000;           // a game come back to after this long (ms) opens with the view again
const EARTH_R = 600000;                              // the Earth's ball as space draws it (space/index.js)

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);   // eased at both ends, gently
const FADE = 0.55;   // s: the reduced-motion version's fade out, then in

export function createIntro({ camera, P, space, ground, ready }) {
  // marks: how much of the game's far markers show (gem beams, home's rings and pillar, the guide's lights): none in the
  // far part, so the planet reads clean; they come back in the last quarter of the move (the game hands it on each frame)
  const st = { marks: 1, on: false, armed: false, go: false, t: 0, style: 'zoom', kind: '', hold: 0.45, move: 3.2, d0: 0, onEnd: null };
  const D = new THREE.Vector3(), Fp = new THREE.Vector3(), uF = new THREE.Vector3(), u0 = new THREE.Vector3(), u = new THREE.Vector3();
  const qF = new THREE.Quaternion(), qR = new THREE.Quaternion(), v = new THREE.Vector3(), c = new THREE.Vector3();
  const eC = new THREE.Vector3(), p = new THREE.Vector3(), w1 = new THREE.Vector3(), w2 = new THREE.Vector3();
  let fovF = 56, sweep = 0.4, sweepEnd = 1, maxTurn = Math.PI * 0.75, band = null;
  // band (over the Earth): where the planet seen from space hands over to the game's own sea, about 25 to 300 km up,
  // its islands repeat like a wallpaper; the way down crosses it about three times faster (ln of metres, smooth edges)
  const BAND = [Math.log(25e3), Math.log(50e3), Math.log(180e3), Math.log(320e3)], TB = new Float32Array(65);
  const wgt = (x) => 1 - 0.65 * ss(band[0], band[1], x) * ss(band[3], band[2], x);
  function logDist(e, a, b) {   // e 0..1 along the way, from ln d0 (a) to ln dF (b)
    if (!band) return a + (b - a) * e;
    let tot = 0; for (let i = 0; i < 64; i++) { TB[i] = tot; tot += wgt(a + (b - a) * (i + 0.5) / 64); } TB[64] = tot;
    const g = e * tot; let i = 0; while (i < 63 && TB[i + 1] < g) i++;
    return a + (b - a) * (i + (g - TB[i]) / Math.max(TB[i + 1] - TB[i], 1e-9)) / 64;
  }

  // the dark veil of the reduced-motion version (the far view fades out, the duck's view fades in)
  const veil = document.createElement('div');
  veil.style.cssText = 'position:absolute;inset:0;background:#04121b;opacity:0;pointer-events:none';
  { const h = document.getElementById('hud'); if (h && h.parentNode) h.parentNode.insertBefore(veil, h); else document.body.appendChild(veil); }

  // half the angle a world should fill on the screen: a little under half of the narrower side of the view
  const fit = () => {
    const vh = camera.fov * Math.PI / 360, hh = Math.atan(Math.tan(vh) * camera.aspect);
    return 0.5 * Math.min(vh, hh);
  };
  // The Earth behind a world: from far it stood as a second ball half hidden by this one, two spheres overlapping. Then
  // the view starts nearer, the world wide enough on the screen to cover it whole (2 degrees to spare), and never nearer
  // than the world a little over the frame's longer side. (The Earth from space's uniforms: its direction from the
  // camera and the camera's height over it, read from the last frame drawn, whose camera is the one here.)
  function cover(w, rc) {
    const U = space.U, B = U && U.uBall && U.uBall.value, e = U && U.uEarth && U.uEarth.value;
    if (!B || !(B.x > 0) || !e) return;
    const R = B.x * 1000; eC.set(e.x, e.y, e.z).multiplyScalar(R + B.y * 1000).add(camera.position);
    const vh = camera.fov * Math.PI / 360, hh = Math.atan(Math.tan(vh) * camera.aspect), diag = Math.atan(Math.hypot(Math.tan(vh), Math.tan(hh)));
    // gap(d): how far (radians) the world's disc reaches beyond the Earth's, seen from d metres above the duck's spot
    // (over 0: hidden); off: the Earth's disc out of the frame altogether
    let off = false;
    const gap = (d) => {
      p.copy(D).addScaledVector(u0, d); w1.copy(c).sub(p); w2.copy(eC).sub(p);
      const dc = w1.length(), de = w2.length(), ang = w1.angleTo(w2), aE = Math.asin(Math.min(1, R / de));
      off = ang - aE > diag;
      return Math.asin(Math.min(1, w.r / dc)) - ang - aE - 0.035;
    };
    if (gap(st.d0) >= 0 || off) return;
    const dMin = Math.max(w.r / Math.sin(Math.min(Math.max(vh, hh) + 0.07, 1.4)) - rc, 2500);
    if (dMin >= st.d0 || gap(dMin) < 0) return;   // (it cannot be hidden: the far view as it was)
    let lo = dMin, hi = st.d0;
    for (let i = 0; i < 24; i++) { const m = Math.sqrt(lo * hi); if (gap(m) >= 0) lo = m; else hi = m; }
    st.d0 = lo;
  }
  // where it starts: u0 (the side it looks from, a unit vector from the duck) and d0 (metres from the duck)
  function plan() {
    D.copy(P.pos);
    const w = space.world, a = fit();
    if (w) {   // on a world: straight above the duck's spot, far enough to see all of it
      c.copy(w.cg); v.copy(D).sub(c); const rc = v.length() || 1; u0.copy(v).divideScalar(rc);
      st.d0 = Math.max(1.06 * w.r / Math.sin(a) - rc, 2500); st.kind = 'world ' + w.id; band = null; sweep = 0.3; sweepEnd = 0.9; maxTurn = Math.PI * 0.75;   // (turned sooner: low down, a look straight down at a meadow was a pale flat frame)
      cover(w, rc);
      return;
    }
    const alt = Number.isFinite(space.earthAlt) ? space.earthAlt : D.y;
    if (alt < 1.2e6) {   // over the Earth (on it, under its sea, in its sky, or near it in space): straight above, the whole planet in view
      u0.set(0, 1, 0); st.d0 = Math.max(EARTH_R / Math.sin(a) - EARTH_R - Math.max(alt, 0), 3e5); st.kind = 'earth'; band = BAND; sweep = 0.4; sweepEnd = 1; maxTurn = Math.PI * 0.75;
      return;
    }
    // out in space: from beyond the duck, away from what looks biggest from there (the black hole's disc, a world, the
    // ringed giant), that thing seen behind the duck
    let best = null, bk = 0, br = 0;
    const look = (x, y, z, r) => { const d = Math.hypot(x - D.x, y - D.y, z - D.z), k = r / Math.max(d, 1); if (k > bk) { bk = k; best = [x, y, z]; br = r; } };
    const hole = space.spots && space.spots.blackhole, L = space.layout;
    if (hole && L && L.hole) look(hole.x, hole.y, hole.z, L.hole.rs * (L.hole.r1 || 5));
    for (const b of space.bodies || []) if (b.r > 0) look(b.x, b.y, b.z, b.r);
    if (best) {
      c.set(best[0], best[1], best[2]); u0.copy(D).sub(c); const l = u0.length() || 1; u0.divideScalar(l);
      st.d0 = Math.min(Math.max(0.7 * l, br / Math.sin(a) - l, 3000), 6e6);
    } else { u0.set(0, 1, 0); st.d0 = 20000; }
    st.kind = 'space'; band = null; sweep = 0.05; sweepEnd = 1; maxTurn = Math.PI * 0.55;   // (no horizon out there: the turn is spread over the whole move, and kept small)
  }

  function arm(style) { st.style = style || 'zoom'; st.armed = true; st.on = false; st.t = 0; plan(); }
  // (it begins once the duck is in its place: a game come back to on a world is put there a few frames after the load)
  function start() {
    if (!st.armed) return false;
    st.armed = false; st.on = true; st.go = false; st.t = 0;
    setTimeout(() => { if (st.on) listen(true); }, 180);   // (the press that started it is not taken for a skip)
    return true;
  }
  function begin() {
    plan(); st.go = true; st.t = 0;
    // a longer way down takes a little longer: the Earth from 2,000 km about 3.3 s, a small world about 2.5 s
    const r = Math.log(st.d0 / 5);
    st.move = Math.min(Math.max(1.6 + 0.13 * r, 2.3), 3.4);
    if (st.style === 'fade') { st.hold = 1.5; st.move = 0; }
  }
  function end() {
    if (!st.on && !st.armed) return;
    const was = st.on; st.on = false; st.armed = false; st.marks = 1; listen(false);
    camera.position.copy(Fp); camera.quaternion.copy(qF); if (camera.fov !== fovF) { camera.fov = fovF; camera.updateProjectionMatrix(); }
    veil.style.opacity = '0';
    if (was && st.onEnd) { const f = st.onEnd; st.onEnd = null; f(); }
  }
  // any key, tap, click or wheel: straight to the duck
  // (the press that skips does only that: Escape no longer opens the pause menu behind it, nor the other keys with a
  // panel of their own; the arrows and the rest still reach the duck, so the first press already moves it)
  const skip = (e) => { if (!st.on) return; end(); if (e && e.type === 'keydown' && /^(Escape|KeyT|KeyN|KeyI)$/.test(e.code)) e.stopPropagation(); };
  const EV = ['keydown', 'pointerdown', 'touchstart', 'wheel'];
  function listen(on) { for (const n of EV) (on ? addEventListener : removeEventListener)(n, skip, { capture: true, passive: true }); }

  // once a frame, right after the player has set the camera (the follow camera, the pose it ends in)
  function apply(dt) {
    if (!st.on && !st.armed) return;
    Fp.copy(camera.position); qF.copy(camera.quaternion); fovF = camera.fov;
    D.copy(P.pos);
    uF.copy(Fp).sub(D); const dF = Math.max(uF.length(), 0.3); uF.divideScalar(dF);
    if (st.armed || (st.on && !st.go)) { plan(); if (st.on && (!ready || ready())) begin(); }
    else if (st.on) st.t += dt;
    if (st.style === 'fade') {   // reduced motion: the far view stands still, fades out to dark, the duck's view fades in
      const k = st.on ? st.t - st.hold : -1; st.marks = k < FADE ? 0 : 1;
      veil.style.opacity = k < 0 ? '0' : k < FADE ? (k / FADE).toFixed(3) : k < 2 * FADE ? (2 - k / FADE).toFixed(3) : '0';
      if (k >= 2 * FADE) { end(); return; }
      if (k < FADE) pose(0, dF);   // (then the follow camera's own pose, under the dark)
      return;
    }
    const s = st.on ? sat((st.t - st.hold) / st.move) : 0;
    st.marks = ss(0.74, 1, s);
    pose(s, dF);
    if (st.on && s >= 1) end();
  }
  function pose(s, dF) {
    const d = Math.exp(logDist(ease(s), Math.log(st.d0), Math.log(dF)));
    // the side it looks from: from u0 round to uF (about the axis across both), never more than maxTurn in all
    v.copy(u0); let a = Math.acos(Math.max(-1, Math.min(1, v.dot(uF))));
    if (a > maxTurn) { slerp(uF, v, maxTurn / a, v); a = maxTurn; }
    slerp(v, uF, ss(sweep, sweepEnd, s), u);
    qR.setFromUnitVectors(uF, u);
    camera.quaternion.copy(qR).multiply(qF);
    camera.position.copy(D).addScaledVector(u, d);
    // low down, never inside the ground on the way (a hill behind the duck): over it, by a metre
    if (d < 4000 && ground) { const g = ground(camera.position.x, camera.position.z); if (Number.isFinite(g) && camera.position.y < g + 1) camera.position.y = g + 1; }
  }
  // the unit vector a fraction t of the way from a to b on their great circle (into out; out may be a)
  function slerp(a, b, t, out) {
    const cs = Math.max(-1, Math.min(1, a.dot(b))), om = Math.acos(cs);
    if (om < 1e-5) return out.copy(b);
    const sn = Math.sin(om), ka = Math.sin((1 - t) * om) / sn, kb = Math.sin(t * om) / sn;
    const x = a.x * ka + b.x * kb, y = a.y * ka + b.y * kb, z = a.z * ka + b.z * kb;
    return out.set(x, y, z).normalize();
  }
  return { st, arm, start, apply, skip, end, get on() { return st.on; }, get marks() { return st.marks; }, get busy() { return st.on || st.armed; } };
}

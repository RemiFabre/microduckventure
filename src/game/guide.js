// The mini guide: the first minute of a new game, one short line at a time at the bottom of the screen.
//   1. walk: the thumb (or the arrow keys)          4. press the boost again: faster, up to 3 times
//   2. jump through a ring set just ahead           5. rush up to the surface and leap out of the water
//   3. follow the goal's arrow to the webbed feet   6. an arrow on the button of the duck's room
// It never holds the duck: it only reads what the duck does. Each step ends when it is done, or after a while, so
// nobody waits on it. It runs once: its step is kept in the save (save.guide: the step under way, then 'done'), and a
// player whose save already has progress never sees it.
import * as THREE from 'three';
import { terrain } from '../world/terrain.js';
import { min, max, hypot, atan2, PI } from '../core/math.js';

const $ = (id) => document.getElementById(id);
// how long each step may stay before the next one comes anyway, in seconds of play
const LIMIT = { 1: 20, 2: 16, 3: 22, 4: 14, 5: 30, 6: 8 };

export function createGuide({ scene, camera, P, save, store, fresh, touch, keys, busy, away, onRing, hideToast }) {
  let step = save.guide === 'done' ? 'done' : Number.isInteger(save.guide) && save.guide >= 1 && save.guide <= 6 ? save.guide : fresh ? 1 : 0;
  if (step !== 'done' && step >= 1 && step <= 3 && save.got.palms) step = 4; // (a reload after the feet: on from the boost)
  let t = 0, shown = false, wait = 0, toastGone = false, held = 0, ringHit = false;
  const toastOn = () => !!$('toast')?.classList.contains('on');
  const st = { x0: 0, z0: 0, go: 0, lg: 1, rises: 0, hold: 0, under: false, leapT: -1, tapped: false };

  // the line and the arrow (made here: only their style is in the page)
  const line = document.createElement('div'); line.id = 'guide'; line.setAttribute('aria-live', 'polite');
  const arrow = document.createElement('div'); arrow.id = 'guideArrow';
  arrow.innerHTML = '<div><i></i><svg viewBox="0 0 46 46"><path d="M23 4 L38 34 L23 27 L8 34 Z"/></svg></div>';
  const hud = $('hud'); if (hud) hud.append(line, arrow);

  // the ring of step 2: one small glowing ring on the duck's way, at the top of an underwater jump (6.2 m/s up against
  // 7 m/s2 lifts the duck about 2.7 m: the ring's middle sits 1.7 m up, so a jump goes through it and a walk passes under)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.09, 8, 40),
    new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.visible = false; ring.renderOrder = 29; scene.add(ring);
  const rn = new THREE.Vector3(), rv = new THREE.Vector3(), last = new THREE.Vector3();
  let ringFade = 0;
  function placeRing() {
    const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw), x = P.pos.x + fx * 6, z = P.pos.z + fz * 6;
    const stand = P.grounded ? P.pos.y - terrain(P.pos.x, P.pos.z) : 0.3, y = terrain(x, z) + stand + 1.7; // (where the duck's middle is when it stands there, then 1.7 m)
    ring.position.set(x, y, z); rn.set(fx, 0, fz); ring.lookAt(x + fx, y, z + fz); ring.visible = true; ring.scale.setScalar(1); ring.material.opacity = 0.95; ringFade = 0;
    last.copy(P.pos);
  }
  // did the duck go through the ring's disc since the last frame?
  function threaded() {
    const c = ring.position, d0 = rv.copy(last).sub(c).dot(rn), d1 = rv.copy(P.pos).sub(c).dot(rn);
    let hit = false;
    if (d0 * d1 <= 0 && d0 !== d1) { const k = d0 / (d0 - d1); rv.copy(last).lerp(P.pos, k).sub(c); hit = rv.length() < 1.45; }
    last.copy(P.pos); return hit;
  }

  const button = () => touch() && !$('stickRest'); // (the phone's stick being rebuilt: until it lands, BOOST is a button)
  function text(s) {
    const T = touch();
    if (s === 1) return T ? 'Slide your thumb to <b>walk</b> and steer' : `<b>Arrow keys</b> or <b>${keys()}</b> to walk`;
    if (s === 2) return T ? 'Tap <b>JUMP</b> to hop through the ring' : 'Press <b>Space</b> to jump through the ring';
    if (s === 3) return 'Follow the gold arrow to your <b>webbed feet</b>';
    if (s === 4) return button() ? 'Hold <b>BOOST</b> to go fast · tap it again: <b>faster</b>, up to 3 times'
      : T ? 'Tap the stick: <b>faster</b> · up to 3 times' : 'Hold <b>Shift</b> to go fast · press it again: <b>faster</b>, up to 3 times';
    if (s === 5) return 'Now rush up to the <b>surface</b> and leap out!';
    if (s === 6) return (T ? 'Tap' : 'Click') + ' up there to <b>pet and dress</b> your duck';
    return '';
  }
  // the arrow: where it stands (x, y in CSS pixels), which way it points (radians, 0 = up), and how it moves
  function point(x, y, a, kind = '') {
    arrow.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${a.toFixed(3)}rad)`;
    if (arrow.dataset.k !== kind) arrow.dataset.k = kind;
    arrow.classList.add('on');
  }
  const noPoint = () => arrow.classList.remove('on');
  const centre = (el) => { const b = el && el.offsetParent ? el.getBoundingClientRect() : null; return b && b.width > 2 ? b : null; };
  function aimArrow() {
    const W = innerWidth, H = innerHeight, T = touch();
    if (step === 1 || step === 4) {
      if (!T) { noPoint(); return; }
      // the thumb's place: the stick's resting ring when there is one, else the lower left; in step 4 the BOOST button
      const b = step === 4 && button() ? centre($('boost')) : centre($('stickRest'));
      if (step === 4 && button() && b) { point(b.left - 30, b.top + b.height / 2, PI / 2, 'side'); return; } // (beside it: above it stands JUMP)
      const x = b ? b.left + b.width / 2 : max(70, 0.22 * W), y = b ? b.top + b.height / 2 : H - max(120, 0.15 * H);
      point(x, y, 0, 'thumb'); return;
    }
    if (step === 2 && ring.visible) {
      // over the ring, pointing down at it; under it, pointing up, when over it would sit among the top buttons
      rv.copy(ring.position); rv.y += 1.1; rv.project(camera);
      let y = (-rv.y * 0.5 + 0.5) * H - 26, a = PI;
      if (y < 0.2 * H) { rv.copy(ring.position); rv.y -= 1.1; rv.project(camera); y = (-rv.y * 0.5 + 0.5) * H + 26; a = 0; }
      if (rv.z > 1 || Math.abs(rv.x) > 0.95 || y < 0.2 * H || y > 0.9 * H) { noPoint(); return; }
      point((rv.x * 0.5 + 0.5) * W, y, a); return;
    }
    if (step === 5) { const b = line.getBoundingClientRect(); point(W / 2, b.top - 34, 0); return; }
    if (step === 6) {
      const b = centre($('nest')); if (!b) { noPoint(); return; }
      point(b.left - 30, b.top + b.height / 2, PI / 2, 'side'); return;
    }
    noPoint();
  }

  function go(s) {
    step = s; t = 0; shown = false; wait = 0; held = 0;
    if (s === 'done' || s === 0) { line.classList.remove('on'); noPoint(); ring.visible = false; $('nest')?.classList.remove('guideOn'); }
    if (s !== 0) { save.guide = s; store(save); }
    if (s === 1) { st.x0 = P.pos.x; st.z0 = P.pos.z; st.go = 0; }
    if (s === 2) placeRing();
    if (s === 4) { st.lg = P.lg || 1; st.rises = 0; st.hold = 0; }
    if (s === 5) { st.under = false; st.leapT = -1; }
    if (s === 6) { st.tapped = false; $('nest')?.classList.add('guideOn'); }
  }
  // the room's button: a tap ends the last step (listened to, not taken over: the button keeps its own click)
  $('nest')?.addEventListener('click', () => { if (step === 6) st.tapped = true; });

  function update(dt, I) {
    if (step === 0 || step === 'done') return;
    // the guide is for the start of the adventure: a duck already far on (a test shortcut, a saved game moved on) ends it
    if (save.got.boat || P.can.fly || away() || P.size > 1.5) { go('done'); return; }
    if (busy()) { line.classList.remove('on'); noPoint(); return; }
    // the ring of step 2 fades away once threaded or passed
    if (ringFade > 0) { ringFade -= dt; ring.material.opacity = 0.95 * max(0, ringFade / 0.6); ring.scale.setScalar(1 + 0.6 * (1 - ringFade / 0.6)); if (ringFade <= 0) ring.visible = false; }
    if (wait > 0) { wait -= dt; if (wait <= 0) wait = 0; else return; } // (a pause between two steps: the next line does not tread on the last)
    // the feet's and the leap's lines wait for the big words of the moment to go (up to 4 s): two texts at once are
    // read as neither. What the duck does meanwhile still counts (a leap made before its line showed ends the step).
    const holding = !shown && (step === 4 || step === 5) && toastOn() && held < 4;
    if (holding) held += dt;
    else { t += dt; if (!shown) { line.innerHTML = text(step); shown = true; } }
    if (step === 1 && !toastGone) { toastGone = true; hideToast(); } // (the old one-line walking hint: the guide says it now)
    const lineOn = !holding && !(step === 3 && t > LIMIT[3]) && !(step === 2 && !ring.visible && ringFade <= 0);
    line.classList.toggle('on', lineOn);
    const goOn = I && (I.go || Math.abs(I.y) > 0.3 || Math.abs(I.x) > 0.3);
    let done = false, next = step;
    if (step === 1) { if (goOn) st.go += dt; done = hypot(P.pos.x - st.x0, P.pos.z - st.z0) > 2.5 || st.go > 1.5; }
    else if (step === 2) {
      if (ring.visible && ringFade <= 0) {
        if (threaded()) { onRing(); ringFade = 0.6; ringHit = true; done = true; }
        else {
          const dx = ring.position.x - P.pos.x, dz = ring.position.z - P.pos.z, ahead = dx * Math.sin(P.yaw) - dz * Math.cos(P.yaw);
          if (rv.copy(P.pos).sub(ring.position).dot(rn) > 0.5 || ahead < -1 || hypot(dx, dz) > 16) { ringFade = 0.6; done = true; }
        }
      }
      // a pulse, so the eye finds it
      if (ring.visible && ringFade <= 0) ring.scale.setScalar(1 + 0.06 * Math.sin(t * 5));
    } else if (step === 3) { done = !!save.got.palms; }
    else if (step === 4) {
      const lg = P.lg || 1; if (lg > st.lg) st.rises++; st.lg = lg;
      if (lg >= 3 || (st.rises > 0 && t > 6)) { st.hold += dt; done = st.hold > 1.5; } else st.hold = 0;
    } else if (step === 5) {
      // the leap: from under the water to above it, going up fast
      if (P.pos.y < -0.3) st.under = true;
      else if (P.pos.y > 0.2) { if (st.under && st.leapT < 0 && P.vel.y > 3) st.leapT = 0; st.under = false; }
      if (st.leapT >= 0) { st.leapT += dt; done = st.leapT > 1.4; } // (the leap is seen through first)
    } else if (step === 6) { done = st.tapped; }
    if (!done && t > LIMIT[step]) done = true;
    if (holding && !done) { noPoint(); return; }
    if (done) {
      next = step === 6 ? 'done' : step + 1;
      // the webbed feet: their own big words come first (2.5 s); after the ring, a breath
      const pause = next === 4 ? 2.5 : next === 6 ? 0 : 0.6;
      line.classList.remove('on'); noPoint();
      if (step === 2 && ring.visible && ringFade <= 0) ringFade = 0.6; // (not threaded in time: it fades all the same)
      if (step === 3 && !save.got.palms) { line.classList.remove('on'); return; } // (the line has gone; the feet still wait)
      go(next); wait = pause; return;
    }
    aimArrow();
  }

  if (step !== 0 && step !== 'done') go(step);
  return {
    update,
    get on() { return step !== 0 && step !== 'done'; },
    get step() { return step; },
    skip() { go('done'); },
    ring, get ringHit() { return ringHit; }, // (for tests: the ring of step 2, and whether the duck went through it)
  };
}

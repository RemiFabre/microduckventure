// ============================================================================
// What there is to do among Fernwood's places (drawn by src/world/space/fern_scene.js), on foot: wade, get stuck a little in
// the tar, bounce on mushrooms, find five golden shells and a rare egg, sit at the calm spots; the calls of the big ones.
//   createFernFinds(ctx, W): ctx as in fernwood.js; frame(I, dt, on): before the player moves; look(dt): the calm spots' view
//   save.fernShells, save.fernPlaces: one bit for each found; save.fernEgg: 1 once it has hatched (all 0 in older saves)
// ============================================================================
import * as THREE from 'three';
import { clamp, damp } from '../core/math.js';
import { waterAt, tarAt, FALL, GROVE, BONES, TREE, REX, TAR, LAKE } from '../world/space/fern_places.js';

const PLACES = [['The singing falls', FALL.d, 385, 42], ['The mushroom grove', GROVE.d, GROVE.s, 34], ['The red canyon', 100, -275, 40], ['The old bones', BONES.d, BONES.s, 24],
  ['The tar pools', TAR[0].d, TAR[0].s, 34], ['The great tree', TREE.d, TREE.s, 45], ['The T-rex\'s walk', REX.d, REX.s, 52], ['The quiet lake', LAKE.d, LAKE.s, 52]];
const ones = (m) => { let n = 0; for (; m; m &= m - 1) n++; return n; };

// the voices, made with a few oscillators; near: how close, 0..1
function voices(audio) {
  const open = () => { const ac = audio.context && audio.context(), out = audio.out; return ac && out && ac.state === 'running' ? { ac, out } : null; };
  let hush = null;
  function noise(ac) { if (hush && hush.sampleRate === ac.sampleRate) return hush; hush = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = hush.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i++) { s = 0.96 * s + 0.04 * (Math.random() * 2 - 1); d[i] = s * 5; } return hush; }
  function shape(g, t, list) { g.gain.setValueAtTime(0.0001, t); for (const [at, v] of list) g.gain.linearRampToValueAtTime(Math.max(v, 0.0001), t + at); }
  return {
    // a deep, round call: more a great horn than a fright
    roar(near) {
      const o = open(); if (!o || near < 0.02) return; const { ac, out } = o, t = ac.currentTime + 0.02, g = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(220, t); f.frequency.linearRampToValueAtTime(300 + 700 * near, t + 0.7); f.frequency.linearRampToValueAtTime(180, t + 2.6); shape(g, t, [[0.35, 0.2 * near], [1.5, 0.24 * near], [2.7, 0]]); f.connect(g); g.connect(out);
      const wob = ac.createOscillator(), wg = ac.createGain(); wob.frequency.value = 17; wg.gain.value = 7; wob.connect(wg); wob.start(t); wob.stop(t + 2.8);
      [[1, 'sawtooth', 0.5], [1.51, 'triangle', 0.7], [0.5, 'sine', 0.8]].forEach(([k, type, v]) => { const s = ac.createOscillator(), a = ac.createGain(); s.type = type; a.gain.value = v; s.frequency.setValueAtTime(74 * k, t); s.frequency.linearRampToValueAtTime(118 * k, t + 0.6); s.frequency.exponentialRampToValueAtTime(52 * k, t + 2.6); wg.connect(s.frequency); s.connect(a); a.connect(f); s.start(t); s.stop(t + 2.8); });
      const b = ac.createBufferSource(), a = ac.createGain(); b.buffer = noise(ac); b.loop = true; a.gain.value = 0.5; b.connect(a); a.connect(f); b.start(t); b.stop(t + 2.8);
    },
    thump(near) { const o = open(); if (!o || near < 0.03) return; const { ac, out } = o, t = ac.currentTime + 0.01, s = ac.createOscillator(), g = ac.createGain(); s.frequency.setValueAtTime(70, t); s.frequency.exponentialRampToValueAtTime(34, t + 0.16); shape(g, t, [[0.012, 0.3 * near], [0.26, 0]]); s.connect(g); g.connect(out); s.start(t); s.stop(t + 0.3); },
    // a bite in the air: a hollow clap of big blunt teeth
    chomp(near) {
      const o = open(); if (!o || near < 0.03) return; const { ac, out } = o, t = ac.currentTime + 0.005, g = ac.createGain(), b = ac.createBufferSource(), f = ac.createBiquadFilter(), s = ac.createOscillator(), a = ac.createGain();
      shape(g, t, [[0.004, 0.5 * near], [0.05, 0.16 * near], [0.16, 0]]); g.connect(out); b.buffer = noise(ac); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 0.9; b.connect(f); f.connect(g); b.start(t); b.stop(t + 0.2);
      s.type = 'triangle'; s.frequency.setValueAtTime(330, t); s.frequency.exponentialRampToValueAtTime(95, t + 0.09); a.gain.value = 0.6; s.connect(a); a.connect(g); s.start(t); s.stop(t + 0.2);
    },
    // a grumpy snort: two puffs through the nose, and a low grumble
    snort(near) {
      const o = open(); if (!o || near < 0.03) return; const { ac, out } = o, t0 = ac.currentTime + 0.25;
      for (const [at, len, k] of [[0, 0.24, 0.5], [0.36, 0.5, 0.7]]) {
        const t = t0 + at, g = ac.createGain(), b = ac.createBufferSource(), f = ac.createBiquadFilter(); shape(g, t, [[0.03, k * near], [len, 0]]); g.connect(out);
        b.buffer = noise(ac); b.loop = true; f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(330, t + len); b.connect(f); f.connect(g); b.start(t); b.stop(t + len + 0.05);
      }
      const t = t0 + 0.4, g = ac.createGain(), s = ac.createOscillator(), f = ac.createBiquadFilter(); shape(g, t, [[0.1, 0.16 * near], [0.8, 0]]); g.connect(out); f.type = 'lowpass'; f.frequency.value = 420;
      s.type = 'sawtooth'; s.frequency.setValueAtTime(82, t); s.frequency.linearRampToValueAtTime(48, t + 0.8); s.connect(f); f.connect(g); s.start(t); s.stop(t + 0.9);
    },
    // the great herd: long notes that answer each other
    sing(near) {
      const o = open(); if (!o) return; const { ac, out } = o, t0 = ac.currentTime + 0.05;
      [[0, 110, 3.2], [1.6, 165, 3.4], [3.6, 146.8, 3.2], [4.2, 220, 4], [6.6, 196, 3.4], [7.2, 110, 5], [8.2, 277.2, 4]].forEach(([at, hz, len]) => {
        const t = t0 + at, g = ac.createGain(); shape(g, t, [[0.7, 0.085 * near], [len * 0.6, 0.075 * near], [len, 0]]); g.connect(out);
        for (const [k, v, type] of [[1, 1, 'sine'], [2.003, 0.3, 'sine'], [0.998, 0.4, 'triangle']]) { const s = ac.createOscillator(), a = ac.createGain(); s.type = type; a.gain.value = v; s.frequency.setValueAtTime(hz * k * 0.94, t); s.frequency.linearRampToValueAtTime(hz * k, t + 0.8); s.frequency.linearRampToValueAtTime(hz * k * 0.97, t + len); s.connect(a); a.connect(g); s.start(t); s.stop(t + len + 0.1); }
      });
    },
  };
}

export function createFernFinds(ctx, W) {
  const { P, space, save, store, audio, buzz, toast, toastLater, touch } = ctx, S = W.scene, site = W.site, wd = W.world, sound = voices(audio);
  const v = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
  const T = S.rex.mind; let seen = T.seen, bites = T.bites, snorts = T.snorts, told = 0;
  let calls = S.rex.calls, steps = S.rex.steps, wade = 0, tarSaid = false, still = 0, seat = null, calm = 0, yaw0 = 0, t = 0, sang = -1e9, bounced = 0;
  const load = () => { S.got.mask = save.fernShells || 0; S.got.egg = !!save.fernEgg; };
  load();
  // on: on this world, in play. Everything here is for the little duck on its feet
  function frame(I, dt, on) {
    t += dt; load();
    const hear = (d, far) => { const k = clamp(1 - d / far, 0, 1); return k * k; };
    if (S.rex.calls !== calls) { calls = S.rex.calls; if (on) sound.roar(Math.max(hear(S.rex.near, 520), S.show > 0 ? 0.3 : 0)); }
    if (S.rex.steps !== steps) { steps = S.rex.steps; if (on) sound.thump(hear(S.rex.near, 75)); }
    // the T-rex runs after the duck, on foot or in a vehicle; not after the long-neck, nor after a giant. Said once a visit
    S.prey = on && P.size < 1.5 && P.veh !== W.long.car;
    if (T.seen !== seen) { seen = T.seen; if (on) { buzz([30, 60, 90]); if (!told) { told = 1; toast('The T-rex saw you!', touch() ? 'Run! Tap the stick again to go faster' : 'Run! Hold Shift, press it again to go faster', 4600); } } }
    if (T.bites !== bites) { bites = T.bites; if (on) { sound.chomp(hear(S.rex.near, 60)); buzz(25); } }
    if (T.snorts !== snorts) { snorts = T.snorts; if (on) { sound.snort(hear(S.rex.near, 160)); if (told === 1) { told = 2; toast(T.escaped ? 'Too fast for the T-rex!' : 'The T-rex gives up', 'It goes back to its walk, a little grumpy', 3600); } } }
    const foot = on && P.mode === 'walk' && P.size < 1.5; if (!foot) { seat = null; still = 0; if (!on) return; }
    space.toUniverse(u.copy(P.pos)); v.copy(u).sub(wd.c).normalize(); const c0 = v.dot(site.n0), near = c0 > 0.985, d = near ? v.dot(site.w) * wd.r / c0 : 1e6, s = near ? v.dot(site.side) * wd.r / c0 : 1e6;
    // a place seen for the first time: its name
    if (near && (P.mode === 'walk' || P.mode === 'drive')) for (let i = 0; i < PLACES.length; i++) {
      const p = PLACES[i]; if ((save.fernPlaces || 0) >> i & 1 || Math.hypot(d - p[1], s - p[2]) > p[3]) continue;
      save.fernPlaces = (save.fernPlaces || 0) | 1 << i; store(save); toast(p[0], ones(save.fernPlaces) + ' of ' + PLACES.length + ' places of Fernwood', 3400); break;
    }
    if (!foot) return;
    const run = Math.hypot(P.vel.x, P.vel.z);
    if (P.grounded && near) {
      if (tarAt(d, s) < -0.4) {
        I.boost = 0; const k = Math.exp(-13 * dt); P.vel.x *= k; P.vel.z *= k;
        if (!tarSaid) { tarSaid = true; toast('Sticky!', 'Tar: slow steps, and it lets go at the edge', 3000); }
        if (run > 0.3 && (wade -= dt) < 0) { wade = 0.6; audio.squash(); }
      } else { if (tarAt(d, s) > 6) tarSaid = false; if (waterAt(d, s) < -0.4 && run > 0.6 && (wade -= dt) < 0) { wade = run > 6 ? 0.26 : 0.42; audio.splash(0.16 + 0.02 * Math.min(run, 10)); } }
    }
    // the mushrooms: whoever comes down on a cap goes up again, higher from a bigger one
    bounced -= dt;
    if (!P.grounded && P.vel.y < 0 && bounced < 0) for (const o of W.caps) {
      space.toLocal(w.copy(o.u)); const dx = P.pos.x - w.x, dz = P.pos.z - w.z, q = (dx * dx + dz * dz) / (o.R * o.R); if (q > 1.1) continue;
      const over = P.pos.y - 0.585 - (w.y - 0.3 * o.h * (1 - Math.sqrt(Math.max(0, 1 - q)))), reach = Math.max(0.45, -P.vel.y * dt * 1.6);
      if (over > 0.25 || over < -reach) continue;
      P.vel.y = clamp(13 + 0.7 * o.h, 14, 20); bounced = 0.2; audio.boing(); buzz(18); break;
    }
    // the golden shells
    S.finds.forEach((o, i) => {
      if ((save.fernShells || 0) >> i & 1 || o.u.distanceTo(u) > 2.4) return;
      save.fernShells = (save.fernShells || 0) | 1 << i; store(save); load(); const n = ones(save.fernShells), all = S.finds.length; audio.ring(523.25 * Math.pow(1.125, n - 1)); buzz([15, 40, 15]);
      if (n < all) toast('A golden fossil', n + ' of ' + all + ' · each one hides at a different place', 4200);
      else { toast('All five golden fossils!', 'Nobody knows Fernwood better than you', 6000); audio.pickup(4); S.herd.sing = 9; sound.sing(0.8); }
    });
    // the rare egg: it hatches when the duck comes to it
    if (!save.fernEgg && S.eggU.distanceTo(u) < 2.3) {
      save.fernEgg = 1; store(save); load(); S.baby.hop = 2; audio.pickup(2); audio.chirp(); buzz([20, 60, 20, 60, 40]);
      toast('The rare egg hatched!', 'It thinks you are its mother: it follows you all over Fernwood', 6500);
    }
    // the calm spots: stand still on the stone, and the view opens
    let at = null; if (near) for (const o of S.seats) if (o.u.distanceTo(u) < 2.6) at = o;
    const quiet = at && P.grounded && !I.go && Math.abs(I.x || 0) < 0.05 && !I.jump && run < 0.4; still = quiet ? still + dt : 0;
    if (still > 1.1 && !seat) {
      seat = at; space.toLocal(w.copy(at.to)); yaw0 = ctx.face(w.x, w.z); let more = '';
      if (at.id === 'lookout' && t - sang > 45) { sang = t; S.herd.sing = 13; S.show = 14; sound.sing(1); more = 'The great herd is singing · '; }
      toast('A calm spot', more + (touch() ? 'the camera button takes a photo' : 'C takes a photo') + ' · move to go on', more ? 6000 : 4200);
    }
    if (!quiet) seat = null;
  }
  // a wide view that drifts slowly from side to side
  let slow = 0;
  function look(dt) {
    calm = damp(calm, seat ? 1 : 0, seat ? 1.1 : 5, dt); if (seat) slow += dt; else if (calm < 0.01) slow = 0;
    const A = P.cam.aim; if (calm < 0.01 || A.k > 0) return;
    const far = Math.min(1, slow / 8); A.k = calm * calm * (3 - 2 * calm); A.yaw = yaw0 + 0.22 * Math.sin(slow * 0.13); A.pitch = -0.10; A.up = 2.2 + 1.2 * far; A.dist = 7 + 4 * far;
  }
  return { frame, look };
}

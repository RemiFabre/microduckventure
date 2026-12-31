// ============================================================================
// Fernwood in play (the world itself: src/world/space/fernwood.js): a new game starts in its clearing, a game left there
// comes back there, and the long-neck: walk up to it, hop on, ride it slowly through the ferns.
//   ctx: { P, player, space, save, store, audio, buzz, toast, toastLater, touch(), isMenu(), tp(U), hold(mode, yaw), face(x, z), wait(f), unlock(n), applyParts(),
//          showRide(), feathers(say), go (the menu's button) }
//   begin(fresh): once the page is ready (fresh: a new game); frame(I, dt): before the player moves; look(dt): after
//   everything that sets the camera's aim; visit(where): 'start', 'ride', 'rim', or one of GO's places
// ============================================================================
import * as THREE from 'three';
import { damp, clamp } from '../core/math.js';
import { createFernFinds } from './fern_finds.js';

// the places the Lab and the shortcuts lead to: [name, where to stand (d, s: fern_places.js), where to look]
const GO = {
  falls: ['The singing falls', -108, 346, -120, 411], lookout: ['The lookout over the falls', -104, 416, -130, 232], grove: ['The mushroom grove', -158, -138, -200, -182],
  canyon: ['The red canyon', 56, -194, 90, -260], tar: ['The tar pools', -262, 92, -290, 90], bones: ['The old bones', -64, -256, -80, -290], greattree: ['The great tree', -396, -62, -430, -70],
  trex: ['The T-rex', 205, -30, 249, -30], herd: ['The great herd', -120, 262, -130, 300],
};

const FERN = 'fernwood', LOOK = 2.8;   // LOOK: how long the long-neck looks up (s)
export function createFernGame(ctx) {
  const { P, player, space, save, store, audio, buzz, toast, touch } = ctx, W = space.fernwood;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3();
  let said = false, riding = false, k = 0, high = 0, edge = 0, wasHere = false, first = false;
  if (!W) return { frame() {}, look() {}, begin() {}, visit: () => '' };
  const finds = createFernFinds(ctx, W), long = W.long, car = long.car, here = () => !!space.world && space.world.id === FERN;

  function mount() {
    player.drive(car); riding = true; ctx.showRide(); audio.pickup(-2); audio.quack(0.5, 1); buzz([15, 40, 15]);
    toast('Up you go!', touch() ? 'Thumb steers · LOOK: it lifts its head, and you see far · the arrows top left step down' : 'Arrows steer · Space: it lifts its head, and you see far · key 1 steps down', 6000);
    if (!(save.drove || []).includes(car.id)) { save.drove = [...(save.drove || []), car.id]; store(save); space.driven = new Set(save.drove); ctx.toastLater('A feather', 'First ride: the long-neck', 2600); ctx.feathers(true); }
  }
  // to a place of Fernwood, on foot (or on the long-neck's back)
  function visit(where) {
    const G = GO[where], U = G ? W.scene.place(G[1], G[2]) : where === 'rim' ? W.spots.rim : W.spots.start, to = G ? W.scene.place(G[3], G[4]) : where === 'rim' ? W.spots.lake : W.spots.view;
    long.goHome(); ctx.tp(v.copy(U).addScaledVector(up.copy(U).sub(W.world.c).normalize(), 60));
    ctx.wait(() => {
      if (!here()) return false;
      space.toLocal(v.copy(U)); player.place(v.x, v.z); space.toLocal(w.copy(to)); ctx.hold('walk', ctx.face(w.x, w.z)); P.cam.roll = 0;
      if (where === 'ride') mount();
      return true;
    });
    return G ? G[0] : where === 'rim' ? 'The smoking volcano' : where === 'ride' ? 'The long-neck' : 'Fernwood';
  }
  // on foot, with everything to travel on already found: Space is a jump here, and key 5 the way out
  function onFoot() { ctx.unlock(4); save.ride = 0; store(save); ctx.applyParts(); }

  // the page is ready, and nothing asks for the duck to be somewhere else
  function begin(fresh) {
    if (!fresh && !save.fern) return;
    if (!(save.places || []).includes(FERN)) save.places = [...(save.places || []), FERN];
    space.setFound([FERN]); first = fresh;
    if (fresh || !Array.isArray(save.atW) || save.atW[0] !== FERN) visit('start');   // (a game that noted its place here comes back to it: main.js, by tp())
  }
  ctx.go.addEventListener('click', () => {
    if (!first) return;
    first = false; onFoot(); save.fern = 1; store(save); ctx.feathers(false);
    toast('Fernwood', touch() ? 'Thumb in the circle, bottom left, to walk · go and say hello to the long-neck' : 'Arrows to walk, Shift runs · go and say hello to the long-neck', 8000);
    ctx.toastLater('Who lives here?', 'Come close to a creature: it joins your journal' + (touch() ? '' : ' (J)'), 4600);
  });

  function frame(I, dt) {
    if (ctx.isMenu()) return;
    const on = here(); finds.frame(I, dt, on);
    if (on !== !!save.fern && !first) { save.fern = on ? 1 : 0; store(save); }   // (a page loaded again comes back here)
    if (on && !wasHere && !P.veh) { v.copy(car.uPos).sub(W.world.c).normalize(); if (v.distanceTo(W.spots.home) * W.world.r > 150) long.goHome(); }   // it has walked back to its ferns
    wasHere = on;
    if (P.veh === car) {
      I.x *= 0.5;   // it takes its time to turn
      if (I.jump) { I.jump = 0; if (car.look < 0.4) { car.look = LOOK; audio.quack(0.42, 1); buzz(20); } }
      return;
    }
    if (riding) { riding = false; if (on) toast('On foot', touch() ? 'JUMP beside it to ride again' : 'Space beside it to ride again', 2000); }
    if (!on || P.mode !== 'walk' || P.size > 1.5) { said = false; return; }
    const d = car.pos.distanceTo(P.pos);
    if (d > 12) said = false;
    if (d > 5.4) return;
    if (!said) { said = true; toast('The long-neck', touch() ? 'JUMP to hop on its back' : 'Space to hop on its back', 3200); }
    if (I.jump) { I.jump = 0; mount(); }
  }
  // on its back the view is from behind and above the rider, over the ferns; higher while the long-neck looks up
  function look(dt) { ride(dt); finds.look(dt); }
  function ride(dt) {
    const on = P.veh === car, A = P.cam.aim; k = clamp(k + (on ? 1.6 : -2.4) * dt, 0, 1); high = damp(high, on && car.look > 0.3 ? 1 : 0, 2.5, dt);
    // on foot at the crater's edge, facing the lake: the view from above the duck, down over the edge
    let e = 0;
    if (P.mode === 'walk' && P.size < 1.5 && here()) {
      const d = space.toLocal(v.copy(W.spots.rim)).distanceTo(P.pos);
      if (d < 30) { space.toLocal(w.copy(W.spots.lake)).sub(P.pos); w.y = 0; w.normalize(); e = clamp((30 - d) / 15, 0, 1) * clamp((w.x * Math.sin(P.cam.yaw) - w.z * Math.cos(P.cam.yaw) - 0.2) / 0.5, 0, 1); }
    }
    edge = damp(edge, e, 3, dt);
    if (k <= 0 && edge > 0.01 && !(A.k > 0)) { A.k = edge; A.yaw = P.cam.yaw; A.pitch = -0.27; A.up = 3.4; A.dist = 5; return; }
    if (k <= 0 || A.k > 0) return;
    A.k = k * k * (3 - 2 * k); A.yaw = P.cam.yaw; A.pitch = -0.13 - 0.05 * high; A.up = 6.3 + 3.4 * high; A.dist = 11 + 2 * high;
  }
  return { frame, look, begin, visit(where) { onFoot(); return visit(where === 'ride' && P.size > 1.5 ? 'start' : where); } };   // (a giant is too big to ride)
}

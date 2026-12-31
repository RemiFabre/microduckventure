// The saved games on the first screen: one card per game, the game in play first, each with a small picture of its
// duck, and the Save button. What is kept, and where, is saves.js's business.
import * as THREE from 'three';
import { sin, cos, max, PI } from '../core/math.js';

const PIC = 96, PIC_CHARS = 5000;   // the picture: 96 x 96, at most 5000 characters as a data URL

/**
 * Takes the picture: one frame of the real pipeline seen by a small camera in front of the duck, cropped from the
 * canvas, then the player's own view again. All in one task, so the browser never shows the other view. It costs two
 * frames: only at moments when nobody steers (the menu opens, the way out of the room).
 */
export function createPortrait({ gl, scene, camera, camU, duck, P, G, floor, views }) {   // (views(c): what is drawn only where the player looks, made ready for camera c)
  const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 6000), at = new THREE.Vector3(), dir = new THREE.Vector3(), uCam = new THREE.Vector3(), low = new THREE.Vector3();
  const cv = document.createElement('canvas'); cv.width = cv.height = PIC;
  const c2 = cv.getContext('2d');
  const see = (c) => {   // the camera as the shaders want it (sea.js does the same for the player's)
    const e = c.matrixWorld.elements, th = Math.tan(c.fov * PI / 360);
    camU.uCR.value.set(e[0], e[1], e[2]).multiplyScalar(th * c.aspect); camU.uCU.value.set(e[4], e[5], e[6]).multiplyScalar(th); camU.uCF.value.set(-e[8], -e[9], -e[10]);
  };
  return function portrait() {
    const S = P.size, fx = gl.fx, was = [fx.blur, fx.flash, fx.vignette, fx.veil], cw = gl.renderer.domElement.width, ch = gl.renderer.domElement.height, side = Math.min(cw, ch); // (the canvas: the picture at its full size)
    uCam.copy(G.uCam.value);
    try {
      duck.root.updateMatrixWorld(true);
      duck.joints.head_roll.node.getWorldPosition(at); low.setFromMatrixPosition(duck.model.matrixWorld); at.lerp(low, 0.4);
      const a = P.yaw + 0.55;   // a little to one side of its beak
      dir.set(sin(a), 0.22, -cos(a)).normalize();
      cam.position.copy(at).addScaledVector(dir, 2.35 * S); cam.position.y = max(cam.position.y, floor(cam.position.x, cam.position.z) + 0.35 * S);
      if (at.y < 0 && cam.position.y > -0.3) cam.position.y = -0.3;   // a duck under water is seen from under water
      cam.fov = 2 * Math.atan(Math.tan(17 * PI / 180) * ch / side) * 180 / PI; cam.aspect = cw / ch; cam.near = 0.1 * S; cam.far = camera.far;
      cam.lookAt(at); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      G.uCam.value.copy(cam.position); see(cam); fx.blur = 0; fx.flash = 0; fx.vignette = 0; fx.veil = 0; // (the menu's veil is drawn by the game: not on the picture)
      if (views) views(cam);
      gl.frame(scene, cam);
      c2.imageSmoothingQuality = 'high';
      c2.drawImage(gl.renderer.domElement, (cw - side) / 2, (ch - side) / 2, side, side, 0, 0, PIC, PIC);
    } finally {
      G.uCam.value.copy(uCam); see(camera); [fx.blur, fx.flash, fx.vignette, fx.veil] = was;
      if (views) views(camera);
      gl.frame(scene, camera);
    }
    for (const q of [0.7, 0.55, 0.4, 0.25]) { const url = cv.toDataURL('image/jpeg', q); if (url.length <= PIC_CHARS) return url; }
    return null;
  };
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const count = (n, one) => n + ' ' + one + (n > 1 ? 's' : '');
const FULL = '% games are saved, and that is the most. Which one should the new game replace?';
const NO_ROOM_NEW = 'The storage of this browser is full. Which game should the new one replace?';
const NO_ROOM = 'The storage of this browser is full. Delete a game, then try again.';
const AUTO = 'Each game saves by itself';

export function createSlots({ $, saves, parts, act }) {
  let sayT = 0;
  const say = (text, good) => { const e = $('slotsSay'); e.textContent = text; e.classList.toggle('good', !!good); };
  // a button that asks once, in place
  const twice = (b, sure, fn) => { const txt = b.textContent; let t = 0; b.onclick = () => { if (t) { clearTimeout(t); fn(); return; } b.textContent = sure; b.classList.add('sure'); t = setTimeout(() => { t = 0; b.textContent = txt; b.classList.remove('sure'); }, 4000); }; };
  const leaveFor = (ask, isNew) => { act.save(); if (ask()) act.reload(); else panel(isNew ? NO_ROOM_NEW : NO_ROOM, isNew); };

  function card(g, kind) {   // kind: 'now' (the game in play), 'other', 'replace', 'delete'
    const row = el('div', 'game' + (kind === 'now' ? ' now' : '')), pic = el(g.pic ? 'img' : 'i'), text = el('span'), btns = el('div', 'pills');
    if (g.pic) { pic.src = g.pic; pic.alt = ''; } else pic.style.background = g.coat[1] ? `linear-gradient(135deg, ${g.coat[0]} 55%, ${g.coat[1]} 55%)` : g.coat[0];
    const n = parts.filter((p) => g.got[p.id]).length, mine = saves.mine();
    if (kind === 'now') text.append(el('em', '', mine ? 'This game' : 'Open in another tab'));
    text.append(el('b', '', n ? `${n} of ${parts.length} found` : 'Nothing found yet'));
    const found = [g.rings ? count(g.rings, 'ring') : '', g.feathers ? count(g.feathers, 'feather') : '', g.noPaint ? 'without its hand paint' : ''].filter(Boolean).join(' · ');
    if (found) text.append(el('small', '', found));
    if (g.played) text.append(el('small', '', 'last played ' + saves.when(g.played)));
    const add = (label, cls) => { const b = el('button', cls, label); btns.append(b); return b; };
    if (kind === 'now') add('Continue').onclick = () => (saves.mine() ? act.go() : act.reload());
    else if (kind === 'replace') twice(add('Replace'), 'Replace?', () => leaveFor(() => saves.requestNew(g.id), true));
    else {
      if (kind === 'other') add('Continue').onclick = () => leaveFor(() => saves.requestResume(g.id));
      const del = add('×', 'del'); del.setAttribute('aria-label', 'Delete this game');
      twice(del, 'Delete?', () => { saves.remove(g.id); render(); if (kind === 'delete') { if (saves.list().length) panel(NO_ROOM); else $('games').classList.remove('on'); } });
    }
    row.append(pic, text, btns); return row;
  }
  function render() {
    const now = saves.current(act.started()), others = saves.list(), box = $('slots'), top = box.scrollTop;
    box.replaceChildren(...(now ? [card(now, 'now')] : []), ...others.map((g) => card(g, 'other')));
    box.scrollTop = top; box.style.display = now || others.length ? '' : 'none';
    clearTimeout(sayT); say(AUTO); $('saveBtn').style.display = now || act.started() ? '' : 'none';
  }
  function panel(note, replace) {
    $('gamesSay').textContent = note; $('gamesList').replaceChildren(...saves.list().map((g) => card(g, replace ? 'replace' : 'delete')));
    $('games').classList.add('on');
  }
  $('gamesClose').onclick = () => $('games').classList.remove('on');
  $('newBtn').onclick = () => { if (saves.needsSlot()) panel(FULL.replace('%', saves.MAX), true); else leaveFor(() => saves.requestNew(), true); };
  $('saveBtn').onclick = () => {
    act.snap(); const ok = act.save(true); render();
    say(ok ? 'Saved ' + saves.when(new Date()) + (saves.hasStorage ? '' : ', until this page is closed') : saves.mine() ? 'Not saved: the storage of this browser is full' : 'Not saved: another tab has opened another game', ok);
    sayT = setTimeout(() => say(AUTO), 8000);
  };
  let tickT = 0;
  return {
    render,
    /** After a request that could not be done (saves.begin's reason). */
    failed(res) { panel(res.reason === 'gone' ? 'That game is not there any more.' : res.reason === 'full' ? FULL.replace('%', saves.MAX) : res.kind === 'new' ? NO_ROOM_NEW : NO_ROOM, res.kind === 'new'); },
    /** A quiet "Saved" for a second and a half, when the game has just saved a find by itself. */
    tick() { const e = $('savedTick'); e.classList.add('on'); clearTimeout(tickT); tickT = setTimeout(() => e.classList.remove('on'), 1500); },
  };
}

// The duck's look: zone colours, coat, paint, accessories. One piece of code dresses the duck in the petting room
// (full: shell fur you can comb) and in the adventure (lite: no fur shells, the coat as colour plus a soft rim).
//
//   import { lookStore, applyLook } from './petting/look.js';
//   const dress = applyLook(duck, lookStore.get(), { lite: true, renderer });
//   dress.update(dt, t)            // optional: accessories that dangle or spin
//   dress.setLook(look)            // after a change
//   dress.dispose()
//
// Saved under `duckventure.look.v1` (small JSON) and `duckventure.paint.v1` (the paint atlas as PNG strips, on its
// own key so a full storage never loses the rest of the look).
import * as THREE from 'three';
import { FurCoat } from './fur.js';
import { PAINT_GLSL, paintGroupUniforms, paintGroupOf, paintFor, VOXEL, PAINT_VERSION, PATTERN_GLSL, PATTERNS } from './paint.js';
import { ACCESSORIES, ACCESSORY_IDS, SLOTS } from './accessories.js';
import { sget, sset, hasStorage } from '../core/store.js';
import { FACE_PLATE } from './data/face_plate.js';

export const LOOK_KEY = 'duckventure.look.v1', PAINT_KEY = 'duckventure.paint.v1';
const KEPT_LOOK = 'duckventure.kept.look.v1', KEPT_PAINT = 'duckventure.kept.paint.v1';     // the player's own last duck, kept when a random one replaces it
/** The room's sixteen colours (paint, coats, parts). */
export const PALETTE = ['#f2c230', '#ffffff', '#1d1f26', '#e8283c', '#ff7a1a', '#ff8fb1', '#b36bff', '#2b6cff', '#22c1dc', '#2fbf6b', '#8a5a3c', '#9aa3ad',
  '#ff2fa3', '#b6ee2e', '#8fd3ff', '#22308f', '#ffe9a0'];        // magenta, lime, sky blue, navy, candle (magenta and lime are bonus colours, won in the adventure; candle comes with the Light gem)
export const ZONES = ['shell', 'beak', 'feet', 'eyes', 'parts'];
const NODES = ['trunk_base', 'yaw2roll', 'hip_l', 'upper_leg_left', 'leg', 'ankle_left', 'neck', 'neck_pitch', 'yaw_roll_motion', 'jaw_soft',
  'bearing_roll', 'hip_l_2', 'upper_leg_right', 'leg_2', 'ankle_right'];
/** The rigid body a mesh belongs to (its own name, or the first named ancestor). */
export function nodeOf(mesh) {
  if (mesh.userData.node) return mesh.userData.node;
  for (let o = mesh; o; o = o.parent) if (NODES.includes(o.name)) return (mesh.userData.node = o.name);
  return (mesh.userData.node = mesh.parent ? mesh.parent.name : mesh.name);
}

export function defaultLook() {
  return {
    v: 1,
    colors: { shell: null, beak: null, feet: null, eyes: null, parts: null },   // null = the real robot's colour
    // kind: 'none' | 'plush' | 'feather'; pattern: 'none' | 'spots' | 'stripes' | 'patches', drawn in color2
    coat: { kind: 'plush', length: 0.45, fluff: 0.5, color: '#f2c230', pattern: 'none', color2: '#ffffff' },
    accessories: [],                                                              // ids from accessories.js, one per slot
    paintRev: 0,
    mine: false,                                                                  // true once the player has changed this duck in the room
  };
}
function clean(look) {
  const d = defaultLook(); if (!look || typeof look !== 'object' || look.v !== 1) return d;
  const hex = (x) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : null);
  for (const z of ZONES) d.colors[z] = hex(look.colors && look.colors[z]);
  const c = look.coat || {};
  d.coat = { kind: ['none', 'plush', 'feather'].includes(c.kind) ? c.kind : 'plush', length: Math.max(0, Math.min(1, +c.length || 0)), fluff: Math.max(0, Math.min(1, c.fluff === undefined ? 0.5 : +c.fluff || 0)), color: hex(c.color) || d.coat.color,
    pattern: PATTERNS.includes(c.pattern) ? c.pattern : 'none', color2: hex(c.color2) || d.coat.color2 };
  const seen = new Set();
  d.accessories = (Array.isArray(look.accessories) ? look.accessories : []).filter((id) => ACCESSORIES[id] && !seen.has(ACCESSORIES[id].slot) && seen.add(ACCESSORIES[id].slot));
  d.paintRev = +look.paintRev || 0; d.mine = !!look.mine;
  return d;
}

// ---- a random duck: a new game starts with one, and the room's dice makes another
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16 & 255) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255; };
/** @param before the duck it replaces (its coat colour is not drawn again), @param rnd a 0..1 source */
export function randomLook(before = null, rnd = Math.random, ok = () => true) {
  const pick = (a) => a[Math.min(a.length - 1, Math.floor(rnd() * a.length))], chance = (p) => rnd() < p, range = (a, b) => a + (b - a) * rnd();
  const l = defaultLook(), was = before && before.coat ? before.coat.color : null;
  const cols = PALETTE.filter((c) => ok('colour', c)), pats = ['spots', 'stripes', 'patches', 'tiger', 'zigzag'].filter((p) => ok('pattern', p));
  l.coat.color = pick(cols.filter((c) => c !== was));
  const k = rnd(); l.coat.kind = k < 0.50 ? 'plush' : k < 0.93 ? 'feather' : 'none';
  l.coat.length = range(0.25, 0.95); l.coat.fluff = range(0.1, 1);
  const p = rnd(); l.coat.pattern = p < 0.36 || !pats.length ? 'none' : pats[Math.min(pats.length - 1, Math.floor((p - 0.36) / 0.64 * pats.length))];
  // the pattern's colour: of four draws, the one that stands out most on the coat
  let far = -1; for (let i = 0; i < 4; i++) { const c = pick(cols), d = Math.abs(lum(c) - lum(l.coat.color)) + (c === l.coat.color ? -1 : 0); if (d > far) { far = d; l.coat.color2 = c; } }
  // now and then a beak, feet, an eye ring or the grey parts in a colour of their own; a bare duck gets a coloured shell
  if (chance(0.30)) { l.colors.beak = pick(cols); if (chance(0.7)) l.colors.feet = l.colors.beak; }
  else if (chance(0.15)) l.colors.feet = pick(cols);
  if (chance(0.25)) l.colors.eyes = pick(cols);
  if (chance(0.12)) l.colors.parts = pick(cols);
  if (l.coat.kind === 'none' && chance(0.85)) l.colors.shell = l.coat.color;
  for (const [slot, odds] of [['hat', 0.62], ['face', 0.36], ['neck', 0.46]]) if (chance(odds)) { const ids = ACCESSORY_IDS.filter((id) => ACCESSORIES[id].slot === slot && ok('accessory', id)); if (ids.length) l.accessories.push(pick(ids)); }
  return l;
}

export const UNLOCKS = [
  { kind: 'accessory', id: 'halo', at: 1 }, { kind: 'colour', id: '#ff2fa3', at: 3, label: 'Magenta' },
  { kind: 'pattern', id: 'tiger', at: 5, label: 'Tiger' }, { kind: 'accessory', id: 'propeller', at: 8 },
  { kind: 'colour', id: '#b6ee2e', at: 11, label: 'Lime' }, { kind: 'pattern', id: 'zigzag', at: 14, label: 'Zigzag' },
  { kind: 'accessory', id: 'antennae', at: 17 }, { kind: 'accessory', id: 'crown', at: 20 },
  // won with a gem, not with finds (gem: its id, gemName: as the gem list names it)
  { kind: 'accessory', id: 'lantern', gem: 'light', gemName: 'Light' }, { kind: 'colour', id: '#ffe9a0', label: 'Candle', gem: 'light', gemName: 'Light' },
  // won with Lake Wampo's secret (src/game/secret.js), told to the store as if it were a gem the game only has once
  // it is found: so it stays hidden in the room until then (a secret, never named before)
  { kind: 'accessory', id: 'dogears', gem: 'wampoEars', gemName: "Lake Wampo's secret" },
];
const rewards = { found: null, total: 40, noun: ['treasure', 'treasures'], how: '', fresh: new Set(), gems: {}, inGame: {} };
const byGem = (u) => !!u.gem, byFinds = (u) => !u.gem;
const rewardKey = (kind, id) => kind + ':' + String(id).toLowerCase();
const need = (u) => (u.gem ? (rewards.gems[u.gem] ? 0 : Infinity) : Math.max(1, Math.min(rewards.total, Math.round(u.at * rewards.total / 40))));
const describe = (u) => ({ id: u.id, kind: u.kind, label: u.label || (ACCESSORIES[u.id] && ACCESSORIES[u.id].label) || u.id, at: need(u), left: u.gem ? 0 : Math.max(0, need(u) - (rewards.found || 0)), gem: u.gemName || null, hidden: !!u.gem && !rewards.inGame[u.gem] });

const store = {
  get(k) { const v = sget(k); return v === null || v === '' ? null : v; },
  set(k, v) { if (!hasStorage && v.length > 1500000) return false; sset(k, v); return true; },     // a window's name is no place for megabytes
  del(k) { if (hasStorage) { try { localStorage.removeItem(k); return; } catch {} } if (sget(k)) sset(k, ''); },
};
let current = null; const subs = new Set();
const storePaint = (strips) => { if (!strips) { store.del(PAINT_KEY); return true; } return store.set(PAINT_KEY, JSON.stringify({ v: PAINT_VERSION, strips })); };
export const lookStore = {
  get() { if (!current) { let raw = null; try { raw = JSON.parse(store.get(LOOK_KEY)); } catch {} current = clean(raw); } return current; },
  /** Replaces the look, saves it, and tells the subscribers. */
  set(look) { current = clean(look); store.set(LOOK_KEY, JSON.stringify(current)); for (const fn of subs) fn(current); return current; },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  /** Saves the paint atlas of this renderer at once. It holds a frame (read-back and encoding): for the way out. */
  savePaint(renderer) { return storePaint(paintFor(renderer).toSaved()); },
  /**
   * The same without holding a frame (nextFrame: () => Promise that resolves at the next frame). Resolves true when
   * stored, false when the paint changed meanwhile: call it again later.
   */
  async savePaintAsync(renderer, nextFrame) { const strips = await paintFor(renderer).toSavedAsync(nextFrame); return strips === undefined ? false : storePaint(strips); },
  /** Loads the saved paint into this renderer's atlas (once per renderer). Resolves when it shows. */
  loadPaint(renderer) {
    const vol = paintFor(renderer); if (vol.loaded) return vol.loaded;
    let saved = null; try { saved = JSON.parse(store.get(PAINT_KEY)); } catch {}
    return (vol.loaded = saved && (saved.v === 1 || saved.v === PAINT_VERSION) ? vol.fromSaved(saved) : Promise.resolve(false));
  },
  reset() { store.del(LOOK_KEY); store.del(PAINT_KEY); current = null; for (const fn of subs) fn(lookStore.get()); },
  /**
   * A random duck in place of the current one, saved, subscribers told. The hand paint is wiped (in storage, and in
   * this renderer's atlas when one is given). If the duck it replaces is the player's own work (changed in the room),
   * that duck is kept, paint included, and `restoreKept` brings it back: a new game never destroys a painted duck.
   * The room must save its pending paint first (it does, in its own dice button).
   */
  randomize(renderer = null) {
    const before = lookStore.get();
    if (before.mine) { store.set(KEPT_LOOK, JSON.stringify(before)); const paint = store.get(PAINT_KEY); if (!paint || !store.set(KEPT_PAINT, paint)) store.del(KEPT_PAINT); }
    store.del(PAINT_KEY);
    if (renderer) { const vol = paintFor(renderer); vol.forget(); if (!vol.empty) vol.clear(); vol.loaded = Promise.resolve(false); }
    return lookStore.set(randomLook(before, Math.random, (kind, id) => !lookStore.locked(kind, id)));
  },
  /**
   * The game says how many things the player has found in this game: call it at load and at each change.
   * opts.total: how many there are in all (the steps of UNLOCKS are written for 40 and scale to it);
   * opts.noun: [one, several], what a find is called in the room ("3 more feathers").
   * opts.how: where finds come from, a few words the room adds in brackets when a locked look is tapped.
   * Returns the items this call unlocked, for a toast: [{ id, kind, label, at }]. The first call only sets the
   * starting point and returns [].
   */
  setFound(n, opts = {}) {
    const was = rewards.found; n = Math.max(0, Math.floor(+n || 0));
    if (opts.total > 0) rewards.total = Math.floor(opts.total);
    if (Array.isArray(opts.noun) && opts.noun.length > 1) rewards.noun = [String(opts.noun[0]), String(opts.noun[1])];
    if (typeof opts.how === 'string') rewards.how = opts.how;
    else if (rewards.noun[0] === 'feather' && !rewards.how) rewards.how = 'ring trails, new worlds, first drives';      // the adventure's feathers
    rewards.found = n;
    if (was === null) return [];
    if (n < was) { rewards.fresh.clear(); return []; }                 // another game: nothing to announce
    const news = UNLOCKS.filter((u) => byFinds(u) && need(u) > was && need(u) <= n);
    for (const u of news) rewards.fresh.add(rewardKey(u.kind, u.id));
    return news.map(describe);
  },
  /**
   * The game says which gems the player holds ({ id: 1 }) and which the game has (ids): call it at load and at each
   * new gem. The looks of a gem the game does not have are hidden. Returns the looks this call unlocked, as setFound
   * does; the first call returns [].
   */
  setGems(got = {}, ids = []) {
    const was = rewards.gems, first = !rewards.gemsSet; rewards.gemsSet = true;
    rewards.gems = { ...got }; rewards.inGame = Object.fromEntries(ids.map((id) => [id, 1]));
    const news = first ? [] : UNLOCKS.filter((u) => byGem(u) && !was[u.gem] && rewards.gems[u.gem]);
    for (const u of news) rewards.fresh.add(rewardKey(u.kind, u.id));
    return news.map(describe);
  },
  /** null while nothing is locked (the game does not count), else { n, total, noun, how, next } (next: nextUnlock()). */
  rewards() { return rewards.found === null ? null : { n: rewards.found, total: rewards.total, noun: rewards.noun, how: rewards.how, next: lookStore.nextUnlock() }; },
  /** null when the item can be used, else { label, at, left }: `left` more finds are needed. */
  locked(kind, id) {
    const k = rewardKey(kind, id), u = UNLOCKS.find((x) => rewardKey(x.kind, x.id) === k);
    if (u && u.gem) return rewards.gems[u.gem] && rewards.inGame[u.gem] ? null : describe(u);   // (a gem's look: hidden until the game has that gem)
    if (rewards.found === null) return null;
    return u && need(u) > rewards.found ? describe(u) : null;
  },
  /** The next thing to unlock: { id, kind, label, at, left }, or null when nothing is left (or nothing is locked). */
  nextUnlock() { if (rewards.found === null) return null; const u = UNLOCKS.find((x) => byFinds(x) && need(x) > rewards.found); return u ? describe(u) : null; },
  /** The items unlocked since the room was last opened (the room shows them as new, then calls seenFresh). */
  fresh() { return UNLOCKS.filter((u) => rewards.fresh.has(rewardKey(u.kind, u.id))).map(describe); },
  seenFresh() { rewards.fresh.clear(); },
  /** True when a duck of the player's own is kept aside. */
  hasKept() { return !!store.get(KEPT_LOOK); },
  /** Brings the kept duck back (the current one, if it is the player's own, takes its place aside). Resolves when its paint shows. */
  restoreKept(renderer = null) {
    let kept = null; try { kept = JSON.parse(store.get(KEPT_LOOK)); } catch {}
    if (!kept) return Promise.resolve(false);
    const paint = store.get(KEPT_PAINT), now = lookStore.get(), nowPaint = store.get(PAINT_KEY);
    if (now.mine) { store.set(KEPT_LOOK, JSON.stringify(now)); if (!nowPaint || !store.set(KEPT_PAINT, nowPaint)) store.del(KEPT_PAINT); } else { store.del(KEPT_LOOK); store.del(KEPT_PAINT); }
    if (paint) store.set(PAINT_KEY, paint); else store.del(PAINT_KEY);
    let shown = Promise.resolve(true);
    if (renderer) { const vol = paintFor(renderer); vol.forget(); vol.loaded = null; if (paint) shown = lookStore.loadPaint(renderer); else { if (!vol.empty) vol.clear(); vol.loaded = Promise.resolve(false); } }
    lookStore.set(kept);
    return shown;
  },
};

// ---- material patch: zone colour, paint and (lite) coat rim on the duck's standard materials
const VERT_DECL = /* glsl */`
attribute float aPG;
uniform vec3 uPBoxA[7]; uniform vec3 uPDimA[7]; uniform vec4 uPAtlasA[7];
varying vec3 vPG; varying vec3 vPDim; varying vec4 vPAtlas;`;
const VERT_MAIN = /* glsl */`
{ int pg = int(aPG + 0.5); vPG = (position - uPBoxA[pg]) * ${(1 / VOXEL).toFixed(4)}; vPDim = uPDimA[pg]; vPAtlas = uPAtlasA[pg]; }`;
const FRAG_DECL = /* glsl */`
varying vec3 vPG; varying vec3 vPDim; varying vec4 vPAtlas;
uniform vec4 uZoneColor; uniform vec4 uFuzz;
${PAINT_GLSL}
${PATTERN_GLSL}`;
const FRAG_COLOR = /* glsl */`
diffuseColor.rgb = mix(diffuseColor.rgb, uZoneColor.rgb, uZoneColor.a);
diffuseColor.rgb = mix(diffuseColor.rgb, uPattern.rgb, coatPattern(vPG));
diffuseColor.rgb = paintOver(diffuseColor.rgb, paintAt(vPG, vPDim, vPAtlas));`;
const FRAG_FUZZ = /* glsl */`
outgoingLight += diffuseColor.rgb * uFuzz.rgb * (uFuzz.a * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.2));`;

function patchMaterial(material, shared) {
  if (material.userData.look) return material.userData.look;
  const u = { uZoneColor: { value: new THREE.Vector4(1, 1, 1, 0) }, uFuzz: { value: new THREE.Vector4(1, 1, 1, 0) }, uPattern: { value: new THREE.Vector4(1, 1, 1, 0) } };
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    Object.assign(shader.uniforms, shared, u);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_DECL).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_DECL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
      .replace('#include <opaque_fragment>', FRAG_FUZZ + '\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|duck-look-2'; };
  material.needsUpdate = true;
  return (material.userData.look = { u, roughness: material.roughness, restore() { material.onBeforeCompile = prev; material.customProgramCacheKey = prevKey; material.roughness = this.roughness; material.needsUpdate = true; delete material.userData.look; } });
}

// ---- the face: the robot's flat plate around the camera. In the light asset it came out crushed (dents and dark
// wedges); this draws it flat again, from outlines measured on the robot's own part (data/face_plate.js), a hair in
// front of the old one. It is a mesh of the duck like the others: same material, takes paint, can be picked.
function ensureFacePlate(duck) {
  const ud = duck.userData || (duck.userData = {});
  if (ud.facePlate !== undefined) return ud.facePlate;
  ud.facePlate = null;
  const src = duck.meshes.find((m) => m.userData.zone === 'parts' && nodeOf(m) === 'jaw_soft');
  if (!src || !src.geometry.attributes.color) return null;
  const mm = 0.001, F = FACE_PLATE, LIFT = 0.0003, z0 = F.z * mm - LIFT, deep = z0 + F.thick * mm;
  const ring = (a) => { const pts = []; for (let i = 0; i < a.length; i += 2) pts.push(new THREE.Vector2(a[i] * mm, a[i + 1] * mm)); return pts; };
  const shape = new THREE.Shape(ring(F.outer)); for (const h of F.holes) shape.holes.push(new THREE.Path(ring(h)));
  const slab = new THREE.ExtrudeGeometry(shape, { depth: F.thick * mm, bevelEnabled: false, curveSegments: 1 }); slab.translate(0, 0, z0);
  const P = [], C = [], N = [];
  // the plate's own grey: read on the old plate (its lowest corner, far from the lens)
  const sp = src.geometry.attributes.position, sc = src.geometry.attributes.color, grey = [0.675, 0.639, 0.604];
  let best = Infinity; for (let i = 0; i < sp.count; i++) { const d = Math.abs(sp.getZ(i) - F.z * mm) + (Math.hypot(sp.getX(i) - 0.0155, sp.getY(i)) < 0.02 ? 1 : 0); if (d < best) { best = d; grey[0] = sc.getX(i); grey[1] = sc.getY(i); grey[2] = sc.getZ(i); } }
  const sl = slab.index ? slab.toNonIndexed() : slab, a = sl.attributes.position, n = sl.attributes.normal;
  for (let i = 0; i < a.count; i++) { P.push(a.getX(i), a.getY(i), a.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(grey[0], grey[1], grey[2]); }
  // what shows through the slot and the screw holes: the dark inside of the head, not its lit shell (the lens keeps its hole)
  for (const h of F.holes.slice(1)) {
    const g = new THREE.ShapeGeometry(new THREE.Shape(ring(h)), 1), q = g.attributes.position, I = g.index.array;
    for (let t = 0; t < I.length; t += 3) for (const k of [I[t], I[t + 2], I[t + 1]]) { P.push(q.getX(k), q.getY(k), deep); N.push(0, 0, -1); C.push(0.03, 0.03, 0.035); }
    g.dispose();
  }
  slab.dispose(); if (sl !== slab) sl.dispose();
  const geo = new THREE.BufferGeometry(), count = P.length / 3, cs = sc.itemSize;
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3));
  const col = new Float32Array(count * cs); for (let i = 0; i < count; i++) { col[i * cs] = C[3 * i]; col[i * cs + 1] = C[3 * i + 1]; col[i * cs + 2] = C[3 * i + 2]; if (cs > 3) col[i * cs + 3] = 1; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, cs));
  geo.setIndex(new THREE.BufferAttribute(Uint16Array.from({ length: count }, (_, i) => i), 1));
  const mesh = new THREE.Mesh(geo, src.material);
  mesh.name = 'face_plate'; mesh.userData.zone = 'parts'; mesh.frustumCulled = src.frustumCulled; mesh.castShadow = src.castShadow; mesh.receiveShadow = src.receiveShadow;
  mesh.layers.mask = src.layers.mask; mesh.renderOrder = src.renderOrder;
  mesh.position.copy(src.position); mesh.quaternion.copy(src.quaternion); mesh.scale.copy(src.scale);
  src.parent.add(mesh); duck.meshes.push(mesh);
  return (ud.facePlate = mesh);
}

// ---- anchors for accessories: frames with +Y up and +Z towards the beak, measured on the model
function buildAnchors(duck) {
  if (duck.userData && duck.userData.anchors) return duck.userData.anchors;
  const J = duck.joints, head = J.head_roll.node, root = duck.model || duck.root;
  root.updateWorldMatrix(true, true);
  const shell = duck.meshes.find((m) => m.userData.zone === 'shell' && nodeOf(m) === 'jaw_soft');
  const eyes = duck.meshes.find((m) => m.userData.zone === 'eyes');
  // the top of the head over its middle (head frame: x up, y left, z towards the back): the highest point of the
  // shell on the vertical line through (y = 0, z = zc)
  const sg = shell.userData.pickGeometry || shell.geometry, P = sg.attributes.position.array, I = sg.index.array;
  let top = -Infinity; const yc = 0, zc = -0.024;
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
    const d = (P[b + 2] - P[c + 2]) * (P[a + 1] - P[c + 1]) + (P[c + 1] - P[b + 1]) * (P[a + 2] - P[c + 2]);
    if (Math.abs(d) < 1e-14) continue;
    const l1 = ((P[b + 2] - P[c + 2]) * (yc - P[c + 1]) + (P[c + 1] - P[b + 1]) * (zc - P[c + 2])) / d;
    const l2 = ((P[c + 2] - P[a + 2]) * (yc - P[c + 1]) + (P[a + 1] - P[c + 1]) * (zc - P[c + 2])) / d, l3 = 1 - l1 - l2;
    if (l1 < 0 || l2 < 0 || l3 < 0) continue;
    const x = l1 * P[a] + l2 * P[b] + l3 * P[c]; if (x > top) top = x;
  }
  if (!Number.isFinite(top)) { sg.computeBoundingBox(); top = sg.boundingBox.max.x; }
  const basis = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)));
  const mk = (parent, pos, quat) => { const g = new THREE.Group(); g.position.copy(pos); g.quaternion.copy(quat); parent.add(g); return g; };
  const crown = mk(head, new THREE.Vector3(top, 0, zc), basis);
  eyes.geometry.computeBoundingBox(); const eb = eyes.geometry.boundingBox;
  const eye = mk(head, new THREE.Vector3((eb.min.x + eb.max.x) / 2, (eb.min.y + eb.max.y) / 2, eb.min.z), basis);
  // the neck: two thirds up the neck link, upright in the standing pose
  const neckNode = J.neck_pitch.node, a = neckNode.getWorldPosition(new THREE.Vector3()), b = J.head_pitch.node.getWorldPosition(new THREE.Vector3());
  const wp = a.clone().lerp(b, 0.62), wq = root.getWorldQuaternion(new THREE.Quaternion());
  // sideways and front to back, the middle of the neck link itself at that height: the joints sit on the link's
  // left side (14.5 mm off), which hung the scarf and the bow tie beside the neck
  { const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), lp = wp.clone().applyMatrix4(inv), v = new THREE.Vector3();
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const m of duck.meshes) {
      if (nodeOf(m) !== 'neck') continue;
      const P = m.geometry.attributes.position; m.updateWorldMatrix(true, false);
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv); if (Math.abs(v.y - lp.y) < 0.005) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); } }
    }
    if (x1 > x0) { lp.x = (x0 + x1) / 2; lp.z = (z0 + z1) / 2; wp.copy(lp).applyMatrix4(root.matrixWorld); } }
  const neck = mk(neckNode, neckNode.worldToLocal(wp.clone()), neckNode.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq));
  const anchors = { crown, eye, neck, crownTop: top };
  (duck.userData || (duck.userData = {})).anchors = anchors;
  return anchors;
}

/**
 * Dresses a duck. opts: { lite, renderer, lightUniforms, tier, loadPaint = true, alphaToCoverage (full only: the
 * coat is drawn into a multisampled target) }
 * Returns { fur (full only), anchors, setLook(look), update(dt, t, joy), dispose() }.
 */
export function applyLook(duck, look, opts = {}) {
  const { lite = false, renderer = null, lightUniforms = null, tier = 0 } = opts;
  const vol = renderer ? paintFor(renderer) : null;
  const shared = { ...paintGroupUniforms(), uPaint: vol ? vol.uniform : { value: null }, uPaintOn: vol ? vol.on : { value: 0 } };
  delete shared.count;
  if (vol && opts.loadPaint !== false) lookStore.loadPaint(renderer);
  ensureFacePlate(duck);
  const patches = new Map();
  for (const mesh of duck.meshes) {
    const zone = mesh.userData.zone, g = paintGroupOf(nodeOf(mesh));
    for (const geo of new Set([mesh.geometry, mesh.userData.pickGeometry].filter(Boolean))) {
      if (!geo.attributes.aPG) geo.setAttribute('aPG', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(g), 1));
    }
    if (!patches.has(zone)) patches.set(zone, { material: mesh.material, patch: patchMaterial(mesh.material, shared) });
  }
  const anchors = buildAnchors(duck);
  const fur = lite ? null : new FurCoat(duck, { shells: [24, 16, 10][tier] || 16, maxEdge: [0.0034, 0.0040, 0.0052][tier] || 0.0040, lightUniforms, nodeOf,
    alphaToCoverage: !!opts.alphaToCoverage, paint: shared });
  const worn = new Map();                      // slot -> { id, group }
  const sway = { v: new THREE.Vector3(), s: new THREE.Vector3(), sv: new THREE.Vector3(), last: null, lastV: new THREE.Vector3(), tmp: new THREE.Vector3(), inv: new THREE.Matrix4() };
  const tmpC = new THREE.Color();
  let cur = null;

  const dress = {
    fur, anchors, lite,
    setLook(next) {
      cur = clean(next);
      const coatOn = cur.coat.kind !== 'none';
      for (const [zone, { material, patch }] of patches) {
        let hex = cur.colors[zone], fuzz = 0;
        if (zone === 'shell' && coatOn) { hex = cur.coat.color; fuzz = lite ? 0.55 : 0; }     // under the coat the shell takes its colour
        if (hex) { tmpC.set(hex); patch.u.uZoneColor.value.set(tmpC.r, tmpC.g, tmpC.b, 1); } else patch.u.uZoneColor.value.w = 0;
        patch.u.uFuzz.value.set(1.15, 1.1, 1.0, fuzz);
        if (zone === 'shell') { tmpC.set(cur.coat.color2); patch.u.uPattern.value.set(tmpC.r, tmpC.g, tmpC.b, Math.max(0, PATTERNS.indexOf(cur.coat.pattern))); } else patch.u.uPattern.value.w = 0;
        material.roughness = zone === 'shell' && coatOn ? 0.96 : patch.roughness;
      }
      if (fur) fur.setCoat(cur.coat);
      // accessories: one per slot
      const want = new Map(cur.accessories.map((id) => [ACCESSORIES[id].slot, id]));
      for (const slot of SLOTS) {
        const have = worn.get(slot), id = want.get(slot);
        if (have && have.id !== id) { have.group.parent.remove(have.group); have.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); worn.delete(slot); }
        if (id && !worn.has(slot)) { const def = ACCESSORIES[id], group = def.build(); group.name = 'acc_' + id; anchors[def.anchor].add(group); worn.set(slot, { id, group, def }); }
      }
      // a hat sits on the coat, not in it
      const lift = coatOn && !lite && fur ? fur.shared.uLength.value * 0.55 : 0;
      for (const w of worn.values()) if (w.def.anchor === 'crown') w.group.position.y = lift;
      return cur;
    },
    get look() { return cur; },
    /** Accessories that dangle or spin. sway: how the head is being thrown about. */
    update(dt, t = 0, joy = 0) {
      if (!worn.size) return;
      const head = duck.joints.head_roll.node; head.updateWorldMatrix(true, false);
      const p = sway.tmp.setFromMatrixPosition(head.matrixWorld);
      if (sway.last) {
        const h = Math.max(dt, 1e-4), vel = p.clone().sub(sway.last).divideScalar(h), acc = vel.clone().sub(sway.lastV).divideScalar(h); sway.lastV.copy(vel);
        const mag = Math.min(acc.length(), 40); acc.transformDirection(sway.inv.copy(anchors.crown.matrixWorld).invert()).multiplyScalar(0.03 * mag);
        sway.v.lerp(acc, Math.min(1, dt * 12));
      } else sway.last = new THREE.Vector3();
      sway.last.copy(p);
      for (const w of worn.values()) if (w.group.userData.update) w.group.userData.update(dt, t, sway.v, joy);
    },
    dispose() {
      if (fur) fur.dispose();
      for (const w of worn.values()) w.group.parent.remove(w.group);
      for (const { patch } of patches.values()) patch.restore();
    },
  };
  dress.setLook(look || lookStore.get());
  return dress;
}

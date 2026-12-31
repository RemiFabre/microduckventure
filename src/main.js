// ============================================================================
// MicroDuckventure: boot, the frame loop, and the glue between the worlds, the duck, the quest, the HUD and the room.
// ============================================================================
import * as THREE from 'three';
import { sget, sset } from './core/store.js';   // (first: it takes in what a link hands over before anything reads it)
import { pickQuality, createGL } from './core/gl.js';
import { browserName, measureRefresh, snapRefresh, recheckRefresh } from './core/quality.js';
import { G, lightUniforms, SUN0 } from './core/shaderlib.js';
import { createDayNight } from './game/daynight.js';
import { createFireflies } from './game/fireflies.js';
import { createLanterns } from './game/lanterns.js';
import { createNewYear } from './game/newyear.js';
import { createHeadLamp } from './game/headlamp.js';
import { createInput } from './core/input.js';
import { createAudio } from './core/audio.js';
import { makeNoiseTextures, chooseOrigin, terrain, O as TO, HALFW, wrapW, deltaW, setGround, pitDark, PIT } from './world/terrain.js';
import { createGems, GEMS } from './game/gems.js';
import { createLight } from './game/light.js';
import { createSecret } from './game/secret.js';
import { createPostcard } from './game/postcard.js';
import { createTricks } from './game/tricks.js';
import { createCreatures } from './game/creatures.js';
import { createSonar, SEA } from './game/sonar.js';
import { createJournal } from './game/journal.js';
import { createStorm } from './game/storm.js';
import { createDucklings } from './game/ducklings.js';
import { createNest } from './game/nest.js';
import { createSea } from './world/sea.js';
import { createSeaLife } from './world/sealife.js';
import { createFlora } from './sea/flora.js'; // sea pass
import { createMotes } from './sea/motes.js'; // sea pass
import { createSky } from './world/sky/index.js';
import { createLand } from './world/land/index.js';
import * as realWalk from './world/land/gait.js';
import { createSpace } from './world/space/index.js';
import { loadDuckAsset, createDuck, makePartIcon } from './duck/duck.js';
import { createPlayer, SPEED, GIANT, BOAT_CAM } from './game/player.js';
import { createQuest, PARTS } from './game/quest.js';
import { INV_KEY, INTRO_KEY } from './core/settings.js';
import { createIntro, INTRO_AWAY } from './game/intro.js';
import { saves } from './game/saves.js';
import { createPortrait, createSlots } from './game/slots.js';
import { createRings } from './game/rings.js';
import { createGuide } from './game/guide.js';
import { createSpray } from './game/spray.js';
import { createBoat } from './game/boat.js';
import { createRamps } from './game/ramps.js';
import { createLab } from './lab/index.js'; // LAB: the experiments (src/lab/)
import { createRides } from './game/rides.js'; // FROM LAB: the waterspout and comet surfing (from the lab)
import { createPettingRoom, applyLook, lookStore as lookShop } from '#petting';
import { sin, cos, min, max, exp, damp, clamp, hypot, atan2, PI, sstep, round } from './core/math.js';
import { createTelemetry, shareOn, setShare, telBlocked } from './core/telemetry.js';

const $ = (id) => document.getElementById(id);
const body = document.body, canvas = $('c');
const params = new URLSearchParams(location.search);
const say = (m, f) => { $('status').textContent = m; $('barI').style.transform = `scaleX(${f})`; return new Promise((r) => setTimeout(r, 30)); };
const SAVE = 'duckventure.save.v1';
const loadSave = () => { try { return JSON.parse(sget(SAVE) || '{}'); } catch { return {}; } };
const store = (o) => { try { if (saves.mine()) sset(SAVE, JSON.stringify(o)); } catch {} };

// the exact steps to turn the graphics card on in this browser (a slow page drawn without it, or no 3D at all)
function accelHow() {
  const u = navigator.userAgent;
  return /Edg\//.test(u) ? 'In Edge: Settings, System and performance, turn on "Use graphics acceleration when available", then Restart.'
    : /Firefox\//.test(u) ? 'In Firefox: Settings, General, Performance: untick "Use recommended performance settings", tick "Use hardware acceleration when available", then restart Firefox.'
    : /Chrome\//.test(u) ? 'In Chrome: Settings, System, turn on "Use graphics acceleration when available", then Relaunch.'
    : 'Turn on hardware (graphics) acceleration in the browser\'s settings, then restart it.';
}

async function boot() {
  const Q = pickQuality();
  let hz = await measureRefresh(); // (the screen's refresh interval, in ms: what a frame is judged against)
  Q.keep('load', 1); addEventListener('pagehide', () => Q.keep('load', ''));
  await say('Waking the duck', 0.1);
  const gl = createGL(canvas, Q);
  const { renderer } = gl;
  const nt = makeNoiseTextures(); G.uNoiseF.value = nt.exact; G.uNoiseH.value = nt.smooth;
  const off = chooseOrigin(); G.uTerrOff.value.set(off.x, off.z);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, 1, 0.25, 600);
  const sun = new THREE.DirectionalLight(0xffffff, PI), hemi = new THREE.HemisphereLight(0xffffff, 0x444444, PI);
  scene.add(sun, sun.target, hemi);

  await say('Sculpting the seabed', 0.3);
  const sea = createSea({ Q, scene, gl });
  await say('Waking the fish', 0.5);
  const life = createSeaLife({ Q, scene, camU: sea.camU });
  const wctx = { Q, scene, gl, camU: sea.camU, G, lightUniforms };
  const sky = createSky(wctx), land = createLand(wctx), space = createSpace(wctx);
  const daynight = createDayNight();   // the Earth's day and night (after space: it lays its worlds out from the fixed sun)
  const flora = createFlora(wctx); // sea pass
  const motes = createMotes({ ...wctx, sea }); // sea pass
  const fireflies = createFireflies(wctx);   // at dusk and at night, over the land
  const lanterns = createLanterns(wctx, land, terrain);   // sky lanterns rising from the villages at night
  const env = { alt: 0, under: true, space: 0, size: 1, mode: 'walk', dt: 0, home: new THREE.Vector3() };
  const solidList = []; let nFixed = 0; // the first nFixed are the landmarks; the big rocks near the duck follow
  await say('Growing kelp', 0.6);
  await loadDuckAsset();
  const duck = createDuck(); scene.add(duck.root);
  const headLamp = createHeadLamp(wctx, duck), lookV = new THREE.Vector3();   // in the dark, a lamp on the duck's head turns on by itself
  duck.setGait(realWalk);

  // ---- sound (built on the first gesture)
  const aState = { medium: 'water', speed: 0, boost: 0, depth: 46, mode: 'walk' };
  const audio = createAudio(() => aState);
  let soundOn = true;

  let sceneHold = false;
  let lakeQuiet = 0, lakeIn = false; const lakeWord = (t) => /lake|dog/i.test(t);
  const nyBig = () => document.documentElement.classList.contains('nybig');   // (the New Year's countdown and its big words: src/game/newyear.js)
  const toast = (t, sub, ms = 3600) => {
    if (performance.now() < lakeQuiet && !lakeWord(t)) { laterQ.push([t, sub, ms, null, performance.now() + 12000]); return; }
    if (sceneHold) { laterQ.push([t, sub, ms, null, performance.now() + 12000]); return; }
    if (nyBig()) { laterQ.push([t, sub, ms, null, performance.now() + 25000]); return; }
    toast.last = [t, sub, ms];
    // (toast.poke: the ducklings are counted on the next frame, so their line joins the words at once)
    const e = $('toast'); e.innerHTML = t + (sub ? `<small>${sub}</small>` : ''); e.dataset.low = ''; e.dataset.duck = ''; toast.poke = true; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => { e.classList.remove('on'); toast.box = null; }, ms);
    // where it is on the screen, so that the goal's arrow steps back when it would sit on the words
    toast.box = null; requestAnimationFrame(() => { if (e.classList.contains('on')) { const r = e.getBoundingClientRect(); toast.box = [r.left - 24, r.top - 30, r.right + 24, r.bottom + 14]; } });
  };
  const laterQ = []; let laterNow = null;
  // (stale: a time, or a test that says the words no longer fit, as "Among the stars" heard on the ground after a jump
  // straight to Lake Wampo, whose own words kept the rest waiting 40 s)
  const toastLater = (t, sub, ms, then, stale) => { laterQ.push([t, sub, ms, then, stale]); };
  const isStale = (q) => (typeof q[4] === 'function' ? q[4]() : !!q[4] && performance.now() > q[4]);
  let holdWords = () => false, sceneWas = false, sceneQuiet = 0;
  { const now = toast; setInterval(() => {
    let on = $('toast').classList.contains('on');
    // (words already on the screen when the New Year's big words come go back in the line, first, and come after them)
    if (on && nyBig() && toast.last) { laterQ.unshift([...toast.last, null, performance.now() + 25000]); laterNow = null; clearTimeout(toast.t); $('toast').classList.remove('on'); toast.box = null; on = false; }
    if (laterNow && (!on || $('toast').dataset.low !== '1')) { if (on && performance.now() - laterNow.t < 1500 && !laterNow.q[5]) { laterNow.q[5] = 1; laterQ.unshift(laterNow.q); } laterNow = null; }   // (put back once at most: "New trick: Mach 1" came 4 times, cut short by each speed card)
    for (let i = laterQ.length - 1; i >= 0; i--) if (isStale(laterQ[i])) laterQ.splice(i, 1);   // (gone stale: see toast)
    const k = performance.now() < lakeQuiet ? laterQ.findIndex((q) => lakeWord(q[0])) : 0;
    if (!on && laterQ.length && k >= 0 && !menu && !holdWords()) { const q = laterQ.splice(k, 1)[0]; now(q[0], q[1], q[2]); $('toast').dataset.low = '1'; laterNow = { q: [q[0], q[1], q[2], null, q[4], q[5]], t: performance.now() }; if (q[3]) q[3](); }
  }, 500); }
  const switched = saves.begin();
  const lastPlayed = saves.lastPlayed();   // (for the opening view: read before this visit counts as play)
  const save = loadSave(); save.got ||= {};
  // the times the duck went round the world in x and z (counted at the wrap, below): the day and night clock reads its
  // place on a larger Earth from them, so the hour runs on smoothly where the world repeats (src/game/daynight.js)
  // (save.lap: the first count, save.laps, also counted the jumps of teleports and space trips as laps, and is dropped)
  delete save.laps;
  if (Array.isArray(save.lap) && save.lap.length === 2 && save.lap.every((v) => Number.isInteger(v) && Math.abs(v) <= daynight.SPREAD)) daynight.laps.splice(0, 2, ...save.lap);
  save.lap = daynight.laps;
  { const iv = sget(INV_KEY); if (iv === '1' || iv === '0') save.invY = +iv; else if (save.invY) sset(INV_KEY, '1'); }
  const flash = { v: 0 };
  // a short buzz in the hand on phones that can (follows the sound button; silent where it is not allowed)
  const buzz = (ms) => { try { if (soundOn && body.classList.contains('t') && navigator.vibrate) navigator.vibrate(ms); } catch {} };
  let labRides = null; // FROM LAB
  let lastStation = null; // (the train's small stations: the last one named)
  let lab = null; // LAB
  const player = createPlayer({ duck, camera, solids: () => (space.world || player.P.pos.y > 5000 ? space.bodies : player.P.pos.y < 0 && player.P.size < 1.5 ? life.solidsNear(player.P.pos.x, player.P.pos.y, player.P.pos.z, 4, solidList, nFixed) : solidList), events: {
    onBoost() { audio.boostKick(); buzz(12); },
    onGear() { audio.boostKick(); audio.chirp(); buzz([10, 30, 20]); gl.fx.flash = 0.5; gearPop = performance.now(); },
    onShift(g, up) {
      // (on a phone the stick's levels are counted 1 to 4, the cruise being the first, as its small gauge shows them)
      const t = touchUI(), again = t ? 'tap the stick: <b>faster</b>' : 'Shift again: <b>faster</b>', low = t && (() => { try { return lowFly(); } catch { return false; } })(), name = (k) => (t ? (low ? `Speed <b>${k}</b> of 3 · ` : `Speed <b>${k + 1}</b> of 4 · `) : `Boost gear <b>${k}</b> of 3 · `); // (a phone flying low: 3 levels, the stick pushed ahead being gear 1, as its gauge shows)
      if (up) { gearPop = performance.now(); audio.chirp(); buzz([8, 20, 8]); shiftTip.t = name(g) + (g < 3 ? again : '<b>full speed</b>'); shiftTip.until = performance.now() + 1500; if (!save.toldGear) { save.toldGear = 1; store(save); } }
      else if (!save.toldGear) { save.toldGear = 1; store(save); shiftTip.t = name(1) + again; shiftTip.until = performance.now() + 4500; }
    },
    onSplash(s, up) { life.burst(player.P.pos.x, -0.6, player.P.pos.z, 26, 1.6, 0.16); audio.splash(s); flash.v = max(flash.v, 0.2 + 0.35 * s); if (up && player.P.can.fly) audio.quack(1.1, 1); },
    onStep(s, landing) { audio.step(s); if (landing && player.P.size > 1.5) stomp(player.P.pos.x, player.P.pos.z, player.P.pow.stomp ? 36 : 14); }, // (the Mass gem: a wider stomp)
    onDash() { audio.boostKick(); },
    onHop() { audio.step(0.5); },
    onTrick(turns) { if (lab && lab.trick(turns)) { buzz([10, 30, 10]); flash.v = Math.max(flash.v, 0.4); save.tricks = (save.tricks | 0) + turns; return; } /* LAB */ if (labRides && labRides.trick(turns)) { buzz([10, 30, 10]); flash.v = Math.max(flash.v, 0.4); save.tricks = (save.tricks | 0) + turns; return; } /* FROM LAB: the waterspout names its own landing */ audio.trail(); buzz([10, 30, 10]); flash.v = Math.max(flash.v, 0.3); toast(turns * 360 + '!', 'Speed surge', 1500); save.tricks = (save.tricks | 0) + turns; tricks.spin(turns); },
    onSkim() { toast('Skimming the ground', touchUI() ? 'To land: slow down, then come down to the ground' : 'To land: let go of Shift, then come down to the ground', 2600); },
    onDeep() { toast('Too deep to land here', 'Land on an island', 2600); },
    onShore() { toast('The shore', touchUI() ? 'Change vehicle to step out' : 'Key 1 (on foot) or 2 to step out', 2600); },
    onBoard() { audio.splash(0.5); audio.step(0.9); life.burst(player.P.pos.x, -0.4, player.P.pos.z, 14, 1.4, 0.14); },
    onJump(deep) { audio.step(0.8); buzz(10); if (deep) life.burst(player.P.pos.x, player.P.pos.y - 0.5 * player.P.size, player.P.pos.z, 8, 0.7, 0.1); },
    onMode() {},
  } });
  const P = player.P;
  player.place(0, 0); P.yaw = 0; P.cam.yaw = 0;
  // the opening view (src/game/intro.js): a new game, or one come back to after 6 hours, opens on the duck's place from
  // far away and comes down to it. It waits for the duck to be in its place (goWait: a world's resume) before it moves.
  const intro = createIntro({ camera, P, space, ready: () => !goWait,
    ground: (x, z) => (space.world ? (hypot(x - P.pos.x, z - P.pos.z) < 800 ? space.world.ground(x, z) : -Infinity) : terrain(x, z)) });
  let resumeAt = Array.isArray(save.at) && save.at.length === 5 && save.at.every((v, i) => (i === 4 ? typeof v === 'string' : Number.isFinite(v))) ? save.at : null;
  const quest = createQuest({ scene, duck, makeIcon: makePartIcon, extra: { giant: space.goal, reactor: (space.spots && space.spots.reactor) || space.goal } });
  let homeSet = false, wraps = 0, gearTold = false, blockT = 0, wasAway = null, gearPop = 0; const shiftTip = { t: '', until: 0 };
  const WARP = (q, t) => { player.warp(q, t); SUN0.applyQuaternion(q).normalize(); G.uSun0.value.applyQuaternion(q).normalize(); G.uSun.value.applyQuaternion(q).normalize(); quest.warped(q, t); rings.warped(q, t); gems.warped(q, t); ducklings.warped(q, t); nest.warped(q, t); lastCam.applyQuaternion(q).add(t); space.warped(q, t); warps++; };
  let warps = 0;
  if (space.setFound) space.setFound(save.places || []);
  space.onFound = (p) => { save.places = [...new Set([...(save.places || []), p.id])]; store(save); toast(p.name, p.kind === 'hole' ? 'Its pull grows as you come near · a feather' : 'You can land on it · a feather', 3600); audio.pickup(aState.medium === 'water' ? 0 : -2); feathers(true); };
  let aimX = 0, aimY = 0; const aimV = new THREE.Vector3();
  function aim(pos, st) {
    aimV.copy(pos).applyMatrix4(camera.matrixWorldInverse);
    const e = camera.projectionMatrix.elements, x = aimV.x * e[0], y = aimV.y * e[5];
    if (aimV.z < -1e-6) { aimX = x / -aimV.z; aimY = y / -aimV.z; return false; }
    const l = hypot(x, y) || 1, flat = hypot(aimV.x, aimV.y) / (aimV.length() || 1), b = 1 - flat; // b: 0 beside the camera, 1 straight behind
    if (Math.abs(aimV.x) > 0.08 * aimV.length() || !st.s) st.s = aimV.x >= 0 ? 1 : -1;
    const dx = st.s * max(Math.abs(x / l), b), dy = (y / l) * flat;
    aimX = dx * 100; aimY = dy * 100;
    return true;
  }
  const goalAim = { s: 0 }, topAim = { s: 0 }, topV = new THREE.Vector3();
  const placeEls = new Map(), NEST_PL = { id: '_kids' }, LAKE_PL = { id: '_lake' }, faceV = new THREE.Vector3();
  const HUD_IDS = ['toast', 'verHud', 'goal', 'gems', 'snd', 'menuBtn', 'shot', 'jrn', 'nest', 'sizeBtn', 'ride', 'rideOff', 'look', 'jump', 'stickRest', 'gearTip', 'spd', 'gearM', 'stick', 'labSmoke', 'labPill'];
  const hudBox = { t: -1, r: [] }, RING_HUD = ['ride', 'rideOff', 'gems', 'goal', 'nest', 'sizeBtn', 'gearTip']; let hudSent = -1;
  let lakeBox = null, nestBox = null;
  const hudRects = () => {
    if (Math.abs(time - hudBox.t) < 0.5) return hudBox.r;
    hudBox.t = time; hudBox.r.length = 0;
    for (const id of HUD_IDS) {
      const e = $(id); if (!e || !e.offsetParent) continue;
      const b = e.getBoundingClientRect(); if (b.width < 2 || b.height < 2 || +getComputedStyle(e).opacity < 0.1) continue;
      hudBox.r.push([b.left - 6, b.top - 6, b.right + 6, b.bottom + 6, id]);
    }
    return hudBox.r;
  };
  // a name's box (the arrow at px, py; the words to its right, or to its left with .l) against the HUD: the box it
  // meets, or null
  // (hu: the HUD's scale, as in the page's style: 1 up to a window 1080 px high, then with the height, 1.6 at most; the
  // names, the arrow and their boxes grow with it)
  let hu = 1;
  const labelBox = (px, py, n, left) => [left ? px - (16 + n * 6.6) * hu : px - 9 * hu, py - 10 * hu, left ? px + 9 * hu : px + (16 + n * 6.6) * hu, py + 9 * hu];
  const onHud = (px, py, n, left) => { const [x0, y0, x1, y1] = labelBox(px, py, n, left);
    for (const b of hudRects()) if (x1 > b[0] && x0 < b[2] && y1 > b[1] && y0 < b[3]) return b; return null; };
  const placeEl = (p) => { let e = placeEls.get(p.id); if (!e) { e = document.createElement('div'); e.className = 'pl'; e.dataset.pid = p.id; /* LAB: a world's name can be hidden by its id (the black hole's while riding its disc) */ e.innerHTML = '<i></i><span></span>'; $('hud').appendChild(e); placeEls.set(p.id, e); } return e; };
  const onName = (n) => (/^the /i.test(n) ? n : /moon|giant|planet/i.test(n) ? 'the ' + n : n); // "the Ring Moon", "Snowball"
  const starItem = quest.items.find((q) => q.id === 'giant'), boatItem = quest.items.find((q) => q.id === 'boat'), reactorItem = quest.items.find((q) => q.id === 'reactor');
  let modeWas = null, sailWas = false, skyT = 0;
  function settleHome() {
    const j = quest.spots.jet; if (hypot(P.pos.x - j.x, P.pos.z - j.z) > 1300) return;
    const v = land.nearestVillage ? land.nearestVillage(j.x, j.z) : null; if (!v) return;
    homeSet = true; if (v.d > 2000) return;
    const h = quest.spots.home, it = quest.items.find((q) => q.id === 'home');
    h.x = v.x; h.z = v.z; h.y = terrain(v.x, v.z) + 2; it.pos.set(h.x, h.y, h.z); env.home.set(h.x, h.y, h.z);
  }
  quest.load(save.got);
  env.home.set(quest.spots.home.x, quest.spots.home.y, quest.spots.home.z);
  { // landmarks: the stone whale tail stands by the first beacon, the wreck lies on the way to the second
    const a = quest.spots.palms, b = quest.spots.wings;
    life.addSetPiece('fluke', a.x + 9, a.z - 7, 1.2);
    let best = null;
    for (let i = 0; i < 60; i++) {
      const t = 0.3 + 0.3 * (i % 10) / 9, off = (Math.floor(i / 10) - 2.5) * 22, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
      const x = a.x + dx * t - dz / l * off, z = a.z + dz * t + dx / l * off, y = terrain(x, z), sc = Math.hypot(TO[1], TO[2]) * 30 + TO[3] * 50 + Math.abs(off) * 0.02 + (y > -30 ? 20 : 0);
      if (!best || sc < best.sc) best = { x, z, sc, yaw: Math.atan2(dx, dz) + 0.9 };
    }
    life.addSetPiece('ship', best.x, best.z, best.yaw);
    // what the duck cannot swim through: a few spheres along the hull and up the stone tail
    for (const sp of life.setPieces) {
      const c = cos(sp.yaw), sn = sin(sp.yaw);
      const add = (lx, ly, lz, r) => solidList.push({ x: sp.x + lx * c + lz * sn, y: sp.y + ly, z: sp.z - lx * sn + lz * c, r });
      if (sp.kind === 'ship') for (const lx of [-13, -6, 1, 8, 15, 21]) add(lx, -2.5, 0, lx > 18 ? 3.2 : 5.2);
      else { add(0, 2, 2, 2.3); add(0, 6, 2, 1.9); add(0, 10, 2, 2); add(-4, 13, 2, 2.2); add(4.5, 13, 2, 2.2); }
    }
    nFixed = solidList.length;
  }
  // once the story is over the duck changes size at will: a button under the nest, or the G key
  const sizeBtn = $('sizeBtn'), GROW = 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7', SHRINK = 'M20 10h-6V4M14 10l6-6M4 14h6v6M10 14l-6 6';
  const showSize = () => { sizeBtn.style.display = save.got.giant ? '' : 'none'; $('sizeIco').setAttribute('d', save.got.giant && !save.small ? SHRINK : GROW); $('sizeCap').textContent = save.got.giant && !save.small ? 'Tiny' : 'Giant'; };
  const RIDES = [{ part: null, name: 'On foot', tip: 'Walks and runs everywhere' }, { part: 'palms', name: 'Webbed feet', tip: 'Swims under water' }, { part: 'boat', name: 'Boat', tip: 'Sails on the water' }, { part: 'wings', name: 'Wings', tip: 'Flies · from the ground: one jump takes off' }, { part: 'jet', name: 'Jetpack', tip: 'Rockets to space' }];
  const rideMax = () => { let m = 0; for (let i = 1; i < RIDES.length; i++) if (save.got[RIDES[i].part]) m = i; return m; };
  const rideNow = () => { let r = Math.min(Number.isInteger(save.ride) ? save.ride : 9, rideMax()); while (r > 0 && !save.got[RIDES[r].part]) r--; return r; };
  const applyParts = (now) => { const r = rideNow(); P.gearMax = (save.got.reactor ? 5 : 3) + (save.allGems ? 1 : 0); P.can.swim = !!save.got.palms && r >= 1; P.can.boat = !!save.got.boat && r === 2; P.can.fly = !!save.got.wings && r >= 3; P.can.jet = !!save.got.jet && r >= 4; P.skyBoat = !!save.sky && !!save.got.boat && r >= 3; showSize(); showRide(); player.setSize(save.got.giant && !save.small ? GIANT : 1, now); duck.setParts({ palms: +!!save.got.palms, wings: +!!save.got.wings, jet: +!!save.got.jet }); showDucklings(); };
  if ((save.got.wings || save.got.jet) && !save.got.boat) { save.got.boat = 1; store(save); } // a game from before the boat existed
  applyParts(true);
  // (the ?start=lastgem link opened over a real game: that game only hands over to the test game, and its duck was never
  // put back where it was; saving its place now wrote the first sea floor over the place it had)
  const keepAt = !!resumeAt && params.get('start') === 'lastgem' && save.test !== 'lastgem' && saves.hasProgress(save);
  if (resumeAt && !params.has('start')) { // come back where the duck was (a flying duck comes back gliding)
    const [x, y, z, yaw, m] = resumeAt, mode = m === 'jet' ? 'fly' : m;
    if (mode === 'walk') player.place(x, z); else player.place(x, z, Math.max(y, terrain(x, z) + 2 * P.size));
    player.setMode(mode === 'swim' && P.pos.y > 0 ? 'fly' : mode); P.yaw = P.cam.yaw = yaw; P.grounded = mode === 'walk';
  }
  const touchUI = () => body.classList.contains('t');
  // ring trails: a surge of speed and a rising note for each ring threaded
  const rings = createRings({ scene, Q, on: {
    ring(combo, sky, total) {
      P.surge = 1; P.vel.addScaledVector(P.fwd, P.top * 0.1); P.cam.lag += 0.35; P.cam.shake = max(P.cam.shake, 0.5);
      audio.ring(rings.note(min(combo, 16)), sky === 3 ? 1 : sky); flash.v = max(flash.v, sky > 1 ? 0.12 : 0.22); save.rings = total; buzz(8);
    },
    starTrail(ax, ay, az, bx, by, bz, rad) { space.clearLane?.(ax, ay, az, bx, by, bz, rad); },
    trail(n, sky, total) { P.surge = 1.5; audio.trail(); buzz([10, 40, 10, 40, 30]); setTimeout(() => audio.quack(1.25, 1), 380); flash.v = max(flash.v, 0.5); save.trails = (save.trails | 0) + 1; toast('Trail! ' + n + ' rings', 'A feather · speed surge', 2200); feathers(true); },
  } });
  rings.total = save.rings | 0;
  const spray = createSpray({ scene, Q });
  const boat = createBoat({ scene, Q });
  // jump ramps and swells for the boat; P.ride is called by the boat's driving
  const ramps = createRamps({ scene, Q, P, clear: [quest.spots.boat, quest.spots.wings], on: { ramp() { buzz(20); },
    surfStart() { buzz(15); if (!save.surf) { save.surf = 1; toast('Surfing!', touchUI() ? 'Steer along the wave · HOP at the top' : 'Steer along the wave · Space at the top to fly', 3200); } },
    surf(s) { save.surf = max(save.surf || 0, +s.toFixed(1)); toast('Wave surfed · ' + s.toFixed(1) + ' s', '', 2000); } } }); P.ride = ramps.ride;
  const moorBoat = () => { boat.ride(false); if (save.got.boat) boat.moor(null); else boat.moor(quest.spots.boat.x, quest.spots.boat.z); }; // not found yet: it waits at its spot
  moorBoat();
  save.gems ||= {};
  let gemLooks = []; // (the looks the last call of gemPow unlocked: the Light gem's lantern and candle colour)
  const gemPow = () => { const g = save.gems, w = P.pow; if (lookShop && lookShop.setGems) gemLooks = lookShop.setGems({ ...g, wampoEars: save.wampoEars | 0 }, [...GEMS.map((d) => d.id), ...(save.wampoEars ? ['wampoEars'] : [])]); w.swim = g.pressure ? 1.5 : 1; w.hops = g.freedom ? 3 : 2; w.magnet = g.current ? 1.6 : 1; w.run = g.temperature ? 1.5 : 1; w.surge = g.time ? 2 : 1; w.dash = g.energy ? 1 : 0; w.stomp = g.mass ? 1 : 0; };
  const gemsEl = $('gems'), gemPanel = $('gemPanel'), gemCardEl = $('gemCard');
  function showGems() {
    const n = gems.count();
    gemsEl.innerHTML = GEMS.map((d) => `<i${save.gems[d.id] ? ` class="on" style="--c:${d.css}"` : ''}></i>`).join('') + `<span>${n} of ${GEMS.length}</span>`;
    gemPanel.innerHTML = '<h4>Gems · where each one hides</h4>' + GEMS.map((d) => `<p${save.gems[d.id] ? ' class="on"' : ''}><i style="--c:${d.css}"></i><b>${d.name}</b>${d.unit ? ' · ' + d.unit : ''}<br><span>${save.gems[d.id] ? d.power : d.where}</span></p>`).join('');
  }
  gemsEl.onclick = () => gemPanel.classList.toggle('on');
  gemPanel.onclick = () => gemPanel.classList.remove('on');
  function gemCard(d, n) {
    gemCardEl.innerHTML = `<i style="--c:${d.css}"></i><h3>${d.name}</h3><p class="u">${d.unit ? 'the gem of the ' + d.unit : 'the only gem with no unit'}</p><p class="p">${d.power}</p><p class="n">${n} of ${GEMS.length} gems</p>`;
    gemCardEl.classList.add('on'); clearTimeout(gemCard.t); gemCard.t = setTimeout(() => gemCardEl.classList.remove('on'), 6200);
  }
  gemCardEl.onclick = () => gemCardEl.classList.remove('on');
  const LAKE_SWIM = [30, 207];   // swimming in Lake Wampo, m/s: [cruise, full boost] (the sea's: SPEED.swim)
  let gemSeen = null, wampoTest = false, lakeD = 1e12, lakeNear = false, lakeAim = null;   // (wampoTest: a test visit opens the lake without the gems)
  function allGems() {
    save.allGems = 1; store(save); applyParts(); gems.crown(true, true); tel.ev('allgems');
    // the card stands alone: words on the screen step back into the line and wait, with any new ones, until it has gone
    // (the scene's own words, the hole's and the disc's tips, are dropped: after the card they came on the way to the lake)
    { const e = $('toast'); if (e.classList.contains('on')) { e.classList.remove('on'); if (laterNow) { laterQ.unshift(laterNow.q); laterNow = null; } } for (let i = laterQ.length - 1; i >= 0; i--) if (laterQ[i][4]) laterQ.splice(i, 1); sceneQuiet = Math.max(sceneQuiet, performance.now() + 9300); }
    gemCardEl.innerHTML = `<div class="all">${GEMS.map((d) => `<i style="--c:${d.css}"></i>`).join('')}</div><h3>All ${GEMS.length} gems!</h3><p class="p">One more gear in space: 3 times faster</p><p class="p">A giant woke far among the stars: Lake Wampo is open</p><p class="n">${(save.rings | 0).toLocaleString('en-US')} ring${(save.rings | 0) === 1 ? '' : 's'} · ${featherN} feather${featherN === 1 ? '' : 's'} · ${((m) => m + (m > 1 ? ' minutes' : ' minute'))(Math.max(1, Math.round((save.secs || 0) / 60)))} of play</p>`;
    gemCardEl.classList.add('on'); clearTimeout(gemCard.t); gemCard.t = setTimeout(() => gemCardEl.classList.remove('on'), 9000);
    audio.pickup(0); setTimeout(() => audio.pickup(4), 350); setTimeout(() => audio.pickup(7), 700); flash.v = 1.2; buzz([30, 60, 30, 60, 90]);
    laterQ.unshift(['A giant wakes among the stars', 'Lake Wampo is open: fly up to space and follow the star dust', 8000]);
  }
  // anonymous play data (core/telemetry.js: what goes out, and the switch in Options)
  const telWas = { n: 0, sum: 0 };
  const telArea = () => (inRoom ? 'room' : space.world ? 'world:' + space.world.id : P.pos.y > 100000 ? 'space' : P.pos.y > 12000 ? 'edge' : P.pos.y < -1.5 ? 'undersea' : P.pos.y > 400 ? 'sky' : P.mode === 'boat' || P.mode === 'swim' ? 'sea' : 'island');
  const telVeh = () => (P.veh ? P.veh.kind || 'vehicle' : { walk: 'foot', climb: 'foot', fly: 'wings', jet: 'jetpack' }[P.mode] || P.mode);
  // how smooth the minute was, for Auto's tuning on real devices: the picture's rung (0 the best), the screen's refresh
  // rate as one of the common rates (never the measured value, which could help tell devices apart), and the frames of
  // the last minute of play that missed a refresh, per thousand (a phone at 54 frames a second can be a 60 Hz screen
  // missing 1 in 10, or a 90 Hz one at 45 and 90 by turns: the frame rate alone cannot say)
  const TEL_HZ = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240];
  const telPerf = () => {
    try {
      const g = gl.quality(), f = g.frames(60000), rate = 1000 / hz;
      // and what holds a slow picture back: drawing in software (graphics acceleration off), Auto's guess of the
      // graphics chip's class (0 the strongest, 6 unknown or software), and the GPU's own time per frame where the browser
      // measures it (Chromium): at the lowest rung, a third of the frames late at a GPU time of a few ms is the processor
      return { r: g.rung, hz: TEL_HZ.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a)), late: f.n >= 60 ? Math.round((1000 * f.slow) / f.n) : undefined,
        sw: Q.soft ? 1 : 0, cls: Q.cls, gms: g.gpuMs > 0 && g.clock ? Math.min(999, Math.round(g.gpuMs)) : undefined };
    } catch (e) { return {}; }
  };
  let liveLast = 1, liveAt = -1e9;
  const showLive = (n) => { const el = $('liveNow'); if (!el) return; if (n >= 1) liveLast = n; const on = !telBlocked() && shareOn(); el.style.display = on ? '' : 'none'; if (on) el.innerHTML = `<b>${liveLast.toLocaleString('en-US')}</b> playing now`; };
  const askLive = () => { liveAt = performance.now(); showLive(-1); if (!telBlocked() && shareOn()) tel.askLive(); };
  const tel = createTelemetry({ build: BUILD_TIME, version: document.documentElement.dataset.version || 'main',
    state: () => {
      const dn = perf.n - telWas.n, ds = perf.sum - telWas.sum; telWas.n = perf.n; telWas.sum = perf.sum;
      return { gems: Object.keys(save.gems || {}).slice(0, 16), journal: creatures.count || 0, photos: creatures.photos || 0, tricks: tricks.count || 0,
        q: Q.auto ? 'auto' : ['high', 'mid', 'low'][Q.tier] || 'auto', fps: ds > 0 ? Math.round((1000 * dn) / ds) : undefined, ...telPerf() };
    },
    live: (n) => showLive(n) });
  showLive(-1); setTimeout(function liveLoop() { if (menu) askLive(); setTimeout(liveLoop, 30000); }, 300);
  const gems = createGems({ scene, on: {
    got(d, n) {
      save.gems[d.id] = 1; store(save); gemPow(); showGems(); gemCard(d, n); tel.ev('gem', d.id);
      if (gemLooks.length) { const u = gemLooks.map((x) => x.label).join(' and '); setTimeout(() => toastLater('Unlocked: ' + u, 'Wear it in Customize', 4200), 5200); }
      audio.pickup(aState.medium === 'water' ? 0 : -2); setTimeout(() => audio.pickup(aState.medium === 'water' ? 5 : 3), 320); flash.v = max(flash.v, 0.9); buzz([20, 40, 20, 40, 60]);
      if (n >= GEMS.length && !save.allGems) setTimeout(allGems, 7000);
      // the Amount gem makes the duck a giant (the step of the story after the jetpack)
      if (d.id === 'amount' && !save.got.giant) setTimeout(() => give('giant'), 1400);
    },
    seen(d) { if (time > 25) gemSeen = { name: d.name, until: time + 6 }; },
    refused(d, need) { toast(`The ${d.name} gem`, need === 'slow' ? (touchUI() ? 'Faster! Full speed (tap the stick 3 times) from further back, and take the ramp flat out' : 'Faster! Boost in gear 3 (Shift, then tap it twice more) from further back, and take the ramp flat out') : need === 'boat' ? 'Only the boat can make this jump: take the ramp flat out' : 'Not this way', 2800); },
  } });
  gems.load(save.gems); gemPow(); showGems();
  space.driven = new Set(save.drove || []); // (the vehicles already driven: no column of light on them)
  if (save.allGems) gems.crown(true);       // all 8 found: the small crown of gems above the duck
  // ---- ducklings (src/game/ducklings.js): one tiny Microduck behind the duck for each part found
  // (var and function: applyParts, above, has already run once)
  var ducklings = createDucklings({ scene, duck, look: lookShop });
  const KIDS = new URLSearchParams(location.search).has('ducklings');
  function showDucklings() { ducklings?.setCount(KIDS ? ['palms', 'boat', 'wings', 'jet', 'giant'].filter((k) => save.got[k]).length : 0); }
  showDucklings();
  const nest = createNest({ scene, duck, look: lookShop, solids: () => space.bodies });
  if (space.spots && space.spots.nest) {
    const pond = { pos: null, r: 0 };
    nest.place(() => space.spots.nest || null, space.nestWorld || 'nest', () => { pond.pos = space.spots.nestPond || null; pond.r = space.nestPondR || 0; return pond.pos && pond.r ? pond : null; });
  } else if (params.has('nest')) { // (the stand-in on Pebble is for tests only, ?nest: the game ships the flock with its own world)
    const wd = (space.worlds || []).find((w) => w.id === 'pebble'), at = new THREE.Vector3();
    if (wd && space.toLocal) {
      const n = wd.c.clone().multiplyScalar(-1).normalize(), e = new THREE.Vector3(n.z, 0, -n.x).normalize(), f = new THREE.Vector3().crossVectors(n, e);
      const U = n.multiplyScalar(wd.r).addScaledVector(e, 40 * Math.cos(0.7)).addScaledVector(f, 40 * Math.sin(0.7)).normalize().multiplyScalar(wd.r).add(wd.c);
      nest.place(() => space.toLocal(at.copy(U)), 'pebble');
    }
  }
  // how many: 2, and one for each thing found, gem, world found (not the giant nor the black hole: nobody lands there) and vehicle driven
  const nestCount = () => { const on = (o) => Object.keys(o || {}).filter((k) => o[k]).length;
    return 2 + on(save.got) + on(save.gems) + (save.places || []).filter((id) => (space.worlds || []).some((w) => w.id === id)).length + (save.drove || []).length; };
  const nestSay = { t: 0, told: false, owed: false, last: -1e9 };
  nest.setCount(nestCount());
  function nestTick(dt) { // once a second: recount, and the words
    if (!nest.world || ((nestSay.t += dt) < 1 && !toast.poke)) return; nestSay.t = 0; toast.poke = false;
    const n = nestCount(); if (n > nest.count) { nestSay.owed = true; nestSay.add = (nestSay.add || 0) + n - nest.count; } else if (n < nest.count) { nestSay.owed = false; nestSay.add = 0; } nest.setCount(n);
    if (nest.here) {
      nestSay.owed = false; nestSay.add = 0; // (they are in front of the player)
      if (!nestSay.told && !menu && !$('toast').classList.contains('on')) { nestSay.told = true; toast('The Nest', (n === 1 ? '1 duckling lives here' : n + ' ducklings live here') + ' · one more for each thing you do', 4200); }
    } else if (nestSay.owed && !menu) {
      const first = !save.nestTold && !(save.places || []).includes('nest'), e = $('toast');
      if (first) { if (time - nestSay.last > 20) { save.nestTold = 1; nestSay.owed = false; nestSay.add = 0; nestSay.last = time; toastLater('A duckling hatched', 'They live on the Nest, a small world in space · one more for each new thing you do', 4800); } }
      else if (e.classList.contains('on') && !e.dataset.duck) {
        const a = nestSay.add || 1, w = '+' + a + (a > 1 ? ' ducklings' : ' duckling') + ' · ' + n + ' on the Nest', sm = e.querySelector('small');
        // (added as text after what is there: rewriting the line's text dropped its <br>, and the wings' landing words ran into the next line)
        if (sm) sm.insertAdjacentText('beforeend', ' · ' + w); else e.insertAdjacentHTML('beforeend', '<small>' + w + '</small>');
        e.dataset.duck = '1'; nestSay.owed = false; nestSay.add = 0;
      } else if (!nestSay.since) nestSay.since = time;
      else if (time - nestSay.since > 20) { nestSay.owed = false; nestSay.add = 0; nestSay.since = 0; } // (no words came to carry it: the Nest's own count says it)
      if (!nestSay.owed) nestSay.since = 0;
    }
  }
  function goNest() {
    return overWorld(nest.world, () => { overSpot(nest.centre(), nest.world, 40); goWait = { n: 0, f: () => {
      const c = nest.centre(); if (!c) return true;
      if (P.pos.distanceTo(c) > 400) return false;
      tv.set(P.pos.x - c.x, 0, P.pos.z - c.z); if (tv.lengthSq() < 1) tv.set(0, 0, 1);
      tv.normalize().multiplyScalar(P.size > 1.5 ? 12 + P.size : 12).add(c); tw.copy(c);
      player.place(tv.x, tv.z); hold('walk', face(tw.x, tw.z)); P.cam.roll = 0; return true; } }; }) /* (roll: the picture stays level) */ ? 'The Nest' : '';
  }
  if (PIT) gems.put('pressure', { x: PIT.x, z: PIT.z, y: terrain(PIT.x, PIT.z) + 1.8, zone: 330, beamH: 200, mag: 9 });
  { const b = quest.spots.boat, j = quest.spots.jet, L = hypot(j.x - b.x, j.z - b.z) || 1, r = ramps.near(b.x - (j.x - b.x) / L * 1100, b.z - (j.z - b.z) / L * 1100);
    if (r) gems.put('freedom', { x: r.x + r.dx * 33, z: r.z + r.dz * 33, y: 10.5, need: 'boat', fast: 52.8, r: 3.4, mag: 3.4, near: 14, zone: 1700, beamH: 230 }); }
  { const h = quest.spots.jet, x = h.x + HALFW, z = h.z + HALFW; gems.put('distance', { x, z, y: max(terrain(x, z), 0) + 8, zone: 3200, far: true, ground: () => (space.frame && !space.frame.turned ? space.frame.t.y : 0) }); }
  // Current: inside the storm cloud, a short flight from home, on the side away from the boat
  const storm = (() => { const b = quest.spots.boat, j = quest.spots.jet, L = hypot(j.x - b.x, j.z - b.z) || 1, ux = (j.x - b.x) / L, uz = (j.z - b.z) / L;
    return createStorm({ scene, x: j.x + ux * 900 - uz * 1500, z: j.z + uz * 900 + ux * 1500, y: 430, on: { inside() { flash.v = max(flash.v, 0.5); buzz(25); } } }); })();
  // FROM LAB: the waterspout under the storm cloud, comet surfing in space (game/rides.js)
  labRides = createRides({ scene, P, player, boat, duck, storm, space, camera, save, audio, toast, buzz, flash, G, applyParts: () => applyParts(), moorBoat: () => moorBoat(), touchUI: () => touchUI() });
  // the New Year's show: the first night on the Earth during the New Year (src/game/newyear.js; ?newyear=1 shows it any day)
  const newYear = createNewYear({ scene, Q, camera, P, audio, toast, terrain, land, save, store, quest, isMenu: () => menu, force: params.get('newyear') === '1' });
  // LAB: the experiments (waterspout, comet surfing, manta, stunt park, sky sea, ghost race) and the jump menu
  lab = createLab({ scene, P, player, quest, boat, rings, ramps, life, duck, createDuck, lookShop, isMenu: () => menu, audio, toast, buzz, flash, terrain, G, space, camera, save, storm, rides: labRides, goto: (id) => go(id), applyParts: () => applyParts(), moorBoat: () => moorBoat(), start: (st) => start(st), touchUI: () => touchUI(), $, ui: (m) => ui(m), play: () => $('go').click(), skipGuide: () => guide.skip() });
  gems.put('current', { x: storm.home.x, z: storm.home.z, y: storm.home.y + 10, zone: 3000, beamH: -430, mag: 60, r: 5 });
  const findSummit = () => {
    if (space.world) { setTimeout(findSummit, 5000); return; }
    let best = null;
    for (let i = 0; i < 96; i++) for (let j = 0; j < 96; j++) { const x = (i + 0.5) / 96 * 2 * HALFW - HALFW, z = (j + 0.5) / 96 * 2 * HALFW - HALFW, y = terrain(x, z); if (!best || y > best.y) best = { x, y, z }; }
    for (let k = 0; k < 400; k++) { terrain(best.x, best.z); const g = hypot(TO[1], TO[2]); if (g < 0.02) break; best.x += TO[1] / g * 5; best.z += TO[2] / g * 5; }
    gems.put('temperature', { x: best.x, z: best.z, y: terrain(best.x, best.z) + 3, zone: 2800, beamH: 280 }); gems.load(save.gems);
  };
  setTimeout(findSummit, 2500);
  if (space.spots) {
    const volcW = (space.worlds || []).find((w) => w.id === (space.volcanoWorld || 'ember')), vc = new THREE.Vector3(), vu = new THREE.Vector3();
    if (space.spots.bramble) gems.track('amount', () => space.spots.bramble, { lift: 0.6, zone: 1400, beamH: 260, mag: 12, r: 4,
      upv: space.bramble && space.toLocal ? (() => { const bc = new THREE.Vector3(), bu = new THREE.Vector3(), bw = space.worlds.find((w) => w.id === 'bramble'); return () => { space.toLocal(bc.copy(bw.c)); return bu.copy(space.spots.bramble).sub(bc).normalize(); }; })() : null });
    gems.track('energy', () => space.spots.volcano || null, { lift: 2.4, zone: 4200, beamH: 1600, mag: 20, r: 4,
      upv: volcW && space.toLocal ? () => { space.toLocal(vc.copy(volcW.c)); return vu.copy(space.spots.volcano).sub(vc).normalize(); } : null });
    // for the compass: the train on the Cheese Moon (Time), the black hole (Mass)
    const train = (space.vehicles || []).find((v) => v.rail), trainW = train && (space.worlds || []).find((w) => w.id === train.world), tc = new THREE.Vector3();
    if (train && trainW && space.toLocal) gems.by('time').aim = () => (space.world && space.world.id === train.world ? train.pos : space.toLocal(tc.copy(trainW.c)));
    if (space.spots.blackhole) gems.by('mass').aim = () => space.spots.blackhole;
  }
  // Light: at the bottom of a deep hole on the Cheese Moon
  const light = createLight({ space, gems, on: GEMS.some((d) => d.id === 'light') }); // (only with the Lab's giants' world)
  const secret = createSecret({ P, space, save, store, toast, toastLater, audio, buzz, flash, lookShop, gemPow });
  space.onSwallowed = () => { $('toast').classList.remove('on'); }; // (words still on the screen go: the scene has none)
  space.onSceneEnd = (id) => { if (id === 'hole') gems.give('mass'); };
  space.recentre = (dx, dz) => { space.shift(dx, dz); rings.shift(dx, dz); }; // (after the tunnel: space, and the rings laid in it, come back over this home)
  space.onTunnelEnd = () => { tel.ev('hole'); const h = quest.spots.home; player.place(h.x, h.z, 3000); player.setMode(P.can.jet ? 'jet' : 'fly'); P.vel.set(0, -40, 0); P.yaw = P.cam.yaw = 0; P.pitch = -0.5; P.cam.pitch = -0.5; P.gear = 1; P.hover = false; flash.v = 1.2; }; // (player.place puts the camera at z + 5: with yaw 0 that is behind the duck)
  // ---- postcards (src/game/postcard.js): the camera button, or C
  const cardAt = new THREE.Vector3(); let cardBeasts = [];
  // the album: each creature well in the picture gets its small square photo on its row of the creatures' list
  let faunaIn = false;
  // the creatures in a picture of w x h (where they are in it now), then their photos cut from it
  function inPicture(w, h) {
    const list = creatures.inView(camera, w, h);
    if (space.fauna && space.fauna.inView) for (const b of space.fauna.inView(camera, w, h) || []) list.push(b);
    return list;
  }
  const kinds = (list) => list.map((b) => b.c).filter((c, i, a) => a.indexOf(c) === i);
  function album(canvas, list = inPicture(canvas.width, canvas.height)) {
    const news = [];
    for (const b of list) {
      const side = clamp(b.ph * 1.7, 96, Math.min(canvas.width, canvas.height)), t = document.createElement('canvas'); t.width = t.height = 160;
      const sx = clamp(b.px - side / 2, 0, canvas.width - side), sy = clamp(b.py - side / 2, 0, canvas.height - side);
      t.getContext('2d').drawImage(canvas, sx, sy, side, side, 0, 0, 160, 160);
      if (creatures.photo(b.c.id, t.toDataURL('image/jpeg', 0.72))) news.push(b.c);
    }
    tel.ev('photo', list.length);
    if (news.length) setTimeout(() => toastLater(news.length > 1 ? news.length + ' new photos in your album' : news[0].name + ': a photo for your album', 'Journal · Creatures · ' + creatures.photos + ' of ' + creatures.total + ' photographed', 2800), 600);
    return kinds(list);
  }
  const postcard = createPostcard({ touch: touchUI, onCard: (c, f) => journal.keep(c, f),
    // one more frame, sharp (the game may be running at fewer pixels) and without a flash; the next frame is the player's
    // own again (drawing it here as well cost a whole second frame inside the click's one)
    getPicture() {
      const st = gl.st, pix = st.pix, flashWas = gl.fx.flash, veilWas = gl.fx.veil, c = document.createElement('canvas');
      cardAt.copy(P.pos).project(camera);
      try {
        st.pix = max(pix, 1.4e6); gl.resize(); gl.fx.flash = 0; gl.fx.veil = 0; gl.frame(scene, camera);
        c.width = renderer.domElement.width; c.height = renderer.domElement.height; c.getContext('2d').drawImage(renderer.domElement, 0, 0);
        cardBeasts = album(c);
      } finally { st.pix = pix; gl.resize(); gl.fx.flash = flashWas; gl.fx.veil = veilWas; }
      return { canvas: c, x: clamp(cardAt.x * 0.5 + 0.5, 0, 1), y: clamp(0.5 - cardAt.y * 0.5, 0, 1) };
    },
    // the same frame, read back a few frames later (gl.grab), where no share sheet waits on it: the read and the wait
    // for the GPU stay out of the game's frames. 1600 pixels wide at most (the card's picture is 1116). The creatures
    // are found now; their photos are cut once the picture is there.
    getPictureLater() {
      const st = gl.st, pix = st.pix, flashWas = gl.fx.flash, veilWas = gl.fx.veil;
      cardAt.copy(P.pos).project(camera);
      let got, list;
      try {
        st.pix = max(pix, 1.4e6); gl.resize(); gl.fx.flash = 0; gl.fx.veil = 0; gl.frame(scene, camera);
        got = gl.grab(1600); list = inPicture(got.w, got.h); cardBeasts = kinds(list);
      } finally { st.pix = pix; gl.resize(); gl.fx.flash = flashWas; gl.fx.veil = veilWas; }
      const x = clamp(cardAt.x * 0.5 + 0.5, 0, 1), y = clamp(0.5 - cardAt.y * 0.5, 0, 1);
      return got.ready.then((data) => {
        const { w, h } = got, f = document.createElement('canvas'), c = document.createElement('canvas');
        f.width = c.width = w; f.height = c.height = h;
        f.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.buffer), w, h), 0, 0);
        const g = c.getContext('2d'); g.translate(0, h); g.scale(1, -1); g.drawImage(f, 0, 0); // (its rows came from the bottom up)
        album(c, list);
        return { canvas: c, x, y };
      });
    },
    getFacts() {
      const x = P.pos.x, y = P.pos.y, z = P.pos.z, n = (v, one) => `${v.toLocaleString('en-US')} ${one}${v === 1 ? '' : 's'}`, near = (q, r) => hypot(deltaW(x - q.x), deltaW(z - q.z)) < r;
      const place = space.world ? onName(space.world.name) : y > 100000 ? 'space' : y > 12000 ? 'the edge of space'
        : near(storm.home, 230) && Math.abs(y - storm.home.y) < 230 ? 'the storm' : y < PIT.top && near(PIT, PIT.r2) ? 'the deep pit' : y < 0 && P.mode !== 'boat' ? 'under the sea'
        : near(quest.spots.home, 250) && y < 400 ? 'the home island' : P.mode === 'boat' ? 'the open sea' : terrain(x, z) > 0 ? (P.mode === 'walk' ? 'the islands' : 'above the islands') : 'above the sea';
      const ride = P.mode === 'drive' ? (P.veh && P.veh.name) || 'Vehicle' : RIDES[{ walk: 0, swim: 1, boat: 2, fly: max(rideNow(), 3), jet: 4 }[P.mode] ?? 0].name; // (in the air: what the chooser says)
      const speed = P.speed > 2778 ? `${(P.speed / 1000).toFixed(P.speed < 99500 ? 1 : 0)} km/s` : `${round(P.speed * 3.6)} km/h`; // (as on the speed line)
      return { place, lines: [ride, cardBeasts.length ? 'With ' + cardBeasts.map((c) => (/^[aeiou]/i.test(c.name) ? 'an ' : 'a ') + c.name.toLowerCase()).slice(0, 2).join(' and ') : '', P.speed * 3.6 < 0.5 ? '' : speed, `${gems.count()} of ${GEMS.length} gems`, rings.total ? n(rings.total, 'ring') : '', featherN ? n(featherN, 'feather') : ''].filter(Boolean) };
    } });
  const takeCard = () => { if (menu || inRoom) return; audio.chirp(); postcard.take(); };
  $('shot').onclick = () => { $('shot').blur(); takeCard(); };
  addEventListener('keydown', (e) => { if (e.code === 'KeyC' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) takeCard(); });
  addEventListener('click', (e) => { const b = e.detail > 0 && e.target.closest && e.target.closest('#hud button'); if (b) b.blur(); }, true);
  const showTricks = () => { const n = `${tricks.count} of ${tricks.total}`; $('tricksBtn').textContent = 'Tricks · ' + n; $('tricksBtn').style.display = save.got.palms || tricks.count ? '' : 'none'; $('tricksN').textContent = n; $('tricksList').innerHTML = tricks.html(); };
  let mach1Card = -1e9;   // (when the Mach 1 trick's card was shown: the speed milestone's own card then stays quiet)
  const tricks = createTricks({ P, save, store, on: { change: () => showTricks(), first(t, n, total) { tel.ev('trick', t.id); if (t.id === 'mach1') mach1Card = performance.now(); toastLater('New trick: ' + t.name, (t.id === 'mach1' ? 'The speed of sound, 343 m/s · ' : '') + n + ' of ' + total + ' · it is in your journal', 3000); } } });
  if (params.get('tricks') === 'all') for (const t of tricks.list) tricks.hit(t.id, true); // (tests: every badge, without its words)
  showTricks();
  $('tricksBtn').onclick = () => { $('tricks').classList.add('on'); $('tricks').scrollTop = 0; }; $('tricksClose').onclick = () => $('tricks').classList.remove('on');
  addEventListener('keydown', (e) => { if (e.code === 'Escape') $('tricks').classList.remove('on'); });
  const showCreatures = () => { const n = `${creatures.count} of ${creatures.total}`; $('creaturesBtn').textContent = 'Creatures · ' + n; $('creaturesBtn').style.display = creatures.count ? '' : 'none'; $('creaturesN').textContent = n + (creatures.photos ? ' · ' + creatures.photos + ' in your album' : ''); $('creaturesList').innerHTML = creatures.html();
    const intro = $('creaturesIntro'); if (intro) intro.textContent = (creatures.extra.length > SEA.length ? "They live on the Earth's lands, in its sea and on the other worlds." : "They live on the Earth's lands and in its sea.") + ' Come close to one to add it to the list; take a postcard of it (the camera button) for your album.'; };
  const creatures = createCreatures({ scene, P, save, store, on: { change: () => showCreatures(), first(c, n, total) { tel.ev('creature', c.id); toastLater('New creature: ' + c.name, n + ' of ' + total + ' · ' + c.rarity + ' · it is in your journal', 3000); } } });
  creatures.extend(SEA); // (the sea's, noted by the sonar: src/game/sonar.js)
  if (params.get('creatures') === 'all') for (const c of creatures.list) creatures.hit(c.id, true); // (tests: all of them seen, without the words)
  showCreatures();
  $('creaturesBtn').onclick = () => { $('creatures').classList.add('on'); $('creatures').scrollTop = 0; }; $('creaturesClose').onclick = () => $('creatures').classList.remove('on');
  addEventListener('keydown', (e) => { if (e.code === 'Escape') $('creatures').classList.remove('on'); });
  // ---- (creatures end)
  // ---- the journal (src/game/journal.js): the book button of the top bar, key J, and the menu's Journal button. It
  // holds the postcards taken, the creatures seen, the places found, the gems and the tricks of this game. Opened in
  // play it pauses the game (the menu, behind it) and closing it resumes.
  let jrnResume = false;
  const journal = createJournal({ root: document.body, save, tricks, creatures, gems: GEMS, places: () => space.places || [], gameId: () => { const c = saves.current(); return c && c.id; },
    onOpen() { jrnResume = !menu; if (!menu) ui(true); }, onClose() { if (jrnResume && menu && !inRoom) $('go').click(); jrnResume = false; } });
  $('jrn').onclick = () => journal.toggle(); $('jrnBtn').onclick = () => journal.open();
  addEventListener('keydown', (e) => { if (e.code === 'KeyJ' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !inRoom && !postcard.isOpen()) journal.toggle(); });
  const tv = new THREE.Vector3(), tw = new THREE.Vector3(), KM = 1000;
  let goWait = null; // a step that waits for the game's coordinates to be the right ones (the Earth's again, or a world's)
  const unlock = (n) => { ['palms', 'boat', 'wings', 'jet'].slice(0, n).forEach((id) => { save.got[id] = 1; }); delete save.ride; save.sky = 0; store(save); applyParts(); quest.load(save.got); moorBoat(); modeWas = null; sailWas = false; };
  const hold = (mode, yaw, pitch = 0) => { if (P.veh) stepOut(); player.setMode(mode); P.vel.set(0, 0, 0); P.pitch = pitch; if (yaw !== undefined) P.yaw = P.cam.yaw = yaw; P.hover = mode === 'fly' || mode === 'jet'; P.grounded = mode === 'walk'; P.gear = 1; };
  const face = (x, z) => atan2(x - P.pos.x, -(z - P.pos.z));
  // to a point of the universe (the Earth's own coordinates are the universe's): the game's coordinates may be a
  // world's, or folded far out in space, so the point is first brought into them
  const tp = (U, mode = 'jet') => { space.toLocal(tv.copy(U)); player.place(tv.x, tv.z, tv.y); hold(mode); };
  const onEarth = (x, y, z, fn) => {
    const home = () => !space.world && Math.abs((space.earthAlt ?? P.pos.y) - P.pos.y) < 1;
    if (home()) { fn(); return; }
    tp(tw.set(x, y, z)); goWait = { n: 0, f: () => home() && (fn(), true) };
  };
  const overWorld = (id, then) => {
    const wd = (space.worlds || []).find((w) => w.id === id); if (!wd) return false;
    unlock(4); tp(tw.copy(wd.c).multiplyScalar(-1).normalize().multiplyScalar(wd.r + 300).add(wd.c));
    goWait = { n: 0, f: () => !!space.world && space.world.id === id && (then && then(), true) };
    return true;
  };
  { const a = save.atW, ok = Array.isArray(a) && a.length === 5 && typeof a[0] === 'string' && typeof a[4] === 'string' && a.slice(1, 4).every(Number.isFinite);
    const wd = ok && !params.has('start') && !params.has('goto') && (space.worlds || []).find((w) => w.id === a[0]);
    if (wd) {
      const U = new THREE.Vector3(a[1], a[2], a[3]), up = U.clone().sub(wd.c).normalize(), m = a[4] === 'jet' ? 'fly' : a[4];
      const put = () => { tp(tw.copy(U).addScaledVector(up, 1.5 * P.size), m); if (m === 'walk') P.grounded = false; return true; };
      tp(tw.copy(U).addScaledVector(up, 300), 'fly');
      goWait = { n: 0, f: () => !!space.world && space.world.id === a[0] && (put(), goWait = { n: 0, f: put }, true) };
    } else if (a) delete save.atW;
  }
  // come back to a place out in space (save.atU, kept by remember() below), as the test shortcuts go there
  { const a = save.atU, ok = !save.atW && Array.isArray(a) && a.length === 5 && a.slice(0, 4).every(Number.isFinite) && (a[4] === 'fly' || a[4] === 'jet');
    if (ok && !params.has('start') && !params.has('goto')) { tp(tw.set(a[0], a[1], a[2]), a[4] === 'jet' && P.can.jet ? 'jet' : 'fly'); P.yaw = P.cam.yaw = a[3]; }
    else if (a && !ok) delete save.atU; }
  const beside = (v) => { // on foot beside a vehicle
    tv.set(((v.size && v.size.width) || 1.6) * 0.5 + 1.6, 1.2, 0).applyQuaternion(v.group.quaternion).add(v.pos);
    player.place(tv.x, tv.z, tv.y); hold('walk'); P.yaw = P.cam.yaw = face(v.pos.x, v.pos.z);
  };
  const overSpot = (spot, worldId, h) => { // h metres above a spot on a world's ground
    const wd = (space.worlds || []).find((w) => w.id === worldId); if (!wd || !spot) return false;
    unlock(4); space.toLocal(tw.copy(wd.c)); const cx = tw.x, cy = tw.y, cz = tw.z; tv.copy(spot).sub(tw).normalize(); // the way up there
    tw.set(1, 0, 0).addScaledVector(tv, -tv.x).normalize(); // a way along the ground
    tv.multiplyScalar(h).addScaledVector(tw, h * 2.2).add(spot);
    // (level, facing it, h up and 2.2 h to the side: the spot shows about a quarter of the way down the picture. Nose
    // down, 0.8 h to the side, the duck flew ahead into the ground at its cruising pace, which looked like sinking)
    // Level with the ground under the duck, not under the spot: on a world as small as Bramble the two differ by 0.3 rad,
    // and the duck, nose up for its own ground, cruised up and away from the Amount gem
    const ux = tv.x - cx, uy = tv.y - cy, uz = tv.z - cz, uu = ux * ux + uy * uy + uz * uz || 1;
    let dx = spot.x - tv.x, dy = spot.y - tv.y, dz = spot.z - tv.z; const k = (dx * ux + dy * uy + dz * uz) / uu; dx -= k * ux; dy -= k * uy; dz -= k * uz;
    player.place(tv.x, tv.z, tv.y); hold('jet', atan2(dx, -dz), Math.asin(clamp(dy / (Math.hypot(dx, dy, dz) || 1), -1, 1))); return true;
  };
  const GO = {
    spout() { const s = storm.home; unlock(2); save.ride = 2; save.sky = 0; store(save); applyParts(); onEarth(s.x, 2, s.z, () => labRides.toSpout()); return 'The waterspout'; }, // FROM LAB
    comet() { const h = quest.spots.home; unlock(4); tp(tw.set(h.x, 60000, h.z)); P.pitch = 0.5; goWait = { n: 0, f: () => labRides.toComet() }; return 'Comet surfing'; }, // FROM LAB
    home() { const h = quest.spots.home; unlock(4); onEarth(h.x - 120, h.y + 60, h.z, () => { player.place(h.x - 120, h.z, h.y + 60); hold('fly', PI / 2); }); return 'Home'; },
    start() { onEarth(0, -20, 0, () => { player.place(0, 0); hold(P.can.swim ? 'swim' : 'walk', 0); }); return 'The start'; },
    pit() { onEarth(PIT.x + 30, PIT.top + 4, PIT.z, () => { player.place(PIT.x + 30, PIT.z, P.can.swim ? terrain(PIT.x + 30, PIT.z) + 3 : undefined); hold(P.can.swim ? 'swim' : 'walk', -PI / 2); }); return 'The pit'; },
    ramp() {
      const o = gems.by('freedom'); if (!o.placed) return '';
      unlock(2); save.ride = 2; store(save); applyParts();
      onEarth(o.home.x, 2, o.home.z, () => { const r = ramps.near(o.home.x, o.home.z); if (!r) return; player.place(r.x - r.dx * 240, r.z - r.dz * 240, 0.7); hold('boat', atan2(r.dx, -r.dz)); });
      return 'The boat ramp';
    },
    storm() { const s = storm.home; unlock(4); onEarth(s.x - 420, s.y, s.z, () => { player.place(s.x - 420, s.z, s.y); hold('fly', PI / 2); }); return 'The storm cloud'; },
    summit() { let o = gems.by('temperature'); if (!o.placed && !space.world) { findSummit(); o = gems.by('temperature'); }
      if (!o.placed) { if (!space.world) return ''; onEarth(0, 300, 0, () => go('summit')); return 'The snowy summit'; } unlock(4); onEarth(o.home.x - 260, o.home.y + 50, o.home.z, () => { player.place(o.home.x - 260, o.home.z, o.home.y + 50); hold('fly', PI / 2); }); return 'The snowy summit'; },
    far() { const o = gems.by('distance'); unlock(4); onEarth(o.home.x - 400, o.home.y + 60, o.home.z, () => { player.place(o.home.x - 400, o.home.z, o.home.y + 60); hold('fly', PI / 2); }); return 'The far side'; },
    space() { const h = quest.spots.home; unlock(4); tp(tw.set(h.x, 60000, h.z)); P.pitch = 0.5; return 'Space'; },
    volcano() { return overWorld(space.volcanoWorld || 'ember', () => overSpot(space.spots.volcano, space.volcanoWorld || 'ember', 160)) ? 'The volcano' : ''; },
    reactor() { return overWorld(space.reactorWorld || 'snow', () => overSpot(space.spots.reactor, space.reactorWorld || 'snow', 110)) ? 'The reactor' : ''; },
    star() { return overWorld(space.goalWorld || 'moon', () => overSpot(space.goal, space.goalWorld || 'moon', space.bramble ? 14 : 110)) ? (space.bramble ? 'The Amount gem' : 'The star') : ''; },
    nest() { return goNest(); },
    // (placed again a few frames later: the lake's own frame settles round the duck as it arrives, its water's level the game's y = 0)
    wampo() { wampoTest = true; space.wampo.open = true; const put = () => overSpot(space.spots.wampo, 'wampo', 40);
      return overWorld('wampo', () => { put(); goWait = { n: 0, f: () => { put(); goWait = { n: 0, f: () => (put(), true) }; return true; } }; }) ? 'Lake Wampo' : ''; },
    wampoDog() { wampoTest = true; space.wampo.open = true; const put = () => { if (!overSpot(space.spots.wampoDog, 'wampo', 500)) return false;
        const W = space.dbg && space.dbg.wampo;
        if (W && W.dogO && space.world && space.world.id === 'wampo') {
          space.toLocal(tw.copy(W.dogO)); player.place(tw.x, tw.z, terrain(tw.x, tw.z) + 0.6); hold('walk'); P.grounded = true;
          space.toLocal(tv.copy(W.dogO).addScaledVector(W.dz, 200)); P.yaw = P.cam.yaw = face(tv.x, tv.z); P.pitch = 0;
        }
        return true; };
      return overWorld('wampo', () => { put(); goWait = { n: 0, f: () => { put(); goWait = { n: 0, f: () => (put(), true) }; return true; } }; }) ? 'The sleeping dog' : ''; },
    // Lake Wampo's secret: on the big dog's head, a few steps from the golden bone by its right ear (placed again as the lake settles)
    wampoEar() { wampoTest = true; space.wampo.open = true; const put = () => { const s = space.spots.wampoSecret; if (s.x > 1e11) return overSpot(space.spots.wampo, 'wampo', 40);
        player.place(s.x + 5, s.z + 5, s.y + 2); hold('walk'); P.yaw = P.cam.yaw = face(s.x, s.z); return true; };
      return overWorld('wampo', () => { put(); goWait = { n: 0, f: () => { put(); goWait = { n: 0, f: () => (put(), true) }; return true; } }; }) ? "Lake Wampo's secret" : ''; },
    light() { return light.spot() && overWorld('cheese', () => overSpot(light.spot(), 'cheese', 70)) ? 'The deep hole' : ''; },
    hole() { // 6,000 km from it, on the home side, looking at it (first gear still holds its own there)
      const b = space.spots && space.spots.blackhole, h = (space.places || []).find((p) => p.id === 'home'); if (!b || !h) return '';
      unlock(4); tv.copy(h.pos).sub(b).normalize().multiplyScalar(6000 * KM).add(b); player.place(tv.x, tv.z, tv.y); hold('jet');
      P.yaw = P.cam.yaw = face(b.x, b.z); P.pitch = Math.asin(clamp((b.y - P.pos.y) / max(b.distanceTo(P.pos), 1), -1, 1)); return 'The black hole';
    },
  };
  function go(id) {
    let name = '';
    if (P.veh) { try { stepOut(); } catch (e) { console.warn('goto', id, e); } }
    { const pp = space.wampo && space.wampo.pet; if (pp && pp.on) { try { pp.stop(); } catch (e) { console.warn('goto', id, e); } } }
    try {
      const v = (space.vehicles || []).find((c) => c.id === id), w = (space.places || []).find((p) => p.id === id && p.id !== 'home' && p.id !== 'hole');
      if (GO[id]) name = GO[id]();
      else if (v) name = overWorld(v.world, () => { goWait = { n: 0, f: () => (beside(v), true) }; }) ? v.name : '';
      else if (w) name = overWorld(id, () => { const wd = space.worlds.find((x) => x.id === id); space.toLocal(tw.copy(wd.c)); overSpot(P.pos.clone().sub(tw).normalize().multiplyScalar(wd.r).add(tw), id, 300); }) ? w.name : '';
    } catch (e) { console.warn('goto', id, e); }
    if (!name) { toast('Not there yet', id, 1600); return false; }
    panel('tests', false); panel('opts', false); if (menu) $('go').click(); toast(name, 'Test shortcut', 1800); return true;
  }
  {
    const tb = (box, label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; $(box).appendChild(b); return b; };
    const done = (b, text) => { const was = b.textContent; b.textContent = text; b.className = 'on'; setTimeout(() => { b.textContent = was; b.className = ''; }, 1400); };
    const b1 = tb('tUnlock', 'All vehicles', () => { unlock(4); done(b1, 'Unlocked'); });
    const b2 = tb('tUnlock', 'Giant', () => { unlock(4); save.got.giant = 1; save.small = 0; store(save); applyParts(true); quest.load(save.got); done(b2, 'Giant'); });
    const b3 = tb('tUnlock', 'Reactor: gears 4 and 5', () => { unlock(4); save.got.reactor = 1; store(save); applyParts(); quest.load(save.got); done(b3, 'Unlocked'); });
    const b4 = tb('tUnlock', `${GEMS.length - 1} gems (all but Pressure)`, () => { for (const d of GEMS) if (d.id !== 'pressure') save.gems[d.id] = 1; store(save); gems.load(save.gems); gemPow(); showGems(); done(b4, `${GEMS.length - 1} of ${GEMS.length}`); });
    const b5 = tb('tUnlock', 'No gems', () => { save.gems = {}; save.allGems = 0; store(save); gems.load(save.gems); gems.crown(false); gemPow(); showGems(); applyParts(); done(b5, `0 of ${GEMS.length}`); });
    for (const [id, label] of [['start', 'The start'], ['pit', 'The pit · Pressure'], ['ramp', 'Boat ramp · Freedom'], ['storm', 'Storm cloud · Current'], ['spout', 'The waterspout'], ['summit', 'Snowy summit · Temperature'], ['far', 'Far side · Distance'], ['home', 'Home island']]) tb('tEarth', label, () => go(id));
    tb('tSpace', 'Above the Earth', () => go('space'));
    tb('tSpace', 'Comet surfing', () => go('comet')); // FROM LAB
    for (const p of space.places || []) if (p.id !== 'home' && p.id !== 'hole' && (space.worlds || []).some((w) => w.id === p.id)) tb('tSpace', p.name, () => go(p.id));
    for (const v of space.vehicles || []) tb('tSpace', v.name + (v.rail ? ' · Time' : ''), () => go(v.id));
    tb('tSpace', space.bramble ? 'Bramble · Amount' : 'The star', () => go('star')); tb('tSpace', 'The reactor', () => go('reactor'));
    tb('tSpace', 'Volcano · Energy', () => go('volcano')); tb('tSpace', 'Black hole · Mass', () => go('hole'));
    tb('tSpace', 'The Nest · ducklings', () => go('nest'));
    if (light.ok) tb('tSpace', 'The deep hole · Light gem', () => go('light'));
    tb('tSpace', 'Lake Wampo · all gems', () => go('wampo'));
    tb('tSpace', 'Lake Wampo · on the sleeping dog, to pet it', () => go('wampoDog'));
    tb('tSpace', "Lake Wampo · the dog's secret", () => go('wampoEar'));
    $('testBtn').onclick = () => { panel('opts', false); panel('tests', true); }; $('testClose').onclick = () => panel('tests', false);
  }
  const MILES = [{ v: 343, name: 'Mach 1', sub: 'The speed of sound · 343 m/s', air: true }, { v: 7900, name: 'Orbital speed', sub: '7.9 km/s · fast enough to circle the Earth', home: true },
    { v: 11200, name: 'Escape speed', sub: '11.2 km/s · fast enough to leave the Earth', home: true }, { v: 2997925, name: '1 % of light speed', sub: '2,998 km/s' }];
  const boom = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 56), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3.2, 3.4), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }));
  boom.frustumCulled = false; boom.visible = false; boom.renderOrder = 33; scene.add(boom);
  const mile = { i: 0, t: 9, said: {}, dir: new THREE.Vector3(), p: new THREE.Vector3() };
  function miles(dt) {
    const v = P.speed, flying = P.mode === 'fly' || P.mode === 'jet';
    while (mile.i > 0 && v < MILES[mile.i - 1].v * 0.6) mile.i--;
    while (flying && mile.i < MILES.length && v >= MILES[mile.i].v) {
      const m = MILES[mile.i++]; if (m.air && (P.dry || P.pos.y > 30000)) continue; // no sound barrier where there is no air
      if (m.home && space.toUniverse(mile.p.copy(P.pos)).length() > 3e6) continue; // the Earth's two speeds are told within 3,000 km of it, not far out in space
      const n = mile.said[m.name] = (mile.said[m.name] || 0) + 1;
      if (m.air) { // the ring, every time; the words, the first two times
        mile.t = 0; mile.dir.copy(P.vel).normalize(); boom.position.copy(P.pos); boom.quaternion.setFromUnitVectors(Z1, mile.dir); boom.visible = true;
        audio.boostKick(); flash.v = max(flash.v, 0.22); P.cam.shake = max(P.cam.shake || 0, 0.7); buzz(30);
      }
      // (the words: Mach 1 the first two times, the others once a visit; they came at every climb. The first time Mach 1 is
      // also a new trick: its card says the speed of sound, so one card, not two in a row)
      if (n <= (m.air ? 2 : 1) && !(m.air && performance.now() - mach1Card < 3000)) toast(m.name, m.sub, 2600);
    }
    if (boom.visible) { // it stays where the barrier was crossed and opens as the duck leaves it behind
      mile.t += dt; const k = mile.t / 0.7, s = (3 + 26 * (1 - (1 - k) * (1 - k))) * P.size;
      boom.scale.setScalar(s); boom.material.opacity = 0.85 * max(0, 1 - k); if (k >= 1) boom.visible = false;
    }
  }
  const Z1 = new THREE.Vector3(0, 0, 1);
  const lap = { car: null, d: 0, said: 0, pct: -1 }, pitLift = { on: false, wait: 0, bub: 0, said: false };
  const kmTxt = (d) => d < 1000 ? round(d) + ' m' : d < 99500 ? (d / 1000).toFixed(1) + ' km' : round(d / 1000).toLocaleString('en-US') + ' km';
  const leftLine = () => {
    const left = gems.total - gems.count(), n = gems.nearest(P, space.world ? 1 : 0), w = n && n.item.def.where;
    return `${left} gem${left > 1 ? 's' : ''} still hidden` + (n ? ` · the ${n.item.def.name} gem: ${w.charAt(0).toLowerCase() + w.slice(1)} · <b>${kmTxt(n.dist)}</b>` : ' · the gem list says where');
  };
  const gemAim = document.createElement('div'); gemAim.className = 'pl gm'; gemAim.innerHTML = '<i></i><span></span>'; $('hud').appendChild(gemAim);
  // a giant foot lands: the land flattens what is under it (and says how many things, and when they spring back)
  let boingAt = 0, boingN = 0;
  function stomp(x, z, r) {
    const res = land.stomp(x, z, r); if (!res || !res.flattened) return;
    audio.squash(res.flattened); buzz(30);
    const at = time + res.springBack; if (!boingN || at < boingAt) boingAt = at; boingN = min(boingN + res.flattened, 5);
  }
  // a foot comes down: a tap for the little duck, a thud that shakes the ground for the giant
  const foot = new THREE.Vector3();
  function onStep(side) {
    const big = P.size > 1.5;
    if (big) { foot.set(side ? -0.04 : 0.04, 0, 0.02).applyQuaternion(duck.root.quaternion).multiplyScalar(P.size * 5).add(P.pos); stomp(foot.x, foot.z, 0.2 * P.size); P.cam.shake = max(P.cam.shake, 0.8); audio.step(1); buzz(18); }
    else if (P.grounded) audio.step(0.25 + 0.25 * P.moving);
  }
  function toggleSize() {
    if (!save.got.giant || menu || inRoom) return;
    if (P.veh) stepOut();
    save.small = save.small ? 0 : 1; store(save); applyParts();
    if (save.small) { audio.chirp(); toast('Tiny again', 'Thread the rings', 2200); }
    else { audio.pickup(aState.medium === 'water' ? 0 : -2); flash.v = max(flash.v, 0.6); P.cam.shake = 1; toast('GIANT', 'Mind the houses', 2200); }
  }
  sizeBtn.onclick = toggleSize;
  // the vehicle chip: the name of the vehicle, an arrow each side for the one before and the one after
  function showRide() {
    const el = $('ride'); if (!el) return; const m = rideMax(), r = save.sky && rideNow() >= 3 ? 2 : rideNow(); // (the boat that sails in the sky shows as the boat)
    el.style.display = m > 0 ? '' : 'none'; $('rideName').textContent = P.veh ? P.veh.name || 'Vehicle' : RIDES[r].name;
    if (P.veh) { $('rideL').disabled = $('rideR').disabled = false; return; }
    let lo = r - 1; while (lo > 0 && !save.got[RIDES[lo].part]) lo--; let hi = r + 1; while (hi <= m && !save.got[RIDES[hi].part]) hi++;
    $('rideL').disabled = r <= 0; $('rideR').disabled = hi > m && !carOk();
  }
  let nearCar = null, saidCar = null;
  function carOk() { return !!save.car && !!space.summon && !P.veh && P.mode === 'walk' && P.size < 1.5; } // (a declaration: the chooser is drawn early, before this line runs)
  space.earthGround = (x, z) => terrain(x, z);
  function summonCar() {
    if (menu || inRoom) return;
    if (P.veh) { stepOut(); return; }
    const c0 = (space.vehicles || []).find((c) => c.id === save.car), name = c0 ? c0.name : 'Vehicle';
    if (!save.car || !c0) { toast('No vehicle yet', 'Drive one on a moon first', 1800); return; }
    if (P.size > 1.5) { toast(name + '?', 'Too small for a giant', 1600); return; }
    if (P.mode !== 'walk') { toast(name + '?', 'On foot, on the ground', 1600); return; } // (not P.grounded: on a small moon a walker is off the ground half the time)
    let v = null; const fx = sin(P.yaw), fz = -cos(P.yaw), x = P.pos.x + fx * 3.5, z = P.pos.z + fz * 3.5;
    try { v = space.summon(save.car, summonAt.set(x, terrain(x, z), z), -P.yaw); } catch (e) { console.warn('summon', e); }
    if (!v) { toast(name + '?', space.world ? 'Not here' : 'On the moons and planets, for now', 1800); return; }
    player.drive(v); showRide(); audio.pickup(-2); buzz([15, 40, 15]); toast(v.name || name, 'Brought here · it drives on any ground', 2400);
  }
  const summonAt = new THREE.Vector3();
  function stepOut() {
    const at = player.alight(); if (!at) return;
    try { space.park && space.park(at.car.id, at.pos, -at.yaw); } catch (e) { console.warn('park', e); }
    showRide(); audio.chirp(); toast('On foot', touchUI() ? 'JUMP beside it to drive again' : 'Space beside it to drive again', 1800);
  }
  let petSaid = false, petAir = false, petWas = false; const petHold = new THREE.Vector3(), petVel = new THREE.Vector3();
  const petAirOff = () => touchUI() && (P.mode === 'fly' || P.mode === 'jet') && P.pos.y - Math.max(terrain(P.pos.x, P.pos.z), P.dry ? -1e9 : 0) > 10 * P.size;
  const petNear = () => { const p = space.wampo.pet; return !!p && p.near && !p.on && !menu && !petAirOff(); };
  function petDog(I) {
    const p = space.wampo.pet; if (!p) return;
    if (p.on) {
      if (I.jump) p.stop();
      I.jump = 0; I.brake = 0; I.x = 0; I.y = 0; I.go = 0; I.boost = 0;
      return;
    }
    if (!p.near || petAirOff()) { petSaid = false; return; }
    if (!petSaid) { petSaid = true; toast('The sleeping dog', touchUI() ? 'PET to stroke it' : 'Space to pet it', 3200); }
    if (I.jump) {
      I.jump = 0; I.brake = 0; petAir = P.mode === 'fly' || P.mode === 'jet'; petHold.copy(P.pos); petVel.copy(P.vel);
      p.start({ touch: touchUI(), audio: roomCtx.audio }); audio.pickup(-2); buzz([15, 40, 15]);
    }
  }
  // the mouse or the thumb moves the hand (x, y: 0..1 across the picture)
  { const pp = (e) => { const p = space.wampo.pet; if (!p || !p.on || menu) return; const r = canvas.getBoundingClientRect(), up = e.type === 'pointerup' || e.type === 'pointercancel';
      p.point((e.clientX - r.left) / max(1, r.width), (e.clientY - r.top) / max(1, r.height), !up && (e.pointerType !== 'mouse' || e.buttons > 0), e.pointerType !== 'mouse'); };
    for (const n of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) addEventListener(n, pp, true); }
  function carsNear(I) {
    nearCar = null;
    if (!space.vehicles || P.mode !== 'walk' || P.size > 1.5 || menu) { saidCar = null; return; }
    let best = 1e9; const here = space.world ? space.world.id : 'earth';
    for (const c of space.vehicles) { if (c.world !== here || c.ridden) continue; const d = c.pos.distanceTo(P.pos) - ((c.size && c.size.length) || 3) * 0.5; if (d < best) { best = d; nearCar = c; } }
    if (best > 3.2) { nearCar = null; if (best > 8) saidCar = null; return; }
    if (saidCar !== nearCar) { saidCar = nearCar; toast(nearCar.name || 'A vehicle', touchUI() ? 'JUMP to drive it' : 'Space to drive it', 2600); }
    if (I.jump) {
      I.jump = 0; const c = nearCar; player.drive(c); showRide(); audio.pickup(-2); buzz([15, 40, 15]);
      toast(c.name || 'Vehicle', c.rail ? (touchUI() ? 'Push the stick to go · tap it, then hold: faster and faster · STOP stops' : 'Up to go · hold Shift: faster and faster · Space stops · keys 1 to 5 step out') : (touchUI() ? 'Thumb steers · tap it to drive fast · HOP hops · the arrows top left step out' : 'Arrows steer · Shift drives fast · Space hops · keys 1 to 5 step out'), 5200);
      if (!c.rail && save.car !== c.id) { save.car = c.id; store(save); }
      if (!(save.drove || []).includes(c.id)) { save.drove = [...(save.drove || []), c.id]; store(save); space.driven = new Set(save.drove); setTimeout(() => { toast('A feather', 'First drive: ' + (c.name || c.id), 2400); feathers(true); }, 5400); }
    }
  }
  // d: one step down or up the list (the chip's arrows); to: that vehicle itself (the keys 1 to 5)
  function setRide(d, to = -1) {
    if (menu || inRoom) return;
    if (P.veh) { stepOut(); return; } // at the wheel: any choice steps out
    const m = rideMax(), shown = save.sky && rideNow() >= 3 ? 2 : rideNow(); let r = to >= 0 ? to : shown + d;
    if (to >= 0 && (to > m || (to > 0 && !save.got[RIDES[to].part]))) { toast(RIDES[to].name + '?', 'Not found yet', 1400); return; }
    const flying = P.mode === 'fly' || P.mode === 'jet', aloft = flying && P.pos.y - Math.max(terrain(P.pos.x, P.pos.z), P.dry ? -1e9 : 0) > 12 * P.size;
    const high = flying && !P.dry && P.pos.y - terrain(P.pos.x, P.pos.z) > 12000;
    if (to < 0 && high && r === 3) r += d;
    if (r === 2 && save.got.boat && m >= 3 && (aloft || P.dry)) {
      if (save.sky && flying) { showRide(); return; }
      const sails = high || P.dry;
      save.sky = 1; save.ride = m; store(save); applyParts(); skyT = sails ? 1.5 : 0.3; audio.chirp(); buzz(10);
      toast(sails ? 'Boat · a solar sail' : 'Boat', sails ? 'In space, the boat is as fast as the rocket · same keys and gears' : 'It falls to the sea · it sails in space, above 12 km', sails ? 4500 : 2600); return;
    }
    if (to >= 0 && P.dry && to > 0 && to < 3) { toast(RIDES[to].name + '?', 'No sea here', 1400); return; }
    if (to === shown) { showRide(); return; }
    while (r > 0 && r <= m && (!save.got[RIDES[r].part] || (P.dry && r < 3))) r += d;
    if (r > m && d > 0 && carOk()) { summonCar(); return; } // past the last one: the vehicle it drove last
    if (r < 0 || r > m) return;
    if (r === 3 && (P.mode === 'fly' || P.mode === 'jet') && P.pos.y - terrain(P.pos.x, P.pos.z) > 12000) { toast(RIDES[r].name + '?', 'Too high: up here, only the jetpack flies', 1800); return; }
    const drops = r < 3 && (P.mode === 'fly' || P.mode === 'jet') && P.pos.y - Math.max(terrain(P.pos.x, P.pos.z), P.dry ? -1e9 : 0) > 12 * P.size;
    save.ride = r; save.sky = 0; store(save); applyParts(); audio.chirp(); buzz(10);
    if (r >= 3 && ((P.mode === 'walk' && !P.grounded) || (P.mode === 'swim' && P.pos.y > 3 * P.size))) { player.setMode('fly'); P.pitch = 0; P.grounded = false; }
    if (!drops && r >= 3) { const inv = invTip(); toast(RIDES[r].name, (r === 4 ? 'Rockets to space · ' : '') + flyTip() + inv, inv ? 6500 : 4200); return; }
    toast(RIDES[r].name, drops ? 'No wings: it falls · keys 4 or 5 to fly again' : RIDES[r].tip + (touchUI() ? '' : ' · keys 1 to 5 change vehicle'), 2000);
  }
  // The wings and the jetpack: how to take off from where the duck is, and how to land (back on foot: key 1, or the
  // vehicle chip's left arrow on a phone). Already in the air: the landing only.
  function flyTip() {
    const t = touchUI(), up = P.mode === 'fly' || P.mode === 'jet' || P.mode === 'boat';
    const off = up ? '' : P.mode === 'swim' ? (t ? 'At the surface, push the stick up to take off · ' : 'At the surface, press Up to take off · ') : petNear() ? (t ? 'Step away from the dog, then JUMP to take off · ' : 'Step away from the dog, then Space to take off · ') : nearCar ? `Step away from the ${nearCar.name || 'vehicle'}, then ${t ? 'JUMP' : 'Space'} to take off · ` : t ? 'JUMP to take off · ' : 'Space to take off · ';
    return off + (t ? 'To land: pull the stick back, down to the ground' : 'To land: key 1, back on foot');
  }
  function invTip() {
    if (save.toldInv || save.invY || touchUI()) return '';   // (on a phone the stick flies ahead in the air: the setting is for swimming there)
    save.toldInv = 1; store(save);
    return '<br>Up and down feel reversed? ' + (touchUI() ? 'Pause, then Options' : 'Key I swaps them');
  }
  $('rideL').onclick = () => setRide(-1); $('rideR').onclick = () => setRide(1);
  let offHtml = null;
  function showOff() {
    const t = touchUI(), air = P.mode === 'fly' || P.mode === 'jet', riding = !menu && !inRoom && (P.mode === 'drive' || P.mode === 'boat' || air), k = (c, w) => `<span><kbd>${c}</kbd>${w}</span>`;
    let h = '';
    const lowAir = air && P.pos.y < 12000 && !P.sky && !P.drop;
    if (riding && !(t && air && !lowAir)) h += t ? `<span>${air ? 'To land: pull the stick back' : 'Tap <b>\u2039</b> to get off'}</span>` : k('1', air ? 'back on foot' : 'get off');
    if (!t && save.got.giant && !menu && !inRoom) h += k('G', save.small ? 'giant' : 'tiny');
    if (h !== offHtml) { offHtml = h; const e = $('rideOff'); e.innerHTML = h; e.classList.toggle('on', !!h); }
  }
  function give(id) {
    if (id === 'giant' && P.veh) stepOut();
    const it = PARTS.find((p) => p.id === id); save.got[id] = 1; if (id === 'giant') save.small = 0; delete save.ride; store(save); applyParts(); quest.load(save.got);
    // the boat: the duck climbs the chain and hops aboard, facing the wings
    if (id === 'boat') { const b = quest.spots.boat, w = quest.spots.wings, ct = boat.chainTop, on = ct.y > -100; player.board(on ? ct.x : b.x, on ? ct.z : b.z, b.x, b.z, boat.st.yaw); } // (facing the way the moored boat points, so nothing snaps)
    audio.pickup(aState.medium === 'water' ? 0 : -2); setTimeout(() => audio.quack(1.2, 1), 500); flash.v = 0.9; buzz([20, 50, 40]);
    if (P.pos.y < 0) life.burst(P.pos.x, P.pos.y + 0.5, P.pos.z, 40, 2.2, 0.14);
    toast(it.got, it.how[touchUI() ? 0 : 1] + (id === 'wings' || id === 'jet' ? ' · ' + (touchUI() ? 'To land: pull the stick back, down to the ground' : 'To land: key 1, back on foot') + invTip() : ''), 6000);
    if (id === 'giant') { gl.fx.flash = 1; flash.v = 1.4; }
    // the duck jumps for joy and, with new webbed feet, floats up into its first swim
    if (id === 'palms') { player.setMode('swim'); P.pitch = 0.9; P.vel.y = 9; P.grounded = false; }
    P.frozen = 0.5; if (saves.mine()) slots.tick();
  }
  // the mini guide of a new game (walk, jump, the feet, the gears, the leap, the room): a newcomer only, once; never in
  // a test that starts the duck somewhere else
  const guide = createGuide({ scene, camera, P, save, store, keys: () => wasd(), touch: () => touchUI(), busy: () => menu || inRoom || postcard.isOpen() || intro.on, away: () => !!space.world,
    fresh: !saves.hasProgress(save) && !['start', 'goto', 'at', 'pilot', 'noguide'].some((k) => params.has(k)),
    onRing() { audio.ring(rings.note(1), 0); flash.v = max(flash.v, 0.22); buzz(8); }, hideToast() { $('toast').classList.remove('on'); toast.box = null; } });
  HUD_IDS.push('guide'); // (the goal's arrow steps off its line too)

  let escPanel = false;
  addEventListener('keydown', (e) => { if (e.code === 'Escape') escPanel = !!document.querySelector('.panel.on, #tricks.on'); }, true);
  const input = createInput(canvas, { onGesture: () => { if (soundOn) audio.start(); }, onKey: (c) => { if (inRoom && c !== 'KeyM' && c !== 'KeyF') return; /* the room has its own keys: the adventure's would act unseen (I flipped the saved invert setting) */ if (c === 'KeyM') toggleSound(); if (c === 'KeyH') hudStats = !hudStats; if (c === 'Escape') { if (menu && played && !escPanel && !inRoom) $('go').click(); else ui(true); } if (c === 'KeyN') enterRoom(); if (c === 'KeyG') toggleSize(); if (c === 'KeyI') toggleInv(true); if (c === 'KeyF') fullScreen(); if (c === 'KeyT') { ui(true); panel('tests', true); } if (c === 'Digit6') summonCar(); if (c.length === 6 && c.startsWith('Digit') && +c[5] >= 1 && +c[5] <= 5) setRide(0, +c[5] - 1);
    if (c === 'KeyQ') setRide(-1); if (c === 'KeyE') setRide(1); } });
  const lookBtn = $('look'), eye = { key: false, keyT: 0, moved: false, home: false, id: -1, x: 0, y: 0, far: 0, t0: 0, told: false };
  const eyeOff = () => Math.abs(P.cam.fx.yaw) > 0.02 || Math.abs(P.cam.fx.pitch) > 0.02;
  const eyeTap = () => { if (eyeOff()) eye.home = true; else if (!eye.told) { eye.told = true; toast('Camera', touchUI() ? 'Drag from the eye to look around · tap it to recentre' : 'Hold V and use the arrows, or drag from the eye · tap V to recentre', 3600); } };
  lookBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); eye.id = e.pointerId; eye.x = e.clientX; eye.y = e.clientY; eye.far = 0; eye.t0 = performance.now(); try { lookBtn.setPointerCapture(e.pointerId); } catch {} });
  lookBtn.addEventListener('pointermove', (e) => {
    if (e.pointerId !== eye.id) return;
    const dx = e.clientX - eye.x, dy = e.clientY - eye.y; eye.x = e.clientX; eye.y = e.clientY; eye.far += Math.abs(dx) + Math.abs(dy);
    // (half a screen's short side turns the camera a quarter turn; the first few pixels are still a tap)
    if (eye.far > 8) { const X = P.cam.fx, k = Math.PI / Math.max(320, Math.min(innerWidth, innerHeight)); X.yaw += dx * k; X.pitch = clamp(X.pitch - dy * k * 0.7, -1.1, 1.1); eye.home = false; }
  });
  const eyeUp = (e) => { if (e.pointerId !== eye.id) return; eye.id = -1; if (eye.far <= 8 && performance.now() - eye.t0 < 500) eyeTap(); };
  lookBtn.addEventListener('pointerup', eyeUp); lookBtn.addEventListener('pointercancel', eyeUp);
  addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) { eye.key = true; eye.keyT = 0; eye.moved = false; } });
  addEventListener('keyup', (e) => { if (e.code === 'KeyV') { if (eye.key && eye.keyT < 0.3 && !eye.moved) eyeTap(); eye.key = false; } });
  addEventListener('blur', () => { eye.key = false; eye.id = -1; });
  // once a frame, with the player's input: while V is held the arrows turn the camera and no longer steer
  function eyeStep(dt, I) {
    const X = P.cam.fx;
    if (eye.key) {
      eye.keyT += dt; const y = I.flip ? -I.y : I.y; // (up looks up, whatever the reversed setting says)
      if (Math.abs(I.x) > 0.05 || Math.abs(y) > 0.05) { eye.moved = true; eye.home = false; X.yaw += I.x * 2.2 * dt; X.pitch = clamp(X.pitch + y * 1.3 * dt, -1.1, 1.1); }
      I.x = 0; I.y = 0; if (!I.boost) I.go = 0;
    }
    if (X.yaw > Math.PI) X.yaw -= 2 * Math.PI; else if (X.yaw < -Math.PI) X.yaw += 2 * Math.PI;
    if (eye.home) { const k = 1 - Math.exp(-10 * dt); X.yaw -= X.yaw * k; X.pitch -= X.pitch * k; if (!eyeOff()) { X.yaw = X.pitch = 0; eye.home = false; } }
    lookBtn.classList.toggle('on', eyeOff());
  }
  // ---- (looking around end)
  // the one button for the right thumb is the second action (Space on a keyboard): JUMP on the ground, STOP in water and air
  const jumpBtn = $('jump'); let jumpShown = null;
  const jDown = (e) => { e.preventDefault(); input.setSecondButton(1); jumpBtn.classList.add('on'); try { jumpBtn.setPointerCapture(e.pointerId); } catch {} };
  const jUp = () => { input.setSecondButton(0); jumpBtn.classList.remove('on'); };
  jumpBtn.addEventListener('pointerdown', jDown); jumpBtn.addEventListener('pointerup', jUp); jumpBtn.addEventListener('pointercancel', jUp); jumpBtn.addEventListener('lostpointercapture', jUp);
  // (no BOOST button: on a phone the stick itself is pressed again to go faster, input.js; the right thumb keeps JUMP)
  if (matchMedia('(pointer:coarse)').matches || params.has('touch')) body.classList.add('t');
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') body.classList.add('t'); }, true);
  const toggleSound = () => { soundOn = !soundOn; if (soundOn) audio.start(); audio.setMuted(!soundOn); $('sndOn').style.display = soundOn ? '' : 'none'; };
  $('snd').onclick = toggleSound;

  // The letter keys are read by where they sit (e.code): on a French keyboard (AZERTY) the same four are Z Q S D, and a
  // player who pressed the printed W and A walked nowhere or changed vehicle. The words name the keys the player sees:
  // a guess from the browser's language, set right by the keyboard's own map where the browser gives it (Chromium) or
  // by the first of those letter keys pressed (its place against its letter).
  let azerty = /^fr(?![-_](ca|ch))/i.test(navigator.language || '');
  const wasd = () => (azerty ? 'ZQSD' : 'WASD');
  const keysLearnt = (v) => { if (v !== azerty) { azerty = v; setHow(); rideKeys(); } };
  // the vehicle chip's arrows show their keys on a keyboard (the letters printed where KeyQ and KeyE sit)
  function rideKeys() { const q = azerty ? 'A' : 'Q'; $('rideL').dataset.k = q; $('rideR').dataset.k = 'E'; $('rideL').title = 'Previous vehicle · ' + q; $('rideR').title = 'Next vehicle · E'; }
  rideKeys();
  const learnKeys = (e) => {
    const c = e.code, k = (e.key || '').toLowerCase();
    if (!/^Key[AQWZ]$/.test(c) || k.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
    removeEventListener('keydown', learnKeys, true);
    keysLearnt((c === 'KeyQ' && k === 'a') || (c === 'KeyW' && k === 'z') || (c === 'KeyA' && k === 'q') || (c === 'KeyZ' && k === 'w'));
  };
  addEventListener('keydown', learnKeys, true);
  try { navigator.keyboard?.getLayoutMap?.().then((m) => { const w = m.get('KeyW'); if (w) keysLearnt(w === 'z'); }).catch(() => {}); } catch {}

  // ---- menu
  let dropTop = 0; // the highest point of the boat's current fall
  let menu = true, hudStats = params.has('stats'), played = false; // played: the first Dive in is behind us (the menu is then a pause)
  const ui = (m) => { if (inRoom) return; if (m && !menu) { if (performance.now() - liveAt > 8000) askLive(); else showLive(-1); snapSoon(); remember(); saves.touch(); slots.render(); showTricks(); } menu = m; if (!m) played = true; body.className = (m ? 'm' : 'g') + (body.classList.contains('t') ? ' t' : ''); };
  let firstMove = false, warmRest = null; // (warmRest: the first screen's warm-up, while it waits: 'Letting the light in')
  $('go').onclick = () => {
    if (warmRest) warmRest(); // (Dive in before the first screen's warm-up ran: it runs now)
    if (soundOn) audio.start(); ui(false); $('go').textContent = 'Resume'; if (!save.seen) { save.seen = 1; store(save); }
    // until the first step: say how to move (one line, then it never comes back)
    const tip = () => { if (!firstMove && !save.got.palms && !DV.pilot) toast(touchUI() ? 'Thumb in the circle, bottom left, to walk' : `Arrows or ${wasd()} to walk`, touchUI() ? 'Slide it left or right to turn · follow the arrow' : 'Left and right turn · Shift runs · Space jumps', 9000); };
    // the opening view, when it waits behind the menu: the screen is its own until it ends (as through a scene), then the line
    // (the HUD comes back alone, the line a moment later: both at once made one 47 ms frame in WebKit's phone profile)
    if (intro.st.armed && intro.start()) { body.classList.add('iz'); saves.touch(); intro.st.onEnd = () => { body.classList.remove('iz'); setTimeout(tip, 350); }; } else tip();
  };
  $('menuBtn').onclick = () => ui(true);
  // up and down reversed, for hands used to a plane's stick (push forward to dive): in the options, or I
  const showInv = () => { $('invNo').className = save.invY ? '' : 'on'; $('invYes').className = save.invY ? 'on' : ''; };
  function toggleInv(say) { save.invY = save.invY ? 0 : 1; store(save); sset(INV_KEY, save.invY ? '1' : '0'); showInv(); if (say && !menu) toast(save.invY ? 'Up and down reversed' : 'Up and down back to normal', save.invY ? 'Push up to dive, like a plane · I to switch back' : '', 2600); }
  $('invNo').onclick = () => { if (save.invY) toggleInv(false); }; $('invYes').onclick = () => { if (!save.invY) toggleInv(false); }; showInv();
  // full screen, where the page is allowed to ask for it (a frame may not be): a button in the options, or F
  const fsOk = () => document.fullscreenEnabled || document.webkitFullscreenEnabled;
  function fullScreen() { try { const d = document, el = d.documentElement; if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d); else if (fsOk()) { const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el); if (p && p.catch) p.catch(() => {}); } } catch {} }
  if (fsOk()) { $('fsBtn').style.display = ''; $('fsBtn').onclick = fullScreen; }
  // Shift is the boost: a Shift + click must stay a click on the game, never the browser's "open in a new window"
  // or "extend the selection"
  for (const n of ['click', 'auxclick', 'mousedown', 'selectstart', 'dragstart']) addEventListener(n, (e) => { if (!menu && !inRoom && (e.shiftKey || n === 'selectstart' || n === 'dragstart' || e.button === 1)) e.preventDefault(); }, true);
  function setHow() { $('how').textContent = body.classList.contains('t') ? 'The left thumb moves the duck: put it in the circle at the bottom left and slide it, left and right to turn, up to go ahead. In the air, down comes down and the thumb off hovers. Tap it, a quick tap, to go faster, up to 3 times, or 2 when flying low (the small gauge over the stick shows the speed); a brake, or the thumb off for more than a second, brings back the cruise. The button on the right jumps on the ground, stops the duck in water, and in the air (UP) climbs while held. To land, come down to the ground. The arrows beside the vehicle name change vehicle. Once you have the star, the Giant button above JUMP makes you giant or tiny.' : `Arrows or ${wasd()} steer and move,` + ' the same everywhere: left and right turn, up and down climb and dive. Hold Shift to go fast; let go and press it again for a faster gear (3 in all). In the air the duck flies ahead by itself, calmly: hold Space to stop and look around (up and down then climb and come down), and let go to fly on. Space jumps on the ground and stops the duck in water. To land, come down to the ground. The keys 1 to 5 change vehicle, and ' + (azerty ? 'A' : 'Q') + ' and E step to the one before and after; G makes you giant or tiny once you have the star. Mouse: drag to steer, right button to go fast.'; }
  setHow();
  // the "load" mark is cleared here and not only on pagehide: in a frame without storage, what is written while the page
  // is being left is lost, and the next load took the reload for a crash and lowered the quality
  const reload = () => { Q.keep('load', ''); location.reload(); };
  // Graphics: nothing to choose before playing. Auto by default; the levels are plain buttons under Options (they were
  // hidden behind a small Change link, and a player looking for them missed it), with
  // a report a player can copy and paste to us. The choice is kept on this device; a change restarts the game.
  {
    const cur = Q.auto ? 3 : Q.tier;
    // a browser drawing without the graphics card (acceleration off, or a driver it refuses): the exact steps for this
    // browser, on the first screen until "Got it", and always under Options > Graphics
    if (Q.soft) {
      const how = accelHow();
      const how2 = how + ' If it is already on, the graphics driver may be too old for the browser: update it.';
      $('soft').querySelector('.how').textContent = how;
      $('gfxSoft').textContent = 'Your browser is drawing without the graphics card, so the game is slow. ' + how2; $('gfxSoft').style.display = '';
      if (!sget('duckventure.softOk')) $('soft').style.display = '';
      $('softOk').onclick = () => { sset('duckventure.softOk', 1); $('soft').style.display = 'none'; };
    }
    [$('qHigh'), $('qMed'), $('qLow'), $('qAuto')].forEach((b, i) => { if (i === cur) b.className = 'on'; else b.onclick = () => { Q.keep('gfx', i === 3 ? 'auto' : i); reload(); }; });
    $('gfxSay').textContent = Q.auto ? 'Auto: the game keeps itself smooth.' : ['High', 'Medium', 'Low'][Q.tier] + ', chosen on this device. Auto suits almost everyone.';
    $('perfCopy').onclick = async () => {
      const t = perfReport(), box = $('perfText'), say = $('perfSay');
      box.value = t; box.style.display = '';
      try { await navigator.clipboard.writeText(t); say.textContent = 'Copied. Paste it in a message to us.'; }
      catch (e) { box.focus(); box.select(); say.textContent = 'Select the text below and copy it.'; }
    };
  }
  const stamp = (iso) => { const bt = new Date(iso); return bt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + bt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
  try { $('ver').textContent = 'Build of ' + stamp(BUILD_TIME); $('verHud').textContent = 'build ' + stamp(BUILD_TIME); } catch (e) { /* no stamp */ }
  let newer = '';
  const checkNew = async () => {
    if (newer || !/^https?:$/.test(location.protocol) || document.hidden) return;
    try {
      const r = await fetch('version.txt?' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
      const v = (await r.text()).trim(); if (!/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) || v <= BUILD_TIME) return;
      newer = v; const go = () => { remember(); reload(); };
      for (const id of ['ver', 'verHud']) { const e = $(id); e.textContent = 'New version (' + stamp(v) + '): tap to load it'; e.classList.add('new'); e.onclick = go; }
    } catch (e) { /* offline, or a copy with no such file */ }
  };
  setTimeout(checkNew, 4000); setInterval(checkNew, 120000); document.addEventListener('visibilitychange', checkNew);
  if (typeof TALK === 'string' && TALK) $('talk').innerHTML = `<a href="${TALK}" target="_blank" rel="noopener">Talk to the agent</a> (private copy only)`;
  const panel = (id, on) => $(id).classList.toggle('on', on);
  // music: the little tunes of each place (music.js), on by default; the choice is kept on this device
  let musicOn = true; try { musicOn = localStorage.getItem('duckventure.music') !== '0'; } catch (e) { /* private mode */ }
  const showMus = () => { $('musOn').className = musicOn ? 'on' : ''; $('musOff').className = musicOn ? '' : 'on'; };
  const setMus = (on) => { musicOn = on; try { localStorage.setItem('duckventure.music', on ? '1' : '0'); } catch (e) { /* private mode */ } audio.setMusic(on); showMus(); };
  $('musOn').onclick = () => setMus(true); $('musOff').onclick = () => setMus(false); audio.setMusic(musicOn); showMus();
  const showTel = () => { const on = shareOn(); $('telOn').className = on ? 'on' : ''; $('telOff').className = on ? '' : 'on'; };
  $('telOn').onclick = () => { setShare(true); showTel(); askLive(); }; $('telOff').onclick = () => { setShare(false); showTel(); const el = $('liveNow'); if (el) el.style.display = 'none'; }; showTel();
  let bedOn = true; try { bedOn = localStorage.getItem('duckventure.bed') !== '0'; } catch (e) { /* private mode */ }
  const showBed = () => { $('bedOn').className = bedOn ? 'on' : ''; $('bedOff').className = bedOn ? '' : 'on'; };
  const setBed = (on) => { bedOn = on; try { localStorage.setItem('duckventure.bed', on ? '1' : '0'); } catch (e) { /* private mode */ } audio.setAmbience(on); showBed(); };
  $('bedOn').onclick = () => setBed(true); $('bedOff').onclick = () => setBed(false); audio.setAmbience(bedOn); showBed();
  // the opening view (src/game/intro.js), on by default; the choice is kept on this device. Off while its far view waits
  // behind the menu: the menu's picture goes back to the duck
  let introSet = sget(INTRO_KEY) !== '0';
  const showIntro = () => { $('izOn').className = introSet ? 'on' : ''; $('izOff').className = introSet ? '' : 'on'; };
  $('izOn').onclick = () => { introSet = true; sset(INTRO_KEY, '1'); showIntro(); };
  $('izOff').onclick = () => { introSet = false; sset(INTRO_KEY, '0'); showIntro(); if (intro.st.armed) intro.end(); }; showIntro();
  $('optBtn').onclick = () => panel('opts', true); $('optClose').onclick = () => panel('opts', false);
  $('aboutBtn').onclick = () => panel('about', true); $('aboutClose').onclick = () => panel('about', false);
  $('gamesClose').onclick = () => panel('games', false);
  addEventListener('keydown', (e) => { if (e.code === 'Escape') { const p = ['about', 'opts', 'games'].find((id) => $(id).classList.contains('on')); if (p) panel(p, false); } });

  let inRoom = false, room = null;
  // ---- the sonar (src/game/sonar.js, after "Sonar Trails", a player's version): key P or its button, in the sea only.
  // can(): 2 in the sea (under water, swimming, or in the boat: its height over the water under it, swells and all), 1
  // out of it for a moment (a leap, a beach: a ring already out runs on), 0 gone from the sea (flying, space, a room, a menu)
  const sonar = createSonar({ scene, P, life, audio, btn: $('sonar'), sound: () => soundOn, saw: (id) => creatures.hit(id),
    can: () => menu || inRoom || intro.on || space.world || space.scene || P.dry || P.sky || P.mode === 'fly' || P.mode === 'jet' ? 0
      : !journal.isOpen() && !postcard.isOpen() && P.pos.y < (P.mode === 'boat' ? P.water + 4 : 0.6) && terrain(P.pos.x, P.pos.z) < -1.5 ? 2 : 1 });
  const lookStore = { get() { try { return JSON.parse(sget('duckventure.look.v1') || 'null'); } catch { return null; } } };
  const roomCtx = { THREE, renderer, canvas, createDuck, lookStore, lightUniforms, audio: { context: () => audio.context(), get out() { return audio.out; } }, quality: { tier: Q.roomTier }, ui: $('ui'), requestExit: () => exitRoom() };
  const roomSize = () => { const s = gl.st, k = Math.min(1, Math.sqrt((Q.soft ? Math.max(s.W * s.H, 3e5) : Q.cls >= 5 ? 1280 * 720 : Q.mob ? 1600 * 900 : 2560 * 1440) / (s.DW * s.DH))); const w = Math.max(2, Math.round(s.DW * k)), h = Math.max(2, Math.round(s.DH * k)); renderer.setSize(w, h, false); return [w, h]; };
  const worldId = () => (space.world ? 'space' : P.mode === 'walk' && P.pos.y > 0 ? 'land' : P.pos.y > 2500 ? 'space' : P.pos.y > 0 ? 'sky' : P.can.swim ? 'swim' : 'sea');
  function enterRoom() {
    if (inRoom || menu) return;
    audio.door(); $('fade').classList.add('on');
    setTimeout(() => {
      room ||= createPettingRoom(roomCtx);
      inRoom = true; body.className = 'r' + (body.classList.contains('t') ? ' t' : '');
      gl.st.fixed = true; G.uWorldFx.value = 0;
      room.enter({ world: worldId() }); room.resize(...roomSize(), 1);
      $('fade').classList.remove('on');
    }, 300);
  }
  function exitRoom() {
    if (!inRoom) return;
    audio.door(); $('fade').classList.add('on');
    setTimeout(() => { room.exit(); inRoom = false; gl.st.fixed = false; renderer.setSize(gl.st.AW, gl.st.AH, false); G.uWorldFx.value = 1; body.className = 'g' + (body.classList.contains('t') ? ' t' : ''); redress(); snap(); $('fade').classList.remove('on'); }, 300);
  }
  $('nest').onclick = enterRoom;
  // The room built and its shaders handed to the GPU behind the menu, when the page is idle (never in play): its first
  // entry built 12 programs in one frame, 0.1 s with a warm shader cache and over a second cold in Chromium and Firefox.
  // Compiling runs in the browser's GPU process; when the room is entered later, its programs are ready.
  const atMenu = () => menu && !inRoom && body.classList.contains('m'); // (the menu itself, not the loading screen)
  // (only once the menu has stood still for 2 s: its veil is in and it draws at 20 frames a second, so the build's
  // one long frame lands on a still, blurred picture; at the first pause it came while the veil was still easing in)
  // everything in the scene drawn once by f(), the hidden things (flippers, wings, rings, spray, the sky from under the
  // sea...) and the things with nothing to draw yet included: three.js skips a draw of 0 instances or 0 vertices, so the
  // first real draw of trees, shoals, space rocks or the creatures' shadows came in mid-game, where Metal and Direct3D
  // build its pipeline
  function warmDraw(f) {
    const hid = [], cull = [], zero = [];
    scene.traverse((o) => { if (!o.visible) { hid.push(o); o.visible = true; } if (o.frustumCulled) { cull.push(o); o.frustumCulled = false; }
      const g = o.geometry; if (g && g.isInstancedBufferGeometry && g.instanceCount === 0) { zero.push([g, 'instanceCount']); g.instanceCount = 1; }
      if (g && g.drawRange && g.drawRange.count === 0) { zero.push([g.drawRange, 'count']); g.drawRange.count = Infinity; }
      if (o.isInstancedMesh && o.count === 0) { zero.push([o, 'count']); o.count = 1; } });
    try { f(); } catch (e) { console.warn('prewarm', e); }
    for (const o of hid) o.visible = false; for (const o of cull) o.frustumCulled = true; for (const [t, k] of zero) t[k] = 0;
  }
  let menuFor = 0, samplesDone = false;
  // behind the still menu, on idle moments: first the MSAA levels not built at load (one long frame on a first visit),
  // then the room
  const roomWarm = () => { if (room || inRoom) return; menuFor = atMenu() ? menuFor + 1 : 0; if (menuFor < 4) { setTimeout(roomWarm, 500); return; }
    (window.requestIdleCallback || ((f) => setTimeout(f, 1)))(() => { if (room || inRoom) return; if (!atMenu()) { menuFor = 0; setTimeout(roomWarm, 500); return; }
      if (!samplesDone) { samplesDone = true; warmDraw(() => gl.warmSamples(scene, camera, true)); menuFor = 2; setTimeout(roomWarm, 500); return; }
      try { room = createPettingRoom(roomCtx); room.prewarm(); } catch (e) { console.warn('room warm-up', e); } }, { timeout: 1500 }); };
  setTimeout(roomWarm, 500);
  let featherN = 0; // (shown beside the rings, bottom left)
  function feathers(say) {
    if (!lookShop || !lookShop.setFound) return;
    try {
      const n = (save.trails | 0) + (save.places ? save.places.length : 0) + (save.drove ? save.drove.length : 0), news = lookShop.setFound(n, { total: 40, noun: ['feather', 'feathers'] }); featherN = n;
      if (say && news && news.length) setTimeout(() => toastLater('Unlocked: ' + news.map((u) => u.label).join(', '), 'In the room · ' + n + (n > 1 ? ' feathers' : ' feather'), 4200, () => audio.pickup(aState.medium === 'water' ? 0 : -2)), 2400);
    } catch (e) { console.warn('feathers', e); }
  }
  let dress = null;
  function redress() {
    if (!applyLook || !lookShop) return;
    try { if (!dress) dress = applyLook(duck, lookShop.get(), { lite: true, renderer, lightUniforms, tier: Q.tier }); else dress.setLook(lookShop.get()); }
    catch (e) { console.warn('look not applied', e); }
  }
  feathers(false);
  if (switched && switched.ok && switched.kind === 'new' && params.get('duck') !== 'plain') {
    try { if (lookShop && lookShop.randomize) lookShop.randomize(renderer); else sset('duckventure.look.v1', ''); } catch (e) { console.warn('no random duck', e); }
  }
  redress(); if (lookShop) lookShop.subscribe(() => { if (!inRoom) redress(); });

  // ---- resize
  function resize() {
    gl.resize();
    camera.aspect = gl.st.W / gl.st.H; camera.updateProjectionMatrix();
    if (inRoom && room) room.resize(...roomSize(), 1);
  }
  addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 200));
  // In a window half a screen wide the goal line, centred, ran under the Customize button and lost its distance. The
  // button then says less: two short lines, then only its icon. Its left edge at each of the three is measured once per
  // window size (the phone's own layout aside); the goal line is read at most twice a second, when its words change.
  const NEST_FIT = ['', 'short', 'icon'], nestFit = { left: null, lvl: 0, t: -1, x: 0 };
  addEventListener('resize', () => { nestFit.left = null; nestFit.t = -1; clearTimeout(nestFit.later); nestFit.later = setTimeout(fitNest, 250); });
  function fitNest() {
    const n = $('nest'); if (!n) return;
    if (innerWidth <= 760) { if (nestFit.lvl) { nestFit.lvl = 0; n.dataset.fit = ''; } return; }
    // a goal line on more than one line (a narrow window) moves the gem count down by what it grew
    { const g = goal.getBoundingClientRect(), c = getComputedStyle(goal), lh = parseFloat(c.lineHeight) || 1.4 * parseFloat(c.fontSize);
      const x = g.width < 2 ? 0 : Math.round(g.height - lh - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom)), two = x > 2;
      if (two !== goal.classList.contains('two') || (two && x !== nestFit.x)) { nestFit.x = two ? x : 0; goal.classList.toggle('two', two); document.documentElement.style.setProperty('--goalX', nestFit.x + 'px'); } }
    if (!nestFit.left) {
      const L = NEST_FIT.map((f) => { n.dataset.fit = f; const r = n.getBoundingClientRect(); return r.width > 2 ? r.left : null; });
      n.dataset.fit = NEST_FIT[nestFit.lvl]; if (L.includes(null)) return; nestFit.left = L;
    }
    const a = goal.getBoundingClientRect(); if (a.width < 2) return;
    let lvl = 0; while (lvl < 2 && a.right + 10 > nestFit.left[lvl]) lvl++;
    if (lvl !== nestFit.lvl) { nestFit.lvl = lvl; n.dataset.fit = NEST_FIT[lvl]; }
  }
  resize();

  // ---- frame
  const camVel = new THREE.Vector3(), lastCam = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
  let spinS = -1; const spinQ = new THREE.Quaternion(), spinT = new THREE.Vector3();   // the clock (save.secs) when the Earth last turned under the duck (below)
  const auto = { on: false, x: 0, y: 0, go: 0, boost: 0, cruise: 1 };
  const perf = { n: 0, sum: 0, max: 0, list: new Float32Array(4096) };
  let last = 0, time = 0, hudT = 0, expo = 0.62, stepPhase = 0, igpuTold = false, hzN = 0; const hzGaps = new Float32Array(90);
  const arrow = $('arrow'), arrowD = $('arrowD'), goal = $('goal'), spd = $('spd'), stick = $('stick'), fpsEl = $('fps');
  // (flying under the edge of space the stick pushed ahead is the calm pace, gear 1 itself: 3 levels there, calm, gear 2
  // and gear 3; player.js counts a tap there one gear higher)
  const lowFly = () => (P.mode === 'fly' || P.mode === 'jet') && P.pos.y < 12000 && !P.sky && !P.drop;
  const stickTop = () => (P.mode === 'jet' && P.pos.y > 12000 ? P.gearMax + 1 : lowFly() ? 3 : 4); // the stick's levels: the cruise and the gears
  // the level the stick's gauge shows, and the speed line in space says: the stick's own while it is shown, else the gear
  const stickK = () => { const s = input.state.stick; return (s.on || s.wait) && s.thumb ? Math.min(s.lvl, stickTop()) : P.boostHeld ? (stickTop() > 4 ? P.gear : P.lg) + 1 : 1; };
  const stickDot = stick.querySelector('.dot'), stickLv = stick.querySelector('.lv'), stickRest = $('stickRest'), lvShown = { n: 0, k: -1, rest: null };
  let stopWas = false, goalText = '', gearText = '', rush = 0, gearMWas = '', wingClimb = 0; const gearTip = $('gearTip'), gearM = $('gearM');

  let paused = false, veilT = 1;
  // CSS's "ease", cubic-bezier(.25, .1, .25, 1): x(t) solved by a few Newton steps, then y(t)
  const ease = (x) => { if (x <= 0 || x >= 1) return x; let t = x; for (let i = 0; i < 5; i++) t -= (0.75 * t * (1 - t) + t * t * t - x) / (0.75 * (1 - 2 * t) + 3 * t * t); return 0.3 * (1 - t) * (1 - t) * t + 3 * (1 - t) * t * t + t * t * t; };
  const FPS = params.has('fps') ? +params.get('fps') : 60, CAP = !params.has('fps') || FPS > 0;
  let prevNow = 0, prevCb = 0, menuSince = -1, lowRate = false, since = 0, gi = 0, every = 1, iv = 1000 / 60, fastN = 0;
  const gaps = new Float32Array(8), gs = new Float32Array(8);
  // the performance report (Options > Graphics): nothing personal, nothing sent; the player copies it
  function perfReport() {
    const q = gl.quality(), f = q.frames(60000), rate = Math.round(1000 / hz), dpr = +(devicePixelRatio || 1).toFixed(2), drawn = Math.round(1000 / (Math.max(1, Math.floor(1000 / FPS / hz + 0.2)) * hz));
    const ms = (v) => v.toFixed(1) + ' ms', moves = q.moves;
    return ['MicroDuckventure performance report',
      $('ver').textContent || '',
      'Graphics chip: ' + (Q.gpu || 'not given by the browser'),
      'Graphics acceleration: ' + (Q.soft ? 'OFF (the browser draws on the processor)' : 'on'),
      'Browser: ' + browserName(),
      `Screen: ${screen.width} x ${screen.height}, window ${innerWidth} x ${innerHeight} at ${dpr}x, ${rate} Hz; the game aims at ${drawn} frames a second`,
      `Graphics: ${q.level}${q.auto ? `, rung ${q.rung} of ${q.rungs - 1} (0 is the best)` : ''}: ${q.W} x ${q.H} pixels, MSAA ${q.aa ? q.aa + 'x' : 'off'}, light rays ${q.rays}, draw distance ${Math.round(q.det * 100)} %; scenery ${['High', 'Medium', 'Low'][q.tier]}`,
      `Last minute of play${f.n < 600 ? ' (play a minute first for a useful report)' : ''}: ${f.n} frames, median ${ms(f.p50)}, p99 ${ms(f.p99)}, ${f.slow} slow (a refresh missed), hitches over 50 ms: ${f.h50}, over 100 ms: ${f.h100} (worst ${Math.round(f.worst)} ms)`,
      q.gpuMs > 0 ? 'GPU time a frame: ' + ms(q.gpuMs) + (q.clock ? '' : ' (not used: it reads high on this system)') : 'GPU time a frame: not measured by this browser',
      q.auto ? `Auto this visit: ${moves.down} down, ${moves.up} up, ${moves.back} tries taken back${q.cpuBound ? `, ${q.cpuBound} slow seconds not caused by the picture` : ''}; place: ${q.place || 'menu'}` : '',
    ].filter(Boolean).join('\n');
  }
  function loop(now) {
    requestAnimationFrame(loop);
    if (paused) return;
    if (CAP) {
      if (prevCb) {
        gaps[gi++ & 7] = now - prevCb;
        if (gi >= 8) { gs.set(gaps); gs.sort(); iv = (gs[3] + gs[4]) / 2; every = Math.max(1, Math.floor(1000 / FPS / iv + 0.2)); if (iv < hz * 0.85 && gs[7] < hz * 1.5) { if (++fastN >= 24) { hz = snapRefresh(iv, hz); fastN = 0; } } else fastN = 0; } // (a faster screen than at boot, the window moved: 24 callbacks in a row at a faster even rate, no long gap among them. The quick catch-up callbacks after a long frame are not a screen: in a headless WebKit they made the refresh flip between 60, 75, 90 and 100 Hz, and frames on time looked late)
      }
      prevCb = now;
      if (menu && !inRoom) { if (menuSince < 0) menuSince = now; } else menuSince = -1;
      const idle = menuSince >= 0 && now - menuSince > 2000;
      if (idle) { if (prevNow && now - prevNow < 45) return; }
      else if (FPS > 0 && ++since < every && now - prevNow < 1000 / FPS - iv / 2) return;
      since = 0; prevNow = now;
      lowRate = idle;
    }
    frame(now);
  }
  function frame(now) {
    const dtr = now - last; last = now;
    // the menu's veil (blur, darker, 6 % larger) eased in and out over 0.8 s with CSS's "ease" curve, as the canvas's
    // CSS filter did, now drawn by the game's last pass: the filter's transition made the compositor re-blur the whole
    // picture at each frame (Firefox drew half its frames for 0.8 s after Dive in and at each pause)
    // (it leaves in a third of the time under the opening view, whose first half second holds the far view still)
    veilT = clamp(veilT + (menu && !inRoom ? 1 : intro.on ? -3 : -1) * min(dtr, 100) / 800, 0, 1); gl.fx.veil = ease(veilT);
    let dt = dtr / 1000; if (dt > 0.1) dt = 0.1; if (!(dt > 0)) dt = 1 / 60;
    time += dt; G.uTime.value = time;
    if (perf.n < 4096) perf.list[perf.n] = dtr; perf.n++; perf.sum += dtr; if (dtr > perf.max) perf.max = dtr;
    const tDt = window.__fixedDt || 0; if (tDt) dt = tDt;

    if (inRoom) { aState.mode = 'room'; room.update(dt, time); room.render(); tel.tick(dt, document.visibilityState === 'visible', 'room', null); return; } // (the game's sound steps back in the room, and its tune stops)
    if (!menu && !lowRate && dtr > 0 && dtr < 250) { hzGaps[hzN++ % 90] = dtr; if (hzN % 90 === 0) hz = recheckRefresh(hzGaps, hz); }
    gl.st.hz = hz; if (!lowRate) gl.adapt(dtr, menu, CAP && FPS > 0 ? Math.max(1, Math.floor(1000 / FPS / hz + 0.2)) * hz : hz); // (20 frames a second behind the menu are a choice, not a slow GPU. A frame is judged by the interval it was meant for: the cap's step on the screen's refresh measured at boot, at 60 Hz too, where a missed refresh is the judder the eye sees; never by the gaps between callbacks, which grow with the load)
    if (!menu) gl.place(worldId() + (!space.world && storm.pos.distanceTo(P.pos) < 700 ? ' storm' : '')); // (each place keeps its own quality rung: the storm's never dims the fair sky)
    if (gl.st.W !== lastW || gl.st.H !== lastH) { lastW = gl.st.W; lastH = gl.st.H; camera.aspect = lastW / lastH; camera.updateProjectionMatrix(); }

    if ((menu && played || postcard.isOpen() || postcard.isBusy()) && !auto.on && !tDt && !goWait) { time -= dt; G.uTime.value = time; aState.speed = 0; aState.boost = 0; gl.frame(scene, camera); tel.tick(dt, false, 'menu'); return; }   // (the play data's clock runs on in a pause: a paused player still counts as playing now. Only the HUD's tick sent the heartbeat, so a pause over 2 minutes dropped out of the count)
    if (DV.pilot && !menu && !inRoom) pilot(dt);
    P.vmax = space.clearance < 1e8 ? 0.5 * space.clearance : Infinity;   // gears: no faster than half the distance to the nearest ground per second
    // once a game, out among the stars: why most stars have no name
    if (!save.toldStars && !menu && !space.world && P.pos.y > 20000 && (P.mode === 'jet' || P.mode === 'fly' || P.mode === 'boat')) { save.toldStars = 1; toastLater('Among the stars', 'Every world you can visit shows its name; the other stars are too far', 6500, null, () => !!space.world || P.pos.y < 12000); }
    if (!gearTold && P.mode === 'jet' && P.pos.y > 15000 && P.boostHeld) { gearTold = true; setTimeout(() => toast('Space!', 'More gears up here: see the meter, bottom left', 4200), 1200); } // (the keys themselves: on the meter)
    input.setTop(stickTop());
    const I = auto.on ? auto : menu || intro.on ? IDLE : input.update(dt);
    if (I === input.state) { I.inv = save.invY ? 1 : 0; I.flip = I.inv && (P.mode === 'swim' || P.mode === 'fly' || P.mode === 'jet') ? 1 : 0; if (I.flip) I.y = -I.y; eyeStep(dt, I); }
    blockT = P.mode === 'walk' && I.go && P.ahead && P.grounded && P.speed < 0.7 * P.size ** 0.36 && !menu && !inRoom ? blockT + dt : 0;
    if (blockT > 2) { blockT = -12; toast('Blocked?', touchUI() ? 'JUMP over it, or turn away' : 'Space jumps over it', 3200); }
    if (!firstMove && I.go && !menu) { firstMove = true; $('toast').classList.remove('on'); }
    if (auto.on) input.update(dt);
    space.travel(P, WARP);
    { const w = goWait; if (w && (++w.n > 240 || (w.n > 2 && w.f())) && goWait === w) goWait = null; } // (a test shortcut's second step; it may set a third)
    const away = !!space.world;
    // the time of day where the duck is (src/game/daynight.js); in the petting room and on the other worlds, day
    daynight.update(save.secs || 0, P.pos.x, P.pos.z, away || inRoom, env.alt || 0, env.under ? Math.max(0, -camera.position.y) : 0);
    newYear.update(dt, away || inRoom, env, daynight.st.night);
    P.pace = away && space.world.pace || 1;   // (a world built to a giant's measure: the duck moves at a giant's pace there, player.js)
    { const dry = away && !space.world.sea; if (P.dry !== dry && (space.world || null) === wasAway) P.dry = dry; }   // a lake to go down into: over it the game's y = 0 is its water's level (space.world.sea)
    // Lake Wampo opens when every gem is found (or for a test visit); the trail of star dust leads there until the duck has been
    space.wampo.open = !!save.allGems || wampoTest;
    // Lake Wampo, once open: the way leads to its world, then to the lake's shore, then to the big dog in the lake's
    // middle, until the duck has been by the dog (lakeD: metres to the dog; lakeNear: the pointer takes over from the
    // world's name within 300 km)
    lakeD = space.wampo.open ? P.pos.distanceTo(space.spots.wampoDog) : 1e12; lakeNear = lakeD < 300e3;
    // (the lake's finds, the catfish, the toy boat and the clam: once reached, each one's column of bubbles is gone for good;
    // world/space/lakefinds.js sets the bits, the save keeps them)
    if ((space.wampo.seen | 0) !== (save.lakeSeen | 0)) { space.wampo.seen |= save.lakeSeen | 0; save.lakeSeen = space.wampo.seen; store(save); }
    if (space.wampo.open) {
      if (away && space.world.id === 'wampo' && !save.wampo && save.allGems) { save.wampo = 1; store(save); }
      { const inW = away && space.world.id === 'wampo'; if (inW && !lakeIn && !save.dog) lakeQuiet = performance.now() + 40000; lakeIn = inW; if (save.dog || !inW) lakeQuiet = 0; }
      if (!save.lake && lakeD < 3100) { save.lake = 1; store(save); toastLater('The lake', 'A big dog sleeps in the middle', 5200); }
      // (on the dog's head the duck is about 1 km from its middle: that counts as having reached it)
      if (!save.dog && lakeD < 1500) { save.dog = 1; store(save); toastLater('The big dog', 'Fast asleep on a sandbank · you can walk on its back', 5200); }
    }
    // (from afar the way leads to a point 22 km over the lake, where the lake, the dog and the giant are all in view,
    // then down to the shore: straight at the shore it ran along the ground for 100 km, slowly)
    lakeAim = !space.wampo.open || save.dog ? null : save.lake ? space.spots.wampoDog : lakeD > 30e3 ? space.spots.wampoOver : space.spots.wampo;
    space.guideTo = lakeAim || undefined;
    // (which world, not only whether there is one: from a world straight to another, by a test shortcut or between
    // two near moons, the ground and the gravity must follow)
    if ((space.world || null) !== wasAway) { wasAway = space.world || null; if (wasAway) tel.ev('enter', 'world:' + wasAway.id); setGround(away ? space.world.ground : null); P.dry = away; P.grav = away ? space.world.g : 1; quest.away = away; rings.mesh.visible = !away; boat.group.visible = ramps.group.visible = false; life.group.visible = !away; spray.mesh.visible = !away; }
    carsNear(I);
    petDog(I);
    if (P.veh && P.sizeT > 1.5) stepOut();
    if (PIT && !away && P.mode === 'walk' && P.size < 1.5 && save.gems.pressure) {
      const dx = deltaW(P.pos.x - PIT.x), dz = deltaW(P.pos.z - PIT.z), r = hypot(dx, dz);
      if (!pitLift.on && r < PIT.r1 && P.pos.y < PIT.top - 10) { pitLift.wait += dt; if (pitLift.wait > 1.4) { pitLift.on = true; pitLift.said = false; } } else if (!pitLift.on) pitLift.wait = 0;
      if (pitLift.on) {
        const k = r > 0.5 ? 1 / r : 0, ox = k ? dx * k : 0, oz = k ? dz * k : -1; // outwards, from the middle
        if (!pitLift.said) { pitLift.said = true; toast('Bubbles!', 'The gem lifts you out', 2600); }
        P.grounded = false;
        // (a walker's sideways speed is its feet's: the bubbles move the duck itself)
        if (P.pos.y < PIT.top + 4) { P.vel.y = 26; const k2 = min(1, 2 * dt); P.pos.x -= ox * min(r, 3) * k2; P.pos.z -= oz * min(r, 3) * k2; } // up the middle of the shaft
        else { P.vel.y = 0.4; P.pos.x += ox * 13 * dt; P.pos.z += oz * 13 * dt; }                                                             // then over the edge, level
        pitLift.bub -= dt; if (pitLift.bub <= 0) { pitLift.bub = 0.07; life.burst(P.pos.x, P.pos.y - 0.6, P.pos.z, 5, 1.6, 0.14); }
        if (r > PIT.r2 + 4 && P.pos.y > PIT.top - 2) { pitLift.on = false; pitLift.wait = 0; }
      }
    } else if (pitLift.on) { pitLift.on = false; pitLift.wait = 0; }
    // the boat that sails in the sky: shown while the duck flies; coming down on the sea, it is the boat again
    P.sky = !!P.skyBoat && (P.mode === 'fly' || P.mode === 'jet'); if (skyT > 0) skyT -= dt;
    // the boat sails in space only: under 12 km over the Earth it falls (player.js, P.drop), and says so once
    { const was = P.drop; P.drop = P.sky && !away && !P.dry && P.pos.y < 12000;
      if (P.drop) dropTop = max(dropTop, P.pos.y); else if (!P.sky) dropTop = 0;
      if (P.drop && !was && skyT <= 0) toast('The boat falls', 'It sails in space only · ' + (touchUI() ? 'take the wings or the jetpack to fly' : 'keys 4 or 5 to fly'), 2800);
      // it met the land, or it carries a giant down to the sea: the boat is put away; the duck stands there, the giant flies on
      if (P.drop && skyT <= 0) { const gh = terrain(P.pos.x, P.pos.z), big = P.size >= 1.5;
        if (big ? P.pos.y < max(gh, 0) + 3 * P.size : gh > -1.5 && P.pos.y - gh < 2.5) {
          save.sky = 0; store(save); applyParts(); P.sky = P.drop = false;
          if (!big) { player.setMode('walk'); P.grounded = false; P.vel.multiplyScalar(0.15); buzz([20, 30, 20]); }
        } } }
    if (P.sky && !away && skyT <= 0 && P.size < 1.5 && P.pos.y < 1.6 && P.vel.y <= 0.5 && terrain(P.pos.x, P.pos.z) < -1.5) {
      save.ride = 2; save.sky = 0; store(save); applyParts(); player.setMode('boat'); P.pos.y = max(P.pos.y, 0); P.pitch = 0; P.sky = false; audio.splash(0.6);
      if (dropTop > 11000) tricks.hit('meteor'); dropTop = 0; // (the boat let fall from the edge of space to the sea)
    }
    if (!menu) labRides.frame(I); // FROM LAB
    lab.frame(I);
    P.lakeSwim = away && space.world.id === 'wampo' ? LAKE_SWIM : null;
    // (its water is round: the game's frame turns with it every 120 m (space/index.js) and the duck kept its heading in space,
    // so a level swim came up through the surface in 7 s at these speeds: in the lake the heading turns with the water)
    if (P.lakeSwim && P.mode === 'swim') P.pitch -= Math.hypot(P.vel.x, P.vel.z) / space.world.r * dt;
    player.update(dt, I);
    if (P.brk && I === input.state && !(P.mode === 'jet' && P.pos.y > 12000)) input.dropGear();   // (held in space, the gear stays: player.js) // a brake brings the phone's stick back to the cruise
    guide.update(dt, I);
    { const s = save.secs || 0, dx = away || inRoom || !space.turn || spinS < 0 ? 0 : -daynight.spin(space.earthAlt) * Math.min(Math.max(s - spinS, 0), 0.25); spinS = s;
      if (dx) { player.shift(dx, 0); space.turn(dx); rings.shift(dx, 0); gems.warped(spinQ, spinT.set(dx, 0, 0)); lastCam.x += dx; } }
    if (!away && (Math.abs(P.pos.x) >= HALFW || Math.abs(P.pos.z) >= HALFW) && (space.shift || P.pos.y < 9000)) {
      const dx = wrapW(P.pos.x) - P.pos.x, dz = wrapW(P.pos.z) - P.pos.z;
      player.shift(dx, dz); if (space.shift) { space.shift(dx, dz); rings.shift(dx, dz); } wraps++;
      // (the clock's place, daynight.js: only a real crossing, one period; a jump of several is a teleport or the space
      // frame's turn, not a journey round the world)
      { const kx = Math.round(dx / (2 * HALFW)), kz = Math.round(dz / (2 * HALFW)), L = save.lap, S = daynight.SPREAD;
        if (Math.abs(kx) <= 1 && Math.abs(kz) <= 1) { L[0] = (L[0] - kx) % S; L[1] = (L[1] - kz) % S; } }
    }
    if (starItem && !starItem.got && !starItem.pulled && space.goal) starItem.pos.copy(space.goal); // the star lives in space: it moves when space is shifted
    if (reactorItem && !reactorItem.named && space.places) { const w = space.places.find((p) => p.id === (space.reactorWorld || 'moon')); if (w) { reactorItem.hint = 'A reactor hums on ' + onName(w.name); reactorItem.named = true; } }
    if (reactorItem && !reactorItem.got && !reactorItem.pulled && space.spots && space.spots.reactor) { reactorItem.pos.copy(space.spots.reactor); if (away) reactorItem.pos.y += 5; }
    if (starItem && space.goalWorld && !starItem.onWorld) {
      starItem.onWorld = true; const w = (space.places || []).find((p) => p.id === space.goalWorld);
      // (the Lab's giants' world: the Amount gem on Bramble gives it, gems.got; the goal only points the way)
      if (space.bramble) { starItem.r = 0.001; starItem.mag = 0; starItem.hint = 'Something glows on ' + (w ? onName(w.name) : 'another world') + ', where everything is too big'; }
      else { starItem.r = 25; starItem.mag = 90; starItem.hint = 'A star waits on ' + (w ? onName(w.name) : 'another world'); }
    }
    const sail = P.mode === 'boat' || P.sky;
    // the first landing on foot with wings: how to take off again (a run no longer does it, so a newcomer is told once)
    if (P.mode === 'walk' && (modeWas === 'fly' || modeWas === 'jet') && P.can.fly && !save.toldTakeOff && !menu && !DV.pilot) {
      save.toldTakeOff = 1; store(save); toast('On foot', (touchUI() ? 'JUMP' : 'Space') + (P.size > 1.5 ? ' twice' : '') + ' takes off again · ' + (touchUI() ? 'tap the stick to run' : 'Shift runs'), 3600);
    }
    if ((P.mode === 'fly' || P.mode === 'jet') && modeWas && modeWas !== 'fly' && modeWas !== 'jet' && !save.toldInv && !save.invY && !menu && !DV.pilot) { const inv = invTip(); if (inv) toastLater('Flying', inv.slice(4), 4200); }
    if (P.mode !== modeWas || sail !== sailWas) { // the boat is the duck's while it rides; left on the water, it stays moored where it was
      if (sail && !sailWas) boat.ride(true); else if (!sail && sailWas) { boat.ride(false); if (modeWas === 'boat') boat.moor(P.pos.x, P.pos.z); else boat.moor(null); }
      modeWas = P.mode; sailWas = sail;
    }
    if (boatItem && !boatItem.got && boat.chainTop.y > -100) { boatItem.pos.x = boat.chainTop.x; boatItem.pos.z = boat.chainTop.z; }
    const upright = sail || P.mode === 'drive';
    duck.animate({ onStep, mode: upright ? 'walk' : P.mode === 'climb' ? 'swim' : P.mode, size: P.size, grounded: P.mode === 'drive' ? true : P.grounded, gait: upright ? 0 : clamp(hypot(P.vel.x, P.vel.z) / P.top, 0, 1), dist: hypot(P.vel.x, P.vel.z) * dt / (5 * P.size), speed: P.speed / 4 / Math.pow(P.size, 0.36), moving: P.moving, boost: P.boost, turn: P.turn, climb: P.climb, dt,
      // with the head lamp on, the head looks where the camera looks, as the lamp does (src/game/headlamp.js)
      look: headLamp.on > 0.02 ? (camera.getWorldDirection(lookV), atan2(sin(atan2(lookV.x, -lookV.z) - P.yaw), cos(atan2(lookV.x, -lookV.z) - P.yaw))) : undefined });

    // the world's light on the duck (the same formulas as the shaders)
    const y = away ? 1 : P.pos.y, sunV = G.uSun.value; // (on another world: no sea, daylight)
    if (y < 0) {
      const dd = 0.5 + 0.5 * clamp(-y / 30, 0, 1), k = y / sunV.y;
      sun.color.setRGB(1.7 * exp(0.056 * k) * dd, 1.6 * exp(0.0245 * k) * dd, 1.45 * exp(0.017 * k) * dd);
      const a = 1.3 * (0.55 + 0.45 * clamp(-y / 30, 0, 1));
      hemi.color.setRGB(0.22 * exp(0.056 * y * 1.2) * a + 0.02, 0.60 * exp(0.0245 * y * 1.2) * a + 0.03, 0.80 * exp(0.017 * y * 1.2) * a + 0.04);
      hemi.groundColor.copy(hemi.color).multiplyScalar(0.35);
    } else { sun.color.setRGB(1.7 * 2.4, 1.6 * 2.4, 1.45 * 2.4); hemi.color.setRGB(0.8, 1.1, 1.5); hemi.groundColor.setRGB(0.45, 0.42, 0.36); }
    { const L = daynight.st.light, A = daynight.st.amb; sun.color.r *= L[0]; sun.color.g *= L[1]; sun.color.b *= L[2]; hemi.color.r *= A[0]; hemi.color.g *= A[1]; hemi.color.b *= A[2]; hemi.groundColor.r *= A[0]; hemi.groundColor.g *= A[1]; hemi.groundColor.b *= A[2]; }   // (day and night)
    if (!away && !inRoom) newYear.duckLight(hemi);   // (the fireworks' light on the duck)
    headLamp.update(dt, P, daynight.st.lamps, away || inRoom || !duck.root.visible, camera);   // (src/game/headlamp.js)
    { const k = headLamp.on; hemi.color.r += 0.05 * k; hemi.color.g += 0.045 * k; hemi.color.b += 0.035 * k; }   // (the lamp's spill on the duck itself)
    sun.position.copy(P.pos).addScaledVector(sunV, 50); sun.target.position.copy(P.pos);
    lightUniforms.uSunCol.value.copy(sun.color); lightUniforms.uSkyCol.value.copy(hemi.color); lightUniforms.uGroundCol.value.copy(hemi.groundColor);

    { const p = space.wampo.pet;   // stroking the sleeper: the view is the hand's
      if (p && p.busy) { if (p.on) { petWas = true; if (petAir) { P.pos.copy(petHold); P.vel.set(0, 0, 0); } } else if (petWas) { petWas = false; audio.chirp(); if (petAir) P.vel.copy(petVel); } p.cam(camera, dt); } }
    intro.apply(dt);   // the opening view: from the follow camera's pose, the pose of the way down to it
    space.marks = gems.marks = intro.marks * (1 - quest.hush);   // (and the far markers kept out of its far part; and out of the New Year's countdown and finale, newyear.js)
    if (DV.free) { camera.position.fromArray(DV.free.pos); camera.lookAt(DV.free.look[0], DV.free.look[1], DV.free.look[2]); if (DV.free.fov) { camera.fov = DV.free.fov; } }
    camera.updateMatrixWorld();
    G.uCam.value.copy(camera.position);
    camVel.copy(camera.position).sub(lastCam).multiplyScalar(1 / dt); if (camVel.lengthSq() > 1e6) camVel.set(0, 0, 0); lastCam.copy(camera.position);
    G.uDuck.value.set(P.pos.x, P.pos.y, P.pos.z, 0.95 * P.size); G.uDuckVel.value.copy(P.vel);
    const under = camera.position.y < 0 && !away;
    sonar.update(dt);
    { const cy = camera.position.y; camera.near = under ? 0.25 : max(clamp(0.25 + (cy - 20) * 0.01, 0.25, 1.5), 0.2 * P.size); camera.far = under ? 420 : cy > 9000 || away ? 4e6 : 70000 + cy * 4; camera.updateProjectionMatrix(); }
    if (!away) { sea.update(dt, camera, camVel); life.update(dt, camera, P); flora.update(dt, camera, P, env); } else flora.group.visible = false; // sea pass
    if (dress && dress.update) dress.update(dt, G.uTime.value, 0);
    if (boingN && time >= boingAt) { audio.boing(boingN); boingN = 0; }
    env.alt = away ? space.earthAlt : camera.position.y + (space.earthAlt - P.pos.y); env.under = under; env.size = P.size; env.mode = P.mode; env.dt = dt;
    motes.update(dt, camera, P, env); // sea pass
    fireflies.update(daynight.st.lamps, away || inRoom, camera.position.y, away ? 0 : terrain(camera.position.x, camera.position.z));
    lanterns.update(dt, daynight.st.lamps, away || inRoom, env.under, camera.position);
    env.space = sstep(9000, 30000, env.alt); G.uSpace.value = env.space;
    G.uCurve.value = 1 / (2 * 600000) * sstep(1500, 12000, env.alt); // the horizon starts to curve high up
    sky.update(dt, camera, P, env); if (!away) land.update(dt, camera, P, env); space.update(dt, camera, P, env);
    { const low = !away && env.alt < 6000; if (low && space.U && space.U.uSp && space.U.uSp.value.x > 0) space.U.uSp.value.set(0, 0, 0, 0);
      const cover = space.U && space.U.uSp && !low ? space.U.uSp.value.x : 0, seen = cover < 0.999 && !away; sea.group.visible = seen; gl.fx.water = seen || (away && !!space.world.sea); land.group.visible = seen; }
    const qs = quest.update(dt, P, camera, (it) => give(it.id));
    ducklings.update(dt, P, env, camera, away);
    nest.update(dt, P, space.world); nestTick(dt);
    tricks.update(dt, { dry: away, terrain });
    creatures.update(dt, camera, { away, quiet: menu || intro.on, isNight: daynight.st.night > 0.5 });
    if (space.fauna) { if (!faunaIn && space.fauna.list) { faunaIn = true; creatures.extend(space.fauna.list); } if (!menu && !intro.on && space.fauna.near) for (const id of space.fauna.near) creatures.hit(id); }
    gems.update(dt, camera, P, away); storm.update(dt, camera, P, away); secret.frame(); miles(dt); if (!menu) save.secs = (save.secs || 0) + dt;
    // the Time gem: one full lap on the Cheese Moon's train (it goes faster and faster while the boost is held)
    if (P.mode === 'drive' && P.veh && P.veh.rail) {
      if (lap.car !== P.veh) { lap.car = P.veh; lap.d = 0; lap.said = 0; }
      lap.d += (P.drv || 0) * dt; // (the distance really covered: v.s wraps round the moon)
      const done = Math.abs(lap.d) / P.veh.rail.length; lap.pct = min(100, Math.floor(done * 100));
      if (!save.gems.time) { if (done >= 1) gems.give('time'); else if (done > 0.5 && !lap.said) { lap.said = 1; toast('Half a lap', 'Keep going: something waits at the end', 2600); } }
    } else if (lap.car) { lap.car = null; lap.pct = -1; }
    if (!homeSet && perf.n > 3) settleHome();
    if (!away && Math.abs(time - hudSent) > 0.5) { hudSent = time; const R = hudRects(); rings.setHud(RING_HUD.map((id) => R.find((r) => r[4] === id)).filter(Boolean), innerWidth, innerHeight); }
    if (!away) { rings.update(dt, P, camera, qs.goal, space.guide); spray.update(dt, P); ramps.update(dt, camera, P, env); }
    if (!away || P.sky || space.world.sea) boat.update(dt, P, env, time); else boat.group.visible = false; // (the boat sails among the stars too)
    lab.update(dt, camera, away); // LAB (after the boat: the comet surf leans the boat the game has just placed)
    labRides.update(dt, camera, away); // FROM LAB (after the boat: the comet surf leans the boat the game has just placed)

    // post: exposure by depth, speed blur towards where we are heading, a flash on big moments
    const ek = clamp((-camera.position.y - 8) / 26, 0, 1);
    expo = damp(expo, under ? 0.62 * (0.6 + 0.4 * ek) * (1 - 0.55 * pitDark(camera.position.x, camera.position.y, camera.position.z)) : 0.36, 3, dt);
    const onRailFx = P.mode === 'drive' && P.veh && P.veh.rail, railFx = onRailFx ? clamp(Math.log(max(P.speed, 60) / 60) / Math.log(40), 0, 1) : 0;
    if (onRailFx) P.veh.boost = clamp((P.railT || 0) / 4, 0, 1) * (0.45 + 0.55 * railFx);
    // a small station: the train has stopped at its platform (player.js), the game names it once
    if (P.station !== lastStation) { lastStation = P.station; if (lastStation && P.mode === 'drive') toast(lastStation.name, touchUI() ? 'A small station · push the stick to go on, or change vehicle to step off' : 'A small station · Up to go on, keys 1 to 5 to step off', 2600); } // ("thumb up" read as "lift the thumb")
    const sf = (onRailFx ? railFx * railFx : P.mode === 'drive' ? sstep(8, 45, P.speed) : sstep(0.25, 1, P.speed / P.top)) * (1 - (P.calm || 0)); // (at a wheel: the real speed, as in player.js; none in a calm moment, the black hole's rim)
    gl.fx.exposure = expo * daynight.st.exp; gl.fx.blur = (0.018 * sf + 0.034 * P.boost * sf) * (P.mode === 'walk' ? 0 : 1);
    const rushT = menu || P.mode === 'walk' ? 0 : sf * P.boost * (P.mode === 'drive' ? 0.45 : 0.55) + 0.3 * max(0, P.gear - 1) * sf + (onRailFx ? 0.75 * railFx * railFx : 0);
    // on the way to the black hole the sights beside it are the thing to see: the lines and the smear of top gear drew
    // them out into streaks, so there they are held to a third of the speed lines and half the smear
    const trip = space.sights ? space.sights.out || 0 : 0;
    const rT = rushT * (1 - 0.65 * trip); rush = damp(rush, rT, rT > rush ? 5 : 2.5, dt); gl.fx.rush = rush; gl.fx.blur = (gl.fx.blur + 0.012 * max(0, P.gear - 1) * sf) * (1 - 0.5 * trip);
    v3.copy(P.pos).addScaledVector(P.fwd, 60).project(camera);
    gl.fx.blurX = clamp(v3.x * 0.5 + 0.5, 0.25, 0.75); gl.fx.blurY = clamp(v3.y * 0.5 + 0.5, 0.25, 0.75);
    flash.v = damp(flash.v, 0, 6, dt); gl.fx.flash = flash.v * flash.v * 0.6;
    gl.fx.bloom = under ? 1 : 0.7; gl.fx.lift.value = under ? 1 : 0; if (!under && !away) newYear.post(gl.fx);
    labRides.post(gl.fx); // FROM LAB: the storm's mood (grey, dark, pale, lit by the lightning), after the game's own settings
    gl.frame(scene, camera);

    // sound state
    aState.medium = away ? 'space' : y < 0 ? 'water' : y > 2500 ? 'space' : 'air'; aState.speed = P.speed * (1 - (P.calm || 0)); aState.boost = P.boost * (1 - (P.calm || 0)); aState.depth = -y; aState.vy = P.vel.y; aState.mode = P.mode; aState.place = away ? space.world.id : ''; // (speed: no rush of it in a calm moment, the black hole's disc)

    // ---- HUD (DOM writes only when something changed)
    hudT += dt;
    if (hudT > 0.1) {
      tel.tick(hudT, !menu && !paused && document.visibilityState === 'visible', telArea(), telVeh());
      hudT = 0;
      // the built-in graphics of a Windows laptop, and Auto had to go well down: say once how to use the gaming card
      if (Q.igpu && Q.auto && !menu && !igpuTold && gl.st.rung >= 6 && time > 20 && /Windows/.test(navigator.userAgent)) {
        igpuTold = true; if (!sget('duckventure.igpu')) { sset('duckventure.igpu', 1); toastLater('Running on the built-in graphics', 'Does this computer have a gaming graphics card? Windows Settings, Display, Graphics: set this browser to High performance', 9000); }
      }
      const g = qs.goal;
      // lost far out among the stars (space.beyond: flying away from every world for a while): the line and the arrow
      // name the nearest world to land on instead of the goal, until the duck turns towards a world
      const bey = space.beyond && space.beyond.on && !away ? space.beyond : null; DV.beyond = bey;
      const tip = g && g.far && P.mode === 'walk' && P.can.fly && !away ? (touchUI() ? (P.size > 1.5 ? ' · JUMP twice to take off' : ' · JUMP to take off') + ', then hold UP to climb' : (P.size > 1.5 ? ' · Space twice to take off' : ' · Space to take off') + ', then press Shift three times, hold it, and climb')
        : g && g.far && P.mode === 'fly' && P.pos.y < 12000 && !away ? (touchUI() ? ' · hold UP to climb, tap the stick to go faster' : ' · press Shift three times, hold it, and climb')
        : g && g.far && (P.mode === 'swim' || P.mode === 'boat') && save.got.wings && P.pos.y < 12000 && !away ? (touchUI() ? ' · change to the wings (the arrows top left) to fly there' : ' · key 4 for the wings, to fly there')
        : g && away && P.mode === 'walk' && P.can.fly && space.world.id !== (g.id === 'reactor' ? (space.reactorWorld || 'moon') : g.id === 'giant' && space.bramble ? 'bramble' : '') ? (petNear() ? ' · step away from the dog, then ' : nearCar ? ` · step away from the ${nearCar.name || 'vehicle'}, then ` : ' · ') + (touchUI() ? 'JUMP' : 'Space') + (P.size > 1.5 ? ' twice' : '') + ' to take off'
        : g && g.id === 'home' && (P.mode === 'fly' || P.mode === 'jet') && qs.dist < 4000 ? ' · come down to the ground to land'
        : g && g.id === 'home' && P.size < 1.5 ? (touchUI() ? ' · as a giant: the size button' : ' · as a giant: key G')
        : g && g.id === 'home' && P.mode === 'walk' && qs.dist > 400 ? (touchUI() ? ' · tap the stick to run' : ' · hold Shift to run') : '';
      const t = bey ? `Nothing out here · the nearest world, ${bey.name}, is behind you · <b>${kmTxt(bey.dist)}</b>` : g ? `${g.hint}${tip} · <b>${qs.dist < 1000 ? round(qs.dist) + ' m' : qs.dist < 99500 ? (qs.dist / 1000).toFixed(1) + ' km' : round(qs.dist / 1000).toLocaleString('en-US') + ' km'}</b>` : gems.count() < gems.total ? leftLine() : save.allGems && !save.lake ? (lakeNear ? `Lake Wampo · fly to the lake: follow the arrow · <b>${kmTxt(P.pos.distanceTo(space.spots.wampo))}</b>` : `Lake Wampo is open${away || P.pos.y < 9000 ? ' · fly up to space: its arrow shows the way' : ' · follow the star dust'} · <b>${kmTxt(P.pos.distanceTo(space.spots.wampo))}</b>`) : save.allGems && !save.dog ? `A big dog sleeps on the lake · <b>${kmTxt(lakeD)}</b>` : !save.allGems ? `All ${gems.total} gems` : !save.got.giant ? 'You found everything' : P.size > 1.5 ? `You found everything · ${touchUI() ? 'tap <b>Tiny</b>' : 'press <b>G</b>'} to be small again` : `You found everything · ${touchUI() ? 'tap <b>Giant</b>' : 'press <b>G</b>'} to grow big`;
      if (t !== goalText) { goalText = t; goal.innerHTML = t; if (time - nestFit.t > 0.5 || time < nestFit.t || !nestFit.left) { nestFit.t = time; fitNest(); } else { clearTimeout(nestFit.later); nestFit.later = setTimeout(fitNest, 600); } }
      if (space.scene === 'pet' && !(space.world && space.world.id === 'wampo')) space.scene = null;
      body.classList.toggle('scene', !!space.scene && !menu);
      if (space.scene && !sceneWas && laterNow && $('toast').classList.contains('on') && $('toast').dataset.low === '1') { laterQ.unshift(laterNow.q); laterNow = null; clearTimeout(toast.t); $('toast').classList.remove('on'); toast.box = null; }
      if (space.scene) sceneWas = true; else if (sceneWas) { sceneWas = false; sceneQuiet = performance.now() + 5000; }
      { const was = sceneHold; sceneHold = !!space.scene || intro.on || performance.now() < sceneQuiet;
        if (was && !sceneHold) for (let i = laterQ.length - 1; i >= 0; i--) if (laterQ[i][4]) laterQ.splice(i, 1); }
      const gearOk = !menu && P.mode === 'jet' && P.pos.y > 12000;
      const onRail = !menu && P.mode === 'drive' && P.veh && P.veh.rail;
      const flyNow = !menu && (P.mode === 'fly' || P.mode === 'jet') && !P.sky && !P.drop && !P.loops, holdNow = flyNow && !!input.state.brake;
      if (holdNow && !stopWas) { save.stopN = (save.stopN | 0) + 1; store(save); } stopWas = holdNow;
      const spaceStop = flyNow && (save.stopN | 0) <= 3 && (touchUI() ? P.pos.y > 12000 : true);
      const inPit = !menu && !away && PIT && P.pos.y < PIT.top - 5 && hypot(deltaW(P.pos.x - PIT.x), deltaW(P.pos.z - PIT.z)) < PIT.r2; // (1,025 kg/m3 of sea water, 9.81 m/s2, plus the air above)
      const gt = inPit ? `Depth <b>${round(-P.pos.y)} m</b> · pressure <b>${((101325 + 1025 * 9.81 * -P.pos.y) / 1e6).toFixed(2)} MPa</b>` : onRail ? (save.gems.time ? '' : `Lap <b>${max(lap.pct, 0)} %</b> · ${touchUI() ? 'tap the stick and hold' : 'hold Shift'}: faster and faster`) : gemSeen && time < gemSeen.until && !menu ? `The <b>${gemSeen.name}</b> gem is near: follow its beam` : spaceStop ? (P.stopT > 0 && P.pos.y > 12000 ? (touchUI() ? 'Stopped · let go of <b>Stop</b> and push the stick to go on' : 'Stopped · hold <b>Shift</b> and let go of Space to go on') : (touchUI() ? 'Hold <b>Stop</b> to stop and look around' : 'Hold <b>Space</b> to stop and look around')) : ''; // (the gears: the meter on the left)
      if (gt !== gearText) { gearText = gt; if (gt) gearTip.innerHTML = gt; gearTip.classList.toggle('on', !!gt); }
      showOff();
      if (!save.toldClimb && !menu && !away && P.mode === 'fly' && !P.boostHeld && P.vel.y > 4) {
        wingClimb += 0.1;
        if (wingClimb > 20 || P.pos.y > 2000) { save.toldClimb = 1; store(save); toast('There should be a faster way of doing this...', save.got.jet ? (touchUI() ? 'Tap the stick ▸ the rockets' : 'Shift ▸ the rockets') : (touchUI() ? 'Tap the stick ▸ faster' : 'Shift ▸ faster'), 5200); }
      } else if (P.mode !== 'fly' || P.vel.y < -2) wingClimb = 0;
      const tUI = touchUI(), gTop = gearOk ? P.gearMax : tUI && lowFly() ? 2 : 3;   // (a phone flying low: 3 levels, 1 of 3 the calm pace)
      const gOn = !menu && P.mode !== 'climb' && !onRail, gNow = !gOn ? 0 : min(gTop, tUI ? stickK() - 1 : P.boostHeld ? (gearOk ? P.gear : P.lg) : 0);
      let gm = '';
      if (gOn) {
        let pips = ''; for (let i = 0; i <= gTop; i++) pips += `<i class="${i === 0 ? 'z' : ''}${i <= gNow ? ' on' : ''}${i === gNow ? ' at' : ''}"></i>`;
        const next = gNow < gTop ? (tUI ? 'Tap again to go faster' : (gNow === 0 ? 'Shift' : 'Shift again') + ' ▸ gear ' + (gNow + 1)) : tUI ? 'Top speed' : 'Top gear';
        const num = tUI ? `${gNow + 1}</b><small>/${gTop + 1}</small>` : `${gNow}</b>`;
        gm = `<span class="gm${performance.now() - gearPop < 600 ? ' pop' : ''}"><span class="gw">Gear <b>${num}</span><span class="gp">${pips}</span><span class="gh${gNow < gTop && P.speed > 1 ? ' go' : ''}">${next}</span></span>`;
      }
      if (tUI) { if (gm !== gearMWas) { gearMWas = gm; gearM.innerHTML = gm; } } else if (gearMWas) { gearMWas = ''; gearM.innerHTML = ''; }
      const vS = space.carry && (space.carry.x || space.carry.z) ? hypot(P.vel.x + space.carry.x, P.vel.y + space.carry.y, P.vel.z + space.carry.z) : P.speed;   // (a river's current carries the duck: its speed counts; it read 0 km/h while carried)
      spd.innerHTML = (tUI ? '' : gm) + (tUI ? '' : '<span class="kh"><kbd>Shift</kbd>boost</span>') + (P.calm > 0.5 ? '' : vS > 2778 ? `<b>${(vS / 1000).toFixed(vS < 99500 ? 1 : 0)}</b> km/s` : `<b>${round(vS * 3.6)}</b> km/h`) /* (no speed on the black hole's rim) */ + (touchUI() ? '' /* (on a phone the stick's gauge says the level) */ : '') /* (the gear: the meter above) */ + (rings.total ? ` &nbsp;<b>${rings.total}</b> ring${rings.total > 1 ? 's' : ''}` : '') + (featherN ? ` &nbsp;<b>${featherN}</b> feather${featherN > 1 ? 's' : ''}` : '');
      if (hudStats) fpsEl.textContent = `${(1000 / (perf.sum / max(perf.n, 1))).toFixed(0)} fps  worst ${perf.max.toFixed(0)} ms\n${gl.st.W}x${gl.st.H} ${Q.auto ? 'auto' : 'fixed'} r${gl.st.rung} aa${gl.st.aa} det ${gl.st.det.toFixed(2)}  ${renderer.info.render.calls} calls ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris\n${P.mode} ${P.pos.x.toFixed(0)},${P.pos.y.toFixed(0)},${P.pos.z.toFixed(0)}`;
      if (hudStats && perf.n > 600) { perf.n = 0; perf.sum = 0; perf.max = 0; }
    }
    hu = min(1.6, max(1, innerHeight / 1080));
    if (qs.goal && !menu) {
      const bey = DV.beyond, gd = bey ? bey.dist : qs.dist; let gp = bey ? bey.pos : qs.goal.pos;
      if (!bey && qs.goal.beacon && qs.dist > 160 && !under) { topV.copy(gp); topV.y += 50 * qs.goal.group.scale.y; if (!aim(topV, topAim) && Math.abs(aimX) < 0.8 && Math.abs(aimY) < 0.72) gp = topV; }
      const behind = aim(gp, goalAim), nx = aimX, ny = aimY;
      const narrow = innerWidth < 760 || innerHeight <= 460, topN = narrow ? 0.5 : 0.8, play = goalAim.on ? 0.06 : -0.06;
      const on = !behind && Math.abs(nx) < 0.82 + play && ny < topN + play && ny > -0.8 - play; goalAim.on = on;
      if (on && gd < (under || P.mode === 'swim' || P.mode === 'climb' || (P.pos.y < 0 && !away) ? 14 : 140)) { arrow.style.opacity = 0; goalAim.has = false; }
      else {
        const m = max(Math.abs(nx) / 0.82, Math.abs(ny) / 0.76, 1e-3), ex = on ? nx : nx / m, ey = on ? ny : ny / m;
        const W = innerWidth, H = innerHeight; let tx = (ex * 0.5 + 0.5) * W, ty = (-ey * 0.5 + 0.5) * H;
        if (!on && tx < 210 * hu && ty < 132 * hu) ty = 132 * hu; // (not behind the buttons and the vehicle chip, top left)
        if (!on && narrow && ty < 0.25 * H) ty = 0.25 * H;
        if (!on) {
          // (the box is the arrow and its distance, written about 34 px towards the middle of the screen)
          const hitB = () => hudRects().find((r) => tx + (tx < W / 2 ? 70 : 22) * hu > r[0] && tx - (tx > W / 2 ? 70 : 22) * hu < r[2] && ty + 22 * hu > r[1] && ty - 22 * hu < r[3]);
          const y0 = ty;
          for (let k = 0; k < 6; k++) { const b = hitB(); if (!b) break; ty = ty < H / 2 ? b[3] + 24 * hu : b[1] - 24 * hu; }
          if (ty < 30 * hu || ty > H - 30 * hu || hitB()) { ty = y0; for (let j = 0; j < 4; j++) { const b = hitB(); if (!b) break; tx = tx > W / 2 ? b[0] - 26 * hu : b[2] + 26 * hu; } }
        }
        // on the screen's edge the arrow glides to its place (when the goal is behind, the shorter turn can change
        // side: the arrow then slides across instead of leaping); on the goal itself it sticks to it
        const ak = goalAim.has ? 1 - Math.exp(-dt * (on ? 60 : 12)) : 1; goalAim.x = (goalAim.x || 0) + (tx - (goalAim.x || 0)) * ak; goalAim.y = (goalAim.y || 0) + (ty - (goalAim.y || 0)) * ak; goalAim.has = true;
        const px = goalAim.x, py = goalAim.y;
        const tb = toast.box, dim = tb && px > tb[0] && px < tb[2] && py > tb[1] && py < tb[3] ? 0.5 : 0.95;
        arrow.style.opacity = dim;
        arrow.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) rotate(${(on ? PI : atan2(nx, ny)).toFixed(3)}rad)`;
        // how far, beside the arrow (above it when it sits on the goal, else towards the middle of the screen)
        const cx = W / 2 - px, cy = H / 2 - py, cl = hypot(cx, cy) || 1, ox = on ? 0 : cx / cl * 34 * hu, oy = (on ? -36 : cy / cl * 30) * hu;
        const dTxt = kmTxt(gd);
        if (arrowD.textContent !== dTxt) arrowD.textContent = dTxt;
        const lx = px + ox, ly = py + oy, onToast = tb && lx + 30 * hu > tb[0] && lx - 30 * hu < tb[2] && ly + 6 * hu > tb[1] && ly - 6 * hu < tb[3];
        // (and while they would be written over the goal's line or a button: on a phone held sideways the beacon's "19 m"
        // sat on the end of "... sea floor · 20 m"; the goal's line already says how far)
        const onHudD = !onToast && hudRects().some((b) => lx + 30 * hu > b[0] && lx - 30 * hu < b[2] && ly + 8 * hu > b[1] && ly - 8 * hu < b[3]);
        const onLake = !!lakeBox && lx + 30 * hu > lakeBox[0] - 6 && lx - 30 * hu < lakeBox[2] + 6 && ly + 8 * hu > lakeBox[1] - 4 && ly - 8 * hu < lakeBox[3] + 4;
        arrowD.style.opacity = onToast || onHudD || onLake ? 0 : dim; arrowD.style.transform = `translate(${(px + ox).toFixed(1)}px,${(py + oy).toFixed(1)}px)`;
      }
      if (arrow.style.opacity === '0') arrowD.style.opacity = 0;
    } else { arrow.style.opacity = 0; arrowD.style.opacity = 0; goalAim.has = false; }
    const gemT = (save.gems.distance || !quest.state.goal) && !menu ? gems.nearest(P, away) : null; // (after the story, without the Distance gem too)
    const gemPl = gemT && space.places ? space.places.find((p) => p.pos.distanceToSquared(gemT.pos) < p.r * p.r * 1.3 && (p.kind === 'hole' || gemT.dist > 20 * p.r)) : null;
    let gemSaid = false;
    if (space.places) {
      const showPl = !menu && !space.scene && (env.alt > 9000 || away);
      const lakeCall = !menu && !space.scene && space.wampo.open && !save.dog && !lakeNear; // (the lake just opened: its name and arrow stand at any height, down at home too; near it, the pointer below)
      const gid = space.guide && space.guide.id, lab = [];
      if (goalAim.has && arrow.style.opacity !== '0') lab.push({ b: [goalAim.x - 90 * hu, goalAim.y - 48 * hu, goalAim.x + 90 * hu, goalAim.y + 48 * hu], e: null, txt: '', n: 0 });
      if (lakeBox) lab.push({ b: lakeBox, e: null, txt: '', n: 0 });
      if (nestBox) lab.push({ b: nestBox, e: null, txt: '', n: 0 });
      const hit = (b) => lab.find((q) => b[2] > q.b[0] - 6 && b[0] < q.b[2] + 6 && b[3] > q.b[1] - 4 && b[1] < q.b[3] + 4);
      const hide = (e) => { if (e.on) { e.style.opacity = 0; e.on = false; } };
      // the world the duck is heading straight for (within about 16 degrees) is named first, with the guide's: its
      // name and distance stay while the duck flies at it
      let faced = null; { let best = 0.96; for (const p of space.places) { faceV.copy(p.pos).sub(P.pos); const c = faceV.dot(P.fwd) / max(1, faceV.length()); if (c > best) { best = c; faced = p.id; } } }
      for (let pass = 0; pass < 2; pass++) for (const p of space.places) {
        if ((p.id === gid || p.id === faced || (lakeCall && p.id === 'wampo')) !== (pass === 0)) continue;   // (the lake that calls goes first: the black hole's name hid it)
        const e = placeEl(p), nw = !p.found; // nw: not visited yet
        const call = lakeCall && p.id === 'wampo';
        if ((!showPl && !call) || (p.id === 'wampo' && lakeNear && !save.dog) || (away && space.world.id === p.id) || (p.id === 'home' && qs.goal && qs.goal.id === 'home')) { hide(e); continue; }
        const behind = aim(p.pos, e), nx = aimX, ny = aimY;
        const on = !behind && Math.abs(nx) < 0.86 && Math.abs(ny) < 0.8, m = max(Math.abs(nx) / 0.86, Math.abs(ny) / 0.7, 1e-3), ex = on ? nx : nx / m, ey = on ? ny : ny / m;
        const px = (ex * 0.5 + 0.5) * innerWidth, d = max(0, p.pos.distanceTo(P.pos) - p.r); let py = (-ey * 0.5 + 0.5) * innerHeight;
        // a world not visited yet shows its name on itself only: no arrow at the screen's edge, nothing when a world hides it
        if (p.id !== gid && !call && nw && (!on || p.hidden)) { hide(e); continue; }
        // nor on the duck itself (in the middle of the screen, a bit low): only the guide's target may stand there
        // (a world flown straight at stands right there: its name goes just above the duck rather than out of sight, so
        // its distance stays while the duck heads for it; it vanished as long as the duck faced it)
        let lifted = false; if (on && p.id !== gid && Math.abs(px - innerWidth / 2) < 150 && py > innerHeight * 0.3 && py < innerHeight * 0.9) { py = innerHeight * 0.3 - 6 * hu; lifted = true; }
        let base = `${p.name} · ${round(d / 1000).toLocaleString('en-US')} km`; // (to the km, however far: by hundreds of km the count seemed to stand still)
        if (p === gemPl) { const gd = gemT.dist; base = `${p.name} · ${gemT.item.def.name} gem · ${gd < 1000 ? round(gd) + ' m' : gd < 99500 ? (gd / 1000).toFixed(1) + ' km' : round(gd / 1000).toLocaleString('en-US') + ' km'}`; } // (the gem's own distance, as its arrow says it)
        let txt = base + (nw && (p.id === gid || call) && p.hint && p !== gemPl ? ' · ' + p.hint : '');
        const big = call ? 1.32 : 1; // (the lake that calls: bigger words, so a wider box)
        const wide = (t) => (16 + (t.length + 9) * 6.6) * hu * big, fitR = (t) => px + wide(t) < innerWidth - 6, fitL = (t) => px - wide(t) > 6;
        if (!fitR(txt) && !fitL(txt)) txt = base;
        const left = !fitR(txt) && fitL(txt) ? true : !fitL(txt) ? false : px > innerWidth * 0.6;
        const n = Math.ceil((txt.length + 9) * big); // (room for " + 2 more")
        { // on a HUD box: moved to the nearest free height (towards the middle of the screen, a few steps); none free,
          // left out for now (a toast or the quest's arrow is there; it comes back when they go)
          const b = onHud(px, py, n, left);
          if (b) {
            const dir = py < innerHeight / 2 ? 1 : -1, y0 = dir > 0 ? b[3] + 12 * hu : b[1] - 12 * hu; let ok = false;
            const most = (lifted || p.id === faced ? 170 : on ? 40 : 90) * hu;
            for (let k = 0; k < 6; k++) { const y = y0 + dir * 26 * hu * k; if (Math.abs(y - py) > most) break; if (y > 10 && y < innerHeight - 10 && !onHud(px, y, n, left) && !hit(labelBox(px, y, n, left))) { py = y; ok = true; break; } }
            if (!ok) { hide(e); continue; } // (the star dust still shows the way)
          }
        }
        const tw = txt.length * 6.6 * hu * big, gap = (call ? 17 : 13) * hu, over = left ? max(0, 6 - (px - gap - tw)) : max(0, px + gap + tw - (innerWidth - 6));
        const sx = over ? (left ? over : -over) : 0, sy = over > 8 * hu ? 14 * hu * big : 0;
        const box = labelBox(px + sx, py + sy, n, left), h = hit(box);
        if (h) { if (h.e) h.n++; hide(e); continue; }
        lab.push({ b: box, e, txt, n: 0 }); if (p === gemPl) gemSaid = true;
        if (e.nw !== nw) { e.nw = nw; e.classList.toggle('nw', nw); }
        if (!!e.call !== call) { e.call = call; e.classList.toggle('call', call); }
        e.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`; e.firstChild.style.transform = `rotate(${(on ? PI : atan2(nx, ny)).toFixed(3)}rad)`;
        if (e.sx !== sx || e.sy !== sy) { e.sx = sx; e.sy = sy; e.lastChild.style.transform = sx || sy ? `translate(${sx.toFixed(0)}px,${sy.toFixed(0)}px)` : ''; }
        if (e.left !== left) { e.left = left; e.classList.toggle('l', left); }
        if (!e.on) { e.style.opacity = 1; e.on = true; }
      }
      for (const q of lab) if (q.e) { const t = q.n ? q.txt + ' + ' + q.n + ' more' : q.txt; if (q.e.txt !== t) { q.e.txt = t; q.e.lastChild.textContent = t; } }
      {
        const e = placeEl(NEST_PL), c = away && space.world.id === nest.world && nest.count && !menu ? nest.centre() : null, d = c ? P.pos.distanceTo(c) : 0;
        if (!c || d < 45) { nestBox = null; if (e.on) { e.style.opacity = 0; e.on = false; } }
        else {
          const behind = aim(c, e), nx = aimX, ny = aimY, on = !behind && Math.abs(nx) < 0.86 && Math.abs(ny) < 0.8, m = max(Math.abs(nx) / 0.86, Math.abs(ny) / 0.7, 1e-3), ex = on ? nx : nx / m, ey = on ? ny : ny / m;
          const px = (ex * 0.5 + 0.5) * innerWidth, py = (-ey * 0.5 + 0.5) * innerHeight, left = px > innerWidth * 0.6;
          const txt = `Your ${nest.count === 1 ? 'duckling' : nest.count + ' ducklings'} · ${d < 1000 ? round(d) + ' m' : (d / 1000).toFixed(1) + ' km'}`;
          if (onHud(px, py, txt.length, left)) { nestBox = null; if (e.on) { e.style.opacity = 0; e.on = false; } }
          else {
            nestBox = labelBox(px, py, txt.length, left);
            e.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`; e.firstChild.style.transform = `rotate(${(on ? PI : atan2(nx, ny)).toFixed(3)}rad)`;
            if (!e.nw) { e.nw = true; e.classList.add('nw'); }
            if (e.txt !== txt) { e.txt = txt; e.lastChild.textContent = txt; }
            if (e.left !== left) { e.left = left; e.classList.toggle('l', left); }
            if (!e.on) { e.style.opacity = 1; e.on = true; }
          }
        }
      }
    }
    {
      const e = placeEl(LAKE_PL), c = lakeAim && lakeNear && !menu && !space.scene ? lakeAim : null, d = c ? P.pos.distanceTo(save.lake ? c : space.spots.wampo) : 0;
      if (!c) { lakeBox = null; if (e.on) { e.style.opacity = 0; e.on = false; } }
      else {
        const behind = aim(c, e), nx = aimX, ny = aimY, on = !behind && Math.abs(nx) < 0.86 && Math.abs(ny) < 0.8, m = max(Math.abs(nx) / 0.86, Math.abs(ny) / 0.7, 1e-3), ex = on ? nx : nx / m, ey = on ? ny : ny / m;
        const px = (ex * 0.5 + 0.5) * innerWidth, left = px > innerWidth * 0.6; let py = (-ey * 0.5 + 0.5) * innerHeight;
        const txt = `${save.lake ? 'The big dog' : 'The lake'} · ${kmTxt(d)}`, n = Math.ceil(txt.length * 1.32);
        // (off a HUD box: a few steps towards the middle of the screen)
        for (let k = 0; k < 6 && onHud(px, py, n, left); k++) py += (py < innerHeight / 2 ? 26 : -26) * hu;
        lakeBox = labelBox(px, py, n, left);
        e.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`; e.firstChild.style.transform = `rotate(${(on ? PI : atan2(nx, ny)).toFixed(3)}rad)`;
        if (!e.nw) { e.nw = true; e.classList.add('nw', 'call'); }
        if (e.txt !== txt) { e.txt = txt; e.lastChild.textContent = txt; }
        if (e.left !== left) { e.left = left; e.classList.toggle('l', left); }
        if (!e.on) { e.style.opacity = 1; e.on = true; }
      }
    }
    { // the Distance gem's compass: a small arrow to the nearest gem not found yet
      const e = gemAim, t = gemSaid || space.scene ? null : gemT;
      if (!t) { if (e.on) { e.style.opacity = 0; e.on = false; } }
      else {
        const behind = aim(t.pos, e), nx = aimX, ny = aimY;
        const on = !behind && Math.abs(nx) < 0.86 && Math.abs(ny) < 0.8, m = max(Math.abs(nx) / 0.86, Math.abs(ny) / 0.62, 1e-3), ex = on ? nx : nx / m, ey = on ? ny : ny / m;
        const px = (ex * 0.5 + 0.5) * innerWidth, py = (-ey * 0.5 + 0.5) * innerHeight, d = t.dist;
        e.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`; e.firstChild.style.transform = `rotate(${(on ? PI : atan2(nx, ny)).toFixed(3)}rad)`;
        const txt = `${t.item.def.name} gem · ${d < 1000 ? round(d) + ' m' : d < 99500 ? (d / 1000).toFixed(1) + ' km' : round(d / 1000).toLocaleString('en-US') + ' km'}`, left = px > innerWidth * 0.6;
        if (e.txt !== txt) { e.txt = txt; e.lastChild.textContent = txt; e.firstChild.style.borderBottomColor = t.item.def.css; }
        if (e.left !== left) { e.left = left; e.classList.toggle('l', left); }
        if (!e.on) { e.style.opacity = 1; e.on = true; }
      }
    }
    // (at the wheel it hops, like the boat; on the train it stops it)
    // (flying under the edge of space it climbs: the stick goes ahead and comes down, player.js)
    const jl = petNear() ? 'Pet' : P.mode === 'walk' ? 'Jump' : P.mode === 'boat' || (P.mode === 'drive' && P.veh && !P.veh.rail) ? 'Hop' : (P.mode === 'fly' || P.mode === 'jet') && P.pos.y < 12000 && !P.sky && !P.drop ? 'Up' : 'Stop';
    if (jl !== jumpShown) { jumpShown = jl; jumpBtn.textContent = jl; }
    const s = input.state.stick;
    if (s.on && !menu) { stick.style.opacity = 1; stick.style.transform = `translate(${s.x0}px,${s.y0}px)`; stickDot.style.transform = `translate(${clamp(s.x - s.x0, -s.r, s.r)}px,${clamp(s.y - s.y0, -s.r, s.r)}px)`; }
    else if (s.wait && !menu) { stick.style.opacity = 0.55; stickDot.style.transform = ''; } // (after a tap: where it was, its new level on it)
    else stick.style.opacity = 0;
    // the stick's small gauge, over a thumb (not a mouse): its level, 1 to 4. In space, the space gears (one more than
    // the gear, the cruise being the first). The faint ring at the bottom left shows where the thumb goes.
    if ((s.on || s.wait) && s.thumb) {
      const n = stickTop(), k = stickK();
      if (n !== lvShown.n) { lvShown.n = n; lvShown.k = -1; stickLv.innerHTML = '<i></i>'.repeat(n) + '<span></span>'; }
      if (k !== lvShown.k) { if (k > lvShown.k && lvShown.k > 0 && n === 4) shiftTip.until = Math.max(shiftTip.until, performance.now() + 1500); lvShown.k = k; for (let i = 0; i < n; i++) stickLv.children[i].className = i < k ? 'on' : ''; stickLv.lastChild.textContent = k + '/' + n; } // (1 to 4, as the meter on the left counts on a phone)
    }
    const rest = !s.on && !s.wait; if (rest !== lvShown.rest) { lvShown.rest = rest; stickRest.classList.toggle('off', !rest); }
  }
  let lastW = 0, lastH = 0;
  const IDLE = { x: 0, y: 0, go: 0, boost: 0, idle: 1 };   // (idle: nobody holds the controls, behind the title or the opening view: a flier hovers)

  function start(st) {
    if (st === 'lastgem') { lastGem(); return; }
    mile.i = 0;
    // 'boat' starts aboard, between the first swim and the wings; the later starts own the boat too
    const order = ['sea', 'swim', 'boat', 'sky', 'jet', 'space', 'giant'], k = order.indexOf(st); if (k < 0) return;
    save.got = {}; save.small = 0; delete save.ride; ['palms', 'boat', 'wings', 'jet', 'giant'].forEach((id, i) => { if (k > i && !(st === 'space' && id === 'giant')) save.got[id] = 1; });
    if (st === 'space') delete save.got.giant;
    applyParts(true); quest.load(save.got); moorBoat(); modeWas = null; sailWas = false;
    const isl = quest.spots.jet, w = quest.spots.wings;
    if (st === 'sea') { player.place(0, 0); player.setMode('walk'); }
    else if (st === 'swim') { player.place(0, 0, -20); player.setMode('swim'); }
    else if (st === 'boat') { const b = quest.spots.boat; player.place(b.x, b.z, 0.7); player.setMode('boat'); P.yaw = atan2(w.x - b.x, -(w.z - b.z)); }
    else if (st === 'sky') { player.place(w.x, w.z, 60); player.setMode('fly'); P.vel.set(0, 0, -50); }
    else if (st === 'jet') { player.place(isl.x - 600, isl.z, 250); player.setMode('fly'); P.yaw = PI / 2; P.vel.set(50, 0, 0); }
    else if (st === 'space') { player.place(0, 0, 40000); player.setMode('jet'); P.pitch = 0.5; }
    else if (st === 'giant') { player.place(isl.x, isl.z); player.setMode('walk'); }
    P.cam.yaw = P.yaw; P.grounded = st === 'sea' || st === 'giant';
  }
  function lastGem() {
    if (save.test !== 'lastgem' && saves.hasProgress(save)) {
      if (!saves.requestNew()) { toast('No room for a test game', 'Remove a game under Games, then try again', 4200); return; }
      const q = new URLSearchParams(location.search); q.delete('goto'); q.set('start', 'lastgem'); q.set('play', '');
      remember(); saves.touch(); Q.keep('load', '');
      location.replace(location.pathname + '?' + q.toString().replace(/=(&|$)/g, '$1') + location.hash);
      return;
    }
    save.test = 'lastgem'; save.seen = 1; save.small = 1; delete save.ride; save.sky = 0;
    save.got = {}; for (const p of PARTS) save.got[p.id] = 1;
    save.gems = {}; for (const d of GEMS) if (d.id !== 'mass') save.gems[d.id] = 1;
    // (the first-time tips of a newcomer are told already: in this test they only queued up over the hole's end and the card)
    for (const k of ['toldGear', 'toldInv', 'toldStars', 'toldTakeOff', 'toldClimb', 'nestTold', 'toldSling', 'toldJetCard', 'toldAirCard']) save[k] = 1; gearTold = true;
    save.allGems = 0; delete save.wampo; delete save.lake; delete save.dog; delete save.wampoEars; secret.reset(); store(save);
    applyParts(true); quest.load(save.got); gems.load(save.gems); gems.crown(false); gemPow(); showGems();
    setTimeout(() => { if (go('hole')) toast('Before the last gem', `${GEMS.length - 1} of ${GEMS.length} gems · the last one, Mass, is inside the black hole ahead`, 5200); }, 600);
  }
  // an autopilot that plays the quest (tests, captures, and a demo mode): it only moves the same thumb a player has
  const v5 = new THREE.Vector3();
  let stallT = 0, dodgeT = 0;
  function pilot(dt) {
    const g = quest.state.goal; auto.on = true; auto.go = 1; auto.jump = 0; auto.brake = 0; auto.gear = 3; // (the pilot boosts in the top gear, as before the gears: the stories' times stay comparable)
    if (!g) { // the story is over: come down at home and stroll round the village (a giant strolls through it)
      const h = quest.spots.home; v5.set(deltaW(h.x - P.pos.x), 0, deltaW(h.z - P.pos.z));
      const hd = hypot(v5.x, v5.z), yawTo = atan2(v5.x, -v5.z) + (hd < 70 * P.size ** 0.3 ? 1.3 : 0);
      auto.boost = 0;
      let e = yawTo - P.yaw; e = atan2(sin(e), cos(e)); auto.x = clamp(e * 2.5, -1, 1);
      auto.y = P.mode === 'walk' ? 0 : clamp((-0.35 - P.pitch) * 3, -1, 1);
      auto.brake = P.mode !== 'walk' && P.mode !== 'boat' && P.pos.y - terrain(P.pos.x, P.pos.z) < 1.8 * P.size && terrain(P.pos.x, P.pos.z) > 0 ? 1 : 0; // lands: stops close over the land
      return;
    }
    v5.copy(g.pos).sub(P.pos); if (!g.far) { v5.x = deltaW(v5.x); v5.z = deltaW(v5.z); } // the short way round the Earth
    let dist = v5.length(), hd = hypot(v5.x, v5.z), yawTo = atan2(v5.x, -v5.z);
    // a ring trail just ahead is worth the detour
    // pressed against a rock (a ring can sit just behind one): forget the rings for a moment and climb over it
    stallT = (P.mode === 'swim' || P.mode === 'fly') && P.speed < 3 ? stallT + dt : 0; if (stallT > 0.5) { dodgeT = 2.2; stallT = 0; }
    dodgeT -= dt;
    const ring = P.mode === 'walk' || P.size > 1.5 || dist < 60 || dodgeT > 0 ? null : rings.nearestAhead(P, P.mode === 'swim' ? 80 : P.mode === 'boat' ? 110 : 650, P.mode === 'swim' ? 0 : P.mode === 'boat' ? 3 : 1);
    if (ring) { v5.set(ring.x, ring.y, ring.z).sub(P.pos); hd = hypot(v5.x, v5.z); yawTo = atan2(v5.x, -v5.z); }
    if (P.mode === 'walk') {
      let e = yawTo - P.yaw; e = atan2(sin(e), cos(e)); auto.x = clamp(e * 2.5, -1, 1); auto.y = 0;
      auto.boost = g.id === 'home' && P.size > 1.5 && hd < g.r * 1.6 ? 0 : P.can.swim || dist > 12 ? 1 : 0;
      // with wings it takes off as a player does, with the jump (a run no longer takes off)
      auto.jump = P.can.fly && auto.boost && dist > 12 && Math.abs(e) < 0.6 ? 1 : 0;
    } else {
      let e = yawTo - P.yaw; e = atan2(sin(e), cos(e));
      let wp = atan2(v5.y, hd);
      // do not fly into the ground on the way: look ahead along the heading
      const ahead = min(hd, P.speed * 1.5 + 12), gh = terrain(P.pos.x + sin(P.yaw) * ahead, P.pos.z - cos(P.yaw) * ahead) + 3 * P.size;
      if (!ring && ahead < hd - 5 && P.pos.y + Math.tan(wp) * ahead < gh) wp = max(wp, atan2(gh - P.pos.y, ahead) + 0.2);
      if (dodgeT > 0) wp = max(wp, 0.9);
      if (P.mode === 'swim' && !P.can.fly && !P.can.boat && P.pos.y > -4) wp = min(wp, -0.15);   // no wings, no boat: stay under the surface
      auto.jump = P.mode === 'boat' && P.pos.y < 1 && (ring ? ring.y > 5 && hd < Math.max(14, P.speed * 0.32) : hd < 45) ? 1 : 0;                      // a hop for what hovers above the waves
      if (!ring && g.id === 'home' && hd > g.r * 0.5) wp = max(wp, atan2(g.pos.y + g.r * 0.45 - P.pos.y, hd)); // come in low over the village
      auto.x = clamp(e * (ring ? 4 : 2.5), -1, 1); auto.y = clamp((wp - P.pitch) * (ring ? 4.5 : 3), -1, 1);
      auto.boost = Math.abs(e) < 0.9 && dist > P.speed * 0.9 + (g.r || 3) ? 1 : 0;
      // home, as a giant: it lands (stops close over the land) to walk among the houses
      if (g.id === 'home' && P.size > 1.5 && hd < g.r * 0.7 && P.pos.y - terrain(P.pos.x, P.pos.z) < 1.8 * P.size && terrain(P.pos.x, P.pos.z) > 0) { auto.brake = 1; auto.boost = 0; }
    }
  }
  // remember where the duck is (every few seconds, and when the page is hidden)
  // (on a world: its place in the universe's coordinates, in save.atW, the Earth's place kept as it was; back on the
  // Earth or in open space, atW goes. See the world's resume, by tp() above.)
  const remember = () => { if (inRoom || keepAt) return;
    if (space.world) { const u = space.toUniverse(tv.copy(P.pos)); save.atW = [space.world.id, round(u.x), round(u.y), round(u.z), P.veh || P.mode === 'climb' ? 'walk' : P.mode]; store(save); return; }
    delete save.atW; save.at = [round(P.pos.x), round(P.pos.y), round(P.pos.z), +P.yaw.toFixed(2), P.mode];
    // (out in space, over 200 km from the Earth, the game's own coordinates are moved round the duck (space/index.js): its
    // place is kept in the universe's too, save.atU, and a game come back to there is put back there. With save.at alone a
    // game left by the black hole came back 190 km over the Earth)
    if (Number.isFinite(space.earthAlt) && space.earthAlt > 200e3) { const u = space.toUniverse(tv.copy(P.pos)); save.atU = [round(u.x), round(u.y), round(u.z), +P.yaw.toFixed(2), P.mode === 'fly' ? 'fly' : 'jet']; } else delete save.atU;
    store(save); };
  setInterval(() => { if (!menu) { remember(); saves.touch(); } }, 4000);
  addEventListener('pagehide', remember); document.addEventListener('visibilitychange', () => { if (document.hidden) remember(); });
  // New game, Games: the game in play is kept in the list, the page reloads, and saves.js puts the other one in place
  // (the cards, the Save button and the little picture of the duck: src/game/slots.js)
  // (the picture looks back at the duck: the ring trails, plants and fish drawn only where the player looks are made
  // ready for its camera, then for the player's again)
  const portrait = createPortrait({ gl, scene, camera, camU: sea.camU, duck, P, G, floor: (x, z) => (space.world ? -1e9 : terrain(x, z)), views: (c) => { for (const o of [rings, flora, life]) if (o.view) o.view(c); } });
  const snap = () => { if (inRoom || !saves.mine()) return; try { saves.setPic(portrait()); } catch (e) { console.warn('no picture', e); } };
  // at a pause, the save's picture is taken once the menu stands still (its veil in, the game frozen behind it: the
  // same picture). Taken at the instant of the pause, its two draws and its read back of the picture made one 60 to
  // 67 ms frame in Firefox, at the first frame of the veil's ease. A pause shorter than that keeps the last picture.
  // A game without a picture yet still gets it at once: the saves count on it (on a full storage, a replace makes its
  // room from the picture of the game in play, tools/saves_test.mjs)
  let snapT = 0;
  const snapSoon = () => { clearTimeout(snapT); if (!saves.hasPic()) { snap(); return; } snapT = setTimeout(() => (window.requestIdleCallback || ((f) => setTimeout(f, 1)))(() => { if (menu && !inRoom) { snap(); slots.render(); } }, { timeout: 500 }), 900); };
  const slots = createSlots({ $, saves, parts: PARTS, act: { snap, reload, go: () => $('go').click(), started: () => !!save.seen,
    save(asked) { if (asked) save.kept = 1; remember(); store(save); saves.touch(); return saves.mine() && sget(SAVE) === JSON.stringify(save); } } });
  slots.render();
  if (saves.hasProgress(save)) $('go').textContent = 'Resume';
  // debug and test hooks
  // three more tricks: the two rides from the lab, and the boat that falls from space (tricks.js: add, then hit)
  tricks.add({ id: 'spout', name: 'Waterspout', how: 'Boat: sail into the waterspout under the storm cloud' });
  tricks.add({ id: 'comet', name: 'Comet surf', how: 'Space: with the boat found, fly into a comet\'s tail' });
  tricks.add({ id: 'meteor', name: 'Falling star', how: 'Boat: take it in space, come down to 12 km and let it fall to the sea' });
  tricks.add({ id: 'stormshot', name: 'Storm shot', how: 'Boat: at the top of the waterspout, push up and hop: it shoots you into the storm cloud' });
  holdWords = () => intro.on || labRides.spout.st.mode === 'lift' || !!space.scene || performance.now() < sceneQuiet || nyBig();
  { const a = labRides.spout.on.lift, b = labRides.surf.on.start, c = labRides.spout.on.cloud; labRides.spout.on.lift = () => { a(); tricks.hit('spout'); }; labRides.surf.on.start = () => { b(); tricks.hit('comet'); };
    labRides.spout.on.cloud = () => { c && c(); tricks.hit('stormshot'); }; }
  window.DV = { lab, labRides, P, player, gl, Q, camera, scene, duck, quest, rings, spray, boat, ramps, gems, tricks, creatures, ducklings, nest, lap, storm, pitLift, PIT, go, summonCar, toggleSize, TO, get wraps() { return wraps; }, get warps() { return warps; }, sea, life, sky, land, space, env, audio, auto, perf, give, save, slots, snap, renderer, enterRoom, exitRoom, ui, G, terrain, saves,
    reset() { store({}); location.reload(); }, start, pilot: params.has('pilot'),
    pause(v) { paused = v; }, step(dt) { window.__fixedDt = dt; try { frame(performance.now()); } finally { window.__fixedDt = 0; } }, input,
    perfReset() { perf.n = 0; perf.sum = 0; perf.max = 0; },
    perfGet() { const n = min(perf.n, 4096), a = Array.from(perf.list.subarray(0, n)).sort((x, y) => x - y); return { n, avg: perf.sum / max(perf.n, 1), p50: a[n >> 1], p99: a[min(n - 1, Math.floor(n * 0.99))], max: perf.max }; } };

  const DV = window.DV;
  DV.guide = guide; DV.light = light; DV.lookShop = lookShop; DV.boatCam = BOAT_CAM; // (the boat's camera, for the tests' frames)
  // tests and clips: DV.time(21) sets the local time where the duck is; DV.time(21, true) holds it there
  DV.headLamp = headLamp; DV.daynight = daynight; DV.time = (h, hold) => { daynight.hold(); daynight.set(h, save.secs || 0, P.pos.x); if (hold) daynight.hold(h); return daynight.hour; };
  DV.motes = motes; DV.fireflies = fireflies; DV.lanterns = lanterns; // sea pass
  DV.newYear = newYear;
  DV.intro = intro;
  if (soundOn) audio.prepare(); // (the sound's graph is built here, behind the loading screen; the first tap only resumes it)
  await say('Letting the light in', 0.95);
  // draw the first frames behind the menu so shaders are compiled before the reveal
  frame(performance.now());
  // and draw once everything that is not shown yet (flippers, wings, rings, spray, the sky from under the sea...),
  // through the real pipeline, so that no shader is first built in mid-game (50 to 130 ms each in Safari's engine)
  const warmAll = () => warmDraw(() => { gl.frame(scene, camera); gl.warmSamples(scene, camera, false); });
  if (renderer.extensions.has('KHR_parallel_shader_compile') || ['start', 'goto', 'play', 'pilot', 'at'].some((k) => params.has(k)) || (switched && switched.ok)) warmAll();
  else warmRest = () => { warmRest = null; warmAll(); gl.frame(scene, camera); last = performance.now(); }; // (then the picture as it was, drawn again: the canvas shows what was drawn last; the next frame's interval leaves the draw out)
  frame(performance.now()); requestAnimationFrame(loop);
  await new Promise((done) => {
    const g = renderer.getContext(); let f = null;
    try { f = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); g.flush(); } catch (e) { f = null; }
    if (!f) { done(); return; }
    const t0 = performance.now(), poll = () => {
      const r = g.isContextLost() ? g.WAIT_FAILED : g.clientWaitSync(f, 0, 0);
      if (r === g.TIMEOUT_EXPIRED && performance.now() - t0 < 4000) { setTimeout(poll, 16); return; }
      g.deleteSync(f); done();
    };
    setTimeout(poll, 16);
  });
  // the frame times start here: the draws above, behind the loading screen, took a second and showed up as one
  // frozen frame "at the start of play" in every tester's numbers
  perf.n = 0; perf.sum = 0; perf.max = 0;
  await say('Ready', 1);
  setTimeout(() => Q.keep('load', ''), 15e3);
  body.className = 'm' + (body.classList.contains('t') ? ' t' : '');
  // once the first screen is shown: a finished game's Lake Wampo made behind it (no longer at load, nor at the first climb:
  // space.prepareLake), then the warm-up above where it waits (it draws the lake's programs too)
  requestAnimationFrame(() => setTimeout(() => { if (menu && !inRoom) try { space.prepareLake(); } catch (e) { console.warn('lake', e); } if (warmRest) warmRest(); }, 100));
  if (params.has('start')) { start(params.get('start'));
    // (a "Before the last gem" game, once made, is a game like any other: the address no longer asks for it, so a reload
    // (a change of graphics in Options, a phone's tab come back) resumes it instead of making it over again)
    if (params.get('start') === 'lastgem' && save.test === 'lastgem') try { const q = new URLSearchParams(location.search); q.delete('start'); const s = q.toString().replace(/=(&|$)/g, '$1'); history.replaceState(history.state, '', location.pathname + (s ? '?' + s : '') + location.hash); } catch (e) { /* the address stays */ } }
  if (params.has('goto') && lab.go(params.get('goto'))) { params.delete('goto'); params.set('play', ''); } // LAB: the lab's own ids first (spout, comet, ...; the Lab panel), and straight into the game as the game's own ?goto does
  if (params.has('goto')) setTimeout(() => go(params.get('goto')), 600); // ?goto=pit, ramp, storm, summit, far, home, space, a world's or a vehicle's id, star, reactor, volcano, hole
  if (params.has('at')) { // ?at=x,z[,height above the ground]: put the duck there (looks and tests far from home)
    const [ax, az, ah] = params.get('at').split(',').map(Number);
    if (ah > 0) { player.place(ax, az, Math.max(terrain(ax, az), 0) + ah); player.setMode(P.can.fly ? 'fly' : 'swim'); P.vel.set(0, 0, 0); } else { player.place(ax, az); player.setMode('walk'); P.grounded = true; }
    P.cam.yaw = P.yaw;
  }
  // The opening view: a new game, or this game come back to after 6 hours or more, when Options leaves it on. Never in a
  // test or a link that starts the duck somewhere (a browser driven by a test robot, ?start, ?goto, ?play, ?pilot, ?at),
  // so no check or battery sees it. ?intro forces it (?intro=fade: the reduced-motion version), ?intro=0 turns it off.
  { const q = params.get('intro'), away = !lastPlayed || !(Date.now() - Date.parse(lastPlayed) < INTRO_AWAY);
    const test = navigator.webdriver || ['start', 'goto', 'play', 'pilot', 'at'].some((k) => params.has(k));
    const want = q === '0' ? false : q !== null ? true : !test && introSet && (!save.seen || away);
    let calm = false; try { calm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* old browser */ }
    if (want) intro.arm(q === 'fade' || (q !== 'zoom' && calm) ? 'fade' : 'zoom'); }
  if (params.has('play') || (switched && switched.ok)) $('go').click();
  else if (switched) slots.failed(switched);
  if (menu && !saves.hasPic() && saves.current()) setTimeout(() => { if (menu && !inRoom) { snap(); slots.render(); } }, 1500); // a game from before the pictures
}

boot().catch((e) => {
  console.error(e);
  document.body.className = 'l e';
  const st = document.getElementById('status');
  // no 3D at all: WebGL switched off (a hardened Firefox, a work PC's policy) or refused by an old driver. Plain words
  // and the steps for this browser, instead of the renderer's own error
  if (!e.cause && /WebGL/i.test(e.message || '')) {
    st.textContent = 'Your browser can\'t draw 3D right now: WebGL is off or blocked. ' + accelHow()
      + (/Firefox\//.test(navigator.userAgent) ? ' If it still fails, open about:config and set webgl.disabled to false.' : '') + ' Or try another browser.';
    Object.assign(st.style, { textTransform: 'none', letterSpacing: 'normal', maxWidth: '34em', margin: '0 auto', lineHeight: '1.45', padding: '0 1em' });
  } else st.textContent = (e.cause ? '' : 'Failed to start: ') + e.message;
});

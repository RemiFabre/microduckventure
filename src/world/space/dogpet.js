import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';
import { dogD, dogTop, DOG } from './dog.js';
import { buildVoices } from '../../petting/sound.js';
import { spring } from '../../petting/pet.js';

const { sin, cos, abs, min, max, PI, hypot } = Math;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };   // (as the shaders': a may be above b)
const mix = (a, b, t) => a + (b - a) * t;
const follow = (v, to, dt, tau) => to + (v - to) * Math.exp(-dt / tau);

// ---------------------------------------------------------------- what the dog's shaders take in
const TRAIL = 32;
export const PET_GLSL = /* glsl */`
uniform vec4 uPet;       // how awake 0..1, the tail's swing now (radians), its lean to the hand -1..1, its head's lift (radians)
uniform vec4 uPet2;      // its head's turn and tilt (radians), the tail's lift (units of dog.js), how far its tongue is out 0..1
uniform vec4 uPet3;      // how far its eyes close with pleasure 0..1, its hind leg's kick (radians), the flick of its left and right ears
uniform vec4 uPetH;      // where the hand rests on the sleeping shape, how deep it presses
uniform vec4 uPetS;      // the point of the sleeping shape under the hand, how dark its shadow
uniform vec4 uTrail[${TRAIL}];  // where the hand has just passed, how fresh 0..1 (below 0: it went against the lie of the coat)
`;
// the skin moves. p, n: the sleeping dog's; what is painted on it (eyes, nose, coat) stays where the sleeping shape says
export const PET_VERT = /* glsl */`
vec3 petRX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 petRY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
vec3 petRZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
float petSeg(vec3 p, vec3 a, vec3 b, out float h) { vec3 pa = p - a, ba = b - a; h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h); }
// how much a point of the skin belongs to the tail: 0 at its root, 1 from its middle on
float petTail(vec3 p) {
  float h1, h2, h3;
  float d1 = petSeg(p, vec3(.14, .27, -1.22), vec3(.64, .17, -1.66), h1), d2 = petSeg(p, vec3(.64, .17, -1.66), vec3(1.18, .14, -1.52), h2), d3 = petSeg(p, vec3(1.18, .14, -1.52), vec3(1.50, .12, -1.12), h3);
  float d = d1, s = h1 * .386;
  if (d2 < d) { d = d2; s = .386 + h2 * .320; }
  if (d3 < d) { d = d3; s = .706 + h3 * .294; }
  return ss(.34, .24, d) * ss(.06, .5, s);
}
void petMove(inout vec3 p, inout vec3 n) {
  if (uPet.x < .002 && uPetH.w < .0005) return;   // asleep and left alone: the sleeping shape as it is
  vec3 r = p;
  p -= n * (uPetH.w * ss(.19, 0., length(r - uPetH.xyz)));                 // the coat gives under the hand
  float ear = ss(.10, .0, length((r - vec3(sign(r.x) * .37, .26, 1.72)) * vec3(2.2, 1., 1.3)) - .22), ef = r.x < 0. ? uPet3.z : uPet3.w;
  p.y += ear * (uPet.x * .035 + ef * .5); p.x += sign(r.x) * ear * (uPet.x * .03 + ef * 3. * sat(.56 - r.y));   // awake, the ears lift a little; stroked, an ear flaps from its root
  float tw = petTail(r);
  if (tw > 0.) { vec3 o = vec3(.22, 0., -1.26), q = petRY(p - o, uPet.y * tw); q.y += uPet2.z * tw * tw; p = o + q; n = petRY(n, uPet.y * tw); }
  // the hind leg that lies along its right flank kicks from the knee
  if (uPet3.y > 0.) {
    float kh; float kd = petSeg(r, vec3(.66, .13, -.58), vec3(.77, .075, .30), kh); float kw = ss(.21, .12, kd) * ss(.02, .32, kh);
    if (kw > 0.) { vec3 o = vec3(.66, .13, -.58); p = o + petRX(p - o, -uPet3.y * kw); n = petRX(n, -uPet3.y * kw); }
  }
  // the head: all that is above the forelegs, bending in at the neck
  float thr = mix(-.2, .25, ss(.20, .27, abs(r.x))), hw = ss(1.25, 1.65, r.z) * ss(thr, thr + .09, r.y);   // (between the paws all of it is head, down to the chin)
  if (hw > 0.) {
    vec3 o = vec3(0., .36, 1.30);
    p = o + petRZ(petRY(petRX(p - o, -uPet.w * hw), uPet2.x * hw), uPet2.y * hw);
    n = petRZ(petRY(petRX(n, -uPet.w * hw), uPet2.x * hw), uPet2.y * hw);
  }
  p.x += uPet.z * .075 * ss(.03, .7, r.y);                                 // it leans to the hand
}
`;
export const PET_FRAG = /* glsl */`
// x: how freshly the hand passed over a point of the coat: above 0 with its lie (it lies flat and shines), below 0
// against it (it stands up, darker); y: the parting the fingers have just drawn in it
vec2 petComb(vec3 p) { vec2 c = vec2(0.); if (uPet.x < .002) return c;   // (asleep and left alone: nothing to look up)
  for (int i = 0; i < ${TRAIL}; i++) { float d = length(p - uTrail[i].xyz), w = uTrail[i].w, k = w * ss(.15, .04, d); if (abs(k) > abs(c.x)) c.x = k; c.y = max(c.y, abs(w) * ss(.075, .018, d)); } return c; }
`;
export function petUniforms() {
  const v4 = () => ({ value: new THREE.Vector4() });
  return { uPet: v4(), uPet2: v4(), uPet3: v4(), uPetH: v4(), uPetS: v4(), uTrail: { value: Array.from({ length: TRAIL }, () => new THREE.Vector4()) } };
}

// ---------------------------------------------------------------- the hand: the room's glove, at the dog's size
const HAND_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
out vec3 vWp; out vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWp = w.xyz - cameraPosition; vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const HAND_FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
uniform vec3 uCol; uniform vec4 uSkyL; uniform vec3 uUp;
in vec3 vWp; in vec3 vN;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN);
  float ndl = sat(dot(n, uSun) * .55 + .45);
  // the sun, the sky, and from under it the gold of the coat
  vec3 c = uCol * (SUNC * 1.35 * ndl + uSkyL.rgb * (uSkyL.w * 1.9 * (.6 + .4 * dot(n, uUp))) + vec3(.80, .62, .36) * (.50 * (.5 - .5 * dot(n, uUp))) + vec3(.03, .035, .05));
  c += uCol * SUNC * (.30 * pow(sat(1. + dot(n, rd)), 3.));
  fragColor = fin(throughAir(c, rd));
}`;
const HAND_K = 7;    // units of dog.js to a metre of the room's glove: the hand is 0.46 units long, as a hand is to a big dog's head
const REF = 0.6;     // one "body width" of the room's tuning (pet.js), at the dog's size: about its skull

function makeHand(U, uSkyL, uUp) {
  const g = new THREE.Group(); g.name = 'wampo hand'; g.visible = false; g.matrixAutoUpdate = false;
  const mat = (hex) => worldMaterial({ vert: HAND_VERT, frag: HAND_FRAG, uniforms: { ...U, uCol: { value: new THREE.Color(hex) }, uSkyL, uUp } });
  const glove = mat('#fff4e6'), cuffM = mat('#ffd2bd');   // (the room's orange cuff, seen end on from the view, read as a flat disc stuck to the hand: a soft rolled edge, its end closed in the glove's white)
  const part = (par, geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.frustumCulled = false; par.add(o); return o; };
  // the glove's own frame (the room's, hand.js): the origin is where the finger pads touch; +y out of the back of
  // the hand, +z towards the fingertips, +x to the hand's right
  const body = new THREE.Group(); g.add(body);
  part(body, new THREE.SphereGeometry(1, 28, 18).scale(0.0168, 0.0088, 0.0178), glove, 0, 0.0100, -0.0305);
  part(body, new THREE.TorusGeometry(0.0112, 0.0044, 12, 28).scale(1, 0.66, 1), cuffM, 0, 0.0100, -0.0462);
  part(body, new THREE.SphereGeometry(1, 20, 12).scale(0.0108, 0.0072, 0.0092), glove, 0, 0.0100, -0.0470);
  const seg = (r, len) => new THREE.CapsuleGeometry(r, len, 6, 14).rotateX(PI / 2).translate(0, 0, len / 2);
  const fingers = [];
  for (const [x, len, z] of [[-0.0108, 0.0215, -0.0180], [0, 0.0240, -0.0165], [0.0108, 0.0220, -0.0180]]) {
    const knuckle = new THREE.Group(); knuckle.position.set(x, 0.0090, z); body.add(knuckle);
    const l1 = len * 0.56, l2 = len * 0.44;
    part(knuckle, seg(0.0054, l1), glove, 0, 0, 0);
    const mid = new THREE.Group(); mid.position.set(0, 0, l1); knuckle.add(mid); part(mid, seg(0.0051, l2), glove, 0, 0, 0);
    fingers.push({ knuckle, mid, splay: x * 9 });
  }
  const thumb = new THREE.Group(); thumb.position.set(-0.0135, 0.0082, -0.0345); thumb.rotation.y = -0.95; body.add(thumb);
  part(thumb, seg(0.0057, 0.0125), glove, 0, 0, 0);
  const tmid = new THREE.Group(); tmid.position.set(0, 0, 0.0125); tmid.rotation.y = 0.45; thumb.add(tmid); part(tmid, seg(0.0054, 0.0080), glove, 0, 0, 0);
  body.scale.x = -1;   // a left hand: it comes in from the right of the picture, its thumb towards the viewer
  return { group: g, body, fingers, thumb, alpha: 0, on: 0, curl: 0.35, pitch: 0.2, wrist: 0, lat: 0, t: 0 };
}

// ---------------------------------------------------------------- its voice: low, soft, made live
function makeVoice(ac, dest) {
  const sr = ac.sampleRate, buf = ac.createBuffer(1, Math.floor(sr * 2.1), sr);
  { const d = buf.getChannelData(0); let s = 0x51F15E3; for (let i = 0; i < d.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; } }
  const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const biquad = (type, f, q, to) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; };
  const loop = (rate) => { const n = ac.createBufferSource(); n.buffer = buf; n.loop = true; n.playbackRate.value = rate; n.start(); return n; };
  const master = gain(0.9, dest);
  const room = buildVoices(ac, dest);   // the hand over the coat: the petting room's own brushing sound
  // its panting when it is very happy
  const pantG = gain(0, master), pantBP = biquad('bandpass', 1050, 1.1, pantG), pantAM = gain(0, pantBP); loop(1.1).connect(pantAM);
  const lfo = ac.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 3.1; lfo.start(); lfo.connect(gain(0.5, pantAM.gain));
  const off = ac.createConstantSource(); off.offset.value = 0.5; off.start(); off.connect(pantAM.gain);
  const tone = (type, f0, f1, t0, dur, level, to) => {
    const o = ac.createOscillator(), g = gain(0, to); o.type = type;
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(level, t0 + min(0.03, dur * 0.3)); g.gain.setTargetAtTime(0, t0 + dur * 0.5, dur * 0.2);
    o.connect(g); o.start(t0); o.stop(t0 + dur + 0.6);
  };
  const burst = (f, q, t0, dur, level, to) => {
    const n = ac.createBufferSource(); n.buffer = buf; const g = gain(0, biquad('bandpass', f, q, to));
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(level, t0 + dur * 0.25); g.gain.setTargetAtTime(0, t0 + dur * 0.45, dur * 0.22);
    n.connect(g); n.start(t0, Math.random() * 1.2); n.stop(t0 + dur + 0.8);
  };
  return {
    /** each frame: how fast the hand slides (the room's body widths a second), how hard it rests 0..1, how much the dog pants 0..1 */
    frame(slip, pressure, pant) {
      const t = ac.currentTime;
      room.brush(slip, pressure, 1);
      pantG.gain.setTargetAtTime(0.03 * pant, t, 0.3); lfo.frequency.setTargetAtTime(2.8 + 0.8 * pant, t, 0.4);
    },
    /** its hind paw pats the sand as it kicks */
    pat(level) { const t = ac.currentTime; tone('sine', 128, 70, t, 0.09, 0.13 * level, master); burst(300, 0.9, t, 0.07, 0.05 * level, master); },
    /** the tail lands on the sand */
    thump(level) { const t = ac.currentTime; tone('sine', 92, 44, t, 0.24, 0.34 * level, master); burst(190, 0.8, t, 0.16, 0.10 * level, master); },
    /** a long happy breath out */
    sigh() { const t = ac.currentTime; burst(420, 0.9, t, 1.3, 0.11, master); tone('triangle', 96, 74, t, 1.1, 0.07, master); },
    /** one soft, low woof */
    woof() {
      const t = ac.currentTime, bus = gain(0.5, master), f1 = biquad('bandpass', 430, 3, bus), f2 = biquad('bandpass', 900, 4, bus), pre = gain(1); pre.connect(f1); pre.connect(f2);
      tone('sawtooth', 176, 96, t, 0.22, 0.9, pre); burst(700, 0.8, t, 0.14, 0.25, bus);
    },
    silence() { room.silence(); pantG.gain.setTargetAtTime(0, ac.currentTime, 0.1); },
  };
}

// ---------------------------------------------------------------- the few words on the screen
function makeHud(onBack) {
  const root = document.createElement('div'); root.id = 'petHud';
  root.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .5s;overflow:hidden';
  const tip = document.createElement('div');
  tip.style.cssText = 'position:absolute;left:50%;bottom:max(1.6em,env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;align-items:center;gap:.6em;padding:.5em 1em;border-radius:999px;background:#03131c9e;color:#eefbff;font:700 max(12px,.8em)/1 system-ui,sans-serif;letter-spacing:.05em;white-space:nowrap;text-shadow:0 1px 2px #0009';
  const back = document.createElement('button'); back.className = 'hb'; back.textContent = 'Back'; back.setAttribute('aria-label', 'Back to your duck');
  back.style.cssText = 'right:max(1.1em,env(safe-area-inset-right));bottom:max(1.6em,env(safe-area-inset-bottom));width:clamp(72px,20vmin,104px);height:clamp(72px,20vmin,104px);border:0;font:800 max(12px,.8em)/1 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer';
  back.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); onBack(); });
  root.append(tip, back);
  (document.getElementById('hud') || document.body).appendChild(root);
  let hearts = 0;
  return {
    show(on, touch) {
      root.style.opacity = on ? 1 : 0; back.style.pointerEvents = on ? 'auto' : 'none'; back.style.display = touch ? 'grid' : 'none';
      tip.innerHTML = touch ? 'Slide your thumb over its coat' : '<span>Move the mouse over its coat</span><span style="opacity:.6">·</span><kbd style="padding:.25em .5em;border-radius:.35em;font:800 1em/1 system-ui,sans-serif;box-shadow:inset 0 0 0 1.5px #ffffffa6">Space</kbd><span>back to your duck</span>';
      tip.style.top = touch ? 'max(4.6em,calc(env(safe-area-inset-top) + 4em))' : 'auto'; tip.style.bottom = touch ? 'auto' : 'max(1.6em,env(safe-area-inset-bottom))';
    },
    /** a heart that floats up from (x, y), pixels of the window */
    heart(x, y, big) {
      if (hearts > 14) return;
      const h = document.createElement('div'); h.textContent = '\u2665'; hearts++;
      h.style.cssText = `position:absolute;left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;color:#ff5d7a;font:900 ${big ? 2.6 : 1.9}em/1 system-ui,sans-serif;text-shadow:0 2px 6px #0006;transform:translate(-50%,-50%);will-change:transform,opacity`;
      root.appendChild(h);
      const dx = (Math.random() - 0.5) * 70, up = 80 + Math.random() * 60, done = () => { h.remove(); hearts--; };
      try { h.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: `translate(calc(-50% + ${(dx * 0.3).toFixed(0)}px),calc(-50% - ${(up * 0.3).toFixed(0)}px)) scale(1.1)`, opacity: 1, offset: 0.25 }, { transform: `translate(calc(-50% + ${dx.toFixed(0)}px),calc(-50% - ${up.toFixed(0)}px)) scale(.9)`, opacity: 0 }], { duration: 1500, easing: 'ease-out' }).onfinish = done; } catch { setTimeout(done, 1200); }
    },
  };
}

// ---------------------------------------------------------------- the petting itself
// its head and its neck, for the view: nose, forepaws, ears, the top of the skull, the air over it where the hand
// comes, the withers, the shoulders
const FIT = [0, 0.33, 2.52, 0.40, 0.09, 2.36, -0.40, 0.09, 2.36, 0.47, 0.30, 1.72, -0.47, 0.30, 1.72, 0, 0.74, 1.76, 0, 1.02, 1.8, 0, 0.82, 0.78, 0.6, 0.3, 0.98, -0.6, 0.3, 0.98];
// where the hand is on the sleeping shape: 1 the top of its head, 2 an ear, 3 its muzzle and chin, 4 its neck, 5 its
// back, 6 a flank, 7 its rump, 8 the rest (legs, paws, tail); 0: nowhere
function zoneOf(p) {
  const ax = abs(p.x), y = p.y, z = p.z;
  if (z > 1.42) {
    if (ax > 0.27 && z < 1.95) return 2;
    if (ax > 0.22 && y < 0.26) return 8;
    return z > 1.98 ? 3 : 1;
  }
  if (z > 0.98) return ax < 0.40 && y > 0.28 ? 4 : 8;
  if (z < -0.45) return z < -1.15 || (p.x > 0.7 && z < -0.9) || y < 0.2 ? 8 : 7;
  if ((p.x > 0.56 && y < 0.24) || (p.x < -0.46 && y < 0.2)) return 8;
  return ax < 0.30 && y > 0.5 ? 5 : 6;
}
const ZJ = [0, 1, 1, 0.9, 1, 0.8, 1.15, 1, 0.5];     // how much a stroke there fills its joy
const ZB = [0, 1, 1, 0.9, 1, 0.75, 0.6, 0.7, 0.3];   // how far its eyes close there
// U: the space materials' uniforms; F: the frame (common.js); ud: the dog's own uniforms (the ones of petUniforms are
// in it); dogO, dx, m, dz: where it lies and its axes (the universe); S: metres to a unit of dog.js; bend: how much
// it bends with the round water (per unit, squared); group: where the hand hangs
export function createDogPet({ U, F, ud, dogO, dx, m, dz, S, bend, group }) {
  const V3 = THREE.Vector3, floor = Math.floor;
  const O = new V3(), X = new V3(), Y = new V3(), Z = new V3(), uUp = { value: Y };
  const t1 = new V3(), t2 = new V3(), t3 = new V3(), ro = new V3(), rd = new V3(), hit = new V3(), nrm = new V3(), want = new V3(), wantN = new V3();
  const AX = new V3(1, 0, 0), AY = new V3(0, 1, 0), AZ = new V3(0, 0, 1), HEAD_O = new V3(0, 0.36, 1.30);
  const hp = new V3(0.25, 1.7, 1.95), hn = new V3(0, 1, 0), hprev = new V3(), rest = new V3(0, 0.73, 1.76), restPrev = new V3(), m4 = new THREE.Matrix4(), qT = new THREE.Quaternion();
  const HOME = new V3(0.04, 0.40, 1.60), camL = new V3(), camT = new V3().copy(HOME), camOff = new V3(), panR = new V3(1, 0, 0), panU = new V3(0, 0, -1), panV = new THREE.Vector2();
  const camG = new V3(), tgtG = new V3(), fromP = new V3(), fromQ = new THREE.Quaternion(), sv = new V3(), gp = new V3(), cq = new V3(), cu = new V3();
  let hand = null, voice = null, hud = null, audio = null, lastCam = null;
  let on = false, k = 0, since = 0, joy = 0, wake = 0, wagA = 0, wagP = 0, wagF = 1, turn = 0, tilt = 0, lean = 0, press = 0, touch = 0, shade = 0;
  let speed = 0, glide = 0, along = 0, bliss = 0, kickA = 0, kickP = 0, tongue = 0, party = 0, zone = 0, touched = false, sighed = false, heartT = 0, viewA = -1, viewFov = 42, trailI = 0, trailD = 0;
  const sp = { lift: 0, liftV: 0, load: 0, loadV: 0 }, earA = [0, 0];
  const ptr = { x: 0.5, y: 0.5, down: false, touch: false, seen: false, mv: -1e9 };
  const trail = ud.uTrail.value;
  const api = { near: false, start, stop, point, cam, update, get on() { return on; }, get busy() { return on || k > 0.001; }, get joy() { return joy; }, get view() { return k; },
    get hand() { return hand && hand.group; }, at: (x, y, z) => toGame(new V3(x, y, z), new V3()).toArray(),   // (a point of the dog, in the game's coordinates: for the tests' pictures)
    // (for the tests: where a point of the dog is in the picture now, 0..1 from its top left; what the petting says of itself)
    screen: (x, y, z) => { if (!lastCam) return null; const v = toGame(new V3(x, y, z), new V3()).project(lastCam); return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5, v.z]; },
    state: () => ({ on, k, joy, wake, wagA, lift: sp.lift, turn, tilt, lean, touch, glide, zone, bliss, kick: kickA, ears: [earA[0], earA[1]], tongue, party: party > 0, hand: [hp.x, hp.y, hp.z], rest: [rest.x, rest.y, rest.z], view: [camT.x, camT.y, camT.z] }) };

  function frame() { F.toGame(O.copy(dogO)); F.dirToGame(X.copy(dx)); F.dirToGame(Y.copy(m)); F.dirToGame(Z.copy(dz)); }
  // a point of the dog's own axes (units of dog.js, flat water) <-> the game's coordinates (round water)
  const toGame = (l, out) => out.copy(O).addScaledVector(X, l.x * S).addScaledVector(Y, (l.y - (l.x * l.x + l.z * l.z) * bend) * S).addScaledVector(Z, l.z * S);
  const toBent = (g, out) => { t3.copy(g).sub(O); return out.set(t3.dot(X) / S, t3.dot(Y) / S, t3.dot(Z) / S); };   // (the same axes, on the round water: a straight line stays straight)
  const dirLocal = (g, out) => out.set(g.dot(X), g.dot(Y), g.dot(Z));

  function cast(o, d, out) {
    let a0 = 0, a1 = 1e9;
    for (let a = 0; a < 3; a++) {
      const oa = o.getComponent(a), da = d.getComponent(a), lo = DOG.lo[a] - 0.25, hi = DOG.hi[a] + (a === 1 ? 0.45 : 0.25);
      if (abs(da) < 1e-9) { if (oa < lo || oa > hi) return false; continue; }
      let b0 = (lo - oa) / da, b1 = (hi - oa) / da; if (b0 > b1) { const s = b0; b0 = b1; b1 = s; }
      if (b0 > a0) a0 = b0; if (b1 < a1) a1 = b1; if (a0 > a1) return false;
    }
    let t = a0;
    for (let i = 0; i < 110; i++) {
      const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t + (x * x + z * z) * bend;
      if (y < 0.006) return false;   // the sand
      unmoved(cq.set(x, y, z), out);
      const dd = dogD(out.x, out.y, out.z);
      if (dd < 0.004) return true;
      t += max(dd * 0.8, 0.006); if (t > a1) return false;
    }
    return false;
  }
  const grad = (p, out) => { const e = 0.012; return out.set(dogD(p.x + e, p.y, p.z) - dogD(p.x - e, p.y, p.z), dogD(p.x, p.y + e, p.z) - dogD(p.x, p.y - e, p.z), dogD(p.x, p.y, p.z + e) - dogD(p.x, p.y, p.z - e)).normalize(); };
  // a point of the sleeping shape and its normal, where the picture has them now (the head and the lean: the hand rides them)
  function moved(p, n) {
    const ry = p.y, thr = mix(-0.2, 0.25, ss(0.20, 0.27, abs(p.x))), hw = ss(1.25, 1.65, p.z) * ss(thr, thr + 0.09, p.y);
    if (hw > 0) {
      p.sub(HEAD_O).applyAxisAngle(AX, -sp.lift * hw).applyAxisAngle(AY, turn * hw).applyAxisAngle(AZ, tilt * hw).add(HEAD_O);
      n.applyAxisAngle(AX, -sp.lift * hw).applyAxisAngle(AY, turn * hw).applyAxisAngle(AZ, tilt * hw);
    }
    p.x += lean * 0.075 * ss(0.03, 0.7, ry);
  }
  // the other way, nearly: a point of the picture -> the point of the sleeping shape that is drawn there
  function unmoved(q, out) {
    out.copy(q); out.x -= lean * 0.075 * ss(0.03, 0.7, q.y);
    if (abs(sp.lift) + abs(turn) + abs(tilt) < 1e-4) return out;
    cu.copy(out);
    for (let i = 0; i < 2; i++) {   // (how much a point belongs to the head is read where the sleeping shape has it: twice is enough)
      const thr = mix(-0.2, 0.25, ss(0.20, 0.27, abs(out.x))), hw = ss(1.25, 1.65, out.z) * ss(thr, thr + 0.09, out.y);
      out.copy(cu); if (hw > 0) out.sub(HEAD_O).applyAxisAngle(AZ, -tilt * hw).applyAxisAngle(AY, -turn * hw).applyAxisAngle(AX, sp.lift * hw).add(HEAD_O);
    }
    return out;
  }

  // ---- the view: close, from in front of its head and a little to the side of its tail, so that its head and its
  // neck fill the picture (a tall screen looks more along its back, a wide one more from its side)
  function view(aspect) {
    if (abs(aspect - viewA) < 1e-3) return;
    viewA = aspect;
    const w = ss(0.75, 1.5, aspect), az = mix(0.30, 0.62, w), el = mix(0.55, 0.40, w); viewFov = mix(52, 40, w);
    const dir = new V3(sin(az) * cos(el), sin(el), cos(az) * cos(el)), th = Math.tan(viewFov * PI / 360);
    const fw = new V3().copy(dir).negate(), rt = new V3().crossVectors(fw, AY).normalize(), up = new V3().crossVectors(rt, fw);
    panR.copy(rt); panU.set(fw.x, 0, fw.z).normalize();
    let d = 0.9;
    for (; d < 12; d += 0.03) {   // the nearest place from which its head, its neck and the hand over them stay in the picture
      camL.copy(HOME).addScaledVector(dir, d);
      let ok = true;
      for (let c = 0; c < FIT.length && ok; c += 3) {
        t3.set(FIT[c], FIT[c + 1], FIT[c + 2]).sub(camL);
        const zc = t3.dot(fw), px = t3.dot(rt) / (zc * th * aspect), py = t3.dot(up) / (zc * th); ok = zc > 0.4 && abs(px) < 0.84 && py < 0.82 && py > -0.78;
      }
      if (ok) break;
    }
    camOff.copy(dir).multiplyScalar(d);
  }
  // The game calls it each frame once it has placed its own camera: while the hand is out (and for a second after)
  // the view is the hand's. True when it has moved the camera.
  function cam(camera, dt) {
    if (!on && k <= 0) return false;
    k = sat(k + (on ? dt / 1.3 : -dt / 1.1));
    frame(); view(camera.aspect);
    // the hand held towards an edge of the picture slides the view along the dog, calmly; in the middle of the
    // picture the view stays (a thumb's lower edge is the thumb's own: its hand is drawn above it)
    let vx = 0, vy = 0;
    if (on && k > 0.9 && ptr.seen && (!ptr.touch || ptr.down)) {
      const ny = ptr.touch ? ptr.y - 0.17 * min(1, camera.aspect) : ptr.y, hx = ptr.x * 2 - 1;
      vx = Math.sign(hx) * ss(0.62, 0.95, abs(hx)); vy = ss(0.62, 0.95, 1 - ny * 2) - ss(0.62, 0.95, ptr.y * 2 - 1);
    }
    panV.x = follow(panV.x, vx, dt, 0.18); panV.y = follow(panV.y, vy, dt, 0.18);
    camT.addScaledVector(panR, panV.x * 1.25 * dt).addScaledVector(panU, panV.y * 1.25 * dt);
    camT.x = max(-0.30, min(0.80, camT.x)); camT.z = max(-1.05, min(1.85, camT.z)); camT.y = mix(0.32, 0.40, ss(-0.6, 1.2, camT.z));
    camL.copy(camT).add(camOff);
    const e = k * k * (3 - 2 * k);
    toGame(camL, camG); toGame(camT, tgtG);
    fromP.copy(camera.position); fromQ.copy(camera.quaternion);
    qT.setFromRotationMatrix(m4.lookAt(camG, tgtG, Y));
    camera.position.lerpVectors(fromP, camG, e).addScaledVector(Y, S * 0.3 * sin(PI * e));   // (it comes in an arc: never through the dog)
    camera.quaternion.copy(fromQ).slerp(qT, e);
    camera.fov = mix(camera.fov, viewFov, e);
    return true;
  }

  function start(o = {}) {
    if (on) return;
    on = true; since = 0; ptr.seen = false; ptr.down = false; ptr.mv = -1e9; ptr.x = 0.5; ptr.y = 0.5; touched = false; sighed = false; heartT = 0; party = 0; camT.copy(HOME); panV.set(0, 0);
    if (o.audio) audio = o.audio;
    if (!hand) { hand = makeHand(U, ud.uSkyL, uUp); group.add(hand.group); }
    if (!hud && typeof document !== 'undefined') hud = makeHud(() => api.stop());
    if (hud) hud.show(true, !!o.touch);
    ptr.touch = !!o.touch;
    hp.set(0.25, 1.7, 1.95); hn.set(0, 1, 0); hprev.copy(hp); hand.alpha = 0; hand.on = 0;
    if (!voice && audio) { try { const ac = audio.context && audio.context(); if (ac && audio.out) voice = makeVoice(ac, audio.out); } catch (e) { console.warn('the sleeper\'s voice', e); } }
  }
  function stop() { if (!on) return; on = false; if (hud) hud.show(false, ptr.touch); if (voice) voice.silence(); }
  // the mouse or the thumb: x, y 0..1 across the picture, from its top left
  // (a thumb that lifts keeps its last place: the hand waits over it)
  function point(x, y, down, isTouch) { if (down || !isTouch) { if (x !== ptr.x || y !== ptr.y) ptr.mv = since; ptr.x = x; ptr.y = y; } ptr.down = !!down; ptr.touch = !!isTouch; ptr.seen = true; }

  // each frame (wampo.js), once the camera is placed. pU: the duck, in the universe; shown: the dog is in the picture
  function update(dt, camera, time, pU, shown) {
    frame(); lastCam = camera;
    { t1.copy(pU).sub(dogO); const x = t1.dot(dx) / S, y = t1.dot(m) / S, z = t1.dot(dz) / S;
      api.near = shown && x > DOG.lo[0] - 0.7 && x < DOG.hi[0] + 0.7 && z > DOG.lo[2] - 0.7 && z < DOG.hi[2] + 0.7 && y > -0.2 && y < 1.9; }
    const live = on && k > 0.55;   // the hand comes once the view is nearly there
    since += dt;
    let touching = false, has = false;
    if (live && hand) {
      // ---- where the hand wants to be: under the mouse, above the thumb; until one of them comes it waits over the
      // head (it strokes nothing by itself)
      if (!ptr.seen) { want.set(0.03 * sin(since * 1.3), 0.90 + 0.03 * sin(since * 2.1), 1.76); wantN.set(0, 1, 0); }
      else {
        const ny = ptr.touch ? ptr.y - 0.17 * min(1, camera.aspect) : ptr.y;   // a thumb would hide the stroke: its hand is drawn above it
        rd.set(ptr.x * 2 - 1, 1 - ny * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        toBent(camera.position, ro); dirLocal(rd, t1);
        if (cast(ro, t1, hit)) { has = true; touching = !ptr.touch || ptr.down; }
        else {   // over nothing: it waits in the air, at the height of the dog's shoulder
          const tt = t1.y < -0.05 ? (0.45 - ro.y) / t1.y : 3; want.copy(ro).addScaledVector(t1, max(0.4, min(tt, 9)));
          want.x = max(DOG.lo[0] - 0.8, min(DOG.hi[0] + 0.8, want.x)); want.z = max(DOG.lo[2] - 0.8, min(DOG.hi[2] + 0.8, want.z)); want.y = max(want.y, 0.25); wantN.set(0, 1, 0);
        }
      }
      if (has) {
        grad(hit, nrm);
        if (touching) { restPrev.copy(rest); rest.copy(hit); }
        want.copy(hit); wantN.copy(nrm); moved(want, wantN); want.addScaledVector(wantN, touching ? 0.005 - press * 0.6 : 0.14);   // (a thumb that has lifted: its hand waits just over the coat)
      }
    }
    // ---- the stroke, on the room's time constants (pet.js): how fast the hand slides over the sleeping shape, and
    // whether it goes with the lie of the coat. A hand that rests is not a stroke, even when the head moves under it:
    // only the pointer's own movement counts, or the view sliding under a hand held at the edge.
    const wasTouch = touch > 0.5;
    touch = follow(touch, touching ? 1 : 0, dt, touching ? 0.037 : 0.06);
    let v = 0;
    if (touching && wasTouch && dt > 0 && (since - ptr.mv < 0.15 || panV.lengthSq() > 0.01)) {
      const dl = t1.copy(rest).sub(restPrev), l = dl.length(); v = min(l / dt, 6);
      if (l > 1e-4) along = follow(along, -dl.z / l, dt, 0.15);
      trailD += l;
      if (trailD > 0.035) { trailD = 0; trailI = (trailI + 1) % TRAIL; trail[trailI].set(rest.x, rest.y, rest.z, along > -0.25 ? 1 : -1); }
    }
    if (touching && !wasTouch) trailD = 0;
    for (const t of trail) t.w = t.w > 0 ? max(0, t.w - dt / 4) : min(0, t.w + dt / 4);   // the coat closes again in 4 s
    speed = follow(speed, v, dt, 0.057);
    glide = follow(glide, touching ? Math.tanh(6.6 * speed / REF) : 0, dt, touching ? 0.071 : 0.13);
    zone = touching ? zoneOf(rest) : 0;
    // ---- what it does to the dog. Its joy fills as the room's duck's does: with strokes, hardly with a hand that
    // rests; at the top it barks once, and settles to be filled again
    const g = glide, side = sat(abs(rest.x) / 0.4) * Math.sign(rest.x), onHead = zone >= 1 && zone <= 3, rump = zone === 7 && g > 0.2;
    if (touching) touched = true;
    if (!on) { joy = sat(joy - 0.5 * dt); party = 0; }
    else if (party > 0) { if ((party -= dt) <= 0) joy = 0.3; }
    else {
      joy = sat(joy + dt * (touching ? 0.15 * g * ZJ[zone] * (along > -0.2 ? 1 : 0.7) + 0.012 : -0.035));
      if (joy >= 1) { party = 1.8; heartT = 0; if (voice) voice.woof(); }
    }
    const fest = party > 0;
    wake = follow(wake, on && touched ? 1 : 0, dt, on ? 0.3 : 0.9);                                            // the first touch wakes it
    bliss = follow(bliss, on && touching && joy > 0.1 ? sat(ZB[zone] * (0.25 + 1.3 * g)) : 0, dt, touching ? 0.22 : 0.7);   // stroked where it likes, its eyes close
    for (let s = 0; s < 2; s++) earA[s] = follow(earA[s], zone === 2 && (rest.x > 0 ? 1 : 0) === s ? 0.4 + 0.6 * g : 0, dt, 0.12);   // the ear under the fingers flaps
    kickA = follow(kickA, on && zone === 6 && g > 0.2 ? 1 : 0, dt, zone === 6 ? 0.14 : 0.3);                   // the flank: its hind leg kicks
    const kp0 = kickP; kickP += dt * 2 * PI * 6.2;
    tongue = follow(tongue, on && (joy > 0.7 || zone === 3 || kickA > 0.5 || fest) ? 1 : 0, dt, 0.25);
    wagA = follow(wagA, on ? max(ss(0.10, 0.65, joy), rump || fest ? 1 : 0) : 0, dt, on ? 0.4 : 0.7);        // the rump: its tail goes wild
    wagF = follow(wagF, (0.85 + 0.55 * joy) * (rump || fest ? 1.7 : 1), dt, 0.3);
    const wp0 = wagP; wagP += dt * 2 * PI * wagF;
    const sw = sin(wagP);
    // its head pushes up into the hand; under the chin it lifts its nose; on the neck it stretches
    spring(sp, 'lift', 'liftV', on ? 0.11 * ss(0.15, 0.8, joy) + (zone === 1 ? 0.04 + 0.04 * g : zone === 3 ? 0.11 : zone === 4 ? 0.05 : 0) + (fest ? 0.06 : 0) : 0, dt, 1.9, 0.72);
    turn = follow(turn, on && touching && !onHead ? 0.26 * side * ss(0.08, 0.6, joy) * ss(1.3, 0.2, rest.z) : 0, dt, 0.5);
    tilt = follow(tilt, on && onHead ? -0.20 * side * (0.4 + 0.6 * joy) : 0, dt, 0.3);
    lean = follow(lean, on && touching && !onHead ? side * (0.35 + 0.65 * joy) : 0, dt, 0.35);
    spring(sp, 'load', 'loadV', touching ? 1 : 0, dt, 4.35, 0.83); press = max(0, sp.load) * 0.024;          // the coat gives under the hand (the room's dent)
    shade = follow(shade, live && hand ? 0.20 + 0.14 * touch : 0, dt, 0.15);
    ud.uPet.value.set(wake, wagA * (0.06 + 0.42 * sw), lean, sp.lift);
    ud.uPet2.value.set(turn, tilt, wagA * (0.03 + 0.08 * abs(sw)), tongue);
    ud.uPet3.value.set(bliss, kickA * 0.34 * (0.5 - 0.5 * cos(kickP)), earA[0] * (0.045 + 0.028 * sin(since * 21)), earA[1] * (0.045 + 0.028 * sin(since * 21 + 1.3)));
    ud.uPetH.value.set(rest.x, rest.y, rest.z, press);
    if (has) ud.uPetS.value.set(hit.x, hit.y, hit.z, shade * (touching ? 1 : 0.6));
    else { ud.uPetS.value.w = shade * (hand ? sat(1.5 - hp.y) * 0.6 : 0); if (hand) { const y = dogTop(hp.x, hp.z); ud.uPetS.value.x = hp.x; ud.uPetS.value.y = y > 0 ? y : 0; ud.uPetS.value.z = hp.z; } }
    // ---- its voice, and hearts while it is stroked and happy
    if (voice) {
      voice.frame(on && touching ? speed / REF : 0, on ? touch * (ptr.touch || ptr.down ? 0.9 : 0.72) : 0, on ? max(ss(0.8, 1, joy), kickA * 0.8, fest ? 1 : 0) : 0);
      if (on && wagA > 0.35 && floor(wagP / PI - 0.5) !== floor(wp0 / PI - 0.5)) voice.thump(wagA);
      if (on && kickA > 0.4 && floor(kickP / (2 * PI)) !== floor(kp0 / (2 * PI))) voice.pat(kickA);
      if (on && joy > 0.45 && !sighed) { sighed = true; voice.sigh(); }
    }
    if (joy < 0.3) sighed = false;
    if (on && hud && (fest || (joy > 0.6 && g > 0.2)) && (heartT -= dt) < 0) {
      heartT = fest ? 0.14 : mix(0.95, 0.5, ss(0.6, 1, joy));
      toGame(t1.set((Math.random() - 0.5) * 0.5, 0.72 + sp.lift * 0.6, 1.8), t2).project(camera);
      if (t2.z > 1 || abs(t2.x) > 0.92 || abs(t2.y) > 0.92) toGame(t1.copy(hp).addScaledVector(hn, 0.12), t2).project(camera);   // (its head is out of the picture: they rise from the hand)
      if (t2.z < 1) hud.heart((t2.x * 0.5 + 0.5) * innerWidth, (0.5 - t2.y * 0.5) * innerHeight, fest);
    }
    // ---- the hand (the room's time constants, hand.js)
    if (!hand) return;
    const H = hand, gr = H.group;
    H.t += dt; H.alpha = follow(H.alpha, live ? 1 : 0, dt, live ? 0.07 : on ? 0.11 : 0.06); gr.visible = H.alpha > 0.05;
    if (!gr.visible) { if (!on) hp.set(0.25, 1.7, 1.95); return; }
    if (live) { const tau = touching ? 0.035 : 0.075; hp.x = follow(hp.x, want.x, dt, tau); hp.y = follow(hp.y, want.y, dt, tau); hp.z = follow(hp.z, want.z, dt, tau); hn.lerp(wantN, -Math.expm1(-dt / 0.07)).normalize(); }
    else hp.y += dt * 1.2;   // it leaves upwards
    H.on = follow(H.on, touching ? 1 : 0, dt, touching ? 0.045 : 0.085);
    // sideways speed as the view sees it: the wrist trails the fingers
    const vel = t1.copy(hp).sub(hprev).divideScalar(max(dt, 1e-4)); hprev.copy(hp);
    dirLocal(t2.set(1, 0, 0).applyQuaternion(camera.quaternion), t3);
    H.lat = follow(H.lat, max(-1, min(1, vel.dot(t3) / 1.4)), dt, 0.06); H.wrist = follow(H.wrist, -0.38 * H.lat, dt, 0.083);
    H.curl = follow(H.curl, touching ? 0.05 + 0.06 * (1 - g) : 0.40, dt, 0.06); H.pitch = follow(H.pitch, touching ? 0 : 0.26, dt, 0.076);
    H.fingers.forEach((f, i) => {
      const w = 0.035 * g * sin(H.t * 9 + i * 2.1);   // the fingers work a little as they stroke
      f.knuckle.rotation.set(0.20 + H.curl + w, f.splay * (0.6 + 0.4 * H.on) * 0.012, 0); f.mid.rotation.x = 0.16 + 1.25 * H.curl + w;
    });
    H.thumb.rotation.x = 0.10 + 0.5 * H.curl; H.body.rotation.x = -H.pitch; H.body.position.y = 0.010 * (1 - H.on);
    // its frame, in the game's axes: y out of the coat, z up the picture laid on the coat, turned by the wrist
    const yv = t1.copy(X).multiplyScalar(hn.x).addScaledVector(Y, hn.y).addScaledVector(Z, hn.z).normalize();
    const zv = t2.set(-0.42, 0.90, 0).applyQuaternion(camera.quaternion); zv.addScaledVector(yv, -zv.dot(yv));
    if (zv.lengthSq() < 1e-6) zv.set(0, 0, -1).applyQuaternion(camera.quaternion); zv.normalize().applyAxisAngle(yv, H.wrist);
    const xv = t3.crossVectors(yv, zv).normalize(), sc = HAND_K * S * ((on ? 0.2 : 0) + (on ? 0.8 : 1) * H.alpha * H.alpha * (3 - 2 * H.alpha));   // it pops in; it is gone before the view leaves
    gr.matrix.makeBasis(xv, yv, zv).scale(sv.set(sc, sc, sc)).setPosition(toGame(hp, gp)); gr.matrixWorldNeedsUpdate = true;
  }
  return api;
}

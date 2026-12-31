// ============================================================================
// The beach ball's target: a giant bullseye in the sky, far out over the sea in front of the beach. It is there while
// the duck is near the ball. Three rings worth 10, 20 and 50 points, and a very small middle: the bullseye.
// The score of a shot shows above it, in letters up to twice its height; the best score stands under it.
// Everything written on it is drawn once, at load, in one picture; four draw calls at most, one shader program.
//   const target = createSkyTarget(scene, camera)
//   target.at                      its middle
//   target.update(dt, on, P.pos, hold)   on: show it; hold: keep it as it is turned (a shot is on its way)
//   target.side(p)                 metres still to go to its face (below 0: past it)
//   target.judge(p)                { score, hint } for a ball crossing its face at p
//   target.say(score, hint)        shows a score; target.best(score) the best one, under it
//   target.top()                   how high the score's letters reach, in metres
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { abs, hypot, atan2, min, max } from '../core/math.js';

const RING = [[2, 100], [7.5, 50], [14, 20], [22, 10]];   // how far from the middle, in metres, and what it is worth (100: the bullseye)
const SHOW = 3.2;                                          // how long a score stays, in seconds
const EDGE = 22, TALL = 4 * EDGE, GAP = 4;                 // the target's radius, the score's height at most, the space between them, in metres
const HINTS = ['too low: step closer', 'too high: step back', 'too far left: turn right', 'too far right: turn left'];

const VERT = /* glsl */`
${GLSL_COMMON}
uniform vec4 uCell;
out vec3 vWp; out vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWp = w.xyz; vUv = uCell.xy + uv * uCell.zw;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.);
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
in vec3 vWp; in vec2 vUv;
uniform sampler2D uPic; uniform float uShow;
void main() {
  vec4 t = texture(uPic, vUv); if (t.a < .004) discard;
  vec3 c = t.rgb / t.a;
  float a = t.a * uShow;
  fragColor = vec4(fin(applyMedium(c * c * 3.2, vWp)).rgb * a, a);
}`;

// the picture: 1024 x 1536. Top left the target; cells of 512 x 128 for the best score, of 512 x 64 for the hints, and
// large ones for the scores: [x, y, width, height]
const PW = 1024, PH = 1536;
const WORDS = { 100: [0, 1344, 1024, 192], 50: [0, 1024, 512, 320], 20: [512, 1024, 512, 320], 10: [512, 0, 512, 320], 0: [512, 320, 512, 192] };
const BEST = { 100: [512, 512], 50: [0, 640], 20: [512, 640], 10: [0, 768] };
const HINT = [[0, 896], [512, 896], [0, 960], [512, 960]];
function picture() {
  const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
  const x = cv.getContext('2d'), k = 250 / 22;
  const disc = (r, c) => { x.fillStyle = c; x.beginPath(); x.arc(256, 256, r * k, 0, Math.PI * 2); x.fill(); };
  disc(22, '#ffffff'); disc(21.3, '#e0342b'); disc(14, '#ffffff'); disc(7.5, '#ffc21f'); disc(2.4, '#ffffff'); disc(2, '#c8141c');
  const font = (px) => { x.font = `900 ${px}px system-ui, "Helvetica Neue", Arial, sans-serif`; };
  const word = (s, px, cx, cy, fill) => {
    font(px); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    x.lineWidth = px * 0.2; x.strokeStyle = '#0b2a44'; x.strokeText(s, cx, cy, 470); x.fillStyle = fill; x.fillText(s, cx, cy, 470);
  };
  word('10', 34, 256, 256 + 18 * k, '#fff'); word('20', 34, 256, 256 + 10.8 * k, '#fff'); word('50', 28, 256, 256 + 5 * k, '#fff');
  const cell = (c, s, px, h, fill) => word(s, px, c[0] + 256, c[1] + h / 2, fill);
  for (const s in BEST) cell(BEST[s], 'Best: ' + (s === '100' ? 'Bullseye!' : s), 68, 128, '#ffffff');
  HINT.forEach((c, i) => cell(c, HINTS[i], 40, 64, '#ffffff'));
  // the scores: each as large as its cell allows. ink: the width and height of what is drawn, in the picture's pixels
  const ink = {}, LINE = 0.16;
  x.textBaseline = 'alphabetic';
  for (const s in WORDS) {
    const [cx, cy, cw, ch] = WORDS[s], str = s === '100' ? 'Bullseye!' : s === '0' ? 'Missed' : s;
    font(100);
    const m = x.measureText(str), up = m.actualBoundingBoxAscent / 100, down = m.actualBoundingBoxDescent / 100, w = m.width / 100 + LINE, h = up + down + LINE;
    const px = min((cw - 24) / w, (ch - 24) / h), bx = cx + cw / 2, by = cy + ch / 2 + (up - down) / 2 * px;
    font(px); x.lineWidth = px * LINE; x.strokeStyle = '#0b2a44'; x.strokeText(str, bx, by); x.fillStyle = s === '0' ? '#ffffff' : '#ffe14d'; x.fillText(str, bx, by);
    ink[s] = [w * px, h * px];
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.anisotropy = 4;
  return { t, ink };
}

export function createSkyTarget(scene, camera) {
  const { t: drawn, ink } = picture(), pic = { value: drawn }, group = new THREE.Group(); group.name = 'sky target'; scene.add(group);
  // a flat piece of the picture, w x h metres, up metres over the target's middle and a little in front of it
  const piece = (w, h, up, front, order) => {
    const u = { uPic: pic, uCell: { value: new THREE.Vector4() }, uShow: { value: 0 } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), worldMaterial({ vert: VERT, frag: FRAG, uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    m.position.set(0, up, front); m.renderOrder = order; m.visible = false; group.add(m);
    return { m, show(v) { u.uShow.value = v; m.visible = v > 0.01; }, cell(c, cw, ch) { u.uCell.value.set(c[0] / PW, 1 - (c[1] + ch) / PH, cw / PW, ch / PH); } };
  };
  const face = piece(512 / 250 * 22, 512 / 250 * 22, 0, 0, 23), score = piece(1, 1, 0, 1.5, 25), hint = piece(34, 4.25, -8, 1.5, 25), best = piece(24, 6, -25, 0, 24);
  face.cell([0, 0], 512, 512);

  const at = group.position; let nx = 0, nz = 1, op = 0, sayT = 0, hinted = false, bested = false, said = 50, tall = TALL;
  // the score's size: TALL, or less where the word would not fit the screen (a long word, a phone held upright)
  function fit(bounce) {
    const c = WORDS[said], [w, h] = ink[said], view = hypot(camera.position.x - at.x, camera.position.z - at.z) * Math.tan(camera.fov * Math.PI / 360);
    const k = min(TALL / h, 1.6 * view * camera.aspect / w, 0.75 * view / h); tall = h * k;
    score.m.scale.set(c[2] * k * bounce, c[3] * k * bounce, 1); score.m.position.y = EDGE + GAP + tall / 2;
  }
  return {
    group, at, picture: pic.value, saying: () => sayT > 0, top: () => at.y + EDGE + GAP + tall,
    update(dt, on, from, hold) {
      op = min(1, max(0, op + (on ? 3 : -3) * dt)); sayT = max(0, sayT - dt);
      if (!hold) { const dx = from.x - at.x, dz = from.z - at.z, d = hypot(dx, dz); if (d > 1) { nx = dx / d; nz = dz / d; } }
      group.rotation.y = atan2(nx, nz); group.scale.setScalar(0.8 + 0.2 * op);
      // (a score comes in with a small bounce, and fades at its end)
      const s = SHOW - sayT, k = sayT > 0 ? min(1, s * 8, sayT * 3) : 0;
      if (on) fit(1 + 0.12 * Math.exp(-6 * s) * Math.cos(12 * s));
      face.show(op); score.show(op * k); hint.show(hinted ? op * k : 0); best.show(bested ? op : 0);
    },
    side: (p) => (p.x - at.x) * nx + (p.z - at.z) * nz,
    judge(p) {
      const dx = (p.x - at.x) * nz - (p.z - at.z) * nx, dy = p.y - at.y, d = hypot(dx, dy), r = RING.find((q) => d <= q[0]);
      return { score: r ? r[1] : 0, hint: abs(dy) > abs(dx) ? (dy < 0 ? 0 : 1) : dx < 0 ? 2 : 3 };
    },
    // h: which way it was off, 0 to 3; -1: nothing to say about it
    say(s, h = -1) { sayT = SHOW; said = s; const c = WORDS[s]; score.cell(c, c[2], c[3]); hinted = h >= 0 && s !== 100; if (hinted) hint.cell(HINT[h], 512, 64); },
    quiet() { sayT = 0; },
    best(s) { bested = !!BEST[s]; if (bested) best.cell(BEST[s], 512, 128); },
  };
}

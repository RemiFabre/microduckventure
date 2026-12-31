import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, EARTH_W } from './common.js';
import { radiusAt } from './surface.js';
import { O as TO } from '../terrain.js';

const NW = 8;   // wheels a vehicle can have
const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 aC;      // colour, stuff (0 paint, 1 rubber, 2 metal, 3 gold foil, 4 lamp, 5 solar cells, 6 beacon, 7 dark mat,
                 // 8 a painted sign: the colour's first two numbers are then where to read uSign,
                 // 9 paint that opens where it hides the duck: a station's roof)
in vec4 aW;      // the wheel this belongs to: its centre, its number (0 = the body)
uniform vec4 uWh[${NW}];   // per wheel: steer (left is positive), roll, lift
uniform float uEar;        // 1: it stands on the Earth (the game's own light, haze and curve)
out vec3 vWp; out vec3 vN; out vec3 vL; out vec4 vC; flat out vec3 vUp;
void main() {
  vec3 p = position, n = normal;
  if (aW.w > .5) {
    vec4 w = uWh[int(aW.w - .5)];
    vec3 q = p - aW.xyz; float c = cos(w.y), s = sin(w.y);
    q = vec3(q.x, c * q.y - s * q.z, s * q.y + c * q.z); n = vec3(n.x, c * n.y - s * n.z, s * n.y + c * n.z);
    c = cos(w.x); s = sin(w.x);
    q = vec3(c * q.x + s * q.z, q.y, c * q.z - s * q.x); n = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x);
    p = aW.xyz + q + vec3(0., w.z, 0.);
  }
  mat4 mm = modelMatrix;
  #ifdef USE_INSTANCING
  mm = modelMatrix * instanceMatrix;
  #endif
  vec4 wp = mm * vec4(p, 1.);
  vWp = wp.xyz - uCam; vN = mat3(mm) * n; vL = position; vC = aC;
  vUp = normalize(mat3(mm) * vec3(0., 1., 0.));
  if (uEar > .5) wp.xyz = bend(wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vL; in vec4 vC; flat in vec3 vUp;
uniform float uEar;
uniform sampler2D uSign;   // the stations' name boards, one under the other
uniform float uNearFade;   // 1 on a station: its posts thin out near the camera, and posts and roof open where they hide the duck
uniform float uRoof;       // a station's roof turns see-through (0..1) while the duck stands under it and the camera is level with it or above
void main() {
  vec3 n = normalize(vN); float d = length(vWp); vec3 rd = vWp / d;
  if (!gl_FrontFacing) n = -n;
  int k = int(vC.a + .5);
  float glass = 1.;   // how much of a see-through part shows (a station's roof)
  if (uNearFade > .5 && (k == 2 || k == 9)) {
    float keep = k == 2 ? ss(2.5, 6., d) : 1. - .72 * uRoof;
    vec3 dk = uDuck.xyz + vUp * (.7 * uDuck.w) - uCam; float ld = max(length(dk), 1e-3), al = dot(vWp, dk) / ld;
    // (a post opens a duck's width round the line; the roof only where it covers the duck on the screen)
    float rr = k == 2 ? uDuck.w : .7 * uDuck.w * max(al / ld, .2);
    if (al > 0. && al < ld - uDuck.w) keep = min(keep, ss(1., k == 2 ? 2.2 : 1.7, length(vWp - dk * (al / ld)) / rr));
    if (k == 2) { if (ign(gl_FragCoord.xy) >= keep) discard; }
    else { if (keep < .02) discard; glass = keep; }
  }
  vec3 alb = vC.rgb, em = vec3(0.); float gloss = .32, shin = 46.;
  if (k == 1) { gloss = .05; shin = 8.; }
  else if (k == 2) { gloss = .85; shin = 70.; }
  else if (k == 3) {   // crinkled foil
    vec3 t = texture(uDetailTex, vL.xz * 1.7 + vL.y * 1.3).rgb * 2. - 1.;
    n = normalize(n + t * .55); gloss = 1.3; shin = 26.;
  } else if (k == 4) em = vec3(1., .93, .74) * 2.4;
  else if (k == 5) {   // solar cells: a dark blue sheet ruled in squares
    vec2 g = abs(fract(vL.xz * 5.5) - .5);
    alb = mix(vec3(.02, .045, .16), vec3(.42, .46, .52), ss(.455, .485, max(g.x, g.y)));
    gloss = 1.5; shin = 110.;
  } else if (k == 6) em = vec3(1., .22, .04) * (.5 + 7. * ss(.86, .97, sin(uTime * 3.3)));
  else if (k == 7) { gloss = .12; shin = 14.; }
  else if (k == 8) { vec3 tx = texture(uSign, vC.rg).rgb; alb = tx * tx; em = alb * .3; gloss = .6; shin = 60.; }   // enamel, and it glows a little: it reads on the night side
  if (uEar > .5) {   // on the Earth: lit like the game's own things (sun, sky, sea), seen through its air or water
    vec3 wp = vWp + uCam, E = sunE(wp.y); float nl = dot(n, uSun);
    vec3 ce = alb * (E * sat(nl) + amb(wp, n, .8) + vec3(.03));
    ce += E * (.5 * gloss) * pow(max(dot(n, normalize(uSun - rd)), 0.), shin) * sat(nl * 3.);
    fragColor = fin(applyMedium(ce + em, wp)); fragColor.a = glass;
    return;
  }
  float day = nearShade(vWp);
  float sh = day * ss(-.25, .2, dot(n, uSun));
  // a toy among the stars: besides the sun and the planet's shine, a soft light from all round (the duck has one too)
  vec3 c = alb * (spaceLight(n, sh) + vec3(.15, .17, .21) * (.75 + .25 * dot(n, vUp)));
  // the light the sunlit ground throws back up under it
  c += alb * uStone.rgb * (1.1 * day * max(dot(vUp, uSun), 0.) * (.5 - .5 * dot(n, vUp)));
  vec3 Hh = normalize(uSun - rd);
  c += SUNC * 2.4 * sh * gloss * pow(max(dot(n, Hh), 0.), shin);
  c += SHINE * .08 * pow(sat(1. - dot(n, -rd)), 3.);
  fragColor = fin(throughAir(c + em, rd)); fragColor.a = glass;
}`;

// On the Earth the game's ground knows nothing of these toys: each carries its own soft round shadow, a flat disc
// just over the ground under it (on the other worlds bodies.js draws it into the ground itself).
const SH_VERT = /* glsl */`
${GLSL_COMMON}
out vec2 vU;
void main() {
  vU = uv * 2. - 1.;
  vec4 wp = modelMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(wp.xyz), 1.);
}`;
const SH_FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vU;
void main() { fragColor = vec4(0., 0., 0., .5 * ss(1., .5, length(vU)) * ss(-.05, .25, uSun.y)); }`;

const BEAM_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec2 aQ;            // the column: up it 0..1, across it -1..1. The spark at its foot: -1, then nothing
in vec2 aH;            // the spark's corner, -1..1 (0 for the column)
uniform vec3 uBase;    // its foot, counted from the camera
uniform vec3 uAxis;    // up
uniform vec4 uBeam;    // height, width at the foot, amount
out vec2 vQ; out vec2 vH;
void main() {
  // (pixels of a screen 540 high, where the widths below were tuned: the same part of any screen)
  float pix = 2. / (projectionMatrix[1][1] * uRes.y) * clamp(min(uRes.x, uRes.y) / 540., 1., 4.);
  vec3 p;
  if (aQ.x < -.5) {
    // a spark that stays a few pixels wide: it shows the place when the column is seen end on, from above
    vec3 c = uBase + uAxis * 2.; float d = length(c), sz = max(3., d * pix * 9.);
    p = c + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * aH.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * aH.y) * sz;
  } else {
    vec3 c = uBase + uAxis * (aQ.x * uBeam.x);
    float w = max(uBeam.y * (1. + 2.5 * aQ.x), length(c) * pix * 5.);
    p = c + normalize(cross(uAxis, c) + vec3(1e-6)) * (aQ.y * w);
  }
  float dd = length(p); p *= squeeze(dd) / dd;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.);
  vQ = aQ; vH = aH;
}`;
const BEAM_FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vQ; in vec2 vH;
uniform vec4 uBeam;
void main() {
  float I;
  if (vQ.x < -.5) {
    vec2 hh = clamp(vH, -1., 1.); float r2 = dot(hh, hh), ray = max(exp(-abs(hh.x) * 14.) * exp(-abs(hh.y) * 2.2), exp(-abs(hh.y) * 14.) * exp(-abs(hh.x) * 2.2));
    I = (exp(-r2 * 9.) * 1.3 + .7 * ray) * (1. - sat(r2)) * (.75 + .25 * sin(uTime * 3.1)) * uBeam.z;
  } else {
    float h = sat(vQ.x), x = clamp(vQ.y, -1., 1.);   // (kept inside their range: under 4x MSAA a quad thinner than a pixel gets its varyings from far outside it)
    float pulse = .72 + .28 * sin(h * uBeam.x * .045 - uTime * 2.2);          // light that climbs
    I = (exp(-x * x * 14.) + .3 * exp(-x * x * 3.)) * (1. - x * x) * pulse * ss(0., .012, h) * (1. - h * h) * uBeam.z;
  }
  // warm light: added over the dark, and a tint of amber over a pale ground, where added light would not show
  fragColor = vec4(vec3(1., .66, .2) * (3.2 * I), .6 * sat(I));
}`;

const FL_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 aF;         // round the flame (cos, sin), along it 0..1, which part (0 the flame, 1 its core, 2 the nozzle's glow)
in vec4 aG;         // the nozzle's middle, a random number
uniform vec4 uFl;   // the flame's length (m), how bright, the nozzle's radius
out vec3 vN; out vec3 vV; out vec3 vT;
void main() {
  float t = aF.z, lay = aF.w, ph = aG.w * 6.283;
  if (lay > 1.5) {
    vec4 c = modelMatrix * vec4(aG.xyz + vec3(0., 0., .12), 1.);
    float sz = uFl.z * (2.1 + 1.7 * uFl.y);
    c.xyz += (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * aF.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * aF.y) * sz;
    vV = c.xyz - uCam; vN = vec3(0.); vT = vec3(aF.xy, lay);
    gl_Position = projectionMatrix * viewMatrix * c;
    return;
  }
  float fl = .88 + .12 * sin(uTime * 41. + ph) + .07 * sin(uTime * 67. + ph * 2.3);
  float L = uFl.x * (lay > .5 ? .46 : 1.) * fl;
  float r = uFl.z * (lay > .5 ? .5 : 1.) * (.85 + 1.5 * t) * pow(max(1. - t, 0.), .8) * (1. + .16 * t * sin(t * 13. - uTime * 46. + ph));
  vec4 wp = modelMatrix * vec4(aG.xyz + vec3(aF.x * r, aF.y * r, t * L), 1.);
  vV = wp.xyz - uCam; vN = mat3(modelMatrix) * vec3(aF.x, aF.y, .25); vT = vec3(t, 0., lay);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FL_FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vN; in vec3 vV; in vec3 vT;
uniform vec4 uFl;
void main() {
  float I; vec3 c;
  if (vT.z > 1.5) {
    float r2 = dot(vT.xy, vT.xy);
    I = exp(-r2 * 5.) * (1. - sat(r2)) * .8;
    c = vec3(1., .62, .22) * 1.7;
  } else {
    // (t and f are kept inside 0..1: between the corners of a triangle a number can come out a hair outside,
    // and a power of a negative number is no number at all: one such pixel, smeared by the speed effect, was a black dash)
    float t = sat(vT.x), f = sat(abs(dot(normalize(vN + vec3(0., 0., 1e-6)), normalize(vV))));
    I = pow(f, 1.4) * pow(1. - t, .7);
    if (vT.z > .5) c = mix(vec3(.75, .88, 1.) * 3.4, vec3(1., .92, .6) * 2.6, t) * (.8 + .4 * pow(.5 + .5 * sin(t * 32.), 2.));   // the core, with its beads
    else c = mix(vec3(1., .66, .16) * 2.6, vec3(1., .22, .03) * 1.9, ss(0., .8, t));
  }
  I *= uFl.y;
  // light added over the dark, and its own colour laid over a pale ground (the Cheese Moon is yellow)
  fragColor = vec4(c * I, .85 * sat(1.4 * I));
}`;
// a flame at each nozzle: [[x, y, z], ...], burning towards +z
function flameGeo(noz) {
  const NS = 12, NR = 9, Fa = [], Ga = [], idx = []; let n = 0;
  noz.forEach((c, i) => {
    const rnd = (i * 0.37 + 0.11) % 1;
    for (const lay of [0, 1]) {
      const base = n;
      for (let j = 0; j <= NR; j++) for (let k = 0; k <= NS; k++) { const a = k / NS * Math.PI * 2; Fa.push(Math.cos(a), Math.sin(a), j / NR, lay); Ga.push(c[0], c[1], c[2], rnd); n++; }
      for (let j = 0; j < NR; j++) for (let k = 0; k < NS; k++) { const p = base + j * (NS + 1) + k; idx.push(p, p + 1, p + NS + 1, p + 1, p + NS + 2, p + NS + 1); }
    }
    const b = n; for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { Fa.push(x, y, 0, 2); Ga.push(c[0], c[1], c[2], rnd); n++; }
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(Fa, 4)); g.setAttribute('aG', new THREE.Float32BufferAttribute(Ga, 4));
  g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  return g;
}

// ---------------------------------------------------------------- a model, built from plain shapes
function builder() {
  const P = [], N = [], C = [], W = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), t = new THREE.Vector3(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let wheel = 0, pv = [0, 0, 0];
  const B = {
    // what follows belongs to wheel k (1..NW), turning about (x, y, z); 0 = the body again
    part(k, x = 0, y = 0, z = 0) { wheel = k; pv = [x, y, z]; return B; },
    add(geo, col, stuff = 0, at = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      m.compose(t.fromArray(at), q.setFromEuler(e.set(rot[0], rot[1], rot[2])), s.fromArray(scl)); nm.getNormalMatrix(m);
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
        C.push(col[0], col[1], col[2], stuff); W.push(pv[0], pv[1], pv[2], wheel);
      }
      if (g !== geo) g.dispose();
      geo.dispose();
      return B;
    },
    box(w, h, d, r, col, stuff, at, rot) { return B.add(r > 0 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), col, stuff, at, rot); },
    cyl(r1, r2, h, seg, col, stuff, at, rot) { return B.add(new THREE.CylinderGeometry(r1, r2, h, seg), col, stuff, at, rot); },
    ball(r, col, stuff, at, scl) { return B.add(new THREE.SphereGeometry(r, 14, 9), col, stuff, at, [0, 0, 0], scl); },
    // a fat wheel on the x axis: tyre, lugs (so that its turning shows), hub and bolts
    wheel(k, x, y, z, r, w, hub) {
      B.part(k, x, y, z);
      const side = x < 0 ? -1 : 1, Z = [0, 0, Math.PI / 2];
      B.cyl(r * 0.94, r * 0.94, w, 18, TYRE, 1, [x, y, z], Z);
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; B.box(w * 1.04, r * 0.16, r * 0.3, 0, TYRE2, 1, [x, y + Math.cos(a) * r * 0.93, z + Math.sin(a) * r * 0.93], [a, 0, 0]); }
      B.cyl(r * 0.56, r * 0.5, w * 1.1, 12, hub, 0, [x, y, z], Z);
      B.cyl(r * 0.2, r * 0.2, w * 1.22, 8, STEEL, 2, [x, y, z], Z);
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; B.cyl(r * 0.07, r * 0.07, w * 1.16, 6, STEEL, 2, [x, y + Math.cos(a) * r * 0.37, z + Math.sin(a) * r * 0.37], Z); }
      return B.part(0);
    },
    // a painted board (stuff 8): w x h, facing +z before rot; it shows uSign from (u0, v0) bottom left to (u1, v1) top right
    sign(w, h, at, rot, u0, v0, u1, v1) {
      const g = new THREE.PlaneGeometry(w, h).toNonIndexed();
      m.compose(t.fromArray(at), q.setFromEuler(e.set(rot[0], rot[1], rot[2])), s.set(1, 1, 1)); nm.getNormalMatrix(m);
      const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
        C.push(u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0), 0, 8); W.push(0, 0, 0, 0);
      }
      g.dispose();
      return B;
    },
    // a ramp: w wide (along x), h high at z = 0, down to nothing at z = len; its foot at y = 0
    wedge(w, h, len, col, stuff, at, rot) {
      const a = w / 2, g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-a, h, 0, -a, 0, len, a, 0, len, -a, h, 0, a, 0, len, a, h, 0,
        -a, 0, 0, -a, 0, len, -a, h, 0, a, 0, 0, a, h, 0, a, 0, len], 3));
      g.computeVertexNormals();
      return B.add(g, col, stuff, at, rot);
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4));
      g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 4));
      g.computeBoundingSphere();
      return g;
    },
  };
  return B;
}
const WHITE = [0.82, 0.82, 0.80], ORANGE = [0.90, 0.33, 0.05], STEEL = [0.42, 0.44, 0.47], TYRE = [0.045, 0.045, 0.05], TYRE2 = [0.075, 0.075, 0.08],
  GOLD = [0.80, 0.52, 0.12], MAT = [0.10, 0.10, 0.11], YELLOW = [0.95, 0.72, 0.08], LAMP = [1, 1, 1],
  MINT = [0.16, 0.66, 0.55], CREAM = [0.88, 0.82, 0.68], RED = [0.78, 0.07, 0.05], BLUE = [0.07, 0.26, 0.66], CHROME = [0.72, 0.74, 0.78],
  CHEESE = [0.95, 0.70, 0.12];

// ---------------------------------------------------------------- the kinds
// build(B) lays the model; wheels: [x, z, radius, how much it steers (1 front, 0 none, below 0 the other way)];
// seat: where the duck's feet stand; size: for the game's driving; top: the top speed imagined, m/s
const KINDS = {
  // a six-wheeled moon rover: an open deck between two rails, a dish and a blinking mast at the back
  rover: {
    name: 'Moon Rover', top: 16, sits: false, seat: [0, 0.99, 0.2], blob: 1.75,
    size: { length: 3.4, width: 2.46, wheelbase: 2.3, track: 2.06, wheel: 0.46 },
    wheels: [[-1.03, -1.15, 0.46, 1], [1.03, -1.15, 0.46, 1], [-1.03, 0, 0.46, 0], [1.03, 0, 0.46, 0], [-1.03, 1.15, 0.46, -0.6], [1.03, 1.15, 0.46, -0.6]],
    build(B) {
      B.box(1.5, 0.36, 3.0, 0.12, WHITE, 0, [0, 0.78, 0]);                       // the tub
      B.box(1.08, 0.26, 1.9, 0.05, GOLD, 3, [0, 0.55, 0.1]);                     // foil-wrapped belly
      B.box(1.34, 0.05, 1.5, 0, MAT, 7, [0, 0.965, 0.2]);                        // the deck the duck stands on
      for (const sx of [-1, 1]) {
        B.box(0.1, 0.1, 1.72, 0.04, ORANGE, 0, [sx * 0.72, 1.42, 0.22]);         // rails
        for (const z of [-0.55, 0.22, 0.98]) B.cyl(0.035, 0.035, 0.46, 6, STEEL, 2, [sx * 0.72, 1.17, z]);
        B.box(0.09, 0.1, 2.62, 0.03, STEEL, 2, [sx * 0.84, 0.56, 0]);            // the rocker the wheels hang from
        for (const z of [-1.15, 0, 1.15]) B.box(0.2, 0.1, 0.12, 0, STEEL, 2, [sx * 0.9, 0.48, z]);
        B.ball(0.13, LAMP, 4, [sx * 0.5, 1.0, -1.5], [1, 1, 0.5]);               // headlights
        B.add(new THREE.TorusGeometry(0.14, 0.03, 6, 14), STEEL, 2, [sx * 0.5, 1.0, -1.5]);
        B.box(0.16, 0.07, 0.03, 0, [0.9, 0.05, 0.03], 4, [sx * 0.55, 0.86, 1.5]); // tail lights
      }
      B.box(1.5, 0.4, 0.78, 0.12, WHITE, 0, [0, 1.06, -1.1]);                    // the nose
      B.box(1.2, 0.08, 0.5, 0.03, ORANGE, 0, [0, 1.27, -1.1]);
      B.cyl(0.03, 0.03, 0.5, 6, STEEL, 2, [0, 1.42, -0.66], [0.6, 0, 0]);        // the wheel on its column
      B.add(new THREE.TorusGeometry(0.2, 0.03, 6, 16), MAT, 7, [0, 1.62, -0.52], [-0.97, 0, 0]);
      B.cyl(0.05, 0.05, 1.86, 8, STEEL, 2, [0, 0.72, -1.6], [0, 0, Math.PI / 2]);  // bumper
      B.box(1.34, 0.52, 0.1, 0.04, ORANGE, 0, [0, 1.22, 1.02]);                  // the back board
      B.box(1.46, 0.05, 0.86, 0, [0.05, 0.08, 0.2], 5, [0, 1.0, 1.52], [0.1, 0, 0]);   // solar cells over the tail
      B.cyl(0.035, 0.035, 1.9, 6, STEEL, 2, [-0.58, 1.95, 1.12]);                // the mast, its beacon and its pennant
      B.ball(0.1, [1, 0.3, 0.1], 6, [-0.58, 2.95, 1.12]);
      B.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.3, 0, 0, -0.15, 0.55], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3)), YELLOW, 0, [-0.58, 2.78, 1.16]);
      B.cyl(0.03, 0.03, 0.34, 6, STEEL, 2, [0.5, 1.44, -1.22]);                  // the dish, on the nose (out of the way of the camera behind)
      B.add(new THREE.SphereGeometry(0.4, 16, 6, 0, Math.PI * 2, 0, 1.0), WHITE, 0, [0.5, 1.86, -1.36], [2.5, 0, 0], [1, 0.55, 1]);
      B.cyl(0.018, 0.018, 0.3, 5, STEEL, 2, [0.5, 1.84, -1.34], [-0.64, 0, 0]);
      B.ball(0.045, ORANGE, 0, [0.5, 1.96, -1.43]);
      this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.42, ORANGE));
    },
  },
  // a little open car: a tub with a bonnet and a boot, frog-eye lamps, a roll bar, a spare wheel on the back
  car: {
    name: 'Bubble Car', top: 30, sits: false, seat: [0, 0.5, 0.12], blob: 1.45,
    size: { length: 3.0, width: 1.76, wheelbase: 1.84, track: 1.46, wheel: 0.34 },
    wheels: [[-0.73, -0.92, 0.34, 1], [0.73, -0.92, 0.34, 1], [-0.73, 0.92, 0.34, 0], [0.73, 0.92, 0.34, 0]],
    build(B) {
      B.box(1.36, 0.12, 2.7, 0.04, MINT, 0, [0, 0.42, 0]);                        // the floor pan
      B.box(1.2, 0.04, 1.2, 0, MAT, 7, [0, 0.49, 0.12]);
      B.box(1.44, 0.52, 0.92, 0.16, MINT, 0, [0, 0.72, -0.98]);                   // bonnet
      B.box(1.44, 0.5, 0.66, 0.16, MINT, 0, [0, 0.71, 1.06]);                     // boot
      B.box(1.2, 0.05, 0.7, 0.02, CREAM, 0, [0, 0.99, -0.98]);                    // a stripe down the bonnet
      for (const sx of [-1, 1]) {
        B.box(0.13, 0.46, 1.26, 0.05, MINT, 0, [sx * 0.66, 0.7, 0.1]);            // doors
        B.box(0.36, 0.1, 0.86, 0.05, CREAM, 0, [sx * 0.73, 0.75, -0.92]);         // wings over the wheels
        B.box(0.36, 0.1, 0.86, 0.05, CREAM, 0, [sx * 0.73, 0.75, 0.92]);
        B.cyl(0.03, 0.03, 0.2, 6, STEEL, 2, [sx * 0.46, 1.05, -1.2]);             // frog-eye lamps on stalks
        B.ball(0.15, LAMP, 4, [sx * 0.46, 1.2, -1.24], [1, 1, 0.7]);
        B.add(new THREE.TorusGeometry(0.155, 0.03, 6, 14), STEEL, 2, [sx * 0.46, 1.2, -1.26]);
        B.box(0.16, 0.08, 0.03, 0, [0.9, 0.05, 0.03], 4, [sx * 0.5, 0.74, 1.4]);  // tail lights
        B.cyl(0.025, 0.025, 0.52, 6, STEEL, 2, [sx * 0.62, 1.2, -0.5], [0.3, 0, 0]);   // windscreen posts
      }
      B.cyl(0.025, 0.025, 1.26, 6, STEEL, 2, [0, 1.45, -0.42], [0, 0, Math.PI / 2]);
      B.add(new THREE.TorusGeometry(0.62, 0.04, 6, 18, Math.PI), CREAM, 0, [0, 0.95, 0.74]);   // the roll bar
      B.cyl(0.028, 0.028, 0.5, 6, STEEL, 2, [0, 1.12, -0.42], [0.6, 0, 0]);        // the wheel on its column
      B.add(new THREE.TorusGeometry(0.19, 0.03, 6, 16), MAT, 7, [0, 1.32, -0.28], [-0.97, 0, 0]);
      for (const z of [-1.5, 1.44]) B.cyl(0.045, 0.045, 1.5, 8, STEEL, 2, [0, 0.5, z], [0, 0, Math.PI / 2]);   // bumpers
      B.add(new THREE.TorusGeometry(0.24, 0.1, 8, 16), TYRE, 1, [0, 0.86, 1.44]);  // the spare
      B.cyl(0.13, 0.13, 0.1, 10, CREAM, 0, [0, 0.86, 1.46], [Math.PI / 2, 0, 0]);
      B.cyl(0.012, 0.012, 1.1, 5, STEEL, 2, [0.6, 1.5, 1.2]);                      // an aerial and its pennant
      B.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.2, 0, 0, -0.1, 0.38], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3)), ORANGE, 0, [0.6, 2.04, 1.21]);
      this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.26, CREAM));
    },
  },
  // a scooter: a board to stand on behind a shield, a saddle over the engine, a lamp on the bars
  scooter: {
    name: 'Scooter', top: 22, sits: false, seat: [0, 0.34, 0.02], blob: 0.9,
    size: { length: 1.9, width: 0.72, wheelbase: 1.3, track: 0.3, wheel: 0.24 },
    wheels: [[0, -0.65, 0.24, 1], [0, 0.65, 0.24, 0]],
    build(B) {
      B.box(0.5, 0.08, 0.86, 0.03, RED, 0, [0, 0.3, 0.0]);                         // the board
      B.box(0.4, 0.02, 0.6, 0, MAT, 7, [0, 0.345, 0.0]);
      B.box(0.56, 0.78, 0.1, 0.04, RED, 0, [0, 0.66, -0.46], [0.18, 0, 0]);        // the shield
      B.box(0.2, 0.1, 0.5, 0.04, RED, 0, [0, 0.52, -0.66]);                        // the front mudguard
      B.cyl(0.03, 0.03, 0.95, 6, STEEL, 2, [0, 0.82, -0.52], [0.18, 0, 0]);        // the column and the bars
      B.cyl(0.022, 0.022, 0.72, 6, STEEL, 2, [0, 1.28, -0.44], [0, 0, Math.PI / 2]);
      for (const sx of [-1, 1]) {
        B.cyl(0.035, 0.035, 0.14, 6, MAT, 7, [sx * 0.33, 1.28, -0.44], [0, 0, Math.PI / 2]);
        B.cyl(0.01, 0.01, 0.26, 5, STEEL, 2, [sx * 0.25, 1.4, -0.44]);             // mirrors
        B.cyl(0.07, 0.07, 0.015, 10, STEEL, 2, [sx * 0.25, 1.55, -0.44], [Math.PI / 2, 0, 0]);
      }
      B.ball(0.12, LAMP, 4, [0, 1.17, -0.56], [1, 1, 0.7]);                        // the lamp
      B.add(new THREE.TorusGeometry(0.125, 0.025, 6, 14), STEEL, 2, [0, 1.17, -0.58]);
      B.box(0.5, 0.46, 0.8, 0.14, RED, 0, [0, 0.5, 0.64]);                         // the engine's cover
      B.box(0.36, 0.1, 0.62, 0.04, CREAM, 0, [0, 0.77, 0.6]);                      // the saddle
      B.box(0.14, 0.06, 0.03, 0, [0.9, 0.05, 0.03], 4, [0, 0.62, 1.05]);           // tail light
      B.cyl(0.03, 0.04, 0.4, 6, STEEL, 2, [0.2, 0.3, 0.86], [1.4, 0, 0]);          // the exhaust
      this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.13, CREAM));
    },
  },
  // a semi-trailer: a long-nosed cab with two chrome stacks; behind it a flatbed carrying one giant wrapped sweet
  truck: {
    name: 'Sweet Truck', top: 26, sits: false, seat: [0, 1.1, -0.72], blob: 2.1, hitch: [0, 1.0, 1.55],
    size: { length: 4.9, width: 2.4, wheelbase: 3.3, track: 1.96, wheel: 0.5 },
    wheels: [[-0.98, -1.7, 0.5, 1], [0.98, -1.7, 0.5, 1], [-0.98, 1.15, 0.5, 0], [0.98, 1.15, 0.5, 0], [-0.98, 2.2, 0.5, 0], [0.98, 2.2, 0.5, 0]],
    build(B) {
      B.box(1.0, 0.22, 4.6, 0.04, MAT, 7, [0, 0.72, 0.3]);                        // the frame
      B.box(2.1, 0.95, 1.1, 0.22, BLUE, 0, [0, 1.32, -1.78]);                     // the long nose
      B.box(1.3, 0.66, 0.06, 0, CHROME, 2, [0, 1.3, -2.34]);                      // grille
      B.box(2.4, 0.24, 0.22, 0.06, CHROME, 2, [0, 0.6, -2.4]);                    // bumper
      B.box(1.94, 0.06, 1.14, 0, MAT, 7, [0, 1.07, -0.72]);                       // the cab's floor
      B.box(2.2, 1.3, 0.14, 0.05, BLUE, 0, [0, 1.72, -0.08]);                     // its back wall
      B.cyl(0.03, 0.03, 0.5, 6, CHROME, 2, [0, 1.62, -1.12], [0.6, 0, 0]);        // the wheel on its column
      B.add(new THREE.TorusGeometry(0.24, 0.035, 6, 16), MAT, 7, [0, 1.84, -0.98], [-0.97, 0, 0]);
      B.cyl(0.03, 0.03, 2.0, 6, CHROME, 2, [0, 2.36, -1.2], [0, 0, Math.PI / 2]);  // the top of the windscreen
      for (const sx of [-1, 1]) {
        B.box(0.14, 0.8, 1.2, 0.05, BLUE, 0, [sx * 1.03, 1.46, -0.72]);           // doors
        B.box(0.5, 0.14, 1.2, 0.06, BLUE, 0, [sx * 0.98, 1.08, -1.7]);            // wings over the front wheels
        B.ball(0.17, LAMP, 4, [sx * 0.82, 1.12, -2.32], [1, 1, 0.6]);             // lamps
        B.add(new THREE.TorusGeometry(0.18, 0.035, 6, 14), CHROME, 2, [sx * 0.82, 1.12, -2.34]);
        B.cyl(0.03, 0.03, 0.62, 6, CHROME, 2, [sx * 0.98, 2.06, -1.2], [0.1, 0, 0]);  // windscreen posts
        B.cyl(0.075, 0.075, 2.0, 10, CHROME, 2, [sx * 0.92, 2.2, 0.12]);          // the stacks
        B.cyl(0.11, 0.09, 0.5, 10, CHROME, 2, [sx * 0.92, 1.5, 0.12]);
        B.cyl(0.3, 0.3, 1.0, 14, CHROME, 2, [sx * 0.86, 0.72, 0.42], [Math.PI / 2, 0, 0]);  // tanks
        B.box(0.16, 0.08, 0.03, 0, [0.9, 0.05, 0.03], 4, [sx * 0.4, 0.8, 2.62]);  // tail lights
        for (const k of [-0.6, -0.2, 0.2, 0.6]) B.ball(0.05, [1, 0.6, 0.1], 4, [k * 1.5, 2.42, -0.1]);  // a row of marker lamps
      }
      B.cyl(0.52, 0.52, 0.08, 16, MAT, 7, [0, 0.96, 1.55]);                       // the plate the trailer sits on
      this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.36, CHROME));
    },
    // what it pulls: the kingpin is at (0, hk, 0), the body runs back along +z; len = kingpin to the middle of the axles
    tail: [{
      len: 5.5, hk: 1.0, blob: 2.6, mid: 3.3,
      wheels: [[-0.98, 5.0, 0.5, 0], [0.98, 5.0, 0.5, 0], [-0.98, 6.0, 0.5, 0], [0.98, 6.0, 0.5, 0]],
      build(B) {
        B.box(2.4, 0.18, 7.2, 0.04, CREAM, 0, [0, 1.14, 3.2]);                     // the bed
        for (const sx of [-1, 1]) { B.box(0.14, 0.24, 6.6, 0, MAT, 7, [sx * 0.5, 0.94, 3.4]); B.cyl(0.05, 0.05, 0.86, 6, STEEL, 2, [sx * 0.7, 0.55, 1.3]); B.box(0.2, 0.1, 0.03, 0, [0.9, 0.05, 0.03], 4, [sx * 0.9, 0.98, 6.82]); }
        B.box(2.4, 0.12, 0.1, 0, STEEL, 2, [0, 0.72, 6.8]);
        // one giant sweet in its wrapper: a striped barrel, a twist of paper at each end
        for (let i = 0; i < 10; i++) B.add(new THREE.SphereGeometry(1.05, 4, 10, i * Math.PI / 5, Math.PI / 5), i & 1 ? CREAM : RED, 0, [0, 2.28, 3.2], [Math.PI / 2, 0, 0], [1, 1.75, 1]);
        for (const e of [-1, 1]) { B.add(new THREE.CylinderGeometry(0.16, 0.9, 1.0, 12, 1, true), CREAM, 0, [0, 2.28, 3.2 + e * 2.3], [e * Math.PI / 2, 0, 0]); B.add(new THREE.TorusGeometry(0.2, 0.07, 6, 12), RED, 0, [0, 2.28, 3.2 + e * 1.84]); }
        for (const z of [2.3, 4.1]) B.add(new THREE.TorusGeometry(1.08, 0.035, 5, 20), MAT, 7, [0, 2.28, z]);   // straps
        this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.36, CHROME));
      },
    }],
  },
  // a little steam train on a rail that goes round its world: an engine and two wagons of cheese
  train: {
    name: 'Cheese Express', top: 30, sits: false, seat: [0, 1.02, 1.7], blob: 2.3, rail: true,
    size: { length: 5.4, width: 2.2, wheelbase: 2.8, track: 1.5, wheel: 0.5 },
    wheels: [[-0.75, -1.4, 0.5, 0], [0.75, -1.4, 0.5, 0], [-0.75, 0, 0.5, 0], [0.75, 0, 0.5, 0], [-0.75, 1.4, 0.5, 0], [0.75, 1.4, 0.5, 0]],
    build(B) {
      B.box(1.9, 0.26, 5.0, 0.05, RED, 0, [0, 0.82, 0.1]);                         // the frame and the buffer beams
      B.cyl(0.74, 0.74, 3.0, 18, BLUE, 0, [0, 1.72, -0.85], [Math.PI / 2, 0, 0]);  // the boiler
      for (const z of [-2.2, -1.3, -0.4, 0.5]) B.add(new THREE.TorusGeometry(0.75, 0.035, 5, 20), GOLD, 3, [0, 1.72, z]);
      B.cyl(0.78, 0.78, 0.3, 18, MAT, 7, [0, 1.72, -2.42], [Math.PI / 2, 0, 0]);   // the smokebox door
      B.ball(0.16, LAMP, 4, [0, 1.72, -2.6], [1, 1, 0.5]);
      B.cyl(0.2, 0.2, 0.7, 12, MAT, 7, [0, 2.7, -1.9]);                            // the chimney
      B.cyl(0.34, 0.2, 0.3, 12, MAT, 7, [0, 3.1, -1.9]);
      B.ball(0.34, GOLD, 3, [0, 2.44, -0.75]);                                     // the dome
      B.cyl(0.07, 0.07, 0.3, 6, GOLD, 3, [0, 2.5, 0.1]);                           // the whistle
      B.box(2.0, 0.06, 1.5, 0, MAT, 7, [0, 0.98, 1.7]);                            // the footplate the duck stands on
      B.box(2.0, 1.5, 0.12, 0.04, BLUE, 0, [0, 1.74, 0.82]);                       // the cab's front
      for (const sx of [-1, 1]) {
        B.box(0.1, 0.72, 1.5, 0.04, BLUE, 0, [sx * 0.96, 1.36, 1.7]);              // its sides
        B.box(0.34, 0.06, 4.4, 0, MAT, 7, [sx * 0.95, 0.98, -0.9]);                // running boards
        B.cyl(0.11, 0.11, 0.2, 10, STEEL, 2, [sx * 0.7, 0.86, -2.62], [Math.PI / 2, 0, 0]);   // buffers
      }
      B.add(new THREE.CylinderGeometry(0.05, 1.0, 0.9, 4, 1), RED, 0, [0, 0.42, -2.9], [-Math.PI / 2, Math.PI / 4, 0], [1, 1, 0.55]);   // the cow-catcher
      this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.2, RED));
    },
    // wagons: how far behind the engine's middle their own middle rides
    tail: [0, 1].map((k) => ({
      gap: 5.5 + k * 4.4, blob: 1.9, mid: 0,
      wheels: [[-0.75, -1.2, 0.4, 0], [0.75, -1.2, 0.4, 0], [-0.75, 1.2, 0.4, 0], [0.75, 1.2, 0.4, 0]],
      build(B) {
        B.box(1.9, 0.2, 3.9, 0.04, RED, 0, [0, 0.72, 0]);
        B.box(2.0, 0.1, 3.7, 0, CREAM, 0, [0, 0.87, 0]);
        for (const sx of [-1, 1]) B.box(0.1, 0.5, 3.7, 0.03, BLUE, 0, [sx * 0.96, 1.16, 0]);
        for (const z of [-1.82, 1.82]) B.box(2.0, 0.5, 0.1, 0.03, BLUE, 0, [0, 1.16, z]);
        // wedges of cheese
        const W = [[0, 0.0, -0.9, 0.3], [0.1, 0, 0.75, 2.4]];
        for (const [x, y, z, t] of (k ? W.slice(0, 1) : W)) B.add(new THREE.CylinderGeometry(1.25, 1.25, 0.8, 10, 1, false, 0, 0.95), CHEESE, 0, [x - 0.3, 1.32 + y, z], [0, t, 0]);
        if (k) B.add(new THREE.CylinderGeometry(0.8, 0.8, 0.7, 16), CHEESE, 0, [0, 1.27, 0.85]);
        this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.18, RED));
      },
    })),
  },
};
// a length of track: two rails on sleepers on two girders; the rails' tops at y = 0, it runs along z
const TRACK = { len: 8, up: 0.55, build(B) {
  for (const sx of [-1, 1]) { B.box(0.07, 0.14, 8.02, 0, STEEL, 2, [sx * 0.75, -0.07, 0]); B.box(0.16, 0.3, 8.02, 0, [0.35, 0.12, 0.08], 0, [sx * 0.86, -0.39, 0]); }
  for (let i = 0; i < 10; i++) B.box(2.0, 0.1, 0.24, 0, [0.30, 0.20, 0.12], 7, [0, -0.19, -3.6 + 0.8 * i]);
} };

// The engine's two rockets, one on each flank of the boiler on a short pylon, noses forward. Built round the
// boiler's axis (RK.at in the engine's frame): they grow out of it when the boost comes. RK.noz: where the flames start.
const RK = { at: [0, 1.72, -0.9], x: 1.42, y: 0.03, noz: 1.5, build(B) {
  for (const sx of [-1, 1]) {
    const x = sx * RK.x, y = RK.y, Z = [Math.PI / 2, 0, 0];
    B.cyl(0.3, 0.3, 2.1, 16, WHITE, 0, [x, y, 0], Z);                               // the body, z -1.05..1.05
    B.cyl(0.305, 0.305, 0.26, 16, RED, 0, [x, y, -0.55], Z);                        // a red band
    B.cyl(0.305, 0.305, 0.1, 16, MAT, 7, [x, y, 0.75], Z);
    B.add(new THREE.ConeGeometry(0.3, 0.7, 16), RED, 0, [x, y, -1.4], [-Math.PI / 2, 0, 0]);   // the nose
    B.cyl(0.29, 0.17, 0.45, 14, MAT, 7, [x, y, 1.27], Z);                           // the bell
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2;   // three fins
      B.box(0.035, 0.36, 0.62, 0, RED, 0, [x + Math.sin(a) * 0.44, y + Math.cos(a) * 0.44, 0.72], [0, 0, -a]); }
    B.box(0.56, 0.12, 0.5, 0.03, STEEL, 2, [sx * 0.9, y, -0.2]);                    // the pylons to the boiler
    B.box(0.56, 0.1, 0.3, 0.03, STEEL, 2, [sx * 0.9, y, 0.55]);
  }
} };
const STN = { names: ['Cheddar Central', 'Brie Halt', 'Gruyère Gap', 'Comté Corner'], x0: 1.6, x1: 6.6, half: 20, ramp: 6, top: 0.5, mid: 4.5,
  build(B, row, rows, BR = B) {   // BR: where the roof goes (its own mesh, drawn see-through)
    const S = STN, w = S.x1 - S.x0, xm = (S.x0 + S.x1) / 2, yb = -TRACK.up - 0.25, v1 = 1 - row / rows, v0 = 1 - (row + 1) / rows;
    const STONE = [0.60, 0.58, 0.55], BRICK = [0.46, 0.22, 0.15], IRON = [0.07, 0.19, 0.15];
    B.box(w, S.top - 0.1 - yb, 2 * S.half, 0, BRICK, 7, [xm, (S.top - 0.1 + yb) / 2, 0]);          // the platform's body
    B.box(w + 0.14, 0.14, 2 * S.half + 0.06, 0, STONE, 0, [xm - 0.03, S.top - 0.07, 0]);           // its paving
    B.box(0.24, 0.02, 2 * S.half - 0.4, 0, YELLOW, 0, [S.x0 + 0.62, S.top + 0.004, 0]);            // the line to stand behind
    for (const sz of [-1, 1]) B.wedge(w, S.top - yb, S.ramp, STONE, 0, [xm, yb, sz * S.half], [0, sz > 0 ? 0 : Math.PI, 0]);
    // the shelter: four posts, a roof that rises towards the track, the name under its edge
    const zc = S.mid;
    for (const x of [3.7, 6.1]) for (const z of [-4.3, 4.3]) B.cyl(0.075, 0.075, 2.6, 8, IRON, 2, [x, S.top + 1.3, zc + z]);
    BR.box(3.9, 0.1, 10.2, 0.03, BLUE, 9, [4.7, S.top + 2.72, zc], [0, 0, -0.1]);   // (9: it opens over the duck)
    B.box(0.08, 0.3, 10.2, 0, CREAM, 0, [2.78, S.top + 2.93, zc]);
    for (const z of [-2.0, 2.0]) B.cyl(0.02, 0.02, 0.3, 6, IRON, 2, [2.9, S.top + 2.72, zc + z]);
    B.box(0.06, 0.66, 4.6, 0, CREAM, 0, [2.9, S.top + 2.3, zc]);
    B.sign(4.4, 0.55, [2.865, S.top + 2.3, zc], [0, -Math.PI / 2, 0], 0, v0, 1, v1);
    B.sign(4.4, 0.55, [2.935, S.top + 2.3, zc], [0, Math.PI / 2, 0], 0, v0, 1, v1);   // (and on the platform's side, where the duck stands)
    // a bench under it
    B.box(0.5, 0.07, 2.4, 0.02, RED, 0, [5.6, S.top + 0.46, zc]); B.box(0.07, 0.42, 2.4, 0.02, RED, 0, [5.86, S.top + 0.76, zc]);
    for (const z of [-1, 1]) B.box(0.4, 0.44, 0.07, 0, IRON, 2, [5.62, S.top + 0.22, zc + z]);
    // the clock, on its post (ten past ten)
    { const x = 4.4, y = S.top + 3.25, z = zc - 7.2;
      B.cyl(0.06, 0.08, 2.8, 8, IRON, 2, [x, S.top + 1.4, z]);
      B.cyl(0.52, 0.52, 0.2, 24, CREAM, 0, [x, y, z], [Math.PI / 2, 0, 0]);
      B.add(new THREE.TorusGeometry(0.52, 0.05, 6, 24), GOLD, 3, [x, y, z]);
      for (const sz of [-1, 1]) { B.box(0.045, 0.38, 0.02, 0, MAT, 7, [x + sz * 0.15, y + 0.12, z + sz * 0.105], [0, 0, -sz * 0.9]); B.box(0.055, 0.26, 0.02, 0, MAT, 7, [x - sz * 0.09, y + 0.08, z + sz * 0.105], [0, 0, sz * 0.9]); } }
    // lamps
    for (const z of [-17, -8.5 + zc, 17]) { B.cyl(0.05, 0.07, 3.3, 8, IRON, 2, [6.2, S.top + 1.65, z]); B.ball(0.21, LAMP, 4, [6.2, S.top + 3.4, z]); B.cyl(0.26, 0.1, 0.12, 10, IRON, 2, [6.2, S.top + 3.62, z]); }
    // the name across each end, for a train that comes in: two posts and a board read from both sides
    for (const sz of [-1, 1]) { const z = sz * 18.6;
      for (const x of [2.6, 6.4]) B.cyl(0.06, 0.06, 3.5, 8, IRON, 2, [x, S.top + 1.75, z]);   // (clear of the engine's rockets)
      B.box(4.1, 0.62, 0.06, 0, CREAM, 0, [4.5, S.top + 3.2, z]);
      B.sign(3.92, 0.49, [4.5, S.top + 3.2, z + 0.035], [0, 0, 0], 0, v0, 1, v1);
      B.sign(3.92, 0.49, [4.5, S.top + 3.2, z - 0.035], [0, Math.PI, 0], 0, v0, 1, v1); }
  } };
// the names, painted: enamel blue plates lettered in cream, one under the other
function signTexture(names) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'), H = 128; cv.width = 1024; cv.height = H * names.length;
  const x = cv.getContext('2d');
  names.forEach((nm, i) => {
    const y = i * H;
    x.fillStyle = '#efe4c8'; x.fillRect(0, y, 1024, H);
    x.fillStyle = '#143a86'; x.fillRect(10, y + 10, 1004, H - 20);
    x.strokeStyle = '#efe4c8'; x.lineWidth = 4; x.strokeRect(24, y + 24, 976, H - 48);
    x.fillStyle = '#f7f0dc'; x.font = '700 60px system-ui, "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(nm.toUpperCase(), 512, y + H / 2 + 3, 900);
  });
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- the vehicles
// worlds: index.js's list (id, c, r, lat); spot(wd, dir): a free place near a direction (index.js knows the stones)
export function createVehicles(U, F, worlds, bodies) {
  const V3 = THREE.Vector3;
  const list = [], groups = [];
  const a = new V3(), b = new V3(), c = new V3(), d = new V3(), up = new V3(), fw = new V3(), sd = new V3(), o = new V3();
  const pf = new V3(), pr = new V3(), pl = new V3(), pq = new V3(), mB = new THREE.Matrix4(), qt = new THREE.Quaternion(), ONE = new V3(1, 1, 1);
  const damp = (x, y, k, dt) => x + (y - x) * (1 - Math.exp(-k * dt));
  const sstepJ = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  // the point of wd's ground along the direction of e (counted from its centre), into out
  // The Earth, as a world a vehicle can stand on: flat (up is +y), its ground the game's own terrain, which repeats
  // every EARTH_W metres; the universe's x and z are the game's, give or take whole periods.
  const EARTH = { id: 'earth', name: 'the Earth', flat: true, c: new V3(), r: 0, g: 1, lat: null, ground: null };
  const wrapE = (x) => x - EARTH_W * Math.round(x / EARTH_W);
  const groundE = (x, z) => (EARTH.ground ? EARTH.ground(wrapE(x + F.ex), wrapE(z + F.ez)) : 0);   // (F.ex: the Earth's turn, common.js)
  const upAt = (wd, e, out) => (wd.flat ? out.set(0, 1, 0) : out.copy(e).normalize());
  let camG = null;   // the camera, in the game's coordinates (a thing on the Earth is drawn at its nearest copy)
  const onGround = (wd, e, out) => { if (wd.flat) return out.set(e.x, groundE(e.x, e.z), e.z); const l = 1 / e.length(); const x = e.x * l, y = e.y * l, z = e.z * l; return out.set(x, y, z).multiplyScalar(radiusAt(x, y, z, wd.r, wd.lat)); };
  // the light column of one vehicle (see BEAM_VERT)
  const beams = [];
  const beamGeo = (() => { const NB = 6, NV = (NB + 1) * 2 + 4, q = new Float32Array(NV * 2), hh = new Float32Array(NV * 2), idx = [];
    for (let i = 0; i <= NB; i++) { q[i * 4] = q[i * 4 + 2] = i / NB; q[i * 4 + 1] = -1; q[i * 4 + 3] = 1; }
    for (let i = 0; i < NB; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const h0 = (NB + 1) * 2; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach((c, i) => { q[(h0 + i) * 2] = -1; hh[(h0 + i) * 2] = c[0]; hh[(h0 + i) * 2 + 1] = c[1]; });
    idx.push(h0, h0 + 1, h0 + 2, h0 + 1, h0 + 3, h0 + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
    g.setAttribute('aQ', new THREE.BufferAttribute(q, 2)); g.setAttribute('aH', new THREE.BufferAttribute(hh, 2)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new V3(), 1e12); return g; })();
  function makeBeam(v) {
    const uBase = { value: new V3() }, uAxis = { value: new V3(0, 1, 0) }, uBeam = { value: new THREE.Vector4(Math.max(220, Math.min(5000, 0.3 * v.wd.r)), 2.4, 0, 0) };
    const m = new THREE.Mesh(beamGeo, worldMaterial({ vert: BEAM_VERT, frag: BEAM_FRAG, uniforms: { ...U, uBase, uAxis, uBeam }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }));
    m.frustumCulled = false; m.renderOrder = 28; m.visible = false; beams.push(m);
    v.beam = { mesh: m, uBase, uAxis, uBeam, on: 0 };
  }
  const shadeGeo = new THREE.PlaneGeometry(1, 1);
  const shadeMat = worldMaterial({ vert: SH_VERT, frag: SH_FRAG, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
  const uSign = { value: null };   // the stations' names (set when a rail gets its stations)
  const material = (uWh, uEar = { value: 0 }, near = 0, glass = false) => worldMaterial({ vert: VERT, frag: FRAG, side: glass ? THREE.FrontSide : THREE.DoubleSide, transparent: glass, uniforms: { ...U, uWh, uEar, uSign, uNearFade: { value: near }, uRoof: { value: 0 } } });
  // one rigid piece with its wheels (the vehicle itself, a trailer, a wagon): K = { build, wheels }
  function piece(K) {
    const B = builder(); K.build(B); const geo = B.done();
    const uWh = { value: Array.from({ length: NW }, () => new THREE.Vector4()) }, uEar = { value: 0 };
    const group = new THREE.Group(); group.add(new THREE.Mesh(geo, material(uWh, uEar))); group.visible = false; groups.push(group);
    const shade = new THREE.Mesh(shadeGeo, shadeMat); shade.rotation.x = -Math.PI / 2; shade.position.set(0, 0.07, K.mid || 0);
    shade.scale.setScalar(3.4 * (K.blob || 1.5)); shade.visible = false; shade.renderOrder = 2; group.add(shade);
    return { group, uWh, uEar, shade, wheels: K.wheels.map((w) => ({ x: w[0], z: w[1], r: w[2], steer: w[3] })), lift: new Float32Array(NW), roll: 0,
      uPos: new V3(), uQuat: new THREE.Quaternion(), tris: geo.attributes.position.count / 3, blob: K.blob };
  }
  // the pose kept in the universe, into the game's coordinates of this instant
  const pose = (p, wd) => { const g = F.toGame(p.group.position.copy(p.uPos));
    if (wd && wd.flat && camG) { g.x += EARTH_W * Math.round((camG.x - g.x) / EARTH_W); g.z += EARTH_W * Math.round((camG.z - g.z) / EARTH_W); }
    if (F.turned) p.group.quaternion.copy(F.q).multiply(p.uQuat); else p.group.quaternion.copy(p.uQuat); };
  // forward f and up u (unit, at right angles) into a piece's turn
  const turnTo = (q, f, u) => { c.crossVectors(f, u).normalize(); d.crossVectors(c, f); return q.setFromRotationMatrix(mB.makeBasis(c, d, a.copy(f).multiplyScalar(-1))); };

  function make(id, kind, wd, dir, heading) {
    const K = KINDS[kind], p = piece(K);
    const v = Object.assign(p, {
      id, kind, name: K.name, world: wd.id, ridden: false,
      pos: new V3(), yaw: 0, seat: new V3(), seatLocal: new V3().fromArray(K.seat), sits: K.sits, size: K.size, top: K.top,
      wd, steer: 0, pPrev: new V3(), fPrev: new V3(0, 0, -1), fresh: true, tail: [], rail: null, s: 0,
      body: { x: 0, y: -1e9, z: 0, r: 0 },   // parked, it is a thing the duck bumps into (one of the game's solid spheres)
    });
    bodies.push(v.body);
    if (K.rail) {
      // a rail all the way round the world, through the point at `dir`, setting off along `heading`
      const n0 = dir.clone().normalize(), e1 = heading.clone().addScaledVector(n0, -heading.dot(n0)).normalize(), R = wd.r + TRACK.up;
      v.rail = { n0, e1, R, length: 2 * Math.PI * R,
        // s metres along it: where (pos), which way (tan), which way is up; all in the game's coordinates of this instant
        point(s, pos, tan, upv) { const t = s / R, cs = Math.cos(t), sn = Math.sin(t); a.copy(n0).multiplyScalar(cs).addScaledVector(e1, sn); if (upv) F.dirToGame(upv.copy(a)); if (tan) F.dirToGame(tan.copy(e1).multiplyScalar(cs).addScaledVector(n0, -sn)); if (pos) F.toGame(pos.copy(a).multiplyScalar(R).add(wd.c)); },
        // puts the engine there (what the game calls while it is ridden)
        place(s) { v.s = s; onRail(v, s); pose(v); },
      };
      onRail(v, 0);
    } else settle(v, dir, heading);
    for (const T of K.tail || []) { const t = piece(T); t.T = T; t.fresh = true; t.axle = new V3(); t.aPrev = new V3(); v.tail.push(t); }
    // with what it pulls: how far its end is behind its middle (for the camera)
    v.size = { ...K.size, behind: K.tail && K.tail.length ? (K.rail ? K.tail[K.tail.length - 1].gap + 2.2 : K.hitch[2] + 7.0) : K.size.length / 2 };
    v.hitch = K.hitch ? new V3().fromArray(K.hitch) : null;
    v.drove = false; makeBeam(v);
    if (K.rail) { makeRockets(v); makeStations(v); v.s = v.rail.stations[0].s; onRail(v, v.s); }   // it waits at its first station
    list.push(v);
    return v;
  }
  // ---- the train's rockets: hidden until the boost comes, then they grow out of the boiler's flanks and burn.
  // The game sets v.boost (0..1) each frame while the train is ridden; left unset, the speed measured here is read
  // (nothing at 40 m/s, all of it at 600 m/s).
  const NOWH = { value: Array.from({ length: NW }, () => new THREE.Vector4()) };
  function makeRockets(v) {
    const B = builder(); RK.build(B);
    const g = new THREE.Group(); g.position.fromArray(RK.at); g.visible = false;
    g.add(new THREE.Mesh(B.done(), material(NOWH)));
    const uFl = { value: new THREE.Vector4(1, 0, 0.27, 0) };
    const fm = new THREE.Mesh(flameGeo([[-RK.x, RK.y, RK.noz], [RK.x, RK.y, RK.noz]]), worldMaterial({ vert: FL_VERT, frag: FL_FRAG, uniforms: { ...U, uFl }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }));
    fm.frustumCulled = false; fm.renderOrder = 27; g.add(fm);
    v.group.add(g);
    v.rk = { group: g, uFl, k: 0, b: 0, spd: 0 };
  }
  function rockets(v, run, dt) {
    const R = v.rk;
    if (dt > 0) R.spd = damp(R.spd, Math.min(Math.abs(run) / dt, 3000), 6, dt);
    const want = !v.ridden ? 0 : v.boost !== undefined && v.boost !== null ? Math.max(0, Math.min(1, +v.boost || 0)) : sstepJ(40, 600, R.spd);
    const out = want > 0.015 ? 1 : 0;
    if (dt > 0) { R.b = damp(R.b, want, 5, dt); R.k = damp(R.k, out, out ? 7 : 2.2, dt); } else { R.b = want; R.k = out; }
    R.group.visible = R.k > 0.012;
    if (!R.group.visible) return;
    R.group.scale.setScalar(1.15 * R.k * (1 + 0.22 * Math.sin(Math.PI * R.k)));   // they swell a little past their size, then settle
    R.uFl.value.set(1.3 + 8.2 * R.b, R.k * R.k * (0.5 + 0.5 * R.b) * Math.min(1, R.b / 0.02), 0.3, 0);
  }
  // ---- the stations of a rail: a few, a quarter of the way round from one another, each on whole ground
  let stations = null;
  function makeStations(v) {
    const wd = v.wd, R = v.rail.R, L = v.rail.length, n0 = v.rail.n0, e1 = v.rail.e1, right = new V3().crossVectors(e1, n0);   // the train's right: the same all the way round
    const flat = (s) => {
      for (let z = -(STN.half + STN.ramp + 3); z <= STN.half + STN.ramp + 3; z += 3.5) for (let x = -3; x <= STN.x1 + 3; x += 2.4) {
        const t = (s - z) / R;   // (a station's +z looks back along the rail)
        a.copy(n0).multiplyScalar(Math.cos(t)).addScaledVector(e1, Math.sin(t)).multiplyScalar(R).addScaledVector(right, x).normalize();
        if (radiusAt(a.x, a.y, a.z, wd.r, wd.lat) < wd.r - 0.02) return false;
      }
      return true;
    };
    const tex = signTexture(STN.names); if (tex) uSign.value = tex;
    const n = STN.names.length;
    const sts = STN.names.map((name, i) => {
      let s = i * L / n;
      for (let j = 0; j < 600; j++) { const c = s + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * 12; if (flat(c)) { s = c; break; } }
      s = ((s % L) + L) % L;
      const B = builder(), BR = builder(); STN.build(B, i, n, BR);
      const mat = material(NOWH, undefined, 1, true);   // the roof's: see-through, one layer (its front faces), after the solid world
      const group = new THREE.Group(); group.add(new THREE.Mesh(B.done(), material(NOWH, undefined, 1)), new THREE.Mesh(BR.done(), mat)); group.visible = false; groups.push(group);
      const t = s / R, st = { uRoof: mat.uniforms.uRoof, uDuck: mat.uniforms.uDuck,   // (uDuck: the game's own, where the duck is)
        s, name, pos: new V3(), u: new V3(), group, uPos: new V3(), uQuat: new THREE.Quaternion(), up: new V3(), fw: new V3(), right,
        foot: { x0: -4, x1: STN.x1 + 2.5, z: STN.half + STN.ramp + 3 } };   // (foot: where no stone lies, rocks.js)
      st.up.copy(n0).multiplyScalar(Math.cos(t)).addScaledVector(e1, Math.sin(t)); st.fw.copy(e1).multiplyScalar(Math.cos(t)).addScaledVector(n0, -Math.sin(t));
      st.uPos.copy(st.up).multiplyScalar(R).add(wd.c); turnTo(st.uQuat, st.fw, st.up);
      st.u.copy(st.uPos).addScaledVector(right, (STN.x0 + STN.x1) / 2).addScaledVector(st.up, STN.top);   // the middle of its platform
      return st;
    });
    v.rail.stations = sts;
    // the signed shortest way along the rail from s1 to s2, metres (v.s goes round and wraps)
    v.rail.delta = (s1, s2) => { let d = (s2 - s1) % L; if (d > L / 2) d -= L; else if (d < -L / 2) d += L; return d; };
    stations = { wd, list: sts };
  }
  // A platform is ground to walk on: the height at (x, z) of the game's coordinates, y being wd's own ground
  // there. Worked out in the universe (the game's coordinates may just have been re-based). terrain.js's O is
  // filled like the ground's own: the height and the two slopes.
  const pu = new V3(), gu = new V3(), pn = new V3();
  function platform(wd, x, z, y) {
    if (!stations || stations.wd !== wd) return y;
    F.toUniverse(pu.set(x, y, z));
    for (const st of stations.list) {
      const dx = pu.x - st.uPos.x, dy = pu.y - st.uPos.y, dz = pu.z - st.uPos.z;
      if (dx * dx + dy * dy + dz * dz > 1600) continue;
      const lx = dx * st.right.x + dy * st.right.y + dz * st.right.z; if (lx < STN.x0 || lx > STN.x1) return y;
      const lz = -(dx * st.fw.x + dy * st.fw.y + dz * st.fw.z), az = Math.abs(lz); if (az > STN.half + STN.ramp) return y;
      const ly = dx * st.up.x + dy * st.up.y + dz * st.up.z;
      const yb = -TRACK.up - 0.25, k = az > STN.half ? (az - STN.half) / STN.ramp : 0, top = STN.top - (STN.top - yb) * k;
      F.dirToUniverse(gu.set(0, 1, 0)); const cs = gu.dot(st.up), lift = (top - ly) / (cs > 0.5 ? cs : 0.5);
      if (lift <= 0) return y;
      pn.copy(st.up); if (k > 0) pn.multiplyScalar(STN.ramp).addScaledVector(st.fw, -Math.sign(lz) * (STN.top - yb)).normalize();
      F.dirToGame(pn); TO[0] = y + lift; if (pn.y > 0.2) { TO[1] = -pn.x / pn.y; TO[2] = -pn.z / pn.y; }
      return y + lift;
    }
    return y;
  }
  // a piece on v's rail, its middle s metres along it
  function onRail(p, s, v = p) {
    const R = v.rail.R, t = s / R, cs = Math.cos(t), sn = Math.sin(t);
    up.copy(v.rail.n0).multiplyScalar(cs).addScaledVector(v.rail.e1, sn); fw.copy(v.rail.e1).multiplyScalar(cs).addScaledVector(v.rail.n0, -sn);
    p.uPos.copy(up).multiplyScalar(R).add(v.wd.c); turnTo(p.uQuat, fw, up);
  }
  // stand it on the ground of its world at the direction e (from the world's centre), heading along h as nearly as
  // the ground allows: four points under its wheels give how it lies
  function settle(v, e, h) {
    const wd = v.wd, S = v.size;
    upAt(wd, e, up); fw.copy(h).addScaledVector(up, -h.dot(up)).normalize(); sd.crossVectors(fw, up);
    onGround(wd, a.copy(e), o);
    onGround(wd, a.copy(o).addScaledVector(fw, S.wheelbase / 2), pf);
    onGround(wd, a.copy(o).addScaledVector(fw, -S.wheelbase / 2), pr);
    onGround(wd, a.copy(o).addScaledVector(sd, -S.track / 2), pl);
    onGround(wd, a.copy(o).addScaledVector(sd, S.track / 2), pq);
    b.copy(pf).sub(pr).normalize(); c.copy(pq).sub(pl).normalize(); d.crossVectors(c, b).normalize(); c.crossVectors(b, d);
    v.uQuat.setFromRotationMatrix(mB.makeBasis(c, d, a.copy(b).multiplyScalar(-1)));
    v.uPos.copy(pf).add(pr).add(pl).add(pq).multiplyScalar(0.25).add(wd.c);
    v.fresh = true;
  }
  // the game hands a vehicle back: pos = where its middle is, in the game's coordinates of this instant (left out:
  // where its group is). It keeps the way its group looks (the yaw is not read: no question of its sign), and
  // settles on the ground there.
  function park(id, pos, yaw) {
    const v = list.find((x) => x.id === id); if (!v) return;
    v.ridden = false;
    F.toUniverse(a.copy(pos || v.group.position)).sub(v.wd.c); const e = new V3().copy(a);
    if (v.rail) { v.s = Math.atan2(e.dot(v.rail.e1), e.dot(v.rail.n0)) * v.rail.R; onRail(v, v.s); return; }
    F.dirToUniverse(b.set(0, 0, -1).applyQuaternion(v.group.quaternion));
    settle(v, e, new V3().copy(b));
  }
  function summon(id, cur, pos, yaw) {
    const v = list.find((x) => x.id === id); if (!v || v.rail || !cur) return null;
    v.wd = cur; v.world = cur.id; v.ridden = false; v.speed = 0; v.drove = true;   // (brought along: no light column)
    v.uEar.value = cur.flat ? 1 : 0; v.shade.visible = !!cur.flat;
    for (const t of v.tail) { t.uEar.value = v.uEar.value; t.shade.visible = !!cur.flat; }
    F.toUniverse(a.copy(pos)).sub(cur.c); const e = new V3().copy(a);
    F.dirToUniverse(b.set(-Math.sin(yaw), 0, -Math.cos(yaw)));
    settle(v, e, new V3().copy(b));
    for (const t of v.tail) t.fresh = true;
    pose(v, cur);
    return v;
  }
  // a piece's wheels: they roll by `run` metres and each rides on the ground under it (not on a rail)
  function wheels(p, wd, run, steer, dt, rail) {
    if (Math.abs(run) < 40) p.roll -= run;
    for (let i = 0; i < p.wheels.length; i++) {
      const w = p.wheels[i]; let t = 0;
      if (!rail) {
        a.set(w.x, w.r, w.z).applyQuaternion(p.uQuat).add(p.uPos).sub(wd.c);
        const l = a.length(); t = Math.max(-0.3, Math.min(0.3, wd.flat ? groundE(a.x, a.z) + w.r - a.y : radiusAt(a.x / l, a.y / l, a.z / l, wd.r, wd.lat) + w.r - l));
      }
      p.lift[i] = dt > 0 ? damp(p.lift[i], t, 18, dt) : t;
      p.uWh.value[i].set(w.steer * steer, p.roll / w.r, p.lift[i], 0);
    }
  }

  // ---- the rail's track, drawn round the camera: lengths of track, and a pier under each where the ground falls away
  const NT = 150;
  let track = null;
  function makeTrack() {
    const B = builder(); TRACK.build(B);
    const none = { value: Array.from({ length: NW }, () => new THREE.Vector4()) };
    const m = new THREE.InstancedMesh(B.done(), material(none), NT); m.frustumCulled = false; m.visible = false;
    const B2 = builder(); B2.box(0.6, 1, 0.6, 0, [0.35, 0.12, 0.08], 0, [0, -0.5, 0]);
    const p = new THREE.InstancedMesh(B2.done(), material(none), NT); p.frustumCulled = false; p.visible = false;
    groups.push(m, p);
    return { m, p, at: 1e30, rev: -1, v: null };
  }
  const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), tp = new V3(), ts = new V3();
  function drawTrack(v, camera) {
    const wd = v.wd, R = v.rail.R, L = TRACK.len;
    F.toUniverse(a.copy(camera.position)).sub(wd.c);
    const side = Math.abs(a.dot(b.crossVectors(v.rail.n0, v.rail.e1)));
    if (side > 2500 || a.length() > R + 2500) { track.m.visible = track.p.visible = false; return; }
    const k0 = Math.round(Math.atan2(a.dot(v.rail.e1), a.dot(v.rail.n0)) * R / L);
    track.m.visible = true;
    if (k0 === track.at && F.rev === track.rev && track.v === v) return;
    track.at = k0; track.rev = F.rev; track.v = v;
    let np = 0;
    for (let i = 0; i < NT; i++) {
      const t = (k0 + i - NT / 2) * L / R, cs = Math.cos(t), sn = Math.sin(t);
      up.copy(v.rail.n0).multiplyScalar(cs).addScaledVector(v.rail.e1, sn); fw.copy(v.rail.e1).multiplyScalar(cs).addScaledVector(v.rail.n0, -sn);
      const gap = R - 0.5 - radiusAt(up.x, up.y, up.z, wd.r, wd.lat);
      turnTo(tq, fw, up); if (F.turned) tq.premultiply(F.q);
      F.toGame(tp.copy(up).multiplyScalar(R).add(wd.c));
      track.m.setMatrixAt(i, tm.compose(tp, tq, ONE));
      if (gap > 0.6) { F.toGame(tp.copy(up).multiplyScalar(R - 0.5).add(wd.c)); track.p.setMatrixAt(np++, tm.compose(tp, tq, ts.set(1, gap, 1))); }
    }
    track.m.instanceMatrix.needsUpdate = true; track.p.count = np; track.p.visible = np > 0; track.p.instanceMatrix.needsUpdate = true;
  }

  const cars = U.uCars.value;
  // cur: the world whose frame the game is in (or null); once a frame, after the game has moved what it rides
  // earth: the camera is low over the Earth, where the vehicles brought there show
  // driven: the ids of the vehicles the player has driven (a Set or an array from the game's save), or nothing
  function update(dt, camera, cur, earth = false, driven = null) {
    let nc = 0, railed = false, lampD = 1e9;
    camG = camera.position;
    U.uLamp.value.w = 0;
    // the light columns of the vehicles never driven
    for (const v of list) {
      const B = v.beam; if (!B) continue;
      if (v.ridden || (driven && (driven.has ? driven.has(v.id) : driven.includes(v.id)))) v.drove = true;
      let want = 0;
      if (v.wd.flat) { B.on = 0; B.mesh.visible = false; continue; }
      F.toGame(a.copy(v.uPos)).sub(camera.position);
      if (!v.drove) {
        const dist = a.length(), far = 4 * v.wd.r + 30000;   // it shows from where the world is a disc in the sky
        want = sstepJ(far, far * 0.6, dist) * sstepJ(18, 70, dist);
      }
      B.on = dt > 0 ? damp(B.on, want, 3, dt) : want;
      B.mesh.visible = B.on > 0.004;
      if (B.mesh.visible) { B.uBase.value.copy(a); F.dirToGame(B.uAxis.value.copy(v.uPos).sub(v.wd.c).normalize()); B.uBeam.value.z = B.on; }
    }
    for (const v of list) {
      const g = v.group;
      v.body.r = 0; v.body.y = -1e9;
      if (v.wd.flat ? !earth : (!cur || cur.id !== v.world)) { g.visible = false; v.fresh = true; for (const t of v.tail) { t.group.visible = false; t.fresh = true; } continue; }
      if (!v.ridden) pose(v, v.wd);
      else {   // where the game has taken it
        F.toUniverse(v.uPos.copy(g.position)); v.uQuat.copy(F.qi).multiply(g.quaternion);
        if (v.rail) { a.copy(v.uPos).sub(v.wd.c); v.s = Math.atan2(a.dot(v.rail.e1), a.dot(v.rail.n0)) * v.rail.R; }
      }
      if (v.rail) { railed = true; drawTrack(v, camera); }
      v.pos.copy(g.position);
      fw.set(0, 0, -1).applyQuaternion(g.quaternion); v.yaw = Math.atan2(fw.x, -fw.z);
      v.seat.copy(v.seatLocal).applyQuaternion(g.quaternion).add(g.position);
      const dist = g.position.distanceTo(camera.position);
      g.visible = dist < 3000;
      if (!g.visible) { v.fresh = true; for (const t of v.tail) { t.group.visible = false; t.fresh = true; } continue; }
      // ---- the wheels, from how the group has moved since the last frame (in the universe: the game's
      // coordinates may have been re-based in between)
      F.dirToUniverse(fw); up.set(0, 1, 0).applyQuaternion(v.uQuat);
      if (v.fresh) { v.pPrev.copy(v.uPos); v.fPrev.copy(fw); v.fresh = false; }
      const run = a.copy(v.uPos).sub(v.pPrev).dot(fw), turn = b.crossVectors(v.fPrev, fw).dot(up);
      v.pPrev.copy(v.uPos); v.fPrev.copy(fw);
      if (dt > 0 && Math.abs(run) > 0.004 && !v.rail) v.steer = damp(v.steer, Math.max(-0.6, Math.min(0.6, Math.atan(v.size.wheelbase * 0.5 * turn / run))), 10, dt);
      else if (dt > 0 && v.ridden) v.steer = damp(v.steer, 0, 1.5, dt);
      wheels(v, v.wd, run, v.steer, dt, !!v.rail);
      if (v.rk) rockets(v, run, dt);
      // its shadow on the ground (bodies.js), and its headlamps' light
      up.set(0, 1, 0).applyQuaternion(g.quaternion);
      if (dist < lampD) { lampD = dist; fw.set(0, 0, -1).applyQuaternion(g.quaternion); const h = v.size.length * 0.5;
        U.uLamp.value.set(g.position.x + fw.x * h + up.x, g.position.y + fw.y * h + up.y, g.position.z + fw.z * h + up.z, 1);
        U.uLampDir.value.copy(fw).addScaledVector(up, -0.16).normalize(); }
      if (nc < cars.length) cars[nc++].set(g.position.x + up.x * 0.7, g.position.y + up.y * 0.7, g.position.z + up.z * 0.7, v.blob);
      if (!v.ridden) { const bd = v.body, h = v.size.wheel + 0.55; bd.x = g.position.x + up.x * h; bd.y = g.position.y + up.y * h; bd.z = g.position.z + up.z * h; bd.r = v.size.width * 0.5; }
      // ---- what follows it
      for (const t of v.tail) {
        const T = t.T, wd = v.wd; let moved = 0;
        if (v.rail) { onRail(t, v.s - T.gap, v); moved = run; }
        else {
          // a trailer: its kingpin is held by the hitch; the middle of its axles is dragged after it along the ground
          const H = pf.copy(v.hitch).applyQuaternion(v.uQuat).add(v.uPos);
          if (t.fresh || H.distanceToSquared(t.axle) > 250000) { t.axle.set(0, 0, 1).applyQuaternion(v.uQuat).multiplyScalar(T.len).add(H); t.fresh = true; }
          o.copy(H).sub(t.axle); o.normalize(); t.axle.copy(H).addScaledVector(o, -T.len);
          onGround(wd, a.copy(t.axle).sub(wd.c), pr); upAt(wd, pr, up); t.axle.copy(pr).add(wd.c);
          if (t.fresh) t.aPrev.copy(t.axle);
          fw.copy(H).sub(t.axle).addScaledVector(up, -T.hk).normalize();
          turnTo(t.uQuat, fw, up.addScaledVector(fw, -up.dot(fw)).normalize());
          t.uPos.copy(H).addScaledVector(up, -T.hk);
          moved = a.copy(t.axle).sub(t.aPrev).dot(fw); t.aPrev.copy(t.axle);
        }
        t.fresh = false; t.group.visible = true; pose(t, wd);
        wheels(t, wd, moved, 0, dt, !!v.rail);
        if (nc < cars.length) { a.set(0, 0.7, T.mid).applyQuaternion(t.group.quaternion).add(t.group.position); cars[nc++].set(a.x, a.y, a.z, t.blob); }
      }
    }
    for (; nc < cars.length; nc++) cars[nc].w = 0;
    if (!railed && track) track.m.visible = track.p.visible = false;
    // the stations show on their world, from a couple of kilometres
    if (stations) for (const st of stations.list) {
      const vis = !!cur && cur.id === stations.wd.id && F.toGame(a.copy(st.uPos)).distanceTo(camera.position) < 2600;
      st.group.visible = vis; if (!vis) { st.uRoof.value = 0; continue; }
      pose(st);
      const g = st.group, dk = st.uDuck.value; qt.copy(g.quaternion).invert();
      a.set(dk.x, dk.y, dk.z).sub(g.position).applyQuaternion(qt);
      const under = a.x > 2.6 && a.x < 6.8 && Math.abs(a.z - STN.mid) < 5.3 && a.y > 0.2 && a.y < 3.1;
      b.copy(camera.position).sub(g.position).applyQuaternion(qt);
      const want = under ? sstepJ(2.5, 3.2, b.y) : 0;
      st.uRoof.value = dt > 0 ? damp(st.uRoof.value, want, 8, dt) : want;
    }
  }
  // a plain drive, for tests (the game has its own): gas -1..1, steer -1..1 (left is positive)
  function drive(v, dt, steer, gas) {
    v.ridden = true; v.speed = damp(v.speed || 0, gas * v.top, 1.6, dt);
    if (v.rail) { v.rail.place(v.s + v.speed * dt); return; }
    fw.set(0, 0, -1).applyQuaternion(v.uQuat); upAt(v.wd, a.copy(v.uPos).sub(v.wd.c), up);
    fw.applyAxisAngle(up, steer * 0.55 * v.speed / v.size.wheelbase * dt);
    const e = new V3().copy(v.uPos).addScaledVector(fw, v.speed * dt).sub(v.wd.c), q0 = qt.copy(v.uQuat);
    settle(v, e, new V3().copy(fw)); v.fresh = false;
    v.uQuat.copy(q0.slerp(v.uQuat, Math.min(1, dt * 14)));
    pose(v, v.wd);
  }
  // the game's coordinates have just been turned by q, then moved by t: what the game holds (a ridden vehicle's
  // group) follows, like the duck; the parked ones are posed afresh every frame
  function warped(q, t) { for (const v of list) if (v.ridden) { v.group.position.applyQuaternion(q).add(t); v.group.quaternion.premultiply(q); } }
  // the Earth turned under space by dx (index.js turn): the vehicles parked on it stay on its ground
  function stay(dx) { for (const v of list) if (!v.ridden && v.wd.flat) { v.uPos.x -= dx; v.pPrev.x -= dx; for (const t of v.tail) { t.uPos.x -= dx; t.axle.x -= dx; t.aPrev.x -= dx; } } }
  const api = { list, groups, make: (...A) => { const v = make(...A); if (v.rail && !track) track = makeTrack(); return v; }, park, summon, update, drive, warped, stay, platform, kinds: KINDS, beams, earth: EARTH, onEarth: () => list.some((v) => v.wd.flat) };
  return api;
}

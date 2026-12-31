// ============================================================================
// Shared GLSL (ES 3.00) and the shared uniform objects every world material points at.
// The water optics (absorption, in-scatter, caustics, sun under water) are ported from Abyssal Garden's WGSL
// (source/src/shaders.js), Copyright (c) 2026 Maksymilian Dendura, MIT licence.
// ============================================================================
import * as THREE from 'three';
import { ATMO_GLSL } from '../world/sky/atmo.js';

// Space's sun: fixed in the universe (space is laid out from it, src/world/space/common.js), in the game's current
// axes (main.js turns it with the game's coordinates). Space's materials light with it; the Earth's light is uSun,
// which src/game/daynight.js moves with the time of day (the sun, or the moon at night) and hands back to this one
// high above the Earth and on the other worlds.
export const SUN0 = new THREE.Vector3(0.27, 1, -0.24).normalize();
// One object per uniform, shared by reference: main.js updates the values once per frame.
export const G = {
  uTime: { value: 0 },
  uCam: { value: new THREE.Vector3() },
  uSun: { value: SUN0.clone() },
  // space's sun as drawn (its disc, the light of space's things): SUN0 on the worlds and far out; over the Earth the
  // Earth's own sun where the duck is (src/game/daynight.js), so that the sun seen from space is the ground's
  uSun0: { value: SUN0.clone() },
  uSunT: { value: SUN0.clone() },                     // the true sun (it may be under the horizon): the sky's glow and disc
  uLc: { value: new THREE.Vector3(1.7, 1.6, 1.45) }, // the light's colour (SUNC): the sun's, gold at dusk, the moon's at night
  uAmbK: { value: new THREE.Vector3(1, 1, 1) },       // the sky's light, against a clear day's
  uNk: { value: new THREE.Vector4(1, 0, 0, 0) },      // day sky, dusk, night (stars), lamps lit
  uSunC: { value: new THREE.Vector3(1, 1, 1) },       // the sun's disc: its colour and how much of it shows
  uMoonC: { value: new THREE.Vector3(0, 0, 0) },      // the moon's disc (along uSun at night)
  uStarM: { value: new THREE.Matrix3() },             // the stars' frame (daynight.js)
  uHeadP: { value: new THREE.Vector4(0, -1e4, 0, 42) }, // the duck's head lamp (src/game/headlamp.js): where, its reach (m)
  uHeadD: { value: new THREE.Vector4(0, 0, -1, 0.86) }, // where it points, the cos of its cone's half angle
  uHeadK: { value: 0 },                                // how much it is on: 0 by day, 1 in the dark
  uWaterTex: { value: null },   // r = caustic, ba = sea surface slope (animated, tiling)
  uDetailTex: { value: null },  // rg = slope, b = height, a = mottling (rock detail, tiling)
  uNoiseF: { value: null },
  uNoiseH: { value: null },
  uTerrOff: { value: new THREE.Vector2() },
  uDuck: { value: new THREE.Vector4(0, -1e4, 0, 1) }, // duck position + radius (blob shadow, parting plants)
  uDuckVel: { value: new THREE.Vector3() },
  uSon: { value: new THREE.Vector4() },  // the sonar (src/game/sonar.js): its centre (the duck) and how far its ring is
  uSonK: { value: new THREE.Vector2() }, // its strength (0: off) and how much the outlines it leaves still show
  uFar: { value: 230 },         // how far things are drawn under water
  uDet: { value: 1 },           // draw distance scale from the adaptive quality (1 = full)
  uRes: { value: new THREE.Vector4(1, 1, 1, 1) }, // w, h, 1/w, 1/h of the scene target
  uSpace: { value: 0 },         // 0 at sea level .. 1 once the air is left behind
  uGloom: { value: 0 },         // FROM LAB: the storm's grey near the storm cloud (game/stormfx.js)
  uCurve: { value: 0 },         // bends the world down with distance: y -= d * d * uCurve (the planet's curve, seen from high up)
  uWorldFx: { value: 1 },       // 1 in the adventure; 0 where patched duck materials must show plain (the petting room)
  uKelpSh: { value: null },     // sea pass: a top-down map of the kelp round the camera (r cover, g top), from sea.js
  uKelpShO: { value: new THREE.Vector4(0, 0, 0, 0) }, // sea pass: its corner x, z, 1 / its width, 1 once it is drawn
};
// uniforms for lights on custom duck materials (the petting room's coat), updated per world each frame
export const lightUniforms = {
  uSunDir: { value: G.uSun.value },
  uSunCol: { value: new THREE.Color(1, 1, 1) },
  uSkyCol: { value: new THREE.Color(0.5, 0.7, 1) },
  uGroundCol: { value: new THREE.Color(0.2, 0.3, 0.3) },
};

export const GLSL_COMMON = /* glsl */`
precision highp float;
precision highp int;
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uSun;
uniform vec3 uSun0, uSunT, uLc, uAmbK, uSunC, uMoonC; uniform vec4 uNk; uniform mat3 uStarM; // day and night (src/game/daynight.js)
uniform vec4 uHeadP, uHeadD; uniform float uHeadK; // the head lamp (src/game/headlamp.js)
uniform sampler2D uWaterTex;
uniform sampler2D uDetailTex;
uniform vec4 uDuck;
uniform vec3 uDuckVel;
uniform float uFar;
uniform float uDet;
uniform vec4 uRes;
uniform float uWorldFx;
uniform sampler2D uKelpSh; uniform vec4 uKelpShO; // sea pass
uniform float uSpace;
uniform float uGloom; // FROM LAB
uniform float uCurve;
uniform vec4 uSon; uniform vec2 uSonK;
const float TAU = 6.2831853;
float sat(float x) { return clamp(x, 0., 1.); }
float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
// the sonar's light, added after the water's haze so it reads through murky water: a thin bright line where its ring
// is now, a softer band just behind, and then an outline of strength k (0 for the ground and the plants, which only
// see the ring go by)
vec3 sonar(vec3 p, float k) {
  if (uSonK.x <= 0.) return vec3(0.);
  float b = uSon.w - distance(p, uSon.xyz);
  return vec3(.3, .9, 1.) * uSonK.x * (ss(-.5, 0., b) * (1. - ss(0., .7, b)) + ss(-1., 0., b) * (1. - ss(0., 4., b)) * .5 + step(0., b) * k * uSonK.y) * (1. - ss(90., 150., distance(uCam, p)));
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float hs(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 qrot(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

// ---- water optics (Abyssal Garden)
const vec3 SIG = vec3(.058, .0235, .0195);   // extinction per metre
const vec3 KD = vec3(.056, .0245, .0170);    // downwelling attenuation per metre
const vec3 KDL = KD * vec3(.72, .8, .85);       // the same for what lights things: a little more light and colour reaches the deep floor // sea pass
const vec3 WCOL = vec3(.16, .58, .90);
#define SUNC uLc
#define LK (uLc * vec3(.5882, .625, .6897))   // the light against a clear day's sun (1 at noon, a little at night)
#define SKL (uAmbK * .6 + LK * .4)              // what lights white things in the open: the sun and the sky together
// light scattered into an underwater ray of length d that starts at ro (ro.y <= 0)
vec3 fogIn(vec3 ro, vec3 rd, float d) {
  vec3 a = SIG - KD * rd.y;
  a = mix(a, vec3(1e-4), step(abs(a), vec3(1e-4)));
  vec3 I = (1. - exp(-a * d)) / a;
  float mu = max(dot(rd, uSun), 0.), m2 = mu * mu;
  return WCOL * SIG * exp(KD * min(ro.y, 0.)) * I * (1.22 + .3 * m2 * m2) * (uAmbK * .35 + LK * .65);
}
${ATMO_GLSL}
// the planet's curve: a world point as the camera sees it from high up (use it for gl_Position only)
vec3 bend(vec3 wp) { vec2 d = wp.xz - uCam.xz; wp.y -= dot(d, d) * uCurve; return wp; }
// what the sea looks like from above along a downward ray rd that enters the water at p (deep water)
vec3 seaDeep(vec3 rd) {
  vec3 r = normalize(vec3(rd.x, min(rd.y, -.05) * 1.33, rd.z));
  return fogIn(vec3(0.), r, 400.) * 2.6;
}
// the medium between the camera and a lit surface point: water absorption and in-scatter, or air haze
vec3 applyMedium(vec3 c, vec3 wp) {
  vec3 v = wp - uCam; float d = length(v); vec3 rd = v / max(d, 1e-4);
  if (uCam.y <= 0.) {
    return c * exp(-SIG * d) * ss(uFar, uFar * .8, d) + fogIn(uCam, rd, d) * vec3(.9, 1.05, .93); // a little more teal in the water seen from inside // sea pass
  }
  float da = d;
  if (wp.y < 0.) {
    da = d * uCam.y / (uCam.y - wp.y);
    float dw = d - da;
    vec3 rw = normalize(vec3(rd.x, rd.y * 1.33, rd.z));
    c = c * exp(-SIG * dw * 1.3) + fogIn(vec3(0.), rw, dw) * 2.6;
    // from high up the sea floor no longer reads through the water (dark rocks looked like dirt on the sea):
    // shallows turn to a lighter water instead, as reefs and lagoons do
    c = mix(c, seaDeep(rd) * (1. + .55 * exp(wp.y * .08)), .9 * ss(300., 3500., uCam.y));
  }
  return airHaze(c, wp, rd, da);
}
// ---- light
vec2 cuv(vec3 p) { return p.xz - uSun.xz * (p.y / uSun.y); }
// Caustics: a dim base with a net of bright dancing lines (mean about 1). Abyssal Garden's own mapping saturates
// in full sun and counts on its baked shadows for contrast; this world has no shadow map, so the lines carry it.
vec3 caus(vec3 p, float d) {
  vec2 q = cuv(p); vec2 o = vec2(.004, .0025);
  vec3 a = vec3(texture(uWaterTex, q / 3.3 + o).r, texture(uWaterTex, q / 3.3).r, texture(uWaterTex, q / 3.3 - o).r);
  float b = texture(uWaterTex, q.yx / 6.9 + .37).r;
  vec3 c = min(vec3(.38) + 2.3 * pow(max(a - .85, vec3(0.)), vec3(1.5)) * (.35 + b * 1.1), vec3(4.5));
  return mix(c, vec3(.9), ss(30., 95., d));
}
float caus2(vec3 p, float d) {
  vec2 q = cuv(p);
  float c = min(.45 + 1.5 * pow(max(texture(uWaterTex, q / 4.1).r - .85, 0.), 1.4) * (.35 + texture(uWaterTex, q.yx / 6.9 + .37).r * 1.1), 3.);
  return mix(c, .85, ss(30., 95., d));
}
// sun irradiance at a point: dimmed by the water above it; full in the air
vec3 sunE(float y) {
  if (y > 0.) return SUNC * 2.4;
  return SUNC * exp(KDL * (y / uSun.y)) * (.5 + .5 * sat(-y / 30.)); // sea pass
}
// the duck's head lamp, in the dark: a warm pool of light on whatever it points at (sea floor, plants, rocks, the
// ground ahead), added to the ambient light below; no real light and no extra pass, a few instructions where it
// reaches. Soft on land (a strong pool on the grass looked like a torch beam), fading through the water.
const vec3 LAMPC = vec3(1.6, 1.45, 1.1);
vec3 headLamp(vec3 p, vec3 n) {
  if (uHeadK <= 0.) return vec3(0.);
  vec3 v = uHeadP.xyz - p; float d = length(v);
  if (d > uHeadP.w) return vec3(0.);
  vec3 L = v / max(d, 1e-3);
  float cone = ss(uHeadD.w, mix(uHeadD.w, 1., .55), dot(-L, uHeadD.xyz));
  float fall = ss(uHeadP.w, uHeadP.w * .45, d) / (1. + d * d * .012);
  float wet = p.y < 0. ? exp(-d * .035) : .32;
  return LAMPC * uHeadK * (cone + .05 * ss(9., 0., d)) * fall * wet * (.3 + .7 * max(dot(n, L), 0.));
}
// ambient light on a normal n: the blue-green glow of the water, or the sky (and the head lamp's pool)
vec3 amb(vec3 p, vec3 n, float sky) {
  float up = n.y * .5 + .5;
  if (p.y > 0.) return mix(vec3(.30, .28, .24), vec3(.55, .75, 1.), up) * 1.5 * (.3 + .7 * sky) * uAmbK + headLamp(p, n);
  return headLamp(p, n) + (vec3(.22, .60, .80) * exp(KDL * p.y * 1.2) /* sea pass */ * (.3 + .7 * sky) * (.24 + .76 * up * up) * 1.3 * (.55 + .45 * sat(-p.y / 30.)) + vec3(.003, .010, .016)) * uAmbK;
}
// sea pass: how much kelp stands between a point under water and the sun (0..1): dark lanes in the light shafts and
// dappled shade on the floor, as Abyssal Garden's shadow map gives (this world has none: a map of the columns stands in)
float kelpShade(vec3 p) {
  if (uKelpShO.w < .5 || p.y > -2.) return 0.;
  vec2 uv = (p.xz + uSun.xz / max(uSun.y, .3) * 5. - uKelpShO.xy) * uKelpShO.z;
  if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) return 0.;
  vec2 k = texture(uKelpSh, uv).rg;
  return k.r * ss(-3., 1., k.g * 64. - 64. - p.y) * ss(0., .1, min(min(uv.x, uv.y), 1. - max(uv.x, uv.y)));
}
vec3 sideLight(vec3 p, vec3 n, float open) {
  if (p.y > 0.) return vec3(0.);
  return WCOL * exp(KD * p.y) * open * (1. - abs(n.y)) * .7 * uAmbK;
}
vec4 fin(vec3 c) { return vec4(min(max(c, vec3(0.)), vec3(40.)), 1.); }
`;

// a full-screen triangle for the post passes
export const FS_VERT = /* glsl */`
out vec2 vUv;
void main() { vec2 p = vec2(float(gl_VertexID & 1) * 4. - 1., float(gl_VertexID >> 1) * 4. - 1.); vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }
`;

// a ShaderMaterial on the shared globals
export function worldMaterial({ vert, frag, uniforms = {}, defines = {}, ...rest }) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...G, ...uniforms },
    defines,
    vertexShader: vert,
    fragmentShader: frag,
    ...rest,
  });
}

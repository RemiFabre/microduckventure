// ============================================================================
// The sea: endless sea floor, kelp forests, the water surface seen from both sides, drifting particles.
// Materials, kelp blades, surface and particles are ported from Abyssal Garden's WGSL (source/src/shaders.js)
// and its kelp columns from world.js, Copyright (c) 2026 Maksymilian Dendura, MIT licence. Changed for this game:
// the world is endless (plants live in slots that wrap around the player), and plants part around the duck.
// ============================================================================
import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { NIGHT_SKY_GLSL } from './sky/atmo.js';
import { TERRAIN_GLSL, CLIPMAP_VERT_GLSL, KELP_GLSL, FLORA_GLSL, clipmapGeometry, terrain, O as TO, kelpDensity, PIT } from './terrain.js'; // sea pass
import { rnd, rr, rseed, TAU, PI, floor, cos, sin, pow, min, max, mix, ihash, hypot } from '../core/math.js';

const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;

// ---------------------------------------------------------------- terrain
const V_TERRAIN = /* glsl */`
#define TERRAIN_EXACT
${GLSL_COMMON}${TERRAIN_GLSL}${CLIPMAP_VERT_GLSL}
out vec3 vWp;
out vec2 vSh; out vec4 vDs; // the biome's shape here and its slopes, worked out per vertex (home: 1, 0 and no slopes)
void main() {
  vec2 xz = clipXZ(position);
  vSh = shapeW(xz); vDs = vSh == vec2(1., 0.) ? vec4(0.) : shapeGrad(xz);
  TerrainOut t = terrainDS(xz, vSh, vDs);
  vWp = vec3(xz.x, t.h, xz.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(vWp), 1.);
}`;
const F_TERRAIN = /* glsl */`
${GLSL_COMMON}${TERRAIN_GLSL}${KELP_GLSL}${FLORA_GLSL}${OUT} // sea pass
in vec3 vWp;
in vec2 vSh; in vec4 vDs;
uniform vec3 uPit; // the pit's centre (x, z) and the level of the floor around it
void main() {
  vec3 p = vWp;
  // seen from above the water, the floor under more than 256 m of water is gone: applyMedium multiplies it by
  // exp(-SIG * 1.3 * path) < 0.0015 even in blue, so only the water's own light is left. Skip the floor's shading
  // there (from the boat or the sky most of the sea's pixels are that far)
  if (uCam.y > 0. && p.y < -1.) { float dw = length(p - uCam) * -p.y / (uCam.y - p.y); if (dw > 256.) { fragColor = fin(applyMedium(vec3(0.), p)); return; } }
  TerrainOut t = terrainDS(p.xz, vSh, vDs);
  vec3 n0 = normalize(vec3(-t.g.x, 1., -t.g.y));
  float dist = length(p - uCam);
  float slope = 1. - n0.y;
  float wall = ss(.3, .7, slope);
  vec2 wuv = vec2(p.x + p.z, p.y * 1.3);
  vec4 A = mix(texture(uDetailTex, p.xz * .1), texture(uDetailTex, wuv * .1), wall);
  vec4 B = mix(texture(uDetailTex, p.xz * .43), texture(uDetailTex, wuv * .43), wall);
  vec4 C = texture(uDetailTex, p.xz * 1.9);
  float near = ss(60., 12., dist);
  float hgt = A.b * .5 + B.b * .35 + C.b * .15;
  float big = texture(uDetailTex, p.xz * .013 + p.y * .021).a;
  float big2 = texture(uDetailTex, p.zx * .031 + p.y * .043 + .37).a;
  float rock = sat(max(ss(.16, .40, slope + (B.a - .5) * .06), t.mesa * 1.4));
  // layered rock: grey / olive / brown beds, warm encrustation patches, algae on up-facing parts
  float st = p.y * .55 + A.b * 1.6 + big * 5. + big2 * 3.;
  float bed = hs(floor(st)), sf = fract(st);
  vec3 alb = mix(vec3(.11, .12, .13), vec3(.33, .30, .25), sat(A.a * 1.5 - .25));
  alb = mix(alb, mix(vec3(.26, .19, .10), vec3(.20, .22, .14), bed), ss(.42, .66, big) * .7);
  alb *= mix(.72, 1.15, bed) * (1. - .45 * ss(.12, .0, sf) * (1. - abs(n0.y)));
  float enc = ss(.46, .6, big2 * .6 + B.a * .5) * ss(.3, .6, hgt);
  alb = mix(alb, mix(vec3(.34, .07, .10), vec3(.40, .25, .07), ss(.45, .6, A.a)) * (.5 + .8 * B.b), enc * .75);
  alb = mix(alb, vec3(.50, .50, .46) * (.5 + .7 * C.b), ss(.60, .70, B.a * .6 + C.a * .5) * .5);
  float alg = ss(-.1, .6, n0.y) * ss(.3, .52, B.a * .55 + big * .5);
  alb = mix(alb, vec3(.035, .14, .07), alg * .8);
  alb *= (.22 + 1.3 * hgt);
  float sgro = -ss(.14, .0, sf) * slope * 1.2;
  // sand on the flats, with ripples; magenta and purple stains where the water is deep and still
  vec3 sand = mix(vec3(.40, .37, .29), vec3(.28, .29, .25), big) * (.62 + .55 * B.b) * (.8 + .4 * C.b);
  float mg = ss(.56, .7, big2 * .5 + A.a * .55) * ss(-30., -44., p.y);
  sand = mix(sand, vec3(.30, .05, .20) * (.5 + .9 * B.b), mg * .7);
  float flu = mg * .3 * (1. - rock);
  alb = mix(sand, alb, rock);
  // the ground under the small plants (src/sea/flora.js), from the same field: patches of magenta, purple, green and // sea pass
  // olive that carry the plants' colours out into the haze, beyond the plants themselves // sea pass
#ifdef FLORA
  vec3 fl = p.y < -1.2 ? floraF(p.xz) : vec3(0.); // sea pass
  vec3 tc = mix(mix(mix(vec3(.10, .34, .09), vec3(.34, .33, .09), ss(.49, .45, fl.z)), vec3(.46, .20, .24), ss(.43, .47, fl.y)), mix(vec3(.70, .07, .42), vec3(.34, .10, .62), ss(.48, .52, fl.z)), ss(.54, .58, fl.y)); // sea pass
  float fd = fl.x * ss(-1.2, -3., p.y) * (1. - ss(.2, .32, slope)); // sea pass
  alb = mix(alb, tc * (.5 + .6 * B.b) * (.75 + .5 * C.b), fd * .8); flu += fd * ss(.5, .6, fl.y) * .6; // sea pass
#endif
  float rip = (1. - rock) * cos((p.x * .8 + p.z * .35) * 5. + A.a * 9.) * .5 * near;
  float bump = mix(.55, 1.7, rock);
  vec2 dn = ((A.rg * 2. - 1.) * .85 + (B.rg * 2. - 1.) * .65 + (C.rg * 2. - 1.) * .45 * near) * bump;
  vec3 N = normalize(n0 + vec3(dn.x + rip * .8, sgro, dn.y + rip * .35));
  if (p.y > -.6) alb = mix(alb, landCol(alb, p, slope, B, big), ss(-.6, .3, p.y));
  vec3 L = uSun, V = normalize(uCam - p);
  vec3 ca = caus(p, dist);
  float kel = p.y < -8. ? kelpDens(p.xz) * (1. - rock) : 0.;
  float ao = ss(.12, .6, hgt) * (1. - .5 * kel) * mix(1., .75 + .25 * ss(.0, .5, n0.y), rock);
  // the duck's soft shadow
  vec2 dd = p.xz - uDuck.xz; float hab = max(uDuck.y - p.y, 0.);
  float sh = exp(-dot(dd, dd) / (uDuck.w * uDuck.w * (1. + hab * .5 / uDuck.w))) * ss(7. * uDuck.w, 0., hab) * .6;
  vec3 E = sunE(p.y) * (1. - sh) * (1. - .3 * kel) * (1. - .55 * kelpShade(p)); // sea pass: dappled shade of the kelp
  float ndl = sat(dot(N, L));
  vec3 am = (amb(p, N, 1.) + sideLight(p, N, .6)) * ao * (1. - sh * .5);
  vec3 dl = p.y > 0. ? E * ndl : E * ndl * (.12 + mix(vec3(.5), ca, ss(.1, .45, dot(n0, L))) * 1.05); // sea pass: the floor's caustics a little softer now that more light comes down
  vec3 c = alb * (dl + am) + alb * flu * dot(dl + am, vec3(.1, .5, .5));
  float gloss = .1;
  c += E * (.25 + ca) * pow(sat(dot(N, normalize(V + L))), 10.) * gloss * ndl * 1.8 * ss(.3, -.3, p.y); // wet shine: under water only
  // the pit near the start: its walls get no light from the sides, a dark ring marks the mouth, and a soft blue glow
  // comes up from the bottom
  float pd = length(p.xz - uPit.xy), pk = 0., ring = 0.;
  if (pd < float(${PIT.r2})) {
    pk = ss(4., 26., uPit.z - p.y); ring = ss(float(${PIT.r2}), float(${PIT.r1}), pd);
    c *= (1. - .7 * ring) * (1. - .5 * pk);
    c += vec3(.012, .10, .42) * exp((uPit.z - float(${PIT.depth}) - p.y) / 16.) * (.25 + 1.2 * hgt) * 1.7;
  }
  // the patches glow faintly (the carpets most), and that glow keeps its colour through the water (a grey haze, not // sea pass
  // the water's red-eating blue), so from mid-water the floor still reads as patches of magenta, purple and green // sea pass
#ifdef FLORA
  vec3 gw = uCam.y < 0. ? tc * fd * (.35 + .65 * ss(.42, .58, fl.y)) * (.012 + 1.1 * ss(14., 80., dist)) * (.6 + .6 * B.b) * exp(-.014 * dist) * ss(uFar, uFar * .8, dist) : vec3(0.); // sea pass
#else
  vec3 gw = vec3(0.);
#endif
  // at night (src/game/daynight.js) the shores glow: blue sparks in the wet sand where the small waves lap, coming and
  // going with them, a thin bright line round every island seen from the air
  vec3 bio = vec3(0.);
  if (uNk.z > .01 && p.y > -1.4 && p.y < .6 && uCam.y > -.5) {
    float lap = .5 + .5 * sin(uTime * 1.1 - dot(p.xz, vec2(.045, .031)) * 3. + big * 9.);
    float edge = ss(-1.4, -.35, p.y) * ss(.6, .05 + .35 * lap, p.y);
    float sp = mix(ss(.62, .95, C.b * .55 + B.a * .45 + .22 * sin(uTime * 2.3 + hgt * 47.)), .55, ss(60., 300., dist)); // (far: the sparks' mean, a soft line)
    bio = vec3(.08, .7, 1.) * edge * (.18 + 1.6 * sp * lap) * uNk.z * mix(.7, 1., ss(900., 60., dist));
  }
  fragColor = fin(applyMedium(c, p) * (1. - .45 * ring) * (1. - .3 * pk) + gw + bio + sonar(p, 0.) * .6); // sea pass
}`;

// ---------------------------------------------------------------- the glow that rises from the pit: what shows it from afar
// (a wide open cone of faint light; its edges are soft because it fades where it is seen edge-on)
const PIT_H0 = 14, PIT_H1 = 26; // metres under and over the floor
const V_PITGLOW = /* glsl */`
${GLSL_COMMON}
out vec3 vWp; out vec3 vN; out float vH;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.); vWp = w.xyz; vN = vec3(position.x, 0., position.z); vH = position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(vWp), 1.);
}`;
const F_PITGLOW = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in float vH;
void main() {
  vec3 v = vWp - uCam; float d = length(v), an = atan(vN.z, vN.x);
  float edge = abs(dot(normalize(vN.xz), normalize(v.xz + 1e-4)));
  float h = ss(float(${-PIT_H0}), 0., vH) * pow(sat(1. - vH / float(${PIT_H1})), 2.);
  float str = .7 + .3 * sin(an * 5. + uTime * .35) * sin(an * 3. - uTime * .22 + vH * .08);
  fragColor = vec4(vec3(.02, .16, .62) * (edge * edge * h * str * .42 * ss(4., 26., d) * exp(-d * .008)), 0.);
}`;

// ---------------------------------------------------------------- backdrop: open water below, sky above
const V_DOME = /* glsl */`
${GLSL_COMMON}
uniform vec3 uCR, uCU, uCF;
out vec3 vRay;
void main() { vec2 p = vec2(float(gl_VertexID & 1) * 4. - 1., float(gl_VertexID >> 1) * 4. - 1.); vRay = uCF + uCR * p.x + uCU * p.y; gl_Position = vec4(p, 1., 1.); }`;
const F_DOME = /* glsl */`
${GLSL_COMMON}${OUT}${NIGHT_SKY_GLSL}
in vec3 vRay;
void main() {
  vec3 rd = normalize(vRay); vec3 c;
  if (uCam.y <= 0.) c = fogIn(uCam, rd, uFar);
  else if (rd.y >= 0.) c = skyCol(rd) + nightSky(rd);
  else {
    // the open sea out to the horizon, hazed
    float d = uCam.y / max(-rd.y, 1e-4);
    c = applyMedium(seaDeep(rd) * .9, uCam + rd * min(d, 6e4));
  }
  fragColor = fin(c);
}`;

// ---------------------------------------------------------------- water surface
const V_SURF = /* glsl */`
${GLSL_COMMON}
out vec3 vWp;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWp = vec3(uCam.x + w.x, 0., uCam.z + w.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(vWp), 1.);
}`;
// seen from below: Snell's window onto the sky, total reflection outside it
const F_SURF_BELOW = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp;
void main() {
  vec3 v = vWp - uCam; float d = length(v); vec3 V = v / d;
  float fl = ss(260., 60., d);
  vec2 s = (texture(uWaterTex, vWp.xz / 13.).ba + texture(uWaterTex, vWp.zx / 4.7 + .2).ba * .7 + texture(uWaterTex, vWp.xz / 37. + .6).ba * .8) * fl;
  vec3 n = normalize(vec3(-s.x * .8, -1., -s.y * .8));
  float ci = sat(dot(V, -n));
  float k = 1. - 1.769 * (1. - ci * ci);
  float win = ss(0., .22, k);
  vec3 rr = refract(V, n, 1.33);
  float sd = max(dot(rr, uSun), 0.);
  float fr = pow(1. - sqrt(max(k, 0.)), 5.);
  vec3 sky = (vec3(.30, .78, 1.) * 1.3 * clamp(1. + 3.8 * (s.x * .6 - s.y * .8), .25, 3.) * uAmbK + vec3(1., .95, .85) * LK * (pow(sd, 60.) * 1.3 + pow(sd, 500.) * 12.)) * (1. - fr);
  vec3 R = reflect(V, n);
  vec3 refl = fogIn(vWp, R, 300.) * 1.15;
  vec3 c = mix(refl, sky, win);
  fragColor = fin(applyMedium(c, vWp) + vec3(.7, 1., 1.) * sonar(vWp, 0.).g * 2.); // (the sonar's ring, whitened: the water is bright here)
}`;
// seen from above: the sky mirrored by Fresnel, sun glitter; what lies under it is drawn by the terrain itself
const F_SURF_ABOVE = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp;
void main() {
  vec3 v = vWp - uCam; float d = length(v); vec3 V = v / d;
  float fl = ss(900., 80., d);
  vec2 s = (texture(uWaterTex, vWp.xz / 13.).ba + texture(uWaterTex, vWp.zx / 4.7 + .2).ba * .7) * fl + texture(uWaterTex, vWp.xz / 97. + .6).ba * 1.2 * ss(6000., 300., d);
  vec3 n = normalize(vec3(-s.x * .55, 1., -s.y * .55));
  vec3 R = reflect(V, n); R.y = abs(R.y) + .02; R = normalize(R);
  float F = .025 + .975 * pow(max(1. - max(dot(-V, n), 0.), 0.), 5.);
  vec3 c = skyCol(R) * .85;
  float gl = max(dot(R, uSun), 0.);
  c += vec3(1., .93, .8) * LK * (pow(gl, 500.) * 30. + pow(gl, 60.) * .6);
  float sr = sonar(vWp, 0.).g * 2.2; // (the sonar's ring on the water, from the boat or the air just above)
  vec3 o = applyMedium(c, vWp) + vec3(.7, 1., 1.) * sr;
  fragColor = vec4(min(o, vec3(40.)), sat(F + pow(gl, 500.) + sr));
}`;

// ---------------------------------------------------------------- kelp blades (leaves in columns)
const KELP_B = 320; // side of the square of slots that wraps around the player
const V_LEAF = /* glsl */`
${GLSL_COMMON}
in vec2 lv;
in vec4 lA, lB, lC;
in vec4 iCol;   // the column: x, ground y, z, height
in vec2 iRot;   // its turn about the vertical (cos, sin)
out vec3 vWp; out vec3 vN; out vec2 vUv;
flat out vec3 vCol; flat out vec4 vPr; flat out vec2 vSd; flat out vec3 vSpc; flat out float vShade;
vec2 sway(vec2 p, float h, float t) {
  float ph = dot(p, vec2(.031, .017));
  float a = .024 * pow(max(h, 0.), 1.25);
  return a * (vec2(sin(t * .5 + ph + h * .09), cos(t * .37 + ph * 1.3 + h * .07)) + .35 * vec2(sin(t * 1.3 + ph * 3. + h * .3), cos(t * 1.1 + ph * 2. + h * .23)));
}
float shape2(float v) { return sin(3.14159 * sat(v)); }
vec3 pal(float h) {
  if (h < .3) return vec3(1., .62, .08);
  if (h < .6) return vec3(.12, 1., .22);
  if (h < .8) return vec3(.2, .85, 1.);
  return vec3(1., .3, .8);
}
void main() {
  vec4 cd = iCol;
  float H = cd.w;
  vec4 iA = lA, iB = lB, iC = lC;
  iA.xz = vec2(iRot.x * lA.x - iRot.y * lA.z, iRot.y * lA.x + iRot.x * lA.z);
  iB.x += atan(iRot.y, iRot.x);
  int ty = int(iC.x + .5);
  float hA = iA.y * H;
  vec3 base = vec3(cd.x + iA.x, cd.y + hA - .3, cd.z + iA.z);
  float cdist = distance(base, uCam);
  float u = lv.x, v = sin(lv.y * 1.5708);
  float s1 = iC.y, s2 = iC.z, t = uTime;
  float len = ty == 1 ? iA.w * H : iA.w;
  float cy = cos(iB.x), sy = sin(iB.x), ct = cos(iB.y), st = sin(iB.y);
  vec3 d = vec3(st * cy, ct, st * sy), pe = vec3(ct * cy, -st, ct * sy), sd = vec3(-sy, 0., cy);
  // per type: x sparkle prob, y translucency, z iridescence, w emissive
  vec3 col = vec3(0.); vec4 pr = vec4(0.); vec3 spc = vec3(0.); vec2 shp = vec2(.75, .7); float wav = 1., fls = 1.;
  float hsel = hs(s1 * 13.7 + s2 * 71.3);
  if (ty == 0) { col = mix(vec3(.11, .125, .022), vec3(.04, .10, .04), s1); col = mix(col, vec3(.25, .17, .025), step(.72, s2)); pr = vec4(.24, .9, 0., 0.); spc = pal(hsel * .72); shp = vec2(.5, .32); wav = 1.9; }
  else if (ty == 1) { col = vec3(.10, .11, .035); pr = vec4(0., .2, 0., 0.); shp = vec2(.05, .1); wav = .3; fls = .3; }
  else if (ty == 2) { col = mix(vec3(.05, .20, .16), vec3(.12, .26, .22), s1); col = mix(col, vec3(.30, .14, .24), step(.85, s2)); pr = vec4(.05, 1.0, .25, 0.); spc = vec3(.6, 1., .9); shp = vec2(.45, .35); wav = 2.2; }
  else if (ty == 3) { col = mix(vec3(.02, .05, .065), vec3(.05, .03, .08), s1); col = mix(col, vec3(.09, .03, .09), step(.8, s2)); pr = vec4(.2, .85, .55, .02); spc = mix(vec3(.5, .35, 1.), vec3(.2, 1., .7), step(.6, hsel)); shp = vec2(.7, .6); wav = 2.4; }
  else if (ty == 4) { col = mix(vec3(.30, .15, .02), vec3(.42, .25, .04), s1); pr = vec4(.2, 1., .1, 0.); spc = vec3(1., .85, .5); shp = vec2(.5, .4); wav = 1.8; }
  else if (ty == 5) { col = mix(vec3(.85, .05, .40), vec3(.60, .10, .80), step(.7, s1)); col = mix(col, vec3(.95, .25, .55), step(.75, s2)); pr = vec4(.22, .8, 0., .30); spc = vec3(1., .35, .8); shp = vec2(.6, .6); fls = 2.; }
  else if (ty == 6) { col = mix(vec3(.80, .16, .16), vec3(.92, .36, .42), s1); pr = vec4(.06, 1., 0., .10); spc = vec3(1., .5, .5); shp = vec2(.4, .3); wav = 2.; }
  else { col = mix(vec3(.05, .40, .36), vec3(.10, .52, .58), s1); pr = vec4(.1, .9, .2, .04); spc = vec3(.3, 1., .9); shp = vec2(.6, .5); }
  if (ty == 0 || ty == 4) col *= vec3(1.55, 1.7, 1.25); // brighter, greener-gold kelp leaves, as in Abyssal Garden's forests // sea pass
  pr.x = step(hs(s1 * 91.7 + s2 * 37.1 + iB.x), pr.x);
  float k = (iC.w - .3) * 2.0 + sin(t * (.8 + s1) * fls + s2 * 40. + hA * .25) * .10 * fls;
  float wph = v * (3. + 5. * s2) + s1 * 30. + t * 1.1;
  float wv = sin(wph) * .12 * wav;
  float kq = k * 1.7; float ka = abs(kq) < .06 ? .06 : kq;
  float sK = sin(ka * v), cK = cos(ka * v);
  vec3 c = base + len * (d * (sK / ka) + pe * ((1. - cK) / ka + wv * v));
  float sl = sK + wv + cos(wph) * .10 * wav * v * (3. + 5. * s2);
  vec3 N = normalize(pe * cK - d * sl), T0 = normalize(d * cK + pe * sl);
  float tw = (s1 - .5) * 2.4 * v + sin(t * .9 + s2 * 20.) * .25 * v;
  vec3 S = sd * cos(tw) + N * sin(tw), N2 = N * cos(tw) - sd * sin(tw);
  float shape = pow(max(sin(3.14159 * pow(v, shp.x)), 0.), shp.y);
  float far = 150. * uDet;
  float nearK = 1. - ss(26., 40., cdist);
  float farK = (1. - ss(far * .8, far, cdist)) * ss(.6, 2.2, distance(c, uCam)) * ss(len * 1.1 + .5, len * 2.2 + 1.2, distance(base + d * (len * .5), uCam));
  float ruf = sin(v * 10. + s2 * 30. + t * .6) * iB.z * .36 * u * shape2(v) * nearK;
  vec3 p = c + S * (u * farK * (ty == 1 ? max(iB.z * .5, .09) * shape : iB.z * .5 * shape));
  p += N2 * ruf;
  vec2 sw = sway(base.xz, hA + (p.y - base.y), t);
  p.xz += sw;
  // the duck parts the plants and drags them along
  vec3 dv = p - uDuck.xyz; float dq = length(dv);
  float push = ss(3.2 * uDuck.w, .3, dq) * (ty == 1 ? .35 : 1.);
  p += (dv / max(dq, .05)) * push * (.5 + .9 * v) * uDuck.w + uDuckVel * (.035 * push * v);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  vWp = p; vN = normalize(N2 + S * u * .55 - T0 * cos(v * 10. + s2 * 30. + t * .6) * u * .7 * nearK); vUv = vec2(u, v);
  vCol = col; vPr = pr; vSd = vec2(s1, s2); vSpc = spc;
  vShade = mix(.42, 1., ss(.15, .95, iA.y));
}`;
const F_LEAF = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec2 vUv;
flat in vec3 vCol; flat in vec4 vPr; flat in vec2 vSd; flat in vec3 vSpc; flat in float vShade;
void main() {
  float dist = length(vWp - uCam);
  // a leaf right in front of the lens dissolves instead of blacking out the view
  if (dist < 2.4 && ign(gl_FragCoord.xy) > (dist - .7) / 1.7) discard;
  float ca = caus2(vWp, dist);
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 V = normalize(uCam - vWp), L = uSun;
  vec4 lt = texture(uDetailTex, vec2(vUv.x * .13 + vSd.x * 3.7, vUv.y * .8 + vSd.y * 5.3));
  vec3 E = sunE(vWp.y) * vShade;
  float ndl = dot(n, L);
  vec3 alb = vCol * (.72 + .28 * ss(0., .25, abs(vUv.x))) * mix(.5, 1.12, vUv.y) * (1. - .45 * ss(30., 8., dist) * ss(.6, 1., sin(vUv.y * 40. - abs(vUv.x) * 7. + vSd.x * 40.))) * (.58 + .42 * ss(0., .13, abs(vUv.x))) * (.5 + 1.0 * lt.b) * (.65 + .7 * lt.a);
  float ndv = sat(dot(n, V));
  vec3 ir = .5 + .5 * cos(TAU * (vec3(0., .33, .67) + ndv * 1.1 + vSd.x * .22 + vUv.y * .5 + .55));
  alb = mix(alb, alb * .5 + ir * vec3(.15, .13, .30), vPr.z * (1. - ndv) * .8);
  float tr = (max(-ndl, 0.) * .85 + .15) * vPr.y;
  vec3 trc = alb * mix(vec3(1.), vec3(1.5, 1.4, .75), sat(vPr.y) * (1. - vPr.z));
  float aov = mix(.4, 1., vUv.y) * vShade;
  vec3 am = (amb(vWp, n, 1.) + amb(vWp, -n, 1.) * vPr.y * .55 * vec3(1.1, 1.15, .7) + sideLight(vWp, n, vShade) * .6) * (.3 + .7 * aov);
  vec3 c = E * (.1 + ca * 1.15) * (alb * max(ndl, 0.) + trc * tr) + alb * am;
  vec3 H = normalize(V + L);
  c += E * (pow(sat(dot(n, H)), 40.) * (.45 + ir * vPr.z * 2.) + pow(sat(dot(n, H)), 9.) * .07) + am * ir * vPr.z * pow(1. - ndv, 3.) * 1.5;
  c += E * trc * vPr.y * pow(sat(dot(-V, L)), 3.) * 1.2;
  c += alb * vPr.w * (.5 + 3. * dot(am + E * .3, vec3(.1, .5, .5)));
  // sparkle: whole-leaf glints that twinkle slowly
  float tw = pow(.5 + .5 * sin(uTime * (.5 + vSd.y * 1.4) + vSd.x * 90.), 5.);
  float m = ss(.2, .0, abs(vUv.y - (.35 + .45 * vSd.y))) * max(1. - vUv.x * vUv.x, 0.);
  float lit = .35 + E.g * 1.2;
  c += vSpc * vPr.x * (.1 + tw) * m * lit * .6;
  fragColor = fin(applyMedium(c, vWp));
}`;

// ---------------------------------------------------------------- drifting particles (additive), streaked by speed
const V_SNOW = /* glsl */`
${GLSL_COMMON}
in vec4 iP;
uniform vec3 uCR, uCU;
uniform vec3 uCamVel;
out vec2 vUv; flat out vec4 vPr; out vec3 vWp;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.; float t = uTime;
  float B = 44.;
  vec3 p = iP.xyz * B + vec3(t * .22, t * .05, t * .13) + .5 * vec3(sin(t * .3 + iP.x * 60.), sin(t * .23 + iP.y * 50.), cos(t * .27 + iP.z * 70.));
  p = uCam + (fract((p - uCam) / B + .5) - .5) * B;
  float d = length(p - uCam);
  float sz = .014 + .07 * iP.w * iP.w * iP.w; // sea pass (bigger, softer specks close by)
  vec3 r = normalize(uCR), up = normalize(uCU);
  float sp = length(uCamVel);
  // at speed each speck becomes a thin streak along the way the water rushes past (same light, spread out)
  float st = .02 * ss(6., 30., sp) * sp;
  float wd = max(sz, d * .0014); // sea pass (about a pixel: a far speck grows and dims, never flickers)
  vec3 w = p + (r * q.x + up * q.y) * wd - normalize(uCamVel + vec3(1e-4)) * ((q.y * .5 + .5) * st);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); vUv = q; vWp = p;
  float fade = ss(B * .5, B * .32, d) * ss(.8, 2.6, d) * min(1., sz / (d * .0014)) * ss(-.3, -1.5, p.y); // sea pass
  float bm = .7 + 3.2 * ss(.8, 1., textureLod(uWaterTex, cuv(p) / 4.1, 0.).r); // sea pass: brighter where it drifts through a caustic beam
  float tw = .6 + .4 * sin(t * (1. + iP.w * 2.) + iP.x * 100.);
  vPr = vec4(fade * tw * (1. + 2.5 * ss(10., 40., sp)) / (1. + st / (wd * 6.)), bm, iP.w, d); // sea pass
}`;
const F_SNOW = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vUv; flat in vec4 vPr; in vec3 vWp;
void main() {
  float r = length(vUv);
  float m = ss(1., .2, r);
  vec3 c = (sunE(vWp.y) * vPr.y * .8 + amb(vWp, vec3(0., 1., 0.), 1.) * .3) * mix(vec3(1.), vec3(.7, 1., .9), vPr.z) * 2.; // sea pass
  fragColor = vec4(min(max(c * m * m * vPr.x * exp(-SIG.g * vPr.w), vec3(0.)), vec3(8.)), 0.);
}`;

export function createSea(ctx) {
  const { Q, scene } = ctx;
  const group = new THREE.Group(); scene.add(group);
  const camU = { uCR: { value: new THREE.Vector3() }, uCU: { value: new THREE.Vector3() }, uCF: { value: new THREE.Vector3() }, uCamVel: { value: new THREE.Vector3() } };

  // ---- backdrop
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const dome = new THREE.Mesh(tri, worldMaterial({ vert: V_DOME, frag: F_DOME, uniforms: camU, depthTest: false, depthWrite: false }));
  dome.frustumCulled = false; dome.renderOrder = -100; group.add(dome);

  const M = Q.soft ? 48 : Q.tier > 1 ? 96 : Q.tier ? 128 : 160, S0 = Q.tier > 1 ? 1.5 : 1.25, NL = 12;
  const gFull = clipmapGeometry(M, false), gRing = clipmapGeometry(M, true);
  // the lowest rungs of Auto (draw distance 0.5 or less, 30 % of the pixels or fewer) draw every level with half the
  // grid: each level keeps its cells and reaches half as far (from higher up, the finest level drawn is the next one),
  // and the twelve still reach the 82 km the full grid draws. No rung touched the terrain before: its vertices, worked
  // out in the shader, were half of the GPU time left at the lowest rung on the Earth (0.31 of 0.54 ms at home, a
  // phone's picture at rung 12 on a fast Mac)
  const MC = M / 2; let gFullC = null, gRingC = null;
  const levels = [], uPit = { value: new THREE.Vector3(PIT.x, PIT.z, PIT.top) };
  for (let l = 0; l < NL; l++) {
    const m = worldMaterial({ vert: V_TERRAIN, frag: F_TERRAIN, uniforms: { uPit, uLevel: { value: new THREE.Vector4(S0 * 2 ** l, 0, 0, M / 2) } }, defines: Q.tier < 2 ? { FLORA: 1 } : {} }); // sea pass: the plants' patches on the floor, not on Low
    const mesh = new THREE.Mesh(l ? gRing : gFull, m); mesh.frustumCulled = false; mesh.renderOrder = -50 + l;
    group.add(mesh); levels.push(mesh);
  }

  // ---- the pit's glow
  const pitGeo = new THREE.CylinderGeometry(PIT.r1 - 1, PIT.r1 - 5, PIT_H0 + PIT_H1, 40, 10, true).translate(0, (PIT_H1 - PIT_H0) / 2, 0);
  const pitGlow = new THREE.Mesh(pitGeo, worldMaterial({ vert: V_PITGLOW, frag: F_PITGLOW, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  pitGlow.position.set(PIT.x, PIT.top, PIT.z); pitGlow.renderOrder = 14; group.add(pitGlow);

  // ---- water surface
  const surfGeo = new THREE.PlaneGeometry(2, 2, 1, 1); surfGeo.rotateX(-PI / 2);
  const surfBelow = new THREE.Mesh(surfGeo, worldMaterial({ vert: V_SURF, frag: F_SURF_BELOW, side: THREE.DoubleSide }));
  const surfAbove = new THREE.Mesh(surfGeo, worldMaterial({ vert: V_SURF, frag: F_SURF_ABOVE, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
  surfBelow.scale.setScalar(1500); surfAbove.scale.setScalar(60000);
  surfBelow.frustumCulled = surfAbove.frustumCulled = false; surfAbove.renderOrder = 10;
  group.add(surfBelow, surfAbove);

  // ---- kelp: columns live in slots laid out on a square that wraps around the player. A column is one mesh
  // (all its leaves), drawn once per column that is alive, in view and in range, at one of three levels of detail.
  const NSLOT = Q.tier > 1 ? 700 : Q.tier ? 1100 : 1800, PER = Q.tier > 1 ? 110 : Q.tier ? 220 : 460, FAT = Q.tier > 1 ? 1.9 : Q.tier ? 1.55 : 1.25;
  const NVAR = 4, STEMS = 7, HREF = 28;
  const slotXZ = new Float32Array(NSLOT * 2), slotCell = new Int32Array(NSLOT * 2).fill(1 << 30), slotSeed = new Float32Array(NSLOT * 2);
  const colData = new Float32Array(NSLOT * 4); // x, ground y, z, height (0 = no column here)
  rseed(1);
  // jittered grid so that columns never stand in each other
  { const n = Math.ceil(Math.sqrt(NSLOT)), c = KELP_B / n; for (let i = 0; i < NSLOT; i++) { slotXZ[i * 2] = ((i % n) + rr(0.15, 0.85)) * c; slotXZ[i * 2 + 1] = (floor(i / n) + rr(0.15, 0.85)) * c; slotSeed[i * 2] = rnd(); slotSeed[i * 2 + 1] = rnd(); } }
  // one kelp column (after Abyssal Garden's column()): 2-4 twisting strands with stem segments, leaves all the way up
  const template = () => {
    const L = [];
    const strands = 2 + (rnd() < 0.6) + (rnd() < 0.3 && Q.tier < 2), ph = rnd() * TAU, tw = rr(0.1, 0.28), sr = rr(0.2, 0.55), sc = rr(0.75, 1.25);
    const la = rnd() * TAU, lm = rr(0, 0.11), kind = rnd() < 0.3 ? 1 : rnd() < 0.1 ? 2 : 0;
    const stem = (s, t) => { const h = t * HREF, a = ph + s * TAU / strands + h * tw, r = sr * (1 - 0.6 * t), ln = lm * h * t; return [cos(a) * r + cos(la) * ln, sin(a) * r + sin(la) * ln, a]; };
    for (let s = 0; s < strands; s++) for (let k = 0; k < STEMS; k++) {
      const t = k / STEMS, p = stem(s, t);
      L.push([p[0], t, p[1], 1.3 / STEMS, p[2] + PI / 2, 0.1, 0.17 * FAT, 0, 1, rnd(), rnd(), 0.3]);
    }
    for (let n = 0; n < PER; n++) {
      const t = pow(rnd(), 0.9), p = stem((rnd() * strands) | 0, t);
      const len = ((0.55 + 0.75 * rnd() * rnd()) * (1 - 0.5 * t * t) * sc + 0.25) * (kind === 1 ? 1.25 : 1.15) * FAT;
      const tilt = mix(rr(0.4, 1.0), rr(0.15, 0.45), t);
      const type = kind === 1 ? (rnd() < 0.8 ? 3 : 4) : kind === 2 ? (rnd() < 0.5 ? 4 : 0) : 0;
      L.push([p[0], t, p[1], len, rnd() * TAU, tilt, len * (kind === 1 ? rr(0.09, 0.13) : rr(0.15, 0.21)) + 0.03, 0, type, rnd(), rnd(), rr(0.38, 0.95)]);
    }
    return L;
  };
  // a template as one geometry: `rows` cross-sections per leaf, keeping every `skip`-th leaf (made wider)
  const columnGeo = (L, rows, skip) => {
    const lv = [], A = [], B = [], C = [], idx = []; let nv = 0;
    for (let i = 0; i < L.length; i++) {
      const l = L[i]; if (l[8] !== 1 && i % skip) continue;
      const wide = l[8] !== 1 && skip > 1 ? 1.45 : 1;
      for (let r = 0; r < rows; r++) for (const u of [-1, 1]) { lv.push(u, r / (rows - 1)); A.push(l[0], l[1], l[2], l[3] * (wide > 1 ? 1.15 : 1)); B.push(l[4], l[5], l[6] * wide, l[7]); C.push(l[8], l[9], l[10], l[11]); }
      for (let r = 0; r < rows - 1; r++) { const a = nv + r * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      nv += rows * 2;
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    g.setAttribute('lv', new THREE.BufferAttribute(new Float32Array(lv), 2));
    g.setAttribute('lA', new THREE.BufferAttribute(new Float32Array(A), 4));
    g.setAttribute('lB', new THREE.BufferAttribute(new Float32Array(B), 4));
    g.setAttribute('lC', new THREE.BufferAttribute(new Float32Array(C), 4));
    g.setIndex(nv < 65536 ? new THREE.BufferAttribute(new Uint16Array(idx), 1) : new THREE.BufferAttribute(new Uint32Array(idx), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    return g;
  };
  // levels of detail: [rows per leaf, keep every n-th leaf, from metres, to metres]
  const LODS = Q.tier > 1 ? [[4, 1, 0, 24], [3, 2, 24, 160]] : Q.tier ? [[6, 1, 0, 26], [4, 1, 26, 60], [3, 2, 60, 160]] : [[8, 1, 0, 30], [5, 1, 30, 70], [3, 2, 70, 160]];
  const leafMaterial = worldMaterial({ vert: V_LEAF, frag: F_LEAF, side: THREE.DoubleSide });
  const kelp = []; // one draw per (variant, lod)
  const CAP = Math.ceil(NSLOT / NVAR) + 1;
  for (let v = 0; v < NVAR; v++) {
    const L = template();
    for (let l = 0; l < LODS.length; l++) {
      const g = columnGeo(L, LODS[l][0], LODS[l][1]);
      const col = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4), rot = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 2), 2);
      col.setUsage(THREE.DynamicDrawUsage); rot.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('iCol', col); g.setAttribute('iRot', rot); g.instanceCount = 0;
      const m = new THREE.Mesh(g, leafMaterial); m.frustumCulled = false; group.add(m);
      kelp.push({ mesh: m, g, col, rot, n: 0, v, l, tris: g.index.count / 3 });
    }
  }
  const nLeaf = (STEMS * 3 + PER) * NSLOT;

  // which column stands in a slot at its current wrapped place (recomputed only when the slot wraps)
  function updateSlots(cx, cz) {
    for (let i = 0; i < NSLOT; i++) {
      const bx = slotXZ[i * 2], bz = slotXZ[i * 2 + 1];
      const kx = floor((cx - bx) / KELP_B + 0.5), kz = floor((cz - bz) / KELP_B + 0.5);
      if (kx === slotCell[i * 2] && kz === slotCell[i * 2 + 1]) continue;
      slotCell[i * 2] = kx; slotCell[i * 2 + 1] = kz;
      const x = bx + kx * KELP_B, z = bz + kz * KELP_B;
      const y = terrain(x, z), slope = hypot(TO[1], TO[2]);
      const dens = kelpDensity(x, z), u = ihash(kx * 31 + i, kz * 17 + i * 7, 5);
      let H = 0;
      if (u < dens * 1.15 && slope < 0.75 && TO[3] < 0.2 && TO[4] < 0.02 && y < -16) H = min(-y - 2 - 5 * slotSeed[i * 2], 15 + 25 * slotSeed[i * 2 + 1]);
      colData[i * 4] = x; colData[i * 4 + 1] = y; colData[i * 4 + 2] = z; colData[i * 4 + 3] = H;
    }
  }
  // sea pass: a top-down map of the kelp round the camera (r how much a column covers, g its top), redrawn when the
  // camera has moved 12 m: the light shafts get dark lanes and the floor dappled shade (shaderlib.js kelpShade)
  const KS_N = Q.tier > 1 ? 64 : 128, KS_W = 128, ksData = new Uint8Array(KS_N * KS_N * 2);
  const ksTex = new THREE.DataTexture(ksData, KS_N, KS_N, THREE.RGFormat, THREE.UnsignedByteType);
  ksTex.magFilter = ksTex.minFilter = THREE.LinearFilter; ksTex.needsUpdate = true; G.uKelpSh.value = ksTex;
  let ksX = 1e9, ksZ = 1e9;
  function updateShade(cx, cz) {
    if (Math.abs(cx - ksX) < 12 && Math.abs(cz - ksZ) < 12) return;
    ksX = Math.round(cx); ksZ = Math.round(cz); ksData.fill(0);
    const tx = KS_N / KS_W, x0 = ksX - KS_W / 2, z0 = ksZ - KS_W / 2, R = 2.4 * tx;
    for (let i = 0; i < NSLOT; i++) {
      const H = colData[i * 4 + 3]; if (H <= 0) continue;
      const u = (colData[i * 4] - x0) * tx, v = (colData[i * 4 + 2] - z0) * tx;
      if (u < -R || v < -R || u > KS_N + R || v > KS_N + R) continue;
      const tb = max(1, min(255, ((colData[i * 4 + 1] + H + 64) / 64 * 255) | 0));
      for (let y = max(0, floor(v - R)); y <= min(KS_N - 1, floor(v + R)); y++) for (let x = max(0, floor(u - R)); x <= min(KS_N - 1, floor(u + R)); x++) {
        const d = hypot(x + 0.5 - u, y + 0.5 - v) / R; if (d >= 1) continue;
        const k = (y * KS_N + x) * 2, c = ((1 - d * d) * 255) | 0;
        if (c > ksData[k]) ksData[k] = c; if (tb > ksData[k + 1]) ksData[k + 1] = tb;
      }
    }
    ksTex.needsUpdate = true; G.uKelpShO.value.set(x0, z0, 1 / KS_W, 1);
  }
  // fills the instance lists: every living column in view goes to the list of its variant and distance
  let kelpTris = 0, kelpCols = 0;
  function fillKelp(camera) {
    const cp = camera.position, me = camera.matrixWorld.elements, fx = -me[8], fy = -me[9], fz = -me[10];
    const far = 150 * G.uDet.value + 6, nl = LODS.length;
    for (const k of kelp) k.n = 0;
    for (let i = 0; i < NSLOT; i++) {
      const H = colData[i * 4 + 3]; if (H <= 0) continue;
      const x = colData[i * 4], y = colData[i * 4 + 1], z = colData[i * 4 + 2];
      const dx = x - cp.x, dz = z - cp.z, d2 = dx * dx + dz * dz;
      if (d2 > far * far) continue;
      // behind the camera (a column is a tall thing: test its foot and its top against the view direction)
      const d = Math.sqrt(d2), a = dx * fx + dz * fz, t0 = a + (y - cp.y) * fy, t1 = a + (y + H - cp.y) * fy;
      if (t0 < -8 && t1 < -8) continue;
      let l = 0; while (l < nl - 1 && d >= LODS[l][3]) l++;
      const k = kelp[(i % NVAR) * nl + l], n = k.n++, an = slotSeed[i * 2] * TAU;
      k.col.array[n * 4] = x; k.col.array[n * 4 + 1] = y; k.col.array[n * 4 + 2] = z; k.col.array[n * 4 + 3] = H;
      k.rot.array[n * 2] = cos(an); k.rot.array[n * 2 + 1] = sin(an);
    }
    kelpTris = 0; kelpCols = 0;
    for (const k of kelp) {
      k.g.instanceCount = k.n; k.mesh.visible = k.n > 0; kelpTris += k.n * k.tris; kelpCols += k.n;
      if (k.n) { k.col.clearUpdateRanges(); k.col.addUpdateRange(0, k.n * 4); k.col.needsUpdate = true; k.rot.clearUpdateRanges(); k.rot.addUpdateRange(0, k.n * 2); k.rot.needsUpdate = true; }
    }
  }

  // ---- drifting particles
  const NSNOW = Q.tier > 1 ? 1800 : Q.tier ? 4500 : 9000; // sea pass (Abyssal Garden's own count on High)
  const sp = new Float32Array(NSNOW * 4); rseed(9); for (let i = 0; i < sp.length; i++) sp[i] = rnd();
  const snowGeo = new THREE.InstancedBufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  snowGeo.setIndex([0, 1, 2, 1, 3, 2]);
  snowGeo.setAttribute('iP', new THREE.InstancedBufferAttribute(sp, 4));
  snowGeo.instanceCount = NSNOW; snowGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const snow = new THREE.Mesh(snowGeo, worldMaterial({ vert: V_SNOW, frag: F_SNOW, uniforms: camU, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  snow.frustumCulled = false; snow.renderOrder = 20; group.add(snow);

  const e = new THREE.Vector3();
  function update(dt, camera, camVel) {
    const cp = camera.position, under = cp.y < 0;
    const me = camera.matrixWorld.elements, th = Math.tan(camera.fov * PI / 360);
    camU.uCR.value.set(me[0], me[1], me[2]).multiplyScalar(th * camera.aspect);
    camU.uCU.value.set(me[4], me[5], me[6]).multiplyScalar(th);
    camU.uCF.value.set(-me[8], -me[9], -me[10]);
    camU.uCamVel.value.copy(camVel);
    // clipmap levels: under water the fog ends the view early, so only the near levels are drawn; from high above
    // the finest levels are dropped and the first one drawn fills its middle
    const reach = under ? G.uFar.value * 1.05 : 60000;
    const alt = cp.y - terrain(cp.x, cp.z);
    const coarse = !Q.soft && G.uDet.value <= 0.5, Mn = coarse ? MC : M;
    if (coarse && !gFullC) { gFullC = clipmapGeometry(MC, false); gRingC = clipmapGeometry(MC, true); }
    const first = under ? 0 : max(0, min(NL - 4, floor(Math.log2(max(alt, 1) / (Mn * S0 * 0.35)))));
    for (let l = 0; l < NL; l++) {
      const s = S0 * 2 ** l, mesh = levels[l], u = mesh.material.uniforms.uLevel.value;
      const inner = l > first ? (Mn / 4 - 2) * s : 0;
      mesh.visible = l >= first && inner < reach;
      mesh.geometry = l === first ? (coarse ? gFullC : gFull) : (coarse ? gRingC : gRing);
      u.y = Math.round(cp.x / (2 * s)) * 2 * s; u.z = Math.round(cp.z / (2 * s)) * 2 * s; u.w = Mn / 2;
    }
    surfBelow.visible = under; surfAbove.visible = !under;
    snow.visible = under; pitGlow.visible = under && hypot(cp.x - PIT.x, cp.z - PIT.z) < 260;
    if (cp.y < 30) { updateSlots(cp.x, cp.z); fillKelp(camera); updateShade(cp.x, cp.z); /* sea pass */ } else for (const k of kelp) k.mesh.visible = false;
  }
  return { group, update, camU, stats: () => ({ nLeaf, NSLOT, kelpTris, kelpCols, levels: NL, M }) };
}

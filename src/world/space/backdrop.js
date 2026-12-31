import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { TERRAIN_GLSL } from '../terrain.js';
import { OUT, SPACE_GLSL } from './common.js';

const VERT = /* glsl */`
${GLSL_COMMON}
uniform vec3 uCR, uCU, uCF;
out vec3 vRay;
void main() { vec2 p = vec2(float(gl_VertexID & 1) * 4. - 1., float(gl_VertexID >> 1) * 4. - 1.); vRay = uCF + uCR * p.x + uCU * p.y; gl_Position = vec4(p, 1., 1.); }`;

const FRAG = /* glsl */`
${GLSL_COMMON}${TERRAIN_GLSL}${SPACE_GLSL}${OUT}
in vec3 vRay;
const mat2 M1 = mat2(.8, .6, -.6, .8), M2 = mat2(.28, .96, -.96, .28);
// the galaxy's plane
const vec3 GN = vec3(.3906, .5208, .7591), GU = vec3(.8885, 0., -.4590), GV = vec3(-.2390, .8537, -.4627);

// clouds: where the weather is (big, smooth), then billows and puffs inside it (q in thousands of km)
float cloudD(vec2 q) {
  float cov = texture(uMap, q * 1.7 + vec2(uTime * 2e-5, .21)).g;
  float bil = texture(uMap, M1 * q * 6.1 + .37).b * .62 + texture(uMap, M2 * q * 21. - vec2(.11, uTime * 7e-5)).b * .38;
  return ss(.40, .72, cov) * (.30 + .9 * bil) + (cov - .5) * .25;
}

// the game's deep sea colour (shaderlib's seaDeep), with the sun given in the same axes as the ray
vec3 seaU(vec3 r, vec3 sun) {
  r = normalize(vec3(r.x, min(r.y, -.05) * 1.33, r.z));
  vec3 a = SIG - KD * r.y, I = (1. - exp(-a * 400.)) / a;
  float mu = max(dot(r, sun), 0.), m2 = mu * mu;
  return WCOL * SIG * I * (1.22 + .3 * m2 * m2) * 2.6;
}
// what is in the sky once the air is gone: the sun, the galaxy (ray and sun in the universe's axes)
vec3 spaceSky(vec3 rd, vec3 uSun) {
  float mu = max(dot(rd, uSun), 0.);
  vec3 c = vec3(1., .93, .82) * (ss(.99988, .99996, mu) * 40. + pow(mu, 3000.) * 5. + pow(mu, 300.) * .55 + pow(mu, 24.) * .06);
  vec3 su = normalize(cross(uSun, vec3(0., 0., 1.))), sv = cross(uSun, su);
  float a = atan(dot(rd, sv), dot(rd, su));
  c += vec3(1., .86, .62) * (pow(abs(cos(a * 3.)), 90.) * pow(mu, 120.) * .9 + pow(abs(sin(a * 3.)), 300.) * pow(mu, 400.) * .6);
  c *= uSp.z;
  float lat = dot(rd, GN), lon = atan(dot(rd, GV), dot(rd, GU)) / TAU;
  vec2 gu = vec2(lon * 4., lat * 1.2);
  vec4 n1 = textureLod(uMap, gu, 1.), n2 = textureLod(uMap, gu * 3. + .4, 0.);
  float band = exp(-lat * lat * 13.);
  float lane = ss(.42, .62, n1.b * .55 + n2.g * .45) * exp(-lat * lat * 70.);
  float glow = band * (.25 + 1.1 * n1.r * n2.a) * (1. - .8 * lane);
  vec3 g = vec3(.34, .42, .74) * glow * .16 + vec3(.95, .62, .45) * band * band * n2.r * (1. - lane) * .035;
  g += vec3(.60, .13, .42) * pow(ss(.56, .9, n1.g), 2.) * (.25 + band) * .07 + vec3(.06, .36, .42) * pow(ss(.6, .92, n1.a), 2.) * .05;
  return c + g * ss(.3, 1., uSp.z);
}

void main() {
  // The Earth lies under the camera along the universe's -y, whatever way the game's axes are turned (on a
  // moon, +y is that moon's up): the ray and the sun are taken into the universe's axes, and the camera's
  // height and place over the Earth come from there too.
  vec4 fq = vec4(-uFQ.xyz, uFQ.w);
  vec3 rg = normalize(vRay), rd = qrot(fq, rg), sun = qrot(fq, uSun);
  // (the planet is lit by space's sun as drawn, uSun here: over the Earth that is the Earth's own sun where the duck is,
  // src/game/daynight.js, so from space its night side shows, with the towns' lights, away from the sun one sees)
  vec3 sunP = sun;
  float hk = uUcam.y * .001, R = planetR(), H = hk + R;
  float s2 = max(1. - rd.y * rd.y, 0.), b = H * sqrt(s2);
  float m = b - R;                                        // how far the ray passes above the ground, km (below 0: it hits)
  float down = step(rd.y, 0.);
  float edge = down * sat(.5 - m / max(fwidth(m), 1e-5)); // 1 inside the planet's disc
  // ---- the air seen edge-on: a thin bright line and a wider blue glow
  float mm = mix(hk, max(m, 0.), down), upk = max(rd.y, 0.);
  float g1 = exp(-mm / 9.) / (1. + 11. * upk), g2 = exp(-mm / 2.3) / (1. + 30. * upk);
  vec3 nl = normalize(vec3(-rd.y * rd.x, s2, -rd.y * rd.z) * down + vec3(0., 1. - down, 0.) + vec3(0., 1e-4, 0.));
  float lit = ss(-.3, .5, dot(nl, sunP));
  vec3 rim = (vec3(.10, .46, 1.55) * g1 + vec3(.85, 1.55, 2.1) * g2) * lit * uSp.z;
  { float tl = dot(nl, sunP); rim += vec3(1.2, .45, .16) * (g1 * .4 + g2) * exp(-tl * tl * 30.) * .5 * uSp.z; }   // (sunset colours in the air along the night's edge)
  // ---- outside the disc: sky things, and sky where the game painted flat sea
  // the game's sky has its bright horizon where a flat world ends; from up here the edge of the world lies lower,
  // so the sky is drawn again with its heights counted from the true edge (the sun's place hardly moves)
  vec3 sky = uSp.z > 0. ? spaceSky(rd, sun) : vec3(0.);
  vec4 o = vec4(sky + rim + skyDip(rg) * uSp.y, uSp.y);
  // ---- inside the disc
  float disc = max(R * R - b * b, 0.);
  float t = max(-H * rd.y - sqrt(disc), 0.);              // km to the ground
  vec3 pk = rd * t;
  vec3 n = normalize(vec3(pk.x, pk.y + H, pk.z));
  float cosv = max(dot(n, -rd), 0.), ndl = dot(n, sunP), day = ss(-.12, .30, ndl);
  // air between here and the ground, thicker towards the edge
  float hz = 1. - exp(-.055 / max(cosv, .035));
  vec3 hazeC = mix(vec3(.16, .60, 1.7), vec3(.85, 1.55, 2.1), hz * hz) * (.06 + .94 * day);
  vec4 pl = vec4(0.);
  if (uSp.x > 0.) {
    vec2 w = uEcam.xz + pk.xz * 1000.;                    // that place in the game's flat world, metres
    // The game's Earth repeats (it is 65.5 km around) while the planet is drawn 600 km wide. So the game's own
    // islands are shown only under the camera and round home, never as a grid; the lands of the planet's own are
    // fixed to the universe (uUcam), and make room for the game's sea under the camera only on the way down.
    float dH = distance(pk.xz * 1000., uHome.xz), dC = length(pk.xz) * 1000., low = 1. - ss(40., 110., hk);
    TerrainOut T = terrainD(w);
    // (low down they reach as far as the game draws them, so the hand-over matches; from high up, a patch under the duck)
    float ri = mix(250000., 30000., ss(50., 140., hk));
    float hS = mix(-46., T.h, max(uSp2.x * (1. - ss(ri * .5, ri, dC)), uHome.w * (1. - ss(9000., 24000., dH))));
    vec2 q = (uUcam.xz + pk.xz * 1000.) * 1e-6;
    vec4 fn = texture(uMap, M2 * q * 13. + .13);
    float kb = texture(uMap, q * 1.15 + .31).r * .62 + texture(uMap, M1 * q * 3.7 + .7).g * .28 + fn.a * .10;
    kb -= .3 * ss(150000., 60000., dC) * low;             // open ocean under the duck as it comes down
    float hB = (kb - .61) * 2600.;
    float h = max(hS, hB);
    // sea: the game's deep water, turquoise where it is shallow
    vec3 sea = seaU(vec3(sqrt(max(1. - cosv * cosv, 0.)), -cosv, 0.), sunP);
    float sh = ss(-36., -1., h);
    sea = mix(sea, vec3(.50, 1.9, 1.75), sh * sh * .8);
    vec3 E = SUNC * 2.4 * max(ndl, 0.);
    vec3 A = vec3(.80, 1.08, 1.45) * (.05 + .95 * day);
    float mott = fn.b;
    // (the game's islands read green right down to a thin pale shore from up here: the same on the planet)
    vec3 alb = mix(vec3(.74, .68, .48), mix(vec3(.15, .37, .085), vec3(.27, .42, .11), fn.g) * (.72 + .5 * mott), ss(.4, 2.6, h));
    alb = mix(alb, vec3(.33, .29, .25) * (.6 + .8 * mott), ss(150., 330., h + mott * 80.));
    alb = mix(alb, vec3(.90, .93, 1.), ss(430., 560., h + mott * 120.));
    vec3 land = alb * (E * .92 + A * .8);
    float isLand = ss(-.6, .6, h);
    // the sun on the water
    vec3 rf = reflect(rd, n); float sp = max(dot(rf, sunP), 0.);
    vec3 glint = vec3(1., .93, .8) * (pow(sp, 1400.) * 9. + pow(sp, 160.) * .55 + pow(sp, 16.) * .07);
    // far from home the open ocean runs deeper and bluer
    float deep = ss(.52, .30, kb) * mix(1., ss(60000., 200000., dC), low);
    sea *= mix(vec3(1.), vec3(.50, .66, .92), deep);
    vec3 c = mix(sea * (.06 + .94 * pow(max(ndl, 0.), .8)) + glint * (1. - sh * .5), land, isLand);
    // clouds, lit from the sun's side, and their shadows on what is below
    vec2 wq = q + (texture(uMap, q * 1.1 + .5).rg - .5) * .07;
    float open = .16 * ss(70000., 15000., dC) * low;      // a clear sky under the duck as it comes down
    float cd = cloudD(wq) - open;
    float cl = ss(.40, .62, cd);
#ifdef CLOUD_SHADE
    float cd2 = cloudD(wq + sunP.xz * 4.5e-3) - open;
    c *= 1. - .5 * ss(.40, .62, cd2);
    float thick = ss(.45, .95, cd), shade = sat((cd2 - cd) * 5. + .5);
#else
    float thick = ss(.45, .95, cd), shade = .5;
#endif
    vec3 cc = (E * (.50 + .24 * thick) * (1.12 - .5 * shade) + A * .55) * mix(vec3(1.), vec3(.93, .96, 1.), thick);
    c = mix(c, cc, cl * (.55 + .45 * thick));
    // the night side: the towns' lights, warm, in clusters along the land, dimmed under the clouds
    float nite = ss(.08, -.10, ndl);
    if (nite > 0.) {
      // regions where people live (tens of km), towns in them (a few km), their bright centres; most along the coasts
      float t1 = texture(uMap, q * 6. + .21).r, t2 = texture(uMap, M1 * q * 23. + .6).g, t3 = texture(uMap, M2 * q * 71. + .1).b;
      float coast = ss(-.4, 2., h) * (.4 + .6 * ss(420., 25., h));
      float town = ss(.38, .70, t1) * ss(.42, .74, t2), core = town * ss(.52, .80, t3);
      // the game's own islands under the duck and round home are lived on too: a few villages on them
      float near = max(uSp2.x * (1. - ss(ri * .3, ri * .8, dC)), uHome.w * (1. - ss(6000., 20000., dH)));
      town = max(town, near * ss(.6, .82, t3) * .7);
      // close by, single lights a few hundred metres apart; far away they melt into one glow
      float dots = ss(.56, .78, texture(uMap, M1 * q * 330. + .4).a), fine = mix(dots * 2.2, .5, ss(70., 240., t));
      c += vec3(1.9, 1.1, .42) * (town * 1.1 + core * 2.6) * fine * coast * nite * (1. - cl * .7);
    }
    // the line between day and night: a warm band where the sun is just setting
    c += vec3(1.3, .5, .2) * exp(-ndl * ndl * 160.) * (.10 + .25 * cl) * uSp.x;
    // home: rings of light running out from it
    float bt = dH * .001;
    float ringW = pow(.5 + .5 * sin(bt * 1.3 - uTime * 2.4), 8.) * exp(-bt * .045) * ss(.5, 4., bt);
    c += vec3(.55, 1., .45) * (ringW * 1.6 + exp(-bt * bt * .12) * 5.) * uSp2.y * uHome.w;
    c = mix(c, hazeC, hz);
    pl = vec4(c, 1.) * uSp.x;
  }
  // the air's veil over the game's own sea while the planet has not taken over yet
  float hv = hz * uSp.z * .9;
  vec4 inn = pl + (1. - pl.a) * vec4(hazeC * hv, hv);
  fragColor = mix(o, inn, edge);
  // ---- the silver veil: thin bright wisps at the very top of the air (31 km), the last thing between the duck
  // and space. It rushes up, the duck goes through it, and it is left behind as a sheen over the planet. Its
  // wisps fade where they are within a few km of the camera, so the picture changes smoothly as the duck goes
  // through (looking up, the sheet filled the view brightly to the last frame under it, then was gone at once).
  float vis = ss(13., 21., hk) * ss(78., 42., hk);
  if (vis > 0.) {
    const float HV = 31.;
    float RV = R + HV, bb = H * rd.y, dv = bb * bb - H * H + RV * RV;
    float below = step(hk, HV), tv = dv > 0. ? -bb + sqrt(dv) * (below * 2. - 1.) : -1.;
    if (tv > 0.) {
      vec2 wv = uUcam.xz * .001 + rd.xz * tv;               // that place of the veil, km (fixed to the universe)
      float bl = ss(-1.5, 1.5, HV - hk);                      // (under the sheet, eased over 3 km: no step as the duck goes through)
      float cosi = abs(H * rd.y + tv) / RV;                 // how squarely the ray meets the sheet
      // long streaks (about 6 km across, 25 km long) with fine ripples in them, thicker in some places than others
      float big = texture(uMap, wv * .004 + .3).r, f1 = texture(uMap, (M1 * wv) * vec2(.02, .005)).a;
      float f2 = texture(uMap, (M1 * wv) * vec2(.09, .02) + f1 * .12).b;
      float dn = (.15 + .85 * ss(.30, .66, big)) * (.02 + 4.4 * f1 * f1 * f1 * f2);
      float I = dn * min(1. / max(cosi, .1), 3.5) * exp(-tv / 240.) * ss(.3, 4.5, tv) * vis * mix(.45, 1., bl) * (1. - edge * bl);
      fragColor.rgb += vec3(.46, .76, 1.) * I * .30 * (.3 + .7 * ss(-.2, .4, sunP.y));
    }
  }
  fragColor.rgb = min(max(fragColor.rgb, vec3(0.)), vec3(40.));
}`;

export function createBackdrop({ Q, camU }, U, noise) {
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const mat = worldMaterial({
    vert: VERT, frag: FRAG, uniforms: { ...camU, ...U, uNoiseH: { value: noise } },
    defines: Q.tier < 2 ? { CLOUD_SHADE: 1 } : {},
    depthTest: false, depthWrite: false,
    // premultiplied "over", but sorted with the solid things: after the sea and islands, before the duck
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
  });
  const mesh = new THREE.Mesh(tri, mat); mesh.frustumCulled = false; mesh.renderOrder = -30;
  return { mesh };
}

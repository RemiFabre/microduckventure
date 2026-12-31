import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, DEPTH_GLSL, KM } from './common.js';
import { SURF_GLSL, lakeRadius } from './surface.js';
import { RIVER_GLSL, riverUniforms } from './rivers.js';
import { LAKE_GLSL } from './lakewater.js';

const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
// How thick the ring of rocks is at r km from the moon's centre (0..1). The same formula places the rocks
// (rocks.js) and paints the sheet (RING_GLSL): keep the two in step.
export function ringDensity(r, G) {
  let d = sstep(G.r0, G.r0 + 3, r) * sstep(G.r1, G.r1 - 7, r);
  d *= 1 - sstep(G.laneW, G.laneW * 0.45, Math.abs(r - G.lane));
  d *= 1 - 0.85 * sstep(1.3, 0.5, Math.abs(r - 33.5));
  d *= 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(r * 0.9 + 2.2 * Math.sin(r * 0.31)));
  return d;
}
const RING_GLSL = /* glsl */`
uniform vec4 uRing;   // inner radius, outer radius, the clear lane's radius, its half width (km)
float ringDensity(float r) {
  float d = ss(uRing.x, uRing.x + 3., r) * ss(uRing.y, uRing.y - 7., r);
  d *= 1. - ss(uRing.w, uRing.w * .45, abs(r - uRing.z));
  d *= 1. - .85 * ss(1.3, .5, abs(r - 33.5));
  d *= .45 + .55 * (.5 + .5 * sin(r * .9 + 2.2 * sin(r * .31)));
  return d;
}`;

export const BODY_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
uniform vec4 uBody;     // centre as seen from the camera, radius
uniform mat3 uAxes;     // the hull's half extents along three axes
out vec3 vRay;
void main() {
  float d = length(uBody.xyz), k = squeeze(d) / d;
  // from very far the hull keeps a few pixels, for the point a world is then
  vRay = uBody.xyz + uAxes * position * max(1., 44. * d / (projectionMatrix[1][1] * uRes.y * uBody.w));
  vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * (vRay * k), 1.);
  c.z = min(c.z, c.w * .999999);   // the pixels write their own depth: the hull must only not be clipped
  gl_Position = c;
}`;

const VERT = BODY_VERT;

const SURFACE = /* glsl */`
vec3 hh3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// plates of crust on a lava lake, one to a cell: xy = the plate's own two numbers (0 to 1), z = how far the point
// is from the plate's edge, as a share of a cell (0 where two plates meet)
vec3 plates(vec2 q) {
  vec2 ip = floor(q - .5), f = q - ip, id = vec2(0.); float d1 = 8., d2 = 8.;
  for (int k = 0; k < 4; k++) {
    vec2 g = vec2(float(k & 1), float(k >> 1));
    vec3 p3 = fract((ip + g).xyx * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33);
    vec2 h = fract((p3.xx + p3.yz) * p3.zy);
    vec2 d = g + .25 + .5 * h - f; float dd = dot(d, d);
    if (dd < d1) { d2 = d1; d1 = dd; id = h; } else if (dd < d2) d2 = dd;
  }
  return vec3(id, (sqrt(d2) - sqrt(d1)) * .5);
}
// craters in the 8 cells around p: a bowl, a raised lip, bright dust thrown out of the young ones.
// xyz = the slope they give the ground, w = how they change its brightness
vec4 craters(vec3 p) {
  vec3 ip = floor(p - .5); vec4 o = vec4(0.);
  for (int k = 0; k < 8; k++) {
    vec3 c = ip + vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2));
    vec3 h = hh3(c);
    vec3 d = p - (c + .2 + .6 * h);
    float rc = .13 + .36 * h.z * h.z, x = length(d) / rc, xm = min(2.2, .7 / rc);
    if (x < xm) {
      float e = exp(-(x - 1.) * (x - 1.) * 26.);
      float sl = (x < 1. ? .55 * x : 0.) - 5. * (x - 1.) * e;
      o.xyz += d / max(x * rc, 1e-4) * sl;
      o.w += (x < 1. ? -.16 * (1. - x * x) : 0.) + .10 * e + step(.72, h.y) * .22 * ss(xm, 1., x) * step(1., x);
    }
  }
  return o;
}
vec3 triW(vec3 n) { vec3 w = abs(n); w *= w; w *= w; return w / (w.x + w.y + w.z); }
vec4 tri(sampler2D s, vec3 p, vec3 w) { return texture(s, p.zy) * w.x + texture(s, p.xz) * w.y + texture(s, p.xy) * w.z; }
// the rock detail texture's slopes, turned into a tilt of the normal
vec3 triBump(vec3 p, vec3 w) {
  vec2 a = texture(uDetailTex, p.zy).rg * 2. - 1., b = texture(uDetailTex, p.xz).rg * 2. - 1., c = texture(uDetailTex, p.xy).rg * 2. - 1.;
  return vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z;
}`;

// ---------------------------------------------------------------- a world to land on (moons, small planets)
// One shader for all of them: the colours, the caps, the bands, the glow and the hollows are numbers (common.js,
// layout). From far away a world is a steady point of its colour; from close its hollows are real (surface.js).
const F_WORLD = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${DEPTH_GLSL}${OUT}${SURFACE}${RIVER_GLSL}${SURF_GLSL}
in vec3 vRay;
uniform vec4 uBody;
uniform float uAlt;     // the camera's height above the ball, metres (below 0: the camera is down in a hollow)
uniform vec3 uPh, uPl;  // the camera from the ball's centre, in the universe's axes: a multiple of 64 m, and the rest
uniform float uShineK;  // how much of the Earth's light reaches this world
uniform vec4 uTint;     // rgb = the ground's colour, w = how much the second colour shows in wide patches
uniform vec4 uTint2;    // rgb = the second colour, w = snow (0 or 1): softer light, sparkles close by
uniform vec4 uCap;      // rgb = the polar caps, w = the latitude they start at (2 = none)
uniform vec4 uGlow;     // rgb, strength: cracks and the floor of hollows shine by themselves
uniform vec4 uAir;      // rgb, strength: a thin shell of air
uniform vec4 uLook;     // x = stripes along the latitudes, y = how many, z = gloss, w = painted craters
uniform vec4 uFloor;    // rgb = what the floor of a hollow does to the ground's colour
uniform vec4 uMeadow;   // x = flowers in the grass, y = 1: the lake is a pond of water, z = the pond's radius (m), w = 1: a bare dark volcano, no streams of lava
uniform vec4 uSky;      // rgb, strength: the light of the world's own sky (Lake Wampo's)
uniform vec4 uPond;     // rgb = the pond's water (w = 0: the Nest's own); w = 1: white sand round it
uniform vec4 uIsle;     // a bar of sand in the pond (x = 0: none): half sizes along and across, cos and sin of its turn
uniform vec3 uIsleC;    // its middle in the pond (m along uVolE, across); z = how much of what lies on it is painted (seen from far)
uniform sampler2D uPondT; uniform vec4 uPondB;   // Lake Wampo's ponds: metres to their shore round the bar (ponds.js); w = 0: none
uniform vec4 uCars[4];  // vehicles standing on the ground (vehicles.js): centre in the game's coordinates, radius of the shadow
uniform vec4 uLamp;     // the nearest vehicle's headlamps: where, how strong
uniform vec3 uLampDir;
// a volcano (surface.js; uVol.y = 0: none): x = its foot's radius, y = the mound ball's radius, z = the lake's
// level above the ground, w = the bowl ball's radius (its axis and a direction across it: rivers.js); the two balls' centres
// from the world's centre, each as a multiple of 64 m and the rest
uniform vec4 uVol;
uniform float uCone;     // 0: the mound is a ball; else a cone: 1 + (its sides' run / their rise) squared, and its tip in place of the ball's centre
uniform vec3 uMndH, uMndL, uCrtH, uCrtL;
${LAKE_GLSL}
// ---- a lake to go down into (Lake Wampo; uSea.x > 0). The lake's own axes: x along uVolE, y along uVolM, z across,
// metres from the point of the water's level on the lake's axis; heights on the plane that touches the level there.
// The bar under the water is a cone (wampo.js: the same sums give the walker's ground): where the ray o + d t meets
// it after tmin, or -1; nrm: its slope there
float barCone(vec3 o, vec3 d, float tmin, out vec3 nrm) {
  nrm = vec3(0., 1., 0.);
  vec2 po = o.xz - uIsleC.xy;
  vec2 u0 = vec2(po.x * uIsle.z + po.y * uIsle.w, po.y * uIsle.z - po.x * uIsle.w) / uIsle.xy;
  vec2 du = vec2(d.x * uIsle.z + d.z * uIsle.w, d.z * uIsle.z - d.x * uIsle.w) / uIsle.xy;
  float w0 = 1. - o.y / uSea.y, dw = -d.y / uSea.y;
  float A = dot(du, du) - dw * dw, Bq = dot(u0, du) - w0 * dw, C = dot(u0, u0) - w0 * w0;
  float h = Bq * Bq - A * C; if (h < 0. || abs(A) < 1e-12) return -1.;
  float s = sqrt(h), t1 = (-Bq - s) / A, t2 = (-Bq + s) / A, ta = min(t1, t2), tb = max(t1, t2);
  float t = ta > tmin ? ta : tb;
  float w = w0 + t * dw;
  if (t <= tmin || w <= 0.) return -1.;                       // (behind, or the cone's other sheet above its tip)
  vec2 u = (u0 + du * t) / uIsle.xy;
  nrm = normalize(vec3(u.x * uIsle.z - u.y * uIsle.w, w / uSea.y, u.x * uIsle.w + u.y * uIsle.z));
  return t;
}
// what the lake's floor is made of. q: the place on the lake's plane (m); hp: its height from the level (under 0);
// ny: how level it is (1 = flat); tv: how far it is seen from
vec3 lakeFloor(vec2 q, float hp, float ny, float tv) {
  vec4 s0 = texture(uMap, q * (1. / 410.) + .11), s1 = texture(uMap, q * (1. / 37.)), s2 = texture(uMap, q * (1. / 5.3) + .37);
  float near = 1. - ss(40., 140., tv);
  // sand in ripples, paler in the shallows
  float rip = .5 + .5 * sin(q.x * 1.1 + q.y * .35 + s1.g * 6.);
  vec3 alb = mix(vec3(.50, .44, .34), vec3(.66, .60, .46), s1.b) * (.88 + .12 * rip * near) * mix(.85, 1.1, ss(-30., 0., hp));
  // meadows of soft seaweed from 6 m down
  float weed = ss(.54, .66, s0.r + .3 * (s1.a - .5)) * ss(-4., -14., hp);
  alb = mix(alb, mix(vec3(.10, .28, .13), vec3(.20, .40, .16), s2.g), weed * .85);
  // moss on the steep flank of the bar
  alb = mix(alb, vec3(.13, .29, .12) * (.7 + .6 * s2.b), .6 * ss(.93, .82, ny) * (1. - weed));
  // round pebbles: close by, where there is no seaweed
  if (tv < 90.) {
    vec2 pc = q * 1.7, ci = floor(pc), fr2 = pc - ci - .5;
    float hp1 = fract(sin(dot(ci, vec2(12.9898, 78.233))) * 43758.5453), hq = fract(hp1 * 91.7);
    float peb = ss(.30 + .14 * hq, .22 + .14 * hq, length(fr2 - (vec2(hp1, hq) - .5) * .3)) * (1. - ss(40., 90., tv));
    alb = mix(alb, mix(vec3(.80, .74, .66), vec3(.60, .64, .72), hq) * (.55 + .5 * hp1), peb * (1. - weed) * .8 * step(.35, fract(hq * 7.3 + s1.r)));
  }
  return alb;
}
void main() {
  vec3 rd = normalize(vRay), oc = -uBody.xyz;
  float b = dot(oc, rd), r = uBody.w, dc = length(oc);
  vec3 perp = oc - b * rd; float dp = length(perp);
  float cov = sat(.5 + (r - dp) / max(fwidth(dp), 1e-3));
  bool inside = uAlt < 0.;
  // the ground's pattern is fixed to the body, in the universe's axes, however the game's frame is turned
  vec4 fq = vec4(-uFQ.xyz, uFQ.w);
  vec3 rdu = qrot(fq, rd), sunU = qrot(fq, uSun);
  float pix = 2. / (projectionMatrix[1][1] * uRes.y), pr = r / (dc * pix);   // a pixel as an angle; the ball's radius in pixels
  vec3 col = vec3(0.), em = vec3(0.); float al = 0., t = dc;
  // the volcano: where the ray meets its mound, the bowl in its top, or the lake of lava in the bowl
  float tv = -1., lava = 0.; vec3 nv = vec3(0.); bool bowl = false;
  float tfl = -1.; vec3 nfl = vec3(0.), oL = vec3(0.), dL = vec3(0.); bool inW = false;   // the lake to go down into: the floor behind the water, the ray in the lake's axes, the camera in the water
  if (uVol.y > 0. && !inside) {
    vec3 dm = (uPh - uMndH) + (uPl - uMndL);
    float bm = dot(dm, rdu), hm = bm * bm - dot(dm, dm) + uVol.y * uVol.y, ta = 0., tb = -1., am = 0., ar = 0.;
    if (uCone > 0.) {
      // C (q . m)^2 = q . q, q = dm + rdu t: in through one side and out through the other, or, on a steep way, down into it for good (up: out of it for good)
      am = dot(dm, uVolM); ar = dot(rdu, uVolM);
      float A = uCone * ar * ar - 1., B = uCone * am * ar - bm, C = uCone * am * am - dot(dm, dm), h = B * B - A * C;
      if (h > 0.) {
        float w = B < 0. ? sqrt(h) - B : -sqrt(h) - B, r1 = w / (abs(A) < 1e-7 ? 1e-7 : A), r2 = C / (abs(w) < 1e-7 ? 1e-7 : w), lo = min(r1, r2), hi = max(r1, r2);
        if (A < 0.) { ta = max(lo, 0.); tb = hi; } else if (ar < 0.) { ta = max(hi, 0.); tb = 1e20; } else { ta = 0.; tb = lo; }
        // only the part that stands on the ground, not the cone above the tip or under the world
        float s = am + ar * ta; if (s > .01 || s < -1.1 * uVol.x / sqrt(uCone - 1.)) tb = -1.;
      }
    } else if (hm > 0.) { float sq = sqrt(hm); ta = max(-bm - sq, 0.); tb = -bm + sq; }
    {
      if (tb > 0.) {
        vec3 dk2 = (uPh - uCrtH) + (uPl - uCrtL);
        float bc = dot(dk2, rdu), hc = bc * bc - dot(dk2, dk2) + uVol.w * uVol.w, ca = 1e30, cb = -1e30;
        if (hc > 0.) { float sc = sqrt(hc); ca = -bc - sc; cb = -bc + sc; }
        if (ta > ca && ta < cb) {
          // in through the mouth of the bowl: on to its wall, unless the ray leaves the mound first
          float a2 = uAlt - uVol.z, c2 = a2 * (2. * (r + uVol.z) + a2);
          if (cb < tb) {
            tv = cb; nv = -(dk2 + rdu * cb) / uVol.w; bowl = true;
            if (a2 > 0. && b < 0. && b * b > c2) { float tl = c2 / (-b + sqrt(b * b - c2)); if (tl < tv && tl > ca) { tfl = tv; tv = tl; lava = 1.; } }
          }
          if (uSea.x > 0.) {
            // the bar's flank under the water; from in the water, the surface seen from below
            vec3 e2v = cross(uVolM, uVolE);
            oL = vec3(dot(dk2, uVolE), dot(dk2, uVolM) + uVol.w - uSea.x, dot(dk2, e2v)); dL = vec3(dot(rdu, uVolE), dot(rdu, uVolM), dot(rdu, e2v));
            vec3 nc; float tc = barCone(oL, dL, lava > .5 ? tv : 0., nc);
            if (tc > 0.) {
              vec3 ncu = uVolE * nc.x + uVolM * nc.y + e2v * nc.z;
              if (lava > .5) { if (tc < tfl) { tfl = tc; nfl = ncu; } }
              else if (a2 <= 0. && (tv < 0. || tc < tv)) { tv = tc; nv = ncu; bowl = true; }
            }
            if (lava > .5 && nfl == vec3(0.)) nfl = -(dk2 + rdu * tfl) / uVol.w;
            if (a2 <= 0.) {
              float ts = -b + sqrt(max(b * b - c2, 0.));
              if (tv < 0. || ts < tv) { tv = ts; lava = 2.; bowl = false; }
              inW = true;
            }
          }
        } else { tv = ta; nv = uCone > 0. ? normalize(dm + rdu * ta - uVolM * (uCone * (am + ar * ta))) : (dm + rdu * ta) / uVol.y; }
      }
    }
  }
  if (inside || (cov > 0. && b < 0.) || tv >= 0.) {
    // where the ray meets the ball. uAlt is the camera's height above it, worked out in double precision: with
    // it the distance stays exact when the camera stands 2 m above a ball 16 km across
    float c0 = uAlt * (2. * r + uAlt);
    t = inside ? 0. : c0 / max(-b + sqrt(max(b * b - c0, 0.)), 1e-6);
    bool onV = tv >= 0. && (cov <= 0. || b >= 0. || tv < t);
    if (onV) t = tv;
    vec3 n = normalize(uPh + (uPl + rdu * t)), n0 = n, nrm = n;
    float sh = 1., zf = 0., rim = 0.; al = onV ? 1. : cov;
    if (onV && lava < .5) nrm = nv;
    // the hollows (surface.js): the ray goes on through the mouth of one to its wall
    for (int l = onV ? 2 : 0; l < 2; l++) {
      vec4 P = l == 0 ? uCrA : uCrB;
      if (!inside && P.w * 1.11 * r / P.x < 1.5 * max(t, 1.) * pix) continue;   // all too small to see from here
      vec3 m; vec2 aq;
      if (!hollowAt(n0, l, r, m, aq)) continue;
      vec4 cv = carve(aq, r);
      vec3 d0 = (uPh - m * cv.y) + uPl;                                        // the camera from the second ball's centre
      float w0 = (length(d0 + rdu * t) - cv.x) / aq.x;                         // below 0: the ball's own ground is not there
      float wv = inside ? 1. : ss(1.5, 5., aq.x / (max(t, 1.) * pix));         // fades in as it grows on screen
      // how much of this pixel looks in through the mouth (0: none of it, 1: all of it). Seen from outside, the near
      // lip of a hollow stands in front of its far wall: tested pixel by pixel it drew steps along the lip, the larger
      // the fewer pixels are drawn. fw is how much w0 changes from one pixel to the next: the pixel's foot on the
      // ground (long under a low ray), taken along the way w0 grows.
      float cw = step(w0, 0.);
      if (!inside) {
        vec3 u0 = normalize(d0 + rdu * t);
        float ci = max(-dot(rdu, n0), .02), si = max(sqrt(max(1. - ci * ci, 0.)), .05);
        float fw = min(pix * max(t, 1.) / (aq.x * si) * length(vec2(dot(u0, rdu + n0 * ci) / ci, dot(u0, cross(n0, rdu)))), .6);
        cw = sat(.5 - w0 / max(fw, 1e-5));
      }
      if (cw > 0.) {
        float bb = dot(d0, rdu), s1 = -bb + sqrt(max(bb * bb - dot(d0, d0) + cv.x * cv.x, 0.));
        vec3 e = d0 + rdu * s1; float below = dot(e, -m) - cv.z;
        if (below > 0.) {
          if (wv > .5) t = mix(t, s1, cw);
          nrm = normalize(mix(n, -e / cv.x, cw * wv * ss(0., mix(.10, .04, ss(.3, .45, aq.y)), below / cv.w))); zf = cw * wv * sat(below / cv.w);
          rim = max(rim, wv * mix(ss(.28, 0., max(w0, 0.)), ss(.3, 0., below / cv.w), cw));   // the lip's pale dust runs a little way down the wall: no step of brightness at the rim
          // the sun reaches this point if its ray leaves the second ball above the rim
          float ds = dot(-e, sunU);
          sh = mix(1., ds > 0. ? ss(-.03, .03, (cv.z - dot(e + sunU * (2. * ds), -m)) / cv.x) : 0., wv * cw);
          n = normalize(uPh + (uPl + rdu * t));
          break;
        } else if (w0 < 0.) {
          if (wv > .5) {
          if (inside || s1 > t + 2. * sqrt(max(b * b - c0, 0.))) al = 0.; else rim = max(rim, wv);
          }
          break;
        }
      }
      rim = max(rim, wv * ss(.28, 0., w0));
    }
    if (!(inW && onV)) {
    vec3 w = triW(n);
    float sea = ss(.50, .64, tri(uMap, n * .33 + .17, w).r) * uTint.w;
    vec4 cr = (craters(n * 3.1 + 7.3) + craters(n * 8.9 + 2.1) * vec4(vec3(.8), .7)) * uLook.w;
    vec4 dt = tri(uDetailTex, n * 5., w);
    // (on a world a few hundred metres across, these are as fine as the ground's own grain below, and from close
    // the four together tilted the ground past the sun's own height: a camouflage of black patches, hard-edged.
    // There, from close, they are brought down; from space the world keeps all of its relief.)
    float ks = mix(mix(.3, 1., ss(600., 4000., r)), 1., ss(1.5, 6., t / r));
    vec3 g = (cr.xyz * (1. - .5 * sea) + triBump(n * 5., w) * .5 + triBump(n * 21., w) * .35) * ks;
    float fine = 1.;
    // from close: on a big world, smaller painted craters (on a small one the real hollows are that size);
    // then the grain of the ground itself. The grain is read in metres from a point near the camera (uFine),
    // not from the ball's centre, so it stays sharp under the duck's feet.
    float k1 = 1. - ss(.25, 1.6, t / r);
    if (k1 > 0.) {
      float kb = k1 * ss(20000., 60000., r) * uLook.w;
      if (kb > 0.) { vec4 c2 = craters(n * 31. + 4.7) * vec4(vec3(.7), .6) + craters(n * 113. + 1.9) * vec4(vec3(.5), .45); g += c2.xyz * kb; cr.w += c2.w * kb; }
      float k2 = 1. - ss(500., 2600., t);
      if (k2 > 0.) {
        vec3 pu = uFine + rdu * t;
        vec4 d1 = tri(uDetailTex, pu * (1. / 64.), w), d2 = tri(uDetailTex, pu * (1. / 8.), w);
        float k3 = 1. - ss(40., 260., t);
        g += (triBump(pu * (1. / 64.), w) * .55 + triBump(pu * (1. / 8.), w) * .5 * k3) * k2;
        fine = mix(1., (.72 + .56 * d1.b) * mix(1., .78 + .44 * d2.b, k3), k2);
      }
    }
    vec3 N = normalize(nrm - (g - n * dot(g, n)) * .85);
    float tex = (.62 + .55 * dt.b) * fine;
    vec3 alb = uTint.rgb * tex * (1. + cr.w);
    alb = mix(alb, alb * uTint2.rgb, sea * .85);
    if (uLook.x > 0.) {
      float sw = tri(uMap, n * .7 + .3, w).g - .5;
      alb = mix(alb, uTint2.rgb * tex, uLook.x * ss(-.25, .25, sin((n.y + sw * .16) * uLook.y + sw * 1.2)));
    }
    float gloss = uLook.z, flw = 0.;
    if (uMeadow.x > 0. && t < 60.) {
      // a meadow: flowers in the grass near the duck (daisies, buttercups, pink ones), each a small disc fixed to
      // the ground. Cells of half a metre, counted like the grain from a point of the 512 m grid (1,024 cells:
      // the pattern repeats there)
      vec3 pf = (uFine + rdu * t) * 2., ci = floor(pf), fr = pf - ci - .5;
      ci = mod(ci, 1024.);
      float hf = fract(sin(dot(ci, vec3(12.9898, 78.233, 37.719))) * 43758.5453), hg = fract(hf * 57.31);
      float rr = .13 + .1 * hg, edge = max(.03, t * pix * 3.), df = length(fr);
      float fl = step(uPond.w > .5 ? .2 : .45, hf) * ss(rr + edge, rr - .4 * edge, df) * (1. - ss(22., 60., t)) * uMeadow.x;
      vec3 fc = hg < .4 ? vec3(1.5, 1.45, 1.3) : hg < .72 ? vec3(1.6, 1.2, .15) : vec3(1.6, .55, .85);
      if (hg < .4) fc = mix(fc, vec3(1.5, 1.05, .1), ss(rr * .45, rr * .3, df));   // a daisy's yellow heart
      alb = mix(alb, fc * (.85 + .2 * dt.b), fl); flw = fl;
    }
    alb = mix(alb, uCap.rgb * (.8 + .3 * dt.b) * fine, ss(uCap.w, uCap.w + .14, abs(n.y) + (dt.a - .5) * .25));
    alb *= mix(vec3(1.), uFloor.rgb, zf) * (1. + .3 * rim);
    if (uGlow.w > 0.) {
      // fire in the cracks (where two slow noises cross their middle) and pooled on the floor of the hollows
      float v1 = tri(uMap, n * 1.7 + .61, w).a, v2 = tri(uMap, n * 6.3 + .2, w).g;
      float fire = 1.7 * ss(.035, 0., abs(v1 - .5)) * ss(.3, .6, v2) + .9 * ss(.02, 0., abs(v2 - .5)) * k1 + 1.3 * ss(.76, .9, zf) * fine * fine;
      if (fire > 0.) {
        // From close the fire is the volcano's lake again: plates of dark crust that drift, fire in the gaps between
        // them. (A crack is a hairline from space and a plain a kilometre wide for whoever walks on it: it was one
        // flat orange floor.) Counted in metres along the ground, on the face of a cube round the world that the
        // point looks out of. Three looks, by how much ground a pixel covers: the plates; then what they come to
        // when too small to tell apart (dark crust, open fire in patches); then, from far, the old look, unchanged.
        float fp = max(t * pix, .02) * 1.5 / max(dot(n, -rdu), .12), kq = 1. - ss(6., 25., fp);
        if (kq > 0.) {
          vec3 an = abs(n); vec2 q2 = r * (an.x > an.y && an.x > an.z ? n.yz : an.y > an.z ? n.zx : n.xy);
          float cr1 = texture(uMap, q2 * (1. / 520.) + vec2(uTime * .0035, 0.)).b * .65 + texture(uMap, q2 * (1. / 110.) + .3).g * .35;
          float open = max(1. - ss(.27, .50, cr1), ss(.9, 1.6, fire)), hot = .55 + .6 * texture(uMap, q2 * (1. / 37.) + vec2(0., uTime * .01)).a;
          float ga = .25 + 6.2 * open * open, gf = 1. - sat(1. - ga * .2) * sat(1. - ga * .2), gk = hot * 1.9 * (.3 + .7 * ss(0., .3, open));
          float field = gf * gk + (1. - gf) * .07, kp = 1. - ss(1.2, 4., fp);
          if (kp > 0.) {
            vec2 qd = q2 + vec2(uTime * .4, 0.); qd += (texture(uMap, qd * (1. / 97.)).ra - .5) * 11.;
            vec3 pa = plates(qd * (1. / 16.));
            float ea = pa.z * 16., ma = ss(ga - fp, ga + fp, ea), tone = .72 + .56 * pa.x, kb = 1. - ss(.25, .8, fp);
            if (kb > 0.) { vec3 pb = plates(mat2(.8776, -.4794, .4794, .8776) * qd * .25 + 7.3); ma *= mix(1., ss(.07 + .3 * open - fp, .07 + .3 * open + fp, pb.z * 4.), kb); tone *= mix(1., .82 + .36 * pb.x, kb); }
            field = mix(field, (1. - ma) * gk + ma * (.07 + .22 * hot * ss(ga + 2.2, ga, ea)), kp);
            alb *= mix(1., tone, kp * ma * sat(fire * 4.));
          }
          fire *= mix(1., field, kq);
        }
      }
      em = uGlow.rgb * uGlow.w * fire;
    }
    vec3 lit = vec3(0.);   // the lake's light on the bowl's wall
    if (uVol.y > 0.) {
      // lava: thin streams down the volcano's flanks and out over the plain, the lake's light on the bowl's wall,
      // and the lake: plates of dark crust that drift, bright between them. The place is counted from a point of
      // the volcano's axis (the bowl ball's centre), in metres: exact under the duck's feet.
      vec3 pv = ((uPh - uCrtH) + (uPl - uCrtL)) + rdu * t;
      vec2 p2 = vec2(dot(pv, uVolE), dot(pv, cross(uVolM, uVolE)));
      float ra = length(p2);                                                 // metres from the axis
      vec4 rv = vec4(1e9, 0., 1., 0.); float aw = 0.;   // aw: Lake Wampo, metres along the ground from the lake's axis
      if (uRiv.x > 1.5) { vec3 pw = uPh + (uPl + rdu * t); aw = r * atan(ra, dot(pw, uVolM)); rv = riverAt(atan(p2.y, p2.x), aw, r * ra / length(pw), 160. + 3. * t * pix / max(dot(nrm, -rdu), .12)); }   // its rivers of water (below)
      float sdP = 1e4;   // Lake Wampo: metres to the shore of its ponds (under 0 in the water), round the bar the dog lies on
      if (uPondB.w > 0.) { vec2 qp = p2 - uIsleC.xy; qp = vec2(qp.x * uIsle.z + qp.y * uIsle.w, qp.y * uIsle.z - qp.x * uIsle.w); sdP = (textureLod(uPondT, qp * uPondB.x + .5, 0.).r - .5) * uPondB.y; }
      if (uPond.w > .5) {
        // Lake Wampo: the whole world is a meadow, from the top of the beach on; wide fields of flowers in it,
        // pink, lilac and butter, that read as soft patches of colour from far
        float gr = uPondB.w > 0. ? ss(25., 95., sdP + (dt.a - .5) * 60.) : ss(uMeadow.z + 70., uMeadow.z + 190., ra + (dt.a - .5) * 90.);
        vec4 f1 = tri(uMap, n * 7.3 + .4, w), f2 = tri(uMap, n * 31. + 1.7, w);
        // (a paradise: bright spring grass, warm where the sun is, and fields of luminous pastel flowers: rose, lilac,
        // butter, and white)
        vec3 grass = mix(vec3(.08, .34, .07), vec3(.34, .56, .08), dt.b) * (.75 + .45 * fine);
        vec3 bloom = mix(mix(vec3(.95, .32, .58), vec3(.58, .36, .95), ss(.40, .52, f2.g)), vec3(1., .76, .18), ss(.56, .68, f2.g));
        bloom = mix(bloom, vec3(.97, .95, .90), ss(.70, .78, f2.g));
        // (from close a field is flowers in the grass, not a sheet of colour)
        float dots = mix(1., ss(.42, .58, tri(uMap, n * 5200., w).a), 1. - ss(500., 3500., t));
        grass = mix(grass, bloom * (.8 + .4 * fine), .82 * ss(.47, .62, f1.r) * (.4 + .6 * ss(.3, .6, f2.b)) * (.45 + .55 * dots));
        alb = mix(alb, grass, gr * (1. - flw));
      }
      if (ra < 3.2 * uVol.x) {
        float th = atan(p2.y, p2.x);
        vec4 s1 = texture(uMap, vec2(th / TAU * 16., ra * .00011));
        float afar = ss(1500., 30000., t), line = ss(.05, 0., abs(s1.g - .5)) * ss(.2, .55, s1.a) * ss(60., 400., ra);
        line *= 1. - uMeadow.w;
        if (uMeadow.w > .5 && onV) alb = mix(alb, vec3(.105, .08, .072) * tex, ss(40., 190., length(uPh + (uPl + rdu * t)) - r + 90. * (dt.b - .5)));
        if (uRiv.x > .5 && uRiv.x < 1.5) { rv = riverAt(th, ra, ra, 160. + 3. * t * pix / max(dot(nrm, -rdu), .12)); line *= ss(30., 160., rv.x); }   // a river (below) stands alone: no thin stream beside it
        em += uGlow.rgb * (2.4 * line * ss(3.2 * uVol.x, .8 * uVol.x, ra) * (onV ? 1.5 : 1.) * (1. + 2. * afar)
                           + .9 * afar * exp(-ra * ra / (uVol.x * uVol.x * .35)));
        if (onV && bowl) {
          if (uMeadow.y > .5) {
            vec3 dryA = alb;   // (what the ground there is: the land round Lake Wampo's ponds)
            if (lava > .5) {
              // a pond: ripples that drift, darker where it is deep, the Earth's light and the sun's glint on it
              float w1 = texture(uMap, p2 * (1. / 19.) + vec2(uTime * .011, 0.)).g, w2 = texture(uMap, p2 * (1. / 7.) - vec2(0., uTime * .017)).a;
              N = normalize(n + (uVolE * (w1 - .5) + cross(uVolM, uVolE) * (w2 - .5)) * .2);
              vec3 shal = uPond.w > 0. ? uPond.rgb : vec3(.11, .36, .36);
              alb = mix(shal, shal * vec3(.27, .42, .69), ss(.95, .25, ra / uMeadow.z)) * (.85 + .3 * w1);
              if (uPond.w > .5 && t < 90.) {
                // round pebbles under the clear water, by the shore and round the bar
                vec2 pc = p2 * 1.7, ci = floor(pc), fr2 = pc - ci - .5;
                float hp = fract(sin(dot(ci, vec2(12.9898, 78.233))) * 43758.5453), hq = fract(hp * 91.7);
                float peb = ss(.30 + .14 * hq, .22 + .14 * hq, length(fr2 - (vec2(hp, hq) - .5) * .3)) * (1. - ss(40., 90., t));
                float shallow = max(ss(.90, .985, ra / uMeadow.z), uIsle.x > 0. ? ss(1.55, 1.05, length(vec2((p2 - uIsleC.xy).x * uIsle.z + (p2 - uIsleC.xy).y * uIsle.w, (p2 - uIsleC.xy).y * uIsle.z - (p2 - uIsleC.xy).x * uIsle.w) / uIsle.xy)) : 0.);
                alb = mix(alb, mix(vec3(.80, .74, .66), vec3(.62, .66, .72), hq) * (.55 + .5 * hp), peb * shallow * .75);
              }
              float fr = .2 + .8 * pow(sat(1. - dot(N, -rdu)), 3.);
              // what it mirrors: the Earth (straight down in the universe's axes, wide in this sky) or space
              em = SHINE * (.5 * uShineK * uShineK * fr * ss(.3, .55, -reflect(rdu, N).y)) + uAir.rgb * (.05 * fr);
              gloss = uPondB.w > 0. ? .12 : 1.5;   // (Lake Wampo: a soft glint, not a white lake)
              if (uSea.x > 0.) {
                // deep water: what lies under it, seen through it (the game's sea optics, lakewater.js)
                vec3 pf = oL + dL * tfl; float hpf = min(pf.y + dot(pf.xz, pf.xz) / (2. * uSea.z), 0.), dw = max(tfl - t, 0.);
                vec3 fa = lakeFloor(pf.xz, hpf, dot(nfl, uVolM), tfl);
                vec3 c0 = fa * (lakeSun(pf.xz, hpf, tfl) * (.3 + .7 * max(dot(nfl, sunU), 0.)) + vec3(.20, .42, .50) * exp(hpf * .005));
                float ry = dot(rdu, n), rw = ry * 1.33 / sqrt(1. + ry * ry * .7689), mu = max(dot(rdu, sunU), 0.);
                vec3 cw = c0 * exp(-LAKE_SIG * dw * 1.3) + fogW(0., rw, mu, dw) * 2.6;
                float rz = min(ry, -.05); rz = rz * 1.33 / sqrt(1. + rz * rz * .7689);
                cw = mix(cw, uPondB.w > 0. ? vec3(.04, .25, .44) * (.85 + .3 * mu) : fogW(0., rz, mu, 400.) * 2.6, .9 * ss(300., 3500., uSea.w));   // (from high, a deep clear blue)
                cw += vec3(.05, .40, .36) * (exp(hpf * .018) * (.5 + .5 * ss(300., 3500., uSea.w)));   // a lagoon: turquoise where the floor is near
                cw = mix(cw, vec3(.16, .52, .50) * (lakeSun(pf.xz, -4., tfl) * .6 + .5), .75 * ss(-170., -5., sdP));   // by the ponds' shores, shallows
                alb = vec3(0.); em += (cw * (1. - .6 * fr) + vec3(.40, .58, .95) * (.45 * fr)) * (.86 + .28 * w1);
                if (uPondB.w > 0. && t < 900.) {
                  // sparkles: points of sunlight that come and go on the ripples near the duck
                  float sk = texture(uMap, p2 * (1. / 2.7) + vec2(uTime * .05, -uTime * .037)).r * texture(uMap, p2 * (1. / 4.1) - vec2(uTime * .031, uTime * .043)).g;
                  em += vec3(1.7, 1.55, 1.15) * (ss(.55, .72, sk) * (1. - ss(250., 900., t)) * (.4 + .6 * max(dot(sunU, n), 0.)));
                }
              }
              if (uIsle.x > 0.) {
                // a bar of sand in its middle (Lake Wampo: the sleeper lies on it): pale shallows round it, then dry sand;
                // from far, the sleeper itself as a patch of gold
                vec2 q = p2 - uIsleC.xy; q = vec2(q.x * uIsle.z + q.y * uIsle.w, q.y * uIsle.z - q.x * uIsle.w);
                // (with a lake to go down into, its shore is where the cone under it meets the round water: no wavy edge, no painted shallows)
                float e = uSea.x > 0. ? length(q / uIsle.xy) / (1. + ra * ra / (2. * uSea.z * uSea.y)) + (w1 - .5) * .012 : length(q / uIsle.xy) + (w1 - .5) * .1, sand = uSea.x > 0. ? ss(1., .985, e) : ss(1., .9, e);
                alb = mix(alb, shal * 1.7 * (.85 + .3 * w1), uSea.x > 0. ? 0. : ss(1.9, 1., e) * .8);
                vec3 dry = mix(vec3(.52, .45, .37) * tex, mix(vec3(.25, .47, .17), vec3(.45, .62, .24), dt.b) * (.75 + .5 * fine), ss(.97, .86, e));   // a bed of moss, a rim of sand
                dry = mix(dry, vec3(.78, .50, .20), uIsleC.z * ss(.80, .62, length(q / (uIsle.xy * vec2(.9, .78)))));
                alb = mix(alb, dry, sand); em *= 1. - sand; gloss = mix(gloss, .03, sand); N = normalize(mix(N, n, sand));
              }
              if (uPondB.w > 0.) {
                // round the ponds the land is at the water's level: a beach, then the meadow
                float land = ss(-2., 2., sdP + (w1 - .5) * 14.);
                alb = mix(alb, dryA, land); em *= 1. - land; gloss = mix(gloss, .03, land); N = normalize(mix(N, n, land));
              }
            } else {
              // its bank: bare earth just above the water (white sand, far up the beach, on Lake Wampo)
              float hb = length(uPh + (uPl + rdu * t)) - r - uVol.z;
              alb = uPond.w > .5 ? mix(vec3(.84, .72, .54) * (.78 + .22 * tex) * (.75 + .25 * ss(0., 1.2, hb)), alb, max(ss(4., 16., hb + (dt.a - .5) * 6.), uPondB.w * ss(60., 140., sdP))) : mix(vec3(.46, .38, .25) * tex, alb, ss(.1, .8, hb));
            }
          } else if (lava > .5) {
            vec2 fl = p2 * (1. / 520.) + vec2(uTime * .0035, 0.);
            float cr1 = texture(uMap, fl).b * .65 + texture(uMap, p2 * (1. / 110.) + .3).g * .35 - .12 * uMeadow.w;
            float isle = ss(46., 24., ra) * (1. - uMeadow.w);                                        // a dry island in the middle
            float crust = max(ss(.33, .47, cr1), isle);
            float hot = .55 + .6 * texture(uMap, p2 * (1. / 37.) + vec2(0., uTime * .01)).a;
            float fp = max(t * pix, .02) * 1.5 / max(dot(n, -rdu), .12), kp = 1. - ss(1.2, 4., fp);
            float solid = crust, tone = 1., glowK = 1., edge = 0.;
            if (kp > 0.) {
              float open = 1. - max(ss(.27, .50, cr1), isle);
              vec2 qd = p2 + vec2(uTime * .4, 0.);                               // they drift, slowly
              qd += (texture(uMap, qd * (1. / 97.)).ra - .5) * 11.;              // and their edges bend: no grid of tiles
              vec3 pa = plates(qd * (1. / 16.));
              float ea = pa.z * 16., ga = .25 + 6.2 * open * open, ma = ss(ga - fp, ga + fp, ea), kb = 1. - ss(.25, .8, fp);
              if (kb > 0.) { vec3 pb = plates(mat2(.8776, -.4794, .4794, .8776) * qd * .25 + 7.3); ma *= mix(1., ss(.07 + .3 * open - fp, .07 + .3 * open + fp, pb.z * 4.), kb); tone = mix(1., .82 + .36 * pb.x, kb); }
              solid = mix(crust, ma, kp); tone = mix(1., tone * (.72 + .56 * pa.x), kp);
              glowK = mix(1., (.3 + .7 * ss(0., .3, open)) * (1. - isle), kp);   // a hairline in a closed crust is duller; none on the island
              edge = kp * ma * ss(ga + 2.2, ga, ea) * (1. - isle);               // the plate's rim, heated from the gap
              N = normalize(N + (uVolE * (pa.x - .5) + cross(uVolM, uVolE) * (pa.y - .5)) * (.1 * kp * ma));   // each plate tilts a little
            }
            alb = vec3(.07, .055, .05) * (.45 + .8 * solid) * (.7 + .6 * dt.b) * tone;
            em = uGlow.rgb * (1.9 * (1. - solid) * hot * glowK + .10 * solid * (1. - isle) + .3 * edge * hot);
            lit = uGlow.rgb * .25;
          } else {
            float wg = ss(380., 0., length(uPh + (uPl + rdu * t)) - r - uVol.z);   // near the lake
            lit = uGlow.rgb * (1.5 * wg * wg + .12);
            em = uGlow.rgb * (1.3 * line * wg);
          }
        }
        if (uRiv.x > .5 && uRiv.x < 1.5 && lava < .5) {
          // the rivers (rivers.js). fp = the ground one pixel covers; from far a river is kept a few pixels wide
          float fp = max(t * pix, .02) * 1.5 / max(dot(nrm, -rdu), .12);
          rv.x -= .9 * max(fp - 8., 0.);
          float cv = ss(.75 * fp, -.75 * fp, rv.x);
          if (rv.x < 46. + fp) {
            // its bed of black rock: a dark bank that the lava lights
            float bk = ss(34., 3., rv.x);
            alb *= mix(1., .38, bk); em *= 1. - bk;
            lit += uGlow.rgb * (3.2 * exp(-max(rv.x, 0.) * .11));
          }
          if (cv > 0.) {
            // the lava runs down from the rim, outwards on the volcano and the plain, inwards in the bowl (al: metres
            // along the way it runs): open and bright in the middle, rafts of crust closing up along the
            // banks. Metres across, metres along; the bright streaks run faster than the crust they pass under
            float al = abs(ra - uRiv.w), mid = 1. - sat(abs(rv.y) / rv.z), kp = 1. - ss(1.2, 4., fp);
            vec2 q1 = vec2(rv.y, al - uTime * 6.);
            float n1 = texture(uMap, vec2(rv.y, al - uTime * 10.) * vec2(1. / 90., 1. / 300.)).b * .6 + texture(uMap, q1 * vec2(1. / 41., 1. / 130.) + .3).g * .4;
            float open = sat(.05 + .85 * mid + 1.9 * (n1 - .5)), hot = .45 + .8 * n1, solid = 1. - .85 * open;
            if (kp > 0.) {
              vec2 qd = q1 + (texture(uMap, q1 * (1. / 97.)).ra - .5) * 9.;
              vec3 pa = plates(qd * vec2(1. / 6., 1. / 11.));
              float ga = .3 + 3.4 * open * open, ea = pa.z * 8., ma = ss(ga - fp, ga + fp, ea);
              solid = mix(solid, ma * (1. - .25 * ss(ga + 1.6, ga, ea)), kp); hot *= mix(1., .85 + .3 * pa.x, kp * (1. - open));
              // from the boat: ripples and dark threads drawn out along the flow, quicker than the rafts
              float k4 = 1. - ss(.12, .6, fp);
              if (k4 > 0.) {
                float a1 = texture(uMap, vec2(rv.y, al - uTime * 12.) * vec2(1. / 13., 1. / 52.)).a, a2 = texture(uMap, vec2(rv.y + 5., al - uTime * 8.) * vec2(1. / 31., 1. / 71.)).g;
                float tr = ss(.10, .0, abs(a1 - .5)) * ss(.62, .4, a2);
                hot *= mix(1., (.55 + .9 * a2) * (1. - .6 * tr), k4);
              }
            }
            vec3 fire = mix(uGlow.rgb, vec3(1., .5, .1), .55 * open * open) * (1.9 * hot * (1. - solid) + .13);
            alb = mix(alb, vec3(.07, .055, .05), cv); N = normalize(mix(N, nrm, .7 * cv));
            em = mix(em, fire, cv); lit *= 1. - .8 * cv;
          }
        }
      }
      if (uRiv.x > 1.5) {
        // Lake Wampo's rivers (rivers.js): from springs far out they wind to the lake, run down the bowl's bank in white
        // cascades and cross the land to the ponds. fp = the ground one pixel covers: from far a river is kept a few
        // pixels wide. In a pond, the pond's own water.
        float fp = max(t * pix, .02) * 1.5 / max(dot(nrm, -rdu), .12), rx = rv.x - .9 * max(fp - 8., 0.), re = rv.w < uRivN.x ? uRivE[int(rv.w)] : 0.;
        float keep = (lava > .5 ? ss(-3., 2., sdP) : 1.) * ss(re - 60., re + 10., aw);
        float cv = ss(.75 * fp, -.75 * fp, rx) * keep, bk = ss(10. + .6 * fp, 0., rx) * keep * (1. - cv) * (1. - ss(12., 90., fp));   // the water; its banks of pale sand
        if (cv + bk > 0.) {
          float fall = ss(uRiv.z - 30., uRiv.z + 90., aw) * ss(uRiv.w + 90., uRiv.w - 30., aw);   // down the bowl's bank: a cascade
          float sp = 7. + 15. * fall, mid = 1. - sat(abs(rv.y) / rv.z);
          float w1 = texture(uMap, vec2(rv.y, aw + uTime * sp) * vec2(1. / 17., 1. / 53.)).g, w2 = texture(uMap, vec2(rv.y + 7.3, aw + uTime * sp * 1.4) * vec2(1. / 6.1, 1. / 19.)).a;
          // white water: along the banks, on the riffles where the current breaks, and all down the cascade, in steps
          float stp = fract(aw / 31. + .45 * w1 + .25 * sin(rv.y * .07 + aw * .013));
          float foam = ss(.66, .86, (1. - mid) + .5 * (w2 - .5)) * .8 + ss(.70, .84, w1 * .6 + w2 * .55) * (1. - fall) * .6
                     + fall * sat(.68 + 1.2 * (w2 - .5) + .5 * ss(.3, 0., stp));
          foam = sat(foam) * (1. - .8 * ss(40., 400., fp));   // (from far: the river's colour)
          vec3 wc = mix(vec3(.10, .62, .62), vec3(.03, .33, .56), mid * mid);   // turquoise by the banks, a deeper blue down its middle
          vec3 nr = normalize(nrm + (uVolE * (w1 - .5) + cross(uVolM, uVolE) * (w2 - .5)) * (.18 + .4 * fall));
          alb = mix(alb, mix(wc * (.8 + .3 * w1), vec3(.92, .96, .98), foam), cv);
          alb = mix(alb, mix(vec3(.66, .60, .47), vec3(.80, .77, .70), w1) * (.8 + .3 * tex), bk * .8);
          N = normalize(mix(N, nr, cv)); gloss = mix(gloss, .35 * (1. - foam), cv);
          float fr = .2 + .8 * pow(sat(1. - dot(nr, -rdu)), 3.);
          em = mix(em, vec3(.30, .52, .78) * (.35 * fr * (1. - foam)), cv);   // the sky in it
          // sparkles: points of sunlight on the ripples near the duck; a haze of spray at the cascade's foot
          if (t < 900.) { float sk = texture(uMap, vec2(rv.y, aw + uTime * sp) * (1. / 2.3)).r * texture(uMap, p2 * (1. / 3.7) - vec2(uTime * .031, uTime * .043)).g;
            em += vec3(1.7, 1.55, 1.15) * (ss(.55, .72, sk) * (1. - ss(250., 900., t)) * max(dot(sunU, n), 0.) * cv * (1. - foam)); }
          em += vec3(.55, .6, .62) * (.3 * ss(uRiv.z + 220., uRiv.z, aw) * ss(uRiv.z - 260., uRiv.z, aw) * (cv + .5 * bk));
        }
      }
    }
    // the sun is cut off by the ground's own horizon: no light creeps past the edge of the day side
    sh *= ss(-.04, .10, dot(n0, sunU));
    // the duck's shadow on the ground (a soft round one: the duck is small, the sun is far), and the dark under it
    vec3 dk = uDuck.xyz - uCam - rd * t; float da = dot(dk, uSun);
    float du = da / uDuck.w;
    if (da > 0. && du < 9.) { float dd = length(dk - uSun * da), rs = uDuck.w * (.75 + .1 * du); sh *= 1. - .62 * ss(rs, rs * mix(.35, .1, du / 9.), dd) * ss(9., 2.5, du) / (1. + .05 * du); }
    float under = 1. - .42 * ss(2.2 * uDuck.w, .5 * uDuck.w, length(dk));
    for (int i = 0; i < 4; i++) {
      if (uCars[i].w <= 0.) continue;
      vec3 ck = uCars[i].xyz - uCam - rd * t; float ca = dot(ck, uSun), cr = uCars[i].w;
      // (like the duck's, it widens, softens and ends, within 14 radii: at dusk it was a stripe of even width and
      // strength, 20 % darker than the snow, right across the picture. Under the vehicle by day it is as it was.)
      float cu = ca / cr;
      if (cu > -1. && cu < 14.) { float cw = max(cu, 0.), rs = cr * (1.05 + .06 * cw); sh *= 1. - .8 * ss(rs, rs * mix(.5, .15, cw / 14.), length(ck - uSun * ca)) * ss(14., 4., cu) / (1. + .08 * cw); }
      under *= 1. - .5 * ss(1.5 * cr, .45 * cr, length(ck));
    }
    float dn = max(.5 - .5 * N.y, 0.);     // (never a hair under 0: its square root is taken) the Earth is always straight down, in the universe's axes
    vec3 E = SUNC * 2.4;
    float ndl = max(dot(N, sunU), 0.), snowN = 1.;
    // (near the dusk line, from close, the ground's grain went to hard-edged dark patches, a camouflage: a slope
    // that faces away from a low sun still gets the light its sunlit neighbours throw back. There the grain's
    // shading leans towards the flat ground's. From far, and with the sun well up, nothing changes.)
    { float nd0 = max(dot(n0, sunU), 0.); ndl = mix(ndl, nd0, .55 * (1. - ss(.2, .65, nd0)) * (1. - ss(200., 1200., t))); }
    if (uTint2.w > 0.) {
      // (and a little less of the sun: at noon the ground was far past white, and its glare veiled the duck)
      ndl = mix(ndl, .55 * sat((dot(N, sunU) + .55) / 1.55), uTint2.w); snowN = 1. + 3. * uTint2.w * (1. - ss(-.1, .35, dot(n0, sunU)));
      if (t < 90.) {
        // cells of 14 cm; 1 in 4 holds a grain, a round glint a pixel or two wide, lit for 1 way of looking in 5
        vec3 ps = (uFine + rdu * t) * 7., ci = mod(floor(ps), 1024.);
        float hs = fract(sin(dot(ci, vec3(12.9898, 78.233, 37.719))) * 43758.5453), h2 = fract(hs * 57.31), h3 = fract(hs * 113.7);
        float tw = fract(hs * 91.7 + dot(rdu, vec3(5.1, 7.3, 6.7)));
        float rad = max(.07, t * pix * 9.), df = length(fract(ps) - .5 - (vec3(h2, h3, fract(h2 * 31.1)) - .5) * .5);
        float glint = uTint2.w * step(.75, hs) * ss(.76, .86, tw) * ss(rad, rad * .4, df) * (1. - ss(30., 90., t));
        em += (E * (1.3 * sh * ss(0., .15, ndl)) + vec3(.55, .75, 1.) * .9) * glint;
      }
    }
    // (the sun's part is softened, sunSoft: in full sun a bright ground was far past white. Snow keeps all of it:
    // it is tuned above.)
    vec3 sunC = alb * E * (ndl * sh) * (uPond.w > .5 ? vec3(1.1, 1., .84) : vec3(1.));   // (Lake Wampo's sun is golden)
    sunC = mix(sunSoft(sunC), sunC, uTint2.w);
    col = (sunC + alb * (ownShine(alb) * (1.5 * uShineK * uShineK * dn * sqrt(dn)) + vec3(.016, .019, .028) + NIGHT * ((1. - uShineK * uShineK) * snowN * nightLift(alb)) + uGlow.rgb * (uGlow.w * .05) + lit
                 + uSky.rgb * (uSky.w * (.55 + .45 * dot(N, n0)) * ss(-.15, .25, dot(n0, sunU))))) * under;
    col += E * gloss * sh * pow(max(dot(N, normalize(sunU - rdu)), 0.), 48.) + em;
    col += uAir.rgb * (uAir.w * (uPond.w > .5 ? .3 : .8) * pow(sat(1. - dot(n, -rdu)), 3.) * ss(-.2, .5, dot(n0, sunU)));   // (Lake Wampo: clear air, not milky)
    if (uLamp.w > 0.) {   // a pool of light on the ground ahead of a vehicle
      vec3 lp = uCam + rd * t - uLamp.xyz; float al = dot(lp, uLampDir);
      if (al > 0. && al < 120.) { float sd = length(lp - uLampDir * al) / (1.1 + .38 * al); col += alb * vec3(1., .92, .72) * (uLamp.w * 1.7 * exp(-sd * sd * 2.2) * ss(0., 2.5, al) * ss(120., 50., al) / (1. + al * al * .0011)); }
    }
    }
    if (inW && onV) {
      // seen from in the lake's water: its floor, or its surface from below
      float ry = dot(rdu, normalize(uPh + uPl)), mu = max(dot(rdu, sunU), 0.);
      vec3 pf = oL + dL * t;
      if (lava > 1.5) {
        vec2 sl = (texture(uWaterTex, pf.xz / 11.).ba + .6 * texture(uWaterTex, pf.xz / 3.7 + .31).ba) * 9.;
        vec3 nw = normalize(n + (uVolE * sl.x + cross(uVolM, uVolE) * sl.y) * .5);
        float cz = dot(rdu, nw); vec3 sd = refract(rdu, -nw, 1.33);
        float win = ss(.655, .70, cz);                             // the round window overhead; outside it the water mirrors its own depth
        vec3 above = mix(vec3(.74, .88, 1.06), vec3(.30, .54, 1.), ss(0., .9, dot(sd, n))) * 1.3 + SUNC * 3. * pow(max(dot(sd, sunU), 0.), 90.);
        vec3 c = mix(fogW(0., -.4, mu, 300.) * 1.1 + vec3(.01, .03, .04), above, win);
        if (uPondB.w > 0.) { vec2 qp = pf.xz - uIsleC.xy; qp = vec2(qp.x * uIsle.z + qp.y * uIsle.w, qp.y * uIsle.z - qp.x * uIsle.w);
          c = mix(c, vec3(.035, .045, .03), ss(-2., 2., (textureLod(uPondT, qp * uPondB.x + .5, 0.).r - .5) * uPondB.y)); }   // (the land round the ponds, seen from under the water)
        col = c * exp(-LAKE_SIG * t) + fogW(uSea.w, ry, mu, t);
      } else {
        float hpf = min(pf.y + dot(pf.xz, pf.xz) / (2. * uSea.z), 0.);
        vec3 fa = lakeFloor(pf.xz, hpf, dot(nrm, uVolM), t);
        vec3 c = fa * (lakeSun(pf.xz, hpf, t) * (.3 + .7 * max(dot(nrm, sunU), 0.)) + vec3(.20, .42, .50) * exp(hpf * .005));
        col = c * exp(-LAKE_SIG * t) * ss(LFAR, LFAR * .8, t) + fogW(uSea.w, ry, mu, t);
      }
    }
  }
  vec4 o = vec4(col, 1.) * al;
  float sky = 1.;   // the depth written where the ground is not hit: the far plane, so the stars still show through the air's glow
  if (!inside && b < 0.) {
    // its air, glowing past the edge on the sunlit side
    if (uAir.w > 0.) {
      float ha = uAir.w * .5 * exp(-max(dp - r, 0.) / (.045 * r)) * ss(-.5, .4, dot(perp / max(dp, 1e-3), uSun));
      o += (1. - o.a) * vec4(uAir.rgb * 1.6, 1.) * ha;
    }
    // too far to be a disc: a steady point of its colour (the stars twinkle, a world does not)
    float wd = 1. - ss(2.5, 7., pr);
    if (wd > 0.) {
      sky = .9999999;   // a far world's point of light hides the stars behind it
      float rho = dp / (dc * pix), core = exp(-rho * rho / 7.), halo = .2 * exp(-rho * rho / 90.);
      vec3 hue = mix(uTint.rgb / max(max(uTint.r, uTint.g), max(uTint.b, .05)), uGlow.rgb, .7 * step(.01, uGlow.w));
      vec3 dcol = hue * (.5 + .9 * (.5 + .5 * dot(oc / dc, uSun)) + uGlow.w);
      o = mix(o, vec4(dcol, 1.) * o.a, wd * .8);
      o += (1. - o.a) * vec4(dcol, 1.) * wd * min(core + halo, 1.);
    }
  } else if (uAir.w > 0.) {
    float ha = uAir.w * .5 * exp(-max(dc - r, 0.) / (.045 * r)) * exp(-14. * max(b, 0.) / dc) * ss(-.5, .4, dot(oc / dc, uSun));
    o += (1. - o.a) * vec4(uAir.rgb * 1.6, 1.) * ha;
  }
  if (o.a < .002) discard;
  gl_FragDepth = al > .5 ? depthAt(rd * squeeze(t)) : sky;
  fragColor = vec4(min(throughAir(o.rgb / o.a, rd), vec3(40.)), 1.) * o.a;
}`;

// ---------------------------------------------------------------- the ringed giant
const F_GIANT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${DEPTH_GLSL}${OUT}
in vec3 vRay;
uniform vec4 uBody;
uniform vec3 uPole;     // the giant's axis = the normal of its rings
uniform vec2 uRings;    // inner and outer radius of the rings, in radii of the giant
// how much the rings stop light at r radii from the centre, and their colour
vec4 rings(float r) {
  float a = ss(uRings.x, uRings.x + .06, r) * ss(uRings.y, uRings.y - .05, r);
  vec4 n = textureLod(uMap, vec2(r * 1.9, .37), 0.), n2 = textureLod(uMap, vec2(r * 7.3, .71), 0.);
  a *= (.28 + .72 * ss(.3, .7, n.g)) * (.55 + .45 * n2.r);
  a *= 1. - .92 * ss(.045, .02, abs(r - mix(uRings.x, uRings.y, .62)));   // the dark gap
  return vec4(mix(vec3(.78, .64, .46), vec3(.95, .90, .80), n.a) * (.7 + .5 * n2.g), a * .9);
}
void main() {
  vec3 rd = normalize(vRay), oc = -uBody.xyz;
  float b = dot(oc, rd), r = uBody.w, dc = length(oc);
  vec3 perp = oc - b * rd; float dp = length(perp);
  float cov = b > 0. ? 0. : sat(.5 + (r - dp) / max(fwidth(dp), 1e-3));
  float ts = -b - sqrt(max(r * r - dp * dp, 0.));
  // the ring plane
  float dn = dot(rd, uPole), tr = -dot(oc, uPole) / (abs(dn) > 1e-5 ? dn : 1e-5);
  vec3 q = oc + rd * tr; float rr = length(q) / r;
  vec4 rg = tr > 0. ? rings(rr) : vec4(0.);
  if (cov <= 0. && rg.a < .004) discard;
  vec3 E = SUNC * 2.4;
  // the rings: lit from both sides (thin dust), dark where the giant's shadow falls
  float qa = dot(q, uSun); float qd = sqrt(max(dot(q, q) - qa * qa, 0.));
  float rsh = qa > 0. ? 1. : ss(r * .96, r * 1.04, qd);
  vec3 rc = rg.rgb * E * (.20 + .34 * abs(dot(uPole, uSun)) + .25 * pow(max(dot(rd, uSun), 0.), 6.)) * rsh;
  // the giant: bands along its latitudes, a red storm, the rings' shadow
  vec3 c = vec3(0.);
  if (cov > 0.) {
    vec3 n = normalize(oc + rd * max(ts, 0.));
    float lat = dot(n, uPole);
    vec3 e1 = normalize(cross(uPole, qrot(uFQ, vec3(.3, .2, .93)))), e2 = cross(uPole, e1);
    float lon = atan(dot(n, e2), dot(n, e1)) / TAU + uTime * .0006;
    float lod = clamp(log2(dc / r) - .5, 0., 4.);
    vec4 tb = textureLod(uMap, vec2(lon * 3., lat * 1.4), lod + 1.);
    float y = lat * 4.2 + (tb.r - .5) * .55 + (tb.b - .5) * .25 * (1. - abs(lat));
    vec4 bn = textureLod(uMap, vec2(.13 + lon * .02, y * .21), 0.);
    vec3 alb = mix(vec3(.74, .56, .36), vec3(.93, .86, .72), ss(.35, .65, bn.g));
    alb = mix(alb, vec3(.55, .30, .20), ss(.62, .80, bn.r) * .7);
    alb = mix(alb, vec3(.86, .88, .90), ss(.70, .95, abs(lat)) * .5);
    alb *= .85 + .3 * textureLod(uMap, vec2(lon * 9., y * .9), lod).a;
    vec2 sd = vec2((fract(lon - .37) - .5) * 5., (lat + .32) * 9.);
    alb = mix(alb, vec3(.70, .22, .12), ss(1., .55, length(sd)) * .85);
    float ndl = dot(n, uSun), nv = max(dot(n, -rd), 0.);
    // the rings' shadow: follow the sun's ray from here to the ring plane
    float sdn = dot(uSun, uPole); vec3 pn = n * r;
    float tq = -dot(pn, uPole) / (abs(sdn) > 1e-4 ? sdn : 1e-4);
    float shr = tq > 0. ? rings(length(pn + uSun * tq) / r).a : 0.;
    c = alb * (E * ss(-.10, .55, ndl) * max(ndl + .12, 0.) * .9 * (1. - .8 * shr) + vec3(.02, .025, .04));
    c += vec3(1., .82, .6) * pow(max(1. - nv, 0.), 3.) * ss(-.1, .4, ndl) * .9;      // its own air, glowing at the edge
  }
  // nearest first
  bool ringFirst = tr > 0. && (cov <= 0. || tr < ts);
  vec4 o = ringFirst ? vec4(rc * rg.a, rg.a) + (1. - rg.a) * vec4(c, 1.) * cov
                     : vec4(c, 1.) * cov + (1. - cov) * vec4(rc * rg.a, rg.a) * step(0., tr);
  float tt = ringFirst && rg.a > .35 ? tr : (cov > 0. ? max(ts, 0.) : tr);
  gl_FragDepth = (ringFirst && rg.a <= .35 && cov <= 0.) ? 1. : depthAt(rd * squeeze(tt));
  fragColor = vec4(min(throughAir(o.rgb / max(o.a, 1e-4), rd), vec3(40.)), 1.) * o.a;
}`;

// ---------------------------------------------------------------- the big moon's ring, from afar
// The ring is a slab of dust and far rocks about 2 km thick: each pixel walks its ray through the slab and adds
// up what it meets, so the ring is a band of fine ringlets from afar, a bright thread seen edge-on, and a haze
// with depth from inside. The big moon in the way is cut out by hand (this pass does not test depth).
const F_SLAB = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${DEPTH_GLSL}${RING_GLSL}${OUT}
in vec3 vRay;
uniform vec3 uRingU, uRingV, uRingN;
uniform vec2 uTurn;     // the ring turns: cos, sin of its angle
uniform vec4 uCut;      // a small world that floats in the ring: its centre from the camera, its radius
const float T = 1.0;    // half thickness, km
const mat2 M1 = mat2(.8, .6, -.6, .8), M2 = mat2(.28, .96, -.96, .28);
void main() {
  vec3 rd = normalize(vRay), oc = -uMoon.xyz * .001;              // km from the moon's centre
  vec3 o = vec3(dot(oc, uRingU), dot(oc, uRingV), dot(oc, uRingN)), dd = vec3(dot(rd, uRingU), dot(rd, uRingV), dot(rd, uRingN));
  float iz = 1. / (abs(dd.z) > 1e-5 ? dd.z : 1e-5);
  float ta = (-T - o.z) * iz, tb = (T - o.z) * iz;
  float t0 = max(min(ta, tb), 0.), t1 = max(ta, tb);
  // inside the ring's outer edge
  float A = max(dot(dd.xy, dd.xy), 1e-9), Bq = dot(o.xy, dd.xy), h = Bq * Bq - A * (dot(o.xy, o.xy) - uRing.y * uRing.y);
  if (h <= 0.) discard;
  float sq = sqrt(h); t0 = max(t0, (-Bq - sq) / A); t1 = min(t1, (-Bq + sq) / A);
  // the moon in the way
  float bm = dot(oc, rd), rm = uMoon.w * .001; vec3 pm = oc - bm * rd; float hm = rm * rm - dot(pm, pm);
  if (hm > 0. && bm < 0.) t1 = min(t1, -bm - sqrt(hm));
  { vec3 o2 = -uCut.xyz * .001; float b2 = dot(o2, rd), r2 = uCut.w * .001; vec3 p2 = o2 - b2 * rd; float h2 = r2 * r2 - dot(p2, p2); if (h2 > 0. && b2 < 0.) t1 = min(t1, -b2 - sqrt(h2)); }
  if (t1 <= t0) discard;
  float dt = (t1 - t0) / 6., j = ign(gl_FragCoord.xy), od = 0., tc = 0.;
  for (int i = 0; i < 6; i++) {
    float t = t0 + (float(i) + j) * dt; vec3 p = o + dd * t; float w = p.z / T;
    // near the camera the real rocks stand for the ring; only fine dust is left there
    float dn = ringDensity(length(p.xy)) * exp(-w * w * 3.5) * (.22 + .78 * ss(2., 12., t));
    od += dn * dt; tc += dn * dt * t;
  }
  if (od < 1e-4) discard;
  // where the ring is looked up. The marched mean moves with each pixel's jitter, by up to a sixth of the stretch
  // marched, which turned the ringlets to grain. So a ray that crosses the ring's middle sheet well inside its stretch
  // (the ring seen from outside) is looked up at that crossing, a point that neighbouring pixels agree on. From
  // inside the ring the jittered mean stays: there it blends the dust into a haze (steady, it drew streaks).
  tc /= od;
  float tm = -o.z * iz, um = (tm - t0) / max(t1 - t0, 1e-5);
  tc = mix(tc, tm, ss(0., .2, um) * ss(1., .8, um));
  vec3 p = o + dd * tc; float r = length(p.xy);
  vec2 g = vec2(p.x * uTurn.x + p.y * uTurn.y, -p.x * uTurn.y + p.y * uTurn.x);      // in the ring's turning frame
  // fine ringlets, and grain along them
  vec4 rl = texture(uMap, vec2(r * .43, .37)), g1 = texture(uMap, M1 * g * .053), g2 = texture(uMap, M2 * g * .29 + .3);
  float grain = (.35 + 1.1 * rl.a) * (.55 + .9 * g1.b * g2.a);
  float a = 1. - exp(-od * grain * .85);
  vec3 wp = uMoon.xyz + (uRingU * p.x + uRingV * p.y + uRingN * p.z) * 1000.;
  vec3 E = SUNC * 2.4 * moonShade(wp);
  vec3 alb = mix(vec3(.46, .40, .34), vec3(.70, .76, .86), ss(.35, .7, rl.g)) * (.6 + .5 * g2.b);
  vec3 c = alb * (E * (.14 + .34 * abs(dot(uRingN, uSun)) + .5 * pow(max(dot(rd, uSun), 0.), 8.)) + SHINE * .22 + vec3(.012));
  fragColor = vec4(min(throughAir(c, rd), vec3(40.)), 1.) * a;
  // behind whatever solid stands nearer than where the ray enters the ring (the wall of a hollow the camera is down in:
  // the test against the moon's ball above knows nothing of the hollows)
  gl_FragDepth = depthAt(rd * squeeze(t0 * 1000.));
}`;

export function createBodies({ Q }, U, L) {
  const over = { depthTest: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
  const hull = new THREE.IcosahedronGeometry(1, 0); hull.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const box = new THREE.BoxGeometry(2, 2, 2); box.boundingSphere = hull.boundingSphere;
  const meshes = [], items = [], byId = {}, itemOf = {};
  const add = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; meshes.push(m); return m; };
  // each body keeps its centre in the universe; uBody is that centre as seen from the camera, set every frame
  const seen = (c, r, more) => { const u = { value: new THREE.Vector4(0, 0, 0, r) }; items.push({ c, u, r, mesh: null, ...more }); return u; };
  const RE = 600 * KM;   // the Earth's radius (main.js bends its world as a ball of 600 km)
  // a world's volcano as its shader wants it (zeros: none)
  const volcU = (V, r, riv) => {
    const m = new THREE.Vector3(1, 0, 0), e = new THREE.Vector3(0, 1, 0), hl = [0, 0].map(() => [new THREE.Vector3(), new THREE.Vector3()]), u = new THREE.Vector4();
    if (V) {
      m.set(V.mx, V.my, V.mz); e.crossVectors(m, new THREE.Vector3(0.3, 0.2, 0.93)).normalize(); u.set(V.foot, V.Rm, V.lake - r, V.Rc);
      [V.Dm, V.Dc].forEach((D, i) => { const c = m.clone().multiplyScalar(D), h = hl[i][0].set(Math.round(c.x / 64) * 64, Math.round(c.y / 64) * 64, Math.round(c.z / 64) * 64); hl[i][1].copy(c).sub(h); });
    }
    return { uVol: { value: u }, uCone: { value: V && V.C ? V.C : 0 }, uVolM: { value: m }, uVolE: { value: e }, uMndH: { value: hl[0][0] }, uMndL: { value: hl[0][1] }, uCrtH: { value: hl[1][0] }, uCrtL: { value: hl[1][1] },
      uRiv: { value: riv ? (riv.u = new THREE.Vector4(riv.water ? 2 : 0, riv.th0, riv.lakeR, riv.rim)) : new THREE.Vector4() }, ...riverUniforms(riv, THREE.Vector4) };
  };
  const world = (wd) => {
    const k = wd.look, v4 = (a, w) => new THREE.Vector4(a ? a[0] : 0, a ? a[1] : 0, a ? a[2] : 0, a && a.length > 3 ? a[3] : w), Lt = wd.lat;
    const uAlt = { value: 1e6 }, uPh = { value: new THREE.Vector3() }, uPl = { value: new THREE.Vector3() };
    const m = add(hull, worldMaterial({ vert: VERT, frag: F_WORLD, side: THREE.BackSide, ...over, uniforms: { ...U,
      uBody: seen(wd.c, wd.r, { uAlt, uPh, uPl, far: k.far || 0 }), uAlt, uPh, uPl,
      uSky: { value: v4(k.sky, 0) }, uPond: { value: v4(k.pond, 0) }, uIsle: { value: new THREE.Vector4() }, uPondT: { value: null }, uPondB: { value: new THREE.Vector4() }, uIsleC: { value: new THREE.Vector3() }, uSea: { value: new THREE.Vector4() }, uAxes: { value: new THREE.Matrix3().multiplyScalar(wd.r * (k.air ? 1.62 : 1.27)) },
      uShineK: { value: RE / (RE + Math.max(wd.c.y, 0)) },
      uTint: { value: v4(k.tint, 0) }, uTint2: { value: v4((k.tint2 || [0, 0, 0]).slice(0, 3).concat(k.snow || 0), 0) }, uCap: { value: v4(k.cap || [0, 0, 0, 2], 2) }, uGlow: { value: v4(k.glow, 0) },
      uAir: { value: v4(k.air, 0) }, uLook: { value: v4(k.bands || [0, 0, 0, 1], 1) }, uFloor: { value: v4(k.floor || [0.75, 0.75, 0.75], 0) },
      uMeadow: { value: new THREE.Vector4(k.meadow ? k.meadow[0] : 0, k.meadow ? k.meadow[1] : 0, Lt.volc ? lakeRadius(Lt.volc) : 1, (k.meadow && k.meadow[2]) || 0) },
      uCrA: { value: new THREE.Vector4(...Lt.A) }, uCrB: { value: new THREE.Vector4(...Lt.B) }, uCrQ: { value: new THREE.Vector4(...Lt.Q) }, uSeed: { value: Lt.seed }, ...volcU(Lt.volc, wd.r, Lt.riv) } }), -21);
    items[items.length - 1].mesh = m; byId[wd.id] = m.material.uniforms; itemOf[wd.id] = items[items.length - 1];
  };
  // the giant's hull: a box around its rings, flat along its axis (its axes are set in update: they turn with the frame)
  const Gt = L.giant, gAxes = new THREE.Matrix3(), gPole = new THREE.Vector3();
  add(box, worldMaterial({ vert: VERT, frag: F_GIANT, side: THREE.BackSide, ...over, uniforms: { ...U,
    uBody: seen(Gt.c, Gt.r), uAxes: { value: gAxes }, uPole: { value: gPole }, uRings: { value: new THREE.Vector2(Gt.r0, Gt.r1) } } }), -22);
  items[items.length - 1].mesh = meshes[meshes.length - 1];
  for (const wd of L.worlds) world(wd);
  const balls = items.slice();   // the giant and the worlds: drawn from the farthest to the nearest
  // the ring sheet
  const R = L.ring, M = L.moon, rU = new THREE.Vector3(), rV = new THREE.Vector3(), rN = new THREE.Vector3(), slabAxes = new THREE.Matrix3();
  const ringU = { uRingU: { value: rU }, uRingV: { value: rV }, uRingN: { value: rN }, uRing: { value: new THREE.Vector4(R.r0 / KM, R.r1 / KM, R.lane / KM, R.laneW / KM) }, uTurn: { value: new THREE.Vector2(1, 0) } };
  add(box, worldMaterial({ vert: VERT, frag: F_SLAB, side: THREE.BackSide, ...over, depthTest: true, depthWrite: false, uniforms: { ...U, ...ringU,
    uBody: seen(M.c, M.r), uAxes: { value: slabAxes }, uCut: items.find((it) => it.c === L.worlds[2].c).u } }), -19);

  const v = new THREE.Vector3(), ax = new THREE.Vector3(), az = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  const cols = (m, a, ea, b, eb, c, ec) => m.set(a.x * ea, b.x * eb, c.x * ec, a.y * ea, b.y * eb, c.y * ec, a.z * ea, b.z * eb, c.z * ec);
  let rev = -1;
  // F: the frame (common.js), camU: the camera in the universe
  function update(F, camU) {
    for (const it of items) {
      v.copy(it.c).sub(camU); it.d = v.length();
      if (it.uAlt) {
        // the camera from the world's centre, in two parts that single precision holds exactly; its height above the ball
        const al = it.d - it.r; it.uAlt.value = Math.abs(al) < 0.01 ? 0.01 : al;
        const hx = -Math.round(v.x / 64) * 64, hy = -Math.round(v.y / 64) * 64, hz = -Math.round(v.z / 64) * 64;
        it.uPh.value.set(hx, hy, hz); it.uPl.value.set(-v.x - hx, -v.y - hy, -v.z - hz);
      }
      F.dirToGame(v); it.u.value.set(v.x, v.y, v.z, it.r);
      if (it.far) it.mesh.visible = it.d < it.far;   // a world nobody is near is not drawn at all
      if (it.bias) it.d -= it.bias;                   // (drawn just after what shares its middle)
    }
    balls.sort((p, q) => q.d - p.d);
    for (let i = 0; i < balls.length; i++) balls[i].mesh.renderOrder = -28 + 8 * i / balls.length;
    if (rev === F.rev) return;
    rev = F.rev;
    F.dirToGame(gPole.copy(Gt.n));
    ax.crossVectors(Gt.n, Z).normalize(); az.crossVectors(ax, Gt.n); F.dirToGame(ax); F.dirToGame(az);
    const e = Gt.r * Gt.r1 * 1.02; cols(gAxes, ax, e, gPole, Gt.r * 1.02, az, e);
    F.dirToGame(rU.copy(R.u)); F.dirToGame(rV.copy(R.v)); F.dirToGame(rN.copy(R.n));
    // (columns v, n, u: a right-handed set, or the hull's faces would turn inside out and vanish from inside)
    cols(slabAxes, rV, R.r1 * 1.01, rN, 1.05 * KM, rU, R.r1 * 1.01);
  }
  // something made later that sorts with the worlds: { c (its middle, the universe), r, mesh, u (its uBody), bias }
  const reg = (it) => { items.push(it); balls.push(it); };
  return { meshes, ringU, update, reg, uniformsOf: (id) => byId[id], setFar: (id, far) => { const it = itemOf[id]; if (it) it.far = far; }, calls: 2 + L.worlds.length, tris: 24 + 20 * L.worlds.length };
}

import { BIOME_GLSL } from '../land/biome.js';

export const ATMO_GLSL = /* glsl */`
${BIOME_GLSL}
const vec3 SKY_ZEN = vec3(.050, .185, .62);
const vec3 SKY_MID = vec3(.20, .46, .92);
const vec3 SKY_HOR = vec3(.62, .80, .98);
const vec3 SUN_WARM = vec3(1., .78, .50);
// the scattered light of the sky along rd, without the sun disc and the cirrus (cheap: used by the haze too).
// bw = the biome weights at the camera: the mountains have a harder, deeper blue, the snow country a pale milky
// sky, the desert a tan horizon under a deep zenith.
vec3 skyAirB(vec3 rd, vec4 bw) {
  float y = max(rd.y, 0.);
  float mu = max(dot(rd, uSunT), 0.);
  // out of the air (uSpace -> 1) the gradient squeezes down onto the horizon and the zenith goes black
  float k = mix(1., 9., uSpace);
  float t = 1. - exp(-y * 3.2 * k);                       // 0 on the horizon, 1 overhead
  vec3 hor = SKY_HOR, mid = SKY_MID, zen = SKY_ZEN;
  if (bw.x < .999) {
    hor = hor * bw.x + vec3(.56, .78, 1.) * bw.y + vec3(.86, .90, .95) * bw.z + vec3(.95, .82, .60) * bw.w;
    mid = mid * bw.x + vec3(.15, .40, .95) * bw.y + vec3(.46, .62, .86) * bw.z + vec3(.30, .50, .84) * bw.w;
    zen = zen * bw.x + vec3(.032, .14, .60) * bw.y + vec3(.13, .26, .55) * bw.z + vec3(.045, .16, .58) * bw.w;
  }
  vec3 c = mix(hor, mid, ss(0., .42, t));
  c = mix(c, zen, ss(.30, 1., t));
  // a warm wash around the sun and along the horizon under it
  c += SUN_WARM * (pow(mu, 5.) * .16 + pow(mu, 40.) * .30) * (1. - .5 * t);
  c = mix(c, c * vec3(1.06, 1.0, .90) + vec3(.05, .03, 0.), (1. - t) * pow(mu, 3.) * .6);
  // day and night (src/game/daynight.js): the day's sky fades; at dusk a violet sky with an orange glow over the
  // place where the sun goes down; at night a deep blue, darker overhead
  if (uNk.x < .999) {
    vec2 sh = uSunT.xz + vec2(1e-4, 0.);
    float side = pow(sat(dot(normalize(rd.xz + vec2(1e-4, 0.)), normalize(sh)) * .5 + .5), 2.5);
    vec3 dk = vec3(.17, .14, .30) * (1. - t * .55) + vec3(2.3, .78, .20) * side * exp(-y * 4.2) + vec3(1.7, .62, .22) * pow(max(dot(rd, uSunT), 0.), 6.) * 1.2;
    vec3 nk = mix(vec3(.020, .034, .080), vec3(.006, .011, .032), t);
    c = c * uNk.x + dk * uNk.y + nk * uNk.z;
  }
  float fade = (1. - uSpace) * mix(1., exp(-y * 14.), uSpace);
  return c * 2.2 * fade;
}
vec3 skyAir(vec3 rd) { return skyAirB(rd, biomeW(uCam.xz)); }
// high cirrus: streaks on a ceiling far above, so they drift past with the camera's own speed
// (whole numbers of repeats over the world's period, 65,536 m: no jump when the duck goes round the world)
float cirrus(vec3 rd) {
  if (rd.y < .035 || uCam.y > 9500.) return 0.;
  vec2 q = (rd.xz / rd.y) * (9500. - uCam.y) + uCam.xz;
  float a = texture(uDetailTex, q * vec2(3., 1.) / 65536. + vec2(uTime * .0004, 0.)).a;
  float b = texture(uDetailTex, q.yx * vec2(7., 2.) / 65536. + .31).a;
  float m = ss(.50, .80, a * .72 + b * .42);
  return m * ss(.035, .16, rd.y) * (1. - ss(6500., 9500., uCam.y)) * .55;
}
// the colour of the sky along a direction (HDR, linear; the sun disc is in it)
vec3 skyCol(vec3 rd) {
  vec3 c = skyAir(rd);
  float mu = max(dot(rd, uSunT), 0.);
  float ci = cirrus(rd);
  c = mix(c, (vec3(.95, .97, 1.) * 2.5 * (uAmbK * .7 + LK * .3) + SUN_WARM * uSunC * pow(mu, 8.) * 2. + vec3(1.5, .62, .42) * uNk.y * 1.3) * (1. - uSpace), ci);
  c += SUN_WARM * uSunC * (pow(mu, 400.) * .9 + pow(mu, 3000.) * 36.) * (1. - uSpace) * (1. - ci * .6);
  if (uMoonC.x > 0.) {   // the moon (at night uSun is the moon: daynight.js), with grey seas on it
    float mm = dot(rd, uSun), md = ss(.99984, .99991, mm);
    float sea = md > 0. ? texture(uDetailTex, (rd.xz - uSun.xz) * 9. + .37).a : 0.;
    c += uMoonC * (md * (.72 + .5 * ss(.35, .7, sea)) + pow(max(mm, 0.), 900.) * .35 + pow(max(mm, 0.), 40.) * .03) * (1. - uSpace) * (1. - ci * .5);
  }
  c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * vec3(.30, .33, .38), uGloom * (1. - uSpace)); // FROM LAB: the storm's grey sky
  return c;
}
// the air between the camera and a lit point wp: c is the point's colour, rd the view ray, da the length of
// the ray's part that runs through air (metres). The air is densest at sea level and thins with height
// (scale height 1.6 km), so islands sink into a blue distance while the view from high up stays clear.
vec3 airHaze(vec3 c, vec3 wp, vec3 rd, float da) {
  float y0 = max(uCam.y, 0.) / 1600., y1 = max(wp.y, 0.) / 1600.;
  float dy = y1 - y0;
  float dens = abs(dy) > .002 ? (exp(-y0) - exp(-y1)) / dy : exp(-y0);     // mean density along the ray
  vec4 bw = biomeW(uCam.xz);
  float od = da * dens * dot(bw, vec4(1., .7, 2.4, 1.7));        // clear mountain air, snow mist, desert dust
  vec3 T = exp(-od * vec3(.000030, .000042, .000062));                    // blue goes first: far things turn blue
  float hz = 1. - exp(-od * .000036);
  // what the air itself sends back: the horizon's colour towards that side, a little deeper than the sky
  vec3 hd = normalize(vec3(rd.x, .045, rd.z));
  vec3 air = skyAirB(hd, bw) * (vec3(.80, .90, 1.02) * (1. - bw.w) + vec3(.98, .90, .78) * bw.w);
  air = mix(air, vec3(dot(air, vec3(.3, .5, .2))) * vec3(.36, .39, .44), uGloom); // FROM LAB: grey distance in the storm
  float keep = 1. - uSpace;
  return mix(c, c * T + air * hz, keep);
}
`;

// (fragment shaders only: it measures its pixels with fwidth)
export const NIGHT_SKY_GLSL = /* glsl */`
// the stars and the Milky Way, for the sky dome only (not in reflections: on the waves they would only flicker).
// They are fixed to the sky's own frame (uStarM), which turns with the night.
vec3 nightSky(vec3 rd) {
  float k = uNk.z * (1. - uSpace) * ss(0., .12, rd.y);
  if (k < .004) return vec3(0.);
  vec3 q = rd * uStarM;
  vec3 p = q * 150., id = floor(p), f = p - id - .5;
  float h = h21(id.xy + id.z * 37.31 + 11.3), h2 = h21(id.zx * 1.71 + id.y * 9.17 + 3.1);
  float w = max(length(fwidth(p)), 1e-3);
  vec3 o = vec3(h, h2, fract(h * 7.31 + h2 * 3.17)) * .5 - .25;
  float r = max(w * .75, .05), st = ss(r, r * .25, length(f - o)) * step(.952, h2);   // (about a pixel and a half, whatever the screen)
  float b = pow(fract(h * 13.7), 6.) * 7. + .55;
  vec3 col = mix(vec3(.75, .85, 1.2), vec3(1.2, .95, .7), fract(h * 3.3)) * b * st * (.8 + .2 * sin(uTime * 3. + h * 40.));
  // the Milky Way: a band across the sky, cloudy, with a dark lane
  float g = dot(q, vec3(.3511, .6081, .7120));
  float band = exp(-g * g * 16.);
  if (band > .01) {
    vec2 u = vec2(dot(q, vec3(.9363, -.2280, -.2670)), g);
    float n = texture(uDetailTex, u * vec2(.7, 2.6) + .31).a * .6 + texture(uDetailTex, u * vec2(2.3, 7.) + .7).a * .4;
    float lane = ss(.1, .0, abs(g + .03 * sin(u.x * 9.))) * .65;
    col += (vec3(.30, .36, .62) * (.25 + 1.1 * n * n) + vec3(.35, .28, .22) * band * n) * band * .45 * (1. - lane);
  }
  // shooting stars: now and then one streaks down across the sky in about a second (a 5 s slot holds one at most,
  // about half of them do: six or so a minute). Each is an arc of a great circle; its bright head leaves a short tail.
  {
    float slot = floor(uTime / 5.), tt = uTime - slot * 5.;
    float a1 = h21(vec2(slot, 7.13)), a2 = h21(vec2(slot * 1.37, 2.71)), a3 = h21(vec2(slot * .71, 5.3));
    if (a3 < .5 && tt < 1.1) {
      float az = a1 * 6.2832, el = .45 + .6 * a2;                       // where it starts: 26 to 60 degrees up
      vec3 p0 = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el));
      vec3 up = normalize(vec3(0., 1., 0.) - p0 * p0.y), t0 = cross(up, p0);
      float dn = .35 + .5 * fract(a2 * 13.7), sd = fract(a1 * 31.7) < .5 ? -1. : 1.;
      vec3 dv = t0 * cos(dn) * sd - up * sin(dn), nn = cross(p0, dv);  // its way, slanting down; the arc's plane
      float head = tt / 1.1 * .38, along = atan(dot(rd, dv), dot(rd, p0)), off = dot(rd, nn);
      float px = length(fwidth(rd)), sl = (head - along) / .13;
      float line = ss(px * 1.4, px * .2, abs(off)) * step(0., sl) * step(sl, 1.);
      float life = ss(0., .12, tt) * ss(1.1, .75, tt);
      col += vec3(1., .94, .82) * line * (1. - sl) * (1. - sl) * 5. * life + vec3(1., .9, .7) * ss(px * 3., 0., length(rd - (p0 * cos(head) + dv * sin(head)))) * 6. * life;
    }
  }
  return col * k;
}
`;

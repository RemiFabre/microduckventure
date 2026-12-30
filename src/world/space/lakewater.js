// ============================================================================
// The lake's water, for anything drawn in it or under it (Lake Wampo): the game's own sea optics (shaderlib.js:
// SIG, KD, WCOL, SUNC, uFar, uWaterTex), counted from the lake's level instead of the game's y = 0. So the lake
// reads like the Earth's sea from far or near, in whatever frame the game's coordinates are.
// Use: ${GLSL_COMMON}${SPACE_GLSL}${LAKE_GLSL} in a shader whose uniforms hold `uSea` (wampo.js's `air` has it).
// ============================================================================
export const LAKE_GLSL = /* glsl */`
// (this lake is far clearer than the sea: light goes 6 times deeper and things are seen 6 times
// farther, so that its floor, 200 m down, is a place to look at and a sleeper 600 m long can be seen whole)
const vec3 LAKE_SIG = SIG * .15, LAKE_KD = KD * .15; const float LFAR = 900.;
uniform vec4 uSea;   // x = the lake's depth in its middle (m; 0: no lake to go down into), y = the height of the bar's cone (m), z = the radius of its level (m), w = the camera's height above the water (m; under 0: in it)
// the light scattered into a ray of length d in the water. roY: where it starts, counted from the level (m, 0 or
// under); rdY: how much it climbs (-1..1); mu: its cosine to the sun
vec3 fogW(float roY, float rdY, float mu, float d) {
  vec3 a = LAKE_SIG - LAKE_KD * rdY; a = mix(a, vec3(1e-4), step(abs(a), vec3(1e-4)));
  vec3 I = (1. - exp(-a * d)) / a; float m2 = mu * mu;
  return WCOL * LAKE_SIG * exp(LAKE_KD * min(roY, 0.)) * I * (1.22 + .3 * m2 * m2);
}
// the dancing lines of light on things under the water. q: the place on the lake's plane (m); d: how far it is seen from
float lakeCaus(vec2 q, float d) {
  float c = min(.45 + 1.5 * pow(max(texture(uWaterTex, q / 4.1).r - .85, 0.), 1.4) * (.35 + texture(uWaterTex, q.yx / 6.9 + .37).r * 1.1), 3.);
  return mix(c, .85, ss(30., 95., d));
}
// the sun's light at a point hp metres from the level (under 0: in the water, dimmed by the water above it)
// (deep down its lines are soft: at full strength 130 m down they were all one saw of the floor)
vec3 lakeSun(vec2 q, float hp, float d) { return hp < 0. ? SUNC * exp(LAKE_KD * hp) * mix(lakeCaus(q, d), 1., .7 * ss(-20., -120., hp)) : SUNC; }
// a lit point as the camera sees it through the lake's water. rel: the point from the camera (the game's axes);
// hp: the point's height above the level (m); up: the lake's up (the game's axes). In the air it comes back as it is.
vec3 lakeMedium(vec3 c, vec3 rel, float hp, vec3 up) {
  float d = length(rel), hc = uSea.w; vec3 rd = rel / max(d, 1e-4);
  float mu = max(dot(rd, uSun), 0.), ry = dot(rd, up);
  if (hc <= 0.) {
    if (hp > 0.) d *= hc / min(hc - hp, -1e-3);                    // only the part of the way that is in the water
    return c * exp(-LAKE_SIG * d) * ss(LFAR, LFAR * .8, d) + fogW(hc, ry, mu, d);
  }
  if (hp >= 0.) return c;
  float dw = d * -hp / max(hc - hp, 1e-3);
  float rw = ry * 1.33 / sqrt(1. + ry * ry * .7689);              // the ray bends as it goes in
  return c * exp(-LAKE_SIG * dw * 1.3) + fogW(0., rw, mu, dw) * 2.6;
}
`;

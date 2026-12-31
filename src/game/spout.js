import * as THREE from 'three';
import { G, GLSL_COMMON } from '../core/shaderlib.js';
import { WORLD, terrain } from '../world/terrain.js';
import { sin, cos, max, min, hypot, atan2, clamp, damp, PI } from '../core/math.js';

const H = 400;              // from the sea to the cloud's belly
const R0 = 11, R1 = 70;     // the funnel's radius at the sea and under the cloud
const TOP = 300;            // how high it carries the boat
const NA = 40, NH = 56, ND = 260;

// the same shape on the CPU (the boat's path) and on the GPU (the mesh)
export const spoutR = (h) => R0 + (R1 - R0) * Math.pow(clamp(h / H, 0, 1), 2.2);
const SHAPE_GLSL = /* glsl */`
uniform vec3 uBase; uniform float uT;
float spR(float h) { return ${R0.toFixed(1)} + ${(R1 - R0).toFixed(1)} * pow(clamp(h / ${H.toFixed(1)}, 0., 1.), 2.2); }
vec2 spAxis(float h) { float k = sin(3.14159 * clamp(h / ${H.toFixed(1)}, 0., 1.)); return vec2(sin(uT * .31 + h * .004), cos(uT * .23 + h * .003)) * 16. * k; }
`;
const spAxis = (h, t, out) => { const k = sin(PI * clamp(h / H, 0, 1)); out.x = sin(t * 0.31 + h * 0.004) * 16 * k; out.z = cos(t * 0.23 + h * 0.003) * 16 * k; return out; };

const V_COL = /* glsl */`
${GLSL_COMMON}
${SHAPE_GLSL}
uniform float uSkirt;
out vec3 vW; out vec3 vN; out vec2 vP;
void main() {
  float a = position.x, h = position.y;   // (angle, height) of the lattice
  float r;
  if (uSkirt > .5) { // the spray at the foot: a wide bush of mist, highest half-way out
    float k = h; h = k * 34. * (1. - .5 * k); r = 12. + 42. * pow(max(k, 0.), .7);
  } else r = spR(h);
  r *= 1. + .07 * sin(a * 3. + h * .05 - uT * 4.) + .04 * sin(a * 7. - h * .11 + uT * 6.);
  vec2 ax = spAxis(h);
  vec3 wp = uBase + vec3(ax.x + cos(a) * r, h, ax.y + sin(a) * r);
  vW = wp; vN = normalize(vec3(cos(a), uSkirt > .5 ? .6 : -.15, sin(a))); vP = vec2(a, h);
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(wp), 1.);
}`;
const F_COL = /* glsl */`
${GLSL_COMMON}
uniform float uT; uniform float uSkirt; uniform float uOn; uniform float uMood; uniform float uIn;
in vec3 vW; in vec3 vN; in vec2 vP;
layout(location = 0) out highp vec4 fragColor;
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 v = vW - uCam; float d = length(v); vec3 rd = v / d;
  float a = vP.x, h = vP.y;
  // streaks that twist up the column and turn with it
  float u = a / 6.2831853 * 9. + h * .035 - uT * 1.9;
  float s = vn(vec2(u, h * .045 - uT * .8)) * .65 + vn(vec2(u * 2.7, h * .12 - uT * 2.3)) * .35;
  float edge = clamp(1. - abs(dot(normalize(vN), rd)), 0., 1.);          // thicker at the silhouette: it reads as a tube
  // (clamped: the dot of two unit vectors can round past 1, and pow() of a negative is NaN on Metal)
  float al = (.42 + .55 * pow(edge, 1.3) * (1. - uIn)) * (.55 + .75 * s);
  if (uSkirt > .5) { // spray: puffs that boil up and out, not a sheet
    float q = vn(vec2(a / 6.2831853 * 14. - uT * .9, h * .16 - uT * 1.7)) * .6 + vn(vec2(a / 6.2831853 * 31. + uT * .5, h * .4 - uT * 2.9)) * .4;
    al = ss(.32, .78, q) * ss(1., .45, h / 34.) * (.75 + .25 * edge) * .9; s = q;
  }
  else al *= ss(0., 14., h) * ss(${H.toFixed(1)}, ${(H - 70).toFixed(1)}, h);                    // into the spray below, into the cloud above
  al *= ss(2., 9., d) * uOn;
  // riding inside it: thinner, and soft where its walls turn away (seen from in there they read as flat bands)
  if (uSkirt < .5) al *= mix(1., .55 * ss(.97, .72, edge) * ss(4., 30., d), uIn);                                              // thin close to the lens: riding inside it is riding in mist
  float lit = .5 + .8 * max(dot(normalize(vN), uSun), 0.);
  // storm grey water, lighter streaks; darker up under the cloud; the spray at its foot is white
  vec3 col = mix(vec3(.13, .16, .21), vec3(.62, .68, .76), s * s) * lit * mix(1.5, .8, ss(80., ${H.toFixed(1)}, h));
  if (uSkirt > .5) col = mix(vec3(.55, .62, .7), vec3(1.25, 1.3, 1.35), s) * lit * 1.4;
  // in the storm's grey the column turns paler and thicker, so that it still stands out
  else { col = mix(col, vec3(.8, .84, .9) * lit * mix(1.35, .9, ss(80., ${H.toFixed(1)}, h)), uMood * .5); al *= 1. + .35 * uMood; }
  col = applyMedium(col * SKL, vW);
  al = clamp(al, 0., .92);
  fragColor = vec4(col * al, al);
}`;
const V_DROP = /* glsl */`
${GLSL_COMMON}
${SHAPE_GLSL}
in vec4 iS; out vec2 vUv; out float vA;
void main() {
  // each droplet climbs the column on its own spiral, then starts again at the foot
  float k = fract(iS.x + uT * (.05 + .04 * iS.y)), h = k * ${(H * 0.92).toFixed(1)};
  float r = spR(h) * (.75 + .6 * iS.z), a = iS.w * 6.2831853 + uT * (1.6 + 2. * iS.y) * ${R0.toFixed(1)} / spR(h) * 2.;
  vec2 ax = spAxis(h);
  vec3 wp = uBase + vec3(ax.x + cos(a) * r, h, ax.y + sin(a) * r);
  vec4 mv = viewMatrix * vec4(bend(wp), 1.);
  float sz = (.5 + 1.6 * iS.y) * (1. + h / 120.);
  mv.xy += position.xy * sz;
  vUv = position.xy; vA = sin(3.14159 * k) * smoothstep(3., 12., -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const F_DROP = /* glsl */`
precision highp float; in vec2 vUv; in float vA; uniform float uOn; uniform vec3 uLc, uAmbK;
layout(location = 0) out highp vec4 fragColor;
void main() { float a = smoothstep(1., .1, length(vUv)) * vA * .55 * uOn; fragColor = vec4(vec3(1.5, 1.6, 1.7) * (uAmbK * .6 + uLc * vec3(.235, .25, .276)) * a, a); }`;   // (the day's light: shaderlib.js SKL)

const V_SHAFT = /* glsl */`
${GLSL_COMMON}
uniform vec3 uCloud;
out vec3 vW; out vec2 vP; out vec3 vN;
void main() { float a = position.x, y = position.y; float r = 230. - 40. * (1. - y / 400.);
  vW = uCloud + vec3(cos(a) * r, y - uCloud.y, sin(a) * r * .75); vP = vec2(a, y); vN = normalize(vec3(cos(a), 0., sin(a) / .75)); gl_Position = projectionMatrix * viewMatrix * vec4(bend(vW), 1.); }`;
const F_SHAFT = /* glsl */`
${GLSL_COMMON}
uniform float uT; uniform float uOn; uniform vec3 uCloud;
in vec3 vW; in vec2 vP; in vec3 vN;
layout(location = 0) out highp vec4 fragColor;
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float d = length(vW - uCam), s = vn(vec2(vP.x * 40., vP.y * .02 + uT * 1.5)) * .6 + vn(vec2(vP.x * 9., vP.y * .006 + uT * .4)) * .4;
  float cr = length((uCam.xz - uCloud.xz) / vec2(230., 172.));
  // (where the shell turns away from the eye both its walls overlap: faded there, so its outline is soft, not a hard band)
  vec3 e = uCam - vW; float face = abs(dot(vN, normalize(vec3(e.x, 0., e.z) + vec3(1e-4, 0., 0.))));
  float al = (.07 + .13 * s) * ss(0., 60., vP.y) * ss(400., 330., vP.y) * ss(120., 600., d) * ss(.95, 1.5, cr) * ss(.08, .5, face) * uOn;
  vec3 col = applyMedium(vec3(.32, .36, .44) * SKL, vW);
  fragColor = vec4(col * al, al);
}`;
const NRAIN = 1600;
const V_RAIN = /* glsl */`
precision highp float;
uniform vec3 uCamP; uniform float uT; uniform float uOn;
in vec4 iR; out float vA; out float vU;
void main() {
  // a 70 m box of streaks round the camera, falling at 34 m/s, wrapped so that it never ends
  vec3 o = iR.xyz * 70.; o.y = mod(o.y - uT * 34. - uCamP.y, 70.) + uCamP.y - 35.;
  o.x = mod(o.x - uCamP.x, 70.) + uCamP.x - 35.; o.z = mod(o.z - uCamP.z, 70.) + uCamP.z - 35.;
  vec3 a = o, b = o + vec3(0., -1.7 - 1.1 * uOn, 0.), q = position.y > .5 ? b : a;
  vec3 side = normalize(cross(vec3(0., 1., 0.), cameraPosition - q) + vec3(1e-5, 0., 0.)) * (.022 + .02 * uOn) * (position.x * 2. - 1.);
  gl_Position = projectionMatrix * viewMatrix * vec4(q + side, 1.);
  vA = uOn * (.25 + .5 * iR.w) * smoothstep(2., 8., length(q - cameraPosition)) * (q.y > 0. ? 1. : 0.); vU = position.x;
}`;
const F_RAIN = /* glsl */`
precision highp float; in float vA; in float vU;
layout(location = 0) out highp vec4 fragColor;
void main() { float u = clamp(vU, 0., 1.) * 2. - 1.; float a = clamp((1. - u * u) * vA * .55, 0., 1.); fragColor = vec4(vec3(.75, .8, .88) * a, a); }`;

const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export function createSpout({ scene, P, home }) {
  const group = new THREE.Group(); group.name = 'lab-spout'; scene.add(group);
  // where it stands: under the cloud, or the nearest open water around it (the boat needs a sea)
  const base0 = new THREE.Vector3(home.x, 0, home.z);
  {
    let best = null;
    for (let ring = 0; ring <= 14 && !best; ring++) for (let i = 0; i < Math.max(1, ring * 8); i++) {
      const a = (i / Math.max(1, ring * 8)) * 2 * PI, x = home.x + cos(a) * ring * 45, z = home.z + sin(a) * ring * 45;
      // deep enough all round its wandering circle (40 m) and the boat's way in
      let ok = true; for (let j = 0; j < 8 && ok; j++) { const b = (j / 8) * 2 * PI; if (terrain(x + cos(b) * 70, z + sin(b) * 70) > -4) ok = false; }
      if (ok && terrain(x, z) < -5) best = { x, z };
    }
    if (best) base0.set(best.x, 0, best.z);
  }
  const U = { uBase: { value: new THREE.Vector3() }, uT: { value: 0 }, uOn: { value: 1 }, uMood: { value: 0 }, uIn: { value: 0 } };
  const lattice = (rows, top) => { // (angle, height) points; the angle closes the loop, two triangles per cell
    const p = [], ix = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= NA; i++) p.push((i / NA) * 2 * PI, top(j / rows), 0);
    for (let j = 0; j < rows; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
  };
  const colMat = (skirt) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_COL, fragmentShader: F_COL, uniforms: { ...G, ...U, uSkirt: { value: skirt } }, side: THREE.DoubleSide, ...PREMUL });
  const column = new THREE.Mesh(lattice(NH, (k) => H * k), colMat(0)); column.frustumCulled = false; column.renderOrder = 22; group.add(column);
  const skirt = new THREE.Mesh(lattice(8, (k) => k), colMat(1)); skirt.frustumCulled = false; skirt.renderOrder = 23; group.add(skirt);
  const dg = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2); dg.index = quad.index; dg.setAttribute('position', quad.attributes.position);
  { const s = new Float32Array(ND * 4); let seed = 11; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; for (let i = 0; i < ND * 4; i++) s[i] = r(); dg.setAttribute('iS', new THREE.InstancedBufferAttribute(s, 4)); }
  dg.instanceCount = ND;
  const drops = new THREE.Mesh(dg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_DROP, fragmentShader: F_DROP, uniforms: { ...G, ...U }, ...PREMUL }));
  drops.frustumCulled = false; drops.renderOrder = 24; group.add(drops);

  // the rain: a shaft under the cloud, and streaks round the camera while it is under it
  const cloudC = new THREE.Vector3(home.x, home.y, home.z), RU = { uCloud: { value: cloudC }, uCamP: { value: new THREE.Vector3() }, uRainOn: { value: 0 } };
  const shaft = (() => {
    const p = [], ix = [], NA2 = 48, NV = 6;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NA2; i++) p.push((i / NA2) * 2 * PI, 400 * j / NV, 0);
    for (let j = 0; j < NV; j++) for (let i = 0; i < NA2; i++) { const a = j * (NA2 + 1) + i, b = a + NA2 + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_SHAFT, fragmentShader: F_SHAFT, uniforms: { ...G, ...U, uCloud: RU.uCloud }, side: THREE.DoubleSide, ...PREMUL }));
    m.frustumCulled = false; m.renderOrder = 20; group.add(m); return m;
  })();
  const rain = (() => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
    const r = new Float32Array(NRAIN * 4); let sd = 23; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }; for (let i = 0; i < NRAIN * 4; i++) r[i] = R();
    g.setAttribute('iR', new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = NRAIN;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_RAIN, fragmentShader: F_RAIN, uniforms: { uCamP: RU.uCamP, uT: U.uT, uOn: RU.uRainOn }, side: THREE.DoubleSide, ...PREMUL }));
    m.frustumCulled = false; m.renderOrder = 25; group.add(m); return m;
  })();

  const st = { mode: 'free', rides: 0, best: 0, h: 0, th: 0, climb: 0, cool: 0, dist: 1e9, saidNear: false, spun: 0, camK: 0, lean: 0, topT: 0, bow: 0, turns: 0, I: null, exit: '', clouds: 0 };
  const api = { group, st, base: U.uBase.value, on: {}, H, TOP };
  const ax = { x: 0, z: 0 }, bp = U.uBase.value;
  // the base, wandering slowly on a circle (a real waterspout drifts), in the copy of the world nearest the duck
  function place(t) {
    bp.set(base0.x + cos(t * 0.05) * 40, 0, base0.z + sin(t * 0.05) * 40);
    bp.x += WORLD * Math.round((P.pos.x - bp.x) / WORLD); bp.z += WORLD * Math.round((P.pos.z - bp.z) / WORLD);
  }
  // the axis at a height, in world coordinates
  const axisAt = (h, t) => { spAxis(h, t, ax); ax.x += bp.x; ax.z += bp.z; return ax; };
  const tmp = new THREE.Vector3();

  const TOPWAIT = 10;                                            // seconds of circling at the top before the gentle release
  const up = () => { const I = st.I || {}; return (I.flip ? -(I.y || 0) : (I.y || 0)); }; // (the stick pushed up, whatever the invert setting: main.js flips I.y only in swim, fly and jet, and says so in I.flip)
  const bowOf = () => P.yaw + P.spin;                            // where the bow points (the model turns by yaw + spin)
  function ride(dt, onWater) {
    const t = G.uTime.value, pos = P.pos, vel = P.vel;
    if (st.mode !== 'lift' && st.mode !== 'top') return null;    // not ours: the next hook decides
    if (P.mode !== 'boat') { st.mode = 'free'; return false; }
    const I = st.I || {}, top = st.mode === 'top';
    st.lean = damp(st.lean, top ? 0 : clamp(up(), -1, 1), 3, dt);
    if (!top) {
      st.climb = min(st.climb + dt * 22, 40 * (1 + 0.4 * st.lean));
      st.h = min(TOP, st.h + max(st.climb, 8) * dt);
    } else st.topT += dt;
    const r = (spoutR(st.h) + 1.2) * (1 - 0.3 * st.lean);
    st.th += ((22 + 14 * st.h / TOP) / r) * (top ? 0.8 : 1 + 0.35 * st.lean) * dt;   // round and round
    const a = axisAt(st.h, t), nx = a.x + cos(st.th) * r, nz = a.z + sin(st.th) * r, ny = st.h + 0.8 + (top ? 1.5 * Math.sin(st.topT * 1.7) : 0);
    vel.set((nx - pos.x) / dt, (ny - pos.y) / dt, (nz - pos.z) / dt); if (vel.lengthSq() > 1e4) vel.setLength(100);
    pos.set(nx, ny, nz);
    P.hops = 9; P.water = P.swell = P.pop = 0;
    if (!top) {
      P.yaw = atan2(-sin(st.th), -cos(st.th));                   // facing along the turn (the camera swings round the column)
      P.spin += dt * 2 * PI * 0.55 * (1 + 0.6 * st.lean); st.spun += dt * 0.55; // the boat turns on itself as it goes up
      P.cam.shake = max(P.cam.shake, 0.35); st.camK = min(1, st.camK + dt * 0.8);
      if (st.h >= TOP) { // the top: the turns so far are kept for the splash, the bow is now aimed by the stick
        st.mode = 'top'; st.topT = 0; st.bow = bowOf(); st.turns = Math.floor(Math.abs(P.spin) / (2 * PI) + 0.18) * Math.sign(P.spin || 1);
        api.on.top?.();
      }
    } else {
      P.spinRate = 0; st.bow += (I.x || 0) * 2.0 * dt;           // (the game's helm would spin it: here it aims)
      P.yaw = st.bow; P.spin = 2 * PI * st.turns; P.cam.shake = max(P.cam.shake, 0.15);
      if (P.jumpEdge) throwTo(up() > 0.5 ? 'cloud' : 'bow');
      else if (st.topT > TOPWAIT) throwTo('gentle');
    }
    return true;
  }
  // the throw: along the bow (far and fast), gently (nobody stays up there), or up through the storm cloud's middle
  const gp = new THREE.Vector3();
  api.cloudPoint = () => { // where the Current gem hangs: 10 m above the storm cloud's middle, in the copy nearest the duck
    gp.set(home.x, (home.y || 430) + 10, home.z); gp.x += WORLD * Math.round((P.pos.x - gp.x) / WORLD); gp.z += WORLD * Math.round((P.pos.z - gp.z) / WORLD); return gp;
  };
  function throwTo(how) {
    const turns = st.mode === 'top' ? st.turns : Math.floor(Math.abs(P.spin) / (2 * PI) + 0.18) * Math.sign(P.spin || 1);
    const bow = st.mode === 'top' ? st.bow : bowOf();
    P.yaw = bow; P.spin = 2 * PI * turns; P.spinRate = 0;       // the flight goes where the bow pointed; whole turns kept for the trick
    const fx = sin(bow), fz = -cos(bow);
    if (how === 'cloud') {
      const c = api.cloudPoint(), rise = c.y - P.pos.y, vy = Math.sqrt(2 * 24 * (rise + 60));       // its top 60 m above the gem
      const tt = (vy - Math.sqrt(max(vy * vy - 48 * rise, 0))) / 24;                                 // when it passes the gem's height
      P.vel.set((c.x - P.pos.x) / tt, vy, (c.z - P.pos.z) / tt); P.yaw = atan2(c.x - P.pos.x, -(c.z - P.pos.z));
      st.exit = 'cloud'; st.clouds++; api.on.cloud?.();
    } else if (how === 'gentle') { P.vel.set(fx * 30, 8, fz * 30); st.exit = 'gentle'; }
    else { const k = st.mode === 'top' ? 1 : 0.55 + 0.45 * st.h / TOP; P.vel.set(fx * 70 * k, 20 * k, fz * 70 * k); st.exit = st.mode === 'top' ? 'top' : 'climb'; }
    P.hops = 9; st.mode = 'flung'; st.cool = 6; P.cam.lag += 1.2; P.surge = max(P.surge, 1);
    st.throwYaw = P.yaw; st.throwVel = P.vel.clone();
    api.on.fling?.(Math.abs(turns));
  }
  api.frame = (I) => { st.I = I; };
  // the game's onTrick, when the boat comes down from the spout with whole turns
  api.landed = (turns) => { st.best = max(st.best, turns); st.mode = 'free'; api.on.land?.(turns); };
  // where its foot is at a time (the jump menu puts the boat in front of it)
  api.baseAt = (t) => { place(t); return bp; };
  api.wrapRide = (next) => (dt, onWater) => { const r = ride(dt, onWater); return r === null ? (next ? next(dt, onWater) : false) : r; };

  // ---- its roar: filtered noise, louder as the duck comes near, higher while it lifts
  let snd = null;
  api.sound = (audio) => {
    const make = () => {
      const ac = audio.context && audio.context(), out = audio.out; if (!ac || !out || snd) return;
      const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0); let b = 0;
      for (let i = 0; i < d.length; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6 + (Math.random() * 2 - 1) * 0.15; }
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 0.8;
      const g = ac.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(out); src.start();
      snd = { ac, f, g };
    };
    api._make = make;
  };
  function sound(dt) {
    if (!snd) { api._make?.(); if (!snd) return; }
    const near = clamp(1 - st.dist / 900, 0, 1), lift = st.mode === 'lift' ? 1 : 0;
    const gain = 0.22 * near * near + 0.25 * lift, fr = 220 + 500 * near * near + 900 * lift * (st.h / TOP);
    snd.g.gain.setTargetAtTime(gain, snd.ac.currentTime, 0.25); snd.f.frequency.setTargetAtTime(fr, snd.ac.currentTime, 0.3);
  }

  api.update = (dt, camera, away) => {
    const t = G.uTime.value; U.uT.value = t; U.uIn.value = damp(U.uIn.value, st.mode === 'lift' || st.mode === 'top' ? 1 : 0, 3, dt);
    group.visible = !away; if (away) { st.dist = 1e9; if (snd) snd.g.gain.value = 0; return; }
    place(t);
    const d = hypot(P.pos.x - bp.x, P.pos.z - bp.z); st.dist = hypot(d, P.pos.y * 0.5);
    st.cool = max(0, st.cool - dt);
    if (st.mode === 'free' && P.mode === 'boat' && P.pos.y < 3 && st.cool <= 0) {
      const a = axisAt(0, t);
      if (hypot(P.pos.x - a.x, P.pos.z - a.z) < spoutR(0) + 14) {
        st.mode = 'lift'; st.h = max(0, P.pos.y); st.th = atan2(P.pos.z - a.z, P.pos.x - a.x); st.climb = 12; st.spun = 0;
        P.spin = 0; st.rides++; api.on.lift?.();
      }
    }
    if (st.mode === 'flung' && P.mode === 'boat' && P.pos.y < 2 && P.vel.y >= 0) api.landed(0); // splashed down without a whole turn (the game's onTrick calls landed(turns) when there was one)
    if (st.mode === 'flung' && P.mode !== 'boat') st.mode = 'free';
    // a flier in the column: an updraft that turns it round
    if ((P.mode === 'fly' || P.mode === 'jet') && P.pos.y > 0 && P.pos.y < H) {
      const a = axisAt(P.pos.y, t), dd = hypot(P.pos.x - a.x, P.pos.z - a.z), r = spoutR(P.pos.y);
      if (dd < r + 4) { const k = sstep01(1 - dd / (r + 4)); P.vel.y += 160 * k * dt; P.yaw += 2.6 * k * dt; P.cam.shake = max(P.cam.shake, 0.6 * k); if (!st.gust) { st.gust = true; api.on.gust?.(); } }
      else if (dd > r + 30) st.gust = false;
    }
    if (st.mode === 'free' && d < 700 && P.pos.y < 1500 && P.mode !== 'walk' && P.mode !== 'drive') { if (!st.saidNear) { st.saidNear = true; api.on.near?.(P.mode === 'boat'); } }
    else if (d > 1400) st.saidNear = false;
    // the camera steps back while it rides (the whole column in view), and comes back after the splash
    if (st.mode === 'free') st.camK = max(0, st.camK - dt * 0.7);
    if (st.camK > 0 || st.camWas) { const X = P.cam.fx; X.dist = 1 + 1.4 * st.camK; X.up = 0.6 * st.camK; st.camWas = st.camK > 0; }
    // fade it out far away (beyond the storm's own reach) and skip drawing it
    U.uOn.value = clamp((12000 - st.dist) / 3000, 0, 1); group.visible = U.uOn.value > 0;
    // the rain follows the cloud (in the copy of the world nearest the duck) and falls round the camera under it
    cloudC.set(home.x, home.y, home.z); cloudC.x += WORLD * Math.round((P.pos.x - cloudC.x) / WORLD); cloudC.z += WORLD * Math.round((P.pos.z - cloudC.z) / WORLD);
    const cx = (camera.position.x - cloudC.x) / 230, cz = (camera.position.z - cloudC.z) / 172, inside = clamp(1.4 - Math.hypot(cx, cz), 0, 1) * (camera.position.y < 380 && camera.position.y > -0.5 ? 1 : 0);
    RU.uRainOn.value = damp(RU.uRainOn.value, api.rainK >= 0 ? api.rainK : inside, 2, dt); rain.visible = RU.uRainOn.value > 0.01; rain.geometry.instanceCount = Math.round(NRAIN * (0.3 + 0.7 * RU.uRainOn.value)); // (heavier in the storm)
    RU.uCamP.value.copy(camera.position);
    sound(dt);
  };
  const sstep01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  api.rainK = -1; api.mood = (k) => { U.uMood.value = k; }; // (the storm mood, when the game has one)
  api.stats = () => ({ tris: (NA * NH * 2) + (NA * 8 * 2) + ND * 2, calls: 3 });
  return api;
}

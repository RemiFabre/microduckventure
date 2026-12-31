import * as THREE from 'three';
import { G, GLSL_COMMON } from '../core/shaderlib.js';
import { WORLD, terrain } from '../world/terrain.js';
import { FLOAT } from '../game/player.js';
import { sin, cos, max, min, clamp, damp, hypot, atan2, PI } from '../core/math.js';

export const SKY_Y = 1250, SKY_R = 450;
const NR = 40, NS = 128, NFA = 160, NFV = 30, NPUFF = 90, NSPRAY = 70;
const flare = (d) => 1.5 + 1.4 * Math.sqrt(max(d, 0));          // how far out the falling water is, d metres below the rim

const NOISE = /* glsl */`
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float hgt(vec2 p, float t) { return vn(p * .045 + vec2(t * .06, t * .035)) * .6 + vn(p * .13 - vec2(t * .09, -t * .05)) * .3 + vn(p * .41 + t * .2) * .1; }`;
const V_SEA = /* glsl */`
${GLSL_COMMON}
uniform vec3 uC;
out vec3 vW; out vec2 vL;
void main() { vL = position.xz; vW = uC + position; gl_Position = projectionMatrix * viewMatrix * vec4(bend(vW), 1.); }`;
const F_SEA = /* glsl */`
${GLSL_COMMON}${NOISE}
uniform vec3 uC;
in vec3 vW; in vec2 vL;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float r = length(vL), t = uTime;
  vec3 V = normalize(uCam - vW);
  if (!gl_FrontFacing) { // its underside: cloud
    float k = vn(vL * .02 + t * .01);
    fragColor = fin(applyMedium(vec3(.72, .76, .84) * (.8 + .4 * k) * 1.8 * SKL, vW)); return;
  }
  float e = .6, h0 = hgt(vL, t), hx = hgt(vL + vec2(e, 0.), t), hz = hgt(vL + vec2(0., e), t);
  vec3 n = normalize(vec3(-(hx - h0) / e * 1.3, 1., -(hz - h0) / e * 1.3));
  vec3 R = reflect(-V, n); R.y = abs(R.y);
  float fr = .02 + .98 * pow(clamp(1. - dot(n, V), 0., 1.), 5.);
  vec3 body = mix(vec3(.02, .17, .26), vec3(.05, .38, .45), .5 + .5 * n.x) * 1.3 * SKL;
  vec3 col = mix(body, skyCol(R), fr);
  col += sunE(1.) * pow(max(dot(R, uSun), 0.), 220.) * 1.8;
  // foam where it pours over the rim, and round the boat's way
  float foam = ss(${(SKY_R - 14).toFixed(1)}, ${SKY_R.toFixed(1)}, r) * ss(.35, .7, vn(vL * .25 + vec2(t * .8, 0.)));
  col = mix(col, vec3(1.6, 1.7, 1.75) * SKL, foam * .85);
  fragColor = fin(applyMedium(col, vW));
}`;
const V_FALL = /* glsl */`
${GLSL_COMMON}
uniform vec3 uC;
out vec3 vW; out vec2 vP;
void main() {
  float a = position.x, d = position.y;                 // (angle, metres below the rim)
  float r = ${SKY_R.toFixed(1)} + 1.5 + 1.4 * sqrt(max(d, 0.));
  vW = uC + vec3(cos(a) * r, -d, sin(a) * r); vP = vec2(a, d);
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(vW), 1.);
}`;
// (seen from far above, a curtain the same all round read as a white pipe with a flat top standing in the sea: the falls
// fade where the curtain is seen edge-on (its outline), from outside the ring only its near side shows, the veils
// between the big falls are thin, and the water turns to mist from half-way down)
const F_FALL = /* glsl */`
${GLSL_COMMON}${NOISE}
uniform vec3 uC;
in vec3 vW; in vec2 vP;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float a = vP.x, d = vP.y, t = uTime, u = a / 6.2831853;
  // several falls round the rim (thicker here, thinner there), streaks rushing down, spreading into mist lower down
  float thick = ss(.25, .65, vn(vec2(u * 18., 3.1)));
  float s = vn(vec2(u * 520., d * .018 - t * 2.4)) * .6 + vn(vec2(u * 1500., d * .05 - t * 4.)) * .4;
  float spread = ss(0., ${SKY_Y.toFixed(1)}, d);
  float al = (.12 + .88 * thick * thick) * mix(.55 + .45 * s, .35 + .25 * s, spread) * ss(0., 3., d) * (1. - ss(.5, 1., d / ${SKY_Y.toFixed(1)}));
  vec3 e = uCam - vW; float f = dot(vec3(cos(a), 0., sin(a)), normalize(vec3(e.x, 0., e.z) + vec3(1e-4, 0., 0.)));
  al *= length(uCam.xz - uC.xz) > ${(SKY_R + 40).toFixed(1)} ? ss(.04, .4, f) : ss(.04, .4, abs(f));
  float dc = length(e); al *= ss(3., 18., dc);
  vec3 col = mix(vec3(.55, .72, .82), vec3(1.25, 1.32, 1.38), s * (1. - .4 * spread)) * (.75 + .5 * max(dot(normalize(vec3(cos(a), 0., sin(a))), uSun), 0.)) * 1.5;
  col = applyMedium(col * SKL, vW);
  al = clamp(al, 0., .9);
  fragColor = vec4(col * al, al);
}`;
const V_PUFF = /* glsl */`
${GLSL_COMMON}
in vec4 iP; uniform vec3 uC; out vec2 vUv; out float vD; out float vY; out vec3 vW; out vec3 vF;
void main() { vec3 w = uC + iP.xyz; vW = w; vF = w + vec3(position.xy * iP.w, 0.) * mat3(viewMatrix); vec4 mv = viewMatrix * vec4(bend(w), 1.); vD = -mv.z; mv.xy += position.xy * iP.w; gl_Position = projectionMatrix * mv; vUv = position.xy; vY = iP.y; }`;
const F_PUFF = /* glsl */`
${GLSL_COMMON}
in vec2 vUv; in float vD; in float vY; in vec3 vW; in vec3 vF; uniform float uKind; uniform vec3 uC;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float r = length(vUv), a = smoothstep(1., .25, r);
  float top = clamp(vUv.y * .5 + .5, 0., 1.);
  vec3 col = mix(vec3(.62, .68, .8), vec3(1.5, 1.52, 1.55), top) * (uKind > .5 ? 1.15 : 1.);
  col = applyMedium(col * SKL, vW);
  a *= (uKind > .5 ? .55 : .85) * smoothstep(6., 70., vD);
  // (the bank under the sea: nothing of it above the water inside the rim. Its puffs, up to 160 m wide, rose through the
  // water and were cut flat by it: white smears with straight edges over the sea, seen from above)
  if (uKind < .5) a *= 1. - (1. - smoothstep(${(SKY_R - 30).toFixed(1)}, ${(SKY_R + 10).toFixed(1)}, length(vF.xz - uC.xz))) * smoothstep(-14., -2., vF.y - uC.y);
  fragColor = vec4(col * a, a);
}`;
const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export function createSkySea({ scene, P, player, home, chooseBoat, hasBoat }) {
  const group = new THREE.Group(); group.name = 'lab-skysea'; scene.add(group);
  // where: over open sea (no island under it, for the boat's "shore" test and the falls' splash), from home outwards
  const c0 = new THREE.Vector3(home.x + 2600, SKY_Y, home.z - 1200);
  {
    let best = null;
    for (let ring = 0; ring <= 16 && !best; ring++) for (let i = 0; i < Math.max(1, ring * 8) && !best; i++) {
      const a = (i / Math.max(1, ring * 8)) * 2 * PI, x = c0.x + cos(a) * ring * 300, z = c0.z + sin(a) * ring * 300;
      let ok = true; for (let j = 0; j < 24 && ok; j++) { const b = (j / 24) * 2 * PI, rr = (j % 3) * 0.5 + 0.1; if (terrain(x + cos(b) * (SKY_R + 80) * rr * 1.4, z + sin(b) * (SKY_R + 80) * rr * 1.4) > -3) ok = false; }
      if (ok) best = { x, z };
    }
    if (best) c0.set(best.x, SKY_Y, best.z);
  }
  const U = { uC: { value: new THREE.Vector3().copy(c0) } }, C = U.uC.value;
  // the water: a disc of rings
  {
    const p = [], ix = [];
    p.push(0, 0, 0);
    for (let j = 1; j <= NR; j++) { const r = SKY_R * Math.pow(j / NR, 0.8); for (let i = 0; i < NS; i++) { const a = (i / NS) * 2 * PI; p.push(cos(a) * r, 0, sin(a) * r); } }
    for (let i = 0; i < NS; i++) ix.push(0, 1 + ((i + 1) % NS), 1 + i);
    for (let j = 1; j < NR; j++) for (let i = 0; i < NS; i++) { const a = 1 + (j - 1) * NS + i, b = 1 + (j - 1) * NS + ((i + 1) % NS), c = a + NS, d = b + NS; ix.push(a, b, d, a, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_SEA, fragmentShader: F_SEA, uniforms: { ...G, ...U }, side: THREE.DoubleSide }));
    m.frustumCulled = false; group.add(m);
  }
  // the falls: a curtain all round, flaring out as it falls
  {
    const p = [], ix = [];
    for (let j = 0; j <= NFV; j++) for (let i = 0; i <= NFA; i++) p.push((i / NFA) * 2 * PI, SKY_Y * Math.pow(j / NFV, 1.6), 0);
    for (let j = 0; j < NFV; j++) for (let i = 0; i < NFA; i++) { const a = j * (NFA + 1) + i, b = a + NFA + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_FALL, fragmentShader: F_FALL, uniforms: { ...G, ...U }, side: THREE.DoubleSide, ...PREMUL }));
    m.frustumCulled = false; m.renderOrder = 22; group.add(m);
  }
  // puffs: the cloud bank under the sea, and the spray where the falls meet the sea below
  const puffs = (n, seed, kind, place) => {
    const q = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position);
    const a = new Float32Array(n * 4); let s = seed; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < n; i++) place(a, i * 4, r);
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_PUFF, fragmentShader: F_PUFF, uniforms: { ...G, ...U, uKind: { value: kind } }, ...PREMUL }));
    m.frustumCulled = false; m.renderOrder = 21; group.add(m); return m;
  };
  puffs(NPUFF, 9, 0, (a, o, r) => { const ang = r() * 2 * PI, rr = Math.sqrt(r()) * (SKY_R + 40); a[o] = cos(ang) * rr; a[o + 2] = sin(ang) * rr; a[o + 1] = -40 - r() * 190 * (1 - 0.5 * rr / SKY_R); a[o + 3] = 70 + r() * 90; });
  puffs(NSPRAY, 17, 1, (a, o, r) => { const ang = r() * 2 * PI, rr = SKY_R + flare(SKY_Y) + (r() - 0.5) * 50; a[o] = cos(ang) * rr; a[o + 2] = sin(ang) * rr; a[o + 1] = -SKY_Y + 10 + r() * 70; a[o + 3] = 30 + r() * 45; });

  const st = { mode: 'off', falls: 0, th: 0, vy: 0, saidSee: false, saidNo: false, wasY: 0, camK: 0, best: 0 };
  const api = { group, st, on: {}, center: C, R: SKY_R, Y: SKY_Y };
  // in the copy of the world nearest the duck
  const place = () => { C.copy(c0); C.x += WORLD * Math.round((P.pos.x - C.x) / WORLD); C.z += WORLD * Math.round((P.pos.z - C.z) / WORLD); };
  const rOf = () => hypot(P.pos.x - C.x, P.pos.z - C.z);

  function ride(dt) {
    if (P.mode !== 'boat') return null;
    const r = rOf();
    if (st.mode === 'off' && r < SKY_R && P.pos.y > SKY_Y - 5 && P.pos.y < SKY_Y + 40) st.mode = 'sail'; // (a boat put there, or hopping on it)
    if (st.mode === 'sail') {
      if (r < SKY_R) { P.water = SKY_Y; P.swell = SKY_Y; P.pop = 0; return false; } // the boat's own rules, on water SKY_Y up
      // over the rim: down the falls
      st.mode = 'fall'; st.th = atan2(P.pos.z - C.z, P.pos.x - C.x); st.vy = min(P.vel.y, 0) - 4; st.falls++; P.spin = 0; P.hops = 9; api.on.fall?.();
    }
    if (st.mode === 'fall') {
      st.vy = max(st.vy - 34 * dt, -115);
      const y = P.pos.y + st.vy * dt, d = SKY_Y - y, rr = SKY_R + flare(d) + 3.5;
      const nx = C.x + cos(st.th) * rr, nz = C.z + sin(st.th) * rr;
      P.vel.set((nx - P.pos.x) / dt, st.vy, (nz - P.pos.z) / dt); P.pos.set(nx, y, nz);
      P.yaw = atan2(cos(st.th), -sin(st.th));                  // facing out, away from the sea it left
      P.water = P.swell = P.pop = 0; P.hops = 9; P.restT = -10; P.cam.shake = max(P.cam.shake, 0.4);
      if (y < 40) { st.mode = 'drop'; P.vel.set(cos(st.th) * 14, st.vy, sin(st.th) * 14); return false; } // the last metres in the air
      return true;
    }
    return null;
  }
  api.wrapRide = (next) => (dt, onWater) => { const r = ride(dt); return r === null ? (next ? next(dt, onWater) : false) : r; };
  api.landed = (turns) => { st.best = max(st.best, turns); st.mode = 'off'; api.on.splash?.(turns); };

  api.update = (dt, camera, away) => {
    group.visible = !away; if (away) { st.mode = 'off'; return; }
    place();
    const r = rOf(), y = P.pos.y;
    // seen from close by (the first time): say what it is
    if (!st.saidSee && hypot(r, y - SKY_Y) < 2600 && y > 200) { st.saidSee = true; api.on.see?.(); }
    // a flier coming down onto the water: the boat takes it
    if ((P.mode === 'fly' || P.mode === 'jet') && r < SKY_R - 6 && st.wasY > SKY_Y + 0.4 && y <= SKY_Y + 1.6) {
      if (hasBoat()) { chooseBoat(); player.setMode('boat'); P.pos.y = SKY_Y + FLOAT; P.vel.y = 0; P.pitch = 0; P.water = P.swell = SKY_Y; st.mode = 'sail'; api.on.land?.(); }
      else if (!st.saidNo) { st.saidNo = true; api.on.noBoat?.(); }
    }
    if (P.mode === 'boat' && st.mode === 'off' && r < SKY_R && Math.abs(y - SKY_Y - FLOAT) < 3) st.mode = 'sail'; // (placed there by the jump menu)
    if (P.mode !== 'boat' && st.mode !== 'off') st.mode = 'off';
    if (st.mode === 'drop' && y < 3 && P.vel.y >= 0) api.landed(0);
    st.wasY = y;
    // the camera steps back and looks down the falls while the boat rides them
    st.camK = st.mode === 'fall' || st.mode === 'drop' ? min(1, st.camK + dt * 1.5) : max(0, st.camK - dt);
    if (st.camK > 0 || st.camWas) { const X = P.cam.fx; X.dist = 1 + 1.2 * st.camK; X.pitch = -0.35 * st.camK; X.up = 0.8 * st.camK; st.camWas = st.camK > 0; if (!st.camWas) { X.dist = 1; X.pitch = 0; X.up = 0; } }
  };
  api.stats = () => ({ tris: NS * (2 * NR - 1) + NFA * NFV * 2 + (NPUFF + NSPRAY) * 2, calls: 4 });
  return api;
}

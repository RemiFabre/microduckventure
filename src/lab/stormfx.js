import * as THREE from 'three';
import { GLSL_COMMON, G as GU } from '../core/shaderlib.js';
import { WORLD } from '../world/terrain.js';
import { clamp, damp, max, min, hypot } from '../core/math.js';

const R_FULL = 700, R_FADE = 1500, TOP = 900; // full storm within 700 m, none beyond 1.5 km, none above 900 m
const SQ = 1100;                              // the squall disc's radius on the sea

const V_SQ = /* glsl */`
${GLSL_COMMON}
uniform vec3 uC; out vec3 vW; out vec2 vL;
void main() { vL = position.xz; vW = vec3(uC.x + position.x, .18, uC.z + position.z); gl_Position = projectionMatrix * viewMatrix * vec4(bend(vW), 1.); }`;
const F_SQ = /* glsl */`
${GLSL_COMMON}
uniform float uK; uniform float uT; uniform vec2 uWd; uniform float uLit;
in vec3 vW; in vec2 vL;
layout(location = 0) out highp vec4 fragColor;
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float r = length(vL) / ${SQ.toFixed(1)}, edge = ss(1., .55, r);
  // gusts: long dark streaks stretched along the wind, running with it
  vec2 w = uWd, n = vec2(-w.y, w.x), q = vec2(dot(vW.xz, w), dot(vW.xz, n));
  float g = vn(vec2(q.x * .006 - uT * .55, q.y * .03)) * .6 + vn(vec2(q.x * .015 - uT * 1.3, q.y * .07)) * .4;
  float dark = ss(.45, .8, g);
  // whitecaps: small bright flecks that come and go where the gusts are
  float d = length(vW - uCam);
  float c = vn(vec2(q.x * .16 - uT * 2.2, q.y * .32 + uT * .4)), cap = ss(.83, .93, c) * ss(.35, .7, g) * ss(450., 150., d);
  // (the flecks fade out with distance: seen from far they shrank below a pixel and sparkled)
  vec3 col = mix(vec3(.05, .07, .09), vec3(.9, .93, .95) * (1. + 2. * uLit), cap);
  float al = (dark * .42 + cap * .55) * edge * uK;
  al *= ss(1.5, 8., d);
  col = applyMedium(col, vW);
  fragColor = vec4(col * al, al);
}`;

export function createStormFx({ scene, P, storm, spout, audio, flash, G }) {
  const st = { k: 0, lit: 0, again: 0, strikes: storm.strikes, thunder: [], d: 1e9, flashes: 0 };
  const c = new THREE.Vector3();
  // ---- gusts on the sea: one disc round the storm, drawn only in the storm
  const U = { uC: { value: c }, uK: { value: 0 }, uT: { value: 0 }, uWd: { value: new THREE.Vector2(0.8, 0.6).normalize() }, uLit: { value: 0 } };
  const disc = new THREE.Mesh(new THREE.CircleGeometry(SQ, 64, 0, Math.PI * 2).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_SQ, fragmentShader: F_SQ, uniforms: { ...GU, ...U },
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  disc.frustumCulled = false; disc.renderOrder = 3; disc.visible = false; scene.add(disc);
  // (a few segments of the circle are enough: CircleGeometry's 64 make 64 triangles)

  // ---- sound: the storm's wind (looped noise) and thunder (a noise burst per strike), made on first use
  let snd = null;
  const sound = () => {
    if (snd !== null) return snd;
    const ac = audio.context && audio.context(), out = audio.out; if (!ac || !out) return null;
    const n = ac.sampleRate * 3, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0); let b = 0;
    for (let i = 0; i < n; i++) { b = 0.985 * b + 0.015 * (Math.random() * 2 - 1); d[i] = b * 9; }      // brown noise
    const wsrc = ac.createBufferSource(); wsrc.buffer = buf; wsrc.loop = true; wsrc.playbackRate.value = 1.3;
    const wf = ac.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.7;
    const wg = ac.createGain(); wg.gain.value = 0; wsrc.connect(wf); wf.connect(wg); wg.connect(out); wsrc.start();
    snd = { ac, out, buf, wf, wg };
    return snd;
  };
  const thunder = (dist) => { // a low rumble (and a crack when close), quieter and later with distance
    const s = sound(); if (!s || !audio.ambienceOn) return;
    const t = s.ac.currentTime + min(4, dist / 343), near = clamp(1 - dist / 1500, 0, 1), vol = 0.15 + 0.55 * near;
    const src = s.ac.createBufferSource(); src.buffer = s.buf; src.playbackRate.value = 0.55 + 0.2 * Math.random();
    const f = s.ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160 + 300 * near; f.Q.value = 0.5;
    const g = s.ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.05 + 0.3 * (1 - near));
    g.gain.setTargetAtTime(vol * 0.5, t + 0.4, 0.4); g.gain.setTargetAtTime(0, t + 1.2, 0.7);
    src.connect(f); f.connect(g); g.connect(s.out); src.start(t, Math.random() * 1.5); src.stop(t + 4.5);
    if (near > 0.5) { // the crack overhead
      const cs = s.ac.createBufferSource(); cs.buffer = s.buf; cs.playbackRate.value = 3;
      const hf = s.ac.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = 900;
      const cg = s.ac.createGain(); cg.gain.setValueAtTime(0, t); cg.gain.linearRampToValueAtTime(0.5 * near, t + 0.01); cg.gain.setTargetAtTime(0, t + 0.03, 0.12);
      cs.connect(hf); hf.connect(cg); cg.connect(s.out); cs.start(t, Math.random()); cs.stop(t + 1);
    }
  };

  const api = {
    st,
    update(dt, camera, away) {
      // the nearest copy of the cloud (the world repeats), measured from the camera, flat; and only under its top
      c.set(storm.home.x, 0, storm.home.z); c.x += WORLD * Math.round((camera.position.x - c.x) / WORLD); c.z += WORLD * Math.round((camera.position.z - c.z) / WORLD);
      const d = hypot(camera.position.x - c.x, camera.position.z - c.z), y = camera.position.y; st.d = d;
      let want = st.off || away || y < -0.5 ? 0 : clamp((R_FADE - d) / (R_FADE - R_FULL), 0, 1) * clamp((TOP + 300 - y) / 300, 0, 1);
      want = want * want * (3 - 2 * want);
      st.k = damp(st.k, want, 1.2, dt); if (st.k < 0.01 && want === 0) st.k = 0; const k = st.k;
      // lightning: each new strike of the cloud lights the scene (twice, as the cloud's own glow flickers)
      if (storm.strikes !== st.strikes) { st.strikes = storm.strikes; if (k > 0.02) { st.lit = 0.6 + 0.4 * k; st.again = 0.11; st.flashes++; flash.v = max(flash.v, 0.2 + 0.3 * k); } thunder(Math.hypot(d, y - storm.home.y)); }
      if (st.again > 0) { st.again -= dt; if (st.again <= 0) st.lit = max(st.lit, 0.55 * k + 0.2); }
      st.lit = max(0, st.lit - dt * 5);
      // the rain, the gusts on the sea, the pale waterspout
      if (spout) { spout.rainK = k > 0 ? min(1, k * 1.25) : -1; spout.mood?.(k); }
      if (GU.uGloom) GU.uGloom.value = k; // the sky, the far haze and the clouds turn storm-grey (core/shaderlib.js, world/sky)
      disc.visible = k > 0.01; U.uK.value = k; U.uT.value = G.uTime.value; U.uLit.value = st.lit;
      // the wind rises (Background sounds on); nothing at all far away
      if (k > 0 || (snd && snd.wg.gain.value > 0.001)) { const s = sound(); if (s) { const t = s.ac.currentTime; s.wg.gain.setTargetAtTime(audio.ambienceOn ? 0.32 * k : 0, t, 0.6); s.wf.frequency.setTargetAtTime(380 + 160 * k + 120 * Math.sin(t * 0.37) * k, t, 0.5); } }
    },
    // after the game's own settings, just before the frame is drawn: grey, dark, pale, and lit by the lightning
    post(fx) {
      if (st.v0 === undefined) st.v0 = fx.vignette; // (the game sets the vignette once: kept, and put back)
      const k = st.k; if (k <= 0.002 && st.lit <= 0) { if (fx.sat) fx.sat.value = 0.93; fx.tint.set(1, 1, 1); fx.vignette = st.v0; return; }
      // (at night, src/game/daynight.js, the storm darkens far less: the night is dark already, and the duck, its boat
      // and the waves stay readable, like the moonlit sea; the lightning still lights everything up)
      const n = GU.uNk ? GU.uNk.value.z : 0, kd = k * (1 - 0.75 * n);
      fx.exposure *= (1 - 0.58 * kd) * (1 + 2.4 * st.lit);     // (much fiercer)
      // (at night the picture is blue and pale already: the cold tint and the drain stay light, so the duck keeps its
      // own colours in the rain, as on the moonlit sea)
      const kc = k * (1 - 0.8 * n);
      fx.tint.set(1 - 0.2 * kc, 1 - 0.13 * kc, 1 - 0.03 * kc);        // a cold grey-blue
      if (fx.sat) fx.sat.value = 0.93 - 0.72 * kc;                     // the colours drain away
      fx.vignette = st.v0 + 0.38 * kd; fx.bloom = fx.bloom * (1 - 0.3 * k);
    },
  };
  return api;
}

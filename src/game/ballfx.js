// ============================================================================
// The beach ball's fireworks, for a great round of kicks: bursts of sparks round the target in the sky, several colours,
// one after another; for a perfect round twice as many, with gold, and a last big one.
// One draw call, one shader program. Each spark is worked out in the shader from where, when and how fast it was
// thrown; the buffer is written only when a burst starts.
//   const fx = createBallFx(scene, pop)   pop(big): a burst's sound
//   fx.show(at, size)       at: the target's middle; size 1: a great round, 2: a perfect one
//   fx.update(dt, here)     in the frame; here: the duck is on the Earth's surface
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';

const N = 2400, PER = 150, LIFE = 2.4, DRAG = 1.3, FALL = 6;
const COLOURS = [[1, 0.3, 0.25], [1, 0.82, 0.25], [0.35, 0.85, 1], [0.6, 1, 0.45], [1, 0.5, 0.95], [1, 1, 1]];
const GOLD = [[1, 0.78, 0.3], [1, 0.92, 0.6]];

const VERT = /* glsl */`
${GLSL_COMMON}
uniform float uT;
in vec3 aVel; in vec4 aCol;
out vec3 vCol; out float vA; out vec3 vWp;
void main() {
  float t = uT - aCol.w;
  vec3 w = position + aVel * (1. - exp(-${DRAG.toFixed(1)} * t)) / ${DRAG.toFixed(1)} - vec3(0., .5 * ${FALL.toFixed(1)} * t * t, 0.);
  vWp = w; vCol = aCol.rgb;
  float live = step(0., t) * step(t, ${LIFE.toFixed(1)});
  // (bright at once, then it fades and twinkles out)
  vA = live * pow(1. - t / ${LIFE.toFixed(1)}, 1.4) * (.75 + .25 * sin(t * 40. + position.x * 3.));
  vec4 mv = viewMatrix * vec4(bend(w), 1.);
  gl_Position = live > 0. ? projectionMatrix * mv : vec4(2., 2., 2., 1.);
  gl_PointSize = live > 0. ? clamp(6.5 * uRes.y * .5 * projectionMatrix[1][1] / max(-mv.z, 1.), 2.5, 40.) : 0.;
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
in vec3 vCol; in float vA; in vec3 vWp;
void main() {
  // (a bright dot with a white core, drawn over the sky rather than added to it: added, it was lost in a sunny sky)
  float r = length(gl_PointCoord - .5), a = vA * ss(.5, .32, r);
  if (a < .004) discard;
  vec3 c = fin(applyMedium(mix(vCol * 1.25, vec3(1.6), ss(.2, 0., r)), vWp)).rgb;
  fragColor = vec4(c * a, a);
}`;

export function createBallFx(scene, pop) {
  const geo = new THREE.BufferGeometry();
  const P = new Float32Array(N * 3), V = new Float32Array(N * 3), C = new Float32Array(N * 4).fill(-99);
  const aP = new THREE.BufferAttribute(P, 3), aV = new THREE.BufferAttribute(V, 3), aC = new THREE.BufferAttribute(C, 4);
  for (const a of [aP, aV, aC]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aP); geo.setAttribute('aVel', aV); geo.setAttribute('aCol', aC);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uT = { value: 0 };
  const points = new THREE.Points(geo, worldMaterial({ vert: VERT, frag: FRAG, uniforms: { uT }, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  points.frustumCulled = false; points.renderOrder = 26; points.visible = false; points.name = 'ball fireworks';
  scene.add(points);

  let next = 0, t = 0, endT = 0;
  const queue = [];   // bursts still to come: { at: seconds, x, y, z, n, speed, colours }
  function burst(b) {
    const two = b.colours.length > 1 && Math.random() < 0.5;
    for (let i = 0; i < b.n; i++) {
      const k = next; next = (next + 1) % N;
      // an even sphere of directions, each spark a little faster or slower
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = b.speed * (0.82 + 0.18 * Math.random()), q = Math.sqrt(1 - u * u);
      P[k * 3] = b.x; P[k * 3 + 1] = b.y; P[k * 3 + 2] = b.z;
      V[k * 3] = q * Math.cos(a) * s; V[k * 3 + 1] = u * s + 2; V[k * 3 + 2] = q * Math.sin(a) * s;
      const c = b.colours[two && i & 1 ? 1 : 0];
      C[k * 4] = c[0]; C[k * 4 + 1] = c[1]; C[k * 4 + 2] = c[2]; C[k * 4 + 3] = t;
    }
    aP.needsUpdate = aV.needsUpdate = aC.needsUpdate = true;
    endT = Math.max(endT, t + LIFE + 0.1);
    pop?.(b.n > PER);
  }
  return {
    points,
    show(at, size) {
      const many = size >= 2 ? 14 : 6, pick = () => COLOURS[(Math.random() * COLOURS.length) | 0];
      for (let i = 0; i < many; i++) {
        const a = Math.random() * Math.PI * 2, r = 14 + Math.random() * 26;
        queue.push({ at: t + 0.15 + i * (size >= 2 ? 0.32 : 0.45) + Math.random() * 0.15, x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r * 0.7 + 8, z: at.z + Math.sin(a * 1.7) * 10,
          n: PER, speed: 30 + Math.random() * 14, colours: size >= 2 && i % 3 === 0 ? GOLD : [pick(), pick()] });
      }
      if (size >= 2) queue.push({ at: t + 0.4 + many * 0.32, x: at.x, y: at.y + 6, z: at.z, n: 420, speed: 52, colours: GOLD });
    },
    update(dt, here) {
      t += dt; uT.value = t;
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].at <= t) { burst(queue[i]); queue.splice(i, 1); }
      points.visible = here && t < endT;
    },
    busy: () => queue.length > 0 || t < endT,
  };
}

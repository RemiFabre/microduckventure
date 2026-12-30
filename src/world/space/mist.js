import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';
import { riverPoint } from './rivers.js';

const PER = 40;   // puffs at each cascade
const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 aM;   // the cascade's foot in the lake's axes (m, from the dog's place; y up), w = the way the river runs on (an angle)
in vec4 aS;   // four numbers of the puff's own
uniform vec3 uAt, uX, uY, uZ;
out vec2 vUv; out float vA; out vec3 vWp;
void main() {
  float k = fract(aS.x + uTime * (.035 + .03 * aS.y)), up = aS.w * aS.w * 380.;   // up: how far up the cascade it starts
  vec2 fw = vec2(cos(aM.w), sin(aM.w)), sd = vec2(-fw.y, fw.x);
  vec2 xz = aM.xz + sd * ((aS.z - .5) * 110.) + fw * (k * 90. - 25. - up);
  vec3 q = vec3(xz.x, aM.y + .13 * up + 3. + 45. * k * (.4 + aS.y), xz.y);
  vec3 c = uAt + uX * q.x + uY * q.y + uZ * q.z, mv = mat3(viewMatrix) * c;
  mv.xy += position.xy * (12. + 30. * k);
  vUv = position.xy; vWp = c; vA = sin(3.14159 * sqrt(k)) * (.22 + .2 * aS.y);
  gl_Position = projectionMatrix * vec4(mv, 1.);
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec2 vUv; in float vA; in vec3 vWp;
void main() {
  float d = dot(vUv, vUv); if (d > 1.) discard;
  float a = (1. - d) * (1. - d) * vA * ss(12., 90., length(vWp));   // (soft; thin right in front of the camera)
  vec3 c = vec3(.93, .97, 1.) * (SUNC * 1.5 + vec3(.22, .27, .34)), rd = normalize(vWp);
  // a rainbow in the spray: 40 to 42 degrees round the point opposite the sun, red outside
  float g = acos(clamp(dot(rd, -uSun), -1., 1.)) * 57.296;
  c += clamp(vec3(1. - abs(g - 41.8) / .9, 1. - abs(g - 40.9) / .9, 1. - abs(g - 40.1) / .9), 0., 1.) * (1.6 * ss(-.05, .15, uSun.y));
  fragColor = vec4(min(throughAir(c, rd), vec3(40.)) * a, a);
}`;

// air: the lake's uniforms (wampo.js: uAt, uX, uY, uZ); R: the world's rivers; o: { dogO, dx, dz, m, c (the world's centre), lake (the water's radius), feet (the waterfalls': falls.js) }
export function createMist(air, R, o) {
  const n = R.P.n, g = new THREE.InstancedBufferGeometry(), M = new Float32Array(n * PER * 4), S = new Float32Array(n * PER * 4), q = {};
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    riverPoint(R, i, R.lakeR, q); v.set(q.x, q.y, q.z).multiplyScalar(o.lake).add(o.c).sub(o.dogO);
    let X = v.dot(o.dx), Z = v.dot(o.dz), Y = v.dot(o.m);
    // (a river that falls sheer from a cliff: a third of its spray rises at the waterfall's foot, falls.js)
    const fall = o.feet && o.feet[i];
    if (fall) { X = fall.x; Z = fall.z; Y = fall.y - (X * X + Z * Z) / (2 * o.lake); }
    for (let j = 0; j < PER; j++) { const b = (i * PER + j) * 4; M.set([X, Y - (fall && j % 3 ? 5e3 : 0), Z, Math.atan2(-Z, -X)], b); S.set([rnd(), rnd(), rnd(), rnd() * (fall ? 0.2 : 1)], b); }
  }
  g.setAttribute('aM', new THREE.InstancedBufferAttribute(M, 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(S, 4)); g.instanceCount = n * PER;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  const mesh = new THREE.Mesh(g, worldMaterial({ vert: VERT, frag: FRAG, uniforms: air, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }));
  mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 4; mesh.name = 'wampo mist';
  return mesh;
}

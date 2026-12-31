// ============================================================================
// EXPERIMENTAL (MicroDuckventure lab; a design for the space guide): the duck's route.
// Thin lines of light among the stars join the worlds in the order to visit them, nearest first from home: Home, The
// Nest, Pebble, Ring Moon, Red Moon, Cheese Moon, Snowball, Ember, Bonbon. A leg between two worlds already visited:
// steady pale gold. The leg that leads to the first world not visited: plainly gold, wider (5 px) and brighter, a pulse
// running along it towards that world. Later legs: very faint, 3.2 px. Each leg runs from surface to surface (the points
// of the two worlds that face each other); an end fades out only when the camera is right by it. Shown together with
// the game's guide (the route says the order, the guide's trail where to go now). Nothing steers the duck.
// Drawn like space's own glow (glow.js): quads seen from the camera, each end squeezed into the far plane by its own
// distance (a leg is long: one factor for both ends would bend it). One draw; off with space.dbg.route = false.
//   const route = createRoute({ space, camera }); route.update(dt)
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { OUT, SPACE_GLSL } from '../world/space/common.js';

const ORDER = ['home', 'nest', 'pebble', 'moon', 'moon2', 'cheese', 'snow', 'ember', 'bonbon'];
const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 iA;   // start as seen from the camera (game axes), and its fade
in vec4 iB;   // end as seen from the camera, and its fade
in vec4 iC;   // colour, and the kind: 0 visited, 1 the next leg (pulsing), 2 later
out vec2 vUv; flat out vec4 vC; out float vF;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  float da = max(length(iA.xyz), 1.), db = max(length(iB.xyz), 1.);
  vec3 a = iA.xyz * (squeeze(da) / da), b = iB.xyz * (squeeze(db) / db);    // each end by its own distance
  vec3 p = mix(a, b, q.y);
  float px = (iC.w > .5 && iC.w < 1.5 ? 5. : 3.2) * length(p) / (projectionMatrix[1][1] * uRes.y);   // 3.2 px wide, the next leg 5
  vec3 wp = p + normalize(cross(b - a, p) + vec3(1e-6)) * ((q.x * 2. - 1.) * px);
  vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * wp, 1.);
  c.z = min(c.z, c.w * .999999);
  gl_Position = c;
  vUv = q; vC = iC; vF = mix(iA.w, iB.w, q.y);
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec2 vUv; flat in vec4 vC; in float vF;
void main() {
  float u = vUv.x * 2. - 1., v = vUv.y, I = max(1. - u * u, 0.);   // (max: with MSAA a sample just off the quad reads u past 1, and 1 - u*u went below 0: a negative pixel, which the bloom widens into a black square)
  if (vC.w > .5 && vC.w < 1.5) { float ph = fract(v * 3. - uTime * .35); I *= .85 + .65 * exp(-pow((ph - .5) * 7., 2.)); }   // a pulse running towards the next world
  I *= ss(0., .02, v) * ss(1., .98, v) * vF;
  float al = vC.w > .5 && vC.w < 1.5 ? 1. : vC.w < .5 ? .75 : .3;   // (it covers what is behind: added light turned the gold white over the bright Earth)
  fragColor = vec4(clamp(vC.rgb * I, 0., 20.), clamp(al * I, 0., 1.));
}`;

export function createRoute({ space, camera }) {
  const F = space.frame, U = space.U;
  const st = { on: true, next: null, legs: 0 };
  const api = { st };
  if (!F || !U || !space.places) { api.update = () => {}; return api; }
  const P = ORDER.map((id) => space.places.find((p) => p.id === id)).filter(Boolean), N = P.length - 1;
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(N * 12), 12); buf.setUsage(THREE.DynamicDrawUsage);
  const a = buf.array, g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
  g.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); g.setAttribute('iC', new THREE.InterleavedBufferAttribute(buf, 4, 8));
  g.instanceCount = N; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mat = worldMaterial({ vert: VERT, frag: FRAG, uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false;
  (space.group || camera.parent).add(mesh);
  const camU = new THREE.Vector3(), eU = [new THREE.Vector3(), new THREE.Vector3()], rel = new THREE.Vector3(), home = new THREE.Vector3();
  const uOf = (p, out) => { if (p.u) return out.copy(p.u); return space.toUniverse(out.copy(p.pos)); }; // (home has no universe point: from its place in the game)
  // each leg runs from surface to surface (the points of the two worlds that face each other), and an end fades out only
  // when the camera is right by it (within a tenth of the world's radius), so no line rises from the ground underfoot
  const fade = (p, uPt) => { const d = uPt.distanceTo(camU), r = p.r || 3000; return Math.min(1, Math.max(0, (d - 0.1 * r) / (0.3 * r))); };
  const dAB = new THREE.Vector3();
  api.update = () => {
    // (mk: the opening view keeps the markers out of its far part, src/game/intro.js)
    const mk = space.marks ?? 1, on = st.on && (!space.dbg || space.dbg.route !== false) && space.group?.visible !== false && mk > 0;
    mesh.visible = on; if (!on) return;
    space.toUniverse(camU.copy(camera.position));
    // the next world: the guide's when it has one, else the first in the order not visited
    const gid = space.guide && space.guide.id; let ni = gid ? P.findIndex((p) => p.id === gid) : -1;
    if (ni < 0) ni = P.findIndex((p) => !p.found); st.next = ni >= 0 ? P[ni].id : null;
    for (let i = 0; i < N; i++) {
      const A = P[i], B = P[i + 1], o = i * 12;
      uOf(A, eU[0]); uOf(B, eU[1]);
      dAB.copy(eU[1]).sub(eU[0]); const L = dAB.length();
      if (L > (A.r || 3000) + (B.r || 3000)) { dAB.multiplyScalar(1 / L); eU[0].addScaledVector(dAB, A.r || 3000); eU[1].addScaledVector(dAB, -(B.r || 3000)); }
      F.dirToGame(rel.copy(eU[0]).sub(camU)); a[o] = rel.x; a[o + 1] = rel.y; a[o + 2] = rel.z; a[o + 3] = fade(A, eU[0]) * mk;
      F.dirToGame(rel.copy(eU[1]).sub(camU)); a[o + 4] = rel.x; a[o + 5] = rel.y; a[o + 6] = rel.z; a[o + 7] = fade(B, eU[1]) * mk;
      const kind = ni >= 0 && i + 1 === ni ? 1 : ni >= 0 && i + 1 > ni ? 2 : 0;
      const c = kind === 0 ? [0.95, 0.8, 0.45, 0.9] : kind === 1 ? [1.0, 0.6, 0.16, 1.7] : [0.6, 0.65, 0.8, 0.35];
      a[o + 8] = c[0] * c[3]; a[o + 9] = c[1] * c[3]; a[o + 10] = c[2] * c[3]; a[o + 11] = kind;
    }
    buf.needsUpdate = true; st.legs = N;
  };
  return api;
}

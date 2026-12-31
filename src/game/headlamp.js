import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';

const V_BEAM = /* glsl */`
${GLSL_COMMON}
out vec3 vWp;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWp = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
// the cone is only a hull: each pixel finds where its view ray passes closest to the lamp's axis, and glows by how
// near the axis that is (a soft beam, the same from any side)
const F_BEAM = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
in vec3 vWp;
uniform vec2 uBeam;    // strength, length
void main() {
  vec3 d = normalize(vWp - uCam), u = uHeadD.xyz, w0 = uCam - uHeadP.xyz;
  float b = dot(d, u), dd = dot(d, w0), e = dot(u, w0), den = max(1. - b * b, 1e-4);
  float sc = max((b * e - dd) / den, 0.), tc = clamp((e - b * dd) / den, 0., uBeam.y);
  float t = tc / uBeam.y, R = max(tc * .55, .06);
  float r = length(uCam + d * sc - uHeadP.xyz - u * tc) / R;
  float a = exp(-r * r * 2.2) * pow(max(1. - t, 0.), 1.5) * ss(0., .08, t) * uBeam.x;   // (max: 1 - t a hair under 0 at the beam's end gave NaN, a black disc)
  a *= ss(.93, .6, abs(b));   // (seen along its axis, from the follow camera behind the duck, the cone filled a pale disc over the head: the beam shows from the side only)
  float wet = uHeadP.y + u.y * tc < 0. ? 1. : .12;
  fragColor = vec4(LAMPC * a * wet * uHeadK, 0.);
}`;

export function createHeadLamp({ scene, G }, duck) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const cone = new THREE.ConeGeometry(1, 1, 18, 1, true); cone.translate(0, -0.5, 0); cone.rotateX(Math.PI);   // apex at 0, opening along +y
  { const p = cone.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.round(p.getY(i))); }
  const uBeam = { value: new THREE.Vector2(0.16, 9) };
  const beam = new THREE.Mesh(cone, worldMaterial({ vert: V_BEAM, frag: F_BEAM, uniforms: { uBeam }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  beam.frustumCulled = false; beam.renderOrder = 13; group.add(beam);
  const beadC = new THREE.Color(5, 4.4, 3.2), beadM = new THREE.MeshBasicMaterial({ color: beadC.clone(), toneMapped: false });
  const bead = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), beadM); group.add(bead);

  const Y = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), hp = new THREE.Vector3();
  let k = 0;
  // once a frame. dark: how dark it is where the duck is (daynight's lamps: the evening and the night); off: in space
  // or on another world, in the petting room, or hidden for a picture
  function update(dt, P, dark, off, cam) {
    // the deep water is dark too, by day as well: on from about 30 m down, fully by 75 m
    const deep = P.pos.y < 0 ? Math.min(1, Math.max(0, (-P.pos.y - 30) / 45)) : 0;
    const want = off ? 0 : Math.max(dark, deep * deep * (3 - 2 * deep));
    k += (want - k) * Math.min(1, dt * (want > k ? 1.6 : 0.8));   // (on in about a second, off a little slower)
    if (k < 0.004) k = want > 0 ? k : 0;
    G.uHeadK.value = k;
    group.visible = k > 0;
    if (!k) return;
    const s = P.size || 1;
    // where it points: where the camera looks, and the duck's head turns that way too (main.js, duck.js); on foot, at the
    // wheel and in the boat a little down, at the ground ahead. (It read P.fwd before, which only the wheel and the boat
    // keep: under water it pointed wherever the last ride had, often to the duck's side)
    if (cam) cam.getWorldDirection(dir); else dir.set(Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch));
    if (P.mode === 'walk' || P.mode === 'drive' || P.mode === 'boat') dir.y = dir.y * 0.3 - 0.25;
    dir.normalize();
    G.uHeadD.value.set(dir.x, dir.y, dir.z, 0.86);
    G.uHeadP.value.w = 42 * Math.sqrt(s);
    // it sits at the front of the duck's head
    const hat = duck.attach && duck.attach.hat;
    if (hat) hat.getWorldPosition(hp); else hp.set(P.pos.x, P.pos.y + 0.6 * s, P.pos.z);
    hp.addScaledVector(dir, 0.07 * s);
    G.uHeadP.value.x = hp.x; G.uHeadP.value.y = hp.y; G.uHeadP.value.z = hp.z;
    bead.position.copy(hp); bead.scale.setScalar(0.016 * s);
    beadM.color.copy(beadC).multiplyScalar(0.25 + 0.75 * k);
    beam.position.copy(hp); beam.quaternion.setFromUnitVectors(Y, dir);
    const reach = Math.min(10, G.uHeadP.value.w * 0.24) * s;
    beam.scale.set(reach * 0.75, reach, reach * 0.75);
    uBeam.value.set(0.16, reach);
    beam.visible = P.mode !== 'boat' && !P.sky;
  }
  return { group, update, get on() { return k; } };
}

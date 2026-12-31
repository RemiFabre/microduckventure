// ============================================================================
// The long-neck of Fernwood: its body, how it stands, browses and walks. The game rides it like one of its vehicles
// (player.js, drive: name, group, size, top, seatLocal, ridden); the rules of the ride are in src/game/fernwood.js.
// It looks along -z, as the vehicles do. Moving parts: 1 to 4 the legs, 5 the neck and head, 6 the tail.
// ============================================================================
import * as THREE from 'three';
import { kit, kitMaterial } from './fern_kit.js';
import { radiusAt } from './surface.js';
import { damp, clamp } from '../../core/math.js';

const V3 = THREE.Vector3;
const SKIN = [0.27, 0.38, 0.64], DEEP = [0.16, 0.23, 0.47], CREAM = [0.86, 0.78, 0.6], TOE = [0.8, 0.74, 0.62], DARK = [0.02, 0.02, 0.03], WHITE = [0.95, 0.95, 0.95], MOSS = [0.24, 0.48, 0.1], BLUSH = [0.86, 0.5, 0.5];
const LEGS = [[-0.85, -1.45, 0], [0.85, -1.45, Math.PI], [-0.85, 1.5, Math.PI * 1.5], [0.85, 1.5, Math.PI * 0.5]];   // x, z, and when each one steps (four beats)
export { body as longneckBody };   // (the great herd wears it too, larger: fern_scene.js)
function body() {
  const B = kit(), coat = (n, p) => (n.y < -0.35 ? CREAM : Math.sin(p.x * 3.1 + 1) * Math.sin(p.z * 2.7) * Math.sin(p.y * 2.3 + 0.6) > 0.3 ? DEEP : SKIN);
  B.egg(0, 3.6, 0, 1.28, 1.25, 2.6, coat, 1, 22, 14);
  B.egg(0, 3.75, -1.6, 0.95, 0.95, 1.1, coat, 1, 14, 9);
  B.egg(0, 4.78, 0, 0.72, 0.14, 0.95, MOSS, 1, 12, 6);                       // a cushion of moss: the duck's place
  LEGS.forEach(([x, z], i) => {
    B.part(i + 1, x, 3.2, z);
    B.egg(x, 3.05, z, 0.56, 0.85, 0.72, SKIN, 1, 12, 8);
    B.limb([x, 3.0, z], [x, 1.4, z], 0.5, 0.36, SKIN, 1, 10); B.limb([x, 1.45, z], [x, 0.0, z], 0.37, 0.42, SKIN, 1, 10);
    for (const t of [-0.22, 0, 0.22]) B.egg(x + t, 0.13, z - 0.38, 0.11, 0.13, 0.12, TOE, 1, 6, 4);
  });
  B.part(5, 0, 3.95, -2.0);
  const neck = [[0, 3.85, -1.7, 0.74], [0, 4.9, -2.75, 0.56], [0, 6.2, -3.5, 0.44], [0, 7.5, -4.0, 0.37], [0, 8.55, -4.4, 0.33]];
  for (let i = 0; i < 4; i++) { const a = neck[i], b = neck[i + 1]; B.limb(a, b, a[3], b[3], coat, 1, 12); B.egg(b[0], b[1], b[2], b[3], b[3], b[3], coat, 1, 12, 7); }
  B.egg(0, 8.78, -4.85, 0.42, 0.4, 0.72, SKIN, 1, 14, 9); B.egg(0, 8.62, -5.4, 0.36, 0.28, 0.44, CREAM, 1, 12, 8);
  for (const s of [-1, 1]) {
    B.egg(s * 0.35, 8.98, -5.0, 0.15, 0.16, 0.15, WHITE, 0, 10, 7); B.egg(s * 0.42, 8.98, -5.07, 0.09, 0.1, 0.1, DARK, 0, 8, 6);
    B.egg(s * 0.33, 8.66, -5.22, 0.1, 0.07, 0.12, BLUSH, 1, 8, 5); B.egg(s * 0.13, 8.76, -5.78, 0.045, 0.045, 0.045, DARK, 1, 6, 4);
  }
  B.part(6, 0, 3.6, 2.2);
  const tail = [[0, 3.6, 1.7, 0.95], [0, 3.1, 3.7, 0.56], [0, 2.6, 5.6, 0.32], [0, 2.55, 7.4, 0.16], [0, 2.9, 8.8, 0.04]];
  for (let i = 0; i < 4; i++) { const a = tail[i], b = tail[i + 1]; B.limb(a, b, a[3], b[3], coat, 1, 10); if (i < 3) B.egg(b[0], b[1], b[2], b[3], b[3], b[3], coat, 1, 10, 6); }
  return B.done();
}

export function createLongneck({ F, wd, src, bodies, home, heading }) {
  const mat = kitMaterial(src.material), W = mat.uniforms.uWh.value, group = new THREE.Group(), mesh = new THREE.Mesh(body(), mat);
  mesh.frustumCulled = false; group.add(mesh); group.visible = false;
  const car = { id: 'longneck', name: 'Long-neck', act: 'Look', world: wd.id, ridden: false, group,
    size: { length: 7, width: 2.6, wheelbase: 3, track: 1.7, wheel: 0.5, behind: 5 }, top: 7.6, seatLocal: new V3(0, 4.86, 0), pos: new V3(), uPos: new V3(), uQuat: new THREE.Quaternion(), look: 0, near: 1e9 };
  // where the duck bumps into it while it stands
  const solid = [-1.35, 0, 1.35].map(() => { const b = { x: 0, y: -1e9, z: 0, r: 0 }; bodies.push(b); return b; });
  const up = new V3(), fw = new V3(), sd = new V3(), v = new V3(), m = new THREE.Matrix4(), last = new V3(), lastF = new V3();
  let ph = 0, amp = 0, neck = 0, yaw = 0, tail = 0, fresh = true;
  const pose = () => { F.toGame(group.position.copy(car.uPos)); if (F.turned) group.quaternion.copy(F.q).multiply(car.uQuat); else group.quaternion.copy(car.uQuat); };
  // on the ground of its world along the direction n, looking along h
  function place(n, h) {
    up.copy(n).normalize(); fw.copy(h).addScaledVector(up, -h.dot(up)).normalize(); sd.crossVectors(fw, up);
    car.uQuat.setFromRotationMatrix(m.makeBasis(sd, up, v.copy(fw).negate())); car.uPos.copy(up).multiplyScalar(radiusAt(up.x, up.y, up.z, wd.r, wd.lat)).add(wd.c); fresh = true;
    pose();
  }
  const goHome = () => place(home, heading);
  goHome();
  function update(dt, camera, here, time, duck) {
    if (car.ridden) { F.toUniverse(car.uPos.copy(group.position)); car.uQuat.copy(F.qi).multiply(group.quaternion); } else pose();
    car.pos.copy(group.position); group.visible = here && group.position.distanceTo(camera.position) < 1500;
    for (const b of solid) { b.y = -1e9; b.r = 0; }
    car.near = here ? car.pos.distanceTo(duck) : 1e9;
    if (!group.visible) { fresh = true; return; }
    if (!car.ridden) solid.forEach((b, i) => { v.set(0, 1.1, (i - 1) * 1.5).applyQuaternion(group.quaternion).add(group.position); b.x = v.x; b.y = v.y; b.z = v.z; b.r = 1.45; });
    // how far it has walked and turned since the last frame (in the universe: the game's axes may have moved)
    fw.set(0, 0, -1).applyQuaternion(car.uQuat); up.set(0, 1, 0).applyQuaternion(car.uQuat);
    if (fresh) { last.copy(car.uPos); lastF.copy(fw); fresh = false; }
    const run = v.copy(car.uPos).sub(last).dot(fw), turn = sd.crossVectors(lastF, fw).dot(up); last.copy(car.uPos); lastF.copy(fw);
    if (!(dt > 0)) return;
    const go = Math.abs(run) / dt, rate = clamp(turn / dt, -1.5, 1.5);
    if (Math.abs(run) < 5) ph += run * 0.95 + (go < 0.4 ? Math.abs(turn) * 2.2 : 0);
    amp = damp(amp, clamp(go / 2.5 + Math.abs(rate) * 0.5, 0, 1), 6, dt); car.look = Math.max(0, car.look - dt);
    LEGS.forEach((L, i) => W[i].set(0, 0.34 * amp * Math.sin(ph + L[2]), 0.16 * amp * Math.max(0, Math.cos(ph + L[2])), 0));
    // the neck: up and swaying on a walk; browsing in the fronds, then a look round, when it stands alone; the duck comes: it bows
    // its head to it. car.look: seconds of a long look up, asked for by the rider
    const t = time * 0.23, b = Math.sin(t) + 0.45 * Math.sin(t * 2.3 + 1), greet = !car.ridden && car.near < 14;
    const wantN = car.look > 0 ? 0.2 : car.ridden ? -0.1 + 0.05 * Math.sin(ph) * amp : greet ? -1.2 : b > 0.1 ? -0.72 + 0.05 * Math.sin(time * 3.1) : -0.08;
    neck = damp(neck, wantN, car.ridden ? 2.2 : 1.1, dt);
    let wantY = car.look > 0 ? 0.75 * Math.sin((2.8 - car.look) * 2.2) : car.ridden ? 0.45 * rate : 0.3 * Math.sin(time * 0.31);
    if (greet) { v.copy(duck).sub(group.position); F.dirToUniverse(v); wantY = clamp(Math.atan2(-v.dot(sd.crossVectors(fw, up)), v.dot(fw)), -1, 1); }
    yaw = damp(yaw, wantY, 1.8, dt); tail = damp(tail, -0.35 * rate + 0.1 * Math.sin(time * 0.9) + 0.1 * amp * Math.sin(ph * 0.5), 3, dt);
    W[4].set(yaw, neck, 0.05 * amp * Math.sin(ph * 2), 0); W[5].set(tail, 0.03 * Math.sin(time * 0.7), 0, 0);
  }
  // the game's coordinates have been turned by q, then moved by t: while it is ridden the game holds its place
  const warped = (q, t) => { if (car.ridden) { group.position.applyQuaternion(q).add(t); group.quaternion.premultiply(q); } else pose(); };
  return { car, group, update, place, goHome, warped };
}

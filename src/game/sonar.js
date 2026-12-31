// ============================================================================
// The sonar, under water and at sea: key P, or the round button (it shows only in the sea). A ping goes out from the
// duck as a ring of light and stays centred on it, so the fastest swim or a manta ride never leaves it behind. What
// it passes lights up as it goes by (the sea floor, rocks, plants), and the creatures stay outlined a few seconds.
// Each ping may also wake creatures near the duck that were not there yet: the small fish schools, in deep water a
// manta, now and then the rare golden one (src/world/sealife.js wake()); what the ring reaches goes in the Journal.
// Ready again after a few seconds. It only lights and adds: nothing moves the duck.
// The idea, the ping's sound and the first shell are from "Sonar Trails", a player's version by MonikaDvorackova.
// ============================================================================
import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';

const GROW = 2.2, LIFE = 6, RANGE = 100, WAIT = 5, GOLD = 0.25;
const MANTA = 'M12 7c-1.6 0-2.6 1.6-3.5 2.8L2 9c1.8 3 4.8 4.8 8 5l1 6h2l1-6c3.2-.2 6.2-2 8-5l-6.5.8C14.6 8.6 13.6 7 12 7z';
const hint = 'A sonar ping in the sea may find it';
// the sea's creatures in the Journal: only the sonar's ring notes them
export const SEA = [
  { id: 'fish', name: 'Reef fish', rarity: 'common', how: 'Swim in bright schools all over the sea', hint, icon: 'M3 12c3-4.5 8.5-5 12-1.8L20 7v10l-5-3.2C11.5 17 6 16.5 3 12zM8 11.2v.01' },
  { id: 'manta', name: 'Manta ray', rarity: 'uncommon', how: 'Glides in slow circles over deep water', hint, icon: MANTA },
  { id: 'goldmanta', name: 'Golden manta', rarity: 'rare', how: 'Deep water only: a sonar ping wakes one now and then', hint, icon: MANTA },
];

const V_WALL = /* glsl */`
out vec3 vWp; out vec3 vN;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vWp = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }`;
// under water: a faint shell, brighter at its edge and in a ring at the duck's depth; from above the water: a ring on it
const F_WALL = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
uniform float uWall;
in vec3 vWp; in vec3 vN;
void main() {
  float d = distance(vWp, uCam), rim = pow(1. - abs(dot(normalize(vN), normalize(uCam - vWp))), 2.);
  float a = uCam.y < 0. ? (.04 + .25 * rim + .45 * ss(5., 0., abs(vWp.y - uSon.y))) * ss(0., -.5, vWp.y) : ss(1., .1, abs(vWp.y - .15)) * .6;
  fragColor = vec4(.3, .9, 1., a * uWall * ss(.5, 3., d) * (1. - ss(90., 150., d)));
}`;

export function createSonar({ scene, P, life, audio, btn, can, sound, saw }) {
  const uWall = { value: 0 }, found = [];
  const wall = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), worldMaterial({ vert: V_WALL, frag: F_WALL, uniforms: { uWall }, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  wall.visible = wall.frustumCulled = false; wall.renderOrder = 17; scene.add(wall);
  let age = LIFE, wait = 0, shown = false, off = 1;
  function ping() {
    if (wait > 0 || !shown) return false;
    age = 0; wait = WAIT; if (sound()) audio.sonar();
    life.wake(P.pos, Math.random() < GOLD, Math.atan2(P.fwd.z, P.fwd.x));
    return true;
  }
  btn.onclick = () => { ping(); btn.blur(); };
  addEventListener('keydown', (e) => { if (e.code === 'KeyP' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest?.('input, textarea, select') && ping()) e.preventDefault(); });
  return { ping, update(dt) {
    const lv = can(); wait = Math.max(0, wait - dt);
    off = lv > 1 ? 0 : off + dt; // (out of the sea for half a second before the button hides: a swell, a leap)
    const show = lv > 0 && off < 0.5, ok = lv > 0; // (ok: a ring already out runs on, unless the duck has left the sea for real)
    if (show !== shown) { shown = show; btn.style.display = show ? '' : 'none'; }
    btn.style.setProperty('--w', wait / WAIT); // (the button fills again as it gets ready)
    if (age >= LIFE) return;
    const was = age; age = Math.min(LIFE, age + dt);
    if (ok && was < GROW && age >= GROW) { found.length = 0; for (const id of life.near(P.pos, RANGE * 0.8, found)) saw(id); } // (once the ring is out)
    const r = RANGE * (1 - (1 - Math.min(age / GROW, 1)) ** 2) + 0.5;
    G.uSon.value.set(P.pos.x, P.pos.y, P.pos.z, r);
    G.uSonK.value.set(ok ? Math.min(1, age * 10, (LIFE - age) / 1.5) : 0, 1);
    uWall.value = ok ? Math.min(1, age * 10) * (1 - Math.min(1, age / GROW) ** 3) : 0;
    wall.visible = uWall.value > 0.01; wall.position.copy(P.pos); wall.scale.setScalar(r);
  } };
}

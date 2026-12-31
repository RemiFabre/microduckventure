// ============================================================================
// Fernwood, the prehistoric world: where it is and how its ground lies. (common.js, layout, puts it among the other
// worlds; fern_places.js: the places on it and its hills; fernwood.js grows the ferns, the sky and the smoke;
// fern_scene.js draws the places; fern_fauna.js and fern_fauna2.js hold its creatures.)
// ============================================================================
import * as THREE from 'three';
import { lattice, volcano, radiusAt } from './surface.js';
import { places } from './fern_places.js';

export const FERN = 'fernwood';
// at: common.js's way of placing things in space (km away from the sun, up, across); S: towards the sun
export function fernWorld(at, S) {
  const V3 = THREE.Vector3, r = 9000, c = at(8, 78, 52), home = c.clone().multiplyScalar(-1).normalize();
  // the clearing where a visit starts: in the morning sun (it stands 40 degrees high, behind whoever looks at the volcano)
  const t = home.clone().addScaledVector(S, -home.dot(S)).normalize(), a0 = 50 * Math.PI / 180;
  const n0 = S.clone().multiplyScalar(Math.cos(a0)).addScaledVector(t, Math.sin(a0)).normalize();
  const away = t.clone().multiplyScalar(Math.cos(a0)).addScaledVector(S, -Math.sin(a0)).normalize(), across = new V3().crossVectors(n0, away).normalize();
  const w = away.clone().multiplyScalar(Math.cos(0.42)).addScaledVector(across, Math.sin(0.42)).normalize();   // from the clearing to the volcano
  const side = new V3().crossVectors(w, n0).normalize();                                                        // to the right of whoever looks at it
  // the point of the ground d metres on towards the volcano and s to the right (a direction from the world's middle)
  const near = (d, s, out = new V3()) => out.copy(n0).addScaledVector(w, d / r).addScaledVector(side, s / r).normalize();
  const VD = 1500 / r, m = n0.clone().multiplyScalar(Math.cos(VD)).addScaledVector(w, Math.sin(VD)).normalize();   // the volcano's middle, 1.5 km from the clearing
  const site = { n0, w, side, m, near }; site.places = places(r, site);
  // shallow dells; the first pattern of them that leaves the clearing and the places on whole ground
  let lat = null; const q = new V3();
  for (let seed = 21; seed < 900 && !lat; seed++) {
    const L = lattice(r, { seed, cell1: 520, dens1: 70, dens2: 0, q0: 0.03, q1: 0.055 }); let free = true;
    const whole = (d, s) => { near(d, s, q); if (radiusAt(q.x, q.y, q.z, r, L) < r - 0.01) free = false; };
    for (let i = -4; i <= 8 && free; i++) for (let j = -5; j <= 5 && free; j++) whole(i * 10, j * 10);
    for (const p of site.places.whole) { if (!free) break; whole(p[0], p[1]); }
    if (free) lat = L;
  }
  if (!lat) lat = lattice(r, { seed: 21, dens1: 0, dens2: 0 });
  // the volcano: a cone 560 m high (its tip, cut off, would be at 696); a bowl in its top, 160 m from the middle to the
  // rim, with a lake of lava 110 m wide each way, 60 m under the rim
  lat.volc = volcano(r, m, { cone: true, h: 696, foot: 930, bowl: 202.5, bottom: 467.5, lake: 32.5 });
  lat.land = site.places.land;   // the hills, the canyon, the river's banks (surface.js reads them)
  return { id: FERN, name: 'Fernwood', c, r, g: 0.5, lat, site,
    // (meadow's third number: a bare volcano, dark rock towards the top, no streams of lava down its sides)
    look: { tint: [0.17, 0.30, 0.09, 0.8], tint2: [1.75, 1.2, 0.75], glow: [1, 0.3, 0.05, 0], air: [0.62, 0.72, 0.5, 0.5], bands: [0, 0, 0, 0], floor: [0.8, 0.95, 0.7],
      stoneTint: [0.36, 0.42, 0.26], rocks: [40, 8], meadow: [0, 0, 1] } };
}

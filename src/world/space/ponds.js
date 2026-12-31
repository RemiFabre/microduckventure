import { DOG } from './dog.js';

export const PONDS = [[[432,216],[421,233],[397,249],[367,243],[352,271],[347,269],[300,322],[282,334],[255,329],[222,304],[219,290],[226,221],[245,140],[254,126],[250,110],[262,86],[262,69],[273,50],[289,44],[306,53],[337,84],[418,110],[428,123],[437,179]],[[240,-15],[203,94],[187,136],[165,170],[136,188],[98,181],[48,200],[24,177],[16,149],[0,145],[-34,110],[-62,114],[-81,147],[-101,155],[-133,137],[-171,138],[-214,115],[-257,107],[-348,49],[-417,21],[-512,19],[-528,3],[-528,-29],[-536,-43],[-527,-54],[-515,-65],[-492,-62],[-460,-75],[-418,-55],[-311,-51],[-267,-60],[-224,-48],[-205,-80],[-156,-99],[-116,-109],[-82,-102],[-58,-106],[-30,-124],[1,-124],[63,-152],[83,-152],[128,-169],[136,-163],[138,-152],[112,-111],[114,-88],[125,-81],[137,-102],[146,-105],[180,-101],[235,-67],[242,-44]]];   // (seen from above, the nose up: as drawn on a map)
const SEG = []; for (const L of PONDS) for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; SEG.push(a[0] * 10, a[1] * 10, b[0] * 10, b[1] * 10); }

// metres from (u, v) to the nearest shore: under 0 in the water
export function pondSD(u, v) {
  let d2 = 1e18, inside = false;
  for (let i = 0; i < SEG.length; i += 4) {
    const ax = SEG[i], ay = SEG[i + 1], ex = SEG[i + 2] - ax, ey = SEG[i + 3] - ay, px = u - ax, py = v - ay;
    const h = Math.max(0, Math.min(1, (px * ex + py * ey) / (ex * ex + ey * ey))), qx = px - ex * h, qy = py - ey * h;
    d2 = Math.min(d2, qx * qx + qy * qy);
    if ((ay > v) !== (ay + ey > v) && u < ax + (v - ay) * ex / ey) inside = !inside;
  }
  return inside ? -Math.sqrt(d2) : Math.sqrt(d2);
}

// the same as a picture for the shader: N by N texels over a square HALF metres either side of the bar's middle; a
// byte holds 127.5 + metres / 6 (from 765 m inside to 765 m outside). uPondB = (1 / its side, 1530, 0, 1)
export const POND_HALF = 5800;
function sdOf(u, v, R, n) {   // pondSD with only the pieces R[0..n) of SEG
  let d2 = 1e18, inside = false;
  for (let k = 0; k < n; k++) {
    const i = R[k], ax = SEG[i], ay = SEG[i + 1], ex = SEG[i + 2] - ax, ey = SEG[i + 3] - ay, px = u - ax, py = v - ay;
    const h = Math.max(0, Math.min(1, (px * ex + py * ey) / (ex * ex + ey * ey))), qx = px - ex * h, qy = py - ey * h;
    d2 = Math.min(d2, qx * qx + qy * qy);
    if ((ay > v) !== (ay + ey > v) && u < ax + (v - ay) * ex / ey) inside = !inside;
  }
  return inside ? -Math.sqrt(d2) : Math.sqrt(d2);
}
export function pondTexture(THREE, N = 192) {
  const data = new Uint8Array(N * N), R = new Int32Array(SEG.length / 4);
  for (let j = 0; j < N; j++) {
    const v = ((j + 0.5) / N - 0.5) * 2 * POND_HALF; let n = 0;
    for (let i = 0; i < SEG.length; i += 4) if (Math.min(SEG[i + 1], SEG[i + 3]) - 766 < v && Math.max(SEG[i + 1], SEG[i + 3]) + 766 > v) R[n++] = i;
    for (let i = 0; i < N; i++) {
      const u = ((i + 0.5) / N - 0.5) * 2 * POND_HALF;
      data[j * N + i] = Math.max(0, Math.min(255, Math.round(127.5 + sdOf(u, v, R, n) / 6)));
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

export function pondFrame(V3, wd, V, m, f0, S) {
  const s0 = new V3().crossVectors(m, f0), dz = f0.clone().multiplyScalar(0.6).addScaledVector(s0, 0.8).normalize(), dx = new V3().crossVectors(m, dz).normalize();
  const mid = [(DOG.lo[0] + DOG.hi[0]) / 2 * S, (DOG.lo[2] + DOG.hi[2]) / 2 * S];
  const way = [f0.dot(dz), f0.dot(dx)], wl = Math.hypot(way[0], way[1]);
  let k = 0; while (k < 6000 && pondSD(way[0] / wl * k, way[1] / wl * k) < 60) k += 10;
  const bu = way[0] / wl * k, bv = way[1] / wl * k;
  const n = m.clone().multiplyScalar(V.lake).addScaledVector(dz, mid[1] + bu).addScaledVector(dx, mid[0] + bv).normalize();
  return { dz, dx, mid, beach: n };   // beach: the unit direction from the world's middle
}

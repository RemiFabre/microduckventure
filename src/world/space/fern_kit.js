// ============================================================================
// Fernwood's modelling kit: plain shapes gathered into one geometry for the game's vehicle material (vehicles.js), whose
// program is then shared. Colours are linear; stuff: 0 paint, 1 leaf and skin (dull), 7 matt.
// part(k, x, y, z): what follows belongs to moving part k (1 to 8), turning about that point; 0 = the body.
// ============================================================================
import * as THREE from 'three';

const V3 = THREE.Vector3;
export function kit() {
  const P = [], N = [], C = [], W = [], m = new THREE.Matrix4(), nm = new THREE.Matrix3(), q = new THREE.Quaternion(), UP = new V3(0, 1, 0);
  let part = 0, piv = [0, 0, 0];
  const put = (p, n, col, stuff) => { const c = typeof col === 'function' ? col(n, p) : col; P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); C.push(c[0], c[1], c[2], stuff); W.push(piv[0], piv[1], piv[2], part); };
  const B = {
    part(k = 0, x = 0, y = 0, z = 0) { part = k; piv = [x, y, z]; return B; },
    add(geo, col, stuff, M = m.identity()) {
      const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal; nm.getNormalMatrix(M);
      for (let i = 0; i < p.count; i++) put(new V3().fromBufferAttribute(p, i).applyMatrix4(M), new V3().fromBufferAttribute(n, i).applyMatrix3(nm).normalize(), col, stuff);
      if (g !== geo) g.dispose(); geo.dispose(); return B;
    },
    // an egg at (x, y, z), its three radii
    egg(x, y, z, a, b, c, col, stuff = 1, nu = 12, nv = 8, rx = 0) { return B.add(new THREE.SphereGeometry(1, nu, nv), col, stuff, m.compose(new V3(x, y, z), q.setFromAxisAngle(new V3(1, 0, 0), rx), new V3(a, b, c))); },
    // a limb from p to o, radius r0 to r1
    limb(p, o, r0, r1, col, stuff = 1, n = 8, open = true) {
      const a = new V3(...p), d = new V3(...o).sub(a), l = d.length(); q.setFromUnitVectors(UP, d.divideScalar(l));
      return B.add(new THREE.CylinderGeometry(r1, r0, l, n, 1, open).translate(0, l / 2, 0), col, stuff, m.compose(a, q, new V3(1, 1, 1)));
    },
    // one flat leaf, a b c, lit as if it faced n (its corners are put in the order that agrees with n)
    leaf(a, b, c, n, col, stuff = 1) {
      const x = new V3().subVectors(b, a).cross(new V3().subVectors(c, a)); if (x.dot(n) < 0) { const t = b; b = c; c = t; }
      put(a, n, col, stuff); put(b, n, col, stuff); put(c, n, col, stuff); return B;
    },
    // a frond: from `at` it goes out along yaw for len metres, rises, then droops; pairs of leaflets along it, wide in
    // the middle; col at the root, col2 at the tip
    frond({ at = [0, 0, 0], yaw = 0, len = 2, rise = 2, droop = 1, wide = 0.5, n = 6, col, col2 }) {
      const f = new V3(Math.sin(yaw), 0, Math.cos(yaw)), s = new V3(f.z, 0, -f.x), pt = (t) => new V3(at[0] + f.x * len * t, at[1] + rise * t - droop * t * t, at[2] + f.z * len * t);
      for (let i = 0; i < n; i++) {
        const t = i / n, a = pt(t), b = pt((i + 1) / n), w = wide * Math.pow(Math.sin(Math.PI * (0.13 + 0.8 * (i + 0.5) / n)), 0.8), k = Math.min(1, t + 0.1), c = [0, 1, 2].map((j) => col[j] + (col2[j] - col[j]) * k);
        for (const e of [-1, 1]) {
          const tip = b.clone().addScaledVector(f, w * 0.35).addScaledVector(s, e * w); tip.y -= 0.22 * w;
          B.leaf(a, b, tip, new V3().copy(UP).addScaledVector(s, e * 0.28).addScaledVector(f, 0.2).normalize(), c);
        }
      }
      return B;
    },
    done() {
      const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
      g.setAttribute('position', new F(P, 3)); g.setAttribute('normal', new F(N, 3)); g.setAttribute('aC', new F(C, 4)); g.setAttribute('aW', new F(W, 4)); g.computeBoundingSphere(); return g;
    },
  };
  return B;
}
// the vehicle material again (the same program), with moving parts of its own
export function kitMaterial(sm) {
  const uWh = { value: Array.from({ length: sm.uniforms.uWh.value.length }, () => new THREE.Vector4()) };
  return new THREE.ShaderMaterial({ glslVersion: sm.glslVersion, defines: { ...sm.defines }, vertexShader: sm.vertexShader, fragmentShader: sm.fragmentShader, side: sm.side, uniforms: { ...sm.uniforms, uWh, uEar: { value: 0 } } });
}

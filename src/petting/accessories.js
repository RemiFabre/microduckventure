// Accessories: small procedural props built from primitives, at the duck's real size (metres).
// Each builder returns a Group in the frame of its anchor: +Y up, +Z towards the beak, origin on the surface.
// Some move: `group.userData.update(dt, t, sway)` is called by the dress (sway = the part's inertia lean).
import * as THREE from 'three';

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });
const mesh = (geo, m, p = [0, 0, 0], r = [0, 0, 0], s = 1) => { const x = new THREE.Mesh(geo, m); x.position.set(...p); x.rotation.set(...r); if (Array.isArray(s)) x.scale.set(...s); else x.scale.setScalar(s); return x; };
const group = (...kids) => { const g = new THREE.Group(); for (const k of kids) g.add(k); return g; };

export const ACCESSORIES = {
  // ---- head top (anchor 'crown': centre of the top of the head)
  tophat: { slot: 'hat', anchor: 'crown', label: 'Top hat', build() {
    const felt = mat('#23242b', { roughness: 0.85 }), band = mat('#c0392b', { roughness: 0.5 });
    return group(
      mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.0025, 40), felt, [0, 0.0015, 0]),
      mesh(new THREE.CylinderGeometry(0.0185, 0.0170, 0.030, 40), felt, [0, 0.0175, 0]),
      mesh(new THREE.CylinderGeometry(0.0176, 0.0174, 0.006, 40), band, [0, 0.0058, 0]));
  } },
  party: { slot: 'hat', anchor: 'crown', label: 'Party hat', build() {
    const g = group(mesh(new THREE.ConeGeometry(0.020, 0.046, 40, 1, true), mat('#ff5d8f', { side: THREE.DoubleSide, roughness: 0.45 }), [0, 0.023, 0]));
    const dots = mat('#ffe14d', { roughness: 0.4 });
    for (let i = 0; i < 9; i++) { const a = i * 2.4, h = 0.006 + 0.0038 * i, r = 0.020 * (1 - h / 0.046) + 0.0004; g.add(mesh(new THREE.SphereGeometry(0.0022, 10, 8), dots, [Math.cos(a) * r, h, Math.sin(a) * r])); }
    const pom = mesh(new THREE.SphereGeometry(0.0062, 16, 12), mat('#ffffff', { roughness: 0.95 }), [0, 0.048, 0]); g.add(pom);
    g.userData.update = (dt, t, sway) => { pom.position.x = -sway.x * 0.004; pom.position.z = -sway.z * 0.004; };
    return g;
  } },
  crown: { slot: 'hat', anchor: 'crown', label: 'Crown', build() {
    const gold = mat('#f5c542', { roughness: 0.28, metalness: 0.85 }), g = group();
    g.add(mesh(new THREE.CylinderGeometry(0.0200, 0.0190, 0.010, 36, 1, true), new THREE.MeshStandardMaterial({ color: '#f5c542', roughness: 0.28, metalness: 0.85, side: THREE.DoubleSide }), [0, 0.005, 0]));
    const gems = ['#e74c3c', '#3fa7ff', '#2ecc71', '#b36bff'];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(mesh(new THREE.ConeGeometry(0.0052, 0.013, 4), gold, [Math.cos(a) * 0.0195, 0.0165, Math.sin(a) * 0.0195], [0, -a + Math.PI / 4, 0])); g.add(mesh(new THREE.SphereGeometry(0.0021, 10, 8), mat(gems[i % 4], { roughness: 0.15 }), [Math.cos(a) * 0.0203, 0.0052, Math.sin(a) * 0.0203])); }
    return g;
  } },
  propeller: { slot: 'hat', anchor: 'crown', label: 'Propeller cap', build() {
    const g = group(), cols = ['#ff4d4d', '#ffd23f', '#3fa7ff', '#3ddc84'];
    for (let i = 0; i < 4; i++) g.add(mesh(new THREE.SphereGeometry(0.0215, 24, 12, i * Math.PI / 2, Math.PI / 2, 0, Math.PI / 2), mat(cols[i], { side: THREE.DoubleSide, roughness: 0.7 }), [0, 0, 0], [0, 0, 0], [1, 0.62, 1]));
    g.add(mesh(new THREE.CylinderGeometry(0.0225, 0.0225, 0.0022, 32, 1, false, -Math.PI / 2 - 0.9, 1.8), mat('#3fa7ff', { roughness: 0.7 }), [0, 0.0011, 0.010], [0, 0, 0], [1, 1, 1.25]));
    g.add(mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.008, 10), mat('#f4f4f4'), [0, 0.0172, 0]));
    const prop = group(); prop.position.y = 0.0215;
    for (let i = 0; i < 2; i++) prop.add(mesh(new THREE.SphereGeometry(0.008, 12, 8), mat(i ? '#ffd23f' : '#ff4d4d', { roughness: 0.4 }), [(i ? 1 : -1) * 0.0078, 0, 0], [0.35 * (i ? 1 : -1), 0, 0], [1, 0.12, 0.42]));
    prop.add(mesh(new THREE.SphereGeometry(0.0022, 10, 8), mat('#f4f4f4'))); g.add(prop);
    let speed = 3;
    g.userData.update = (dt, t, sway, joy = 0) => { speed += ((4 + 34 * joy + 60 * sway.length()) - speed) * Math.min(1, dt * 2.5); prop.rotation.y += speed * dt; };
    return g;
  } },
  flower: { slot: 'hat', anchor: 'crown', label: 'Flower', build() {
    const g = group(), petal = mat('#ff8fb1', { roughness: 0.55, side: THREE.DoubleSide });
    const head = group(); head.position.set(0.012, 0.014, 0.004); head.rotation.set(0.5, 0, -0.55);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; head.add(mesh(new THREE.SphereGeometry(0.0062, 12, 8), petal, [Math.cos(a) * 0.0072, 0, Math.sin(a) * 0.0072], [0, -a, 0], [1, 0.28, 0.7])); }
    head.add(mesh(new THREE.SphereGeometry(0.0042, 12, 10), mat('#ffd23f', { roughness: 0.8 }), [0, 0.001, 0], [0, 0, 0], [1, 0.6, 1]));
    g.add(head, mesh(new THREE.CylinderGeometry(0.0007, 0.0007, 0.016, 8), mat('#3ba55d'), [0.006, 0.007, 0.002], [0, 0, -0.75]));
    g.userData.update = (dt, t, sway) => { head.rotation.z = -0.55 - sway.x * 0.5; head.rotation.x = 0.5 + sway.z * 0.5; };
    return g;
  } },
  // a halo from the sky: a ring of light that floats over the head and bobs
  halo: { slot: 'hat', anchor: 'crown', label: 'Halo', build() {
    const ring = mesh(new THREE.TorusGeometry(0.0215, 0.0030, 12, 48), mat('#ffe27a', { roughness: 0.3, emissive: '#ffb81c', emissiveIntensity: 0.85 }), [0, 0.030, 0], [Math.PI / 2 + 0.16, 0, 0.06]);
    const g = group(ring);
    g.userData.update = (dt, t, sway) => { ring.position.y = 0.030 + 0.0022 * Math.sin(t * 2.3); ring.position.x = -sway.x * 0.006; ring.position.z = -sway.z * 0.006; ring.rotation.z = 0.06 + 0.05 * Math.sin(t * 1.3); };
    return g;
  } },
  // a little lantern, the Light gem's bonus: a bail, a cap and a glass that glows with a candle's flicker
  lantern: { slot: 'hat', anchor: 'crown', label: 'Lantern', build() {
    const metal = mat('#3a3f4a', { roughness: 0.35, metalness: 0.8 }), glow = mat('#fff1c2', { roughness: 0.2, emissive: '#ffc04d', emissiveIntensity: 1.6 });
    const lamp = group(
      mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.0028, 20), metal, [0, 0.0014, 0]),
      mesh(new THREE.CylinderGeometry(0.0072, 0.0072, 0.0140, 20), glow, [0, 0.0098, 0]),
      mesh(new THREE.ConeGeometry(0.0098, 0.0062, 20), metal, [0, 0.0199, 0]),
      mesh(new THREE.TorusGeometry(0.0046, 0.0011, 8, 20, Math.PI), metal, [0, 0.0230, 0]));
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; lamp.add(mesh(new THREE.CylinderGeometry(0.0010, 0.0010, 0.0140, 6), metal, [Math.cos(a) * 0.0076, 0.0098, Math.sin(a) * 0.0076])); }
    const g = group(lamp);
    g.userData.update = (dt, t, sway) => { lamp.rotation.x = sway.z * 0.5; lamp.rotation.z = -sway.x * 0.5; glow.emissiveIntensity = 1.5 + 0.25 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1); };
    return g;
  } },
  // golden dog ears, Lake Wampo's secret (src/game/secret.js): two soft ears that hang at the sides of the head and swing
  dogears: { slot: 'hat', anchor: 'crown', label: 'Golden ears', build() {
    // warm bronze with a sheen (it must show on a yellow duck), a darker tip, and a small glint that twinkles
    const fur = mat('#b8601a', { roughness: 0.34, metalness: 0.3, emissive: '#4a1e04', emissiveIntensity: 0.35 });
    const tip = mat('#6e3109', { roughness: 0.45, metalness: 0.2 });
    const shine = mat('#fff2c4', { roughness: 0.2, emissive: '#ffd36b', emissiveIntensity: 1.2 });
    const g = group(), ears = [];
    for (const s of [-1, 1]) {
      // (the head is 5 cm wide just under the anchor and 8 cm lower down: each ear starts at its side and hangs clear of
      // it, in two parts hinged at the middle, so it flops)
      const low = group(
        mesh(new THREE.SphereGeometry(1, 18, 12), fur, [0, -0.0150, 0], [0, 0, 0], [0.0068, 0.0190, 0.0175]),
        mesh(new THREE.SphereGeometry(1, 14, 10), tip, [s * 0.0008, -0.0285, 0], [0, 0, 0], [0.0062, 0.0085, 0.0140]));
      low.position.y = -0.0235;
      const glint = mesh(new THREE.SphereGeometry(0.0021, 10, 8), shine, [s * 0.0068, -0.0085, 0.0060]);
      const ear = group(mesh(new THREE.SphereGeometry(1, 18, 12), fur, [0, -0.0125, 0], [0, 0, 0], [0.0072, 0.0165, 0.0180]), low, glint);
      ear.position.set(s * 0.0275, -0.0035, -0.002);
      ear.userData = { s, low, a: 0, v: 0, b: 0, w: 0, ph: s * 1.3 }; ears.push(ear); g.add(ear);
    }
    // they swing: a spring on each ear pulled by the duck's lean (sway), the lower half lagging behind the upper
    g.userData.update = (dt, t, sway) => {
      const h = Math.min(Math.max(dt, 0), 0.05);
      for (const e of ears) {
        const u = e.userData, to = Math.max(-0.7, Math.min(0.7, -sway.x * 2.2)), tx = Math.max(-0.6, Math.min(0.6, sway.z * 1.8));
        u.v += ((to - u.a) * 70 - u.v * 5.5) * h; u.a += u.v * h;
        u.w += ((tx - u.b) * 55 - u.w * 5) * h; u.b += u.w * h;
        e.rotation.z = u.s * 0.6 + u.a + 0.04 * Math.sin(t * 1.7 + u.ph); e.rotation.x = u.b;
        u.low.rotation.z = -u.v * 0.06 + u.s * 0.12; u.low.rotation.x = -u.w * 0.05;
      }
      for (const e of ears) e.children[2].material.emissiveIntensity = 0.8 + 1.6 * Math.max(0, Math.sin(t * 2.6 + e.userData.ph)) ** 8;
    };
    return g;
  } },
  // a cowboy hat from the land: a pinched crown and a brim rolled up at the sides
  cowboy: { slot: 'hat', anchor: 'crown', label: 'Cowboy hat', build() {
    const felt = mat('#b9824c', { roughness: 0.92, side: THREE.DoubleSide }), g = group();
    const V = (x, y) => new THREE.Vector2(x, y);
    const brim = new THREE.LatheGeometry([V(0.0170, 0.0040), V(0.0240, 0.0026), V(0.0310, 0.0034), V(0.0362, 0.0060), V(0.0372, 0.0072), V(0.0356, 0.0050), V(0.0300, 0.0020), V(0.0235, 0.0012), V(0.0170, 0.0026)], 56);
    const bp = brim.attributes.position;
    for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), r = Math.hypot(x, z), out = Math.max(0, (r - 0.0185) / 0.0185); bp.setY(i, bp.getY(i) + 0.0125 * Math.pow(out, 1.6) * (x * x) / (r * r + 1e-9)); bp.setZ(i, z * 1.12); }
    brim.computeVertexNormals(); g.add(mesh(brim, felt));
    const crown = new THREE.LatheGeometry([V(0.0182, 0.0030), V(0.0176, 0.0150), V(0.0164, 0.0250), V(0.0130, 0.0300), V(0.0080, 0.0292), V(0.0030, 0.0262), V(0, 0.0256)], 40);
    const cp = crown.attributes.position;
    for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), y = cp.getY(i), top = Math.max(0, (y - 0.014) / 0.016); cp.setX(i, x * (1 - 0.20 * top)); cp.setZ(i, cp.getZ(i) * 1.10); }      // pinched at the top
    crown.computeVertexNormals(); g.add(mesh(crown, felt));
    g.add(mesh(new THREE.CylinderGeometry(0.0186, 0.0188, 0.0050, 40, 1, true), mat('#4a2c17', { roughness: 0.7, side: THREE.DoubleSide }), [0, 0.0068, 0], [0, 0, 0], [1, 1, 1.10]));
    g.add(mesh(new THREE.BoxGeometry(0.0056, 0.0046, 0.0012), mat('#e6b422', { roughness: 0.3, metalness: 0.85 }), [0, 0.0068, 0.0207]));
    g.rotation.x = -0.10; g.scale.setScalar(1.22);
    return g;
  } },
  // antennae from space: two springy stalks with glowing tips
  antennae: { slot: 'hat', anchor: 'crown', label: 'Antennae', build() {
    const g = group(), steel = mat('#cfd6de', { roughness: 0.35, metalness: 0.7 }), glow = mat('#8dff6a', { roughness: 0.35, emissive: '#3dff5c', emissiveIntensity: 1.1 }), stalks = [];
    for (const s of [-1, 1]) {
      const st = group(); st.position.set(s * 0.0105, 0.0005, -0.002);
      st.add(mesh(new THREE.CylinderGeometry(0.0012, 0.0015, 0.036, 8), steel, [0, 0.018, 0]), mesh(new THREE.SphereGeometry(0.0072, 16, 12), glow, [0, 0.0395, 0]), mesh(new THREE.SphereGeometry(0.0030, 12, 8), steel, [0, 0.0008, 0], [0, 0, 0], [1, 0.6, 1]));
      st.userData.s = s; stalks.push(st); g.add(st);
    }
    g.userData.update = (dt, t, sway, joy = 0) => { for (const st of stalks) { const s = st.userData.s; st.rotation.z = -s * 0.32 - sway.x * 1.6 + (0.05 + 0.10 * joy) * Math.sin(t * (5.2 + s) + s); st.rotation.x = sway.z * 1.6 + 0.04 * Math.sin(t * 4.1 + s * 2.0); } };
    g.userData.update(0, 0, { x: 0, z: 0 });
    return g;
  } },
  // ---- face (anchor 'eye': centre of the eye ring, +Z out of the face)
  // a diving mask from the sea: a soft frame around the eye, pale glass, a strap, and a snorkel up the side
  mask: { slot: 'face', anchor: 'eye', label: 'Diving mask', build() {
    const rubber = mat('#12a7e0', { roughness: 0.5 }), dark = mat('#0d4f73', { roughness: 0.6 }), g = group();
    const A = 0.0222, B = 0.0150, R = 0.0070, sh = new THREE.Shape();
    sh.moveTo(-A + R, -B); sh.lineTo(A - R, -B); sh.quadraticCurveTo(A, -B, A, -B + R); sh.lineTo(A, B - R); sh.quadraticCurveTo(A, B, A - R, B);
    sh.lineTo(-A + R, B); sh.quadraticCurveTo(-A, B, -A, B - R); sh.lineTo(-A, -B + R); sh.quadraticCurveTo(-A, -B, -A + R, -B);
    g.add(mesh(new THREE.ShapeGeometry(sh, 10), new THREE.MeshBasicMaterial({ color: '#bfeaff', transparent: true, opacity: 0.26, depthWrite: false }), [0, 0.0010, 0.0092]));
    const pts = sh.getPoints(10).map((p) => new THREE.Vector3(p.x, p.y, 0)); if (pts[0].distanceTo(pts[pts.length - 1]) < 1e-6) pts.pop();
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, 0.0026, 10, true), rubber, [0, 0.0010, 0.0086]));
    const glint = new THREE.Shape(); glint.moveTo(-0.0150, -0.0070); glint.lineTo(-0.0118, -0.0070); glint.lineTo(-0.0030, 0.0090); glint.lineTo(-0.0062, 0.0090); glint.closePath();
    g.add(mesh(new THREE.ShapeGeometry(glint), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false }), [0, 0.0010, 0.0094]));
    for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.0016, 0.0066, 0.036), dark, [s * (A + 0.0030), 0.0010, -0.0095], [0, s * -0.12, 0]));
    const P = (x, y, z) => new THREE.Vector3(x, y, z), X = A + 0.0078;
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([P(X - 0.006, -0.0165, 0.0075), P(X, -0.0100, 0.0040), P(X + 0.0006, 0.0080, -0.0020), P(X, 0.0270, -0.0070), P(X - 0.0010, 0.0420, -0.0100)]), 32, 0.0031, 10), rubber));
    g.add(mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.0080, 14), mat('#ff7a1a', { roughness: 0.5 }), [X - 0.0013, 0.0452, -0.0106], [-0.2, 0, 0.06]));
    return g;
  } },
  monocle: { slot: 'face', anchor: 'eye', label: 'Monocle', build() {
    const gold = mat('#e6b422', { roughness: 0.25, metalness: 0.9 }), g = group();
    g.add(mesh(new THREE.TorusGeometry(0.0172, 0.0011, 10, 48), gold, [0, 0, 0.0085]));
    g.add(mesh(new THREE.CircleGeometry(0.0168, 40), new THREE.MeshBasicMaterial({ color: '#dff4ff', transparent: true, opacity: 0.2, depthWrite: false }), [0, 0, 0.0085]));
    const glint = new THREE.Shape(); glint.moveTo(-0.0085, -0.0050); glint.lineTo(-0.0060, -0.0050); glint.lineTo(0.0020, 0.0085); glint.lineTo(-0.0005, 0.0085); glint.closePath();
    g.add(mesh(new THREE.ShapeGeometry(glint), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, depthWrite: false }), [0, 0, 0.0087]));
    const chain = new THREE.CatmullRomCurve3([new THREE.Vector3(0.0165, -0.004, 0.0085), new THREE.Vector3(0.026, -0.022, 0.004), new THREE.Vector3(0.036, -0.016, -0.012), new THREE.Vector3(0.040, 0.004, -0.024)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(chain, 24, 0.00045, 6), gold));
    return g;
  } },
  shades: { slot: 'face', anchor: 'eye', label: 'Shades', build() {
    // one wide mirrored lens for a one-eyed duck: dark glass, a gold rim, two streaks of light
    const black = mat('#101014', { roughness: 0.3 }), gold = mat('#e0aa2a', { roughness: 0.3, metalness: 0.85 }), g = group();
    const glass = mat('#232a5c', { roughness: 0.07, metalness: 0.6 });      // not a physical material: see the monocle
    const A = 0.0225, B = 0.0122, lens = new THREE.Shape(); lens.absellipse(0, 0, A, B, 0, Math.PI * 2);
    g.add(mesh(new THREE.ExtrudeGeometry(lens, { depth: 0.0012, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2, curveSegments: 40 }), glass, [0, 0.0015, 0.0085]));
    const rim = new THREE.EllipseCurve(0, 0, A + 0.0006, B + 0.0006, 0, Math.PI * 2), pts = rim.getPoints(64).map((p) => new THREE.Vector3(p.x, p.y, 0));
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, 0.00085, 8, true), gold, [0, 0.0015, 0.0094]));
    const streak = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false });
    for (const [x, w] of [[-0.0085, 0.0034], [-0.0025, 0.0014]]) {
      const sh = new THREE.Shape(); sh.moveTo(x, -0.0075); sh.lineTo(x + w, -0.0075); sh.lineTo(x + w + 0.0075, 0.0075); sh.lineTo(x + 0.0075, 0.0075); sh.closePath();
      const m = mesh(new THREE.ShapeGeometry(sh), streak, [0, 0.0015, 0.01045]); m.scale.set(1, 0.92, 1); g.add(m);
    }
    for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.0016, 0.0022, 0.034), black, [s * 0.0238, 0.004, -0.008], [0, s * -0.12, 0]));
    return g;
  } },
  // ---- neck (anchor 'neck': the middle of the neck link, two thirds up, +Z forward). The neck there is a box 27 mm
  // wide and 23 mm deep; the body's top is 20 mm below, the beak 35 mm above. Both are sized to be seen from afar.
  scarf: { slot: 'neck', anchor: 'neck', label: 'Scarf', build() {
    const wool = mat('#d7263d', { roughness: 0.95 }), stripe = mat('#f7f3e3', { roughness: 0.95 }), g = group();
    // wound twice: two thick rings, the upper one smaller and askew; the neck's corners sink into the wool
    g.add(mesh(new THREE.TorusGeometry(0.0200, 0.0084, 14, 40), wool, [0, -0.0035, 0], [Math.PI / 2, 0, 0], [1, 1, 1.12]));
    g.add(mesh(new THREE.TorusGeometry(0.0182, 0.0070, 12, 36), wool, [0.0008, 0.0072, -0.0006], [Math.PI / 2 + 0.07, 0.10, 0], [1, 1, 1.1]));
    g.add(mesh(new THREE.SphereGeometry(0.0092, 16, 12), wool, [0.0125, -0.0030, 0.0235], [0, 0, 0], [1.15, 0.95, 0.9]));       // the knot
    const band = (w, y, d) => mesh(new THREE.BoxGeometry(w + 0.0004, 0.0050, d + 0.0004), stripe, [0, y, 0]);
    // the loose end: it swings
    const tail = group(); tail.position.set(0.0150, -0.0050, 0.0290);
    tail.add(mesh(new THREE.BoxGeometry(0.0180, 0.0480, 0.0055), wool, [0, -0.0240, 0]), band(0.0180, -0.0400, 0.0055), band(0.0180, -0.0300, 0.0055));
    for (let i = 0; i < 5; i++) tail.add(mesh(new THREE.BoxGeometry(0.0024, 0.0075, 0.0040), i % 2 ? stripe : wool, [-0.0072 + 0.0036 * i, -0.0512, 0]));
    tail.rotation.set(0.30, 0, 0.14); g.add(tail);
    // the short end, behind the first
    const end = group(); end.position.set(0.0090, -0.0050, 0.0270);
    end.add(mesh(new THREE.BoxGeometry(0.0160, 0.0330, 0.0050), wool, [0, -0.0165, 0]), band(0.0160, -0.0255, 0.0050));
    for (let i = 0; i < 4; i++) end.add(mesh(new THREE.BoxGeometry(0.0024, 0.0065, 0.0036), i % 2 ? wool : stripe, [-0.0054 + 0.0036 * i, -0.0355, 0]));
    end.rotation.set(0.20, 0, -0.42); g.add(end);
    const st = { x: 0, vx: 0, z: 0, vz: 0 };
    g.userData.update = (dt, t, sway) => {
      const w = 2 * Math.PI * 1.9, zeta = 0.22, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
      for (let i = 0; i < n; i++) { st.vx += (w * w * (-sway.x * 0.9 - st.x) - 2 * w * zeta * st.vx) * h; st.x += st.vx * h; st.vz += (w * w * (-sway.z * 0.9 - st.z) - 2 * w * zeta * st.vz) * h; st.z += st.vz * h; }
      const sx = Math.max(-0.9, Math.min(0.9, st.x)), sz = Math.max(-0.5, Math.min(0.9, st.z));
      tail.rotation.z = 0.14 + sx; tail.rotation.x = 0.30 + sz;
      end.rotation.z = -0.42 + 0.6 * sx; end.rotation.x = 0.20 + 0.6 * sz;
    };
    return g;
  } },
  bowtie: { slot: 'neck', anchor: 'neck', label: 'Bow tie', build() {
    // 54 mm wide and 30 mm tall, against the neck's front face (11.5 mm from its middle) and leaning back with it
    const silk = mat('#7b2ff7', { roughness: 0.32 }), knot = mat('#5b1fc9', { roughness: 0.32 }), dot = mat('#ffffff', { roughness: 0.5 }), g = group(), bow = group();
    bow.position.set(0, 0.0050, 0.0150); bow.rotation.x = -0.24; g.add(bow);
    for (const s of [-1, 1]) {
      bow.add(mesh(new THREE.ConeGeometry(0.0150, 0.0250, 4), silk, [s * 0.0145, 0, 0], [0, 0, s * Math.PI / 2], [1, 1, 0.42]));
      for (const [x, y] of [[0.0125, 0.0000], [0.0200, 0.0055], [0.0200, -0.0055]]) {          // white dots, on the wing's front slope
        const half = 0.0063 * (x - 0.0020) / 0.0250 * (1 - Math.abs(y) / (0.0150 * (x - 0.0020) / 0.0250));
        bow.add(mesh(new THREE.SphereGeometry(0.0017, 10, 8), dot, [s * x, y, half], [0, 0, 0], [1, 1, 0.45]));
      }
    }
    bow.add(mesh(new THREE.SphereGeometry(0.0064, 16, 12), knot, [0, 0, 0.0008], [0, 0, 0], [0.95, 1.2, 0.85]));
    return g;
  } },
};
export const ACCESSORY_IDS = Object.keys(ACCESSORIES);
export const SLOTS = ['hat', 'face', 'neck'];

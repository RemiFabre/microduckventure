// The beach ball's marker: a small striped ball with an arrowhead. When the ball is off the screen it stands on the
// screen's edge and points to it, with the distance; when the ball is in view but far, it hangs over it, pointing down.
// Close to the ball, or beyond RANGE, there is none.
//   const mark = createBallMark({ camera, P, pos, R });   mark(dt, on, { rects, goal, hu })
//   rects(): the HUD's boxes on the screen; goal: where the goal's arrow stands, or null; hu: the HUD's scale
import * as THREE from 'three';
import { sin, cos, min, max, abs, atan2, exp, round, PI } from '../core/math.js';

const RANGE = 500, FAR = 20;

export function createBallMark({ camera, P, pos, R }) {
  const el = document.createElement('div'); el.id = 'ballMark';
  el.innerHTML = '<svg viewBox="-20 -20 40 40"><path d="M0 -20 L8 -10 L-8 -10 Z" fill="#fff"/><circle r="10" fill="#fff"/><path d="M0 0 L0 -9 A9 9 0 0 1 7.8 -4.5 Z M0 0 L-7.8 4.5 A9 9 0 0 0 0 9 Z" fill="#e0342b"/><path d="M0 0 L7.8 4.5 A9 9 0 0 0 7.8 -4.5 Z M0 0 L-7.8 -4.5 A9 9 0 0 0 -7.8 4.5 Z" fill="#ffc21f"/></svg>';
  const dist = document.createElement('div'); dist.id = 'ballMarkD';
  document.getElementById('hud')?.append(el, dist);
  const v = new THREE.Vector3(); let x = 0, y = 0, has = false, inView = false;
  const hide = () => { if (has) { has = false; el.style.opacity = dist.style.opacity = 0; } };

  return function mark(dt, on, { rects, goal, hu }) {
    const far = on ? pos.distanceTo(P.pos) : 1e9;
    if (far > RANGE) { hide(); inView = false; return; }
    const W = innerWidth, H = innerHeight, tanY = Math.tan(camera.fov * PI / 360), tanX = tanY * camera.aspect;
    v.copy(pos).applyMatrix4(camera.matrixWorldInverse);
    const ahead = v.z < -0.5, nx = ahead ? v.x / (-v.z * tanX) : 0, ny = ahead ? v.y / (-v.z * tanY) : 0, lim = inView ? 1 : 0.94;
    inView = ahead && abs(nx) < lim && abs(ny) < lim;
    if (inView && far < FAR) { hide(); return; }
    // the box of the mark and its distance (written towards the middle of the screen), against the HUD and the goal's arrow
    const hit = (px, py) => {
      const l = px - (px > W / 2 ? 62 : 22) * hu, r = px + (px > W / 2 ? 22 : 62) * hu, t = py - 22 * hu, b = py + 22 * hu;
      if (goal && r > goal.x - 50 * hu && l < goal.x + 50 * hu && b > goal.y - 40 * hu && t < goal.y + 40 * hu) return true;
      return rects().some((q) => r > q[0] && l < q[2] && b > q[1] && t < q[3]);
    };
    let px = 0, py = 0, turn = PI, ox = 0, oy = 0;
    if (inView) {
      px = (nx * 0.5 + 0.5) * W; py = (0.5 - ny * 0.5) * H - R / (-v.z * tanY) * H * 0.5 - 26 * hu; oy = -30 * hu;
      if (py < 44 * hu || hit(px, py)) { hide(); return; }
    } else {
      // the way to it on the screen (behind the camera: the lower half), then the nearest free place on the edge
      turn = ahead ? atan2(nx * W, ny * H) : atan2(v.x, -abs(v.z));
      const mx = W / 2 - 30 * hu, my = H / 2 - 34 * hu;
      for (let i = 0; i < 64; i++) {
        const a = turn + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.1, s = sin(a), c = cos(a), k = min(mx / max(abs(s), 1e-4), my / max(abs(c), 1e-4));
        const qx = W / 2 + s * k, qy = H / 2 - c * k; if (i === 0) { px = qx; py = qy; }
        if (!hit(qx, qy)) { px = qx; py = qy; break; }
      }
      ox = (px > W / 2 ? -42 : 42) * hu;
    }
    const k = has ? 1 - exp(-dt * (inView ? 60 : 12)) : 1; x += (px - x) * k; y += (py - y) * k;
    if (!has) { has = true; el.style.opacity = dist.style.opacity = 0.95; }
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${turn.toFixed(3)}rad)`;
    dist.style.transform = `translate(${(x + ox).toFixed(1)}px,${(y + oy).toFixed(1)}px)`;
    const t = round(far) + ' m'; if (dist.textContent !== t) dist.textContent = t;
  };
}

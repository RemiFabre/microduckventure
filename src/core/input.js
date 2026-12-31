// ============================================================================
// Input: one small state for every device.
//   steer.x  -1..1  turn left / right          steer.y  -1..1  down / up (or back / forward when walking)
//   go       0..1   swim, fly or walk forward   boost    0/1
// Phone: one stick, and the JUMP button. The stick is where the left thumb lands in the lower left of the screen (a
// faint ring shows the place); a touch anywhere else steers nothing, so the thumb never hides the middle of the view.
// The duck goes while the thumb is down. A TAP on the stick (down and up within 0.35 s, the thumb barely moved), then
// a touch again within 1 s, goes one level faster, however long that new touch is held ("tap again to go faster"):
// level 1 is the cruise, levels 2, 3 and 4 the boost's gears 1, 2 and 3 (lvl, and sg for the player; in space, up to
// the top space gear: setTop). A thumb that steers in pushes, lifting between them, keeps its level: only a tap
// shifts (with any re-touch shifting, 12 nose-down pushes in a row climbed to the top gear and dived into the sea).
// The thumb lifted for more than 1 s, or a brake (dropGear), brings the level back to 1; while it is up the level
// shown is 1.
// Keyboard: arrows or WASD steer and go, Shift boosts, Space is the second action: a jump on the ground, the brake in
// water and air (hold to stop; the duck then stays put until it is told to go). Mouse: drag like a thumb, right button
// boosts. Gamepad: left stick, A or the right trigger boosts, B, X or Y is the second action. jump is 1 for the one
// frame after the press, brake while held. back is 1 while the back key alone is held: it counts at once, before the
// key's ease-in has brought steer.y down to where a pull means backing up (with Shift held too, the first tenth of a
// second drove ahead).
// ============================================================================
import { hypot, min, max, abs, clamp } from './math.js';
const META = /^(Meta|OS)(Left|Right)$/;
const coarse = () => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } };

export function createInput(el, opts = {}) {
  const S = { x: 0, y: 0, go: 0, boost: 0, back: 0, jump: 0, brake: 0, touch: coarse(), any: false, lvl: 0, sg: 0, stick: { on: false, thumb: false, wait: false, x0: 0, y0: 0, x: 0, y: 0, lx: 0, ly: 0, r: 60, lvl: 1 } };
  const keys = new Set();
  let ptr = -1, padBoost = 0, jumpAt = 0, padJump = 0, btnBrake = 0, btnBoost = 0;
  // the stick's level (1 to top), kept while the thumb is up; when the thumb came down and how far it went (a tap)
  let lvl = 1, top = 4, liftAt = -1e9, downAt = 0, far = 0, wasTap = false; const RETAP = 1000, TAP_MS = 350, TAP_PX = 14; // (ms: a touch again within it after a tap, one level up)
  const R = () => clamp(min(innerWidth, innerHeight) * 0.16, 44, 84);
  // where a thumb may start the stick: the left half of the screen, below its top 40 %. A thumb put in the middle of
  // the screen covered what it was steering towards, and felt like "go to that point", which the stick is not.
  const inZone = (x, y) => x < innerWidth * 0.5 && y > innerHeight * 0.4;
  const onAny = opts.onGesture || (() => {});

  let mouseBoost = 0;
  const stickAt = (e) => {
    ptr = e.pointerId; S.stick.on = true; S.stick.x0 = S.stick.x = S.stick.lx = e.clientX; S.stick.y0 = S.stick.y = S.stick.ly = e.clientY; S.stick.r = R();
    S.stick.thumb = e.pointerType !== 'mouse';
    // back within RETAP of lifting: one level up if the touch before was a tap, else the same level; later: the cruise
    if (S.stick.thumb) { const now = performance.now(); lvl = now - liftAt <= RETAP ? (wasTap ? min(top, lvl + 1) : lvl) : 1; wasTap = false; downAt = now; far = 0; }
  };
  el.addEventListener('pointerdown', (e) => {
    onAny(); S.any = true;
    if (e.pointerType === 'touch') S.touch = true;
    // a click on the game takes the keyboard back (preventDefault below would otherwise leave it with whatever
    // had it: the page around the game, when the game runs in a frame)
    try { window.focus(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch {}
    try { el.setPointerCapture(e.pointerId); } catch {}
    e.preventDefault();
    // a mouse: the left button is the thumb, the right button boosts (no need for Shift + click). A mouse sends
    // pointerdown for its first button only: the others arrive as moves, handled below.
    if (e.pointerType === 'mouse') { mouseBoost = e.buttons & 2 ? 1 : 0; if (e.buttons & 1) stickAt(e); return; }
    if (ptr < 0 && inZone(e.clientX, e.clientY)) stickAt(e);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      mouseBoost = e.buttons & 2 ? 1 : 0;
      if ((e.buttons & 1) && ptr < 0) stickAt(e); else if (!(e.buttons & 1) && ptr === e.pointerId) { ptr = -1; S.stick.on = false; }
    }
    if (e.pointerId !== ptr) return;
    S.stick.x = e.clientX; S.stick.y = e.clientY; far = max(far, hypot(e.clientX - S.stick.lx, e.clientY - S.stick.ly));
    // the stick's origin follows a thumb that drags past its rim, so it never runs out of travel
    const dx = S.stick.x - S.stick.x0, dy = S.stick.y - S.stick.y0, d = hypot(dx, dy), r = S.stick.r * 1.25;
    if (d > r) { S.stick.x0 += dx * (1 - r / d); S.stick.y0 += dy * (1 - r / d); }
    e.preventDefault();
  });
  const up = (e) => {
    if (e.pointerType === 'mouse') mouseBoost = 0;
    if (e.pointerId === ptr) {
      ptr = -1; S.stick.on = false;
      // a tap: up within 0.35 s, the thumb hardly moved (a quick flick to steer is not one)
      if (S.stick.thumb) { liftAt = performance.now(); wasTap = liftAt - downAt < TAP_MS && far < TAP_PX; }
    }
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  // stop the page from scrolling or zooming under the game
  for (const n of ['touchstart', 'touchmove', 'gesturestart']) el.addEventListener(n, (e) => e.preventDefault(), { passive: false });

  addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    // (a key pressed with Cmd held is a shortcut, and on a Mac its key-up never comes: it is never held here)
    if (e.metaKey && !META.test(e.code)) return;
    if (!e.repeat) { keys.add(e.code); if (e.code === 'Space') jumpAt = performance.now(); onAny(); S.any = true; opts.onKey?.(e.code); }
  });
  // On a Mac, a key let go while Cmd is down sends no key-up (a screenshot taken while walking): when Cmd is let go,
  // every key is let go too, so the duck never walks on by itself
  addEventListener('keyup', (e) => { keys.delete(e.code); if (META.test(e.code)) keys.clear(); });
  const letGo = () => { keys.clear(); ptr = -1; S.stick.on = false; lvl = 1; liftAt = -1e9; wasTap = false; btnBrake = 0; btnBoost = 0; mouseBoost = 0; };
  addEventListener('blur', letGo); document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
  const K = (...c) => (c.some((k) => keys.has(k)) ? 1 : 0);
  // two opposite keys held: the one pressed last wins (Down backs up even with Up still held; the held keys keep the
  // order they were pressed in)
  const axis = (pos, neg) => { let p = -1, n = -1, i = 0; for (const k of keys) { if (pos.includes(k)) p = i; else if (neg.includes(k)) n = i; i++; } return p === n ? 0 : p > n ? 1 : -1; };

  // smoothed keyboard axes so a key press eases in like a stick
  let kx = 0, ky = 0;
  function update(dt) {
    let x = 0, y = 0, go = 0, boost = 0, thumbBoost = 0;
    if (S.stick.on) {
      const dx = (S.stick.x - S.stick.x0) / S.stick.r, dy = (S.stick.y - S.stick.y0) / S.stick.r, d = hypot(dx, dy);
      const dead = 0.12, m = d > dead ? min((d - dead) / (1 - dead), 1) / d : 0;
      x = dx * m; y = -dy * m; go = 1;
      if (S.stick.thumb) {
        // a turn wants a clear push to the side: near the middle the thumb turns nothing. Under the thumb the stick's
        // middle cannot be seen, and a thumb brought back "about there" kept the duck turning.
        const ax = abs(x), band = 0.16; x = ax < band ? 0 : Math.sign(x) * (ax - band) / (1 - band);
        // (a thumb just put down in a gear boosts at once only when it pushes ahead; still in the middle, or on its way
        // back, the boost waits 0.15 s: put down to back up, the train first lurched up to 1 m forward, and nothing moves
        // the player on its own)
        thumbBoost = lvl >= 2 && (performance.now() - downAt > 150 || (d > dead && dy < -0.5 * d)) ? 1 : 0;
      }
    }
    // the thumb up for more than 1.5 s: the next press starts at the cruise again
    if (!S.stick.on && lvl > 1 && performance.now() - liftAt > RETAP) lvl = 1;
    S.lvl = S.stick.on && S.stick.thumb ? lvl : 0; S.sg = S.lvl >= 2 ? S.lvl - 1 : 0; S.stick.lvl = lvl;
    // (up: the level shown is 1; the next touch within RETAP takes the one above the last)
    S.stick.wait = false;
    const tx = axis(['ArrowRight', 'KeyD'], ['ArrowLeft', 'KeyA']), ty = axis(['ArrowUp', 'KeyW'], ['ArrowDown', 'KeyS']);
    const k = 1 - Math.exp(-dt * 9); kx += (tx - kx) * k; ky += (ty - ky) * k;
    if (abs(kx) > 0.01 || abs(ky) > 0.01) { x += kx; y += ky; }
    if (tx || ty || K('ShiftLeft', 'ShiftRight')) go = 1;
    boost = K('ShiftLeft', 'ShiftRight') || thumbBoost || btnBoost || mouseBoost ? 1 : 0;
    padBoost = 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0, d = hypot(ax, ay);
      if (d > 0.18) { const m = min((d - 0.18) / 0.82, 1) / d; x += ax * m; y -= ay * m; go = 1; S.any = true; }
      const b = p.buttons;
      if ((b[0] && b[0].pressed) || (b[7] && b[7].value > 0.3) || (b[5] && b[5].pressed)) { padBoost = 1; go = 1; S.any = true; }
      if (b[6] && b[6].value > 0.3) go = 1;
      const pj = (b[1] && b[1].pressed) || (b[2] && b[2].pressed) || (b[3] && b[3].pressed) ? 1 : 0;
      if (pj && !padJump) jumpAt = performance.now();
      padJump = pj;
    }
    if (padBoost) boost = 1;
    if (boost) go = 1;
    // (with Shift or a pad's boost held as well, the gear is counted the keyboard's way)
    if (boost && !thumbBoost) S.sg = 0;
    S.x = clamp(x, -1, 1); S.y = clamp(y, -1, 1); S.go = go; S.boost = boost; S.back = ty < 0 ? 1 : 0;
    S.brake = K('Space') || btnBrake || padJump ? 1 : 0;
    S.btn2 = btnBrake ? 1 : 0;   // (the brake came from the on-screen button: flying low, the player makes it UP)
    S.jump = jumpAt && performance.now() - jumpAt < 250 ? 1 : 0; jumpAt = 0; // a press made while the menu was up is forgotten
    return S;
  }
  return { state: S, update, setSecondButton(v) { btnBrake = v ? 1 : 0; if (v) { jumpAt = performance.now(); onAny(); S.any = true; } },
    // (no boost button on the screen any more: kept for the test scripts, it boosts as Shift does)
    setBoostButton(v) { btnBoost = v ? 1 : 0; if (v) { onAny(); S.any = true; } },
    // a brake brings the stick back to the cruise (the boost's gears drop to 1 the same way)
    dropGear() { lvl = 1; },
    // how many levels there are: 4 (the cruise and the boost's 3 gears), more in space (the space gears)
    setTop(n) { top = n; if (lvl > n) lvl = n; }, keys };
}

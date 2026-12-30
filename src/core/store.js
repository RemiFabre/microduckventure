// Small values that should outlive a reload (quality, progress). localStorage where the page may use it; where it
// may not (a sandboxed frame with no storage at all), the window's name, which survives a reload of the same frame:
// without it the quality buttons, which reload the page, changed nothing there and the game began again.
import { SET_FROM, SHARED_KEYS, readSet, setValue } from './settings.js';
let ok = false, mem = {};
try { localStorage.setItem('duckventure.t', '1'); localStorage.removeItem('duckventure.t'); ok = true; } catch {}
{
  const m = ok && /(?:^#|&)carry=([\w-]+)/.exec(location.hash), ref = document.referrer || '';
  // (the referrer's exact origin: a prefix test let a look-alike address carry keys in)
  const ro = (() => { try { return new URL(ref).origin; } catch { return ''; } })();
  const fromOld = ro === 'https://remifabre-duckventure.static.hf.space', fromLab = ro === 'https://remifabre-microduckventure-lab.static.hf.space';
  const test = location.protocol !== 'https:' && /[?&]carrytest\b/.test(location.search);
  if (m && (fromOld || fromLab || test)) {
    try {
      const b = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), u8 = Uint8Array.from(b, (c) => c.charCodeAt(0));
      const all = JSON.parse(new TextDecoder().decode(u8)), keys = fromOld ? /^duckventure\./ : /^(duckventure\.|dvLab)/;
      for (const k in all) if (keys.test(k) && typeof all[k] === 'string' && localStorage.getItem(k) === null) localStorage.setItem(k, all[k]);
    } catch {}
  }
  if (m) { const rest = location.hash.replace(/(?:^#|&)carry=[\w-]+/, '').replace(/^#?&?/, ''); try { history.replaceState(null, '', location.pathname + location.search + (rest ? '#' + rest : '')); } catch {} }
}
// The player's settings handed over by a link from the game or the versions shelf (another address keeps its own
// storage): #set=<value>, see src/core/settings.js. Only from those addresses (the referrer's exact origin), only the
// settings' keys and allowed values, never over a value this page already has; the set part leaves the link at once.
{
  const m = ok && /(?:^#|&)set=([\w-]+)/.exec(location.hash);
  if (m) {
    const ro = (() => { try { return new URL(document.referrer).origin; } catch { return ''; } })();
    const test = location.protocol !== 'https:' && /[?&]carrytest\b/.test(location.search);
    if (SET_FROM.includes(ro) || test) {
      const got = readSet(m[1]);
      for (const k in got) { try { if (localStorage.getItem(k) === null) localStorage.setItem(k, got[k]); } catch {} }
    }
    const rest = location.hash.replace(/(?:^#|&)set=[\w-]+/, '').replace(/^#?&?/, '');
    try { history.replaceState(null, '', location.pathname + location.search + (rest ? '#' + rest : '')); } catch {}
  }
}
// for the versions shelf's Play links (another address): the settings to hand over, '' when none is set
try { window.dvSettings = Object.freeze({ keys: SHARED_KEYS, hash: () => { const v = setValue((k) => localStorage.getItem(k)); return v ? 'set=' + v : ''; } }); } catch {}
if (!ok) { try { const o = JSON.parse(window.name || '{}'); if (o && o.dv && typeof o.dv === 'object') mem = o.dv; } catch {} }
export const hasStorage = ok;
export function sget(k) {
  if (ok) { try { return localStorage.getItem(k); } catch {} }
  return k in mem ? mem[k] : null;
}
export function sset(k, v) {
  v = String(v);
  if (ok) { try { localStorage.setItem(k, v); return; } catch {} }
  mem[k] = v; try { window.name = JSON.stringify({ dv: mem }); } catch {}
}

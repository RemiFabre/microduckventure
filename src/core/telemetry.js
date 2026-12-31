
export const TEL_BASE = 'https://remifabre-microduckventure-ingest.hf.space';
export const TEL_BACKUP = 'https://remifabre-microduckventure-ingest-2.hf.space';
const KEY = 'duckventure.share', OUT = 'duckventure.outbox', OUT_MAX = 200, PER_TRY = 6;

export function shareOn() { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } }
export function setShare(on) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); if (!on) localStorage.removeItem(OUT); } catch (e) { /* private mode */ } }
// (only the two records this file writes, to the two paths it knows: anything else found in the storage is dropped,
// so nothing read back from it can make the page post elsewhere)
const okRec = (r) => !!r && (r.p === '/hb' || r.p === '/end') && typeof r.b === 'string' && r.b.length <= 4096;
const readOut = () => { try { const a = JSON.parse(localStorage.getItem(OUT) || '[]'); return Array.isArray(a) ? a.filter(okRec).map((r) => ({ p: r.p, b: r.b, n: Number.isFinite(r.n) ? r.n : 0, at: Number.isFinite(r.at) ? r.at : 0 })) : []; } catch (e) { return []; } };
const writeOut = (a) => { try { localStorage.setItem(OUT, JSON.stringify(a.slice(-OUT_MAX))); } catch (e) { /* full or forbidden storage: the record is only sent now */ } };
const rid = () => { try { return crypto.randomUUID(); } catch (e) { return (Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 40); } };

// true where nothing may ever be sent: development, tests, bots
export function telBlocked() {
  try {
    if (navigator.webdriver) return true;
    const h = location.hostname, q = new URLSearchParams(location.search);
    // only the game's public pages send (its Spaces on Hugging Face, over https): never this machine, a file or a
    // staging copy
    if (location.protocol !== 'https:' || !/\.hf\.space$/.test(h) || h.includes('staging')) return true;
    if (q.has('notel') || q.get('telemetry') === '0' || window.__silent) return true;
    return false;
  } catch (e) { return true; }
}

const key = (s, n = 32) => String(s || '').toLowerCase().replace(/[^a-z0-9:_-]+/g, '-').slice(0, n) || 'other';

export function createTelemetry({ build = '', version = 'main', state = () => ({}), live = () => {} } = {}) {
  const off = () => telBlocked() || !shareOn();
  const sid = rid();
  const t0 = performance.now();
  let play = 0, evs = [], area = 'menu', lastBeat = -1e9, errs = 0, num = 0;
  // when a collector last took one of this page's own heartbeats (0: not since the page opened or the tab came back).
  // The collector counts a page for 120 s after its heartbeat and drops it at /end, so until then the page counts
  // itself in the number it shows: whoever looks at the first screen is always in it
  let countedAt = 0;
  const areas = {}, vehs = {};
  addEventListener('error', () => { errs++; });
  const dev = (() => { try { const touch = matchMedia('(pointer: coarse)').matches, m = Math.min(screen.width, screen.height); return touch ? (m < 600 ? 'phone' : 'tablet') : 'computer'; } catch (e) { return 'computer'; } })();
  const lang = (() => { try { const l = (navigator.language || '').slice(0, 2).toLowerCase(); return /^[a-z]{2}$/.test(l) ? l : undefined; } catch (e) { return undefined; } })();
  const secs = () => Math.round((performance.now() - t0) / 1000);
  const top = (o, n) => { const out = {}; for (const [k, v] of Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n)) out[k] = Math.round(v); return out; };
  function body() {
    let s = {}; try { s = state() || {}; } catch (e) { /* a half-built game: send what there is */ }
    const x = { v: 1, sid, n: ++num, ver: key(version, 40).replace(/:/g, '-'), build: String(build).slice(0, 24), dev, lang, t: secs(), play: Math.round(play), area, areas: top(areas, 32), veh: top(vehs, 16), errs, ...s, ev: evs.splice(0, 20) };
    let j = JSON.stringify(x);
    if (j.length > 2048) { x.areas = top(areas, 12); x.veh = top(vehs, 8); x.ev = x.ev.slice(0, 6); j = JSON.stringify(x); }
    return j;
  }
  // a record goes in the outbox first, then the outbox is sent: a record leaves it only once a collector has it
  function queue(path) {
    if (off()) { evs = []; return; }
    const out = readOut(); out.push({ p: path, b: body(), n: 0, at: 0 }); writeOut(out); flush();
  }
  let flushing = false;
  // 'ok': on the collector's disk (204); 'drop': refused by the schema (400), never sent again; 'fail': try again later
  async function send(base, rec) {
    if (!base) return 'fail';
    try {
      const r = await fetch(base + rec.p, { method: 'POST', body: rec.b, keepalive: true, signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined });
      return r.status === 204 ? 'ok' : r.status === 400 ? 'drop' : 'fail';
    } catch (e) { return 'fail'; }
  }
  async function flush() {
    if (flushing || off()) return;
    flushing = true;
    try {
      const now = Date.now(), due = readOut().filter((r) => r.at <= now).slice(0, PER_TRY), done = new Set(), later = {};
      for (const r of due) {
        let a = await send(TEL_BASE, r); if (a === 'fail') a = await send(TEL_BACKUP, r);
        if (a === 'ok' || a === 'drop') { done.add(r.b); if (a === 'drop') errs++; } else later[r.b] = Math.min(30 * 60000, 60000 * 2 ** r.n);
        if (a === 'ok' && r.p === '/hb' && r.b.includes('"sid":"' + sid + '"')) countedAt = Date.now();
      }
      // (read again: another tab, or the page's next record, may have changed it meanwhile)
      writeOut(readOut().filter((r) => !done.has(r.b)).map((r) => (later[r.b] ? { ...r, n: r.n + 1, at: Date.now() + later[r.b] } : r)));
    } catch (e) { /* the outbox keeps what it had */ } finally { flushing = false; }
  }
  function askLive() {
    if (off()) { live(-1); return; }
    try {
      const self = () => (countedAt && Date.now() - countedAt < 110000 ? 0 : 1);
      fetch(TEL_BASE + '/live', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => live(j && Number.isFinite(j.now) ? Math.max(1, j.now + self()) : -1)).catch(() => live(-1));
    } catch (e) { live(-1); }
  }
  // the way out (a summary of the visit): phones rarely fire pagehide, so a hidden tab counts too. keepalive lets the
  // request finish after the page has gone; if its answer never comes, the outbox sends it again next visit
  const end = () => { countedAt = 0; if (secs() > 5) queue('/end'); };
  addEventListener('pagehide', end);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') end(); });
  return {
    sid: () => sid,
    on: () => !off(),
    ev(kind, id = '') { if (off()) return; evs.push([key(kind, 16), String(id).slice(0, 32), secs()]); if (evs.length > 40) evs.splice(0, evs.length - 40); },
    tick(dt, playing, where, vehicle) {
      area = playing ? key(where) : 'menu';
      if (playing) { play += dt; areas[area] = (areas[area] || 0) + dt; if (vehicle) { const v = key(vehicle, 16); vehs[v] = (vehs[v] || 0) + dt; } }
      const now = performance.now();
      if (now - t0 > 20000 && now - lastBeat > 60000) { lastBeat = now; queue('/hb'); } // (a first heartbeat 20 s after the page opened; it also sends what earlier visits left)
    },
    askLive,
  };
}

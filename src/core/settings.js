// ============================================================================
// The player's settings, shared by the main game, every player version and every test link; only progress (saved
// games, the duck's look, the Journal) is kept per version. Plain module, no page access when imported: the versions'
// publisher imports it under node too.
// - SHARED_KEYS: the stored keys that are settings. A player version keeps its saves apart by renaming duckventure.*
//   keys to duckventure.v.<slug>.*: these keys must never be renamed (the Lab's dvLab* keys are not renamed anyway).
// - Another address keeps its own storage, so a link from the game or the versions shelf hands the settings over in
//   its #set= part: setValue(get) makes it, readSet(value) checks it. Only the keys of CARRY, each with its own
//   allowed values (no free-form key or value), at most SET_MAX characters; src/core/store.js takes them in only from
//   the addresses of SET_FROM and only where the page has no value of its own.
// ============================================================================
export const INV_KEY = 'duckventure.invY';
export const INTRO_KEY = 'duckventure.intro';   // the opening view (src/game/intro.js): '0' off, '1' on (on when not set)
const LAB = ['dvLabGiants2', 'dvLabRivers2', 'dvLabRoute', 'dvLabLoops2', 'dvLabOneFly2', 'dvLabFlipInv', 'dvLabHoleEnd2', 'dvLabComets2', 'dvLabForm'];
export const SHARED_KEYS = Object.freeze([
  'duckventure.music', 'duckventure.bed',        // music, background sounds: '1' or '0'
  'duckventure.gfx', 'duckventure.auto.v1',      // graphics: 'auto' or '0' '1' '2'; what Auto learnt on this device (JSON)
  'duckventure.softOk', 'duckventure.igpu',      // notices told once ('1')
  'duckventure.share',                           // anonymous play data: 'on' or 'off'
  INV_KEY, INTRO_KEY,
  ...LAB,                                        // the Lab's switches: '1' or '0'
]);
const B = /^[01]$/;
export const CARRY = Object.freeze({
  'duckventure.music': B, 'duckventure.bed': B, 'duckventure.gfx': /^(auto|[012])$/,
  'duckventure.softOk': /^1$/, 'duckventure.igpu': /^1$/, 'duckventure.share': /^(on|off)$/, [INV_KEY]: B, [INTRO_KEY]: B,
  ...Object.fromEntries(LAB.map((k) => [k, B])),
});                                              // (duckventure.auto.v1 stays out: free-form, and learnt per device anyway)
export const SET_MAX = 1024;                     // characters of a #set= value (all the keys set: about 450)
export const SET_FROM = Object.freeze([          // the addresses whose links may hand settings over
  'https://remifabre-microduckventure.static.hf.space',
  'https://remifabre-microduckventure-versions.static.hf.space',
]);
// #set=<value>: base64url (no padding) of the JSON object { key: value } of the settings that are set, e.g. {"duckventure.invY":"1"}
export function setValue(get) {
  const o = {};
  for (const k of Object.keys(CARRY)) { let v = null; try { v = get(k); } catch {} if (typeof v === 'string' && CARRY[k].test(v)) o[k] = v; }
  const s = JSON.stringify(o);
  return s === '{}' ? '' : btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function readSet(v) {
  const out = {};
  if (typeof v !== 'string' || !v || v.length > SET_MAX || !/^[\w-]+$/.test(v)) return out;
  try {
    const o = JSON.parse(atob(v.replace(/-/g, '+').replace(/_/g, '/')));
    if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
    for (const k of Object.keys(CARRY)) if (Object.hasOwn(o, k) && typeof o[k] === 'string' && CARRY[k].test(o[k])) out[k] = o[k];
  } catch {}
  return out;
}

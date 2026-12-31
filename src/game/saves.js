import { sget, sset, hasStorage } from '../core/store.js';

const SAVE = 'duckventure.save.v1', LOOK = 'duckventure.look.v1', PAINT = 'duckventure.paint.v1', LIVE = [SAVE, LOOK, PAINT];
const PIC = 'duckventure.pic.v1';           // the little picture of the game being played (a JPEG data URL); a waiting game has it as `pic`
const GAMES = 'duckventure.games.v1';       // the other games
const META = 'duckventure.game.v1';         // the game being played: { id, made, played }
const NEXT = 'duckventure.nextgame';        // what the next load must do: { kind: 'new', replace } or { kind: 'resume', id }
const KEPT_LOOK = 'duckventure.kept.look.v1', KEPT_PAINT = 'duckventure.kept.paint.v1';   // the room's "My duck" (src/petting/look.js)
// A game without hand paint takes about 6 kB with its picture (tools/saves_test.mjs measures it), so 60 games are about
// 0.4 of the 5 MB a page may use. Hand paint can fill the storage before that: the menu then asks which game to replace.
const MAX = 60, PAINT_MAX = 300000, PIC_MAX = 6000, FRAME_MAX = 1500000;   // (FRAME_MAX: where there is no storage, a window's name holds it all)

const parse = (s) => { try { const o = JSON.parse(s || 'null'); return o && typeof o === 'object' ? o : null; } catch { return null; } };
const read = (k) => sget(k) || '';
const put = (k, v) => { sset(k, v); return read(k) === v; };   // false when the storage is full
const putGames = (l) => { const t = JSON.stringify(l); return (hasStorage || t.length < FRAME_MAX) && put(GAMES, t); };
const isPic = (p) => typeof p === 'string' && p.length <= PIC_MAX && /^data:image\/jpeg;base64,[\w+/=]+$/.test(p);
const now = () => new Date().toISOString();
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const games = () => { const l = parse(sget(GAMES)); return Array.isArray(l) ? l.filter((g) => g && g.id && g.data) : []; };
let current = null;
const hex = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : null);
/** What the menu shows of a game, whether it waits in the list or is being played */
function card(g, saveText, lookText, pic) {
  const s = parse(saveText) || {}, l = parse(lookText) || {}, c = l.coat || {};
  return { id: g.id, made: g.made, played: g.played, got: g.got || {}, rings: g.rings | 0, noPaint: !!g.noPaint, pic: isPic(pic) ? pic : null,
    feathers: (s.trails | 0) + (Array.isArray(s.places) ? s.places.length : 0) + (Array.isArray(s.drove) ? s.drove.length : 0),
    coat: [(c.kind === 'none' ? hex(l.colors && l.colors.shell) || '#ffffff' : hex(c.color)) || '#f2c230', c.pattern && c.pattern !== 'none' ? hex(c.color2) : null] };
}

/** Has anything happened in this game? (The page notes the duck's place even when nobody played: that does not count.) */
function hasProgress(s) {
  if (!s) return false;
  return !!s.kept || Object.keys(s.got || {}).length > 0 || s.rings > 0 || (Array.isArray(s.at) && Math.hypot(s.at[0], s.at[2]) > 5);
}
function swap(next) {
  const before = [...LIVE, PIC, GAMES, META, KEPT_LOOK, KEPT_PAINT].map((k) => [k, read(k)]);
  const live = Object.fromEntries(LIVE.map((k) => [k, read(k)])), s = parse(live[SAVE]) || {}, look = parse(live[LOOK]);
  const target = next.kind === 'resume' ? games().find((g) => g.id === next.id) : null;
  if (next.kind === 'resume' && !target) return { reason: 'gone' };
  const list = games().filter((g) => g !== target && g.id !== (target ? target.id : next.replace));
  let cur = null;
  if (hasProgress(s) || (look && look.mine)) {
    if (list.length >= MAX) return { reason: 'full' };
    cur = { id: current.id, made: current.made, played: current.played || now(), got: { ...s.got }, rings: s.rings | 0, data: { ...live } };
    if (isPic(read(PIC))) cur.pic = read(PIC);
    list.push(cur);
  }
  const nextGame = target ? { id: target.id, made: target.made, played: target.played } : { id: newId(), made: now(), played: null };
  // too much paint for the list: the game stays without it, and a duck of the player's own waits, paint included, behind "My duck" in the room
  const dropPaint = () => {
    cur.data[PAINT] = ''; cur.noPaint = 1;
    if (look && look.mine && live[PAINT].length < 1500000 && put(KEPT_LOOK, live[LOOK]) && !put(KEPT_PAINT, live[PAINT])) put(KEPT_PAINT, '');
  };
  const writeAll = () => {
    if (!put(PAINT, '') || !put(PIC, '')) return false;     // makes room first: they are in `live` and `cur`
    if (cur && cur.data[PAINT].length > PAINT_MAX) dropPaint();
    // no room: the player chooses which other game goes (the menu asks); with no other game, this one is kept without its paint
    if (!putGames(list) && cur) delete cur.pic;             // (the picture goes first: another is taken when the game is played)
    if (!putGames(list)) { if (!cur || !cur.data[PAINT] || list.length > 1) return false; dropPaint(); if (!putGames(list)) return false; }
    if (!put(PIC, target && isPic(target.pic) ? target.pic : '')) return false;
    const s2 = target ? parse(target.data[SAVE]) || {} : {}; delete s2.invY; if (s.invY) s2.invY = 1;   // a setting of the player, not of the game
    // a new game: the last coat stays until main.js draws the random duck, so that the draw avoids its colour
    const l2 = target ? target.data[LOOK] || '' : look ? JSON.stringify({ ...look, mine: false }) : '';
    return put(SAVE, JSON.stringify(s2)) && put(LOOK, l2) && put(PAINT, target ? target.data[PAINT] || '' : '') && put(META, JSON.stringify(nextGame));
  };
  if (!writeAll()) { for (const [k] of before) sset(k, ''); for (const [k, v] of before) sset(k, v); return { reason: 'room' }; }
  current = nextGame;
  return { ok: true };
}

export const saves = {
  MAX, hasStorage, hasProgress,
  /** Once per load, before the live keys are read. Null, or { kind, ok, reason: 'full' | 'gone' | 'room' } after a request. */
  begin() {
    current = parse(sget(META)); if (!current || !current.id) current = { id: newId(), made: now(), played: null };
    const next = parse(sget(NEXT)); let res = null;
    if (next) { sset(NEXT, ''); res = { kind: next.kind, ...swap(next) }; }
    sset(META, JSON.stringify(current));
    return res;
  },
  /** Asks for a new game ({ replace: id } when the list is full) or for a saved one. Reload the page right after; false: the storage is full. */
  requestNew(replace = null) {
    const ask = () => put(NEXT, JSON.stringify({ kind: 'new', replace }));
    return ask() || (!!replace && saves.remove(replace) && ask());   // not a byte left: the game to replace goes first, which makes the room
  },
  requestResume(id) { return put(NEXT, JSON.stringify({ kind: 'resume', id })); },
  /** The other games, last played first: { id, made, played, got, rings, feathers, coat: [colour, second colour or null], pic (data URL or null), noPaint } */
  list() { return games().map((g) => card(g, g.data[SAVE], g.data[LOOK], g.pic)).sort((a, b) => (a.played < b.played ? 1 : -1)); },
  /** The game in the live keys, in the same form; null when nothing has happened in it yet (unless `any`). */
  current(any = false) {
    const s = parse(read(SAVE)), look = parse(read(LOOK)), m = parse(sget(META)) || current; if (!m || !(any || hasProgress(s) || (look && look.mine))) return null;
    return card({ id: m.id, made: m.made, played: m.played, got: s && s.got, rings: s && s.rings }, read(SAVE), read(LOOK), read(PIC));
  },
  /** Keeps the little picture of the game in play. False: not kept (too big, storage full, another tab's game). */
  setPic(url) { if (!isPic(url) || !saves.mine()) return false; if (put(PIC, url)) return true; put(PIC, ''); return false; },
  hasPic() { return isPic(read(PIC)); },
  remove(id) { return put(GAMES, JSON.stringify(games().filter((g) => g.id !== id))); },
  /** True when a new game needs a slot that is not there: the list is full and the game in play has to be kept too. */
  needsSlot() { return saves.isFull() && !!saves.current(); },
  isFull() { return games().length >= MAX; },
  /** When the game in play was last played, as this page found it (ISO, or null: never). Read it before touch(). */
  lastPlayed() { return (current && current.played) || null; },
  /** The game in play has just been played (for "last played"). */
  touch() { if (saves.mine()) { current.played = now(); sset(META, JSON.stringify(current)); } },
  /** False when another tab has changed game since this page loaded: this page must then not write over it. */
  mine() { const m = parse(sget(META)); return !m || !current || m.id === current.id; },
  when(iso, ref = new Date()) {
    const d = new Date(iso); if (isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0'), day = (x) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / 864e5, ago = day(ref) - day(d);
    const date = `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}${d.getFullYear() === ref.getFullYear() ? '' : ' ' + d.getFullYear()}`;
    return `${ago === 0 ? 'today' : ago === 1 ? 'yesterday' : date} ${p(d.getHours())}:${p(d.getMinutes())}`;
  },
};

// ============================================================================
// The journal: one place for everything found in a game. Five tabs: the postcards taken, the creatures seen, the
// places found, the gems, the tricks; each says how far the game is ("14 of 18"). What has not been found yet is
// not named: a creature not seen is a dark shape with a question mark, a place not found a dark disc.
// It only reads the game (the save, the lists of tricks.js, creatures.js, gems.js, the places of space); the one
// thing it keeps itself is the postcards, per game, in the browser's database (the save has no room for pictures).
//
//   const journal = createJournal({ root, save, tricks, creatures, gems: GEMS, places: () => space.places,
//                                   gameId: () => saves.current().id, onOpen() {}, onClose() {} });
//   journal.open('creatures') | close() | toggle() | isOpen() | refresh()
//   journal.keep(cardCanvas, { place, lines })      a postcard was taken: kept for this game
//   journal.counts(saveObject)                      { tricks: [n, of], creatures, places, gems } for any save (the menu's list of games)
// Keys while it is open: Escape or J closes, the arrows change tab; no key reaches the game.
// ============================================================================

const CSS = `
.jr{position:fixed;inset:0;z-index:60;display:none;flex-direction:column;align-items:center;font:500 14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;background:rgba(8,16,24,.78);-webkit-backdrop-filter:blur(12px) saturate(1.2);backdrop-filter:blur(12px) saturate(1.2);-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;touch-action:pan-y}
.jr.on{display:flex}
.jr *{box-sizing:border-box}
.jr button{font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;touch-action:manipulation;text-transform:none;letter-spacing:normal}
.jr svg{fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.jr .glass{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16)}
.jr .head{width:min(880px,100%);display:flex;align-items:center;gap:10px;padding:max(12px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) 8px max(14px,env(safe-area-inset-left))}
.jr .head h2{flex:1;margin:0;font:800 22px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;align-items:center;gap:9px;color:#fff}
.jr .head h2 svg{width:24px;height:24px;color:#ffd86b}
.jr .x{width:44px;height:44px;border-radius:50%;display:grid;place-items:center}
.jr .x svg{width:20px;height:20px}
.jr .tabs{width:min(880px,calc(100% - 20px));display:flex;gap:4px;padding:5px;border-radius:26px}
.jr .tab{flex:1 1 0;min-width:0;height:54px;border-radius:21px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;opacity:.78;transition:background .18s,opacity .18s}
.jr .tab svg{width:21px;height:21px}
.jr .tab .t{display:flex;gap:4px;align-items:baseline;font-size:11px;font-weight:700;white-space:nowrap}
.jr .tab small{font-size:inherit}
.jr .tab b{font-weight:800}
.jr .tab.on{background:rgba(255,255,255,.93);color:#16202b;opacity:1}
.jr .body{flex:1;min-height:0;width:min(880px,100%);overflow-y:auto;overscroll-behavior:contain;padding:14px max(14px,env(safe-area-inset-right)) max(22px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));scrollbar-width:thin}
.jr .sum{margin:2px 0 12px;font-size:15px;font-weight:700}
.jr .sum b{font-size:19px;color:#ffd86b}
.jr .sum span{display:block;margin-top:3px;font-size:13px;font-weight:500;opacity:.78}
.jr .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:10px}
.jr .cell{position:relative;border-radius:18px;padding:8px 6px 9px;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;min-height:132px}
.jr .cell .pic{position:relative;width:100%;aspect-ratio:1;border-radius:13px;display:grid;place-items:center;background:rgba(255,255,255,.1) center/cover no-repeat;overflow:hidden}
.jr .cell .pic svg{width:58%;height:58%}
.jr .cell strong{font-size:13px;font-weight:700;line-height:1.15}
.jr .cell em{font:800 10px/1 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;font-style:normal;color:#b9cfd6}
.jr .cell em.uncommon{color:#9ff6ff}
.jr .cell em.rare{color:#ffb06b}
.jr .cell.gold .pic{box-shadow:inset 0 0 0 2.5px #ffd27a}
.jr .cell.no{background:rgba(0,0,0,.2);border-color:rgba(255,255,255,.07)}
.jr .cell.no .pic{background-color:rgba(255,255,255,.05)}
.jr .cell.no .pic svg{fill:#04090e;stroke:#04090e;stroke-width:2.8;opacity:.92}
.jr .cell.no .q{position:absolute;inset:0;display:grid;place-items:center;font:900 38px/1 system-ui,sans-serif;color:rgba(255,255,255,.82);text-shadow:0 2px 10px rgba(0,0,0,.6)}
.jr .cell.no strong{opacity:.55}
.jr .cell.sel{outline:2px solid rgba(255,255,255,.85)}
.jr .disc{width:62%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 34% 30%,#9fe8ff,#2b6cff 62%,#132a6b)}
.jr .disc.moon{background:radial-gradient(circle at 34% 30%,#fff6cf,#d8b45a 62%,#6b531a)}
.jr .disc.hole{background:radial-gradient(circle,#000 38%,#ff9d3c 46%,#ffd86b 54%,rgba(255,216,107,0) 70%)}
.jr .disc.home{background:radial-gradient(circle at 34% 30%,#b8ffd8,#2fbf6b 60%,#0d4a2a)}
.jr .cell.no .disc{background:#04090e}
.jr .cell .pic svg.wd{width:84%;height:84%;stroke:none;fill:none;overflow:visible}
.jr .gem{width:54%;aspect-ratio:1;transform:rotate(45deg);border-radius:16%;background:linear-gradient(135deg,rgba(255,255,255,.95),var(--c) 45%,var(--c));box-shadow:0 0 18px var(--c)}
.jr .cell.no .gem{background:linear-gradient(135deg,#5b6672,#27313b);box-shadow:none}
.jr .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.jr .card{border-radius:14px;overflow:hidden;display:flex;flex-direction:column;text-align:left}
.jr .card img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:#0b2430}
.jr .card span{padding:7px 9px 8px;font-size:12px;font-weight:700;line-height:1.25}
.jr .card small{display:block;font-weight:500;opacity:.7}
.jr .rows{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:8px}
.jr .row{display:flex;align-items:center;gap:11px;padding:9px 11px;border-radius:16px;text-align:left}
.jr .row i{position:relative;flex:0 0 42px;height:42px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.1)}
.jr .row i svg{width:24px;height:24px}
.jr .row.on i{background:#ffd86b;color:#16202b}
.jr .row strong{display:block;font-size:14px;font-weight:700}
.jr .row small{display:block;margin-top:2px;font-size:12px;opacity:.78;line-height:1.3}
.jr .row:not(.on){opacity:.72}
.jr .note{position:sticky;bottom:0;margin-top:14px;padding:11px 14px;border-radius:16px;font-size:13.5px;font-weight:600;line-height:1.35;text-align:center;background:rgba(22,34,46,.96);border:1px solid rgba(255,255,255,.2);display:none}
.jr .note.on{display:block}
.jr .note small{display:block;margin-top:3px;font-weight:500;opacity:.8}
.jr .empty{margin:34px auto;max-width:300px;text-align:center;font-size:15px;font-weight:600;opacity:.85}
.jr .view{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;background:rgba(6,12,18,.9)}
.jr .view.on{display:flex}
.jr .view img{max-width:min(94%,760px);max-height:72%;border-radius:14px;box-shadow:0 18px 60px rgba(0,0,0,.5);-webkit-touch-callout:default}
.jr .view p{margin:0;font-size:14px;font-weight:600;text-align:center}
.jr .acts{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.jr .btn{height:44px;padding:0 20px;border-radius:22px;background:rgba(255,255,255,.94);color:#16202b;font-weight:700;display:grid;place-items:center;text-decoration:none}
.jr .btn.ghost{background:rgba(255,255,255,.14);color:#fff}
@media (max-width:520px){.jr .tab{height:62px;gap:1px}.jr .tab .t{flex-direction:column;align-items:center;gap:0;font-size:10px;line-height:1.25}.jr .tab b{font-size:11.5px}}
@media (max-width:430px){.jr .grid{grid-template-columns:repeat(3,1fr);gap:8px}.jr .cards{grid-template-columns:repeat(2,1fr)}}
`;
const I = {
  book: 'M8 3.5h9a1.5 1.5 0 011.5 1.5v15.5H8a2 2 0 01-2-2v-13a2 2 0 012-2zM6 18.5a2 2 0 012-2h10.5M11.5 3.5v7l2.25-1.7L16 10.5v-7',      // a small book with a ribbon bookmark (the top bar's button draws the same)
  x: 'M6 6l12 12M18 6L6 18',
  cards: 'M4 8h3.2l1.4-2h6.8l1.4 2H20v11H4zM12 16.8a3.4 3.4 0 100-6.8 3.4 3.4 0 000 6.8z',
  creatures: 'M12 20c-3.2 0-5.4-1.6-5.4-3.9 0-2.6 2.7-5.3 5.4-5.3s5.4 2.7 5.4 5.3c0 2.3-2.2 3.900-5.4 3.900zM5.200 11.600a1.700 2.200 0 100-.01M9.300 7.200a1.700 2.200 0 100-.01M14.700 7.200a1.700 2.200 0 100-.01M18.800 11.600a1.700 2.200 0 100-.01',
  places: 'M12 12m-6 0a6 6 0 1012 0 6 6 0 10-12 0M3.500 15.500C1.500 13 6 8.500 11.500 6S21.500 4.500 20.500 8',
  gems: 'M12 3.500l7 6.500-7 10.500L5 10zM5 10h14M9.500 10L12 3.500 14.500 10 12 20.500z',
  tricks: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7l5.6-.7z',
  paw: 'M12 20c-3.2 0-5.4-1.6-5.4-3.9 0-2.6 2.7-5.3 5.4-5.3s5.4 2.7 5.4 5.3c0 2.3-2.2 3.900-5.4 3.900z',
  tick: 'M5.5 12.5l4.5 4.5 8.5-10',
};
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TABS = [['cards', 'Postcards'], ['creatures', 'Creatures'], ['places', 'Places'], ['gems', 'Gems'], ['tricks', 'Tricks']];
const KIND = { planet: 'a planet', moon: 'a moon', hole: 'a black hole', home: 'where you started', nest: 'a nest among the stars', giant: 'a giant with rings' };

// ---- the places: each world drawn as itself (its colour and what one remembers of it). A place not found is never drawn.
const ball = (id, r, c, inner = '', back = '', front = '') => `<svg class="wd" viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="jg-${id}" cx="36%" cy="30%" r="78%"><stop offset="0" stop-color="${c[0]}"/><stop offset=".58" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></radialGradient><clipPath id="jc-${id}"><circle cx="32" cy="32" r="${r}"/></clipPath></defs>${back}<circle cx="32" cy="32" r="${r}" fill="url(#jg-${id})"/><g clip-path="url(#jc-${id})">${inner}</g>${front}</svg>`;
const ring = (col, w, rx, ry, turn, front) => (front ? `<path d="M${32 - rx} 34a${rx} ${ry} 0 0 0 ${2 * rx} 0" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" transform="rotate(${turn} 32 34)"/>` : `<ellipse cx="32" cy="34" rx="${rx}" ry="${ry}" fill="none" stroke="${col}" stroke-width="${w}" opacity=".5" transform="rotate(${turn} 32 34)"/>`);
const dots = (list, fill, o = 0.75) => list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${o}"/>`).join('');
const WORLD = {
  home: () => ball('home', 24, ['#c9f3ff', '#2f8fe8', '#123a8f'], '<path d="M12 27c5-7 13-6 16-1s-2 9-8 9-10-3-8-8zM37 36c4-3 10-2 12 2s-3 9-8 8-7-6-4-10zM29 11c4-2 10 0 10 3s-5 4-8 3-4-4-2-6z" fill="#3fbf6b"/><path d="M9 42c8-4 18-3 25 1M34 20c6-3 13-2 18 1" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".75" fill="none"/>'),
  moon: () => ball('moon', 18, ['#f4f4f7', '#a9a8ae', '#55545c'], dots([[25, 27, 4], [38, 36, 5], [30, 42, 2.5], [40, 24, 2]], '#77767e'), ring('#cfd6e6', 3, 29, 8, -18, false), ring('#e9eef8', 3, 29, 8, -18, true)),
  moon2: () => ball('moon2', 22, ['#ffb694', '#b8492b', '#5a1c10'], dots([[24, 30, 5], [40, 38, 4], [33, 46, 3], [42, 26, 2.5]], '#8a3019') + '<ellipse cx="32" cy="10" rx="15" ry="6.5" fill="#edf2fa" opacity=".92"/>'),
  pebble: () => ball('pebble', 10, ['#f0dfc2', '#a58a64', '#57452f'], dots([[29, 30, 2], [35, 35, 2.5]], '#6b5638'), '<circle cx="32" cy="32" r="23" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.3" stroke-dasharray="1.5 6" stroke-linecap="round"/>'),
  cheese: () => ball('cheese', 22, ['#fff6bd', '#f0b92e', '#a8690f'], dots([[24, 26, 5], [39, 30, 4], [30, 41, 6], [43, 43, 3], [34, 17, 2.5], [17, 38, 2.5]], '#a86c10', 0.85)),
  snow: () => ball('snow', 21, ['#ffffff', '#d3e9ff', '#6f9fd8'], '<path d="M8 40c10-5 30-5 48 2M10 24c9-3 20-3 30 0" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8" fill="none"/>', '', '<path d="M53 12v8M49 16h8M9 47v6M6 50h6" stroke="#eaf6ff" stroke-width="1.8" stroke-linecap="round"/>'),
  ember: () => ball('ember', 21, ['#4d3b36', '#231a18', '#0b0706'], '<path d="M12 30l9 4 5-8 8 7 6-10 11 6M18 45l8-6 7 7 10-5M22 15l7 7 9-4" stroke="#ff6a1f" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 30l9 4 5-8 8 7 6-10 11 6M18 45l8-6 7 7 10-5M22 15l7 7 9-4" stroke="#ffd98a" stroke-width=".9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>', '<circle cx="32" cy="32" r="27" fill="#ff5a14" opacity=".3"/>'),
  bonbon: () => ball('bonbon', 22, ['#ffd9e6', '#e8578d', '#8f1f4a'], '<g transform="rotate(-24 32 32)" fill="#fff3e2" opacity=".88"><rect x="0" y="15" width="64" height="5"/><rect x="0" y="27" width="64" height="5"/><rect x="0" y="39" width="64" height="5"/></g><ellipse cx="32" cy="10" rx="13" ry="5.5" fill="#7fdcb8"/><ellipse cx="32" cy="54" rx="13" ry="5.5" fill="#7fdcb8"/>'),
  nest: () => `<svg class="wd" viewBox="0 0 64 64" aria-hidden="true">${dots([[12, 12, 1.4], [50, 9, 1.8], [56, 24, 1.2], [8, 26, 1.1]], '#ffe9a8', 0.9)}<path d="M9 35c0 12 10 18 23 18s23-6 23-18z" fill="#b07a3a"/><ellipse cx="32" cy="35" rx="23" ry="6.5" fill="#7a4f1f"/>${dots([[24, 32, 5.5], [33, 30.5, 6], [41, 32.5, 5]], '#fff6e0', 1)}<path d="M11 40c9 4 32 4 42 0M14 46c8 4 28 4 36 0" stroke="#7a4f1f" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M8 36l-3-4M56 36l4-3M20 52l-2 4M45 52l3 3" stroke="#b07a3a" stroke-width="2" stroke-linecap="round"/></svg>`,
  giant: () => ball('giant', 17, ['#fff0cf', '#d99a4e', '#7a4a1c'], '<rect x="0" y="23" width="64" height="4" fill="#b8742f" opacity=".65"/><rect x="0" y="31" width="64" height="3" fill="#f6dcae" opacity=".8"/><rect x="0" y="37" width="64" height="5" fill="#a8622a" opacity=".6"/>', ring('#e8c98f', 5, 30, 9, -14, false), ring('#f6e2b8', 5, 30, 9, -14, true)),
  hole: () => `<svg class="wd" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="#ff9d3c" opacity=".16"/>${ring('#ff9d3c', 6, 28, 9, -12, false)}<circle cx="32" cy="32" r="14" fill="#000" stroke="#ffd86b" stroke-width="1.6"/>${ring('#ffd86b', 4, 28, 9, -12, true)}</svg>`,
};

// ---- the postcards, kept per game in the browser's database (in memory where there is none: gone at the next load)
const DB = 'duckventure-journal', STORE = 'cards', KEEP = 36;
function cardStore() {
  let db = null, mem = [], tried = false;
  const open = () => new Promise((done) => {
    if (db || tried) return done(db); tried = true;
    try {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => { const s = rq.result.createObjectStore(STORE, { keyPath: 'k', autoIncrement: true }); s.createIndex('game', 'game'); };
      rq.onsuccess = () => { db = rq.result; done(db); }; rq.onerror = () => done(null); rq.onblocked = () => done(null);
    } catch { done(null); }
  });
  const run = (mode, fn) => open().then((d) => (d ? new Promise((done) => { try { const tx = d.transaction(STORE, mode), out = fn(tx.objectStore(STORE)); tx.oncomplete = () => done(out && out.result !== undefined ? out.result : out); tx.onerror = tx.onabort = () => done(null); } catch { done(null); } }) : null));
  return {
    /** The cards of a game, the newest first. */
    async list(game) { const l = (await run('readonly', (s) => s.index('game').getAll(game))) || mem.filter((c) => c.game === game); return l.slice().sort((a, b) => b.t - a.t); },
    /** Adds a card; the oldest of that game go once there are more than KEEP. */
    async add(card) {
      if (!(await open())) { card.k = Date.now() + Math.random(); mem.push(card); mem = mem.filter((c) => c.game !== card.game).concat(mem.filter((c) => c.game === card.game).slice(-KEEP)); return true; }
      await run('readwrite', (s) => s.add(card));
      const all = await this.list(card.game); if (all.length > KEEP) await run('readwrite', (s) => { for (const c of all.slice(KEEP)) s.delete(c.k); });
      return true;
    },
    async count(game) { const n = await run('readonly', (s) => s.index('game').count(game)); return n == null ? mem.filter((c) => c.game === game).length : n; },
  };
}

export function createJournal({ root = document.body, save, tricks, creatures, gems = [], places = () => [], gameId = () => 'game', onOpen, onClose } = {}) {
  const el = document.createElement('div'); el.className = 'jr'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Journal');
  el.innerHTML = `<style>${CSS}</style><div class="head"><h2>${svg(I.book)}Journal</h2><button class="x glass" aria-label="Close the journal">${svg(I.x)}</button></div>
<div class="tabs glass" role="tablist">${TABS.map(([id, label]) => `<button class="tab" role="tab" data-tab="${id}" aria-label="${label}">${svg(I[id])}<span class="t"><small>${label}</small> <b></b></span></button>`).join('')}</div>
<div class="body"></div><div class="view"><img alt=""><p></p><div class="acts"><a class="btn" download="microduckventure-postcard.jpg">Save picture</a><button class="btn ghost">Close</button></div></div>`;
  root.appendChild(el);
  const body = el.querySelector('.body'), view = el.querySelector('.view'), tabEls = [...el.querySelectorAll('.tab')];
  const store = cardStore(); let tab = 'creatures', open = false, cardN = 0, cardList = [], shown = 0;
  const game = () => { try { return String(gameId() || 'game'); } catch { return 'game'; } };

  const beasts = () => (creatures ? creatures.list.concat(creatures.extra || []) : []);
  const spots = () => { try { return (places() || []).filter((p) => p && p.id); } catch { return []; } };
  const trickList = () => (tricks ? tricks.list : []);
  /** How far a save is: { tricks: [done, of], creatures, places, gems }. No argument: the game being played. */
  function counts(s = save) {
    s = s || {}; const c = s.creatures || {}, g = s.gems || {}, t = { ...(s.tricks2 || {}) }, found = Array.isArray(s.places) ? s.places : [];
    if (s.tricks > 0) t.spin360 = 1; if (s.trails > 0) t.trail = 1;                  // (what a game from before the badges proves, as tricks.js reads it)
    const live = s === save, P = spots();
    return { tricks: [trickList().filter((q) => t[q.id]).length, trickList().length], creatures: [beasts().filter((b) => c[b.id]).length, beasts().length],
      places: [P.filter((p) => (live && p.found) || found.includes(p.id)).length, P.length], gems: [gems.filter((d) => g[d.id]).length, gems.length] };
  }
  const of = ([n, t]) => `${n} of ${t}`;

  // ---- the tabs
  const note = (html) => { const n = body.querySelector('.note'); if (!n) return; n.innerHTML = html; n.classList.toggle('on', !!html); };
  const head = (pair, what, more) => `<p class="sum"><b>${pair ? of(pair) : what}</b>${pair ? ' ' + what : ''}<span>${more}</span></p>`;
  const pick = (grid, fn) => grid.addEventListener('click', (e) => { const c = e.target.closest('[data-i]'); if (!c) return; for (const o of grid.querySelectorAll('.sel')) o.classList.remove('sel'); c.classList.add('sel'); fn(+c.dataset.i); });
  const draw = {
    creatures() {
      const list = beasts(), seen = (b) => !!(save.creatures && save.creatures[b.id]), pic = (b) => (creatures.pic ? creatures.pic(b.id) : '');
      body.innerHTML = head(counts().creatures, 'creatures seen', 'Come close to one to add it. The camera button puts its photo here.') + `<div class="grid">${list.map((b, i) => {
        if (!seen(b)) return `<button class="cell glass no" data-i="${i}" aria-label="A creature not seen yet"><span class="pic">${svg(b.icon || I.paw)}<span class="q">?</span></span><strong>?</strong></button>`;
        const p = pic(b);
        return `<button class="cell glass${b.rarity === 'rare' ? ' gold' : ''}" data-i="${i}" aria-label="${esc(b.name)}"><span class="pic"${p ? ` style="background-image:url(${esc(p)})"` : ''}>${p ? '' : svg(b.icon || I.paw)}</span><strong>${esc(b.name)}</strong>${b.rarity ? `<em class="${esc(b.rarity)}">${esc(b.rarity)}</em>` : ''}</button>`;
      }).join('')}</div><p class="note"></p>`;
      pick(body.querySelector('.grid'), (i) => { const b = list[i]; note(seen(b) ? `${esc(b.name)}<small>${esc(b.how || '')}${pic(b) ? '' : ' · Its photo: the camera button while it is in sight'}</small>` : `Not seen yet<small>${esc(b.hint || 'Its name shows once you have come close to it')}.</small>`); });
    },
    places() {
      const list = spots(), got = (p) => !!p.found || (Array.isArray(save.places) && save.places.includes(p.id));
      body.innerHTML = head(counts().places, 'places found', 'Fly close to a world to find it.') + `<div class="grid">${list.map((p, i) => (got(p)
        ? `<button class="cell glass" data-i="${i}" aria-label="${esc(p.name)}"><span class="pic">${WORLD[p.id] ? WORLD[p.id]() : `<span class="disc ${esc(p.kind || '')}"></span>`}</span><strong>${esc(p.name)}</strong></button>`
        : `<button class="cell glass no" data-i="${i}" aria-label="A place not found yet"><span class="pic"><span class="disc"></span><span class="q">?</span></span><strong>?</strong></button>`)).join('')}</div><p class="note"></p>`;
      pick(body.querySelector('.grid'), (i) => { const p = list[i]; note(got(p) ? `${esc(p.name)}<small>${esc(KIND[p.kind] || p.kind || '')}</small>` : 'Not found yet<small>Its name shows once you have been there.</small>'); });
    },
    gems() {
      const got = (d) => !!(save.gems && save.gems[d.id]);
      body.innerHTML = head(counts().gems, 'gems', 'Tap a gem: what it gives, or where it waits.') + `<div class="grid">${gems.map((d, i) => `<button class="cell glass${got(d) ? '' : ' no'}" data-i="${i}" aria-label="${esc(d.name)}" style="--c:${esc(d.css)}"><span class="pic"><span class="gem"></span></span><strong>${esc(d.name)}</strong>${d.unit ? `<em>${esc(d.unit)}</em>` : ''}</button>`).join('')}</div><p class="note"></p>`;
      pick(body.querySelector('.grid'), (i) => { const d = gems[i]; note(got(d) ? `${esc(d.name)}${d.unit ? ', the gem of the ' + esc(d.unit) : ''}<small>${esc(d.power)}</small>` : `${esc(d.name)}: not found yet<small>${esc(d.where)}</small>`); });
    },
    tricks() {
      const done = (t) => !!(tricks && tricks.done(t.id));
      body.innerHTML = head(counts().tricks, 'tricks done', 'Each one says how it is done.') + `<div class="rows">${trickList().map((t) => `<div class="row glass${done(t) ? ' on' : ''}"><i>${svg(t.icon || I.tricks)}</i><span><strong>${esc(t.name)}</strong><small>${esc(t.how)}</small></span></div>`).join('')}</div>`;
    },
    cards() {
      const mine = ++shown;
      body.innerHTML = head(null, cardN === 1 ? '1 postcard' : cardN + ' postcards', 'The camera button takes one; the newest is first.') + '<div class="cards"></div>';
      store.list(game()).then((list) => {
        if (mine !== shown || tab !== 'cards') return; cardList = list; cardN = list.length; counted();
        const box = body.querySelector('.cards'); if (!box) return;
        body.querySelector('.sum b').textContent = list.length === 1 ? '1 postcard' : list.length + ' postcards';
        if (!list.length) { box.outerHTML = '<p class="empty">No postcard yet. Take one with the camera button, anywhere in the adventure.</p>'; return; }
        box.innerHTML = list.map((c, i) => `<button class="card glass" data-i="${i}" aria-label="Postcard from ${esc(c.place)}"><img src="${esc(c.url)}" alt="" loading="lazy"><span>${esc(c.place)}<small>${esc(when(c.t))}</small></span></button>`).join('');
        box.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) showCard(list[+b.dataset.i]); });
      });
    },
  };
  const when = (t) => { try { return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  function showCard(c) { view.querySelector('img').src = c.url; view.querySelector('img').alt = `Postcard from ${c.place}`; view.querySelector('p').textContent = [c.place, ...(c.lines || [])].filter(Boolean).join(' · '); view.querySelector('a').href = c.url; view.classList.add('on'); }
  const hideCard = () => { view.classList.remove('on'); view.querySelector('img').removeAttribute('src'); };
  view.querySelector('button').onclick = hideCard; view.addEventListener('click', (e) => { if (e.target === view) hideCard(); });

  function counted() {
    const c = counts(), text = { cards: String(cardN), creatures: `${c.creatures[0]}/${c.creatures[1]}`, places: `${c.places[0]}/${c.places[1]}`, gems: `${c.gems[0]}/${c.gems[1]}`, tricks: `${c.tricks[0]}/${c.tricks[1]}` };
    for (const t of tabEls) { const id = t.dataset.tab; t.classList.toggle('on', id === tab); t.setAttribute('aria-selected', String(id === tab)); t.querySelector('b').textContent = text[id]; }
  }
  function show(id) { if (draw[id]) tab = id; counted(); draw[tab](); body.scrollTop = 0; }
  for (const t of tabEls) t.onclick = () => show(t.dataset.tab);
  el.querySelector('.x').onclick = () => api.close();
  // its own keys, and none for the game while it is open
  const onKey = (e) => {
    if (!open) return;
    e.stopImmediatePropagation(); if (e.type !== 'keydown' || e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyJ') { e.preventDefault(); if (view.classList.contains('on')) hideCard(); else api.close(); }
    else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') { const i = TABS.findIndex((x) => x[0] === tab); show(TABS[(i + (e.code === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0]); }
  };
  addEventListener('keydown', onKey, true); addEventListener('keyup', onKey, true);
  for (const type of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'wheel', 'click']) el.addEventListener(type, (e) => e.stopPropagation());

  const api = {
    el, counts,
    isOpen: () => open,
    /** Opens on a tab ('cards' | 'creatures' | 'places' | 'gems' | 'tricks'); without one, on the tab last looked at. */
    open(id) { if (!open) { open = true; el.classList.add('on'); if (onOpen) onOpen(); } hideCard(); show(draw[id] ? id : tab); store.count(game()).then((n) => { cardN = n; counted(); if (tab === 'cards' && body.querySelector('.sum b') && !cardList.length) body.querySelector('.sum b').textContent = n === 1 ? '1 postcard' : n + ' postcards'; }); },
    close() { if (!open) return; open = false; el.classList.remove('on'); hideCard(); if (onClose) onClose(); },
    toggle(id) { if (open) api.close(); else api.open(id); },
    /** The game changed something while the journal shows (a creature seen behind it): draw the tab again. */
    refresh() { if (open) show(tab); },
    /**
     * A postcard was taken: kept for this game, 960 pixels wide at most. canvas: the finished card; facts: { place, lines }.
     * Encoded by the browser away from the frame that calls it. Resolves to true once it is kept.
     */
    keep(canvas, facts = {}) {
      return new Promise((done) => {
        try {
          const k = Math.min(1, 960 / Math.max(canvas.width, canvas.height)), c = document.createElement('canvas'); c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
          c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
          c.toBlob((b) => { if (!b) return done(false); const r = new FileReader(); r.onerror = () => done(false);
            r.onload = () => store.add({ game: game(), t: Date.now(), place: String(facts.place || ''), lines: (facts.lines || []).map(String), url: r.result }).then(() => { cardN++; if (open) { counted(); if (tab === 'cards') draw.cards(); } done(true); }, () => done(false));
            r.readAsDataURL(b); }, 'image/jpeg', 0.8);
        } catch { done(false); }
      });
    },
    dispose() { removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKey, true); el.remove(); },
  };
  return api;
}

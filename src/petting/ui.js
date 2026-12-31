// The room's controls. As bare as the cat's page: three round tabs (pet, paint, dress), one row of things for
// the tab you are in, a way back. Thumb-sized, bottom of the screen, nothing to read before you can play.
import { ACCESSORIES, SLOTS } from './accessories.js';
import { PALETTE, UNLOCKS } from './look.js';

const CSS = `
.pr{position:absolute;inset:0;pointer-events:none;font:500 13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
.pr *{box-sizing:border-box}
.pr button{font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;touch-action:manipulation;text-transform:none;letter-spacing:normal;line-height:1.2}
.pr .glass{background:rgba(18,28,40,.42);-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3);border:1px solid rgba(255,255,255,.16);box-shadow:0 6px 24px rgba(0,0,0,.22)}
.pr .rb{pointer-events:auto;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;transition:transform .12s,background .15s}
.pr .rb:active{transform:scale(.92)}
.pr .rb svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.pr .kept{position:absolute;top:calc(max(10px,env(safe-area-inset-top)) + 54px);right:max(10px,env(safe-area-inset-right));pointer-events:auto;height:34px;padding:0 13px 0 10px;border-radius:17px;font-size:13px;font-weight:600;display:none;align-items:center;gap:6px}
.pr .kept.on{display:flex}
.pr .kept svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.pr .top{position:absolute;top:max(10px,env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left));right:max(10px,env(safe-area-inset-right));display:flex;justify-content:space-between}
.pr .top>div{display:flex;gap:8px}
.pr .dock{position:absolute;left:50%;transform:translateX(-50%);bottom:max(10px,env(safe-area-inset-bottom));width:min(560px,calc(100% - 20px));display:flex;flex-direction:column;gap:8px;align-items:center}
.pr .row{pointer-events:auto;width:100%;border-radius:22px;padding:8px 10px;display:none;flex-direction:column;gap:6px}
.pr .row.on{display:flex}
.pr .line{display:flex;align-items:center;gap:8px;min-height:44px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;overscroll-behavior:contain}
.pr .line::-webkit-scrollbar{display:none}
.pr .line.c>:first-child{margin-left:auto}
.pr .line.c>:last-child{margin-right:auto}
.pr .chip.sm{height:32px;padding:0 11px;font-size:13px}
.pr .sw.sm{width:28px;height:28px;margin-left:4px}
.pr .line.tl{gap:4px;justify-content:space-between;overflow:visible}
.pr .line.tl .tool{width:34px}
.pr .line.tl .sep{margin:6px 1px}
.pr .tool.st svg{fill:currentColor;stroke:none;fill-rule:evenodd}
.pr .line.wrap{flex-wrap:wrap;overflow:visible;justify-content:center;gap:6px 9px;padding:2px 0}
.pr .tabs{pointer-events:auto;border-radius:28px;padding:5px;display:flex;gap:4px}
.pr .tab{width:58px;height:44px;border-radius:22px;display:grid;place-items:center;opacity:.72;transition:background .18s,opacity .18s}
.pr .tab svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.pr .tab.on{background:rgba(255,255,255,.92);color:#16202b;opacity:1}
.pr .sw{flex:0 0 auto;width:34px;height:34px;margin:3px 0;border-radius:50%;border:2px solid rgba(255,255,255,.55);box-shadow:inset 0 0 0 1px rgba(0,0,0,.12);transition:transform .12s}
.pr .sw.on{transform:scale(1.14);border-color:#fff;box-shadow:0 0 0 2px rgba(255,255,255,.35),inset 0 0 0 1px rgba(0,0,0,.12)}
.pr .tool{flex:0 0 auto;width:38px;height:40px;border-radius:14px;display:grid;place-items:center;opacity:.8}
.pr .tool svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.pr .tool.on{background:rgba(255,255,255,.92);color:#16202b;opacity:1}
.pr .sep{flex:0 0 1px;align-self:stretch;margin:6px 0;background:rgba(255,255,255,.2)}
.pr .chip{flex:0 0 auto;height:36px;padding:0 14px;border-radius:19px;background:rgba(255,255,255,.12);white-space:nowrap}
.pr .chip.on{background:rgba(255,255,255,.92);color:#16202b}
.pr .lk,.pr .nw{position:relative}
.pr .chip.lk{color:rgba(255,255,255,.62)}
.pr .lkb{display:none;align-items:center;margin-left:6px;vertical-align:middle;pointer-events:none;color:#ffd86b}
.pr .lk .lkb{display:inline-flex}
.pr .lkb svg,.pr .goal svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.pr .sw.lk{opacity:.6}
.pr .sw.lk .lkb{position:absolute;left:50%;top:50%;margin:0;transform:translate(-50%,-50%);color:#fff;filter:drop-shadow(0 1px 2px rgba(0,0,0,.8))}
.pr .nw::after{content:'';position:absolute;right:2px;top:2px;width:9px;height:9px;border-radius:50%;background:#ffd23f;box-shadow:0 0 0 2px rgba(0,0,0,.2)}
.pr .shake{animation:prshake .24s 2}
@keyframes prshake{0%,100%{translate:0}25%{translate:-4px}75%{translate:4px}}
.pr .goal{display:none;font-size:12px;font-weight:600;line-height:1.35;opacity:.9;text-align:center;padding:1px 4px}
.pr .goal.on{display:block}
.pr .goal svg{display:inline-block;vertical-align:-2.5px;margin-right:5px;color:#ffd86b}
.pr .say{position:absolute;left:50%;top:calc(max(10px,env(safe-area-inset-top)) + 58px);transform:translate(-50%,-6px);width:max-content;max-width:min(88%,430px);line-height:1.3;padding:9px 16px;border-radius:18px;font-size:15px;font-weight:600;text-align:center;opacity:0;pointer-events:none;transition:opacity .25s,transform .25s}
.pr .say.on{opacity:1;transform:translate(-50%,0)}
.pr .lab{flex:0 0 44px;opacity:.7;font-size:11px;letter-spacing:.06em;text-transform:uppercase;padding:0 2px 0 6px}
.pr .sl{flex:1 1 60px;min-width:60px;display:flex;align-items:center;gap:8px}
.pr .sl svg{flex:0 0 auto;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;opacity:.85}
.pr .sl.two{gap:5px}
.pr .sl.two svg{width:22px;height:22px;opacity:.95}
.pr .sl.two input[type=range]{min-width:44px}
.pr input[type=range]{flex:1;min-width:60px;height:36px;margin:0;background:none;-webkit-appearance:none;appearance:none;pointer-events:auto}
.pr input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:rgba(255,255,255,.28)}
.pr input[type=range]::-moz-range-track{height:6px;border-radius:3px;background:rgba(255,255,255,.28)}
.pr input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:24px;height:24px;margin-top:-9px;border-radius:50%;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.35)}
.pr input[type=range]::-moz-range-thumb{width:24px;height:24px;border:0;border-radius:50%;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.35)}
.pr .hint{position:absolute;left:0;right:0;top:calc(max(10px,env(safe-area-inset-top)) + 62px);text-align:center;font-size:17px;font-weight:600;letter-spacing:.01em;text-shadow:0 1px 10px rgba(0,0,0,.35);opacity:0;transition:opacity .6s}
.pr .hint.on{opacity:.92}
.pr .heart{position:absolute;width:32px;height:32px;margin:-16px;pointer-events:none;will-change:transform,opacity}
.pr .heart svg{width:100%;height:100%;fill:#ff6b9a;stroke:#fff;stroke-width:1.2;stroke-linejoin:round}
.pr .cardv{position:absolute;inset:0;pointer-events:auto;display:none;place-items:center;background:rgba(8,14,22,.62);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.pr .cardv.on{display:grid}
.pr .cardv .box{display:flex;flex-direction:column;align-items:center;gap:14px;max-height:92%;padding:10px}
.pr .cardv img{max-width:min(78vw,420px);max-height:70vh;border-radius:18px;box-shadow:0 18px 60px rgba(0,0,0,.5);-webkit-touch-callout:default;-webkit-user-select:auto;user-select:auto}
.pr .cardv .acts{display:flex;gap:10px}
.pr .btn{pointer-events:auto;height:44px;padding:0 20px;border-radius:22px;background:rgba(255,255,255,.94);color:#16202b;font-weight:600}
.pr .btn.ghost{background:rgba(255,255,255,.14);color:#fff}
@media (min-aspect-ratio:1/1){
.pr .dock{left:auto;right:max(12px,env(safe-area-inset-right));top:50%;bottom:auto;transform:translateY(-50%);width:min(348px,41%);flex-direction:column-reverse}
.pr .line.acc{flex-wrap:wrap;overflow:visible;gap:6px 8px;padding:3px 0}
.pr .hint{left:0;right:min(372px,43%)}
}
@media (min-aspect-ratio:1/1) and (max-height:430px){.pr .dock{gap:6px}.pr .row{padding:6px 8px;gap:3px}.pr .line{min-height:40px}.pr .tab{height:40px}.pr .hint{display:none}}
@media (min-aspect-ratio:1/1) and (max-height:560px){.pr .dock{top:calc(max(10px,env(safe-area-inset-top)) + 52px);bottom:max(10px,env(safe-area-inset-bottom));transform:none;justify-content:center}.pr .tabs{flex:none}.pr .row{min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none}.pr .row>*{flex-shrink:0}.pr .row::-webkit-scrollbar{display:none}}
`;
const I = {
  back: 'M15 5l-7 7 7 7',
  pet: 'M7.5 13.5V7a1.5 1.5 0 013 0v4m0-5.2V5a1.5 1.5 0 013 0v6m0-4.6a1.5 1.5 0 013 0V12m0-2.2a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1.2a6 6 0 01-5-2.7L4.6 15.2a1.55 1.55 0 012.5-1.8l.4.6',
  paint: 'M4 20.5c2.2 0 4.2-1 4.2-3.6 0-1.5-1.1-2.4-2.3-2.4C4 14.5 4.4 17 4 20.5zM9.6 14.6l8.6-9.8a1.7 1.7 0 012.5 2.3l-9 9.4z',
  dress: 'M3.5 17.5h17M6.5 17.5V10a5.5 5.5 0 0111 0v7.5M6.5 13.5h11',
  coat: 'M3.5 20h17M6 20c0-5 .9-9 2-12M10.5 20c0-6 .6-10 2-14.5M15 20c0-5 1-8.5 2.8-11.5M19 20c0-2.6.3-4.2.8-5.6',
  view: 'M10.5 4a6.5 6.5 0 104.6 11.1L20 20M7.8 10.5h5.4M10.5 7.8v5.4',
  card: 'M4 8h3.2l1.4-2h6.8l1.4 2H20v11H4zM12 16.8a3.4 3.4 0 100-6.8 3.4 3.4 0 000 6.8z',
  dice: 'M6.5 4h11A2.5 2.5 0 0120 6.5v11a2.5 2.5 0 01-2.5 2.5h-11A2.5 2.5 0 014 17.5v-11A2.5 2.5 0 016.5 4zM8.7 8.7h.01M15.3 8.7h.01M12 12h.01M8.7 15.3h.01M15.3 15.3h.01',
  brush: 'M4 20.5c2.2 0 4.2-1 4.2-3.6 0-1.5-1.1-2.4-2.3-2.4C4 14.5 4.4 17 4 20.5zM9.6 14.6l8.6-9.8a1.7 1.7 0 012.5 2.3l-9 9.4z',
  fill: 'M12 3.2s6.2 6.6 6.2 11.2a6.2 6.2 0 01-12.4 0C5.8 9.8 12 3.2 12 3.2z',
  erase: 'M4.5 15.5l8.3-9.2 6.4 5.3-6.9 7.9H8.2zM3 20.5h18',
  undo: 'M8.5 6.5L4 11l4.5 4.5M4 11h10.5a4.75 4.75 0 010 9.5H12',
  feather: 'M19.6 4.4C12.2 3.9 6.6 8 6.6 15v2.4H9c7 0 11.1-5.6 10.6-13zM4 20l9.6-9.6M9.4 14.6h4.4',      // a bonus look: opened by what the adventure's finds are called
  trash: 'M5 7h14M9.5 7V4.2h5V7M7 7l.9 13h8.2L17 7',
  // the two ends of each coat slider: short and long strands; strands lying flat and a puffed-up tuft
  len0: 'M4 18.5h16M7.5 18.5v-3M12 18.5v-4M16.5 18.5v-3',
  len1: 'M4 20h16M7.5 20V7M12 20V3.5M16.5 20V7',
  sleek: 'M3 19.5h18M4 17.5c1.6-3.4 5-4.6 9-4.6M9 17.5c1.6-3.4 5-4.6 9-4.6M14.5 17.5c1-2.2 3-3.6 6-4.2',
  fluffy: 'M4 20h16M12 20V4.5M12 20C10.6 14.5 8 10.5 4.8 8.2M12 20c1.4-5.5 4-9.5 7.2-11.8M12 20c-2.4-3-5.4-4.8-8.7-5.3M12 20c2.4-3 5.4-4.8 8.7-5.3',
  size: 'M12 12m-2.5 0a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0M12 12m-8.5 0a8.5 8.5 0 1017 0 8.5 8.5 0 10-17 0',
  sound: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11',
  mute: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  heart: 'M12 20s-7-4.6-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.4-7 10-7 10z',
  s_heart: 'M12 20s-7-4.6-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.4-7 10-7 10z',
  s_star: 'M12 3.6l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.5l-5.1 2.8L8 13.6l-4.3-4 5.8-.7z',
  s_flower: 'M12.00 6.70m-3.05 0a3.05 3.05 0 1 0 6.10 0a3.05 3.05 0 1 0 -6.10 0M17.04 10.36m-3.05 0a3.05 3.05 0 1 0 6.10 0a3.05 3.05 0 1 0 -6.10 0M15.12 16.29m-3.05 0a3.05 3.05 0 1 0 6.10 0a3.05 3.05 0 1 0 -6.10 0M8.88 16.29m-3.05 0a3.05 3.05 0 1 0 6.10 0a3.05 3.05 0 1 0 -6.10 0M6.96 10.36m-3.05 0a3.05 3.05 0 1 0 6.10 0a3.05 3.05 0 1 0 -6.10 0M12.00 12.00m-2.10 0a2.10 2.10 0 1 0 4.20 0a2.10 2.10 0 1 0 -4.20 0',
  s_dot: 'M12.00 12.00m-6.40 0a6.40 6.40 0 1 0 12.80 0a6.40 6.40 0 1 0 -12.80 0',
  s_ring: 'M12.00 12.00m-7.60 0a7.60 7.60 0 1 0 15.20 0a7.60 7.60 0 1 0 -15.20 0M12.00 12.00m-3.80 0a3.80 3.80 0 1 0 7.60 0a3.80 3.80 0 1 0 -7.60 0',
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${I[name]}"/></svg>`;
export { PALETTE };

/**
 * @param root an overlay element over the canvas (pointer-events: none on it is fine)
 * @param api { look(), setLook(look), setMode(mode), brush: { color, size, tool }, undo(), clear(), exit(), toggleView(), card(), sound(on) }
 */
export function buildUI(root, api) {
  const el = document.createElement('div'); el.className = 'pr';
  const style = document.createElement('style'); style.textContent = CSS; el.appendChild(style);
  const h = (tag, cls, html, attrs = {}) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const press = (e, fn) => { e.addEventListener('click', (ev) => { ev.stopPropagation(); fn(ev); }); return e; };

  const top = h('div', 'top'), tl = h('div'), tr = h('div'); top.append(tl, tr);
  tl.append(press(h('button', 'rb glass', svg('back'), { 'aria-label': 'Back to the adventure' }), () => api.exit()));
  const soundB = press(h('button', 'rb glass', svg('mute'), { 'aria-label': 'Sound', 'aria-pressed': 'false' }), () => { const on = soundB.getAttribute('aria-pressed') !== 'true'; soundB.setAttribute('aria-pressed', String(on)); soundB.innerHTML = svg(on ? 'sound' : 'mute'); api.sound(on); });
  tr.append(soundB, press(h('button', 'rb glass', svg('view'), { 'aria-label': 'Closer or whole duck' }), () => api.toggleView()), press(h('button', 'rb glass', svg('dice'), { 'aria-label': 'Another random duck' }), () => api.random && api.random()), press(h('button', 'rb glass', svg('card'), { 'aria-label': 'Make a card of my duck' }), () => api.card()));
  // shown while a duck of the player's own is kept aside (a random one took its place): brings it back
  const keptB = press(h('button', 'kept glass', svg('undo') + '<span>My duck</span>', { 'aria-label': 'Bring back my own duck' }), () => api.restoreKept && api.restoreKept());

  // rewards, a small bonus: a look the adventure has not opened yet is dimmed and carries a feather (no padlock, no
  // number: nothing here is bought); a tap says in plain words how it is won, and each row names the next one
  const lockable = [], sayEl = h('div', 'say glass'); let sayT = 0;
  const say = (text, ms = 2600) => { hint.classList.remove('on'); sayEl.textContent = text; sayEl.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => sayEl.classList.remove('on'), ms); };
  const lockOf = (kind, id) => (api.locked ? api.locked(kind, id) : null);
  const worn = (kind, id) => { const l = api.look(); return kind === 'accessory' ? l.accessories.includes(id) : kind === 'pattern' ? l.coat.pattern === id : false; };
  const things = (n) => { const r = api.rewards && api.rewards(), w = r ? r.noun : ['treasure', 'treasures']; return n + ' more ' + (n === 1 ? w[0] : w[1]); };
  const how = () => { const r = api.rewards && api.rewards(); return r && r.how ? ` (${r.how})` : ''; };
  /** el reacts to a tap with fn, unless (kind, id) is still locked: then it shakes and says how it is won. */
  const reward = (el, kind, id, fn) => {
    el.insertAdjacentHTML('beforeend', `<span class="lkb">${svg('feather')}</span>`); lockable.push([el, kind, id]);
    return press(el, (ev) => { const lk = lockOf(kind, id); if (lk && !worn(kind, id)) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); say(lk.gem ? `${lk.label} is a bonus: find the ${lk.gem} gem in the adventure` : `${lk.label} is a bonus: find ${things(lk.left)} in the adventure${how()}`, 4200); if (api.nope) api.nope(); return; } el.classList.remove('nw'); fn(ev); });
  };
  const freeColours = () => PALETTE.filter((c) => !lockOf('colour', c));
  // what is free comes first, then the bonus looks in the order they are won
  const cost = (kind, id) => { const u = UNLOCKS.find((x) => x.kind === kind && String(x.id).toLowerCase() === String(id).toLowerCase()); return u ? (u.gem ? 99 : u.at) : 0; };
  const freeFirst = (kind, ids) => [...ids].sort((a, b) => cost(kind, a) - cost(kind, b));
  const dock = h('div', 'dock');
  // pet: nothing over the duck but the tabs. The coat settings have their own tab.
  const rows = { coat: h('div', 'row glass'), paint: h('div', 'row glass'), dress: h('div', 'row glass') };
  const tabs = h('div', 'tabs glass'), tabB = {};
  for (const [id, label] of [['pet', 'Pet'], ['coat', 'Coat'], ['paint', 'Paint'], ['dress', 'Dress']]) { tabB[id] = press(h('button', 'tab', svg(id), { 'aria-label': label }), () => setMode(id)); tabs.append(tabB[id]); }
  dock.append(rows.coat, rows.paint, rows.dress, tabs);

  // ---- pet: the coat
  // icon: one picture before the track, or [low end, high end]: what each side of the slider does
  const slider = (icon, label, get, set) => { const two = Array.isArray(icon), w = h('label', two ? 'sl two' : 'sl', svg(two ? icon[0] : icon), { 'aria-label': label, title: label }); const r = h('input', '', '', { type: 'range', min: 0, max: 100, value: Math.round(get() * 100), 'aria-label': label }); r.addEventListener('input', () => set(r.value / 100)); w.append(r); if (two) w.insertAdjacentHTML('beforeend', svg(icon[1])); w.sync = () => { r.value = Math.round(get() * 100); }; return w; };
  const coatChips = {};
  const petA = h('div', 'line c'), petB = h('div', 'line'); rows.coat.append(petA, petB);
  for (const [kind, label] of [['none', 'Bare'], ['plush', 'Plush'], ['feather', 'Feather']]) { coatChips[kind] = press(h('button', 'chip', label), () => { const l = api.look(); l.coat.kind = kind; api.setLook(l); sync(); }); petA.append(coatChips[kind]); }
  // the coat's own colour: tap the dot to go through the palette (the fill tool of the paint tab does it too)
  const coatDot = press(h('button', 'sw sm', '', { 'aria-label': 'Coat colour' }), () => { const l = api.look(), cols = freeColours(), i = cols.indexOf(l.coat.color); l.coat.color = cols[(i + 1) % cols.length]; api.setLook(l); sync(); });
  petA.append(coatDot);
  const lenS = slider(['len0', 'len1'], 'Coat length: short to long', () => api.look().coat.length, (v) => { const l = api.look(); l.coat.length = v; api.setLook(l, true); });
  const fluffS = slider(['sleek', 'fluffy'], 'Coat: sleek and flat to puffed up', () => api.look().coat.fluff, (v) => { const l = api.look(); l.coat.fluff = v; api.setLook(l, true); });
  petB.append(lenS, fluffS);
  // pattern: plain, spots, stripes or patches, in a second colour (tap the dot to change it)
  const petC = h('div', 'line c'), patChips = {}; rows.coat.append(petC);
  const patName = { none: 'Plain', spots: 'Spots', stripes: 'Stripes', tiger: 'Tiger', patches: 'Patches', zigzag: 'Zigzag' };
  for (const id of freeFirst('pattern', Object.keys(patName))) { const label = patName[id]; patChips[id] = reward(h('button', 'chip sm', label, { 'aria-label': label }), 'pattern', id, () => { const l = api.look(); l.coat.pattern = id; api.setLook(l); sync(); }); petC.append(patChips[id]); }
  const pat2 = press(h('button', 'sw sm', '', { 'aria-label': 'Pattern colour' }), () => { const l = api.look(), cols = freeColours(), i = cols.indexOf(l.coat.color2); l.coat.color2 = cols[(i + 1) % cols.length]; if (l.coat.pattern === 'none') l.coat.pattern = 'spots'; api.setLook(l); sync(); });
  petC.append(pat2);

  // ---- paint: colours, then the tools (brush, fill, eraser, stickers), then size, undo and wash
  const tools = {}, ptA = h('div', 'line tl'), ptB = h('div', 'line wrap'), ptC = h('div', 'line'); rows.paint.append(ptB, ptA, ptC);
  for (const [id, label] of [['brush', 'Brush'], ['fill', 'Fill a part'], ['erase', 'Eraser']]) { tools[id] = press(h('button', 'tool', svg(id), { 'aria-label': label }), () => { api.brush.tool = id; sync(); }); ptA.append(tools[id]); }
  ptA.append(h('div', 'sep'));
  for (const id of ['heart', 'star', 'flower', 'dot', 'ring']) { tools['s:' + id] = press(h('button', 'tool st', svg('s_' + id), { 'aria-label': 'Sticker: ' + id }), () => { api.brush.tool = 'stamp'; api.brush.shape = id; sync(); }); ptA.append(tools['s:' + id]); }
  const sizeS = slider('size', 'Size', () => api.brush.size, (v) => { api.brush.size = v; });
  const sw = {};
  for (const c of freeFirst('colour', PALETTE)) { sw[c] = reward(h('button', 'sw', '', { 'aria-label': 'Colour ' + c, style: `background:${c}` }), 'colour', c, () => { api.brush.color = c; if (api.brush.tool === 'erase') api.brush.tool = 'brush'; sync(); }); ptB.append(sw[c]); }
  let armed = 0;
  const trash = press(h('button', 'tool', svg('trash'), { 'aria-label': 'Wash all the paint off' }), () => { const now = Date.now(); if (now - armed < 2500) { api.clear(); armed = 0; trash.classList.remove('on'); } else { armed = now; trash.classList.add('on'); setTimeout(() => { if (Date.now() - armed >= 2400) trash.classList.remove('on'); }, 2500); } });
  ptC.append(sizeS, h('div', 'sep'), press(h('button', 'tool', svg('undo'), { 'aria-label': 'Undo' }), () => api.undo()), trash);

  // ---- dress: accessories
  const acc = {};
  const names = { hat: 'Head', face: 'Eye', neck: 'Neck' };
  for (const slot of SLOTS) {
    const line = h('div', 'line acc'); rows.dress.append(line);
    line.append(h('span', 'lab', names[slot]));
    for (const id of freeFirst('accessory', Object.keys(ACCESSORIES).filter((k) => ACCESSORIES[k].slot === slot))) {
      acc[id] = reward(h('button', 'chip', ACCESSORIES[id].label, { 'aria-label': ACCESSORIES[id].label }), 'accessory', id, () => { const l = api.look(), has = l.accessories.includes(id); l.accessories = l.accessories.filter((x) => ACCESSORIES[x].slot !== slot); if (!has) l.accessories.push(id); api.setLook(l); sync(); });
      line.append(acc[id]);
    }
  }
  const goals = [h('div', 'goal'), h('div', 'goal'), h('div', 'goal')]; rows.coat.prepend(goals[0]); rows.dress.prepend(goals[1]); rows.paint.prepend(goals[2]);
  const hint = h('div', 'hint', 'Stroke the duck');
  const cardv = h('div', 'cardv'); const cbox = h('div', 'box'); const cimg = h('img', '', '', { alt: 'Your duck' }); const acts = h('div', 'acts');
  const save = h('a', 'btn', 'Save image', { download: 'my-duck.png' }); save.style.cssText = 'display:grid;place-items:center;text-decoration:none';
  const share = press(h('button', 'btn ghost', 'Share'), async () => { try { const blob = await (await fetch(cimg.src)).blob(); await navigator.share({ files: [new File([blob], 'my-duck.png', { type: 'image/png' })] }); } catch {} });
  acts.append(save, share, press(h('button', 'btn ghost', 'Close'), () => cardv.classList.remove('on')));
  cbox.append(cimg, acts); cardv.append(cbox); press(cardv, (e) => { if (e.target === cardv) cardv.classList.remove('on'); });
  el.append(top, keptB, hint, sayEl, dock, cardv); root.appendChild(el);
  // Escape, on a keyboard: closes the card when one is open, else leaves like the back arrow. Only while the room shows
  // (the host hides el when the room is left and keeps it for the next visit).
  const onKey = (e) => { if (e.code !== 'Escape' || e.repeat || !el.isConnected || el.style.display === 'none') return; if (cardv.classList.contains('on')) cardv.classList.remove('on'); else api.exit(); };
  addEventListener('keydown', onKey);
  for (const r of Object.values(rows)) r.addEventListener('pointerdown', (e) => e.stopPropagation());

  let mode = 'pet';
  function setMode(m) { mode = m; api.setMode(m); sync(); }
  function sync() {
    const l = api.look();
    for (const id in tabB) tabB[id].classList.toggle('on', id === mode);
    keptB.classList.toggle('on', !!(api.hasKept && api.hasKept()));
    for (const id in rows) rows[id].classList.toggle('on', id === mode);
    for (const k in coatChips) coatChips[k].classList.toggle('on', l.coat.kind === k);
    for (const k in patChips) patChips[k].classList.toggle('on', l.coat.pattern === k);
    coatDot.style.background = l.coat.color; coatDot.style.display = l.coat.kind === 'none' ? 'none' : '';
    pat2.style.background = l.coat.color2; pat2.style.opacity = l.coat.pattern === 'none' ? 0.45 : 1;
    lenS.sync(); fluffS.sync(); sizeS.sync();
    const noCoat = l.coat.kind === 'none'; lenS.style.opacity = fluffS.style.opacity = noCoat ? 0.35 : 1;
    for (const id in tools) tools[id].classList.toggle('on', api.brush.tool === 'stamp' ? id === 's:' + api.brush.shape : api.brush.tool === id);
    for (const c in sw) sw[c].classList.toggle('on', api.brush.tool !== 'erase' && api.brush.color === c);
    for (const id in acc) acc[id].classList.toggle('on', l.accessories.includes(id));
    // rewards: what is still to win, a dot on what was just unlocked, and the next bonus look in words
    const fresh = new Set((api.fresh ? api.fresh() : []).map((u) => u.kind + ':' + u.id));
    for (const [e, kind, id] of lockable) { const lk = lockOf(kind, id), on = !!lk && !worn(kind, id); e.classList.toggle('lk', on); e.style.display = lk && lk.hidden ? 'none' : ''; e.classList.toggle('nw', !on && fresh.has(kind + ':' + id)); }
    const r = api.rewards ? api.rewards() : null, next = r && r.next;
    for (const g of goals) { g.classList.toggle('on', !!next); if (next) g.innerHTML = `${svg('feather')}<span>Next bonus: ${next.label} · ${things(next.left)} to find in the adventure</span>`; }
  }
  sync();
  const hearts = [];
  return {
    el, sync, setMode, get mode() { return mode; },
    hint(text, on) { if (text) hint.textContent = text; hint.classList.toggle('on', !!on); },
    /** A short line under the top buttons (an unlock, a locked item). */
    say,
    /** A heart that floats up from a screen point. */
    heart(x, y) { const e = h('div', 'heart', svg('heart')); el.appendChild(e); hearts.push({ e, x, y, t: 0, dx: (Math.random() - 0.5) * 60, s: 0.7 + Math.random() * 0.6 }); },
    update(dt) {
      for (let i = hearts.length - 1; i >= 0; i--) { const p = hearts[i]; p.t += dt; const f = p.t / 1.4; if (f >= 1) { p.e.remove(); hearts.splice(i, 1); continue; } const k = Math.min(1, f * 5); p.e.style.transform = `translate(${p.x + p.dx * f + 10 * Math.sin(f * 9)}px,${p.y - 110 * f}px) scale(${p.s * (0.4 + 0.6 * k)})`; p.e.style.opacity = String(1 - f * f); }
    },
    setSound(on) { soundB.setAttribute('aria-pressed', String(on)); soundB.innerHTML = svg(on ? 'sound' : 'mute'); },
    showCard(url) { cimg.src = url; save.href = url; share.style.display = navigator.canShare ? '' : 'none'; cardv.classList.add('on'); },
    dispose() { removeEventListener('keydown', onKey); el.remove(); },
  };
}

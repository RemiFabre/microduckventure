export function startShelf(cfg = {}) {
  if (window.DVShelf) return;
  const me = { dataset: cfg };
  const LIST = (me && me.dataset.list) || 'versions.json';
  const HOST = new URL('.', new URL(LIST, location.href)).href;   // pictures and clips are relative to the list
  const CURRENT = (me && me.dataset.current) || 'main';
  const BADGE = me && me.dataset.badge !== undefined;
  const STANDALONE = me && me.dataset.standalone !== undefined;   // the versions' own page: the shelf is the page
  const CYCLE = 3000;   // ms between two pictures of a card
  let data = null, sort = 'new', root = null, timer = 0;

  const css = `
#dvs{position:fixed;inset:0;z-index:50;display:none;background:#03131c;color:#e8fbff;
 font:600 15px/1.4 system-ui,-apple-system,sans-serif;-webkit-user-select:none;user-select:none;touch-action:pan-y}
#dvs.on{display:block}
#dvs .w{box-sizing:border-box;height:100%;overflow:auto;padding:0 16px 28px;border-top:max(10px,env(safe-area-inset-top)) solid #03131c;-webkit-overflow-scrolling:touch}
#dvs .top{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:10px;max-width:1100px;margin:0 auto 6px;padding:6px 0 8px;background:#03131c;box-shadow:-16px 0 0 #03131c,16px 0 0 #03131c}
#dvs h2{margin:0;font:900 clamp(19px,5.6vw,26px)/1 system-ui,sans-serif;letter-spacing:.03em;text-transform:uppercase;color:#0000;
 background:linear-gradient(#fff 25%,#ffe9a8 55%,#ff9d1e);-webkit-background-clip:text;background-clip:text}
#dvs .x{margin-left:auto;padding:9px 14px;border:0;border-radius:999px;background:#ffffff22;color:#e8fbff;
 font:800 13px system-ui;letter-spacing:.08em;text-transform:uppercase;box-shadow:inset 0 0 0 1.5px #ffffff55;cursor:pointer}
#dvs .sub{max-width:1100px;margin:0 auto 12px;color:#9ff6ff;font-size:13px;font-weight:600}
#dvs .note{max-width:1100px;margin:-6px auto 12px;color:#ffd27a;font-size:13px;font-weight:700}
#dvs .sort{display:inline-flex;gap:4px;margin-left:8px;vertical-align:middle}
#dvs .sort button{padding:4px 10px;border:0;border-radius:999px;background:#ffffff14;color:#cfeef5;font:700 12px system-ui;cursor:pointer}
#dvs .sort button[aria-pressed=true]{background:#ffd27a;color:#03222d}
#dvs .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px;max-width:1100px;margin:0 auto;align-items:start}
#dvs .c{scroll-margin-top:64px;display:flex;flex-direction:column;overflow:hidden;border-radius:14px;background:#071b25;box-shadow:0 0 0 1.5px #7ff3ff33}
#dvs .c.off{box-shadow:0 0 0 2px #7ff3ff88}
#dvs .c.me{box-shadow:0 0 0 2px #ffd27a}
#dvs .m{position:relative;aspect-ratio:16/9;background:#03222d;overflow:hidden}
#dvs .m img,#dvs .m video{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover}
#dvs .m img{opacity:0;transition:opacity .8s}
#dvs .m img.on{opacity:1}
#dvs .dots{position:absolute;left:0;right:0;bottom:6px;display:flex;justify-content:center;gap:6px}
#dvs .dots i{width:7px;height:7px;border-radius:50%;background:#ffffff66}
#dvs .dots i.on{background:#fff}
#dvs .tag{position:absolute;left:8px;top:8px;padding:3px 8px;border-radius:999px;background:#03131ccc;color:#cfeef5;
 font:800 11px system-ui;letter-spacing:.08em;text-transform:uppercase}
#dvs .tag.off{color:#9ff6ff}#dvs .tag.me{color:#ffd27a}
#dvs .b{display:flex;flex-direction:column;gap:6px;flex:1;padding:12px 14px 14px}
#dvs .n{font:900 18px/1.15 system-ui,sans-serif;color:#fff}
#dvs .l{color:#e8fbff;font-weight:700}
#dvs .on-top{color:#ffe9a8;font-size:13px;font-weight:700}
#dvs .on-top b{color:#fff}
#dvs .meta{color:#9ff6ff;font-size:12.5px;font-weight:600}
#dvs .marks{display:flex;flex-wrap:wrap;gap:6px;font-size:12px}
#dvs .marks span{padding:2px 8px;border-radius:999px;background:#ffffff12;color:#cfe9f5}
#dvs .marks .warn{background:#ff9d1e33;color:#ffd27a}
#dvs .act{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;padding-top:4px}
#dvs .act a,#dvs .act button,#dvs .more a.v,#dvs .more span.v{padding:8px 14px;border:0;border-radius:999px;background:#ffffff1c;color:#e8fbff;text-decoration:none;
 font:800 13px system-ui;letter-spacing:.06em;text-transform:uppercase;box-shadow:inset 0 0 0 1.5px #ffffff44;cursor:pointer}
#dvs .act .play{background:linear-gradient(#ffe9a8,#ff9d1e);color:#03222d;box-shadow:none}
#dvs .act button[aria-expanded=true]{background:#ffffff33}
#dvs .more{display:none;flex-direction:column;gap:8px;margin-top:6px;padding-top:10px;border-top:1px solid #ffffff1a;font-size:14px;font-weight:500;color:#cfe3ea}
#dvs .c.open .more{display:flex}
#dvs .more h4{margin:4px 0 0;font:800 11.5px system-ui;letter-spacing:.08em;text-transform:uppercase;color:#9ff6ff}
#dvs .more p{margin:0}
#dvs .more ul{margin:0;padding-left:18px}
#dvs .votes{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#dvs .more a.v,#dvs .more span.v{font-size:12px;letter-spacing:.03em;text-transform:none;padding:7px 12px}
#dvs .more span.v{opacity:.55;cursor:default}
#dvs .small{font-size:12.5px;color:#9fb9c2}
#dvs .empty{max-width:1100px;margin:30px auto;color:#cfeef5}
#dvb{position:fixed;left:50%;top:max(10px,env(safe-area-inset-top));transform:translateX(-50%);z-index:40;display:flex;align-items:center;gap:8px;
 padding:5px 6px 5px 12px;border-radius:999px;background:#03131cd8;color:#e8fbff;font:700 12px/1.2 system-ui,sans-serif;
 box-shadow:0 0 0 1.5px #ffd27a88;white-space:nowrap;max-width:94vw}
#dvb>span{overflow:hidden;text-overflow:ellipsis}
#dvb b{color:#ffd27a}
#dvb button,#dvb a{flex:none;padding:4px 9px;border:0;border-radius:999px;background:#ffffff22;color:#e8fbff;font:800 11px system-ui;
 letter-spacing:.06em;text-transform:uppercase;text-decoration:none;cursor:pointer}
body:not(.m) #dvb{display:none}
@media (prefers-reduced-motion:reduce){#dvs .m img{transition:none}}
`;

  const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // a link or a media path from the list: http(s) or relative to the list; never javascript:
  const url = (s = '') => {
    if (!s || /^\s*javascript:/i.test(s)) return '';
    try { const u = new URL(s, HOST); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
  };
  const when = (iso) => {
    if (!iso) return '';
    const d = new Date(iso.length <= 10 ? iso + 'T12:00:00' : iso);
    if (isNaN(d)) return esc(iso);
    const o = { day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    const s = d.toLocaleDateString('en-GB', o);
    return iso.length > 10 ? `${s} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : s;
  };
  const official = () => (data && (data.official || data.main)) || null;
  const madeHere = (v) => v.official === true || /^(the game's makers|RemiFabre)$/.test(v.author || '');
  function baseLine(v) {
    const b = v.base;
    if (!b) return '';
    if (typeof b === 'string') return `the official game of ${when(b)}`;
    const isOff = !b.slug || b.slug === 'main';
    const name = isOff ? 'the official game' : `<b>${esc(b.name || b.slug)}</b>${b.author ? ` (by ${esc(b.author)})` : ''}`;
    return `${name}${b.build ? ` as of ${when(b.build)}` : ''}`;
  }

  function build() {
    if (root) return;
    const st = document.createElement('style'); st.textContent = css; document.head.append(st);
    root = document.createElement('div'); root.id = 'dvs';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Player versions');
    root.innerHTML = `<div class="w"><div class="top"><h2>Player versions</h2><button class="x" type="button">Close</button></div>
      <p class="sub">Each version is a whole game of its own, made by players from the official game or from another version. Your saves in the official game stay safe.
      <span class="sort"><button type="button" data-s="new" aria-pressed="true">Newest</button><button type="button" data-s="liked" aria-pressed="false">Most liked</button></span></p>
      <p class="note" hidden></p>
      <div class="g"><p class="empty">Loading…</p></div></div>`;
    document.body.append(root);
    if (STANDALONE) {
      const x = root.querySelector('.x'); x.textContent = 'Official game';
      x.onclick = () => { const o = official(); location.href = (o && url(o.href)) || '/'; };
    } else {
      root.querySelector('.x').onclick = close;
      root.addEventListener('click', (e) => { if (e.target === root || e.target.classList.contains('w')) close(); });
    }
    root.querySelectorAll('.sort button').forEach((b) => b.onclick = () => {
      sort = b.dataset.s; root.querySelectorAll('.sort button').forEach((o) => o.setAttribute('aria-pressed', o === b)); render();
    });
    if (!STANDALONE) addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { e.stopPropagation(); close(); } }, true);
  }

  async function load() {
    if (data) return data;
    const r = await fetch(LIST, { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    data = await r.json();
    return data;
  }

  function media(v) {
    const pics = (v.pictures || []).map(url).filter(Boolean);
    if (v.clip && url(v.clip)) {
      return `<video src="${esc(url(v.clip))}" ${pics[0] ? `poster="${esc(pics[0])}"` : ''} muted loop playsinline preload="metadata" aria-label="${esc(v.name)} in play"></video>`;
    }
    if (!pics.length) return '';
    return pics.map((p, i) => `<img class="${i ? '' : 'on'}" src="${esc(p)}" alt="${i ? '' : esc(v.name) + ' in play'}" ${i ? 'loading="lazy"' : ''}>`).join('')
      + (pics.length > 1 ? `<div class="dots">${pics.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : '');
  }

  function votes(v) {
    const o = v.votes || {}, like = Number(o.like ?? v.likes ?? 0) | 0, put = Number(o.official || 0) | 0, thread = url(o.thread || v.issue || '');
    const counts = `<span>👍 ${like} like it</span><span>🚀 ${put} want it in the official game</span>`;
    const buttons = thread
      ? `<a class="v" href="${esc(thread)}" target="_blank" rel="noopener">👍 I like this version ↗</a>
         <a class="v" href="${esc(thread)}" target="_blank" rel="noopener">🚀 I tested it: it belongs in the official game ↗</a>`
      : '<span class="v">👍 I like this version</span><span class="v">🚀 I tested it: it belongs in the official game</span>';
    const how = thread
      ? 'Two separate votes, once you have played it: 👍 says you like this version as it is, a game of its own; 🚀 says its change should become part of the official game. Both are reactions on the version\'s page on GitHub (a GitHub account is needed); the game itself sends nothing.'
      : 'Votes open when the game is released. There will be two separate votes, once you have played it: 👍 says you like this version as it is; 🚀 says its change should become part of the official game.';
    return { counts, block: `<h4>Votes</h4><div class="votes">${buttons}</div><p class="small">${how}</p>` };
  }

  // the player's settings travel with Play (#set=..., from the game's own window.dvSettings; the other page takes them
  // only from the game's or the versions' address, and only for settings it has none for). The link keeps the default
  // referrer policy: the page checks where it was opened from.
  function carry(u) {
    try { const h = window.dvSettings && window.dvSettings.hash && window.dvSettings.hash(); if (!h || !u) return u;
      const x = new URL(u, location.href); x.hash = x.hash.length > 1 ? x.hash.slice(1) + '&' + h : h; return x.href; } catch (e) { return u; }
  }
  function card(v, isOff) {
    const slug = isOff ? 'main' : v.slug;
    const mine = slug === CURRENT;
    const marks = (v.marks || []).map((m) => `<span class="${/slower|old|broken/i.test(m) ? 'warn' : ''}">${esc(m)}</span>`).join('');
    const vt = isOff ? null : votes(v);
    const dates = isOff ? (v.build ? `build of ${when(v.build)}` : v.updated ? `updated ${when(v.updated)}` : '')
      : [v.made ? `made ${when(v.made)}` : '', v.updated && v.updated !== v.made ? `updated ${when(v.updated)}` : ''].filter(Boolean).join(' · ');
    const tag = mine ? '<span class="tag me">You are playing</span>' : isOff ? '<span class="tag off">Official</span>' : `<span class="tag${madeHere(v) && !v.tag ? ' off' : ''}">${esc(v.tag || (madeHere(v) ? 'Official version' : 'Player version'))}</span>`;
    const href = carry(url(v.href));
    const play = mine ? '<button type="button" class="play" data-back>Back to the game</button>'
      : href ? `<a class="play" href="${esc(href)}" target="_top">Play</a>` : '<button type="button" class="play" disabled>Soon</button>';
    const changes = (v.changes || []).map((c) => `<li>${esc(c)}</li>`).join('');
    const more = isOff
      ? `${v.text ? `<p>${esc(v.text)}</p>` : ''}${v.tested ? `<h4>Tested</h4><p class="small">${esc(v.tested)}</p>` : ''}`
      : `${v.text ? `<p>${esc(v.text)}</p>` : ''}
         ${v.try ? `<h4>Try it</h4><p>${esc(v.try)}</p>` : ''}
         ${changes ? `<h4>What it changes</h4><ul>${changes}</ul>` : ''}
         <h4>Built on</h4><p>${baseLine(v) || 'the official game'}${v.base && v.base.commit ? ` <span class="small">(commit ${esc(String(v.base.commit).slice(0, 7))})</span>` : ''}</p>
         ${vt.block}
         ${v.tested ? `<h4>Tested</h4><p class="small">${esc(v.tested)}</p>` : ''}`;
    return `<article class="c${isOff ? ' off' : ''}${mine ? ' me' : ''}" data-slug="${esc(slug)}">
      <div class="m">${media(v)}${tag}</div>
      <div class="b"><div class="n">${esc(v.name)}</div><div class="l">${esc(v.line)}</div>
      ${isOff ? '' : `<div class="on-top">Built on ${baseLine(v) || 'the official game'}</div>`}
      <div class="meta">by ${esc(v.author)}${dates ? ` · ${dates}` : ''}</div>
      <div class="marks">${marks}${vt ? vt.counts : ''}</div>
      <div class="act">${play}<button type="button" class="mo" aria-expanded="false">More</button></div>
      <div class="more">${more}</div></div></article>`;
  }

  function render() {
    const g = root.querySelector('.g');
    if (!data) return;
    const note = root.querySelector('.note');
    if (data.note) { note.textContent = data.note; note.hidden = false; } else note.hidden = true;
    const score = (v) => Number((v.votes && v.votes.like) ?? v.likes ?? 0);
    const list = [...(data.versions || [])].filter((v) => v.slug !== 'main')
      .sort((a, b) => sort === 'liked' ? score(b) - score(a) : String(b.updated || b.made).localeCompare(String(a.updated || a.made)));
    const off = official();
    g.innerHTML = (off ? card(off, true) : '') + (list.length ? list.map((v) => card(v, false)).join('') : '<p class="empty">No player versions yet.</p>');
    g.querySelectorAll('[data-back]').forEach((b) => b.onclick = close);
    g.querySelectorAll('.mo').forEach((b) => b.onclick = () => {
      const c = b.closest('.c'), on = !c.classList.contains('open');
      c.classList.toggle('open', on); b.setAttribute('aria-expanded', on); b.textContent = on ? 'Less' : 'More';
    });
    g.querySelectorAll('video').forEach((v) => { v.play && v.play().catch(() => {}); });
    // several pictures: they follow one another by themselves; a tap shows the next one at once
    g.querySelectorAll('.m').forEach((m) => { if (m.querySelectorAll('img').length > 1) m.onclick = () => step(m); });
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) root.querySelectorAll('.m').forEach((m) => step(m)); }, CYCLE);
  }
  function step(m) {
    const imgs = m.querySelectorAll('img');
    if (imgs.length < 2) return;
    let i = [...imgs].findIndex((x) => x.classList.contains('on'));
    imgs[i].classList.remove('on'); i = (i + 1) % imgs.length; imgs[i].classList.add('on');
    m.querySelectorAll('.dots i').forEach((d, k) => d.classList.toggle('on', k === i));
  }

  const isOpen = () => !!(root && root.classList.contains('on'));
  async function open() {
    build();
    root.classList.add('on');
    try { await load(); render(); }
    catch { root.querySelector('.g').innerHTML = '<p class="empty">The list of versions cannot be reached right now.</p>'; return; }
    // the versions' own page with #<slug>: that card comes into view, unfolded (a link straight to one version's card)
    const h = STANDALONE && decodeURIComponent(location.hash.slice(1));
    const c = h && [...root.querySelectorAll('.c')].find((x) => x.dataset.slug === h);
    if (c) { c.querySelector('.mo').click(); c.scrollIntoView({ block: 'start' }); }
  }
  function close() {
    if (!root) return;
    root.classList.remove('on'); clearInterval(timer);
    root.querySelectorAll('video').forEach((v) => v.pause());
  }

  function button(parent, label = 'Player versions') {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = open;
    (parent || document.body).append(b); return b;
  }

  // In a version (not the official game): one line on its first screen and in its pause menu, never during play:
  // its name, its author, what it is built on, and the ways to the other versions and the official game.
  async function badge() {
    build();
    try { await load(); } catch { return; }
    const v = (data.versions || []).find((x) => x.slug === CURRENT);
    if (!v) return;
    const off = official();
    const el = document.createElement('div'); el.id = 'dvb';
    el.innerHTML = `<span>${madeHere(v) ? 'Official version' : 'Player version'} · <b>${esc(v.name)}</b> by ${esc(v.author)} · built on ${baseLine(v) || 'the official game'}</span><button type="button">Versions</button>`
      + (off && url(off.href) ? `<a href="${esc(url(off.href))}" target="_top">Official game</a>` : '');
    el.querySelector('button').onclick = open;
    document.body.append(el);
  }

  window.DVShelf = { open, close, isOpen, button, badge };
  if (STANDALONE) { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', open); else open(); }
  if (BADGE && CURRENT !== 'main') {
    if (document.readyState === 'loading') addEventListener('DOMContentLoaded', badge); else badge();
  }
}

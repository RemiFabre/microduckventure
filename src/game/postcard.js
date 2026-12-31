// Postcards: a picture of the game as it is, without the buttons, made into a card to send to a friend.
// The card shows in a small panel with Save picture and Close; on a phone that can share files, Share comes first and
// opens the share sheet with the card and the link (from its own tap; the panel closes once the card is shared).
// The panel and its styles are made here, on the first card.

// The one public address of the game: on the card and in the shared text.
export const GAME_LINK = 'https://remifabre-microduckventure.static.hf.space/';
const LINK_ON_CARD = false;

const W = 1200, H = 900, EDGE = 18;                       // the card, and its striped edge
const PH = { x: 42, y: 42, w: 1116, h: 586 };             // the picture on it
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', FILE = 'microduckventure-postcard.jpg';
const INK = '#0b3a4d', PAPER = '#fff8e8', ORANGE = '#f0820f', TEAL = '#14a9c4', MAX_BYTES = 400e3;
// (the panel's dimming has no backdrop blur: it covers the whole picture while the game goes on drawing behind it, and
// Firefox's compositor re-blurred the whole screen at every frame for as long as the card was open, 25 to 37 frames
// a second over 25 ms; a little more opaque instead)
const CSS = `
#postcard { position: fixed; inset: 0; z-index: 20; display: none; place-content: center; justify-items: center; gap: 1em; padding: 1em; box-sizing: border-box; background: #03131ce6; outline: none; }
#postcard.on { display: grid; }
#postcard img { display: block; width: min(92vw, 860px, (100dvh - 9.5em) * 4 / 3); height: auto; border-radius: 6px; box-shadow: 0 1.2em 3.5em #000a; -webkit-touch-callout: default; -webkit-user-select: auto; user-select: auto; }
#postcard div { display: flex; gap: .7em; }
#postcard button { min-height: 44px; padding: .7em 1.5em; border-radius: 999px; font-size: .9em; letter-spacing: .05em; background: #ffffff22; color: #e8fbff; box-shadow: inset 0 0 0 1.5px #ffffff66; }
#postcard button.pri { background: linear-gradient(#ffe9a8, #ff9d1e); color: #03222d; box-shadow: none; }`;

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** One line of text, made smaller until it fits; returns its width. */
function line(g, text, x, y, size, maxW, weight = 800) {
  let w;
  do { g.font = `${weight} ${size}px ${SANS}`; w = g.measureText(text).width; size -= 2; } while (w > maxW && size > 14);
  g.fillText(text, x, y);
  return w;
}

/** The stamp: a paper rectangle with a perforated edge, a duck on the sea, DUCK POST. */
function stamp() {
  const w = 196, h = 226, c = canvasOf(w, h), g = c.getContext('2d');
  g.fillStyle = '#fffdf5'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-out';
  const hole = (x, y) => { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); };
  for (let i = 0; i <= 11; i++) { hole(i * w / 11, 0); hole(i * w / 11, h); }
  for (let i = 1; i < 13; i++) { hole(0, i * h / 13); hole(w, i * h / 13); }
  g.globalCompositeOperation = 'source-over';
  g.save(); g.beginPath(); g.rect(17, 17, w - 34, 144); g.clip();
  g.fillStyle = '#9fe3f0'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff3b8'; g.beginPath(); g.arc(150, 48, 17, 0, 7); g.fill();
  g.fillStyle = '#ffc928'; g.beginPath(); g.ellipse(92, 124, 48, 27, 0, 0, 7); g.fill();        // body
  g.beginPath(); g.moveTo(48, 118); g.lineTo(32, 92); g.lineTo(74, 104); g.fill();               // tail
  g.beginPath(); g.arc(118, 78, 27, 0, 7); g.fill();                                             // head
  g.fillStyle = '#ff8a1e'; g.beginPath(); g.moveTo(141, 70); g.lineTo(170, 82); g.lineTo(140, 92); g.fill();
  g.fillStyle = INK; g.beginPath(); g.arc(125, 71, 4.5, 0, 7); g.fill();
  g.strokeStyle = '#e8a90c'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.arc(84, 112, 22, 0.35, 2.3); g.stroke();
  g.fillStyle = TEAL; g.beginPath(); g.moveTo(0, 170); for (let x = 0; x <= w; x += 4) g.lineTo(x, 139 + 5 * Math.sin(x * 0.13)); g.lineTo(w, 170); g.fill();
  g.restore();
  g.fillStyle = INK; g.textAlign = 'center'; line(g, 'DUCK POST', w / 2, 197, 30, w - 34, 900);
  return c;
}

/** The whole card. pic: { canvas, x, y } with x, y the duck's place in it (0 to 1); facts: { place, lines: [text] } */
function compose(pic, facts, link) {
  const c = canvasOf(W, H), g = c.getContext('2d'), src = pic.canvas;
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  // the striped edge of an airmail letter
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.rect(EDGE, EDGE, W - 2 * EDGE, H - 2 * EDGE); g.clip('evenodd');
  for (let i = 0, x = -H; x < W; x += 50, i++) { g.fillStyle = i % 2 ? TEAL : '#ff9d1e'; g.beginPath(); g.moveTo(x, H); g.lineTo(x + 28, H); g.lineTo(x + 28 + H, 0); g.lineTo(x + H, 0); g.fill(); }
  g.restore();
  // the picture: the widest cut of its shape, around the duck (a little more sky than ground)
  const k = Math.min(src.width / PH.w, src.height / PH.h), sw = PH.w * k, sh = PH.h * k;
  const cut = (at, whole, part) => Math.max(0, Math.min(whole - part, at * whole - part / 2));
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, cut(pic.x, src.width, sw), cut(pic.y - 0.08 * sh / src.height, src.height, sh), sw, sh, PH.x, PH.y, PH.w, PH.h);
  // the stamp and its postmark
  g.save(); g.translate(1032, 176); g.rotate(0.06); g.shadowColor = '#0006'; g.shadowBlur = 14; g.shadowOffsetY = 4; g.drawImage(stamp(), -98, -113); g.restore();
  g.save(); g.translate(866, 176); g.rotate(-0.12); g.strokeStyle = '#ffffffd0'; g.lineWidth = 4;
  g.beginPath(); g.arc(0, 0, 50, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, 40, 0, 7); g.stroke();
  g.fillStyle = '#fffffff0'; g.textAlign = 'center'; line(g, 'QUACK', 0, 7, 21, 72, 900);
  for (let i = 0; i < 4; i++) { g.beginPath(); for (let x = 56; x < 178; x += 4) g.lineTo(x, -24 + i * 16 + 4 * Math.sin(x * 0.11)); g.stroke(); }
  g.restore();
  // the words
  const L = PH.x + 6, R = W - L;
  g.textAlign = 'right'; g.fillStyle = ORANGE; const tw = line(g, 'MICRODUCKVENTURE', R, 692, 46, 400, 900);
  g.textAlign = 'left'; g.fillStyle = '#5c7f8b'; line(g, 'Greetings from', L, 672, 30, 500, 600);
  g.fillStyle = INK; line(g, facts.place, L, 734, 62, R - L - tw - 40, 900);
  g.fillStyle = '#28566a'; line(g, facts.lines.join('  ·  '), L, 788, 36, R - L, 700);
  g.fillStyle = INK; g.beginPath(); g.roundRect(L - 6, 808, R - L + 12, 56, 28); g.fill();
  g.textAlign = 'center'; g.fillStyle = '#ffe9a8'; line(g, LINK_ON_CARD ? 'Come and play:  ' + link.replace(/^https:\/\/|\/$/g, '') : 'Wish you were here!  Quack.', W / 2, 847, 36, R - L - 40, 700);
  return c;
}

const QUALITIES = [0.9, 0.82, 0.72, 0.6];
/** As a JPEG file, in the same task: a share sheet only opens straight from the tap. */
function fileOf(card) {
  let bytes;
  for (const q of QUALITIES) {
    const s = atob(card.toDataURL('image/jpeg', q).split(',')[1]);
    bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    if (bytes.length <= MAX_BYTES) break;
  }
  return new File([bytes], FILE, { type: 'image/jpeg' });
}
/** The same, encoded by the browser away from the game's frames (toBlob): where no share sheet opens. The JPEG made in
 * the frame of the click cost 20 to 30 ms there, the most of the postcard's one long frame. */
function fileLater(card) {
  return new Promise((done) => {
    let i = 0;
    const next = () => card.toBlob((b) => {
      if (!b) { done(fileOf(card)); return; }
      if (b.size <= MAX_BYTES || i >= QUALITIES.length - 1) done(new File([b], FILE, { type: 'image/jpeg' })); else { i++; next(); }
    }, 'image/jpeg', QUALITIES[i]);
    next();
  });
}

/**
 * getPicture() -> { canvas, x, y } and getFacts() -> { place, lines }: see compose(). touch() -> true on a phone.
 * take() makes the card and sends or shows it; it never throws.
 */
export function createPostcard({ getPicture, getPictureLater, getFacts, touch, link = GAME_LINK, onCard = null }) {
  let panel = null, img = null, url = '', shareBtn = null, saveBtn = null, pending = null;
  const isOpen = () => !!panel && panel.classList.contains('on');
  const close = () => { pending = null; panel.classList.remove('on'); const old = url; url = ''; img.removeAttribute('src'); setTimeout(() => URL.revokeObjectURL(old), 30e3); }; // (a download may still be reading it)
  const save = () => { const a = document.createElement('a'); a.href = url; a.download = FILE; document.body.append(a); a.click(); a.remove(); };
  function build() {
    const css = document.createElement('style'); css.textContent = CSS; document.head.append(css);
    panel = document.createElement('div'); panel.id = 'postcard'; panel.tabIndex = -1; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Your postcard');
    img = document.createElement('img');
    const row = document.createElement('div'), button = (text, fn) => { const b = document.createElement('button'); b.textContent = text; b.onclick = fn; row.append(b); return b; };
    shareBtn = button('Share', share); shareBtn.hidden = true; saveBtn = button('Save picture', save); saveBtn.className = 'pri'; button('Close', close);
    const hint = document.createElement('p'); hint.textContent = touch && touch() ? 'A postcard: the camera button takes one anywhere' : 'A postcard: the camera button, or key C, takes one anywhere';
    hint.style.cssText = 'margin:.6em 0 0;color:#e8f6fb;font:600 max(11px,.8em)/1.3 system-ui,sans-serif;opacity:.85;text-align:center';
    panel.append(img, hint, row); document.body.append(panel);
    panel.addEventListener('click', (e) => { if (e.target === panel) close(); });
    // the keys are the panel's while it is open (Escape would open the game's menu behind it)
    addEventListener('keydown', (e) => { if (!isOpen()) return; e.stopImmediatePropagation(); if (e.code === 'Escape') { e.preventDefault(); close(); } }, true);
  }
  async function share() {
    const p = pending; if (!p) return;
    const text = `Greetings from ${p.facts.place}! Come and play MicroDuckventure:`, all = { files: [p.file], text, url: link };
    try { await navigator.share(navigator.canShare(all) ? all : { files: [p.file], text: `${text} ${link}` }); if (pending === p) close(); } catch {} // (refused or closed: the card stays, to save)
  }
  function show(file, facts, canShare = false) {
    if (!panel) build();
    pending = canShare ? { file, facts } : null; shareBtn.hidden = !canShare; shareBtn.classList.toggle('pri', canShare); saveBtn.classList.toggle('pri', !canShare);
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(file); img.src = url; img.alt = `Postcard from ${facts.place}: ${facts.lines.join(', ')}`;
    panel.classList.add('on'); panel.focus({ preventScroll: true });
  }
  let busy = false;
  async function take() {
    if (isOpen() || busy) return;
    let file, facts, card;
    const share = !!(touch() && navigator.canShare);
    busy = true;
    try {
      // (the picture first: the facts name what is in it. Where no share sheet opens, the picture comes a few frames
      // later (getPictureLater), and from the frame of the click again if that fails)
      try {
        let pic;
        if (share || !getPictureLater) { pic = getPicture(); facts = getFacts(); }
        else { const later = getPictureLater(); facts = getFacts(); pic = await later.catch((e) => { console.warn('postcard: read back again', e); return getPicture(); }); }
        card = compose(pic, facts, link);
        try { if (onCard) onCard(card, facts); } catch (e) { console.warn('postcard not kept', e); }   // (the journal keeps a copy)
      } catch (e) { console.warn('no postcard', e); return; }
      try { file = share ? fileOf(card) : await fileLater(card); } catch (e) { console.warn('no postcard', e); return; }
    } finally { busy = false; }
    let can = false; try { can = share && navigator.canShare({ files: [file] }); } catch {}
    show(file, facts, can);
  }
  return { take, isOpen, isBusy: () => busy }; // (busy: from the click until the card shows)
}

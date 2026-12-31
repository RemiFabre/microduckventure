// Publishes one player version on the versions site. Runs in the builder's publish job, from main's copy of this file,
// on a page that main's own check has already passed. It never runs the version's code.
//   node .github/versions/publish-version.mjs --in <folder> --out <site folder> --author <login> --issue <url>
//        --branch <name> --commit <sha> [--pr <url>] [--base-commit <sha> --base-date <iso>] [--site <versions site url>]
// <folder> holds index.html (the built page), card.json (versions/<slug>.json from the branch) and up to 3 pictures
// (1.jpg, 2.jpg, 3.jpg). It writes <site folder>/v/<slug>/{index.html,version.txt}, media/<slug>/<n>.jpg and
// versions.json (the live list with this version's card added or updated), ready for `hf upload`.
// Every link on the card is set here; the card's own text is checked and kept as plain text (the shelf escapes it).
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const IN = path.resolve(arg('in', 'version-in')), OUT = path.resolve(arg('out', 'site'));
const SITE = (arg('site', 'https://remifabre-microduckventure-versions.static.hf.space/')).replace(/\/?$/, '/');
const AUTHOR = arg('author', ''), ISSUE = arg('issue', ''), BRANCH = arg('branch', ''), COMMIT = arg('commit', '');
const PR = arg('pr', '');
// --shared-keys <file>: a JSON list of the stored names that are settings, shared by the official game and every
// version (main's src/core/settings.js, SHARED_KEYS); progress stays per version
const die = (m) => { console.error('publish: ' + m); process.exit(1); };
let SHARED = [];
if (arg('shared-keys', '')) { try { SHARED = JSON.parse(readFileSync(arg('shared-keys'), 'utf8')); } catch (e) { die('the shared keys file is not valid JSON'); }
  if (!Array.isArray(SHARED) || SHARED.length > 64 || !SHARED.every((k) => typeof k === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(k))) die('bad shared keys'); }
// what Auto learnt about this device stays per version: versions differ in load, so a heavy one must not make every
// other version start with sparse scenery (the Graphics choice itself, music and sounds stay shared)
SHARED = SHARED.filter((k) => k !== 'duckventure.auto.v1');

// ---- the card
let card;
try { card = JSON.parse(readFileSync(path.join(IN, 'card.json'), 'utf8')); } catch (e) { die('card.json is not valid JSON: ' + e.message); }
if (!card || typeof card !== 'object' || Array.isArray(card)) die('card.json must be an object');
const clean = (s) => String(s).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
function text(k, max, need) {
  const v = card[k];
  if (v === undefined || v === null || v === '') { if (need) die(`the card needs "${k}"`); return undefined; }
  if (typeof v !== 'string') die(`"${k}" must be text`);
  const s = clean(v);
  if (s.length > max) die(`"${k}" is longer than ${max} characters`);
  return s;
}
const slug = String(card.slug || '').trim() || path.basename(String(arg('card-name', '')), '.json');
if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug) || slug === 'main') die(`the slug "${slug}" must be 3 to 40 lowercase letters, digits or dashes`);
const name = text('name', 60, true), line = text('line', 120, true);
const changes = card.changes === undefined ? [] : card.changes;
if (!Array.isArray(changes) || changes.length > 8 || changes.some((c) => typeof c !== 'string' || clean(c).length > 160)) die('"changes" must be at most 8 lines of 160 characters');
if (!/^[A-Za-z0-9-]{1,39}$/.test(AUTHOR)) die('no author login');
if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(issues|pull)\/\d+$/.test(ISSUE)) die('no issue or pull request link');
if (PR && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(PR)) die('bad pull request link');
if (!/^[0-9a-f]{7,40}$/.test(COMMIT)) die('no commit');

// ---- the page
const page = path.join(IN, 'index.html');
if (!existsSync(page)) die('no built page');
const size = statSync(page).size;
if (size > 2.2e6) die(`the page is ${size} bytes, over the 2 MB limit`);
let html = readFileSync(page, 'utf8');
if (!/<html[^>]*>/.test(html) || !/<\/body>/.test(html)) die('the page is not a whole HTML document');

// ---- the live list
let list;
try {
  const r = await fetch(SITE + 'versions.json', { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  list = await r.json();
} catch (e) { die('cannot read the live versions.json: ' + e.message); }
if (!list || !Array.isArray(list.versions)) die('the live versions.json has no versions list');
const old = list.versions.find((v) => v.slug === slug);
if (old && old.source !== 'github') die(`the slug "${slug}" belongs to a version made outside GitHub: pick another name`);
if (old && old.issue && old.issue !== ISSUE) die(`the slug "${slug}" is already used by ${old.issue}: pick another name`);

// ---- what a version page gets: its own saves, its name, the shelf and the version badge
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const keep = `<script>/* a player version: its saves are kept apart from the other versions' and the official game's; the settings (SHARED) are shared */(()=>{try{const P='duckventure.',V='duckventure.v.${slug}.',K=new Set(${JSON.stringify(SHARED)}),S=Storage.prototype;for(const f of['getItem','setItem','removeItem']){const o=S[f];S[f]=function(k,...a){if(typeof k==='string'&&k.startsWith(P)&&!k.startsWith('duckventure.v.')&&!K.has(k))k=V+k.slice(P.length);return o.call(this,k,...a)}}}catch(e){}})()</script>`;
const shelf = `<script src="../../shelf.js" data-list="../../versions.json" data-current="${slug}" data-badge></script>`;
html = html.replace(/<html([^>]*)>/, (m, a) => `<html${a.replace(/\sdata-version="[^"]*"/, '')} data-version="${slug}">`);
html = /<title>[^<]*<\/title>/.test(html)
  ? html.replace(/<title>[^<]*<\/title>/, `<title>${esc(name)} · a MicroDuckventure version</title>`)
  : html.replace(/<head([^>]*)>/, `<head$1><title>${esc(name)} · a MicroDuckventure version</title>`);
// the page policy and the saves script go FIRST in the file, before anything of the version's own (which could hide a
// later insertion inside a comment): the version's code cannot call out (only its own site and the play-data
// collectors), post a form, open a frame or change the base address; a link the player clicks still works
const CSP = "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; "
  + "connect-src 'self' https://remifabre-microduckventure-ingest.hf.space https://remifabre-microduckventure-ingest-2.hf.space; "
  + "form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'";
html = `<!DOCTYPE html>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">\n${keep}\n` + html.replace(/^\uFEFF?\s*<!DOCTYPE[^>]*>/i, '');
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + shelf + '\n' + html.slice(at);

// ---- pictures: JPEG only, at most 3, at most 200 KB each
const pictures = [];
for (const n of [1, 2, 3]) {
  const f = path.join(IN, `${n}.jpg`);
  if (!existsSync(f)) continue;
  const b = readFileSync(f);
  if (b.length > 200e3 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) { console.warn(`publish: picture ${n} skipped (not a JPEG under 200 KB)`); continue; }
  mkdirSync(path.join(OUT, 'media', slug), { recursive: true });
  writeFileSync(path.join(OUT, 'media', slug, `${pictures.length + 1}.jpg`), b);
  pictures.push(`media/${slug}/${pictures.length + 1}.jpg`);
}

// ---- built on: main, or another version that came from GitHub
const BASE_COMMIT = arg('base-commit', ''), BASE_DATE = arg('base-date', '');   // main's commit the version started from
if (BASE_COMMIT && !/^[0-9a-f]{7,40}$/.test(BASE_COMMIT)) die('bad base commit');
if (BASE_DATE && isNaN(Date.parse(BASE_DATE))) die('bad base date');
let base = { slug: 'main', name: 'MicroDuckventure', build: new Date(BASE_DATE || Date.now()).toISOString().slice(0, 16) + 'Z', ...(BASE_COMMIT ? { commit: BASE_COMMIT.slice(0, 7) } : {}) };
if (card.base && card.base !== 'main') {
  const b = list.versions.find((v) => v.slug === String(card.base));
  if (!b) die(`"base" names a version that is not on the shelf: ${String(card.base).slice(0, 40)}`);
  base = { slug: b.slug, name: b.name, author: b.author, commit: b.commit };
}

const today = new Date().toISOString().slice(0, 10);
const entry = {
  slug, name, author: AUTHOR, line,
  pictures, marks: ['Passed the quick check', ...(pictures.length ? [] : ['Picture coming'])],
  text: text('text', 600), try: text('try', 300), changes: changes.map(clean),
  tested: `${today}: the quick check on GitHub (build, size, nothing private, no network, Chromium, Firefox and WebKit, saves, walking, a phone)`,
  base, made: old ? old.made : today, updated: today, commit: COMMIT.slice(0, 7), href: `v/${slug}/`,
  source: 'github', issue: ISSUE, branch: BRANCH,
  votes: { like: old?.votes?.like || 0, official: old?.votes?.official || 0, ...(PR || old?.votes?.thread ? { thread: PR || old.votes.thread } : {}) },
};
for (const k of Object.keys(entry)) if (entry[k] === undefined) delete entry[k];
list.versions = old ? list.versions.map((v) => (v.slug === slug ? entry : v)) : [...list.versions, entry];
list.serial = Date.now();

mkdirSync(path.join(OUT, 'v', slug), { recursive: true });
writeFileSync(path.join(OUT, 'v', slug, 'index.html'), html);
writeFileSync(path.join(OUT, 'v', slug, 'version.txt'), new Date().toISOString().slice(0, 16) + '\n');
writeFileSync(path.join(OUT, 'versions.json'), JSON.stringify(list, null, 1) + '\n');
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `slug=${slug}\nname=${name}\nline=${line}\n`);
console.log(`publish: ${slug} ready (${size} bytes, ${pictures.length} pictures, ${old ? 'updated' : 'new'})`);

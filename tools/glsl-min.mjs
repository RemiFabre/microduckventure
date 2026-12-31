// Shrinks the shaders written in our own sources before esbuild bundles them: every template literal tagged
// /* glsl */ loses its comments, its indentation, its blank lines and its runs of spaces. Line breaks stay (the
// preprocessor needs them) and nothing else in the code is touched. Comments inside GLSL template strings would
// otherwise ship as written, so this also keeps them out of the public page.
// Safe by construction, or skipped: a literal is left exactly as written when its text holds a backslash, when a
// comment would swallow an interpolation, or when its GLSL tokens before and after differ in any way.
// Used by tools/build.mjs for minified builds (not --dev).
import { readFileSync } from 'node:fs';

const TAG = /\/\*\s*glsl\s*\*\/\s*`/g;

// from the index just after an opening backtick, return { quasis: [raw...], exprs: [src...], end } (end = index after
// the closing backtick), or null when it can't be read with certainty
function readTemplate(s, i) {
  const quasis = [], exprs = []; let q = '';
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { q += c + s[i + 1]; i++; continue; }
    if (c === '`') { quasis.push(q); return { quasis, exprs, end: i + 1 }; }
    if (c === '$' && s[i + 1] === '{') {
      quasis.push(q); q = '';
      const e = readExpr(s, i + 2); if (!e) return null;
      exprs.push(s.slice(i + 2, e - 1)); i = e - 1; continue;
    }
    q += c;
  }
  return null;
}
// from just inside ${, return the index after the matching }, skipping strings and nested templates
function readExpr(s, i) {
  let depth = 1;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === "'" || c === '"') { const j = skipString(s, i); if (j < 0) return 0; i = j - 1; continue; }
    if (c === '`') { const t = readTemplate(s, i + 1); if (!t) return 0; i = t.end - 1; continue; }
    if (c === '/' && (s[i + 1] === '/' || s[i + 1] === '*')) return 0; // a comment inside an interpolation: don't guess
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i + 1;
  }
  return 0;
}
function skipString(s, i) {
  const q = s[i];
  for (i++; i < s.length; i++) { if (s[i] === '\\') { i++; continue; } if (s[i] === q) return i + 1; if (s[i] === '\n') return -1; }
  return -1;
}

// GLSL has no string literals, so comments are found by a plain scan
function stripComments(t) {
  let o = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '/' && t[i + 1] === '*') { const j = t.indexOf('*/', i + 2); if (j < 0) return null; o += ' '; i = j + 1; continue; }
    if (t[i] === '/' && t[i + 1] === '/') { const j = t.indexOf('\n', i); if (j < 0) { i = t.length; continue; } i = j - 1; continue; }
    o += t[i];
  }
  return o;
}
const tokens = (t) => t.split(/(\u0001\d+\u0001|[^\w.\u0001]|\s+)/).filter((x) => x && !/^\s+$/.test(x)).join(' ');

function minify(quasis) {
  if (quasis.some((q) => q.includes('\\'))) return null;
  const joined = quasis.map((q, k) => (k ? `\u0001${k - 1}\u0001` : '') + q).join('');
  const bare = stripComments(joined); if (bare == null) return null;
  const small = bare.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
  // every interpolation still there, once, in order; and the same GLSL tokens as before
  const marks = [...small.matchAll(/\u0001(\d+)\u0001/g)].map((m) => +m[1]);
  if (marks.length !== quasis.length - 1 || marks.some((m, k) => m !== k)) return null;
  if (tokens(small) !== tokens(bare)) return null;
  // the ends keep a break or a space when they had one (a literal may be joined to other text, a directive must
  // still start its own line)
  const edge = (w) => (w.includes('\n') ? '\n' : w ? ' ' : '');
  const lead = edge(bare.match(/^\s*/)[0]), trail = edge(bare.match(/\s*$/)[0]);
  const parts = (lead + small + trail).split(/\u0001\d+\u0001/);
  return parts.length === quasis.length ? parts : null;
}

export function minifyGlslSource(src, stats) {
  let out = '', last = 0;
  TAG.lastIndex = 0;
  for (let m; (m = TAG.exec(src)); ) {
    const start = m.index + m[0].length; // just after the backtick
    const t = readTemplate(src, start);
    if (!t) { stats.skipped++; continue; }
    const parts = minify(t.quasis);
    if (!parts) { stats.skipped++; TAG.lastIndex = t.end; continue; }
    let lit = parts[0];
    for (let k = 0; k < t.exprs.length; k++) lit += '${' + t.exprs[k] + '}' + parts[k + 1];
    out += src.slice(last, start) + lit + '`';
    stats.before += t.end - start; stats.after += lit.length + 1; stats.done++;
    last = t.end; TAG.lastIndex = t.end;
  }
  return out + src.slice(last);
}

// esbuild plugin: our own sources only (three.js keeps its chunks as written)
export function glslMinPlugin(stats = { done: 0, skipped: 0, before: 0, after: 0 }) {
  return {
    plugin: {
    name: 'glsl-min',
    setup(b) {
      b.onLoad({ filter: /[\\/]src[\\/].*\.js$/ }, (a) => {
        const src = readFileSync(a.path, 'utf8');
        if (!src.includes('glsl')) return undefined;
        return { contents: minifyGlslSource(src, stats), loader: 'js' };
      });
    },
    },
    stats,
  };
}

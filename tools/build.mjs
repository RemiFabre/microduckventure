import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';
import { glslMinPlugin } from './glsl-min.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
const oi = process.argv.indexOf('--out');
const out = oi > 0 ? path.resolve(process.argv[oi + 1]) : path.join(root, 'dist', dev ? 'dev.html' : 'index.html');
mkdirSync(path.join(root, 'dist'), { recursive: true });

const pack = !dev && !process.argv.includes('--no-pack');
const pli = process.argv.indexOf('--plain'), plainOut = pli > 0 ? path.resolve(process.argv[pli + 1]) : null;
const petting = process.argv.includes('--room') && existsSync(path.join(root, 'src/petting/index.js')) ? './src/petting/index.js' : './src/room_placeholder.js';

const glsl = !dev && !process.argv.includes('--no-glsl-min') ? glslMinPlugin() : null;
const res = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2022', 'safari15'], // (safari15: three.js's class static blocks, which Safari parses only from 16.4, become plain assignments)
  minify: !dev,
  legalComments: 'none',
  loader: { '.glb': 'binary', '.glsl': 'text' },
  // packed builds keep the duck's mesh gzipped (src/duck/duck.js inflates it when it starts with gzip's magic bytes)
  // minified builds also shrink our own shaders (tools/glsl-min.mjs: comments and indentation out, nothing else)
  plugins: [...(glsl ? [glsl.plugin] : []),
    ...(pack ? [{ name: 'gz-glb', setup(b) { b.onLoad({ filter: /\.glb$/ }, (a) => ({ contents: gzipSync(readFileSync(a.path), { level: 9 }), loader: 'binary' })); } }] : [])],
  alias: { '#petting': path.join(root, petting) },
  define: { DEV: JSON.stringify(dev), BUILD_TIME: JSON.stringify(process.env.BUILD_TIME || new Date().toISOString()), TALK: JSON.stringify(process.env.TALK_LINK || '') },
  logLevel: 'warning',
});
let js = res.outputFiles[0].text;
js = js.replace(/<\/script/gi, '<\\/script');
const tpl = readFileSync(path.join(root, 'src/template.html'), 'utf8');
const plain = tpl.replace('/*SCRIPT*/', () => js);
if (plainOut) writeFileSync(plainOut, plain);
let html = plain;
if (pack) {
  const b64 = gzipSync(Buffer.from(res.outputFiles[0].text), { level: 9 }).toString('base64');
  const inflater = (await transform(readFileSync(path.join(root, 'src/core/gunzip.js'), 'utf8')
    .replace('export function gunzip(', 'globalThis.__gunzip=function('), { minify: true, format: 'iife' })).code.trim();
  const unpack = `${inflater}(async()=>{try{const b=atob("${b64}"),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);` +
    `const t=typeof DecompressionStream=="function"?await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).text():new TextDecoder().decode(__gunzip(u));(0,eval)(t)}` +
    `catch(e){console.error(e);const s=document.getElementById("status");if(s)s.textContent="This game needs a newer browser: iOS 15 or later, or a recent Chrome or Firefox"}})()`;
  html = tpl.replace('/*SCRIPT*/', () => unpack);
}
writeFileSync(out, html);
const gz = gzipSync(Buffer.from(html), { level: 9 }).length;
if (glsl) { const g = glsl.stats; console.log(`shaders: ${g.done} shrunk (${(g.before / 1024).toFixed(0)} -> ${(g.after / 1024).toFixed(0)} kB), ${g.skipped} left as written`); }
console.log(`${path.relative(root, out)}: ${(html.length / 1024).toFixed(0)} kB, ${(gz / 1024).toFixed(0)} kB gzipped${dev ? ' (dev)' : ''}`);
// the page's weight: the main game's page stays under 1,990,000 bytes. Over that, a warning; with --max-bytes N (the main
// game's release build: --max-bytes 1990000) the build fails instead (exit 1), the page written but not to be pushed.
// Player versions may weigh up to 3 MB: their builder passes its own cap, or none and only reads the warning.
{ const bytes = Buffer.byteLength(html), mi = process.argv.indexOf('--max-bytes'), cap = mi > 0 ? Number(process.argv[mi + 1]) : 1990000;
  if (!dev && Number.isFinite(cap) && bytes > cap) { console.error(`SIZE: ${bytes} bytes, ${bytes - cap} over the cap of ${cap}`); if (mi > 0) process.exit(1); }
  else if (!dev && mi > 0) console.log(`size: ${bytes} bytes, ${cap - bytes} under the cap of ${cap}`); }

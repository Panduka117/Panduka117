// =====================================================================
//  build-standalone.mjs
// ---------------------------------------------------------------------
//  Packs the whole game into a SINGLE .html file with no external files
//  of any kind, so it can be opened straight from a tablet, emailed,
//  put on a USB stick, or published as a web page.
//
//  Run it with:  npm run build:standalone
// =====================================================================
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const OUT_DIR = 'standalone';

// 1. Find the JavaScript bundle Vite produced.
const assets = readdirSync(join(DIST, 'assets'));
const jsFile = assets.find(f => f.endsWith('.js'));
if (!jsFile) throw new Error('No JS bundle in dist/assets — run `npm run build` first.');

const js = readFileSync(join(DIST, 'assets', jsFile), 'utf8');
let html = readFileSync(join(DIST, 'index.html'), 'utf8');

// 2. Replace the <script src="..."> tag with the code itself.
//
// The bundle can legitimately contain the text "</script>" inside a
// string literal. If it did, the browser would end the script tag
// early and the page would break, so we split that sequence apart.
// The two halves are re-joined by the JavaScript parser, not the HTML
// parser, so the code still runs exactly as written.
const safeJs = js.replace(/<\/script>/gi, '<\\/script>');

html = html.replace(
  /<script[^>]*src="[^"]*"[^>]*><\/script>/,
  `<script type="module">\n${safeJs}\n</script>`
);

// 3. Swap the Google Fonts <link> for the embedded font data, so the
//    file renders identically with no internet connection.
if (existsSync('src/fonts.inline.css')) {
  const fontCss = readFileSync('src/fonts.inline.css', 'utf8');
  html = html
    .replace(/<link rel="preconnect"[^>]*>\s*/g, '')
    .replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>/,
             `<style>\n${fontCss}\n</style>`);
} else {
  console.warn('WARNING: src/fonts.inline.css missing — run `npm run fonts` first.');
}

if (html.includes('fonts.googleapis.com') || html.includes('fonts.gstatic.com')) {
  throw new Error('Fonts are still linked externally — not offline-capable.');
}

if (html.includes('assets/')) {
  throw new Error('Something still references an external asset — not standalone.');
}

mkdirSync(OUT_DIR, { recursive: true });
const out = join(OUT_DIR, 'exile-protocol.html');
writeFileSync(out, html);

const mb = (Buffer.byteLength(html) / 1024 / 1024).toFixed(2);
console.log(`Wrote ${out}  (${mb} MB, fully self-contained)`);

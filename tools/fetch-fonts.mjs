// =====================================================================
//  fetch-fonts.mjs
// ---------------------------------------------------------------------
//  Downloads the two Google Fonts and rewrites them into a CSS file
//  where the font data is embedded directly, as base64 text.
//
//  WHY: the standalone build is a single .html file meant to be opened
//  on a tablet. If the fonts were still linked to Google, the game
//  would silently fall back to a system typeface any time the tablet
//  was offline or on hotel wifi. Embedding them means the file looks
//  identical everywhere, forever, with no network at all.
//
//  Only the `latin` subset is kept — the full family includes Thai,
//  Vietnamese and Cyrillic ranges this game never uses.
//
//  Run it with:  npm run fonts
// =====================================================================
import { writeFileSync } from 'node:fs';

const CSS_URL = 'https://fonts.googleapis.com/css2'
  + '?family=Chakra+Petch:wght@300;500;600'
  + '&family=IBM+Plex+Mono:wght@400;500&display=swap';

// Google serves different files depending on the browser. Asking as a
// modern desktop Chrome gets us compact woff2 files.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
         + '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const css = await (await fetch(CSS_URL, { headers: { 'User-Agent': UA } })).text();

// Split into "/* subset */ @font-face {...}" chunks and keep only latin.
const blocks = css.split('/*').map(b => '/*' + b).filter(b => b.includes('@font-face'));
const latin = blocks.filter(b => /^\/\*\s*latin\s*\*\//.test(b.trim()));

if (!latin.length) throw new Error('No latin subset found in the font CSS.');

let out = '/* Fonts embedded at build time by tools/fetch-fonts.mjs.\n'
        + '   Chakra Petch and IBM Plex Mono, latin subset, SIL Open Font License 1.1. */\n';

for (const block of latin) {
  const url = block.match(/url\((https:\/\/fonts\.gstatic\.com[^)]+)\)/)?.[1];
  if (!url) continue;
  const buf = Buffer.from(await (await fetch(url, { headers: { 'User-Agent': UA } })).arrayBuffer());
  const dataUri = `data:font/woff2;base64,${buf.toString('base64')}`;
  out += block
    .replace(/url\(https:\/\/fonts\.gstatic\.com[^)]+\)/, `url(${dataUri})`)
    // The unicode-range only mattered for picking a subset; drop it so
    // the browser never tries to look for a range we did not include.
    .replace(/\s*unicode-range:[^;]+;/, '')
    .trim() + '\n';
}

writeFileSync('src/fonts.inline.css', out);
console.log(`Embedded ${latin.length} font files -> src/fonts.inline.css`
          + ` (${(Buffer.byteLength(out)/1024).toFixed(0)} KB)`);

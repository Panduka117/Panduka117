// =====================================================================
//  build-artifact.mjs
// ---------------------------------------------------------------------
//  Converts the standalone single-file build into the body-only form
//  that a hosted Artifact page expects: the host supplies the
//  <!doctype>, <html>, <head> and <body> wrapper itself, so this file
//  must contain only what goes *inside* them.
// =====================================================================
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const src = readFileSync('standalone/exile-protocol.html', 'utf8');

// Pull out the contents of <head> and <body> and concatenate them.
const head = src.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '';
const body = src.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? '';

let out = (head + '\n' + body)
  // charset and viewport are the host page's job, not ours
  .replace(/<meta charset[^>]*>\s*/gi, '')
  .replace(/^\s*[\r\n]/gm, '\n')
  // The hosted page is named in a gallery alongside other artifacts, so
  // it gets the game's name on its own rather than a name plus a
  // description of what build it is.
  .replace(/<title>[\s\S]*?<\/title>/i, '<title>Exile Protocol</title>')
  .trim();

// Safety: the host wrapper must not be duplicated.
for (const tag of ['<!DOCTYPE', '<html', '<head', '<body']) {
  if (out.toLowerCase().includes(tag.toLowerCase())) {
    throw new Error(`Artifact body still contains ${tag} — the host adds that.`);
  }
}
if (!/<title>/i.test(out)) throw new Error('Artifact is missing its <title>.');

mkdirSync('standalone', { recursive: true });
writeFileSync('standalone/artifact.html', out);
console.log(`Wrote standalone/artifact.html (${(Buffer.byteLength(out)/1024/1024).toFixed(2)} MB)`);

#!/usr/bin/env node
/* Start a new sound engine: node tools/new-engine.mjs <id> "<Name>"
   Writes src/core/engines/<id>.js and src/dsp/engines/<id>.voices.js from the working template, and adds them everywhere they are
   loaded (index.html, the worklet, the render worker). Then: npm run engines. Rules: docs/BUILDING-ENGINES.md. */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2], name = process.argv[3] || (id ? id[0].toUpperCase() + id.slice(1) : '');
if (!id || !/^[a-z][a-z0-9]*$/.test(id) || id === 'cube') { console.error('usage: node tools/new-engine.mjs <id, lowercase letters and digits> "<Name>"'); process.exit(1); }
const coreFile = join(root, 'src/core/engines', `${id}.js`), voiceFile = join(root, 'src/dsp/engines', `${id}.voices.js`);
if (existsSync(coreFile)) { console.error(`${coreFile} already exists`); process.exit(1); }

// the next free index and kind: read from what has been written, so two engines cannot be given one
const dir = join(root, 'src/core/engines');
const others = existsSync(dir) ? readdirSync(dir).map((f) => readFileSync(join(dir, f), 'utf8')) : [];
const nums = (re) => others.map((t) => +(t.match(re) || [])[1]).filter(Boolean);
const index = Math.max(1, ...nums(/index:\s*(\d+)/)) + 1, kind = Math.max(31, ...nums(/const KIND = (\d+)/)) + 1;
if (index > 63 || kind > 63) { console.error('no free index or kind left'); process.exit(1); }
const code = (id.replace(/[^a-z]/g, '') + 'xx').slice(0, 1) + String.fromCharCode(97 + (index % 26));

const fill = (t) => t.replaceAll('__ID__', id).replaceAll('__NAME__', name).replaceAll('__INDEX__', index).replaceAll('__KIND__', kind).replaceAll('__C__', code);
mkdirSync(dirname(coreFile), { recursive: true }); mkdirSync(dirname(voiceFile), { recursive: true });
writeFileSync(coreFile, fill(readFileSync(join(root, 'tools/engine-template/engine.core.js'), 'utf8')));
writeFileSync(voiceFile, fill(readFileSync(join(root, 'tools/engine-template/engine.voices.js'), 'utf8')));

function insertAfter(file, marker, line) {
  const p = join(root, file), t = readFileSync(p, 'utf8');
  if (!t.includes(marker)) throw new Error(`${file}: cannot find "${marker}"`);
  writeFileSync(p, t.replace(marker, `${marker}\n${line}`));
}
insertAfter('index.html', '<!-- ENGINES: voices -->', `    <script src="src/dsp/engines/${id}.voices.js" onerror="SIGIL_FAIL(this)"></script>`);
insertAfter('index.html', '<!-- ENGINES: core -->', `    <script src="src/core/engines/${id}.js" onerror="SIGIL_FAIL(this)"></script>`);
insertAfter('src/dsp/sigil-worklet.js', '// ENGINES: voices', `   import './engines/${id}.voices.js';`);
const w = join(root, 'src/dsp/sigil-render.worker.js'), wt = readFileSync(w, 'utf8');
writeFileSync(w, wt.replace("/* ENGINES: voices */", `'engines/${id}.voices.js', /* ENGINES: voices */`));
console.log(`engine "${id}": index ${index}, kind ${kind}\n  ${coreFile}\n  ${voiceFile}\nloaded from index.html, the worklet and the render worker.\nNext: npm run engines, then docs/BUILDING-ENGINES.md.`);

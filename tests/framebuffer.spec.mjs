/* ══════════════════════════════════════════════════════════════════════════
   FRAMEBUFFER SPEC — the retro way of drawing (06d). No browser, no dependencies.

     node tests/framebuffer.spec.mjs

   What it defends
     1. A PIXEL IS ON OR OFF. A line writes only its own colour, or black: no antialiasing, nothing in between.
     2. ALL ITS PIXELS ARE THERE. A line reaches its ends and has no holes; faint light is a dim line, whole.
     3. IT CANNOT WANDER. Off-screen coordinates, NaN and huge shapes neither throw nor write out of bounds.
     4. DITHER is between near levels, idempotent, and the same every time.
     5. IT IS THE SAME EVERY TIME: no clock, no dice.
     6. THE LADDER (06c) only ever divides the screen by whole numbers: the source says so.
   ══════════════════════════════════════════════════════════════════════════ */
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sandbox = { console };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
const ctx = createContext(sandbox);
runInContext(readFileSync(join(root, 'src/core/06d-framebuffer.js'), 'utf8'), ctx, { filename: '06d' });
const J = (c) => JSON.parse(runInContext(`JSON.stringify(${c})`, ctx));
let pass = 0, fail = 0;
const ok = (cond, label, detail) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.error(`  ✗ ${label}${detail ? `\n      ${detail}` : ''}`); } };
function group(name, fn) { console.log(`\n${name}`); try { fn(); } catch (e) { ok(false, `${name}: threw`, String((e && e.stack) || e)); } }

runInContext(`
  globalThis.pen = (W = 64, H = 48) => { const p = new Framebuffer.Pen(); p.resize(W, H); p.clear('#000'); return p; };
  globalThis.at = (p, x, y) => p.buf[y * p.W + x];
  globalThis.colours = (p) => [...new Set(p.buf)].map((v) => v >>> 0);
  globalThis.lit = (p) => { let n = 0; for (const v of p.buf) if ((v & 0xffffff) !== 0) n++; return n; };
  globalThis.nameOf = (p) => { let h = 2166136261; for (const v of p.buf) h = Math.imul(h ^ v, 16777619); return h >>> 0; };
`, ctx);

group('§1 · a pixel is on or off', () => {
  const r = J(`(() => { const p = pen(); p.globalCompositeOperation = 'source-over'; p.strokeStyle = 'rgb(200,100,50)'; p.lineWidth = 1; p.beginPath(); p.moveTo(3.2, 4.7); p.lineTo(59.1, 41.3); p.stroke(); return colours(p).length; })()`);
  ok(r === 2, 'a line writes its colour and nothing else, on black');
  const t = J(`(() => { const p = pen(); p.globalCompositeOperation = 'source-over'; p.fillStyle = 'rgb(9,9,9)'; p.beginPath(); p.moveTo(10, 10); p.lineTo(40, 12); p.lineTo(20, 40); p.closePath(); p.fill(); return colours(p).length; })()`);
  ok(t === 2, 'an opaque fill has a hard edge');
});

group('§2 · a line is whole', () => {
  const r = J(`(() => { const p = pen(); p.globalCompositeOperation = 'source-over'; p.strokeStyle = '#fff'; p.lineWidth = 1; p.beginPath(); p.moveTo(2, 7); p.lineTo(61, 7); p.stroke(); let n = 0; for (let x = 2; x <= 61; x++) if ((at(p, x, 7) & 0xffffff) === 0xffffff) n++; return n; })()`);
  ok(r === 60, 'it reaches both its ends, with no holes');
  const f = J(`(() => { const p = pen(); p.globalCompositeOperation = 'lighter'; p.strokeStyle = 'rgba(255,255,255,0.25)'; p.lineWidth = 1; p.beginPath(); p.moveTo(2, 7); p.lineTo(61, 7); p.stroke(); const vals = []; for (let x = 2; x <= 61; x++) vals.push(at(p, x, 7) & 255); return { min: Math.min(...vals), max: Math.max(...vals) }; })()`);
  ok(f.min === f.max && f.min > 40 && f.min < 80, `faint light is a dim line, not a dotted one (all at ${f.min})`);
  const s = J(`(() => { const p = pen(); p.globalCompositeOperation = 'lighter'; p.strokeStyle = 'rgb(200,200,200)'; p.lineWidth = 1; p.beginPath(); p.moveTo(0, 5); p.lineTo(63, 5); p.moveTo(9, 0); p.lineTo(9, 47); p.stroke(); return at(p, 9, 5) & 255; })()`);
  ok(s === 255, 'light adds, and saturates where it crosses');
  const g = J(`(() => { const p = pen(); p.globalCompositeOperation = 'lighter'; p.fillStyle = 'rgba(255,255,255,0.3)'; p.fillRect(0, 0, 64, 48); const v = new Set(); for (const q of p.buf) v.add(q & 255); return [...v].sort((a, b) => a - b); })()`);
  ok(g.length === 2 && g[1] - g[0] === 16, `a faint area is grain between two near levels, not holes (${g.join(', ')})`);
});

group('§3 · it cannot wander', () => {
  const r = J(`(() => { const p = pen(), len = p.buf.length; p.globalCompositeOperation = 'lighter'; p.strokeStyle = '#fff'; p.fillStyle = '#fff'; p.lineWidth = 9;
    p.beginPath(); p.moveTo(-5000, -5000); p.lineTo(5000, 5000); p.moveTo(NaN, 3); p.lineTo(4, NaN); p.moveTo(Infinity, 0); p.lineTo(0, Infinity); p.stroke();
    p.beginPath(); p.moveTo(-1e6, -1e6); p.lineTo(1e6, -1e6); p.lineTo(0, 1e6); p.closePath(); p.fill();
    p.beginPath(); p.arc(1e5, 1e5, 1e5, 0, 7); p.stroke(); p.fill(); p.fillRect(-100, -100, 1000, 1000); p.outside(5, 5, 3, 4, '#123'); p.plate(1000, 1000, 50, 0.8); p.plate(5, 5, 500, 0.5);
    return p.buf.length === len; })()`);
  ok(r, 'off-screen, NaN and enormous shapes neither throw nor overrun');
  const u = J(`(() => { const p = pen(); p.save(); p.save(); p.restore(); p.restore(); p.restore(); p.setLineDash([1, 2]); p.setLineDash([]); p.clearRect(0, 0, 4, 4); const g = p.createRadialGradient(0, 0, 0, 1, 1, 1); g.addColorStop(0.5, 'rgba(1,2,3,0.5)'); p.fillStyle = g; p.fillRect(0, 0, 3, 3); return true; })()`);
  ok(u, 'the rest of the interface the drawing code uses is there');
});

group('§4 · dither', () => {
  const r = J(`(() => { const W = 32, H = 32, a = new Uint32Array(W * H); for (let i = 0; i < a.length; i++) { const v = (i * 7) % 256; a[i] = (0xff000000 | (v << 16) | (v << 8) | v) >>> 0; }
    const b = Framebuffer.dither(a.slice(), W, H, 10), c = Framebuffer.dither(b.slice(), W, H, 10); let same = true, far = 0; const lv = new Set();
    for (let i = 0; i < a.length; i++) { if (b[i] !== c[i]) same = false; const d = Math.abs((a[i] & 255) - (b[i] & 255)); if (d > far) far = d; lv.add(b[i] & 255); } return { same, far, levels: lv.size, bl: (Framebuffer.dither(new Uint32Array([0xff000000]), 1, 1, 10)[0] & 0xffffff) === 0 }; })()`);
  ok(r.same, 'twice over is the same as once: stale lines of an interlaced scene stay as they were');
  ok(r.far <= 29, `no pixel moves further than one level (${r.far})`);
  ok(r.levels <= 10, `there are as many levels as asked (${r.levels})`);
  ok(r.bl, 'black stays black');
});

group('§5 · the same every time', () => {
  runInContext(`Math.random = () => { throw new Error('dice'); }; Date.now = () => { throw new Error('clock'); };`, ctx);
  const r = J(`(() => { const draw = () => { const p = pen(128, 96); p.globalCompositeOperation = 'lighter'; p.strokeStyle = 'rgba(200,100,50,0.5)'; p.fillStyle = 'rgba(10,200,99,0.2)'; p.setTransform(0.5, 0, 0, 0.5, 0, 0); p.translate(40, 30); p.rotate(0.4); p.beginPath(); p.arc(60, 40, 50, 0, 6); p.closePath(); p.fill(); p.lineWidth = 3; p.stroke(); return nameOf(p); }; return draw() === draw(); })()`);
  ok(r, 'the same drawing is the same pixels, with no clock and no dice');
  const src = readFileSync(join(root, 'src/core/06d-framebuffer.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ok(!/Math\.random|performance\.|Date\./.test(src), 'and the source has neither');
});

group('§6 · only whole pixels', () => {
  const stage = readFileSync(join(root, 'src/core/06c-stage.js'), 'utf8'), rend = readFileSync(join(root, 'src/core/07-renderer.js'), 'utf8');
  ok(!/\bs: 0\.\d/.test(stage), 'the governor has no fractional resolution steps left');
  ok(/const d = this\.retro \? Math\.max\(1, Math\.round\(H \/ this\.retro\)\)/.test(rend), 'the canvas is a whole division of the screen');
  ok(/imageRendering = d > 1 \? 'pixelated'/.test(rend), 'and shown without smoothing');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

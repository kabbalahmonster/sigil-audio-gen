#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════
   AUDIO BENCH — what each engine costs the audio thread, on this machine.

     npm run audio-bench                every engine, cold and hot
     npm run audio-bench -- --engine x  one

   Reports, per engine: a block's time cold (its first bars, with the understudy having rehearsed first, as on the stage) and hot,
   against what a block has to spend. Use it while building an engine: "hot %" is what you can compare; under 40% on a slow laptop is
   comfortable, and a governor takes voices away near 72%.
   ══════════════════════════════════════════════════════════════════════════ */
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = globalThis;
const html = readFileSync(join(root, 'index.html'), 'utf8');
for (const [, f] of html.matchAll(/<script src="(src\/(?:core|dsp)\/[^"]+)"/g)) if (!/06-engine|06c-stage|06d-framebuffer|07-renderer|08-app|05o-visions/.test(f)) runInThisContext(readFileSync(join(root, f), 'utf8'), { filename: f });
const only = process.argv.includes('--engine') ? process.argv[process.argv.indexOf('--engine') + 1] : null;
const SR = 48000, budget = (128 / SR) * 1000, L = new Float32Array(128), R = new Float32Array(128);
const WORD = 'TSMYWLFNHBK';
function bench(over) {
  const sig = buildSigil(WORD), song = composeSong(sig); Groove.apply(song, sig, {});
  const spec = SigilPlan.defaultSpec(sig, song); Object.assign(spec.P, { evolve: 0.8 }, over);
  const p = SigilPlan.compile(song, sig, { spec, lens: false, flow: true }), a = p.auto;
  const plan = { type: 'plan', events: p.events, count: p.count, sections: p.sections, nSec: p.nSec, total: p.total, bpm: 60 / song.spb, passes: 0, loop: p.loop, inst: p.inst, auto: { n: a.n, step: a.step, len: a.len, lanes: a.lanes, curves: a.curves, sets: a.sets, evo: a.evo } };
  const c = new SigilDSP.Core(SR, { warm: false }), u = new SigilDSP.Understudy(SR);
  c.command(plan); u.hear(plan, false);
  if (p.ev) { c.command({ type: 'evo', ev: Evolve.message(p.ev) }); u.hear({ type: 'evo', ev: Evolve.message(p.ev) }, false); }
  c.command({ type: 'params', motion: 1, evolve: 0.8 });
  while (u.active) u.rehearse();
  c.command({ type: 'play', beat: song.total * 0.3, pass: 0 });
  let bt = 0;
  const take = (n) => { const t = new Float64Array(n); let v = 0; for (let i = 0; i < n; i++) { const t0 = performance.now(); c.blockTime = bt; bt += 128 / SR; c.process(L, R, 128); t[i] = performance.now() - t0; v = Math.max(v, c.act); } const s = [...t].sort((x, y) => x - y); return { mean: s.reduce((x, y) => x + y, 0) / n, p99: s[(n * 0.99) | 0], max: s[n - 1], over: s.filter((x) => x > budget).length, n, v }; };
  return { cold: take(750), hot: (take(4000), take(10000)) };
}
const pc = (x) => `${Math.round((x / budget) * 100)}%`.padStart(5);
console.log(`a block has ${budget.toFixed(2)} ms at ${SR} Hz\n`);
console.log('engine        cold mean  hot mean  hot p99  over budget (hot)  voices');
for (const [name, over] of [['cube', {}], ...SoundEngines.list().map((d) => [d.id, { engine: d.index }])]) {
  if (only && only !== name) continue;
  const r = bench(over);
  console.log(`${name.padEnd(12)}  ${pc(r.cold.mean)}     ${pc(r.hot.mean)}     ${pc(r.hot.p99)}     ${String(r.hot.over).padStart(5)} of ${r.hot.n}    ${String(r.hot.v).padStart(3)}`);
}

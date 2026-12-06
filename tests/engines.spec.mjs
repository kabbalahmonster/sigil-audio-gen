/* ══════════════════════════════════════════════════════════════════════════
   ENGINES SPEC — the contract every sound engine keeps. No browser, no dependencies.

     node --expose-gc tests/engines.spec.mjs            (npm run engines)
     node tests/engines.spec.mjs --engine <id>          only that one

   It finds every engine by itself: whatever index.html loads, and the working template from tools/engine-template,
   plugged in here exactly as tools/new-engine.mjs would, which proves a new engine needs no change anywhere else. A new
   engine has nothing to add to this file to be held to all of it:

     1. THE DESCRIPTOR says what it must, and its numbers are its own.
     2. NOTHING ELSE MOVES. With it registered, the cube and every other engine are bit for bit what they were.
     3. EVERY PART IS PLAYED, on the right bus, in time order, with finite numbers, from voices that exist.
     4. MOTION reaches it: the movers take its columns, within their ranges, evolve each pass, and are HEARD.
     5. THE LEDGER reaches it: each pass of the rite differs, and the key moves what is pitched and not the kit.
     6. IT SOUNDS: finite, bounded, not silent, and it ends.
     7. IT IS DETERMINISTIC: the same render twice, and the same wherever a render's segments fall.
     8. IT MAKES NO GARBAGE on the audio thread, and costs no more than half as much again as the cube.
     9. IT IS IN TIME: every note starts on its own sample, across the wrap between passes.
    10. THE STAGE WORKS: the understudy cannot be heard, a seek restarts held notes, a played note sounds, the patch round-trips.
    11. THE VISUALS FOLLOW: Vision reads its movers.
    12. IT IS LOADED everywhere it must be: the page, the worklet, the render worker.
   ══════════════════════════════════════════════════════════════════════════ */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv.includes('--engine') ? process.argv[process.argv.indexOf('--engine') + 1] : null;
const html = readFileSync(join(root, 'index.html'), 'utf8');
const SKIP = /06-engine|06c-stage|06d-framebuffer|07-renderer|08-app|05o-visions/;
const PAGE = [...html.matchAll(/<script src="(src\/(?:core|dsp)\/[^"]+)"/g)].map((m) => m[1]).filter((f) => !SKIP.test(f));

const TEMPLATE = { id: 'contracttone', name: 'Contract tone', index: 63, kind: 63, c: 'zz' };
const fill = (t, T = TEMPLATE) => t.replaceAll('__ID__', T.id).replaceAll('__NAME__', T.name).replaceAll('__INDEX__', T.index).replaceAll('__KIND__', T.kind).replaceAll('__C__', T.c);

/** A fresh world, in index.html's order. `plug`: the template engine plugged in, as new-engine.mjs does. */
function world(plug) {
  const sb = { TextEncoder, btoa, atob, console, performance, process };
  sb.window = sb; sb.globalThis = sb;
  const ctx = createContext(sb), run = (c, f) => runInContext(c, ctx, { filename: f });
  for (const f of PAGE) {
    run(readFileSync(join(root, f), 'utf8'), f);
    if (plug && f.endsWith('sigil-arcade.js')) run(fill(readFileSync(join(root, 'tools/engine-template/engine.voices.js'), 'utf8')), 'template.voices');
    if (plug && f.endsWith('05m-evolve.js')) run(fill(readFileSync(join(root, 'tools/engine-template/engine.core.js'), 'utf8')), 'template.core');
  }
  run(`
    globalThis.stageOf = (w, over) => { const sig = buildSigil(w), song = composeSong(sig); Groove.apply(song, sig, {});
      const spec = SigilPlan.defaultSpec(sig, song); Object.assign(spec.P, { evolve: 0.8 }, over || {});
      const p = SigilPlan.compile(song, sig, { spec, lens: false, flow: true });
      return { sig, song, spec, p }; };
    globalThis.loaded = (S, opts) => { const p = S.p, a = p.auto, c = new SigilDSP.Core(opts && opts.sr || 44100, { warm: false });
      c.command({ type: 'plan', events: p.events, count: p.count, sections: p.sections, nSec: p.nSec, total: p.total, bpm: 60 / S.song.spb, passes: 0, loop: p.loop, inst: p.inst,
        auto: a ? { n: a.n, step: a.step, len: a.len, lanes: a.lanes, curves: a.curves, sets: a.sets, evo: a.evo } : null });
      if (p.ev) c.command({ type: 'evo', ev: Evolve.message(p.ev) });
      c.command({ type: 'params', motion: S.spec.P.motion ?? 1, evolve: S.spec.P.evolve ?? 0.8 });
      return c; };
    globalThis.nameOf = (...arrs) => { let h = 2166136261; for (const a of arrs) for (let i = 0; i < a.length; i++) h = Math.imul(h ^ (Math.round(a[i] * 1048576) | 0), 16777619); return (h >>> 0).toString(16); };
    globalThis.jobOf = (S, passes = 1) => SigilPlan.renderJob(S.song, S.sig, { sr: 22050, spb: S.song.spb, passes, spec: S.spec, flow: true });
    globalThis.peakOf = (a) => { let m = 0; for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > m) m = v; } return m; };
  `, 'helpers');
  return (c) => JSON.parse(run(`JSON.stringify(${c})`, 'q')) ;
}

let pass = 0, fail = 0;
const ok = (cond, label, detail) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.error(`  ✗ ${label}${detail ? `\n      ${detail}` : ''}`); } };
function group(name, fn) { console.log(`\n${name}`); try { fn(); } catch (e) { ok(false, `${name}: threw`, String((e && e.stack) || e)); } }

const J = world(true), plain = world(false);
const ids = J(`SoundEngines.list().map((d) => d.id)`).filter((id) => !only || id === only);
const WORDS = ['TSMYWLFNHBK', 'KRSTVM', 'MNJ'];
console.log('engines:', ids.join(', '));

group('§2 · nothing else moves', () => {
  const sum = (j) => j(`${JSON.stringify(WORDS)}.flatMap((w) => [{}, { engine: 1 }].map((o) => { const S = stageOf(w, o), p = S.p; return nameOf(p.events.subarray(0, p.count * SigilDSP.STRIDE), p.sections, p.auto.lanes, p.auto.curves); }))`);
  ok(JSON.stringify(sum(J)) === JSON.stringify(sum(plain)), 'with the template plugged in, the cube and the arcade compile bit for bit as they did');
  ok(J(`(() => { const S = stageOf('KRSTVM'), c = jobOf(S), a = SigilDSP.renderRange(c, 8, 9, 8); return nameOf(a.L); })()`) === plain(`(() => { const S = stageOf('KRSTVM'), c = jobOf(S), a = SigilDSP.renderRange(c, 8, 9, 8); return nameOf(a.L); })()`), 'and the cube renders the same samples');
});

for (const id of ids) {
  const idx = J(`SoundEngines.get(${JSON.stringify(id)}).index`), E = `{ engine: ${idx} }`, Q = JSON.stringify(id);
  console.log(`\n━━━━ ${id} ━━━━`);

  group(`§1 · ${id}: the descriptor`, () => {
    const d = J(`(() => { const d = SoundEngines.get(${Q}), P = d.motion.params, names = Object.keys(P); return { names, tone: d.motion.tone, fields: Object.keys(SoundDesign.FIELDS), def: Object.keys(d.macros.defaults), lead: names.filter((k) => P[k].lead).length,
      bad: names.filter((k) => !(P[k].fam && P[k].label && P[k].d > 0 && P[k].hi > P[k].lo && P[k].src && P[k].src.length && P[k].src.every((s) => Motion.SOURCES.includes(s)))), noCol: names.filter((k) => !(SigilPlan.LANE_COL[k] in SigilDSP.PA)) }; })()`);
    ok(d.bad.length === 0, 'every mover says its family, label, range, reach and gestures', d.bad.join());
    ok(d.noCol.length === 0, 'every mover moves a real section column', d.noCol.join());
    ok(d.tone.every((k) => d.names.includes(k)), 'its tone movers are movers');
    ok(d.lead >= 2, `at least two movers are heard in every part (${d.lead})`);
    ok(d.def.filter((k) => k !== 'engine').every((k) => d.fields.includes(k)), 'its macros are patch fields');
    const own = J(`(() => { const S = buildSigil('KRSTVM'), d = SoundEngines.get(${Q}), a = JSON.stringify(d.macros.derive ? d.macros.derive(S.hash) : {}), b = JSON.stringify(d.macros.derive ? d.macros.derive(S.hash) : {}), m0 = stream(S.hash, 'motion').float(); d.macros.derive && d.macros.derive(S.hash); return { same: a === b, stream: m0 === stream(S.hash, 'motion').float(), other: !d.macros.derive || a !== JSON.stringify(d.macros.derive(buildSigil('PLNGR').hash)) }; })()`);
    ok(own.same && own.stream && own.other, 'its sound is the sigil\'s own, dealt from a stream of its own');
    ok(J(`(() => { const u = SoundEngines.get(${Q}).ui; return !u || !u.groups || u.groups.every(([, l]) => l.every((k) => k.name in SoundDesign.FIELDS)); })()`), 'every knob in its panel is a patch field');
  });

  group(`§3 · ${id}: every part is played`, () => {
    for (const w of WORDS) {
      const r = J(`(() => { const S = stageOf(${JSON.stringify(w)}, ${E}), p = S.p, D = SigilDSP, st = D.STRIDE, E0 = p.events; let order = true, finite = true, kinds = new Set(), buses = new Set(); const types = new Set(S.song.events.map((e) => e.type));
        for (let i = 0; i < p.count; i++) { const o = i * st; if (i && E0[o] < E0[o - st]) order = false; for (let k = 0; k < st; k++) if (!Number.isFinite(E0[o + k])) finite = false; kinds.add(E0[o + D.EV.KIND] & 255); buses.add(E0[o + D.EV.BUS]); }
        const c = loaded(S), bad = []; const row = new Float64Array(st); for (const k of kinds) { row[D.EV.KIND] = k; row[D.EV.F] = 220; row[D.EV.DUR] = 1; row[D.EV.VEL] = 0.5; row[D.EV.SEED] = 3; c.spawn(row, 0, 0, 0, 0); if (!c.voices.some((v) => v.active)) bad.push(k); c.panic(); }
        return { count: p.count, order, finite, bad, kinds: [...kinds], buses: [...buses], drums: buses.has(D.BUS.drums), lead: buses.has(D.BUS.lead), hasDrums: ['kick', 'snare', 'hat'].some((t) => types.has(t)), noPal: !p.pal && !p.inst }; })()`);
      ok(r.count > 0 && r.order && r.finite, `${w}: ${r.count} rows, in order, every number finite`);
      ok(r.bad.length === 0, `${w}: every kind it writes is a registered voice`, r.bad.join());
      ok(r.lead && (!r.hasDrums || r.drums), `${w}: the lead is on the lead's bus, and the kit on the kit's`);
      ok(r.noPal, `${w}: it plays every part itself, so no palette is dealt`);
    }
  });

  group(`§4 · ${id}: motion reaches it`, () => {
    const r = J(`(() => { const S = stageOf('TSMYWLFNHBK', ${E}), a = S.p.auto, D = SigilDSP, set = Motion.setOf(${Q}); const awake = a.meta.filter((l) => !l.latent);
      const c = loaded(S); c.command({ type: 'play', beat: 0, pass: 0 });
      const span = awake.map(() => [Infinity, -Infinity]), base = c.sec, colOf = awake.map((l) => D.PA[SigilPlan.LANE_COL[l.name]]);
      for (let b = 0; b < S.song.total; b += 0.5) { c.beat = b; const pb = c.rowAt(b), R = c.rowS; colOf.forEach((col, j) => { const v = R[pb + col]; if (v < span[j][0]) span[j][0] = v; if (v > span[j][1]) span[j][1] = v; }); }
      return { engine: a.engine, sets: a.sets, n: a.n, awake: awake.length, names: awake.map((l) => l.name), moved: span.map((s, j) => s[1] - s[0]), inRange: span.every((s, j) => s[0] >= awake[j].lo - 1e-9 && s[1] <= awake[j].hi + 1e-9), own: a.meta.every((l) => l.name in set.PARAMS), key: a.key.includes('|' + ${Q === '"arcade"' ? '"a"' : Q}) }; })()`);
    ok(r.engine === id && r.own, 'its own movers are dealt, from its own table');
    ok(r.awake >= 2 && r.moved.every((m) => m > 1e-6), `the core moves every awake one (${r.names.join(', ')})`, JSON.stringify(r.moved));
    ok(r.inRange, 'each within its range');
    ok(r.sets > 1, `each pass gives the letters other things to do (${r.sets} sets)`);
    const heard = J(`(() => { const S = stageOf('KRSTVM', ${E}), A = jobOf(S), a = SigilDSP.renderRange(A, 6, 9, 6); const T = stageOf('KRSTVM', { engine: ${idx}, motion: 0 }), B = jobOf(T), b = SigilDSP.renderRange(B, 6, 9, 6); let d = 0; for (let i = 0; i < a.L.length; i++) d += Math.abs(a.L[i] - b.L[i]); return d / a.L.length; })()`);
    ok(heard > 1e-5, `and the movers are HEARD: with Motion at zero the same bars sound different (${heard.toExponential(1)})`);
  });

  group(`§5 · ${id}: the ledger reaches it`, () => {
    const r = J(`(() => { const S = stageOf('KRSTVM', ${E}), L = S.p.ev, tim = Evolve.timbreOf(${Q}), D = SigilDSP; return { engine: L.engine, cols: tim.map((t) => t.col in D.PA), n: tim.length, blocks: new Set(Array.from({ length: 8 }, (_, p) => { const o = p * D.EVS; return nameOf(L.data.subarray(o, o + D.EVS)); })).size, genesis: L.data.subarray(0, D.EVS).every((x) => x === 0) }; })()`);
    ok(r.engine === id, 'it has a ledger of its own');
    ok(r.n > 0 && r.cols.every(Boolean), `its colours are real columns (${r.n})`);
    ok(r.genesis && r.blocks >= 7, `the genesis changes nothing, and every pass is another (${r.blocks} of 8)`);
    const pitched = J(`(() => { const S = stageOf('KRSTVM', { engine: ${idx}, evKey: 1, evolve: 1 }), p = S.p, D = SigilDSP; const ks = new Set(); for (let i = 0; i < p.count; i++) { const o = i * D.STRIDE; if (p.events[o + D.EV.BUS] === D.BUS.lead) ks.add(p.events[o + D.EV.KIND] & 255); } const c = loaded(S); c.evPitch = 1.5; const k = [...ks][0], row = new Float64Array(D.STRIDE); row[D.EV.KIND] = k; row[D.EV.BUS] = D.BUS.lead; row[D.EV.F] = 200; row[D.EV.DUR] = 1; row[D.EV.VEL] = 0.5; row[D.EV.SEED] = 2; c.spawn(row, 0, 0, 0, 0); const v = c.voices.find((x) => x.active); return v ? v.f : 0; })()`);
    ok(Math.abs(pitched - 300) < 1e-6, `the key moves its lead (${pitched} Hz from 200)`);
  });

  group(`§6–7 · ${id}: it sounds, and it is the same every time`, () => {
    const r = J(`(() => { const S = stageOf('KRSTVM', ${E}), J0 = jobOf(S), a = SigilDSP.renderRange(J0, 6, 12, 6), b = SigilDSP.renderRange(jobOf(stageOf('KRSTVM', ${E})), 6, 12, 6);
      // cut in two as a parallel render cuts it: each piece begins earlier (its pre-roll) and keeps only what is its own
      const whole = SigilDSP.renderRange(J0, 0, 12, 6), h1 = SigilDSP.renderRange(J0, 0, 9, 6), h2 = SigilDSP.renderRange(J0, 3, 12, 9); const L = new Float32Array(h1.L.length + h2.L.length); L.set(h1.L); L.set(h2.L, h1.L.length);
      // (Compared by the ear's measure, tenths of a second of loudness: a note may land a sample either way of a cut, which is why the render crossfades its seams, and that is as true of the cube.)
      const n = Math.min(whole.L.length, L.length), win = 2205; let seg = 0, top = 0; const rmsOf = (x, i) => { let t = 0; for (let k = i; k < i + win; k++) t += x[k] * x[k]; return Math.sqrt(t / win); };
      for (let i = 0; i + win <= n; i += win) top = Math.max(top, rmsOf(whole.L, i));
      for (let i = 0; i + win <= n; i += win) seg = Math.max(seg, Math.abs(rmsOf(whole.L, i) - rmsOf(L, i)) / Math.max(top, 1e-6));
      let finite = true; for (let i = 0; i < a.L.length; i++) if (!Number.isFinite(a.L[i]) || !Number.isFinite(a.R[i])) finite = false;
      return { peak: peakOf(a.L), finite, same: nameOf(a.L, a.R) === nameOf(b.L, b.R), seg }; })()`);
    ok(r.finite, 'every sample is a number');
    ok(r.peak > 0.005, `it is not silent (peak ${r.peak.toFixed(3)})`);
    ok(r.peak < 2, `and it is bounded (peak ${r.peak.toFixed(3)})`);
    ok(r.same, 'two renders are the same samples');
    ok(r.seg < 0.25, `and sounds the same wherever a render's segments fall (loudness within ${(r.seg * 100).toFixed(1)}% in every tenth of a second)`);
    const ends = J(`(() => { const S = stageOf('KRSTVM', ${E}), c = loaded(S), D = SigilDSP, L = new Float32Array(128), R = new Float32Array(128); const k = S.p.events[D.EV.KIND] & 255, kinds = new Set(); for (let i = 0; i < S.p.count; i++) kinds.add(S.p.events[i * D.STRIDE + D.EV.KIND] & 255); const row = new Float64Array(D.STRIDE); for (const q of kinds) { row[D.EV.KIND] = q; row[D.EV.F] = 330; row[D.EV.DUR] = 0.5; row[D.EV.VEL] = 0.7; row[D.EV.SEED] = 9; row[D.EV.BUS] = D.BUS.lead; c.spawn(row, 0, 0, 0, 0); } let b = 0; while (b < 44100 * 30 / 128 && c.voices.some((v) => v.active)) { c.process(L, R, 128); b++; } return { blocks: b, left: c.voices.filter((v) => v.active).length, nans: c.nans }; })()`);
    ok(ends.left === 0, `every note ends (${(ends.blocks * 128 / 44100).toFixed(1)} s)`, JSON.stringify(ends));
    ok(ends.nans === 0, 'and no voice ever made a number that is not one');
  });

  group(`§8 · ${id}: no garbage, and a fair cost`, () => {
    const r = J(`(() => { const run = (o) => { const S = stageOf('TSMYWLFNHBK', o), c = loaded(S), L = new Float32Array(128), R = new Float32Array(128); c.command({ type: 'play', beat: S.song.total * 0.3, pass: 0 }); let bt = 0; const step = () => { c.blockTime = bt; bt += 128 / 44100; c.process(L, R, 128); };
        for (let i = 0; i < 3000; i++) step();
        const grown = []; for (let k = 0; k < 40; k++) { const h0 = process.memoryUsage().heapUsed; for (let i = 0; i < 100; i++) step(); const h1 = process.memoryUsage().heapUsed; if (h1 >= h0) grown.push((h1 - h0) / 100); }
        grown.sort((a, b) => a - b);
        const t0 = process.hrtime.bigint(); for (let i = 0; i < 3000; i++) step(); const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 3000; return { bytes: grown[grown.length >> 1] ?? 0, ms }; };
      return { me: run(${E}), cube: run({}) }; })()`);
    // (Your code allocates nothing. What is measured here is that, plus what the JIT's lower tiers box while a loop that rarely runs waits to be compiled, which is not yours to fix: a closure or an array per block is far above this.)
    ok(r.me.bytes <= 768, `a block makes next to no garbage (median ${r.me.bytes.toFixed(0)} bytes, and no array or object in render())`);
    ok(r.me.ms <= Math.max(r.cube.ms * 1.5, 0.4), `a block costs ${r.me.ms.toFixed(3)} ms, against the cube's ${r.cube.ms.toFixed(3)} (no more than half as much again)`);
  });

  group(`§9 · ${id}: in time`, () => {
    const r = J(`(() => { const S = stageOf('TSMYWLFNHBK', ${E}), D = SigilDSP, sr = 44100, c = loaded(S, { sr }), bps = 1 / S.song.spb, loop = S.p.loop, L = new Float32Array(128), R = new Float32Array(128);
      const lo = loop ? loop.lo : 0, hi = loop ? loop.hi : S.song.total; const span = hi - lo; let worst = 0, count = 0, late = 0, wraps = 0, block = 0, lastPass = 0;
      const sp = c.spawn; c.spawn = function (src, o, off, el, id) { const beat = src[o], when = block * 128 + off, wrapsDone = c.pass; const firstEnd = hi; const elapsedBeats = wrapsDone === 0 ? beat - c._b0 : (firstEnd - c._b0) + (wrapsDone - 1) * span + (beat - lo); const ideal = (elapsedBeats / bps) * sr; const err = Math.abs(when - ideal); if (err > worst) worst = err; count++; return sp.call(this, src, o, off, el, id); };
      c._b0 = hi - 30; c.command({ type: 'play', beat: c._b0, pass: 0 }); c.dirtyT = false;
      const blocks = Math.ceil(((30 + span * 1.05) / bps) * sr / 128);
      for (block = 0; block < blocks; block++) { c.blockTime = block * 128 / sr; c.process(L, R, 128); }
      return { count, worst, passes: c.pass }; })()`);
    ok(r.count > 50 && r.passes >= 1, `${r.count} notes, across the wrap into pass ${r.passes + 1}`);
    ok(r.worst <= 1.5, `every note starts on its own sample (worst ${r.worst.toFixed(2)} samples)`);
  });

  group(`§10 · ${id}: the stage`, () => {
    const r = J(`(() => { const S = stageOf('KRSTVM', ${E}), D = SigilDSP, L = new Float32Array(128), R = new Float32Array(128), run = (rehearse) => { const c = loaded(S); const u = rehearse ? new D.Understudy(44100) : null; const p = S.p, a = p.auto, plan = { type: 'plan', events: p.events, count: p.count, sections: p.sections, nSec: p.nSec, total: p.total, bpm: 60 / S.song.spb, passes: 0, loop: p.loop, inst: p.inst, auto: { n: a.n, step: a.step, len: a.len, lanes: a.lanes, curves: a.curves, sets: a.sets, evo: a.evo } }; if (u) { u.hear(plan, false); for (let i = 0; i < 300; i++) u.rehearse(); } c.command({ type: 'play', beat: 30, pass: 0 }); if (u) u.hear({ type: 'play' }, true); const out = []; for (let i = 0; i < 1500; i++) { c.blockTime = i * 128 / 44100; c.process(L, R, 128); out.push(nameOf(L)); } return { h: out.join(), active: u ? u.active : false }; }; const a = run(false), b = run(true); return { same: a.h === b.h, stopped: !b.active }; })()`);
    ok(r.same, 'the understudy cannot be heard: the music is the same samples with it or without');
    ok(r.stopped, 'and it stops when the music starts');
    const live = J(`(() => { const S = stageOf('KRSTVM', ${E}), D = SigilDSP, c = loaded(S), row = SigilPlan.liveNote(60, 0, 0.8, 'glass', null, S.p.soundEngine), L = new Float32Array(128), R = new Float32Array(128); c.command({ type: 'noteOn', row, id: 7 }); let pk = 0; for (let i = 0; i < 40; i++) { c.process(L, R, 128); pk = Math.max(pk, peakOf(L)); } c.noteOff(7); let b = 0; while (b < 44100 * 8 / 128 && c.voices.some((v) => v.active)) { c.process(L, R, 128); b++; } return { pk, ended: !c.voices.some((v) => v.active), f: row[D.EV.F] }; })()`);
    ok(live.pk > 0, `a note played by hand sounds (peak ${live.pk.toFixed(3)})`);
    ok(live.ended, 'and stops when it is let go');
    const held = J(`(() => { const S = stageOf('TSMYWLFNHBK', ${E}), c = loaded(S), D = SigilDSP, E0 = S.p.events; let target = -1; for (let i = 0; i < S.p.count; i++) { const o = i * D.STRIDE; if (E0[o + D.EV.AUX] === 1 && E0[o + D.EV.DUR] > 4) { target = E0[o] + 1; break; } } if (target < 0) return { none: true }; c.command({ type: 'play', beat: 0, pass: 0 }); c.seek(target, true); return { active: c.voices.filter((v) => v.active).length }; })()`);
    if (!held.none) ok(held.active > 0, `a seek into a held note restarts it (${held.active} sounding)`);
    const patch = J(`(() => { const S = stageOf('KRSTVM', ${E}), d = SoundEngines.get(${Q}), SD = SoundDesign, def = Object.keys(d.macros.defaults).filter((k) => k !== 'engine'), o = { engine: d.index }; for (const k of def.slice(0, 2)) o[k] = 0.25 + (SD.FIELDS[k] ? (SD.FIELDS[k][2] - SD.FIELDS[k][1]) * 0.1 : 0); const code = SD.encodePatch(o), back = SD.decodePatch(code).o; return { engine: back && back.engine, ok: def.slice(0, 2).every((k) => Math.abs(back[k] - o[k]) < 0.02), code }; })()`);
    ok(patch.engine === idx && patch.ok, `the engine and its macros survive a shared link (${patch.code})`);
  });

  group(`§11 · ${id}: the visuals follow`, () => {
    const r = J(`(() => { const S = stageOf('TSMYWLFNHBK', ${E}), p = S.p, eng = { auto: p.auto, sections: p.sections, ledger: p.ev, loop: p.loop, params: { motion: 1, evolve: 0.8 } }, src = Vision.source(eng, S.song, S.sig), fr = Vision.frame(src, 40, 0, { phi: 0, s: 1 }, S.sig.baseAngle, { amount: 1 }, {}); const buf = new Float32Array(48 * 27); Vision.aether(fr, { W: 48, H: 27, x0: -2, y0: -1, sx: 0.08, sy: 0.08 }, buf); return { n: fr.n, fams: [...new Set(fr.sources.map((s) => s.fam))], finite: buf.every(Number.isFinite), lit: buf.some((x) => x !== 0), deal: JSON.stringify(src.deal) !== JSON.stringify(Vision.deal(S.sig, 0, false)) }; })()`);
    ok(r.n > 0 && r.lit && r.finite, `Vision reads its movers, and they make waves (${r.fams.join(', ')})`);
    ok(r.deal, 'with a picture of its own');
  });
}

group('§12 · loaded everywhere it must be', () => {
  const dir = join(root, 'src/core/engines');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)) : [];
  const worklet = readFileSync(join(root, 'src/dsp/sigil-worklet.js'), 'utf8'), worker = readFileSync(join(root, 'src/dsp/sigil-render.worker.js'), 'utf8');
  ok(worklet.includes('// ENGINES: voices') && worker.includes('/* ENGINES: voices */') && html.includes('<!-- ENGINES: voices -->') && html.includes('<!-- ENGINES: core -->'), 'the markers new-engine.mjs writes after are all there');
  for (const id of files) {
    ok(html.includes(`src/core/engines/${id}.js`) && html.includes(`src/dsp/engines/${id}.voices.js`), `${id}: in index.html`);
    ok(worklet.includes(`./engines/${id}.voices.js`), `${id}: in the worklet (or the stage would be silent)`);
    ok(worker.includes(`engines/${id}.voices.js`), `${id}: in the render worker (or a render would be silent)`);
  }
  const kinds = files.map((id) => +(readFileSync(join(dir, `${id}.js`), 'utf8').match(/const KIND = (\d+)/) || [])[1]);
  ok(new Set(kinds).size === kinds.length, 'no two engines share a kind number');
  ok(J(`SoundEngines.list().every((d) => d.index >= 1 && d.index <= 63) && new Set(SoundEngines.list().map((d) => d.index)).size === SoundEngines.list().length`), 'no two engines share an index');
  ok(J(`(() => { const d = { id: 'x', index: 1, name: 'x', compile() {}, section() {}, liveNote() {}, macros: { defaults: {} }, motion: { params: {} } }; try { SoundEngines.register(d); return false; } catch (e) { return /taken/.test(e.message); } })()`), 'registering a taken index is refused, by name');
  ok(J(`(() => { try { SoundEngines.register({ id: 'y', index: 40 }); return false; } catch (e) { return /missing/.test(e.message); } })()`), 'and a descriptor missing what it must have is refused, by name');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

/* ══════════════════════════════════════════════════════════════════════════
   EVOLVE SPEC — each pass of the rite, the letters take hold of something else.
   05d (evolutions, bake), 06b (the packed table, the mEvo field) and the DSP core (autoSetOf, setAuto).
   No browser, no dependencies.

     node tests/evolve.spec.mjs

   What it defends
     1. The deal is untouched: the first set is the deal, exactly.
     2. Every evolution is a definite change: the same letters, at least one of them taking hold of
        another parameter, every letter that keeps its parameter given another range; no parameter
        twice in a set; the first two still take only what every voice answers to. The last set is not
        the first evolution again (the passes go from one to the other). In the cube and the arcade.
     3. The core plays set 0 on the first pass and another set on every pass after it, never the same
        twice in a row; the page's reading of a pass (the same functions) is the core's, so the stage and
        a render agree; a render job carries every set.
     4. The switch: with mEvo 0 the movers are the deal on every pass, untouched by Evolution; with
        Evolution at zero too. It travels in a patch code. A letter held still is held in every set.
     5. The ledger (05m): a true hash chain; the genesis changes nothing; every block after it changes the
        sound, and differently from the block before; each algorithm is its own and the ring morphs smoothly;
        the rate is how fast it changes; the core plays a block exactly (the key on every pitched part and
        never the kit, the colours, the parts); a render job carries the very ledger the stage holds.
   ══════════════════════════════════════════════════════════════════════════ */
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['src/core/00-utils.js', 'src/core/01-crypto.js', 'src/core/02-reduction.js', 'src/core/03-geometry.js',
  'src/core/04-theory.js', 'src/core/05-composer.js', 'src/core/05b-timbre.js', 'src/core/05k-fills.js', 'src/core/05c-groove.js', 'src/core/05d-motion.js',
  'src/dsp/sigil-dsp.js', 'src/dsp/sigil-voices.js', 'src/dsp/sigil-arcade.js',
  'src/core/05e-master.js', 'src/core/05f-style.js', 'src/core/05g-rite.js', 'src/core/05i-flow.js', 'src/core/05j-palette.js',
  'src/core/05l-arcade.js', 'src/core/05m-evolve.js', 'src/core/06b-compiler.js'];

const sandbox = { TextEncoder, btoa, atob, console, performance };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
const ctx = createContext(sandbox);
for (const f of FILES) runInContext(readFileSync(join(root, f), 'utf8'), ctx, { filename: f });
const run = (code) => runInContext(code, ctx);
const J = (c) => JSON.parse(run(`JSON.stringify(${c})`));

let pass = 0, fail = 0;
const ok = (cond, label, detail) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); }
  else { fail++; console.error(`  ✗ ${label}${detail ? `\n      ${detail}` : ''}`); }
};
function group(name, fn) { console.log(`\n${name}`); try { fn(); } catch (e) { ok(false, `${name}: threw`, String((e && e.stack) || e)); } }

const WORDS = ['KRSTVM', 'TSMYWLFNHBK', 'PLNGR', 'BRKDWN', 'LRWY', 'MNJ'];
run(`globalThis.tableOf = (w, over) => { const sig = buildSigil(w), song = composeSong(sig); Groove.apply(song, sig, {});
       const spec = SigilPlan.defaultSpec(sig, song); Object.assign(spec.P, over || {});
       const p = SigilPlan.compile(song, sig, { spec, lens: false, flow: false }); return { sig, song, spec, p }; };
     /** A core holding a compiled song and its movers, at pass \`pass\`. */
     globalThis.coreAt = (p, pass, evolve, motion) => { const D = SigilDSP, c = new D.Core(8000, { warm: false }), a = p.auto;
       c.command({ type: 'plan', events: p.events, count: p.count, sections: p.sections, nSec: p.nSec, total: p.total, bpm: 120, passes: 0,
         auto: a ? { n: a.n, step: a.step, len: a.len, lanes: a.lanes, curves: a.curves, sets: a.sets, evo: a.evo } : null });
       if (p.ev) c.command({ type: 'evo', ev: Evolve.message(p.ev) });
       c.command({ type: 'params', motion: motion ?? 1, evolve: evolve ?? 0.5 }); c.command({ type: 'play', beat: 0, pass }); return c; };`);

group('§1 · the first pass is the deal, as it was', () => {
  const same = J(`${JSON.stringify(WORDS)}.every((w) => { const s = buildSigil(w); return [0, 3, 17].every((v) => [false, true].every((a) =>
    JSON.stringify(Motion.evolutions(s, v, a)[0]) === JSON.stringify(Motion.deal(s, v, a)))); })`);
  ok(same, 'every sigil, every deal, cube and arcade: set 0 is the deal itself');
  const twice = J(`(() => { const a = JSON.stringify(Motion.evolutions(buildSigil('PLNGR'), 4)); Motion.deal(buildSigil('KRSTVM'));
    return a === JSON.stringify(Motion.evolutions(buildSigil('PLNGR'), 4)); })()`);
  ok(twice, 'and the evolutions are the same every time');
});

group('§2 · every evolution is a definite change', () => {
  const r = J(`(() => { const bad = [], K = Motion.EVOLUTIONS; let sets = 0, swaps = 0;
    for (const w of ${JSON.stringify(WORDS)}) for (let v = 0; v < 12; v++) for (const arcade of [false, true]) {
      const S = Motion.evolutions(buildSigil(w), v, arcade), PAR = arcade ? Motion.ARCADE_PARAMS : Motion.PARAMS, tag = w + ':' + v + (arcade ? 'a' : '');
      if (S.length !== K) bad.push(tag + ' count');
      S.forEach((set, s) => {
        sets++;
        const names = set.map((l) => l.name);
        if (new Set(names).size !== names.length) bad.push(tag + ' set ' + s + ' repeats a parameter');
        if (!names.every((n) => PAR[n])) bad.push(tag + ' set ' + s + ' moves a parameter of the other engine');
        if (!set.slice(0, 2).every((l) => PAR[l.name].lead)) bad.push(tag + ' set ' + s + ' first two not lead');
        if (set.some((l, j) => l.letter !== S[0][j].letter || l.node !== S[0][j].node || l.latent !== S[0][j].latent)) bad.push(tag + ' set ' + s + ' changed its letters');
        if (s === 0) return;
        const prev = S[s - 1], moved = set.filter((l, j) => l.name !== prev[j].name).length;
        swaps += moved;
        if (moved < 1) bad.push(tag + ' set ' + s + ' moves what the one before moved');
        set.forEach((l, j) => { if (l.name === prev[j].name && Math.abs(l.depth - prev[j].depth) < 0.2 * PAR[l.name].d * 0.7) bad.push(tag + ' set ' + s + ' lane ' + j + ' kept its range'); });
      });
      if (K > 2 && S[K - 1].every((l, j) => l.name === S[1][j].name)) bad.push(tag + ' last set is the first evolution again');
    }
    return { bad: bad.slice(0, 6), n: bad.length, sets, swaps }; })()`);
  ok(r.n === 0, `${r.sets} sets: the same letters, no parameter twice, the first two always heard, each set moving something the one before did not, every kept parameter over another range (${(r.swaps / (r.sets * 5 / 6)).toFixed(1)} letters change hands a time)`, JSON.stringify(r.bad));
  const overlap = J(`(() => { let kept = 0; for (const w of ${JSON.stringify(WORDS)}) { const S = Motion.evolutions(buildSigil(w), 0); for (let s = 1; s < S.length; s++) kept += S[s].filter((l, j) => l.name === S[s - 1][j].name).length; } return kept; })()`);
  ok(overlap > 0, `and overlap is allowed: letters that keep their parameter, over another range (${overlap} of them)`);
});

group('§3 · the core plays another set each pass, and the page reads it the same', () => {
  for (const arcade of [false, true]) {
    const name = arcade ? 'arcade' : 'cube';
    const r = J(`(() => { const D = SigilDSP, { p } = tableOf('KRSTVM', ${arcade ? '{ engine: 1 }' : '{}'}), a = p.auto, out = [];
      for (let pass = 0; pass < 14; pass++) { const c = coreAt(p, pass); const cols = [];
        for (let j = 0; j < a.n; j++) cols.push(a.lanes[(c.auB + j) * D.ASTRIDE + D.AU.COL] + ':' + c.auD[j].toFixed(4));
        out.push({ set: c.auB / a.n, rule: D.autoSetOf(pass, a.sets, 0.5), cols: cols.join(',') }); }
      return { sets: a.sets, evo: a.evo, out }; })()`);
    ok(r.sets === J('Motion.EVOLUTIONS') && r.evo === 1, `${name}: the table holds every set (${r.sets}), evolving`);
    ok(r.out.every((x) => x.set === x.rule) && r.out[0].set === 0, `${name}: the first pass plays the deal, and every pass the set the shared rule says (${r.out.map((x) => x.set).join(' ')})`);
    ok(r.out.every((x, i) => i === 0 || (x.set !== r.out[i - 1].set && x.cols !== r.out[i - 1].cols)), `${name}: no two passes in a row move the same things the same way`);
  }
  // the page's reading (06-engine motionNow: autoPass and autoCurve on lane jb + j) is what the core adds, at any beat of any pass
  const agree = J(`(() => { const D = SigilDSP, { p } = tableOf('PLNGR'), a = p.auto, T = new Float64Array(3); let worst = 0;
    for (const pass of [0, 1, 2, 5, 7]) { const c = coreAt(p, pass, 0.7); const set = D.autoSetOf(pass, a.sets, 0.7), jb = set * a.n, reach = D.evoReach(p.ev, pass, 0.7);
      for (const beat of [0, 3.25, 17.5, 40]) { c.beat = beat; const moved = c.tickInfo(0, 0).moved || [];
        for (let j = 0; j < a.n; j++) { D.autoPass(a.lanes, jb + j, pass, 1, 0.7, T); T[0] *= reach;
          const off = (T[0] !== 0 ? D.autoCurve(a.curves, a.len, a.step, jb + j, beat, T[1]) * T[0] : 0) + T[2];
          worst = Math.max(worst, Math.abs(off - (moved[j] || 0))); } } }
    return worst; })()`);
  ok(agree < 1e-12, `the page’s reading of every pass is the core’s, to the bit (${agree})`);
  const job = J(`(() => { const { sig, song, spec } = tableOf('KRSTVM'); const j = SigilPlan.renderJob(song, sig, { sr: 8000, spb: 0.5, passes: 4, spec, flow: false });
    const c = new SigilDSP.Core(8000, { warm: false }); c.command({ type: 'plan', events: j.events, count: j.count, sections: j.sections, nSec: j.nSec, total: j.total, bpm: j.bpm, passes: j.passes, auto: j.auto });
    c.command({ type: 'params', motion: j.params.motion, evolve: j.params.evolve }); c.command({ type: 'play', beat: 0, pass: 2 });
    return { sets: j.auto.sets, evo: j.auto.evo, au: c.au && c.au.sets, set: c.auB / j.auto.n }; })()`);
  ok(job.sets === job.au && job.evo === 1 && job.set === 2, `a render job carries every set, and its third pass plays the second evolution, as the stage does`);
});

group('§4 · the switch, Evolution at zero, a patch code, a held letter', () => {
  // (the ledger's Reach is its own amount, set to none here: this is about the movers alone)
  const still = J(`(() => { const { p } = tableOf('KRSTVM', { mEvo: 0, evMotion: 0 }), a = p.auto, out = [];
    for (let pass = 0; pass < 6; pass++) { const c = coreAt(p, pass, 1); out.push(c.auB + '|' + Array.from(c.auD.slice(0, a.n), (x) => x.toFixed(6)).join(',') + '|' + Array.from(c.auS.slice(0, a.n), (x) => x.toFixed(6)).join(',')); }
    return { sets: a.sets, evo: a.evo, same: out.every((x) => x === out[0]), names: a.meta.map((l) => l.name).join(), deal: Motion.deal(buildSigil('KRSTVM')).map((l) => l.name).join() }; })()`);
  ok(still.sets === 1 && still.evo === 0, 'with the switch off the table holds the deal alone, and says the movers are not to evolve');
  ok(still.same && still.names === still.deal, 'and every pass moves exactly as the first, even at full Evolution (no lean, no drift, no new letters waking)');
  const on = J(`tableOf('KRSTVM').p.auto.key !== tableOf('KRSTVM', { mEvo: 0 }).p.auto.key`);
  ok(on, 'turning it changes the table the engine is sent');
  const zero = J(`(() => { const { p } = tableOf('KRSTVM'); return [0, 1, 2, 3].map((pass) => coreAt(p, pass, 0).auB); })()`);
  ok(zero.every((x) => x === 0), 'with Evolution at zero every pass is the first again');
  const code = J(`[SoundDesign.decodePatch(SoundDesign.encodePatch({ mEvo: 0 }, 0)).o.mEvo, SoundDesign.decodePatch(SoundDesign.encodePatch({ mEvo: 1 }, 0)).o.mEvo]`);
  ok(code[0] === 0 && code[1] === 1, 'the switch travels in a patch code (a link, a library entry)');
  const def = J(`[SigilPlan.defaultSpec(buildSigil('KRSTVM'), composeSong(buildSigil('KRSTVM'))).P.mEvo, tableOf('KRSTVM').p.auto.evo]`);
  ok(def[0] === 1 && def[1] === 1, 'and it is on unless the patch says otherwise');
  const held = J(`(() => { const sig = buildSigil('KRSTVM'), song = composeSong(sig); const t = Motion.bake(song, sig, { mute: 1 << 2 });
    return t.all.every((set) => set[2].resting && set[2].muted) && t.all.every((set) => set.filter((l) => l.muted).length === 1)
      && Array.from({ length: t.sets - 1 }, (_, s) => t.evoCurves.subarray((s * t.n + 2) * 2 * t.len, (s * t.n + 3) * 2 * t.len).every((x) => x === 0)).every(Boolean); })()`);
  ok(held, 'a letter held still is held in every set, whatever it has hold of');
});

group('§5 · the ledger: every pass a block of the chain, and every block heard', () => {
  const D = 'SigilDSP';
  const chainOk = J(`(() => { const sig = buildSigil('KRSTVM'), L = Evolve.ledger(sig, {});
    for (let b = 1; b < L.n; b++) { const prev = Evolve.chain(sig, 0, b + 1)[b - 1], buf = new Uint8Array(33); buf.set(prev); buf[32] = b; if (toHex(SHA256(buf)) !== L.hex[b]) return false; }
    return true; })()`);
  ok(chainOk, 'each block is the SHA-256 of the one before it and its number: a true chain');
  const det = J(`(() => { const s = buildSigil('PLNGR'), a = Evolve.ledger(s, { evAlg: 0.33 }), A = Array.from(a.data).join(); Evolve.ledger(buildSigil('KRSTVM'), {});
    const b = Evolve.ledger(s, { evAlg: 0.33 }); return [A === Array.from(b.data).join(), Evolve.ledger(s, { evSeed: 1 }).hex[3] !== a.hex[3]]; })()`);
  ok(det[0] && det[1], 'the same sigil and settings make the same ledger, and another chain makes another one');
  const gen = J(`(() => { const { p } = tableOf('KRSTVM'); const c = coreAt(p, 0, 1), d = coreAt({ ...p, ev: null }, 0, 1);
    return [c.evOn, c.evPitch, Array.from(c.pgT).join() === Array.from(d.pgT).join(), Array.from(p.ev.data.slice(0, ${D}.EVS)).every((x) => x === 0)]; })()`);
  ok(!gen[0] && gen[1] === 1 && gen[2] && gen[3], 'the genesis (pass 1) is the rite as written: no colour, no key, no part moved');
  const every = J(`(() => { const bad = []; let keyMoves = 0, n = 0;
    for (const w of ${JSON.stringify(WORDS)}) for (const alg of [0, 0.2, 0.4, 0.6, 0.8]) for (const arcade of [false, true]) {
      const L = Evolve.ledger(buildSigil(w), { evAlg: alg, engine: arcade ? 1 : 0 }, arcade), S = ${D}.EVS;
      for (let b = 1; b < L.n; b++) { n++;
        const blk = L.data.subarray(b * S, (b + 1) * S), prev = L.data.subarray((b - 1) * S, b * S);
        let size = 0, diff = 0; for (let i = 0; i < S; i++) { size = Math.max(size, Math.abs(blk[i])); diff = Math.max(diff, Math.abs(blk[i] - prev[i])); }
        if (size < 0.05 || diff < 0.02) bad.push(w + ':' + alg + (arcade ? 'a' : '') + ' #' + b);
        if (Evolve.read(L, b, 0.5).key !== 0) keyMoves++; } }
    return { bad: bad.slice(0, 5), nb: bad.length, n, keyMoves }; })()`);
  ok(every.nb === 0, `every block after the genesis changes the sound, and not as the block before it did (${every.n} blocks, every algorithm, cube and arcade)`, JSON.stringify(every.bad));
  ok(every.keyMoves > every.n * 0.15, `and at the resting amounts the key moves on ${Math.round(100 * every.keyMoves / every.n)}% of passes`);
  const algos = J(`(() => { const s = buildSigil('TSMYWLFNHBK'), v = (alg) => Evolve.ledger(s, { evAlg: alg }).values;
    const dist = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length; };
    const pts = [0, 0.2, 0.4, 0.6, 0.8].map(v), apart = []; for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) apart.push(dist(pts[i], pts[j]));
    return { minApart: Math.min(...apart), step: dist(v(0.3), v(0.302)) }; })()`);
  ok(algos.minApart > 0.15, `the five algorithms are five ways to evolve (the nearest two differ by ${algos.minApart.toFixed(2)} a gene)`);
  ok(algos.step < 0.02, `and the ring is a continuum: a nudge of the light changes the ledger by a nudge (${algos.step.toFixed(4)})`);
  const rate = J(`(() => { const s = buildSigil('KRSTVM'), ch = (r) => { const L = Evolve.ledger(s, { evAlg: 0.2, evRate: r }), V = L.values, G = L.G; let d = 0; for (let b = 2; b < 12; b++) for (let g = 0; g < G; g++) d += Math.abs(V[b * G + g] - V[(b - 1) * G + g]); return d / (10 * G); }; return [ch(0), ch(0.5), ch(1)]; })()`);
  ok(rate[0] < rate[1] && rate[1] < rate[2], `the rate is how much changes from one pass to the next (${rate.map((x) => x.toFixed(2)).join(' < ')})`);

  // the core plays a block exactly
  const play = J(`(() => { const S = ${D}, { p } = tableOf('KRSTVM', { evKey: 1, evolve: 1 }); const L = p.ev;
    let pass = 1; while (pass < 32 && Evolve.read(L, pass, 1).key === 0) pass++;
    const c = coreAt({ ...p, auto: null }, pass, 1), st = Evolve.read(L, pass, 1).key;   // (no movers: the block alone)
    const fm = new Float64Array(S.STRIDE); fm[S.EV.KIND] = S.KIND.ARC_FM; fm[S.EV.BUS] = S.BUS.lead; fm[S.EV.F] = 440; fm[S.EV.DUR] = 1; fm[S.EV.VEL] = 0.8; fm[S.EV.P0] = 1; fm[S.EV.P1] = 1;
    const kit = new Float64Array(S.STRIDE); kit.set(fm); kit[S.EV.KIND] = S.KIND.ARC_NOISE; kit[S.EV.BUS] = S.BUS.drums; kit[S.EV.F] = 3000; kit[S.EV.P1] = 0.1;
    c.spawn(fm, 0, 0, 0, 0); c.spawn(kit, 0, 0, 0, 0);
    const vs = c.voices.filter((v) => v.active), f = vs.find((v) => v.kind === S.KIND.ARC_FM), k = vs.find((v) => v.kind === S.KIND.ARC_NOISE);
    const bo = L.data[c.evBlk * S.EVS + S.EV_COL + S.PA.BRIGHT], pb = c.rowAt(0), want = S.autoApply(p.sections[S.PA.BRIGHT], bo, 0, 1);
    return { pass, st, f: f.f, k: k.p[0] * 8000, bright: [c.rowS[pb + S.PA.BRIGHT], want], blk: c.evBlk }; })()`);
  ok(play.st !== 0 && Math.abs(play.f - 440 * Math.pow(2, play.st / 12)) < 1e-9, `pass ${play.pass + 1} is in another key (${play.st > 0 ? '+' : ''}${play.st} semitones): a pitched part sounds there (${play.f.toFixed(2)} Hz)`);
  ok(Math.abs(play.k - 3000) < 1e-6, 'and the kit is never transposed');
  ok(Math.abs(play.bright[0] - play.bright[1]) < 1e-12, 'its colour is the block’s, laid over the section as a mover is');
  const parts = J(`(() => { const S = ${D}, { p } = tableOf('KRSTVM', { evMix: 1 }); const c = coreAt(p, 3, 1), d = coreAt({ ...p, ev: null }, 3, 1), b = c.evBlk;
    return S.BUS_NAMES.slice(0, 8).map((n, i) => [20 * Math.log10(c.pgT[i] / d.pgT[i]), p.ev.data[b * S.EVS + S.EV_BUS + i]]); })()`);
  ok(parts.every(([a, b]) => Math.abs(a - b) < 1e-9) && parts.some(([a]) => Math.abs(a) > 1), `its parts are the block’s, in dB (${parts.map(([a]) => a.toFixed(1)).join(' ')})`);
  const zero = J(`(() => { const { p } = tableOf('KRSTVM'); const c = coreAt(p, 4, 0); return [c.evOn, c.evPitch]; })()`);
  ok(!zero[0] && zero[1] === 1, 'with Evolution at zero no block is heard');
  const job = J(`(() => { const S = ${D}, { sig, song, spec, p } = tableOf('BRKDWN'); const j = SigilPlan.renderJob(song, sig, { sr: 8000, spb: 0.5, passes: 4, spec, flow: false });
    const same = Array.from(j.ev.data).join() === Array.from(p.ev.data).join();
    const c = new S.Core(8000, { warm: false }); c.command({ type: 'plan', events: j.events, count: j.count, sections: j.sections, nSec: j.nSec, total: j.total, bpm: j.bpm, passes: j.passes, auto: j.auto, ev: j.ev });
    c.command({ type: 'params', motion: j.params.motion, evolve: j.params.evolve }); c.command({ type: 'play', beat: 0, pass: 2 });
    const live = coreAt(p, 2, j.params.evolve);
    return [same, c.evBlk === live.evBlk && c.evSt === live.evSt && Array.from(c.evOff).join() === Array.from(live.evOff).join() && Array.from(c.pgT).join() === Array.from(live.pgT).join()]; })()`);
  ok(job[0] && job[1], 'a render job carries the very ledger the stage holds, and its third pass is the stage’s third pass, number for number');
  const heard = J(`(() => { const { sig, song, spec } = tableOf('KRSTVM', { evolve: 1 }); const j = SigilPlan.renderJob(song, sig, { sr: 11025, spb: song.spb, passes: 2, spec, flow: false });
    const T = Math.min(20, song.total * song.spb), a = SigilDSP.renderRange(j, T + 1, T + 9, 0), b = SigilDSP.renderRange(j, 1, 9, 0); let fin = true, pk = 0, d = 0;
    for (let i = 0; i < a.L.length; i++) { if (!Number.isFinite(a.L[i])) fin = false; pk = Math.max(pk, Math.abs(a.L[i])); }
    return { fin, pk }; })()`);
  ok(heard.fin && heard.pk > 0.01 && heard.pk < 4, `an evolved pass renders: every sample a number, peak ${heard.pk.toFixed(2)}`);
  const code = J(`(() => { const o = { evAlg: 0.42, evRate: 0.8, evSeed: 7, evTimbre: 0.9, evMix: 0.3, evKey: 1, evMotion: 0.2 }; const b = SoundDesign.decodePatch(SoundDesign.encodePatch(o, 0)).o; return Object.keys(o).every((k) => b[k] === o[k]); })()`);
  ok(code, 'every setting travels in a patch code (a link, a library entry)');
  const own = J(`['KRSTVM', 'PLNGR', 'BRKDWN', 'MNJ'].map((w) => Evolve.derive(buildSigil(w).hash).evAlg)`);
  ok(new Set(own).size >= 3, `each sigil stands at its own place on the ring (${own.join(', ')})`);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

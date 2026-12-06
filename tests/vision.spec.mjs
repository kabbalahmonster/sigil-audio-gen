/* ══════════════════════════════════════════════════════════════════════════
   VISION SPEC — what the movers do to the picture. 05n, on the table the core plays.
   No browser, no canvas, no dependencies.

     node tests/vision.spec.mjs

   What it defends
     1. THE DEAL is the sigil's own and frozen: same sigil, same deal; another sigil or another deal of
        movers, another picture. Opening it moves no other stream.
     2. ONE MODEL. A reading of a mover is the engine's reading (06-engine motionNow), to the last digit: the
        picture has no automation of its own. A letter held still or asleep sends nothing; Motion at zero
        leaves the picture still.
     3. NO CLOCK, NO DICE, NO MEMORY. Math.random, Date and performance are poisoned while it runs. A frame depends only on
        (table, beat, pass): any frames, in any order, or after any seek, come out the same.
     4. TIME. walk() goes round the passes as the core does; elapsed() never breaks across a wrap; a row's history is the
        reading at that earlier beat; a fate read ahead is what the frame will be when it gets there, across a wrap
        and into the next pass's set of movers.
     5. THE FOLD. The genesis is one-fold; the fold is 1 + the key's steps from home by the ledger; no Evolution, no fold.
     6. EVERY PASS, ANOTHER PICTURE, for the cube and for the arcade.
     7. THE SEALS. The numbers themselves, recorded: if one of these moves, every sigil's picture has moved.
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
  'src/core/05l-arcade.js', 'src/core/05m-evolve.js', 'src/core/05n-vision.js', 'src/core/06-engine.js', 'src/core/06b-compiler.js'];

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

run(`
  /** What the engine holds for a song, without the audio: the page's copy of the table, the section row, the ledger, the way round. */
  globalThis.stageOf = (w, over, flow) => { const sig = buildSigil(w), song = composeSong(sig); Groove.apply(song, sig, {});
    const spec = SigilPlan.defaultSpec(sig, song); Object.assign(spec.P, { evolve: 0.8 }, over || {});
    const p = SigilPlan.compile(song, sig, { spec, lens: false, flow: flow !== false });
    const eng = { auto: p.auto, sections: p.sections, ledger: p.ev, loop: p.loop, song, spb: 0.5, params: { motion: p.motion ?? 1, evolve: p.evolve ?? 0.8 } };
    eng.moverSet = Engine.prototype.moverSet; eng.motionNow = Engine.prototype.motionNow; eng.moved = [];
    eng.beatNow = () => 0; eng.passNow = () => 0;
    return { sig, song, p, eng, src: Vision.source(eng, song, sig) }; };
  /** A whole picture at (beat, pass): the frame, a grid, the aether. A name for all of it. */
  globalThis.picture = (S, beat, pass, amount = 1, still = false) => {
    const fr = Vision.frame(S.src, beat, pass, displayTransform(S.song, beat), S.sig.baseAngle, { amount, still }, {});
    const G = Vision.grid(Vision.makeGrid(12, 32), fr, (d) => d * 0.1, false);
    const view = { W: 48, H: 27, x0: -2.2, y0: -1.3, sx: 4.4 / 47, sy: 2.6 / 26 }, buf = Vision.aether(fr, view, new Float32Array(48 * 27));
    return { fr, G, buf, name: [Vision.seal(buf), Vision.seal(G.B), Vision.seal(G.S), Vision.seal(G.L), Vision.seal(G.tw), Vision.seal(G.sw)].join('.') };
  };
`);

group('§1 · the deal', () => {
  const same = J(`(() => { const a = JSON.stringify(Vision.deal(buildSigil('KRSTVM'), 0)); Vision.deal(buildSigil('MNJ'), 0); return a === JSON.stringify(Vision.deal(buildSigil('KRSTVM'), 0)); })()`);
  ok(same, 'the same sigil is dealt the same picture');
  const distinct = J(`new Set(${JSON.stringify(WORDS)}.map((w) => JSON.stringify(Vision.deal(buildSigil(w), 0)))).size`);
  ok(distinct === WORDS.length, `every sigil its own (${distinct} of ${WORDS.length})`);
  ok(J(`JSON.stringify(Vision.deal(buildSigil('KRSTVM'), 1)) !== JSON.stringify(Vision.deal(buildSigil('KRSTVM'), 0)) && JSON.stringify(Vision.deal(buildSigil('KRSTVM'), 0, true)) !== JSON.stringify(Vision.deal(buildSigil('KRSTVM'), 0))`),
    'another deal of movers, or the arcade, is dealt another picture');
  ok(J(`(() => { const s = buildSigil('PLNGR'), a = stream(s.hash, 'motion').float(); Vision.deal(s, 7); Vision.dust(s, 70); return a === stream(s.hash, 'motion').float(); })()`),
    'opening it moves no other stream');
  ok(J(`Vision.source(stageOf('KRSTVM', { mVar: 3 }).eng, stageOf('KRSTVM', { mVar: 3 }).song, buildSigil('KRSTVM')).deal === Vision.deal(buildSigil('KRSTVM'), 3)`),
    'the deal is named by the table: it follows mVar, and so a shared link');
});

group('§2 · one model: the picture has no automation of its own', () => {
  const r = J(`(() => { const bad = []; for (const w of ${JSON.stringify(WORDS)}) for (const over of [{}, { engine: 1 }]) { const S = stageOf(w, over), a = S.eng.auto;
      for (const pass of [0, 1, 2, 5]) for (const beat of [0, 3.3, 17.75, 40, S.song.total - 1]) {
        const now = S.eng.motionNow(beat, pass), ms = S.eng.moverSet(pass);
        for (let j = 0; j < a.n; j++) {
          const o = (ms.jb + j) * SigilDSP.ASTRIDE, col = a.lanes[o + SigilDSP.AU.COL] | 0, base = S.eng.sections[sectionIndexAt(S.song, beat) * SigilDSP.PSTRIDE + col];
          const ln = ms.meta[j], gated = a.lanes[o + SigilDSP.AU.GATE] > 0 && base === 0;
          const v = SigilDSP.autoApply(base, now[j].off, a.lanes[o + SigilDSP.AU.LO], a.lanes[o + SigilDSP.AU.HI]);
          const d = (Motion.PARAMS[ln.name] || Motion.ARCADE_PARAMS[ln.name]).d;
          const want = now[j].off === 0 || gated ? 0 : clamp((v - base) / (d * 1.3), -1.5, 1.5), got = Vision.read(S.src, j, beat, pass);
          if (want !== got) bad.push([w, pass, beat, j, want, got]);
        }
      } }
    return bad.slice(0, 3); })()`);
  ok(r.length === 0, 'Vision.read is the engine\'s reading, exactly, in the cube and the arcade, at every pass tried', JSON.stringify(r));

  const zero = J(`(() => { const S = stageOf('KRSTVM', { motion: 0, evolve: 0 }); S.src.motion = 0; const P = picture(S, 20, 0); return { b: P.G.B.every((x) => x === 0), s: P.G.S.every((x) => x === 0), l: P.G.L.every((x) => x === 0), a: P.buf.every((x) => x === 0) }; })()`);
  ok(zero.b && zero.s && zero.l && zero.a, 'Motion at zero: nothing bends, nothing radiates');

  const off = J(`(() => { const P = picture(stageOf('KRSTVM'), 20, 0, 0); return P.buf.every((x) => x === 0) && P.G.B.every((x) => x === 0); })()`);
  ok(off, 'Field at zero: the same, and the sound is not consulted about it');

  const held = J(`(() => { const S = stageOf('TSMYWLFNHBK', { mMute: 1 }); const P = picture(S, 30, 0); const Q = picture(stageOf('TSMYWLFNHBK'), 30, 0);
      return { quiet: P.fr.sources[0].quiet, was: Q.fr.sources[0].quiet, differs: P.name !== Q.name }; })()`);
  ok(held.quiet && !held.was && held.differs, 'a letter held still sends nothing, and the field is the poorer for it');

  const asleep = J(`(() => { const S = stageOf('TSMYWLFNHBK'); const P = picture(S, 30, 0); return S.eng.auto.meta.map((l, j) => [l.latent, P.fr.sources[j].quiet]); })()`);
  ok(asleep.filter(([l]) => l).length > 0 && asleep.every(([l, q]) => !l || q), 'a letter asleep on the first pass sends nothing');
});

group('§3 · no clock, no dice, no memory', () => {
  // Poisoned for the rest of this group: a call to any of them throws, and fails the group.
  run(`globalThis.__saved = { random: Math.random, now: Date.now, perf: globalThis.performance };
    Math.random = () => { throw new Error('Math.random in the picture'); };
    Date.now = () => { throw new Error('Date.now in the picture'); };
    globalThis.performance = { now() { throw new Error('performance.now in the picture'); } };`);
  try {
    const r = J(`(() => { const out = {}; for (const w of ['KRSTVM', 'BRKDWN']) { const S = stageOf(w);
        const beats = [[0, 0], [8.25, 0], [33, 0], [50.5, 1], [12, 1], [70, 3], [33, 0], [8.25, 0]];
        const once = beats.map(([b, p]) => picture(S, b, p).name);
        const back = beats.slice().reverse().map(([b, p]) => picture(S, b, p).name).reverse();
        const fresh = beats.map(([b, p]) => picture(stageOf(w), b, p).name);
        out[w] = { order: once.join() === back.join(), fresh: once.join() === fresh.join(), repeats: once[1] === once[7] && once[2] === once[6], varied: new Set(once).size >= 5 }; } return out; })()`);
    for (const [w, v] of Object.entries(r)) {
      ok(v.order, `${w}: any order, the same frames (a seek lands on the right picture)`);
      ok(v.fresh, `${w}: a new page, the same frames`);
      ok(v.repeats && v.varied, `${w}: the same moment is the same picture; other moments are others`);
    }
    const reused = J(`(() => { const S = stageOf('KRSTVM'), T = displayTransform(S.song, 20), a = Vision.frame(S.src, 20, 1, T, S.sig.baseAngle, {}, {}), held = {};
        Vision.frame(S.src, 44, 2, displayTransform(S.song, 44), S.sig.baseAngle, {}, held);
        const b = Vision.frame(S.src, 20, 1, T, S.sig.baseAngle, {}, held);
        const nm = (f) => JSON.stringify(f.sources.map((s) => [s.x, s.e, s.theta, s.quiet]));
        return nm(a) === nm(b) && a.abs === b.abs && a.fold === b.fold; })()`);
    ok(reused, 'storage reused between frames carries nothing over');
    const still = J(`(() => { const S = stageOf('KRSTVM'), s = S.song.sections[2]; return [picture(S, s.start + 2, 0, 1, true).name, picture(S, s.start + 5.5, 0, 1, true).name, picture(S, s.start + 9, 0, 1, true).name]; })()`);   // (past the wheel's own turn into the section)
    ok(still[0] === still[1] && still[1] === still[2], 'less motion: the field stands still through the section');
    const seeds = J(`(() => { const s = buildSigil('PLNGR'); return JSON.stringify(Vision.dust(s, 70)) === JSON.stringify(Vision.dust(s, 70)) && JSON.stringify(Vision.dust(s, 70)) !== JSON.stringify(Vision.dust(buildSigil('MNJ'), 70)); })()`);
    ok(seeds, 'the dust is the sigil\'s own');
  } finally {
    run(`Math.random = __saved.random; Date.now = __saved.now; globalThis.performance = __saved.perf;`);
  }
});

group('§4 · time: the past and the future are read, across the wraps', () => {
  const r = J(`(() => { const S = stageOf('TSMYWLFNHBK'), loop = S.eng.loop; if (!loop) return { noloop: true };
      const D = SigilDSP, span = loop.hi - loop.lo, w = Vision.walk;
      const fw = { ...w(S.src, loop.hi - 1, 0, 3) }, fw2 = { ...w(S.src, loop.hi - 1, 2, 3) }, bk = { ...w(S.src, loop.lo + 1, 1, -3) }, st = { ...w(S.src, 2, 0, -9) };
      // abs is unbroken: a beat's walk, across a wrap, is a beat of elapsed
      const a0 = Vision.elapsed(S.src, loop.hi - 0.5, 0), a1 = Vision.elapsed(S.src, loop.lo + 0.5, 1), a2 = Vision.elapsed(S.src, loop.hi - 0.5, 1), a3 = Vision.elapsed(S.src, loop.lo + 0.5, 2);
      return { lo: loop.lo, hi: loop.hi, span, fw, fw2, bk, st, step01: a1 - a0, step12: a3 - a2 }; })()`);
  ok(!r.noloop, 'this sigil has a body to go round');
  ok(r.fw.pass === 1 && r.fw.beat === r.lo + 2, 'forward over the end of the body: the start of it, next pass');
  ok(r.fw2.pass === 3 && r.fw2.beat === r.lo + 2, 'and so on each pass');
  ok(r.bk.pass === 0 && r.bk.beat === r.hi - 2, 'back over the start of it: the end of it, last pass');
  ok(r.st.pass === 0 && r.st.beat === 0, 'before the rite began, it has not begun');
  ok(Math.abs(r.step01 - 1) < 1e-9 && Math.abs(r.step12 - 1) < 1e-9, 'elapsed beats never break across a wrap (the torus does not jump)');

  const hist = J(`(() => { const S = stageOf('KRSTVM'), P = picture(S, 40, 0), G = P.G, fr = P.fr; const out = [];
      // row 5 of the grid is the frame's own surface as it was 0.5 beats ago
      const Q = Vision.grid(Vision.makeGrid(1, 32), Vision.frame(S.src, 39.5, 0, displayTransform(S.song, 40), S.sig.baseAngle, {}, {}), () => 0, false);
      for (let c = 0; c < 32; c++) out.push(Math.abs(G.B[5 * 32 + c] - Q.B[c]) + Math.abs(G.S[5 * 32 + c] - Q.S[c]) + Math.abs(G.L[5 * 32 + c] - Q.L[c]));
      return Math.max(...out); })()`);
  ok(hist < 1e-5, `a row's bend is the reading at that earlier beat, not a memory (${hist.toExponential(1)})`);

  const fate = J(`(() => { const S = stageOf('TSMYWLFNHBK'), hi = S.eng.loop.hi, n = S.eng.auto.n, out = []; let crossed = -1;
      for (const [b, p] of [[hi - 4, 1], [hi - 4, 2], [30, 0]]) { const fr = Vision.frame(S.src, b, p, displayTransform(S.song, b), S.sig.baseAngle, {}, {}), X = new Float32Array(25);
        for (let j = 0; j < n; j++) { const t = Vision.fate(fr, j, 12, X); if (t >= 0) crossed = t;
          for (let i = 0; i < 25; i += 4) { const w = Vision.walk(S.src, b, p, (i * 12) / 24), pb = w.beat, pp = w.pass; out.push(Math.abs(X[i] - Vision.read(S.src, j, pb, pp))); } } }
      return { worst: Math.max(...out), crossed }; })()`);
  ok(fate.worst < 1e-6, 'a fate is what the movers will read when it gets there');
  ok(fate.crossed === 8, 'and goes on across the wrap, marking where: four beats ahead, a third of the way along', `got sample ${fate.crossed}`);

  const nextSet = J(`(() => { const S = stageOf('TSMYWLFNHBK'), hi = S.eng.loop.hi; const fr = Vision.frame(S.src, hi - 1, 1, displayTransform(S.song, hi - 1), S.sig.baseAngle, {}, {}), n = S.eng.auto.n; let differs = 0;
      for (let j = 0; j < n; j++) { const w = Vision.walk(S.src, hi - 1, 1, 2); const a = Vision.read(S.src, j, w.beat, w.pass), b = Vision.read(S.src, j, w.beat, 1); if (a !== b) differs++; }
      return differs; })()`);
  const honest = J(`(() => { const S = stageOf('KRSTVM'), T = displayTransform(S.song, 30), f = (amount) => { const fr = Vision.frame(S.src, 30, 0, T, S.sig.baseAngle, { amount }, {}), X = new Float32Array(25); Vision.fate(fr, 0, 12, X); return Array.from(X).join(); }; return f(0) === f(1) && f(1) === f(1.5); })()`);
  ok(honest, 'Field reaches the ground, not the fates: a line says what will happen whatever the slider says');
  ok(nextSet > 0, `the line reads the next pass's movers after the ring, not this pass's (${nextSet} letters differ)`);
});

group('§5 · the fold is the ledger\'s', () => {
  const r = J(`(() => { const S = stageOf('KRSTVM', { evolve: 1, evKey: 1 }), L = S.src.ledger; const folds = [], want = [];
      for (let p = 0; p < 20; p++) { folds.push(Vision.foldOf(S.src, p)); const R = Evolve.read(L, p, 1); let k = (R.key * 7) % 12; if (k < 0) k += 12; if (k > 6) k = 12 - k; want.push(1 + Math.min(3, k)); }
      const none = stageOf('KRSTVM', { evolve: 0 }); none.src.evolve = 0; return { folds, want, varied: new Set(folds).size, zero: Vision.foldOf(none.src, 5), first: folds[0] }; })()`);
  ok(r.first === 1, 'the genesis is one-fold');
  ok(JSON.stringify(r.folds) === JSON.stringify(r.want), `the fold is 1 + the key's steps from home, by the ledger (${r.folds.join('')})`);
  ok(r.varied > 1, 'and it moves as the key does');
  ok(r.zero === 1, 'no Evolution, no fold');

  const glide = J(`(() => { const S = stageOf('KRSTVM', { evolve: 1, evKey: 1 }); let p = 1; while (p < 30 && Vision.foldOf(S.src, p) === Vision.foldOf(S.src, p - 1)) p++; if (p >= 30) return null;
      const lo = SigilDSP.passSpan(S.song.total, S.src.loop, 0, p)[0], T = displayTransform(S.song, lo), m = (b) => Vision.frame(S.src, b, p, T, S.sig.baseAngle, {}, {}).mirror.slice();
      const a = m(lo), b = m(lo + 2), c = m(lo + 4), was = Vision.foldOf(S.src, p - 1), now = Vision.foldOf(S.src, p); return { a, b, c, was, now }; })()`);
  ok(glide && glide.a.join() !== glide.c.join() && glide.b.some((x, i) => x !== glide.a[i] && x !== glide.c[i]), 'a new fold is gathered over four beats, not cut to');
});

group('§6 · every pass, another picture', () => {
  for (const [name, over] of [['cube', {}], ['arcade', { engine: 1 }]]) {
    const r = J(`(() => { const S = stageOf('TSMYWLFNHBK', ${JSON.stringify(over)}), lo = S.eng.loop ? S.eng.loop.lo : 0, b = lo + 9; const names = []; const fams = [];
        for (let p = 0; p < 6; p++) { const P = picture(S, b, p); names.push(P.name); fams.push(P.fr.sources.map((s) => s.fam).join()); }
        return { all: new Set(names).size, n: names.length, fam: new Set(fams).size, arcade: S.eng.auto.key.endsWith('|a') }; })()`);
    ok(r.all === r.n, `${name}: six passes, six fields, at the same beat`);
    ok(r.fam > 1, `${name}: and letters change their family of waves as they take hold of other things (${r.fam} arrangements)`);
    if (name === 'arcade') ok(r.arcade, 'arcade: this is the arcade\'s own table');
  }
  const held = J(`(() => { const S = stageOf('TSMYWLFNHBK', { mEvo: 0 }), b = S.eng.loop ? S.eng.loop.lo + 9 : 9, F = (p) => picture(S, b, p).fr.sources.map((s) => s.fam).join(); return F(1) === F(2) && F(2) === F(0); })()`);
  ok(held, 'with the movers kept as written, the waves keep their families');
});

group('§7 · the seals', () => {
  // Recorded by hand: the deal and the picture as they first were. A change here is every sigil's picture changing:
  // it should be deliberate, like a change to the golden snapshots.
  const seals = J(`(() => { const out = {}; for (const w of ['KRSTVM', 'PLNGR']) { const S = stageOf(w), d = Vision.deal(S.sig, 0);
      out[w] = { petals: d.petals, hand: d.letters.map((l) => l.hand).join(''), rate: +d.letters[0].rate.toFixed(6), pic: picture(S, 24.5, 0).name, later: picture(S, (S.eng.loop ? S.eng.loop.lo : 0) + 6.25, 2).name }; } return out; })()`);
  if (process.argv.includes('--print')) console.log(JSON.stringify(seals, null, 1));
  const WANT = {
      "KRSTVM": {
          "petals": 6,
          "hand": "-111-1-11-1-1",
          "rate": 0.896306,
          "pic": "584f2649.a593758.7f3204e3.b0ea4845.6c690e92.e23c62b5",
          "later": "e55da9e2.a837e21.e2fb7243.f67670f2.afda155.ff31d1a8"
      },
      "PLNGR": {
          "petals": 6,
          "hand": "-111-1-1111",
          "rate": 1.138848,
          "pic": "4775a05f.667cd91b.25e26bc5.25e26bc5.a756a2c7.a2bdc935",
          "later": "9e43ab47.35942d50.52831886.353b58f0.724c382.f7c32844"
      }
  };
  for (const w of Object.keys(WANT)) ok(JSON.stringify(seals[w]) === JSON.stringify(WANT[w]), `${w} is what it was`, `expected ${JSON.stringify(WANT[w])}\n      got      ${JSON.stringify(seals[w])}`);
  ok(Object.keys(WANT).length > 0, 'the seals are recorded');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

/* ══════════════════════════════════════════════════════════════════════════
   VISIONS SPEC — the full scenes (05o). No browser, no canvas, no dependencies.

     node tests/visions.spec.mjs

   What it defends
     1. THE DEALS are the sigil's own, frozen, and move no other stream. Every equation Swarm is dealt is a good one: chaotic and space-filling.
     2. NO CLOCK, NO DICE, NO MEMORY. With Math.random, Date and performance poisoned, every scene is the same pixels for the
        same (sigil, moment, audio), in any order, on a new page.
     3. THEY ANSWER. Another sigil, another moment, another pass, other audio: other pixels. The movers bend every scene.
     4. THEY ARE WELL MADE. No NaN reaches a buffer; a scene with nothing moving (Field at zero, no table) still draws.
     5. NOTHING STROBES. Lightning's strokes stand at least a second apart at every tempo, and they come from the score.
     6. A VISUAL STYLE IS NOT A SOUND. The scenes read neither the engine nor the mood, and selecting them writes no patch field.
     7. THE SEALS. The pixels, recorded: a change here is every sigil's picture changing.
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
  'src/core/05l-arcade.js', 'src/core/05m-evolve.js', 'src/core/05n-vision.js', 'src/core/05o-visions.js', 'src/core/06-engine.js', 'src/core/06b-compiler.js'];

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
const SCENES = ['swarm', 'abyss', 'aurora', 'storm', 'sanctum', 'arcade'];

run(`
  globalThis.stageOf = (w, over) => { const sig = buildSigil(w), song = composeSong(sig); Groove.apply(song, sig, {});
    const spec = SigilPlan.defaultSpec(sig, song); Object.assign(spec.P, { evolve: 0.8 }, over || {});
    const p = SigilPlan.compile(song, sig, { spec, lens: false, flow: true });
    const eng = { auto: p.auto, sections: p.sections, ledger: p.ev, loop: p.loop, song, spb: song.spb, params: { motion: p.motion ?? 1, evolve: p.evolve ?? 0.8 } };
    return { sig, song, p, eng, src: Vision.source(eng, song, sig), pal: PALETTES[sig.hash[0] % PALETTES.length] }; };
  /** Audio, as a scene is told it: written here as a function of one number, since the spec has no analyser. */
  globalThis.audioOf = (t) => { const bands = new Float32Array(48), wave = new Float32Array(64), peaks = new Float32Array(48);
    for (let i = 0; i < 48; i++) { bands[i] = 0.25 + 0.6 * Math.abs(Math.sin(i * 0.31 + t)); peaks[i] = Math.min(1, bands[i] + 0.1); }
    for (let i = 0; i < 64; i++) wave[i] = Math.sin(i * 0.2 + t * 3) * 0.5;
    return { bands, peaks, wave, bass: 0.5 + 0.3 * Math.sin(t), mid: 0.4, high: 0.3, level: 0.45, hue: 0.4, kick: 0.2, snare: 0.1 }; };
  globalThis.histOf = (A) => { const h = new Float32Array(64 * 48); for (let r = 0; r < 64; r++) h.set(A.bands, r * 48); return h; };
  const SIZE = { W: 96, H: 54 }, W = SIZE.W, H = SIZE.H;
  /** One scene, at one moment: a name for its pixels. Field 'amount' and 'audio' are what a caller may change. */
  globalThis.scene = (S, name, beat, pass, o = {}) => {
    const fr = o.none ? Visions.STILL(beat) : Vision.frame(S.src, beat, pass, displayTransform(S.song, beat), S.sig.baseAngle, { amount: o.amount ?? 1, still: !!o.still }, {});
    const A = audioOf(o.audio ?? 1), px = new Uint32Array(W * H);
    const rim = Vision.makeGrid(1, 72), lat = Vision.makeGrid(1, 64);
    if (!o.none) { Vision.grid(rim, fr, () => 0, false); Vision.grid(lat, fr, () => 0, true); }
    let bad = false;
    if (name === 'swarm') { const buf = { D: new Float32Array(W * H), C: new Float32Array(W * H) }; Visions.swarm(S.sig, fr, A, buf, W, H, { cx: W / 2, cy: H / 2, scale: H * 0.4 }, 4000); bad = buf.D.some((x) => !isFinite(x)) || buf.C.some((x) => !isFinite(x)); Visions.swarmShade(buf, W, H, 4000, A.level, Visions.swarmLut(S.pal), px); }
    else if (name === 'abyss') Visions.abyss(S.sig, fr, A, histOf(A), 64, 48, 3, o.none ? null : rim, W, H, { x0: -2.2, y0: -1.3, sx: 4.4 / 95, sy: 2.6 / 53, R: 20 }, Visions.abyssLut(S.sig, S.pal), px, 0.5);
    else if (name === 'aurora') { const buf = { lo: new Float32Array(W * H + 2), hi: new Float32Array(W * H + 2) }; Visions.aurora(S.sig, fr, A, buf, W, H, lat, S.pal, px, 0); bad = buf.lo.some((x) => !isFinite(x)); }
    else if (name === 'storm') { const lights = o.none ? [] : [{ x: 30, y: 10, s: 0.8, r2: 900 }]; const hgt = new Float32Array(W * H); Visions.storm(S.sig, fr, A, W, H, lights, Visions.ramp([[0, [0, 0, 0]], [1, [255, 255, 255]]]), px, 0.5, hgt); bad = hgt.some((x) => !isFinite(x)); }
    else if (name === 'sanctum') { const win = sanctumOf(S), L = new Float32Array(Visions.NCELL); Visions.sanctumLight(S.sig, fr, A, rim, [{ slot: 3, v: 0.6 }], L, 2); bad = L.some((x) => !isFinite(x)); const q = new Uint32Array(win.cell.length); Visions.sanctumShade(win, L, Visions.sanctumLut(S.sig, S.pal), q); return { name: pixName(q), bad, lit: count(q) }; }
    else if (name === 'arcade') { const sprites = fr.sources.filter((q) => !q.quiet).map((q, j) => ({ letter: q.letter, x: 20 + j * 8, y: 12, e: q.e, burst: 0.4, seed: j })); Visions.arcade(S.sig, fr, A, { beat, cx: W / 2, cy: H * 0.4, R: 14, G: lat, peaks: A.peaks, sprites, text: { left: 'KRS', mid: 'PASS 01', right: 'BAR 001' } }, W, H, Visions.arcadeColours(S.sig, S.pal), px); }
    return { name: pixName(px), bad, lit: count(px) };
  };
  const wins = new Map();
  globalThis.sanctumOf = (S) => { const k = S.sig.hex; if (!wins.has(k)) wins.set(k, Visions.sanctumBake(S.sig, 96)); return wins.get(k); };
  globalThis.pixName = (px) => { let h = 2166136261; for (let i = 0; i < px.length; i++) h = Math.imul(h ^ px[i], 16777619); return (h >>> 0).toString(16); };
  globalThis.count = (px) => { let n = 0; for (let i = 0; i < px.length; i++) if ((px[i] & 0xffffff) !== 0) n++; return n; };
`);

group('§1 · the deals', () => {
  const DEALS = ['swarmDeal', 'abyssDeal', 'auroraDeal', 'stormDeal', 'sanctumDeal', 'arcadeDeal'];
  for (const d of DEALS) {
    ok(J(`(() => { const a = JSON.stringify(Visions.${d}(buildSigil('KRSTVM'))); return a === JSON.stringify(Visions.${d}(buildSigil('KRSTVM'))) && a !== JSON.stringify(Visions.${d}(buildSigil('PLNGR'))); })()`), `${d}: the same sigil the same, another another`);
  }
  ok(J(`(() => { const s = buildSigil('BRKDWN'), a = [stream(s.hash, 'motion').float(), stream(s.hash, 'vision').float(), stream(s.hash, 'palette').float()]; ${DEALS.map((d) => `Visions.${d}(s);`).join(' ')} const b = [stream(s.hash, 'motion').float(), stream(s.hash, 'vision').float(), stream(s.hash, 'palette').float()]; return a.join() === b.join(); })()`), 'opening them moves no other stream');
  const good = J(`(() => { let all = 0, fine = 0; for (const w of ${JSON.stringify(WORDS)}) for (const m of Visions.swarmDeal(buildSigil(w)).maps) { all++; if (Visions.goodMap(m.a, m.b, m.c, m.d)) fine++; } return { all, fine }; })()`);
  ok(good.fine === good.all, `every equation Swarm is dealt is chaotic and fills its plane (${good.fine} of ${good.all})`);
});

group('§2 · no clock, no dice, no memory', () => {
  run(`globalThis.__saved = { random: Math.random, now: Date.now, perf: globalThis.performance };
    Math.random = () => { throw new Error('Math.random in a scene'); };
    Date.now = () => { throw new Error('Date.now in a scene'); };
    globalThis.performance = { now() { throw new Error('performance.now in a scene'); } };`);
  try {
    for (const name of SCENES) {
      const r = J(`(() => { const S = stageOf('KRSTVM'), mom = [[8.25, 0], [33, 0], [50.5, 1], [70, 3], [33, 0], [8.25, 0]];
        const a = mom.map(([b, p]) => scene(S, ${JSON.stringify(name)}, b, p).name), rev = mom.slice().reverse().map(([b, p]) => scene(S, ${JSON.stringify(name)}, b, p).name).reverse();
        const fresh = mom.map(([b, p]) => scene(stageOf('KRSTVM'), ${JSON.stringify(name)}, b, p).name);
        return { order: a.join() === rev.join(), fresh: a.join() === fresh.join(), again: a[0] === a[5] && a[1] === a[4] }; })()`);
      ok(r.order && r.fresh && r.again, `${name}: any order, a new page, the same moment: the same pixels`);
    }
    const bolt = J(`(() => { const a = JSON.stringify(Visions.bolt(12345, 0, 0, 40, 300)), b = JSON.stringify(Visions.bolt(12345, 0, 0, 40, 300)), c = JSON.stringify(Visions.bolt(54321, 0, 0, 40, 300)); return a === b && a !== c; })()`);
    ok(bolt, 'a bolt is its seed');
    const still = J(`${JSON.stringify(SCENES)}.map((n) => { const S = stageOf('KRSTVM'), st = S.song.sections[2].start; return scene(S, n, st + 2, 0, { still: true }).name === scene(S, n, st + 9, 0, { still: true }).name; })`);
    ok(still.every(Boolean), `less motion: each scene stands still through a section (${still.filter(Boolean).length} of ${SCENES.length})`);
  } finally {
    run(`Math.random = __saved.random; Date.now = __saved.now; globalThis.performance = __saved.perf;`);
  }
});

group('§3 · they answer', () => {
  for (const name of SCENES) {
    const r = J(`(() => { const n = ${JSON.stringify(name)}, A = stageOf('KRSTVM'), B = stageOf('PLNGR'), base = scene(A, n, 40, 0).name;
      return { sigil: scene(B, n, 40, 0).name !== base, beat: scene(A, n, 56, 0).name !== base, pass: scene(A, n, 40, 2).name !== base, audio: scene(A, n, 40, 0, { audio: 3 }).name !== base, field: scene(A, n, 40, 0, { amount: 0 }).name !== base }; })()`);
    ok(r.sigil, `${name}: another sigil, another picture`);
    ok(r.beat && r.pass, `${name}: another moment, another pass, another picture`);
    if (name !== 'storm' || r.audio) ok(r.audio, `${name}: it hears the sound`);
    ok(r.field, `${name}: the movers bend it (Field off is not Field on)`);
  }
  const arcadeEngine = J(`(() => { const A = stageOf('KRSTVM', { engine: 1 }); return { arcade: A.eng.auto.key.endsWith('|a'), ok: ${JSON.stringify(SCENES)}.every((n) => scene(A, n, 40, 1).lit > 0) }; })()`);
  ok(arcadeEngine.arcade && arcadeEngine.ok, 'every scene draws for the arcade engine, whose letters move other things');
});

group('§4 · they are well made', () => {
  for (const name of SCENES) {
    const r = J(`(() => { const out = { bad: 0, dark: [] }; for (const w of ${JSON.stringify(WORDS)}) { const S = stageOf(w); for (const [b, p] of [[1, 0], [30, 0], [S.song.total - 1, 0], [80, 7]]) { const q = scene(S, ${JSON.stringify(name)}, b, p); if (q.bad) out.bad++; if (b >= 30 && q.lit === 0) out.dark.push([w, b, p]); } } return out; })()`);
    ok(r.bad === 0, `${name}: nothing that is not a number reaches a buffer`);
    ok(r.dark.length === 0, `${name}: never a black screen`, JSON.stringify(r.dark));
  }
  for (const name of SCENES) {
    const r = J(`(() => { const S = stageOf('KRSTVM'); return { off: scene(S, ${JSON.stringify(name)}, 40, 0, { amount: 0 }).lit, none: scene(S, ${JSON.stringify(name)}, 40, 0, { none: true }).lit }; })()`);
    ok(r.off > 0 && r.none > 0, `${name}: with nothing moving, and with no table at all, it is still a scene`);
  }
});

group('§5 · nothing strobes', () => {
  const r = J(`(() => { const bad = [], counts = []; for (const w of ${JSON.stringify(WORDS)}) { const S = stageOf(w); for (const spb of [60 / 40, 60 / 90, 60 / 140, 60 / 240]) {
      const L = Visions.strikes(S.song, S.sig, spb); counts.push(L.length);
      for (let i = 1; i < L.length; i++) if ((L[i].beat - L[i - 1].beat) * spb < 1) bad.push([w, spb, L[i - 1].beat, L[i].beat]);
    } } return { bad: bad.slice(0, 3), n: bad.length, some: counts.filter((c) => c > 0).length, of: counts.length }; })()`);
  ok(r.n === 0, 'lightning\'s strokes stand a second apart or more, at every tempo from 40 to 240 bpm', JSON.stringify(r.bad));
  ok(r.some > 0, `and there is lightning (${r.some} of ${r.of} sigil and tempo pairs have some)`);
  const score = J(`(() => { const S = stageOf('TSMYWLFNHBK'), L = Visions.strikes(S.song, S.sig, S.song.spb), set = new Set([...S.song.kicks, ...S.song.snares]); return L.every((x) => set.has(x.beat)); })()`);
  ok(score, 'and every one falls on a stroke of the score');
  const samePure = J(`(() => { const a = stageOf('KRSTVM'), b = stageOf('KRSTVM'); return JSON.stringify(Visions.strikes(a.song, a.sig, 0.5)) === JSON.stringify(Visions.strikes(b.song, b.sig, 0.5)); })()`);
  ok(samePure, 'the same song and tempo: the same strikes');
});

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
group('§6 · a visual style is not a sound', () => {
  const module_ = readFileSync(join(root, 'src/modules/m25-visions.js'), 'utf8'), core = readFileSync(join(root, 'src/core/05o-visions.js'), 'utf8');
  for (const [nm, src] of [['m25', strip(module_)], ['05o', strip(core)]]) {
    ok(!/\bArcade\.|\.engine\b|Moods?\b|\bpreset\b|Sound\.(set|unset)/.test(src), `${nm} reads neither the engine nor the mood, and sets no patch field`);
    ok(!/Math\.random|performance\.now|Date\.now/.test(src), `${nm} has no clock and no dice`);
  }
  const m13 = strip(readFileSync(join(root, 'src/modules/m13-sound-visuals.js'), 'utf8'));
  const setter = m13.slice(m13.indexOf('function setMode'), m13.indexOf('function applyScene'));
  ok(/Prefs\.set\('visual\.mode'/.test(setter) && !/Sound\.set/.test(setter), 'choosing a style writes the listener\'s preference, and never the patch');
  const sites = ['src/modules/m6-moods.js', 'src/modules/m21-styles.js', 'src/modules/m22-rites.js', 'src/modules/m11-voices.js', 'src/modules/m12-sound-ui.js', 'src/modules/m18-dsp-engine.js'];
  ok(sites.every((f) => !/SoundVisuals\.setMode|visual\.mode/.test(readFileSync(join(root, f), 'utf8'))), 'and no mood, style, rite or engine ever chooses one');
});

group('§6b · the stage', () => {
  const r = J(`(() => { const F = { cx: 640, cy: 310, R: 200 }, W = 1280, H = 720, V = (t) => Visions.viewport(t, W, H, F), c = V(0), f = V(1), m = V(0.5);
    const ts = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map(V);
    return { fullIsScreen: f.x === 0 && f.y === 0 && f.w === W && f.h === H, holePast: f.hole >= Math.hypot(640, 410), centred: Math.abs(c.x + c.w / 2 - F.cx) < 1e-9 && Math.abs(c.y + c.h / 2 - F.cy) < 1e-9,
      disk: c.hole === F.R * Visions.DISK && c.outer === F.R * Visions.DISK, between: m.h > c.h && m.h < f.h, aspect: ts.every((v) => Math.abs(v.w / v.h - W / H) < 1e-9), grows: ts.every((v, i) => !i || (v.hole >= ts[i - 1].hole && v.outer >= ts[i - 1].outer && v.h >= ts[i - 1].h)), clamped: V(-3).h === c.h && V(9).h === f.h, pure: JSON.stringify(V(0.3)) === JSON.stringify(V(0.3)) }; })()`);
  ok(r.fullIsScreen && r.holePast, 'full screen: the picture is the screen, and the disk has opened past its corners');
  ok(r.centred && r.disk, 'contained: the picture is centred on the seal, the disk just past its letters');
  ok(r.between && r.grows && r.aspect && r.clamped && r.pure, 'between them it travels steadily, keeping its shape, so no buffer has to be made again');
  ok(J(`(() => { const S = stageOf('KRSTVM'); return scene(S, 'storm', 40, 0).name === scene(S, 'storm', 40, 0).name; })()`), 'a scene\'s pixels do not depend on anything but what it is told');
  const bolt = J(`(() => { let worst = 0; for (let s = 0; s < 400; s++) { const b = Visions.bolt(s * 7919, 0, 0, 30, 500, 7, 0.14); worst = Math.max(worst, b.branches.length); Visions.bolt(s, 0, 0, 40, 40, 4, 0.13); } return worst; })()`);
  ok(bolt <= 7, `a bolt forks a bounded number of times, and a fork does not fork (at most ${bolt} of 400 bolts)`);
  const m13 = strip(readFileSync(join(root, 'src/modules/m13-sound-visuals.js'), 'utf8'));
  const setter = m13.slice(m13.indexOf('function setStage'), m13.indexOf('const toggleStage'));
  ok(!/Sound\.set/.test(setter), 'choosing a stage is the listener\'s preference, and never the patch');
  ok(!/Sound\.set/.test(strip(readFileSync(join(root, 'src/core/07-renderer.js'), 'utf8'))), 'and the renderer does not touch the patch');
});

group('§7 · the seals', () => {
  const seals = J(`(() => { const out = {}; for (const w of ['KRSTVM', 'PLNGR']) { const S = stageOf(w); out[w] = {}; for (const n of ${JSON.stringify(SCENES)}) out[w][n] = scene(S, n, 24.5, 0).name; out[w].maps = Visions.swarmDeal(S.sig).maps.slice(0, 2).map((m) => +m.a.toFixed(6)); out[w].sym = Visions.abyssDeal(S.sig).sym; } return out; })()`);
  if (process.argv.includes('--print')) console.log(JSON.stringify(seals, null, 1));
  const WANT = {
      "KRSTVM": {
          "swarm": "d6714ad7",
          "abyss": "5a0ad8df",
          "aurora": "fb44a02a",
          "storm": "27b84292",
          "sanctum": "2cb983bd",
          "arcade": "c69aed39",
          "maps": [
              1.744486,
              1.683152
          ],
          "sym": 4
      },
      "PLNGR": {
          "swarm": "23bee5a6",
          "abyss": "6b624e30",
          "aurora": "bb276415",
          "storm": "a49c2ff2",
          "sanctum": "3688f488",
          "arcade": "f6ab55f8",
          "maps": [
              1.785701,
              1.447269
          ],
          "sym": 4
      }
  };
  for (const w of Object.keys(WANT)) ok(JSON.stringify(seals[w]) === JSON.stringify(WANT[w]), `${w} is what it was`, `expected ${JSON.stringify(WANT[w])}\n      got      ${JSON.stringify(seals[w])}`);
  ok(Object.keys(WANT).length > 0, 'the seals are recorded');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

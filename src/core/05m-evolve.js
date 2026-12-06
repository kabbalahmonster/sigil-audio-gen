'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   §5m  EVOLVE — the ledger of the rite · pure, deterministic, no audio context
   --------------------------------------------------------------------------
   The rite loops. Each time it comes round it should be the same rite and a
   different one: in another key, with other parts in front, a brighter or a
   darker cube, the letters reaching further or holding back. This file says
   how, as a LEDGER: a chain of blocks, one per pass.

     THE CHAIN   block 0 (the genesis) is the rite as written: nothing moves.
                 Every block after it is the SHA-256 of the one before
                 (h₀ = SHA-256(sigil ‖ "evolve" ‖ chain), hₚ = SHA-256(hₚ₋₁ ‖ p)),
                 so a pass's character is sealed by every pass before it, the
                 same on every machine, for ever. `evSeed` mints another chain
                 from the same sigil.
     THE GENES   each block is read as GENES, each −1…1:
                   key      a step round the circle of fifths (V, IV, II, ♭VII, VI, ♭III)
                   motion   how far the letters reach this pass
                   parts    each part's level: who is in front, who recedes
                   timbre   an offset for each colour of the sound (the cube's
                            brightness, wavetable, layer, chorus, echo…; the
                            arcade's brightness, FM depth, width, drive…)
     ALGORITHMS  the genes are not the hash itself: an ALGORITHM turns the chain
                 into music. Five of them stand on a ring, and `evAlg` is a
                 place on it, between two neighbours, the way a wavetable
                 position stands between two frames:
                   Drift    a walk: each block a step from the last (the chain, heard)
                   Tide     every gene rises and falls on its own period
                   Bloom    everything opens, gathers, climbs, and stays open
                   Spiral   a spotlight going round: one part, one colour, after another
                   Leap     each block anew: the hash, played as it falls
                 `evRate` is how fast the algorithm is walked: slow, and the
                 rite changes over many passes; fast, and every pass is a leap.
     AMOUNTS     how much of each family is heard (evTimbre, evMix, evKey,
                 evMotion), and over all of them the Evolution (`evolve`),
                 which the DSP core applies, so that it can be turned while
                 the rite plays.

   WHAT THIS FILE PRODUCES is the ledger the core reads (SigilDSP EV_*): per
   block, the key gene, the motion gene, each part's level in dB and each
   section column's offset, all at full Evolution. The core picks the block
   for a pass (SigilDSP.evoBlockOf) and scales it by the Evolution; the page
   reads the very same numbers to draw them. Nothing here is drawn from
   Math.random, a clock or the order things happened in.
   ══════════════════════════════════════════════════════════════════════════ */

const Evolve = (() => {
  'use strict';
  const D = SigilDSP, { PA, BUS, PSTRIDE, EVS, EV_KEY, EV_MOT, EV_BUS, EV_COL } = D;

  /** Blocks in a ledger: the genesis and 32 after it. A rite that goes round more often goes round blocks 1… again. */
  const BLOCKS = 33;

  /** The ring of algorithms, in order: `evAlg` 0…1 goes once round it. */
  const ALGOS = [
    { id: 'drift',  name: 'Drift',  what: 'a walk: each pass a step from the last' },
    { id: 'tide',   name: 'Tide',   what: 'every colour rises and falls on its own period' },
    { id: 'bloom',  name: 'Bloom',  what: 'everything opens, gathers and climbs' },
    { id: 'spiral', name: 'Spiral', what: 'a spotlight going round the parts and colours' },
    { id: 'leap',   name: 'Leap',   what: 'each pass anew: the chain, played as it falls' },
  ];

  /**
   * The genes. `bloom` is the way a gene goes when everything opens (+1 up, −1 down, 0 either way, by the chain).
   *   timbre genes: col (the section column), range (its offset at full, in the column's own units), lo/hi (its limits),
   *                 gate (moves only what the patch has on)
   * ⚠ APPEND ONLY within each list: a gene's place is which byte of a block it reads.
   */
  const PARTS = [
    { id: 'lead', label: 'Lead', bloom: -0.3 }, { id: 'harm', label: 'Choir', bloom: 1 }, { id: 'bell', label: 'Bells', bloom: 0.6 },
    { id: 'pad', label: 'Pad', bloom: 0.8 }, { id: 'bass', label: 'Bass', bloom: 0.3 }, { id: 'arp', label: 'Arp', bloom: 1 },
    { id: 'drums', label: 'Kit', bloom: 0.5 }, { id: 'drone', label: 'Drone', bloom: 0.6 },
  ];
  const TIMBRE = {
    cube: [
      { id: 'bright', label: 'Bright',  col: 'BRIGHT', range: 0.45, lo: 0, hi: 1,  bloom: 1 },
      { id: 'wave',   label: 'Wave',    col: 'WAVE',   range: 5,    lo: 0, hi: 12, bloom: 1 },
      { id: 'layer',  label: 'Layer',   col: 'LAYER',  range: 3,    lo: 0, hi: 8,  bloom: 1 },
      { id: 'sweep',  label: 'Sweep',   col: 'SWEEP',  range: 0.5,  lo: 0, hi: 1,  bloom: 1 },
      { id: 'drift',  label: 'Drift',   col: 'DRIFT',  range: 0.5,  lo: 0, hi: 1,  bloom: 0 },
      { id: 'chorus', label: 'Chorus',  col: 'CHORUS', range: 0.5,  lo: 0, hi: 1,  bloom: 1 },
      { id: 'echo',   label: 'Echo',    col: 'ECHO',   range: 0.45, lo: 0, hi: 1,  bloom: 1 },
      { id: 'sub',    label: 'Sub',     col: 'SUB',    range: 0.35, lo: 0, hi: 1,  bloom: 1 },
      { id: 'breath', label: 'Breath',  col: 'BREATH', range: 0.4,  lo: 0, hi: 1,  bloom: -1 },
      { id: 'throat', label: 'Throat',  col: 'THROAT', range: 1,    lo: -1, hi: 1, bloom: 0 },
      { id: 'grit',   label: 'Grit',    col: 'GRIT',   range: 0.3,  lo: 0, hi: 1,  bloom: 1, gate: true },
    ],
    arcade: [
      { id: 'bright', label: 'Bright',   col: 'BRIGHT', range: 0.45, lo: 0,    hi: 1,   bloom: 1 },
      { id: 'fm',     label: 'FM depth', col: 'AFM',    range: 0.5,  lo: 0,    hi: 1,   bloom: 1 },
      { id: 'pw',     label: 'Pulse W',  col: 'APW',    range: 0.2,  lo: 0.05, hi: 0.5, bloom: -1 },
      { id: 'drive',  label: 'Drive',    col: 'ADRIVE', range: 0.5,  lo: 0,    hi: 1,   bloom: 1 },
      { id: 'decay',  label: 'N·Decay',  col: 'ADECAY', range: 0.7,  lo: 0.25, hi: 2,   bloom: 1 },
      { id: 'space',  label: 'Space',    col: 'ECHO',   range: 0.35, lo: 0.05, hi: 0.8, bloom: 1 },
    ],
  };
  /** A part's level at full Evolution and full Parts, in dB either way (the kit, less). */
  const PART_DB = 12, KIT_SHARE = 0.4;
  /** Gene order in a block's bytes: key, motion, the parts, then the colours. */
  const G_KEY = 0, G_MOT = 1, G_PART = 2, G_TIM = G_PART + PARTS.length;

  /** The resting amounts (patch fields), and the ranges of each. */
  const DEFAULTS = { evRate: 0.5, evSeed: 0, evTimbre: 0.7, evMix: 0.6, evKey: 0.5, evMotion: 0.6 };
  const num = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
  function params(P) {
    const g = (k, lo, hi, d) => clamp(num(P && P[k], d ?? DEFAULTS[k]), lo, hi);
    return {
      alg: g('evAlg', 0, 1, 0.4), rate: g('evRate', 0, 1), seed: Math.round(g('evSeed', 0, 99)),
      timbre: g('evTimbre', 0, 1), mix: g('evMix', 0, 1), key: g('evKey', 0, 1), motion: g('evMotion', 0, 1),
      evolve: g('evolve', 0, 1, 0.5),
    };
  }
  /** Passes of the algorithm walked per pass of the rite: 0.35 (slow) … 1 … 2.1 (fast). */
  const rateOf = (r) => 0.35 * Math.pow(2, r * 2.6);

  /** Each sigil's own place on the ring: its own stream, so nothing else is re-dealt. */
  const own = new Map();
  function derive(hash) {
    const key = String(hash);
    if (!own.has(key)) { const R = stream(hash, 'evolve'); own.set(key, { evAlg: Math.round(R.float() * 100) / 100 }); }
    return { ...own.get(key) };
  }

  /* ── The chain ───────────────────────────────────────────────────────── */
  const chains = new Map();
  /** The chain's blocks (32-byte hashes), as many as asked for: block 0 is h₀. */
  function chain(sigil, seed, count) {
    const key = sigil.hex + ':' + seed;
    let c = chains.get(key);
    if (!c) {
      const lab = new TextEncoder().encode('::evolve:' + seed), b = new Uint8Array(sigil.hash.length + lab.length);
      b.set(sigil.hash); b.set(lab, sigil.hash.length);
      c = [SHA256(b)];
      if (chains.size > 32) chains.clear();
      chains.set(key, c);
    }
    while (c.length < count) {
      const prev = c[c.length - 1], b = new Uint8Array(33);
      b.set(prev); b[32] = c.length & 255;
      c.push(SHA256(b));
    }
    return c;
  }

  /* ── The algorithms: every one a function of τ (how far along it is walked), 0 at τ = 0 ── */
  const smooth = (t) => t * t * (3 - 2 * t);
  const reflect = (x) => { while (x > 1 || x < -1) x = x > 1 ? 2 - x : -2 - x; return x; };

  /**
   * The genes of every block: values[p·G + g], −1…1, before the amounts. Block 0 is all zero.
   */
  function genes(sigil, A, nTim) {
    const G = G_TIM + nTim, rate = rateOf(A.rate), steps = Math.ceil((BLOCKS - 1) * rate) + 3;
    const H = chain(sigil, A.seed, Math.max(steps + 1, BLOCKS)), h0 = H[0];
    // the chain's entropy, gene by gene: e(q, g) for whole steps q of the walk (e(0) = 0: the genesis)
    const e = (q, g) => (q <= 0 ? 0 : H[Math.min(q, H.length - 1)][g % 32] / 127.5 - 1);
    // Drift: the walk, step by step
    const walk = new Float64Array((steps + 1) * G);
    for (let q = 1; q <= steps; q++) for (let g = 0; g < G; g++) walk[q * G + g] = reflect(walk[(q - 1) * G + g] + 0.65 * e(q, g));
    // what each gene is, once: Tide's period and sign, Bloom's way, Spiral's place in its family
    const PER = [3, 4, 5, 6, 8];
    const period = (g) => PER[h0[g % 32] % PER.length], sgn = (g) => (h0[(g + 7) % 32] & 1 ? -1 : 1);
    const bloomOf = (g, tim) => {
      const b = g === G_KEY ? -1 : g === G_MOT ? 1 : g < G_TIM ? PARTS[g - G_PART].bloom : tim[g - G_TIM].bloom;
      return b === 0 ? sgn(g) : b;
    };
    const fam = (g) => (g < G_PART ? [g, 1] : g < G_TIM ? [g - G_PART, PARTS.length] : [g - G_TIM, nTim]);
    const lerpQ = (arr, t, g) => { const q = Math.floor(t), f = smooth(t - q), a = arr(q, g), b = arr(q + 1, g); return a + (b - a) * f; };
    const W = (q, g) => walk[Math.min(q, steps) * G + g];

    const algo = (i, t, g, tim) => {
      switch (i) {
        case 0: return lerpQ(W, t, g);                                                    // Drift
        case 1: return Math.sin((TAU * t) / period(g)) * sgn(g);                           // Tide
        case 2: return bloomOf(g, tim) * (1 - Math.pow(2, -t / 1.5)) * (0.8 + 0.2 * (h0[(g + 13) % 32] / 255)) + 0.12 * lerpQ(e, t, g);   // Bloom
        case 3: {                                                                          // Spiral
          if (g === G_KEY) return Math.sin((TAU * t) / 8);
          const [k, n] = fam(g);
          return Math.cos(TAU * (t / 4 - k / n));
        }
        default: return lerpQ(e, t, g);                                                    // Leap
      }
    };
    return { G, values: (tim) => {
      const out = new Float32Array(BLOCKS * G), f = A.alg * ALGOS.length, i0 = Math.floor(f) % ALGOS.length, i1 = (i0 + 1) % ALGOS.length;
      const w = smooth(f - Math.floor(f));
      for (let p = 1; p < BLOCKS; p++) {
        const t = p * rate, ramp = Math.min(1, t);
        for (let g = 0; g < G; g++) {
          const a = algo(i0, t, g, tim), b = w > 0 ? algo(i1, t, g, tim) : 0;
          out[p * G + g] = clamp(ramp * (a + (b - a) * w), -1, 1);
        }
      }
      return out;
    }, hashes: H.slice(0, BLOCKS) };
  }

  /* ── The ledger ──────────────────────────────────────────────────────── */
  const ledgers = new Map();
  /**
   * The ledger for a sigil and a patch: { key, n, data (n·EVS), lo, hi, gate (PSTRIDE each), ...for the page:
   * hex (each block's hash), genes (what each gene is), values (n·G, −1…1, before the amounts), engine }.
   * The Evolution itself is not in it: the core scales by it, so it can be turned while the rite plays.
   */
  function ledger(sigil, P, arcade = false) {
    // `arcade`: false (the cube), true (the arcade), or an engine's id. A registered engine brings its own colours in its descriptor's `evolve.timbre`.
    const A = params(P), engine = arcade === true ? 'arcade' : arcade || 'cube', tim = timbreOf(engine);
    const key = [sigil.hex, engine, A.alg, A.rate, A.seed, A.timbre, A.mix, A.key, A.motion].join('|');
    if (ledgers.has(key)) return ledgers.get(key);

    const gn = genes(sigil, A, tim.length), G = gn.G, V = gn.values(tim);
    const data = new Float64Array(BLOCKS * EVS), lo = new Float64Array(PSTRIDE), hi = new Float64Array(PSTRIDE), gate = new Float64Array(PSTRIDE);
    for (const t of tim) { const c = PA[t.col]; lo[c] = t.lo; hi[c] = t.hi; gate[c] = t.gate ? 1 : 0; }
    for (let p = 1; p < BLOCKS; p++) {
      const o = p * EVS, v = (g) => V[p * G + g];
      data[o + EV_KEY] = v(G_KEY) * A.key;
      data[o + EV_MOT] = v(G_MOT) * A.motion;
      // the parts: who is in front this pass. The melodic parts are balanced about their mean, so the whole stays as loud
      let mean = 0, nm = 0;
      const db = PARTS.map((pt, k) => { const x = v(G_PART + k) * PART_DB * A.mix * (pt.id === 'drums' ? KIT_SHARE : 1); if (pt.id !== 'drums') { mean += x; nm++; } return x; });
      mean /= nm;
      PARTS.forEach((pt, k) => { data[o + EV_BUS + BUS[pt.id]] = pt.id === 'drums' ? db[k] : db[k] - mean; });
      tim.forEach((t, k) => { data[o + EV_COL + PA[t.col]] += v(G_TIM + k) * t.range * A.timbre; });
    }
    const genesList = [{ id: 'key', label: 'Key', fam: 'key' }, { id: 'motion', label: 'Reach', fam: 'motion' },
      ...PARTS.map((p) => ({ ...p, fam: 'parts' })), ...tim.map((t) => ({ ...t, fam: 'timbre' }))];
    const L = { key, n: BLOCKS, data, lo, hi, gate, hex: gn.hashes.map((h) => toHex(h)), genes: genesList, values: V, G, engine, params: A };
    if (ledgers.size > 24) ledgers.clear();
    ledgers.set(key, L);
    return L;
  }
  /** What the core is sent: the numbers only. */
  const message = (L) => (L ? { n: L.n, data: L.data, lo: L.lo, hi: L.hi, gate: L.gate } : null);

  /* ── Reading a block, as the core does ───────────────────────────────── */
  const ROMAN = { 0: 'I', 7: 'V', '-5': 'V', 5: 'IV', 2: 'II', '-2': '♭VII', '-3': 'VI', 3: '♭III', 6: '♯IV' };
  /** A pass, read: { block, key (semitones), roman, reach (×), parts {id: dB}, cols {COL: offset} }, at an Evolution. */
  function read(L, pass, evolve) {
    const E = clamp(num(evolve, 0.5), 0, 1), b = D.evoBlockOf(pass, L.n), o = b * EVS, d = L.data;
    const st = b && E ? D.evoKey(d[o + EV_KEY], E) : 0;
    const parts = {};
    PARTS.forEach((p) => { parts[p.id] = b ? d[o + EV_BUS + BUS[p.id]] * E : 0; });
    return { block: b, key: st, roman: ROMAN[st] || (st > 0 ? '+' : '') + st, reach: b ? Math.pow(2, d[o + EV_MOT] * E * 2) : 1, parts, hash: L.hex[b] };
  }
  /** Where `evAlg` stands on the ring: the two algorithms either side and how far between them. */
  function standing(alg) {
    const f = clamp(alg, 0, 1) * ALGOS.length, i0 = Math.floor(f) % ALGOS.length, w = f - Math.floor(f);
    return { from: ALGOS[i0], to: ALGOS[(i0 + 1) % ALGOS.length], w, name: w < 0.12 ? ALGOS[i0].name : w > 0.88 ? ALGOS[(i0 + 1) % ALGOS.length].name : `${ALGOS[i0].name} → ${ALGOS[(i0 + 1) % ALGOS.length].name}` };
  }

  /** The colours a pass can change, for an engine: what its ledger's genes are read as. */
  function timbreOf(id) {
    if (TIMBRE[id]) return TIMBRE[id];
    const d = typeof SoundEngines !== 'undefined' && SoundEngines.get(id);
    return (d && d.evolve && d.evolve.timbre) || TIMBRE.cube;
  }

  return { timbreOf, BLOCKS, ALGOS, PARTS, TIMBRE, DEFAULTS, PART_DB, params, derive, ledger, message, read, standing, rateOf, chain };
})();

if (typeof window !== 'undefined') window.Evolve = Evolve;

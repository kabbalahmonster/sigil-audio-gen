'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   §5n  VISION — what the movers do to the picture · pure, deterministic, no canvas
   --------------------------------------------------------------------------
   Motion (05d) has the letters take hold of the sound. This file has them take
   hold of the picture, by the same hands: nothing here decides what moves or
   when. It reads the table the core plays, with the core's own functions
   (SigilDSP.autoPass / autoCurve / autoApply), and says what that looks like.

     A SOURCE   each moving letter is a source of waves, standing where the
                letter stands on the wheel, turning as the wheel turns. How it
                radiates is the family of what it has hold of, so the picture
                says what the sound is doing:
                  flow    (wave, chorus, sweep…)  long smooth rings; the surface
                                                  twists and bends
                  air     (bright, echo, breath…) fine fast shimmer; flecks of light
                  body    (sub, throat, room…)    slow swells; the surface heaves
                  strike  (punch, drive, smash…)  hard pulses; the surface fractures
                When a pass gives a letter something else to hold, its waves change
                with it, on the beat that the sound changes.
     THE AETHER the sum of every source at every point of the screen: an interference
                field, computed here and only lit by the renderer. It is the same
                field whatever visual style is chosen, even None.
     THE GRID   the same sources read round the wheel (or across the terrain) and
                back through time, for the styles to bend themselves by. A row of the
                terrain that is d scans old is displaced by the movers as they were
                d scans ago. That history is not remembered: it is READ from the
                table, so a seek lands on the right picture at once.
     THE FATES  the table is written before the rite is sung, so the future is as
                readable as the past. fate() reads what a letter's mover is about
                to do, past the end of the pass and into the next pass's set if
                it comes to that, and the wheel draws it as a line (m19). What is
                drawn is what will be heard.
     THE FOLD   the ledger (05m) sets the symmetry. The genesis is one-fold: the
                field as the letters make it. Each step the pass's key has wandered
                round the circle of fifths adds a mirror, so the field grows more
                ornate as the rite goes from home, and comes home plain.

   DETERMINISM. deal() draws from stream(hash, 'vision') (or 'vision:<n>', following
   the deal of movers; the arcade's 'vision:arcade…') in a FROZEN order. Everything
   else is arithmetic on (the table, the beat, the pass). No Math.random, no clock,
   no state carried from frame to frame: the frame buffers here are scratch, and any
   frame may be drawn in any order, or skipped, and the others do not change. There
   is no second model of the automation: "those three are the only place it is ever
   evaluated" (readme, determinism contract) holds here too.
   tests/vision.spec.mjs holds all of this down.
   ══════════════════════════════════════════════════════════════════════════ */

const Vision = (() => {
  'use strict';
  const D = SigilDSP, { AU, ASTRIDE, PSTRIDE, LANES, EVS, EV_KEY } = D;

  const FAMILIES = ['flow', 'air', 'body', 'strike'];
  const FLOW = 0, AIR = 1, BODY = 2, STRIKE = 3;

  /**
   * How each family radiates, and how wide its hold on the surface is.
   *   lambda  wavelength, in radii of the wheel        speed  wave cycles per beat
   *   gain    how strong against the others            pulse  a hard travelling ring, not a sine
   *   kappa   how narrow its lobe on the surface (larger is narrower)
   */
  const WAVES = [
    { lambda: 0.62, speed: 0.22, gain: 0.95, pulse: false, kappa: 2.2 },
    { lambda: 0.27, speed: 0.46, gain: 0.5,  pulse: false, kappa: 5 },
    { lambda: 1.3,  speed: 0.07, gain: 1.3,  pulse: false, kappa: 1.2 },
    { lambda: 0.92, speed: 0.62, gain: 1.25, pulse: true,  kappa: 11 },
  ];

  const famIndex = (fam) => { const i = FAMILIES.indexOf(fam); return i < 0 ? FLOW : i; };
  const paramD = (name) => { const p = Motion.paramOf(name); return p ? p.d : 1; };

  /* ── §5n.1 DEAL: the part of a letter's picture that is the sigil's own ── */

  const dealt = new Map();

  /**
   * ⚠ THE ORDER OF DRAWS IS FROZEN. Always LANES letters, so a sigil's deal does not depend on how many
   * it moves. Follows the deal of movers (mVar), so a shared link shows the same picture.
   * @returns {{ petals, letters: {rate, lambda, phase, hand, lift}[] }}
   */
  function deal(sigil, variant = 0, arcade = false) {
    // `arcade`: false (the cube), true or 'arcade' (the arcade), or any other engine's id, each from a stream of its own
    const id = arcade === true ? 'arcade' : arcade && arcade !== 'cube' ? arcade : '';
    const tag = id ? `vision:${id}` : 'vision';
    const key = sigil.hex + ':' + (variant | 0) + (id ? `:${id === 'arcade' ? 'a' : id}` : '');
    if (dealt.has(key)) return dealt.get(key);
    const R = stream(sigil.hash, variant ? `${tag}:${variant | 0}` : tag);
    const petals = R.int(3, 8), letters = [];
    for (let j = 0; j < LANES; j++) {
      letters.push({
        rate: R.range(0.8, 1.25),      // its waves run this much faster or slower than its family's
        lambda: R.range(0.82, 1.22),   // and this much longer or shorter
        phase: R.float(),              // where in their cycle they begin
        hand: R.chance(0.5) ? 1 : -1,  // the way its fate line spirals
        lift: R.range(0.85, 1.15),     // how strong it is against the others
      });
    }
    const d = { petals, letters };
    if (dealt.size > 64) dealt.clear();
    dealt.set(key, d);
    return d;
  }

  /** The sigil's own dust: where each mote starts and how it drifts. A stream of its own. */
  function dust(sigil, n) {
    const R = stream(sigil.hash, 'vision:dust'), out = [];
    for (let i = 0; i < n; i++) {
      out.push({ x: R.float(), y: R.float(), vx: R.range(-0.001, 0.001), vy: -R.range(0.001, 0.004), ph: R.float() * TAU });
    }
    return out;
  }

  /* ── §5n.2 THE SOURCE: what one reader holds ───────────────────────────── */

  /**
   * What a reading is taken from. `eng` is anything holding what the engine holds: { auto, sections,
   * params: { motion, evolve }, ledger, loop }. Null where there is no table to read.
   * The deal is named by the table's own key, so it cannot disagree with the movers.
   */
  function source(eng, song, sigil) {
    if (!eng || !eng.auto || !eng.sections || !song) return null;
    const key = eng.auto.key.split('|');
    return {
      auto: eng.auto, sections: eng.sections, ledger: eng.ledger || null, loop: eng.loop || null, song, sigil, total: song.total,
      motion: eng.params.motion ?? 1, evolve: eng.params.evolve ?? 0,
      deal: deal(sigil, +key[1] || 0, eng.auto.engine || key.includes('a')),
    };
  }

  const setOf = (src, pass) => D.autoSetOf(pass, src.auto.sets || 1, D.autoEvolve(src.auto, src.evolve));
  const metaOf = (src, set) => (src.auto.metaSets && src.auto.metaSets[set]) || src.auto.meta;

  const T = new Float64Array(3);   // scratch for autoPass

  /**
   * How far lane j's parameter stands from rest at (beat, pass), in the parameter's own moving range: about −1…1.
   * The very reading of 06-engine motionNow, laid over the section row by the core's rule, as m19's beads are.
   */
  function read(src, j, beat, pass) {
    const a = src.auto, E = D.autoEvolve(a, src.evolve), set = D.autoSetOf(pass, a.sets || 1, E), l = set * a.n + j;
    D.autoPass(a.lanes, l, pass, src.motion, E, T);
    T[0] *= D.evoReach(src.ledger, pass, src.evolve);
    const off = (T[0] !== 0 ? D.autoCurve(a.curves, a.len, a.step, l, beat, T[1]) * T[0] : 0) + T[2];
    if (off === 0) return 0;
    const o = l * ASTRIDE, base = src.sections[sectionIndexAt(src.song, beat) * PSTRIDE + (a.lanes[o + AU.COL] | 0)];
    if (a.lanes[o + AU.GATE] > 0 && base === 0) return 0;                  // the core leaves it alone: so do we
    const v = D.autoApply(base, off, a.lanes[o + AU.LO], a.lanes[o + AU.HI]);
    return clamp((v - base) / (paramD(metaOf(src, set)[j].name) * 1.3), -1.5, 1.5);
  }

  /* ── §5n.3 TIME: past, future and the wrap between passes ──────────────── */

  const W = { beat: 0, pass: 0 };   // walk()'s reused answer

  /**
   * The place `d` beats from (beat, pass), going round the passes as the core will (SigilDSP.passSpan: `passes` 0 is
   * the stage, which goes round for ever). Before the very start, it stays at the start.
   */
  function walk(src, beat, pass, d) {
    let b = beat + d, p = pass, s = D.passSpan(src.total, src.loop, 0, p);
    for (let guard = 0; b >= s[1] && guard < 64; guard++) { b = D.passSpan(src.total, src.loop, 0, p + 1)[0] + (b - s[1]); p++; s = D.passSpan(src.total, src.loop, 0, p); }
    for (let guard = 0; b < s[0] && guard < 64; guard++) {
      if (p <= 0) { b = 0; break; }
      const was = s[0]; p--; s = D.passSpan(src.total, src.loop, 0, p); b = s[1] - (was - b);
    }
    W.beat = b; W.pass = p;
    return W;
  }

  /** Beats since the rite began, unbroken by the wraps: what anything that must keep turning is a function of. */
  function elapsed(src, beat, pass) {
    if (pass <= 0) return beat;
    const s0 = D.passSpan(src.total, src.loop, 0, 0), s = D.passSpan(src.total, src.loop, 0, pass);
    return s0[1] + (pass - 1) * (s[1] - s[0]) + (beat - s[0]);
  }

  /** How many mirrors pass `pass` has: 1 + how many steps its key stands from home, round the circle of fifths. */
  function foldOf(src, pass) {
    const L = src.ledger, E = Math.min(1, D.autoEvolve(src.auto, src.evolve));
    if (!L || !(E > 0)) return 1;
    const b = D.evoBlockOf(pass, L.n);
    if (!b) return 1;
    let k = (D.evoKey(L.data[b * EVS + EV_KEY], E) * 7) % 12;    // semitones → steps of the circle (7 is its own inverse mod 12)
    if (k < 0) k += 12;
    if (k > 6) k = 12 - k;
    return 1 + Math.min(3, k);
  }

  /* ── §5n.4 THE FRAME: every source, at one moment ──────────────────────── */

  const UNIT = { cx: 0, cy: 0, R: 1, base: 0 };

  /** One frame's reading, into `fr` (reused by the caller; only scratch survives between frames). */
  function frame(src, beat, pass, Tv, base, o, fr = {}) {
    const amount = clamp(o && o.amount != null ? o.amount : 1, 0, 2), still = !!(o && o.still);
    // A listener who has asked for less motion is shown the field as it stands at the head of the section, standing still.
    const at = still ? song0(src, beat) : beat, abs = elapsed(src, at, pass);
    const set = setOf(src, pass), meta = metaOf(src, set), n = src.auto.n, deals = src.deal.letters;
    const S = fr.sources || (fr.sources = []);
    S.length = n;
    fr.beat = at; fr.pass = pass; fr.abs = abs; fr.amount = amount; fr.still = still; fr.n = n; fr.set = set; fr.base = base;
    fr.flow = fr.air = fr.body = fr.strike = fr.twist = fr.swell = 0;
    const live = [0, 0, 0, 0];
    UNIT.base = base;
    for (let j = 0; j < n; j++) {
      const ln = meta[j], s = S[j] || (S[j] = {});
      const x = read(src, j, at, pass);
      // how fast it is going, over a quarter of a beat each way: read, not remembered
      const a = walk(src, at, pass, -0.25), xa = still ? x : read(src, j, a.beat, a.pass);
      const c = walk(src, at, pass, 0.25), xc = still ? x : read(src, j, c.beat, c.pass);
      const v = (xc - xa) / 0.5, e = clamp(Math.abs(x) * 0.55 + Math.abs(v) * 1.3, 0, 1);
      const [px, py] = polar(ln.slot, 1, Tv, UNIT);
      const f = famIndex(ln.fam);
      s.j = j; s.letter = ln.letter; s.label = ln.label; s.slot = ln.slot; s.f = f; s.fam = FAMILIES[f];
      s.theta = Math.atan2(px, -py);
      s.x = x * amount; s.v = v; s.e = e;
      s.quiet = !!ln.resting || (x === 0 && xa === 0 && xc === 0);
      s.hand = deals[j].hand * (ln.sign || 1);
      if (s.quiet) continue;
      live[f] += e * deals[j].lift;
      if (f === FLOW) fr.twist += x * amount;
      if (f === BODY) fr.swell += x * amount;
    }
    const k = Math.max(1, n * 0.45);                    // a sigil with more movers is not a louder picture
    fr.flow = clamp((live[FLOW] / k) * amount, 0, 1.5);
    fr.air = clamp((live[AIR] / k) * amount, 0, 1.5);
    fr.body = clamp((live[BODY] / k) * amount, 0, 1.5);
    fr.strike = clamp((live[STRIKE] / k) * amount, 0, 1.5);
    fr.twist = clamp(fr.twist / 2, -1.5, 1.5);
    fr.swell = clamp(fr.swell / 2, -1.5, 1.5);
    // The fold: over the first four beats of a pass, from what the last pass had to what this one has.
    const fold = foldOf(src, pass), was = pass > 0 ? foldOf(src, pass - 1) : fold;
    const into = pass > 0 ? ease((at - D.passSpan(src.total, src.loop, 0, pass)[0]) / 4) : 1;
    const M = fr.mirror || (fr.mirror = [1, 0, 0, 0]);
    for (let m = 1; m < 4; m++) M[m] = (was > m ? 1 : 0) + ((fold > m ? 1 : 0) - (was > m ? 1 : 0)) * into;
    fr.fold = fold;
    fr.setFrom = pass > 0 ? setOf(src, pass - 1) : set;   // the set the last pass played (Visions crosses from it to this)
    fr.petals = src.deal.petals + fold - 1;
    fr.petalsFrom = src.deal.petals + was - 1;
    fr.petalMix = into;
    fr.fadeIn = clamp(abs / 4, 0, 1);                   // the field gathers over the first bar of the rite
    fr.src = src;
    return fr;
  }

  /** The head of the section at `beat`. */
  const song0 = (src, beat) => src.song.sections[sectionIndexAt(src.song, beat)].start;

  /* ── §5n.5 THE GRID: the movers round the wheel, and back through time ─── */

  // exp(−κ·d) for d in 0…2, by family: the lobes are read many thousand times a frame
  const LOBE_N = 256, LOBES = WAVES.map((w) => {
    const t = new Float32Array(LOBE_N + 1);
    for (let i = 0; i <= LOBE_N; i++) t[i] = Math.exp((-w.kappa * (i / LOBE_N)) * 2);
    return t;
  });

  /** A grid's buffers, kept by the caller and refilled every frame. */
  function makeGrid(rows, cols) {
    return { rows, cols, B: new Float32Array(rows * cols), S: new Float32Array(rows * cols), L: new Float32Array(rows * cols),
      tw: new Float32Array(rows), sw: new Float32Array(rows), glow: new Float32Array(rows), D: new Float32Array(LANES * cols), X: new Float32Array(LANES) };
  }

  /**
   * Fill a grid: rows are moments (`age(r)` beats ago), columns are places on the surface.
   *   B   how far the surface bulges there, signed (flow and body)
   *   S   how fractured it is there, 0… (strike)
   *   L   how much light falls there, 0… (air)
   *   tw  the row's twist, sw its swell, both signed; glow its brightest light
   * `lateral` false: column c is the angle TAU·c/cols from the wheel's base. True: a position −1…1 across the screen,
   * so that a letter on the right lifts the right of the surface.
   */
  function grid(G, fr, age, lateral = false) {
    const { rows, cols, B, S, L, tw, sw, glow, D: Dist, X } = G, n = fr.n, src = fr.src, sources = fr.sources, amount = fr.amount;
    B.fill(0); S.fill(0); L.fill(0); tw.fill(0); sw.fill(0); glow.fill(0);
    if (!(amount > 0)) return G;
    for (let j = 0; j < n; j++) {
      const th = sources[j].theta, off = j * cols, sx = Math.sin(th);
      for (let c = 0; c < cols; c++) {
        if (lateral) { const dx = (2 * c) / (cols - 1) - 1 - sx; Dist[off + c] = Math.min(2, dx * dx * 0.9); }
        else Dist[off + c] = 1 - Math.cos((TAU * c) / cols + fr.base - th);
      }
    }
    for (let r = 0; r < rows; r++) {
      const a = fr.still ? 0 : age(r), w = walk(src, fr.beat, fr.pass, -a), p = w.pass, b = w.beat;
      const meta = metaOf(src, setOf(src, p));
      let twr = 0, swr = 0;
      for (let j = 0; j < n; j++) X[j] = read(src, j, b, p) * amount;
      const ro = r * cols;
      for (let j = 0; j < n; j++) {
        const x = X[j];
        if (x === 0) continue;
        const f = famIndex(meta[j].fam), lobe = LOBES[f], off = j * cols, ax = Math.abs(x);
        if (f === FLOW) twr += x; else if (f === BODY) swr += x;
        for (let c = 0; c < cols; c++) {
          const wt = lobe[(Dist[off + c] * 128) | 0];
          if (f === STRIKE) S[ro + c] += ax * wt;
          else if (f === AIR) L[ro + c] += ax * wt;
          else B[ro + c] += x * wt * (f === BODY ? 1.2 : 0.9);
        }
      }
      tw[r] = clamp(twr / 2, -1.5, 1.5); sw[r] = clamp(swr / 2, -1.5, 1.5);
      let m = 0;
      for (let c = 0; c < cols; c++) if (L[ro + c] > m) m = L[ro + c];
      glow[r] = m;
      // However many letters lean on one place, the surface gives and does not turn inside out.
      for (let c = 0; c < cols; c++) { const v = B[ro + c]; B[ro + c] = v / (1 + Math.abs(v) * 0.45); }
    }
    return G;
  }

  /* ── §5n.6 THE AETHER: the sum of every source at every point of the screen ── */

  const TLEN = 1024, TMASK = TLEN - 1, TSIN = new Float32Array(TLEN), TPULSE = new Float32Array(TLEN);
  for (let i = 0; i < TLEN; i++) {
    const s = Math.sin((TAU * i) / TLEN);
    TSIN[i] = s;
    TPULSE[i] = Math.pow(0.5 + 0.5 * s, 7) * 2 - 0.1;    // a thin hard ring, on a slight trough
  }
  // a letter's three reflections: left for right, up for down, and both
  const MIRROR = [(t) => t, (t) => -t, (t) => Math.PI - t, (t) => Math.PI + t];
  const WAVE = { x: new Float32Array(LANES * 4), y: new Float32Array(LANES * 4), amp: new Float32Array(LANES * 4), k: new Float32Array(LANES * 4),
    ph: new Float32Array(LANES * 4), pulse: new Uint8Array(LANES * 4) };

  /**
   * The field, into buf (W·H numbers, signed). The screen is measured in radii from the wheel's centre, so the same
   * frame gives the same field on any screen, only more or less finely sampled.
   * @param view { W, H, x0, y0, sx, sy }: sample (i, j) stands at (x0 + i·sx, y0 + j·sy), in radii
   */
  function aether(fr, view, buf) {
    const { W: vw, H: vh, x0, y0, sx, sy } = view, deals = fr.src.deal.letters;
    buf.fill(0);
    let m = 0;
    if (!(fr.amount > 0)) return buf;
    for (let j = 0; j < fr.n; j++) {
      const s = fr.sources[j];
      if (s.quiet) continue;
      const P = WAVES[s.f], dl = deals[j];
      const a0 = P.gain * dl.lift * (0.3 + 0.7 * s.e) * fr.amount * fr.fadeIn;
      // the letter's own place, carried outward and inward by how far its mover stands from rest
      const rad = 1.15 + 0.22 * s.x;
      const k = (TLEN / (P.lambda * dl.lambda));          // table steps per radius
      const ph = mod(fr.abs * P.speed * dl.rate + dl.phase + s.x * 0.3, 1) * TLEN;   // (mod first: a table step stays a table step however long the rite has run)
      for (let q = 0; q < 4; q++) {
        const amp = a0 * fr.mirror[q];
        if (amp < 0.004) continue;
        const th = MIRROR[q](s.theta);
        WAVE.x[m] = Math.sin(th) * rad; WAVE.y[m] = -Math.cos(th) * rad;
        WAVE.amp[m] = amp * (q ? 0.8 : 1); WAVE.k[m] = k; WAVE.ph[m] = ph; WAVE.pulse[m] = P.pulse ? 1 : 0;
        m++;
      }
    }
    const sqrt = Math.sqrt;
    for (let q = 0; q < m; q++) {
      const px = WAVE.x[q], py = WAVE.y[q], amp = WAVE.amp[q], k = WAVE.k[q], ph = WAVE.ph[q], tb = WAVE.pulse[q] ? TPULSE : TSIN;
      let o = 0;
      for (let jy = 0; jy < vh; jy++) {
        const dy = y0 + jy * sy - py, dy2 = dy * dy;
        for (let ix = 0; ix < vw; ix++) {
          const dx = x0 + ix * sx - px, r2 = dx * dx + dy2, r = sqrt(r2);
          // waves running outward, thinning as they go
          buf[o++] += (amp * tb[((r * k - ph) | 0) & TMASK]) / (1 + r2 * 0.22);
        }
      }
    }
    return buf;
  }

  /* ── §5n.7 THE FATES: what a letter's mover is about to do ─────────────── */

  /**
   * Lane j's reading from now to `span` beats ahead, into out (Float32Array). The first sample is now. If the next pass
   * begins within the span the reading goes on into it, into the letter's next set of movers, and the answer is the
   * sample at which it does (−1 if it does not).
   */
  function fate(fr, j, span, out) {
    const src = fr.src, n = out.length;
    let turn = -1;
    for (let i = 0; i < n; i++) {
      const w = walk(src, fr.beat, fr.pass, fr.still ? 0 : (i * span) / (n - 1));
      if (turn < 0 && w.pass !== fr.pass) turn = i;
      out[i] = read(src, j, w.beat, w.pass);             // the true reading: Field is how far the movers reach the ground, not what they will do
    }
    return turn;
  }

  /** A short stable name for a buffer's contents, for the spec: quantised, so it is about the picture and not the last ulp. */
  function seal(buf) {
    let h = 2166136261;
    for (let i = 0; i < buf.length; i++) h = Math.imul(h ^ (Math.round(buf[i] * 128) & 0xffff), 16777619);
    return (h >>> 0).toString(16);
  }

  return { FAMILIES, WAVES, deal, dust, source, read, walk, elapsed, foldOf, frame, makeGrid, grid, aether, fate, seal };
})();

if (typeof window !== 'undefined') window.Vision = Vision;

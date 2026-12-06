/* ══════════════════════════════════════════════════════════════════════════
   __NAME__ — a sound engine. The audio thread's half: what it sounds like.
   The page's half is src/core/engines/__ID__.js. Rules: docs/BUILDING-ENGINES.md.

   THE RULES OF A VOICE, which `npm run engines` checks:
     • render() ALLOCATES NOTHING: no arrays, objects or closures, ever. State lives on the voice (v.p, v.ph, v.inc, v.lv, v.dk, v.cf, v.fs, v.q).
     • No Math.random and no clock. Noise is an integer xorshift seeded from v.rng, so a render equals a performance.
     • No transcendental call per sample if it can be helped: use sinAt, and work things out once in init or once a sub-block.
     • A voice ADDS into L and R from `from` up to n, and sets v.active = false when it has finished.
     • The section row (c.sec at pb, read in init) is what the movers animate: read your macros there, at note-on.
   ══════════════════════════════════════════════════════════════════════════ */
(function (G) {
  'use strict';
  const D = G.SigilDSP;
  if (!D || !D.kit) return;
  const { sinAt, envStart, common, clamp, PA, EV, registerVoice } = D.kit;
  const KIND = __KIND__;   // the same number as in the engine's page file

  /** ROW  F Hz · F0 glide-from Hz · P0 decay (s) · P1 sustain 0…1 · AUX 1 = held. SECTION  BRIGHT · M0 */
  function init(c, v, src, o, pb, el) {
    const sr = c.sr, S = c.sec, P = v.p;
    common(c, v, src, o, el);       // bus, pitch, velocity, pan, seed, gate
    v.kind = KIND; v.slot = -1;     // (the slot says who is stolen first when there are too many: -1 is a part that carries the music)
    v.inc[0] = v.f / sr; v.ph[0] = 0;
    P[0] = clamp(S[pb + PA.BRIGHT], 0, 1) * 0.5;   // how much of the second harmonic
    P[1] = clamp(S[pb + PA.M0], 0, 1) * 0.5;       // how much of the octave below
    envStart(v, sr, 0.004, Math.max(0.01, src[o + EV.P0] || 0.3), clamp(src[o + EV.P1], 0, 1), 0.04, v.vel * 0.12);
  }

  function render(c, v, L, R, from, n) {
    const P = v.p, inc = v.inc[0], h2 = P[0], sub = P[1], kd = v.kd, gl = v.gl * v.lvl, gr = v.gr * v.lvl;
    const aI = v.aInc, dC = v.dC, su = v.sus, rC = v.rC, pk = v.peak, glC = v.glideC;
    let p = v.ph[0], e = v.env, st = v.stage, gate = v.gate, kf = v.kf, g = v.glide, i = from;
    for (; i < n; i++) {
      if (g !== 1) { g += (1 - g) * glC; if (g > 0.99995 && g < 1.00005) g = 1; }
      p += inc * g; if (p >= 1) p -= 1;
      const p2 = p + p, y = sinAt(p) + h2 * sinAt(p2 >= 1 ? p2 - 1 : p2) + sub * sinAt(p < 0.5 ? p + 0.5 : p - 0.5);
      if (st === 1) { e += aI; if (e >= pk) { e = pk; st = 2; } }
      else if (st === 2) e += dC * (su - e);
      else { e -= rC * e; if (e < 1e-5) { st = 0; break; } }
      if (gate > 0 && --gate === 0) st = 3;
      const k = e * kf; kf *= kd;
      L[i] += y * k * gl; R[i] += y * k * gr;
    }
    v.ph[0] = p; v.env = e; v.stage = st; v.gate = gate; v.kf = kf; v.glide = g; v.age += i - from;
    if (st === 0 || kf < 1e-3) v.active = false;
  }

  registerVoice(KIND, init, render, { own: true, pitched: true, f0: true });
  G.Sigil__ID__Voices = true;
})(typeof globalThis !== 'undefined' ? globalThis : self);

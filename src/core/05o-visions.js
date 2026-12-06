'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   §5o  VISIONS — the full scenes · pure, deterministic, no canvas
   --------------------------------------------------------------------------
   The visual styles that are whole worlds and not a line drawn over the seal.
   This file works out their pixels and their geometry; m25 puts them on the
   screen. They share names and inspiration with the app's sounds, and nothing
   else: a visual style is the listener's own choice, and selecting the arcade
   engine does not select the Arcade visuals.

     SWARM    the sigil's own strange attractor. A Clifford map whose constants are
              dealt from the sigil: tens of thousands of points following one
              equation, so that what looks like a cloud is a single path. Each set
              of movers is another equation, and each pass crosses into the next.
     AURORA   folded curtains of light over a dark ridge and still water. Where the
              curtain folds over itself it burns brighter, as a real one does.
     ABYSS    a fall down a shaft whose walls are the last seconds of the sound.
     STORM    cloud lit from inside, and lightning that strikes the moving letters
              on strokes of the score.
     SANCTUM  a rose window of twenty-one lights, one for each letter of the wheel,
              with the sigil's notes passing through the glass.
     ARCADE   a machine that never was: chunky pixels, a dithered sun behind the wheel,
              a floor that runs on the beat, and sprites hatched from the letters.

   EVERY ONE IS BENT BY THE MOVERS, in Vision's terms (05n): flow twists, body heaves,
   air lights, strike breaks, each under the letter doing it, and each pass's set of
   movers and its fold changes the scene.

   DETERMINISM. Each deal draws from stream(hash, 'visions:<name>') in a FROZEN order.
   After that a frame is a function of (the deal, Vision's frame, the score, and the
   audio it is handed): no Math.random, no clock, nothing carried over between frames.
   Given the same audio a scene is the same pixels; and the audio is itself the only
   thing here that is measured and not written. tests/visions.spec.mjs holds this down.

   SAFETY. Nothing here strobes: big flashes are at least a second apart (strikes), and
   under reduced motion the caller gets a still frame with no flash at all.
   ══════════════════════════════════════════════════════════════════════════ */

const Visions = (() => {
  'use strict';

  /* ── §5o.1 Shared: noise, tables, colour ───────────────────────────────── */

  const u01 = (a, b, c) => SigilDSP.hash01(a | 0, b | 0, c | 0);

  // A fixed lattice for value noise: not dealt, the same for every sigil. A sigil chooses where it looks.
  const NN = 256, NM = 255, LAT = new Float32Array(NN * NN);
  for (let i = 0; i < NN * NN; i++) LAT[i] = u01(i, 71, 5);
  const SMOOTH = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) { const t = i / 1024; SMOOTH[i] = t * t * (3 - 2 * t); }

  /** Value noise, 0…1. */
  function vnoise(x, y) {
    const xf = Math.floor(x), yf = Math.floor(y);
    const fx = SMOOTH[((x - xf) * 1024) | 0], fy = SMOOTH[((y - yf) * 1024) | 0];
    const i = xf & NM, j = yf & NM, i1 = (i + 1) & NM, j1 = (j + 1) & NM;
    const a = LAT[(j << 8) | i], b = LAT[(j << 8) | i1], c = LAT[(j1 << 8) | i], d = LAT[(j1 << 8) | i1];
    const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
    return ab + (cd - ab) * fy;
  }
  function fbm3(x, y) {
    return vnoise(x, y) * 0.55 + vnoise(x * 2.03 + 17.1, y * 2.03 + 9.2) * 0.3 + vnoise(x * 4.1 + 3.7, y * 4.1 + 41.3) * 0.15;
  }

  /**
   * Cloud: five octaves, each turned against the last so no grid shows through, and the fine ones creased, for the
   * cauliflower edge that plain noise never has.
   */
  function billow(x, y) {
    let a = 0.5, v = 0, f = x, g = y;
    for (let i = 0; i < 5; i++) {
      const n = vnoise(f, g);
      v += a * (i < 2 ? n : 1 - Math.abs(2 * n - 1));
      a *= 0.5;
      const fx = f * 1.62 - g * 1.18 + 13.7; g = f * 1.18 + g * 1.62 + 7.1; f = fx;
    }
    return v;
  }

  const SN = 16384, SMASK = SN - 1, SINT = new Float32Array(SN), TOIDX = SN / TAU;
  for (let i = 0; i < SN; i++) SINT[i] = Math.sin((TAU * i) / SN);
  const QUARTER = SN >> 2;
  /** sin, read between the table's entries. It matters: on the bare table the map's state is a lattice, and a chaotic path on a lattice soon falls into a short cycle. */
  function sinL(p) {
    const i = p < 0 ? (p | 0) - 1 : p | 0, a = SINT[i & SMASK];
    return a + (SINT[(i + 1) & SMASK] - a) * (p - i);
  }

  /** atan2 by a small polynomial: good to a third of a degree, and it is called once a pixel. */
  function fastAtan2(y, x) {
    const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, mn = ax < ay ? ax : ay, mx = ax < ay ? ay : ax;
    if (mx === 0) return 0;
    const a = mn / mx, s = a * a;
    let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a;
    if (ay > ax) r = 1.57079637 - r;
    if (x < 0) r = 3.14159274 - r;
    return y < 0 ? -r : r;
  }

  const rgb32 = (r, g, b) => (255 << 24 | (b & 255) << 16 | (g & 255) << 8 | (r & 255)) >>> 0;
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  /** A palette's colour, its hue turned and saturation pressed: for the jewels of the glass and the machine's phosphors. */
  function turn(c, deg, sat = 1, val = 1) {
    const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d > 1e-6) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = mod(h * 60 + deg, 360);
    const s = Math.min(1, (mx > 0 ? d / mx : 0) * sat), v = Math.min(1, mx * val);
    const C = v * s, X = C * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - C;
    const [R, G, B] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X];
    return [(R + m) * 255, (G + m) * 255, (B + m) * 255];
  }

  /** A 256-step ramp through colour stops [[t, [r,g,b]], …], as opaque little-endian pixels. Black adds nothing to the screen. */
  function ramp(stops) {
    const out = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let k = 0;
      while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      const a = stops[k], b = stops[k + 1], c = mix3(a[1], b[1], clamp((t - a[0]) / Math.max(1e-6, b[0] - a[0]), 0, 1));
      out[i] = rgb32(c[0], c[1], c[2]);
    }
    return out;
  }
  const WHITE = [255, 255, 255];
  /** The usual fire: dark, then the accent, then the line, then white hot. */
  const fireRamp = (pal, k = 1) => ramp([[0, [0, 0, 0]], [0.3, mix3([0, 0, 0], pal.accent, 0.55 * k)], [0.58, mix3(pal.accent, pal.line, 0.2)], [0.84, pal.line], [1, mix3(pal.line, WHITE, 0.8)]]);

  /** A place in the sigil's own stream: every scene's deal begins here. */
  const opened = new Map();
  function dealOf(sigil, name, make) {
    const key = sigil.hex + ':' + name;
    if (opened.has(key)) return opened.get(key);
    const d = make(stream(sigil.hash, 'visions:' + name), sigil);
    if (opened.size > 48) opened.clear();
    opened.set(key, d);
    return d;
  }

  /** The strongest moving letters this frame, for the scenes that can afford only a few. */
  function strongest(fr, n, out = []) {
    out.length = 0;
    if (!fr) return out;
    for (let j = 0; j < fr.n; j++) { const s = fr.sources[j]; if (!s.quiet) out.push(s); }
    out.sort((a, b) => b.e - a.e || a.j - b.j);       // (ties by place: a sort must not depend on anything else)
    out.length = Math.min(out.length, n);
    return out;
  }

  /** A scene's input when there is no table: nothing is moving, and time goes by the beat. */
  const STILL = (abs) => ({ abs, n: 0, sources: [], twist: 0, swell: 0, flow: 0, air: 0, body: 0, strike: 0, amount: 0, set: 0, setFrom: 0, fold: 1, petals: 6, petalsFrom: 6, petalMix: 1, fadeIn: 1, still: false, base: 0 });

  /* ── §5o.2 SWARM: the sigil's strange attractor ────────────────────────── */

  const CHAOS_N = 6000;
  /** Is this map one worth watching? It must fill space, and it must not settle to a few points. */
  function goodMap(a, b, c, d) {
    const G = 40, seen = new Uint8Array(G * G);
    let x = 0.1, y = 0.1, cells = 0, lyap = 0, px = 0.1 + 1e-7, py = 0.1;
    const s = 1 / (1 + Math.max(Math.abs(c), Math.abs(d)));
    for (let i = 0; i < CHAOS_N; i++) {
      const nx = Math.sin(a * y) + c * Math.cos(a * x), ny = Math.sin(b * x) + d * Math.cos(b * y);
      const qx = Math.sin(a * py) + c * Math.cos(a * px), qy = Math.sin(b * px) + d * Math.cos(b * py);
      x = nx; y = ny;
      const dx = qx - x, dy = qy - y, dist = Math.hypot(dx, dy) || 1e-12;
      lyap += Math.log(dist / 1e-7);
      px = x + (dx / dist) * 1e-7; py = y + (dy / dist) * 1e-7;
      if (i > 200) {
        const k = (clamp(Math.floor(((x * s + 1) / 2) * G), 0, G - 1)) + G * clamp(Math.floor(((y * s + 1) / 2) * G), 0, G - 1);
        if (!seen[k]) { seen[k] = 1; cells++; }
      }
    }
    return lyap / CHAOS_N > 0.18 && cells > G * G * 0.3;   // (a thin one is a tangle of wire; a veil needs to fill its plane)
  }

  /** ⚠ FROZEN ORDER. As many equations as a table can hold sets of movers. */
  function swarmDeal(sigil) {
    return dealOf(sigil, 'swarm', (R) => {
      const maps = [];
      for (let k = 0; k < 8; k++) {
        let m = null;
        for (let t = 0; t < 240 && !m; t++) {
          const a = R.range(-2.1, 2.1), b = R.range(-2.1, 2.1), c = R.range(-1.6, 1.6), d = R.range(-1.6, 1.6);
          if (Math.abs(a) > 0.8 && Math.abs(b) > 0.8 && goodMap(a, b, c, d)) m = { a, b, c, d };
        }
        maps.push(m || { a: -1.4, b: 1.6, c: 1.0, d: 0.7 });          // (a map known to be good, should all the draws fail)
      }
      return { maps, sym: R.int(2, 4), turn: R.chance(0.5) ? 1 : -1, x: R.range(-0.2, 0.2), y: R.range(-0.2, 0.2) };
    });
  }

  /**
   * One map's points into a density and a tint buffer.
   * @param m     the equation            @param from, to  the range of points this map gives
   * @param wgt   how much each one weighs (the crossing between passes)
   */
  function swarmRun(m, D, C, W, H, view, fr, A, sym, N, wgt, seedX, seedY, lobes) {
    const abs = fr.abs, amt = fr.amount;
    const a = m.a + 0.05 * Math.sin(abs * 0.021 + 1.1) + fr.twist * 0.045;
    const b = m.b + 0.05 * Math.sin(abs * 0.017 + 4.2) + fr.swell * 0.045;
    const c = m.c + 0.05 * Math.sin(abs * 0.013 + 2.7) + A.bass * 0.03;
    const d = m.d + 0.05 * Math.sin(abs * 0.011 + 0.4) + A.high * 0.03;
    const scale = view.scale / (1 + Math.max(Math.abs(c), Math.abs(d))), cx = view.cx, cy = view.cy;
    const unit = 1 / Math.max(1, view.scale), ka = a * TOIDX, kb = b * TOIDX, swirl = fr.twist * 0.38, spin = abs * 0.012 * view.turn;
    const crack = fr.strike * amt;
    const syms = new Float32Array(sym * 2);
    for (let i = 0; i < sym; i++) { syms[2 * i] = Math.cos((TAU * i) / sym + spin); syms[2 * i + 1] = Math.sin((TAU * i) / sym + spin); }
    let x = seedX, y = seedY;
    for (let i = 0; i < 40; i++) {
      const nx = sinL(ka * y) + c * sinL(ka * x + QUARTER);
      y = sinL(kb * x) + d * sinL(kb * y + QUARTER);
      x = nx;
    }
    const nl = lobes.length, ww = W - 1, hh = H - 1;
    for (let i = 0; i < N; i++) {
      const nx = sinL(ka * y) + c * sinL(ka * x + QUARTER), ny = sinL(kb * x) + d * sinL(kb * y + QUARTER);
      const vx = nx - x, vy = ny - y, sp = vx * vx + vy * vy;
      x = nx; y = ny;
      // the map's own plane, carried round the seal in `sym` copies
      const q = i % sym, rc = syms[2 * q], rs = syms[2 * q + 1];
      let px = (x * rc - y * rs) * scale, py = (x * rs + y * rc) * scale;
      const r2 = px * px + py * py, r = Math.sqrt(r2);
      if (r > 1e-5) {
        // the letters lean on it: each pushes the cloud out or in, under where it stands
        let k = 1;
        for (let l = 0; l < nl; l++) {
          const L = lobes[l], cs = (px * L.sx - py * L.cy) / r;   // cos of the angle between the point and the letter
          if (cs > 0.1) k += L.x * cs * cs * cs * 0.55;
        }
        // flow winds it, further out further; strike facets it into shards
        if (swirl !== 0) { const t = swirl * Math.min(1.6, r * unit), st = t - (t * t * t) / 6, ct = 1 - (t * t) / 2 + (t * t * t * t) / 24, xx = px * ct - py * st; py = px * st + py * ct; px = xx; }
        if (crack > 0.08 && (i & 7) === 0) { const f = 1 + crack * 0.22; px *= f; py *= f; }
        px *= k; py *= k;
      }
      const X = (cx + px) | 0, Y = (cy + py) | 0;
      if (X < 0 || X > ww || Y < 0 || Y > hh) continue;
      const o = Y * W + X;
      D[o] += wgt;
      C[o] += wgt * sp;
    }
  }

  const swarmLobes = [];
  /** The whole scene into D (density) and C (speed). A frame: `points` of them, round the seal. */
  function swarm(sigil, fr, A, buf, W, H, view, points) {
    const deal = swarmDeal(sigil), { D, C } = buf;
    D.fill(0); C.fill(0);
    const sym = deal.sym + (fr.fold || 1) - 1, mix = fr.petalMix == null ? 1 : fr.petalMix;
    const ms = deal.maps, cur = ms[(fr.set | 0) % ms.length], was = ms[(fr.setFrom | 0) % ms.length];
    const top = strongest(fr, 3);
    swarmLobes.length = 0;
    for (const s of top) swarmLobes.push({ x: s.x, sx: Math.sin(s.theta), cy: Math.cos(s.theta) });
    const v = { cx: view.cx, cy: view.cy, scale: view.scale * (1 + 0.05 * (A.kick || 0)), turn: deal.turn };
    if (mix >= 1 || cur === was) swarmRun(cur, D, C, W, H, v, fr, A, sym, points, 1, deal.x, deal.y, swarmLobes);
    else {
      // Across a pass's first beats the two equations share the points: one fades as the other gathers. Neither is interpolated, so both stay chaotic.
      const n1 = Math.round(points * mix), n0 = points - n1;
      swarmRun(was, D, C, W, H, v, fr, A, sym, n0, 1, deal.x, deal.y, swarmLobes);
      swarmRun(cur, D, C, W, H, v, fr, A, sym, n1, 1, deal.x, deal.y, swarmLobes);
    }
    return buf;
  }

  /** Density and speed to pixels. The exposure is fixed by the count, not found per frame: a frame does not pump, and it does not look at itself. */
  function swarmShade(buf, W, H, points, level, lut, px) {
    const { D, C } = buf, N = W * H, exposure = (0.92 + level * 0.32) / Math.log(1 + (points / N) * 110);
    for (let i = 0; i < N; i++) {
      const d = D[i];
      if (d === 0) { px[i] = 0xff000000; continue; }
      const v = Math.log(1 + d) * exposure, sp = C[i] / d;
      const vi = v >= 1 ? 63 : (v * 63) | 0, si = sp >= 2 ? 15 : (sp * 7.5) | 0;
      px[i] = lut[(si << 6) | vi];
    }
  }
  /** 16 speeds × 64 densities: the slow parts of the path glow in the line's colour, the fast in the accent's. */
  function swarmLut(pal) {
    const lut = new Uint32Array(16 * 64), deep = turn(pal.accent, -38, 1.15, 0.82);
    for (let s = 0; s < 16; s++) {
      const q = s / 15, base = mix3(mix3(deep, pal.accent, Math.min(1, q * 2)), pal.line, Math.max(0, q * 2 - 1));
      for (let v = 0; v < 64; v++) {
        const t = v / 63, bright = Math.pow(t, 1.35);
        const c = mix3(base, WHITE, Math.max(0, t - 0.74) * 2.4);
        lut[(s << 6) | v] = rgb32(Math.min(255, c[0] * bright * 1.35), Math.min(255, c[1] * bright * 1.35), Math.min(255, c[2] * bright * 1.35));
      }
    }
    return lut;
  }

  /* ── §5o.3 ABYSS: the fall ─────────────────────────────────────────────── */

  function abyssDeal(sigil) {
    return dealOf(sigil, 'abyss', (R) => ({ sym: R.pick([3, 4, 5, 6, 7]), ribs: R.pick([5, 6, 7, 8]), lean: R.range(0.14, 0.28), ph: R.float() * TAU, screw: R.chance(0.5) ? 1 : -1, speed: R.range(0.42, 0.62) }));
  }
  const ABYSS_SHAPE = new Float32Array(1024), ABYSS_SOFT = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const s = 0.5 + 0.5 * Math.cos((TAU * i) / 1024);
    ABYSS_SHAPE[i] = s * s * s * s * s * s * s * s;   // a hard rib
    ABYSS_SOFT[i] = s * s;                            // a soft flute
  }

  /**
   * @param hist  the last `rows` spectra (rows·bins), newest at row `head`, each bin 0…1: the walls
   * @param rim   the movers round the wheel (Vision.grid, one row)
   */
  function abyss(sigil, fr, A, hist, rows, bins, head, rim, W, H, view, lut, px, kickAge) {
    const deal = abyssDeal(sigil), abs = fr.abs, amt = fr.amount;
    const sym = deal.sym + (fr.fold || 1) - 1, ribs = deal.ribs * 0.34, base = fr.base || 0, RIM = rim ? rim.cols : 0;
    const ox = (0.3 * Math.sin(abs * 0.06 + deal.ph) + fr.twist * 0.42 * amt) * deal.lean * 3, oy = (0.3 * Math.cos(abs * 0.047 + deal.ph * 2) + fr.swell * 0.42 * amt) * deal.lean * 3;
    const screw = deal.screw * (abs * 0.01 + fr.twist * 0.35 * amt), travel = abs * deal.speed;
    const x0 = view.x0, y0 = view.y0, sx = view.sx, sy = view.sy, angK = 1 / TAU, PANELS = 7;
    const kickD = kickAge == null ? -9 : 0.4 + kickAge * 2.2, level = 0.72 + A.level * 0.55, sqrt = Math.sqrt;
    let o = 0;
    const interlace = view.interlace == null ? -1 : view.interlace;
    for (let j = 0; j < H; j++) {
      // Interlaced, as a television was: alternate lines on alternate frames, half the work, and the eye does the rest.
      if (interlace >= 0 && (j & 1) !== interlace) { o += W; continue; }
      const py = y0 + j * sy;
      for (let i = 0; i < W; i++, o++) {
        let dx = x0 + i * sx, dy = py;
        const r0 = sqrt(dx * dx + dy * dy), near = 1 / (1 + r0 * 2.6);
        dx -= ox * near; dy -= oy * near;                                 // the shaft bends away down its length
        const r = sqrt(dx * dx + dy * dy) + 0.0001, depth = 1 / (r + 0.08);
        if (depth > 8.5) { px[o] = lut[(28 << 8) | ((0.3 / (1 + r * r * 60)) * 255)]; continue; }
        const a = fastAtan2(dx, -dy), ang = a * angK + screw * 0.06 * depth, f = ang - Math.floor(ang);
        // the wall folded round the shaft: `sym` petals, each mirrored, each `PANELS` panels wide
        const fs = f * sym, fsi = Math.floor(fs), fsf = fs - fsi, fold = fsf < 0.5 ? fsf * 2 : 2 - fsf * 2;
        const pn = fold * PANELS, pi = pn | 0, pf = pn - pi;
        // and the panels ring it, passing you on the beat. A panel holds its sound as it goes: its age is where it stands.
        const dv = depth * ribs + travel * ribs, ring = Math.floor(dv), rf = dv - ring;
        const midDepth = (ring + 0.5) / ribs - travel;
        const rowi = Math.min(rows - 1, Math.max(0, ((midDepth - 0.3) * 8) | 0)), row = ((head - rowi) % rows + rows) % rows;
        const bin = Math.min(bins - 1, ((pi + 0.5) / PANELS * bins * 0.82) | 0), sv = hist[row * bins + bin];
        // the lead of the shaft: a dark line round each panel, thinner as it goes away
        const et = 0.07 + 0.012 * depth, ed = Math.min(pf, 1 - pf, rf, 1 - rf);
        const edge = ed > et ? 1 : ed / et;
        // how much of it is lit: nothing at your shoulder, most part-way down, gone at the bottom
        const fog = depth > 6 ? (8.5 - depth) / 2.5 : 1, reach = depth < 0.9 ? depth / 0.9 : 1, light = fog * fog * reach;
        const lit = sv > 0.42 ? (sv - 0.42) / 0.58 : 0, panel = 0.016 + 0.045 * ((ring ^ (pi * 3) ^ fsi) & 3) / 3 + lit * lit * lit * 1.5 * level;
        // each panel a little brighter down its middle, so it has a surface and is not a flat tile
        const sheen = 0.72 + 0.56 * (pf * (1 - pf) * 4) * (rf * 0.4 + 0.6);
        let v = panel * sheen * edge * light;
        if (edge < 0.45) v += 0.022 * light;                               // a faint seam, so the lines read as stone and not as black
        if (RIM) {
          // a mover is a seam of light down the wall at its letter; a strike throws those panels out of true
          const ai = (((a - base) * angK + 2) * RIM | 0) % RIM, bu = rim.B[ai], li = rim.L[ai], sh = rim.S[ai];
          if (bu !== 0 || li !== 0 || sh !== 0) {
            const ab = bu > 0 ? bu : -bu;
            v += (ab * 0.2 + li * 0.25) * edge * light + (sh * 0.5 * ((ring & 1) ? edge : 0)) * light;
          }
        }
        // the kick goes down the shaft, a ring of light falling away from you
        const kd = depth - kickD;
        if (kd > -0.4 && kd < 0.4) { const q = 1 - kd * kd * 6.25; v += q * q * 0.34 * edge * light; }
        // kept low behind the wheel: it is the sigil that has to be read here
        if (r0 < 1.05) v *= 0.42 + 0.58 * r0 / 1.05;
        // and it changes colour as it goes down: four ramps by depth
        const db = depth * 3.4, dband = (db >= 31 ? 31 : db | 0) << 8;
        px[o] = lut[dband | (v >= 1 ? 255 : v <= 0 ? 0 : (v * 255) | 0)];
      }
    }
    return px;
  }

  /** Thirty-two ramps, near to far: the shaft turns slowly from one colour at your shoulder to another at the bottom, with no edge between. */
  function abyssLut(sigil, pal) {
    const deal = abyssDeal(sigil), out = new Uint32Array(32 * 256), far = deal.screw * 42;
    for (let k = 0; k < 32; k++) {
      const q = k / 31, c = turn(pal.accent, far * (q * 1.25 - 0.25), 1.2, 0.86 + 0.14 * q), deep = turn(c, far * 0.2, 1.1, 0.4);
      out.set(ramp([[0, [0, 0, 0]], [0.12, mix3([0, 0, 0], deep, 0.7)], [0.42, deep], [0.72, c], [0.92, mix3(c, pal.line, 0.65)], [1, mix3(pal.line, WHITE, 0.7)]]), k * 256);
    }
    return out;
  }

  /* ── §5o.4 AURORA: curtains, a ridge, still water ──────────────────────── */

  function auroraDeal(sigil) {
    return dealOf(sigil, 'aurora', (R) => {
      const curtains = [], n = 4;
      for (let k = 0; k < n; k++) {
        curtains.push({
          y: R.range(0.5, 0.78), h: R.range(0.3, 0.6), f1: R.range(1.3, 3.1), f2: R.range(4.2, 8.5), f3: R.range(0.7, 2),
          s1: R.range(0.012, 0.034) * (R.chance(0.5) ? 1 : -1), s2: R.range(0.024, 0.06) * (R.chance(0.5) ? 1 : -1), s3: R.range(0.008, 0.02),
          fold: R.range(0.07, 0.16), ph: R.float() * TAU, ph2: R.float() * TAU, ray: R.range(18, 38), gain: R.range(0.65, 1.05), hue: R.float(),
        });
      }
      const stars = [];
      for (let i = 0; i < 260; i++) stars.push({ x: R.float(), y: R.float() * 0.72, s: R.float(), tw: R.range(0.05, 0.3), ph: R.float() * TAU });
      return { curtains, stars, ridge: R.float() * 200, ridgeK: R.range(2.6, 5), water: R.range(0.8, 0.86), seed: R.float() * 100, hue: R.range(95, 175) * (R.chance(0.5) ? 1 : -1), crown: R.range(50, 95) };
    });
  }

  /**
   * The scene into three float buffers (accent, line and stars) and then pixels.
   * @param G  a lateral grid of the movers (Vision.grid, one row, lateral): a letter on the right lifts the right of the curtain
   */
  function aurora(sigil, fr, A, buf, W, H, G, pal, px, quality) {
    const deal = auroraDeal(sigil), abs = fr.abs, { lo, hi } = buf;
    lo.fill(0); hi.fill(0);
    const nb = A.bands.length, GC = G ? G.cols : 0, water = Math.floor(H * deal.water);
    // The curtain's height follows the spectrum, but no curtain has a corner: the bins are smoothed well across first.
    const bands = buf.soft || (buf.soft = new Float32Array(nb));
    for (let i = 0; i < nb; i++) { let v = 0, n = 0; for (let j = Math.max(0, i - 5); j <= Math.min(nb - 1, i + 5); j++) { v += A.bands[j]; n++; } bands[i] = v / n; }
    const M = W * 2, sway = fr.twist * 0.09, heave = 1 + fr.swell * 0.28 + A.bass * 0.3, tear = fr.strike;
    const nc = quality >= 2 ? 3 : deal.curtains.length;
    for (let k = 0; k < nc; k++) {
      const c = deal.curtains[k], g = c.gain * (0.72 + A.level * 0.5 + fr.flow * 0.3);
      const t1 = abs * c.s1, t2 = abs * c.s2, t3 = abs * c.s3;
      for (let s = 0; s <= M; s++) {
        const q = s / M, u = q * 1.3 - 0.15;
        // a curtain seen from below: a path across the sky that doubles back on itself
        const wob = Math.sin(u * c.f1 * TAU * 0.5 + t1 * TAU + c.ph), wob2 = Math.sin(u * c.f2 * TAU * 0.5 + t2 * TAU + c.ph2);
        const xn = u + (c.fold + Math.abs(fr.twist) * 0.035) * wob + c.fold * 0.42 * wob2 + sway * Math.sin(u * 3 + 1);
        const xp = xn * (W - 1);
        if (xp < 0 || xp >= W - 1) continue;
        const gp = clamp(xn, 0, 0.999) * (GC - 1), col = gp | 0, gf = gp - col, c1 = Math.min(GC - 1, col + 1);
        const bulge = GC ? G.B[col] + (G.B[c1] - G.B[col]) * gf : 0, light = GC ? G.L[col] + (G.L[c1] - G.L[col]) * gf : 0, crack = GC ? G.S[col] + (G.S[c1] - G.S[col]) * gf : 0;
        const bp = clamp(Math.abs(xn * 2 - 1), 0, 0.999) * (nb - 1), bi = bp | 0, band0 = bands[bi] + (bands[bi + 1] - bands[bi]) * (bp - bi), band = band0 * band0;
        // the hem is never level: it hangs in long swags, with a finer ruffle running along them
        const yb = (c.y + 0.06 * Math.sin(u * c.f3 * TAU + t3 * TAU + c.ph2) + 0.022 * Math.sin(u * c.f2 * TAU * 1.3 - t2 * TAU * 2 + c.ph) + (fbm3(u * 11 + t1, k * 3.1) - 0.5) * 0.05 - bulge * 0.05) * H;
        const hgt = (c.h * (0.46 + 0.34 * wob * wob + band * 0.75) + bulge * 0.13) * heave * H;
        // rays: fine vertical structure, sliding along the curtain
        const r = fbm3(u * c.ray + t2 * 6, k * 7.3 + t1 * 1.5 + deal.seed), rr = r * r;
        let I = g * (0.1 + rr * 1.45) * (0.72 + band * 0.5 + light * 0.9);
        // a strike tears the curtain: a dark gap with a burning edge
        if (crack > 0.03) {
          const tearN = fbm3(u * 9, abs * 0.4 + k), th = Math.min(0.55, crack * 0.42), q = clamp((tearN - th + 0.14) / 0.28, 0, 1), sm = q * q * (3 - 2 * q);
          I *= (0.5 + 0.5 * sm) * (1 + 0.9 * sm * (1 - sm) * 4);
        }
        const x0 = xp | 0, fx = xp - x0, a0 = I * (1 - fx), a1 = I * fx, top = yb - hgt, span = Math.max(1, hgt);
        const ys = Math.max(0, top | 0), ye = Math.min(water - 1, Math.ceil(yb + 3));
        const edge = Math.max(2, H * 0.022);
        for (let y = ys; y <= ye; y++) {
          const t = (yb - y) / span;                                   // 0 at the sharp hem, 1 at the top
          let p;
          if (t < 0) { const e = -t * span / edge; if (e >= 1) continue; p = 1 - e; }
          else { const m = 1 - t; if (m <= 0) continue; p = m * m * (1 + 2.2 * Math.exp(-t * 11)); }
          const o = y * W + x0, wl = p * (t < 0 ? 1 : 1 - Math.min(1, t * 1.25)), wh = p * Math.min(1, t * 1.5);
          lo[o] += wl * a0; lo[o + 1] += wl * a1;
          hi[o] += wh * a0; hi[o + 1] += wh * a1;
        }
      }
    }
    // the sky, its stars, the ridge, and the water
    // Air, burning: nothing a palette's warm accent says about it. The hem takes the accent turned far round, and the crown that again.
    const ac = turn(pal.accent, deal.hue, 1.25, 1.1), ln = turn(pal.accent, deal.hue + (deal.hue > 0 ? 1 : -1) * deal.crown, 1.2, 0.98), sky = turn(pal.accent, deal.hue + 60, 0.9, 0.9);
    const K = 0.5 / Math.max(1, M / 640);                  // (the columns laid per pixel grow with the width: the sky must not)
    const rk = deal.ridgeK, rs = deal.ridge;
    for (let x = 0; x < W; x++) {
      const u = x / W, ridge = fbm3(u * rk + rs, 3.3) * 0.11 + vnoise(u * rk * 6 + rs, 8.1) * 0.012;
      const ryf = water - ridge * H, ry = Math.floor(ryf);
      for (let y = 0; y < water; y++) {
        const o = y * W + x;
        if (y > ry) { px[o] = 0xff000000; continue; }
        // tone-mapped, so a fold burns to white without a hard edge; and a little light left on the sky near the horizon, so the ridge has something to stand against
        const l0 = lo[o] * K, h0 = hi[o] * K, l = l0 / (1 + l0 * 0.55), h = h0 / (1 + h0 * 0.6), v0 = y / water, gl = v0 * v0 * v0 * 0.14 + (l0 + h0) * 0.015;
        const hot = l > 0.95 ? (l - 0.95) * 170 : 0;
        px[o] = rgb32(Math.min(255, sky[0] * gl + ac[0] * l + ln[0] * h + hot),
                      Math.min(255, sky[1] * gl + ac[1] * l + ln[1] * h + hot),
                      Math.min(255, sky[2] * gl + ac[2] * l + ln[2] * h + hot));
      }
    }
    const SK = deal.stars, nst = quality >= 2 ? 130 : SK.length;
    for (let i = 0; i < nst; i++) {
      const s = SK[i], x = (s.x * W) | 0, y = (s.y * water) | 0, o = y * W + x;
      if (px[o] === 0xff000000 && y > 0 && lo[o] + hi[o] > 0) continue;
      const tw = 0.5 + 0.5 * Math.sin(abs * s.tw * 2 + s.ph), v = (16 + 150 * s.s * s.s) * (0.35 + 0.65 * tw) * (1 - Math.min(1, (lo[o] + hi[o]) * K));
      const ridgeHere = px[o] >>> 0 === 0xff000000 && (y / water) > 0.72;
      if (ridgeHere || v < 4) continue;
      const p = px[o], r = p & 255, gg = (p >> 8) & 255, b = (p >> 16) & 255;
      px[o] = rgb32(Math.min(255, r + v), Math.min(255, gg + v), Math.min(255, b + v));
    }
    // The water: the sky upside down, dimmer as it comes to you, broken into long ripples.
    for (let y = water; y < H; y++) {
      const d = (y - water) / Math.max(1, H - water), my = water - 1 - Math.floor((y - water) * 1.35);
      const fade = 0.62 * (1 - d * 0.55), rip = 1 + d * 16;
      for (let x = 0; x < W; x++) {
        const wx = Math.sin(y * 0.9 + abs * 0.7 + vnoise(x * 0.04, y * 0.14 + abs * 0.08) * 7) * rip;
        const sx = Math.max(0, Math.min(W - 1, (x + wx) | 0)), sy = Math.max(0, my);
        const p = px[sy * W + sx], r = p & 255, gg = (p >> 8) & 255, b = (p >> 16) & 255;
        px[y * W + x] = rgb32(r * fade, gg * fade, b * fade);
      }
    }
    return px;
  }
  /* ── §5o.5 STORM: cloud and lightning ──────────────────────────────────── */

  function stormDeal(sigil) {
    return dealOf(sigil, 'storm', (R) => ({ seed: R.float() * 100, drift: R.range(0.012, 0.03) * (R.chance(0.5) ? 1 : -1), wind: R.range(-0.24, 0.24), scale: R.range(1.6, 2.6), salt: R.int(0, 1 << 20) }));
  }

  const strikesOf = new WeakMap();
  /**
   * The strokes of the score that bring lightning: a pure function of the song and the tempo. No two within `gap` beats (at
   * least one second, whatever the tempo, so that it can never strobe), the stronger sections keeping more of what they have.
   */
  function strikes(song, sigil, spb) {
    const per = strikesOf.get(song);
    const key = sigil.hex + ':' + spb.toFixed(4);
    if (per && per.key === key) return per.list;
    const deal = stormDeal(sigil), gap = Math.max(2, 1.05 / Math.max(0.05, spb)), list = [];
    const merged = [...song.snares.map((b) => [b, 1]), ...song.kicks.map((b) => [b, 0])].sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    let last = -1e9, si = 0;
    for (const [b, snare] of merged) {
      if (b - last < gap) continue;
      while (si + 1 < song.sections.length && b >= song.sections[si + 1].start) si++;
      const intensity = song.sections[si].intensity || 0;
      if (intensity <= 0 && u01(deal.salt, Math.round(b * 16), 3) > 0.25) continue;
      if (u01(deal.salt, Math.round(b * 16), 1) > 0.34 + 0.2 * intensity + (snare ? 0.25 : 0)) continue;
      list.push({ beat: b, seed: (u01(deal.salt, Math.round(b * 16), 2) * 1073741824) | 0, snare: !!snare });
      last = b;
    }
    strikesOf.set(song, { key, list });
    return list;
  }

  /** The strikes alight at `beat`, youngest first: [{ strike, age }]. */
  function strikesAt(list, beat, span, out = []) {
    out.length = 0;
    let lo = 0, hi = list.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].beat <= beat) lo = m + 1; else hi = m; }
    for (let i = lo - 1; i >= 0 && beat - list[i].beat < span; i--) out.push({ strike: list[i], age: beat - list[i].beat });
    return out;
  }

  /**
   * A bolt: from (x0, y0) to (x1, y1), by midpoint displacement on stateless noise, with its branches.
   * @returns {{ main: number[], branches: number[][] }} polylines, in whatever units it was given
   */
  function bolt(seed, x0, y0, x1, y1, detail = 6, rough = 0.32) {
    let pts = [x0, y0, x1, y1], tag = 1;
    const len = Math.hypot(x1 - x0, y1 - y0), branches = [];
    for (let d = 0; d < detail; d++) {
      const n = [], amp = len * rough * Math.pow(0.56, d);
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3], t = 0.36 + 0.28 * u01(seed, tag, 11);
        const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, off = (u01(seed, tag, 12) * 2 - 1) * amp;
        const mx = ax + dx * t - (dy / l) * off, my = ay + dy * t + (dx / l) * off;
        n.push(ax, ay, mx, my);
        if (detail >= 5 && d >= 1 && d <= 3 && u01(seed, tag, 13) < 0.16 - d * 0.02 && branches.length < 7) {   // (only a main bolt forks: a fork of a fork would never end)
          // a fork, leaving at a slant in the direction of travel
          const side = u01(seed, tag, 14) < 0.5 ? -1 : 1, bl = len * (0.2 - d * 0.03) * (0.6 + u01(seed, tag, 15));
          const a = Math.atan2(dy, dx) + side * (0.3 + 0.6 * u01(seed, tag, 16));
          const sub = bolt(seed ^ Math.imul(tag + 7, 0x9e3779b1), mx, my, mx + Math.cos(a) * bl, my + Math.sin(a) * bl, Math.max(2, detail - d - 1), rough * 1.1);
          branches.push(sub.main);
        }
        tag++;
      }
      n.push(pts[pts.length - 2], pts[pts.length - 1]);
      pts = n;
    }
    return { main: pts, branches };
  }

  /**
   * Cloud, lit from within by `lights` [{x, y, s}] in buffer samples.
   */
  function storm(sigil, fr, A, W, H, lights, lut, px, ambient, field, interlace = -1) {
    const deal = stormDeal(sigil), abs = fr.abs, k = (deal.scale * 3.3) / W, drift = abs * deal.drift, roll = abs * 0.005 + fr.swell * 0.05;
    const seed = deal.seed, nl = lights.length, heave = fr.swell * 0.16, shear = fr.twist * 0.0016;
    const D = field;
    // The cloud first, in one pass: height, so that the second can light it from the side it is lit from.
    let o = 0;
    for (let y = 0; y < H; y++) {
      if (interlace >= 0 && (y & 1) !== interlace) { o += W; continue; }    // (a television's lines: its slope below reads two lines up, the same field)
      const v = y / H, ceiling = 1 - Math.min(1, Math.max(0, (v - 0.48 - heave * 0.5) * 1.75));   // heaviest overhead, open toward the horizon
      const ceil2 = ceiling * ceiling * (3 - 2 * ceiling), shearY = shear * (H - y);
      for (let x = 0; x < W; x++, o++) {
        const nx = x * k + drift + seed + shearY * W * k, ny = y * k * 1.15 + roll;
        const qx = vnoise(nx * 0.7 + 5.2, ny * 0.7 + 1.3), qy = vnoise(nx * 0.7 + 1.7, ny * 0.7 + 9.2);
        const d = (billow(nx + qx * 1.2, ny + qy * 1.2) - 0.43) * 2.5 * ceil2 - (1 - ceil2) * 0.3;
        D[o] = d > 0 ? d : 0;
      }
    }
    o = 0;
    for (let y = 0; y < H; y++) {
      if (interlace >= 0 && (y & 1) !== interlace) { o += W; continue; }
      for (let x = 0; x < W; x++, o++) {
        const d = D[o];
        // the lit side: a slope facing the light above is bright, its underside dark
        const up = y > 1 ? D[o - W * 2] : d, lf = x > 1 ? D[o - 2] : d, slope = d - up * 0.72 - lf * 0.28;
        const body = d > 0.04 ? d : 0;
        let L = ambient * Math.min(0.58, 0.2 + body * 0.42 + (slope > 0 ? slope * 1.1 : slope * 0.5));
        for (let i = 0; i < nl; i++) {
          const l = lights[i], dx = x - l.x, dy = (y - l.y) * 1.25, r2 = (dx * dx + dy * dy) / l.r2, fall = 1 / (1 + r2);
          // a cloud lit from within glows through its thin parts and its edges, and stays dark in its heart
          L += l.s * fall * (0.1 + body * 1.15 + (slope > 0 ? slope * 3.1 : 0));
        }
        const c = body * L * 1.2 + 0.006;
        px[o] = lut[c >= 1 ? 255 : c <= 0 ? 0 : (c * 255) | 0];
      }
    }
    return px;
  }

  /* ── §5o.6 SANCTUM: the rose window ────────────────────────────────────── */

  const NCELL = 1 + 21 * 4;              // the hub; then for each of the twenty-one lights a lancet, a petal, a roundel and a spandrel
  const CELL_LANCET = 1, CELL_PETAL = 22, CELL_ROUND = 43, CELL_SPAN = 64;

  function sanctumDeal(sigil) {
    return dealOf(sigil, 'sanctum', (R) => {
      const glass = [];
      for (let i = 0; i < NCELL; i++) glass.push({ hue: R.int(0, 3), tone: R.range(0.65, 1.15) });
      return { glass, spin: R.range(0.0008, 0.002), salt: R.int(0, 1 << 20), jewel: R.range(165, 215), jewel2: R.range(-46, -22) };
    });
  }

  const SLOT_N = 21;
  /**
   * The window itself, worked out once for a sigil and a size. Each pixel: which cell it is in, which fragment of glass, how
   * dark the lead around it is. Slot s sits at the angle the letter in slot s stands at, with the wheel unturned.
   * @returns {{ size, cell: Uint8Array, shade: Uint8Array, hue: Uint8Array }}
   */
  function sanctumBake(sigil, size) {
    const deal = sanctumDeal(sigil), n = size * size, cell = new Uint8Array(n), shade = new Uint8Array(n), hue = new Uint8Array(n);
    const c = (size - 1) / 2, wedge = TAU / SLOT_N, salt = deal.salt;
    // The fragments: a jittered grid, nearest point wins; the difference to the second nearest is the lead between them.
    const GRID = 38, gw = size / GRID, gx = new Float32Array(GRID * GRID), gy = new Float32Array(GRID * GRID);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      gx[j * GRID + i] = (i + 0.15 + 0.7 * u01(salt, i, j * 2 + 1)) * gw;
      gy[j * GRID + i] = (j + 0.15 + 0.7 * u01(salt, i, j * 2 + 2)) * gw;
    }
    for (let y = 0, o = 0; y < size; y++) {
      for (let x = 0; x < size; x++, o++) {
        const dx = (x - c) / c, dy = (y - c) / c, rho = Math.sqrt(dx * dx + dy * dy);
        if (rho >= 1) continue;
        const a = mod(Math.atan2(dx, -dy) + wedge / 2, TAU), s = Math.floor(a / wedge) % SLOT_N;
        const u = a / wedge - s - 0.5;                     // −.5….5 across the wedge
        const au = Math.abs(u) * 2;                        // 0 at the middle of it, 1 at its side
        const arc = rho * wedge;                           // the wedge's width here, as a fraction of the radius
        let id = 0, edge = 1;
        const band = (r0, r1, w) => Math.min(rho - r0, r1 - rho, w) / w;
        if (rho < 0.11) { id = 0; edge = (0.11 - rho) / 0.012; }
        else if (rho < 0.42) {
          // the lancets: a pointed arch standing out from the hub
          const t = (rho - 0.125) / (0.41 - 0.125), wid = t < 0.68 ? 0.8 : 0.8 * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.68) / 0.32, 2)));
          const e = (wid - au) * arc * 0.5;
          if (t > 0 && t < 1 && e > 0) { id = CELL_LANCET + s; edge = Math.min(e / 0.006, (rho - 0.125) / 0.006); }
        } else if (rho < 0.73) {
          // the petals: wide at the shoulder, cusped at the head
          const t = (rho - 0.44) / (0.72 - 0.44), wid = 0.46 + 0.52 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.86);
          const e = (wid - au) * arc * 0.5;
          if (t > 0 && t < 1 && e > 0) { id = CELL_PETAL + s; edge = Math.min(e / 0.0065, band(0.44, 0.72, 0.007) * 1); }
        }
        if (id === 0 && rho >= 0.42) {
          // the roundels: a ring of round lights at the rim
          const rc = 0.855, rr = 0.092, m = (u * wedge) * rc, dr = rho - rc, dd = Math.sqrt(dr * dr + m * m);
          if (dd < rr) { id = CELL_ROUND + s; edge = (rr - dd) / 0.008; }
          else if (rho > 0.735 && rho < 0.985 && au > 0.12) {
            // the spandrels: what is left between them, lit low. Split down each side of the bar between two lights.
            const e = Math.min(dd - rr, rho - 0.735, 0.985 - rho);
            if (e > 0.004) { id = CELL_SPAN + s; edge = e / 0.007; }
          }
        }
        if (rho < 0.11) id = 0;
        if (id === 0 && rho >= 0.11) { shade[o] = 0; cell[o] = 255; continue; }
        // which fragment of glass
        const gi = Math.min(GRID - 1, (x / gw) | 0), gj = Math.min(GRID - 1, (y / gw) | 0);
        let d1 = 1e9, d2 = 1e9, best = 0;
        for (let j = Math.max(0, gj - 1); j <= Math.min(GRID - 1, gj + 1); j++) for (let i = Math.max(0, gi - 1); i <= Math.min(GRID - 1, gi + 1); i++) {
          const ex = gx[j * GRID + i] - x, ey = gy[j * GRID + i] - y, dd = ex * ex + ey * ey;
          if (dd < d1) { d2 = d1; d1 = dd; best = j * GRID + i; } else if (dd < d2) d2 = dd;
        }
        const leading = Math.min(1, (Math.sqrt(d2) - Math.sqrt(d1)) / (size * 0.0055));
        const seam = Math.min(1, edge) * (0.25 + 0.75 * leading);
        const fragTone = 0.72 + 0.5 * u01(salt, best, 7), g = deal.glass[id];
        const mottle = 0.62 + 0.72 * fbm3(x * (110 / size), y * (110 / size));
        // Light comes through the middle of a pane and dies at the lead; and the sigil is read over the inner lights, so they stand back.
        const heart = 0.55 + 0.45 * Math.min(1, edge * 0.28), back = rho < 0.72 ? 0.34 + 0.66 * Math.pow(rho / 0.72, 1.5) : 1;
        cell[o] = id;
        shade[o] = Math.min(255, seam * fragTone * g.tone * mottle * heart * back * 205);
        hue[o] = (g.hue + (u01(salt, best, 9) < 0.28 ? 1 : 0)) & 3;
      }
    }
    return { size, cell, shade, hue };
  }

  /** Four jewel ramps, 256 steps each, one after another. */
  function sanctumLut(sigil, pal) {
    const deal = sanctumDeal(sigil), out = new Uint32Array(1024);
    // ruby, gold, sapphire: the palette's own accent, its line, the accent's near neighbour and its far one. Deep, as glass with the sun off it is.
    const jewels = [turn(pal.accent, 0, 1.2, 0.95), turn(pal.line, 0, 1.05, 0.9), turn(pal.accent, deal.jewel, 1.45, 0.82), turn(pal.accent, deal.jewel2, 1.4, 0.72)];
    jewels.forEach((c, k) => {
      const r = ramp([[0, [0, 0, 0]], [0.32, mix3([0, 0, 0], c, 0.34)], [0.62, mix3([0, 0, 0], c, 0.78)], [0.86, c], [1, mix3(c, WHITE, 0.6)]]);
      out.set(r, k * 256);
    });
    return out;
  }

  /**
   * How much light stands behind each cell at this moment: the slow sun going round, the spectrum, the notes that are
   * sounding, and the letters that are moving. Into L (NCELL numbers, 0…1).
   * @param lit  [{ slot, v }]: slots a note has just passed through, and how brightly
   */
  function sanctumLight(sigil, fr, A, rim, lit, L, current) {
    const deal = sanctumDeal(sigil), abs = fr.abs, bands = A.bands, nb = bands.length, wedge = TAU / SLOT_N;
    const sun = abs * deal.spin * 22, field = new Float32Array(SLOT_N), base = fr.base || 0;
    for (let s = 0; s < SLOT_N; s++) {
      const b = bands[Math.min(nb - 1, ((Math.abs(s / (SLOT_N - 1) * 2 - 1)) * (nb - 1)) | 0)];
      // the sun comes round the window; each slot takes it in turn
      const sn = 0.5 + 0.5 * Math.cos(s * wedge - sun);
      field[s] = sn * sn * 0.22 + b * b * 0.5;
    }
    L.fill(0);
    L[0] = 0.25 + A.bass * 0.5 + (A.kick || 0) * 0.35;
    if (rim && fr.n) {
      // the letters moving the sound: the panes they stand at burn
      for (let j = 0; j < fr.n; j++) {
        const s = fr.sources[j];
        if (s.quiet) continue;
        field[s.slot] += (0.24 + 0.6 * s.e) * fr.amount;
        if (s.f === 3) field[(s.slot + 1) % SLOT_N] += s.e * 0.3 * fr.amount;
      }
    }
    for (const l of lit) field[l.slot] += l.v;
    for (let s = 0; s < SLOT_N; s++) {
      const f = field[s], prev = field[(s + SLOT_N - 1) % SLOT_N], next = field[(s + 1) % SLOT_N];
      L[CELL_LANCET + s] = 0.26 + f * 0.75;
      L[CELL_PETAL + s] = 0.3 + f * 1.1;
      L[CELL_ROUND + s] = 0.34 + f * 1.3;
      L[CELL_SPAN + s] = 0.13 + (f + prev + next) * 0.18;
    }
    if (current != null && current >= 0) L[CELL_ROUND + current] += 0.45;
    return L;
  }

  /** The window lit, into pixels. Dark lead stays dark, whatever stands behind it. */
  function sanctumShade(win, L, lut, px) {
    const { cell, shade, hue } = win, n = cell.length;
    for (let o = 0; o < n; o++) {
      const c = cell[o];
      if (c === 255 || (shade[o] === 0)) { px[o] = 0xff000000; continue; }
      const v = (shade[o] * L[c]) | 0;
      px[o] = lut[(hue[o] << 8) | (v > 255 ? 255 : v)];
    }
    return px;
  }

  /* ── §5o.7 ARCADE: the machine ─────────────────────────────────────────── */

  // A 3×5 face, in ten bits and letters enough: not a font anyone drew, only the smallest that can be read.
  const FACE = { 0: 0x7b6f, 1: 0x2c97, 2: 0x73e7, 3: 0x73cf, 4: 0x5bc9, 5: 0x79cf, 6: 0x79ef, 7: 0x7249, 8: 0x7bef, 9: 0x7bcf,
    A: 0x2bed, B: 0x6bae, C: 0x3923, D: 0x6b6e, E: 0x79e7, F: 0x79e4, G: 0x396b, H: 0x5bed, I: 0x7497, J: 0x124e, K: 0x5bad, L: 0x4927, M: 0x5fed, N: 0x6b6d,
    O: 0x2b6a, P: 0x6ba4, Q: 0x2b71, R: 0x6bad, S: 0x388e, T: 0x7492, U: 0x5b6f, V: 0x5b6a, W: 0x5bfd, X: 0x5aad, Y: 0x5a92, Z: 0x72a7, ' ': 0, '.': 2, ':': 0x410, '-': 0x1c0 };
  /** A dithering matrix, for a gradient that a machine like this could afford. */
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((x) => (x + 0.5) / 16);

  /** ⚠ FROZEN ORDER. Sprites from the letters: left half dealt, right half its mirror, a second frame in which some of it moves. */
  function arcadeDeal(sigil) {
    return dealOf(sigil, 'arcade', (R) => {
      const sprites = {};
      for (const l of [...new Set(sigil.wheel)].sort()) {
        const a = [], b = [];
        for (let y = 0; y < 9; y++) {
          let row = 0, rowB = 0;
          for (let x = 0; x < 5; x++) {
            // denser at the body's middle: it should read as a creature, not as static
            const p = 0.72 - Math.abs(y - 4) * 0.09 - (4 - x) * 0.07;
            const on = R.chance(p);
            if (on) row |= 1 << x;
            if (on !== (x === 4 ? false : R.chance(0.14))) rowB |= 1 << x;
          }
          a.push(row); b.push(rowB);
        }
        sprites[l] = [a, b, R.int(0, 2)];
      }
      const stars = [];
      for (let i = 0; i < 90; i++) stars.push({ x: R.float(), y: R.float(), z: R.int(0, 2), ph: R.float() * TAU });
      const hills = [];
      for (let k = 0; k < 2; k++) hills.push({ k: R.range(3, 7), o: R.float() * 100, h: R.range(0.07, 0.15) });
      return { sprites, stars, hills, hue: R.range(-60, 60), split: R.int(4, 7), salt: R.int(0, 1 << 20) };
    });
  }

  /** The machine's sixteen phosphors, from the palette pressed hard and turned once for the sky. */
  function arcadeColours(sigil, pal) {
    const deal = arcadeDeal(sigil), ac = turn(pal.accent, deal.hue * 0.3, 1.5, 1.12), sky = turn(pal.accent, deal.hue + 145, 1.6, 0.9), ln = turn(pal.line, 0, 1.25, 1.1);
    const c = (x, k = 1) => [x[0] * k, x[1] * k, x[2] * k];
    return {
      black: rgb32(0, 0, 0), sky1: rgb32(...c(sky, 0.1)), sky2: rgb32(...c(sky, 0.22)), sky3: rgb32(...c(sky, 0.42)),
      sun0: rgb32(...c(ac, 0.34)), sun1: rgb32(...c(ac, 0.62)), sun2: rgb32(...mix3(ac, ln, 0.3)), sun3: rgb32(...mix3(ln, WHITE, 0.4)),
      grid0: rgb32(...c(sky, 0.28)), grid1: rgb32(...c(sky, 0.6)), grid2: rgb32(...mix3(sky, WHITE, 0.25)),
      hill0: rgb32(...c(sky, 0.07)), hill1: rgb32(...c(ac, 0.12)),
      star: rgb32(...ln), bar0: rgb32(...c(ac, 0.75)), bar1: rgb32(...ln), bar2: rgb32(...mix3(sky, WHITE, 0.3)),
      text: rgb32(...ln), textDim: rgb32(...c(ln, 0.5)), hot: rgb32(...mix3(ln, WHITE, 0.75)),
    };
  }

  /** Text in the machine's face. */
  function print(px, W, H, text, x, y, col, k = 1) {
    let cx = x;
    for (const ch of String(text).toUpperCase()) {
      const g = FACE[ch] ?? 0;
      for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) {
        if (!(g & (1 << (14 - (r * 3 + q))))) continue;
        for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) {
          const X = cx + q * k + a, Y = y + r * k + b;
          if (X >= 0 && X < W && Y >= 0 && Y < H) px[Y * W + X] = col;
        }
      }
      cx += 4 * k;
    }
    return cx;
  }

  function sprite(px, W, H, spr, frame, x, y, col, hot, k = 1) {
    const rows = spr[frame];
    for (let r = 0; r < 9; r++) {
      const bits = rows[r];
      for (let q = 0; q < 5; q++) {
        if (!(bits & (1 << q))) continue;
        const dark = r < 3 && q === 4 ? hot : col;
        for (const m of q === 4 ? [q] : [q, 8 - q]) {
          for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) {
            const X = x + m * k + a, Y = y + r * k + b;
            if (X >= 0 && X < W && Y >= 0 && Y < H) px[Y * W + X] = dark;
          }
        }
      }
    }
  }

  /**
   * The screen, in the machine's own pixels.
   * @param s  { beat, kick, snare, cx, cy, R (buffer pixels), G (lateral grid), peaks (bars' caps), text, sprites: [{letter, x, y}] }
   */
  function arcade(sigil, fr, A, s, W, H, C, px) {
    const deal = arcadeDeal(sigil), abs = fr.abs, cx = s.cx, cy = s.cy, R = s.R, bands = A.bands, nb = bands.length;
    const horizon = Math.floor(Math.max(H * 0.5, Math.min(H * 0.72, cy + R * 0.52 + fr.swell * R * 0.1)));
    // the sky: three stops, dithered. It was never a gradient on a machine like this.
    for (let y = 0; y < horizon; y++) {
      const t = y / Math.max(1, horizon);
      const row = y * W;
      for (let x = 0; x < W; x++) {
        const b = BAYER[((y & 3) << 2) | (x & 3)], v = t * t * t * 3.2 + b * 0.8 - 0.4;
        px[row + x] = v < 0.5 ? C.black : v < 1.4 ? C.sky1 : v < 2.4 ? C.sky2 : C.sky3;
      }
    }
    // stars, three speeds, on the beat's own clock
    for (const st of deal.stars) {
      const sp = [0.004, 0.009, 0.018][st.z], x = (mod(st.x + abs * sp * 0.25, 1) * W) | 0, y = (st.y * horizon * 0.82) | 0;
      if ((Math.sin(abs * (st.z + 1) * 0.9 + st.ph) > -0.5 || st.z === 0)) px[y * W + x] = st.z === 2 ? C.star : C.textDim;
    }
    // the sun, sitting behind the wheel, cut into slats below its middle: the slats run on the beat
    const sr = R * (1.07 + 0.05 * (A.kick || 0)), sr2 = sr * sr, slat = deal.split, scroll = (abs * 2) % slat;
    for (let y = Math.max(0, Math.floor(cy - sr)); y < Math.min(horizon, Math.ceil(cy + sr)); y++) {
      const dy = y - cy, half = Math.sqrt(Math.max(0, sr2 - dy * dy)), t = (dy + sr) / (2 * sr);
      if (dy > 0 && ((y - cy + scroll) % slat) < (dy / sr) * slat * 0.72) continue;
      const row = y * W;
      for (let x = Math.max(0, Math.ceil(cx - half)); x < Math.min(W, cx + half); x++) {
        const b = BAYER[((y & 3) << 2) | (x & 3)], v = t * 3.2 + b - 0.5;
        // the wheel stands in the middle of it, and has to be read: the sun's heart is held down, its crown and its rim burn
        const inner = ((x - cx) * (x - cx) + dy * dy) / (R * R * 0.82);
        const col = v < 0.6 ? C.sun2 : v < 1.5 ? C.sun1 : C.sun0;
        px[row + (x | 0)] = inner < 1 ? ((x + y) & 1 ? C.sun0 : (v < 1.2 ? C.sun0 : C.black)) : v < 0.9 ? C.sun3 : col;
      }
    }
    // two ranges of hills: the audio runs along the near one
    for (let k = 0; k < 2; k++) {
      const hl = deal.hills[k], colr = k ? C.hill1 : C.hill0;
      for (let x = 0; x < W; x++) {
        const u = x / W + (k ? 0.003 : 0.0012) * abs, n = fbm3(u * hl.k + hl.o, k * 5.5), b = bands[Math.min(nb - 1, (Math.abs(x / W * 2 - 1) * (nb - 1)) | 0)];
        const top = horizon - Math.round((n * hl.h * 1.4 + (k ? b * 0.05 : 0)) * H);
        for (let y = Math.max(0, top); y < horizon; y++) px[y * W + x] = colr;
      }
    }
    // the bars: the four channels of the machine, in chunks, rising from the horizon either side of the sun
    const bw = 5, slots = Math.floor((W * 0.5 - sr * 0.86) / bw);
    for (let i = 0; i < slots; i++) {
      const b = bands[Math.min(nb - 1, Math.floor((i / Math.max(1, slots)) * nb * 0.85))], H1 = Math.floor(b * b * 16) * 3, peak = Math.floor((s.peaks ? s.peaks[Math.min(nb - 1, Math.floor((i / Math.max(1, slots)) * nb * 0.85))] : b) ** 2 * 16) * 3;
      for (const side of [-1, 1]) {
        const x0 = Math.round(cx + side * (sr * 0.86 + i * bw) - (side < 0 ? bw : 0));
        for (let y = horizon - 1, c = 0; c < H1; c++, y--) {
          if (y < 0 || (c % 3) === 2) continue;
          const col = c > 34 ? C.bar1 : c > 18 ? C.bar0 : C.bar2;
          for (let q = 0; q < bw - 1; q++) { const X = x0 + q; if (X >= 0 && X < W) px[y * W + X] = col; }
        }
        const py = horizon - 1 - peak;
        if (py >= 0 && peak > 0) for (let q = 0; q < bw - 1; q++) { const X = x0 + q; if (X >= 0 && X < W) px[py * W + X] = C.hot; }
      }
    }
    // the floor: lines to the vanishing point, and lines coming at you on the beat, the letters heaving it from under
    const G = s.G, GC = G ? G.cols : 0, cvan = cx, run = mod(abs * 1, 1), wave = A.wave, nw = wave.length;
    for (let y = horizon; y < H; y++) {
      const d = (y - horizon + 1) / (H - horizon), z = 1 / (d + 0.02), row = y * W, fog = Math.min(1, d * 2.4 + 0.12);
      const mv = z * 1.1 + run, mvf = mv - Math.floor(mv), hth = 0.06 + 0.02 / d;
      const horiz = mvf < Math.min(0.5, hth);
      for (let x = 0; x < W; x++) {
        const lat = (x - cvan) / (W * 0.5);
        const col = GC ? Math.max(0, Math.min(GC - 1, (((lat + 1) / 2) * GC) | 0)) : 0;
        const b = GC ? G.B[col] * (1 - d) : 0, w = wave[Math.min(nw - 1, (Math.abs(lat) * (nw - 1)) | 0)] * 0.14 * (1 - d);
        const u = lat * z * 3.6 + b * 0.5 + w, f = u - Math.floor(u), near = f < 0.5 ? f : 1 - f, lw = 0.02 + 0.014 * z;
        let v = horiz ? 1 : 0;
        // the far floor is too fine for these pixels to hold: only every so many lines, and only dithered, as it nears the horizon
        if (d > 0.2) {
          if (near < lw) v = 2;
          else if (near < lw * 2 && BAYER[((y & 3) << 2) | (x & 3)] > 0.55) v = 1;
        } else if (near < 0.14 && BAYER[((y & 3) << 2) | (x & 3)] < d * 3.5) v = 1;
        if (v === 0) { px[row + x] = C.black; continue; }
        const lit = fog * (v === 2 ? 1 : 0.65) + (GC ? Math.abs(G.L[col]) * 0.45 : 0);
        px[row + x] = lit < 0.32 ? C.grid0 : lit < 0.72 ? C.grid1 : C.grid2;
      }
    }
    // horizon line
    for (let x = 0; x < W; x++) px[horizon * W + x] = C.grid2;
    // the letters that move the sound, hatched into creatures
    const fr2 = (Math.floor(s.beat * 2) & 1) === 1 ? 1 : 0;
    if (s.sprites) for (const q of s.sprites) {
      const spr = deal.sprites[q.letter];
      if (!spr) continue;
      const col = spr[2] === 0 ? C.bar2 : spr[2] === 1 ? C.bar0 : C.bar1;
      // a burst for the strikes of the score, flung out and gone in a beat
      if (q.burst > 0 && q.burst < 1) {
        for (let i = 0; i < 14; i++) {
          const a = u01(deal.salt, i, q.seed) * TAU, sp = 6 + 24 * u01(deal.salt, i + 40, q.seed), X = Math.round(q.x + Math.cos(a) * sp * q.burst), Y = Math.round(q.y + Math.sin(a) * sp * q.burst);
          if (X >= 0 && X < W && Y >= 0 && Y < H && ((Y + X) & 1)) px[Y * W + X] = q.burst < 0.5 ? C.hot : C.bar0;
        }
      }
      sprite(px, W, H, spr, q.e > 0.5 ? fr2 : 0, Math.round(q.x - 4), Math.round(q.y - 4), col, C.hot);
    }
    // The tear: a strike slips the lines of the picture sideways. Which lines is stateless noise on the sixteenth.
    if (fr.strike > 0.12 && !fr.still) {
      const sixteenth = Math.floor(s.beat * 4), n = Math.ceil(fr.strike * 5);
      for (let i = 0; i < n; i++) {
        const y0 = (u01(deal.salt, i, sixteenth) * H) | 0, h = 1 + ((u01(deal.salt, i + 9, sixteenth) * 4) | 0), sh = Math.round((u01(deal.salt, i + 23, sixteenth) * 2 - 1) * 22 * fr.strike);
        for (let y = y0; y < Math.min(H, y0 + h); y++) {
          const row = y * W;
          px.copyWithin(row + Math.max(0, sh), row + Math.max(0, -sh), row + W - Math.max(0, sh));
        }
      }
    }
    // the marquee: what it is, and where it is
    if (s.text) {
      // (below the page's own header, which lies over the top of the screen)
      const ty = Math.round(H * 0.09);
      print(px, W, H, s.text.left, 6, ty, C.text);
      print(px, W, H, s.text.mid, Math.round(W / 2 - s.text.mid.length * 2), ty, C.hot);
      const rt = s.text.right;
      print(px, W, H, rt, W - 6 - rt.length * 4, ty, C.text);
    }
    return px;
  }

  /* ── §5o.8 THE STAGE: contained or full screen ─────────────────────────── */

  const DISK = 1.58;     // the contained picture's radius, in radii of the wheel: past the letters, short of the fate lines' ends
  /**
   * Where a picture is drawn, for a stage t: 0 contained (a disk round the seal), 1 full screen, and anything between while it
   * travels. Every style is drawn into this rectangle as if it were the screen, so each has one composition and both
   * stages come from it. { x, y, w, h: the rectangle · outer: how far from the seal the picture need reach · span: how
   * wide it need be · hole: the radius of the contained disk, which opens past the screen's corners as t nears 1 }.
   */
  function viewport(t, W, H, F) {
    const q = t <= 0 ? 0 : t >= 1 ? 1 : t, Rd = F.R * DISK;
    const h = (2 * Rd + (H - 2 * Rd) * q), w = (h * W) / Math.max(1, H);
    const x = (F.cx - w / 2) * (1 - q), y = (F.cy - h / 2) * (1 - q);
    const corner = Math.hypot(Math.max(F.cx, W - F.cx), Math.max(F.cy, H - F.cy));
    const hole = Rd * Math.pow((corner * 1.5) / Rd, q * q);
    return { x, y, w, h, stage: q, outer: Rd + (corner * 1.05 - Rd) * q, span: 2 * Rd + (w - 2 * Rd) * q, hole, disk: Rd };
  }

  return { viewport, DISK, u01, vnoise, fbm3, turn, ramp, fireRamp, mix3, strongest, STILL,
    swarmDeal, swarm, swarmShade, swarmLut, goodMap,
    abyssDeal, abyss, abyssLut, auroraDeal, aurora,
    stormDeal, strikes, strikesAt, bolt, storm,
    sanctumDeal, sanctumBake, sanctumLut, sanctumLight, sanctumShade, NCELL,
    arcadeDeal, arcadeColours, arcade };
})();

if (typeof window !== 'undefined') window.Visions = Visions;

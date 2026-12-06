'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   m13 · SOUND VISUALS v6
   --------------------------------------------------------------------------
   STYLES (N cycles; Tools → Visuals picks)
     terrain  the sound as a landscape, running from the horizon past your feet
     orbit    the same sound wrapped in rings around the seal
     ring     the waveform as a ring of fire, its echoes going out, its spectrum in spokes
     helix    a tumbling torus carrying the live waveform in three dimensions
     bloom    a spectral mandala: each scan a ring of frequency bins, folded into petals
     + the full scenes (m25, by SoundVisuals.register): Arcade, Swarm, Aurora, Abyss,
       Storm, Sanctum. A style is the listener's choice alone: it is not the sound's,
       and choosing the arcade engine does not choose the Arcade visuals.
     none     no sound visuals, for the lightest frame (the aether and the dust stay:
              they are the renderer's, and cost little)
   THE STAGE  Contained or Full screen (F, the button, or the panel): one choice, for every
              style. Each style is drawn into a rectangle (Visions.viewport) as if it were
              the screen, so it has ONE composition, and the renderer closes a disk round
              the seal to contain it. The two travel into each other as the picture plays.
   UNDER THE SEAL  every style now draws before the wheel, so the seal is on top of it.
   COLOUR     every scan is coloured by its spectral centroid, so colour follows pitch;
              the far rows sink into a deeper colour turned from the accent.
   THE MOVERS every style is bent by the letters that are moving the sound (05n Vision):
                B   flow and body bulge the surface, signed, under the letter doing it
                S   strike fractures it there; L  air throws flecks of light on it
              Rows further back are bent by the movers as they were that many scans
              ago, read from the table: the bends travel away down the surface, and
              nothing is remembered. Field in the panel is how far it reaches.
   SMOOTHNESS scans at 20 Hz are drawn with a fractional scroll, so motion is
              continuous at 60 fps. The guard's stability level shrinks the grid.
   ══════════════════════════════════════════════════════════════════════════ */

const SoundVisuals = (() => {
  'use strict';

  const MODES = ['terrain', 'orbit', 'ring', 'helix', 'bloom', 'none'];
  const LABEL = {
    terrain: 'Terrain · the sound as a landscape',
    orbit: 'Orbit · the sound in rings around the seal',
    ring: 'Ring · the waveform as a ring of fire',
    helix: 'Helix · a tumbling torus carrying the waveform',
    bloom: 'Bloom · a spectral mandala',
    none: 'None · only the field the letters make in the ground',
  };
  let mode = Prefs.get('visual.mode', 'terrain');
  let glow = Prefs.get('visual.glow', true);
  /** The registered full scenes, by id: { id, label, aether, draw(ctx), afterglow(ctx) }. */
  const SCENES = new Map();
  const LINE_STYLES = new Set(['terrain', 'orbit', 'ring', 'helix', 'bloom']);
  let styleRow = null, stageRow = null, stageBtn = null;

  const CAP = 50;                                      // ms per scan (20 Hz)
  const SIZES = { full: [26, 72, 56], small: [12, 36, 28] };  // rows, time columns, spectral bins
  let rows = 26, cols = 72, bins = 56;
  let timeGrid = new Float32Array(rows * cols), specGrid = new Float32Array(rows * bins), hue = new Float32Array(rows);
  let head = 0, lastCap = 0, phase = 0, tb = null, fb = null;
  let stability = 0, budget = 0, tock = 0;
  const trig = { n: 0, cu: null, su: null };

  // The movers' hold on the surface (05n): a grid for the style's rows and columns, one row round the wheel for all that reads by angle.
  const RIM = 72, rim = Vision.makeGrid(1, RIM), lat = Vision.makeGrid(1, 64);
  let fx = Vision.makeGrid(rows, cols), fxBins = Vision.makeGrid(rows, bins);
  const clearGrid = (X) => { X.B.fill(0); X.S.fill(0); X.L.fill(0); X.tw.fill(0); X.sw.fill(0); X.glow.fill(0); };

  /* ── What the scenes are told about the sound ────────────────────────── */
  const AU_BINS = 48, AU_ROWS = 64;
  const Au = { bands: new Float32Array(AU_BINS), peaks: new Float32Array(AU_BINS), wave: new Float32Array(64), bass: 0, mid: 0, high: 0, level: 0, hue: 0, kick: 0, snare: 0 };
  const auHist = new Float32Array(AU_ROWS * AU_BINS);
  let auHead = 0;
  function auScan() {
    const n = bins, r = head * n, tr = head * cols;
    for (let i = 0; i < AU_BINS; i++) Au.bands[i] = specGrid[r + Math.min(n - 1, Math.floor((i / AU_BINS) * n))];
    for (let i = 0; i < 64; i++) Au.wave[i] = timeGrid[tr + Math.min(cols - 1, Math.floor((i / 64) * cols))];
    let b = 0, m = 0, h = 0, all = 0;
    for (let i = 0; i < AU_BINS; i++) { const v = Au.bands[i]; all += v; if (i < 8) b += v; else if (i < 24) m += v; else h += v; }
    Au.bass = b / 8; Au.mid = m / 16; Au.high = h / 24; Au.level = all / AU_BINS; Au.hue = hue[head];
    auHead = (auHead + 1) % AU_ROWS;
    auHist.set(Au.bands, auHead * AU_BINS);
    // the highest this bin has stood in the last second and a half, read from the history
    for (let i = 0; i < AU_BINS; i++) { let pk = 0; for (let k = 0; k < 30; k++) { const v = auHist[((auHead - k + AU_ROWS) % AU_ROWS) * AU_BINS + i]; if (v > pk) pk = v; } Au.peaks[i] = pk; }
  }

  function resize(small) {
    const [r, c, b] = small ? SIZES.small : SIZES.full;
    if (r === rows && c === cols && b === bins) return;
    rows = r; cols = c; bins = b;
    timeGrid = new Float32Array(rows * cols);
    specGrid = new Float32Array(rows * bins);
    hue = new Float32Array(rows);
    head = 0;
  }
  const rowIdx = (d) => ((head - d) % rows + rows) % rows;

  function readTime(an) {
    const n = an.fftSize;
    if (!tb || tb.length !== n) tb = new Uint8Array(n);
    an.getByteTimeDomainData(tb);
  }

  /** One scan: waveform peaks, and a log-spaced spectrum with its centroid as the colour key. */
  function capture(an) {
    head = (head + 1) % rows;
    const n = tb.length, step = n / cols, base = head * cols;
    for (let c = 0; c < cols; c++) {
      let peak = 0;
      const a = Math.floor(c * step), b = Math.floor((c + 1) * step);
      for (let i = a; i < b; i++) {
        const v = (tb[i] - 128) / 128;
        if (Math.abs(v) > Math.abs(peak)) peak = v;
      }
      timeGrid[base + c] = peak;
    }
    if (!fb || fb.length !== an.frequencyBinCount) fb = new Uint8Array(an.frequencyBinCount);
    an.getByteFrequencyData(fb);
    const fn = fb.length, sb = head * bins;
    let cent = 0, tot = 0;
    for (let b = 0; b < bins; b++) {
      const lo = Math.floor(Math.pow(b / bins, 2) * fn * 0.6);
      const hi = Math.max(lo + 1, Math.floor(Math.pow((b + 1) / bins, 2) * fn * 0.6));
      let m = 0;
      for (let i = lo; i < hi && i < fn; i++) if (fb[i] > m) m = fb[i];
      specGrid[sb + b] = m / 255;
      cent += b * m;
      tot += m;
    }
    hue[head] = tot > 0 ? clamp(cent / tot / bins, 0, 1) : 0;   // frequency → colour
  }

  /* ── Colour: a ramp through a deep hue, the accent and the line ──────── */
  let inkOf = '', INK = [];
  function inks(pal) {
    const key = `${pal.name}|${pal.accent}|${pal.line}`;
    if (key === inkOf) return;
    inkOf = key;
    const deep = Visions.turn(pal.accent, -48, 1.25, 0.72);
    INK = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, c = t < 0.5 ? Visions.mix3(deep, pal.accent, t * 2) : Visions.mix3(pal.accent, pal.line, t * 2 - 1);
      INK.push(`rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},`);
    }
  }
  const ink = (t, a) => INK[t <= 0 ? 0 : t >= 1 ? 40 : (t * 40) | 0] + (a > 1 ? 1 : a).toFixed(3) + ')';
  /** A jagged edge: which way a fractured stretch is thrown. */
  const shard = (c) => (((c >> 2) & 1) ? 1 : -1) * (c % 4 === 3 ? 0.4 : 1);
  const rimAt = (th, base) => { const u = (th - base) / TAU; return ((Math.floor((u - Math.floor(u)) * RIM) % RIM) + RIM) % RIM; };

  /* ── Terrain ─────────────────────────────────────────────────────────── */

  function terrain(g, c) {
    const { F, w, h, stage, kp, small } = c, q = c.quality;
    const horizon = F.cy + F.R * (0.1 + 0.1 * stage), bottom = h * 1.04, nearW = c.span * 2.6, farW = c.span * 1.05;
    const amp = F.R * (0.42 + 0.16 * stage) * (0.85 + 0.45 * kp), bulge = F.R * 0.55, crack = F.R * 0.2, sway = F.R * 0.34;
    let PX = 0, PY = 0;
    const proj = (k, col, idx, d, flip) => {
      const p = Math.pow(1 - k, 2.15), o = d * cols + col, W = farW + (nearW - farW) * p;
      PX = F.cx + (col / (cols - 1) - 0.5) * W + fx.tw[d] * sway * p;
      const y = horizon + (bottom - horizon) * p * (1 + fx.sw[d] * 0.12) - timeGrid[idx * cols + col] * amp * (0.1 + p) - fx.B[o] * bulge * p + fx.S[o] * shard(col) * crack * p;
      PY = flip ? 2 * (F.cy - F.R * (0.1 + 0.1 * stage)) - y : y;
    };
    const line = (k, idx, d, flip) => { g.beginPath(); for (let col = 0; col < cols; col++) { proj(k, col, idx, d, flip); col ? g.lineTo(PX, PY) : g.moveTo(PX, PY); } };

    // In the full picture the land has a sky of the same stuff, the sound arching over as well as under.
    if (stage > 0.04 && !small) {
      for (let d = rows - 1; d >= 0; d -= 2) {
        const k = (d + phase) / rows;
        if (k >= 1) continue;
        line(k, rowIdx(d), d, true);
        g.strokeStyle = ink(hue[rowIdx(d)] * 0.6, (0.05 + 0.3 * (1 - k)) * stage);
        g.lineWidth = 1;
        g.stroke();
      }
    }
    for (let d = rows - 1; d >= 0; d--) {
      const k = (d + phase) / rows;
      if (k >= 1) continue;
      const idx = rowIdx(d), t = Math.min(1, hue[idx] * (1.05 - 0.55 * k) + fx.glow[d] * 0.4);
      if (!small && q === 0 && d + 1 < rows && !(g.isPen && (d > 12 || d & 1))) {
        const k2 = (d + 1 + phase) / rows;
        if (k2 < 1) {
          const idx2 = rowIdx(d + 1);
          g.beginPath();
          for (let col = 0; col < cols; col++) { proj(k, col, idx, d); col ? g.lineTo(PX, PY) : g.moveTo(PX, PY); }
          for (let col = cols - 1; col >= 0; col--) { proj(k2, col, idx2, d + 1); g.lineTo(PX, PY); }
          g.closePath();
          g.fillStyle = ink(t, (g.isPen ? 0.7 : 1) * (0.04 + 0.16 * Math.pow(1 - k, 1.5)) * (1 + Math.min(2, fx.glow[d])));
          g.fill();
        }
      }
      line(k, idx, d);
      if (glow && d < 4) { g.strokeStyle = ink(t, 0.3 * (1 - k)); g.lineWidth = 5; g.stroke(); }
      g.strokeStyle = ink(t, (0.22 + 0.72 * (1 - k)) * (1 + fx.glow[d] * 0.7));
      g.lineWidth = d === 0 ? 2 : d < 5 ? 1.4 : 1;
      g.stroke();
      if (!small && fx.glow[d] > 0.1 && d % 2 === 0) {
        g.fillStyle = ink(1, Math.min(0.9, 0.3 + fx.glow[d] * 0.45) * (1 - k * 0.6));
        for (let col = 0; col < cols; col += 2) {
          const l = fx.L[d * cols + col];
          if (l < 0.1) continue;
          proj(k, col, idx, d);
          const sz = 1 + Math.min(2.5, l * 2);
          g.fillRect(PX - sz / 2, PY - sz / 2 - l * 4, sz, sz);
        }
      }
    }
    if (!small) {
      g.beginPath();
      for (let col = 0; col < cols; col += 6) {
        let started = false;
        for (let d = rows - 1; d >= 0; d--) {
          const k = (d + phase) / rows;
          if (k >= 1) continue;
          proj(k, col, rowIdx(d), d);
          started ? g.lineTo(PX, PY) : g.moveTo(PX, PY);
          started = true;
        }
      }
      g.strokeStyle = ink(0.8, 0.16);
      g.lineWidth = 1;
      g.stroke();
    }
    // the horizon, lit
  }

  /* ── Orbit ───────────────────────────────────────────────────────────── */

  function orbit(g, c) {
    const { F, stage, kp, small, outer } = c, q = c.quality;
    const inner = F.R * 1.08, amp0 = F.R * (0.14 + 0.1 * stage) * (0.85 + 0.45 * kp);
    const radius = (k, d) => (inner + (outer - inner) * Math.pow(k, 1.25)) * (1 + fx.sw[d] * 0.06);
    const P = (d, k, idx, j, out) => {
      const o = d * cols + j, wind = fx.tw[d] * (0.12 + k * 0.5), reach = F.R * (0.36 + 0.3 * k);
      const th = (TAU * j) / cols + F.base + wind;
      const r = radius(k, d) + timeGrid[idx * cols + j] * amp0 * (1 + k * 2.2) + fx.B[o] * reach + fx.S[o] * shard(j) * F.R * (0.1 + 0.16 * k);
      out[0] = F.cx + Math.sin(th) * r; out[1] = F.cy - Math.cos(th) * r;
    };
    const p = [0, 0];
    for (let d = rows - 1; d >= 0; d--) {
      const k = (d + phase) / rows;
      if (k >= 1) continue;
      const idx = rowIdx(d), t = Math.min(1, hue[idx] * (1 - 0.4 * k) + fx.glow[d] * 0.4);
      if (!small && q === 0 && d + 1 < rows && !(g.isPen && (d > 10 || d & 1))) {
        const k2 = (d + 1 + phase) / rows;
        if (k2 < 1) {
          const idx2 = rowIdx(d + 1);
          g.beginPath();
          for (let j = 0; j <= cols; j++) { P(d, k, idx, j % cols, p); j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
          for (let j = cols; j >= 0; j--) { P(d + 1, k2, idx2, j % cols, p); g.lineTo(p[0], p[1]); }
          g.closePath();
          g.fillStyle = ink(t, (g.isPen ? 0.8 : 1) * (0.025 + 0.1 * (1 - k)) * (1 + Math.min(2, fx.glow[d])));
          g.fill();
        }
      }
      g.beginPath();
      for (let j = 0; j <= cols; j++) { P(d, k, idx, j % cols, p); j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
      if (glow && d < 3) { g.strokeStyle = ink(t, 0.28 * (1 - k)); g.lineWidth = 5; g.stroke(); }
      g.strokeStyle = ink(t, (0.2 + 0.72 * (1 - k)) * (1 + fx.glow[d] * 0.7));
      g.lineWidth = d === 0 ? 2 : d < 4 ? 1.4 : 1;
      g.stroke();
      if (!small && fx.glow[d] > 0.1 && d % 2 === 0) {
        g.fillStyle = ink(1, Math.min(0.9, 0.3 + fx.glow[d] * 0.45) * (1 - k * 0.6));
        for (let j = 0; j < cols; j += 2) {
          const l = fx.L[d * cols + j];
          if (l < 0.1) continue;
          P(d, k, idx, j, p);
          const sz = 1 + Math.min(2.5, l * 2);
          g.fillRect(p[0] - sz / 2, p[1] - sz / 2, sz, sz);
        }
      }
    }
  }

  /* ── Ring ────────────────────────────────────────────────────────────── */

  function ring(g, c) {
    const { F, stage, kp, v, outer, A: Aud } = c, step = rows >= 20 ? 2 : 1, inner = F.R * 1.28;
    // the echoes, going out
    for (let d = step; d < rows; d += step) {
      const k = (d + phase) / rows, idx = rowIdx(d), ro = d * cols, wind = fx.tw[d] * (0.1 + k * 0.55);
      const base = (inner + (outer - inner) * Math.pow(k, 1.1)) * (1 + fx.sw[d] * 0.08), amp = F.R * (0.08 + 0.26 * k);
      g.beginPath();
      for (let n = 0; n <= 120; n++) {
        const j = n % 120, src = Math.floor((j * cols) / 120), o = ro + src, th = (TAU * j) / 120 + F.base + wind;
        const r = base + timeGrid[idx * cols + src] * amp + fx.B[o] * F.R * (0.26 + 0.3 * k) + fx.S[o] * shard(src) * F.R * 0.13;
        const x = F.cx + Math.sin(th) * r, y = F.cy - Math.cos(th) * r;
        n ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.strokeStyle = ink(Math.min(1, hue[idx] * (1 - 0.3 * k) + fx.glow[d] * 0.4), (0.14 + 0.5 * (1 - k)) * (1 + fx.glow[d]));
      g.lineWidth = d < 5 ? 1.4 : 1;
      g.stroke();
    }
    // the spokes: the spectrum, standing out from the ring on all sides, mirrored
    const N = 120, reach = F.R * (0.22 + 0.5 * stage), bands = Aud.bands, nb = bands.length;
    g.beginPath();
    for (let i = 0; i < N; i++) {
      const u = Math.abs((i / N) * 2 - 1), b = bands[Math.min(nb - 1, (u * (nb - 1)) | 0)], th = (TAU * i) / N + F.base, s = Math.sin(th), co = Math.cos(th), l = b * b * reach * (0.8 + 0.5 * kp);
      if (l < 1) continue;
      g.moveTo(F.cx + s * inner * 1.02, F.cy - co * inner * 1.02);
      g.lineTo(F.cx + s * (inner * 1.02 + l), F.cy - co * (inner * 1.02 + l));
    }
    g.strokeStyle = ink(0.7, 0.62); g.lineWidth = 2; g.stroke();
    // the waveform itself, the ring of fire
    const M = v.ring.crushed.length, tstep = tb.length / M;
    const path = () => {
      g.beginPath();
      for (let i = 0; i <= M; i++) {
        const j = i % M, live = (tb[Math.floor(j * tstep)] - 128) / 128, val = 0.45 * v.ring.crushed[j] + 0.75 * live;
        const th = (TAU * j) / M + F.base, q = rimAt(th, F.base), t2 = th + rim.tw[0] * 0.16;
        const rr = F.R * (1.28 + 0.12 * val * (0.85 + 0.5 * kp) + rim.B[q] * 0.16 + rim.S[q] * shard(j) * 0.09);
        const x = F.cx + Math.sin(t2) * rr, y = F.cy - Math.cos(t2) * rr;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
    };
    if (!g.isPen) { path(); g.strokeStyle = ink(0.55, 0.2 + Math.min(0.3, rim.glow[0] * 0.2)); g.lineWidth = 11; g.stroke(); }
    path(); g.strokeStyle = ink(0.65, g.isPen ? 0.3 : 0.5); g.lineWidth = g.isPen ? 3 / renderer.dpr : 4; g.stroke();
    path(); g.strokeStyle = ink(0.95, 1); g.lineWidth = 1.6; g.stroke();
  }

  /* ── Helix ───────────────────────────────────────────────────────────── */

  function helixTrig(n) {
    if (trig.n === n) return;
    trig.n = n;
    trig.cu = new Float32Array(n);
    trig.su = new Float32Array(n);
    for (let i = 0; i < n; i++) { trig.cu[i] = Math.cos((TAU * i) / n); trig.su[i] = Math.sin((TAU * i) / n); }
  }

  /**
   * A torus whose tube is the waveform, read live and bent by the crushed cycle. Its turning is a function of the beat, unbroken
   * across the passes, so it stops when the sound stops. The movers lean it (flow), swell it (body), and shear its meridians (strike).
   */
  function helix(g, c) {
    const { F, kp, small, outer, fr, v, A: Aud } = c, w = v.ring.crushed, N = w.length, live = Aud.wave, nl = live.length;
    helixTrig(N);
    const t = fr.abs * 0.5, lean = rim.tw[0], heave = rim.sw[0];
    const ax = 0.62 + 0.2 * Math.sin(t * 0.13) + heave * 0.22, ay = t * 0.22 + lean * 0.65;
    const cax = Math.cos(ax), sax = Math.sin(ax), cay = Math.cos(ay), say = Math.sin(ay);
    const S = Math.max(F.R * 1.2, outer * 0.86), Rm = S * 0.6 * (1 + heave * 0.2), tube = S * 0.27 * (0.9 + 0.35 * kp), M = small ? 14 : 34;
    const persp = S * 3.4;
    const X = new Float32Array((N + 1) * 2), proj = (m, i, o, cv, sv, swellM, cut) => {
      const j = i % N, lv = live[Math.min(nl - 1, ((j / N) * nl) | 0)];
      const r = tube * (0.72 + 0.32 * (0.5 + 0.5 * w[j]) + 0.15 * lv) * swellM;
      const rg = Rm + r * trig.cu[j], x = rg * cv, y = rg * sv, z = r * trig.su[j] + cut;
      const y1 = y * cax - z * sax, z1 = y * sax + z * cax;
      const x2 = x * cay + z1 * say, z2 = -x * say + z1 * cay, p = persp / (persp + z2);
      X[o] = F.cx + x2 * p; X[o + 1] = F.cy + y1 * p;
      return z2;
    };
    for (let m = 0; m < M; m++) {
      const v0 = (TAU * m) / M, cv = Math.cos(v0), sv = Math.sin(v0), q = rimAt(v0, 0);
      const swellM = Math.pow(1.9, rim.B[q]), cut = rim.S[q] * ((m & 1) ? 1 : -1) * S * 0.16;
      let zsum = 0;
      g.beginPath();
      for (let i = 0; i <= N; i++) { zsum += proj(m, i, 0, cv, sv, swellM, cut); i ? g.lineTo(X[0], X[1]) : g.moveTo(X[0], X[1]); }
      const depth = clamp(0.5 - zsum / (N + 1) / (S * 0.75), 0, 1), li = rim.L[q];
      g.strokeStyle = ink(Math.min(1, depth * 0.85 + li * 0.5 + Aud.hue * 0.15), Math.min(1, (0.08 + 0.72 * depth * depth) * (1 + li)));
      g.lineWidth = (0.7 + depth * 1.2) * (1 + Math.min(1, li * 0.7));
      g.stroke();
    }
    // the parallels: rings round the tube, drawn thin, so it reads as a solid and not a coil
    if (!small) for (let p = 0; p < 14; p++) {
      const i0 = Math.floor((p / 14) * N);
      g.beginPath();
      let zs = 0;
      for (let m = 0; m <= 96; m++) {
        const v0 = (TAU * m) / 96;
        zs += proj(m, i0, 0, Math.cos(v0), Math.sin(v0), 1, 0);
        m ? g.lineTo(X[0], X[1]) : g.moveTo(X[0], X[1]);
      }
      const depth = clamp(0.5 - zs / 97 / (S * 0.75), 0, 1);
      g.strokeStyle = ink(depth, 0.08 + 0.3 * depth);
      g.lineWidth = 0.8;
      g.stroke();
    }
  }

  /* ── Bloom ───────────────────────────────────────────────────────────── */

  function bloom(g, c) {
    const { F, kp, outer, fr } = c;
    // Folded: each ring reads the spectrum back and forth round itself, once for each petal. The petals are the sigil's own (05n),
    // one more for each step the pass's key has gone from home; over the first beats of a pass the old number gives way to the new.
    const pcount = (fr.petalMix == null || fr.petalMix >= 0.5 ? fr.petals : fr.petalsFrom) || 6, sectors = pcount * 2;
    const inner = F.R * 0.34;
    for (let d = rows - 1; d >= 0; d--) {
      const k = (d + phase) / rows;
      if (k >= 1) continue;
      const idx = rowIdx(d), ro = d * bins, wind = fxBins.tw[d] * (0.08 + k * 0.7) + k * 0.28;
      const R0 = (inner + (outer - inner) * Math.pow(k, 1.1)) * (1 + fxBins.sw[d] * 0.1), amp = F.R * (0.26 + 0.62 * k) * (0.9 + 0.3 * kp);
      const t = Math.min(1, hue[idx] * (1.1 - 0.5 * k) + fxBins.glow[d] * 0.4);
      g.beginPath();
      for (let b = 0; b <= 144; b++) {
        const j = b % 144, th0 = (TAU * j) / 144, u = (th0 * sectors) / TAU, f = u - Math.floor(u), tri = f < 0.5 ? f * 2 : 2 - f * 2, bi = Math.min(bins - 1, (tri * (bins - 1)) | 0), o = ro + Math.floor((j / 144) * bins);
        const sv = specGrid[idx * bins + bi], th = th0 + F.base + wind;
        const rr = Math.max(F.R * 0.04, R0 + sv * sv * sv * amp * (0.85 + 0.3 * Math.cos(sectors * th0 * 0.5)) + fxBins.B[o] * F.R * (0.26 + 0.3 * k) + fxBins.S[o] * shard(j) * F.R * 0.13);
        const x = F.cx + Math.sin(th) * rr, y = F.cy - Math.cos(th) * rr;
        b ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.closePath();
      if (c.quality === 0 && !(g.isPen && d % 5)) { g.fillStyle = ink(t, (g.isPen ? 3 : 1) * (0.006 + 0.022 * (1 - k)) * (1 + Math.min(2, fxBins.glow[d]))); g.fill(); }
      g.strokeStyle = ink(t, (0.12 + 0.6 * (1 - k)) * (1 + fxBins.glow[d] * 0.7));
      g.lineWidth = d === 0 ? 1.6 : d < 5 ? 1.2 : 0.9;
      g.stroke();
    }
  }

  const LINES = { terrain, orbit, ring, helix, bloom };

  /* ── Drawn on a layer: glow that costs one blit ──────────────────────── */

  const LAYER = { cv: null, g: null, W: 0, H: 0, blur: null, bg: null };
  function layerFor(r, q) {
    const s = [1, 0.8, 0.62][Math.min(2, q)], W = Math.max(8, Math.round(r.w * s)), H = Math.max(8, Math.round(r.h * s));
    if (!LAYER.cv) { LAYER.cv = document.createElement('canvas'); LAYER.blur = document.createElement('canvas'); }
    if (LAYER.W !== W || LAYER.H !== H) {
      LAYER.cv.width = W; LAYER.cv.height = H; LAYER.g = LAYER.cv.getContext('2d'); LAYER.W = W; LAYER.H = H;
      LAYER.blur.width = Math.max(4, W >> 3); LAYER.blur.height = Math.max(4, H >> 3); LAYER.bg = LAYER.blur.getContext('2d');
    }
    return LAYER;
  }

  /* ── The seal's own crown, and what passes over it ───────────────────── */

  function crown(g, F, A, kp) {
    const N = 84, bands = Au.bands, nb = bands.length;
    g.beginPath();
    for (let i = 0; i < N; i++) {
      const u = Math.abs((i / N) * 2 - 1), b = bands[Math.min(nb - 1, (u * (nb - 1)) | 0)], th = (TAU * i) / N + F.base;
      const s = Math.sin(th), co = Math.cos(th), q = rimAt(th, F.base), r0 = F.R * (1.225 + rim.S[q] * shard(i) * 0.02);
      const r1 = F.R * (1.232 + b * b * 0.17 * (0.85 + 0.4 * kp) * (1 + Math.max(0, rim.B[q]) * 1.6) + rim.L[q] * 0.03 + rim.S[q] * 0.05);
      g.moveTo(F.cx + s * r0, F.cy - co * r0);
      g.lineTo(F.cx + s * r1, F.cy - co * r1);
    }
    g.strokeStyle = rgba(A, 0.9);
    g.lineWidth = 1.7;
    g.stroke();
  }

  function ripples(g, F, A, L, beat) {
    const now = performance.now();
    for (const n of Sound.recentNotes()) {
      let age;
      if (n.beat != null && beat != null) {
        age = (beat - n.beat) / 1.5;
        if (age < -0.02 || age > 1) continue;
        age = Math.max(0, age);
      } else {
        age = (now - n.at) / 1500;
        if (age < 0 || age > 1) continue;
      }
      g.beginPath();
      g.arc(F.cx, F.cy, F.R * (1.05 + age * 0.9), 0, TAU);
      g.strokeStyle = rgba(n.kind === 'pad' ? L : A, (1 - age) * (g.isPen ? 0.14 : 0.3));   // (a crisp whole circle says it louder)
      g.lineWidth = 1;
      g.stroke();
    }
  }

  function vowel(g, F, L) {
    const lv = Sound.lastVowel();
    if (!lv) return;
    const age = (performance.now() - lv.at) / 1000;
    if (age >= 1.2) return;
    g.fillStyle = rgba(L, (1 - age / 1.2) * 0.6);
    g.font = `italic ${Math.max(11, F.R * 0.09)}px ${SERIF}`;
    g.textAlign = 'center';
    g.fillText(lv.name, F.cx, F.cy + F.R * 1.66);
  }

  /** Torn scanlines, the same ones at the same sixteenth every time: stateless noise keyed by the musical position. */
  function tears(g, c, beat, strength) {
    const { F, r } = c, at = Math.floor(beat * 4), u = (a, b) => SigilDSP.hash01(at, a, b);
    if (u(9, 0) >= 0.3 + strength * 0.4) return;
    g.fillStyle = rgba(r.pal.accent, 0.25 + strength * 0.25);
    for (let j = 0; j < 2 + Math.round(strength * 3); j++) {
      const x = F.cx - F.R * 1.3 + u(j, 0) * F.R * 2.6;
      const y = F.cy + (u(j, 1) - 0.5) * F.R * 1.4;
      g.fillRect(x, y, F.R * (0.05 + u(j, 2) * 0.2), 2);
    }
  }

  /* ── Frame ───────────────────────────────────────────────────────────── */

  /* Every style goes under the seal. It is handed the sound, the movers and its rectangle in one place. */
  Hooks.on('drawBehind', (c0) => {
    const scene = SCENES.get(mode), line = LINES[mode];
    if (!scene && !line) return;
    const { r, field, kp, sp, g, F } = c0, eng = Sound.live(), an = eng && eng.analyser, now = performance.now(), retro = !!r.retro;
    // Drawn the retro way a line costs almost nothing, so the grid need not shrink for quality's sake.
    const still = !!(field && field.still), small = Sound.lite || stability >= 1 || (!retro && budget >= 1), quality = Math.max(budget, r.quality | 0);
    if (an) {
      resize(small);
      readTime(an);
      if (!still && now - lastCap >= CAP) { lastCap = now; capture(an); auScan(); }
      phase = still ? 0 : clamp((now - lastCap) / CAP, 0, 1);
    }
    Au.kick = still ? 0 : kp; Au.snare = still ? 0 : sp;
    if (field) { Vision.grid(rim, field, () => 0, false); Vision.grid(lat, field, () => 0, true); }
    else { clearGrid(rim); clearGrid(lat); }

    // (Retro, the picture keeps the screen's own rectangle: squeezed to the disk its pixels would no longer be whole. The disk still closes over it.)
    const vp0 = Visions.viewport(r.stageT, r.w, r.h, F), vp = retro ? { ...vp0, x: 0, y: 0, w: r.w, h: r.h } : vp0, spb = eng ? eng.spb : 0.5;
    const VF = { ...F, cx: F.cx - vp.x, cy: F.cy - vp.y };
    const c = { ...c0, F: VF, w: vp.w, h: vp.h, stage: vp.stage, outer: vp.outer, span: vp.span, fr: field || Visions.STILL(c0.beat), A: Au, rim, lat,
      hist: auHist, histRows: AU_ROWS, histBins: AU_BINS, histHead: auHead, quality, spb, small, kp: still ? 0 : kp };

    g.save();
    g.translate(vp.x, vp.y);
    if (scene) scene.draw(c);
    else {
      const v = Sound.view();
      if (v.P && v.ring && an) {
        inks(r.pal);
        const per = (CAP / 1000) / Math.max(0.05, spb), useBins = mode === 'bloom';
        if (fx.rows !== rows || fx.cols !== cols) fx = Vision.makeGrid(rows, cols);
        if (fxBins.rows !== rows || fxBins.cols !== bins) fxBins = Vision.makeGrid(rows, bins);
        const G = useBins ? fxBins : fx;
        if (field) Vision.grid(G, field, (d) => d * per, mode === 'terrain');
        else clearGrid(G);
        if (retro) {
          // Straight onto the frame: hard lines and dithered fills, nothing to blur and nothing to blit.
          g.globalCompositeOperation = 'lighter';
          line(g, { ...c, v, quality: 0 });
          if (!c.fr.still && (c.fr.strike || 0) > 0.35) tears(g, c, c0.beat, Math.min(1, c.fr.strike));
          g.restore();
          return;
        }
        const L = layerFor(r, quality);
        // Worked out on every frame at full quality, and less often under load; the seal on top is drawn every frame.
        if (quality < 2 || (tock++ & 1) === 0 || !L.drawn) {
          const lg = L.g, sx = L.W / c.w, sy = L.H / c.h;
          lg.setTransform(1, 0, 0, 1, 0, 0);
          lg.globalCompositeOperation = 'source-over';
          lg.fillStyle = '#000';
          lg.fillRect(0, 0, L.W, L.H);
          lg.setTransform(sx, 0, 0, sy, 0, 0);
          lg.globalCompositeOperation = 'lighter';
          lg.lineJoin = 'round';
          line(lg, { ...c, v });
          if (!c.fr.still && (c.fr.strike || 0) > 0.35 && !small) tears(lg, c, c0.beat, Math.min(1, c.fr.strike));
          L.bg.imageSmoothingEnabled = true;
          L.bg.globalCompositeOperation = 'copy';
          L.bg.drawImage(L.cv, 0, 0, L.blur.width, L.blur.height);
          L.drawn = true;
        }
        g.globalCompositeOperation = 'lighter';
        g.imageSmoothingEnabled = true;
        g.drawImage(L.cv, 0, 0, c.w, c.h);
        if (quality < 2) { g.globalAlpha = 0.75; g.drawImage(L.blur, 0, 0, c.w, c.h); g.globalAlpha = 1; }
        glowLife = 1;
      }
    }
    g.restore();
  });

  let glowLife = 0;
  Hooks.on('afterglow', (c) => {
    const scene = SCENES.get(mode), vp = Visions.viewport(renderer.stageT, c.w, c.h, c.F), g = c.g, vc = { ...c, w: vp.w, h: vp.h };
    g.save();
    g.translate(vp.x, vp.y);
    if (scene) { if (scene.afterglow) scene.afterglow(vc); }
    else if (!g.isPen && LAYER.cv && LAYER.drawn && glowLife > 0) {
      glowLife = Math.max(0, glowLife - c.dt / 1.3);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = glowLife * glowLife;
      g.drawImage(LAYER.cv, 0, 0, vp.w, vp.h);
      g.globalAlpha = 1;
    }
    g.restore();
  });

  /* The seal's own: on top of everything, in every style but None. */
  Hooks.on('drawPlaying', ({ r, g, F, kp, beat, field }) => {
    if (mode === 'none') return;
    crown(g, F, r.pal.accent, field && field.still ? 0 : kp);
    ripples(g, F, r.pal.accent, r.pal.line, beat);
    vowel(g, F, r.pal.line);
  });

  /* The audio guard asks for lighter visuals when the scheduler struggles. */
  Hooks.on('stability', (level) => { stability = level; });
  /* The profiler tells us how much of the frame drawing is taking. Level 1 drops the fills and shrinks the grid; level 2 halves the visual frame rate too. */
  Hooks.on('budget', (level) => { budget = level; });

  /* ── Controls ────────────────────────────────────────────────────────── */

  function setMode(m) {
    mode = m;
    Prefs.set('visual.mode', m);
    applyScene();
    UI.announce(LABEL[m] || m);
  }
  /** A scene says how much of the aether it leaves showing: a world has its own ground. A line drawing leaves it more. */
  function applyScene() {
    const scene = SCENES.get(mode);
    renderer.aetherScale = scene ? scene.aether ?? 0 : LINE_STYLES.has(mode) ? 0.6 : 1;
    if (styleRow && [...styleRow.input.options].some((o) => o.value === mode)) styleRow.input.value = mode;
  }
  /** A full scene joins the styles, before None (which stays the last, and the lightest). */
  function register(scene) {
    SCENES.set(scene.id, scene);
    LABEL[scene.id] = scene.label;
    if (!MODES.includes(scene.id)) MODES.splice(MODES.indexOf('none'), 0, scene.id);
    if (styleRow) {
      const sel = styleRow.input, none = [...sel.options].find((o) => o.value === 'none'), opt = document.createElement('option');
      opt.value = scene.id; opt.textContent = scene.label;
      sel.insertBefore(opt, none);
    }
    applyScene();
  }
  const cycle = () => setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length]);

  const STAGE_NAME = { full: 'Full screen', contained: 'Contained' };
  function showStage() {
    if (stageRow) stageRow.input.value = renderer.stage;
    if (stageBtn) { stageBtn.textContent = STAGE_NAME[renderer.stage]; stageBtn.setAttribute('aria-pressed', String(renderer.stage === 'full')); }
  }
  function setStage(s) {
    renderer.setStage(s);
    showStage();
    UI.announce(`Visuals: ${STAGE_NAME[renderer.stage]}`);
  }
  const toggleStage = () => setStage(renderer.stage === 'full' ? 'contained' : 'full');

  UI.section({ id: 'visuals', title: 'Visuals', order: 13, build(el) {
    el.append(
      (styleRow = UI.select({ label: 'Style', value: mode, options: MODES.map((m) => [m, LABEL[m]]), title: 'Yours alone: a visual style is never chosen by the sound, and the Arcade visuals do not need the arcade engine', onChange: (v) => setMode(v) })),
      (stageRow = UI.select({ label: 'Stage', value: renderer.stage, options: [['full', 'Full screen · the picture fills the room'], ['contained', 'Contained · the picture stays in a circle round the seal']], title: 'Applies to every style. F switches it while the rite plays', onChange: (v) => setStage(v) })),
      UI.select({ label: 'Rendering', value: Stage.craft, options: [['auto', 'Auto · as fine as this machine can run smoothly'], ['hifi', 'Hi-fi · glow and smooth gradients, whatever it costs'], ['retro', 'Retro · crisp pixels, dither and hard lines, on any machine']], title: 'Auto drops to retro when frames run long, and climbs back when they do not. Retro is a look as well as a saving', onChange: (v) => Stage.setCraft(v) }),
      UI.note('Colour follows pitch: every row is tinted by its spectral centroid. Terrain and Orbit are the sound as structure. Ring and Helix carry the waveform. Bloom is the spectrum as a mandala. Arcade, Swarm, Aurora, Abyss, Storm and Sanctum are whole worlds, each drawn from the sigil. None removes the sound visuals entirely. The style is yours alone: it is set apart from the sound, and no engine or mood chooses it.'),
      UI.note('The letters moving the sound move the picture too. Each one sends waves through the ground from where it stands on the wheel, and bends whatever style is drawn: the flow twists it, the body heaves it, the air lights it, a strike breaks it. All of it is read from the same table the sound plays, so the same sigil always draws the same field.'),
      UI.slider({ label: 'Field', min: 0, max: 1.5, step: 0.01, value: renderer.fieldAmount, format: (x) => `${Math.round(x * 100)}%`,
        title: 'How far the movers reach the picture. At zero the sound visuals are the sound alone. It changes nothing you hear',
        onInput: (x) => { renderer.fieldAmount = x; Prefs.set('visual.field', x); } }),
      UI.check({ label: 'Glow on the front rows', checked: glow, onChange: (v) => { glow = v; Prefs.set('visual.glow', v); } }),
      UI.button('Next style', cycle));
  } });

  // A button beside the others in the performance bar: the stage, one press away, naming what it is now.
  const bar = document.querySelector('#controls');
  if (bar && bar.append) {
    stageBtn = UI.button(STAGE_NAME[renderer.stage], toggleStage, { title: 'F — the picture fills the room, or stays round the seal', 'aria-label': 'Visual stage: full screen or contained', 'aria-pressed': String(renderer.stage === 'full') });
    bar.insertBefore ? bar.insertBefore(stageBtn, bar.children && bar.children[2] ? bar.children[2] : null) : bar.append(stageBtn);
  }

  UI.key('n', 'Cycle the visual style', cycle, { group: 'Visuals', display: 'N' });
  UI.key('f', 'Full screen or contained visuals', () => { if (!Sound.keysOn) toggleStage(); }, { group: 'Visuals', display: 'F' });   // (with the keys on, F is a note)
  applyScene();

  return { setMode, cycle, register, setStage, toggleStage, mode: () => mode, modes: () => MODES.slice() };
})();

if (typeof window !== 'undefined') window.SoundVisuals = SoundVisuals;

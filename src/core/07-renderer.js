'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   §7  RENDERER (Canvas 2D)
   --------------------------------------------------------------------------
   The renderer OWNS NO CLOCK. Each frame it asks the engine what beat it is
   and draws the state of the score at that beat, so visuals cannot drift from
   the audio. If the audio pauses, the pen stops; on seek, the drawing jumps.

   LAYERS (back to front)
     ground & vignette → the aether (05n: the movers' interference field,
     under every visual style) → drifting motes → full-scene visual styles
     (Hooks 'drawBehind') → the stage's edge → the seal's own dark → wheel (circles, ticks, letters,
     tonic triangle) → rhythm polygons → ghosts of past transformations →
     faint template → fading previous phrase → live stroke + pen →
     note flares → start circle / end bar → centre bindu & snare ripple
     → module overlays (Hooks 'drawPlaying') → charge breath ring → particles

   Lines use ADDITIVE blending with several stroke widths to suggest ink that
   glows, without the cost of a blur filter.

   THE SEAL IS THE SHOW. Whatever the picture behind it, the seal must burn in front
   of it, and adding light to a bright picture only washes both out. So contrast is
   made first, and light second: the picture is darkened behind the wheel (drawPlate),
   every line of the seal is cut out of it with a dark edge (knock), and only then is
   the line drawn, white hot at its core. Current then runs through it (drawCurrent):
   lights round the rim, beads along the path, an arc from each note to its letter,
   arcs round the rim on the kick. All are functions of the beat.

   MODULE SURFACE
     renderer.motes   swapped out by M5 Access (reduced motion)
     renderer.spawn   wrapped by M5 Access (spark suppression)
     renderer.pal     overwritten by applyPalette()
     renderer.info    { si, letter, beat } — read by the HUD and by M4/M9
     renderer.field   this frame's Vision reading (05n), or null; also in 'drawPlaying'
     renderer.fieldAmount  how far the movers reach the picture (Tools → Visuals)
     renderer.aetherScale  how much of the aether a full-scene style leaves showing, 0…1
     renderer.retro   0, or the height in pixels of the retro picture: renderer.g is then a
                      Framebuffer pen (06d) and not a canvas. setRetro() to change it
     renderer.stage   'full' or 'contained'; stageT travels toward it. setStage() to change it
     'drawBehind'     a layer under the wheel, for a style that is a whole world
     'afterglow'      { g, w, h, dt }: no rite is playing; let what was there fade
     'drawPlaying'    the overlay hook; push into `lines` so Forget burns you
   ══════════════════════════════════════════════════════════════════════════ */

class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');

    /** The frame: centre, radius, and the seal's base orientation. */
    this.F = { cx: 0, cy: 0, R: 100, base: 0 };

    this.pal = PALETTES[0];
    this.parts = [];      // particles (sparks, embers)
    this.lastLines = [];  // every stroke drawn this frame, for burn()
    this.info = null;     // published state for the HUD

    // Dust in a shaft of light. Positions are normalized 0…1.
    this.motes = Array.from({ length: 70 }, () => ({
      x: Math.random(), y: Math.random(),
      vx: (Math.random() - 0.5) * 0.004,
      vy: -(0.002 + Math.random() * 0.006),
      ph: Math.random() * TAU,
      s: Math.random() * 1.3 + 0.3,
    }));

    this.last = performance.now() / 1000;
        /** 0 full, 1 reduced, 2 minimal. The profiler's budget drives it. */
        this.quality = 0;
        Hooks.on('budget', (level) => { this.quality = level; });
        this.cv = canvas;
        // alpha:false: every frame starts by painting the opaque ground, so the compositor
        // can skip blending this canvas with the page. A free win on software compositing.
        this.g = canvas.getContext('2d', { alpha: false });
        this.real = this.g;          // the canvas's own context, whichever is being drawn on
        this.retro = 0;              // set by Stage's governor: 0, or the height of the retro picture
        this.fb = new Framebuffer.Pen({
          canvas: (cv) => cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data,
          text: (t, size, font) => this.textBits(t, size, font),
        });
        this.glyphs = new Map();     // letter sprites (glyph())
        this._pen = null;            // pen-glow sprite (penSprite())
        this.fieldAmount = clamp(+Prefs.get('visual.field', 1), 0, 1.5);
        this.aetherScale = 1;
        this.stage = Prefs.get('visual.stage', 'contained') === 'full' ? 'full' : 'contained';
        this.stageT = this.stage === 'full' ? 1 : 0;   // 0 contained … 1 full; a display setting, and it never touches the music
        this.plateCv = null; this.edge = null;
        this.field = null;           // Vision's reading of this frame (05n); null when no rite is playing
        this._fr = {};               // its reused storage
        this.aeth = { key: '', W: 0, H: 0, tock: 0, life: 0 };
        this.resize(true);
    addEventListener('resize', () => this.resize(false));
  }

  resize(first) {
    // Whole divisions of the screen's own pixels only. A fractional scale can only be shown smoothed, and that is a blur.
    const dev = window.devicePixelRatio || 1, W = innerWidth * dev, H = innerHeight * dev;
    const d = this.retro ? Math.max(1, Math.round(H / this.retro)) : W * H > 4.6e6 ? 2 : 1;
    this.w = innerWidth; this.h = innerHeight;
    this.cv.width = Math.max(1, Math.round(W / d));
    this.cv.height = Math.max(1, Math.round(H / d));
    this.dpr = this.cv.width / this.w;
    this.pixelDiv = d;
    this.cv.style.imageRendering = d > 1 ? 'pixelated' : '';
    if (this.retro) this.fb.resize(this.cv.width, this.cv.height, this.real);
    this.groundKey = null;
    if (this.glyphs) this.glyphs.clear();
    this._pen = null;
    if (first) Object.assign(this.F, this.targetFrame(false));
  }

  /** Layout: the sigil sits above the UI normally; centred and enlarged when charging. */
  targetFrame(charging) {
    const w = this.w, h = this.h;
    return charging
      ? { cx: w / 2, cy: h / 2,     R: Math.min(w, h) * 0.36 }
      : { cx: w / 2, cy: h * 0.43,  R: Math.min(w * 0.33, h * 0.28) };
  }

  /** Between the two ways of drawing: `h` the retro picture's height, or 0 for the modern way. */
  setRetro(h) {
    h = h | 0;
    if (h === this.retro) return;
    this.retro = h;
    this.g = h ? this.fb : this.real;
    this.resize(false);
  }
  /** The frame, on the screen. Only the retro way has anything left to do: one write, all its pixels at once. */
  present() {
    if (this.retro && this.fb.img) this.real.putImageData(this.fb.img, 0, 0);
  }
  /** A string's shape, as bits with a clean edge. Asked of the browser once for each string and size. */
  textBits(t, size, font) {
    const style = font.replace(/[\d.]+px/, `${size * 2}px`);
    if (!this.textCv) { this.textCv = document.createElement('canvas'); this.textG = this.textCv.getContext('2d', { willReadFrequently: true }); }
    const c = this.textG;
    c.font = style;
    const w = Math.ceil(c.measureText(t).width) + 4, h = size * 3;
    if (w < 1) return null;
    this.textCv.width = w; this.textCv.height = h;
    c.font = style; c.fillStyle = '#fff'; c.textBaseline = 'alphabetic';
    c.fillText(t, 2, size * 2);
    // drawn at twice the size and reduced by majority, so that thin strokes survive and the edge stays hard
    const d = c.getImageData(0, 0, w, h).data, W = Math.ceil(w / 2), H = Math.ceil(h / 2), bits = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let s = 0;
      for (let q = 0; q < 2; q++) for (let p = 0; p < 2; p++) { const X = i * 2 + p, Y = j * 2 + q; if (X < w && Y < h) s += d[(Y * w + X) * 4 + 3]; }
      bits[j * W + i] = s > 300 ? 1 : 0;
    }
    return { w: W, h: H, bits, base: size };
  }

  /* ── §7.1 Primitives ───────────────────────────────────────────────── */

  /**
   * Ink that glows. Three strokes at 7×, 2.6× and 1× width.
   *
   * The widest pass is by far the most expensive thing we rasterise, so the
   * quality level (set by the profiler's budget) drops passes rather than
   * detail: level 1 keeps two, level 2 keeps one. On a GPU you will never see
   * level 1 or 2; on a software compositor it is the difference between 15 and
   * 60 frames a second.
   */
  strokeGlow(pts, col, alpha, width) {
    if (pts.length < 4) return;
    if (this.g.isPen) {
      // The retro way: one hard line, burned to near white, inside a stippled halo. All the glow there ever was, in integers.
      const g = this.g, wp = clamp(Math.round(width * this.dpr * 1.1), 1, 3);
      if (alpha > 0.25) g.strokePts(pts, col[0], col[1], col[2], alpha * 0.3, wp + 2);
      g.strokePts(pts, (col[0] + 510) / 3 | 0, (col[1] + 510) / 3 | 0, (col[2] + 510) / 3 | 0, alpha, wp);
      return;
    }
    const g = this.g, p = new Path2D();
    p.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const q = this.quality | 0;
    if (q === 0) { g.strokeStyle = rgba(col, alpha * 0.1); g.lineWidth = width * 9; g.stroke(p); }
    if (q <= 1) { g.strokeStyle = rgba(col, alpha * 0.3); g.lineWidth = width * 3.6; g.stroke(p); }
    g.strokeStyle = rgba(col, Math.min(1, alpha * (q >= 2 ? 1.25 : 0.9)));
    g.lineWidth = width * 1.5;
    g.stroke(p);
    // The core: the colour burned nearly to white, whatever the quality. It is what makes it read as light and not as paint.
    g.strokeStyle = `rgba(${(col[0] + 510) / 3 | 0},${(col[1] + 510) / 3 | 0},${(col[2] + 510) / 3 | 0},${Math.min(1, alpha)})`;
    g.lineWidth = Math.max(0.8, width * 0.62);
    g.stroke(p);
  }

  /** Cut a line out of what is behind it: a dark edge, so that what is drawn next stands out against anything. */
  knock(pts, width, alpha = 0.72) {
    if (pts.length < 4) return;
    const g = this.g, op = g.globalCompositeOperation;
    if (g.isPen) {
      g.globalCompositeOperation = 'source-over';
      g.strokePts(pts, 0, 0, 0, 1, clamp(Math.round(width * this.dpr * 0.7), 3, 7));
      g.globalCompositeOperation = op;
      return;
    }
    g.globalCompositeOperation = 'source-over';
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = `rgba(0,0,0,${alpha})`;
    g.lineWidth = width;
    g.stroke();
    g.globalCompositeOperation = op;
  }

  /** The seal's ring: cut out, then lit in passes, the core nearly white. */
  ring(x, y, r, col, a, w) {
    const g = this.g, q = this.quality | 0, op = g.globalCompositeOperation;
    const arc = () => { g.beginPath(); g.arc(x, y, Math.max(0.1, r), 0, TAU); };
    if (g.isPen) {
      const px = 1 / this.dpr, wp = Math.max(1, Math.round(w * this.dpr));
      g.globalCompositeOperation = 'source-over';
      arc(); g.strokeStyle = '#000'; g.lineWidth = (wp + 2) * px; g.stroke();
      g.globalCompositeOperation = op;
      arc(); g.strokeStyle = rgba(col, a * 0.36); g.lineWidth = (wp + 2) * px; g.stroke();
      arc(); g.strokeStyle = `rgba(${(col[0] + 510) / 3 | 0},${(col[1] + 510) / 3 | 0},${(col[2] + 510) / 3 | 0},${Math.min(1, a)})`; g.lineWidth = wp * px; g.stroke();
      return;
    }
    g.globalCompositeOperation = 'source-over';
    arc(); g.strokeStyle = `rgba(0,0,0,${0.7 * Math.min(1, a)})`; g.lineWidth = w * 4.5; g.stroke();
    g.globalCompositeOperation = op;
    if (q === 0) { arc(); g.strokeStyle = rgba(col, a * 0.12); g.lineWidth = w * 8; g.stroke(); }
    if (q <= 1) { arc(); g.strokeStyle = rgba(col, a * 0.34); g.lineWidth = w * 3; g.stroke(); }
    arc(); g.strokeStyle = rgba(col, Math.min(1, a)); g.lineWidth = w; g.stroke();
    arc(); g.strokeStyle = `rgba(${(col[0] + 510) / 3 | 0},${(col[1] + 510) / 3 | 0},${(col[2] + 510) / 3 | 0},${Math.min(1, a * 0.9)})`; g.lineWidth = Math.max(0.7, w * 0.45); g.stroke();
  }

  circle(x, y, r, col, a, fill = false, lw = 1) {
    const g = this.g;
    g.beginPath();
    g.arc(x, y, Math.max(0.1, r), 0, TAU);
    if (fill) { g.fillStyle = rgba(col, a); g.fill(); }
    else { g.strokeStyle = rgba(col, a); g.lineWidth = lw; g.stroke(); }
  }

  /** Emit a particle, with a hard cap so a long session cannot grind to a halt. */
  spawn(x, y, o) {
    if (this.parts.length > 2000) return;
    this.parts.push({ x, y, vx: o.vx, vy: o.vy, life: o.life, max: o.life, size: o.size, col: o.col });
  }

  /* ── §7.2 Composite elements ───────────────────────────────────────── */

  /**
   * The wheel: outer circles, 21 ticks, the letters, faint ring guides, and the
   * "tonic triangle" joining frame positions 0, 7 and 14 — the three places
   * where a melody degree is congruent to the tonic.
   */
  drawWheel(F, letters, T, o) {
    const g = this.g, L = this.pal.line, A = this.pal.accent, a = o.alpha ?? 1, k = o.kick || 0;
    this.ring(F.cx, F.cy, F.R, L, (0.82 + 0.18 * k) * a, 1.7 + 1.8 * k);
    this.ring(F.cx, F.cy, F.R * 1.045, L, 0.5 * a, 0.9);
    if (this.quality < 2) {                              // dashed arcs are costly in software raster
      g.setLineDash([1.5, 7]);
      RINGS.forEach((r) => this.circle(F.cx, F.cy, F.R * r, L, 0.24 * a));
      g.setLineDash([]);
    }
    g.beginPath();
    for (let j = 0; j < 3; j++) { const [x, y] = polar(j * 7, 1, ID_T, F); j ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.closePath();
    g.strokeStyle = rgba(L, 0.17 * a); g.lineWidth = 1; g.stroke();
    g.beginPath();                                       // 21 ticks, ONE stroke call
    for (let s = 0; s < SLOTS; s++) {
      const [x0, y0] = polar(s, 1, T, F), [x1, y1] = polar(s, 1.045, T, F);
      g.moveTo(x0, y0); g.lineTo(x1, y1);
    }
    g.strokeStyle = rgba(L, 0.85 * a); g.lineWidth = 1.5; g.stroke();
    const px = this.letterPx(F), any = !!o.set;
    if (g.isPen) {
      // Retro: each letter a hard shape on black. It is what the eye is meant to find first.
      const P = 1 / this.dpr;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${px}px ${SERIF}`;
      for (let s = 0; s < SLOTS; s++) {
        const letter = letters[s], cur = o.current === letter, inS = o.set && o.set.has(letter), [lx, ly] = polar(s, this.letterR(F), T, F);
        if (cur || inS) { g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.beginPath(); g.arc(lx, ly, px * 0.66, 0, TAU); g.fill(); g.globalCompositeOperation = 'lighter'; }
        const c = cur ? [255, 255, 255] : inS ? L : L, al = (cur || inS ? 1 : any ? 0.42 : 0.7) * a;
        g.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${al.toFixed(2)})`;
        g.fillText(letter, lx, ly);
        if (cur) this.circle(lx, ly, px * (0.72 + 0.12 * k), A, a, false, P);
      }
      g.globalCompositeOperation = 'lighter';
      return;
    }
    // A dark plate behind each letter that matters, so that it stands on nothing but itself.
    g.globalCompositeOperation = 'source-over';
    g.beginPath();
    for (let s = 0; s < SLOTS; s++) {
      if (!(o.current === letters[s] || (o.set && o.set.has(letters[s])))) continue;
      const [lx, ly] = polar(s, 1.15, T, F);
      g.moveTo(lx + px * 0.86, ly); g.arc(lx, ly, px * 0.86, 0, TAU);
    }
    g.fillStyle = `rgba(0,0,0,${0.68 * a})`; g.fill();
    g.globalCompositeOperation = 'lighter';
    for (let s = 0; s < SLOTS; s++) {
      const letter = letters[s], cur = o.current === letter, inS = o.set && o.set.has(letter);
      const [lx, ly] = polar(s, 1.15, T, F), size = cur ? px * (1.28 + 0.14 * k) : px;
      const sp = this.glyph(letter, cur ? A : L, cur || inS, size), w = sp.w * (size / sp.px);
      g.globalAlpha = clamp((cur || inS ? 1 : any ? 0.52 : 0.7) * a, 0, 1);
      g.drawImage(sp.cv, lx - w / 2, ly - w / 2, w, w);
      if (cur) {
        // The letter the pen is at: lit a second time in white, and ringed.
        const hot = this.glyph(letter, [255, 250, 240], false, size);
        g.globalAlpha = a; g.drawImage(hot.cv, lx - hot.w * (size / hot.px) / 2, ly - hot.w * (size / hot.px) / 2, hot.w * (size / hot.px), hot.w * (size / hot.px));
        g.globalAlpha = 1;
        this.circle(lx, ly, size * (0.95 + 0.25 * k), A, 0.95 * a, false, 1.6);
      }
    }
    g.globalAlpha = 1;
  }

  /** How large the wheel's letters are drawn. */
  letterPx(F) { return Math.max(12, F.R * 0.082, this.retro ? 10 / this.dpr : 0); }

  /** How far out the letters stand, in radii: where a retro letter is large against the wheel, it stands clear of the rim. */
  letterR(F) { return this.retro ? Math.max(1.15, 1.07 + (this.letterPx(F) * 0.66) / F.R) : 1.15; }

  /** A letter kindled, in whichever way of drawing is in use. */
  kindle(letter, x, y, px, col, alpha) {
    const g = this.g;
    if (g.isPen) {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${px}px ${SERIF}`;
      g.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${Math.min(1, alpha).toFixed(2)})`;
      g.fillText(letter, x, y);
      return;
    }
    const sp = this.glyph(letter, col, true, px), w = sp.w * (px / sp.px);
    g.globalAlpha = clamp(alpha, 0, 1);
    g.drawImage(sp.cv, x - w / 2, y - w / 2, w, w);
    g.globalAlpha = 1;
  }

  /* ── §7.2b The stage's edge, and the seal's own dark ───────────────── */

  /** Contained or full screen. `now` lands at once; otherwise the picture travels there. */
  setStage(s, now = false) {
    this.stage = s === 'contained' ? 'contained' : 'full';
    Prefs.set('visual.stage', this.stage);
    if (now) this.stageT = this.stage === 'full' ? 1 : 0;
  }

  /**
   * What is outside the contained disk: the ground again, drawn over whatever the picture and the aether put there, with a soft edge.
   * One sprite, scaled, so that the disk can open and close while the picture plays at no more than a blit's cost.
   */
  drawStageEdge(F, w, h) {
    if (this.stageT >= 0.995 || typeof Visions === 'undefined') return;
    const g = this.g, vp = Visions.viewport(this.stageT, w, h, F), key = this.pal.bg, N = 256;
    if (g.isPen) {
      const k = this.dpr;
      g.outside(F.cx * k, F.cy * k, vp.hole * 0.94 * k, Math.max(4, vp.hole * 0.12 * k), key);
      const c = 1 - this.stageT;
      if (c > 0.02) this.circle(F.cx, F.cy, vp.hole * 0.985, this.pal.accent, 0.5 * c, false, 1 / k);
      return;
    }
    let E = this.edge;
    if (!E || E.key !== key) {
      const cv = E ? E.cv : document.createElement('canvas');
      cv.width = cv.height = N;
      const c = cv.getContext('2d'), img = c.createImageData(N, N), d = img.data, col = [parseInt(key.slice(1, 3), 16), parseInt(key.slice(3, 5), 16), parseInt(key.slice(5, 7), 16)];
      for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o += 4) {
        const q = clamp((Math.hypot(i + 0.5 - N / 2, j + 0.5 - N / 2) / (N / 2) - 0.78) / 0.22, 0, 1);
        d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255 * q * q * (3 - 2 * q);
      }
      c.putImageData(img, 0, 0);
      E = this.edge = { cv, key };
    }
    const half = vp.hole / 0.89, x0 = F.cx - half, y0 = F.cy - half, x1 = F.cx + half, y1 = F.cy + half;
    g.globalCompositeOperation = 'source-over';
    g.imageSmoothingEnabled = true;
    g.drawImage(E.cv, x0, y0, half * 2, half * 2);
    g.fillStyle = key;
    if (y0 > 0) g.fillRect(0, 0, w, y0 + 0.5);
    if (y1 < h) g.fillRect(0, y1 - 0.5, w, h - y1 + 0.5);
    if (x0 > 0) g.fillRect(0, y0, x0 + 0.5, y1 - y0);
    if (x1 < w) g.fillRect(x1 - 0.5, y0, w - x1 + 0.5, y1 - y0);
    g.globalCompositeOperation = 'lighter';
    // and a fine rim to the disk, fading as it opens
    const c = 1 - this.stageT;
    if (c > 0.02) { this.circle(F.cx, F.cy, vp.hole * 0.985, this.pal.accent, 0.32 * c, false, 1); this.circle(F.cx, F.cy, vp.hole * 0.985, this.pal.line, 0.1 * c, false, 4); }
  }

  /** The picture darkened behind the wheel, most at the middle, nothing past the letters: the seal's own dark. */
  drawPlate(F) {
    const g = this.g;
    if (g.isPen) { const k = this.dpr; g.plate(F.cx * k, F.cy * k, F.R * 1.32 * k, 0.8); return; }
    if (!this.plateCv) {
      const N = 256, cv = document.createElement('canvas');
      cv.width = cv.height = N;
      const c = cv.getContext('2d'), img = c.createImageData(N, N), d = img.data;
      for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o += 4) {
        const r = (Math.hypot(i + 0.5 - N / 2, j + 0.5 - N / 2) / (N / 2)) * 1.5;      // in radii of the wheel
        const t = clamp((1.42 - r) / 0.42, 0, 1);
        d[o + 3] = 255 * (r < 1 ? 0.74 - 0.1 * r : 0.64) * t * t * (3 - 2 * t);
      }
      c.putImageData(img, 0, 0);
      this.plateCv = cv;
    }
    const R = F.R * 1.5;
    g.globalCompositeOperation = 'source-over';
    g.imageSmoothingEnabled = true;
    g.drawImage(this.plateCv, F.cx - R, F.cy - R, R * 2, R * 2);
    g.globalCompositeOperation = 'lighter';
  }

  /**
   * Current in the seal. All of it a function of the beat (`abs`, unbroken across the passes) and of the score, so it stops
   * when the sound stops, and lands right after a seek. Under reduced motion it is not drawn at all.
   */
  drawCurrent(F, T, beat, abs, song, sig, ph, kp) {
    const g = this.g, L = this.pal.line, A = this.pal.accent, q = this.quality | 0;
    // Three lights chasing round the rim, a little faster when the kick lands.
    for (let k = 0; k < 3; k++) {
      const a0 = abs * 0.62 + (k * TAU) / 3 - Math.PI / 2 + (F.base || 0), len = 0.32 + 0.1 * kp;
      g.lineCap = 'round';
      g.beginPath(); g.arc(F.cx, F.cy, F.R, a0, a0 + len);
      g.strokeStyle = rgba(A, 0.34); g.lineWidth = 7; g.stroke();
      g.beginPath(); g.arc(F.cx, F.cy, F.R, a0 + len * 0.45, a0 + len);
      g.strokeStyle = rgba(A, 1); g.lineWidth = 2.6; g.stroke();
      g.beginPath(); g.arc(F.cx, F.cy, F.R, a0 + len * 0.85, a0 + len);
      g.strokeStyle = 'rgba(255,250,240,1)'; g.lineWidth = 2.2; g.stroke();
    }
    if (typeof Visions === 'undefined') return;
    // Beads of light running the whole path of the sigil, so the seal is alive where the pen is not.
    const n = sig.nodes.length - 1;
    if (q < 2 && n > 1) for (let k = 0; k < 3; k++) {
      const pts = tracePoints(sig.nodes, sig.curves, T, F, mod(abs * 0.5 + (k * n) / 3, n)), m = pts.length;
      if (m < 4) continue;
      this.strokeGlow(pts.slice(Math.max(0, m - 18)), A, 0.95, 1);
      this.circle(pts[m - 2], pts[m - 1], 2.8, [255, 250, 240], 1, true);
    }
    // An arc from each note, as it sounds, out to the letter it belongs to: what is sung is seen to reach the wheel.
    for (const nd of ph.path) {
      const age = beat - nd.beat;
      if (age < 0 || age >= 0.42) continue;
      const [x0, y0] = nodeXY(nd, T, F), [x1, y1] = polar(nd.slot, 1.11, T, F), seed = Math.round(nd.beat * 32) ^ (nd.slot * 977);
      const flick = 0.55 + 0.45 * Visions.u01(seed, Math.floor(beat * 24), 5), v = (1 - age / 0.42) * flick;
      this.strokeGlow(Visions.bolt(seed, x0, y0, x1, y1, 4, 0.13).main, A, v, 1);
    }
    // The kick: arcs leap along the rim, for as long as it rings.
    if (kp > 0.3 && q < 2) {
      const K = song.kicks;
      let lo = 0, hi = K.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (K[m] <= beat) lo = m + 1; else hi = m; }
      const seed = lo > 0 ? Math.round(K[lo - 1] * 16) : 0;
      for (let i = 0; i < 4; i++) {
        const th = Visions.u01(seed, i, 1) * TAU, sp = 0.18 + 0.3 * Visions.u01(seed, i, 2), r0 = 1.0 + 0.03 * Visions.u01(seed, i, 3);
        const P = (a, r) => [F.cx + Math.sin(a) * F.R * r, F.cy - Math.cos(a) * F.R * r], [a, b] = P(th, r0), [c, d] = P(th + sp, r0);
        this.strokeGlow(Visions.bolt(seed + i * 31, a, b, c, d, 4, 0.2).main, L, (kp - 0.3) * 1.3, 0.9);
      }
    }
  }

  /** A letter rendered once (per colour, glow and quarter-octave size) and reused as an image. */
  glyph(letter, col, glow, px) {
    const size = Math.pow(2, Math.ceil(Math.log2(px) * 4) / 4);
    const key = `${letter}|${col}|${glow ? 1 : 0}|${size}|${this.dpr}`;
    let sp = this.glyphs.get(key);
    if (sp) return sp;
    if (this.glyphs.size > 300) this.glyphs.clear();
    const pad = glow ? size * 0.9 : size * 0.2, w = Math.ceil(size * 1.3 + pad * 2), k = this.dpr;
    const cv = document.createElement('canvas');
    cv.width = cv.height = Math.max(1, Math.ceil(w * k));
    const c = cv.getContext('2d');
    c.scale(k, k);
    c.font = `${size}px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
    if (glow) { c.shadowColor = rgba(col, 0.9); c.shadowBlur = 14 * k; }
    c.fillText(letter, w / 2, w / 2);
    sp = { cv, w, px: size };
    this.glyphs.set(key, sp);
    return sp;
  }
  
  /** The pen's radial glow, rendered once per accent colour. */
  penSprite(col) {
    const key = `${col}|${this.dpr}`;
    if (this._pen && this._penKey === key) return this._pen;
    const k = this.dpr, cv = document.createElement('canvas');
    cv.width = cv.height = Math.ceil(32 * k);
    const c = cv.getContext('2d'), r = 16 * k;
    const gr = c.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, rgba(col, 0.55)); gr.addColorStop(1, rgba(col, 0));
    c.fillStyle = gr; c.fillRect(0, 0, cv.width, cv.height);
    this._pen = cv; this._penKey = key;
    return cv;
  }

  /** Euclidean rhythms drawn as polygons at the hub, with a rotating step marker. */
  drawRhythm(F, P, beat, kp, alpha) {
    const g = this.g, L = this.pal.line, A = this.pal.accent;

    const poly = (pat, rf, al) => {
      const pts = [];
      for (let i = 0; i < 16; i++) if (pat[i]) {
        const th = (TAU * i) / 16;
        pts.push(F.cx + Math.sin(th) * rf * F.R, F.cy - Math.cos(th) * rf * F.R);
      }
      if (pts.length < 4) return;
      g.beginPath(); g.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.closePath();
      g.strokeStyle = rgba(L, al); g.lineWidth = 1; g.stroke();
    };

    poly(P.hat, 0.2, 0.09 * alpha);
    poly(P.kick, 0.12, (0.08 + 0.3 * kp) * alpha);

    const th = (TAU * Math.floor(mod(beat, 4) * 4)) / 16;
    this.circle(F.cx + Math.sin(th) * 0.2 * F.R, F.cy - Math.cos(th) * 0.2 * F.R, 1.6, A, 0.7 * alpha, true);
  }

  /** Traditional sigil terminals: a small circle at the start, a crossbar at the end. */
  drawTerminals(pts, F, alpha, ended) {
    const L = this.pal.line;
    this.circle(pts[0], pts[1], F.R * 0.028, L, 0.85 * alpha, false, 1.3);

    if (ended && pts.length >= 4) {
      const n = pts.length, x = pts[n - 2], y = pts[n - 1];
      let dx = x - pts[n - 4], dy = y - pts[n - 3];
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const h = F.R * 0.045;
      this.strokeGlow([x - dy * h, y + dx * h, x + dy * h, y - dx * h], L, 0.9 * alpha, 1.4);
    }
  }

  /* ── §7.3 Main frame ───────────────────────────────────────────────── */

  draw(app) {
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, now - this.last);   // clamp so a stalled tab cannot leap
    this.last = now;

    const g = this.g, w = this.w, h = this.h, F = this.F;

    // Frame-rate independent easing toward the target layout.
    const tf = this.targetFrame(app.charging), k = 1 - Math.pow(0.03, dt);
    F.cx += (tf.cx - F.cx) * k;
    F.cy += (tf.cy - F.cy) * k;
    F.R  += (tf.R  - F.R)  * k;

    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;

    // The ground and vignette never change between frames. Rasterising a
    // full-screen radial gradient every frame is the single most expensive
    // thing we were doing on a software compositor, so cache it and blit.
    if (this.retro) this.fb.clear(this.pal.bg);          // flat: an old machine has no vignette, and no call for one
    else {
      this.paintGround(w, h, F);
      g.drawImage(this.groundCv, 0, 0, w, h);
    }

    g.globalCompositeOperation = 'lighter';   // everything from here glows

    // The stage travels: quickly at first and settling, about three quarters of a second. Less motion: it is simply there.
    const stageTo = this.stage === 'full' ? 1 : 0, still = typeof Access !== 'undefined' && Access.reduced && Access.reduced();
    if (still) this.stageT = stageTo;
    else { this.stageT += (stageTo - this.stageT) * (1 - Math.pow(0.0015, dt)); if (Math.abs(stageTo - this.stageT) < 0.002) this.stageT = stageTo; }

    this.field = app.mode === 'playing' ? this.sense(app) : null;
    this.drawAether(this.field, w, h, F, dt);
    this.drawMotes(this.field, w, h, F, dt);
    if (app.mode !== 'playing') Hooks.emit('afterglow', { g, w, h, dt, F, stage: this.stageT });
    if (app.mode === 'burning') this.drawStageEdge(F, w, h);

    if (app.mode === 'idle') {
      F.base = 0;
      // The alphabetical wheel, turning slowly, waiting for a desire.
      this.drawWheel(F, CONSONANTS, { phi: now * 0.02, s: 1 },
                     { alpha: 0.34 + 0.06 * Math.sin(now * 0.6) });
    }
    else if (app.mode === 'reducing') this.drawReducing(app, now);
    else if (app.mode === 'playing')  this.drawPlaying(app, dt);
    else if (app.mode === 'burning')  this.drawBurning(app, now);

    /* Particles. Integrated last so sparks sit over everything.
       Swap-and-pop removal keeps this O(n) with no allocation. */
    g.globalCompositeOperation = 'lighter';
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts[i] = this.parts[this.parts.length - 1]; this.parts.pop(); continue; }
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 - 8 * dt;    // negative gravity: embers rise
      p.x += p.vx * dt; p.y += p.vy * dt;
      g.fillStyle = rgba(p.col, (p.life / p.max) * 0.85);
      g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }

  /* ── §7.3b What the movers do to the ground ────────────────────────── */

  /** This frame's reading of the movers (05n), at the AUDIBLE beat and pass, under the transform the wheel is drawn with. */
  sense(app) {
    const e = app.engine, song = app.song;
    if (!e || !song || e.song !== song || typeof Vision === 'undefined') return null;
    const src = Vision.source(e, song, app.sigil);
    if (!src) return null;
    const beat = e.beatNow();
    const T = Hooks.filter('viewT', displayTransform(song, beat), { beat, song, ghost: false });
    const still = typeof Access !== 'undefined' && Access.reduced && Access.reduced();
    return Vision.frame(src, beat, e.passNow(), T, app.sigil.baseAngle, { amount: this.fieldAmount, still }, this._fr);
  }

  /**
   * The aether: Vision's field, lit in the palette (crests the accent, troughs the line) and laid under everything.
   * It is a pure function of the frame, so it may be sampled more coarsely or skipped under load and nothing drifts.
   * Worked out small and drawn large: the fill costs what the ground's own blit costs. Kept quieter inside the wheel,
   * where the sigil has to be read.
   */
  drawAether(fr, w, h, F, dt) {
    const g = this.g, A = this.aeth;
    if (!(this.aetherScale > 0)) return;
    if (!fr || !(fr.amount > 0)) {
      // Forget, or a stop: what was there fades, over a second and a bit, with the embers.
      const shown = this.retro ? A.rs : A.cv;
      if (shown && A.life > 0 && this.fieldAmount > 0) {
        A.life = Math.max(0, A.life - dt / 1.3);
        g.globalAlpha = A.life * this.aetherScale;
        g.drawImage(shown, 0, 0, w, h);
        g.globalAlpha = 1;
      }
      return;
    }
    const q = this.quality | 0;
    if (this.retro) { this.drawAetherRetro(fr, w, h, F); return; }
    const W = q === 0 ? 192 : q === 1 ? 128 : 80, H = Math.max(8, Math.round((W * h) / Math.max(1, w)));
    if (!A.cv || A.W !== W || A.H !== H) {
      A.cv = A.cv || document.createElement('canvas');
      A.cv.width = W; A.cv.height = H; A.W = W; A.H = H;
      A.ctx = A.cv.getContext('2d'); A.img = A.ctx.createImageData(W, H);
      A.buf = new Float32Array(W * H); A.mask = new Float32Array(W * H); A.key = '';
    }
    const R = Math.max(1, F.R), view = { W, H, x0: -F.cx / R, y0: -F.cy / R, sx: w / (W - 1) / R, sy: h / (H - 1) / R };
    const pal = `${this.pal.name}`, key = `${W}|${H}|${Math.round(F.cx)}|${Math.round(F.cy)}|${Math.round(R)}`;
    if (A.key !== key) {
      A.key = key;
      for (let j = 0, o = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const rr = Math.hypot(view.x0 + i * view.sx, view.y0 + j * view.sy);
        A.mask[o++] = 0.22 + 0.78 * ease((rr - 0.6) / 0.7);
      }
    }
    // Every other frame at full quality (its waves are slow, and it is the dearest thing here), more seldom under load. Whichever frames it lands on, it is the picture at THAT beat.
    if (A.tock++ % (q + 2) === 0 || A.pal !== pal) {
      A.pal = pal;
      Vision.aether(fr, view, A.buf);
      // Drawn as its contours, so that what is seen is the interference and not a glow: the lines crowd where the
      // field is steep and part where it is flat, and it never clips to a plateau however many letters are moving.
      const d = A.img.data, buf = A.buf, mask = A.mask, c1 = this.pal.accent, c2 = this.pal.line, GAIN = 0.4, cos = Math.cos;
      for (let i = 0, o = 0; i < buf.length; i++, o += 4) {
        const v = buf[i], c = v > 0 ? c1 : c2, m = v > 0 ? v : -v * 0.6;
        const band = 0.5 + 0.5 * cos(v * 5.5), lines = band * band;
        d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2];
        d[o + 3] = 255 * (m / (1 + m * 0.9)) * (0.12 + 0.88 * lines) * mask[i] * GAIN;
      }
      A.ctx.putImageData(A.img, 0, 0);
    }
    A.life = 1;
    g.imageSmoothingEnabled = true;
    g.globalAlpha = this.aetherScale;
    g.drawImage(A.cv, 0, 0, w, h);
    g.globalAlpha = 1;
  }

  /** The aether the retro way: worked out in pixels twice the size of the picture's, a few times a second, its contours left hard and dithered. */
  drawAetherRetro(fr, w, h, F) {
    const g = this.g, A = this.aeth, W = Math.max(8, this.fb.W >> 1), H = Math.max(8, this.fb.H >> 1), R = Math.max(1, F.R);
    if (!A.rs || A.rs.W !== W || A.rs.H !== H) { A.rs = { px: new Uint32Array(W * H), W, H }; A.buf = new Float32Array(W * H); A.W = W; A.H = H; A.tock = 0; }
    if (A.tock++ % 4 === 0) {
      const view = { W, H, x0: -F.cx / R, y0: -F.cy / R, sx: w / (W - 1) / R, sy: h / (H - 1) / R };
      Vision.aether(fr, view, A.buf);
      const px = A.rs.px, buf = A.buf, c1 = this.pal.accent, c2 = this.pal.line, cos = Math.cos;
      for (let i = 0; i < buf.length; i++) {
        const v = buf[i], c = v > 0 ? c1 : c2, m = v > 0 ? v : -v * 0.6, band = 0.5 + 0.5 * cos(v * 5.5), k = (m / (1 + m * 0.9)) * band * band * 0.42;
        px[i] = (0xff000000 | (((c[2] * k) | 0) << 16) | (((c[1] * k) | 0) << 8) | ((c[0] * k) | 0)) >>> 0;
      }
      Framebuffer.dither(px, W, H, 10);
    }
    A.life = 1;
    g.globalAlpha = this.aetherScale;
    g.drawImage(A.rs, 0, 0, w, h);
    g.globalAlpha = 1;
  }

  /**
   * The dust. While a rite plays it is the sigil's own (Vision.dust) and its place is a function of the beat: it stops
   * when the sound stops, and it is lit where the aether crests, and carried round by the movers that twist the surface.
   * With nothing playing it drifts as it always has.
   */
  drawMotes(fr, w, h, F, dt) {
    const g = this.g, ml = this.pal.line, step = this.quality >= 2 ? 2 : 1, M = this.motes, A = this.aeth;
    g.fillStyle = `rgb(${ml[0]},${ml[1]},${ml[2]})`;
    let dust = null;
    if (fr && typeof Vision !== 'undefined') {
      if (this._dustKey !== fr.src.auto.key.split('|')[0]) { this._dustKey = fr.src.auto.key.split('|')[0]; this._dust = Vision.dust(fr.src.sigil, M.length || 70); }
      dust = this._dust;
    }
    const lit = dust && A.buf && fr.amount > 0 && this.aetherScale > 0, turn = dust ? fr.twist * 0.09 : 0, ct = Math.cos(turn), st = Math.sin(turn), push = dust ? 1 + fr.swell * 0.05 : 1;
    for (let i = 0; i < M.length; i++) {
      const m = M[i];
      let al;
      if (dust && dust[i]) {
        const d = dust[i];
        m.x = mod(d.x + d.vx * fr.abs, 1);
        m.y = mod(d.y + d.vy * fr.abs, 1);
        m.ph = d.ph + fr.abs * 0.35;
        al = 0.05 + 0.05 * Math.sin(m.ph);
      } else {
        m.x = mod(m.x + m.vx * dt, 1);
        m.y = mod(m.y + m.vy * dt, 1);
        m.ph += dt * 0.7;
        al = 0.05 + 0.05 * Math.sin(m.ph);
      }
      if (i % step) continue;
      let X = m.x * w, Y = m.y * h;
      if (lit) {
        const dx = X - F.cx, dy = Y - F.cy;
        X = F.cx + (dx * ct - dy * st) * push;
        Y = F.cy + (dx * st + dy * ct) * push;
        const ai = clamp(Math.round((clamp(X, 0, w) / w) * (A.W - 1)), 0, A.W - 1), aj = clamp(Math.round((clamp(Y, 0, h) / h) * (A.H - 1)), 0, A.H - 1);
        const c = A.buf[aj * A.W + ai];
        if (c > 0) al += Math.min(0.75, c * 0.7);
      }
      g.globalAlpha = Math.max(0, al);
      const sz = m.s * (lit ? 1 + Math.min(1, al * 2) : 1);
      g.fillRect(X - sz, Y - sz, sz * 2, sz * 2);
    }
    g.globalAlpha = 1;
  }

    /**
   * Build (or rebuild) the cached ground: background colour plus vignette.
   * Rebuilt only when the size, palette or frame centre moves meaningfully.
   */
    paintGround(w, h, F) {
      const key = `${w}x${h}|${this.pal.name}|${Math.round(F.cx)},${Math.round(F.cy)},${Math.round(F.R)}`;
      if (this.groundKey === key) return;
      this.groundKey = key;
      if (!this.groundCv) this.groundCv = document.createElement('canvas');
      const cv = this.groundCv;
      // Half resolution is invisible for a soft gradient and a quarter of the fill cost.
      cv.width = Math.max(2, Math.round(w / 2));
      cv.height = Math.max(2, Math.round(h / 2));
      const g = cv.getContext('2d');
      const sx = cv.width / w, sy = cv.height / h;
      g.setTransform(sx, 0, 0, sy, 0, 0);
      g.fillStyle = this.pal.bg;
      g.fillRect(0, 0, w, h);
      const vg = g.createRadialGradient(F.cx, F.cy, F.R * 0.1, F.cx, F.cy, Math.max(w, h) * 0.75);
      vg.addColorStop(0, rgba(this.pal.accent, 0.045));
      vg.addColorStop(0.45, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.62)');
      g.fillStyle = vg;
      g.fillRect(0, 0, w, h);
      g.setTransform(1, 0, 0, 1, 0, 0);
    }

  /** Reduction: the seal's own wheel fades in and each chimed letter extends the path. */
  drawReducing(app, now) {
    const sig = app.sigil, F = this.F;
    F.base = sig.baseAngle;

    const a = clamp((now - app.reduceStart) / 2.5, 0, 1);
    this.drawWheel(F, sig.wheel, ID_T, {
      alpha: a * 0.75,
      set: new Set(sig.nodes.slice(0, app.lit).map((n) => n.letter)),
    });

    if (app.lit >= 1) {
      const pts = tracePoints(sig.nodes, sig.curves, ID_T, F, app.lit - 1);
      this.strokeGlow(pts, this.pal.line, 0.55, 1.2);
      this.drawTerminals(pts, F, 0.6, false);
      const n = nodeXY(sig.nodes[app.lit - 1], ID_T, F);
      this.circle(n[0], n[1], 4, this.pal.accent, 0.9, true);
    }
  }

  drawPlaying(app, dt) {
    const song = app.song, sig = app.sigil, F = this.F;
    const L = this.pal.line, A = this.pal.accent;
    F.base = sig.baseAngle;

    const beat = app.engine.beatNow();
    const si = sectionIndexAt(song, beat), sec = song.sections[si];

    /* Every transform passes through the 'viewT' filter, so modules (the Live
       Lens) can compose their own rotation or mirror on top of the section's. */
    const view = (T, ghost) => Hooks.filter('viewT', T, { beat, song, ghost });
    const T = view(displayTransform(song, beat), false);

    const pi = phraseIndexAt(song, beat), ph = song.phrases[pi];
    const prog = penProgress(ph, beat);
    const cur = ph.path[Math.min(ph.path.length - 1, Math.floor(prog + 1e-6))];

    const kp = pulse(song.kicks, beat, 5);     // fast decay: a thump
    const sp = pulse(song.snares, beat, 1.4);  // slow decay: an expanding ripple

    // The ghosts leave during the last section's first phrase; in a rite that ends at its
    // height (05g: ends 'struck') they stay to the last stroke and leave with its ring.
    const outro = song.sections[song.sections.length - 1];
    const rung = outro.ends === 'struck' ? outro.end - (outro.tail || 0) : outro.start;
    const outroFade = si === song.sections.length - 1
      ? 1 - clamp((beat - rung) / (outro.ends === 'struck' ? Math.max(1, outro.tail || 0) : 16), 0, 1) : 1;

    const lines = [];   // everything burnable, collected for burn()

    // A style that is a whole world goes under the seal, not over it.
    Hooks.emit('drawBehind', { r: this, g: this.g, F, T, beat, song, sig, ph, pi, sec, si, kp, sp, app, field: this.field, cur });
    this.drawStageEdge(F, this.w, this.h);
    this.drawPlate(F);

    this.drawWheel(F, sig.wheel, T, { alpha: 1, kick: kp, set: sig.letterSet, current: cur.letter });
    // The polygons of the rhythm actually being played: a section's own (05c turns them with
    // the sigil), or the song's when the composer's bars are in use.
    if (sec.intensity >= 2) this.drawRhythm(F, sec.rhythm || song.P, beat, kp, 1);

    /* Ghosts: one faint copy of the path for every DISTINCT transformation
       already performed, so the seal accumulates its own history. */
    const seen = new Set([sec.key]);
    for (let i = 0; i < si; i++) {
      const s = song.sections[i];
      if (seen.has(s.key)) continue;
      seen.add(s.key);
      const pts = tracePoints(sig.nodes, sig.curves, view(s.Tdisp, true), F, sig.nodes.length - 1);
      this.strokeGlow(pts, L, 0.16 * outroFade, 0.8);
      lines.push(pts);
    }

    // The template: where the pen is going.
    const full = tracePoints(ph.seq, ph.curves, T, F, ph.seq.length - 1);
    this.knock(full, 4.5, 0.6);
    this.strokeGlow(full, L, 0.34, 0.95);
    lines.push(full);

    // The previous phrase, fading over 3 beats.
    if (pi > 0) {
      const fa = 1 - (beat - ph.start) / 3;
      if (fa > 0) {
        const prev = song.phrases[pi - 1];
        this.strokeGlow(tracePoints(prev.seq, prev.curves, T, F, prev.seq.length - 1), L, 0.7 * fa, 1.5);
      }
    }

    // The live stroke.
    const pts = tracePoints(ph.seq, ph.curves, T, F, prog);
    const liveW = 1.5 + 0.12 * sec.intensity + 0.4 * kp;
    this.knock(pts, liveW * 4.2, 0.8);
    this.strokeGlow(pts, L, 1, liveW);
    lines.push(pts);
    this.drawTerminals(pts, F, 1, prog >= ph.seq.length - 1);

    // Node dots, plus an expanding flare for 2 beats after each note sounds
    // (none where the phrase is traced but not sung: voice 'none', 05g).
    const sung = sec.voice !== 'none';
    ph.path.forEach((n) => {
      const [x, y] = nodeXY(n, T, F), age = beat - n.beat;
      this.circle(x, y, 2.6, L, 0.92, true);
      if (sung && age >= 0 && age < 2) {
        const q = age / 2;
        this.circle(x, y, 4 + F.R * 0.1 * q, A, 1 - q, false, 1.8);
        if (q < 0.25) this.circle(x, y, 5 * (1 - q * 4) + 2, [255, 250, 240], 1 - q * 4, true);
      }
    });

    // The pen: a radial glow, a white-hot tip, and a trail of sparks.
    const px = pts[pts.length - 2], py = pts[pts.length - 1];
    const frac = prog - Math.floor(prog);
    const penR = 26 + 14 * kp;
    this.g.drawImage(this.penSprite(A), px - penR, py - penR, penR * 2, penR * 2);
    this.g.drawImage(this.penSprite(A), px - penR * 0.5, py - penR * 0.5, penR, penR);
    this.circle(px, py, 3.4 + 1.6 * kp, [255, 250, 240], 1, true);

    if (!(this.field && this.field.still) && typeof Visions !== 'undefined') this.drawCurrent(F, T, beat, this.field ? this.field.abs : beat, song, sig, ph, kp);

    if (frac > 0.02 && frac < 0.98 && Math.random() < 0.8) {
      this.spawn(px, py, {
        vx: (Math.random() - 0.5) * 30,
        vy: (Math.random() - 0.5) * 30 - 8,
        life: 0.5 + Math.random() * 0.7,
        size: 1 + Math.random(),
        col: A,
      });
    }

    // Centre bindu (kick) and snare ripple.
    this.circle(F.cx, F.cy, 2.6 + kp * 5, A, 0.75 + kp * 0.25, true);
    if (sp > 0.02) this.circle(F.cx, F.cy, F.R * (0.1 + (1 - sp) * 0.95), L, 0.42 * sp, false, 1.4);

    /* Extension point: modules draw on top (fusion voices, session ring…).
       They may push into `lines` so that Forget burns their strokes too. */
    Hooks.emit('drawPlaying', { r: this, g: this.g, F, T, beat, song, sig, ph, pi, sec, si, kp, sp, lines, app, field: this.field });

    // Charge mode: a breath ring on an 8-beat cycle.
    if (app.charging) {
      const br = 0.5 - 0.5 * Math.cos((TAU * beat) / 8);
      this.circle(F.cx, F.cy, F.R * (1.2 + 0.09 * br), A, 0.1 + 0.15 * br, false, 1);
    }

    this.lastLines = lines;
    this.info = { si, letter: cur.letter, beat };
  }

  /* ── §7.4 The Banishing ────────────────────────────────────────────── */

  /** Forget: every line drawn in the last frame breaks into embers and rises. */
  burn() {
    this.burnLines = this.lastLines;
    this.burnStart = performance.now() / 1000;

    for (const pts of this.lastLines) {
      for (let i = 0; i < pts.length; i += 6) {
        this.spawn(pts[i], pts[i + 1], {
          vx: (Math.random() - 0.5) * 40,
          vy: -(10 + Math.random() * 55),
          life: 1.4 + Math.random() * 2.8,
          size: 1 + Math.random() * 1.8,
          col: Math.random() < 0.55 ? this.pal.accent : this.pal.line,
        });
      }
    }
  }

  drawBurning(app, now) {
    const e = now - (this.burnStart || now), F = this.F;
    if (app.sigil) this.drawWheel(F, app.sigil.wheel, ID_T, { alpha: clamp(1 - e / 2.5, 0, 1) * 0.8 });

    const a = clamp(1 - e / 1.3, 0, 1);
    if (a > 0 && this.burnLines) {
      for (const pts of this.burnLines) this.strokeGlow(pts, this.pal.accent, 0.8 * a, 1.5);
    }
  }
}
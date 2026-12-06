'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   m25 · VISIONS — the full scenes, on the screen
   --------------------------------------------------------------------------
   WHERE THINGS LIVE
     their pixels and geometry   src/core/05o-visions.js   pure, and held by its spec
     who moves them              src/core/05n-vision.js    the movers' reading
     choosing one                m13 (Tools → Visuals, N)  they register with it
     THIS FILE                   buffers, blits, bloom, and the vector strokes

   Each scene draws UNDER the wheel, so the seal stays legible on top of a world.
   A visual style is the listener's own: nothing here reads the sound's engine
   or mood, so that "Arcade" here shares a name with the arcade engine and no more.

   The scenes work out their pixels small and draw them large, so that a frame costs
   about what a blit does. The dear ones (`slow`) work them out every other frame at
   best, and less often under load; the seal on top of them is drawn every frame. Each
   is a function of the beat, so whichever frames it lands on, it shows that beat.
   ══════════════════════════════════════════════════════════════════════════ */

const VisionScenes = (() => {
  'use strict';

  /** An off-screen image of opaque pixels, written by the core. */
  function surface(W, H) {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H);
    return { cv, ctx, img, W, H, px: new Uint32Array(img.data.buffer) };
  }
  const flush = (s) => s.ctx.putImageData(s.img, 0, 0);

  /** A cheap wide bloom: the picture, made very small, drawn back over itself. Its only cost is a smaller blit. */
  function bloomOf(s, div) {
    const W = Math.max(8, Math.round(s.W / div)), H = Math.max(6, Math.round(s.H / div));
    if (!s.bloom || s.bloom.width !== W) {
      s.bloom = document.createElement('canvas');
      s.bloom.width = W; s.bloom.height = H;
      s.bloomCtx = s.bloom.getContext('2d');
    }
    s.bloomCtx.imageSmoothingEnabled = true;
    s.bloomCtx.globalCompositeOperation = 'copy';
    s.bloomCtx.drawImage(s.cv, 0, 0, W, H);
    return s.bloom;
  }

  /** The surface over the whole screen, added to what is there. */
  function present(g, s, w, h, o = {}) {
    if (g.isPen) {     // retro: its own pixels, whole, with nothing laid over them
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = o.alpha ?? 1;
      g.drawImage(s, 0, 0, w, h);
      g.globalAlpha = 1;
      return;
    }
    g.globalCompositeOperation = 'lighter';
    g.imageSmoothingEnabled = o.smooth !== false;
    g.globalAlpha = o.alpha ?? 1;
    g.drawImage(s.cv, 0, 0, w, h);
    if (o.bloom) {
      const b = bloomOf(s, o.bloomDiv || 5);
      g.imageSmoothingEnabled = true;
      g.globalAlpha = (o.alpha ?? 1) * o.bloom;
      g.drawImage(b, 0, 0, w, h);
    }
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
  }

  const palKey = (r) => `${r.pal.name}|${r.pal.line}|${r.pal.accent}`;
  const WF = (w, h, W) => Math.max(8, Math.round((W * h) / Math.max(1, w)));

  /** A scene's shared behaviour: a surface sized to the screen and the quality, a tock, and an afterglow. */
  function scene(def) {
    let surf = null, tock = 0, life = 0;
    const need = (c) => {
      let W, H;
      if (c.r.retro) {
        // A whole division of the frame, so its pixels are whole multiples of the frame's: never two sizes of pixel side by side but in that ratio.
        const fb = c.r.fb, limit = def.retroW || 320;
        let k = 1;
        while (fb.W / k > limit) k++;
        W = Math.max(8, Math.round(fb.W / k)); H = Math.max(8, Math.round(fb.H / k));
      } else { W = def.width[Math.min(def.width.length - 1, c.quality)]; H = WF(c.w, c.h, W); }
      if (!surf || surf.W !== W || surf.H !== H) { surf = surface(W, H); surf.fresh = true; if (def.resize) def.resize(surf); tock = 0; }
      return surf;
    };
    SoundVisuals.register({
      id: def.id, label: def.label, aether: def.aether ?? 0, overlay: !!def.overlay,
      draw(c) {
        const s = need(c);
        const retro = !!c.r.retro;
        // Retro, the picture animates on twos or threes, as the old machines did, and the seal over it keeps the full rate.
        if (tock++ % (retro ? (def.slow ? 3 : 2) : (c.quality | 0) + (def.slow ? 2 : 1)) === 0 || s.fresh) {
          if (retro) c.field = s.field = ((s.field | 0) + 1) & 1;     // which lines of an interlaced scene this frame
          def.compute(c, s);
          if (retro) { if (def.levels !== 0) Framebuffer.dither(s.px, s.W, s.H, def.levels || 10); } else flush(s);
          s.fresh = false;
        }
        life = 1;
        def.show(c, s);
      },
      afterglow({ g, w, h, dt }) {
        if (!surf || life <= 0) return;
        life = Math.max(0, life - dt / 1.3);
        if (def.id === 'sanctum') return;       // (its window turns with the wheel, and the wheel goes with the rest)
        present(g, surf, w, h, { alpha: life * life, smooth: def.smooth !== false });
      },
    });
  }

  /* ── SWARM ───────────────────────────────────────────────────────────── */
  {
    let buf = null, lut = null, lutKey = '';
    const POINTS = [80000, 50000, 28000];
    scene({
      id: 'swarm', label: 'Swarm · one equation, dealt from the sigil, drawn by a hundred thousand points', aether: 0.3,
      width: [640, 460, 320], slow: true,
      resize(s) { buf = { D: new Float32Array(s.W * s.H), C: new Float32Array(s.W * s.H) }; },
      compute(c, s) {
        const k = palKey(c.r); if (k !== lutKey) { lutKey = k; lut = Visions.swarmLut(c.r.pal); }
        const scale = ((c.F.R * s.W) / c.w) * (1.3 + 0.5 * c.stage), points = POINTS[Math.min(2, c.quality)];
        Visions.swarm(c.sig, c.fr, c.A, buf, s.W, s.H, { cx: (c.F.cx / c.w) * s.W, cy: (c.F.cy / c.h) * s.H, scale }, points);
        // (retro, a faint point would fall under the first level of colour and vanish: it is given more light to begin with)
        Visions.swarmShade(buf, s.W, s.H, points, c.A.level + (c.r.retro ? 1.6 : 0), lut, s.px);
      },
      show(c, s) { present(c.g, s, c.w, c.h, { alpha: 0.92, bloom: 0.55 }); },
    });
  }

  /* ── ABYSS ───────────────────────────────────────────────────────────── */
  {
    let lut = null, lutKey = '';
    scene({
      id: 'abyss', label: 'Abyss · a fall down a shaft walled with the last seconds of the sound', aether: 0.16,
      width: [440, 320, 220], slow: true,
      compute(c, s) {
        const k = palKey(c.r);
        if (k + c.sig.hex !== lutKey) { lutKey = k + c.sig.hex; lut = Visions.abyssLut(c.sig, c.r.pal); }
        const interlace = c.r.retro ? c.field : -1;
        const R = Math.max(1, c.F.R), view = { x0: -c.F.cx / R, y0: -c.F.cy / R, sx: c.w / (s.W - 1) / R, sy: c.h / (s.H - 1) / R, R, interlace };
        const kicks = c.song.kicks; let lo = 0, hi = kicks.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (kicks[m] <= c.beat) lo = m + 1; else hi = m; }
        const age = !c.fr.still && lo > 0 ? c.beat - kicks[lo - 1] : null;
        Visions.abyss(c.sig, c.fr, c.A, c.hist, c.histRows, c.histBins, c.histHead, c.rim, s.W, s.H, view, lut, s.px, age);
      },
      show(c, s) { present(c.g, s, c.w, c.h, { alpha: 1, bloom: 0.4 }); },
    });
  }

  /* ── AURORA ──────────────────────────────────────────────────────────── */
  {
    let buf = null;
    scene({
      id: 'aurora', label: 'Aurora · folded curtains of light over a ridge and still water', aether: 0.08,
      width: [400, 300, 220], slow: true,
      resize(s) { buf = { lo: new Float32Array(s.W * s.H + 2), hi: new Float32Array(s.W * s.H + 2) }; },
      compute(c, s) { Visions.aurora(c.sig, c.fr, c.A, buf, s.W, s.H, c.lat, c.r.pal, s.px, c.quality); },
      show(c, s) { present(c.g, s, c.w, c.h, { alpha: 1, bloom: 0.5 }); },
    });
  }

  /* ── STORM ───────────────────────────────────────────────────────────── */
  {
    let lut = null, lutKey = '', list = null, height = null;
    const live = [], lights = [], bolts = new Map();
    const atStrike = {};
    /**
     * Where a strike lands: of the letters moving hardest AT THE STROKE (read at its beat, not at whichever frame first drew it),
     * the lowest on the screen. The bolt has furthest to fall, across the whole of the seal.
     */
    function aim(c, st) {
      const src = c.fr.src;
      if (src) {
        const fr = Vision.frame(src, st.beat, c.fr.pass, c.T, c.fr.base, { amount: 1 }, atStrike);
        let best = null, by = -Infinity;
        for (const s of Visions.strongest(fr, 3)) { const p = polar(s.slot, 1.2, c.T, c.F); if (p[1] > by) { by = p[1]; best = p; } }
        if (best) return best;
      }
      return polar(c.sig.nodes[st.seed % c.sig.nodes.length].slot, 1.2, c.T, c.F);
    }
    /** A strike's brightness at an age in seconds: the stroke, the dark, the one return stroke, the fade. Two flashes at most, and a second or more until the next. */
    const flash = (t) => (t < 0.05 ? 1 : t < 0.1 ? 0.25 : t < 0.15 ? 0.8 : Math.max(0, 0.55 * Math.exp(-(t - 0.15) * 7)));
    function bolted(c, st) {
      const key = `${st.beat}|${c.fr.pass}|${Math.round(c.F.cx)}|${Math.round(c.F.cy)}|${Math.round(c.F.R)}|${c.T.phi.toFixed(2)}|${c.w}`;
      let b = bolts.get(key);
      if (!b) {
        const [tx, ty] = aim(c, st), u = Visions.u01(st.seed, 3, 1), sx = tx + (u * 2 - 1) * c.w * 0.14;
        b = Visions.bolt(st.seed, sx, -8, tx, ty, 7, 0.14);
        b.tx = tx; b.ty = ty; b.sx = sx;
        if (bolts.size > 12) bolts.clear();           // (a cache of a pure function: clearing it changes nothing)
        bolts.set(key, b);
      }
      return b;
    }
    scene({
      id: 'storm', label: 'Storm · cloud lit from inside, and lightning that strikes the moving letters', aether: 0.12,
      width: [340, 250, 180], slow: true,
      compute(c, s) {
        const k = palKey(c.r);
        if (k !== lutKey) { lutKey = k; const a = c.r.pal.accent, l = c.r.pal.line, cold = Visions.turn(l, 170, 0.5, 0.42);
          lut = Visions.ramp([[0, [0, 0, 0]], [0.16, Visions.mix3([0, 0, 0], cold, 0.34)], [0.42, cold], [0.68, Visions.mix3(cold, a, 0.45)], [0.88, l], [1, [255, 255, 255]]]); }
        list = Visions.strikes(c.song, c.sig, c.spb);
        lights.length = 0;
        const X = s.W / c.w, Y = s.H / c.h, big = Math.pow(s.W * 0.34, 2);
        if (!c.fr.still) {
          Visions.strikesAt(list, c.beat, 3 / Math.max(0.2, c.spb) * 0.5, live);
          for (const { strike, age } of live) {
            const v = flash(age * c.spb);
            if (v < 0.02) continue;
            const b = bolted(c, strike);
            lights.push({ x: (b.sx * 0.6 + b.tx * 0.4) * X, y: s.H * 0.2, s: v * 1.5, r2: big });
          }
          // the letters striking the sound lighten the cloud over them, low and always moving: sheet lightning, not a flash
          for (const q of Visions.strongest(c.fr, 3)) if (q.f === 3 && q.e > 0.1) {
            const [x, y] = polar(q.slot, 1.5, c.T, c.F);
            lights.push({ x: x * X, y: Math.max(0, y * Y - s.H * 0.1), s: q.e * 0.2 * c.fr.amount, r2: big * 0.3 });
          }
        }
        const amb = 0.5 + c.A.bass * 0.5 + (c.sec.intensity || 0) * 0.08;
        if (!height || height.length !== s.W * s.H) height = new Float32Array(s.W * s.H);
        Visions.storm(c.sig, c.fr, c.A, s.W, s.H, lights, lut, s.px, amb, height, c.r.retro ? c.field : -1);
      },
      show(c, s) {
        const g = c.g, { w, h, r } = c;
        present(g, s, w, h, { alpha: 1, bloom: 0.42 });
        const deal = Visions.stormDeal(c.sig), abs = c.fr.abs, wind = deal.wind + c.fr.twist * 0.16 * c.fr.amount;
        // The rain: hashed once per drop, and its place a function of the beat.
        const N = c.quality >= 2 ? 90 : c.quality >= 1 ? 170 : 290, density = 0.5 + 0.5 * Math.min(1, (c.sec.intensity || 0) / 3 + c.fr.air);
        const len = h * 0.035;
        g.beginPath();
        for (let i = 0; i < N * density; i++) {
          const a = Visions.u01(i, 31, deal.salt), b = Visions.u01(i, 32, deal.salt), sp = 0.75 + Visions.u01(i, 33, deal.salt) * 0.9;
          const yy = (b + abs * sp) % 1, xx = (a + yy * wind + abs * 0.002 + 1) % 1, x = xx * w, y = yy * h * 1.05 - 8;
          g.moveTo(x, y); g.lineTo(x + wind * len, y + len);
        }
        g.strokeStyle = rgba(r.pal.line, g.isPen ? 0.3 : 0.14); g.lineWidth = 1; g.stroke();
        // The bolts: over the cloud, under the seal. In the score, each on a stroke, each landing on a letter.
        if (!c.fr.still && list) {
          Visions.strikesAt(list, c.beat, 3 / Math.max(0.2, c.spb) * 0.5, live);
          for (const { strike, age } of live) {
            const v = flash(age * c.spb);
            if (v < 0.03) continue;
            const b = bolted(c, strike);
            const q = c.quality, keep = r.quality; r.quality = Math.max(0, q - 1);
            r.strokeGlow(b.main, r.pal.line, Math.min(1, v * 1.25), 3.2);
            r.strokeGlow(b.main, [255, 255, 255], Math.min(1, v), 1);
            for (const br of b.branches) r.strokeGlow(br, r.pal.line, v * 0.6, 1);
            r.quality = keep;
            r.circle(b.tx, b.ty, 5 + 24 * v, r.pal.accent, v * 0.5, true);
          }
        }
      },
    });
  }

  /* ── SANCTUM ─────────────────────────────────────────────────────────── */
  {
    let win = null, winKey = '', lut = null, lutKey = '', ray = null, rayKey = '';
    const SIZE = [640, 480, 360], L = new Float32Array(Visions.NCELL), lit = [];
    /** A shaft of light: a tall soft wedge, made once per palette and turned to each pane. */
    function shaftOf(pal) {
      if (ray && rayKey === pal.name) return ray;
      rayKey = pal.name;
      const c0 = pal.line, cv = document.createElement('canvas'), W = 120, H = 512; cv.width = W; cv.height = H;
      const x = cv.getContext('2d'), img = x.createImageData(W, H), d = img.data;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const q = j / (H - 1), half = (i - (W - 1) / 2) / ((W - 1) / 2), wid = 0.22 + q * 0.78, e = Math.max(0, 1 - Math.abs(half) / wid);
        const o = (j * W + i) * 4; d[o] = c0[0]; d[o + 1] = c0[1]; d[o + 2] = c0[2];
        // (the sprite's foot is at the window, at its far end: it fades toward its head, away into the dark)
        d[o + 3] = 255 * e * e * Math.pow(q, 1.7) * Math.min(1, (1 - q) * 14);
      }
      x.putImageData(img, 0, 0);
      return (ray = cv);
    }
    scene({
      id: 'sanctum', label: 'Sanctum · a rose window of twenty-one lights, one for each letter of the wheel', aether: 0.18,
      width: [8, 8, 8],                       // (the scene's own buffer is square and turns with the wheel: this surface is not used)
      compute(c) {
        // Baked once for a sigil, at the quality it opened with (a fifth of a second): the governor changing its mind later does not bake it again.
        const k = palKey(c.r), wk = c.sig.hex + (c.r.retro ? ':r' : '');
        if (wk !== winKey) { winKey = wk; const size = c.r.retro ? 288 : SIZE[Math.min(2, c.quality)]; win = Visions.sanctumBake(c.sig, size); win.surf = surface(size, size); }
        if (k + wk !== lutKey) { lutKey = k + wk; lut = Visions.sanctumLut(c.sig, c.r.pal); }
        // The notes pass through the glass: what is sounding lights the pane of its letter, by the score.
        lit.length = 0;
        if (!c.fr.still) for (const n of c.ph.path) {
          const age = c.beat - n.beat;
          if (age >= 0 && age < 2.5) lit.push({ slot: n.slot, v: (1 - age / 2.5) * 0.9 });
        }
        const cs = c.cur ? c.cur.slot : -1;
        Visions.sanctumLight(c.sig, c.fr, c.A, c.rim, lit, L, cs);
        Visions.sanctumShade(win, L, lut, win.surf.px);
        if (c.r.retro) Framebuffer.dither(win.surf.px, win.size, win.size, 9);
        else flush(win.surf);
      },
      show(c) {
        const g = c.g, { F, T, r } = c, A = F.base + T.phi, Rw = F.R * 1.5;
        g.save();
        g.translate(F.cx, F.cy);
        g.rotate(A);
        g.scale(T.s, 1);
        g.globalCompositeOperation = 'lighter';
        if (g.isPen) {
          // Retro, a shaft is a wedge of scattered pixels: all a stipple needs is an edge.
          const top = [];
          for (let s = 0; s < 21; s++) top.push([L[43 + s], s]);
          top.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
          for (let i = 0; i < 6; i++) {
            const [v, s] = top[i], th = (TAU * s) / 21, ax = Math.sin(th), ay = -Math.cos(th), nx = Math.cos(th), ny = Math.sin(th);
            if (v < 0.3) break;
            // in steps going out, each fainter than the last: the dither between them does the rest
            const base = Math.min(0.22, (v - 0.26) * 0.3), STEPS = 5, r0 = Rw * 0.9, r1 = F.R * 4.2;
            for (let st = 0; st < STEPS; st++) {
              const u0 = st / STEPS, u1 = (st + 1) / STEPS, ra = r0 + (r1 - r0) * u0, rb = r0 + (r1 - r0) * u1, wa = F.R * (0.05 + 0.34 * u0), wb = F.R * (0.05 + 0.34 * u1);
              g.fillStyle = rgba(r.pal.line, base * (1 - u0) * (1 - u0));
              g.beginPath();
              g.moveTo(ax * ra - nx * wa, ay * ra - ny * wa);
              g.lineTo(ax * rb - nx * wb, ay * rb - ny * wb);
              g.lineTo(ax * rb + nx * wb, ay * rb + ny * wb);
              g.lineTo(ax * ra + nx * wa, ay * ra + ny * wa);
              g.closePath();
              g.fill();
            }
          }
          g.drawImage(win.surf, -Rw, -Rw, Rw * 2, Rw * 2);
          g.restore();
          g.globalAlpha = 1;
          return;
        }
        // The shafts: from the brightest panes, out past the stone and into the dark.
        if (c.quality < 2) {
          const sp = shaftOf(r.pal), top = [];
          for (let s = 0; s < 21; s++) top.push([L[43 + s], s]);
          top.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
          const n = c.quality ? 5 : 9;
          for (let i = 0; i < n; i++) {
            const [v, s] = top[i], th = (TAU * s) / 21;
            if (v < 0.3) break;
            g.save();
            g.rotate(th);
            g.globalAlpha = Math.min(0.42, (v - 0.26) * 0.5);
            g.drawImage(sp, -F.R * 0.42, -F.R * 4.1, F.R * 0.84, F.R * 2.75);
            g.restore();
          }
        }
        g.globalAlpha = 0.95;
        g.imageSmoothingEnabled = true;
        const bl = bloomOf(win.surf, 6);
        g.drawImage(win.surf.cv, -Rw, -Rw, Rw * 2, Rw * 2);
        g.globalAlpha = 0.6;
        g.drawImage(bl, -Rw, -Rw, Rw * 2, Rw * 2);
        g.restore();
        g.globalAlpha = 1;
      },
    });
  }

  /* ── ARCADE ──────────────────────────────────────────────────────────── */
  {
    let C = null, cKey = '', lines = null, lineH = 0;
    const sprites = [];
    const pad = (n, k) => String(n).padStart(k, '0');
    /** The cabinet's glass: a dark line every third row. A sprite, so a screen's worth of them is one blit. */
    function linesOf(H) {
      if (lines && lineH === H) return lines;
      const cv = document.createElement('canvas'); cv.width = 1; cv.height = H * 2;
      const x = cv.getContext('2d'), img = x.createImageData(1, H * 2);
      for (let j = 0; j < H * 2; j++) img.data[j * 4 + 3] = j % 2 ? 62 : 0;
      x.putImageData(img, 0, 0);
      lineH = H;
      return (lines = cv);
    }
    scene({
      id: 'arcade', label: 'Arcade · a machine that never was: chunky pixels, a sun, sprites hatched from the letters', aether: 0.1, smooth: false, levels: 0,
      width: [320, 320, 240],
      compute(c, s) {
        const k = palKey(c.r) + c.sig.hex;
        if (k !== cKey) { cKey = k; C = Visions.arcadeColours(c.sig, c.r.pal); }
        const X = s.W / c.w, Y = s.H / c.h, fr = c.fr, snares = c.song.snares;
        let lo = 0, hi = snares.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (snares[m] <= c.beat) lo = m + 1; else hi = m; }
        const snareAge = !fr.still && lo > 0 ? c.beat - snares[lo - 1] : 99, snareSeed = lo > 0 ? Math.round(snares[lo - 1] * 4) : 0;
        sprites.length = 0;
        for (let j = 0; j < (fr.n || 0); j++) {
          const q = fr.sources[j];
          if (q.quiet) continue;
          // each letter's creature patrols a little way out from the letter, carried in and out by its mover
          const [px, py] = polar(q.slot, 1.43 + q.x * 0.16, c.T, c.F);
          sprites.push({ letter: q.letter, x: px * X, y: py * Y, e: q.e, burst: q.f === 3 ? snareAge : 9, seed: snareSeed + j });
        }
        const bar = Math.floor(c.beat / 4) + 1, sig = c.sig.reduced || '';
        Visions.arcade(c.sig, fr, c.A, {
          beat: c.beat, cx: c.F.cx * X, cy: c.F.cy * Y, R: c.F.R * X, G: c.lat, peaks: c.A.peaks, sprites,
          text: { left: sig.slice(0, 12), mid: 'PASS ' + pad((fr.pass | 0) + 1, 2), right: 'BAR ' + pad(bar, 3) },
        }, s.W, s.H, C, s.px);
      },
      show(c, s) {
        const g = c.g;
        present(g, s, c.w, c.h, { alpha: 0.96, smooth: false, bloom: 0.5, bloomDiv: 6 });
        if (c.quality < 2 && !g.isPen) {
          g.globalCompositeOperation = 'source-over';
          g.imageSmoothingEnabled = false;
          g.drawImage(linesOf(s.H), 0, 0, c.w, c.h);
          g.imageSmoothingEnabled = true;
          g.globalCompositeOperation = 'lighter';
        }
      },
    });
  }

  // For a scene in a file of its own (docs/BUILDING-VISUALS.md).
  return { scene, present, surface };
})();
if (typeof window !== 'undefined') window.VisionScenes = VisionScenes;

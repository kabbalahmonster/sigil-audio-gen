'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   §6c  STAGE: one frame loop, one visual clock, one quality governor
   --------------------------------------------------------------------------
   Per frame:
     1. pin the audible time (engine.clock.frame) so every reader agrees
     2. score cursor: events that became AUDIBLE since last frame → Hooks 'notes'
     3. Hooks 'frame' (per-frame logic for modules; no drawing)
     4. renderer.draw → HUD → overlay layers (Stage.add)
     5. governor: if frames run long, climb the LADDER (glow → retro, in ever fewer
        and larger pixels → 30 fps); step back down after sustained headroom, with
        backoff so it cannot oscillate. It never shrinks a smoothed picture: past
        the first two rungs the whole frame is drawn by the Framebuffer (06d), in
        exact whole-number pixels, shown crisp. `rh` is that picture's height.
   The governor emits the existing Hooks 'budget' (renderer + m13 obey it).
   ══════════════════════════════════════════════════════════════════════════ */
const Stage = (() => {
  'use strict';
  const LADDER = [
    { q: 0, rh: 0,   fps: 0,  label: 'hi-fi' },
    { q: 1, rh: 0,   fps: 0,  label: 'hi-fi, lighter glow' },
    { q: 2, rh: 360, fps: 0,  label: 'retro, 360 lines' },
    { q: 2, rh: 270, fps: 0,  label: 'retro, 270 lines' },
    { q: 2, rh: 180, fps: 0,  label: 'retro, 180 lines' },
    { q: 2, rh: 180, fps: 30, label: 'retro, 180 lines · 30 fps' },
  ];
  /** What the listener asks for: 'auto' lets the governor roam, 'hifi' keeps it above the retro rungs, 'retro' keeps it on them. */
  const RANGE = { auto: [0, 5], hifi: [0, 1], retro: [2, 5] };
  const S = {
    adaptive: Prefs.get('stage.adaptive', true),
    fps: +Prefs.get('stage.fps', 0) || 0,
    rung: clamp(Prefs.get('stage.rung', 0) | 0, 0, LADDER.length - 1),
    craft: RANGE[Prefs.get('stage.craft', 'auto')] ? Prefs.get('stage.craft', 'auto') : 'auto',
  };
  S.rung = clamp(S.rung, RANGE[S.craft][0], RANGE[S.craft][1]);
  const st = { interval: 16.7, cost: 0, worst: 0, bad: 0, good: 0, settle: 800, upWait: 6000, lastUp: -1e9, clock: 0 };
  const F = { now: 0, dt: 16.7, frame: 0, t: 0, beat: 0, playing: false, quality: 0, scale: 1 };
  const layers = [];
  const cur = { song: null, events: null, ptr: 0, beat: 0, list: [] };
  let raf = 0, last = 0, running = false, lastQ = -1, errShown = false, saveT = 0;

  /* ── score cursor ── */
  function lower(E, b) {
    let lo = 0, hi = E.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (E[m].beat < b) lo = m + 1; else hi = m; }
    return lo;
  }
  function cursor(beat) {
    const song = app.song;
    if (!F.playing || !song) { cur.song = null; return; }
    // new song, a re-written score (the drum part can change while it plays), seek, loop, stall
    if (cur.song !== song || cur.events !== song.events || beat < cur.beat - 0.02 || beat - cur.beat > 4) {
      cur.song = song; cur.events = song.events; cur.ptr = lower(song.events, beat); cur.beat = beat;
      return;
    }
    const E = song.events, list = cur.list;
    list.length = 0;
    while (cur.ptr < E.length && E[cur.ptr].beat <= beat) list.push(E[cur.ptr++]);
    cur.beat = beat;
    if (list.length) Hooks.emit('notes', list, beat);
  }

  /* ── governor ── */
  function apply() {
    const L = LADDER[S.rung];
    F.quality = L.q; F.scale = 1;
    if (typeof renderer !== 'undefined') renderer.setRetro(L.rh);
    if (L.q !== lastQ) { lastQ = L.q; Hooks.emit('budget', L.q); }
  }
  function setRung(r) {
    r = clamp(r | 0, RANGE[S.craft][0], RANGE[S.craft][1]);
    if (r === S.rung) return;
    const up = r < S.rung;
    if (!up && st.clock - st.lastUp < 4000) st.upWait = Math.min(st.upWait * 2, 120000);  // failed climb: wait longer
    if (up) st.lastUp = st.clock;
    S.rung = r;
    apply();
    st.bad = 0; st.good = 0; st.settle = 800;
    clearTimeout(saveT); saveT = setTimeout(() => Prefs.set('stage.rung', S.rung), 1000);
  }
  function govern(dt, cost) {
    st.clock += dt;
    st.interval += (dt - st.interval) * 0.1;
    st.cost += (cost - st.cost) * 0.1;
    if (cost > st.worst) st.worst = cost;
    if (!S.adaptive) return;
    if (st.settle > 0) { st.settle -= dt; return; }
    const target = 1000 / (S.fps || LADDER[S.rung].fps || 60);
    // Hi-fi, what JavaScript spends is only part of it: the rasteriser runs after. Retro, it is nearly all of it, so it may spend far more.
    const raster = !LADDER[S.rung].rh;
    const over = st.interval > target * (raster ? 1.3 : 1.5) || st.cost > target * (raster ? 0.55 : 1.3);   // (40 fps of crisp pixels is better than a locked 30)
    const under = st.interval < target * 1.1 && st.cost < target * (raster ? 0.3 : 0.5);
    if (over) { st.bad += dt; st.good = 0; }
    else if (under) { st.good += dt; st.bad = Math.max(0, st.bad - dt); }
    else { st.good = 0; st.bad = Math.max(0, st.bad - dt * 0.5); }
    if (st.bad > 1500 && S.rung < RANGE[S.craft][1]) setRung(S.rung + 1);
    // Going from retro back to hi-fi is a change of look, not a small step: it wants a long clear run first. A few good seconds are not enough.
    else if (st.good > (S.rung === 2 ? Math.max(st.upWait, 45000) : st.upWait) && S.rung > RANGE[S.craft][0]) setRung(S.rung - 1);
  }

  // The audio thread is short of time: the sound comes first. One rung down straight away, and no climbing back while it lasts.
  Hooks.on('stability', (level) => {
    if (level > 0 && S.adaptive) { setRung(S.rung + 1); st.upWait = Math.max(st.upWait, 30000); }
  });

  /* ── the loop ── */
  function loop(ts) {
    raf = requestAnimationFrame(loop);
    const cap = S.fps || LADDER[S.rung].fps;
    if (cap && last && ts - last < 1000 / cap - 2) return;
    const dt = last ? Math.min(ts - last, 250) : 16.7;
    last = ts;
    const t0 = performance.now(), eng = app.engine, clock = eng && eng.clock;
    if (clock) clock.frame(t0);
    F.now = ts; F.dt = dt; F.frame++;
    F.playing = app.mode === 'playing' && !!app.song && !!eng;
    F.t = clock ? clock.now() : 0;
    F.beat = F.playing ? eng.beatNow() : 0;
    try {
      cursor(F.beat);
      Hooks.emit('frame', F);
      renderer.draw(app);
      updateHUD();
      for (const L of layers) L.fn(F, renderer.g);
      renderer.present();
    } catch (e) {
      if (!errShown) { errShown = true; console.error('[frame]', e); }
    }
    if (clock) clock.endFrame();
    govern(dt, performance.now() - t0);
  }
  document.addEventListener('visibilitychange', () => { st.settle = 800; last = 0; });

  function remove(id) { const i = layers.findIndex((l) => l.id === id); if (i >= 0) layers.splice(i, 1); }

  return {
    start() { if (running) return; running = true; apply(); raf = requestAnimationFrame(loop); },
    stop() { running = false; cancelAnimationFrame(raf); },
    /** Overlay layer drawn after the renderer: fn(frame, ctx2d). Save/restore your own state. */
    add(id, fn, order = 0) { remove(id); layers.push({ id, fn, order }); layers.sort((a, b) => a.order - b.order); return () => remove(id); },
    remove,
    frame: F,
    LADDER,
    get adaptive() { return S.adaptive; },
    get fps() { return S.fps; },
    setAdaptive(v) { S.adaptive = !!v; Prefs.set('stage.adaptive', S.adaptive); if (!S.adaptive) setRung(0); },
    setFps(v) { S.fps = v | 0; Prefs.set('stage.fps', S.fps); st.settle = 800; },
    setRung,
    get craft() { return S.craft; },
    /** Auto, hi-fi or retro. The picture changes at once; the governor keeps to that part of the ladder from then on. */
    setCraft(c) {
      if (!RANGE[c] || c === S.craft) return;
      S.craft = c; Prefs.set('stage.craft', c);
      const r = clamp(S.rung, RANGE[c][0], RANGE[c][1]);
      if (r !== S.rung) { S.rung = r; apply(); Prefs.set('stage.rung', r); }
      st.bad = 0; st.good = 0; st.settle = 800;
    },
    stats: () => ({ rung: S.rung, label: LADDER[S.rung].label, fps: 1000 / st.interval, cost: st.cost, worst: st.worst, interval: st.interval }),
  };
})();
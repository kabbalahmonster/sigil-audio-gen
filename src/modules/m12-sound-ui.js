'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   m12 · SOUND UI v2
   --------------------------------------------------------------------------
   • Drag-knobs in three groups: the voice, the kit's tone, and the kit's own
     FX chain (the D· knobs, DSP §5b). Drag (Shift = fine), wheel, arrow keys,
     double-click resets to this sigil's own value.
   • Cube map: the 9 × 5 wavetable with the current cell and the travel vector.
   • Scope: the true signal path — blended cell, sub, drive, fold, bit-depth
     and sample-hold — with the clean wave behind it as a ghost.
   • Dream ◀ ▶, Mutate, Freeze, Reset.
   • Patch library, import and export.
   • Play the sigil: X toggles keys (A S D F H J K ; and Q–P), V freezes,
     and clicking any HUD letter sounds its note.
   • Movers: a knob that one of the sigil's letters is moving (05d, m19) wears
     that letter, a band showing how far it will travel this pass, and a bead
     that travels it in time. The knob itself stays where it was set: the bead
     is what the engine hears. m19 drives this through mark() and bead().
   Redraws are event-driven, never per frame (the beads are one transform each).
   ══════════════════════════════════════════════════════════════════════════ */

const SoundUI = (() => {
  'use strict';
  const { h } = UI;

  function fmtNum(v) { return Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2); }
  const fmtInt = (v) => String(Math.round(v));

  const KNOBS = [
    { name: 'wave',    label: 'Wave',    min: 0,  max: 12, step: 0.01, fmt: fmtNum },
    { name: 'layer',   label: 'Layer',   min: 0,  max: 8,  step: 0.01, fmt: fmtNum },
    { name: 'tilt',    label: 'Tilt',    min: -1, max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'density', label: 'Density', min: 0,  max: 2,  step: 0.01, fmt: fmtNum },
    { name: 'sweep',   label: 'Sweep',   min: 0,  max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'drift',   label: 'Drift',   min: 0,  max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'sub',     label: 'Sub',     min: 0,  max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'chorus',  label: 'Chorus',  min: 0,  max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'throat',  label: 'Throat',  min: -1, max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'breath',  label: 'Breath',  min: 0,  max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'bright',  label: 'Bright',  min: 0,  max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'grit',    label: 'Grit',    min: 0,  max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'drive',   label: 'Drive',   min: 0,  max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'fold',    label: 'Fold',    min: 0,  max: 1,  step: 0.01, fmt: fmtNum },
    { name: 'bits',    label: 'Bits',    min: 2,  max: 16, step: 1,    fmt: fmtInt },
    { name: 'hold',    label: 'Hold',    min: 1,  max: 16, step: 1,    fmt: fmtInt },
    { name: 'echo',    label: 'Echo',    min: 0,  max: 1,  step: 0.01, fmt: fmtNum },
  ];

  /** Drum tone and texture. The kit itself is chosen by Size and Colour (the drum cube). */
  const DRUM_KNOBS = [
    { name: 'drums',   label: 'Level',   min: 0,  max: 1.5, step: 0.01, fmt: fmtNum },
    { name: 'drumX',   label: 'Size',    min: 0,  max: 1,   step: 0.01, fmt: fmtNum },
    { name: 'drumY',   label: 'Colour',  min: 0,  max: 1,   step: 0.01, fmt: fmtNum },
    { name: 'kSub',    label: 'K·Sub',   min: 0,  max: 2,   step: 0.01, fmt: fmtNum },
    { name: 'kPunch',  label: 'K·Punch', min: 0,  max: 2,   step: 0.01, fmt: fmtNum },
    { name: 'kDecay',  label: 'K·Decay', min: 0.2, max: 2,  step: 0.01, fmt: fmtNum },
    { name: 'kTone',   label: 'K·Tone',  min: -5, max: 5,   step: 0.1,  fmt: fmtNum },
    { name: 'sBody',   label: 'S·Body',  min: 0,  max: 2,   step: 0.01, fmt: fmtNum },
    { name: 'sSnap',   label: 'S·Snap',  min: 0,  max: 2,   step: 0.01, fmt: fmtNum },
    { name: 'sTone',   label: 'S·Tone',  min: 0,  max: 2,   step: 0.01, fmt: fmtNum },
    { name: 'hTone',   label: 'H·Tone',  min: 0,  max: 2,   step: 0.01, fmt: fmtNum },
    { name: 'hDecay',  label: 'H·Decay', min: 0.2, max: 2,  step: 0.01, fmt: fmtNum },
  ];

  /**
   * The kit's own FX chain, in signal order. They are patch fields like every
   * other knob here, so they are dealt per sigil, saved per sigil, follow the
   * rite with the Sound arc, and travel in a patch code. HOW the kit plays
   * (patterns, fills, ducking, and the chain's bypass) is the Drum Engine panel.
   */
  const ECHO_NAMES = ['1/16', '1/8', '3/16', '1/4'];
  const fmtFilter = (v) => (Math.abs(v) < 0.005 ? 'open' : v < 0 ? `lp ${(-v).toFixed(2)}` : `hp ${v.toFixed(2)}`);
  const DRUM_FX_KNOBS = [
    { name: 'dDrive',  label: 'D·Drive',  min: 0,  max: 1,  step: 0.01, fmt: fmtNum,    hint: 'saturation on the kit alone' },
    { name: 'dPunch',  label: 'D·Punch',  min: -1, max: 1,  step: 0.01, fmt: fmtNum,    idle: 0, hint: 'the attack of every hit: left softens, right sharpens' },
    { name: 'dBody',   label: 'D·Body',   min: -1, max: 1,  step: 0.01, fmt: fmtNum,    idle: 0, hint: 'the tail of every hit: left tightens, right lengthens' },
    { name: 'dCrush',  label: 'D·Crush',  min: 0,  max: 1,  step: 0.01, fmt: fmtNum,    hint: 'the kit’s own bit-crusher: how much of it' },
    { name: 'dBits',   label: 'D·Bits',   min: 2,  max: 16, step: 1,    fmt: fmtInt,    hint: 'bit depth of the kit’s crusher' },
    { name: 'dHold',   label: 'D·Hold',   min: 1,  max: 16, step: 1,    fmt: fmtInt,    hint: 'sample-hold of the kit’s crusher' },
    { name: 'dFilter', label: 'D·Filter', min: -1, max: 1,  step: 0.01, fmt: fmtFilter, idle: 0, hint: 'left closes a low-pass, right opens a high-pass, centre is open' },
    { name: 'dSmash',  label: 'D·Smash',  min: 0,  max: 1,  step: 0.01, fmt: fmtNum,    hint: 'parallel compression: weight under the hits' },
    { name: 'dRoom',   label: 'D·Room',   min: 0,  max: 1,  step: 0.01, fmt: fmtNum,    hint: 'the kit’s room; its size follows Size' },
    { name: 'dEcho',   label: 'D·Echo',   min: 0,  max: 1,  step: 0.01, fmt: fmtNum,    hint: 'a ping-pong echo on the kit, in time' },
    { name: 'dTime',   label: 'D·Time',   min: 0,  max: 3,  step: 1,    fmt: (v) => ECHO_NAMES[clamp(Math.round(v), 0, 3)], wheel: 1, hint: 'the echo’s note value' },
  ];

  /* ── The arcade's macros (05l): one set of controls shared by its four channels ── */
  const hasArcade = typeof Arcade !== 'undefined';
  const pct = (v) => `${Math.round(v * 100)}%`;
  const DENSITY_NAMES = { 2: 'root · 5th', 3: 'triad', 4: '4 notes', 5: 'pentatonic', 6: '6 notes', 7: 'full mode' };
  const nativeBpm = () => (app.song ? app.song.bpm : 90);
  const bpmNow = () => (app.engine && app.song && app.engine.song === app.song && app.engine.spb ? 60 / app.engine.spb : nativeBpm());
  function setBpm(v) {
    if (typeof Mixer !== 'undefined' && Mixer.setBpm) {
      Mixer.setBpm(v);
      clearTimeout(setBpm.t); setBpm.t = setTimeout(() => Mixer.sync && Mixer.sync(), 120);   // the Mixer's own slider, once the engine has the tempo
    } else if (app.engine && app.engine.song) app.engine.setTempo(v);
  }
  const ARCADE_GROUPS = [
    ['Song', [
      { name: 'tempo',    label: 'Tempo',    min: 40, max: 240, step: 1, fmt: (v) => `${Math.round(v)} bpm`, wheel: 1,
        onSet: setBpm, reset: nativeBpm, hint: 'the transport’s tempo, shared with Mixer & Tempo; double-click for the sigil’s own' },
      { name: 'aDensity', label: 'Scale',    min: 0, max: 1, step: 0.01, fmt: (v) => DENSITY_NAMES[Math.round(2 + v * 5)], hint: 'scale density: how many of the mode’s notes the machine may use' },
      { name: 'aComplex', label: 'Complex',  min: 0, max: 1, step: 0.01, fmt: pct, hint: 'complexity: left thins the ornaments, right adds echoes, octave bass and richer arpeggios' },
      { name: 'aSwing',   label: 'Swing',    min: 0, max: 1, step: 0.01, fmt: (v) => (v < 0.005 ? 'straight' : pct(v)), hint: 'how late the off-beat eighths fall, up to a triplet shuffle' },
    ]],
    ['Channels', [
      { name: 'aBright',  label: 'Bright',   min: 0, max: 1, step: 0.01, fmt: pct, hint: 'lead brightness: the FM lead’s index and filter' },
      { name: 'aFm',      label: 'FM depth', min: 0, max: 1, step: 0.01, fmt: pct, hint: 'how hard the modulator bends the carrier (and its feedback)' },
      { name: 'aPw',      label: 'Pulse W',  min: 0.05, max: 0.5, step: 0.005, fmt: (v) => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`, hint: 'pulse width of the bass and the chord channel: 50% is square, narrow is nasal' },
      { name: 'aDrive',   label: 'Drive',    min: 0, max: 1, step: 0.01, fmt: pct, hint: 'bass drive: saturation, a brighter filter, and at the top a crusher' },
    ]],
    ['Rhythm & space', [
      { name: 'aDrums',   label: 'Drums',    min: 0, max: 1, step: 0.01, fmt: (v) => (Math.abs(v - 0.7) < 0.005 ? 'as written' : pct(v)), hint: 'drum density: left thins the kit to its backbone, right fills the empty sixteenths' },
      { name: 'aDecay',   label: 'N·Decay',  min: 0.25, max: 2, step: 0.01, fmt: (v) => `×${v.toFixed(2)}`, hint: 'noise decay: how long every stroke of the noise channel rings' },
      { name: 'aArp',     label: 'Arp rate', min: 0, max: 6, step: 1, fmt: (v) => (hasArcade ? Arcade.ARP_NAMES[clamp(Math.round(v), 0, 6)] : String(v)), wheel: 1, hint: 'how fast the chord channel steps through each chord' },
      { name: 'aSpace',   label: 'Space',    min: 0, max: 1, step: 0.01, fmt: pct, hint: 'the hall and the echo around all four channels' },
    ]],
  ];
  const ARCADE_KNOBS = ARCADE_GROUPS.flatMap(([, list]) => list);

  const KEYMAP = { a: 0, s: 1, d: 2, f: 3, h: 4, j: 5, k: 6, ';': 7, q: 8, w: 9, e: 10, r: 11, u: 12, i: 13, o: 14, p: 15 };

  const knobs = {};
  const held = new Map();
  let scope, cube, voiceSel, modeSel, liteBox, lensBox, vowBox, arcBox, verbBox, dreamLbl, keyBtn, freezeBtn, libList;
  let engBtns = [], cubeBox, arcadeBox, chip;
  /** Each registered engine's own box of controls, by index. The arcade's is drawn up here; any other's comes from its descriptor's `ui`. */
  const engineBoxes = new Map(), ENGINE_KNOBS = [];
  const enginesToShow = () => [{ index: 0, id: 'cube', name: 'Cube' }, ...SoundEngines.list().filter((d) => !d.ready || d.ready())];

  /* ── Knob ───────────────────────────────────────────────────────────── */

  function knob(def) {
    const { name, label, min, max, step, fmt, hint, wheel = 4 } = def;
    const send = def.onSet || ((v) => Sound.set(name, v));
    let val = min, drag = null;
    const unit = Math.max(step, (max - min) / 80);

    const ring = h('div', { class: 'kb-ring' });
    const cap = h('div', { class: 'kb-cap' }, h('i'));
    const out = h('output', { class: 'kb-val' });
    const how = 'drag, wheel or arrows · Shift for fine · double-click resets';
    const baseTitle = `${label}${hint ? ' — ' + hint : ''}: ${how}`;
    const el = h('div', {
      class: 'kb', tabindex: '0', role: 'slider', 'aria-label': label,
      'aria-valuemin': min, 'aria-valuemax': max, title: baseTitle,
    }, ring, cap);
    const wrap = h('div', { class: 'kb-wrap' }, el, h('span', { class: 'kb-label' }, label), out);

    /* A mover's dress, made the first time this knob is moved and kept after. */
    let span = null, bead = null, by = null, lastDeg = NaN, lastBand = '';
    const norm = (v) => clamp((v - min) / (max - min), 0, 1);
    /** info: { letter, what, who, resting, why } or null to undress. */
    const mark = (info) => {
      if (!info) {
        wrap.classList.remove('kb-moved', 'kb-rest');
        el.title = baseTitle; el.setAttribute('aria-label', label);
        return;
      }
      if (!span) {
        span = h('div', { class: 'kb-span', 'aria-hidden': 'true' });
        bead = h('div', { class: 'kb-bead', 'aria-hidden': 'true' });
        by = h('span', { class: 'kb-by', 'aria-hidden': 'true' });
        el.append(span, bead, by);
      }
      by.textContent = info.letter;
      wrap.classList.add('kb-moved');
      wrap.classList.toggle('kb-rest', !!info.resting);
      const state = info.resting ? `${info.who}, but at rest${info.why ? ' (' + info.why + ')' : ''}` : `${info.who}: ${info.what}`;
      el.title = `${label} — ${state}. The knob sets where it rests; the bead is the value the engine is using now. ${how}`;
      el.setAttribute('aria-label', `${label}, ${info.resting ? 'mover at rest' : info.who}`);
      lastDeg = NaN; lastBand = '';
    };
    /** Where the engine has this parameter now (value units), and the span it travels in this section. One transform. */
    const move = (v, lo, hi) => {
      if (!bead) return;
      const deg = Math.round((-135 + norm(v) * 270) * 4) / 4;
      if (deg !== lastDeg) { lastDeg = deg; bead.style.transform = `rotate(${deg}deg)`; }
      const a = Math.round(norm(lo) * 270), b = Math.max(a + 2, Math.round(norm(hi) * 270)), band = a + '|' + b;
      if (band !== lastBand) {
        lastBand = band;
        span.style.background = `conic-gradient(from 225deg, transparent 0deg ${a}deg, rgba(var(--accent),.5) ${a}deg ${b}deg, transparent ${b}deg 360deg)`;
      }
    };

    const snap = (v) => clamp(Math.round((v - min) / step) * step + min, min, max);
    const paint = () => {
      const p = (val - min) / (max - min);
      ring.style.background =
        `conic-gradient(from 225deg, rgb(var(--accent)) 0deg ${p * 270}deg, rgba(var(--line),.14) ${p * 270}deg 270deg, transparent 270deg)`;
      cap.style.transform = `rotate(${-135 + p * 270}deg)`;
      out.textContent = fmt(val);
      el.setAttribute('aria-valuenow', String(val));
      el.setAttribute('aria-valuetext', fmt(val));
    };
    const commit = (v) => {
      const nv = snap(v);
      if (nv === val) return;
      val = nv; paint();
      send(val);
    };

    el.addEventListener('pointerdown', (e) => { drag = { y: e.clientY, v: val }; el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true }); });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      commit(drag.v + ((drag.y - e.clientY) / 160) * (max - min) * (e.shiftKey ? 0.2 : 1));
    });
    const endDrag = () => (drag = null);
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('wheel', (e) => { e.preventDefault(); commit(val - Math.sign(e.deltaY) * unit * (e.shiftKey ? 1 : wheel)); }, { passive: false });
    el.addEventListener('dblclick', () => { if (def.reset) return commit(def.reset()); const b = Sound.state().base; commit(b ? b[name] : min); });
    el.addEventListener('keydown', (e) => {
      const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
      if (!dir) return;
      e.preventDefault(); e.stopPropagation();
      commit(val + dir * unit * (e.shiftKey ? 0.2 : 1));
    });

    return { el: wrap, set: (v) => { val = snap(v); paint(); }, get: () => val, mark, move, min, max };
  }

  /* ── Scope: the true signal path ─────────────────────────────────────── */

  /**
   * The wave in detail.
   *   Upper two thirds  the single cycle you are hearing: a filled body, the
   *                     clean trace as a ghost, the crushed trace in accent,
   *                     the quantisation ladder when Bits is low, and the cycle
   *                     the travel is heading toward, dashed.
   *   Lower third       the 32 partials after Tilt and Density, as bars.
   *   Readout           peak, RMS, bit depth, hold, and the cube cell.
   */
    /**
   * The wavetable as a lit 3D surface, with texture.
   *
   *   • All nine layers recede into depth, each drawn from the cube column you
   *     are sitting on. Far layers are dim, the current one is lit and filled.
   *   • Ridge lines run across the layers, so the surface reads as a solid mesh
   *     rather than a stack of unrelated curves.
   *   • The travel target is drawn as a dashed ghost, so Sweep and Drift are visible.
   *   • The front edge carries the real signal: sub, drive, fold, bits and hold,
   *     with its quantisation steps shown when Bits is low.
   *   • A readout names the cell, the layer and the bit depth.
   */
    function paintScope() {
      if (!scope) return;
      const stt = Sound.state(), g = scope.getContext('2d');
      const W = scope.width, H = scope.height;
      g.clearRect(0, 0, W, H);
      if (!stt.tables || !stt.P) return;
  
      const P = stt.P, tb = stt.tables, L = renderer.pal.line, A = renderer.pal.accent;
      const NY = SoundDesign.FY, NX = SoundDesign.FX;
      const SAMP = 72;                               // samples per layer curve
      const cx = clamp(Math.round(P.wave), 0, NX - 1);
      const cyNow = clamp(Math.round(P.layer), 0, NY - 1);
  
      const frontH = 34;                             // space reserved for the signal trace
      const surfH = H - frontH - 14;
      const ox = W * 0.5, oy = surfH * 0.82;
      const sx = (W * 0.74) / SAMP, skew = W * 0.085 / NY, sy = (surfH * 0.62) / NY;
  
      // Project (sample i, layer y, height v) into the panel.
      const PX = (i, y) => ox - (SAMP * sx) / 2 + i * sx + (y - (NY - 1) / 2) * skew;
      const PY = (y, v) => oy - (y - (NY - 1) / 2) * sy - v * (sy * 1.5);
  
      // One cached curve per layer.
      const curves = [];
      for (let y = 0; y < NY; y++) curves.push(SoundDesign.waveSamples(tb.grid[y][cx], tb.grid[y][cx], 0, SAMP));
  
      // Far layers first, so nearer ones occlude them.
      for (let y = NY - 1; y >= 0; y--) {
        const w = curves[y], isNow = y === cyNow;
        const near = 1 - y / (NY - 1);
  
        if (isNow) {                                 // fill the layer you are on
          g.beginPath();
          g.moveTo(PX(0, y), PY(y, 0));
          for (let i = 0; i < SAMP; i++) g.lineTo(PX(i, y), PY(y, w[i]));
          g.lineTo(PX(SAMP - 1, y), PY(y, 0));
          g.closePath();
          g.fillStyle = rgba(A, 0.1);
          g.fill();
        }
  
        g.beginPath();
        for (let i = 0; i < SAMP; i++) {
          const x = PX(i, y), yy = PY(y, w[i]);
          i ? g.lineTo(x, yy) : g.moveTo(x, yy);
        }
        g.strokeStyle = isNow ? rgba(A, 0.95) : rgba(L, 0.08 + near * 0.2);
        g.lineWidth = isNow ? 1.6 : 1;
        g.stroke();
      }
  
      // Ridge lines across the layers: the texture of the surface.
      g.beginPath();
      for (let i = 0; i < SAMP; i += 6) {
        for (let y = 0; y < NY; y++) {
          const x = PX(i, y), yy = PY(y, curves[y][i]);
          y ? g.lineTo(x, yy) : g.moveTo(x, yy);
        }
      }
      g.strokeStyle = rgba(L, 0.12);
      g.lineWidth = 1;
      g.stroke();
  
      // Where the travel is heading, on its own layer, dashed.
      const tx = clamp(Math.round(P.wave + P.sweep * 4), 0, NX - 1);
      const ty = clamp(Math.round(P.layer + P.drift * 2.5), 0, NY - 1);
      if (tx !== cx || ty !== cyNow) {
        const tw = SoundDesign.waveSamples(tb.grid[ty][tx], tb.grid[ty][tx], 0, SAMP);
        g.setLineDash([3, 3]);
        g.beginPath();
        for (let i = 0; i < SAMP; i++) {
          const x = PX(i, ty), yy = PY(ty, tw[i]);
          i ? g.lineTo(x, yy) : g.moveTo(x, yy);
        }
        g.strokeStyle = rgba(A, 0.4);
        g.lineWidth = 1;
        g.stroke();
        g.setLineDash([]);
      }
  
      /* ── Front edge: the signal you actually hear ─────────────────────── */
      const base = surfH + 10, midY = base + frontH / 2;
      const a = tb.cell(P.wave, P.layer);
      const raw = SoundDesign.waveSamples(a, a, 0, W);
      const clean = new Float32Array(W);
      let mx = 1e-9;
      for (let i = 0; i < W; i++) {
        clean[i] = raw[i] + P.sub * 0.6 * Math.sin((Math.PI * i) / W);
        if (Math.abs(clean[i]) > mx) mx = Math.abs(clean[i]);
      }
      for (let i = 0; i < W; i++) clean[i] /= mx;
      const bits = P.grit > 0 ? P.bits : 16;
      const wet = SoundDesign.applyFx(clean, { bits, hold: P.hold, fold: P.fold, drive: P.drive, mix: P.grit });
  
      if (P.grit > 0 && bits <= 7) {                 // the quantisation ladder
        const levels = Math.pow(2, bits - 1);
        g.strokeStyle = rgba(L, 0.07);
        g.beginPath();
        for (let s = -levels; s <= levels; s++) {
          const y = midY - (s / levels) * (frontH * 0.45);
          g.moveTo(0, y); g.lineTo(W, y);
        }
        g.stroke();
      }
      g.strokeStyle = rgba(L, 0.14);
      g.beginPath(); g.moveTo(0, midY); g.lineTo(W, midY); g.stroke();
  
      const trace = (arr, style, width) => {
        g.beginPath();
        for (let i = 0; i < W; i++) {
          const y = midY - arr[i] * frontH * 0.45;
          i ? g.lineTo(i, y) : g.moveTo(i, y);
        }
        g.strokeStyle = style;
        g.lineWidth = width;
        g.stroke();
      };
      trace(clean, rgba(L, 0.28), 1);
      trace(wet, rgba(A, 0.95), 1.4);
  
      g.font = `10px ${SERIF}`;
      g.textAlign = 'left';
      g.fillStyle = rgba(L, 0.55);
      g.fillText(`cell ${cx},${cyNow} · ${SoundDesign.LAYER_NAMES[cyNow]}`, 4, 11);
      g.textAlign = 'right';
      g.fillText(`${bits}-bit /${Math.round(P.hold)} · tilt ${(P.tilt ?? 0).toFixed(2)} · dens ${(P.density ?? 1).toFixed(2)}`, W - 4, 11);
    }

  /* ── Cube map: 9 × 5 cells, current position and travel vector ──────── */

  /** The cube map: 13 × 9 cells, the current cell, the travel vector, and the layer's name. */
  function paintCube() {
    if (!cube) return;
    const st = Sound.state(), g = cube.getContext('2d');
    const W = cube.width, H = cube.height, NX = SoundDesign.FX, NY = SoundDesign.FY;
    const px = (x) => 8 + (x / (NX - 1)) * (W - 16);
    const py = (y) => H - 8 - (y / (NY - 1)) * (H - 16);
    g.clearRect(0, 0, W, H);
    if (!st.P) return;
    const P = st.P;

    g.fillStyle = rgba(renderer.pal.line, 0.2);
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) g.fillRect(px(x) - 1, py(y) - 1, 2, 2);

    const x0 = clamp(P.wave, 0, NX - 1), y0 = clamp(P.layer, 0, NY - 1);
    const x1 = clamp(x0 + P.sweep * 4, 0, NX - 1), y1 = clamp(y0 + P.drift * 2.5, 0, NY - 1);
    g.strokeStyle = rgba(renderer.pal.accent, 0.55);
    g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(px(x0), py(y0)); g.lineTo(px(x1), py(y1)); g.stroke();
    g.fillStyle = rgba(renderer.pal.accent, 0.95);
    g.beginPath(); g.arc(px(x0), py(y0), 3, 0, TAU); g.fill();
    g.fillStyle = rgba(renderer.pal.accent, 0.4);
    g.beginPath(); g.arc(px(x1), py(y1), 2, 0, TAU); g.fill();

    g.font = `italic 10px ${SERIF}`;
    g.textAlign = 'left';
    g.fillStyle = rgba(renderer.pal.line, 0.6);
    g.fillText(SoundDesign.LAYER_NAMES[Math.round(y0)] || '', 6, 10);
  }

  /* ── The arcade's channels, drawn: what each of the four is making now ── */

  /**
   * Four lanes, one per channel, each a picture of its own wave as the macros set it:
   *   FM      a cycle of the lead, bent by its depth and opened by its brightness
   *   PULSE   the bass's pulse at its width, rounded off and pushed by its drive
   *   NOISE   a stroke of the shift register, its stepped volume dying as Noise decay says
   *   ARP     a chord stepped through at the arpeggio rate, over one beat
   */
  function paintChip() {
    if (!chip || !hasArcade) return;
    const st = Sound.state(), g = chip.getContext('2d'), W = chip.width, H = chip.height;
    g.clearRect(0, 0, W, H);
    if (!st.P) return;
    const A = Arcade.params(st.P), L = renderer.pal.line, Ac = renderer.pal.accent;
    const lanes = ['FM lead', 'pulse bass', 'noise', 'arpeggio'], lh = H / 4, x0 = 64, w = W - x0 - 6, N = 140;
    g.font = `10px ${SERIF}`; g.textAlign = 'left';
    lanes.forEach((name, k) => {
      const mid = lh * k + lh / 2, amp = lh * 0.36;
      g.fillStyle = rgba(L, 0.55); g.fillText(`${k + 1} · ${name}`, 4, mid + 3);
      g.strokeStyle = rgba(L, 0.1); g.beginPath(); g.moveTo(x0, mid); g.lineTo(x0 + w, mid); g.stroke();
      const ys = new Float32Array(N);
      if (k === 0) {
        const I = (0.06 + 0.84 * A.fm) * (0.35 + 1.3 * A.bright) * 6.28;
        for (let i = 0; i < N; i++) { const t = (i / N) * 2; ys[i] = Math.sin(TAU * t + I * Math.sin(TAU * t)); }
      } else if (k === 1) {
        const pre = 0.6 + 4.4 * A.drive;
        for (let i = 0; i < N; i++) { const t = ((i / N) * 3) % 1; ys[i] = Math.tanh((t < A.pw ? 1 : -1) * pre) / Math.tanh(pre); }
      } else if (k === 2) {
        let r = 0x5a5a, out = 1;
        const tau = 0.25 * A.decay;
        for (let i = 0; i < N; i++) {
          if (i % 2 === 0) { const bit = (r ^ (r >> 1)) & 1; r = (r >> 1) | (bit << 14); out = r & 1 ? 1 : -1; }
          const e = Math.floor(Math.exp(-(i / N) / tau) * 15 + 0.5) / 15;
          ys[i] = out * e;
        }
      } else {
        const steps = A.rate, seq = [0, 0.45, 0.8, 0.45];
        for (let i = 0; i < N; i++) { const j = Math.floor((i / N) * steps); ys[i] = (seq[j % (A.complex > 0.65 ? 4 : 3)] * 2 - 0.8) * 0.9; }
      }
      g.beginPath();
      for (let i = 0; i < N; i++) { const x = x0 + (i / (N - 1)) * w, y = mid - ys[i] * amp; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.strokeStyle = rgba(Ac, 0.9); g.lineWidth = 1.3; g.stroke();
    });
  }

  /** Show the controls of the engine that is playing, and only those. */
  function showEngine() {
    const on = Sound.engine;
    if (cubeBox) cubeBox.hidden = on !== 0;
    for (const [i, box] of engineBoxes) box.hidden = i !== on;
    engBtns.forEach((b) => { const onIt = +b.dataset.engine === on; b.setAttribute('aria-pressed', String(onIt)); b.classList.toggle('on', onIt); });
  }

  /* ── Refresh ─────────────────────────────────────────────────────────── */

  let raf = 0;

  /** Drag on the cube map to move through it. Moves are coalesced to one update per frame. */
  function attachCube(c) {
    let down = false, raf = 0, pt = null;
    const flush = () => {
      raf = 0;
      if (pt) Sound.setMany({ wave: +pt.x.toFixed(2), layer: +pt.y.toFixed(2) });
    };
    const read = (e) => {
      const r = c.getBoundingClientRect(), W = c.width, H = c.height;
      const nx = ((e.clientX - r.left) / r.width) * W, ny = ((e.clientY - r.top) / r.height) * H;
      pt = {
        x: clamp(((nx - 8) / (W - 16)) * (SoundDesign.FX - 1), 0, SoundDesign.FX - 1),
        y: clamp((1 - (ny - 8) / (H - 16)) * (SoundDesign.FY - 1), 0, SoundDesign.FY - 1),
      };
      if (!raf) raf = requestAnimationFrame(flush);
    };
    c.style.cursor = 'crosshair';
    c.addEventListener('pointerdown', (e) => { down = true; c.setPointerCapture(e.pointerId); read(e); });
    c.addEventListener('pointermove', (e) => { if (down) read(e); });
    const up = () => { down = false; };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!voiceSel) return;
      const st = Sound.state();
      for (const d of KNOBS.concat(DRUM_KNOBS, DRUM_FX_KNOBS, ARCADE_KNOBS, ENGINE_KNOBS)) {
        if (d.name === 'tempo') continue;
        if (knobs[d.name]) knobs[d.name].set(st.P && st.P[d.name] != null ? st.P[d.name] : d.idle ?? d.min);
      }
      if (knobs.tempo) knobs.tempo.set(bpmNow());
      showEngine();
      voiceSel.input.value = st.P ? st.P.voice : 'auto';
      modeSel.input.value = Sound.mode;
      liteBox.input.checked = Sound.lite;
      lensBox.input.checked = Sound.lensWave;
      vowBox.input.checked = Sound.vowelMemoryOn;
      arcBox.input.checked = Sound.arcOn;
      verbBox.input.checked = Sound.sigilVerbOn;
      keyBtn.textContent = `Keys: ${Sound.keysOn ? 'on' : 'off'}`;
      freezeBtn.textContent = Sound.frozen ? 'Unfreeze' : 'Freeze';
      freezeBtn.setAttribute('aria-pressed', String(Sound.frozen));
      dreamLbl.textContent = app.sigil && st.tables
        ? `dream ${st.variant} · ${st.tables.D.mult}×+${st.tables.D.off}`
        : 'cast to dream';
      const playing = SoundEngines.get(Sound.engine);
      if (!playing) { paintScope(); paintCube(); }
      else if (playing.id === 'arcade') paintChip();
      else if (playing.ui && playing.ui.paint) { const box = engineBoxes.get(playing.index), cv = box && box.querySelector('canvas'); if (cv) playing.ui.paint(cv, Sound.state()); }
    });
  }

  function toggleKeys(force) {
    const on = Sound.toggleKeys(force);
    if (!on) { held.forEach((v) => v.release()); held.clear(); }
    toast(on ? 'Keys play the sigil: A S D F H J K ; and Q–P' : 'Keys off', true);
  }
  function toggleFreeze() {
    toast(Sound.toggleFreeze() ? 'Wavetable frozen' : 'Wavetable moving again', true);
  }
  function copy(text) {
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Patch code copied', true));
    else prompt('Copy the patch code', text);
  }

  function renderLibrary() {
    if (!libList) return;
    libList.innerHTML = '';
    const items = Sound.library();
    if (!items.length) libList.append(UI.note('No saved patches yet. Tune a sound, then save it. Patches carry tuning only, never words.'));
    items.forEach((it, i) => libList.append(h('div', { class: 'lib-row' },
      h('span', { class: 'lib-name' }, it.name),
      UI.button('Apply', () => { Sound.applyLibrary(i); toast(`“${it.name}” applied`, true); }),
      UI.button('×', () => { Sound.removeLibrary(i); renderLibrary(); }, { class: 'sm ghost', 'aria-label': `Delete ${it.name}` }))));
  }

  /* ── Panel ──────────────────────────────────────────────────────────── */

  UI.css(`
    .kb-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px 6px;margin:10px 0}
    .kb-wrap{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:10px;user-select:none}
    .kb{position:relative;width:44px;height:44px;border-radius:50%;cursor:ns-resize;touch-action:none;outline:none}
    .kb:focus-visible{box-shadow:0 0 0 1px rgba(var(--accent),.7)}
    .kb-ring{position:absolute;inset:0;border-radius:50%;-webkit-mask:radial-gradient(circle,transparent 60%,#000 63%);mask:radial-gradient(circle,transparent 60%,#000 63%)}
    .kb-cap{position:absolute;inset:8px;border-radius:50%;background:rgba(var(--line),.05);border:1px solid rgba(var(--line),.18)}
    .kb-cap i{position:absolute;left:50%;top:3px;width:1.5px;height:9px;margin-left:-.75px;background:rgb(var(--accent))}
    .kb-label{opacity:.6;letter-spacing:.08em;text-transform:uppercase}
    .kb-val{font-variant-numeric:tabular-nums;opacity:.55}
    .kb-span,.kb-bead{position:absolute;inset:-6px;border-radius:50%;pointer-events:none;display:none}
    .kb-span{-webkit-mask:radial-gradient(circle closest-side,transparent 85%,#000 88%,#000 96%,transparent 99%);mask:radial-gradient(circle closest-side,transparent 85%,#000 88%,#000 96%,transparent 99%)}
    .kb-bead::after{content:'';position:absolute;left:50%;top:-.5px;width:5px;height:5px;margin-left:-2.5px;border-radius:50%;background:rgb(var(--accent));box-shadow:0 0 7px rgba(var(--accent),.95)}
    .kb-by{position:absolute;right:-9px;top:-9px;font-size:11px;font-style:italic;line-height:1;color:rgb(var(--accent));display:none;pointer-events:none;text-transform:none;letter-spacing:0}
    .kb-moved .kb-span,.kb-moved .kb-bead,.kb-moved .kb-by{display:block}
    .kb-moved .kb-label{opacity:.85;color:rgb(var(--accent))}
    .kb-rest .kb-span,.kb-rest .kb-bead{display:none}.kb-rest .kb-by{opacity:.4}.kb-rest .kb-label{opacity:.6;color:inherit}
    .kb-wrap.kb-flash .kb{animation:kbflash 1.2s ease-out}
    @keyframes kbflash{0%{box-shadow:0 0 0 0 rgba(var(--accent),.9)}100%{box-shadow:0 0 0 14px rgba(var(--accent),0)}}
    .snd-scope{width:100%;height:168px;display:block;margin:6px 0 2px}
    .snd-cube{width:100%;height:84px;display:block;margin:0 0 6px;opacity:.9}
    .dream{align-items:center}
    .dream-lbl{font-style:italic;opacity:.7;font-size:12.5px;min-width:8em;text-align:center}
    .lib-row{display:flex;align-items:center;gap:6px;padding:4px 0;border-bottom:1px solid rgba(var(--line),.06)}
    .lib-name{flex:1;font-style:italic}
    .snd-h{font-size:10.5px;letter-spacing:.3em;text-transform:uppercase;opacity:.6;margin:16px 0 4px}
    .snd-eng{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:2px 0 8px}
    .snd-eng button{padding:7px 0;letter-spacing:.12em;text-transform:uppercase;font-size:11px}
    .snd-eng button.on{border-color:rgb(var(--accent));color:rgb(var(--accent));box-shadow:inset 0 0 0 1px rgba(var(--accent),.35)}
    .snd-chip{width:100%;height:120px;display:block;margin:6px 0 2px}`);

  UI.section({ id: 'sound', title: 'Sound & Patch', order: 12, build(el) {
    const mk = (list) => h('div', { class: 'kb-grid' }, list.map((d) => { const k = knob(d); knobs[d.name] = k; return k.el; }));
    engBtns = enginesToShow().map((E) => UI.button(E.name, () => {
      if (!app.sigil) { toast('Cast a sigil first', true); return; }
      Sound.setEngine(E.index ? E.id : 0);
      if (typeof renderMeta === 'function' && app.song) renderMeta();
      toast(E.index === 0 ? 'Cube: the sigil’s own wavetable voices' : E.id === 'arcade' ? 'Arcade: four channels play every part' : `${E.name}: ${E.blurb || 'a sound engine of its own'}`, true);
      UI.announce(`${E.name} sound engine`);
    }, { 'data-engine': String(E.index), 'aria-pressed': 'false', title: E.index === 0 ? 'The sigil’s wavetable cube, its voices and the palette' : E.blurb || E.name }));
    chip = h('canvas', { class: 'snd-chip', width: 280, height: 120, 'aria-hidden': 'true' });
    arcadeBox = h('div', { class: 'snd-arcade', hidden: true },
      UI.note('A four-channel machine plays every part, the kit included: an FM lead (lead, second voice, choir, bells), a pulse bass (bass, drone), a noise channel (every drum) and a chord channel that arpeggiates each chord. These macros are shared by all four.'),
      chip,
      ...ARCADE_GROUPS.flatMap(([title, list]) => [h('div', { class: 'snd-h' }, title), mk(list)]),
      h('div', { class: 'sgrow' },
        UI.button('Shuffle', () => Sound.mutate(true), { title: 'Nudge the arcade’s macros' }),
        UI.button('Reset macros', () => Sound.reset(true), { title: 'Back to this sigil’s own arcade sound' })));
    if (SoundEngines.get('arcade')) engineBoxes.set(SoundEngines.get('arcade').index, arcadeBox);
    // Every other engine's controls are drawn from its descriptor: knobs for its macros, and a canvas if it paints one.
    const otherBoxes = SoundEngines.list().filter((d) => d.id !== 'arcade').map((d) => {
      const groups = (d.ui && d.ui.groups) || [];
      for (const [, list] of groups) ENGINE_KNOBS.push(...list);
      const box = h('div', { class: 'snd-arcade', hidden: true },
        UI.note(d.blurb || d.name),
        ...(d.ui && d.ui.paint ? [h('canvas', { class: 'snd-chip', width: 280, height: 120, 'aria-hidden': 'true' })] : []),
        ...groups.flatMap(([title, list]) => [h('div', { class: 'snd-h' }, title), mk(list)]),
        h('div', { class: 'sgrow' },
          UI.button('Shuffle', () => Sound.mutate(true), { title: `Nudge ${d.name}’s macros` }),
          UI.button('Reset macros', () => Sound.reset(true), { title: `Back to this sigil’s own ${d.name} sound` })));
      engineBoxes.set(d.index, box);
      return box;
    });
    const grid = mk(KNOBS);
    const drumGrid = mk(DRUM_KNOBS);
    const drumFxGrid = mk(DRUM_FX_KNOBS);
    scope = h('canvas', { class: 'snd-scope', width: 280, height: 168, 'aria-hidden': 'true' });
    cube = h('canvas', { class: 'snd-cube', width: 280, height: 46, 'aria-hidden': 'true' });

    attachCube(cube);

    modeSel = UI.select({ label: 'Engine', value: Sound.mode,
      options: [['sigil', 'Sigil · cube & vox'], ['legacy', 'Legacy · original voices']],
      onChange: (v) => Sound.setMode(v) });
    voiceSel = UI.select({ label: 'Lead voice', value: 'auto',
    options: [['auto', 'Auto · per timbre'], ['wave', 'Wavetable'], ['vox', 'Vox · formant'],
    ['fm', 'FM'], ['bow', 'Bow'], ['bell', 'Bell']],
      onChange: (v) => Sound.set('voice', v) });
    liteBox = UI.check({ label: 'Lite mode (fewer oscillators, simpler visuals)', checked: Sound.lite, onChange: (v) => Sound.setLite(v) });
    lensBox = UI.check({ label: 'Live Lens also sweeps the wavetable', checked: Sound.lensWave, onChange: (v) => Sound.setLensWave(v) });
    vowBox = UI.check({ label: 'Sing the vowels you struck out (this device only)', checked: Sound.vowelMemoryOn, onChange: (v) => Sound.setVowelMemory(v) });
    arcBox = UI.check({ label: 'Sound arc: the timbre follows the rite', checked: Sound.arcOn, onChange: (v) => Sound.setArc(v) });
    verbBox = UI.check({ label: 'Reverb built from the sigil’s own strokes', checked: Sound.sigilVerbOn, onChange: (v) => Sound.setSigilVerb(v) });

    dreamLbl = h('output', { class: 'dream-lbl' });
    keyBtn = UI.button('Keys: off', () => toggleKeys(), { title: 'Play the sigil from the keyboard (X)' });
    freezeBtn = UI.button('Freeze', toggleFreeze, { title: 'Pin the wavetable position (V)', 'aria-pressed': 'false' });
    libList = h('div', { class: 'lib' });
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none', onchange: () => importFile(fileIn) });

    cubeBox = h('div', { class: 'snd-cube-box' },
      UI.note('The sigil is a cube: across is the path drawn letter by letter, up is its spectral character, and every note travels through it.'),
      ...(typeof Palette === 'undefined' ? [] : [h('p', { class: 'tool-note' }, 'These knobs shape whoever plays: the cube’s voices, and every instrument of the ',
        h('button', { type: 'button', class: 'rx-link', onclick: () => UI.open('palette') }, 'Palette'), ' too (brightness, width, air, body, sub, motion).')]),
      scope,
      cube,
      grid,
      UI.note('A knob wearing a letter is being moved by that letter, in time: the band is how far it travels, the bead is where it is now. The knob still sets where it rests. Steer this in Motion.'),
      h('div', { class: 'snd-h' }, 'Drums · tone & texture'),
      drumGrid,
      h('div', { class: 'snd-h' }, 'Drums · their own FX'),
      UI.note('A chain for the kit alone, in this order: drive, punch and body, crusher, filter; then smash, room and echo beside the dry hit. Each sigil is dealt its own; the Drum Engine panel can bypass it.'),
      drumFxGrid,
      h('div', { class: 'sgrow dream' },
        UI.button('◀ dream', () => Sound.dream(-1)), dreamLbl, UI.button('dream ▶', () => Sound.dream(1))),
      h('div', { class: 'sgrow' },
        UI.button('Mutate', () => Sound.mutate()), freezeBtn, UI.button('Reset knobs', () => Sound.reset())),
      modeSel, voiceSel, liteBox, lensBox, vowBox, arcBox, verbBox);

    el.append(
      h('div', { class: 'snd-h', style: 'margin-top:4px' }, 'Sound engine'),
      h('div', { class: 'snd-eng', role: 'group', 'aria-label': 'Sound engine' }, engBtns),
      cubeBox, arcadeBox, ...otherBoxes,
      h('div', { class: 'sgrow' }, keyBtn, UI.button('Copy patch code', () => copy(Sound.code()))),
      h('div', { class: 'snd-h' }, 'Patch library'),
      h('div', { class: 'sgrow' },
        UI.button('Save as…', () => {
          const name = prompt('Name this patch', `patch ${Sound.library().length + 1}`);
          if (name) { Sound.save(name); renderLibrary(); toast(`saved “${name}”`, true); }
        }),
        UI.button('Export', () => download(new Blob([JSON.stringify({ sigilSounds: 2, patches: Sound.library() }, null, 1)], { type: 'application/json' }), 'sigil-patches.json')),
        UI.button('Import', () => fileIn.click())),
      libList, fileIn);

    renderLibrary();
    refresh();
  } });

  async function importFile(input) {
    const f = input.files[0];
    input.value = '';
    if (!f) return;
    try {
      const n = Sound.importLibrary(JSON.parse(await f.text()));
      renderLibrary();
      toast(`${n} patch${n === 1 ? '' : 'es'} imported`, true);
    } catch { toast('That file is not a patch library', true); }
  }

  Sound.subscribe(refresh);
  Hooks.on('cast', refresh);
  Hooks.on('song', refresh);
  // the transport's tempo can be moved elsewhere (Mixer & Tempo, tap): the HUD's line is redrawn when it is, and so is the Tempo knob
  Hooks.on('meta', () => { if (knobs.tempo && arcadeBox && !arcadeBox.hidden) knobs.tempo.set(bpmNow()); });
  UI.whenReady(refresh);

  /* ── Keyboard ───────────────────────────────────────────────────────── */

  UI.key('x', 'Play the sigil from the keyboard', () => toggleKeys(), { group: 'Sound', display: 'X' });
  UI.key('v', 'Freeze / unfreeze the wavetable', toggleFreeze, { group: 'Sound', display: 'V' });
  UI.key(Object.keys(KEYMAP), 'Play scale degrees (keys on)', null, { group: 'Sound', display: 'A S D F H J K ; · Q–P' });

  const typing = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

  document.addEventListener('keydown', (e) => {
    if (!Sound.keysOn || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const k = e.key.toLowerCase();
    if (!Object.hasOwn(KEYMAP, k) || held.has(k) || !app.song) return;
    e.preventDefault();
    const deg = KEYMAP[k];
    const v = Sound.noteOn({ midi: degToMidi(deg, app.song.leadBase, app.song.scale), deg, vel: 0.8 });
    if (v) held.set(k, v);
  });
  document.addEventListener('keyup', (e) => {
    const v = held.get(e.key.toLowerCase());
    if (v) { v.release(); held.delete(e.key.toLowerCase()); }
  });

  /* ── Click a HUD letter to sound its node ───────────────────────────── */

  document.getElementById('letters').addEventListener('click', (e) => {
    const el = e.target.closest('span');
    if (!el || !app.song) return;
    if (el.classList.contains('sep') || el.classList.contains('p1') || el.classList.contains('p2')) return;
    const i = [...el.parentElement.children].indexOf(el);
    if (i < 0 || i >= app.song.chimes.length) return;
    const v = Sound.noteOn({ midi: app.song.chimes[i], deg: i, vel: 0.85 });
    if (v) setTimeout(() => v.release(), 650);
  });

  /* ── Movers (driven by m19; the knobs are this module's, so the dressing is done here) ── */

  /** Dress (or, with null, undress) the knob a mover has hold of. Unknown names are ignored. */
  function mark(name, info) { if (knobs[name]) knobs[name].mark(info); }
  /** Put a mover's bead at `v` (the knob's own units) and its band across lo…hi. */
  function bead(name, v, lo, hi) { if (knobs[name]) knobs[name].move(v, lo, hi); }
  /** True while the knobs can actually be seen: the drawer open, this panel open. Beads need not move otherwise. */
  function visible() {
    const d = document.getElementById('tool-sound'), dr = document.getElementById('drawer');
    return !!(d && d.open && dr && dr.classList.contains('open'));
  }
  /** Bring a knob into view and let it be seen: open the panel, scroll, focus, one ring of light. */
  function show(name) {
    const k = knobs[name];
    if (!k) return;
    UI.open('sound');
    setTimeout(() => {
      k.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      k.el.querySelector('.kb').focus({ preventScroll: true });
      k.el.classList.remove('kb-flash'); void k.el.offsetWidth; k.el.classList.add('kb-flash');
    }, 120);
  }

  return { refresh, knobs, mark, bead, visible, show };
})();

window.SoundUI = SoundUI;
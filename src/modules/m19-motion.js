'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   m19 · MOTION — the movers, shown and steered
   --------------------------------------------------------------------------
   WHERE THINGS LIVE
     who moves what   src/core/05d-motion.js   the deal and the baked curves (pure)
     the moving       src/dsp/sigil-dsp.js     §2b/§5c: the core lays the lanes over the patch
     the one table    src/core/06b-compiler.js sent to the worklet AND put in every render job
     THIS FILE        shows it, and steers it: nothing here makes a sound.

   WHAT IS SHOWN, and why it can be trusted
     Every bead, meter and ray is drawn from engine.motionNow(), which runs the
     core's own functions on the core's own table at the AUDIBLE beat and pass,
     and is laid over the core's own section row (engine.sections) by the
     core's own rule (SigilDSP.autoApply). So a bead is at the value the engine
     is using, the Sound arc included; it is not a sketch of it. There is no
     second model of the automation to drift out of step.
       knobs   m12 dresses the knob a letter has hold of: its letter, the band
               it travels this pass, and a bead travelling it (SoundUI.mark/bead).
               With the arcade playing, the movers are its own (05d ARCADE_PARAMS)
               and it is the arcade's macro knobs that are dressed
       panel   one row per mover: the letter, what it moves and how, a meter,
               and a switch to hold it still
       wheel   each moving letter kindled, with its fate: the line of what its mover is
               about to do, read ahead from the table (Vision.fate, 05n)

   EVOLUTIONS. Each pass after the first plays another set of movers (05d
   evolutions(), chosen by the core's own SigilDSP.autoSetOf): the same letters,
   taking hold of other things or the same over other ranges. Everything here
   shows the set the AUDIBLE pass plays (engine.moverSet), so the rows, the
   knobs and the rays change with it as each pass begins.

   WHAT IS STEERED (all five are patch fields, so they are saved per sigil,
   travel in a shared link, and apply identically to a render)
     motion   how far the movers move (0 = nothing moves)
     evolve   how much each pass of the rite differs from the one before, on
              the stage and across the passes of a render alike
     mEvo     whether Evolution reaches the movers (1, the default: each pass
              gives the letters other things to move; 0: they move as written)
     mVar     which deal of movers (0 = the sigil's own)
     mMute    which movers (letters) are held still, in every set
   ══════════════════════════════════════════════════════════════════════════ */

const MotionPanel = (() => {
  'use strict';
  const { h } = UI;
  const hasSound = typeof Sound !== 'undefined', hasKnobs = typeof SoundUI !== 'undefined' && !!SoundUI.mark;

  const S = { rays: true, ...Prefs.get('motion', {}) };
  const save = () => Prefs.set('motion', S);

  /** The engine, if it is playing the current song and holds a lane table. */
  const live = () => {
    const e = app.engine;
    return e && e.auto && app.song && e.song === app.song && app.mode === 'playing' ? e : null;
  };
  const patch = () => (hasSound ? Sound.state().P : null);
  const reduced = () => typeof Access !== 'undefined' && Access.reduced && Access.reduced();

  /* ── What the movers are doing, this pass ────────────────────────────── */

  const st = { key: '', who: '', pass: -1, si: -1, set: 0, jb: 0, meta: [], sig: '', span: [], rest: [], marked: new Set(), now: null };
  const { AU, ASTRIDE, PSTRIDE } = SigilDSP;

  /** The resting value of mover j's column (in the set whose first lane is jb) in section si: what the engine's own table holds. */
  const baseOf = (eng, jb, j, si) => eng.sections[si * PSTRIDE + (eng.auto.lanes[(jb + j) * ASTRIDE + AU.COL] | 0)];

  /**
   * The span each mover travels in this pass and this section, as VALUES of its column: found by
   * walking its curve across the section with the core's own reader and the core's own rule for
   * laying it over the resting value. Redone only when the pass, the section or an amount changes.
   */
  function spans(eng, pass, si) {
    const a = eng.auto, T = new Float64Array(3), out = [], sec = app.song.sections[si];
    const { jb, meta, evolve, reach } = eng.moverSet(pass);
    const g0 = Math.max(0, Math.floor(sec.start / a.step)), g1 = Math.min(a.len - 1, Math.ceil(sec.end / a.step));
    for (let j = 0; j < a.n; j++) {
      const ln = meta[j], base = baseOf(eng, jb, j, si);
      SigilDSP.autoPass(a.lanes, jb + j, pass, eng.params.motion ?? 1, evolve, T);
      T[0] *= reach;                                  // (the ledger's reach this pass, as the core lays it on)
      let lo = base, hi = base;
      if (T[0] !== 0 || T[2] !== 0) {
        lo = Infinity; hi = -Infinity;
        for (let g = g0; g <= g1; g++) {
          const c = T[0] !== 0 ? SigilDSP.autoCurve(a.curves, a.len, a.step, jb + j, g * a.step, T[1]) : 0;
          const v = SigilDSP.autoApply(base, c * T[0] + T[2], ln.lo, ln.hi);
          if (v < lo) lo = v; if (v > hi) hi = v;
        }
      }
      out.push({ lo, hi, base, depth: T[0], shift: T[2] });
    }
    return out;
  }

  /** Why a mover is not moving just now, or '' if it is. */
  function restingWhy(ln, sp) {
    if (ln.resting) return ln.why;
    if (ln.gate && sp && sp.base === 0) return `${ln.label} is off in this patch`;
    if (sp && sp.depth === 0 && sp.shift === 0) {
      const P = patch();
      return ln.latent ? (P && P.mEvo === 0 ? 'asleep: the movers are not evolving' : 'asleep: it wakes as the rite repeats') : 'Motion is at zero';
    }
    return '';
  }

  /** Bring every view in line with the table, the pass, the section and the amounts. Cheap; called on change, not per frame. */
  function sync(force) {
    const eng = live();
    if (!eng || !eng.sections) {
      if (st.key) { undress(); st.key = ''; st.who = ''; st.sig = ''; st.pass = -1; st.si = -1; st.now = null; renderRows(); showPass(); renderMeta(); }
      return;
    }
    const pass = eng.passNow(), si = sectionIndexAt(app.song, eng.beatNow()), ms = eng.moverSet(pass);
    // The section table is resent on every knob move, so its values for this section are part of the signature.
    const sig = `${eng.auto.key}|${pass}|${si}|${eng.params.motion}|${eng.params.evolve}|${ms.set}|${ms.meta.map((_, j) => baseOf(eng, ms.jb, j, si)).join(',')}`;
    if (!force && sig === st.sig) return;
    // The rows are rebuilt only when the movers themselves are different ones (a new sigil or deal, or a pass that
    // plays another set). Holding one still changes the table but not who is in it, and must not take the focus away.
    const who = ms.meta.map((l) => l.name + l.letter).join(' ');
    const newSong = eng.auto.key.split('|')[0] !== st.key.split('|')[0];
    const newTable = who !== st.who, newPass = pass !== st.pass && st.pass >= 0 && !newSong;
    const before = st.meta;
    st.key = eng.auto.key; st.who = who; st.sig = sig; st.pass = pass; st.si = si; st.set = ms.set; st.jb = ms.jb; st.meta = ms.meta;
    st.span = spans(eng, pass, si);
    st.rest = st.meta.map((ln, j) => restingWhy(ln, st.span[j]));

    if (hasKnobs) {
      const names = new Set(st.meta.map((l) => l.name));
      for (const nm of st.marked) if (!names.has(nm)) SoundUI.mark(nm, null);
      st.marked = names;
      st.meta.forEach((ln, j) => {
        const d = Motion.describe(ln), why = st.rest[j];
        SoundUI.mark(ln.name, { letter: ln.letter, what: d.what, who: d.who, resting: !!why, why });
      });
    }
    if (newTable) renderRows(); else updateRows();
    showPass();
    if (newPass) {
      renderMeta();
      // what the letters have taken hold of this time round, if it is not what they had
      const took = st.meta.filter((l, j) => !l.latent && before[j] && before[j].name !== l.name).map((l) => `${l.letter} takes ${l.label}`);
      UI.announce((pass > 0 ? `The rite begins again: pass ${pass + 1}.` : 'The rite begins again.') + (took.length ? ` ${took.join(', ')}.` : ''));
    }
  }

  function undress() {
    if (hasKnobs) for (const nm of st.marked) SoundUI.mark(nm, null);
    st.marked = new Set();
  }

  /* ── Every frame: read the movers once, and move what can be seen ────── */

  let det = null, rows = [], passLbl = null, listEl = null, varLbl = null, varInfo = null;
  let motionRow = null, prevBtn = null, nextBtn = null, freeBtn = null, raysBox = null;

  const panelOpen = () => {
    const dr = document.getElementById('drawer');
    return !!(det && det.open && dr && dr.classList.contains('open'));
  };

  Hooks.on('frame', (F) => {
    const eng = live();
    if (!eng || !eng.sections) { if (st.key) sync(); return; }
    if (eng.passNow() !== st.pass || eng.auto.key !== st.key || sectionIndexAt(app.song, F.beat) !== st.si) sync();
    st.now = eng.motionNow();                       // one reading per frame, shared by the knobs, the rows and the wheel
    const still = reduced(), knobs = hasKnobs && SoundUI.visible(), list = panelOpen();
    const meta = st.meta;
    for (let j = 0; j < meta.length; j++) {
      const ln = meta[j], sp = st.span[j], m = st.now[j];
      if (!sp || !m) continue;
      // Where the engine has this column now. A listener who has asked for less motion is shown the
      // span, and the bead at rest in the middle of it.
      const v = still ? (sp.lo + sp.hi) / 2 : SigilDSP.autoApply(sp.base, m.off, ln.lo, ln.hi), w = sp.hi - sp.lo;
      m.value = v;
      m.u = w > 1e-9 ? clamp((v - sp.lo) / w, 0, 1) : 0.5;     // how far along its travel, 0…1
      // (in the knob's own units: the arcade's Space is held in the section row as the echo it sends)
      if (knobs) SoundUI.bead(ln.name, Motion.toKnob(ln, v), Motion.toKnob(ln, sp.lo), Motion.toKnob(ln, sp.hi));
      if (list && rows[j]) {
        const px = Math.round(m.u * 480) / 10;
        if (rows[j].px !== px) { rows[j].px = px; rows[j].bead.style.transform = `translateX(${px}px)`; }
      }
    }
  });

  /* ── The wheel: each moving letter, and its fate ──────────────────────── */

  // How far ahead a fate line reads, in beats, and how finely. A breath is eight beats, a phrase sixteen.
  const FATE_SPAN = 12, FATE_N = 37, fateX = new Float32Array(FATE_N), fatePts = new Float32Array(FATE_N * 2);

  /**
   * A letter's fate line. The table is written before the rite is sung, so the wheel can show what has not happened yet: each
   * moving letter grows a line, and the line is that mover's own curve over the next twelve beats (Vision.fate: the core's
   * functions, on the core's table). Its bends travel in toward the letter and arrive when the sound does. If the rite
   * comes round within the span the line goes on into the next pass, and a small ring marks where.
   *   flow    one long smooth line               air     a stream of beads, larger where it stands far from rest
   *   body    a ribbon, swelling and thinning    strike  hard steps, a barb at each jump
   */
  function drawFate(r, g, F, s, turn, lines, fr, label) {
    const A = r.pal.accent, c = rgba;
    const e = s.e, tip = 0.5, th0 = s.theta, spiral = s.hand * 0.2, cx = F.cx, cy = F.cy, R = F.R;
    for (let i = 0; i < FATE_N; i++) {
      const q = i / (FATE_N - 1);
      const rad = R * (1.225 + tip * Math.pow(q, 0.9));
      // the root stays on the letter; further out the reading has more room to swing
      const th = th0 + spiral * q + fateX[i] * (0.05 + 0.1 * q) * Math.min(1, q * 7);
      fatePts[2 * i] = cx + Math.sin(th) * rad;
      fatePts[2 * i + 1] = cy - Math.cos(th) * rad;
    }
    const alpha = 0.42 + 0.58 * e, seg = (a, b, al, w) => {
      const pts = [];
      for (let i = a; i <= b; i++) pts.push(fatePts[2 * i], fatePts[2 * i + 1]);
      r.strokeGlow(pts, A, al, w);
    };
    const third = (FATE_N - 1) >> 1;
    if (s.f === 0) {                 // flow
      seg(0, third, alpha, 1.5); seg(third, FATE_N - 1, alpha * 0.45, 1.05);
    } else if (s.f === 1) {          // air
      g.fillStyle = c(A, alpha);
      for (let i = 1; i < FATE_N; i += 1) {
        const q = i / (FATE_N - 1), sz = (0.7 + 2.3 * Math.min(1, Math.abs(fateX[i]))) * (1 - 0.45 * q);
        g.globalAlpha = 1 - 0.75 * q;
        g.beginPath(); g.arc(fatePts[2 * i], fatePts[2 * i + 1], sz, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
    } else if (s.f === 2) {          // body
      g.beginPath();
      for (let i = 0; i < FATE_N; i++) {
        const j = Math.min(FATE_N - 2, i), dx = fatePts[2 * j + 2] - fatePts[2 * j], dy = fatePts[2 * j + 3] - fatePts[2 * j + 1], l = Math.hypot(dx, dy) || 1;
        const q = i / (FATE_N - 1), wd = R * (0.006 + 0.03 * Math.min(1.2, Math.abs(fateX[i]))) * (1 - 0.65 * q);
        const x = fatePts[2 * i] - (dy / l) * wd, y = fatePts[2 * i + 1] + (dx / l) * wd;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      for (let i = FATE_N - 1; i >= 0; i--) {
        const j = Math.min(FATE_N - 2, i), dx = fatePts[2 * j + 2] - fatePts[2 * j], dy = fatePts[2 * j + 3] - fatePts[2 * j + 1], l = Math.hypot(dx, dy) || 1;
        const q = i / (FATE_N - 1), wd = R * (0.006 + 0.03 * Math.min(1.2, Math.abs(fateX[i]))) * (1 - 0.65 * q);
        g.lineTo(fatePts[2 * i] + (dy / l) * wd, fatePts[2 * i + 1] - (dx / l) * wd);
      }
      g.closePath();
      g.fillStyle = c(A, 0.22 + 0.42 * e);
      g.fill();
    } else {                         // strike: the reading held for a beat at a time, each jump a barb
      const pts = [], per = 3;
      for (let i = 0; i < FATE_N; i += per) {
        const k = Math.min(FATE_N - 1, i + per), x0 = fatePts[2 * i], y0 = fatePts[2 * i + 1], x1 = fatePts[2 * k], y1 = fatePts[2 * k + 1];
        pts.push(x0, y0, x1, y1);
        const jump = Math.abs(fateX[k] - fateX[i]);
        if (jump > 0.1 && k < FATE_N - 1) {
          const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, b = R * Math.min(0.075, 0.015 + jump * 0.1);
          pts.push(x1 - (dy / l) * b, y1 + (dx / l) * b, x1, y1);
        }
      }
      r.strokeGlow(pts, A, alpha, 1.25);
    }
    if (turn > 0) {                  // the next pass begins here: the letter may hold something else from this point on
      const x = fatePts[2 * turn], y = fatePts[2 * turn + 1];
      r.circle(x, y, 2.4 + R * 0.012, r.pal.line, 0.9, false, 1.1);
    }
    // the root: a bead at the present; it swings as the mover does
    r.circle(fatePts[0], fatePts[1], 1.7 + 1.8 * e, A, 0.65 + 0.35 * e, true);
    // what it has hold of, at the far end, for those who wonder what they are looking at
    if (label && r.quality < 2) {
      const n = 2 * (FATE_N - 1), fx0 = fatePts[n], side = Math.sin(th0 + spiral) >= 0;
      g.font = `italic ${Math.max(10, R * 0.05)}px ${SERIF}`;
      g.textAlign = side ? 'left' : 'right'; g.textBaseline = 'middle';
      g.fillStyle = c(r.pal.line, 0.32 + 0.45 * e);
      g.fillText(label, fx0 + (side ? 6 : -6), fatePts[n + 1]);
      g.textBaseline = 'alphabetic';
    }
    const line = [];
    for (let i = 0; i < FATE_N; i += 2) line.push(fatePts[2 * i], fatePts[2 * i + 1]);
    lines.push(line);                 // so that Forget burns them too
  }

  /** The letter itself, kindled: a halo as wide as the mover is busy, and the letter lit. */
  function kindle(r, g, F, T, s) {
    const A = r.pal.accent, [x, y] = polar(s.slot, 1.15, T, F), e = s.e;
    r.circle(x, y, F.R * (0.05 + 0.055 * e), A, 0.18 + 0.5 * e, false, 1 + e);
    const px = Math.max(10, F.R * 0.062) * (1 + 0.22 * e), sp = r.glyph(s.letter, A, true, px), w = sp.w * (px / sp.px);
    g.globalAlpha = clamp(0.25 + 0.75 * e, 0, 1);
    g.drawImage(sp.cv, x - w / 2, y - w / 2, w, w);
    g.globalAlpha = 1;
  }

  Hooks.on('drawPlaying', ({ r, g, F, T, lines, field }) => {
    const eng = live();
    if (!S.rays || !eng || !field || app.charging) return;      // Charge is the sigil alone
    for (let j = 0; j < field.n; j++) {
      const s = field.sources[j];
      if (s.quiet || st.rest[j]) {
        // A letter at rest, or asleep until a later pass: a small ring round it, so that it can be seen to be waiting.
        const [x, y] = polar(s.slot, 1.15, T, F);
        r.circle(x, y, F.R * 0.05, r.pal.line, 0.16, false, 1);
        continue;
      }
      kindle(r, g, F, T, s);
      const turn = Vision.fate(field, j, FATE_SPAN, fateX);
      drawFate(r, g, F, s, turn, lines, field, s.label);
    }
  });

  Hooks.on('meta', (parts) => {
    const eng = live();
    if (eng && st.pass > 0) parts.push(`pass ${st.pass + 1}`);
  });

  /* ── Steering ────────────────────────────────────────────────────────── */

  const pct = (v) => `${Math.round(v * 100)}%`;
  const setField = (name, v, rest) => {
    if (!hasSound || !app.sigil) return;
    if (v === rest) Sound.unset(name); else Sound.set(name, v);
  };

  /** Another deal of movers for this sigil. The held-still switches belong to a deal, so they are let go. */
  function step(d) {
    const P = patch();
    if (!P || !app.sigil) return;
    const n = mod((P.mVar | 0) + d, 100);
    if (P.mMute) Sound.unset('mMute');
    setField('mVar', n, 0);
    const eng = live();
    if (eng) UI.announce(`Motion ${n}: ${eng.moverSet().meta.filter((l) => !l.latent).map((l) => l.label).join(', ')} move.`);
  }

  function hold(j) {
    const P = patch();
    if (!P) return;
    setField('mMute', ((P.mMute | 0) ^ (1 << j)) & 255, 0);
  }

  /* ── Panel ───────────────────────────────────────────────────────────── */

  function showPass() {
    if (!passLbl) return;
    const eng = live();
    if (!eng) { passLbl.textContent = 'Cast a sigil to see what moves.'; return; }
    const p = st.pass, ev = eng.params.evolve ?? 0, P = patch(), still = P && P.mEvo === 0;
    const grown = Math.round(SigilDSP.autoTrend(p) * ev * 100);
    passLbl.textContent = p <= 0 ? 'pass 1 · the rite as written'
      : ev <= 0 ? `pass ${p + 1} · Evolution is at zero, so it is the first again`
      : still ? `pass ${p + 1} · ${grown}% evolved · the movers as written`
      : `pass ${p + 1} · ${grown}% evolved · the letters’ evolution ${st.set}`;
  }

  function updateRows() {
    const eng = live();
    if (!eng) return;
    st.meta.forEach((ln, j) => {
      const row = rows[j];
      if (!row) return;
      const d = Motion.describe(ln), why = st.rest[j] || '';
      row.el.classList.toggle('mo-rest', !!why);
      row.what.textContent = why || d.what.slice(ln.label.length + 1);
      row.holdBtn.setAttribute('aria-pressed', String(!!ln.muted));
      row.holdBtn.textContent = ln.muted ? 'held' : 'hold';
    });
    if (freeBtn) freeBtn.disabled = !st.meta.some((l) => l.muted);
  }

  function renderRows() {
    if (!listEl) return;
    listEl.innerHTML = '';
    rows = [];
    const eng = live(), P = patch();
    prevBtn.disabled = nextBtn.disabled = !eng;
    if (!eng) { varLbl.textContent = 'cast to move'; varInfo.textContent = ''; if (freeBtn) freeBtn.disabled = true; return; }
    const meta = st.meta, active = meta.filter((l) => !l.latent).length, asleep = meta.length - active;
    varLbl.textContent = `motion ${P ? P.mVar | 0 : 0}`;
    varInfo.textContent = `${active} letters move the sound` + (asleep ? ` · ${asleep} more wake as the rite repeats` : '')
      + (P && P.mEvo === 0 ? '' : ' · each pass they take hold of other things');
    meta.forEach((ln, j) => {
      const d = Motion.describe(ln);
      const bead = h('i');
      const what = h('span', { class: 'mo-what' });
      const name = h('button', { class: 'mo-name', type: 'button', title: `Show the ${ln.label} knob`,
        'aria-label': `${ln.label}, ${d.who}. Show its knob`,
        onclick: () => { if (hasKnobs) SoundUI.show(ln.name); } }, ln.label);
      const holdBtn = UI.button('hold', () => hold(j), { class: 'sm mo-hold', 'aria-pressed': 'false',
        title: `Hold ${ln.label} still (it stays where its knob is set)`, 'aria-label': `Hold ${ln.label} still` });
      const el = h('div', { class: 'mo-row' + (ln.latent ? ' mo-latent' : ''), title: `${d.what}; ${d.later}.` },
        h('span', { class: 'mo-by', 'aria-hidden': 'true' }, ln.letter),
        h('div', { class: 'mo-txt' }, name, what),
        h('div', { class: 'mo-meter', 'aria-hidden': 'true' }, bead),
        holdBtn);
      listEl.append(el);
      rows.push({ el, bead, what, holdBtn, px: -1 });
    });
    updateRows();
  }

  function refresh() {
    if (!motionRow) return;
    const P = patch();
    motionRow.set(P ? P.motion ?? 1 : 1);
    motionRow.input.disabled = !P || !app.sigil;
    raysBox.input.checked = S.rays;
    if (varLbl && P && live()) varLbl.textContent = `motion ${P.mVar | 0}`;
  }

  UI.section({ id: 'motion', title: 'Motion', order: 13, build(el, d) {
    det = d;
    UI.css(`.mo-pass{text-align:center;font-style:italic;opacity:.7;font-size:12.5px;margin:2px 0 8px}
      .mo-var{align-items:center}.mo-lbl{flex:1;min-width:6em;text-align:center;font-style:italic;opacity:.7;font-size:12.5px}
      .mo-info{text-align:center;margin-top:-2px}
      .mo-row{display:grid;grid-template-columns:20px 1fr 54px auto;gap:9px;align-items:center;padding:7px 0;border-bottom:1px solid rgba(var(--line),.06)}
      .mo-by{font-style:italic;font-size:19px;text-align:center;color:rgb(var(--accent))}
      .mo-txt{display:flex;flex-direction:column;min-width:0}
      .mo-name{all:unset;cursor:pointer;font-size:14px;letter-spacing:.04em;border-bottom:1px dotted rgba(var(--line),.28);align-self:flex-start;pointer-events:auto}
      .mo-name:hover,.mo-name:focus-visible{color:rgb(var(--accent));border-bottom-color:rgb(var(--accent))}
      .mo-name:focus-visible{outline:1px dotted rgba(var(--accent),.7);outline-offset:3px}
      .mo-what{font-size:12px;opacity:.55;font-style:italic;line-height:1.35}
      .mo-meter{position:relative;height:14px}
      .mo-meter::before{content:'';position:absolute;left:3px;right:3px;top:6.5px;height:1px;background:rgba(var(--line),.22)}
      .mo-meter i{position:absolute;left:0;top:4px;width:6px;height:6px;border-radius:50%;background:rgb(var(--accent));box-shadow:0 0 7px rgba(var(--accent),.9);will-change:transform}
      .mo-hold{padding:4px 8px}
      .mo-rest .mo-by,.mo-rest .mo-name{opacity:.4}.mo-rest .mo-meter i{display:none}
      .mo-latent .mo-by::after{content:'·';opacity:.6}`);

    passLbl = h('div', { class: 'mo-pass', role: 'status', 'aria-live': 'off' });
    motionRow = UI.slider({ label: 'Motion', min: 0, max: 2, step: 0.01, value: 1, format: pct,
      title: 'How far the movers move. At zero nothing moves, and the sound is the patch alone',
      onInput: (v) => setField('motion', v, 1) });

    varLbl = h('output', { class: 'mo-lbl', 'aria-live': 'off' });
    varInfo = UI.note(''); varInfo.classList.add('mo-info');
    prevBtn = UI.button('◀ motion', () => step(-1), { title: 'Another deal of movers for this sigil', 'aria-label': 'Previous motion' });
    nextBtn = UI.button('motion ▶', () => step(1), { title: 'Another deal of movers for this sigil', 'aria-label': 'Next motion' });
    listEl = h('div', { class: 'mo-list' });
    freeBtn = UI.button('Let all move', () => { if (hasSound) Sound.unset('mMute'); }, { disabled: true, title: 'Release every mover that is held still' });
    raysBox = UI.check({ label: 'Show the letters’ fates on the wheel', checked: S.rays,
      title: 'Each moving letter is lit and grows a line: what its mover will do over the next twelve beats. Its bends arrive at the letter when they reach your ears',
      onChange: (v) => { S.rays = v; save(); } });

    el.append(
      UI.note('The sigil’s letters move the knobs, in time with the pen. Liquids move the wave, fricatives the air, nasals the body, plosives the kit. Each time the rite comes round the letters take hold of other things, or the same over other ranges. A render, whole or in stems, moves exactly as the stage does. On the wheel, each moving letter is lit and shows its fate: the line is what it will do over the next twelve beats, read from the very table the sound plays.'),
      passLbl, motionRow,
      h('div', { class: 'sgrow' }, UI.button('Evolution ▸', () => UI.open('evolution'), { title: 'How each pass of the rite differs from the one before: the ledger, its algorithms and amounts' })),
      h('div', { class: 'sgrow mo-var' }, prevBtn, varLbl, nextBtn),
      varInfo, listEl,
      h('div', { class: 'sgrow' }, freeBtn),
      raysBox);
    renderRows(); refresh(); showPass();
  } });

  /* ── Keeping in step ─────────────────────────────────────────────────── */

  Hooks.on('motion', () => sync(true));                 // the engine holds a new table (06b motionSync)
  Hooks.on('song', () => { sync(true); refresh(); });
  // Once, on a first casting: say that the knobs are being moved and where to look. (After the Lens's own tip.)
  Hooks.on('cast', () => {
    if (Prefs.get('motion.hinted', false)) return;
    Prefs.set('motion.hinted', true);
    setTimeout(() => { if (live()) toast('The letters are moving the sound · Tools → Motion', true, 4600); }, 16000);
  });
  Hooks.on('stop', () => setTimeout(() => sync(true), 0));
  Hooks.on('forget', () => setTimeout(() => sync(true), 7200));
  if (hasSound) Sound.subscribe(() => { refresh(); setTimeout(() => sync(), 0); });   // after the bridge (m18) has told the engine
  UI.whenReady(() => { refresh(); sync(true); });

  return { step, hold, sync, state: () => st, settings: S };
})();

if (typeof window !== 'undefined') window.MotionPanel = MotionPanel;

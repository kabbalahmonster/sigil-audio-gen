'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   m24 · EVOLUTION — the ledger of the rite, shown and navigated
   --------------------------------------------------------------------------
   WHERE THINGS LIVE
     the ledger       src/core/05m-evolve.js   the chain, the genes, the algorithms (pure)
     the playing      src/dsp/sigil-dsp.js     evolveSet/rowAt/spawn: a pass's block, laid over the sound
     the sending      src/core/06b-compiler.js with the plan, alone when only it changed, in every render job
     THIS FILE        shows it, and steers it: nothing here makes a sound.

   WHAT IS SHOWN
     the terrain   the ledger as a wavetable seen in depth: each block a frame,
                   each gene a point along it (the key, the letters' reach, the
                   parts, the colours), its height how far that pass moves it.
                   The front frame is the pass you hear; behind it, the ones to come.
     the navigator the ring of algorithms across (Drift, Tide, Bloom, Spiral, Leap,
                   and round again), how fast it is walked up the side. Drag the
                   light through it; the terrain changes under it as you go.
     the chain     every block: its number, its hash, its key. The one you hear is lit.
   Every number drawn is the ledger's own, read with the core's own rules
   (Evolve.read, SigilDSP.evoBlockOf/evoKey), at the pass the speaker is playing.

   WHAT IS STEERED (patch fields: saved per sigil, in a shared link, identical in a render)
     evolve      Evolution: how much of the ledger is heard (0 = every pass the first)
     evAlg       where on the ring of algorithms (each sigil has its own place)
     evRate      how fast the algorithm is walked, pass by pass
     evSeed      which chain: another one minted from the same sigil
     evTimbre · evMix · evKey · evMotion   how much of each family
     mEvo        whether each pass also gives the letters other things to move (05d)
   ══════════════════════════════════════════════════════════════════════════ */

const EvolutionPanel = (() => {
  'use strict';
  const { h } = UI;
  const hasSound = typeof Sound !== 'undefined';
  if (typeof Evolve === 'undefined' || !hasSound) return null;

  /** The engine, if it is playing the current song. */
  const live = () => {
    const e = app.engine;
    return e && app.song && e.song === app.song && app.mode === 'playing' ? e : null;
  };
  const patch = () => Sound.state().P;
  const reduced = () => typeof Access !== 'undefined' && Access.reduced && Access.reduced();
  const pct = (v) => `${Math.round(v * 100)}%`;
  const num = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? x : d);

  /** The ledger in force: the engine's (what it is playing), or the one this patch would make. */
  function ledgerNow() {
    const e = live();
    if (e && e.ledger) return e.ledger;
    const P = patch();
    return app.sigil && P ? Evolve.ledger(app.sigil, P, Sound.engine === 1) : null;
  }

  /** Set a patch field, or let it go back to the sigil's own where it is set there. */
  function setField(name, v) {
    if (!app.sigil) return;
    const b = Sound.state().base;
    if (b && typeof b[name] === 'number' && Math.abs(b[name] - v) < 1e-9) Sound.unset(name); else Sound.set(name, v);
  }

  /* ── Elements ────────────────────────────────────────────────────────── */
  let det = null, terrain = null, pad = null, chainEl = null, readout = null, standLbl = null, seedLbl = null;
  let rows = {}, evoBox = null, chips = [], dirty = true, lastKey = '', lastBlock = -1;

  const panelOpen = () => {
    const dr = document.getElementById('drawer');
    return !!(det && det.open && dr && dr.classList.contains('open'));
  };

  /* ── The terrain ─────────────────────────────────────────────────────── */
  const FRAMES = 12;
  /** Where a gene stands along a frame, 0…1, with a little air between the families. */
  function layout(L) {
    const fams = L.genes.map((g) => g.fam), xs = [];
    let gaps = 0;
    for (let i = 1; i < fams.length; i++) if (fams[i] !== fams[i - 1]) gaps++;
    const span = L.G - 1 + gaps * 0.8;
    let x = 0;
    for (let i = 0; i < L.G; i++) { if (i && fams[i] !== fams[i - 1]) x += 0.8; xs.push(x / span); x++; }
    return xs;
  }
  const amountOf = (A, fam) => (fam === 'key' ? A.key : fam === 'motion' ? A.motion : fam === 'parts' ? A.mix : A.timbre);

  /**
   * The block the terrain stands on: the one you hear (following the playhead), or the one picked on the chain.
   * As a pass number: block b is pass b, and the frames behind it are the passes after it (the chain goes round 1… after its last).
   */
  let view = null, peek = null;
  const following = () => view === null;
  function frontPass() {
    if (peek !== null) return peek;
    if (view !== null) return view;
    const e = live();
    return e ? e.passNow() : 0;
  }

  function paintTerrain(F) {
    if (!terrain) return;
    const g = terrain.getContext('2d'), W = terrain.width, Ht = terrain.height, pal = renderer.pal;
    // a lit screen, not a hole: the panel's dark, lifted toward the accent in the middle
    g.fillStyle = pal.bg; g.fillRect(0, 0, W, Ht);
    const glow = g.createRadialGradient(W / 2, Ht * 0.55, 10, W / 2, Ht * 0.55, W * 0.7);
    glow.addColorStop(0, rgba(pal.accent, 0.14)); glow.addColorStop(1, rgba(pal.line, 0.03));
    g.fillStyle = glow; g.fillRect(0, 0, W, Ht);
    const L = ledgerNow(), P = patch();
    if (!L || !P) {
      g.fillStyle = rgba(pal.line, 0.8); g.font = `italic 22px ${SERIF}`; g.textAlign = 'center';
      g.fillText('Cast a sigil to see its ledger', W / 2, Ht / 2);
      return;
    }
    const e = live(), E = clamp(num(P.evolve, 0.5), 0, 1), A = L.params;
    const heard = e ? SigilDSP.evoBlockOf(e.passNow(), L.n) : -1, p0 = frontPass(), browsing = !following() || peek !== null;
    const xs = layout(L), cx = W / 2, baseW = W * 0.84;
    const vis = Math.min(1, E * 1.6);
    // the frames: the block in front, the ones that follow it behind
    const order = [];
    for (let k = 0; k < FRAMES; k++) order.push(SigilDSP.evoBlockOf(p0 + k, L.n));
    const frac = e && !browsing && app.song && app.song.total > 0 ? clamp(F && F.beat != null ? F.beat / app.song.total : e.beatNow() / app.song.total, 0, 1) : 0;
    for (let k = FRAMES - 1; k >= 0; k--) {
      const d = k / (FRAMES - 1), s = 1 - 0.5 * d, base = Ht * 0.82 - d * Ht * 0.6, amp = Ht * 0.2 * s, b = order[k];
      const pts = xs.map((u, i) => {
        const fam = L.genes[i].fam, v = clamp(L.values[b * L.G + i] * amountOf(A, fam) * vis * 1.25, -1, 1);
        return [cx + (u - 0.5) * baseW * s, base - v * amp];
      });
      const path = () => {
        g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) { const mx = (pts[i - 1][0] + pts[i][0]) / 2, my = (pts[i - 1][1] + pts[i][1]) / 2; g.quadraticCurveTo(pts[i - 1][0], pts[i - 1][1], mx, my); }
        g.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      };
      const front = k === 0, playing = b === heard && browsing;
      // the frame, filled to its floor so that it hides what is behind it, and lit as a surface (a wavetable seen in depth)
      const floor = base + amp * 1.05;
      path(); g.lineTo(pts[pts.length - 1][0], floor); g.lineTo(pts[0][0], floor); g.closePath();
      g.fillStyle = pal.bg; g.fill();
      const surf = g.createLinearGradient(0, base - amp, 0, floor);
      const tint = front || playing ? pal.accent : pal.line, a0 = front ? 0.34 : playing ? 0.26 : 0.2 - 0.12 * d;
      surf.addColorStop(0, rgba(tint, a0)); surf.addColorStop(1, rgba(tint, a0 * 0.15));
      path(); g.lineTo(pts[pts.length - 1][0], floor); g.lineTo(pts[0][0], floor); g.closePath();
      g.fillStyle = surf; g.fill();
      g.strokeStyle = front ? rgba(pal.accent, 1) : playing ? rgba(pal.accent, 0.85) : rgba(pal.line, 0.92 - 0.55 * d);
      g.lineWidth = front ? 3 : playing ? 2.2 : 1.7 - 0.6 * d;
      if (playing && !front) g.setLineDash([7, 5]);
      if (front || playing) { g.shadowColor = rgba(pal.accent, 0.9); g.shadowBlur = front ? 16 : 9; }
      path(); g.stroke();
      g.shadowBlur = 0; g.setLineDash([]);
      // the genes of the front frame, as points
      if (front) { g.fillStyle = rgba(pal.accent, 1); for (const [x, y] of pts) { g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill(); } }
      // its floor, and the block's number and key at its end
      g.strokeStyle = rgba(pal.line, front ? 0.4 : 0.16 - 0.08 * d);
      g.lineWidth = 1; g.beginPath(); g.moveTo(cx - baseW * s / 2, base); g.lineTo(cx + baseW * s / 2, base); g.stroke();
      if (k % 2 === 0 || front || playing) {
        const r = Evolve.read(L, b, E);
        g.font = `${front ? 'bold ' : ''}${Math.round(18 * s)}px ${SERIF}`; g.textAlign = 'left';
        g.fillStyle = front || playing ? rgba(pal.accent, 1) : rgba(pal.line, 0.9 - 0.5 * d);
        g.fillText(`${b ? '#' + b : 'gen'} ${b ? r.roman : ''}${playing ? ' ◂ heard' : ''}`, cx + baseW * s / 2 + 6, base + 5);
      }
      // the playhead along the front frame
      if (front && frac > 0 && !reduced()) {
        const xh = cx + (frac - 0.5) * baseW;
        g.strokeStyle = rgba(pal.accent, 0.6); g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(xh, base + amp); g.lineTo(xh, base - amp * 1.15); g.stroke();
      }
    }
    // the families, under the front frame
    g.font = `italic 16px ${SERIF}`; g.textAlign = 'center'; g.fillStyle = rgba(pal.line, 0.9);
    const names = { key: 'key', motion: 'reach', parts: 'parts', timbre: 'colour' }, seen = {};
    L.genes.forEach((gn, i) => { (seen[gn.fam] = seen[gn.fam] || []).push(xs[i]); });
    for (const [fam, us] of Object.entries(seen)) {
      const u = (us[0] + us[us.length - 1]) / 2;
      g.fillText(names[fam], cx + (u - 0.5) * baseW, Ht - 8);
    }
    g.textAlign = 'left'; g.font = `italic 15px ${SERIF}`; g.fillStyle = rgba(pal.line, 0.85);
    g.fillText(browsing ? `viewing ${order[0] ? 'block #' + order[0] : 'the genesis'} and the blocks after it` : e ? 'following the pass you hear' : 'the genesis and the blocks after it', 12, 22);
    if (E === 0) { g.textAlign = 'center'; g.fillStyle = rgba(pal.line, 0.95); g.font = `italic 20px ${SERIF}`; g.fillText('Evolution is at zero: every pass is the first', W / 2, 48); }
  }

  /* ── The navigator ───────────────────────────────────────────────────── */
  /** A sketch of each algorithm, for its column of the navigator: what one gene does over the passes. */
  const SKETCH = Evolve.ALGOS.map((a, i) => {
    const n = 28, ys = [];
    let w = 0, s = 0x2f6b;
    for (let k = 0; k < n; k++) {
      const t = k / 4;
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      const r = (s / 0x7fffffff) * 2 - 1;
      w = Math.max(-1, Math.min(1, w + 0.5 * r));
      ys.push(i === 0 ? w : i === 1 ? Math.sin(t * 1.4) : i === 2 ? 1 - Math.pow(2, -t / 1.4) * 2 + 0 : i === 3 ? Math.cos(t * 1.6) * (k % 2 ? 0.9 : 1) : (Math.floor(t) % 2 ? 1 : -1) * Math.abs(Math.sin(k * 12.9898) * 0.9));
    }
    return ys;
  });

  function paintPad() {
    if (!pad) return;
    const g = pad.getContext('2d'), W = pad.width, Ht = pad.height, pal = renderer.pal, P = patch();
    g.fillStyle = pal.bg; g.fillRect(0, 0, W, Ht);
    const n = Evolve.ALGOS.length, cw = W / n, top = 26, bot = Ht - 18;
    const A = P ? Evolve.params(P) : null;
    const st = A ? Evolve.standing(A.alg) : null;
    Evolve.ALGOS.forEach((al, i) => {
      const x0 = i * cw, near = st && (st.from === al ? 1 - st.w : st.to === al ? st.w : 0);
      g.fillStyle = rgba(pal.line, 0.03 + 0.07 * near); g.fillRect(x0 + 1, top, cw - 2, bot - top);
      // the sketch: slow at the bottom, fast at the top (the same shape, walked faster)
      for (let r = 0; r < 3; r++) {
        const y0 = top + (bot - top) * (0.2 + r * 0.3), sp = [2.2, 1.3, 0.6][r], amp = (bot - top) * 0.09;
        g.strokeStyle = rgba(pal.line, 0.16 + 0.3 * near); g.lineWidth = 1.2; g.beginPath();
        for (let k = 0; k < 28; k++) { const x = x0 + 6 + (k / 27) * (cw - 12), ys = SKETCH[i][Math.min(27, Math.floor(k / sp * 1.0))] || 0; k ? g.lineTo(x, y0 - ys * amp) : g.moveTo(x, y0 - ys * amp); }
        g.stroke();
      }
      g.font = `${near > 0.5 ? 'bold ' : ''}16px ${SERIF}`; g.textAlign = 'center';
      g.fillStyle = near > 0.5 ? rgba(pal.accent, 0.95) : rgba(pal.line, 0.7);
      g.fillText(al.name, x0 + cw / 2, 18);
    });
    g.font = `italic 13px ${SERIF}`; g.fillStyle = rgba(pal.line, 0.5); g.textAlign = 'left';
    g.fillText('fast', 4, top + 13); g.fillText('slow', 4, bot - 4);
    if (!A) return;
    // the light: where this patch stands
    const x = A.alg * W, y = bot - A.rate * (bot - top);
    const grd = g.createRadialGradient(x, y, 0, x, y, 34);
    grd.addColorStop(0, rgba(pal.accent, 0.55)); grd.addColorStop(1, rgba(pal.accent, 0));
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, 34, 0, TAU); g.fill();
    g.strokeStyle = rgba(pal.accent, 0.5); g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, top); g.lineTo(x, bot); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    g.fillStyle = rgba(pal.accent, 1); g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill();
    // and where the sigil's own place is, faintly
    if (app.sigil) {
      const own = Evolve.derive(app.sigil.hash).evAlg;
      g.strokeStyle = rgba(pal.line, 0.5); g.beginPath(); g.arc(own * W, bot - 0.5 * (bot - top), 5, 0, TAU); g.stroke();
    }
  }

  /** Dragging the light: the ring wraps round, the rate is held to its range. Sent once a frame at most. */
  let want = null, raf = 0;
  function steer(alg, rate) {
    want = { evAlg: Math.round((((alg % 1) + 1) % 1) * 1000) / 1000, evRate: Math.round(clamp(rate, 0, 1) * 1000) / 1000 };
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const P = patch(), w = want;
      if (!P || !w) return;
      if (Math.abs((P.evAlg ?? -1) - w.evAlg) > 1e-9) setField('evAlg', w.evAlg);
      if (Math.abs((P.evRate ?? -1) - w.evRate) > 1e-9) setField('evRate', w.evRate);
    });
  }
  function bindPad() {
    let drag = null;
    const at = (ev) => {
      const r = pad.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
      const top = 26 / pad.height, bot = (pad.height - 18) / pad.height;
      return [x, clamp((bot - y) / (bot - top), 0, 1)];
    };
    pad.addEventListener('pointerdown', (ev) => {
      if (!app.sigil) { toast('Cast a sigil first', true); return; }
      pad.setPointerCapture(ev.pointerId); drag = true; pad.focus({ preventScroll: true });
      const [x, y] = at(ev); steer(x, y);
    });
    pad.addEventListener('pointermove', (ev) => { if (!drag) return; const [x, y] = at(ev); steer(x, y); });
    const end = () => { if (drag) { drag = null; announceStand(); } };
    pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
    pad.addEventListener('dblclick', () => { if (app.sigil) { Sound.unset('evAlg'); Sound.unset('evRate'); announceStand(); } });
    pad.addEventListener('keydown', (ev) => {
      const P = patch();
      if (!P || !app.sigil) return;
      const A = Evolve.params(P), k = ev.shiftKey ? 0.05 : 0.01;
      const d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, k], ArrowDown: [0, -k] }[ev.key];
      if (!d) return;
      ev.preventDefault();
      steer(A.alg + d[0], A.rate + d[1]);
      clearTimeout(bindPad.t); bindPad.t = setTimeout(announceStand, 400);
    });
  }
  function announceStand() {
    const P = patch();
    if (!P) return;
    const A = Evolve.params(P), st = Evolve.standing(A.alg);
    pad.setAttribute('aria-valuetext', `${st.name}, rate ${pct(A.rate)}`);
    UI.announce(`Evolution: ${st.name}. ${st.w < 0.5 ? st.from.what : st.to.what}. Rate ${pct(A.rate)}.`);
  }

  /* ── The chain ───────────────────────────────────────────────────────── */
  /** A block's front part, for a label: the melodic part most forward this pass, if one clearly is. */
  function frontPart(r) {
    const f = Object.entries(r.parts).filter(([k]) => k !== 'drums').sort((a, c) => c[1] - a[1])[0];
    return r.block && f && f[1] > 0.5 ? Evolve.PARTS.find((p) => p.id === f[0]).label : '';
  }
  function buildChain() {
    if (!chainEl) return;
    const L = ledgerNow(), P = patch();
    chainEl.innerHTML = ''; chips = [];
    if (scrub) { scrub.max = L ? L.n - 1 : 0; scrub.disabled = !L; }
    if (!L || !P) return;
    const E = clamp(num(P.evolve, 0.5), 0, 1);
    for (let b = 0; b < L.n; b++) {
      const r = Evolve.read(L, b, E), lead = frontPart(r);
      const chip = h('button', { type: 'button', class: 'ev-chip', role: 'listitem', tabindex: '-1',
        'aria-label': b ? `Block ${b}, key ${r.roman}${lead ? ', ' + lead + ' in front' : ''}` : 'The genesis block',
        title: (b ? `Block ${b} · ${L.hex[b].slice(0, 16)}… · key ${r.roman} · the letters reach ×${r.reach.toFixed(2)}${lead ? ' · ' + lead + ' in front' : ''}` : `Genesis · ${L.hex[0].slice(0, 16)}… · the rite as written`) + '. Click to stand the terrain on it',
        onclick: () => setView(b, true) },
        h('b', {}, b ? `#${b}` : 'gen'), h('span', { class: 'ev-hash' }, L.hex[b].slice(0, 6)), h('i', {}, b ? r.roman : '·'));
      chip.addEventListener('pointerenter', () => { peek = b; dirty = true; markChain(); showReadout(); });
      chip.addEventListener('pointerleave', () => { if (peek === b) { peek = null; dirty = true; markChain(); showReadout(); } });
      chainEl.append(chip); chips.push(chip);
    }
    lastBlock = -1; lastSel = -1;
    markChain();
  }
  /** The chain, marked: the block you hear (lit), the one the terrain stands on (picked), and the ones it shows behind it. */
  let lastSel = -1, scrub = null, followBtn = null, scrubLbl = null;
  function markChain() {
    const L = ledgerNow();
    if (!L || !chips.length) return;
    const p0 = frontPass(), sel = SigilDSP.evoBlockOf(p0, L.n), shown = new Set();
    for (let k = 0; k < FRAMES; k++) shown.add(SigilDSP.evoBlockOf(p0 + k, L.n));
    chips.forEach((c, b) => { c.classList.toggle('sel', b === sel); c.classList.toggle('inview', shown.has(b) && b !== sel); c.tabIndex = b === sel ? 0 : -1; });
    if (sel !== lastSel) {
      lastSel = sel;
      if (panelOpen() && chips[sel]) chainEl.scrollLeft = Math.max(0, chips[sel].offsetLeft - chainEl.clientWidth / 2 + chips[sel].clientWidth / 2);
    }
    if (scrub && document.activeElement !== scrub) scrub.value = String(sel);
    if (scrubLbl) scrubLbl.textContent = sel ? `#${sel}` : 'gen';
    if (followBtn) { followBtn.disabled = following(); followBtn.classList.toggle('on', following()); followBtn.setAttribute('aria-pressed', String(following())); }
  }
  function lightChain(block) {
    if (block === lastBlock) return;
    if (chips[lastBlock]) chips[lastBlock].classList.remove('on');
    lastBlock = block;
    if (chips[block]) chips[block].classList.add('on');
    markChain();
  }
  /** Stand the terrain on block `b` (null: follow the pass you hear again). */
  function setView(b, say) {
    const L = ledgerNow();
    view = b === null || !L ? null : clamp(b | 0, 0, L.n - 1);
    peek = null; dirty = true;
    markChain(); showReadout(); paintTerrain();
    if (say) {
      if (view === null) UI.announce('Evolution: following the pass you hear.');
      else { const r = Evolve.read(L, view, clamp(num(patch().evolve, 0.5), 0, 1)); UI.announce(view ? `Block ${view}: key ${r.roman}, the letters reach ${r.reach.toFixed(2)} times${frontPart(r) ? ', ' + frontPart(r) + ' in front' : ''}.` : 'The genesis: the rite as written.'); }
    }
  }
  /** Step along the chain from where the terrain stands. */
  function stepView(dlt) {
    const L = ledgerNow();
    if (!L) return;
    const at = SigilDSP.evoBlockOf(frontPass(), L.n);
    setView(mod(at + dlt, L.n), true);
  }
  /** Arrows, Home and End move along the chain; Escape (or F) follows the pass you hear again. */
  function chainKeys(ev) {
    const L = ledgerNow();
    if (!L) return;
    const k = ev.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight') { ev.preventDefault(); stepView(k === 'ArrowLeft' ? -1 : 1); if (chips[lastSel] && ev.currentTarget === chainEl) chips[lastSel].focus({ preventScroll: true }); }
    else if (k === 'Home' || k === 'End') { ev.preventDefault(); setView(k === 'Home' ? 0 : L.n - 1, true); if (chips[lastSel] && ev.currentTarget === chainEl) chips[lastSel].focus({ preventScroll: true }); }
    else if (k === 'Escape' || k === 'f' || k === 'F') { if (!following()) { ev.preventDefault(); setView(null, true); } }
  }

  /* ── The readout ─────────────────────────────────────────────────────── */
  function showReadout() {
    if (!readout) return;
    const L = ledgerNow(), P = patch();
    if (!L || !P) { readout.textContent = 'Cast a sigil to see its ledger.'; return; }
    const e = live(), pass = e ? e.passNow() : 0, E = clamp(num(P.evolve, 0.5), 0, 1), r = Evolve.read(L, pass, E);
    const st = Evolve.standing(L.params.alg), lead = frontPart(r) ? ` · ${frontPart(r)} in front` : '';
    if (!following() || peek !== null) {
      const v = Evolve.read(L, frontPass(), E), vl = frontPart(v), heard = e ? ` · you hear ${r.block ? '#' + r.block : 'the genesis'}` : '';
      readout.textContent = v.block === 0 ? `viewing the genesis · the rite as written${heard}`
        : `viewing block #${v.block} · ${v.hash.slice(0, 8)} · key ${v.roman} · reach ×${v.reach.toFixed(2)}${vl ? ' · ' + vl + ' in front' : ''}${heard}`;
      if (standLbl) standLbl.textContent = `${st.name} · ${Math.round(Evolve.rateOf(L.params.rate) * 100) / 100} steps a pass`;
      if (seedLbl) seedLbl.textContent = `chain ${L.params.seed}`;
      return;
    }
    readout.textContent = !e ? `${st.name} · press play: pass 1 is the genesis, the rite as written`
      : r.block === 0 ? `pass ${pass + 1} · the genesis · the rite as written`
      : E === 0 ? `pass ${pass + 1} · block #${r.block} · Evolution is at zero, so it is the first again`
      : `pass ${pass + 1} · block #${r.block} · ${r.hash.slice(0, 8)} · key ${r.roman} · reach ×${r.reach.toFixed(2)}${lead}`;
    if (standLbl) standLbl.textContent = `${st.name} · ${Math.round(Evolve.rateOf(L.params.rate) * 100) / 100} steps a pass`;
    if (seedLbl) seedLbl.textContent = `chain ${L.params.seed}`;
  }

  /* ── Keeping in step ─────────────────────────────────────────────────── */
  function refresh() {
    const P = patch(), on = !!(P && app.sigil);
    for (const [k, row] of Object.entries(rows)) {
      row.set(P ? (k === 'evolve' ? num(P.evolve, 0.5) : Evolve.params(P)[{ evRate: 'rate', evTimbre: 'timbre', evMix: 'mix', evKey: 'key', evMotion: 'motion' }[k]]) : 0);
      row.input.disabled = !on;
    }
    if (evoBox) { evoBox.input.checked = !P || P.mEvo !== 0; evoBox.input.disabled = !on; }
    const L = ledgerNow(), key = L ? L.key + '|' + (P ? P.evolve : '') : '';
    if (key !== lastKey) { lastKey = key; buildChain(); }
    dirty = true;
    showReadout(); paintPad(); paintTerrain();
  }

  Hooks.on('frame', (F) => {
    if (!det || !det.open) return;
    const e = live(), L = ledgerNow();
    const block = e && L ? SigilDSP.evoBlockOf(e.passNow(), L.n) : 0;
    if (block !== lastBlock) { lightChain(block); showReadout(); dirty = true; }
    if (!panelOpen()) return;
    if (dirty || (e && following() && peek === null && !reduced())) { paintTerrain(F); dirty = false; }
  });

  /* ── Panel ───────────────────────────────────────────────────────────── */
  UI.section({ id: 'evolution', title: 'Evolution', order: 12.5, build(el, d) {
    det = d;
    UI.css(`.ev-terrain{width:100%;height:auto;aspect-ratio:560/320;display:block;border-radius:6px;margin:6px 0 2px;box-shadow:inset 0 0 0 1px rgba(var(--line),.12)}
      .ev-pad{width:100%;height:auto;aspect-ratio:560/220;display:block;border-radius:6px;margin:4px 0;cursor:crosshair;touch-action:none;box-shadow:inset 0 0 0 1px rgba(var(--line),.12)}
      .ev-pad:focus-visible{outline:1px dotted rgba(var(--accent),.8);outline-offset:2px}
      .ev-read{text-align:center;font-style:italic;font-size:12.5px;opacity:.8;margin:4px 0 2px;min-height:1.3em}
      .ev-stand{text-align:center;font-size:12px;opacity:.6;font-style:italic}
      .ev-chain{display:flex;gap:4px;overflow-x:auto;padding:4px 2px 4px;scroll-behavior:smooth;scrollbar-width:none;-ms-overflow-style:none}
      .ev-chain::-webkit-scrollbar{display:none}
      .ev-chip{all:unset;box-sizing:border-box;cursor:pointer;flex:0 0 auto;display:flex;flex-direction:column;align-items:center;min-width:46px;padding:4px 5px;border:1px solid rgba(var(--line),.14);border-radius:4px;font-size:11px;line-height:1.25;opacity:.62;transition:opacity .15s,border-color .15s}
      .ev-chip:hover{opacity:.95;border-color:rgba(var(--line),.45)}
      .ev-chip:focus-visible{outline:1px dotted rgba(var(--accent),.8);outline-offset:2px}
      .ev-chip.inview{opacity:.85;border-color:rgba(var(--line),.3)}
      .ev-chip.sel{opacity:1;border-color:rgba(var(--line),.9);background:rgba(var(--line),.08)}
      .ev-scrub{display:flex;align-items:center;gap:8px;margin:0 0 8px}
      .ev-scrub input{flex:1}.ev-scrub output{min-width:2.6em;text-align:center;font-style:italic;font-size:12.5px;opacity:.8}
      .ev-scrub button.on{border-color:rgb(var(--accent));color:rgb(var(--accent))}
      .ev-chip b{font-weight:600;letter-spacing:.04em}.ev-chip i{font-style:normal;color:rgb(var(--accent))}
      .ev-hash{font-family:ui-monospace,Menlo,monospace;font-size:10px;opacity:.75}
      .ev-chip.on{opacity:1;border-color:rgb(var(--accent));box-shadow:0 0 10px rgba(var(--accent),.45),inset 0 0 0 1px rgba(var(--accent),.3)}
      .ev-h{font-size:10.5px;letter-spacing:.3em;text-transform:uppercase;opacity:.6;margin:14px 0 4px}
      .ev-seed{align-items:center}.ev-seed output{flex:1;text-align:center;font-style:italic;opacity:.7;font-size:12.5px}`);

    terrain = h('canvas', { class: 'ev-terrain', width: 560, height: 320, role: 'img', tabindex: '0',
      'aria-label': 'The ledger: each pass a frame, each of its genes a point along it. Arrows move along the chain, Escape follows the pass you hear',
      title: 'Scroll or use the arrows to move along the chain; double-click to follow the pass you hear' });
    terrain.addEventListener('wheel', (ev) => {
      const d = Math.abs(ev.deltaY) > Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX;
      if (!d || !ledgerNow()) return;
      ev.preventDefault();
      const t = performance.now();
      if (t - (terrain.wt || 0) < 90) return;                       // one block a notch, however fine the wheel
      terrain.wt = t; stepView(d > 0 ? 1 : -1);
    }, { passive: false });
    terrain.addEventListener('keydown', chainKeys);
    terrain.addEventListener('dblclick', () => setView(null, true));
    pad = h('canvas', { class: 'ev-pad', width: 560, height: 220, tabindex: '0', role: 'slider',
      'aria-label': 'Evolution algorithm: left and right go round the ring of algorithms, up and down is how fast it is walked',
      title: 'Drag the light: across, round the ring of algorithms; up, faster. Arrows move it (Shift for more). Double-click: the sigil’s own' });
    readout = h('div', { class: 'ev-read', role: 'status', 'aria-live': 'off' });
    standLbl = h('div', { class: 'ev-stand' });
    chainEl = h('div', { class: 'ev-chain', role: 'list', 'aria-label': 'The chain of blocks, one per pass. Arrows move along it' });
    chainEl.addEventListener('keydown', chainKeys);
    // (the chain's own scrollbar is hidden: this, in the app's own slider, is how it is travelled)
    scrub = h('input', { type: 'range', class: 'sg', min: 0, max: 32, step: 1, value: 0, 'aria-label': 'Block of the chain the terrain stands on',
      title: 'Travel the chain: the terrain stands on the block you pick' });
    scrub.addEventListener('input', () => setView(+scrub.value, false));
    scrub.addEventListener('change', () => setView(+scrub.value, true));
    scrubLbl = h('output', {}, 'gen');
    followBtn = UI.button('Follow', () => setView(null, true), { title: 'Stand the terrain on the pass you hear, and follow it', 'aria-pressed': 'true' });
    seedLbl = h('output', {});

    const mk = (field, label, title, rest) => {
      const r = UI.slider({ label, min: 0, max: 1, step: 0.01, value: rest, format: pct, title,
        onInput: (v) => (field === 'evolve' ? (v === 0.5 ? Sound.unset('evolve') : Sound.set('evolve', v)) : setField(field, v)) });
      rows[field] = r;
      return r;
    };
    const seed = (dlt) => {
      const P = patch();
      if (!P || !app.sigil) return;
      const n = mod((Evolve.params(P).seed | 0) + dlt, 100);
      if (n === 0) Sound.unset('evSeed'); else Sound.set('evSeed', n);
      UI.announce(`Chain ${n}: another ledger from the same sigil.`);
    };
    evoBox = UI.check({ label: 'Each pass, the letters move other things', checked: true,
      title: 'Each pass, the letters also take hold of other knobs to move, or the same over other ranges (Motion). Off: they move as written on every pass',
      onChange: (v) => { if (!app.sigil) return; if (v) Sound.unset('mEvo'); else Sound.set('mEvo', 0); } });

    el.append(
      UI.note('Each time the rite comes round it is sealed into a ledger: a chain of blocks, each the hash of the one before, each read as genes (the key, how far the letters reach, which parts are in front, the colour of the sound). An algorithm turns the chain into music. Pass 1 is the genesis; a render evolves exactly as the stage does.'),
      terrain, readout,
      chainEl,
      h('div', { class: 'ev-scrub' },
        UI.button('◀', () => stepView(-1), { 'aria-label': 'Previous block', title: 'The block before' }), scrub, scrubLbl,
        UI.button('▶', () => stepView(1), { 'aria-label': 'Next block', title: 'The block after' }), followBtn),
      h('div', { class: 'ev-h' }, 'Algorithm'),
      pad, standLbl,
      mk('evolve', 'Evolution', 'How much of the ledger is heard. At zero every pass is the first', 0.5),
      mk('evRate', 'Rate', 'How fast the algorithm is walked: slow, and the rite changes over many passes; fast, and every pass is a leap', 0.5),
      h('div', { class: 'ev-h' }, 'What evolves'),
      mk('evKey', 'Key', 'How far each pass may move the key: round the circle of fifths, to the dominant, the subdominant and further', 0.5),
      mk('evMix', 'Parts', 'How far each pass brings some parts forward and lets others recede', 0.6),
      mk('evTimbre', 'Colour', 'How far each pass moves the colour of the sound: brightness, wavetable, layer, chorus, echo (in the arcade: its macros)', 0.7),
      mk('evMotion', 'Reach', 'How far each pass lets the letters reach further, or holds them back', 0.6),
      evoBox,
      h('div', { class: 'ev-h' }, 'Chain'),
      h('div', { class: 'sgrow ev-seed' },
        UI.button('◀', () => seed(-1), { 'aria-label': 'Previous chain', title: 'Another chain minted from the same sigil' }), seedLbl,
        UI.button('▶', () => seed(1), { 'aria-label': 'Next chain', title: 'Another chain minted from the same sigil' })),
      h('div', { class: 'sgrow' }, UI.button('Reset evolution', () => {
        if (!app.sigil) return;
        for (const k of ['evolve', 'evAlg', 'evRate', 'evSeed', 'evTimbre', 'evMix', 'evKey', 'evMotion', 'mEvo']) Sound.unset(k);
        UI.announce('Evolution: back to the sigil’s own.');
      }, { title: 'Back to the sigil’s own evolution' })));
    bindPad();
    refresh();
  } });

  Hooks.on('ledger', () => { lastKey = ''; refresh(); });
  Hooks.on('stop', () => { peek = null; });
  Hooks.on('song', () => { lastKey = ''; refresh(); });
  Hooks.on('cast', () => { lastKey = ''; refresh(); });
  Hooks.on('stop', () => setTimeout(refresh, 0));
  Sound.subscribe(() => setTimeout(refresh, 0));
  UI.whenReady(refresh);

  return { refresh, ledger: ledgerNow };
})();

if (typeof window !== 'undefined') window.EvolutionPanel = EvolutionPanel;

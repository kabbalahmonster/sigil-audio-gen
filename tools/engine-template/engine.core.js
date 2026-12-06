'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   __NAME__ — a sound engine. The page's half: what it is, and how it arranges a score.
   Its voices are in src/dsp/engines/__ID__.voices.js. Rules: docs/BUILDING-ENGINES.md.
   `npm run engines` holds this engine to the contract: run it after every change.

   This is the working template engine: one voice, plain as can be, playing every part. It is
   real and it passes the contract. Change what it sounds like; keep what it promises.
   ══════════════════════════════════════════════════════════════════════════ */
(() => {
  const KIND = __KIND__;   // its voices' kind numbers (32…63, each taken by one engine): the same number as in its voices file

  SoundEngines.register({
    id: '__ID__',
    index: __INDEX__,      // ⚠ kept in patches and shared links: FOR EVER. Never reuse or change it.
    name: '__NAME__',
    blurb: 'One clear voice playing every part. Replace this with what your engine is.',
    /** Only when its voices are loaded: a host without them keeps the cube. */
    ready: () => typeof SigilDSP !== 'undefined' && !!globalThis.Sigil__ID__Voices,

    /* ── THE MACROS: patch fields, so saved per sigil and carried in a link ─────
       fields: name → [a short code found nowhere else, lowest, highest].  The name must be unique across engines: prefix it. */
    macros: {
      fields: { __ID__Tone: ['__C__t', 0, 1], __ID__Body: ['__C__b', 0, 1], __ID__Space: ['__C__s', 0, 1] },
      defaults: { __ID__Tone: 0.5, __ID__Body: 0.5, __ID__Space: 0.3 },
      /** The sigil's own sound, from a stream of its own, drawn in a FROZEN order: only ever append. */
      derive(hash) {
        const R = stream(hash, '__ID__');
        return { __ID__Tone: R.range(0.3, 0.8), __ID__Body: R.range(0.3, 0.8), __ID__Space: R.range(0.15, 0.5) };
      },
      /** The macros in force, each in its range. */
      params: (P) => ({ tone: clamp(P.__ID__Tone ?? 0.5, 0, 1), body: clamp(P.__ID__Body ?? 0.5, 0, 1), space: clamp(P.__ID__Space ?? 0.3, 0, 1) }),
    },

    /* ── MOTION: what the sigil's letters may take hold of (05d) ─────────────────
       Each mover moves one section column, which its voices read at note-on: so a mover is heard, the same live and in a render.
       Use the columns BRIGHT and ECHO, and M0…M5, which are this engine's own. d: how far one mover takes it. src: the gestures that suit it,
       likeliest first. fam: flow · air · body · strike (also what its waves look like in the visuals). lead: heard in every part: at least two. */
    motion: {
      params: {
        __ID__Tone:  { fam: 'air',  label: 'Tone',  col: 'BRIGHT', lo: 0, hi: 1, d: 0.3, src: ['pen', 'phrase', 'breath', 'section'], lead: true },
        __ID__Body:  { fam: 'body', label: 'Body',  col: 'M0',     lo: 0, hi: 1, d: 0.3, src: ['phrase', 'section', 'breath'], lead: true },
        __ID__Space: { fam: 'flow', label: 'Space', col: 'ECHO',   lo: 0, hi: 1, d: 0.25, src: ['phrase', 'breath', 'swell', 'throw'] },
      },
      tone: ['__ID__Tone', '__ID__Body'],
      maxActive: 3,
    },

    /* ── EVOLUTION: the colours the ledger (05m) may move, pass by pass ─────────── */
    evolve: {
      timbre: [
        { id: 'tone',  label: 'Tone',  col: 'BRIGHT', range: 0.45, lo: 0, hi: 1, bloom: 1 },
        { id: 'body',  label: 'Body',  col: 'M0',     range: 0.5,  lo: 0, hi: 1, bloom: 1 },
        { id: 'space', label: 'Space', col: 'ECHO',   range: 0.35, lo: 0, hi: 1, bloom: 1 },
      ],
    },

    /** One section's row. `out[o + PA.X]`. Clear what the cube's chain would otherwise colour you with, then write your macros. */
    section(out, o, { macros: A, PA }) {
      out[o + PA.BRIGHT] = A.tone;
      out[o + PA.ECHO] = 0.05 + 0.6 * A.space;
      out[o + PA.CHORUS] = 0; out[o + PA.GRIT] = 0; out[o + PA.BITS] = 16; out[o + PA.HOLD] = 1; out[o + PA.FOLD] = 0; out[o + PA.DRIVE] = 0;
      out[o + PA.M0] = A.body;
    },

    /** The score, as rows. Every part of the score must be given something to play, on the bus it belongs to, kit included. */
    compile({ score, lens, tools: T }) {
      const { BUS, EV } = T, list = T.eventsOf(score, lens), W = T.writer(list.length);
      const tone = (ev, bus, midi, o = {}) => {
        const r = W.put(ev, KIND, bus, T.mtof(midi));
        W.rows[r + EV.P0] = o.dec ?? 0.5; W.rows[r + EV.P1] = o.sus ?? 0.6; W.rows[r + EV.PAN] = o.pan ?? ev.pan ?? 0;
        W.rows[r + EV.AUX] = o.held ? 1 : 0;       // a held note says so here: a seek restarts it
        if (o.vel != null) W.rows[r + EV.VEL] = o.vel;
        return r;
      };
      for (const ev of list) {
        const v = ev.vel ?? 0.8;
        switch (ev.type) {
          case 'lead': tone(ev, BUS.lead, ev.midi); break;
          case 'harm': tone(ev, BUS.harm, ev.midi, { vel: v * 0.8 }); break;
          case 'bell': tone(ev, BUS.bell, ev.midi + 12, { dec: 0.3, sus: 0, vel: v * 0.8 }); break;
          case 'bass': tone(ev, BUS.bass, ev.midi, { dec: 0.3, sus: 0.8 }); break;
          case 'drone': tone(ev, BUS.drone, ev.midi, { dec: 1, sus: 0.9, held: true, vel: v * 0.6 }); break;
          case 'arp': case 'comp': tone(ev, BUS[ev.bus] ?? BUS.arp, ev.midi, { dec: 0.2, sus: 0, vel: v * 0.7 }); break;
          case 'pad': for (const m of (ev.midis || []).slice(0, 4)) tone(ev, BUS.pad, m, { dec: 1, sus: 0.8, held: (ev.dur || 0) > 2, vel: v * 0.35 }); break;
          // the kit: on its own bus, every stroke. (Here, a short tone. A real engine gives each of these its own sound.)
          case 'kick': tone(ev, BUS.drums, 33, { dec: 0.16, sus: 0, vel: v }); break;
          case 'snare': case 'clap': case 'rim': tone(ev, BUS.drums, 62, { dec: 0.06, sus: 0, vel: v * 0.6 }); break;
          case 'hat': case 'ride': case 'shaker': tone(ev, BUS.drums, 96, { dec: 0.02, sus: 0, vel: v * 0.3 }); break;
          case 'tom': case 'perc': tone(ev, BUS.drums, 45, { dec: 0.1, sus: 0, vel: v * 0.7 }); break;
          case 'crash': case 'swell': tone(ev, BUS.bell, 84, { dec: 0.5, sus: 0, vel: v * 0.2 }); break;
        }
      }
      return W.finish();
    },

    /** How it wants the hall: how much is sent, and how big it is. */
    space: (spec) => { const s = clamp(spec.P.__ID__Space ?? 0.3, 0, 1); return { send: 0.3 + 1.2 * s, size: 0.7 + 0.6 * s }; },

    /** A note played by hand (the keys, a click on a letter). T.row makes the row. dur 0: held until let go. */
    liveNote: (midi, deg, vel, timbre, A, T) => T.row({ kind: KIND, bus: 'fx', f: T.mtof(midi), dur: 0, vel, p: [0.5, 0.7] }),

    /* ── ITS PANEL: knobs for its macros, drawn for you. `name` is the patch field. ── */
    ui: {
      groups: [['Sound', [
        { name: '__ID__Tone', label: 'Tone', min: 0, max: 1, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%`, hint: 'how bright it is' },
        { name: '__ID__Body', label: 'Body', min: 0, max: 1, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%`, hint: 'how much weight it has' },
        { name: '__ID__Space', label: 'Space', min: 0, max: 1, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%`, hint: 'the hall and the echo around it' },
      ]]],
      // paint(canvas, soundState) { … }   optional: a picture of what it is doing, repainted while the panel is open
    },
  });
})();

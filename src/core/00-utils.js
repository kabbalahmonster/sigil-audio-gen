'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   §0  UTILITIES · HOOKS · PREFS
   --------------------------------------------------------------------------
   Small pure helpers used everywhere, plus the two pieces of shared
   infrastructure that every feature module is allowed to touch:

     Hooks  — an event + filter bus (the ONLY coupling point between the
              core and the feature modules)
     Prefs  — namespaced, never-throwing localStorage

   TAU is a full turn (2π) because this project thinks in circles.
   ══════════════════════════════════════════════════════════════════════════ */

/* ── §0.0 PRIMITIVES ───────────────────────────────────────────────────── */

/** `document.querySelector`, shortened. Used pervasively; never for lists. */
const $ = (s) => document.querySelector(s);

/** Promise-based sleep. The reduction ceremony is written as async/await. */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** One full turn in radians. */
const TAU = Math.PI * 2;

/** True modulo: always returns a value in [0, m). JS `%` keeps the sign. */
const mod = (n, m) => ((n % m) + m) % m;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;

/** Cosine ease-in-out: gentle start and end, like a hand lifting a pen. */
const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));

/**
 * Build a CSS rgba() string from a [r,g,b] triple and an alpha.
 * Alpha is clamped and fixed to 3 dp so the string stays stable (cheap for
 * the canvas fillStyle/strokeStyle cache).
 */
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(a, 0, 1).toFixed(3)})`;

/** Shared UTF-8 encoder (hashing, MIDI text events, Ogg comments). */
const te = new TextEncoder();

/** The canvas font stack. Mirrors --serif in core.css. */
const SERIF = '"Cormorant Garamond","EB Garamond","Iowan Old Style",' +
              '"Palatino Linotype",Palatino,Georgia,serif';

/* ── §0.1 HOOKS ────────────────────────────────────────────────────────────
   A tiny event + filter bus.

     Hooks.on(name, fn, priority = 0)  → returns an unsubscribe function
     Hooks.emit(name, ...args)           notify every listener
     Hooks.filter(name, value, ...a)     pipe a value through listeners; a
                                         listener returns a replacement, or
                                         undefined to keep the current value
                                         (it may also mutate objects in place)

   Listeners run in ASCENDING priority. Errors are caught per listener, so one
   faulty module can never stop the performance — it only logs.

   See README § "Extending SIGIL" for the catalogue of hook names and the
   shape of each payload. Adding a new hook is cheap; removing one is a
   breaking change for every module.
   ─────────────────────────────────────────────────────────────────────────── */
const Hooks = {
  /** @type {Map<string, {fn: Function, priority: number}[]>} */
  _m: new Map(),

  on(name, fn, priority = 0) {
    const list = (this._m.get(name) || []).concat({ fn, priority });
    list.sort((a, b) => a.priority - b.priority);
    this._m.set(name, list);
    return () => this.off(name, fn);
  },

  off(name, fn) {
    const l = this._m.get(name);
    if (l) this._m.set(name, l.filter((x) => x.fn !== fn));
  },

  emit(name, ...args) {
    for (const { fn } of this._m.get(name) || []) {
      try { fn(...args); } catch (e) { console.error(`[hook:${name}]`, e); }
    }
  },

  filter(name, value, ...args) {
    for (const { fn } of this._m.get(name) || []) {
      try {
        const r = fn(value, ...args);
        if (r !== undefined) value = r;
      } catch (e) { console.error(`[filter:${name}]`, e); }
    }
    return value;
  },
};

/* ── §0.2 PREFS ────────────────────────────────────────────────────────────
   Namespaced JSON localStorage under the `sigil.` prefix.

   It NEVER throws: private-browsing modes and full quotas simply fall back to
   defaults (get) or silently no-op (set). Nothing in the app may depend on a
   write having succeeded.
   ─────────────────────────────────────────────────────────────────────────── */
const Prefs = {
  get(k, d) {
    try {
      const v = localStorage.getItem('sigil.' + k);
      return v == null ? d : JSON.parse(v);
    } catch { return d; }
  },
  set(k, v) {
    try { localStorage.setItem('sigil.' + k, JSON.stringify(v)); }
    catch { /* quota exceeded or storage disabled — intentionally ignored */ }
  },
};

/* ── §0.9 SOUND ENGINES: the registry ───────────────────────────────────────
   The cube is built in. Every other engine is one descriptor, registered once, and the rest of SIGIL asks
   this registry and never names an engine: the compiler, Motion, the ledger, Vision, the patch and the Sound
   panel. See docs/BUILDING-ENGINES.md. Run `node tools/new-engine.mjs <id>` to start one; `npm run engines`
   holds every registered engine to the contract.

   `index` is the number kept in a patch and a shared link, so it is FOR EVER: never reuse or change one.
   ─────────────────────────────────────────────────────────────────────────── */
const SoundEngines = (() => {
  const byId = new Map(), byIndex = new Map(), listeners = [];
  const required = ['id', 'index', 'name', 'compile', 'section', 'liveNote', 'macros', 'motion'];
  function register(d) {
    for (const k of required) if (d[k] === undefined) throw new Error(`SoundEngines.register: "${d.id || '?'}" is missing "${k}" (docs/BUILDING-ENGINES.md)`);
    if (!/^[a-z][a-z0-9]*$/.test(d.id) || d.id === 'cube') throw new Error(`SoundEngines.register: bad id "${d.id}"`);
    if (!(d.index >= 1 && d.index <= 63) || d.index !== (d.index | 0)) throw new Error(`SoundEngines.register: "${d.id}" index must be a whole number from 1 to 63`);
    if (byIndex.has(d.index) && byIndex.get(d.index).id !== d.id) throw new Error(`SoundEngines.register: index ${d.index} is taken by "${byIndex.get(d.index).id}"`);
    byId.set(d.id, d); byIndex.set(d.index, d);
    for (const fn of listeners) fn(d);
    return d;
  }
  return {
    register,
    /** Be told of each engine, those already here first. For the tables that are filled in from them. */
    onRegister(fn) { listeners.push(fn); for (const d of byId.values()) fn(d); },
    /** By id or by index. Nothing for the cube, which is not a descriptor. */
    get(x) { return (typeof x === 'number' ? byIndex.get(x) : byId.get(x)) || null; },
    /** The engine a patch asks for, if it is here and can play (its voices loaded); otherwise null, and the cube plays. */
    of(P) {
      const d = P ? byIndex.get(P.engine | 0) : null;
      return d && (!d.ready || d.ready()) ? d : null;
    },
    /** Every registered engine, in index order. */
    list() { return [...byIndex.values()].sort((a, b) => a.index - b.index); },
    /** Every engine's macros for a sigil: its defaults and its own derived values, all dealt from each engine's own stream. */
    own(hash) {
      let o = {};
      for (const d of byIndex.values()) o = { ...o, ...d.macros.defaults, ...(d.macros.derive ? d.macros.derive(hash) : {}) };
      return o;
    },
    /** Is this patch field one of an engine's macros? */
    isMacro(k) { for (const d of byIndex.values()) if (k in d.macros.defaults && k !== 'engine') return true; return false; },
  };
})();
if (typeof window !== 'undefined') window.SoundEngines = SoundEngines;

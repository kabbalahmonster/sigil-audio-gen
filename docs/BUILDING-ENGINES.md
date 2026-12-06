# Building a sound engine

The rules for adding a sound engine to SIGIL, and how to check it. Read `AGENTS.md` first.

## The one idea

An engine is **one descriptor and one voices file**. It takes the same score every engine gets and decides how to play
it. Everything else in SIGIL (Motion, Evolution, renders, stems, mastering, the visuals, the patch, shared links, the
Sound panel) asks the registry and works by itself.

**You should not need to change any core file.** If you think you do, stop and say so: that is a gap in the harness, to be
fixed for every engine, not worked around in yours.

## Quick start

```bash
node tools/new-engine.mjs glass "Glass"   # writes the two files, and loads them from the page, the worklet and the render worker
npm run engines -- --engine glass         # the contract: it passes before you change a thing
npm run audio-bench -- --engine glass     # what it costs
```

You now have a working, tested, selectable engine that sounds plain. Open the two files and make it yours, running the
contract as you go:

| File | Thread | What goes there |
|---|---|---|
| `src/core/engines/<id>.js` | the page | The descriptor: macros, movers, how it arranges a score |
| `src/dsp/engines/<id>.voices.js` | the audio thread | The voices: `init` and `render` |

## How a note gets to the speaker

```
the score (events in beats) → your compile() → rows (a flat Float64Array)
your macros → your section() → the section row, one per section
                                   ↓ both sent to the audio thread, and to every render worker
the core reads a row at its exact sample → your init(), which reads the section row → your render(), each block
                                   ↑
             the movers (Motion) and the ledger (Evolution) lay themselves over the section row
```

So: **read anything you want moved from the section row, at note-on.** Then the letters move it, each pass changes it,
and a render does exactly what the stage does, without your writing any of that.

## The descriptor

`SoundEngines.register({...})`. Required fields are refused by name if missing.

| Field | What it is |
|---|---|
| `id` | Lowercase letters and digits. For ever. It names its random streams |
| `index` | 1…63. **Kept in every patch and shared link: never reuse or change it** |
| `name`, `blurb` | What the panel shows |
| `ready()` | True when its voices are loaded. If not, the cube plays |
| `macros` | `fields` (name → `[short code, lo, hi]`), `defaults`, `derive(hash)`, `params(P)`, and optional `integer` and `fixed` lists. Prefix names with your id. Patch codes must be unique: it throws if not |
| `motion` | `params` (below), `tone` (the two that say "the sound moving"), `maxActive` |
| `evolve` | `timbre`: the colours a pass may change, `[{ id, label, col, range, lo, hi, bloom, gate }]` |
| `section(out, o, { P, spec, macros, sec, si, PA, num })` | Write this section's row. Zero the cube's `CHORUS GRIT FOLD DRIVE`, set `BITS 16` and `HOLD 1` unless you want them |
| `compile({ score, sigil, spec, Ps, lens, DS, macros, song, tools })` | Return `{ events, count }`. Use `tools.eventsOf` and `tools.writer` |
| `space(spec)` | Optional. `{ send, size }`: how it wants the hall |
| `liveNote(midi, deg, vel, timbre, macros, T)` | One row for a note played by hand. `dur: 0` means held until let go |
| `ui` | Optional. `groups: [[title, [knob…]]]`, knobs drawn for you, and `paint(canvas, soundState)` |

### Macros and columns

`PA.M0 … PA.M5` are **yours**: six section columns only the playing engine reads. Also usable: `BRIGHT` and `ECHO`. Do not add columns to the core.

### Movers

```js
myTone: { fam: 'air', label: 'Tone', col: 'BRIGHT', lo: 0, hi: 1, d: 0.3, src: ['pen', 'phrase', 'breath'], lead: true },
```

| Key | Meaning |
|---|---|
| `fam` | `flow`, `air`, `body` or `strike`. Which kind of letter tends to take it, **and how it looks in the visuals** |
| `col` | The section column it moves |
| `lo`, `hi` | Its range. The core turns back at a limit |
| `d` | How far one mover takes it at full depth |
| `src` | Gestures that suit it, likeliest first: `pen sway breath phrase section rite rings swell throw`. Put continuous ones first |
| `lead` | Heard in every part. At least two must be: the first two letters only ever take these, so no sigil stands still |
| `gate` | Only moves what is already on |

### Writing rows

```js
const { BUS, EV } = T, list = T.eventsOf(score, lens), W = T.writer(list.length);
for (const ev of list) {
  const r = W.put(ev, MY_KIND, BUS.lead, T.mtof(ev.midi));   // beat, seed, velocity, duration, turnaround flag: done
  W.rows[r + EV.P0] = 0.4;                                   // your numbers: P0…P5, F0, AUX, PAN
}
return W.finish();
```

**Every part must be played:** `lead harm bell bass drone arp comp pad kick snare clap rim hat ride shaker tom perc crash swell`.
On the bus it belongs to: `BUS.lead harm bell bass drone arp pad drums`. The kit goes on `BUS.drums`, which is how the mixer, stems and the key all find it.

### Writing voices

```js
registerVoice(KIND, init, render, { own: true, pitched: true, f0: true, chordP: 0 });
```

- `KIND` is 32…63, unique to your engine. `new-engine.mjs` picks a free one.
- `pitched`: the ledger's key moves `F` (and `F0` with `f0`, and `chordP` of `P0…`). The kit's bus is never moved.
- `AUX = 1` on a row means **held**: a seek restarts it.
- `v.slot` decides who is stolen first. `-1` carries the music. See `SLOT_*` in `sigil-arcade.js`.

## The rules

**The audio thread (it must never skip)**
1. **`render` allocates nothing.** No `new`, `[]`, `{}`, closures, spread, or strings. State lives on the voice: `v.p v.ph v.inc v.lv v.dk v.cf v.fs v.q`.
2. A block has 2.67 ms at 48 kHz, and that is all of them together. Work things out in `init` or once per sub-block. Read fields into `const`s at the top of `render` and write them back at the end.
3. No `Math.sin` or `Math.pow` per sample if it can be helped: `sinAt`, and multiplicative decays (`decayOf`).
4. Avoid denormals: stop or clamp a state that decays toward zero.
5. A voice **adds** into `L` and `R` from `from` up to `n`, and sets `v.active = false` when done. Every note must end. Honour `v.kd` (`kf *= kd`): that is how a stolen voice dies.
6. Costing no more than half as much again as the cube is the contract's limit. A governor sheds voices if the machine falls behind: do not depend on it.

**Determinism**
7. **No `Math.random`, no clock, nowhere.** Noise is an integer xorshift from `v.rng`, seeded from the row, so a render equals a performance.
8. `derive` draws from `stream(hash, '<id>')` in a **frozen order: only ever append**. Do not touch any other stream.
9. A note depends only on its row and the section row at its beat, never on where a block fell.
10. **Nothing else may move.** With your engine registered the cube and every other engine are bit for bit what they were.

**Considerations you get for free, if you follow the above**
- Motion: read your columns at note-on. Evolution: list your colours. Do not build your own LFOs for these.
- Renders, stems, mastering: the same rows through the same core. Do not special-case them.
- The visuals: they read your movers' `fam`. Choosing your engine never chooses a visual style.
- The live Lens, the turnaround between passes: `eventsOf` and `writer` handle them.
- Shared links and saved sigils: your `fields` become patch fields.

## What the contract checks

`npm run engines` finds your engine by itself. It holds it to: the descriptor; nothing else moving; every part played, in order, on the right bus; movers taking real columns, within range, evolving, and **heard**; the ledger; finite, bounded, not silent, and ending; deterministic, and the same across render segments; no garbage and a fair cost; **every note on its own sample across a pass's wrap**; the understudy unheard; a seek restarting held notes; a hand-played note; the patch round-tripping; Vision following; and being loaded in all three places.

Then check the real thing, since Node cannot:

```bash
node tools/visual-check.mjs --out /tmp/a --audio --audio-seconds 8   # the real worklet: load, overruns, the panel button, a render worker
```

## Done means

- [ ] `npm run engines -- --engine <id>` passes, and `npm run golden` still matches.
- [ ] `npm run audio-bench`: "hot" mean under about 40% on a modest laptop.
- [ ] `tools/visual-check.mjs --audio`: panel button there, a render's peak above zero, no page errors.
- [ ] **You have listened to it**, or told the user plainly that no one has. Specs cannot tell you it sounds good.
- [ ] Each part sounds distinct, and the kit reads as a kit.
- [ ] Its row is in the readme's engines section.

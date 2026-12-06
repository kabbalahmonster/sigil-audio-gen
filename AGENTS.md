# Building on SIGIL

Start here, whoever you are. SIGIL turns a sentence into a sigil, a song and a picture, deterministically. It is static
files: there is no build step, so `./serve.sh` runs it.

**The readme is the full reference.** Its *Determinism contract* is the most important section in the project.

## What are you building?

| Task | Read | Start with |
|---|---|---|
| A sound engine | [docs/BUILDING-ENGINES.md](docs/BUILDING-ENGINES.md) | `node tools/new-engine.mjs <id> "<Name>"` |
| A visual style | [docs/BUILDING-VISUALS.md](docs/BUILDING-VISUALS.md) | `VisionScenes.scene({...})` |
| Anything else | `readme.md`: *Architecture*, *Extending SIGIL* | |

## Rules that apply to everything

1. **Same sigil, same everything.** Never reorder, insert or remove a draw from an existing `stream(hash, label)`. New randomness opens its own labelled stream. No `Math.random` or clock in anything that is part of the sound or the score.
2. **Prove nothing else moved.** `npm run golden` must still match. If it does not and you did not mean it to, you broke every sigil there has ever been.
3. **The stage and a render are the same code.** Anything audible goes through the DSP core, so it plays identically live and in a file. There is no second model of anything: motion is evaluated only by `SigilDSP.autoPass`, `autoCurve` and `autoApply`.
4. **The audio thread never waits.** Nothing allocates in `process()`. Never make it do something slow: compile on the page, and send it the tables.
5. **The sound comes first.** Visuals yield to it, automatically, on the same machine.
6. **Sound and pictures are set apart.** No engine, mood or rite ever chooses a visual style, and the reverse. They may share a name and no more.
7. **The seal is the show.** Everything draws under it.
8. **Access is not optional.** New controls get labels, new state gets announced, reduced motion is honoured, and nothing strobes.
9. Comment *why*, not *what*, and match the register of the code around you.

## Testing

```bash
npm run golden        # the determinism baseline: seconds. Always.
npm run engines       # every sound engine against the contract (node --expose-gc)
npm run audio-bench   # what each engine costs the audio thread
npm run vision        # the movers' picture
npm run visions       # the full scenes
npm run framebuffer   # retro rendering
npm run check         # every file parses
```

Other specs (`drums motion master style rite flow deliver voices arcade evolve`) cover their own areas, and most take `:quick`.

**The real browser:** specs cannot see a picture or hear a glitch. Use this, and read what it gives you:

```bash
node tools/visual-check.mjs --out /tmp/v                     # every style, both stages: screenshots, frame rates, page errors
node tools/visual-check.mjs --out /tmp/v --rung 4            # the same in retro (0 hi-fi … 5 the lowest retro)
node tools/visual-check.mjs --out /tmp/a --audio             # the real worklet: load, overruns, every engine, a render worker
node tools/visual-check.mjs --out /tmp/v --floor             # what this machine can do at all
```

It runs without a GPU, like a weak machine. Check the load average (`uptime`) before believing its numbers: a busy machine looks like a slow engine.

## Be honest in your report

Say what you ran and what you did not. **If you have not heard it, say so: a spec cannot tell you it sounds good, and a screenshot cannot tell you it moves well.**

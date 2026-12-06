# Building a visual style

The rules for adding a style to SIGIL's visual engine, and how to check it. Read `AGENTS.md` first.

## The one idea

A visual style is **a picture of the same score, drawn under the seal**. The seal is the show. A style never decides what
the music does and is never chosen by the music: the listener picks it, and no engine, mood or rite ever does. A style may
share a name with a sound engine and nothing else.

## Quick start: a scene in 20 lines

Put it in `src/modules/` and load it after `m25-visions.js` in `index.html`, or add it to `m25-visions.js`.

```js
VisionScenes.scene({
  id: 'mine', label: 'Mine · what it is, in a few words',
  aether: 0.2,                 // how much of the movers' field shows through, 0…1
  width: [480, 320, 220],      // buffer width at quality 0, 1, 2 (hi-fi)
  retroW: 320,                 // the most it may be in retro; it becomes a whole division of the frame
  slow: true,                  // true if compute is dear: then it runs every other frame or less
  compute(c, s) {              // write opaque pixels (0xAABBGGRR) into s.px, s.W × s.H. No canvas here.
    const { abs, twist, swell } = c.fr;
    for (let y = 0, o = 0; y < s.H; y++) for (let x = 0; x < s.W; x++, o++) {
      const v = c.A.bands[(x * 48 / s.W) | 0] * (y / s.H);
      s.px[o] = (0xff000000 | ((v * 255) & 255) << 8) >>> 0;
    }
  },
  show(c, s) { VisionScenes.present(c.g, s, c.w, c.h, { bloom: 0.4 }); },   // bloom is ignored in retro
});
```

It joins the Style menu and the `N` key by itself. `present` handles hi-fi and retro. Check it:

```bash
node tools/visual-check.mjs --out /tmp/v --styles mine --stages full,contained --rung 0   # hi-fi
node tools/visual-check.mjs --out /tmp/v --styles mine --stages full,contained --rung 4   # retro, 180 lines
```

**Look at the screenshots.** Both stages, both ways of drawing.

## What a style is told

`draw(c)` (and `compute`, `show`) receive:

| Field | What it is |
|---|---|
| `c.g` | Where to draw: a real canvas context, or the Framebuffer pen in retro. Same interface. Already `translate`d to the picture's rectangle |
| `c.w`, `c.h` | The picture's rectangle. **Draw as if this were the screen.** Do not read `innerWidth` or `r.w` |
| `c.F` | The seal: `cx`, `cy`, `R`, `base`, in that rectangle |
| `c.T` | The wheel's transform this frame. `polar(slot, radius, c.T, c.F)` is where a letter stands |
| `c.stage` | 0 contained … 1 full screen, travelling. `c.outer`: how far from the seal to reach. `c.span`: how wide |
| `c.beat`, `c.fr.abs` | The score's beat, and beats since the rite began, unbroken across passes. **All animation is a function of these** |
| `c.fr` | The movers (Vision, §5n): `.sources[j]` `{ letter, slot, theta, x, e, fam, quiet }`, and `.flow .air .body .strike .twist .swell .fold .petals .still .amount` |
| `c.rim`, `c.lat` | The movers bent round the wheel, and across the screen: `.B` bulge, `.S` fracture, `.L` light, by column |
| `c.A` | The sound: `.bands` (48, 0…1), `.wave` (64, −1…1), `.peaks`, `.bass .mid .high .level .hue`, `.kick .snare` |
| `c.hist`, `c.histRows`, `c.histBins`, `c.histHead` | The last few seconds of spectrum |
| `c.song`, `c.sig`, `c.ph`, `c.sec`, `c.cur` | The score, the sigil, the phrase, the section, the note the pen is at |
| `c.quality` | 0, 1 or 2: spend less as it rises |
| `c.r` | The renderer. `c.r.retro` is non-zero in retro, `c.r.pal` the palette `{ bg, line, accent }` |

## The rules

**Determinism**
1. **No `Math.random`, no clock, no state between frames** that changes the picture. Motion comes from `c.fr.abs` and `c.beat`. A seek must land on the right picture at once.
2. Anything the sigil decides comes from **a stream of its own**: `stream(sig.hash, 'visions:mine')`, drawn in a frozen order. Only ever append.
3. Audio (`c.A`) is the only thing measured and not written. Everything else must come out the same given the same audio.
4. Work out pixels and geometry in pure functions where you can (`src/core/05o-visions.js`), so `tests/visions.spec.mjs` can pin them.

**The seal comes first**
5. A style draws under the wheel. Never draw over the seal, and do not paint the wheel's region so bright that the seal has to fight it.
6. Use `c.r.pal`, or colours turned from it (`Visions.turn`). A sigil's palette and High Contrast must still work.

**The movers**
7. **Bend with the letters**, under the letter doing it: flow twists, body heaves, air lights, strike breaks. Read `c.rim`, `c.lat` or `c.fr.sources`.
8. With Field at zero (`c.fr.amount` 0) or no table at all it must still be a scene, not a black screen.

**Both stages**
9. Draw as if `c.w × c.h` were the screen and it works in both. Use `c.stage`, `c.outer` and `c.span` to fit. Contained: the renderer closes a disk over you, and you need do nothing.

**Both ways of drawing**
10. Draw only with what the pen has: `beginPath moveTo lineTo arc closePath stroke fill fillRect drawImage fillText save restore translate rotate scale setTransform globalAlpha globalCompositeOperation lineWidth strokeStyle fillStyle font textAlign textBaseline setLineDash`.
11. **Never use in a style:** `new Path2D`, `clip`, `shadowBlur`, `filter`, or a gradient you need to see (the pen shows a gradient as its middle colour). For a soft sprite, read `g.isPen` and draw it another way.
12. In retro: faint is **dim, not dotted**. Lines stay solid. Keep filled areas few, because a big fill is what retro pays for: `if (g.isPen)` fill fewer rows. Do not lay a smooth bloom over crisp pixels.
13. Mixed pixel sizes look wrong. A scene's buffer is a whole division of the frame: `scene()` does this for you if you use it.

**Cost**
14. `compute` under about 8 ms at quality 0 on a modest laptop, and mark it `slow` if it is near that. Under load it runs less often, and that must be fine because every frame is a function of the beat.
15. Allocate buffers once (`resize`). The audio is on the same machine, and it comes first.
16. Do not read the analyser yourself: use `c.A`.

**Safety and access**
17. **Nothing strobes.** A big flash no more than about once a second, and at most one return stroke. Lightning goes through `Visions.strikes`, which enforces this.
18. Under reduced motion (`c.fr.still`) the scene stands still: no flash, no travel. `c.fr.abs` is already frozen. Do not animate from anything else.
19. Sound is not picked by a style and a style is not picked by sound: never read `Sound.engine`, a mood or a rite to change what you draw.

## A line style instead of a scene

If your style is lines over nothing, add a function to `LINES` in `m13-sound-visuals.js` (see `orbit`). It draws on a layer in hi-fi, and straight onto the pen in retro. Colours come from `ink(t, alpha)`.

## Done means

- [ ] It looks right in hi-fi and at `--rung 4`, full screen and contained, and you have looked.
- [ ] It looks right on three different sigils, so three palettes.
- [ ] `npm run visions` and `npm run framebuffer` pass; if you added pure code, it has a test in `visions.spec`.
- [ ] `no page errors` from `tools/visual-check.mjs`, and Forget still fades out cleanly.
- [ ] It works at Field 0 and under reduced motion.
- [ ] Its row is in the readme's *full scenes* table.

#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════
   VISUAL CHECK — the real app, in a real browser, every style in every stage.
   Serves the repo on a private local port (127.0.0.1 only, for this run alone),
   drives headless Chromium through Playwright, and reports what it finds.

     node tools/visual-check.mjs --out <dir> [--text "a desire"]
          [--styles terrain,swarm] [--stages full,contained] [--seconds 4]

   For each style and stage: a screenshot, the frame rate it held, and any error.
   Then a seek check (the same beat twice draws the same field). Exits 1 on any
   page error. Needs Playwright: found in the repo's node_modules or the npx cache.
   ══════════════════════════════════════════════════════════════════════════ */
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; };
const out = resolve(arg('out', join(root, '.visual-check')));
const text = arg('text', 'to hear the burning river sing');
const seconds = +arg('seconds', 4);
const stages = arg('stages', 'full,contained').split(',');
mkdirSync(out, { recursive: true });

function playwright() {
  const require = createRequire(import.meta.url);
  try { return require('playwright'); } catch { /* look in the npx cache */ }
  const cache = join(homedir(), '.npm', '_npx');
  if (existsSync(cache)) for (const d of readdirSync(cache)) {
    const p = join(cache, d, 'node_modules', 'playwright');
    if (existsSync(p)) return createRequire(join(cache, d, 'node_modules') + sep)('playwright');
  }
  console.error('Playwright not found. Run: npx playwright install chromium');
  process.exit(2);
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  const file = resolve(root, path || 'index.html');
  if (!(file === root || file.startsWith(root + sep)) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/index.html`;

const { chromium } = playwright();
// `--gpu` uses the machine's GPU; without it Chromium rasterises in software, which is what a weak machine feels like.
const launchArgs = ['--autoplay-policy=no-user-gesture-required', '--mute-audio', ...(process.argv.includes('--gpu') ? [] : ['--disable-gpu'])];
/** Playwright's own browser if it matches; otherwise whichever Chromium is on this machine already. */
async function launch() {
  try { return await chromium.launch({ args: launchArgs }); } catch { /* version mismatch: look for one */ }
  const cache = join(homedir(), '.cache', 'ms-playwright'), found = [];
  if (existsSync(cache)) for (const d of readdirSync(cache).filter((x) => x.startsWith('chromium')).sort().reverse()) {
    for (const sub of ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-linux/headless_shell', 'chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/chrome-headless-shell']) {
      const p = join(cache, d, sub);
      if (existsSync(p)) found.push(p);
    }
  }
  found.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome');
  for (const executablePath of found) if (existsSync(executablePath)) {
    try { const b = await chromium.launch({ executablePath, args: launchArgs }); console.log('browser:', executablePath); return b; } catch { /* the next */ }
  }
  console.error('No usable Chromium found. Run: npx playwright install chromium');
  process.exit(2);
}
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(url);
await page.waitForFunction(() => typeof cast === 'function' && typeof SoundVisuals !== 'undefined');
await page.evaluate((t) => cast({ text: t, quick: true }), text);
await page.waitForFunction(() => app.mode === 'playing' && app.engine && app.engine.auto, null, { timeout: 60000 });
await page.waitForTimeout(1500);

// --rung N holds the governor on one rung of its ladder (0 hi-fi … 5 the lowest retro); --craft auto|hifi|retro sets the listener's choice.
await page.evaluate(([craft, rung]) => {
  if (craft) Stage.setCraft(craft);
  if (rung !== null) { Stage.setAdaptive(false); Stage.setCraft('auto'); Stage.setRung(rung); }
}, [arg('craft', null), arg('rung', null) === null ? null : +arg('rung')]);
await page.waitForTimeout(400);
console.log('a fresh profile opens in:', await page.evaluate(() => renderer.stage));
const styles = (arg('styles', '') || (await page.evaluate(() => SoundVisuals.modes().join(',')))).split(',');
const fps = () => page.evaluate((s) => new Promise((done) => { let n = 0, t0 = performance.now(); const tick = (t) => { n++; t - t0 < s * 1000 ? requestAnimationFrame(tick) : done(+(n / ((t - t0) / 1000)).toFixed(1)); }; requestAnimationFrame(tick); }), seconds);

// --floor: what the browser can do at all here, before any of this app's drawing.
if (process.argv.includes('--floor')) {
  const p2 = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const rate = (pg) => pg.evaluate((s) => new Promise((done) => { let n = 0, t0 = performance.now(); const tick = (t) => { n++; t - t0 < s * 1000 ? requestAnimationFrame(tick) : done(+(n / ((t - t0) / 1000)).toFixed(1)); }; requestAnimationFrame(tick); }), seconds);
  await page.bringToFront();
  await page.evaluate(() => { Stage.stop(); });
  console.log('app playing, frame loop stopped :', await fps(), 'fps');
  await page.evaluate(() => { document.querySelector('#stage').style.display = 'none'; });
  console.log('  and the canvas gone            :', await fps(), 'fps');
  await page.evaluate(() => app.engine && app.engine.ctx.suspend());
  console.log('  and the audio suspended        :', await fps(), 'fps');
  await p2.bringToFront();
  await p2.setContent('<body style="background:#000"></body>');
  console.log('blank page                       :', await rate(p2), 'fps');
  await p2.setContent(`<canvas id=c width=1280 height=720 style="position:fixed;inset:0;width:100vw;height:100vh"></canvas><script>const g=c.getContext('2d',{alpha:false});function f(t){g.fillStyle='#012';g.fillRect(0,0,1280,720);g.fillStyle='#fff';g.fillRect(t/5%1280,10,20,20);requestAnimationFrame(f)}f(0)</script>`);
  console.log('a 1280x720 canvas, one fill      :', await rate(p2), 'fps');
  await p2.setContent(`<canvas id=c width=640 height=360 style="position:fixed;inset:0;width:100vw;height:100vh;image-rendering:pixelated"></canvas><script>const g=c.getContext('2d',{alpha:false});function f(t){g.fillStyle='#012';g.fillRect(0,0,640,360);g.fillStyle='#fff';g.fillRect(t/5%640,10,20,20);requestAnimationFrame(f)}f(0)</script>`);
  console.log('a 640x360 canvas, pixelated      :', await rate(p2), 'fps');
  await p2.setContent(`<canvas id=c width=640 height=360 style="position:fixed;inset:0;width:100vw;height:100vh"></canvas><script>const g=c.getContext('2d',{alpha:false});function f(t){g.fillStyle='#012';g.fillRect(0,0,640,360);g.fillStyle='#fff';g.fillRect(t/5%640,10,20,20);requestAnimationFrame(f)}f(0)</script>`);
  console.log('a 640x360 canvas, smoothed       :', await rate(p2), 'fps');
  await browser.close(); server.close(); process.exit(0);
}

// --probe: what a frame is spent on. Each row turns one thing off, in the plainest style, and reports what that gives back.
if (process.argv.includes('--probe')) {
  const style = arg('probe-style', 'none');
  await page.evaluate((m) => { SoundVisuals.setMode(m); if (typeof Stage !== 'undefined') { Stage.setAdaptive(false); } }, style);
  const P = {
    baseline: () => {},
    'no plate': () => { window.__p = renderer.drawPlate; renderer.drawPlate = () => {}; },
    'no knock': () => { renderer.knock = () => {}; },
    'no current': () => { renderer.drawCurrent = () => {}; },
    'no aether': () => { renderer.aetherScale = 0; },
    'q2 strokes': () => { Hooks.emit('budget', 2); },
    'canvas hidden': () => { document.querySelector('#stage').style.visibility = 'hidden'; },
    'hud hidden': () => { document.querySelector('#stage').style.visibility = ''; for (const e of document.querySelectorAll('#hud,#ui,#overlay,.overlay,body > section,body > header')) e.style.display = 'none'; },
  };
  const rows = [];
  for (const [name, fn] of Object.entries(P)) {
    await page.evaluate(fn);
    await page.waitForTimeout(500);
    const f = await fps();
    const stats = await page.evaluate(() => { const s = Stage.stats(); return { rung: s.rung, label: s.label, cost: +s.cost.toFixed(1), w: renderer.cv.width, h: renderer.cv.height, dpr: +renderer.dpr.toFixed(3) }; });
    rows.push(name);
    console.log(name.padEnd(16), String(f).padStart(5), 'fps', ' js', String(stats.cost).padStart(5), 'ms', ` canvas ${stats.w}x${stats.h} dpr ${stats.dpr} rung ${stats.rung} (${stats.label})`);
  }
  await browser.close(); server.close(); process.exit(0);
}

// --audio: the real worklet, in the real browser. What each engine costs the audio thread from the first bar, and whether it ever ran short.
if (process.argv.includes('--audio')) {
  const secs = +arg('audio-seconds', 12);
  const ids = await page.evaluate(() => [{ index: 0, id: 'cube' }, ...SoundEngines.list().map((d) => ({ index: d.index, id: d.id }))]);
  await page.evaluate(() => { SoundVisuals.setMode('none'); Stage.setAdaptive(false); Stage.setCraft('retro'); Stage.setRung(4); });
  console.log('first, as it was cast (cube): load each second', await page.evaluate(async () => { const out = []; for (let i = 0; i < 4; i++) { await new Promise((r) => setTimeout(r, 1000)); out.push(Math.round(app.engine.stats.load * 100)); } return out.join(' '); }));
  for (const E of ids) {
    await page.evaluate((x) => { Sound.setEngine(x.index ? x.id : 0); app.engine.seek(app.song.total * 0.3); }, E);
    await page.waitForTimeout(1500);
    const r = await page.evaluate(async (S) => {
      const st = app.engine.stats, o0 = st.overruns, loads = []; let peak = 0, vmax = 0, press = 0; const beat0 = app.engine.beatNow(), pass0 = app.engine.passNow(), t0 = app.engine.clock.now();
      for (let i = 0; i < S * 5; i++) { await new Promise((r) => setTimeout(r, 200)); loads.push(st.load); if (st.load > peak) peak = st.load; if (st.voices > vmax) vmax = st.voices; if (st.pressure > press) press = st.pressure; }
      return { mean: loads.reduce((a, b) => a + b, 0) / loads.length, peak, vmax, press, overruns: st.overruns - o0, errors: st.errors, steals: st.steals, ctx: app.engine.ctx.state, baseLatency: app.engine.ctx.baseLatency, outputLatency: app.engine.ctx.outputLatency, engine: Sound.engine };
    }, secs);
    // and the things only the page can prove: its button is in the Sound panel, it is really what is playing, and a render worker can play it too
    const proof = await page.evaluate(async (x) => {
      const btn = document.querySelector(`[data-engine="${x.index}"]`), box = x.index ? [...document.querySelectorAll('.snd-arcade')].filter((b) => !b.hidden).length : -1;
      const job = SigilPlan.renderJob(app.song, app.sigil, { sr: 22050, spb: app.song.spb, passes: 1, spec: SigilPlan.soundSpec(app.sigil, app.song), flow: false });
      const w = new Worker('src/dsp/sigil-render.worker.js');
      const peak = await new Promise((ok) => { w.onmessage = (e) => { if (e.data.type === 'done') { let p = 0; for (const v of e.data.L) if (Math.abs(v) > p) p = Math.abs(v); ok(p); } else if (e.data.type === 'error') ok(-1); }; w.onerror = () => ok(-2); w.postMessage({ type: 'render', job, from: 6, to: 8, keep: 7 }); });
      w.terminate();
      return { button: !!btn, label: btn && btn.textContent, box, kindsPlaying: new Set(Array.from({ length: Math.min(200, job.count) }, (_, i) => job.events[i * SigilDSP.STRIDE + SigilDSP.EV.KIND] & 255)).size, firstKind: job.events[SigilDSP.EV.KIND] & 255, renderPeak: +peak.toFixed(3) };
    }, E);
    // a new sigil opens in the engine last chosen, whichever it is: this device's choice, kept in Prefs
    const remembered = await page.evaluate((x) => {
      const keep = app.sigil;
      app.sigil = buildSigil('QZX' + x.id.toUpperCase());
      Sound.attach(app.engine);
      const got = Sound.engine;
      app.sigil = keep;
      Sound.attach(app.engine);
      return got === x.index;
    }, E);
    if (!remembered) errors.push(`a new sigil did not open in ${E.id}`);
    console.log(`   ${E.id}: a new sigil opens in it ${remembered ? 'yes' : 'NO'}`);
    console.log(`   ${E.id}: panel button ${proof.button ? `"${proof.label}"` : 'MISSING'} · its controls shown ${proof.box === 1 || proof.box === -1 ? 'yes' : proof.box} · rows of kind ${proof.firstKind} · a render worker's peak ${proof.renderPeak}`);
    console.log(`${E.id.padEnd(14)} load mean ${String(Math.round(r.mean * 100)).padStart(3)}%  peak ${String(Math.round(r.peak * 100)).padStart(3)}%  voices up to ${String(r.vmax).padStart(3)}  overruns ${r.overruns}  pressure ${r.press}  errors ${r.errors}  (engine ${r.engine}, ctx ${r.ctx}, base latency ${(r.baseLatency * 1000).toFixed(1)} ms)`);
  }
  console.log(errors.length ? '\nERRORS\n' + errors.slice(0, 20).join('\n') : '\nno page errors');
  await browser.close(); server.close(); process.exit(errors.length ? 1 : 0);
}

// --audio-probe: where the audio thread's time goes in this browser, by taking things away one at a time.
if (process.argv.includes('--audio-probe')) {
  const secs = +arg('audio-seconds', 6);
  const sample = () => page.evaluate(async (S) => { const st = app.engine.stats, out = []; let v = 0; for (let i = 0; i < S * 5; i++) { await new Promise((r) => setTimeout(r, 200)); out.push(st.load); v = Math.max(v, st.voices); } return { mean: Math.round((out.reduce((a, b) => a + b, 0) / out.length) * 100), peak: Math.round(Math.max(...out) * 100), v, press: st.pressure }; }, secs);
  // the same core on the page's own thread, for comparison: how fast is this V8, with nothing else in the way?
  const hot = await page.evaluate(() => { const S = app.song, sig = app.sigil, p = SigilPlan.compile(S, sig, { lens: false, flow: true }), a = p.auto, c = new SigilDSP.Core(44100, { warm: false }), L = new Float32Array(128), R = new Float32Array(128); c.command({ type: 'plan', events: p.events, count: p.count, sections: p.sections, nSec: p.nSec, total: p.total, bpm: 60 / S.spb, passes: 0, loop: p.loop, inst: p.inst, auto: { n: a.n, step: a.step, len: a.len, lanes: a.lanes, curves: a.curves, sets: a.sets, evo: a.evo } }); c.command({ type: 'play', beat: S.total * 0.3, pass: 0 }); let b = 0; for (let i = 0; i < 4000; i++) { c.blockTime = b; b += 128 / 44100; c.process(L, R, 128); } const t = performance.now(); for (let i = 0; i < 4000; i++) { c.blockTime = b; b += 128 / 44100; c.process(L, R, 128); } return ((performance.now() - t) / 4000 / (128 / 44100 * 1000)); });
  console.log('the same core, hot, on the page thread:', Math.round(hot * 100) + '% of a block');
  await page.evaluate(async () => { Stage.stop(); await app.engine.ctx.suspend(); });
  await page.waitForTimeout(800);
  const hotBench = () => page.evaluate(() => { const S = app.song, sig = app.sigil, p = SigilPlan.compile(S, sig, { lens: false, flow: true }), a = p.auto, c = new SigilDSP.Core(44100, { warm: false }), L = new Float32Array(128), R = new Float32Array(128); c.command({ type: 'plan', events: p.events, count: p.count, sections: p.sections, nSec: p.nSec, total: p.total, bpm: 60 / S.spb, passes: 0, loop: p.loop, inst: p.inst, auto: { n: a.n, step: a.step, len: a.len, lanes: a.lanes, curves: a.curves, sets: a.sets, evo: a.evo } }); c.command({ type: 'params', motion: 1, evolve: 0.8 }); c.command({ type: 'play', beat: S.total * 0.3, pass: 0 }); let b = 0; for (let i = 0; i < 6000; i++) { c.blockTime = b; b += 128 / 44100; c.process(L, R, 128); } const t = performance.now(); let v = 0; for (let i = 0; i < 6000; i++) { c.blockTime = b; b += 128 / 44100; c.process(L, R, 128); v = Math.max(v, c.act); } return { pct: Math.round((performance.now() - t) / 6000 / (128 / 44100 * 1000) * 100), v, nsec: p.nSec }; });
  console.log('the same core, hot, on the page thread, with nothing else running:', await hotBench());
  console.log('...and again:', await hotBench());
  await page.evaluate(async () => { await app.engine.ctx.resume(); Stage.start(); });
  await page.waitForTimeout(500);
  console.log('as it is (terrain, hi-fi):', await sample());
  await page.evaluate(() => { Stage.setAdaptive(false); Stage.setCraft('retro'); Stage.setRung(4); SoundVisuals.setMode('none'); });
  console.log('lightest visuals:', await sample());
  await page.evaluate(() => { Stage.stop(); document.querySelector('#stage').style.display = 'none'; });
  console.log('no visuals at all:', await sample());
  await browser.close(); server.close(); process.exit(0);
}

// --settle S: leave it to the governor for S seconds, reporting where it goes.
if (arg('settle', null)) {
  await page.evaluate(() => { SoundVisuals.setMode(Prefs.get('visual.mode', 'terrain')); });
  for (let i = 0; i < +arg('settle') / 2; i++) {
    await page.waitForTimeout(2000);
    console.log(((i + 1) * 2 + 's').padStart(5), await page.evaluate(() => { const s = Stage.stats(); return `${s.label}  ${s.fps.toFixed(1)} fps  ${renderer.cv.width}x${renderer.cv.height}`; }));
  }
  await browser.close(); server.close(); process.exit(0);
}

const results = [];
for (const stage of stages) {
  await page.evaluate((s) => renderer.setStage(s, true), stage);
  for (const style of styles) {
    const before = errors.length;
    await page.evaluate((m) => { SoundVisuals.setMode(m); const s = app.song.sections; app.engine.seek(s[Math.min(2, s.length - 1)].start + 4); }, style);
    await page.waitForTimeout(600);
    const f = await fps();
    const shot = join(out, `${stage}-${style}.png`);
    await page.screenshot({ path: shot });
    const info = await page.evaluate(() => { const st = Stage.stats(); return { quality: renderer.quality, beat: +app.engine.beatNow().toFixed(1), label: st.label, js: +st.cost.toFixed(1), size: renderer.cv.width + 'x' + renderer.cv.height }; });
    results.push({ stage, style, fps: f, ...info, errors: errors.length - before });
    console.log(`${stage.padEnd(10)} ${style.padEnd(9)} ${String(f).padStart(5)} fps  js ${String(info.js).padStart(5)} ms  ${info.size} ${info.label}${errors.length > before ? '  ERRORS ' + (errors.length - before) : ''}`);
  }
}

// The toggle itself, as a listener meets it: the key, mid-flight, and landed.
await page.evaluate(() => { SoundVisuals.setMode('orbit'); renderer.setStage('full', true); });
await page.waitForTimeout(300);
const beforeKey = await page.evaluate(() => [renderer.stage, Sound.keysOn, document.activeElement && document.activeElement.tagName]);
await page.mouse.click(640, 300);
await page.keyboard.press('f');
await page.waitForTimeout(220);
await page.screenshot({ path: join(out, 'toggle-midway.png') });
await page.waitForTimeout(1200);
await page.screenshot({ path: join(out, 'toggle-landed.png') });
console.log('toggle key: before', beforeKey.join(' / '), '→ stage:', await page.evaluate(() => renderer.stage));

// A seek lands on the right picture: two visits to one beat read the same field.
const same = await page.evaluate(async () => {
  const seek = (b) => new Promise((ok) => { app.engine.seek(b); setTimeout(ok, 500); });
  const read = () => { const f = renderer.field; return f ? f.pass + ':' + f.sources.map((s) => s.letter + s.fam).join() : ''; };
  await seek(40); const a = read(); await seek(90); await seek(40);
  return a === read();
});
console.log('seek returns to the same movers:', same);

// Out of the rite and back, on whatever rung this run is on: Forget, the idle wheel, and casting again.
await page.evaluate(() => { const b = document.querySelector('[data-act="forget"]'); if (b) b.click(); });
await page.waitForTimeout(800);
await page.screenshot({ path: join(out, 'flow-burning.png') });
await page.waitForFunction(() => app.mode !== 'burning' && app.mode !== 'playing', null, { timeout: 20000 }).catch(() => console.log('(forget did not finish in time)'));
await page.waitForTimeout(600);
await page.screenshot({ path: join(out, 'flow-idle.png') });
await page.evaluate((t) => cast({ text: t + ' again' }), text);
await page.waitForTimeout(1200);
await page.screenshot({ path: join(out, 'flow-reducing.png') });
await page.waitForFunction(() => app.mode === 'playing', null, { timeout: 60000 }).catch(() => console.log('(the second cast did not start in time)'));
console.log('forget and cast again: back to', await page.evaluate(() => app.mode));

console.log(errors.length ? '\nERRORS\n' + errors.slice(0, 20).join('\n') : '\nno page errors');
console.log('screenshots in', out);
await browser.close();
server.close();
process.exit(errors.length ? 1 : 0);

/* ══════════════════════════════════════════════════════════════════════════
   sigil-worklet.js: the AudioWorklet host for the DSP core.
   The scheduler and every voice run here, on the audio thread. The main
   thread only sends plans (typed arrays) and small commands, and receives
   transport segments (for sync) and ~25 Hz ticks (meters, stats).

   NEVER SKIP. Everything here is for that. Nothing allocates in process(). Before the music starts the
   understudy (§6b) rehearses it in silence, so its first bars are not its first compile. And if the machine
   still cannot keep up the governor below sheds voices straight away, from the audio thread itself: a
   thinner chord is a far smaller thing to hear than a gap. Only the stage has a governor. A render has all
   the time it wants and is never touched by this, so a file is the same whatever the machine.
   ══════════════════════════════════════════════════════════════════════════ */
   import './sigil-dsp.js';
   import './sigil-voices.js';
   import './sigil-arcade.js';
   // ENGINES: voices

   class SigilEngineProcessor extends AudioWorkletProcessor {
     constructor(options) {
       super();
       const o = (options && options.processorOptions) || {};
       const D = globalThis.SigilDSP;
       // a few hundred milliseconds here, with nothing playing, is spent so that none is spent later with the audio waiting
       this.core = new D.Core(sampleRate, { ...o, warmMs: o.warmMs ?? 250 });
       this.understudy = o.understudy === false ? null : new D.Understudy(sampleRate);
       this.skip = 0;
       this.scr = new Float32Array(128);
       this.every = Math.max(1, Math.round(sampleRate / 128 / (o.tickHz || 25)));
       this.k = 0;
       this.failed = false;
       // performance.now where a worklet has it; otherwise Date.now, whose milliseconds are coarse, but which over a tick add up truly
       this.perf = typeof performance !== 'undefined' && typeof performance.now === 'function';
       this.now = this.perf ? () => performance.now() : () => Date.now();
       this.load = 0; this.spent = 0; this.quantum = (128 / sampleRate) * 1000;
       this.hotTicks = 0; this.coolTicks = 0;
       this.core.onTransport = (t, beat, bps, lo, hi, pass, reg) =>
         this.port.postMessage({ type: 'transport', t, beat, bps, lo, hi, pass, reg: !!reg });
       this.port.onmessage = (e) => {
         try {
           this.core.command(e.data);
           if (this.understudy) this.understudy.hear(e.data, this.core.playing);
         }
         catch (err) { this.port.postMessage({ type: 'error', msg: String((err && err.stack) || err) }); }
       };
       this.port.postMessage({ type: 'ready', version: D.VERSION, sr: sampleRate, perf: this.perf });
     }
   
     process(inputs, outputs) {
       const main = outputs[0], post = outputs[1];
       if (!main || !main.length || this.failed) return true;
       const L = main[0], R = main.length > 1 ? main[1] : this.scr, n = L.length;
       const t0 = this.now();
       try {
         this.core.blockTime = currentTime;
         this.core.process(L, R, n, post && post.length ? post[0] : undefined, post && post.length > 1 ? post[1] : undefined);
       } catch (err) {
         this.failed = true;   // go silent rather than spew; the host shows the error
         this.port.postMessage({ type: 'error', msg: String((err && err.stack) || err) });
         return true;
       }
       const t1 = this.now(), dt = t1 - t0;
       this.spent += dt;
       if (dt > this.quantum + (this.perf ? 0 : 1)) this.core.overruns++;   // (Date.now is good to a millisecond: only a clear overrun is counted by it)
       // The understudy has what is left over, and no more than half of it: after a block that cost d, it sits out for about d.
       const u = this.understudy;
       if (u && u.active) {
         if (this.core.playing) u.stop();
         else if (this.skip > 0) this.skip--;
         else { u.rehearse(); this.skip = Math.ceil((this.now() - t1) / this.quantum); }
       }
       if (++this.k >= this.every) {
         this.k = 0;
         const loadNow = this.spent / (this.every * this.quantum);
         this.spent = 0;
         this.load += (loadNow - this.load) * 0.3;
         this.govern(loadNow);
         this.port.postMessage(this.core.tickInfo(currentTime, this.load));
       }
       return true;
     }

     /** Near the end of what a block can spend: fewer voices, at once. Long clear of it: back again, slowly. Never in a hurry to come back. */
     govern(load) {
       const c = this.core;
       if (load > 0.72) { this.coolTicks = 0; if (++this.hotTicks >= 3 && c.pressure < 3) { c.setPressure(c.pressure + 1); this.hotTicks = -25; } }
       else { if (this.hotTicks > 0) this.hotTicks = 0; else if (this.hotTicks < 0) this.hotTicks++; if (load < 0.4 && ++this.coolTicks > 200 && c.pressure > 0) { c.setPressure(c.pressure - 1); this.coolTicks = 0; } }
     }
   }
   
   registerProcessor('sigil-engine', SigilEngineProcessor);
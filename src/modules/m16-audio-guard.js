'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   m16 · AUDIO GUARD
   --------------------------------------------------------------------------
   Keeps the music running when the browser, the tab or the OS interrupts it,
   and makes sure the visuals give way the moment the audio is short of time.

   RECOVERY   resumes a suspended or interrupted context unless the USER paused
              it (we track the user's own pause, so we never fight it)
   WATCHING   the audio thread reports its own load and pressure (sigil-worklet.js:
              its governor has already shed voices by the time we hear of it). The
              scheduler runs on that thread too, so the main thread stalling does not
              put a note out of time: there is nothing to watch for here but this.
   RESPONSE   the same machine draws the pictures and plays the sound, and the sound
              comes first: any pressure tells the visuals to step down (Stage, 'stability').
   ══════════════════════════════════════════════════════════════════════════ */

const AudioGuard = (() => {
  'use strict';

  const st = { userPaused: false, resumes: 0, stalls: 0, level: 0, overruns: 0, peakLoad: 0, load: -1, hooked: null };

  /* Track the user's own pause, so the guard never undoes it. */
  const origToggle = window.togglePause;
  window.togglePause = async function () {
    await origToggle();
    const c = app.engine && app.engine.ctx;
    st.userPaused = !!c && c.state === 'suspended';
  };

  function resume(reason) {
    const c = app.engine && app.engine.ctx;
    if (!c || app.mode !== 'playing' || st.userPaused || c.state === 'running') return;
    st.resumes++;
    c.resume().catch(() => {});
    console.info(`[audio] resumed (${reason})`);
  }

  function watch(eng) {
    if (st.hooked === eng) return;
    st.hooked = eng;
    eng.ctx.addEventListener('statechange', () => resume(`state → ${eng.ctx.state}`));
    eng.onTick((d) => {
      if (d.load >= 0) { st.load = d.load; if (d.load > st.peakLoad) st.peakLoad = d.load; }
      st.overruns = d.overruns | 0;
      st.stalls = st.overruns;
      if ((d.pressure | 0) !== st.level) {
        st.level = d.pressure | 0;
        Hooks.emit('stability', st.level);
        if (st.level > 0) console.warn(`[audio] the audio thread is short of time (load ${Math.round(d.load * 100)}%): fewer voices, and the visuals step down`);
        else console.info('[audio] clear again');
      }
    });
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume('tab visible'); });

  /* Heartbeat: resume if needed, and watch the context. */
  setInterval(() => {
    const eng = app.engine;
    if (eng) watch(eng);
    if (eng && app.mode === 'playing' && !st.userPaused && eng.ctx.state !== 'running') resume('heartbeat');
  }, 500);

  return { stats: () => ({ ...st, hooked: !!st.hooked, stallTimes: 0, horizon: 0 }) };
})();

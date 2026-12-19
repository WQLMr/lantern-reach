// audio.js — procedural WebAudio sound: no files, no network. A radial
// engine hum (oscillator + filtered noise) tracks throttle and RPM, and
// one-shot voices cover ring chimes, cargo release, warnings, thunder,
// splashes and UI clicks. The context only starts on the first user
// gesture, and M mutes everything.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineSub = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;
  let started = false;

  function ensureContext() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    return true;
  }

  function noiseBuffer(seconds = 2) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // Start the continuous engine + wind bed. Safe to call repeatedly.
  function startEngine() {
    if (!ensureContext() || started) return;
    if (ctx.state === 'suspended') ctx.resume();
    started = true;

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    engineSub = ctx.createOscillator();
    engineSub.type = 'square';
    engineSub.frequency.value = 31;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    engineOsc.connect(engineFilter);
    engineSub.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineSub.start();

    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer(3);
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    wind.start();
  }

  // Per-frame: engine pitch follows throttle, wind follows airspeed.
  function updateEngine(throttle, speed, engineHealth, flying) {
    if (!ctx || !started) return;
    const t = ctx.currentTime;
    const rpm = flying ? 0.35 + throttle * 0.85 : 0.18;
    const rough = engineHealth < 55 ? Math.sin(t * 23) * 6 : 0;
    engineOsc.frequency.setTargetAtTime(48 + rpm * 74 + rough, t, 0.08);
    engineSub.frequency.setTargetAtTime(24 + rpm * 37, t, 0.08);
    engineGain.gain.setTargetAtTime(flying ? 0.055 + throttle * 0.05 : 0.02, t, 0.12);
    windGain.gain.setTargetAtTime(Math.min(0.09, speed / 900), t, 0.15);
  }

  function tone(freq, { type = 'sine', dur = 0.25, gain = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!ensureContext()) return;
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst({ dur = 0.4, gain = 0.2, freq = 900, q = 0.8, type = 'bandpass', delay = 0 } = {}) {
    if (!ensureContext()) return;
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(Math.max(0.3, dur));
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  return {
    startEngine,
    updateEngine,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    get muted() { return muted; },
    ringChime() { tone(880, { dur: 0.35, gain: 0.14 }); tone(1318, { dur: 0.45, gain: 0.11, delay: 0.07 }); },
    ringMiss() { tone(220, { type: 'triangle', dur: 0.3, gain: 0.1, slideTo: 164 }); },
    cargoRelease() { noiseBurst({ dur: 0.25, gain: 0.12, freq: 500 }); tone(392, { type: 'triangle', dur: 0.2, gain: 0.08 }); },
    cargoSplash(good) {
      noiseBurst({ dur: 0.55, gain: 0.22, freq: 1100, type: 'lowpass' });
      if (good) { tone(659, { dur: 0.3, gain: 0.12, delay: 0.12 }); tone(988, { dur: 0.4, gain: 0.1, delay: 0.22 }); }
    },
    rescueCheer() { [523, 659, 784].forEach((f, i) => tone(f, { dur: 0.32, gain: 0.11, delay: i * 0.1 })); },
    warningBeep() { tone(1175, { type: 'square', dur: 0.12, gain: 0.045 }); },
    stallHorn() { tone(740, { type: 'sawtooth', dur: 0.28, gain: 0.05, slideTo: 690 }); },
    thunder() { noiseBurst({ dur: 1.6, gain: 0.3, freq: 140, type: 'lowpass' }); },
    scrape() { noiseBurst({ dur: 0.35, gain: 0.2, freq: 2400, q: 2 }); },
    birdStrike() { noiseBurst({ dur: 0.2, gain: 0.24, freq: 700 }); tone(180, { type: 'triangle', dur: 0.25, gain: 0.14, slideTo: 90 }); },
    splashLanding(grade) {
      noiseBurst({ dur: 0.9, gain: 0.26, freq: 800, type: 'lowpass' });
      if (grade === 'S' || grade === 'A') {
        [587, 740, 880, 1175].forEach((f, i) => tone(f, { dur: 0.4, gain: 0.11, delay: 0.15 + i * 0.11 }));
      }
    },
    crash() {
      noiseBurst({ dur: 1.2, gain: 0.34, freq: 300, type: 'lowpass' });
      tone(98, { type: 'sawtooth', dur: 0.9, gain: 0.16, slideTo: 49 });
    },
    uiClick() { tone(660, { type: 'triangle', dur: 0.08, gain: 0.07 }); },
    buyClink() { tone(1568, { dur: 0.18, gain: 0.1 }); tone(2093, { dur: 0.28, gain: 0.08, delay: 0.06 }); },
    denied() { tone(196, { type: 'square', dur: 0.16, gain: 0.05 }); },
  };
}

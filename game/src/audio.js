// Sound, synthesised live with WebAudio: no audio files, no network. An engine whose pitch
// follows the speed, a skid when the tyres slide, a chime for a risk ring, beeps for the
// countdown and a little fanfare at the finish. Everything is guarded: if audio is off or
// unavailable, the game plays silently and nothing throws.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return;
      ctx = new AudioContext();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 900;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      // Skid: a looped noise buffer through a band-pass filter.
      const length = ctx.sampleRate * 1;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      skidSource = ctx.createBufferSource();
      skidSource.buffer = buffer;
      skidSource.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSource.start();
    } catch {
      ctx = null;
    }
  }

  function resume() {
    ensure();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function beep(freq, seconds, type, volume, when) {
    if (!ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      osc.type = type ?? 'sine';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume ?? 0.12, ctx.currentTime + (when ?? 0));
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (when ?? 0) + seconds);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + (when ?? 0));
      osc.stop(ctx.currentTime + (when ?? 0) + seconds + 0.05);
    } catch {
      // A failed beep is never worth stopping the game for.
    }
  }

  return {
    /** Call on the first user gesture; browsers only allow audio after one. */
    unlock() { resume(); },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
      return muted;
    },
    isMuted() { return muted; },
    /** Per-frame: engine pitch from speed, skid noise while sliding. */
    update(speed, drifting, offTrack) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      if (engineGain) {
        engineGain.gain.setTargetAtTime(0.045 + Math.min(0.05, speed / 14000), t, 0.1);
        engineOsc.frequency.setTargetAtTime(55 + speed * 0.22, t, 0.08);
      }
      if (skidGain) {
        const skid = drifting || offTrack ? 0.05 : 0;
        skidGain.gain.setTargetAtTime(skid, t, 0.06);
      }
    },
    countdownTick(final) { beep(final ? 880 : 440, 0.18, 'square', 0.1); },
    go() { beep(880, 0.4, 'square', 0.12); },
    ring() { beep(1320, 0.12, 'sine', 0.12); beep(1760, 0.2, 'sine', 0.1, 0.09); },
    spin() { beep(180, 0.5, 'sawtooth', 0.1); },
    finish() {
      [523, 659, 784, 1047].forEach((freq, i) => beep(freq, 0.22, 'triangle', 0.12, i * 0.14));
    },
  };
}

/**
 * Весь звук TarakanCase синтезируется в браузере через Web Audio API:
 * никаких внешних аудиофайлов, лицензий и лишних запросов.
 */
class SoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
    this.lastTick = 0;
    this.noiseBuffer = null;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.enabled && this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  unlock() {
    if (!this.enabled) return null;
    return this.ensure();
  }

  ensure() {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return null;
        this.ctx = new AudioCtor();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.55;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    } catch {
      return null;
    }
  }

  get ready() {
    return Boolean(this.enabled && this.ctx && this.ctx.state === 'running');
  }

  tone({ freq = 440, to = null, start = 0, duration = 0.15, type = 'sine', volume = 0.12 }) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + start;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, t0);
    if (to) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(t0);
    oscillator.stop(t0 + duration + 0.03);
  }

  noise({ start = 0, duration = 0.25, volume = 0.1, from = 600, to = 4000, q = 0.8 }) {
    const ctx = this.ensure();
    if (!ctx) return;
    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 1.5);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
    }
    const t0 = ctx.currentTime + start;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t0 + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(t0);
    source.stop(t0 + duration + 0.04);
  }

  tick(strength = 1) {
    if (!this.ready) return;
    const now = performance.now();
    if (now - this.lastTick < 42) return;
    this.lastTick = now;
    const pitch = 1250 + Math.random() * 380;
    this.tone({
      freq: pitch,
      to: pitch * 0.72,
      duration: 0.035,
      type: 'triangle',
      volume: 0.035 + 0.045 * Math.min(1, strength),
    });
  }

  click() {
    if (!this.ready) return;
    this.tone({ freq: 620, to: 760, duration: 0.055, type: 'sine', volume: 0.045 });
  }

  error() {
    if (!this.ready) return;
    this.tone({ freq: 220, to: 170, duration: 0.13, type: 'sawtooth', volume: 0.055 });
    this.tone({ freq: 185, to: 140, start: 0.11, duration: 0.16, type: 'sawtooth', volume: 0.045 });
  }

  spinStart() {
    if (!this.ready) return;
    this.noise({ duration: 0.65, volume: 0.13, from: 260, to: 3200, q: 0.7 });
    this.tone({ freq: 86, to: 48, duration: 0.38, type: 'sine', volume: 0.24 });
    this.tone({ freq: 520, to: 880, start: 0.02, duration: 0.3, type: 'triangle', volume: 0.055 });
  }

  spinEnd(rarity) {
    if (!this.ready) return;
    const melodies = {
      milspec: [392, 523],
      restricted: [440, 554, 659],
      classified: [392, 523, 659, 784],
      covert: [392, 523, 659, 880, 1047],
      rare: [523, 659, 784, 1047, 1319, 1568, 2093],
    };
    const notes = melodies[rarity] || melodies.milspec;
    const gap = rarity === 'rare' ? 0.085 : 0.1;
    notes.forEach((freq, index) => {
      this.tone({
        freq,
        start: index * gap,
        duration: rarity === 'rare' ? 0.72 : 0.42,
        type: rarity === 'rare' ? 'triangle' : 'sine',
        volume: rarity === 'rare' ? 0.095 : 0.075,
      });
      this.tone({
        freq: freq * 2,
        start: index * gap + 0.01,
        duration: 0.2,
        type: 'sine',
        volume: 0.025,
      });
    });
    if (rarity === 'covert' || rarity === 'rare') {
      this.noise({ start: 0.02, duration: 0.9, volume: 0.08, from: 5200, to: 900, q: 0.6 });
      this.tone({ freq: 98, to: 62, duration: 0.6, type: 'sine', volume: 0.2 });
    }
    if (rarity === 'rare') {
      this.tone({ freq: 1568, to: 3136, start: 0.62, duration: 0.55, type: 'sine', volume: 0.05 });
      this.noise({ start: 0.55, duration: 0.9, volume: 0.055, from: 8000, to: 2200, q: 2.2 });
    }
  }

  coin() {
    if (!this.ready) return;
    this.tone({ freq: 1480, duration: 0.09, type: 'square', volume: 0.035 });
    this.tone({ freq: 1976, start: 0.07, duration: 0.17, type: 'triangle', volume: 0.08 });
  }

  bonus() {
    if (!this.ready) return;
    [659, 880, 1175].forEach((freq, index) => {
      this.tone({ freq, start: index * 0.065, duration: 0.25, type: 'triangle', volume: 0.07 });
    });
    this.coin();
  }

  sell() {
    if (!this.ready) return;
    this.tone({ freq: 760, to: 990, duration: 0.13, type: 'triangle', volume: 0.065 });
    this.coin();
  }

  favorite(on) {
    if (!this.ready) return;
    this.tone({
      freq: on ? 740 : 520,
      to: on ? 1110 : 420,
      duration: 0.12,
      type: 'sine',
      volume: 0.055,
    });
  }
}

export const audio = new SoundEngine();

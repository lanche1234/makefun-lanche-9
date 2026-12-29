/**
 * Procedural rink sound synthesizer using WebAudio oscillators and filtered noise.
 * No external audio files, fonts or network requests; audio unlocks on first user gesture.
 */
export class RinkAudio {
  constructor() {
    this.context = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.lastSweepAt = 0;
    this.seed = 1234567;
  }

  nextNoiseSample() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return (this.seed / 4294967296) * 2 - 1;
  }

  unlock() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    try {
      this.context = new AudioCtor();
      const length = this.context.sampleRate * 2;
      this.noiseBuffer = this.context.createBuffer(1, length, this.context.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = this.nextNoiseSample();
    } catch {
      this.context = null;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  playTone(freq, duration, type = 'sine', gainValue = 0.12, endFreq = null, delay = 0) {
    if (this.muted || !this.context || !this.noiseBuffer) return;
    const ctx = this.context;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playNoise(duration, filterFreq, gainValue = 0.1, q = 1.2) {
    if (this.muted || !this.context || !this.noiseBuffer) return;
    const ctx = this.context;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now, (this.nextNoiseSample() + 1) * 0.4);
    src.stop(now + duration + 0.02);
  }

  playClink(strength = 2) {
    const s = Math.min(1, Math.max(0.15, strength / 4));
    this.playTone(2450, 0.11, 'triangle', 0.1 * s, 1650);
    this.playTone(3890, 0.07, 'sine', 0.07 * s, 3100, 0.004);
    this.playNoise(0.08, 2800, 0.12 * s, 2.2);
  }

  playDeliver() {
    this.playNoise(0.16, 420, 0.1, 0.9);
    this.playTone(135, 0.12, 'sine', 0.09, 70);
  }

  playSweepSound() {
    if (!this.context) return;
    const now = this.context.currentTime;
    if (now - this.lastSweepAt < 0.12) return;
    this.lastSweepAt = now;
    this.playNoise(0.11, 1450, 0.045, 0.8);
  }

  playUiClick() {
    this.playTone(660, 0.05, 'sine', 0.045, 520);
  }

  playEndHorn() {
    [233.08, 293.66, 349.23].forEach((freq, i) => {
      this.playTone(freq, 1.1, 'sawtooth', 0.035, freq * 0.995, i * 0.03);
    });
  }
}

/** Keyboard and mouse controller with clean logical-stage coordinates and no browser scroll interference. */
export class CurlingInput {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.spaceHeld = false;
    this.mouseHeld = false;
    this.pointerInside = false;
    this.pointerX = 0;
    this.pointerY = 0;
    this.toStage = handlers.toStage ?? ((x, y) => ({ x, y }));

    this.onPointerMove = (event) => {
      const rect = canvas.getBoundingClientRect();
      const rawX = event.clientX - rect.left;
      const rawY = event.clientY - rect.top;
      const p = this.toStage(rawX, rawY);
      this.pointerX = p.x;
      this.pointerY = p.y;
      this.pointerInside = true;
      handlers.onPointerMove?.(p.x, p.y, event);
    };
    this.onPointerDown = (event) => {
      if (event.button !== 0) return;
      canvas.focus({ preventScroll: true });
      this.mouseHeld = true;
      this.handlers?.onFirstGesture?.();
      const rect = canvas.getBoundingClientRect();
      const p = this.toStage(event.clientX - rect.left, event.clientY - rect.top);
      handlers.onPointerDown?.(p.x, p.y, event);
    };
    this.onPointerUp = (event) => {
      if (event.button !== 0) return;
      this.mouseHeld = false;
      const rect = canvas.getBoundingClientRect();
      const p = this.toStage(event.clientX - rect.left, event.clientY - rect.top);
      handlers.onPointerUp?.(p.x, p.y, event);
    };
    this.onPointerLeave = () => {
      this.pointerInside = false;
      this.mouseHeld = false;
      handlers.onPointerLeave?.();
    };
    this.onContextMenu = (event) => event.preventDefault();
    this.onKeyDown = (event) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
      this.handlers?.onFirstGesture?.();
      if (event.code === 'Space') {
        this.spaceHeld = true;
        if (event.repeat) return;
      }
      if (event.repeat && !event.code.startsWith('Arrow')) return;
      handlers.onKeyDown?.(event.key.toLowerCase(), event.code, event);
    };
    this.onKeyUp = (event) => {
      if (event.code === 'Space') this.spaceHeld = false;
      handlers.onKeyUp?.(event.key.toLowerCase(), event.code, event);
    };
    this.onBlur = () => {
      this.spaceHeld = false;
      this.mouseHeld = false;
    };

    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  isSweepRequested() {
    return this.spaceHeld || this.mouseHeld;
  }

  destroy() {
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}

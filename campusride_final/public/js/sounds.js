// CampusRide — High-Quality Web Audio Synthesizer
// 100% Zero-Latency, Zero External Dependencies, Offline-First Sound System

class SoundSystem {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.activeAlarm = null;
  }

  init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        const res = this.ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {}
    }
  }

  // Play a single oscillator tone with envelope
  playTone(freq, type = 'sine', duration = 0.15, gainVal = 0.2, delay = 0) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const startTime = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainVal, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  }

  // Scan Beep (Gate Scanner barcode chirp)
  playScan() {
    this.playTone(880, 'sine', 0.08, 0.25);
  }

  // Entry Chime (Upward welcoming arpeggio)
  playEntry() {
    this.playTone(523.25, 'triangle', 0.12, 0.2, 0.0);   // C5
    this.playTone(659.25, 'triangle', 0.12, 0.22, 0.08);  // E5
    this.playTone(783.99, 'sine', 0.22, 0.25, 0.16);      // G5
    this.playTone(1046.50, 'sine', 0.35, 0.28, 0.24);     // C6
  }

  // Exit Tone (Smooth descending tone)
  playExit() {
    this.playTone(783.99, 'sine', 0.14, 0.22, 0.0);       // G5
    this.playTone(659.25, 'sine', 0.14, 0.2, 0.09);       // E5
    this.playTone(523.25, 'sine', 0.28, 0.25, 0.18);      // C5
  }

  // Error Buzzer (Low frequency double buzz)
  playError() {
    this.playTone(180, 'sawtooth', 0.12, 0.3, 0.0);
    this.playTone(160, 'sawtooth', 0.18, 0.3, 0.12);
  }

  // Success Fanfare
  playSuccess() {
    this.playTone(587.33, 'triangle', 0.15, 0.2, 0.0);    // D5
    this.playTone(739.99, 'triangle', 0.15, 0.2, 0.1);    // F#5
    this.playTone(880.00, 'triangle', 0.3, 0.25, 0.2);    // A5
  }

  // Welcome App Chime
  playWelcome() {
    this.playTone(440, 'sine', 0.2, 0.15, 0.0);
    this.playTone(659.25, 'sine', 0.35, 0.2, 0.12);
  }

  isSkipAlarmPlaying() {
    return Boolean(this.activeAlarm);
  }

  stopSkipAlarm() {
    const active = this.activeAlarm;
    if (!active) return false;
    this.activeAlarm = null;
    if (active.timerId) {
      clearTimeout(active.timerId);
    }
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      if (active.masterGain && this.ctx) {
        active.masterGain.gain.cancelScheduledValues(now);
        active.masterGain.gain.setValueAtTime(active.masterGain.gain.value || 0.01, now);
        active.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.03);
      }
    } catch {}
    (active.oscs || []).forEach(osc => {
      try { osc.stop((this.ctx ? this.ctx.currentTime : 0) + 0.04); } catch {}
    });
    if (typeof active.onEnd === 'function') {
      try { active.onEnd(true); } catch {}
    }
    return true;
  }

  // Loud 5-second dual-tone emergency siren for Skip-Guard violations
  playSkipAlarm(durationMs = 5000, onEnd = null) {
    this.stopSkipAlarm();
    this.init();
    if (!this.ctx) {
      if (typeof onEnd === 'function') setTimeout(() => onEnd(false), 50);
      return false;
    }

    const durSec = Math.max(0.5, Number(durationMs || 5000) / 1000);
    const startTime = this.ctx.currentTime + 0.01;
    const stopTime = startTime + durSec;

    const oscHigh = this.ctx.createOscillator();
    const oscMid = this.ctx.createOscillator();
    oscHigh.type = 'sawtooth';
    oscMid.type = 'square';

    // Rapid hi-lo emergency cadence (every 180ms) tuned to 480-1480 Hz for maximum mobile/laptop speaker loudness
    const stepSec = 0.18;
    const steps = Math.ceil(durSec / stepSec);
    for (let i = 0; i <= steps; i++) {
      const t = startTime + i * stepSec;
      if (t >= stopTime) break;
      const isHigh = i % 2 === 0;
      oscHigh.frequency.setValueAtTime(isHigh ? 1480 : 960, t);
      oscMid.frequency.setValueAtTime(isHigh ? 740 : 480, t);
    }

    const mixGain = this.ctx.createGain();
    mixGain.gain.setValueAtTime(1.4, startTime);

    let stageNode = mixGain;
    if (typeof this.ctx.createWaveShaper === 'function') {
      const shaper = this.ctx.createWaveShaper();
      const samples = 1024;
      const curve = new Float32Array(samples);
      for (let i = 0; i < samples; i++) {
        const x = (i * 2) / samples - 1;
        curve[i] = Math.tanh(x * 2.4);
      }
      shaper.curve = curve;
      mixGain.connect(shaper);
      stageNode = shaper;
    }

    if (typeof this.ctx.createDynamicsCompressor === 'function') {
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-18, startTime);
      comp.knee.setValueAtTime(0, startTime);
      comp.ratio.setValueAtTime(16, startTime);
      comp.attack.setValueAtTime(0.002, startTime);
      comp.release.setValueAtTime(0.08, startTime);
      stageNode.connect(comp);
      stageNode = comp;
    }

    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, startTime);
    masterGain.gain.linearRampToValueAtTime(1.0, startTime + 0.015);
    masterGain.gain.setValueAtTime(1.0, Math.max(startTime + 0.02, stopTime - 0.06));
    masterGain.gain.linearRampToValueAtTime(0.0001, stopTime);

    oscHigh.connect(mixGain);
    oscMid.connect(mixGain);
    stageNode.connect(masterGain);
    masterGain.connect(this.ctx.destination);

    oscHigh.start(startTime);
    oscMid.start(startTime);
    oscHigh.stop(stopTime + 0.05);
    oscMid.stop(stopTime + 0.05);

    const record = {
      oscs: [oscHigh, oscMid],
      masterGain,
      onEnd,
      timerId: null
    };
    record.timerId = setTimeout(() => {
      if (this.activeAlarm !== record) return;
      this.activeAlarm = null;
      if (typeof onEnd === 'function') {
        try { onEnd(false); } catch {}
      }
    }, Math.round(durSec * 1000) + 40);

    this.activeAlarm = record;
    return true;
  }
}

window.sounds = new SoundSystem();

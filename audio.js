/* Procedural Web Audio horror sound engine (no external audio assets required). */
(function (global) {
  "use strict";

  class HorrorAudio {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.ambientGain = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.started = false;
      this.heartbeatTimer = 0;
      this.footstepToggle = false;
    }

    init() {
      if (this.started) {
        if (this.ctx && this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
      } catch (_err) {
        return;
      }

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.16;
      this.ambientGain.connect(this.masterGain);

      this.noiseBuffer = this._createNoiseBuffer(2.0);
      this._startAmbientDrone();
      this.started = true;
    }

    _createNoiseBuffer(seconds) {
      const rate = this.ctx.sampleRate;
      const length = Math.floor(rate * seconds);
      const buffer = this.ctx.createBuffer(1, length, rate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    _startAmbientDrone() {
      const now = this.ctx.currentTime;

      // Low haunted drone oscillators
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      const droneFilter = this.ctx.createBiquadFilter();
      const droneGain = this.ctx.createGain();

      oscA.type = "sawtooth";
      oscA.frequency.setValueAtTime(38.89, now); // D#1
      oscB.type = "triangle";
      oscB.frequency.setValueAtTime(55.0, now); // A1 (tritone tension)

      droneFilter.type = "lowpass";
      droneFilter.frequency.setValueAtTime(140, now);
      droneFilter.Q.value = 3.2;

      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(0.09, now);
      lfoGain.gain.setValueAtTime(48, now);
      lfo.connect(lfoGain);
      lfoGain.connect(droneFilter.frequency);

      droneGain.gain.value = 0.34;
      oscA.connect(droneFilter);
      oscB.connect(droneFilter);
      droneFilter.connect(droneGain);
      droneGain.connect(this.ambientGain);

      oscA.start(now);
      oscB.start(now);
      lfo.start(now);

      // Eerie hallway wind
      const wind = this.ctx.createBufferSource();
      wind.buffer = this.noiseBuffer;
      wind.loop = true;

      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = "bandpass";
      windFilter.frequency.setValueAtTime(340, now);
      windFilter.Q.value = 4.5;

      const windLfo = this.ctx.createOscillator();
      const windLfoGain = this.ctx.createGain();
      windLfo.frequency.value = 0.06;
      windLfoGain.gain.value = 180;
      windLfo.connect(windLfoGain);
      windLfoGain.connect(windFilter.frequency);

      const windGain = this.ctx.createGain();
      windGain.gain.value = 0.14;

      wind.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(this.ambientGain);

      wind.start(now);
      windLfo.start(now);
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
      }
      return this.muted;
    }

    toggleMute() {
      return this.setMuted(!this.muted);
    }

    updateTension(dt, threatLevel) {
      if (!this.started || !this.ctx || this.muted) return;

      // Raise ambient drone subtly when Wraith is close
      const targetAmbient = 0.14 + threatLevel * 0.24;
      this.ambientGain.gain.setTargetAtTime(targetAmbient, this.ctx.currentTime, 0.18);

      // Dynamic heartbeat when threat > 0.22
      if (threatLevel > 0.22) {
        const interval = 1.05 - Math.min(0.68, threatLevel * 0.68);
        this.heartbeatTimer -= dt;
        if (this.heartbeatTimer <= 0) {
          this.playHeartbeat(0.18 + threatLevel * 0.42);
          this.heartbeatTimer = interval;
        }
      } else {
        this.heartbeatTimer = 0.2;
      }
    }

    playHeartbeat(volume = 0.35) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const pulse = (offset, freq, amp) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + offset);
        osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.13);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.linearRampToValueAtTime(amp, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.15);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now + offset);
        osc.stop(now + offset + 0.17);
      };
      pulse(0, 62, volume);
      pulse(0.16, 52, volume * 0.68);
    }

    playFootstep(sprinting) {
      if (!this.ctx || this.muted || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      this.footstepToggle = !this.footstepToggle;
      filter.frequency.setValueAtTime(
        (this.footstepToggle ? 290 : 340) + (sprinting ? 180 : 0),
        now
      );

      const gain = this.ctx.createGain();
      const peak = sprinting ? 0.17 : 0.09;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, Math.random() * 1.4, 0.1);
    }

    playMenuClick() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.06);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.08);
    }

    playFlashlightClick(on) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(on ? 1500 : 980, now);
      osc.frequency.exponentialRampToValueAtTime(on ? 420 : 280, now + 0.032);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.05);
    }

    playPickup(kind) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const notes = kind === "key" ? [523.25, 659.25, 783.99] : kind === "battery" ? [440, 622.25] : [392, 523.25];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = kind === "key" ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.075);
        gain.gain.setValueAtTime(0.0001, now + i * 0.075);
        gain.gain.linearRampToValueAtTime(kind === "key" ? 0.22 : 0.15, now + i * 0.075 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.075 + 0.42);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now + i * 0.075);
        osc.stop(now + i * 0.075 + 0.46);
      });
    }

    playHide(entering) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(entering ? 170 : 120, now);
      osc.frequency.exponentialRampToValueAtTime(entering ? 74 : 210, now + 0.18);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);
    }

    playLocked() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      for (let i = 0; i < 2; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(140 - i * 24, now + i * 0.09);
        gain.gain.setValueAtTime(0.14, now + i * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.08);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.1);
      }
    }

    playChaseSting() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      [210, 296.9, 622].forEach((freq) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + 0.65);

        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 820;

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.75);
      });
    }

    playDamage() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      // Harsh screech + low thud
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(64, now + 0.36);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.45);

      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.24, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
        src.connect(nGain);
        nGain.connect(this.masterGain);
        src.start(now, 0, 0.26);
      }
    }

    playThunder() {
      if (!this.ctx || this.muted || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(190, now);
      filter.frequency.exponentialRampToValueAtTime(55, now + 1.8);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, 0, 2.3);
    }

    playVictory() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      [220, 277.18, 329.63, 440, 554.37].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
        gain.gain.linearRampToValueAtTime(0.18, now + idx * 0.11 + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 1.4);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 1.5);
      });
    }
  }

  global.HorrorAudio = HorrorAudio;
})(window);

/* Local, bounded bell, heart and firework sounds; no network or microphone. */
(function (global) {
  'use strict';
  const MASTER_GAIN = 0.26;
  const VOICE_GAIN = 0.55;
  const MAX_VOICES = 3;
  const COOLDOWN = { bell: 0.55, heart: 0.55, fireworks: 0.75 };

  class StarlightCelebrationSound {
    constructor(options = {}) {
      this.onStatus = typeof options.onStatus === 'function' ? options.onStatus : function () {};
      this._enabled = options.enabled !== false;
      this._ready = false;
      this._active = false;
      this._destroyed = false;
      this._context = null;
      this._master = null;
      this._noise = null;
      this._primePromise = null;
      this._generation = 0;
      this._voices = new Set();
      this._last = { bell: -Infinity, heart: -Infinity, fireworks: -Infinity };
      this._state = this._enabled ? 'idle' : 'disabled';
      this._statusKey = '';
      this._contextStateChange = () => {
        if (this._destroyed || !this._context) return;
        if (this._ready && this._context.state !== 'running') {
          this._deactivate();
          this._status('blocked', '音效已暂停，点一下互动按钮即可继续。');
        }
      };
      // Construction deliberately has no callbacks, sound, or permission requests.
    }

    get enabled() { return this._enabled; }
    get ready() {
      return this._enabled && this._ready && Boolean(this._context && this._context.state === 'running');
    }
    get state() { return this._state; }

    _status(state, message) {
      this._state = state;
      const info = { state, enabled: this.enabled, ready: this.ready, message };
      const key = state + '|' + info.enabled + '|' + info.ready + '|' + message;
      if (key === this._statusKey) return;
      this._statusKey = key;
      try { this.onStatus(info); } catch (_) { /* UI failures cannot prevent cleanup. */ }
    }

    _ensureContext() {
      if (this._context && this._context.state !== 'closed') return this._context;
      if (this._context) {
        this._context.removeEventListener('statechange', this._contextStateChange);
        this._clearVoices();
        try { this._master.disconnect(); } catch (_) { /* Already disconnected. */ }
        this._context = this._master = this._noise = null;
      }
      const AudioContext = global.AudioContext || global.webkitAudioContext;
      if (!AudioContext) {
        const error = new Error('这个浏览器暂不支持音效，仍可欣赏画面。');
        error.name = 'UnsupportedAudioError';
        throw error;
      }
      const context = new AudioContext({ latencyHint: 'interactive' });
      this._context = context;
      this._master = context.createGain();
      this._master.gain.setValueAtTime(0, context.currentTime);
      this._master.connect(context.destination);
      context.addEventListener('statechange', this._contextStateChange);
      return context;
    }

    prime() {
      if (this._destroyed || !this._enabled) return Promise.resolve(false);
      if (this.ready) return Promise.resolve(true);
      if (this._active && this._primePromise) return this._primePromise;
      this._active = true;
      const generation = ++this._generation;
      let context, resumed;
      try {
        context = this._ensureContext();
        // Keep this in the original click stack, before any promise or await.
        resumed = context.resume();
      } catch (error) {
        this._deactivate();
        this._status(error.name === 'UnsupportedAudioError' ? 'unsupported' : 'blocked',
          error.name === 'UnsupportedAudioError' ? error.message : '音效暂时没有启动，可以再点一下互动按钮。');
        return Promise.resolve(false);
      }
      this._status('unlocking', '正在准备铃铛、爱心与烟花音效…');
      const promise = Promise.resolve(resumed).then(() => {
        if (this._destroyed || !this._enabled || !this._active || generation !== this._generation) {
          // A canceled resume must not leave a hidden/closed page's context active.
          if (!this._active && context === this._context) this._suspend(context);
          return false;
        }
        if (context.state !== 'running') throw new Error('Audio needs another user click');
        this._prepareNoise(context);
        this._master.gain.cancelScheduledValues(context.currentTime);
        this._master.gain.setValueAtTime(0, context.currentTime);
        this._master.gain.linearRampToValueAtTime(MASTER_GAIN, context.currentTime + 0.035);
        this._ready = true;
        this._status('ready', '音效已开启，铃铛、爱心和烟花会随互动响起。');
        return true;
      }).catch(() => {
        if (this._destroyed || generation !== this._generation) return false;
        this._deactivate();
        this._status('blocked', '音效暂时没有启动，可以再点一下互动按钮。');
        return false;
      }).finally(() => {
        if (this._primePromise === promise) this._primePromise = null;
      });
      this._primePromise = promise;
      return promise;
    }

    _prepareNoise(context) {
      if (this._noise) return;
      const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 2.1), context.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = 25122026;
      for (let i = 0; i < data.length; i += 1) {
        seed = (1664525 * seed + 1013904223) >>> 0;
        data[i] = (seed / 4294967296 * 2 - 1) * 0.72;
      }
      this._noise = buffer;
    }

    _newVoice(kind) {
      if (!this.ready || this._destroyed) return null;
      const now = this._context.currentTime;
      if (kind === 'bell' || kind === 'heart') {
        // A visual restart invalidates its old sequence, including future hits.
        // Cancel before the cooldown check so a rapid reset cannot leave a late
        // left bell or a previous heart's dispersal chimes playing by themselves.
        for (const voice of Array.from(this._voices)) {
          if (voice.kind === kind) this._releaseVoice(voice);
        }
      }
      if (now - this._last[kind] < COOLDOWN[kind] || this._voices.size >= MAX_VOICES) return null;
      let sameKind = 0;
      for (const voice of this._voices) if (voice.kind === kind) sameKind += 1;
      if (sameKind >= 2) return null;
      const output = this._context.createGain();
      output.gain.setValueAtTime(VOICE_GAIN, now);
      output.connect(this._master);
      const voice = { kind, output, nodes: new Set([output]), sources: new Set(), alive: true, built: false };
      this._voices.add(voice);
      return voice;
    }

    _trackSource(voice, source, nodes) {
      voice.sources.add(source);
      voice.nodes.add(source);
      for (const node of nodes) voice.nodes.add(node);
      source.onended = () => {
        if (!voice.alive) return;
        source.onended = null;
        voice.sources.delete(source);
        try { source.disconnect(); } catch (_) { /* Already disconnected. */ }
        if (voice.built && voice.sources.size === 0) this._releaseVoice(voice);
      };
    }

    _tone(voice, frequency, start, duration, amplitude, endingFrequency) {
      const context = this._context;
      const source = context.createOscillator();
      const envelope = context.createGain();
      source.type = 'sine';
      source.frequency.setValueAtTime(frequency, start);
      if (endingFrequency) source.frequency.exponentialRampToValueAtTime(endingFrequency, start + duration * 0.85);
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(amplitude, start + 0.008);
      envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001, amplitude * 0.12), start + duration * 0.48);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      envelope.gain.linearRampToValueAtTime(0, start + duration + 0.015);
      source.connect(envelope);
      envelope.connect(voice.output);
      this._trackSource(voice, source, [envelope]);
      source.start(start);
      source.stop(start + duration + 0.025);
    }

    _stereoOutput(voice, pan) {
      const context = this._context;
      if (typeof context.createStereoPanner !== 'function') return voice.output;
      let panner;
      try {
        panner = context.createStereoPanner();
        panner.pan.setValueAtTime(pan, context.currentTime);
        panner.connect(voice.output);
        voice.nodes.add(panner);
        return panner;
      } catch (_) {
        // Centered playback remains available on older audio implementations.
        if (panner) { try { panner.disconnect(); } catch (_) {} }
        return voice.output;
      }
    }

    _crystalPartial(voice, frequency, start, duration, amplitude, destination, soft) {
      const context = this._context;
      if (frequency >= context.sampleRate * 0.43) return;
      const source = context.createOscillator();
      const envelope = context.createGain();
      source.type = 'sine';
      source.frequency.setValueAtTime(frequency, start);
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(amplitude, start + (soft ? 0.018 : 0.003));
      envelope.gain.exponentialRampToValueAtTime(amplitude * 0.38, start + duration * 0.22);
      envelope.gain.exponentialRampToValueAtTime(amplitude * 0.075, start + duration * 0.74);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      envelope.gain.linearRampToValueAtTime(0, start + duration + 0.015);
      source.connect(envelope);
      envelope.connect(destination || voice.output);
      this._trackSource(voice, source, [envelope]);
      source.start(start);
      source.stop(start + duration + 0.025);
    }

    _crystalBell(voice, frequency, start, pan) {
      const output = this._stereoOutput(voice, pan);
      // A fast, bright strike with a long fundamental and shorter metal partials.
      const partials = [[1, 0.61, 4.1], [1.004, 0.09, 3.85],
        [2.756, 0.16, 1.5], [4.07, 0.065, 0.78], [5.43, 0.025, 0.48]];
      for (const partial of partials) {
        this._crystalPartial(voice, frequency * partial[0], start, partial[2], partial[1], output, false);
      }
    }

    _heartChime(voice, frequency, start, duration, amplitude) {
      this._crystalPartial(voice, frequency, start, duration, amplitude, voice.output, true);
      this._crystalPartial(voice, frequency * 2, start, Math.min(duration, 0.85), amplitude * 0.22, voice.output, true);
      this._crystalPartial(voice, frequency * 2.756, start, Math.min(duration, 0.52), amplitude * 0.085, voice.output, true);
    }

    _noisePulse(voice, start, duration, amplitude, frequency, endingFrequency, rise, offset) {
      const context = this._context;
      const source = context.createBufferSource();
      source.buffer = this._noise;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(0.65, start);
      filter.frequency.setValueAtTime(frequency, start);
      filter.frequency.exponentialRampToValueAtTime(endingFrequency, start + duration);
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(amplitude, start + rise);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      envelope.gain.linearRampToValueAtTime(0, start + duration + 0.012);
      source.connect(filter);
      filter.connect(envelope);
      envelope.connect(voice.output);
      this._trackSource(voice, source, [filter, envelope]);
      source.start(start, offset || 0);
      source.stop(start + duration + 0.022);
    }

    _play(kind, build) {
      let voice;
      try {
        voice = this._newVoice(kind);
        if (!voice) return false;
        const now = this._context.currentTime;
        build(voice, now + 0.006);
        voice.built = true;
        this._last[kind] = now;
        if (voice.sources.size === 0) this._releaseVoice(voice);
        return true;
      } catch (_) {
        if (voice) this._releaseVoice(voice);
        this._deactivate();
        this._status('blocked', '音效暂时没有响起，可以再点一下互动按钮。');
        return false;
      }
    }

    playBell() {
      return this._play('bell', (voice, time) => {
        // The right bell appears first; the left appears 1.2 seconds later.
        this._crystalBell(voice, 1318.510, time, 0.55);
        this._crystalBell(voice, 1567.982, time + 1.2, -0.55);
      });
    }

    playHeart() {
      return this._play('heart', (voice, time) => {
        // Gather gently during the first 0.6s, then leave room for the heart.
        const ascent = [[0, 783.991, 3.0, 0.13], [0.16, 1046.502, 2.9, 0.14],
          [0.34, 1318.510, 2.85, 0.15], [0.54, 1567.982, 2.8, 0.16]];
        // The visual begins dispersing at 3.47s and finishes around 5.12s.
        const starlight = [[3.47, 2093.005, 1.48, 0.095],
          [3.80, 2637.020, 1.12, 0.065], [4.10, 3135.963, 0.96, 0.045]];
        for (const note of ascent.concat(starlight)) {
          this._heartChime(voice, note[1], time + note[0], note[2], note[3]);
        }
      });
    }

    playFireworks() {
      return this._play('fireworks', (voice, time) => {
        this._noisePulse(voice, time, 0.57, 0.25, 380, 2200, 0.38, 0);
        this._tone(voice, 550, time + 0.025, 0.53, 0.045, 1250);
        // The visual starts 0.15s into a 0.72s launch, then adds 0.24s per burst.
        // Airy filtered pops have no bass explosion or hard clipping transient.
        for (let i = 0; i < 4; i += 1) {
          const when = time + 0.57 + i * 0.24;
          this._noisePulse(voice, when, 0.57, i === 0 ? 0.52 : 0.30 - i * 0.035,
            2900 + i * 160, 1400, 0.008, 0.19 * i);
          this._tone(voice, 1568 + i * 235, when + 0.045, 0.43, i === 0 ? 0.055 : 0.035);
        }
      });
    }

    _releaseVoice(voice) {
      if (!voice.alive) return;
      voice.alive = false;
      for (const source of voice.sources) {
        source.onended = null;
        try { source.stop(); } catch (_) { /* Ended and canceled sources are silent. */ }
      }
      for (const node of voice.nodes) {
        try { node.disconnect(); } catch (_) { /* Idempotent teardown. */ }
      }
      voice.sources.clear();
      voice.nodes.clear();
      this._voices.delete(voice);
    }

    _clearVoices() {
      for (const voice of Array.from(this._voices)) this._releaseVoice(voice);
    }

    _suspend(context) {
      if (!context || context.state === 'closed') return;
      try { Promise.resolve(context.suspend()).catch(() => {}); } catch (_) { /* Browser interruption. */ }
    }

    _deactivate() {
      this._active = this._ready = false;
      this._generation += 1;
      this._primePromise = null;
      if (this._master && this._context && this._context.state !== 'closed') {
        const now = this._context.currentTime;
        try {
          this._master.gain.cancelScheduledValues(now);
          this._master.gain.setValueAtTime(0, now);
        } catch (_) { /* A browser may already be closing the audio context. */ }
      }
      this._clearVoices();
      this._last.bell = this._last.heart = this._last.fireworks = -Infinity;
      this._suspend(this._context);
    }

    setEnabled(value) {
      if (this._destroyed) return false;
      const enabled = Boolean(value);
      if (enabled === this._enabled) return this._enabled;
      this._enabled = enabled;
      if (!enabled) this._deactivate();
      this._status(enabled ? 'idle' : 'disabled', enabled ? '音效已开启，点一下互动按钮即可准备。' : '音效已关闭。');
      return enabled;
    }

    stop() {
      if (this._destroyed) return;
      this._deactivate();
      this._status(this._enabled ? 'idle' : 'disabled', this._enabled ? '音效已停止。' : '音效已关闭。');
    }

    destroy() {
      if (this._destroyed) return Promise.resolve();
      this._deactivate();
      this._destroyed = true;
      this._enabled = false;
      const context = this._context;
      if (context) context.removeEventListener('statechange', this._contextStateChange);
      if (this._master) {
        try { this._master.disconnect(); } catch (_) { /* Already disconnected. */ }
      }
      this._context = this._master = this._noise = null;
      this._status('destroyed', '音效已结束。');
      if (!context || context.state === 'closed') return Promise.resolve();
      try { return Promise.resolve(context.close()).catch(() => {}); } catch (_) { return Promise.resolve(); }
    }
  }

  global.StarlightCelebrationSound = StarlightCelebrationSound;
})(window);

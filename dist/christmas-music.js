/* A local festive instrumental with gesture-controlled, softly changing volume. */
(function (global) {
  'use strict';
  const scriptURL = document.currentScript && document.currentScript.src;
  const TRACK_URL = new URL('assets/music/we-wish-you-cheerful.mp3', scriptURL || document.baseURI).href;
  const TRACK_TITLE = '祝你圣诞快乐 · 欢乐圣诞版';
  const BASE_GAIN = 0.24;
  const MAX_GAIN = 0.62;
  const clamp = value => Math.max(0, Math.min(1, value));

  class StarlightChristmasMusic {
    constructor(options = {}) {
      this.onStatus = typeof options.onStatus === 'function' ? options.onStatus : function () {};
      this._context = null;
      this._gain = null;
      this._source = null;
      this._buffer = null;
      this._loadPromise = null;
      this._loadController = null;
      this._startPromise = null;
      this._suspendTimer = null;
      this._generation = 0;
      this._wanted = false;
      this._destroyed = false;
      this._resetOnStart = false;
      this._intensity = 0;
      this._gainTarget = 0;
      this._state = 'stopped';
      this._contextStateChange = () => {
        // A system interruption should not leave the UI claiming music plays,
        // nor should a return to the page silently restart it.
        if (this._state === 'playing' && this._wanted && this._source && this._context && this._context.state !== 'running') {
          this.pause('音乐已暂停，点击「播放音乐」继续。');
        }
      };
    }

    get state() { return this._state; }
    get playing() { return this._state === 'playing' && Boolean(this._source && this._context && this._context.state === 'running'); }
    get intensity() { return this._intensity; }
    get targetGain() { return this._gainTarget; }
    get title() { return TRACK_TITLE; }

    _status(state, message) {
      this._state = state;
      try { this.onStatus({ state, playing: this.playing, message, title: TRACK_TITLE }); }
      catch (_) { /* UI callbacks must not interrupt audio cleanup. */ }
    }

    _ensureContext() {
      if (this._context && this._context.state !== 'closed') return this._context;
      if (this._context) {
        this._context.removeEventListener('statechange', this._contextStateChange);
        this._stopSource();
        if (this._gain) this._gain.disconnect();
        this._context = this._gain = null;
      }
      const AudioContext = global.AudioContext || global.webkitAudioContext;
      if (!AudioContext) {
        const error = new Error('这个浏览器暂时不能播放互动音乐，仍可继续欣赏贺卡。');
        error.name = 'UnsupportedAudioError';
        throw error;
      }
      const context = new AudioContext({ latencyHint: 'playback' });
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.connect(context.destination);
      this._context = context;
      this._gain = gain;
      context.addEventListener('statechange', this._contextStateChange);
      return context;
    }

    _load(context) {
      if (this._buffer) return Promise.resolve(this._buffer);
      if (this._loadPromise) return this._loadPromise;
      const controller = new AbortController();
      this._loadController = controller;
      const promise = fetch(TRACK_URL, { signal: controller.signal, credentials: 'same-origin' })
        .then(response => {
          if (!response.ok) throw new Error('Music asset could not be loaded');
          return response.arrayBuffer();
        })
        .then(bytes => context.decodeAudioData(bytes))
        .then(buffer => {
          if (!buffer || !Number.isFinite(buffer.duration) || buffer.duration <= 0) throw new Error('Music asset could not be decoded');
          if (!this._destroyed) this._buffer = buffer;
          return buffer;
        })
        .catch(error => {
          if (this._loadPromise === promise) this._loadPromise = null;
          throw error;
        })
        .finally(() => { if (this._loadController === controller) this._loadController = null; });
      this._loadPromise = promise;
      return promise;
    }

    _holdGain(now) {
      const parameter = this._gain.gain;
      if (typeof parameter.cancelAndHoldAtTime === 'function') parameter.cancelAndHoldAtTime(now);
      else {
        const current = parameter.value;
        parameter.cancelScheduledValues(now);
        parameter.setValueAtTime(current, now);
      }
      return parameter;
    }

    _volume(target, seconds) {
      if (!this._context || !this._gain || this._context.state === 'closed') return;
      const now = this._context.currentTime;
      const parameter = this._holdGain(now);
      this._gainTarget = Math.max(0, Math.min(MAX_GAIN, target));
      parameter.setTargetAtTime(this._gainTarget, now, seconds);
    }

    _level() { return BASE_GAIN + (MAX_GAIN - BASE_GAIN) * Math.sqrt(this._intensity); }

    setIntensity(value) {
      const number = Number(value);
      if (!Number.isFinite(number)) return;
      this._intensity = clamp(number);
      const target = this._level();
      if (!this.playing || Math.abs(target - this._gainTarget) < 0.0005) return;
      this._volume(target, target > this._gainTarget ? 0.22 : 0.55);
    }

    _stopSource() {
      const source = this._source;
      this._source = null;
      if (!source) return;
      source.onended = null;
      try { source.stop(); } catch (_) { /* A previously ended source is already silent. */ }
      try { source.disconnect(); } catch (_) { /* Cleanup remains idempotent. */ }
    }

    _clearSuspend() {
      if (this._suspendTimer !== null) clearTimeout(this._suspendTimer);
      this._suspendTimer = null;
    }

    start() {
      if (this._destroyed) return Promise.resolve(false);
      if (this.playing) return Promise.resolve(true);
      if (this._wanted && this._startPromise) return this._startPromise;
      this._clearSuspend();
      this._wanted = true;
      const generation = ++this._generation;
      let context, resumed;
      try {
        context = this._ensureContext();
        // Deliberately before fetch/await: the caller's click unlocks audio.
        resumed = context.resume();
      } catch (error) {
        this._wanted = false;
        this._status(error.name === 'UnsupportedAudioError' ? 'unsupported' : 'error',
          error.name === 'UnsupportedAudioError' ? error.message : '音乐暂时没有启动，请再点一次播放。');
        return Promise.resolve(false);
      }
      this._status('loading', this._buffer ? '音乐正在轻轻响起…' : '正在准备圣诞音乐…');
      const promise = Promise.all([resumed, this._load(context)]).then(([, buffer]) => {
        if (this._destroyed || !this._wanted || generation !== this._generation) return false;
        if (context.state !== 'running') {
          const error = new Error('Audio requires a user gesture');
          error.name = 'NotAllowedError';
          throw error;
        }
        if (this._resetOnStart) {
          this._holdGain(context.currentTime).setValueAtTime(0, context.currentTime);
          this._stopSource();
          this._resetOnStart = false;
        }
        if (!this._source) {
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(this._gain);
          source.onended = () => {
            if (this._source !== source) return;
            this._source = null;
            source.disconnect();
          };
          this._source = source;
          source.start(0);
        }
        this._volume(this._level(), 0.35);
        this._status('playing', '音乐轻轻播放，随波浪起伏渐渐响亮。');
        return true;
      }).catch(error => {
        if (this._destroyed || generation !== this._generation) return false;
        this._wanted = false;
        this._volume(0, 0.06);
        this._status('error', error && error.name === 'NotAllowedError'
          ? '请再点一下「播放音乐」，让浏览器开始播放。'
          : '音乐暂时没有加载成功，可以再点一次播放。');
        return false;
      }).finally(() => {
        if (this._startPromise === promise) this._startPromise = null;
      });
      this._startPromise = promise;
      return promise;
    }

    pause(message) {
      if (this._destroyed) return;
      this._wanted = false;
      this._generation += 1;
      this._startPromise = null;
      this._clearSuspend();
      this._volume(0, 0.055);
      this._status('paused', typeof message === 'string' ? message : '音乐已暂停。');
      const generation = this._generation;
      this._suspendTimer = setTimeout(() => {
        this._suspendTimer = null;
        if (this._destroyed || this._wanted || generation !== this._generation) return;
        const context = this._context;
        if (context && context.state !== 'closed') {
          this._holdGain(context.currentTime).setValueAtTime(0, context.currentTime);
          if (this._resetOnStart) { this._stopSource(); this._resetOnStart = false; }
          // Suspending preserves the loop's exact position and uses no timers
          // to schedule notes or generate sound while the card is paused.
          context.suspend().catch(() => {});
        }
      }, 220);
    }

    stop() {
      if (this._destroyed) return;
      this._resetOnStart = true;
      this.pause('音乐已停止。');
      this._status('stopped', '音乐已停止。');
    }

    destroy() {
      if (this._destroyed) return;
      this._destroyed = true;
      this._wanted = false;
      this._generation += 1;
      this._clearSuspend();
      if (this._loadController) this._loadController.abort();
      this._loadController = null;
      this._stopSource();
      const context = this._context;
      if (context) {
        context.removeEventListener('statechange', this._contextStateChange);
        if (this._gain) this._gain.disconnect();
        context.close().catch(() => {});
      }
      this._context = this._gain = this._buffer = this._loadPromise = this._startPromise = null;
      this._gainTarget = 0;
      this._state = 'stopped';
    }
  }
  global.StarlightChristmasMusic = StarlightChristmasMusic;
})(window);

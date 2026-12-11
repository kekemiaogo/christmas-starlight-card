/* On-device hand interaction. MediaPipe is loaded only after start(). */
(function (global) {
  'use strict';

  const scriptURL = document.currentScript && document.currentScript.src;
  const assetRoot = new URL('vendor/mediapipe/', scriptURL || document.baseURI);
  const closedRecognizers = new WeakSet();
  const clock = () => typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const finitePoint = point => point && Number.isFinite(point.x) && Number.isFinite(point.y);
  const MESSAGES = {
    idle: '还没有识别到手。请把手掌和四根手指放到镜头前，靠近一些，并让手部光线充足。',
    hands: '已找到手，但还没有确认指定手势。手心朝镜头，四指或五指朝下下雪；五指朝上放烟花。',
    pointing: '食指朝上左右轻摆，让星星点亮圣诞树；上下摆动点亮波浪和音符。',
    ribbon: '食指朝上左右轻摆，星星会引着金带上升，圣诞树逐层亮起。',
    melody: '跟着食指上下起伏，波浪更高，音符更明亮。',
    'palm-up': '五指张开、指尖朝上已识别，烟花立即绽放。',
    'palm-down': '四指或五指朝下已识别。保持约半秒，雪就会变多、变大。',
    'palm-sideways': '请让手心朝向镜头，把指尖转向画面上方或下方。',
    snow: '大雪已开启。保持四指或五指朝下持续下雪，收起手后慢慢恢复细雪。',
    heart: '单手拇指和食指的指尖靠近或轻轻交叉，其余三指收起；让两指都露出来，稳定保持小比心 1 秒。',
    bell: '单手自然握拳，四指收进掌心、拇指轻轻扣住；识别到立即召唤金铃，不用停留或特意露出拇指。'
  };

  function capabilities() {
    const result = { wasm: typeof WebAssembly === 'object', webgl: false, webglVersion: null };
    let context = null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      context = canvas.getContext('webgl2');
      if (context) result.webglVersion = 'WebGL 2';
      else {
        context = canvas.getContext('webgl');
        if (context) result.webglVersion = 'WebGL 1';
      }
      result.webgl = Boolean(context && !context.isContextLost());
    } catch (_) { /* Capability checks must never prevent button interactions. */ }
    finally {
      if (context) {
        try {
          const extension = context.getExtension('WEBGL_lose_context');
          if (extension) extension.loseContext();
        } catch (_) { /* A lost probe context needs no further cleanup. */ }
      }
    }
    result.supported = result.wasm && result.webgl;
    return result;
  }

  function abortError() {
    const error = new Error('Interaction stopped');
    error.name = 'AbortError';
    return error;
  }

  function cameraPolicyBlocked() {
    try {
      const policy = document.permissionsPolicy || document.featurePolicy;
      return Boolean(policy && typeof policy.allowsFeature === 'function' &&
        policy.allowsFeature('camera') === false);
    } catch (_) { return false; }
  }

  function stopStream(stream) {
    if (stream) stream.getTracks().forEach(track => track.stop());
  }

  function closeRecognizer(recognizer) {
    if (recognizer && !closedRecognizers.has(recognizer)) {
      closedRecognizers.add(recognizer);
      try { recognizer.close(); } catch (_) { /* Already closed. */ }
    }
  }

  // Also disposes resources which resolve after cancellation or a timeout.
  function guarded(promise, signal, timeout, dispose, timeoutMessage) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let timer;
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        if (error) reject(error); else resolve(value);
      };
      const cancel = () => finish(abortError());
      signal.addEventListener('abort', cancel, { once: true });
      timer = setTimeout(() => {
        const error = new Error(timeoutMessage);
        error.name = 'TimeoutError';
        finish(error);
      }, timeout);
      Promise.resolve(promise).then(value => {
        if (settled || signal.aborted) {
          if (dispose) dispose(value);
          if (!settled) finish(abortError());
        } else finish(null, value);
      }, error => finish(error));
      if (signal.aborted) cancel();
    });
  }

  class StarlightGestures {
    constructor({ video, onStatus = () => {}, onTrigger = () => {}, onMove = () => {}, onFrame = () => {} }) {
      if (!video) throw new TypeError('StarlightGestures requires a video element.');
      this.video = video;
      this.onStatus = onStatus;
      this.onTrigger = onTrigger;
      this.onMove = onMove;
      this.onFrame = onFrame;
      this._frameCount = 0;
      this._resultTimes = [];
      this._lastObservedAt = null;
      this._session = null;
      this._startPromise = null;
      this._running = false;
      this._destroyed = false;
      this._lastFrameAt = -Infinity;
      this._lastVideoTime = -1;
      this._lastStatus = '';
      this._patterns = typeof global.StarlightGesturePatterns === 'function' ? new global.StarlightGesturePatterns() : null;
      this._onPageHide = () => this.stop();
      global.addEventListener('pagehide', this._onPageHide);
    }

    get active() { return this._running; }

    static capabilities() { return capabilities(); }

    _status(state, message, stage, detail) {
      const key = state + ':' + (stage || '') + ':' + message;
      if (key === this._lastStatus) return;
      this._lastStatus = key;
      if (state === 'error') this._emptyFrame('error');
      this.onStatus({ state, message, stage, detail });
    }

    _emitFrame(info) {
      // The optional diagnostics view must never break hand recognition itself.
      try { this.onFrame(info); } catch (_) { /* A consumer may be closing its view. */ }
    }

    _emptyFrame(mode, reset = true) {
      if (reset) { this._frameCount = 0; this._resultTimes = []; this._lastObservedAt = null; }
      this._emitFrame({ landmarks: [], handCount: 0, mode, label: '', confidence: 0,
        trigger: null, melodyStrength: 0, snowStrength: 0, frameCount: this._frameCount, fps: 0 });
    }

    _isCurrent(session) {
      return this._session === session && !session.controller.signal.aborted && !this._destroyed;
    }

    _assertCurrent(session) {
      if (!this._isCurrent(session)) throw abortError();
    }

    _sessionStatus(session, state, message, stage) {
      if (!this._isCurrent(session)) return;
      session.stage = stage;
      this._status(state, message, stage);
    }

    async _createRecognizer(signal, session) {
      this._assertCurrent(session);
      this._sessionStatus(session, 'loading', '摄像头已开启，正在加载手势组件…', 'runtime');
      const vision = await guarded(
        import(new URL('1.2.3/vision_bundle.mjs', assetRoot).href), signal, 45000, null,
        '手势组件加载超时，请检查网络后重试。'
      );
      const files = await guarded(
        vision.FilesetResolver.forVisionTasks(new URL('1.2.3/wasm', assetRoot).href, false),
        signal, 45000, null, '手势组件加载超时，请重试。'
      );
      this._assertCurrent(session);
      this._sessionStatus(session, 'loading', '正在准备手势识别，首次开启需要下载识别资源…', 'model');
      const options = {
        baseOptions: {
          modelAssetPath: new URL('gesture_recognizer.task', assetRoot).href,
          delegate: 'GPU'
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
        // Keep raw scores visible. Gesture-patterns applies its own acceptance
        // thresholds; diagnostics should also show low-confidence category labels.
        cannedGesturesClassifierOptions: { scoreThreshold: 0, maxResults: 1 }
      };
      const create = () => guarded(
        vision.GestureRecognizer.createFromOptions(files, options), signal, 45000,
        closeRecognizer, '手势模型加载超时，请稍后再试。'
      );
      try { return await create(); }
      catch (error) {
        if (signal.aborted || error.name === 'AbortError' || error.name === 'TimeoutError') throw error;
        // Some mobile browsers do not support the GPU delegate.
        this._assertCurrent(session);
        this._sessionStatus(session, 'loading', '正在切换兼容模式，摄像头画面会保持开启…', 'model-cpu');
        options.baseOptions.delegate = 'CPU';
        return await create();
      }
    }

    async start() {
      if (this._destroyed) return false;
      if (this._running) return true;
      if (this._startPromise) return this._startPromise;
      this._lastStatus = '';
      this._emptyFrame('starting');
      if (!this._patterns) {
        this._status('error', '手势互动组件未能加载，请刷新页面后再试。', 'interaction-module');
        return false;
      }
      if (!global.isSecureContext) {
        this._status('error', '请通过 HTTPS 或本机 localhost 打开页面，再开启摄像头互动。', 'secure-context');
        return false;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this._status('error', '当前浏览器不支持摄像头互动，请在系统浏览器中打开此贺卡；也可以继续用按钮体验。', 'camera-api');
        return false;
      }
      if (cameraPolicyBlocked()) {
        this._status('error', '当前预览环境未开放摄像头权限，请在独立浏览器页面打开此贺卡，再开启摄像头。', 'permissions-policy');
        return false;
      }

      const session = { controller: new AbortController(), stream: null, recognizer: null,
        frame: null, watchdog: null, stage: 'permission', healthMode: null, nextInferenceAt: -Infinity };
      this._session = session;
      // _begin calls getUserMedia before its first await, in the user's click.
      const pending = this._begin(session);
      this._startPromise = pending;
      try { return await pending; }
      finally { if (this._startPromise === pending) this._startPromise = null; }
    }

    async _begin(session) {
      const signal = session.controller.signal;
      try {
        this._sessionStatus(session, 'requesting', '请在浏览器弹出的提示中选择「允许摄像头」。', 'permission');
        this._assertCurrent(session);
        session.stream = await guarded(navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        }), signal, 30000, stopStream, '还没有收到摄像头授权。请查看地址栏旁的摄像头提示，允许后再试；App 内可改用系统浏览器。');
        this._assertCurrent(session);
        this.video.muted = true;
        this.video.playsInline = true;
        this.video.autoplay = true;
        this.video.srcObject = session.stream;
        this._sessionStatus(session, 'camera', '摄像头已获准，正在打开画面…', 'preview');
        await guarded(this.video.play(), signal, 15000, null, '摄像头画面未能启动，请重新开启。');
        this._assertCurrent(session);
        this._sessionStatus(session, 'camera', '摄像头已开启，接下来准备手势识别。', 'camera-ready');
        const support = capabilities();
        if (!support.supported) {
          const error = new Error('浏览器图形加速不可用，已关闭摄像头。请用支持图形加速的最新版 Safari、Chrome 或 Edge 打开；也可以继续用按钮互动。');
          error.name = 'UnsupportedGraphicsError';
          session.stage = 'graphics';
          throw error;
        }
        // Model loading never starts before camera permission and playback succeed.
        session.recognizer = await guarded(this._createRecognizer(signal, session), signal, 90000,
          closeRecognizer, '手势识别准备超时，摄像头已关闭。请检查网络后重试，或继续用按钮互动。');
        this._assertCurrent(session);
        this._running = true;
        this._patterns.reset();
        this.onMove(0.5, 0, 0);
        this._lastFrameAt = -Infinity;
        this._lastVideoTime = -1;
        session.engineStartedAt = clock();
        session.lastResultAt = null;
        session.lastVideoAt = session.engineStartedAt;
        session.observedVideoTime = this.video.currentTime;
        this._sessionStatus(session, 'loading', '识别组件已加载，正在读取第一帧画面；识别到手后会显示手部标记。', 'first-frame');
        this._armWatchdog(session);
        session.frame = requestAnimationFrame(now => this._tick(now, session));
        return true;
      } catch (error) {
        const ownsSession = this._session === session;
        const canceled = signal.aborted || !ownsSession;
        this._releaseSession(session);
        if (!canceled && !this._destroyed) {
          this._status('error', this._errorMessage(error, session.stage), session.stage);
        }
        return false;
      }
    }

    _errorMessage(error, stage) {
      if (error.name === 'UnsupportedGraphicsError') return error.message;
      if ((error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') && stage === 'preview')
        return '浏览器暂时未能播放摄像头画面，请重新开启，或在系统浏览器中打开此贺卡。';
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')
        return '摄像头未获允许。请在地址栏旁的网站设置中允许摄像头；如果在 App 内浏览，请用系统浏览器打开。';
      if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError')
        return '没有找到摄像头，仍然可以用按钮放烟花、送爱心。';
      if (error.name === 'NotReadableError' || error.name === 'TrackStartError')
        return '摄像头可能正被其他应用使用，请关闭占用后重试。';
      if (error.name === 'SecurityError')
        return '这个页面暂时无法访问摄像头，请在系统浏览器中打开。';
      if (error.name === 'InvalidStateError')
        return '请让这个贺卡页面保持显示，再重新开启摄像头。';
      if (error.name === 'AbortError')
        return '摄像头启动中断了，请重新开启，或检查是否被其他应用占用。';
      if (error.name === 'TimeoutError') return error.message;
      if (/webgl|opengl|activeTexture|kGpuService|GL context/i.test(String(error.message)))
        return '浏览器的图形加速暂时不可用，请换用最新版 Safari、Chrome 或 Edge；按钮互动仍可使用。';
      return '手势识别暂时没有启动成功，请重新开启，也可以继续使用按钮。';
    }

    _acceptResult(result, now, observedAt = now) {
      if (!result || !Array.isArray(result.landmarks) || !Array.isArray(result.gestures)) {
        const error = new Error('GestureRecognizer returned an unexpected result shape.');
        error.name = 'ResultFormatError';
        throw error;
      }
      const aspect = this.video.videoWidth && this.video.videoHeight ? this.video.videoWidth / this.video.videoHeight : 4 / 3;
      const interaction = this._patterns.update(result, now, aspect);
      const landmarks = result.landmarks.slice(0, 2).filter(hand => {
        if (!Array.isArray(hand) || hand.length < 21 || !finitePoint(hand[0])) return false;
        for (let index = 5; index <= 20; index += 1) if (!finitePoint(hand[index])) return false;
        return true;
      }).map(hand => hand.slice(0, 21).map(point => finitePoint(point)
        ? { x: point.x, y: point.y, z: Number.isFinite(point.z) ? point.z : 0 } : null));
      // A tucked or briefly unobserved thumb must not make a four-finger snow
      // command look like "no hands" in the diagnostics overlay.
      let best = null;
      for (const categories of result.gestures) {
        if (!Array.isArray(categories)) continue;
        for (const category of categories) {
          if (category && Number.isFinite(category.score) && (!best || category.score > best.score)) best = category;
        }
      }
      this._frameCount += 1;
      const previousObservedAt = this._lastObservedAt;
      if (previousObservedAt !== null && observedAt <= previousObservedAt) this._resultTimes = [];
      this._lastObservedAt = observedAt;
      this._resultTimes.push(observedAt);
      while (this._resultTimes.length > 40 || observedAt - this._resultTimes[0] > 2500) this._resultTimes.shift();
      const span = this._resultTimes.length > 1 ? observedAt - this._resultTimes[0] : 0;
      const fps = span > 0 ? (this._resultTimes.length - 1) * 1000 / span :
        previousObservedAt !== null && observedAt > previousObservedAt ? 1000 / (observedAt - previousObservedAt) : 0;
      const mode = landmarks.length ? interaction.mode : 'no-hands';
      this._emitFrame({ landmarks, handCount: landmarks.length, mode,
        label: best && typeof best.categoryName === 'string' ? best.categoryName : '',
        confidence: best ? Math.max(0, Math.min(1, best.score)) : 0,
        trigger: interaction.trigger || null, melodyStrength: Number.isFinite(interaction.melodyStrength) ? interaction.melodyStrength : 0,
        snowStrength: Number.isFinite(interaction.snowStrength) ? interaction.snowStrength : 0, frameCount: this._frameCount,
        fps: Number.isFinite(fps) ? Math.round(fps * 10) / 10 : 0 });
      this.onMove(interaction.x, interaction.melodyStrength, interaction.snowStrength);
      let message = !landmarks.length ? MESSAGES.idle : interaction.needsRelease && interaction.mode !== 'melody' && interaction.mode !== 'snow' && interaction.mode !== 'palm-down' && interaction.mode !== 'palm-sideways'
        ? '这次效果已触发。换个手势继续，或松开片刻再试同一种魔法。' : MESSAGES[interaction.mode] || MESSAGES.hands;
      if (landmarks.length) message = '已识别到 ' + landmarks.length + ' 只手。' + message;
      if (span >= 1000 && fps > 0 && fps < 3) message += ' 当前识别速度较慢，请先保持手势。';
      this._status(landmarks.length ? 'tracking' : 'active', message, mode);
      if (interaction.trigger) this.onTrigger(interaction.trigger);
    }

    _failSession(session, error, stage, message) {
      if (!this._isCurrent(session)) return;
      this._releaseSession(session);
      const detail = error ? (error.name || 'Error') + ': ' + String(error.message || '').slice(0, 180) : undefined;
      this._status('error', message, stage, detail);
    }

    _armWatchdog(session) {
      session.watchdog = setTimeout(() => {
        session.watchdog = null;
        if (!this._isCurrent(session) || !this._running) return;
        this._checkHealth(session, clock());
        if (this._isCurrent(session)) this._armWatchdog(session);
      }, 500);
    }

    _checkHealth(session, now) {
      if (!this._isCurrent(session) || !this._running) return;
      if (this.video.readyState >= 2 && this.video.currentTime !== session.observedVideoTime) {
        session.observedVideoTime = this.video.currentTime;
        session.lastVideoAt = now;
      }
      const videoGap = now - session.lastVideoAt;
      const resultGap = now - (session.lastResultAt === null ? session.engineStartedAt : session.lastResultAt);
      const mode = videoGap >= 2500 ? 'video-stalled' : resultGap >= 3000 ? 'inference-stalled' : null;
      if (!mode) return;
      if (session.healthMode !== mode) {
        session.healthMode = mode;
        this.onMove(0.5, 0, 0);
        this._emptyFrame(mode, false);
        this._sessionStatus(session, 'camera', mode === 'video-stalled'
          ? '摄像头画面没有继续更新，暂时无法识别手势。请保持页面在前台，或重新开启摄像头。'
          : '摄像头已开启，但还没有新的识别结果。请稍候；持续无反应时可重新开启。', mode);
      }
      if ((mode === 'video-stalled' ? videoGap : resultGap) >= 12000) {
        this._failSession(session, null, mode, '摄像头或识别画面长时间没有更新，已关闭摄像头。请重新开启后再试。');
      }
    }

    _tick(now, session) {
      if (!this._running || !this._isCurrent(session)) return;
      if (now - this._lastFrameAt >= 83 && now >= (session.nextInferenceAt ?? -Infinity) && this.video.readyState >= 2 &&
          this.video.currentTime !== this._lastVideoTime) {
        this._lastFrameAt = now;
        this._lastVideoTime = this.video.currentTime;
        session.observedVideoTime = this.video.currentTime;
        session.lastVideoAt = clock();
        let result;
        const startedAt = clock();
        try {
          result = session.recognizer.recognizeForVideo(this.video, startedAt);
        } catch (error) {
          this._failSession(session, error, 'recognition', '识别模型未能处理摄像头画面，已关闭摄像头。请重新开启；按钮互动仍可使用。');
          return;
        }
        if (!this._isCurrent(session)) return;
        session.lastResultAt = clock();
        // Recognition is synchronous. A slow inference must leave time for the
        // tree and camera overlay to paint instead of running again next RAF.
        const inferenceMs = Math.max(0, session.lastResultAt - startedAt);
        session.nextInferenceAt = Math.max(startedAt + 83,
          session.lastResultAt + Math.min(75, Math.max(16, inferenceMs * 0.5)));
        session.healthMode = null;
        try { this._acceptResult(result, startedAt, session.lastResultAt); }
        catch (error) {
          this._failSession(session, error, error.name === 'ResultFormatError' ? 'result-format' : 'interaction-processing',
            '已收到摄像头识别结果，但互动处理出错，摄像头已关闭。请刷新页面后再试。');
          return;
        }
      }
      if (this._isCurrent(session)) session.frame = requestAnimationFrame(time => this._tick(time, session));
    }

    _releaseSession(session) {
      if (!session) return;
      session.controller.abort();
      if (session.frame !== null) cancelAnimationFrame(session.frame);
      session.frame = null;
      if (session.watchdog !== null) clearTimeout(session.watchdog);
      session.watchdog = null;
      stopStream(session.stream);
      session.stream = null;
      closeRecognizer(session.recognizer);
      session.recognizer = null;
      // A canceled, older start must never detach a newer session's preview.
      if (this._session === session) {
        this._session = null;
        this._running = false;
        this.video.pause();
        this.video.srcObject = null;
        if (this._patterns) this._patterns.reset();
        try { this.onMove(0.5, 0, 0); } catch (_) { /* Cleanup must finish even if a view callback failed. */ }
        this._emptyFrame('stopped');
      }
    }

    stop() {
      const hadSession = Boolean(this._session);
      this._releaseSession(this._session);
      if (!hadSession) {
        if (this._patterns) this._patterns.reset();
        try { this.onMove(0.5, 0, 0); } catch (_) { /* Closing a broken view must still release resources. */ }
        this._emptyFrame('stopped');
      }
      // Permit immediate restart while any canceled initialization settles.
      this._startPromise = null;
      if (!this._destroyed) this._status('stopped', '摄像头已关闭，可以继续用按钮互动。');
    }

    destroy() {
      if (this._destroyed) return;
      this.stop();
      this._destroyed = true;
      global.removeEventListener('pagehide', this._onPageHide);
    }
  }

  global.StarlightGestures = StarlightGestures;
})(window);

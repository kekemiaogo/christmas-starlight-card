/* StarlightScene: a self-contained particle card and tree renderer. */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const mix = (a, b, amount) => a + (b - a) * amount;
  const ease = (value) => {
    const t = clamp(value, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  const easeOut = (value) => 1 - Math.pow(1 - clamp(value, 0, 1), 3);
  const depthOrder = (a, b) => b.depth - a.depth;
  const GLINT_POINTS = Array.from({ length: 8 }, (_, i) => {
    const angle = -Math.PI / 2 + i * Math.PI / 4;
    const radius = i % 2 ? 0.14 : 1;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
  const STAR_POINTS = Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const radius = i % 2 ? 0.41 : 1;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
  const withPhase = particle => {
    particle.phaseSin = Math.sin(particle.phase);
    particle.phaseCos = Math.cos(particle.phase);
    return particle;
  };
  const projectionPoint = (particle, ribbon = null) => ({
    particle, ribbon, x: 0, y: 0, depth: 0, perspective: 1,
    opacity: 0, windingGlow: 0, visible: true
  });

  const THEMES = {
    forest: {
      tree: ['#286653', '#348b70', '#58ad8d', '#8ac9a3', '#c1dfb6'],
      gold: '#dbc894', accent: '#b7717c', star: '#ffe8ad',
      card: '#dfc590', snow: '#eaf2f5'
    },
    pink: {
      tree: ['#754965', '#a4668c', '#ce8baa', '#ecb3ce', '#f5d5df'],
      gold: '#ead39e', accent: '#f2a1a7', star: '#ffe4ba',
      card: '#e8b1ca', snow: '#f3edf4'
    },
    gold: {
      tree: ['#786344', '#a58b58', '#c8aa6e', '#e3ca91', '#f5e5bc'],
      gold: '#fff0bc', accent: '#d0926e', star: '#fff1bd',
      card: '#e7d1a0', snow: '#f4f1e9'
    }
  };

  function seededRandom(seed) {
    let state = seed >>> 0;
    return function () {
      state = (1664525 * state + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function makeTree(count) {
    const random = seededRandom(4956);
    // Keep the existing white lamps, then add only coloured foliage points.
    // This fills the green tree without increasing bloom or hiding the lights.
    const foliageCount = Math.round(count * 0.44);
    return Array.from({ length: count + foliageCount }, (_, index) => {
      const foliage = index >= count;
      const y = random();
      const angle = random() * TAU;
      const branch = 0.75 + 0.25 * (1 - ((y * 7) % 1));
      const radius = (1 - y) * branch * (0.73 + random() * 0.27);
      const size = random();
      return withPhase({
        x: Math.cos(angle) * radius,
        y,
        z: Math.sin(angle) * radius,
        sx: (random() - 0.5) * 3.4,
        sy: random() * 1.35 - 0.15,
        sz: (random() - 0.5) * 2.7,
        size: foliage ? 0.82 + size * 1.45 : 0.48 + size * 1.55,
        shade: foliage ? 1 + Math.min(2, Math.floor(size * 3)) : Math.min(4, Math.floor(size * 4.99)),
        kind: random() * (foliage ? 0.56 : 1),
        phase: random() * TAU,
        light: foliage ? 0.76 + random() * 0.24 : 0.5 + random() * 0.5
      });
    });
  }

  // One continuous path for both the gold thread and its guiding star. The
  // helix closes at the tree tip; its last short segment reaches the star's
  // actual centre, whose screen-space lift is supplied by the current layout.
  function ribbonPath(order) {
    const u = clamp(order, 0, 1);
    const rise = clamp(u / 0.94, 0, 1);
    const y = mix(0.025, 1, rise);
    const angle = -1.7 - rise * TAU * 4.2;
    const radius = (1 - y) * 0.97 + 0.008 * (1 - rise);
    return {
      x: Math.cos(angle) * radius, y, z: Math.sin(angle) * radius,
      angle, tip: clamp((u - 0.94) / 0.06, 0, 1)
    };
  }

  function makeRibbon() {
    const random = seededRandom(241226);
    // A narrow, luminous helix made entirely of points. A fine central thread
    // and a sparse dust halo give it a particle texture at every resolution.
    return Array.from({ length: 1800 }, (_, index) => {
      const core = index < 1300;
      const sparkle = core && index % 37 === 0;
      const order = core ? index / 1299 : random();
      const path = ribbonPath(order);
      const jitter = 1 - path.tip;
      const y = path.y + (random() - 0.5) * (core ? 0.0025 : 0.008) * jitter;
      // The reveal frontier advances from the base (order 0) upward. With
      // the far side at the top of an overhead view, decreasing azimuth is clockwise.
      const angle = path.angle;
      const radius = Math.hypot(path.x, path.z) + (random() - 0.5) * (core ? 0.005 : 0.018) * jitter;
      return withPhase({
        x: Math.cos(angle) * radius,
        y,
        z: Math.sin(angle) * radius,
        angle,
        angleSin: Math.sin(angle), angleCos: Math.cos(angle),
        order, tip: path.tip,
        core, sparkle,
        size: core ? 0.58 + random() * 0.46 : 0.24 + random() * 0.55,
        light: core ? 0.76 + random() * 0.24 : 0.22 + random() * 0.45,
        phase: random() * TAU,
        pale: random() > 0.88,
        halo: core && index % 5 === 0 && !sparkle
      });
    });
  }

  function makeRibbonThread() {
    // The continuous light is a bounded polyline, not thousands of brighter
    // particles. Its two depth passes keep the far arc behind the foliage.
    return Array.from({ length: 337 }, (_, index) => Object.assign({
      order: index / 336, screenX: 0, screenY: 0, depth: 0
    }, ribbonPath(index / 336)));
  }

  function makeGlowSprite(color, luminous) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, 'rgba(' + color + (luminous ? ',0.98)' : ',0.75)'));
    glow.addColorStop(0.12, 'rgba(' + color + (luminous ? ',0.78)' : ',0.30)'));
    glow.addColorStop(0.36, 'rgba(' + color + (luminous ? ',0.24)' : ',0.065)'));
    glow.addColorStop(0.68, 'rgba(' + color + (luminous ? ',0.035)' : ',0.012)'));
    glow.addColorStop(1, 'rgba(' + color + ',0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, 64, 64);
    return canvas;
  }

  function makeRibbonSparkle(glow) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const context = canvas.getContext('2d');
    context.globalAlpha = 0.8;
    context.drawImage(glow, 0, 0, 48, 48);
    context.globalAlpha = 1;
    context.fillStyle = '#fff8df';
    context.beginPath();
    for (let i = 0; i < GLINT_POINTS.length; i += 1) {
      const x = 24 + GLINT_POINTS[i][0] * 9;
      const y = 24 + GLINT_POINTS[i][1] * 9;
      if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.closePath();
    context.fill();
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(24, 24, 1.8, 0, TAU);
    context.fill();
    return canvas;
  }

  class StarlightScene {
    constructor(canvas, options) {
      if (!canvas || typeof canvas.getContext !== 'function') {
        throw new TypeError('StarlightScene requires a canvas element.');
      }
      const settings = Object.assign({
        theme: 'forest', snow: true, ribbon: false, melody: true, density: 1, motion: true,
        revealTreeOnRibbon: false
      }, options || {});
      const context = canvas.getContext('2d', { alpha: true });
      if (!context) throw new Error('This browser cannot create a 2D canvas.');

      this.canvas = canvas;
      this.context = context;
      this.theme = THEMES[settings.theme] ? settings.theme : 'forest';
      this.snow = Boolean(settings.snow);
      this.ribbon = Boolean(settings.ribbon);
      this.melody = Boolean(settings.melody);
      this.motion = Boolean(settings.motion);
      this.density = clamp(Number(settings.density) || 1, 0.35, 1.7);
      this.rotation = true;
      this.angle = 0.35;
      this.mode = 'tree';
      this.onInteraction = typeof settings.onInteraction === 'function'
        ? settings.onInteraction : null;

      this._particles = makeTree(Math.round(2100 * this.density));
      this._ribbonParticles = makeRibbon();
      this._ribbonThread = makeRibbonThread();
      this._ribbonHead = { screenX: 0, screenY: 0, depth: 0 };
      this._ribbonThreadCount = 0;
      this._ribbonWinding = null;
      this._revealTreeOnRibbon = Boolean(settings.revealTreeOnRibbon);
      this._treeAssembled = !this._revealTreeOnRibbon;
      this._treeRevealCompletion = null;
      this._treeGreeting = null;
      this._treeGreetingReady = false;
      this._treeGreetingStarted = null;
      this._treeGreetingStill = false;
      if (this._revealTreeOnRibbon) this.ribbon = false;
      this._whiteGlow = makeGlowSprite('221,242,255', true);
      this._goldGlow = makeGlowSprite('255,216,139');
      this._ribbonSparkle = makeRibbonSparkle(this._goldGlow);
      this._particleCard = null;
      this._magic = new global.StarlightMagic();
      this._heartCompletion = null;
      this._bellTimer = null;
      this._treePoints = this._particles.map(particle => projectionPoint(particle));
      this._ribbonPoints = this._ribbonParticles.map(particle => projectionPoint(null, particle));
      this._projected = this._treePoints.slice();
      this._projectedRibbon = false;
      this._starGradients = new WeakMap();
      this._spread = 0;
      this._spreadTarget = 0;
      this._clock = 0;
      this._lastFrame = null;
      this._frame = null;
      this._opening = null;
      this._showCardBase = false;
      this._pointer = null;
      this._dragging = false;
      this._pauseRotationUntil = 0;
      this._destroyed = false;
      this._width = 1;
      this._height = 1;
      this._dpr = 1;
      if (this._revealTreeOnRibbon && typeof global.StarlightTreeGreeting === 'function') {
        this._treeGreeting = new global.StarlightTreeGreeting();
        this._treeGreeting.ready.then(() => {
          if (this._destroyed) return;
          this._treeGreetingReady = true;
          this._startTreeGreeting();
          this._requestFrame();
        });
      }
      this._originalTouchAction = canvas.style.touchAction;
      this._originalCursor = canvas.style.cursor;
      canvas.style.touchAction = 'pan-y';
      canvas.style.cursor = 'grab';

      const random = seededRandom(12262026);
      this._stars = Array.from({ length: 78 }, () => ({
        x: random(), y: random(), size: 0.3 + random() * 1.1,
        phase: random() * TAU, light: 0.18 + random() * 0.45
      }));
      // Seed all three layers throughout the canvas so even the first frame
      // has snowfall. The far layer is painted behind the tree and card.
      this._snowBatches = Array.from({ length: 8 }, () => []);
      // The second half is a fixed reserve for hand movement / flurry pulses.
      // Fine flakes retain the original layer mix, with no per-frame spawning.
      this._snowflakes = Array.from({ length: 4800 }, (_, index) => {
        const layerIndex = index % 2400;
        const layer = layerIndex < 1050 ? 0 : layerIndex < 1950 ? 1 : 2;
        return {
          layer,
          extra: index >= 2400,
          threshold: index >= 2400 ? ((index - 2400) * 0.61803398875) % 1 : -1,
          x: random(), y: random(), phase: random() * TAU,
          size: [0.20, 0.28, 0.45][layer] + random() * [0.28, 0.45, 0.65][layer],
          speed: [0.020, 0.040, 0.080][layer] + random() * [0.018, 0.030, 0.055][layer],
          light: [0.25, 0.42, 0.62][layer] + random() * [0.25, 0.28, 0.28][layer],
          drift: [0.009, 0.017, 0.028][layer] * (0.7 + random() * 0.6),
          frequency: 0.28 + layer * 0.12 + random() * 0.16,
          wind: (random() - 0.35) * [0.003, 0.006, 0.010][layer]
        };
      });
      // The two depth passes do not need to scan each other's flakes, nor the
      // 2,400 inactive reserve flakes while the normal fine snowfall is shown.
      this._snowLayers = { back: [[], []], front: [[], []] };
      for (const flake of this._snowflakes) {
        this._snowLayers[flake.layer === 0 ? 'back' : 'front'][flake.extra ? 1 : 0].push(flake);
      }
      this._groundSnow = Array.from({ length: 2200 }, () => {
        const angle = random() * TAU;
        const radius = Math.pow(random(), 0.57);
        return {
          x: Math.cos(angle) * radius,
          z: Math.sin(angle) * radius,
          radius,
          lift: random() * random() * 0.032,
          size: 0.18 + random() * 0.52,
          light: 0.30 + random() * 0.65,
          phase: random() * TAU
        };
      });
      this._groundLayers = { back: [], front: [] };
      this._groundLayout = null;
      for (const flake of this._groundSnow) {
        withPhase(flake);
        flake.alphaBase = flake.light * (1 - Math.pow(flake.radius, 5)) * (0.66 - flake.z * 0.22);
        this._groundLayers[flake.z > 0 ? 'back' : 'front'].push(flake);
      }

      this._mediaQuery = typeof global.matchMedia === 'function'
        ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
      this._reducedMotion = Boolean(this._mediaQuery && this._mediaQuery.matches);
      this._onMotionChange = (event) => {
        const wasMoving = this.effectiveMotion;
        this._reducedMotion = event.matches;
        if (this._reducedMotion && this._magic.heart) this._magic.heart.still = true;
        if (this._reducedMotion && this._ribbonWinding && this._ribbonWinding.growsTree) {
          this._ribbonWinding.still = true;
        }
        if (this._reducedMotion && this._treeGreetingStarted !== null) this._treeGreetingStill = true;
        if (this._reducedMotion && this._magic.bells && !this._magic.bells.still) {
          const bells = this._magic.bells;
          bells.stillElapsed = Math.max(0, this._clock - bells.started);
          bells.stillStartedAt = null;
          bells.still = true;
        }
        if (!wasMoving && this.effectiveMotion) this._resumeEffects();
        this._settleWhenStill();
        this._requestFrame();
      };
      if (this._mediaQuery) {
        if (this._mediaQuery.addEventListener) {
          this._mediaQuery.addEventListener('change', this._onMotionChange);
        } else if (this._mediaQuery.addListener) {
          this._mediaQuery.addListener(this._onMotionChange);
        }
      }

      this._onResize = () => this._resize();
      this._onVisibility = () => {
        this._lastFrame = null;
        if (document.hidden) this._cancelFrame();
        else this._requestFrame();
      };
      this._onPointerDown = (event) => this._pointerDown(event);
      this._onPointerMove = (event) => this._pointerMove(event);
      this._onPointerUp = (event) => this._pointerUp(event);
      this._tickBound = (time) => this._tick(time);
      canvas.addEventListener('pointerdown', this._onPointerDown);
      canvas.addEventListener('pointermove', this._onPointerMove, { passive: false });
      canvas.addEventListener('pointerup', this._onPointerUp);
      canvas.addEventListener('pointercancel', this._onPointerUp);
      canvas.addEventListener('lostpointercapture', this._onPointerUp);
      global.addEventListener('resize', this._onResize);
      document.addEventListener('visibilitychange', this._onVisibility);

      if (typeof global.ResizeObserver === 'function') {
        this._resizeObserver = new global.ResizeObserver(this._onResize);
        this._resizeObserver.observe(canvas);
      }
      this._resize();
    }

    get isOpening() { return Boolean(this._opening); }
    get isSpread() { return this._spreadTarget > 0.5; }
    get effectiveMotion() { return this.motion && !this._reducedMotion; }
    get treeRevealState() {
      return this._treeAssembled ? 'ready' : this._ribbonWinding && this._ribbonWinding.growsTree ? 'rising' : 'waiting';
    }
    get treeGreetingVisible() {
      return !this._destroyed && this.mode === 'tree' && this._treeGreetingOpacity(this._clock) > 0;
    }

    setTheme(name) {
      if (THEMES[name]) this.theme = name;
      this._requestFrame();
      return this;
    }

    setSnow(enabled) {
      this.snow = Boolean(enabled);
      this._requestFrame();
      return this;
    }

    setRibbon(enabled) {
      this.ribbon = Boolean(enabled);
      if (!this.ribbon) {
        this._ribbonWinding = null;
        this._cancelTreeRevealCompletion();
      }
      this._requestFrame();
      return this;
    }

    setMelody(enabled) {
      this.melody = Boolean(enabled);
      this._requestFrame();
      return this;
    }

    getMelodyIntensity() {
      return !this._destroyed && this.melody && this.mode === 'tree'
        ? this._magic.melodyStrength : 0;
    }

    triggerFireworks() {
      if (this._destroyed || this.mode !== 'tree' || this._opening) return false;
      this._magic.triggerFireworks(this._clock, this.effectiveMotion);
      this._requestFrame();
      return true;
    }

    // A six-second sequence: right bell now, left bell after 1.2s. Audio is owned by the
    // caller; false means no visual was started and no sound should be played.
    triggerBell() {
      if (this._destroyed || this.mode !== 'tree' || this._opening) return false;
      this._cancelBellExpiration();
      this._magic.triggerBell(this._clock, this.effectiveMotion);
      this._requestFrame();
      return true;
    }

    _cancelBellExpiration() {
      if (this._bellTimer !== null) global.clearTimeout(this._bellTimer);
      this._bellTimer = null;
    }

    _updateBellStillTime(timestamp) {
      const effect = this._magic.bells;
      if (!effect || !effect.still) return;
      if (effect.stillStartedAt === null) effect.stillStartedAt = timestamp - effect.stillElapsed * 1000;
      effect.stillElapsed = Math.max(0, (timestamp - effect.stillStartedAt) / 1000);
    }

    _checkBellExpiration() {
      const effect = this._magic.bells;
      if (!effect || !effect.still || this._bellTimer !== null) return;
      // Reduced motion fades in right, then left, with no swing or drifting.
      // Paint only during opacity transitions; steady holds sleep until the
      // next cue. The scene clock, snow, tree and waves stay paused throughout.
      const age = effect.stillElapsed;
      let delay = Math.max(0, effect.duration - age);
      for (let side = 0; side < 2; side += 1) {
        const local = age - side * effect.leftDelay;
        if (local < 0) delay = Math.min(delay, -local);
        else if (local < effect.fadeIn || (local >= effect.bellDuration - effect.fadeOut && local < effect.bellDuration)) {
          delay = Math.min(delay, 0.05);
        } else if (local < effect.bellDuration - effect.fadeOut) {
          delay = Math.min(delay, effect.bellDuration - effect.fadeOut - local);
        }
      }
      const timer = global.setTimeout(() => {
        if (this._bellTimer !== timer) return;
        this._bellTimer = null;
        if (this._destroyed || this._magic.bells !== effect || !effect.still) return;
        this._requestFrame();
      }, Math.max(1, delay * 1000));
      this._bellTimer = timer;
    }

    // Completes once the visible gather / scatter sequence finishes. Reduced
    // motion shows a still heart for 1.2 seconds before completing. Ordinary
    // setMotion(false) pauses an already animated heart without completing it.
    // Re-triggering, clearing, changing mode or destroying cancels the callback.
    triggerHeart(onComplete) {
      if (this._destroyed || this.mode !== 'tree' || this._opening) return false;
      this._cancelHeartCompletion();
      const effect = this._magic.triggerHeart(this._clock, this.effectiveMotion);
      this._heartCompletion = {
        effect, onComplete: typeof onComplete === 'function' ? onComplete : null,
        timer: null, queued: false, canceled: false
      };
      this._requestFrame();
      return true;
    }

    _cancelHeartCompletion() {
      const completion = this._heartCompletion;
      if (!completion) return;
      completion.canceled = true;
      if (completion.timer !== null) global.clearTimeout(completion.timer);
      this._heartCompletion = null;
    }

    _checkHeartCompletion() {
      const completion = this._heartCompletion;
      if (!completion || completion.queued) return;
      const effect = completion.effect;
      if (effect.completed) {
        completion.queued = true;
        if (completion.timer !== null) global.clearTimeout(completion.timer);
        // Leave rendering first. A consumer may replace the scene, and a thrown
        // callback must never interrupt the RAF loop or leave an active timer.
        Promise.resolve().then(() => {
          if (this._destroyed || completion.canceled || this._heartCompletion !== completion) return;
          this._heartCompletion = null;
          if (completion.onComplete) return completion.onComplete();
        }).catch(error => {
          if (global.console && typeof global.console.error === 'function') {
            global.console.error('Heart completion callback failed.', error);
          }
        });
      } else if (effect.still && completion.timer === null) {
        // Start only after the representative heart has actually been painted.
        completion.timer = global.setTimeout(() => {
          completion.timer = null;
          if (this._destroyed || this._heartCompletion !== completion || this._magic.heart !== effect) return;
          effect.completed = true;
          this._magic.heart = null;
          // Paint the cleared heart before revealing the consumer's message.
          this._requestFrame();
        }, effect.stillHoldMs);
      }
    }

    triggerRibbon(onComplete) {
      if (this._destroyed || this.mode !== 'tree' || this._opening) return false;
      // The greeting grows once. A repeated gesture cannot rewind its star or
      // replace a completion callback while the same tree is still rising.
      if (this._revealTreeOnRibbon && (this._treeAssembled || this._ribbonWinding)) return false;
      this._cancelTreeRevealCompletion();
      this.ribbon = true;
      this._ribbonWinding = {
        started: this._clock, duration: this._revealTreeOnRibbon ? 5 : 2.8,
        still: !this.effectiveMotion, growsTree: this._revealTreeOnRibbon
      };
      if (this._revealTreeOnRibbon) {
        this._spread = this._spreadTarget = 0;
        this._treeRevealCompletion = {
          effect: this._ribbonWinding, canceled: false, queued: false,
          onComplete: typeof onComplete === 'function' ? onComplete : null
        };
      }
      this._requestFrame();
      return true;
    }

    _cancelTreeRevealCompletion() {
      if (this._treeRevealCompletion) this._treeRevealCompletion.canceled = true;
      this._treeRevealCompletion = null;
    }

    _checkRibbonCompletion() {
      const effect = this._ribbonWinding;
      if (!effect || (!effect.still && this._clock - effect.started < effect.duration)) return;
      this._ribbonWinding = null;
      if (!effect.growsTree) return;
      this._treeAssembled = true;
      this._startTreeGreeting();
      // A reduced-motion reveal has no continuous RAF loop. Paint the settled
      // star first, then schedule the greeting as its own completed-tree frame.
      this._requestFrame();
      const completion = this._treeRevealCompletion;
      if (!completion || completion.effect !== effect || completion.queued) return;
      completion.queued = true;
      // The final star is painted first. Replay/close may cancel this queued
      // notification before it reaches the app's controls.
      Promise.resolve().then(() => {
        if (this._destroyed || completion.canceled || this._treeRevealCompletion !== completion) return;
        this._treeRevealCompletion = null;
        if (completion.onComplete) return completion.onComplete();
      }).catch(error => {
        if (global.console && typeof global.console.error === 'function') global.console.error('Tree reveal callback failed.', error);
      });
    }

    _resetTreeReveal() {
      this._cancelTreeRevealCompletion();
      this._ribbonWinding = null;
      this._treeAssembled = !this._revealTreeOnRibbon;
      this._treeGreetingStarted = null;
      this._treeGreetingStill = false;
      if (this._revealTreeOnRibbon) this.ribbon = false;
    }

    _startTreeGreeting() {
      if (this._destroyed || !this._revealTreeOnRibbon || !this._treeAssembled ||
          !this._treeGreetingReady || this._treeGreetingStarted !== null || this.mode !== 'tree') return;
      // If the font arrives late, fade from that moment rather than revealing
      // a fully opaque fallback and swapping its lettering afterwards.
      this._treeGreetingStarted = this._clock;
      this._treeGreetingStill = !this.effectiveMotion;
    }

    _treeGreetingOpacity(time) {
      if (!this._treeGreeting || !this._treeGreetingReady || !this._treeAssembled ||
          this._treeGreetingStarted === null) return 0;
      return this._treeGreetingStill ? 1 : ease((time - this._treeGreetingStarted) / 0.85);
    }

    // Five-second snow-only pulse; it never changes the melody's strength.
    triggerFlurry() {
      if (this._destroyed || this.mode !== 'tree' || this._opening || !this.snow) return false;
      this._magic.triggerFlurry(this._clock, this.effectiveMotion);
      this._requestFrame();
      return true;
    }

    // Five-second visual melody pulse; the melody switch must be enabled.
    triggerMelody() {
      if (this._destroyed || this.mode !== 'tree' || this._opening || !this.melody) return false;
      this._magic.triggerMelody(this._clock, this.effectiveMotion);
      this._requestFrame();
      return true;
    }

    // Aims the interaction without energizing either independent channel.
    setInteractionX(value) {
      if (!this._destroyed) {
        this._magic.setInteractionX(value, this._clock);
        this._requestFrame();
      }
      return this;
    }

    // Finite 0..1 gesture values decay independently when updates stop.
    // A zero resets that gesture channel without cancelling its button pulse.
    setMelodyIntensity(value) {
      if (!this._destroyed) {
        this._magic.setMelodyIntensity(value, this._clock);
        this._requestFrame();
      }
      return this;
    }

    setSnowIntensity(value) {
      if (!this._destroyed) {
        this._magic.setSnowIntensity(value, this._clock);
        this._requestFrame();
      }
      return this;
    }

    // Compatibility API: intentionally applies the same value to both channels.
    setInteractionIntensity(value) {
      if (!this._destroyed) {
        this._magic.setInteractionIntensity(value, this._clock);
        this._requestFrame();
      }
      return this;
    }

    clearEffects() {
      this._cancelHeartCompletion();
      this._cancelBellExpiration();
      this._magic.clear();
      this._cancelTreeRevealCompletion();
      this._ribbonWinding = null;
      if (this._revealTreeOnRibbon && !this._treeAssembled) this.ribbon = false;
      this._requestFrame();
      return this;
    }

    _resumeEffects() {
      this._updateBellStillTime(global.performance.now());
      this._cancelBellExpiration();
      const completion = this._heartCompletion;
      if (completion && completion.effect.still && completion.timer !== null) {
        global.clearTimeout(completion.timer);
        completion.timer = null;
      }
      this._magic.resume(this._clock);
      // A reduced-motion ribbon is painted fully wound on its next frame,
      // then _checkRibbonCompletion commits it. Ordinary pauses resume in place.
    }

    setMotion(enabled) {
      const wasMoving = this.effectiveMotion;
      this.motion = Boolean(enabled);
      if (!wasMoving && this.effectiveMotion) this._resumeEffects();
      this._settleWhenStill();
      this._requestFrame();
      return this;
    }

    setDensity(value) {
      const number = Number(value);
      if (!Number.isFinite(number)) return this;
      const density = clamp(number, 0.35, 1.7);
      if (density !== this.density) {
        this.density = density;
        this._particles = makeTree(Math.round(2100 * density));
        this._treePoints = this._particles.map(particle => projectionPoint(particle));
        this._projected = this._treePoints.slice();
        this._projectedRibbon = false;
      }
      this._requestFrame();
      return this;
    }

    setSpread(enabled) {
      if (this._revealTreeOnRibbon && !this._treeAssembled) {
        this._spread = this._spreadTarget = 0;
        return this;
      }
      this._spreadTarget = enabled ? 1 : 0;
      if (!this.effectiveMotion) this._spread = this._spreadTarget;
      this._requestFrame();
      return this;
    }

    setRotation(enabled) {
      this.rotation = Boolean(enabled);
      this._requestFrame();
      return this;
    }

    // Angles are in radians. Pointer movement uses the same coordinate system.
    setAngle(value) {
      const angle = Number(value);
      if (Number.isFinite(angle)) this.angle = angle;
      this._requestFrame();
      return this;
    }

    setMode(mode) {
      if (mode !== 'tree' && mode !== 'card') return this;
      this._cancelHeartCompletion();
      this._cancelBellExpiration();
      this._magic.clear();
      this._resetTreeReveal();
      this._opening = null;
      this.mode = mode;
      this._showCardBase = false;
      this._spread = 0;
      this._spreadTarget = 0;
      this.canvas.style.cursor = mode === 'tree' ? 'grab' : 'default';
      this._requestFrame();
      return this;
    }

    openCard(onComplete) {
      if (this._destroyed || this._opening) return this;
      this._cancelHeartCompletion();
      this._cancelBellExpiration();
      this._magic.clear();
      this._resetTreeReveal();
      this.mode = 'card';
      this._showCardBase = false;
      this._spread = 0;
      this._spreadTarget = 0;
      this._opening = {
        elapsed: 0, duration: 2.5, startedAt: global.performance.now(),
        onComplete: typeof onComplete === 'function' ? onComplete : null
      };
      this._settleWhenStill();
      this._requestFrame();
      return this;
    }

    resetView() {
      this.angle = 0.35;
      this._spreadTarget = 0;
      this._spread = 0;
      this._pauseRotationUntil = 0;
      this._requestFrame();
      return this;
    }

    // Draw the current tree/reveal state at an explicit export resolution.
    // It does not change the live canvas, card state, or animation clock.
    renderTo(canvas, options) {
      const settings = Object.assign({
        width: 1080, height: 1440, includeBackground: true
      }, options || {});
      const width = clamp(Math.round(Number(settings.width) || 1080), 1, 8192);
      const height = clamp(Math.round(Number(settings.height) || 1440), 1, 8192);
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Unable to create the export canvas.');
      context.setTransform(1, 0, 0, 1, 0, 0);
      this._renderScene(context, width, height, {
        mode: 'tree', opening: null, spread: 0, angle: this.angle,
        time: this._clock, showCardBase: this._showCardBase,
        includeBackground: Boolean(settings.includeBackground)
      });
      return canvas;
    }

    destroy() {
      if (this._destroyed) return;
      this._destroyed = true;
      this._cancelHeartCompletion();
      this._cancelBellExpiration();
      this._cancelTreeRevealCompletion();
      this._cancelFrame();
      this._opening = null;
      if (this._treeGreeting) this._treeGreeting.destroy();
      this._treeGreeting = null;
      this._treeGreetingReady = false;
      this._treeGreetingStarted = null;
      if (this._resizeObserver) this._resizeObserver.disconnect();
      global.removeEventListener('resize', this._onResize);
      document.removeEventListener('visibilitychange', this._onVisibility);
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerup', this._onPointerUp);
      this.canvas.removeEventListener('pointercancel', this._onPointerUp);
      this.canvas.removeEventListener('lostpointercapture', this._onPointerUp);
      if (this._mediaQuery) {
        if (this._mediaQuery.removeEventListener) {
          this._mediaQuery.removeEventListener('change', this._onMotionChange);
        } else if (this._mediaQuery.removeListener) {
          this._mediaQuery.removeListener(this._onMotionChange);
        }
      }
      this.canvas.style.touchAction = this._originalTouchAction;
      this.canvas.style.cursor = this._originalCursor;
      this._particles.length = 0;
      this._ribbonParticles.length = 0;
      this._ribbonThread.length = 0;
      this._snowflakes.length = 0;
      this._groundSnow.length = 0;
      this._snowBatches.length = 0;
      this._projected.length = 0;
      this._treePoints.length = 0;
      this._ribbonPoints.length = 0;
      this._snowLayers.back.forEach(layer => { layer.length = 0; });
      this._snowLayers.front.forEach(layer => { layer.length = 0; });
      this._groundLayers.back.length = 0;
      this._groundLayers.front.length = 0;
      this._groundLayout = null;
      this._starGradients = new WeakMap();
      this._ribbonWinding = null;
      this._magic.clear();
    }

    _resize() {
      if (this._destroyed) return;
      const rect = this.canvas.getBoundingClientRect();
      const width = Math.max(1, rect.width || this.canvas.clientWidth || 600);
      const height = Math.max(1, rect.height || this.canvas.clientHeight || 600);
      const dpr = clamp(global.devicePixelRatio || 1, 1, 2);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
      if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
      this._width = width;
      this._height = height;
      this._dpr = dpr;
      this._requestFrame();
    }

    _settleWhenStill() {
      if (this.effectiveMotion) return;
      this._spread = this._spreadTarget;
      if (this._opening) this._finishOpening();
    }

    _requestFrame() {
      if (this._destroyed || this._frame !== null || document.hidden) return;
      this._frame = global.requestAnimationFrame(this._tickBound);
    }

    _cancelFrame() {
      if (this._frame !== null) global.cancelAnimationFrame(this._frame);
      this._frame = null;
    }

    _finishOpening() {
      if (!this._opening) return;
      const onComplete = this._opening.onComplete;
      this._opening = null;
      this.mode = 'tree';
      this._showCardBase = true;
      this.canvas.style.cursor = 'grab';
      if (onComplete) {
        // Keep a consumer's UI update outside this rendering call stack.
        Promise.resolve().then(() => {
          if (!this._destroyed) onComplete();
        });
      }
    }

    _tick(timestamp) {
      this._frame = null;
      if (this._destroyed) return;
      const dt = this._lastFrame === null
        ? 0 : Math.max(0, (timestamp - this._lastFrame) / 1000);
      this._lastFrame = timestamp;
      if (this.effectiveMotion) {
        this._clock += dt;
        if (this.rotation && !this._dragging && this._clock >= this._pauseRotationUntil) {
          this.angle -= dt * 0.16;
          if (Math.abs(this.angle) > TAU * 100) this.angle %= TAU;
        }
        this._spread += (this._spreadTarget - this._spread) * (1 - Math.exp(-dt * 4.8));
        if (Math.abs(this._spread - this._spreadTarget) < 0.0005) {
          this._spread = this._spreadTarget;
        }
        if (this._opening) {
          // RAF can be throttled heavily. Opening follows wall-clock time,
          // so its 2.5-second duration does not depend on rendered frame count.
          this._opening.elapsed = Math.max(0, (timestamp - this._opening.startedAt) / 1000);
          if (this._opening.elapsed >= this._opening.duration) this._finishOpening();
        }
      }
      this._updateBellStillTime(timestamp);
      this.context.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
      this._renderScene(this.context, this._width, this._height, {
        mode: this.mode,
        opening: this._opening ? this._opening.elapsed / this._opening.duration : null,
        spread: this._spread,
        angle: this.angle,
        time: this._clock,
        showCardBase: this._showCardBase,
        includeBackground: true
      });
      this._checkHeartCompletion();
      this._checkBellExpiration();
      this._checkRibbonCompletion();
      if (this.effectiveMotion) this._requestFrame();
      else this._lastFrame = null;
    }

    _layout(width, height) {
      // Reserve the handwritten footer before the first frame. Completion
      // changes only its opacity; neither the tree nor the canvas moves.
      const greetingReserve = this._revealTreeOnRibbon ? clamp(height * 0.15, 62, 90) : 0;
      const sceneHeight = height - greetingReserve;
      const treeHeight = Math.min(height * 0.76, width * 1.35,
        this._revealTreeOnRibbon ? (sceneHeight - 16) / 1.1 : Infinity);
      const top = Math.max(
        (sceneHeight - treeHeight) * 0.30 + Math.min(18, height * 0.025),
        this._revealTreeOnRibbon ? clamp(treeHeight * 0.043, 11, 33) * 2.2 + 6 : 0
      );
      const base = top + treeHeight;
      return {
        cx: width * 0.5,
        treeHeight,
        top,
        base,
        radius: Math.min(width * 0.435, treeHeight * 0.43),
        greetingTop: base + 9,
        greetingBottom: Math.min(height - 8, base + greetingReserve + 9)
      };
    }

    _renderScene(context, width, height, state) {
      const theme = THEMES[this.theme];
      const layout = this._layout(width, height);
      this._magic.update(state.time, this.effectiveMotion);
      context.save();
      context.globalAlpha = 1;
      context.globalCompositeOperation = 'source-over';
      context.shadowBlur = 0;
      context.clearRect(0, 0, width, height);
      if (state.includeBackground) {
        this._drawSky(context, width, height, state.time);
        if (this.snow) {
          this._drawGroundSnow(context, width, layout, theme, state.time, 'back');
          this._drawSnow(context, width, height, theme, state.time, 'back');
        }
      }

      if (state.mode === 'card') {
        const progress = state.opening === null ? 0 : state.opening;
        this._drawCard(context, width, height, layout, theme, progress, state.time, 1);
        if (state.opening !== null) {
          const reveal = easeOut((progress - 0.36) / 0.64);
          if (reveal > 0) {
            this._drawTree(context, layout, theme, Object.assign({}, state, { spread: 0 }), reveal);
          }
        }
      } else {
        if (state.showCardBase) {
          this._drawCard(context, width, height, layout, theme, 1, state.time, 0.64);
        }
        this._drawTree(context, layout, theme, state, 1);
      }

      if (state.includeBackground && this.snow) {
        this._drawGroundSnow(context, width, layout, theme, state.time, 'front');
        this._drawSnow(context, width, height, theme, state.time, 'front');
      }
      if (this.melody) this._magic.drawAmbient(context, width, height, layout, theme, state.time,
        state.mode === 'card' ? 0.35 : 1);
      if (state.mode === 'tree') this._magic.drawEffects(context, width, height, layout, state.time);
      if (state.mode === 'tree' && this._treeGreeting) {
        this._treeGreeting.draw(context, width, height, layout, theme, this._treeGreetingOpacity(state.time));
      }
      context.restore();
    }

    _drawSky(context, width, height, time) {
      // A neutral black stage lets the tree, snow and light trails carry the colour.
      context.fillStyle = '#000000';
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#d7e1ea';
      const sizeScale = clamp(Math.min(width, height) / 500, 0.75, 1.75);
      for (const star of this._stars) {
        context.globalAlpha = star.light * (0.75 + 0.25 * Math.sin(time * 0.45 + star.phase));
        context.beginPath();
        context.arc(star.x * width, star.y * height, star.size * sizeScale, 0, TAU);
        context.fill();
      }
      context.globalAlpha = 1;
    }

    _drawSnow(context, width, height, theme, time, pass) {
      context.save();
      context.fillStyle = theme.snow;
      for (const batch of this._snowBatches) batch.length = 0;
      const sizeScale = clamp(Math.min(width, height) / 500, 0.75, 1.8);
      const margin = 14 * sizeScale;
      const trackWidth = width + margin * 2;
      const trackHeight = height + margin * 2;
      const snowTime = this._magic.snowTime;
      const strength = this._magic.snowStrength;
      // Snow intensity increases both snowfall and flake size; the settled
      // ground layer stays fine, and the default falling snow is unchanged.
      const fallingSizeScale = sizeScale * (1 + strength * 0.75);
      const layers = this._snowLayers[pass];
      const layerCount = strength > 0 ? 2 : 1;
      for (let layer = 0; layer < layerCount; layer += 1) {
        for (const flake of layers[layer]) {
          const activation = flake.extra ? clamp((strength - flake.threshold) / 0.055, 0, 1) : 1;
          if (activation < 0.025) continue;
          const phase = snowTime * flake.frequency + flake.phase;
          const travel = (flake.y + snowTime * flake.speed) % 1;
          // A steady stream slows as it approaches the ground, so more snow is
          // visible in the lower half instead of a uniform starfield.
          const y = Math.pow(travel, 0.66) * trackHeight - margin;
          const drift = Math.sin(phase) * flake.drift * width + snowTime * flake.wind * width;
          const rawX = flake.x * trackWidth + drift;
          const x = ((rawX % trackWidth) + trackWidth) % trackWidth - margin;
          const bucket = Math.min(7, Math.floor(flake.light * activation * 8));
          this._snowBatches[bucket].push(x, y, flake.size * fallingSizeScale);
        }
      }
      this._paintSnowBatches(context);
      context.restore();
    }

    _paintSnowBatches(context) {
      // Thousands of fine flakes need only eight fills, not one per flake.
      // They stay crisp: there are no bokeh rings, blur filters, or trails.
      this._snowBatches.forEach((batch, index) => {
        if (!batch.length) return;
        context.globalAlpha = (index + 0.5) / 8;
        context.beginPath();
        for (let i = 0; i < batch.length; i += 3) {
          const x = batch[i], y = batch[i + 1], radius = batch[i + 2];
          context.moveTo(x + radius, y);
          context.arc(x, y, radius, 0, TAU);
        }
        context.fill();
      });
    }

    _drawGroundSnow(context, width, layout, theme, time, pass) {
      const cached = this._groundLayout;
      if (!cached || cached.width !== width || cached.treeHeight !== layout.treeHeight ||
          cached.radius !== layout.radius || cached.base !== layout.base || cached.cx !== layout.cx) {
        const span = Math.min(width * 0.47, layout.radius * 1.78);
        const depth = layout.treeHeight * 0.115;
        const scale = clamp(layout.treeHeight / 470, 0.65, 1.9);
        for (const flake of this._groundSnow) {
          flake.drawX = layout.cx + flake.x * span;
          flake.drawY = layout.base + layout.treeHeight * 0.025
            - flake.z * depth - flake.lift * layout.treeHeight;
          flake.drawSize = flake.size * scale * (1 - flake.z * 0.20);
        }
        this._groundLayout = { width, treeHeight: layout.treeHeight, radius: layout.radius, base: layout.base, cx: layout.cx };
      }
      const shimmerSin = Math.sin(time * 0.45), shimmerCos = Math.cos(time * 0.45);
      context.save();
      context.fillStyle = theme.snow;
      for (const batch of this._snowBatches) batch.length = 0;
      for (const flake of this._groundLayers[pass]) {
        const shimmer = 0.90 + 0.10 * (shimmerSin * flake.phaseCos + shimmerCos * flake.phaseSin);
        const alpha = flake.alphaBase * shimmer;
        if (alpha < 0.025) continue;
        const bucket = Math.min(7, Math.floor(alpha * 8));
        this._snowBatches[bucket].push(flake.drawX, flake.drawY, flake.drawSize);
      }
      this._paintSnowBatches(context);
      context.restore();
    }

    _drawTree(context, layout, theme, state, reveal) {
      const growing = this._revealTreeOnRibbon && !this._treeAssembled;
      if (growing && (!this._ribbonWinding || !this._ribbonWinding.growsTree)) return;
      const cosine = Math.cos(state.angle);
      const sine = Math.sin(state.angle);
      // Keep horizontal depth and occlusion, but temper vertical perspective
      // for the growing scene. The guide then rises steadily as it winds,
      // rather than dipping and re-hiding the newly lit edge of the tree.
      const verticalPerspective = this._revealTreeOnRibbon ? 0.3 : 1;
      const spread = state.spread;
      const radiusReveal = 0.12 + Math.sqrt(reveal) * 0.88;
      const sizeScale = clamp(layout.treeHeight / 470, 0.62, 1.9);
      const starRadius = clamp(layout.treeHeight * 0.043, 11, 33);
      const starLift = starRadius * 0.93 / layout.treeHeight;
      const revealAlpha = clamp(reveal * 1.6, 0, 1);
      const ribbonAlpha = Math.pow(1 - spread, 3) * revealAlpha;
      const includeRibbon = this.ribbon && ribbonAlpha > 0.003;
      const points = this._projected;
      if (this._projectedRibbon !== includeRibbon) {
        points.length = 0;
        for (const point of this._treePoints) points.push(point);
        if (includeRibbon) for (const point of this._ribbonPoints) points.push(point);
        this._projectedRibbon = includeRibbon;
      }
      const winding = includeRibbon ? this._ribbonWinding : null;
      const progress = !winding || winding.still ? 1
        : clamp((state.time - winding.started) / winding.duration, 0, 1);
      const frontier = growing ? ribbonPath(progress) : null;
      const growthFade = growing ? easeOut(progress / 0.035) : 1;
      if (includeRibbon) {
        this._projectRibbonThread(layout, cosine, sine, reveal, radiusReveal, starLift, progress);
      }
      const ribbonSin = Math.sin(state.time * 1.2), ribbonCos = Math.cos(state.time * 1.2);
      // Reuse both projection objects and the previous frame's depth order.
      // Small rotations leave this list almost sorted rather than random again.
      for (const point of points) {
        const particle = point.particle || point.ribbon;
        const x = point.particle ? mix(particle.x, particle.sx, spread) : particle.x;
        const y = point.particle ? mix(particle.y, particle.sy, spread) : particle.y + particle.tip * starLift;
        const z = point.particle ? mix(particle.z, particle.sz, spread) : particle.z;
        const rotatedX = x * cosine - z * sine;
        const depth = x * sine + z * cosine;
        const perspective = 4.3 / (4.3 + depth * 0.65);
        point.depth = depth;
        point.perspective = perspective;
        point.x = layout.cx + rotatedX * layout.radius * perspective * radiusReveal;
        point.y = layout.base - y * layout.treeHeight * mix(1, perspective, verticalPerspective) * reveal
          + depth * layout.treeHeight * 0.029 * reveal;
        if (point.ribbon) {
          const visible = progress >= 1 ? 1 : clamp((progress - particle.order) / 0.018, 0, 1);
          point.visible = visible >= 0.01;
          if (!point.visible) continue;
          const frontness = 0.5 - 0.5 * (particle.angleSin * cosine + particle.angleCos * sine);
          point.windingGlow = winding && progress < 1
            ? Math.exp(-Math.pow((particle.order - progress) / 0.022, 2)) : 0;
          const phaseLight = ribbonSin * particle.phaseCos + ribbonCos * particle.phaseSin;
          if (particle.sparkle) {
            const pulse = 0.5 + 0.5 * phaseLight;
            point.twinkle = pulse * pulse * pulse * pulse;
          }
          point.opacity = Math.min(1, ribbonAlpha * particle.light * mix(0.24, 1, frontness)
            * (particle.core ? 1.16 : 1) * (0.86 + 0.14 * phaseLight)
            * visible * (1 + point.windingGlow * 0.8));
        } else {
          // Reveal leaves and their white bloom through the same soft rising
          // frontier. Unlit particles cannot leak the silhouette above it.
          const heightVisibility = !growing || progress >= 1 ? 1
            : easeOut((frontier.y + frontier.tip * starLift - particle.y) / 0.04);
          // Perspective can otherwise make near-side leaves appear above the
          // travelling star. Both foliage and bloom stay beneath its visible
          // frontier, using a short trailing fade rather than a leading offset.
          const screenVisibility = !growing || progress >= 1 ? 1
            : easeOut((point.y - this._ribbonHead.screenY) / (layout.treeHeight * 0.025));
          point.buildVisibility = Math.min(heightVisibility, screenVisibility) * growthFade;
        }
      }

      if (includeRibbon) this._drawRibbonThread(context, sizeScale, ribbonAlpha * growthFade, false);
      // Gold dust and tree lights share depth ordering, so the helix really
      // turns behind the tree rather than floating over it as a flat overlay.
      points.sort(depthOrder);
      const pulseSin = Math.sin(state.time * 0.85), pulseCos = Math.cos(state.time * 0.85);
      for (const point of points) {
        if (point.ribbon) {
          if (point.visible) this._drawRibbonParticle(context, point, sizeScale);
          continue;
        }
        const particle = point.particle;
        if (point.buildVisibility < 0.002) continue;
        const pulse = 0.84 + 0.16 * (pulseSin * particle.phaseCos + pulseCos * particle.phaseSin);
        const depthLight = clamp(0.87 - point.depth * 0.23, 0.36, 1);
        const white = particle.kind > 0.63;
        const alpha = particle.light * pulse * depthLight * revealAlpha * point.buildVisibility;
        const radius = particle.size * sizeScale * point.perspective * (white ? 0.64 : 1);
        context.globalAlpha = white ? Math.min(1, alpha * 1.55) : alpha;
        context.fillStyle = white ? (particle.kind > 0.82 ? '#ffffff' : '#dfeff2')
          : particle.kind > 0.58 ? theme.gold : theme.tree[particle.shade];
        context.beginPath();
        context.arc(point.x, point.y, radius, 0, TAU);
        context.fill();
      }

      // White lights have a small brilliant core and a separate emitted-light
      // pass. Cached soft sprites add light to the scene instead of covering it
      // with translucent grey discs; only the tree lights receive this bloom.
      context.save();
      context.globalCompositeOperation = 'lighter';
      const lightSin = Math.sin(state.time * 1.05), lightCos = Math.cos(state.time * 1.05);
      const glintSin = Math.sin(state.time * 1.35), glintCos = Math.cos(state.time * 1.35);
      for (const point of points) {
        const particle = point.particle;
        if (!particle || particle.kind <= 0.63 || point.buildVisibility < 0.002) continue;
        const pulse = 0.80 + 0.20 * (lightSin * particle.phaseCos + lightCos * particle.phaseSin);
        const depthLight = clamp(0.90 - point.depth * 0.35, 0.30, 1);
        const alpha = particle.light * pulse * depthLight * revealAlpha * point.buildVisibility;
        const glowRadius = (1.7 + particle.size * 3.6) * sizeScale * point.perspective;
        context.globalAlpha = alpha * 0.90;
        context.drawImage(this._whiteGlow, point.x - glowRadius, point.y - glowRadius,
          glowRadius * 2, glowRadius * 2);
        if (particle.kind > 0.982) {
          const shimmer = Math.pow(0.5 + 0.5 * (glintSin * particle.phaseCos + glintCos * particle.phaseSin), 5);
          this._drawWhiteGlint(context, point.x, point.y, (3.1 + shimmer * 4.9) * sizeScale,
            alpha * (0.30 + shimmer * 0.65));
        }
      }
      context.restore();

      if (includeRibbon) this._drawRibbonThread(context, sizeScale, ribbonAlpha * growthFade, true);

      const starReveal = easeOut((reveal - 0.76) / 0.24);
      const starAlpha = Math.pow(1 - spread, 2) * starReveal * growthFade;
      if (starAlpha > 0.002) {
        let x = layout.cx;
        let y = layout.base - layout.treeHeight * reveal - starRadius * 0.93;
        if (growing && progress < 1) {
          const rotatedX = frontier.x * cosine - frontier.z * sine;
          const depth = frontier.x * sine + frontier.z * cosine;
          const perspective = 4.3 / (4.3 + depth * 0.65);
          x += rotatedX * layout.radius * perspective * radiusReveal;
          y = layout.base - (frontier.y + frontier.tip * starLift) * layout.treeHeight *
            mix(1, perspective, verticalPerspective) * reveal
            + depth * layout.treeHeight * 0.029 * reveal;
        }
        // This is the only five-point star: the moving guide settles into the
        // exact same final coordinates used by the permanent tree-top star.
        this._drawStar(context, x, y, starRadius, theme.star, starAlpha, state.time);
      }
      context.globalAlpha = 1;
    }

    _projectRibbonThread(layout, cosine, sine, reveal, radiusReveal, starLift, progress) {
      const verticalPerspective = this._revealTreeOnRibbon ? 0.3 : 1;
      const project = (source, point) => {
        const depth = source.x * sine + source.z * cosine;
        const perspective = 4.3 / (4.3 + depth * 0.65);
        point.depth = depth;
        point.screenX = layout.cx + (source.x * cosine - source.z * sine) *
          layout.radius * perspective * radiusReveal;
        point.screenY = layout.base - (source.y + source.tip * starLift) * layout.treeHeight *
          mix(1, perspective, verticalPerspective) * reveal + depth * layout.treeHeight * 0.029 * reveal;
      };
      this._ribbonThreadCount = Math.floor(progress * (this._ribbonThread.length - 1)) + 1;
      for (let index = 0; index < this._ribbonThreadCount; index += 1) {
        const point = this._ribbonThread[index];
        project(point, point);
      }
      // The final partial segment reaches the guide exactly, even between two
      // samples. It never stops behind the star or jumps at its final arrival.
      project(ribbonPath(progress), this._ribbonHead);
    }

    _drawRibbonThread(context, sizeScale, opacity, front) {
      if (opacity < 0.003 || !this._ribbonThreadCount) return;
      context.save();
      context.globalCompositeOperation = 'lighter';
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      for (let index = 0; index < this._ribbonThreadCount; index += 1) {
        const a = this._ribbonThread[index];
        const b = index + 1 < this._ribbonThreadCount ? this._ribbonThread[index + 1] : this._ribbonHead;
        const aFront = a.depth < 0, bFront = b.depth < 0;
        if (aFront !== front && bFront !== front) continue;
        let x1 = a.screenX, y1 = a.screenY, x2 = b.screenX, y2 = b.screenY;
        if (aFront !== bFront) {
          const split = clamp(a.depth / (a.depth - b.depth), 0, 1);
          const x = mix(x1, x2, split), y = mix(y1, y2, split);
          if (aFront === front) { x2 = x; y2 = y; }
          else { x1 = x; y1 = y; }
        }
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
      }
      // Eight strokes in total replace an expensive per-particle shadowBlur:
      // broad soft gold, a warm inner halo, gold edge, and a warm-white core.
      const strength = opacity * (front ? 1 : 0.42);
      context.strokeStyle = '#ffb947';
      context.lineWidth = 15 * sizeScale;
      context.globalAlpha = strength * 0.055;
      context.stroke();
      context.strokeStyle = '#ffd47f';
      context.lineWidth = 6.5 * sizeScale;
      context.globalAlpha = strength * 0.15;
      context.stroke();
      context.strokeStyle = '#ffe7ac';
      context.lineWidth = 2.7 * sizeScale;
      context.globalAlpha = strength * 0.58;
      context.stroke();
      context.strokeStyle = '#fffcef';
      context.lineWidth = 1.18 * sizeScale;
      context.globalAlpha = strength * 0.98;
      context.stroke();
      context.restore();
    }

    _drawRibbonParticle(context, point, sizeScale) {
      const particle = point.ribbon;
      const radius = particle.size * sizeScale * point.perspective;
      if (particle.halo || point.windingGlow > 0.08) {
        const glowRadius = (3.5 + point.windingGlow * 5.5) * sizeScale * point.perspective;
        context.globalAlpha = point.opacity * (0.48 + point.windingGlow * 0.4);
        context.drawImage(this._goldGlow, point.x - glowRadius, point.y - glowRadius,
          glowRadius * 2, glowRadius * 2);
      }
      context.globalAlpha = point.opacity;
      context.fillStyle = particle.core ? '#fff8df' : particle.pale ? '#fff5cc' : '#ffd678';
      context.beginPath();
      context.arc(point.x, point.y, radius, 0, TAU);
      context.fill();
      // Only 36 points carry a tiny cached warm-white glint. They stay in the
      // shared depth pass, so the back of the ribbon still sits behind the tree.
      if (particle.sparkle && point.twinkle > 0.025) {
        const sparkleRadius = (3.3 + point.twinkle * 2.2) * sizeScale * point.perspective;
        context.globalAlpha = Math.min(1, point.opacity * (0.22 + point.twinkle * 0.78));
        context.drawImage(this._ribbonSparkle, point.x - sparkleRadius, point.y - sparkleRadius,
          sparkleRadius * 2, sparkleRadius * 2);
      }
    }

    _drawWhiteGlint(context, x, y, radius, alpha) {
      const glowRadius = radius * 3.2;
      context.globalAlpha = alpha;
      context.drawImage(this._whiteGlow, x - glowRadius, y - glowRadius,
        glowRadius * 2, glowRadius * 2);
      context.fillStyle = '#f7fcff';
      context.beginPath();
      for (let i = 0; i < GLINT_POINTS.length; i += 1) {
        const px = x + GLINT_POINTS[i][0] * radius;
        const py = y + GLINT_POINTS[i][1] * radius;
        if (i === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
    }

    _drawStar(context, x, y, radius, color, alpha, time) {
      context.save();
      let cached = this._starGradients.get(context);
      const pixelWidth = context.canvas.width, pixelHeight = context.canvas.height;
      if (!cached || cached.x !== x || cached.y !== y || cached.radius !== radius ||
          cached.pixelWidth !== pixelWidth || cached.pixelHeight !== pixelHeight) {
        const glow = context.createRadialGradient(x, y, radius * 0.2, x, y, radius * 2.5);
        glow.addColorStop(0, 'rgba(255,224,153,0.27)');
        glow.addColorStop(1, 'rgba(255,224,153,0)');
        cached = { x, y, radius, pixelWidth, pixelHeight, glow };
        this._starGradients.set(context, cached);
      }
      context.globalAlpha = alpha;
      context.fillStyle = cached.glow;
      context.beginPath();
      context.arc(x, y, radius * 2.5, 0, TAU);
      context.fill();
      context.fillStyle = color;
      context.shadowColor = color;
      context.shadowBlur = radius * (0.55 + 0.08 * Math.sin(time * 0.8));
      context.beginPath();
      for (let i = 0; i < STAR_POINTS.length; i += 1) {
        const px = x + STAR_POINTS[i][0] * radius;
        const py = y + STAR_POINTS[i][1] * radius;
        if (i === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.restore();
    }

    _drawCard(context, width, height, layout, theme, progress, time, opacity) {
      if (!this._particleCard) {
        this._particleCard = new global.StarlightParticleCard();
        this._particleCard.ready.then(() => {
          if (!this._destroyed) this._requestFrame();
        });
      }
      this._particleCard.draw(context, width, height, layout, theme, progress, time, opacity);
    }

    _pointerDown(event) {
      if (this.mode !== 'tree' || this._opening || event.isPrimary === false) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      this._pointer = {
        id: event.pointerId, startX: event.clientX, startY: event.clientY,
        angle: this.angle, moved: false
      };
    }

    _pointerMove(event) {
      const pointer = this._pointer;
      if (!pointer || pointer.id !== event.pointerId) return;
      const dx = event.clientX - pointer.startX;
      const dy = event.clientY - pointer.startY;
      if (!pointer.moved) {
        if (Math.abs(dx) < 4 || Math.abs(dx) < Math.abs(dy)) return;
        pointer.moved = true;
        this._dragging = true;
        this.rotation = false;
        this.canvas.style.cursor = 'grabbing';
        if (this.canvas.setPointerCapture) {
          try { this.canvas.setPointerCapture(event.pointerId); } catch (_) { /* Pointer ended. */ }
        }
      }
      if (event.cancelable) event.preventDefault();
      this.angle = pointer.angle + dx * 0.009;
      this._pauseRotationUntil = this._clock + 1.2;
      if (this.onInteraction) this.onInteraction({ type: 'rotate', angle: this.angle });
      this._requestFrame();
    }

    _pointerUp(event) {
      if (!this._pointer || this._pointer.id !== event.pointerId) return;
      this._pointer = null;
      this._dragging = false;
      this._pauseRotationUntil = this._clock + 1.2;
      this.canvas.style.cursor = this.mode === 'tree' ? 'grab' : 'default';
      if (this.canvas.hasPointerCapture && this.canvas.hasPointerCapture(event.pointerId)) {
        try { this.canvas.releasePointerCapture(event.pointerId); } catch (_) { /* Already released. */ }
      }
      this._requestFrame();
    }
  }

  global.StarlightScene = StarlightScene;
}(window));

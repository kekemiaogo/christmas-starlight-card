/* Bounded, canvas-native celebrations and a quiet musical particle landscape. */
(function (global) {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const decayedInput = (value, updatedAt, time) =>
    value * Math.exp(-Math.max(0, time - updatedAt - 0.25) * 2.2);
  function pulseStrength(pulse, time) {
    if (!pulse) return 0;
    const age = pulse.still ? 1.2 : Math.max(0, time - pulse.started);
    return age >= 5 ? 0 : easeOut(age / 0.55) * (1 - easeOut((age - 3.1) / 1.9));
  }
  function randomGenerator(seed) {
    let value = seed >>> 0;
    return () => ((value = (1664525 * value + 1013904223) >>> 0) / 4294967296);
  }
  const COLORS = ['#ffe1a0', '#d9f5ff', '#ffc2d7'];
  const HEART_COLORS = ['#f274a8', '#fff5e5', '#ff9fc7'];

  function makeHeartGeometry() {
    const segments = [];
    let area = 0, length = 0;
    const point = t => ({ x: Math.sin(t) ** 3,
      y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17 });
    let a = point(0);
    for (let i = 1; i <= 512; i += 1) {
      const b = point(i / 512 * TAU);
      const segmentLength = Math.hypot(b.x - a.x, b.y - a.y);
      // The heart is star-shaped around its origin. Area-weighted triangles
      // avoid the sin(t)^3 radial sampler's artificial dense central column.
      area += Math.abs(a.x * b.y - a.y * b.x) * 0.5;
      length += segmentLength;
      segments.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y,
        areaEnd: area, lengthEnd: length, length: segmentLength });
      a = b;
    }
    return { segments, area, length };
  }

  function heartSegment(geometry, target, key) {
    let low = 0, high = geometry.segments.length - 1;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (geometry.segments[middle][key] < target) low = middle + 1;
      else high = middle;
    }
    return geometry.segments[low];
  }

  const HEART_GEOMETRY = makeHeartGeometry();
  const WAVE_POINTS = Array.from({ length: 240 }, (_, i) => {
    const u = i / 239;
    return { u, edge: Math.pow(Math.sin(u * Math.PI), 0.65), x: 0.055 + u * 0.89,
      lines: Array.from({ length: 19 }, (_, line) => {
        const fine = line - 3;
        const whisper = line - 7;
        const angle = line < 3 ? u * TAU * (1.7 + line * 0.19) + line * 1.5
          : line < 7 ? u * TAU * (1.95 + fine * 0.16) + fine * 1.2 + 0.6
            : u * TAU * (1.48 + whisper * 0.095) + whisper * 0.51 + 0.27;
        return { sine: Math.sin(angle), cosine: Math.cos(angle),
          grain: Math.sin(i * 2.399 + line * 1.7), fleck: Math.sin(i * 1.7 + line) };
      }) };
  });
  function glowSprite(rgb) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const c = canvas.getContext('2d');
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(' + rgb + ',0.95)');
    g.addColorStop(0.12, 'rgba(' + rgb + ',0.55)');
    g.addColorStop(0.42, 'rgba(' + rgb + ',0.10)');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    return canvas;
  }
  function noteSprite(color, paired, glow) {
    const mask = document.createElement('canvas');
    mask.width = 128;
    mask.height = 160;
    const c = mask.getContext('2d', { willReadFrequently: true });
    c.scale(2, 2);
    c.strokeStyle = c.fillStyle = '#ffffff';
    c.lineWidth = 3.4;
    c.lineCap = 'round';
    c.beginPath();
    c.ellipse(18, 61, 8, 5, -0.45, 0, TAU);
    c.fill();
    c.beginPath();
    c.moveTo(25, 60);
    c.lineTo(25, 17);
    if (paired) {
      c.lineTo(49, 10);
      c.lineTo(49, 51);
      c.moveTo(25, 23);
      c.lineTo(49, 16);
    } else {
      c.bezierCurveTo(29, 25, 43, 24, 39, 36);
    }
    c.stroke();
    if (paired) {
      c.beginPath();
      c.ellipse(42, 53, 8, 5, -0.45, 0, TAU);
      c.fill();
    }
    // Like the cover lettering, each musical glyph is sampled into dots.
    // Its warm luminous core and close halo are cached once, not blurred per frame.
    const canvas = document.createElement('canvas');
    canvas.width = mask.width;
    canvas.height = mask.height;
    const pixels = c.getImageData(0, 0, mask.width, mask.height).data;
    const ink = canvas.getContext('2d');
    const random = randomGenerator(paired ? 1212 : 1225);
    ink.globalCompositeOperation = 'lighter';
    for (let y = 8; y < 152; y += 2) {
      for (let x = 6; x < 122; x += 2) {
        const coverage = pixels[(y * mask.width + x) * 4 + 3] / 255;
        if (coverage < 0.2) continue;
        const px = x + (random() - 0.5) * 0.5;
        const py = y + (random() - 0.5) * 0.5;
        if ((x + y) % 6 === 0) {
          ink.globalAlpha = coverage * 0.68;
          ink.drawImage(glow, px - 7, py - 7, 14, 14);
        }
        ink.globalAlpha = coverage * (0.92 + random() * 0.08);
        ink.fillStyle = color;
        ink.beginPath();
        ink.arc(px, py, 0.8 + random() * 0.24, 0, TAU);
        ink.fill();
      }
    }
    return canvas;
  }

  function sparkleSprite(glow) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const c = canvas.getContext('2d');
    c.drawImage(glow, 0, 0, 64, 64);
    c.fillStyle = '#fffaf0';
    c.beginPath();
    c.moveTo(32, 13); c.lineTo(34, 29); c.lineTo(51, 32); c.lineTo(34, 35);
    c.lineTo(32, 51); c.lineTo(30, 35); c.lineTo(13, 32); c.lineTo(30, 29);
    c.closePath(); c.fill();
    return canvas;
  }

  function bellSprite(glow, sparkle) {
    // The solid shape is only a sampling mask. The visible ornament contains
    // separate gold points and tiny stars, cached once for both swinging bells.
    const mask = document.createElement('canvas');
    mask.width = 256; mask.height = 272;
    const c = mask.getContext('2d', { willReadFrequently: true });
    const body = () => {
      c.beginPath(); c.moveTo(73, 179);
      c.bezierCurveTo(85, 164, 88, 145, 88, 113);
      c.bezierCurveTo(88, 86, 105, 70, 128, 70);
      c.bezierCurveTo(151, 70, 168, 86, 168, 113);
      c.bezierCurveTo(168, 145, 171, 164, 183, 179);
      c.quadraticCurveTo(128, 195, 73, 179); c.closePath();
    };
    body(); c.fillStyle = '#ff0000'; c.fill();
    c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round';
    body(); c.stroke();
    c.beginPath(); c.ellipse(128, 183, 60, 10, 0, 0, TAU); c.stroke();
    c.beginPath(); c.moveTo(128, 193); c.lineTo(128, 202); c.stroke();
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(128, 208, 8, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(128, 70); c.lineTo(128, 58); c.stroke();
    c.beginPath(); c.moveTo(125, 54);
    c.bezierCurveTo(108, 30, 83, 29, 87, 47);
    c.bezierCurveTo(90, 62, 111, 63, 125, 54);
    c.moveTo(131, 54); c.bezierCurveTo(148, 30, 173, 29, 169, 47);
    c.bezierCurveTo(166, 62, 145, 63, 131, 54);
    c.moveTo(119, 61); c.quadraticCurveTo(109, 71, 103, 76);
    c.moveTo(137, 61); c.quadraticCurveTo(147, 71, 153, 76); c.stroke();
    c.beginPath(); c.ellipse(128, 55, 5, 6, 0, 0, TAU); c.fill();
    const pixels = c.getImageData(0, 0, mask.width, mask.height).data;
    const random = randomGenerator(12252026), points = [];
    for (let y = 31; y < 220; y += 5.2) {
      for (let x = 62; x < 195; x += 5.2) {
        const px = x + (random() - 0.5) * 2.6, py = y + (random() - 0.5) * 2.6;
        const offset = (Math.round(py) * mask.width + Math.round(px)) * 4;
        const coverage = pixels[offset + 3] / 255;
        if (coverage < 0.5) continue;
        const edge = pixels[offset + 1] > 110;
        if (!edge && random() > 0.62) continue;
        points.push({ x: px, y: py, edge, radius: (edge ? 1.65 : 1.15) + random() * 0.65,
          alpha: edge ? 0.92 : 0.58 + random() * 0.24,
          color: random() < 0.64 ? '#ffd578' : '#fff0b8' });
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = mask.width; canvas.height = mask.height;
    const ink = canvas.getContext('2d');
    ink.globalCompositeOperation = 'lighter';
    for (let i = 0; i < points.length; i += 1) {
      const point = points[i];
      if (i % 3 === 0) {
        const halo = point.edge ? 7.5 : 6;
        ink.globalAlpha = point.edge ? 0.54 : 0.35;
        ink.drawImage(glow, point.x - halo, point.y - halo, halo * 2, halo * 2);
      }
      ink.globalAlpha = point.alpha; ink.fillStyle = point.color;
      ink.beginPath(); ink.arc(point.x, point.y, point.radius, 0, TAU); ink.fill();
      if (i % 29 === 0) {
        ink.globalAlpha = 0.8;
        ink.drawImage(sparkle, point.x - 5.5, point.y - 5.5, 11, 11);
      }
    }
    return canvas;
  }

  const BELL_SPARKS = [
    { x: -0.115, y: -0.035, phase: 0.2 }, { x: 0.105, y: 0.10, phase: 1.4 },
    { x: -0.15, y: 0.30, phase: 2.6 }, { x: 0.10, y: 0.39, phase: 4.1 },
    { x: -0.22, y: 0.51, phase: 5.2 }, { x: 0.02, y: 0.60, phase: 3.3 }
  ];

  class StarlightMagic {
    constructor() {
      this.seed = 20261225;
      this.fireworks = null;
      this.heart = null;
      this.bells = null;
      this._bellSprite = null;
      this._bellSparkle = null;
      this.aim = 0.5;
      this.melodyStrength = 0;
      this.snowStrength = 0;
      this.melodyInput = 0;
      this.snowInput = 0;
      this.melodyInputAt = -100;
      this.snowInputAt = -100;
      this._melodyDirty = false;
      this._snowDirty = false;
      this.melodyPulse = null;
      this.flurry = null;
      this.updatedAt = 0;
      this.snowTime = 0;
      this.melodyTime = 0;
      this.glows = [glowSprite('255,218,148'), glowSprite('207,242,255'), glowSprite('255,174,208')];
      const noteGlow = glowSprite('255,239,202');
      this._heartGlow = glowSprite('255,243,221');
      this._heartGlows = [glowSprite('242,116,168'), this._heartGlow, glowSprite('255,159,199')];
      this._heartSparkle = sparkleSprite(this._heartGlow);
      this._heartBatches = Array.from({ length: 24 }, () => []);
      this._waveInfluence = new Float64Array(240);
      this._waveAim = NaN;
      this.noteSprites = ['#fff9ea', '#ffffff', '#fff5e0']
        .map((color, index) => noteSprite(color, index % 2 === 0, noteGlow));
      const random = randomGenerator(25122026);
      this.notes = Array.from({ length: 18 }, (_, i) => ({
        x: 0.08 + random() * 0.84, phase: random(), duration: 9 + random() * 8,
        size: 35 + random() * 12.5, sway: random() * TAU, color: i % 3, extra: i >= 12
      }));
    }

    triggerFireworks(time, motion) {
      const random = randomGenerator(++this.seed);
      const positions = [[0.18, 0.26], [0.82, 0.30], [0.34, 0.14], [0.68, 0.18]];
      this.fireworks = {
        started: time, still: !motion,
        bursts: positions.map((position, index) => ({
          x: clamp(position[0] + (this.aim - 0.5) * 0.12, 0.13, 0.87),
          y: position[1] + (random() - 0.5) * 0.045,
          delay: index * 0.24, color: index % 3,
          sparks: Array.from({ length: 135 }, () => {
            const angle = random() * TAU;
            const speed = 0.35 + Math.pow(random(), 0.42) * 0.65;
            return { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed,
              size: 0.45 + random() * 1.10, phase: random() * TAU, life: 2.9 + random() * 0.8 };
          })
        }))
      };
    }

    triggerHeart(time, motion) {
      const random = randomGenerator(++this.seed);
      this.heart = {
        started: time, still: !motion, completed: false, stillHoldMs: 1200,
        particles: Array.from({ length: 3200 }, (_, index) => {
          const outline = index < 760;
          const target = random() * (outline ? HEART_GEOMETRY.length : HEART_GEOMETRY.area);
          const segment = heartSegment(HEART_GEOMETRY, target, outline ? 'lengthEnd' : 'areaEnd');
          const along = outline ? (target - segment.lengthEnd + segment.length) / segment.length : random();
          const fill = outline ? 0.98 + random() * 0.02 : Math.sqrt(random()) * 0.98;
          const x = mix(segment.ax, segment.bx, along) * fill;
          const y = mix(segment.ay, segment.by, along) * fill;
          const phase = random() * TAU;
          const tint = random();
          // Most points and their halos stay rose-pink; a few warm-white
          // glints add sparkle without washing the denser heart toward white.
          const color = tint < 0.64 ? 0 : tint < 0.72 ? 1 : 2;
          return { x, y, dx: (random() - 0.5) * 1.5, dy: (random() - 0.5) * 1.5,
            size: 0.32 + Math.pow(random(), 1.5) * 0.95, phase,
            sine: Math.sin(phase), cosine: Math.cos(phase), outline,
            light: 0.58 + random() * 0.42,
            color, halo: index % 16 === 0, sparkle: color === 1 && index % 16 === 0 };
        })
      };
      return this.heart;
    }

    triggerBell(time, motion) {
      if (!this._bellSprite) {
        this._bellSparkle = sparkleSprite(this.glows[0]);
        this._bellSprite = bellSprite(this.glows[0], this._bellSparkle);
      }
      // Right at 0s, left at 1.2s; each bell has a 4.8s visible lifetime.
      // The scene advances only this local clock for reduced-motion fades.
      this.bells = { started: time, still: !motion, stillElapsed: 0, stillStartedAt: null,
        leftDelay: 1.2, bellDuration: 4.8, duration: 6, fadeIn: 0.32, fadeOut: 1.1 };
      return this.bells;
    }

    // Horizontal position aims the waves; it never adds melody or snow energy.
    setInteractionX(x) {
      const value = clamp(Number(x), 0, 1);
      if (!Number.isFinite(value)) return;
      this.aim = mix(this.aim, value, 0.35);
    }

    setMelodyIntensity(value, time) {
      const intensity = Number(value);
      if (!Number.isFinite(intensity)) return;
      this.melodyInput = clamp(intensity, 0, 1);
      this.melodyInputAt = time;
      this._melodyDirty = true;
    }

    setSnowIntensity(value, time) {
      const intensity = Number(value);
      if (!Number.isFinite(intensity)) return;
      this.snowInput = clamp(intensity, 0, 1);
      this.snowInputAt = time;
      this._snowDirty = true;
    }

    // Legacy callers intentionally control both independent channels together.
    setInteractionIntensity(value, time) {
      this.setMelodyIntensity(value, time);
      this.setSnowIntensity(value, time);
    }

    triggerMelody(time, motion) {
      this.melodyPulse = { started: time, still: !motion };
      this._melodyDirty = true;
    }

    triggerFlurry(time, motion) {
      this.flurry = { started: time, still: !motion };
      this._snowDirty = true;
    }

    update(time, motion) {
      const dt = Math.max(0, time - this.updatedAt);
      this.updatedAt = time;
      const melodyTarget = Math.max(decayedInput(this.melodyInput, this.melodyInputAt, time),
        pulseStrength(this.melodyPulse, time));
      const snowTarget = Math.max(decayedInput(this.snowInput, this.snowInputAt, time),
        pulseStrength(this.flurry, time));
      const smoothing = 1 - Math.exp(-dt * 7.5);
      if (motion || this._melodyDirty) {
        this.melodyStrength = clamp(mix(this.melodyStrength, melodyTarget, motion ? smoothing : 1), 0, 1);
      }
      if (motion || this._snowDirty) {
        this.snowStrength = clamp(mix(this.snowStrength, snowTarget, motion ? smoothing : 1), 0, 1);
      }
      this._melodyDirty = this._snowDirty = false;
      if (this.melodyPulse && !this.melodyPulse.still && time - this.melodyPulse.started >= 5) this.melodyPulse = null;
      if (this.flurry && !this.flurry.still && time - this.flurry.started >= 5) this.flurry = null;
      // Integrating phase avoids jumps when camera activity rises or subsides.
      this.snowTime += dt * (1 + this.snowStrength * 1.1);
      this.melodyTime += dt * (1 + this.melodyStrength * 0.9);
    }

    clear() {
      this.fireworks = null;
      this.heart = null;
      this.bells = null;
      this.melodyPulse = null;
      this.flurry = null;
      this.melodyInput = this.snowInput = 0;
      this.melodyStrength = this.snowStrength = 0;
      this._melodyDirty = this._snowDirty = false;
    }

    resume(time) {
      // Resume from the representative still frame rather than restarting or
      // keeping a reduced-motion celebration frozen after motion is enabled.
      if (this.fireworks && this.fireworks.still) {
        this.fireworks.still = false;
        this.fireworks.started = time - 1.8 + 0.15;
      }
      if (this.heart && this.heart.still) {
        this.heart.still = false;
        this.heart.started = time - 1.6 + 0.18;
      }
      if (this.bells && this.bells.still) {
        this.bells.still = false;
        this.bells.started = time - this.bells.stillElapsed;
        this.bells.stillStartedAt = null;
      }
      if (this.flurry && this.flurry.still) {
        this.flurry.still = false;
        this.flurry.started = time - 1.2;
      }
      if (this.melodyPulse && this.melodyPulse.still) {
        this.melodyPulse.still = false;
        this.melodyPulse.started = time - 1.2;
      }
    }

    drawAmbient(c, width, height, layout, theme, time, opacity) {
      const visibility = opacity === undefined ? 1 : opacity;
      const scale = clamp(Math.min(width, height) / 500, 0.65, 1.8);
      const base = Math.min(height * 0.89, layout.base + layout.treeHeight * 0.072);
      const strength = this.melodyStrength;
      // Small, real hand movements should produce a readable wave response.
      // Only waves use this perceptual curve; notes keep their original input.
      const waveResponse = Math.sqrt(clamp(strength, 0, 1));
      const waveGlow = (4.5 + waveResponse * 8.5) * scale;
      const maxWaveAmplitude = mix(13.5, 100, waveResponse) * scale;
      const waveBase = waveResponse === 0 ? base : Math.min(
        base - waveResponse * 20 * scale,
        height - 8 * scale - 11 * scale - maxWaveAmplitude - waveGlow
      );
      const phaseTime = this.melodyTime;
      // sin(k*x - omega*t) carries each crest from left to right. Even without
      // a gesture the main threads keep a soft, readable 7–9px phone swell.
      const phaseSine = Math.sin(phaseTime * 0.72);
      const phaseCosine = Math.cos(phaseTime * 0.72);
      if (this._waveAim !== this.aim) {
        this._waveAim = this.aim;
        for (let i = 0; i < WAVE_POINTS.length; i += 1) {
          this._waveInfluence[i] = Math.exp(-Math.pow((WAVE_POINTS[i].u - this.aim) * 4, 2));
        }
      }
      c.save();
      c.globalCompositeOperation = 'lighter';
      // Twelve more hair-fine particle threads provide depth behind the seven
      // established lines. Four lines share each fill; no extra halo passes.
      for (let group = 0; group < 3; group += 1) {
        c.fillStyle = group === 0 ? '#d9b578' : group === 1 ? '#e2c495' : '#efdab5';
        c.globalAlpha = mix(0.006 + group * 0.002, 0.13 + group * 0.035, waveResponse) * visibility;
        c.beginPath();
        for (let strand = 0; strand < 4; strand += 1) {
          const line = group * 4 + strand;
          for (let i = 0; i < 240; i += 3) {
            const sample = WAVE_POINTS[i], shape = sample.lines[line + 7];
            const amplitude = mix(2.5 + line * 0.2,
              18 + line * 2.1 + this._waveInfluence[i] * 9, waveResponse) * scale;
            const x = width * sample.x;
            const y = waveBase + (-14 + line * 2) * scale
              + (shape.sine * phaseCosine - shape.cosine * phaseSine) * amplitude * sample.edge;
            const radius = (0.18 + sample.edge * 0.15) * (1 + waveResponse * 0.3) * scale;
            c.moveTo(x + radius, y); c.arc(x, y, radius, 0, TAU);
          }
        }
        c.fill();
      }
      // Four delicate companion strands sit behind the three main waves.
      // Fixed sample geometry keeps all nineteen threads to ten fills; the
      // moving lights below add only three small point batches.
      for (let line = 0; line < 4; line += 1) {
        const alpha = mix(0.028 + line * 0.003, 0.43 + line * 0.02, waveResponse) * visibility;
        c.fillStyle = line % 2 ? '#fff0d4' : '#e9ca8b';
        c.globalAlpha = alpha;
        c.beginPath();
        for (let i = 0; i < 240; i += 2) {
          const sample = WAVE_POINTS[i], shape = sample.lines[line + 3];
          const amplitude = mix(5.2 + line * 0.65,
            34 + line * 3.5 + this._waveInfluence[i] * 13, waveResponse) * scale;
          const y = waveBase + (-8 + line * 4.2) * scale
            + (shape.sine * phaseCosine - shape.cosine * phaseSine) * amplitude * sample.edge;
          const x = width * sample.x;
          const radius = (0.23 + sample.edge * 0.19) * (1 + waveResponse * 0.35) * scale;
          c.moveTo(x + radius, y); c.arc(x, y, radius, 0, TAU);
        }
        c.fill();
        if (waveResponse > 0) {
          const glow = (2.5 + waveResponse * 2.5) * scale;
          for (let i = 12; i < 240; i += 30) {
            const sample = WAVE_POINTS[i], shape = sample.lines[line + 3];
            const amplitude = mix(5.2 + line * 0.65,
              34 + line * 3.5 + this._waveInfluence[i] * 13, waveResponse) * scale;
            const x = width * sample.x;
            const y = waveBase + (-8 + line * 4.2) * scale
              + (shape.sine * phaseCosine - shape.cosine * phaseSine) * amplitude * sample.edge;
            c.globalAlpha = alpha * sample.edge * waveResponse * 0.28;
            c.drawImage(this.glows[0], x - glow, y - glow, glow * 2, glow * 2);
          }
        }
      }
      for (let wave = 0; wave < 3; wave += 1) {
        c.fillStyle = wave === 0 ? '#ffe2a0' : wave === 1 ? '#fff1cc' : '#dcb972';
        const waveAlpha = mix(0.21 - wave * 0.03, 0.96 - wave * 0.07, waveResponse) * visibility;
        c.globalAlpha = waveAlpha;
        c.beginPath();
        for (let i = 0; i < 240; i += 1) {
          const sample = WAVE_POINTS[i], shape = sample.lines[wave];
          const edge = sample.edge, local = this._waveInfluence[i];
          const amplitude = mix(10.5 + wave * 1.5, 58 + wave * 5 + local * 32, waveResponse) * scale;
          const grain = shape.grain * waveResponse * 1.35 * scale * edge;
          const y = waveBase + wave * 5.5 * scale
            + (shape.sine * phaseCosine - shape.cosine * phaseSine) * amplitude * edge + grain;
          const x = width * sample.x;
          const radius = (0.62 + edge * 0.38) * (1 + waveResponse * 0.65) * scale;
          c.moveTo(x + radius, y);
          c.arc(x, y, radius, 0, TAU);
          if (waveResponse > 0 && i % 3 === 0) {
            // A few separated flecks thicken the luminous thread without
            // turning it into a solid ribbon or equalizer bar.
            const fleck = (0.32 + edge * 0.25) * waveResponse * scale;
            const fleckY = y + shape.fleck * (1.6 + edge * 3) * waveResponse * scale;
            c.moveTo(x + fleck, fleckY);
            c.arc(x, fleckY, fleck, 0, TAU);
          }
        }
        c.fill();
        // Extra close halos fade in between the original baseline lights.
        for (let i = 6; i < 240; i += 6) {
          const extraGlow = i % 12 === 0;
          if (extraGlow && waveResponse === 0) continue;
          const sample = WAVE_POINTS[i], shape = sample.lines[wave];
          const edge = sample.edge, local = this._waveInfluence[i];
          const amplitude = mix(10.5 + wave * 1.5, 58 + wave * 5 + local * 32, waveResponse) * scale;
          const x = width * sample.x;
          const y = waveBase + wave * 5.5 * scale
            + (shape.sine * phaseCosine - shape.cosine * phaseSine) * amplitude * edge;
          c.globalAlpha = waveAlpha * edge * mix(0.50, 0.85, waveResponse) * (extraGlow ? waveResponse : 1);
          c.drawImage(this.glows[wave === 1 ? 1 : 0], x - waveGlow, y - waveGlow, waveGlow * 2, waveGlow * 2);
        }
        if (visibility >= 0.8) {
          // Two small flowing lights per thread make the direction legible.
          // Interpolate the existing samples; no particle arrays or sprites
          // are allocated per frame. Two dimmer trailing dots follow each head.
          c.beginPath();
          for (let light = 0; light < 2; light += 1) {
            const head = (phaseTime * 0.075 + wave * 0.23 + light * 0.5) % 1;
            for (let trail = 0; trail < 3; trail += 1) {
              const u = head - trail * 0.008;
              if (u < 0) continue;
              const position = u * 239, index = Math.min(238, Math.floor(position));
              const fraction = position - index;
              const a = WAVE_POINTS[index], b = WAVE_POINTS[index + 1];
              const edge = mix(a.edge, b.edge, fraction);
              const local = mix(this._waveInfluence[index], this._waveInfluence[index + 1], fraction);
              const sine = mix(a.lines[wave].sine, b.lines[wave].sine, fraction);
              const cosine = mix(a.lines[wave].cosine, b.lines[wave].cosine, fraction);
              const grain = mix(a.lines[wave].grain, b.lines[wave].grain, fraction);
              const amplitude = mix(10.5 + wave * 1.5, 58 + wave * 5 + local * 32, waveResponse) * scale;
              const x = width * (0.055 + u * 0.89);
              const y = waveBase + wave * 5.5 * scale + (sine * phaseCosine - cosine * phaseSine) * amplitude * edge
                + grain * waveResponse * 1.35 * scale * edge;
              const radius = (1.05 + waveResponse * 0.4) * edge * scale * Math.pow(0.62, trail);
              c.moveTo(x + radius, y); c.arc(x, y, radius, 0, TAU);
              if (trail === 0) {
                const glow = (4.2 + waveResponse * 3) * scale;
                c.globalAlpha = mix(0.48, 0.86, waveResponse) * edge * visibility;
                c.drawImage(this.glows[0], x - glow, y - glow, glow * 2, glow * 2);
              }
            }
          }
          c.fillStyle = '#fff1c4';
          c.globalAlpha = mix(0.48, 0.9, waveResponse) * visibility;
          c.fill();
        }
      }
      for (const note of this.notes) {
        // Keep the unopened cover's wording unobstructed.
        if (visibility < 0.8 || (note.extra && strength < 0.02)) continue;
        const p = (phaseTime / note.duration + note.phase) % 1;
        // Sustain a legible bright glyph between brief arrival / departure fades.
        const fade = easeOut(p / 0.14) * easeOut((1 - p) / 0.16);
        const x = width * (note.x + Math.sin(p * TAU + note.sway) * 0.025 + (this.aim - 0.5) * p * 0.07);
        const y = base - p * Math.min(height * 0.43, 215 * scale);
        const size = note.size * scale * (1 + strength * 0.14);
        c.globalAlpha = fade * mix(0.12, 1, strength) * (note.extra ? strength : 1);
        c.save();
        c.translate(x, y);
        c.rotate(Math.sin(phaseTime * 0.32 + note.sway) * 0.12);
        c.drawImage(this.noteSprites[note.color], -size * 0.4, -size * 0.5, size * 0.8, size);
        c.restore();
      }
      c.restore();
    }

    drawEffects(c, width, height, layout, time) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.lineCap = 'round';
      const scale = clamp(Math.min(width, height) / 500, 0.65, 1.8);
      if (this.fireworks) this._drawFireworks(c, width, height, layout, time, scale);
      if (this.bells) this._drawBells(c, width, height, layout, time, scale);
      if (this.heart) this._drawHeart(c, width, height, time, scale);
      c.restore();
    }

    _drawBells(c, width, height, layout, time, scale) {
      const effect = this.bells;
      const age = effect.still ? effect.stillElapsed : Math.max(0, time - effect.started);
      if (age >= effect.duration) { this.bells = null; return; }
      const size = Math.min(width * 0.25, height * 0.26, 132 * scale);
      for (let index = 0; index < 2; index += 1) {
        const elapsed = age - (index === 0 ? effect.leftDelay : 0);
        if (elapsed < 0 || elapsed >= effect.bellDuration) continue;
        const fade = easeOut((elapsed + 0.04) / effect.fadeIn)
          * (1 - easeOut((elapsed - effect.bellDuration + effect.fadeOut) / effect.fadeOut));
        const lift = effect.still ? 0 : easeOut((elapsed - 2.4) / 2.4) * 14 * scale;
        // Each newly appearing bell gets one glint, matching the 0 / 1.2s chimes.
        const strike = Math.exp(-Math.pow(elapsed / 0.15, 2));
        const x = width * (index === 0 ? 0.21 : 0.79);
        const anchor = height * 0.245 + index * Math.min(16 * scale, height * 0.04);
        const y = anchor - lift;
        // A soft pendulum around the bow: roughly +/-18–21 degrees, with
        // opposing phases. The stars stay attached to the particle silhouette.
        const swing = effect.still ? 0 : Math.sin(elapsed * 4.6 + (index ? Math.PI + 0.32 : 0.15))
          * 0.38 * Math.exp(-elapsed * 0.06);
        c.save(); c.translate(x, y); c.rotate(swing);
        c.globalAlpha = fade * (0.88 + Math.min(1, strike) * 0.12);
        c.drawImage(this._bellSprite, -size * 0.5, -size * 54 / 256, size, size * 272 / 256);
        for (const spark of BELL_SPARKS) {
          const sparkleTime = effect.still ? 0.9 : elapsed;
          const twinkle = Math.pow(0.5 + Math.sin(sparkleTime * 6 + spark.phase + index) * 0.5, 4);
          const radius = (3.3 + twinkle * 3.8 + strike * 1.2) * scale;
          const sx = spark.x * size, sy = spark.y * size;
          c.globalAlpha = fade * (0.25 + twinkle * 0.65);
          c.drawImage(this._bellSparkle, sx - radius, sy - radius, radius * 2, radius * 2);
        }
        c.restore();
      }
    }

    _drawFireworks(c, width, height, layout, time, scale) {
      const effect = this.fireworks;
      const age = effect.still ? 1.8 : time - effect.started + 0.15;
      if (age > 5.3) { this.fireworks = null; return; }
      for (const burst of effect.bursts) {
        const t = age - burst.delay;
        if (t < 0) continue;
        const bx = burst.x * width, by = burst.y * height;
        c.fillStyle = c.strokeStyle = COLORS[burst.color];
        if (t < 0.72) {
          const launch = easeOut(t / 0.72);
          const y = mix(layout.base, by, launch);
          const tailY = mix(layout.base, by, easeOut(Math.max(0, t - 0.10) / 0.72));
          c.globalAlpha = 0.72;
          c.lineWidth = 1.0 * scale;
          c.beginPath(); c.moveTo(bx, tailY); c.lineTo(bx, y); c.stroke();
          const glow = 7 * scale;
          c.drawImage(this.glows[burst.color], bx - glow, y - glow, glow * 2, glow * 2);
          continue;
        }
        const life = t - 0.72;
        const margin = 12 * scale;
        const reach = Math.max(1, Math.min(width * 0.17, height * 0.21,
          bx - margin, width - bx - margin, by - margin));
        const expand = 1 - Math.exp(-life * 2.0);
        const oldExpand = 1 - Math.exp(-Math.max(0, life - 0.045) * 2.0);
        for (let i = 0; i < burst.sparks.length; i += 1) {
          const spark = burst.sparks[i];
          const fade = Math.pow(clamp(1 - life / spark.life, 0, 1), 1.6);
          if (fade < 0.008) continue;
          const x = bx + spark.x * reach * expand;
          const y = by + spark.y * reach * expand + life * life * 9 * scale;
          c.globalAlpha = fade * (0.68 + Math.sin(life * 8 + spark.phase) * 0.20);
          c.lineWidth = spark.size * 0.7 * scale;
          c.beginPath();
          c.moveTo(bx + spark.x * reach * oldExpand, by + spark.y * reach * oldExpand + Math.max(0, life - 0.045) ** 2 * 9 * scale);
          c.lineTo(x, y); c.stroke();
          c.beginPath(); c.arc(x, y, spark.size * scale, 0, TAU); c.fill();
          if (i % 4 === 0) {
            const glow = 5 * scale;
            c.globalAlpha *= 0.65;
            c.drawImage(this.glows[burst.color], x - glow, y - glow, glow * 2, glow * 2);
          }
        }
      }
    }

    _drawHeart(c, width, height, time, scale) {
      const effect = this.heart;
      const age = effect.still ? 1.6 : time - effect.started + 0.18;
      if (age >= 5.3) { effect.completed = true; this.heart = null; return; }
      const gather = easeOut(age / 0.78);
      const scatterProgress = clamp((age - 3.65) / 1.65, 0, 1);
      const disperse = easeOut(scatterProgress);
      // Keep the drifting particles visible while the heart breaks apart,
      // then finish only when the last scatter frame has fully faded.
      const fade = clamp(age / 0.30, 0, 1) * Math.pow(1 - scatterProgress, 1.25);
      const pulse = 1 + Math.sin(age * 3.7) * 0.035;
      const radius = Math.min(width * 0.28, height * 0.29) * pulse;
      const cx = width * 0.5, cy = height * 0.46;
      const drift = (1 - gather) * 0.5 + disperse * 1.1;
      const phaseSine = Math.sin(age * 1.5), phaseCosine = Math.cos(age * 1.5);
      for (const batch of this._heartBatches) batch.length = 0;
      for (let i = 0; i < effect.particles.length; i += 1) {
        const p = effect.particles[i];
        const x = cx + (p.x + p.dx * drift) * radius;
        const y = cy + (p.y + p.dy * drift - disperse * 0.15) * radius;
        const oscillation = p.sine * phaseCosine + p.cosine * phaseSine;
        const twinkle = 0.80 + oscillation * 0.20;
        const light = p.light * twinkle;
        const bucket = Math.min(7, Math.floor(light * 8));
        this._heartBatches[p.color * 8 + bucket].push(x, y, p.size * scale);
        if (p.halo) {
          const sparkle = p.sparkle ? Math.pow(0.5 + oscillation * 0.5, 4) : 0;
          const glow = (4.0 + p.size * 2 + sparkle * 2.2) * scale;
          c.globalAlpha = fade * light * (p.sparkle ? 0.3 + sparkle * 0.7 : 0.60);
          const sprite = p.sparkle ? this._heartSparkle : this._heartGlows[p.color];
          c.drawImage(sprite, x - glow, y - glow, glow * 2, glow * 2);
        }
      }
      for (let index = 0; index < this._heartBatches.length; index += 1) {
        const batch = this._heartBatches[index];
        if (!batch.length) continue;
        c.globalAlpha = fade * ((index % 8) + 0.5) / 8;
        c.fillStyle = HEART_COLORS[Math.floor(index / 8)];
        c.beginPath();
        for (let i = 0; i < batch.length; i += 3) {
          const x = batch[i], y = batch[i + 1], size = batch[i + 2];
          c.moveTo(x + size, y); c.arc(x, y, size, 0, TAU);
        }
        c.fill();
      }
    }
  }
  global.StarlightMagic = StarlightMagic;
}(window));

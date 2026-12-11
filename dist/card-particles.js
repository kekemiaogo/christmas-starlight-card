/* A folded greeting card made entirely from warm, luminous particles. */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const FONT_FAMILY = 'Starlight Handwriting';
  const FONT_URL = new URL('./assets/fonts/GreatVibes-Regular.woff',
    document.currentScript && document.currentScript.src || document.baseURI).href;
  let fontReadyPromise = null;
  let letteringCache = null;
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (value) => {
    const t = clamp(value, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  function randomGenerator(seed) {
    let state = seed >>> 0;
    return () => {
      state = (1664525 * state + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function ensureHandwritingReady() {
    if (fontReadyPromise) return fontReadyPromise;
    fontReadyPromise = (async () => {
      if (!document.fonts || typeof global.FontFace !== 'function') {
        return { loaded: false, family: 'Georgia' };
      }
      try {
        // Reuse the CSS face used by the greeting heading. If this module is
        // used on its own, register exactly the same bundled font itself.
        let faces = await document.fonts.load('400 164px "' + FONT_FAMILY + '"', 'Merry Christmas');
        if (!faces.length) {
          const face = new global.FontFace(FONT_FAMILY,
            'url("' + FONT_URL + '") format("woff")',
            { style: 'normal', weight: '400', display: 'swap' });
          await face.load();
          document.fonts.add(face);
          faces = [face];
        }
        const loaded = faces.some((face) => face.status === 'loaded');
        return { loaded, family: loaded ? FONT_FAMILY : 'Georgia' };
      } catch (_) {
        // A real loading failure retains a readable serif fallback and is
        // exposed through ready/fontStatus rather than claiming success.
        return { loaded: false, family: 'Georgia' };
      }
    })();
    return fontReadyPromise;
  }

  function createSurface() {
    const random = randomGenerator(12252026);
    const particles = [];
    const add = (u, v, kind) => particles.push({
      u, v, kind, size: 0.42 + random() * 0.85,
      phase: random() * TAU, light: 0.40 + random() * 0.60,
      ivory: random() > 0.75
    });
    // The whole page is filled, with a slightly brighter fine inset frame.
    for (let i = 0; i < 2300; i += 1) {
      add(0.018 + random() * 0.964, -0.482 + random() * 0.964, 'surface');
    }
    for (let i = 0; i <= 150; i += 1) {
      const t = i / 150;
      add(0, t - 0.5, 'edge');
      add(1, t - 0.5, 'edge');
      if (i <= 105) {
        const u = i / 105;
        add(u, -0.5, 'edge');
        add(u, 0.5, 'edge');
      }
    }
    for (let i = 0; i <= 120; i += 1) {
      const t = i / 120;
      add(0.045, -0.455 + t * 0.91, 'inset');
      add(0.955, -0.455 + t * 0.91, 'inset');
      if (i <= 80) {
        const u = 0.045 + i / 80 * 0.91;
        add(u, -0.455, 'inset');
        add(u, 0.455, 'inset');
      }
    }
    return particles;
  }

  function createLettering(fontStatus) {
    const mask = document.createElement('canvas');
    mask.width = 800;
    mask.height = 1144;
    const context = mask.getContext('2d', { willReadFrequently: true });
    if (!context) return [];
    context.fillStyle = '#fff';
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    // Wait for the actual handwriting face before rasterizing. Both lines use
    // one common size; visible glyph bounds account for script flourishes.
    let fontSize = fontStatus.loaded ? 164 : 122;
    const setFont = () => {
      context.font = (fontStatus.loaded ? '400 ' : 'italic 400 ') + fontSize
        + 'px "' + fontStatus.family + '", "Times New Roman", serif';
    };
    setFont();
    const bounds = (word) => {
      const metrics = context.measureText(word);
      return {
        left: Number.isFinite(metrics.actualBoundingBoxLeft) ? metrics.actualBoundingBoxLeft : metrics.width / 2,
        right: Number.isFinite(metrics.actualBoundingBoxRight) ? metrics.actualBoundingBoxRight : metrics.width / 2,
        ascent: Number.isFinite(metrics.actualBoundingBoxAscent) ? metrics.actualBoundingBoxAscent : fontSize * 0.8,
        descent: Number.isFinite(metrics.actualBoundingBoxDescent) ? metrics.actualBoundingBoxDescent : fontSize * 0.25
      };
    };
    const longestLine = Math.max(...['Merry', 'Christmas'].map((word) => {
      const box = bounds(word);
      return box.left + box.right;
    }));
    if (longestLine > 650) {
      fontSize *= 650 / longestLine;
      setFont();
    }
    for (const [word, centerY] of [['Merry', 450], ['Christmas', 660]]) {
      const box = bounds(word);
      context.fillText(word, 400 + (box.left - box.right) / 2,
        centerY + (box.ascent - box.descent) / 2);
    }
    const pixels = context.getImageData(0, 0, mask.width, mask.height).data;
    const random = randomGenerator(25122026);
    const points = [];
    // Scan the full mask so swashes and descenders cannot be cut off by a
    // hard-coded text window. A two-pixel grid retains fine script strokes.
    for (let y = 0; y < mask.height; y += 2) {
      for (let x = 0; x < mask.width; x += 2) {
        const coverage = pixels[(y * mask.width + x) * 4 + 3] / 255;
        if (coverage < 0.20) continue;
        points.push({
          u: (x + (random() - 0.5) * 0.7) / mask.width,
          v: (y + (random() - 0.5) * 0.7) / mask.height - 0.5,
          size: 0.33 + random() * 0.10,
          light: 0.70 + random() * 0.30,
          phase: random() * TAU,
          coverage
        });
      }
    }
    return points;
  }

  class StarlightParticleCard {
    static ensureReady() {
      return ensureHandwritingReady();
    }

    constructor() {
      this.surface = createSurface();
      this.lettering = [];
      this.fontStatus = null;
      this.ready = ensureHandwritingReady().then((status) => {
        this.fontStatus = status;
        if (!letteringCache) letteringCache = createLettering(status);
        this.lettering = letteringCache;
        return status;
      });
    }

    draw(context, width, height, layout, theme, progress, time, opacity) {
      const flip = ease(progress / 0.66);
      const flatten = ease((progress - 0.40) / 0.60);
      const angle = flip * Math.PI;
      const closedWidth = Math.min(width * 0.64, height * 0.45);
      const openWidth = Math.min(width * 0.39, layout.radius * 1.13);
      const pageWidth = mix(closedWidth, openWidth, ease(progress));
      const pageHeight = pageWidth * mix(1.43, 1.23, flatten);
      const hingeX = -pageWidth * 0.5 * (1 - flip);
      const centerY = mix(height * 0.47, layout.base + 18, flatten);
      const tilt = mix(0.035, Math.PI / 2 - 0.19, flatten);
      const yaw = -0.075 * (1 - flatten);
      const focal = Math.max(width, height) * 1.8;
      const sizeScale = clamp(pageWidth / 235, 0.56, 1.9);
      const alpha = opacity * mix(1, 0.62, flatten);
      const textVisibility = Math.sqrt(clamp(Math.cos(angle), 0, 1));
      const project = (u, v, front) => {
        let x = u * pageWidth;
        let z = front ? -0.7 : 0.7;
        if (front) {
          z -= x * Math.sin(angle);
          x *= Math.cos(angle);
        }
        x += hingeX;
        const y = v * pageHeight;
        const tiltedY = y * Math.cos(tilt) - z * Math.sin(tilt);
        const tiltedZ = y * Math.sin(tilt) + z * Math.cos(tilt);
        const turnedX = x * Math.cos(yaw) + tiltedZ * Math.sin(yaw);
        const turnedZ = -x * Math.sin(yaw) + tiltedZ * Math.cos(yaw);
        const perspective = focal / (focal + turnedZ);
        return {
          x: width * 0.5 + turnedX * perspective,
          y: centerY + tiltedY * perspective,
          perspective
        };
      };

      context.save();
      context.shadowBlur = 0;
      for (const front of [false, true]) {
        const pageAlpha = front ? 1 : mix(0.13, 0.84, flip);
        for (const particle of this.surface) {
          const point = project(particle.u, particle.v, front);
          const twinkle = 0.78 + 0.22 * Math.sin(time * 0.65 + particle.phase);
          let strength = particle.kind === 'edge' ? 0.87
            : particle.kind === 'inset' ? 0.42 : 0.50;
          // Quiet the two text lines while keeping particles across their area.
          if (front && particle.kind === 'surface' && textVisibility > 0) {
            const nearText = particle.u > 0.09 && particle.u < 0.91
              && particle.v > -0.22 && particle.v < 0.18;
            if (nearText) strength *= mix(1, 0.27, textVisibility);
          }
          context.globalAlpha = alpha * pageAlpha * strength * particle.light * twinkle;
          context.fillStyle = particle.ivory ? '#fff2cf' : theme.card;
          context.beginPath();
          context.arc(point.x, point.y,
            particle.size * sizeScale * point.perspective, 0, TAU);
          context.fill();
        }

        if (front && textVisibility > 0.002) {
          const textAlpha = alpha * textVisibility * (1 - flatten);
          context.fillStyle = '#fff2cc';
          for (const particle of this.lettering) {
            const point = project(particle.u, particle.v, true);
            const twinkle = 0.92 + 0.08 * Math.sin(time * 0.85 + particle.phase);
            context.globalAlpha = textAlpha * particle.light * twinkle * particle.coverage;
            context.beginPath();
            context.arc(point.x, point.y,
              particle.size * sizeScale * point.perspective, 0, TAU);
            context.fill();
          }
        }
      }
      context.restore();
    }
  }

  global.StarlightParticleCard = StarlightParticleCard;
}(window));

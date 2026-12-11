/* Cached, handwritten lettering below the completed particle tree. */
(function (global) {
  'use strict';

  const TEXT = 'Merry Christmas';
  const FONT_FAMILY = 'Starlight Handwriting';
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const fallbackStatus = () => ({ loaded: false, family: 'Georgia' });

  class StarlightTreeGreeting {
    constructor() {
      this.fontStatus = null;
      this._destroyed = false;
      this._cache = new Map();

      let loading;
      try {
        loading = global.StarlightParticleCard
          && typeof global.StarlightParticleCard.ensureReady === 'function'
          ? global.StarlightParticleCard.ensureReady() : fallbackStatus();
      } catch (_) {
        loading = fallbackStatus();
      }
      this.ready = Promise.resolve(loading).catch(fallbackStatus).then((status) => {
        const resolved = status && status.loaded
          ? { loaded: true, family: FONT_FAMILY } : fallbackStatus();
        if (!this._destroyed) {
          this.fontStatus = resolved;
          this._cache.clear();
        }
        return resolved;
      });
    }

    // The scene supplies an always-reserved band and owns reveal/fade timing.
    // No substitute font is drawn while the shared local font is still loading.
    draw(context, width, height, layout, theme, opacity) {
      if (this._destroyed || !this.fontStatus || !context
        || !Number.isFinite(width) || !Number.isFinite(height)
        || width <= 0 || height <= 0) return false;
      const alpha = Number.isFinite(opacity) ? clamp(opacity, 0, 1) : 0;
      if (alpha <= 0 || context.globalAlpha === 0) return false;
      const position = layout || {};
      const top = clamp(Number.isFinite(position.greetingTop)
        ? position.greetingTop
        : Number.isFinite(position.base) ? position.base + 8 : height * 0.82, 0, height);
      const bottom = clamp(Number.isFinite(position.greetingBottom)
        ? position.greetingBottom : height - 8, 0, height);
      const bandHeight = bottom - top;
      if (bandHeight < 12 || width < 28) return false;

      // Match the destination pixel density without allocating a fresh bitmap
      // each frame. Separate entries let a still export coexist with live DPR.
      const pixelRatio = context.canvas && context.canvas.width / width;
      const scale = Math.round(clamp(Number.isFinite(pixelRatio) ? pixelRatio : 1, 1, 2) * 100) / 100;
      const gold = theme && theme.gold || '#e2c995';
      const key = [width.toFixed(2), height.toFixed(2), top.toFixed(2), bottom.toFixed(2),
        scale, this.fontStatus.loaded, this.fontStatus.family, gold].join('|');
      let sprite = this._cache.get(key);
      if (!sprite) {
        sprite = this._makeSprite(width, bandHeight, scale, gold);
        if (!sprite) return false;
        // A few sizes cover preview, resize and export without unbounded growth.
        if (this._cache.size >= 3) this._cache.delete(this._cache.keys().next().value);
        this._cache.set(key, sprite);
      }

      context.save();
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha *= alpha;
      context.shadowBlur = 0;
      context.shadowColor = 'transparent';
      context.drawImage(sprite.canvas,
        (width - sprite.width) / 2,
        top + (bandHeight - sprite.height) / 2,
        sprite.width, sprite.height);
      context.restore();
      return true;
    }

    _makeSprite(width, bandHeight, scale, gold) {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) return null;
      const padding = Math.ceil(clamp(bandHeight * 0.09, 5, 10));
      const maxWidth = Math.max(1, Math.min(width * 0.88, width - 24) - padding * 2);
      const maxHeight = Math.max(1, Math.floor(bandHeight) - padding * 2);
      let fontSize = Math.min(64, width * 0.125);
      const setFont = () => {
        context.font = (this.fontStatus.loaded ? '400 ' : 'italic 400 ') + fontSize
          + 'px "' + this.fontStatus.family + '", "Times New Roman", serif';
        context.textAlign = 'center';
        context.textBaseline = 'alphabetic';
      };
      const measure = () => {
        const metrics = context.measureText(TEXT);
        return {
          left: Number.isFinite(metrics.actualBoundingBoxLeft) ? metrics.actualBoundingBoxLeft : metrics.width / 2,
          right: Number.isFinite(metrics.actualBoundingBoxRight) ? metrics.actualBoundingBoxRight : metrics.width / 2,
          ascent: Number.isFinite(metrics.actualBoundingBoxAscent) ? metrics.actualBoundingBoxAscent : fontSize * 0.8,
          descent: Number.isFinite(metrics.actualBoundingBoxDescent) ? metrics.actualBoundingBoxDescent : fontSize * 0.25
        };
      };
      setFont();
      let bounds = measure();
      // Measure ink, not the em box: the M/C swashes and y descender must fit.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const fit = Math.min(1, maxWidth / (bounds.left + bounds.right),
          maxHeight / (bounds.ascent + bounds.descent));
        if (fit >= 1) break;
        fontSize *= fit * 0.99;
        setFont();
        bounds = measure();
      }
      const logicalWidth = Math.ceil(bounds.left + bounds.right + padding * 2);
      const logicalHeight = Math.ceil(bounds.ascent + bounds.descent + padding * 2);
      canvas.width = Math.ceil(logicalWidth * scale);
      canvas.height = Math.ceil(logicalHeight * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      setFont();
      const x = logicalWidth / 2 + (bounds.left - bounds.right) / 2;
      const y = logicalHeight / 2 + (bounds.ascent - bounds.descent) / 2;
      const ink = context.createLinearGradient(0, y - bounds.ascent, 0, y + bounds.descent);
      ink.addColorStop(0, '#fff4dc');
      ink.addColorStop(0.6, '#f6e5bf');
      ink.addColorStop(1, gold);
      context.fillStyle = ink;
      context.shadowColor = 'rgba(255, 210, 128, 0.38)';
      context.shadowBlur = Math.min(padding * 0.7, fontSize * 0.09) * scale;
      // One crisp fill plus its light halo keeps the handwriting fine.
      context.fillText(TEXT, x, y);
      return { canvas, width: logicalWidth, height: logicalHeight };
    }

    destroy() {
      this._destroyed = true;
      this._cache.clear();
      this.fontStatus = null;
    }
  }

  global.StarlightTreeGreeting = StarlightTreeGreeting;
})(window);

class ChopstickHaptics {
  constructor() {
    this.enabled = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    this.muted = false;
    this.lastTickAt = 0;
    this.lastWarnAt = 0;
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.muted && this.enabled) {
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    }
  }

  _vibrate(pattern) {
    if (!this.enabled || this.muted) return;
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore unsupported vibration errors
    }
  }

  initiation() {
    this._vibrate(14);
  }

  fiberTick(intensity = 0.5, isBamboo = false) {
    const now = performance.now();
    const minInterval = isBamboo ? 55 : 72;
    if (now - this.lastTickAt < minInterval) return;
    this.lastTickAt = now;
    const ms = Math.round(6 + Math.max(0, Math.min(1, intensity)) * 5);
    this._vibrate(ms);
  }

  knotBreak() {
    this.lastTickAt = performance.now();
    this._vibrate([18, 14, 28]);
  }

  tensionWarn() {
    const now = performance.now();
    if (now - this.lastWarnAt < 180) return;
    this.lastWarnAt = now;
    this._vibrate(8);
  }

  clear(tier = 2) {
    if (tier === 0) {
      this._vibrate([12, 18, 12, 18, 38]);
    } else {
      this._vibrate([16, 24, 34]);
    }
  }

  snap() {
    this._vibrate([45, 22, 65]);
  }
}

window.ChopstickHaptics = ChopstickHaptics;

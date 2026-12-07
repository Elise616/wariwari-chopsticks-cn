class ChopstickAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.crackAccum = 0;
    this.fiberAccum = 0;
    this.lastCreakTime = 0;
    this.lastTapTime = 0;
    this.panSign = 1;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.88;
      this.master.connect(this.ctx.destination);
      this.noiseBuf = this._createNoiseBuffer(2.0);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.88, this.ctx.currentTime, 0.02);
    }
  }

  _createNoiseBuffer(seconds) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.32 + white * 0.68;
      data[i] = last;
    }
    return buf;
  }

  _connectPan(node, pan = 0) {
    if (typeof this.ctx.createStereoPanner === 'function') {
      try {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
        node.connect(panner);
        panner.connect(this.master);
        return;
      } catch {
        // fallback below
      }
    }
    node.connect(this.master);
  }

  updatePull(dt, speedNorm, options = {}) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || speedNorm <= 0.01) return;

    const damp = options.damp || 0;
    const splinter = options.splinter || 0;
    const knot = options.knot || 0;
    const stress = options.stress || 0;
    const resistance = options.resistance || 0;
    const materialType = options.materialType || 'aspen';
    const basePan = Math.max(-0.4, Math.min(0.4, (options.crackX || 0) * 0.8));

    // Micro wood fiber crackles
    const rate = 22 + speedNorm * 48 + splinter * 30 + stress * 18 + resistance * 16;
    this.crackAccum += dt * rate;
    while (this.crackAccum >= 1) {
      this.crackAccum -= 1;
      if (Math.random() < 0.82) {
        this.panSign *= -1;
        const pan = basePan + this.panSign * (0.14 + Math.random() * 0.24);
        this._spawnFiberTick(damp, splinter, stress, materialType, pan);
      }
    }

    // Deeper woody creak / bamboo tension impulses
    const creakRate = 5 + speedNorm * 9 + knot * 10 + resistance * 6;
    this.fiberAccum += dt * creakRate;
    if (this.fiberAccum >= 1) {
      this.fiberAccum -= 1;
      if (ctx.currentTime - this.lastCreakTime > 0.042) {
        this.lastCreakTime = ctx.currentTime;
        this._spawnWoodCreak(damp, knot, stress, resistance, materialType, basePan);
      }
    }
  }

  _spawnFiberTick(damp, splinter, stress, materialType, pan) {
    const ctx = this.ctx;
    const now = ctx.currentTime + Math.random() * 0.012;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';

    let baseFreq = 2100;
    let span = 2400;
    let q = 3.2 + Math.random() * 3.4;
    if (materialType === 'damp' || damp > 0.35) {
      baseFreq = 720;
      span = 950;
      q = 2.0 + Math.random() * 1.8;
    } else if (materialType === 'bamboo') {
      baseFreq = 2600;
      span = 3400;
      q = 4.6 + Math.random() * 4.2;
    } else if (materialType === 'splinter') {
      baseFreq = 2300;
      span = 2900;
      q = 3.8 + Math.random() * 3.8;
    }

    filter.frequency.setValueAtTime(
      baseFreq + Math.random() * span + splinter * 700 + stress * 500,
      now
    );
    filter.Q.value = q;

    const gain = ctx.createGain();
    const peak = (0.048 + Math.random() * 0.085 + splinter * 0.038) * (1 - damp * 0.3);
    const dur = (materialType === 'damp' || damp > 0.35)
      ? 0.018 + Math.random() * 0.026
      : 0.01 + Math.random() * 0.02;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.0018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    this._connectPan(gain, pan);

    src.start(now, Math.random() * 1.4, dur + 0.01);
  }

  _spawnWoodCreak(damp, knot, stress, resistance, materialType, pan) {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = materialType === 'bamboo' ? 'sawtooth' : 'triangle';

    let startFreq = 280 + Math.random() * 320;
    if (materialType === 'damp' || damp > 0.35) {
      startFreq = 165 + Math.random() * 180;
    } else if (materialType === 'bamboo') {
      startFreq = 390 + Math.random() * 420;
    }
    startFreq += stress * 200 + knot * 170 + resistance * 160;

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(85, startFreq * (0.48 + Math.random() * 0.22)),
      now + 0.044
    );

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = (materialType === 'damp' || damp > 0.35)
      ? 620
      : materialType === 'bamboo'
        ? 1850
        : 1240;
    filter.Q.value = materialType === 'bamboo' ? 3.2 : 2.1;

    const gain = ctx.createGain();
    const vol = (0.032 + Math.random() * 0.04 + knot * 0.042 + resistance * 0.025) * (1 - damp * 0.22);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(filter);
    filter.connect(gain);
    this._connectPan(gain, pan);

    osc.start(now);
    osc.stop(now + 0.056);
  }

  playInitiationPop(materialType = 'aspen') {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = materialType === 'bamboo' ? 2800 : materialType === 'damp' ? 1100 : 1950;
    bp.Q.value = 2.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    src.connect(bp);
    bp.connect(g);
    this._connectPan(g, 0);
    src.start(now, Math.random() * 0.5, 0.08);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(materialType === 'bamboo' ? 540 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.055);
    const go = ctx.createGain();
    go.gain.setValueAtTime(0.18, now);
    go.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    osc.connect(go);
    this._connectPan(go, 0);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  playFiberSnap(intensity = 0.6, materialType = 'aspen', pan = 0) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = materialType === 'bamboo' ? 3900 : materialType === 'damp' ? 1450 : 2950;
    bp.Q.value = 3.6;

    const vol = 0.14 + Math.min(1, intensity) * 0.16;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);

    src.connect(bp);
    bp.connect(g);
    this._connectPan(g, pan);
    src.start(now, Math.random() * 0.7, 0.045);
  }

  playKnotHit() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.065);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(gain);
    this._connectPan(gain, 0);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playKnotBreak() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.46, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    src.connect(bp);
    bp.connect(g);
    this._connectPan(g, 0);
    src.start(now, Math.random() * 0.5, 0.11);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.09);
    const go = ctx.createGain();
    go.gain.setValueAtTime(0.32, now);
    go.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    osc.connect(go);
    this._connectPan(go, 0);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playChipTap(pan = 0, speed = 1) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastTapTime < 0.055) return;
    this.lastTapTime = now;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const base = 1350 + Math.random() * 950;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.65, now + 0.018);

    const g = ctx.createGain();
    const vol = Math.min(0.065, 0.02 + speed * 0.015);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

    osc.connect(g);
    this._connectPan(g, pan);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  playSnap() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1900, now);
    hp.Q.value = 1.1;

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(0.76, now + 0.003);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    src.connect(hp);
    hp.connect(g1);
    this._connectPan(g1, 0);
    src.start(now, Math.random() * 0.8, 0.17);

    // Secondary splinter echo crack
    const src2 = ctx.createBufferSource();
    src2.buffer = this.noiseBuf;
    const bp2 = ctx.createBiquadFilter();
    bp2.type = 'bandpass';
    bp2.frequency.value = 3250;
    bp2.Q.value = 1.6;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.001, now + 0.022);
    g2.gain.linearRampToValueAtTime(0.46, now + 0.026);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.125);
    src2.connect(bp2);
    bp2.connect(g2);
    this._connectPan(g2, 0.25);
    src2.start(now + 0.022, Math.random() * 0.8, 0.14);

    // Woody body thud + broken clatter
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(350, now);
    osc.frequency.exponentialRampToValueAtTime(84, now + 0.115);
    const go = ctx.createGain();
    go.gain.setValueAtTime(0.44, now);
    go.gain.exponentialRampToValueAtTime(0.0001, now + 0.125);
    osc.connect(go);
    this._connectPan(go, -0.15);
    osc.start(now);
    osc.stop(now + 0.135);
  }

  playClear(tier = 2, materialType = 'aspen') {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Crisp hollow separation pop
    const pop = ctx.createOscillator();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(materialType === 'bamboo' ? 680 : 520, now);
    pop.frequency.exponentialRampToValueAtTime(materialType === 'bamboo' ? 1280 : 960, now + 0.045);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.28, now);
    pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    pop.connect(pg);
    this._connectPan(pg, 0);
    pop.start(now);
    pop.stop(now + 0.1);

    // Crisp air-release noise puff
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.value = 2400;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.22, now + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    src.connect(bp);
    bp.connect(ng);
    this._connectPan(ng, 0);
    src.start(now, Math.random() * 0.5, 0.07);

    // Celebratory harmonic chime
    const notes = tier === 0
      ? [587.33, 739.99, 880.0, 1174.66]
      : tier === 1
        ? [523.25, 659.25, 783.99]
        : [523.25, 659.25];

    notes.forEach((freq, idx) => {
      const t = now + 0.05 + idx * 0.06;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);

      o.connect(g);
      this._connectPan(g, (idx % 2 === 0 ? -0.18 : 0.18));
      o.start(t);
      o.stop(t + 0.46);
    });
  }

  playVictory() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.08;
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      o.connect(g);
      this._connectPan(g, (idx - 2) * 0.16);
      o.start(t);
      o.stop(t + 0.68);
    });
  }

  playClick() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(660, now);
    o.frequency.exponentialRampToValueAtTime(340, now + 0.035);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    o.connect(g);
    this._connectPan(g, 0);
    o.start(now);
    o.stop(now + 0.045);
  }
}

window.ChopstickAudio = ChopstickAudio;

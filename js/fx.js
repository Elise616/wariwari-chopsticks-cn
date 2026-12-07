class FxOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.confetti = [];
    this.dust = [];
    this.sparks = [];
    this.rings = [];
    this.bokeh = [];
    this.showBokeh = true;
    this.danger = 0;
    this._initBokeh();
    this.resize();
  }

  _initBokeh() {
    this.bokeh = [];
    for (let i = 0; i < 8; i++) {
      this.bokeh.push({
        x: Math.random(),
        y: Math.random(),
        r: 22 + Math.random() * 40,
        vx: (Math.random() - 0.5) * 0.015,
        vy: -0.008 - Math.random() * 0.015,
        alpha: 0.05 + Math.random() * 0.09,
        hue: Math.random() < 0.5 ? '247, 232, 198' : '242, 193, 78'
      });
    }
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  setBokehVisible(visible) {
    this.showBokeh = !!visible;
  }

  setDanger(level) {
    this.danger = Math.max(0, Math.min(1, level));
  }

  emitDust(x, y, rgb = '245, 232, 200', count = 6, spread = 42) {
    for (let i = 0; i < count; i++) {
      if (this.dust.length >= 120) this.dust.shift();
      const angle = Math.random() * Math.PI * 2;
      const spd = 18 + Math.random() * spread;
      this.dust.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 16,
        r: 2.2 + Math.random() * 4.5,
        rgb,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.42
      });
    }
  }

  emitSparks(x, y, color = '#fff0c2', count = 8) {
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= 90) this.sparks.shift();
      const angle = (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.4;
      const spd = 90 + Math.random() * 190;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 45,
        len: 7 + Math.random() * 11,
        color,
        life: 0,
        maxLife: 0.18 + Math.random() * 0.16
      });
    }
  }

  emitRing(x, y, color = 'rgba(247, 241, 227, 0.72)', maxR = 64) {
    this.rings.push({
      x,
      y,
      r: 8,
      maxR,
      color,
      life: 0,
      maxLife: 0.34
    });
  }

  burstConfetti(count = 75) {
    const colors = ['#d63b24', '#f2c14e', '#f7f1e3', '#5c9c56', '#ff9a80'];
    for (let i = 0; i < count; i++) {
      const fromTop = Math.random() < 0.65;
      this.confetti.push({
        x: fromTop ? Math.random() * this.w : this.w * (0.25 + Math.random() * 0.5),
        y: fromTop ? -20 - Math.random() * 140 : this.h * (0.35 + Math.random() * 0.2),
        vx: (Math.random() - 0.5) * 260,
        vy: fromTop ? 130 + Math.random() * 240 : -280 - Math.random() * 220,
        w: 6 + Math.random() * 7,
        h: 7 + Math.random() * 9,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 9,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 2.2 + Math.random() * 1.4
      });
    }
  }

  clearConfetti() {
    this.confetti.length = 0;
  }

  clearTransient() {
    this.dust.length = 0;
    this.sparks.length = 0;
    this.rings.length = 0;
    this.danger = 0;
  }

  update(dt) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    if (this.showBokeh) {
      for (const b of this.bokeh) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.y < -0.15) b.y = 1.15;
        if (b.x < -0.15) b.x = 1.15;
        if (b.x > 1.15) b.x = -0.15;

        const cx = b.x * this.w;
        const cy = b.y * this.h;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, b.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${b.hue}, ${b.alpha})`;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = `rgba(${b.hue}, ${b.alpha * 1.45})`;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Subtle danger edge vignette when near snap edge
    if (this.danger > 0.02) {
      const pulse = 0.8 + Math.sin(performance.now() * 0.018) * 0.2;
      const alpha = this.danger * 0.34 * pulse;
      const g = ctx.createRadialGradient(
        this.w * 0.5,
        this.h * 0.5,
        Math.min(this.w, this.h) * 0.28,
        this.w * 0.5,
        this.h * 0.5,
        Math.max(this.w, this.h) * 0.72
      );
      g.addColorStop(0, 'rgba(214, 59, 36, 0)');
      g.addColorStop(1, `rgba(214, 59, 36, ${alpha})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    // Expanding rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        this.rings.splice(i, 1);
        continue;
      }
      const p = r.life / r.maxLife;
      const rad = 8 + (r.maxR - 8) * (1 - Math.pow(1 - p, 2));
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.lineWidth = 2.5 * (1 - p) + 0.6;
      ctx.strokeStyle = r.color;
      ctx.stroke();
      ctx.restore();
    }

    // Wood dust / sawdust motes
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i];
      d.life += dt;
      if (d.life >= d.maxLife) {
        this.dust.splice(i, 1);
        continue;
      }
      d.vx *= Math.pow(0.25, dt);
      d.vy = d.vy * Math.pow(0.35, dt) + 28 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;

      const p = d.life / d.maxLife;
      const a = (1 - p) * 0.42;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * (0.7 + p * 0.8), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${d.rgb}, ${a})`;
      ctx.fill();
    }

    // Crisp fiber snap sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vy += 260 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      const p = sp.life / sp.maxLife;
      const mag = Math.hypot(sp.vx, sp.vy) || 1;
      const nx = sp.vx / mag;
      const ny = sp.vy / mag;

      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = 2.0 * (1 - p * 0.5);
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(sp.x - nx * sp.len, sp.y - ny * sp.len);
      ctx.stroke();
      ctx.restore();
    }

    // Confetti
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const p = this.confetti[i];
      p.life += dt;
      if (p.life >= p.maxLife || p.y > this.h + 40) {
        this.confetti.splice(i, 1);
        continue;
      }
      p.vy += 420 * dt;
      p.vx *= Math.pow(0.55, dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;

      const fade = p.life > p.maxLife - 0.5 ? (p.maxLife - p.life) / 0.5 : 1;
      const flip = Math.cos(p.rot * 1.7);

      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.max(0.22, Math.abs(flip)));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
      ctx.restore();
    }
  }
}

window.FxOverlay = FxOverlay;

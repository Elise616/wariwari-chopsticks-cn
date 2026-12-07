class ChopstickScene {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.H = 10.0;
    this.PRE_CUT_Y = 3.0;
    this.N = 120;
    this.W0 = 0.56;
    this.W1 = 0.88;
    this.D = 0.34;
    this.TABLE_Z = -1.35;

    this.mode = 'play'; // 'play' | 'clear' | 'fail' | 'victory'
    this.stage = null;
    this.crackY = this.PRE_CUT_Y;
    this.crackPath = new Float32Array(this.N + 1);
    this.edgeRoughL = new Float32Array(this.N + 1);
    this.edgeRoughR = new Float32Array(this.N + 1);

    this.brokeSide = 0; // 0 none, -1 left broke, +1 right broke
    this.brokeSeg = this.N;

    this.spreadAmount = 0.14;
    this.pullTension = 0;
    this.resistanceTension = 0;
    this.shake = 0;
    this.showcaseTimer = 0;

    this.splinters = [];
    this.bridges = [];
    this._projVec = null;

    this._initThree();
  }

  _initThree() {
    const THREE = window.THREE;
    this._projVec = new THREE.Vector3();

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.set(0, 3.2, 8.6);
    this.camera.lookAt(0, 3.2, 0);

    // Warm studio & tabletop lighting
    const hemi = new THREE.HemisphereLight(0xfff6e5, 0x3b2a1d, 0.95);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff2dc, 1.38);
    key.position.set(4.5, 7.0, 9.0);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0xffdfb0, 0.6);
    rim.position.set(-5.0, 3.0, -4.0);
    this.scene.add(rim);

    this.bentoTex = this._createBentoTexture();
    this.sunburstGreenTex = this._createSunburstTexture('#163329', '#255242');
    this.sunburstRedTex = this._createSunburstTexture('#4f1a10', '#8d2f1a');
    this.sunburstGoldTex = this._createSunburstTexture('#592211', '#a64d1a');

    this.scene.background = this.bentoTex;

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.leftGroup = new THREE.Group();
    this.rightGroup = new THREE.Group();
    this.root.add(this.leftGroup);
    this.root.add(this.rightGroup);

    this.outerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.02
    });
    this.innerMat = new THREE.MeshStandardMaterial({
      color: 0xf4e7cc,
      roughness: 0.92,
      metalness: 0.0
    });

    this.leftOuter = new THREE.Mesh(new THREE.BufferGeometry(), this.outerMat);
    this.leftInner = new THREE.Mesh(new THREE.BufferGeometry(), this.innerMat);
    this.rightOuter = new THREE.Mesh(new THREE.BufferGeometry(), this.outerMat);
    this.rightInner = new THREE.Mesh(new THREE.BufferGeometry(), this.innerMat);

    this.leftGroup.add(this.leftOuter, this.leftInner);
    this.rightGroup.add(this.rightOuter, this.rightInner);

    // Bridging wood fibers that stretch across the opening V-gap and snap
    this.bridgeMat = new THREE.MeshStandardMaterial({
      color: 0xf2e2be,
      roughness: 0.88
    });
    const bridgeGeo = new THREE.BoxGeometry(1, 0.016, 0.022);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(bridgeGeo, this.bridgeMat);
      m.visible = false;
      this.root.add(m);
      this.bridges.push({
        mesh: m,
        active: false,
        anchorY: 0,
        anchorX: 0,
        maxStretch: 0.25,
        tilt: 0
      });
    }

    // Expanded 64-piece debris pool with varied sliver/chip/chunk shapes & table bounce
    this.chipGeos = [
      new THREE.BoxGeometry(0.022, 0.16, 0.022), // long thin splinter
      new THREE.BoxGeometry(0.048, 0.09, 0.02),  // flat wood chip
      new THREE.BoxGeometry(0.032, 0.055, 0.032) // chunky sliver
    ];
    this.chipMat = new THREE.MeshStandardMaterial({ color: 0xf1e1be, roughness: 0.85 });
    for (let i = 0; i < 64; i++) {
      const geo = this.chipGeos[i % this.chipGeos.length];
      const m = new THREE.Mesh(geo, this.chipMat);
      m.visible = false;
      this.scene.add(m);
      this.splinters.push({
        mesh: m,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        life: 0,
        maxLife: 1.1,
        bounces: 0
      });
    }
  }

  halfWidthAt(y) {
    const t = Math.max(0, Math.min(1, y / this.H));
    return (this.W0 + (this.W1 - this.W0) * t) * 0.5;
  }

  _createBentoTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#4f3825';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(30,18,10,0.12)' : 'rgba(120,88,58,0.08)';
      ctx.fillRect(0, i * 9, 512, 5);
    }

    ctx.save();
    ctx.filter = 'blur(12px)';
    ctx.fillStyle = '#181412';
    ctx.fillRect(28, 128, 456, 365);

    ctx.fillStyle = '#3c6e2f';
    ctx.fillRect(46, 146, 420, 152);

    ctx.fillStyle = '#9c5823';
    ctx.beginPath();
    ctx.arc(135, 222, 66, 0, Math.PI * 2);
    ctx.arc(205, 232, 56, 0, Math.PI * 2);
    ctx.arc(310, 228, 48, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#dfc64a';
    ctx.beginPath();
    ctx.arc(392, 190, 40, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#cc5e1e';
    ctx.fillRect(348, 238, 92, 48);

    ctx.fillStyle = '#d7d8d5';
    ctx.fillRect(46, 314, 245, 160);
    ctx.fillStyle = '#9e2620';
    ctx.beginPath();
    ctx.arc(170, 396, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#bba33c';
    ctx.fillRect(310, 314, 156, 160);

    ctx.fillStyle = '#334e63';
    ctx.beginPath();
    ctx.arc(40, 62, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#70845e';
    ctx.beginPath();
    ctx.arc(440, 48, 84, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const vig = ctx.createRadialGradient(256, 256, 80, 256, 256, 360);
    vig.addColorStop(0, 'rgba(0,0,0,0.05)');
    vig.addColorStop(1, 'rgba(10,6,4,0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 512, 512);

    const tex = new window.THREE.CanvasTexture(c);
    tex.colorSpace = window.THREE.SRGBColorSpace;
    return tex;
  }

  _createSunburstTexture(cInner, cOuter) {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 640;
    const ctx = c.getContext('2d');
    const cx = 320;
    const cy = 330;

    const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 440);
    grad.addColorStop(0, cOuter);
    grad.addColorStop(1, cInner);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 640);

    const rays = 24;
    for (let i = 0; i < rays; i++) {
      if (i % 2 !== 0) continue;
      const a0 = (i / rays) * Math.PI * 2;
      const a1 = ((i + 0.85) / rays) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a0) * 600, cy + Math.sin(a0) * 600);
      ctx.lineTo(cx + Math.cos(a1) * 600, cy + Math.sin(a1) * 600);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 232, 195, 0.045)';
      ctx.fill();
    }

    const vig = ctx.createRadialGradient(cx, cy, 120, cx, cy, 460);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 640, 640);

    const tex = new window.THREE.CanvasTexture(c);
    tex.colorSpace = window.THREE.SRGBColorSpace;
    return tex;
  }

  _createMaterialTextures(stage) {
    const W = 256;
    const H = 1024;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');

    const rc = document.createElement('canvas');
    rc.width = W;
    rc.height = H;
    const rctx = rc.getContext('2d');

    const baseRoughByte = Math.round((stage.roughness ?? 0.72) * 255);
    rctx.fillStyle = `rgb(${baseRoughByte},${baseRoughByte},${baseRoughByte})`;
    rctx.fillRect(0, 0, W, H);

    // Base color (cheap mismatched halves on Stage 6)
    if (stage.materialType === 'cheap') {
      ctx.fillStyle = stage.woodColor;
      ctx.fillRect(0, 0, W * 0.52, H);
      ctx.fillStyle = stage.woodColor2;
      ctx.fillRect(W * 0.52, 0, W * 0.48, H);
    } else {
      const bgGrad = ctx.createLinearGradient(0, 0, W, 0);
      bgGrad.addColorStop(0, stage.woodColor2 || stage.woodColor);
      bgGrad.addColorStop(0.5, stage.woodColor);
      bgGrad.addColorStop(1, stage.woodColor2 || stage.woodColor);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);
    }

    // Wood grain fibers + roughness variation
    ctx.save();
    rctx.save();
    ctx.translate(W * 0.5, H * 0.5);
    ctx.rotate(stage.grainAngle || 0);
    ctx.translate(-W * 0.5, -H * 0.5);
    rctx.translate(W * 0.5, H * 0.5);
    rctx.rotate(stage.grainAngle || 0);
    rctx.translate(-W * 0.5, -H * 0.5);

    const fiberCount = stage.materialType === 'bamboo' ? 210 : 170;
    for (let i = 0; i < fiberCount; i++) {
      const x = Math.random() * (W + 180) - 90;
      const w = 1 + Math.random() * 2.4;
      ctx.fillStyle = stage.grainColor;
      ctx.globalAlpha = 0.14 + Math.random() * 0.24;
      ctx.fillRect(x, -200, w, H + 400);

      const rb = Math.max(40, Math.min(250, baseRoughByte + (Math.random() - 0.5) * 42));
      rctx.fillStyle = `rgb(${rb},${rb},${rb})`;
      rctx.globalAlpha = 0.35;
      rctx.fillRect(x, -200, w, H + 400);
    }

    // Splinter streaks
    if (stage.splinterLevel > 0.2) {
      const count = Math.floor(stage.splinterLevel * 135);
      ctx.strokeStyle = '#8b6a3c';
      rctx.strokeStyle = 'rgb(245,245,245)';
      for (let i = 0; i < count; i++) {
        const sx = Math.random() * W;
        const sy = Math.random() * H;
        const len = 14 + Math.random() * 38;
        const dx = (Math.random() - 0.5) * 7;
        ctx.globalAlpha = 0.24 + Math.random() * 0.36;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + dx, sy + len);
        ctx.stroke();

        rctx.globalAlpha = 0.55;
        rctx.lineWidth = 1.4;
        rctx.beginPath();
        rctx.moveTo(sx, sy);
        rctx.lineTo(sx + dx, sy + len);
        rctx.stroke();
      }
    }
    ctx.restore();
    rctx.restore();

    // Bamboo horizontal node ridges & glossy skin sheen
    if (stage.bambooNodes) {
      const nodeYs = [0.24, 0.55, 0.82];
      for (const ny of nodeYs) {
        const py = H * ny;
        const ng = ctx.createLinearGradient(0, py - 18, 0, py + 18);
        ng.addColorStop(0, 'rgba(92, 60, 18, 0)');
        ng.addColorStop(0.45, 'rgba(84, 52, 14, 0.55)');
        ng.addColorStop(0.55, 'rgba(245, 224, 165, 0.35)');
        ng.addColorStop(1, 'rgba(92, 60, 18, 0)');
        ctx.fillStyle = ng;
        ctx.fillRect(0, py - 18, W, 36);

        rctx.fillStyle = 'rgb(65,65,65)';
        rctx.fillRect(0, py - 5, W, 10);
      }
    }

    // Damp patches: dark blotches + glossy wet low-roughness regions
    if (stage.dampZones && stage.dampZones.length) {
      for (const dz of stage.dampZones) {
        const py = H * (1 - dz.y / this.H);
        const rx = 74 + Math.random() * 30;
        const ry = (dz.r / this.H) * H * 0.95;
        const g = ctx.createRadialGradient(W * 0.5, py, 10, W * 0.5, py, Math.max(rx, ry));
        g.addColorStop(0, 'rgba(78, 54, 24, 0.52)');
        g.addColorStop(0.58, 'rgba(104, 74, 38, 0.28)');
        g.addColorStop(1, 'rgba(104, 74, 38, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, py - ry, W, ry * 2);

        const rg = rctx.createRadialGradient(W * 0.5, py, 12, W * 0.5, py, Math.max(rx, ry));
        rg.addColorStop(0, 'rgba(42, 42, 42, 0.9)');
        rg.addColorStop(0.7, 'rgba(75, 75, 75, 0.5)');
        rg.addColorStop(1, 'rgba(75, 75, 75, 0)');
        rctx.fillStyle = rg;
        rctx.fillRect(0, py - ry, W, ry * 2);
      }
    }

    // Wood knots + warped rings
    if (stage.knots && stage.knots.length) {
      for (const k of stage.knots) {
        const py = H * (1 - k.y / this.H);
        const px = W * (0.5 + k.x * 1.1);
        for (let ring = 5; ring >= 1; ring--) {
          ctx.beginPath();
          ctx.ellipse(px, py, ring * 5.4, ring * 8.2, 0.1, 0, Math.PI * 2);
          ctx.fillStyle = ring === 1 ? 'rgba(52, 31, 14, 0.92)' : 'rgba(104, 68, 32, 0.25)';
          ctx.fill();
        }
        rctx.beginPath();
        rctx.ellipse(px, py, 12, 18, 0.1, 0, Math.PI * 2);
        rctx.fillStyle = 'rgb(215,215,215)';
        rctx.fill();
      }
    }

    // Pre-cut groove shadow along bottom 30%
    const grooveY = H * (1 - this.PRE_CUT_Y / this.H);
    const grooveX = W * (0.5 + (stage.seamOffset || 0) * 0.9);
    ctx.fillStyle = 'rgba(40, 25, 12, 0.38)';
    ctx.fillRect(grooveX - 1.5, grooveY, 3, H - grooveY);

    const map = new window.THREE.CanvasTexture(c);
    map.colorSpace = window.THREE.SRGBColorSpace;
    const roughnessMap = new window.THREE.CanvasTexture(rc);
    return { map, roughnessMap };
  }

  loadStage(stage) {
    this.stage = stage;
    this.mode = 'play';
    this.crackY = this.PRE_CUT_Y;
    this.brokeSide = 0;
    this.brokeSeg = this.N;
    this.spreadAmount = 0.14;
    this.pullTension = 0;
    this.resistanceTension = 0;
    this.shake = 0;
    this.showcaseTimer = 0;

    if (this.outerMat.map) this.outerMat.map.dispose();
    if (this.outerMat.roughnessMap) this.outerMat.roughnessMap.dispose();

    const tex = this._createMaterialTextures(stage);
    this.outerMat.map = tex.map;
    this.outerMat.roughnessMap = tex.roughnessMap;
    this.outerMat.roughness = 1.0; // modulated by roughnessMap
    this.outerMat.metalness = stage.metalness ?? 0.02;
    this.outerMat.needsUpdate = true;

    this.innerMat.color.set(stage.innerColor || '#f4e7cc');
    this.bridgeMat.color.set(stage.innerColor || '#f2e2be');
    this.chipMat.color.set(stage.chipColor || '#f1e1be');

    this.scene.background = this.bentoTex;

    const preSeg = Math.round((this.PRE_CUT_Y / this.H) * this.N);
    const seamOff = stage.seamOffset || 0;
    for (let i = 0; i <= this.N; i++) {
      this.crackPath[i] = i <= preSeg ? seamOff : 0;
      const roughScale = 0.005 + (stage.splinterLevel || 0) * 0.026;
      this.edgeRoughL[i] = (Math.random() - 0.5) * roughScale;
      this.edgeRoughR[i] = (Math.random() - 0.5) * roughScale;
    }

    this.root.rotation.set(0, 0, stage.tiltAngle || 0);
    this.root.position.set(0, 0, 0);
    this.leftGroup.position.set(0, 0, 0);
    this.leftGroup.rotation.set(0, 0, 0);
    this.rightGroup.position.set(0, 0, 0);
    this.rightGroup.rotation.set(0, 0, 0);

    this.clearBridges();
    for (const s of this.splinters) {
      s.active = false;
      s.mesh.visible = false;
    }

    this.rebuildGeometry();
  }

  clearBridges() {
    for (const b of this.bridges) {
      b.active = false;
      b.mesh.visible = false;
    }
  }

  maybeSpawnBridge(y, x) {
    if (!this.stage) return;
    const chance = 0.14 + (this.stage.splinterLevel || 0) * 0.55 + (this.stage.bambooNodes ? 0.25 : 0);
    if (Math.random() > chance) return;
    for (const b of this.bridges) {
      if (b.active) continue;
      b.active = true;
      b.anchorY = y - 0.04;
      b.anchorX = x;
      b.maxStretch = 0.14 + (this.stage.splinterLevel || 0) * 0.22 + Math.random() * 0.12;
      b.tilt = (Math.random() - 0.5) * 0.45;
      b.mesh.visible = true;
      break;
    }
  }

  emitSplinter(y, x, count = 2, burstBoost = 1) {
    let spawned = 0;
    for (const s of this.splinters) {
      if (s.active) continue;
      s.active = true;
      s.life = 0;
      s.bounces = 0;
      s.maxLife = 0.85 + Math.random() * 0.65;
      s.mesh.visible = true;
      s.mesh.position.set(x, y, this.D * 0.45);
      s.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);

      const dir = Math.random() < 0.5 ? -1 : 1;
      s.vx = dir * (0.7 + Math.random() * 2.1) * burstBoost;
      s.vy = (0.75 + Math.random() * 2.4) * burstBoost;
      s.vz = -(0.4 + Math.random() * 1.4); // kick toward tabletop & camera scatter
      if (Math.random() < 0.4) s.vz = 0.5 + Math.random() * 1.2;

      s.vrx = (Math.random() - 0.5) * 18;
      s.vry = (Math.random() - 0.5) * 18;
      s.vrz = (Math.random() - 0.5) * 18;

      const sc = (0.65 + Math.random() * 0.95) * (0.9 + (this.stage?.splinterLevel || 0) * 0.3);
      s.mesh.scale.set(sc, sc, sc);
      spawned++;
      if (spawned >= count) break;
    }
  }

  getCrackTipScreenPos() {
    if (!this._projVec) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
    const seg = Math.min(this.N, Math.max(0, Math.round((this.crackY / this.H) * this.N)));
    this._projVec.set(this.crackPath[seg] || 0, this.crackY, this.D * 0.5);
    this.root.updateMatrixWorld();
    this._projVec.applyMatrix4(this.root.matrixWorld);
    this._projVec.project(this.camera);
    return {
      x: (this._projVec.x * 0.5 + 0.5) * window.innerWidth,
      y: (-this._projVec.y * 0.5 + 0.5) * window.innerHeight
    };
  }

  bendAt(y) {
    if (this.mode !== 'play' || y >= this.crackY) return 0;
    const d = this.crackY - y;
    return this.spreadAmount * (d * 0.065 + Math.pow(d, 1.45) * 0.024);
  }

  setBroken(side, seg) {
    this.mode = 'fail';
    this.brokeSide = side;
    this.brokeSeg = Math.max(2, Math.min(this.N - 1, seg));
    this.spreadAmount = 0;
    this.showcaseTimer = 0;
    this.clearBridges();
    this.scene.background = this.stage?.bgTheme === 'red' ? this.sunburstRedTex : this.sunburstGreenTex;
    this.camera.position.z = Math.max(this.camera.position.z, 22.0);
    this.emitSplinter((this.brokeSeg / this.N) * this.H, this.crackPath[this.brokeSeg], 20, 1.35);
    this.rebuildGeometry();
  }

  setCleared(isVictory = false) {
    this.mode = isVictory ? 'victory' : 'clear';
    this.spreadAmount = 0;
    this.showcaseTimer = 0;
    this.clearBridges();
    if (isVictory) {
      this.scene.background = this.sunburstGoldTex;
    }
    this.rebuildGeometry();
  }

  rebuildGeometry() {
    const N = this.N;
    const activeSeg = Math.min(N, Math.max(1, Math.floor((this.crackY / this.H) * N)));

    let leftMax = N;
    let rightMax = N;
    if (this.brokeSide === -1) leftMax = this.brokeSeg;
    if (this.brokeSide === 1) rightMax = this.brokeSeg;

    const buildHalf = (side, maxSeg) => {
      const outerPos = [];
      const outerUV = [];
      const innerPos = [];
      const innerUV = [];
      const hz = this.D * 0.5;

      const pushQuad = (arrPos, arrUV, a, b, c, d, ua, ub, uc, ud) => {
        arrPos.push(
          a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
          a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]
        );
        arrUV.push(
          ua[0], ua[1], ub[0], ub[1], uc[0], uc[1],
          ua[0], ua[1], uc[0], uc[1], ud[0], ud[1]
        );
      };

      for (let i = 0; i < maxSeg; i++) {
        const y0 = (i / N) * this.H;
        const y1 = ((i + 1) / N) * this.H;
        const v0 = i / N;
        const v1 = (i + 1) / N;

        const hw0 = this.halfWidthAt(y0);
        const hw1 = this.halfWidthAt(y1);

        const crack0 = i <= activeSeg ? this.crackPath[i] : this.crackPath[activeSeg];
        const crack1 = i + 1 <= activeSeg ? this.crackPath[i + 1] : this.crackPath[activeSeg];

        const isSplit0 = i < activeSeg;
        const isSplit1 = i + 1 <= activeSeg;
        const gap0 = isSplit0 ? 0.008 : 0;
        const gap1 = isSplit1 ? 0.008 : 0;
        const bend0 = this.bendAt(y0);
        const bend1 = this.bendAt(y1);

        let xL0, xR0, xL1, xR1;
        let uL0, uR0, uL1, uR1;

        if (side === -1) {
          xL0 = -hw0;
          xL1 = -hw1;
          const r0 = isSplit0 ? crack0 - gap0 + (i > 36 ? this.edgeRoughL[i] : 0) : crack0;
          const r1 = isSplit1 ? crack1 - gap1 + (i + 1 > 36 ? this.edgeRoughL[i + 1] : 0) : crack1;
          xR0 = Math.max(-hw0 + 0.02, Math.min(hw0 - 0.02, r0));
          xR1 = Math.max(-hw1 + 0.02, Math.min(hw1 - 0.02, r1));
          uL0 = 0;
          uL1 = 0;
          uR0 = (xR0 + hw0) / (2 * hw0);
          uR1 = (xR1 + hw1) / (2 * hw1);
          xL0 -= bend0;
          xR0 -= bend0;
          xL1 -= bend1;
          xR1 -= bend1;
        } else {
          xR0 = hw0;
          xR1 = hw1;
          const l0 = isSplit0 ? crack0 + gap0 + (i > 36 ? this.edgeRoughR[i] : 0) : crack0;
          const l1 = isSplit1 ? crack1 + gap1 + (i + 1 > 36 ? this.edgeRoughR[i + 1] : 0) : crack1;
          xL0 = Math.min(hw0 - 0.02, Math.max(-hw0 + 0.02, l0));
          xL1 = Math.min(hw1 - 0.02, Math.max(-hw1 + 0.02, l1));
          uR0 = 1;
          uR1 = 1;
          uL0 = (xL0 + hw0) / (2 * hw0);
          uL1 = (xL1 + hw1) / (2 * hw1);
          xL0 += bend0;
          xR0 += bend0;
          xL1 += bend1;
          xR1 += bend1;
        }

        pushQuad(
          outerPos, outerUV,
          [xL0, y0, hz], [xR0, y0, hz], [xR1, y1, hz], [xL1, y1, hz],
          [uL0, v0], [uR0, v0], [uR1, v1], [uL1, v1]
        );
        pushQuad(
          outerPos, outerUV,
          [xR0, y0, -hz], [xL0, y0, -hz], [xL1, y1, -hz], [xR1, y1, -hz],
          [uR0, v0], [uL0, v0], [uL1, v1], [uR1, v1]
        );

        if (side === -1) {
          pushQuad(
            outerPos, outerUV,
            [xL0, y0, -hz], [xL0, y0, hz], [xL1, y1, hz], [xL1, y1, -hz],
            [0, v0], [0.2, v0], [0.2, v1], [0, v1]
          );
          pushQuad(
            innerPos, innerUV,
            [xR0, y0, hz], [xR0, y0, -hz], [xR1, y1, -hz], [xR1, y1, hz],
            [0, v0], [1, v0], [1, v1], [0, v1]
          );
        } else {
          pushQuad(
            innerPos, innerUV,
            [xL0, y0, -hz], [xL0, y0, hz], [xL1, y1, hz], [xL1, y1, -hz],
            [0, v0], [1, v0], [1, v1], [0, v1]
          );
          pushQuad(
            outerPos, outerUV,
            [xR0, y0, hz], [xR0, y0, -hz], [xR1, y1, -hz], [xR1, y1, hz],
            [0.8, v0], [1, v0], [1, v1], [0.8, v1]
          );
        }

        if (i === 0) {
          pushQuad(
            outerPos, outerUV,
            [xL0, y0, -hz], [xR0, y0, -hz], [xR0, y0, hz], [xL0, y0, hz],
            [0, 0], [1, 0], [1, 0.1], [0, 0.1]
          );
        }
        if (i === maxSeg - 1) {
          const capArr = maxSeg < N ? innerPos : outerPos;
          const capUV = maxSeg < N ? innerUV : outerUV;
          pushQuad(
            capArr, capUV,
            [xL1, y1, hz], [xR1, y1, hz], [xR1, y1, -hz], [xL1, y1, -hz],
            [0, 0.9], [1, 0.9], [1, 1], [0, 1]
          );
        }
      }

      const mkGeo = (pos, uv) => {
        const g = new window.THREE.BufferGeometry();
        g.setAttribute('position', new window.THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new window.THREE.Float32BufferAttribute(uv, 2));
        g.computeVertexNormals();
        return g;
      };

      return {
        outer: mkGeo(outerPos, outerUV),
        inner: mkGeo(innerPos, innerUV)
      };
    };

    const L = buildHalf(-1, leftMax);
    const R = buildHalf(1, rightMax);

    this.leftOuter.geometry.dispose();
    this.leftInner.geometry.dispose();
    this.rightOuter.geometry.dispose();
    this.rightInner.geometry.dispose();

    this.leftOuter.geometry = L.outer;
    this.leftInner.geometry = L.inner;
    this.rightOuter.geometry = R.outer;
    this.rightInner.geometry = R.inner;
  }

  _updateBridges(dt) {
    for (const b of this.bridges) {
      if (!b.active) continue;
      const distBelowTip = this.crackY - b.anchorY;
      if (distBelowTip < 0) {
        b.mesh.visible = false;
        continue;
      }
      const gapWidth = Math.max(0.02, this.bendAt(b.anchorY) * 2 + 0.016);
      if (gapWidth > b.maxStretch || distBelowTip > 1.35) {
        b.active = false;
        b.mesh.visible = false;
        this.emitSplinter(b.anchorY, b.anchorX, 1, 0.85);
        if (this.callbacks.onFiberSnap) {
          this.callbacks.onFiberSnap(b.anchorY, b.anchorX, Math.min(1, gapWidth * 2.5));
        }
        continue;
      }
      b.mesh.visible = true;
      b.mesh.position.set(b.anchorX, b.anchorY, this.D * 0.25);
      b.mesh.scale.set(gapWidth, 1, 1);
      b.mesh.rotation.z = b.tilt + Math.sin(performance.now() * 0.06) * 0.04;
    }
  }

  update(dt, isPulling, steerNorm) {
    if (this.mode === 'play') {
      const elast = this.stage?.elasticity || 0.35;
      const targetSpread = isPulling
        ? 1.0 + this.resistanceTension * 0.65 * elast
        : 0.14;
      const prevSpread = this.spreadAmount;
      this.spreadAmount += (targetSpread - this.spreadAmount) * Math.min(1, dt * 13);

      this.leftGroup.position.set(0, 0, 0);
      this.leftGroup.rotation.set(0, 0, 0);
      this.rightGroup.position.set(0, 0, 0);
      this.rightGroup.rotation.set(0, 0, 0);
      this.root.rotation.z = (this.stage?.tiltAngle || 0) + steerNorm * 0.018;

      if (Math.abs(this.spreadAmount - prevSpread) > 0.002) {
        this.rebuildGeometry();
      }

      this._updateBridges(dt);

      const camTargetY = Math.max(2.9, Math.min(this.H - 1.5, this.crackY + 0.65));
      const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.09 : 0;
      const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.09 : 0;
      this.shake = Math.max(0, this.shake - dt * 3.8);

      this.camera.position.x += (shakeX - this.camera.position.x) * Math.min(1, dt * 14);
      this.camera.position.y += (camTargetY + shakeY - this.camera.position.y) * Math.min(1, dt * 6.5);
      this.camera.position.z += (8.3 - this.camera.position.z) * Math.min(1, dt * 6);
      this.camera.lookAt(0, this.camera.position.y, 0);
    } else if (this.mode === 'clear') {
      this.showcaseTimer += dt;
      const sep = Math.min(0.45, 0.14 + this.showcaseTimer * 0.48);
      this.leftGroup.position.x += (-sep - this.leftGroup.position.x) * Math.min(1, dt * 7);
      this.rightGroup.position.x += (sep - this.rightGroup.position.x) * Math.min(1, dt * 7);
      this.leftGroup.rotation.z += (0.045 - this.leftGroup.rotation.z) * Math.min(1, dt * 7);
      this.rightGroup.rotation.z += (-0.045 - this.rightGroup.rotation.z) * Math.min(1, dt * 7);

      this.camera.position.y += (5.0 - this.camera.position.y) * Math.min(1, dt * 4);
      this.camera.position.z += (11.5 - this.camera.position.z) * Math.min(1, dt * 4);
      this.camera.lookAt(0, 5.0, 0);
    } else {
      this.showcaseTimer += dt;
      const sway = Math.sin(this.showcaseTimer * 1.4) * 0.05;
      const sep = this.mode === 'victory' ? 0.56 : 0.48;
      const dropY = this.brokeSide === -1 ? -0.25 : 0;
      const dropYR = this.brokeSide === 1 ? -0.25 : 0;
      const k = 1 - Math.exp(-10 * dt);

      this.leftGroup.position.x += (-sep - this.leftGroup.position.x) * k;
      this.leftGroup.position.y += (dropY - this.leftGroup.position.y) * k;
      this.leftGroup.rotation.z += (0.045 + sway * 0.35 - this.leftGroup.rotation.z) * k;
      this.leftGroup.rotation.y = sway + 0.32;
      this.leftGroup.rotation.x = 0.1;

      this.rightGroup.position.x += (sep - this.rightGroup.position.x) * k;
      this.rightGroup.position.y += (dropYR - this.rightGroup.position.y) * k;
      this.rightGroup.rotation.z += (-0.045 - sway * 0.35 - this.rightGroup.rotation.z) * k;
      this.rightGroup.rotation.y = -sway - 0.26;
      this.rightGroup.rotation.x = 0.1;

      this.root.rotation.z += (0 - this.root.rotation.z) * k;
      this.camera.position.x += (0 - this.camera.position.x) * k;
      this.camera.position.y += (5.45 - this.camera.position.y) * k;
      this.camera.position.z += (28.5 - this.camera.position.z) * k;
      this.camera.lookAt(0, 5.45, 0);
    }

    // Debris physics with air drag + tabletop bounce
    for (const s of this.splinters) {
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }

      const drag = Math.pow(0.62, dt);
      s.vx *= drag;
      s.vy -= 8.8 * dt;
      s.vz *= drag;

      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;

      // Tabletop bounce plane at z = TABLE_Z
      if (s.mesh.position.z < this.TABLE_Z && s.vz < 0) {
        s.mesh.position.z = this.TABLE_Z;
        const impact = Math.abs(s.vz);
        s.vz = impact * 0.38;
        s.vx *= 0.72;
        s.vy *= 0.72;
        s.vrx *= 0.6;
        s.vry *= 0.6;
        s.bounces += 1;
        if (s.bounces <= 2 && impact > 0.32 && this.callbacks.onChipBounce) {
          this.callbacks.onChipBounce(s.mesh.position.x, impact);
        }
      }

      s.mesh.rotation.x += s.vrx * dt;
      s.mesh.rotation.y += s.vry * dt;
      s.mesh.rotation.z += s.vrz * dt;
    }

    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

window.ChopstickScene = ChopstickScene;

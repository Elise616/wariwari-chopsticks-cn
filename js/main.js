(async function () {
  await window.__threeLoadPromise;

  const STAGES = window.STAGES;
  const STORAGE_KEY = 'wariwari_cn_stats_v1';

  const dom = {
    gl: document.getElementById('gl'),
    fx: document.getElementById('fx'),
    flash: document.getElementById('flash'),
    sleeve: document.getElementById('sleeve'),
    sleeveOrd: document.getElementById('sleeve-ord'),
    sleeveName: document.getElementById('sleeve-name'),
    timer: document.getElementById('timer'),
    timerStage: document.getElementById('timer-stage'),
    timerSec: document.getElementById('timer-sec'),
    mute: document.getElementById('mute'),
    hint: document.getElementById('hint'),
    sfx: document.getElementById('sfx'),
    result: document.getElementById('result'),
    cap: document.getElementById('cap'),
    ratio: document.getElementById('ratio'),
    recN: document.getElementById('recN'),
    recT: document.getElementById('recT'),
    recF: document.getElementById('recF'),
    newBest: document.getElementById('new-best'),
    statBest: document.getElementById('stat-best'),
    statAcc: document.getElementById('stat-acc'),
    statTotal: document.getElementById('stat-total'),
    again: document.getElementById('again'),
    shareBtn: document.getElementById('shareBtn'),
    viewer: document.getElementById('viewer'),
    vimg: document.getElementById('vimg'),
    saveImg: document.getElementById('saveImg'),
    copyImg: document.getElementById('copyImg'),
    copyToast: document.getElementById('copyToast'),
    vclose: document.getElementById('vclose')
  };

  const audio = new window.ChopstickAudio();
  const haptics = new window.ChopstickHaptics();
  const fx = new window.FxOverlay(dom.fx);
  const shareCard = new window.ShareCard();

  const stats = loadStats();
  if (stats.muted) {
    audio.setMuted(true);
    haptics.setMuted(true);
    dom.mute.setAttribute('aria-pressed', 'true');
    dom.mute.setAttribute('aria-label', '开启音效');
  }

  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
    dom.hint.classList.remove('mouse');
  }

  const state = {
    phase: 'playing', // 'playing' | 'clearing' | 'failed' | 'victory'
    stageIdx: 0,
    clearedCount: 0,
    elapsedTime: 0,
    pulling: false,
    pointerId: null,
    startX: 0,
    steerTarget: 0,
    steerSmooth: 0,
    crackX: 0,
    crackVelX: 0,
    lastSeg: 0,
    initDone: false,
    initAccum: 0,
    hitStop: 0,
    slipPhase: 0,
    wasInSnag: false,
    hitKnots: new Set(),
    brokenKnots: new Set(),
    hintDismissed: false,
    clearTimer: null,
    lastShareInfo: null,
    bestRunRatio: null
  };

  const scene3d = new window.ChopstickScene(dom.gl, {
    onFiberSnap: (y, x, intensity) => {
      const st = STAGES[state.stageIdx];
      const pan = Math.max(-0.6, Math.min(0.6, x * 1.4));
      audio.playFiberSnap(intensity, st?.materialType, pan);
      haptics.fiberTick(intensity, st?.materialType === 'bamboo');
      const pos = scene3d.getCrackTipScreenPos();
      fx.emitSparks(pos.x, pos.y, st?.innerColor || '#fff0c2', 4);
    },
    onChipBounce: (x, impact) => {
      const pan = Math.max(-0.7, Math.min(0.7, x * 0.4));
      audio.playChipTap(pan, impact);
    }
  });

  function loadStats() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return {
          bestCleared: 0,
          bestTime: 0,
          bestDiff: 999,
          bestPairText: '-',
          totalBroken: 0,
          muted: false,
          ...JSON.parse(raw)
        };
      }
    } catch {
      // ignore storage failure
    }
    return {
      bestCleared: 0,
      bestTime: 0,
      bestDiff: 999,
      bestPairText: '-',
      totalBroken: 0,
      muted: false
    };
  }

  function saveStats() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch {
      // ignore
    }
  }

  function triggerFlash() {
    dom.flash.classList.add('on');
    requestAnimationFrame(() => {
      setTimeout(() => dom.flash.classList.remove('on'), 55);
    });
  }

  function showSfx(text, kind = '') {
    dom.sfx.className = '';
    dom.sfx.textContent = text;
    if (kind) dom.sfx.classList.add(kind);
    void dom.sfx.offsetWidth;
    dom.sfx.classList.add('on');
  }

  function startRun() {
    if (state.clearTimer) {
      clearTimeout(state.clearTimer);
      state.clearTimer = null;
    }
    state.stageIdx = 0;
    state.clearedCount = 0;
    state.elapsedTime = 0;
    state.bestRunRatio = null;
    state.hintDismissed = false;
    dom.hint.classList.remove('off');
    fx.clearConfetti();
    fx.clearTransient();
    loadStage(0);
  }

  function loadStage(idx) {
    state.stageIdx = idx;
    state.phase = 'playing';
    state.pulling = false;
    state.pointerId = null;
    state.steerTarget = 0;
    state.steerSmooth = 0;
    state.crackVelX = 0;
    state.initDone = false;
    state.initAccum = 0;
    state.hitStop = 0;
    state.slipPhase = 0;
    state.wasInSnag = false;
    state.hitKnots.clear();
    state.brokenKnots.clear();

    const st = STAGES[idx];
    state.crackX = st.seamOffset || 0;
    state.lastSeg = Math.round((scene3d.PRE_CUT_Y / scene3d.H) * scene3d.N);

    scene3d.loadStage(st);
    fx.setBokehVisible(true);
    fx.setDanger(0);

    dom.sleeveOrd.textContent = st.ord;
    dom.sleeveName.textContent = st.name;
    dom.sleeve.classList.remove('off');

    dom.timerStage.textContent = `${idx + 1}/${STAGES.length}`;
    dom.timerSec.textContent = `${state.elapsedTime.toFixed(1)}秒`;
    dom.timer.classList.remove('off');

    dom.result.className = '';
    dom.newBest.classList.remove('on');
    dom.viewer.classList.remove('on');
  }

  function computeSplitRatio(endSeg) {
    let leftArea = 0;
    let rightArea = 0;
    for (let i = 0; i <= endSeg; i++) {
      const y = (i / scene3d.N) * scene3d.H;
      const hw = scene3d.halfWidthAt(y);
      const c = Math.max(-hw + 0.02, Math.min(hw - 0.02, scene3d.crackPath[i]));
      leftArea += hw + c;
      rightArea += hw - c;
    }
    if (endSeg < scene3d.N) {
      for (let i = endSeg + 1; i <= scene3d.N; i++) {
        const y = (i / scene3d.N) * scene3d.H;
        const hw = scene3d.halfWidthAt(y);
        if (scene3d.brokeSide === -1) {
          rightArea += hw * 2;
        } else {
          leftArea += hw * 2;
        }
      }
    }
    const total = leftArea + rightArea || 1;
    const leftPct = (leftArea / total) * 100;
    const rightPct = 100 - leftPct;
    return {
      leftPct,
      rightPct,
      diff: Math.abs(leftPct - 50)
    };
  }

  function getAccuracyTier(diff) {
    if (diff <= 1.2) return 0;
    if (diff <= 4.0) return 1;
    if (diff <= 10.0) return 2;
    return 3;
  }

  function handleStageClear() {
    state.phase = 'clearing';
    state.pulling = false;
    state.hitStop = 0.04;
    fx.setDanger(0);

    const st = STAGES[state.stageIdx];
    const ratio = computeSplitRatio(scene3d.N);
    const tier = getAccuracyTier(ratio.diff);

    state.clearedCount += 1;
    stats.totalBroken += 1;

    if (ratio.diff < stats.bestDiff) {
      stats.bestDiff = ratio.diff;
      stats.bestPairText = `${ratio.leftPct.toFixed(1)}:${ratio.rightPct.toFixed(1)}`;
    }
    if (!state.bestRunRatio || ratio.diff < state.bestRunRatio.diff) {
      state.bestRunRatio = ratio;
    }
    saveStats();

    const tipPos = scene3d.getCrackTipScreenPos();
    fx.emitRing(tipPos.x, tipPos.y, tier === 0 ? 'rgba(242, 193, 78, 0.9)' : 'rgba(247, 241, 227, 0.85)', 86);
    fx.emitSparks(tipPos.x, tipPos.y, st.innerColor || '#fff2c4', 14);
    fx.emitDust(tipPos.x, tipPos.y, st.dustColor, 14, 72);
    scene3d.emitSplinter(scene3d.H * 0.97, state.crackX, 8, 1.15);

    triggerFlash();
    fx.burstConfetti(tier === 0 ? 105 : 70);
    audio.playClear(tier, st.materialType);
    haptics.clear(tier);

    const sfxWords = tier === 0 ? '绝了！' : tier === 1 ? '啪！' : '爽！';
    showSfx(sfxWords, tier === 0 ? 'good' : '');

    const ratioText = `${ratio.leftPct.toFixed(1)}% : ${ratio.rightPct.toFixed(1)}%`;

    if (state.stageIdx >= STAGES.length - 1) {
      scene3d.setCleared(true);
      state.clearTimer = setTimeout(() => showEndScreen(true, st, ratioText), 950);
    } else {
      scene3d.setCleared(false);
      dom.ratio.dataset.tier = String(tier);
      dom.ratio.textContent = ratioText;
      dom.recN.textContent = `${st.ord} 突破！`;
      dom.result.className = 'clear on';

      state.clearTimer = setTimeout(() => {
        loadStage(state.stageIdx + 1);
      }, 1450);
    }
  }

  function handleSnap(side, seg) {
    state.phase = 'failed';
    state.pulling = false;
    state.hitStop = 0.045;
    fx.setDanger(0);

    const st = STAGES[state.stageIdx];
    const tipPos = scene3d.getCrackTipScreenPos();
    fx.emitRing(tipPos.x, tipPos.y, 'rgba(214, 59, 36, 0.85)', 92);
    fx.emitSparks(tipPos.x, tipPos.y, '#ff9a80', 18);
    fx.emitDust(tipPos.x, tipPos.y, st.dustColor, 16, 85);

    scene3d.setBroken(side, seg);
    const ratio = computeSplitRatio(seg);
    const ratioText = `${ratio.leftPct.toFixed(1)}% : ${ratio.rightPct.toFixed(1)}%`;

    triggerFlash();
    audio.playSnap();
    haptics.snap();
    showSfx('咔嚓！', 'bad');

    showEndScreen(false, st, ratioText);
  }

  function showEndScreen(isVictory, st, ratioText) {
    state.phase = isVictory ? 'victory' : 'failed';
    fx.setBokehVisible(false);

    dom.sleeve.classList.add('off');
    dom.timer.classList.add('off');
    dom.hint.classList.add('off');

    const cleared = state.clearedCount;
    const avg = cleared > 0 ? (state.elapsedTime / cleared).toFixed(1) : '0.0';
    const isNewBest =
      cleared > stats.bestCleared ||
      (cleared === stats.bestCleared && cleared > 0 && state.elapsedTime < stats.bestTime);

    if (isNewBest) {
      stats.bestCleared = cleared;
      stats.bestTime = state.elapsedTime;
      saveStats();
    }

    if (isVictory) {
      audio.playVictory();
      fx.burstConfetti(130);
    }

    const caption = isVictory ? '全七双完美制霸！' : st.failMsg;
    const headline = isVictory ? '全7双制霸' : `${cleared} / ${STAGES.length}`;
    const timeText = cleared > 0
      ? `用时 ${state.elapsedTime.toFixed(1)}秒  均速 ${avg}秒/双`
      : `用时 ${state.elapsedTime.toFixed(1)}秒`;
    const detailText = isVictory
      ? `终局精度  ${st.name}  ${ratioText}`
      : `${st.ord}  ${st.name}  ${ratioText}`;

    dom.cap.textContent = caption;
    dom.recN.textContent = headline;
    dom.recT.textContent = timeText;
    dom.recF.textContent = detailText;

    dom.newBest.classList.toggle('on', isNewBest);
    dom.statBest.textContent = `${stats.bestCleared}/${STAGES.length} ${stats.bestTime.toFixed(1)}秒`;
    dom.statAcc.textContent = stats.bestPairText || '-';
    dom.statTotal.textContent = `${stats.totalBroken}双`;

    state.lastShareInfo = {
      isVictory,
      caption,
      headline,
      timeText,
      detailText
    };

    dom.result.className = isVictory ? 'done on' : 'fail on';
  }

  dom.gl.addEventListener('pointerdown', (e) => {
    if (state.phase !== 'playing') return;
    audio.ensureContext();
    state.pulling = true;
    state.pointerId = e.pointerId;
    state.startX = e.clientX;
    state.steerTarget = 0;

    if (!state.hintDismissed) {
      state.hintDismissed = true;
      dom.hint.classList.add('off');
    }

    if (dom.gl.setPointerCapture) {
      try {
        dom.gl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!state.pulling || e.pointerId !== state.pointerId) return;
    const dx = e.clientX - state.startX;
    const maxDrag = Math.min(160, window.innerWidth * 0.28);
    state.steerTarget = Math.max(-1, Math.min(1, dx / Math.max(70, maxDrag)));
  });

  function stopPull(e) {
    if (e.pointerId !== undefined && state.pointerId !== null && e.pointerId !== state.pointerId) return;
    state.pulling = false;
    state.pointerId = null;
    state.steerTarget = 0;
  }

  window.addEventListener('pointerup', stopPull);
  window.addEventListener('pointercancel', stopPull);

  dom.mute.addEventListener('click', () => {
    audio.ensureContext();
    const nextMuted = !audio.muted;
    audio.setMuted(nextMuted);
    haptics.setMuted(nextMuted);
    stats.muted = nextMuted;
    saveStats();
    dom.mute.setAttribute('aria-pressed', nextMuted ? 'true' : 'false');
    dom.mute.setAttribute('aria-label', nextMuted ? '开启音效' : '关闭音效');
    if (!nextMuted) audio.playClick();
  });

  dom.again.addEventListener('click', () => {
    audio.ensureContext();
    audio.playClick();
    startRun();
  });

  dom.shareBtn.addEventListener('click', async () => {
    audio.ensureContext();
    audio.playClick();
    if (!state.lastShareInfo) return;
    dom.copyToast.textContent = '';
    const url = await shareCard.generate(dom.gl, state.lastShareInfo);
    dom.vimg.src = url;
    dom.viewer.classList.add('on');
  });

  dom.saveImg.addEventListener('click', () => {
    audio.playClick();
    shareCard.download();
  });

  dom.copyImg.addEventListener('click', async () => {
    audio.playClick();
    const ok = await shareCard.copyToClipboard();
    dom.copyToast.textContent = ok ? '已复制战绩图到剪贴板！' : '当前浏览器不支持直接复制，请点击“保存图片”';
  });

  dom.vclose.addEventListener('click', () => {
    audio.playClick();
    dom.viewer.classList.remove('on');
  });

  dom.viewer.addEventListener('click', (e) => {
    if (e.target === dom.viewer) {
      dom.viewer.classList.remove('on');
    }
  });

  window.addEventListener('resize', () => {
    scene3d.resize();
    fx.resize();
  });

  let prevTime = performance.now();

  function stepCrackPhysics(dt) {
    const st = STAGES[state.stageIdx];
    state.elapsedTime += dt;
    dom.timerSec.textContent = `${state.elapsedTime.toFixed(1)}秒`;

    state.steerSmooth += (state.steerTarget - state.steerSmooth) * Math.min(1, dt * 14);

    // Phase 1: Initial seam yield resistance before crack starts propagating
    if (!state.initDone) {
      state.initAccum += dt;
      const ratio = Math.min(1, state.initAccum / st.initResistance);
      scene3d.pullTension = 0.25 + ratio * 0.65;
      scene3d.resistanceTension = ratio * 0.95;
      audio.updatePull(dt, 0.22 + ratio * 0.3, {
        materialType: st.materialType,
        crackX: state.crackX,
        resistance: ratio,
        damp: st.materialType === 'damp' ? 0.5 : 0,
        splinter: st.splinterLevel,
        knot: 0,
        stress: 0.25
      });

      if (state.initAccum >= st.initResistance) {
        state.initDone = true;
        audio.playInitiationPop(st.materialType);
        haptics.initiation();
        scene3d.shake = Math.max(scene3d.shake, 0.42);
        scene3d.emitSplinter(scene3d.crackY, state.crackX, 5, 1.05);
        const pos = scene3d.getCrackTipScreenPos();
        fx.emitSparks(pos.x, pos.y, st.innerColor, 7);
        fx.emitDust(pos.x, pos.y, st.dustColor, 8, 52);
      }
      return;
    }

    // Damp zones
    let dampFactor = 0;
    let dampPull = 0;
    for (const dz of st.dampZones) {
      const dist = Math.abs(scene3d.crackY - dz.y);
      if (dist < dz.r) {
        const w = 1 - dist / dz.r;
        dampFactor = Math.max(dampFactor, w * (1 - dz.drag));
        dampPull += w * dz.pull;
      }
    }

    // Wood knots: buildup resistance wall before knot -> crisp breakthrough punch
    let knotKick = 0;
    let nearKnot = 0;
    let knotWall = 0;
    for (let kIdx = 0; kIdx < st.knots.length; kIdx++) {
      const k = st.knots[kIdx];
      const dyKnot = k.y - scene3d.crackY;
      const dist = Math.abs(dyKnot);
      if (dyKnot > 0 && dyKnot < k.r * 1.15) {
        knotWall = Math.max(knotWall, (1 - dyKnot / (k.r * 1.15)) * 0.65);
      }
      if (dist < k.r) {
        nearKnot = 1;
        knotKick += k.kick * (1 - dist / k.r);
        if (!state.hitKnots.has(kIdx)) {
          state.hitKnots.add(kIdx);
          audio.playKnotHit();
          scene3d.shake = 0.65;
        }
        if (dyKnot <= 0 && !state.brokenKnots.has(kIdx)) {
          state.brokenKnots.add(kIdx);
          state.hitStop = 0.035;
          audio.playKnotBreak();
          haptics.knotBreak();
          scene3d.shake = 1.05;
          scene3d.emitSplinter(scene3d.crackY, state.crackX, 9, 1.3);
          const pos = scene3d.getCrackTipScreenPos();
          fx.emitRing(pos.x, pos.y, 'rgba(247, 241, 227, 0.72)', 58);
          fx.emitSparks(pos.x, pos.y, st.innerColor, 10);
          fx.emitDust(pos.x, pos.y, st.dustColor, 12, 68);
        }
      }
    }

    // Stick-slip organic resistance rhythm
    state.slipPhase += dt * (st.stickSlipFreq || 8.0);
    const wave = Math.sin(state.slipPhase) * 0.55 + Math.sin(state.slipPhase * 2.3 + 1.1) * 0.45;
    const inSnag = wave > 0.35;
    const snagResistance = inSnag ? (wave - 0.35) * (st.stickSlipAmp || 0.2) * 1.5 : 0;

    if (state.wasInSnag && !inSnag) {
      // Snag just yielded! Crisp fiber-snap release surge
      const pan = Math.max(-0.5, Math.min(0.5, state.crackX * 1.2));
      audio.playFiberSnap(0.45 + st.splinterLevel * 0.4, st.materialType, pan);
      haptics.fiberTick(0.35 + st.splinterLevel * 0.45, st.materialType === 'bamboo');
      const pos = scene3d.getCrackTipScreenPos();
      fx.emitDust(pos.x, pos.y, st.dustColor, 4, 34);
    }
    state.wasInSnag = inSnag;

    // Cross-grain drag when fighting diagonal wood fibers
    const crossDrag = Math.abs(state.steerSmooth) * (st.crossGrainDrag || 0.1) * 0.4;
    const totalResistance = Math.min(0.92, snagResistance + knotWall + dampFactor * 0.38 + crossDrag);
    scene3d.resistanceTension += (totalResistance - scene3d.resistanceTension) * Math.min(1, dt * 16);

    const speedMult = Math.max(0.28, 1 - totalResistance * 0.72) * (inSnag ? 0.78 : 1.12);
    const prevY = scene3d.crackY;
    scene3d.crackY = Math.min(scene3d.H, scene3d.crackY + st.speed * speedMult * dt);
    const dy = scene3d.crackY - prevY;

    const wander = Math.sin(scene3d.crackY * st.wanderFreq + state.stageIdx * 1.7) * st.wanderAmp;
    const jitter = (Math.random() - 0.5) * (0.12 + st.splinterLevel * 0.48);
    const playerForce = state.steerSmooth * st.steerGain;
    const totalLateralVel = playerForce + st.grainBias + wander + dampPull + knotKick + jitter;

    state.crackVelX += (totalLateralVel - state.crackVelX) * Math.min(1, dt * 10);
    state.crackX += state.crackVelX * dy * 0.28;

    const newSeg = Math.min(scene3d.N, Math.floor((scene3d.crackY / scene3d.H) * scene3d.N));
    let broke = 0;
    let brokeSeg = newSeg;

    for (let s = state.lastSeg + 1; s <= newSeg; s++) {
      const t = (s - state.lastSeg) / Math.max(1, newSeg - state.lastSeg);
      const prevX = scene3d.crackPath[state.lastSeg] ?? state.crackX;
      const interpX = prevX + (state.crackX - prevX) * t;
      scene3d.crackPath[s] = interpX;

      const y = (s / scene3d.N) * scene3d.H;
      const hw = scene3d.halfWidthAt(y);
      const limit = hw * 0.86;
      if (interpX <= -limit && s < scene3d.N - 3) {
        broke = -1;
        brokeSeg = s;
        break;
      }
      if (interpX >= limit && s < scene3d.N - 3) {
        broke = 1;
        brokeSeg = s;
        break;
      }
    }

    if (newSeg > state.lastSeg) {
      state.lastSeg = newSeg;
      scene3d.rebuildGeometry();
      scene3d.maybeSpawnBridge(scene3d.crackY, state.crackX);

      if (Math.random() < 0.28 + st.splinterLevel * 0.52) {
        scene3d.emitSplinter(scene3d.crackY, state.crackX, st.splinterLevel > 0.5 ? 2 : 1, 1.0);
      }
      if (Math.random() < 0.45) {
        const pos = scene3d.getCrackTipScreenPos();
        fx.emitDust(pos.x, pos.y, st.dustColor, 2, 26);
      }
    }

    const hwNow = scene3d.halfWidthAt(scene3d.crackY);
    const stress = Math.min(1, Math.abs(state.crackX) / (hwNow * 0.85));
    scene3d.pullTension = Math.min(1, 0.3 + stress * 0.7);

    if (stress > 0.72) {
      const dangerNorm = (stress - 0.72) / 0.28;
      fx.setDanger(dangerNorm);
      scene3d.shake = Math.max(scene3d.shake, dangerNorm * 0.9);
      haptics.tensionWarn();
    } else {
      fx.setDanger(0);
    }

    audio.updatePull(dt, speedMult, {
      materialType: st.materialType,
      crackX: state.crackX,
      resistance: totalResistance,
      damp: dampFactor,
      splinter: st.splinterLevel,
      knot: nearKnot,
      stress
    });

    if (broke !== 0) {
      handleSnap(broke, brokeSeg);
      return;
    }

    if (scene3d.crackY >= scene3d.H * 0.985) {
      scene3d.crackY = scene3d.H;
      handleStageClear();
    }
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    if (state.hitStop > 0) {
      state.hitStop = Math.max(0, state.hitStop - dt);
      scene3d.update(dt * 0.15, state.pulling, state.steerSmooth);
      fx.update(dt);
      requestAnimationFrame(tick);
      return;
    }

    if (state.phase === 'playing' && state.pulling) {
      stepCrackPhysics(dt);
    } else if (state.phase === 'playing') {
      state.steerSmooth += (0 - state.steerSmooth) * Math.min(1, dt * 8);
      scene3d.pullTension *= Math.pow(0.05, dt);
      scene3d.resistanceTension *= Math.pow(0.04, dt);
      fx.setDanger(Math.max(0, fx.danger - dt * 3));
    }

    scene3d.update(dt, state.pulling, state.steerSmooth);
    fx.update(dt);

    requestAnimationFrame(tick);
  }

  startRun();
  requestAnimationFrame(tick);
})();

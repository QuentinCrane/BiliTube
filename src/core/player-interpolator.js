(function init(root, factory) {
  const engineMod = root && root.BiliTubeVfiEngine || (typeof require === 'function' ? require('./vfi-engine.js') : null);
  const api = factory(engineMod);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubePlayerInterpolator = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createPlayerInterpolatorModule(VfiEngine) {
  'use strict';

  const STANDARD_SOURCE_FPS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60, 120];
  const STANDARD_DISPLAY_FPS = [60, 75, 90, 120, 144, 165, 240];
  const SCALE_TIERS = [0.75, 0.5, 0.35, 0.25, 0.2, 0.15];
  const FRAMETIME_BUFFER_SIZE = 15;
  const FRAMETIME_RESET_MULTIPLIER = 6;
  const BASE_FRAMERATE_THRESHOLD = 10;
  const MEDIA_EVENTS = [
    'loadedmetadata', 'loadeddata', 'playing', 'pause', 'seeking', 'seeked',
    'emptied', 'waiting', 'ended', 'error', 'resize', 'ratechange',
    'enterpictureinpicture', 'leavepictureinpicture',
  ];

  const T = (key, fallback, substitutions) => {
    const i18n = typeof globalThis !== 'undefined' && globalThis.BiliTubeI18n;
    return i18n && typeof i18n.t === 'function' ? i18n.t(key, fallback, substitutions) : fallback;
  };

  function median(values) {
    if (!values.length) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  }

  function estimateSourceFps(mediaDeltasSec) {
    const valid = (mediaDeltasSec || []).filter(d => Number.isFinite(d) && d > 0.004 && d < 0.25);
    if (valid.length < 3) return 0;
    const medDelta = median(valid);
    const rawFps = 1 / medDelta;
    let best = null;
    let bestDiff = Infinity;
    for (const std of STANDARD_SOURCE_FPS) {
      const diff = Math.abs(rawFps - std);
      if (diff <= std * 0.035 && diff < bestDiff) {
        best = std;
        bestDiff = diff;
      }
    }
    return best != null ? best : Math.round(rawFps * 100) / 100;
  }

  function snapDisplayFps(rafDeltasMs) {
    const valid = (rafDeltasMs || []).filter(d => Number.isFinite(d) && d >= 2 && d <= 40);
    if (valid.length < 4) return 60;
    const medMs = median(valid);
    const rawHz = 1000 / medMs;
    let best = null;
    let bestDiff = Infinity;
    for (const std of STANDARD_DISPLAY_FPS) {
      const diff = Math.abs(rawHz - std);
      if (diff <= std * 0.06 && diff < bestDiff) {
        best = std;
        bestDiff = diff;
      }
    }
    return best != null ? best : Math.max(30, Math.round(rawHz));
  }

  function shouldResetFrametimeBuffer(dtSec, deltasSec) {
    if (!Array.isArray(deltasSec) || deltasSec.length === 0 || !Number.isFinite(dtSec) || dtSec <= 0) return false;
    let sum = 0;
    for (let i = 0; i < deltasSec.length; i += 1) sum += deltasSec[i];
    const avg = sum / deltasSec.length;
    return avg > 0 && (dtSec > avg * FRAMETIME_RESET_MULTIPLIER || avg > dtSec * FRAMETIME_RESET_MULTIPLIER);
  }

  function resolveTargetFps({ mode = 'auto', targetFps = 60, sourceFps = 0, displayFps = 60 } = {}) {
    if (!Number.isFinite(sourceFps) || sourceFps < BASE_FRAMERATE_THRESHOLD) return 0;
    const disp = Math.max(30, Number(displayFps) || 60);
    if (mode === 'fixed') {
      const custom = Math.max(30, Math.min(240, Math.round(Number(targetFps) || 60)));
      const capped = Math.min(disp, custom);
      return sourceFps < capped - 2 ? capped : 0;
    }
    if (mode === '2x' || mode === '3x' || mode === '4x') {
      const mult = mode === '4x' ? 4 : mode === '3x' ? 3 : 2;
      return sourceFps < disp - 3 ? Math.min(disp, Math.round(sourceFps * mult)) : 0;
    }
    if (mode === '60') {
      const capped = Math.min(disp, 60);
      return sourceFps < capped - 2 ? capped : 0;
    }
    // 'auto': fill up to display refresh rate when source is lower than monitor Hz
    return sourceFps < disp - 3 ? disp : 0;
  }

  function shouldInterpolate({
    enabled = false,
    hasModel = false,
    webgpuSupported = false,
    hidden = false,
    inView = true,
    paused = true,
    ended = false,
    waiting = false,
    seeking = false,
    inPiP = false,
    drmBlocked = false,
    sourceFps = 0,
    targetFps = 0,
  } = {}) {
    return Boolean(
      enabled &&
      hasModel &&
      webgpuSupported &&
      !hidden &&
      inView &&
      !paused &&
      !ended &&
      !waiting &&
      !seeking &&
      !inPiP &&
      !drmBlocked &&
      sourceFps > 0 &&
      targetFps > 0
    );
  }

  function resolveAutoFlowScale({ videoWidth = 1920, videoHeight = 1080, setting = 'auto' } = {}) {
    if (setting && setting !== 'auto') {
      const n = Number(setting);
      if (Number.isFinite(n) && n > 0 && n <= 1) return n;
    }
    const maxEdge = Math.max(Number(videoWidth) || 0, Number(videoHeight) || 0);
    if (maxEdge >= 3200) return 0.25;
    if (maxEdge >= 2300) return 0.35;
    if (maxEdge >= 1600) return 0.5;
    return 0.75;
  }

  function stepDownFlowScale(currentScale) {
    for (const tier of SCALE_TIERS) {
      if (tier < currentScale - 0.01) return tier;
    }
    return currentScale;
  }

  function classifyFrameDelta({ mad = 0, animeMode = false, sceneCutThreshold = 0.16, animeDupThreshold = 0.0035 } = {}) {
    return {
      sceneCut: mad > sceneCutThreshold,
      duplicate: Boolean(animeMode && mad < animeDupThreshold),
    };
  }

  function decodeBase64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  function requestCachedModelBuffer() {
    return new Promise((resolve) => {
      if (typeof chrome === 'undefined' || !chrome.runtime || typeof chrome.runtime.connect !== 'function') {
        resolve({ status: 'unavailable' });
        return;
      }
      let settled = false;
      const done = (result) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      try {
        const port = chrome.runtime.connect({ name: 'bilitube-vfi-model' });
        let totalBytes = 0;
        let expectedChunks = 0;
        let receivedChunks = 0;
        let combined = null;
        let writeOffset = 0;
        const chunkMap = new Map();

        port.onMessage.addListener((msg) => {
          if (!msg) return;
          if (msg.type === 'missing') {
            try { port.disconnect(); } catch {}
            done({ status: 'missing' });
            return;
          }
          if (msg.type === 'error') {
            try { port.disconnect(); } catch {}
            done({ status: 'error', error: msg.error || 'Model load failed' });
            return;
          }
          if (msg.type === 'meta') {
            totalBytes = Number(msg.totalBytes) || 0;
            expectedChunks = Number(msg.chunkCount) || 0;
            combined = new Uint8Array(totalBytes);
            return;
          }
          if (msg.type === 'chunk') {
            const bytes = decodeBase64ToBytes(msg.data || '');
            chunkMap.set(msg.index, bytes);
            receivedChunks += 1;
            return;
          }
          if (msg.type === 'done') {
            try { port.disconnect(); } catch {}
            if (!combined || receivedChunks !== expectedChunks) {
              done({ status: 'error', error: 'Incomplete model transfer' });
              return;
            }
            for (let i = 0; i < expectedChunks; i += 1) {
              const part = chunkMap.get(i);
              if (!part) { done({ status: 'error', error: 'Missing model chunk' }); return; }
              combined.set(part, writeOffset);
              writeOffset += part.byteLength;
            }
            done({ status: 'ready', buffer: combined.buffer });
          }
        });
        port.onDisconnect.addListener(() => {
          if (!settled) done({ status: 'error', error: chrome.runtime.lastError?.message || 'Disconnected' });
        });
      } catch (error) {
        done({ status: 'error', error: String(error?.message || error) });
      }
    });
  }

  function objectOffset(value, freeX, freeY) {
    const parts = String(value || '50% 50%').trim().split(/\s+/);
    const resolve = (raw, free) => {
      const token = String(raw || '').toLowerCase();
      if (token === 'left' || token === 'top') return 0;
      if (token === 'right' || token === 'bottom') return free;
      if (token === 'center') return free / 2;
      const number = parseFloat(token);
      if (!Number.isFinite(number)) return free / 2;
      if (token.endsWith('%')) return free * number / 100;
      if (token.endsWith('px')) return number;
      return free / 2;
    };
    return [resolve(parts[0], freeX), resolve(parts[1], freeY)];
  }

  function createController(doc = document, { loadModel = requestCachedModelBuffer } = {}) {
    const view = doc.defaultView || globalThis;
    let host = null, wrap = null, perch = null, video = null;
    let canvas = null, hudEl = null;
    let mutationObserver = null, resizeObserver = null, intersectionObserver = null;
    let config = { enabled: false, mode: 'auto', targetFps: 60, scale: 'auto', animeMode: false, showHud: true };
    let engine = null, modelPromise = null, modelBuffer = null, modelStatus = 'idle';
    let failure = '';
    let waiting = false, seeking = false, drmBlocked = false, inView = true, inPiP = false;
    let rvfcId = null, rvfcVideo = null, rafId = null, loopGen = 0;
    let activeScale = 0.5, hasCapacityLimit = false;
    let geometryDirty = true, lastGeoIntrinsicW = 0, lastGeoIntrinsicH = 0, lastCssGeo = '';
    let canvasVisible = false;

    function setWrapActive(isActive) {
      if (!wrap) return;
      const hasClass = wrap.classList.contains('bt-player-vfi-active');
      if (isActive && !hasClass) wrap.classList.add('bt-player-vfi-active');
      else if (!isActive && hasClass) wrap.classList.remove('bt-player-vfi-active');
    }

    function showCanvas() {
      if (!canvas || canvasVisible) return;
      canvas.style.display = 'block';
      canvasVisible = true;
      setWrapActive(true);
    }

    function hideCanvas() {
      if (!canvasVisible) return;
      canvas.style.display = 'none';
      canvasVisible = false;
      setWrapActive(false);
    }

    function paintGeometry() {
      if (!video || !wrap || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
      const box = video.getBoundingClientRect();
      const wrapBox = wrap.getBoundingClientRect();
      if (box.width < 2 || box.height < 2 || wrapBox.width < 2 || wrapBox.height < 2) return null;
      const style = view.getComputedStyle(video);
      const fit = style.objectFit;
      const iw = video.videoWidth;
      const ih = video.videoHeight;
      let width = box.width, height = box.height;
      if (fit === 'contain' || fit === 'scale-down') {
        const scale = Math.min(box.width / iw, box.height / ih);
        const limit = fit === 'scale-down' ? Math.min(1, scale) : scale;
        width = iw * limit;
        height = ih * limit;
      } else if (fit === 'none') {
        width = iw;
        height = ih;
      }
      const [offX, offY] = objectOffset(style.objectPosition, box.width - width, box.height - height);
      return {
        left: box.left - wrapBox.left + offX,
        top: box.top - wrapBox.top + offY,
        width,
        height,
      };
    }

    function syncCanvasGeometry(force = false) {
      if (!canvas || !video) return;
      const iw = video.videoWidth || 0;
      const ih = video.videoHeight || 0;
      if (!force && !geometryDirty && iw === lastGeoIntrinsicW && ih === lastGeoIntrinsicH) return;
      const geo = paintGeometry();
      if (!geo) return;
      geometryDirty = false;
      lastGeoIntrinsicW = iw;
      lastGeoIntrinsicH = ih;
      const leftPx = `${Math.round(geo.left * 100) / 100}px`;
      const topPx = `${Math.round(geo.top * 100) / 100}px`;
      const widthPx = `${Math.round(geo.width * 100) / 100}px`;
      const heightPx = `${Math.round(geo.height * 100) / 100}px`;
      const nextSig = `${leftPx}|${topPx}|${widthPx}|${heightPx}`;
      if (nextSig !== lastCssGeo) {
        lastCssGeo = nextSig;
        canvas.style.left = leftPx;
        canvas.style.top = topPx;
        canvas.style.width = widthPx;
        canvas.style.height = heightPx;
      }
    }

    function updateHud(text) {
      if (!config.enabled || !config.showHud || !wrap) {
        if (hudEl) { hudEl.remove(); hudEl = null; }
        return;
      }
      if (!hudEl) {
        hudEl = doc.createElement('div');
        hudEl.className = 'bt-player-vfi-hud';
        hudEl.dataset.btOwned = 'true';
        hudEl.setAttribute('aria-hidden', 'true');
        wrap.append(hudEl);
      } else if (hudEl.parentElement !== wrap) {
        wrap.append(hudEl);
      }
      if (text && hudEl.textContent !== text) hudEl.textContent = text;
    }

    function stopLoops() {
      loopGen += 1;
      if (rvfcId != null && rvfcVideo && typeof rvfcVideo.cancelVideoFrameCallback === 'function') {
        try { rvfcVideo.cancelVideoFrameCallback(rvfcId); } catch {}
      }
      if (rafId != null && typeof view.cancelAnimationFrame === 'function') {
        view.cancelAnimationFrame(rafId);
      }
      rvfcId = null;
      rvfcVideo = null;
      rafId = null;
    }

    function removeOverlay({ keepHud = false } = {}) {
      stopLoops();
      hideCanvas();
      if (engine) {
        try { engine.destroy(); } catch {}
        engine = null;
      }
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
        canvas.remove();
        canvas = null;
      }
      lastCssGeo = '';
      geometryDirty = true;
      if (!keepHud && hudEl) {
        hudEl.remove();
        hudEl = null;
      }
    }

    function ensureModelLoaded() {
      if (modelStatus !== 'idle') return;
      modelStatus = 'loading';
      const request = Promise.resolve().then(loadModel);
      modelPromise = request;
      request.then((res) => {
        if (modelPromise !== request) return;
        modelPromise = null;
        modelBuffer = res.status === 'ready' ? res.buffer : null;
        modelStatus = modelBuffer ? 'ready' : (res.status === 'missing' ? 'missing' : 'error');
        update();
      }, () => {
        if (modelPromise !== request) return;
        modelPromise = null;
        modelStatus = 'error';
        update();
      });
    }

    function canPlay() {
      return !doc.hidden && inView && video.readyState >= 2 && video.videoWidth && video.videoHeight
        && !video.paused && !video.ended && !video.seeking && !waiting && !seeking && !inPiP;
    }

    function fail(error, message, key = 'vfi_hud_gpu_error') {
      failure = T(key, message);
      removeOverlay({ keepHud: true });
      updateHud(failure);
      view.console?.warn?.('[BiliTube VFI]', error);
    }

    function startLoops() {
      if (!video || !engine || !canvas || rafId != null || rvfcId != null) return;
      const gen = loopGen;
      const sourceDeltas = [], rafDeltas = [];
      let lastMediaTime = null, sourceFps = 0, lastRafMs = null;
      let displayFps = 60, displayReady = false;
      let targetFps = 0, outputFraction = 0.5;
      let standbyFrames = 0;
      const pairs = [];
      const recentPairs = [];
      let consecutiveMisses = 0;
      let presented = 0, lastHudMs = view.performance.now();

      function clock() {
        return view.performance.now();
      }

      function scheduleInference(now) {
        if (engine.isBusy()) return;
        const pair = pairs.find(item => item.capture.canInterpolate && !item.pending && item.next <= item.samples);
        if (!pair) return;
        const t = pair.next / (pair.samples + 1);
        const due = pair.start + t * pair.interval;
        if (now >= pair.end - pair.displayInterval * 0.3) return;
        // Measure the first sample even on a slow GPU so auto mode can choose a smaller scale.
        if (pair.next > 1 && now + engine.getLastGpuMs() > due + pair.displayInterval * 0.4) {
          pair.next += 1;
          return;
        }
        if (engine.renderInterpolated(pair.capture, t)) {
          pair.pending = { due };
          pair.next += 1;
        }
      }

      function finishPair(pair) {
        engine.releasePair(pair.capture);
        if (!pair.samples || !pair.capture.canInterpolate) return true;
        const succeeded = pair.inferred > 0;
        consecutiveMisses = succeeded ? 0 : consecutiveMisses + 1;
        recentPairs.push(succeeded);
        if (recentPairs.length > 30) recentPairs.shift();
        const successes = recentPairs.filter(Boolean).length;
        const lowerScale = stepDownFlowScale(activeScale);
        if (config.scale === 'auto' && lowerScale < activeScale &&
            (consecutiveMisses >= 8 || (recentPairs.length === 30 && successes < 20))) {
          activeScale = lowerScale;
          consecutiveMisses = 0;
          recentPairs.length = 0;
          return true;
        }
        if (consecutiveMisses < 18 && (recentPairs.length < 30 || successes >= 8)) return true;
        hasCapacityLimit = true;
        removeOverlay({ keepHud: true });
        update();
        return false;
      }

      function onVideoFrame(nowMs, metadata) {
        if (gen !== loopGen) return;
        rvfcId = null;
        try {
          const mediaTime = metadata.mediaTime;
          if (Number.isFinite(mediaTime) && mediaTime !== lastMediaTime) {
            if (lastMediaTime != null) {
              const dt = mediaTime - lastMediaTime;
              if (shouldResetFrametimeBuffer(dt, sourceDeltas)) sourceDeltas.length = 0;
              if (dt > 0.004 && dt < 0.25) {
                sourceDeltas.push(dt);
                if (sourceDeltas.length > FRAMETIME_BUFFER_SIZE) sourceDeltas.shift();
                sourceFps = estimateSourceFps(sourceDeltas) || sourceFps;
              }
            }
            lastMediaTime = mediaTime;
            const effectiveFps = sourceFps * video.playbackRate;
            let nextTarget = displayReady
              ? resolveTargetFps({ mode: config.mode, targetFps: config.targetFps, sourceFps: effectiveFps, displayFps })
              : 0;
            if (!nextTarget && targetFps && canvasVisible) {
              standbyFrames += 1;
              if (standbyFrames < FRAMETIME_BUFFER_SIZE) nextTarget = targetFps;
            } else {
              standbyFrames = 0;
            }
            if (nextTarget !== targetFps) {
              outputFraction = 0.5;
              if (!nextTarget) {
                hideCanvas();
                engine.resetPair();
                pairs.length = 0;
                recentPairs.length = 0;
                consecutiveMisses = 0;
              }
              targetFps = nextTarget;
            }
            const capture = targetFps && engine.pushVideoFrame(video, { animeMode: config.animeMode, flowScale: activeScale });
            if (capture) {
              const interval = 1000 / effectiveFps;
              const displayInterval = 1000 / displayFps;
              // Keep capture ahead of presentation so the next pair can start while the
              // previous pair's finished midpoint waits for its display refresh.
              const start = nowMs + displayInterval * 2;
              outputFraction += Math.max(0, targetFps / effectiveFps - 1);
              const samples = Math.floor(outputFraction + 1e-6);
              outputFraction -= samples;
              pairs.push({ capture, start, end: start + interval, interval, displayInterval,
                samples, next: 1, inferred: 0, pending: null, sourcePainted: false });
              scheduleInference(clock());
            }
          }
        } catch (error) {
          if (error?.name === 'SecurityError') {
            drmBlocked = true;
            update();
          } else {
            fail(error, 'VFI GPU 异常，已恢复原视频');
          }
          return;
        }
        rvfcId = video.requestVideoFrameCallback(onVideoFrame);
      }

      function onAnimationFrame(nowMs) {
        if (gen !== loopGen) return;
        rafId = null;
        if (!displayReady && lastRafMs != null) {
          const delta = nowMs - lastRafMs;
          if (delta >= 2 && delta <= 40) rafDeltas.push(delta);
          if (rafDeltas.length >= 8) {
            displayFps = snapDisplayFps(rafDeltas);
            displayReady = true;
          }
        }
        lastRafMs = nowMs;
        if (engine.getGpuErrorCount()) {
          fail(engine.getLastGpuError(), 'VFI GPU 异常，已恢复原视频');
          return;
        }

        try {
          const paintTime = Math.max(nowMs, clock());
          while (pairs.length) {
            const pair = pairs[0];
            const end = Math.min(pair.end, pairs[1]?.start ?? Infinity);
            if (paintTime < end - pair.displayInterval * 0.35) break;
            if (!finishPair(pairs.shift())) return;
          }

          const pair = pairs[0];
          if (pair && paintTime >= pair.start - pair.displayInterval * 0.4) {
            if (!pair.sourcePainted) {
              syncCanvasGeometry();
              if (engine.presentSourceFrame(pair.capture)) {
                pair.sourcePainted = true;
                if (canvasVisible) presented += 1;
              }
            } else if (pair.pending && paintTime >= pair.pending.due - pair.displayInterval * 0.4) {
              if (engine.presentToCanvas(pair.capture)) {
                pair.inferred += 1;
                if (!canvasVisible && recentPairs.slice(-5).filter(Boolean).length >= 2) showCanvas();
                if (canvasVisible) presented += 1;
                pair.pending = null;
              }
            }
          }
          scheduleInference(clock());
        } catch (error) {
          fail(error, 'VFI GPU 异常，已恢复原视频');
          return;
        }

        const elapsed = nowMs - lastHudMs;
        if (elapsed >= 650) {
          const source = String(Math.round(sourceFps * video.playbackRate));
          if (canvasVisible) {
            const output = String(Math.round(presented * 1000 / elapsed));
            const ms = engine.getLastGpuMs().toFixed(1);
            updateHud(T('vfi_hud_active', `RIFE ${source}→${output} fps · ${ms}ms`, [source, output, ms]));
          } else if (sourceFps && !targetFps && displayReady) {
            updateHud(T('vfi_hud_passthrough_fps', `VFI 待机 (${source}fps)`, [source]));
          } else {
            updateHud(T('vfi_hud_warming', 'VFI 正在检测实时补帧性能…'));
          }
          presented = 0;
          lastHudMs = nowMs;
        }
        rafId = view.requestAnimationFrame(onAnimationFrame);
      }

      rvfcVideo = video;
      rvfcId = video.requestVideoFrameCallback(onVideoFrame);
      rafId = view.requestAnimationFrame(onAnimationFrame);
    }

    function update() {
      if (!config.enabled || !host || !wrap || !video || doc.hidden || !inView) {
        removeOverlay({ keepHud: Boolean(config.enabled && host && wrap) });
        return;
      }
      if (!VfiEngine?.isSupported() || typeof video.requestVideoFrameCallback !== 'function' ||
          typeof view.requestAnimationFrame !== 'function') {
        removeOverlay({ keepHud: true });
        updateHud(T('vfi_hud_no_webgpu', 'VFI 不可用 (需 WebGPU)'));
        return;
      }
      if (drmBlocked || video.mediaKeys) {
        drmBlocked = true;
        removeOverlay({ keepHud: true });
        updateHud(T('vfi_hud_drm', 'VFI 受 DRM 保护已回退'));
        return;
      }
      if (failure || hasCapacityLimit) {
        updateHud(failure || T('vfi_hud_performance', 'VFI GPU 未能实时补帧，已恢复原视频'));
        return;
      }
      if (!modelBuffer) {
        ensureModelLoaded();
        if (modelStatus === 'missing') updateHud(T('vfi_hud_no_model', 'VFI 需先在设置下载模型'));
        else if (modelStatus === 'error') updateHud(T('vfi_hud_model_error', 'VFI 模型加载失败'));
        else updateHud(T('vfi_hud_loading', 'VFI 加载模型…'));
        return;
      }
      if (!canPlay()) {
        stopLoops();
        hideCanvas();
        engine?.resetPair();
        if (video.paused) updateHud(T('vfi_hud_paused', 'VFI 已暂停'));
        return;
      }

      if (!canvas) {
        canvas = doc.createElement('canvas');
        canvas.className = 'bt-player-vfi';
        canvas.dataset.btOwned = 'true';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.display = 'none';
        geometryDirty = true;
        wrap.append(canvas);
        syncCanvasGeometry(true);
        activeScale = resolveAutoFlowScale({ videoWidth: video.videoWidth, videoHeight: video.videoHeight, setting: config.scale });
        const pendingCanvas = canvas;
        updateHud(T('vfi_hud_warming', 'VFI 正在检测实时补帧性能…'));
        VfiEngine.createEngine({ canvas, btrifeBuffer: modelBuffer, flowScale: activeScale })
          .then((instance) => {
            if (canvas !== pendingCanvas) {
              instance.destroy();
              return;
            }
            engine = instance;
            update();
          })
          .catch(error => {
            if (canvas === pendingCanvas) fail(error, 'VFI 初始化失败，已恢复原视频', 'vfi_hud_init_error');
          });
        return;
      }

      geometryDirty = true;
      syncCanvasGeometry();
      if (engine) startLoops();
    }

    function watchPath(anchor, waitingForVideo) {
      if (!mutationObserver || !host) return;
      mutationObserver.disconnect();
      let node = anchor || host;
      if (waitingForVideo) mutationObserver.observe(node, { childList: true, subtree: true });
      else node = node.parentElement;
      while (node) {
        if (!(waitingForVideo && node === anchor)) mutationObserver.observe(node, { childList: true });
        if (node === host) break;
        node = node.parentElement;
      }
    }

    function refresh() {
      if (!config.enabled || !host || host.isConnected === false) {
        removeOverlay();
        return;
      }
      const nextPerch = host.querySelector('.bpx-player-video-perch');
      const nextWrap = nextPerch && nextPerch.querySelector('.bpx-player-video-wrap');
      const nextVideo = nextWrap && nextWrap.querySelector('video');
      if (nextVideo !== video || nextWrap !== wrap || nextPerch !== perch) {
        removeOverlay();
        if (resizeObserver) resizeObserver.disconnect();
        if (intersectionObserver) intersectionObserver.disconnect();
        perch = nextPerch || null;
        wrap = nextWrap || null;
        video = nextVideo || null;
        waiting = false;
        seeking = false;
        drmBlocked = false;
        inView = true;
        inPiP = false;
        failure = '';
        hasCapacityLimit = false;
        if (resizeObserver && wrap) resizeObserver.observe(wrap);
        if (resizeObserver && video) resizeObserver.observe(video);
        if (intersectionObserver && wrap) intersectionObserver.observe(wrap);
      }
      if (canvas && canvas.parentElement !== wrap) removeOverlay();
      const anchor = video || wrap || perch || host.querySelector('.bpx-player-video-area') || host;
      watchPath(anchor, !video);
      update();
    }

    function onMedia(event) {
      if (event.target !== video) {
        if (event.type === 'loadedmetadata' || event.type === 'loadeddata') refresh();
        return;
      }
      if (event.type === 'emptied' || event.type === 'error') {
        drmBlocked = false;
        waiting = false;
        seeking = false;
        failure = '';
        hasCapacityLimit = false;
        removeOverlay();
        return;
      }
      if (event.type === 'waiting') waiting = true;
      if (event.type === 'seeking') seeking = true;
      if (event.type === 'seeked') seeking = false;
      if (event.type === 'playing' || event.type === 'loadeddata') {
        waiting = false;
        seeking = false;
      }
      if (event.type === 'resize' || event.type === 'ratechange') {
        hasCapacityLimit = false;
        stopLoops();
        hideCanvas();
        engine?.resetPair();
        if (event.type === 'resize' && canvas) {
          activeScale = resolveAutoFlowScale({ videoWidth: video.videoWidth, videoHeight: video.videoHeight, setting: config.scale });
        }
      }
      if (event.type === 'enterpictureinpicture') inPiP = true;
      if (event.type === 'leavepictureinpicture') inPiP = false;
      update();
    }

    function onPlayerChildrenChanged(records) {
      if ((video && (!host.contains(wrap) || !wrap.contains(video))) || (canvas && canvas.parentElement !== wrap)) {
        refresh();
        return;
      }
      const targetSel = '.bpx-player-video-perch,.bpx-player-video-wrap,.bpx-player-video-wrap video';
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (node.nodeType === 1 && (node.matches(targetSel) || (node.firstElementChild && node.querySelector(targetSel)))) {
            refresh();
            return;
          }
        }
      }
    }

    function normalizeConfig(nextConfig = {}) {
      const rawTarget = Number(nextConfig?.targetFps);
      const targetFps = Number.isFinite(rawTarget) ? Math.max(30, Math.min(240, Math.round(rawTarget))) : 60;
      return {
        enabled: Boolean(nextConfig?.enabled),
        mode: nextConfig?.mode || 'auto',
        targetFps,
        scale: nextConfig?.scale || 'auto',
        animeMode: Boolean(nextConfig?.animeMode),
        showHud: nextConfig?.showHud !== false,
      };
    }

    function mount(nextHost, nextConfig = {}) {
      destroy();
      host = nextHost || null;
      config = normalizeConfig(nextConfig);
      if (!config.enabled || !host) return;
      for (const event of MEDIA_EVENTS) host.addEventListener(event, onMedia, true);
      doc.addEventListener('visibilitychange', update);
      if (typeof view.MutationObserver === 'function') mutationObserver = new view.MutationObserver(onPlayerChildrenChanged);
      if (typeof view.ResizeObserver === 'function') resizeObserver = new view.ResizeObserver(update);
      if (typeof view.IntersectionObserver === 'function') {
        intersectionObserver = new view.IntersectionObserver((entries) => {
          const entry = entries.find(item => item.target === wrap);
          if (!entry || inView === entry.isIntersecting) return;
          inView = entry.isIntersecting;
          update();
        });
      }
      refresh();
    }

    function setConfig(nextConfig = {}) {
      const normalized = normalizeConfig(nextConfig);
      if (normalized.enabled !== config.enabled) {
        mount(host, normalized);
        return;
      }
      const changed = ['mode', 'targetFps', 'scale', 'animeMode'].some(key => config[key] !== normalized[key]);
      config = normalized;
      if (changed) {
        failure = '';
        hasCapacityLimit = false;
        if (canvas) {
          activeScale = resolveAutoFlowScale({ videoWidth: video.videoWidth, videoHeight: video.videoHeight, setting: config.scale });
          stopLoops();
          hideCanvas();
          engine?.resetPair();
        }
      }
      if (modelStatus === 'missing' || modelStatus === 'error') modelStatus = 'idle';
      if (!config.showHud && hudEl) {
        hudEl.remove();
        hudEl = null;
      }
      update();
    }

    function destroy() {
      removeOverlay();
      if (host) for (const event of MEDIA_EVENTS) host.removeEventListener(event, onMedia, true);
      doc.removeEventListener('visibilitychange', update);
      if (mutationObserver) mutationObserver.disconnect();
      if (resizeObserver) resizeObserver.disconnect();
      if (intersectionObserver) intersectionObserver.disconnect();
      mutationObserver = null;
      resizeObserver = null;
      intersectionObserver = null;
      host = null; wrap = null; perch = null; video = null;
      config = { enabled: false, mode: 'auto', targetFps: 60, scale: 'auto', animeMode: false, showHud: true };
      modelBuffer = null;
      modelPromise = null;
      modelStatus = 'idle';
      failure = '';
      hasCapacityLimit = false;
      waiting = false; seeking = false; drmBlocked = false; inView = true; inPiP = false;
    }

    return { mount, setConfig, refresh, destroy };
  }

  return {
    STANDARD_SOURCE_FPS,
    STANDARD_DISPLAY_FPS,
    SCALE_TIERS,
    FRAMETIME_BUFFER_SIZE,
    FRAMETIME_RESET_MULTIPLIER,
    BASE_FRAMERATE_THRESHOLD,
    estimateSourceFps,
    shouldResetFrametimeBuffer,
    snapDisplayFps,
    resolveTargetFps,
    shouldInterpolate,
    resolveAutoFlowScale,
    stepDownFlowScale,
    classifyFrameDelta,
    createController,
  };
});

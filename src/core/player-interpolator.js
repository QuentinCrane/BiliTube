(function init(root, factory) {
  const engineMod = root && root.BiliTubeVfiEngine || (typeof require === 'function' ? require('./vfi-engine.js') : null);
  const api = factory(engineMod);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubePlayerInterpolator = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createPlayerInterpolatorModule(VfiEngine) {
  'use strict';

  const STANDARD_SOURCE_FPS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60, 120];
  const STANDARD_DISPLAY_FPS = [60, 75, 90, 120, 144, 165, 240];
  const SCALE_TIERS = [0.75, 0.5, 0.35, 0.25];
  const FRAMETIME_BUFFER_SIZE = 15;
  const FRAMETIME_RESET_MULTIPLIER = 6;
  const BASE_FRAMERATE_THRESHOLD = 10;
  const REAL_TIMESTAMP_TOLERANCE = 0.05;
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
      return sourceFps < 55 ? Math.min(disp, 60) : 0;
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

  function computeInterpolationT({ nowMs, lastSourceArrivalMs, sourceIntervalMs }) {
    if (!Number.isFinite(sourceIntervalMs) || sourceIntervalMs <= 0) return 1;
    const raw = (nowMs - lastSourceArrivalMs) / sourceIntervalMs;
    return Math.max(0, Math.min(1, raw));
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

  function createController(doc = document) {
    const view = doc.defaultView || globalThis;
    let host = null, wrap = null, perch = null, video = null;
    let canvas = null, hudEl = null;
    let mutationObserver = null, resizeObserver = null, intersectionObserver = null;
    let config = { enabled: false, mode: 'auto', targetFps: 60, scale: 'auto', animeMode: false, showHud: true };
    let engine = null, modelPromise = null, modelBuffer = null, modelStatus = 'idle';
    let engineInitializing = false;
    let waiting = false, seeking = false, drmBlocked = false, inView = true, inPiP = false;
    let rvfcId = null, rvfcVideo = null, rafId = null, loopGen = 0;
    let lastMediaTime = null, lastSourceArrivalMs = 0, lastRafMs = 0;
    let lastHudUpdateMs = 0, lastGpuMs = 0, slowFrames = 0;
    let sourceDeltas = [], rafDeltas = [], sourceFps = 0, displayFps = 60, activeScale = 0.5;
    let geometryDirty = true, lastGeoIntrinsicW = 0, lastGeoIntrinsicH = 0, lastCssGeo = '';
    let canvasHasPresented = false;

    function setWrapActive(isActive) {
      if (!wrap) return;
      const hasClass = wrap.classList.contains('bt-player-vfi-active');
      if (isActive && !hasClass) wrap.classList.add('bt-player-vfi-active');
      else if (!isActive && hasClass) wrap.classList.remove('bt-player-vfi-active');
    }

    function showCanvas() {
      if (!canvas || !canvasHasPresented) return;
      if (canvas.style.display !== 'block') canvas.style.display = 'block';
    }

    function hideCanvas() {
      if (!canvas) return;
      if (canvas.style.display !== 'none') canvas.style.display = 'none';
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
      setWrapActive(false);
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
      canvasHasPresented = false;
      lastCssGeo = '';
      geometryDirty = true;
      if (!keepHud && hudEl) {
        hudEl.remove();
        hudEl = null;
      }
    }

    function ensureModelLoaded() {
      if (modelBuffer || modelPromise || !config.enabled) return;
      modelStatus = 'loading';
      updateHud(T('vfi_hud_loading', 'VFI 加载模型…'));
      modelPromise = requestCachedModelBuffer().then((res) => {
        modelPromise = null;
        if (res.status === 'ready' && res.buffer) {
          modelBuffer = res.buffer;
          modelStatus = 'ready';
        } else if (res.status === 'missing') {
          modelStatus = 'missing';
        } else {
          modelStatus = 'error';
        }
        update();
      });
    }

    function startLoops() {
      if (!video || !engine || !canvas || rafId != null) return;
      const gen = loopGen;
      const targetFps = resolveTargetFps({ mode: config.mode, targetFps: config.targetFps, sourceFps, displayFps });
      let nextInferDueMs = 0;
      let lastPairIdSeen = -1;
      let lastPairT = 0;
      let pairInferCount = 0;
      let gpuMeasureCount = 0;
      let latestVideoArrivalMs = lastSourceArrivalMs;
      let activePairStartMs = lastSourceArrivalMs;
      let lastPresentedVersion = -1;

      const onVideoFrame = (nowMs, metadata) => {
        if (gen !== loopGen || !video || !engine) return;
        const hasMediaTime = metadata && Number.isFinite(metadata.mediaTime);
        const mt = hasMediaTime ? metadata.mediaTime : video.currentTime;
        if (lastMediaTime !== null) {
          const rawDt = mt - lastMediaTime;
          const dt = hasMediaTime ? rawDt : rawDt / (Math.abs(video.playbackRate) || 1);
          if (dt > 0.004 && dt < 0.5) {
            if (shouldResetFrametimeBuffer(dt, sourceDeltas)) {
              sourceDeltas.length = 0;
            }
            if (dt < 0.25) {
              sourceDeltas.push(dt);
              if (sourceDeltas.length > FRAMETIME_BUFFER_SIZE) sourceDeltas.shift();
              const estimated = estimateSourceFps(sourceDeltas);
              if (estimated > 0) sourceFps = estimated;
            }
          }
        }
        lastMediaTime = mt;
        const arrivalMs = Number.isFinite(nowMs) ? nowMs : (view.performance ? view.performance.now() : Date.now());
        lastSourceArrivalMs = arrivalMs;
        latestVideoArrivalMs = arrivalMs;
        try {
          const desiredScale = resolveAutoFlowScale({ videoWidth: video.videoWidth, videoHeight: video.videoHeight, setting: config.scale });
          if (config.scale !== 'auto' && Math.abs(desiredScale - activeScale) > 0.01) {
            activeScale = desiredScale;
          }
          engine.pushVideoFrame(video, { animeMode: config.animeMode, flowScale: activeScale });
        } catch (error) {
          drmBlocked = true;
          removeOverlay({ keepHud: true });
          updateHud(T('vfi_hud_drm', 'VFI 受 DRM 保护已回退'));
          return;
        }
        if (typeof video.requestVideoFrameCallback === 'function') {
          rvfcVideo = video;
          rvfcId = video.requestVideoFrameCallback(onVideoFrame);
        }
      };

      if (typeof video.requestVideoFrameCallback === 'function') {
        rvfcVideo = video;
        rvfcId = video.requestVideoFrameCallback(onVideoFrame);
      }

      const onAnimationFrame = (nowMs) => {
        if (gen !== loopGen || !video || !engine) return;
        if (lastRafMs > 0) {
          const rafDt = nowMs - lastRafMs;
          if (rafDt >= 2 && rafDt <= 40) {
            rafDeltas.push(rafDt);
            if (rafDeltas.length > 24) rafDeltas.shift();
            displayFps = snapDisplayFps(rafDeltas);
          }
        }
        lastRafMs = nowMs;

        const rate = Math.abs(video.playbackRate) || 1;
        const effectiveSourceFps = sourceFps * rate;
        const nextTargetFps = resolveTargetFps({ mode: config.mode, targetFps: config.targetFps, sourceFps: effectiveSourceFps, displayFps });
        const active = shouldInterpolate({
          enabled: config.enabled,
          hasModel: Boolean(modelBuffer),
          webgpuSupported: Boolean(VfiEngine && VfiEngine.isSupported()),
          hidden: doc.hidden,
          inView,
          paused: video.paused,
          ended: video.ended,
          waiting,
          seeking,
          inPiP,
          drmBlocked,
          sourceFps: effectiveSourceFps,
          targetFps: nextTargetFps,
        });

        if (typeof engine.getGpuErrorCount === 'function' && engine.getGpuErrorCount() > 0) {
          removeOverlay({ keepHud: true });
          updateHud('VFI WebGPU 异常已回退');
          return;
        }

        if (active) {
          // Present any newly completed GPU output texture FIRST before dispatching the next
          // heavy IFNet compute pass onto device.queue, preventing swapchain queue stalls.
          const hasOut = typeof engine.hasValidOutput === 'function' ? engine.hasValidOutput() : true;
          if (hasOut) {
            syncCanvasGeometry();
            const outVer = typeof engine.getOutputVersion === 'function' ? engine.getOutputVersion() : -1;
            if (outVer === -1 || outVer !== lastPresentedVersion) {
              const didPresent = typeof engine.presentToCanvas === 'function' ? engine.presentToCanvas() : true;
              if (didPresent) {
                canvasHasPresented = true;
                if (outVer !== -1) lastPresentedVersion = outVer;
              }
            }
            if (canvasHasPresented) {
              showCanvas();
              setWrapActive(true);
            }
          } else {
            canvasHasPresented = false;
            hideCanvas();
            setWrapActive(false);
          }

          const targetIntervalMs = 1000 / Math.max(1, nextTargetFps);
          const pairId = typeof engine.getPairId === 'function' ? engine.getPairId() : 0;
          if (pairId !== lastPairIdSeen) {
            lastPairIdSeen = pairId;
            lastPairT = 0;
            pairInferCount = 0;
            activePairStartMs = latestVideoArrivalMs || nowMs;
            if (canvasHasPresented && lastGpuMs > 0) {
              nextInferDueMs = activePairStartMs + Math.max(0, Math.min(targetIntervalMs, (1000 / Math.max(1, effectiveSourceFps)) * 0.5) - lastGpuMs);
            }
          }
          const intervalMs = 1000 / Math.max(1, effectiveSourceFps);
          const tNow = computeInterpolationT({ nowMs, lastSourceArrivalMs: activePairStartMs, sourceIntervalMs: intervalMs });
          const effectiveLeadGpuMs = Math.min(lastGpuMs, intervalMs * 0.45);
          const leadMs = effectiveLeadGpuMs > 0 && tNow < 1 - REAL_TIMESTAMP_TOLERANCE
            ? Math.min(intervalMs * 0.4, effectiveLeadGpuMs * 0.85)
            : 0;
          let t = leadMs > 0
            ? Math.min(1 - REAL_TIMESTAMP_TOLERANCE - 0.005, tNow + leadMs / intervalMs)
            : tNow;
          if (pairInferCount === 0 && canvasHasPresented && tNow < 1 - REAL_TIMESTAMP_TOLERANCE) {
            t = Math.max(REAL_TIMESTAMP_TOLERANCE + 0.02, Math.min(0.65, t));
          }
          if (t < lastPairT) t = lastPairT;
          else lastPairT = t;

          const busy = typeof engine.isBusy === 'function' ? engine.isBusy() : false;
          const wouldOverrunPair = pairInferCount > 0
            && canvasHasPresented
            && lastGpuMs > 0
            && tNow < 1 - REAL_TIMESTAMP_TOLERANCE
            && (nowMs + lastGpuMs > activePairStartMs + intervalMs * 0.98);
          if (!busy && !wouldOverrunPair && (nextInferDueMs === 0 || nowMs >= nextInferDueMs - 1.5)) {
            if (nextInferDueMs === 0 || nowMs - nextInferDueMs > targetIntervalMs * 2) {
              nextInferDueMs = nowMs + targetIntervalMs;
            } else {
              nextInferDueMs += targetIntervalMs;
            }
            const dispatched = typeof engine.renderInterpolated === 'function'
              ? engine.renderInterpolated(t)
              : engine.renderFrame(t);
            if (dispatched) {
              if (t > REAL_TIMESTAMP_TOLERANCE && t < 1 - REAL_TIMESTAMP_TOLERANCE) {
                pairInferCount += 1;
              }
              const measuredGpuMs = typeof engine.getLastGpuMs === 'function' ? engine.getLastGpuMs() : 0;
              if (measuredGpuMs > 0) {
                gpuMeasureCount += 1;
                // Ignore the very first cold shader-JIT compilation spike unless no steady sample arrives
                if (gpuMeasureCount === 1 && measuredGpuMs > 25) {
                  lastGpuMs = Math.min(measuredGpuMs, 16);
                } else {
                  lastGpuMs = lastGpuMs ? (lastGpuMs * 0.75 + measuredGpuMs * 0.25) : measuredGpuMs;
                }
                const budgetMs = Math.max(1000 / Math.max(30, nextTargetFps), (1000 / Math.max(1, effectiveSourceFps)) * 0.45);
                if (config.scale === 'auto' && gpuMeasureCount >= 3 && lastGpuMs > budgetMs * 0.95) {
                  slowFrames += 1;
                  if (slowFrames >= 6) {
                    const stepped = stepDownFlowScale(activeScale);
                    if (stepped < activeScale) activeScale = stepped;
                    slowFrames = 0;
                  }
                } else {
                  slowFrames = 0;
                }
              }
            }
          }

          if (nowMs - lastHudUpdateMs >= 450) {
            lastHudUpdateMs = nowMs;
            updateHud(T('vfi_hud_active', `RIFE ${Math.round(effectiveSourceFps)}→${Math.round(nextTargetFps)} fps · ${lastGpuMs.toFixed(1)}ms`, [
              String(Math.round(effectiveSourceFps)),
              String(Math.round(nextTargetFps)),
              lastGpuMs.toFixed(1),
            ]));
          }
        } else {
          nextInferDueMs = 0;
          lastPresentedVersion = -1;
          hideCanvas();
          setWrapActive(false);
          if (nowMs - lastHudUpdateMs >= 450) {
            lastHudUpdateMs = nowMs;
            if (effectiveSourceFps > 0 && nextTargetFps === 0) {
              updateHud(T('vfi_hud_passthrough_fps', `VFI 待机 (${Math.round(effectiveSourceFps)}fps)`, [String(Math.round(effectiveSourceFps))]));
            } else if (video.paused) {
              updateHud(T('vfi_hud_paused', 'VFI 已暂停'));
            }
          }
        }

        if (typeof view.requestAnimationFrame === 'function') {
          rafId = view.requestAnimationFrame(onAnimationFrame);
        }
      };

      if (typeof view.requestAnimationFrame === 'function') {
        rafId = view.requestAnimationFrame(onAnimationFrame);
      } else if (targetFps === 0) {
        updateHud('');
      }
    }

    function update() {
      if (!config.enabled || !host || !wrap || !video || doc.hidden || !inView) {
        removeOverlay({ keepHud: Boolean(config.enabled && host && wrap) });
        return;
      }
      if (!VfiEngine || !VfiEngine.isSupported()) {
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
      if (!modelBuffer) {
        ensureModelLoaded();
        if (modelStatus === 'missing') updateHud(T('vfi_hud_no_model', 'VFI 需先在设置下载模型'));
        else if (modelStatus === 'error') updateHud(T('vfi_hud_model_error', 'VFI 模型加载失败'));
        return;
      }
      if (video.readyState < 2 || !video.videoWidth || !video.videoHeight || video.paused || video.ended || waiting || seeking || inPiP) {
        stopLoops();
        hideCanvas();
        setWrapActive(false);
        if (video.paused) updateHud(T('vfi_hud_paused', 'VFI 已暂停'));
        return;
      }

      if (!canvas) {
        canvas = doc.createElement('canvas');
        canvas.className = 'bt-player-vfi';
        canvas.dataset.btOwned = 'true';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.display = 'none';
        canvasHasPresented = false;
        geometryDirty = true;
        lastCssGeo = '';
        wrap.append(canvas);
        syncCanvasGeometry(true);
      }

      if (!engine && !engineInitializing) {
        engineInitializing = true;
        activeScale = resolveAutoFlowScale({ videoWidth: video.videoWidth, videoHeight: video.videoHeight, setting: config.scale });
        VfiEngine.createEngine({ canvas, btrifeBuffer: modelBuffer, flowScale: activeScale })
          .then((instance) => {
            engineInitializing = false;
            if (!config.enabled || !canvas || !video) {
              instance.destroy();
              return;
            }
            engine = instance;
            startLoops();
          })
          .catch(() => {
            engineInitializing = false;
            removeOverlay({ keepHud: true });
            updateHud(T('vfi_hud_no_webgpu', 'VFI 初始化失败'));
          });
        return;
      }

      if (engine && rafId == null) {
        geometryDirty = true;
        startLoops();
      } else {
        geometryDirty = true;
        syncCanvasGeometry();
      }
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
        lastMediaTime = null;
        sourceDeltas = [];
        sourceFps = 0;
        if (resizeObserver && wrap) resizeObserver.observe(wrap);
        if (resizeObserver && video) resizeObserver.observe(video);
        if (intersectionObserver && wrap) intersectionObserver.observe(wrap);
      }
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
        lastMediaTime = null;
        sourceDeltas = [];
        sourceFps = 0;
        if (engine) engine.resetPair();
        removeOverlay();
        return;
      }
      if (event.type === 'waiting') waiting = true;
      if (event.type === 'seeking') seeking = true;
      if (event.type === 'seeked') {
        seeking = false;
        lastMediaTime = null;
        canvasHasPresented = false;
        if (engine) engine.resetPair();
      }
      if (event.type === 'playing' || event.type === 'loadeddata') {
        waiting = false;
        seeking = false;
      }
      if (event.type === 'resize' || event.type === 'loadedmetadata' || event.type === 'loadeddata') {
        geometryDirty = true;
      }
      if (event.type === 'enterpictureinpicture') inPiP = true;
      if (event.type === 'leavepictureinpicture') {
        inPiP = false;
        geometryDirty = true;
      }
      if (event.type === 'ratechange') {
        sourceDeltas = [];
        lastMediaTime = null;
      }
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
      config = normalized;
      if (engine && config.scale !== 'auto') {
        activeScale = resolveAutoFlowScale({ videoWidth: video?.videoWidth || 1920, videoHeight: video?.videoHeight || 1080, setting: config.scale });
        engine.setFlowScale(activeScale);
      }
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
      engineInitializing = false;
      waiting = false; seeking = false; drmBlocked = false; inView = true; inPiP = false;
      sourceDeltas = []; rafDeltas = []; sourceFps = 0;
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
    REAL_TIMESTAMP_TOLERANCE,
    estimateSourceFps,
    shouldResetFrametimeBuffer,
    snapDisplayFps,
    resolveTargetFps,
    shouldInterpolate,
    resolveAutoFlowScale,
    stepDownFlowScale,
    computeInterpolationT,
    classifyFrameDelta,
    createController,
  };
});

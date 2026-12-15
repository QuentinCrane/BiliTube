const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const Interpolator = require('../src/core/player-interpolator.js');

test('estimateSourceFps snaps standard video framerates from mediaTime deltas', () => {
  assert.equal(Interpolator.estimateSourceFps([1 / 24, 1 / 24, 1 / 24, 1 / 24]), 24);
  assert.equal(Interpolator.estimateSourceFps([1 / 23.976, 1 / 23.976, 1 / 23.976, 1 / 23.976]), 23.976);
  assert.equal(Interpolator.estimateSourceFps([1 / 30, 1 / 30, 1 / 30, 1 / 30]), 30);
  assert.equal(Interpolator.estimateSourceFps([1 / 60, 1 / 60, 1 / 60, 1 / 60]), 60);
  assert.equal(Interpolator.estimateSourceFps([1 / 30, 1 / 30]), 0, 'fewer than 3 samples returns 0');
});

test('resolveTargetFps skips native 60fps on 60Hz displays and activates for 24/30fps', () => {
  assert.equal(Interpolator.resolveTargetFps({ mode: 'auto', sourceFps: 60, displayFps: 60 }), 0);
  assert.equal(Interpolator.resolveTargetFps({ mode: 'auto', sourceFps: 24, displayFps: 60 }), 60);
  assert.equal(Interpolator.resolveTargetFps({ mode: 'auto', sourceFps: 60, displayFps: 144 }), 144);
  assert.equal(Interpolator.resolveTargetFps({ mode: '2x', sourceFps: 24, displayFps: 144 }), 48);
  assert.equal(Interpolator.resolveTargetFps({ mode: '2x', sourceFps: 60, displayFps: 60 }), 0);
  assert.equal(Interpolator.resolveTargetFps({ mode: '3x', sourceFps: 24, displayFps: 144 }), 72);
  assert.equal(Interpolator.resolveTargetFps({ mode: '4x', sourceFps: 24, displayFps: 144 }), 96);
  assert.equal(Interpolator.resolveTargetFps({ mode: '60', sourceFps: 30, displayFps: 144 }), 60);
  assert.equal(Interpolator.resolveTargetFps({ mode: '60', sourceFps: 60, displayFps: 144 }), 0);
  assert.equal(Interpolator.resolveTargetFps({ mode: 'fixed', targetFps: 48, sourceFps: 24, displayFps: 144 }), 48);
  assert.equal(Interpolator.resolveTargetFps({ mode: 'fixed', targetFps: 60, sourceFps: 24, displayFps: 144 }), 60);
  assert.equal(Interpolator.resolveTargetFps({ mode: 'fixed', targetFps: 90, sourceFps: 30, displayFps: 144 }), 90);
  assert.equal(Interpolator.resolveTargetFps({ mode: 'fixed', targetFps: 120, sourceFps: 30, displayFps: 144 }), 120);
  assert.equal(Interpolator.resolveTargetFps({ mode: 'fixed', targetFps: 144, sourceFps: 60, displayFps: 144 }), 144);
  assert.equal(Interpolator.resolveTargetFps({ mode: 'fixed', targetFps: 144, sourceFps: 30, displayFps: 60 }), 60, 'caps custom FPS to display refresh rate');
  assert.equal(Interpolator.resolveTargetFps({ mode: 'fixed', targetFps: 60, sourceFps: 60, displayFps: 144 }), 0, 'skips when source FPS already meets target');
  assert.equal(Interpolator.resolveTargetFps({ mode: 'auto', sourceFps: 8, displayFps: 144 }), 0, 'skips below base_framerate_threshold (10fps)');
});

test('shouldResetFrametimeBuffer detects >6x frametime jumps like LSFG capture buffer', () => {
  const steady24 = [1 / 24, 1 / 24, 1 / 24, 1 / 24];
  assert.equal(Interpolator.shouldResetFrametimeBuffer(1 / 24, steady24), false);
  assert.equal(Interpolator.shouldResetFrametimeBuffer(0.35, steady24), true, 'resets on >6x slow spike');
  assert.equal(Interpolator.shouldResetFrametimeBuffer(0.005, steady24), true, 'resets on >6x fast burst');
});

test('shouldInterpolate enforces safety gates for DRM, pause, seek, PiP, hidden tab, and missing model', () => {
  const base = {
    enabled: true,
    hasModel: true,
    webgpuSupported: true,
    hidden: false,
    inView: true,
    paused: false,
    ended: false,
    waiting: false,
    seeking: false,
    inPiP: false,
    drmBlocked: false,
    sourceFps: 24,
    targetFps: 60,
  };
  assert.equal(Interpolator.shouldInterpolate(base), true);
  for (const [k, v] of [
    ['enabled', false],
    ['hasModel', false],
    ['webgpuSupported', false],
    ['hidden', true],
    ['inView', false],
    ['paused', true],
    ['ended', true],
    ['waiting', true],
    ['seeking', true],
    ['inPiP', true],
    ['drmBlocked', true],
    ['sourceFps', 0],
    ['targetFps', 0],
  ]) {
    assert.equal(Interpolator.shouldInterpolate({ ...base, [k]: v }), false, `expected false when ${k}=${v}`);
  }
});

test('resolveAutoFlowScale and classifyFrameDelta pick expected tiers and thresholds', () => {
  assert.equal(Interpolator.resolveAutoFlowScale({ videoWidth: 3840, videoHeight: 2160, setting: 'auto' }), 0.25);
  assert.equal(Interpolator.resolveAutoFlowScale({ videoWidth: 2560, videoHeight: 1440, setting: 'auto' }), 0.35);
  assert.equal(Interpolator.resolveAutoFlowScale({ videoWidth: 1920, videoHeight: 1080, setting: 'auto' }), 0.5);
  assert.equal(Interpolator.resolveAutoFlowScale({ videoWidth: 1280, videoHeight: 720, setting: 'auto' }), 0.75);
  assert.equal(Interpolator.resolveAutoFlowScale({ videoWidth: 3840, videoHeight: 2160, setting: '0.5' }), 0.5);
  assert.equal(Interpolator.stepDownFlowScale(0.5), 0.35);
  assert.equal(Interpolator.stepDownFlowScale(0.25), 0.2);
  assert.equal(Interpolator.stepDownFlowScale(0.15), 0.15);

  assert.deepEqual(Interpolator.classifyFrameDelta({ mad: 0.25, animeMode: true }), { sceneCut: true, duplicate: false });
  assert.deepEqual(Interpolator.classifyFrameDelta({ mad: 0.001, animeMode: true }), { sceneCut: false, duplicate: true });
  assert.deepEqual(Interpolator.classifyFrameDelta({ mad: 0.001, animeMode: false }), { sceneCut: false, duplicate: false });
});

test('Watch, App, Manifest, Options, and CSS wire VFI safely without violating player contracts', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const isolated = manifest.content_scripts.find(entry => !entry.world && entry.js?.includes('src/core/app.js'));
  assert.ok(isolated.js.indexOf('src/core/vfi-model-format.js') < isolated.js.indexOf('src/core/vfi-engine.js'));
  assert.ok(isolated.js.indexOf('src/core/vfi-engine.js') < isolated.js.indexOf('src/core/player-interpolator.js'));
  assert.ok(isolated.js.indexOf('src/core/player-interpolator.js') < isolated.js.indexOf('src/core/watch.js'));
  assert.ok(manifest.optional_host_permissions.includes('https://huggingface.co/*'));
  assert.ok(manifest.optional_host_permissions.includes('https://hf-mirror.com/*'));

  const watchSrc = read('src/core/watch.js');
  assert.match(watchSrc, /syncInterpolator/);
  assert.match(watchSrc, /BiliTubePlayerInterpolator/);

  const appSrc = read('src/core/app.js');
  assert.match(appSrc, /playerVfi:false/);
  assert.match(appSrc, /playerVfiTargetFps:60/);
  assert.match(appSrc, /playerVfiConfig:/);
  assert.match(appSrc, /watch\.syncInterpolator\(\)/);

  const optionsHtml = read('src/options/options.html');
  assert.match(optionsHtml, /id="playerVfi"/);
  assert.match(optionsHtml, /id="playerVfiTargetFps"/);
  assert.match(optionsHtml, /id="vfiDownloadBtn"/);
  assert.match(optionsHtml, /id="vfiFileInput"/);

  const interpSrc = read('src/core/player-interpolator.js');
  assert.doesNotMatch(interpSrc, /opacity/);
  assert.doesNotMatch(interpSrc, /video\.style/);
  assert.doesNotMatch(interpSrc, /visibility:\s*hidden/);
  assert.match(interpSrc, /bilitube-vfi-model/);

  const engineSrc = read('src/core/vfi-engine.js');
  assert.match(engineSrc, /onSubmittedWorkDone/);
  assert.match(engineSrc, /presentToCanvas/);
  assert.match(engineSrc, /renderInterpolated/);
  assert.match(engineSrc, /GPUBufferUsage\.COPY_DST/);
  assert.match(engineSrc, /uncapturederror/);
  assert.match(engineSrc, /releasePair/);
  assert.match(engineSrc, /createWebGL2Presenter/);
  assert.match(engineSrc, /getContext\(['"]webgl2['"]/);
  assert.match(engineSrc, /gl\.flush\(\)/);
  assert.match(engineSrc, /uiGuard/);
  assert.match(engineSrc, /alphaMode:\s*['"]premultiplied['"]/);
  assert.doesNotMatch(engineSrc, /alphaMode:\s*['"]opaque['"]/);
  assert.match(engineSrc, /toFeatVec4/);
  assert.match(engineSrc, /releaseInferPool/);

  const coreCss = read('src/styles/core.css');
  assert.match(coreCss, /\.bt-player-vfi\{[^}]*background:transparent/);
});

test('controller presents pairs in order across captures and stays on native playback after sustained GPU misses', async () => {
  const drawOrder = [];
  let now = 0;
  let inferenceMs = 8;
  const pending = new Map();
  let frameCount = 0;
  let createCount = 0;
  let rafCb = null;
  let rvfcCb = null;

  const mockEngineModule = {
    isSupported: () => true,
    createEngine: async () => {
      createCount += 1;
      return {
        getGpuErrorCount: () => 0,
        isBusy: () => [...pending.values()].some(readyAt => now < readyAt),
        getLastGpuMs: () => inferenceMs,
        pushVideoFrame: () => {
          frameCount += 1;
          return frameCount > 1 ? { id: frameCount - 1, canInterpolate: true } : null;
        },
        presentSourceFrame: pair => { drawOrder.push([pair.id, 0]); return true; },
        presentToCanvas: pair => {
          if (!pending.has(pair) || now < pending.get(pair)) return false;
          drawOrder.push([pair.id, 0.5]);
          pending.delete(pair);
          return true;
        },
        renderInterpolated: (pair, t) => {
          if (pending.has(pair)) return false;
          assert.equal(t, 0.5);
          pending.set(pair, now + inferenceMs);
          return true;
        },
        releasePair: pair => { pending.delete(pair); },
        resetPair: () => { pending.clear(); frameCount = 0; },
        destroy: () => {},
      };
    },
  };

  // Re-instantiate factory with mock engine
  const factorySrc = read('src/core/player-interpolator.js');
  const vm = require('node:vm');
  const vmCtx = vm.createContext({
    BiliTubeVfiEngine: mockEngineModule,
    chrome: {
      runtime: {
        connect: () => ({
          onMessage: {
            addListener: (fn) => {
              fn({ type: 'meta', totalBytes: 4, chunkCount: 1 });
              fn({ type: 'chunk', index: 0, data: 'AAAA' });
              fn({ type: 'done' });
            },
          },
          onDisconnect: { addListener: () => {} },
          disconnect: () => {},
        }),
      },
    },
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  });
  vmCtx.globalThis = vmCtx;
  vm.runInContext(factorySrc, vmCtx);
  const InterpolatorMocked = vmCtx.BiliTubePlayerInterpolator;

  const makeEl = (tag, cls = '') => {
    const classes = new Set(cls ? cls.split(/\s+/) : []);
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      className: cls,
      dataset: {},
      style: { display: '' },
      parentElement: null,
      isConnected: true,
      setAttribute: () => {},
      append: (child) => { child.parentElement = el; children.push(child); },
      remove: () => {
        if (!el.parentElement) return;
        el.parentElement.children.splice(el.parentElement.children.indexOf(el), 1);
        el.parentElement = null;
      },
      contains: (node) => node === el || children.includes(node),
      matches: () => false,
      querySelector: (sel) => {
        if (sel === '.bpx-player-video-perch') return perch;
        if (sel === '.bpx-player-video-wrap') return wrap;
        if (sel === 'video') return video;
        return null;
      },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
      classList: {
        contains: (c) => classes.has(c),
        add: (c) => { classes.add(c); },
        remove: (c) => { classes.delete(c); },
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      children,
    };
    return el;
  };

  const host = makeEl('div', 'player');
  const perch = makeEl('div', 'bpx-player-video-perch');
  const wrap = makeEl('div', 'bpx-player-video-wrap');
  const video = Object.assign(makeEl('video'), {
    readyState: 4,
    videoWidth: 1920,
    videoHeight: 1080,
    paused: false,
    ended: false,
    playbackRate: 1,
    currentTime: 0,
    requestVideoFrameCallback: (cb) => { rvfcCb = cb; return 1; },
    cancelVideoFrameCallback: () => { rvfcCb = null; },
  });
  host.append(perch);
  perch.append(wrap);
  wrap.append(video);

  const fakeDoc = {
    hidden: false,
    createElement: (tag) => makeEl(tag),
    addEventListener: () => {},
    removeEventListener: () => {},
    defaultView: {
      getComputedStyle: () => ({ objectFit: 'contain', objectPosition: '50% 50%' }),
      requestAnimationFrame: cb => { rafCb = cb; return 1; },
      cancelAnimationFrame: () => { rafCb = null; },
      performance: { now: () => now },
    },
  };

  const ctrl = InterpolatorMocked.createController(fakeDoc);
  ctrl.mount(host, { enabled: true, mode: 'auto', scale: '0.5', showHud: false });
  await new Promise(r => setImmediate(r));

  const vfiCanvas = wrap.children.find(c => c.className === 'bt-player-vfi');
  assert.ok(vfiCanvas, 'VFI canvas created');
  assert.equal(vfiCanvas.style.display, 'none', 'canvas starts hidden');

  function tick(index) {
    now = index * (1000 / 60);
    if (index % 2 === 0) {
      rvfcCb?.(now, { mediaTime: index / 60, expectedDisplayTime: now + 1000 / 60 });
    }
    rafCb?.(now);
  }

  // The next capture runs before the rAF that presents the previous pair's midpoint.
  for (let i = 0; i <= 31; i += 1) tick(i);
  assert.equal(vfiCanvas.style.display, 'block', JSON.stringify(drawOrder));
  assert.deepEqual(drawOrder.slice(0, 6), [[1, 0], [1, 0.5], [2, 0], [2, 0.5], [3, 0], [3, 0.5]]);

  // A slow job expires but the source-frame path keeps painting on the same canvas.
  inferenceMs = 200;
  for (let i = 32; i <= 46; i += 1) tick(i);
  assert.equal(vfiCanvas.style.display, 'block');
  const afterMiss = drawOrder.slice();
  assert.equal(afterMiss.at(-1)[1], 0);
  assert.ok(afterMiss.at(-1)[0] > 6);

  // Sustained misses fall back once, even when the Watch page refreshes the controller.
  for (let i = 47; i <= 95; i += 1) tick(i);
  assert.equal(vfiCanvas.style.display, 'none');
  assert.equal(vfiCanvas.parentElement, null);
  ctrl.refresh();
  await new Promise(r => setImmediate(r));
  assert.equal(createCount, 1);

  ctrl.destroy();
});

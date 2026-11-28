const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const timers = new Map();
  const observers = [];
  let nextTimer = 0;
  class FakeMutationObserver {
    constructor(callback) { this.callback = callback; this.disconnected = false; observers.push(this); }
    observe() {}
    disconnect() { this.disconnected = true; }
  }
  const context = vm.createContext({
    setTimeout(fn, delay) { timers.set(++nextTimer, { fn, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    MutationObserver: FakeMutationObserver,
  });
  vm.runInContext(fs.readFileSync(require.resolve('../src/core/native-overlay.js'), 'utf8'), context);
  return { api: context.BiliTubeNativeOverlay, timers, observers };
}

function makeView(width = 1000, height = 800) {
  return { innerWidth: width, innerHeight: height, getComputedStyle: node => node.style };
}

function node(overrides = {}) {
  const style = { position: 'fixed', display: 'block', visibility: 'visible', opacity: '1', zIndex: '5000', ...overrides.style };
  const left = overrides.left ?? 0, top = overrides.top ?? 0;
  const width = overrides.width ?? 1000, height = overrides.height ?? 800;
  const rect = { left, top, right:left+width, bottom:top+height, width, height };
  return { nodeType: 1, id: overrides.id || '', style, getBoundingClientRect: () => rect, matches: () => false };
}

function makeDoc(view, children = []) {
  const listeners = new Map();
  return {
    defaultView: view,
    body: { children },
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
    listeners,
  };
}

function flush(timers, limit = 24) {
  let ran = 0;
  while (timers.size && ran < limit) {
    const next = [...timers.entries()].sort((a, b) => a[1].delay - b[1].delay)[0];
    timers.delete(next[0]);
    next[1].fn();
    ran += 1;
  }
  return ran;
}

test('fullscreen native layers are detected by geometry, stacking and visibility', () => {
  const { api } = load();
  const view = makeView();
  assert.equal(api.isFullscreenOverlay(node(), view), true);
  assert.equal(api.isFullscreenOverlay(node({ style: { zIndex: '999' } }), view), false);
  assert.equal(api.isFullscreenOverlay(node({ style: { position: 'absolute' } }), view), false);
  assert.equal(api.isFullscreenOverlay(node({ style: { opacity: '0' } }), view), false);
  assert.equal(api.isFullscreenOverlay(node({ style: { visibility: 'hidden' } }), view), false);
  assert.equal(api.isFullscreenOverlay(node({ style: { display: 'none' } }), view), false);
  assert.equal(api.isFullscreenOverlay(node({ width: 820, height: 800 }), view), false);
  assert.equal(api.isFullscreenOverlay(node({ width: 1000, height: 700 }), view), false);
  assert.equal(api.isFullscreenOverlay(node({ left: -1000 }), view), false);
  assert.equal(api.isFullscreenOverlay(node({ top: 120 }), view), false);
  assert.equal(api.isFullscreenOverlay(node({ top: 56 }), view), true);
  assert.equal(api.isFullscreenOverlay(null, view), false);
});

test('guard reports a native lightbox and releases it when the layer goes away', () => {
  const { api, timers, observers } = load();
  const view = makeView();
  const children = [];
  const doc = makeDoc(view, children);
  const changes = [];
  const guard = api.createGuard(doc, { onChange: active => changes.push(active) });
  guard.start();
  assert.equal(guard.isActive(), false);
  assert.equal(observers.length, 1);

  const lightbox = node();
  children.push(lightbox);
  observers[0].callback([{ addedNodes: [lightbox] }]);
  flush(timers, 1);
  assert.equal(guard.isActive(), true);
  assert.deepEqual(changes, [true]);

  children.length = 0;
  flush(timers);
  assert.equal(guard.isActive(), false);
  assert.deepEqual(changes, [true, false]);
  guard.stop();
});

test('lightboxes inside a shadow root are found when the document hit returns its host', () => {
  const { api } = load();
  const view = makeView();
  const doc = makeDoc(view, []);
  const host = node({style:{position:'static'}});
  const lightbox = node();
  const inner = node({style:{position:'static'}});
  host.shadowRoot = {host,elementFromPoint:() => inner,contains:target => target === inner};
  inner.getRootNode = () => host.shadowRoot;
  inner.parentElement = lightbox;
  lightbox.getRootNode = () => host.shadowRoot;
  doc.elementFromPoint = () => host;
  const guard = api.createGuard(doc, { onChange: () => {} });
  guard.start();
  assert.equal(guard.isActive(), true);
  guard.stop();
});

test('hit testing stops at chrome the extension owns', () => {
  const { api, timers } = load();
  const view = makeView();
  const doc = makeDoc(view, []);
  const ownLayer = node({ id: 'bilitube-watch-layer' });
  const inner = {
    nodeType: 1,
    style: { position: 'static' },
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
    getRootNode: () => ({ host: ownLayer }),
    matches: () => false,
  };
  doc.elementFromPoint = () => inner;
  const guard = api.createGuard(doc, { onChange: () => {}, skip: candidate => candidate.id === 'bilitube-watch-layer' });
  guard.start();
  flush(timers);
  assert.equal(guard.isActive(), false);
  guard.stop();
});

test('own chrome and player surfaces never engage the lightbox state', () => {
  const { api, timers, observers } = load();
  const view = makeView();
  const player = node();
  const ownLayer = node({ id: 'bilitube-watch-layer' });
  const doc = makeDoc(view, [player, ownLayer]);
  const changes = [];
  const guard = api.createGuard(doc, {
    onChange: active => changes.push(active),
    skip: candidate => candidate === player || candidate.id === 'bilitube-watch-layer',
  });
  guard.start();
  observers[0].callback([]);
  flush(timers);
  assert.equal(guard.isActive(), false);
  assert.deepEqual(changes, []);
  guard.stop();
});

test('guard lifecycle releases observers, listeners and pending timers', () => {
  const { api, timers, observers } = load();
  const view = makeView();
  const children = [node()];
  const doc = makeDoc(view, children);
  const changes = [];
  const guard = api.createGuard(doc, { onChange: active => changes.push(active) });
  guard.start();
  assert.equal(guard.isActive(), true);
  assert.equal(doc.listeners.has('click'), true);
  assert.equal(doc.listeners.has('keydown'), true);

  guard.stop();
  assert.equal(guard.isActive(), false);
  assert.deepEqual(changes, [true, false]);
  assert.equal(timers.size, 0);
  assert.equal(observers[0].disconnected, true);
  assert.equal(doc.listeners.size, 0);
});

test('watch stylesheet hides the topbar layer while a native lightbox is open', () => {
  const css = fs.readFileSync(require.resolve('../src/styles/core.css'), 'utf8');
  assert.match(css, /html\.bt-native-lightbox #bilitube-watch-layer\{[^}]*visibility:hidden/);
  assert.match(css, /html\.bt-native-lightbox #bilitube-watch-layer\{[^}]*pointer-events:none/);
  const watch = fs.readFileSync(require.resolve('../src/core/watch.js'), 'utf8');
  assert.match(watch, /bt-native-lightbox/);
  assert.match(watch, /createGuard/);
  const manifest = JSON.parse(fs.readFileSync(require.resolve('../manifest.json'), 'utf8'));
  const scripts = manifest.content_scripts.flatMap(entry => entry.js || []);
  assert.ok(scripts.includes('src/core/native-overlay.js'));
  assert.ok(scripts.indexOf('src/core/native-overlay.js') < scripts.indexOf('src/core/watch.js'));
});

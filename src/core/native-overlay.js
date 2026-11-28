(function init(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeNativeOverlay = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createNativeOverlayModule() {
  // Bilibili paints its picture viewer, album lightbox and login sheets as a
  // fixed layer appended to <body>. The watch topbar lives at z-index
  // 2147483000, so it cuts straight through those overlays instead of letting
  // them own the screen. The guard reports any native layer that covers the
  // viewport, and the caller decides what chrome has to step aside.
  const MIN_Z_INDEX = 1000;
  const VIEWPORT_RATIO = 0.9;
  const SETTLE_DELAY = 120;
  const RECHECK_DELAY = 360;
  const POLL_INTERVAL = 320;

  function isFullscreenOverlay(node, view) {
    if (!node || node.nodeType !== 1 || !view) return false;
    if (typeof node.getBoundingClientRect !== 'function') return false;
    if (typeof view.getComputedStyle !== 'function') return false;
    const style = view.getComputedStyle(node);
    if (!style || style.position !== 'fixed') return false;
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
    if (Number(style.opacity) === 0) return false;
    const zIndex = Number.parseInt(style.zIndex, 10);
    if (!Number.isFinite(zIndex) || zIndex < MIN_Z_INDEX) return false;
    const width = Number(view.innerWidth) || 0;
    const height = Number(view.innerHeight) || 0;
    if (!width || !height) return false;
    const rect = node.getBoundingClientRect();
    const visibleWidth = Math.min(width, rect.right) - Math.max(0, rect.left);
    const visibleHeight = Math.min(height, rect.bottom) - Math.max(0, rect.top);
    return visibleWidth >= width * VIEWPORT_RATIO && visibleHeight >= height * VIEWPORT_RATIO;
  }

  function createGuard(doc = document, options = {}) {
    const view = options.view || (doc && doc.defaultView) || null;
    const skip = typeof options.skip === 'function' ? options.skip : () => false;
    const onChange = typeof options.onChange === 'function' ? options.onChange : () => {};
    const timers = new Set();
    const pending = new Map();
    let observer = null;
    let active = false;
    let started = false;
    let listening = false;
    let pollTimer = null;

    function clearTimers() {
      for (const id of timers) clearTimeout(id);
      timers.clear();
      pending.clear();
      pollTimer = null;
    }

    function later(fn, delay) {
      const id = setTimeout(() => { timers.delete(id); fn(); }, delay);
      timers.add(id);
      return id;
    }

    function scan() {
      const body = doc && doc.body;
      if (body && body.children) {
        for (const node of body.children) {
          if (skip(node)) continue;
          if (isFullscreenOverlay(node, view)) return true;
        }
      }
      // Newer Bilibili builds mount the viewer inside a shadow root, where a
      // body-child scan cannot see it. Ask what is actually painted on top.
      if (typeof doc.elementFromPoint === 'function' && view) {
        const points = [
          [(Number(view.innerWidth) || 0) / 2, (Number(view.innerHeight) || 0) / 2],
          [8, 8],
          [(Number(view.innerWidth) || 0) - 8, (Number(view.innerHeight) || 0) - 8],
        ];
        for (const [x, y] of points) {
          if (!x || !y) continue;
          const hit = hitAtPoint(x, y);
          if (hit && hitIsOverlay(hit)) return true;
        }
      }
      return false;
    }

    function hitAtPoint(x, y) {
      let hit = doc.elementFromPoint(x, y);
      // Document hit tests return the host for elements inside a shadow root.
      while (typeof hit?.shadowRoot?.elementFromPoint === 'function') {
        const root = hit.shadowRoot;
        const inner = root.elementFromPoint(x, y);
        if (!inner || inner === hit || !root.contains(inner)) break;
        hit = inner;
      }
      return hit;
    }

    // Check regular ancestors inside each shadow tree before stepping out.
    function hitIsOverlay(start) {
      const seen = new Set();
      let current = start;
      while (current && !seen.has(current)) {
        seen.add(current);
        if (skip(current)) return false;
        if (isFullscreenOverlay(current, view)) return true;
        const root = typeof current.getRootNode === 'function' ? current.getRootNode() : null;
        current = current.parentElement || root?.host || null;
      }
      return false;
    }

    function apply(next) {
      if (next === active) return;
      active = next;
      onChange(active);
    }

    // Closing usually removes the layer, but some lightboxes only flip
    // `display`. Polling just while one is open keeps that cheap.
    function poll() {
      pollTimer = null;
      if (!started || !active) return;
      if (!scan()) { apply(false); return; }
      schedulePoll();
    }

    function schedulePoll() {
      if (pollTimer != null || !started) return;
      pollTimer = later(poll, POLL_INTERVAL);
    }

    function sync() {
      if (!started) return;
      const next = scan();
      apply(next);
      if (next) schedulePoll();
    }

    // A burst of body mutations must not queue one scan per mutation.
    function schedule(delay = SETTLE_DELAY) {
      if (!started || pending.has(delay)) return;
      const id = later(() => { pending.delete(delay); sync(); }, delay);
      pending.set(delay, id);
    }

    // Clicks open lightboxes; Escape closes them. Both paths need a look at
    // the DOM after Bilibili has had a chance to render the layer.
    function onInteract(event) {
      if (event?.type === 'keydown' && !['Enter',' ','Escape'].includes(event.key)) return;
      schedule(SETTLE_DELAY);
      schedule(RECHECK_DELAY);
    }

    function start() {
      if (started) return;
      started = true;
      if (typeof MutationObserver === 'function' && doc.body) {
        observer = new MutationObserver(() => schedule(30));
        observer.observe(doc.body, { childList: true });
      }
      if (doc.addEventListener) {
        doc.addEventListener('click', onInteract, true);
        doc.addEventListener('keydown', onInteract, true);
        listening = true;
      }
      sync();
    }

    function stop() {
      started = false;
      clearTimers();
      if (observer) observer.disconnect();
      observer = null;
      if (listening && doc.removeEventListener) {
        doc.removeEventListener('click', onInteract, true);
        doc.removeEventListener('keydown', onInteract, true);
      }
      listening = false;
      apply(false);
    }

    return { start, stop, sync, isActive: () => active };
  }

  return { createGuard, isFullscreenOverlay, MIN_Z_INDEX };
});

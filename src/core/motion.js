(function init(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeMotion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createMotion() {
  // Visual-only coordination layer. It never owns data, routing or media: the
  // shell decides *whether* a render happens, this module only softens how the
  // already-committed DOM change looks. Every entry point is allowed to bail.
  const LIMITS = {
    maxVisibleCards: 24, // measured cards per flip; more means a jump is safer
    maxGeometryReads: 32, // also bound work on long lists without preview observers
    maxNewCards: 8, // fade-in budget for freshly inserted cards
    minDistance: 0.5, // px; ignore sub-pixel settling
    duration: 320,
    durationSubtle: 180,
    enterDuration: 280,
    enterRise: 12,
  };
  const EASING = 'cubic-bezier(.16,1,.3,1)';
  const REASONS = new Set(['reconcile', 'append', 'route']);

  function shouldAnimate(input = {}) {
    const strategy = input.strategy || 'replace';
    if (strategy !== 'replace') return false; // decorate/adapt/passthrough stay native
    if (input.motionMode === 'none') return false;
    if (input.reducedMotion) return false;
    if (input.reason && !REASONS.has(input.reason)) return false;
    if (input.previewActive) return false; // never fly a card that is playing media
    const visible = Number(input.visibleCardCount);
    if (Number.isFinite(visible) && visible > LIMITS.maxVisibleCards) return false;
    return true;
  }

  function createController(doc = typeof document !== 'undefined' ? document : null, options = {}) {
    const win = doc && (doc.defaultView || doc.parentWindow) || (typeof window !== 'undefined' ? window : null);
    const previewActive = typeof options.previewActive === 'function' ? options.previewActive : () => false;
    const shouldMeasure = typeof options.shouldMeasure === 'function' ? options.shouldMeasure : () => true;
    const limits = { ...LIMITS, ...(options.limits || {}) };
    const running = new Map(); // element -> Animation
    let tilt = null;
    let version = 0;

    function motionMode() {
      const value = doc && doc.documentElement && doc.documentElement.dataset
        ? doc.documentElement.dataset.btMotion
        : '';
      return value === 'subtle' || value === 'none' ? value : 'full';
    }
    function reducedMotion() {
      return Boolean(win && typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
    function viewportHeight() {
      return Number(win && (win.innerHeight || doc && doc.documentElement && doc.documentElement.clientHeight)) || 900;
    }
    function themeRevealActive() {
      return Boolean(doc && doc.documentElement && doc.documentElement.classList.contains('bt-theme-reveal'));
    }
    // Public contract: the shell and tests read the same decision the coordinator uses.
    function allowed(reason, extra = {}) {
      if (doc && doc.hidden) return false;
      if (themeRevealActive()) return false; // root View Transition owns the frame
      return shouldAnimate({
        strategy: extra.strategy || 'replace',
        reason,
        motionMode: motionMode(),
        reducedMotion: reducedMotion(),
        previewActive: extra.previewActive === undefined ? previewActive() : extra.previewActive,
        visibleCardCount: extra.visibleCardCount,
      });
    }

    function stop(node) {
      const animation = running.get(node);
      if (!animation) return;
      running.delete(node);
      try { animation.cancel(); } catch {}
    }
    function cancelAnimations() {
      for (const [node, animation] of running) {
        running.delete(node);
        try { animation.cancel(); } catch {}
      }
    }
    function cancel() {
      resetTilt();
      version += 1; // invalidates any handle measured before this point
      cancelAnimations();
    }
    function resetTilt() {
      if (!tilt) return;
      const {thumb, frame, listeners} = tilt;
      tilt = null;
      listeners.abort();
      if (frame !== null) win.cancelAnimationFrame(frame);
      thumb.style.removeProperty('--bt-tilt');
      thumb.classList.remove('is-tilting');
    }
    // Measure the stationary link, never its tilted child. Only the hovered
    // cover tracks the pointer and only one transform is committed per frame.
    function bindDepth(outlet) {
      if (!win?.matchMedia || !win.requestAnimationFrame) return;
      const reduce = win.matchMedia('(prefers-reduced-motion: reduce)');
      const enabled = () => motionMode()==='full' && doc.documentElement.classList.contains('bt-depth-motion')
        && !doc.hidden && !reduce.matches && !themeRevealActive();
      function enter(event) {
        if (event.pointerType==='touch' || event.buttons || !enabled()) return;
        const link = event.target.closest?.('.bt-thumb-link,.bt-search-thumb');
        if (!link || link===tilt?.link) return;
        const thumb = link.querySelector('.bt-thumb');
        if (!thumb || thumb.classList.contains('bt-preview-active')) return;
        resetTilt();
        const listeners = new AbortController();
        const options = {passive:true,signal:listeners.signal};
        const state = tilt = {link,thumb,listeners,frame:null};
        const paint = () => {
          state.frame = null;
          if (!link.isConnected || !enabled() || thumb.classList.contains('bt-preview-active')) { resetTilt(); return; }
          if (!state.bounds) {
            state.bounds = link.getBoundingClientRect();
            thumb.classList.add('is-tilting');
          }
          const rect = state.bounds;
          if (!rect.width || !rect.height) { resetTilt(); return; }
          const unit = value => Math.max(-1,Math.min(1,2*value-1));
          const x = unit((state.x-rect.left)/rect.width);
          const y = unit((state.y-rect.top)/rect.height);
          // Lift the near edge, limiting its travel on wide covers.
          const angleX = y*Math.min(2.4,480/rect.height);
          const angleY = -x*Math.min(1.8,480/rect.width);
          thumb.style.setProperty('--bt-tilt',`rotateX(${angleX.toFixed(2)}deg) rotateY(${angleY.toFixed(2)}deg)`);
        };
        const move = point => {
          state.x = point.clientX;
          state.y = point.clientY;
          if (state.frame===null) state.frame = win.requestAnimationFrame(paint);
        };
        link.addEventListener('pointermove',move,options);
        for (const type of ['pointerleave','pointercancel','playing']) link.addEventListener(type,resetTilt,{...options,capture:type==='playing'});
        win.addEventListener('scroll',resetTilt,{...options,capture:true});
        win.addEventListener('resize',resetTilt,options);
        win.addEventListener('blur',resetTilt,options);
        reduce.addEventListener('change',resetTilt,options);
        move(event);
      }
      outlet.addEventListener('pointerover',enter,{passive:true});
      return () => { outlet.removeEventListener('pointerover',enter); resetTilt(); };
    }
    function track(node, animation) {
      if (!animation) return;
      running.set(node, animation);
      const done = () => { if (running.get(node) === animation) running.delete(node); };
      Promise.resolve(animation.finished).then(done, done);
    }
    function canAnimateNode(node) {
      return Boolean(node && node.isConnected && typeof node.animate === 'function');
    }

    // Snapshot visible, keyed cards before a same-route reconcile. Returns null
    // whenever the frame is not worth animating, so callers can skip the work.
    function measure(container, articles) {
      if (!container || !allowed('reconcile')) return null;
      cancelAnimations(); // never stack two flips on the same nodes
      const id = ++version;
      const height = viewportHeight();
      const cards = [];
      const nodes = new Set();
      let reads = 0;
      for (const node of articles || container.querySelectorAll('article')) {
        if (!node.__btCardKey || !shouldMeasure(node)) continue;
        if (++reads > limits.maxGeometryReads) break;
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        if (rect.top + rect.height <= 0 || rect.top >= height) continue;
        cards.push({ node, rect: { left: rect.left, top: rect.top } });
        nodes.add(node);
        if (cards.length > limits.maxVisibleCards) return null;
      }
      if (!cards.length) return null;
      return { version: id, cards, nodes };
    }

    function play(handle) {
      if (!handle || handle.version !== version) return 0;
      if (!allowed('reconcile', { visibleCardCount: handle.cards.length })) return 0;
      const duration = motionMode() === 'subtle' ? limits.durationSubtle : limits.duration;
      // A reorder can cross the whole grid; only movement that leaves the
      // viewport reads as a layout jump instead of a reorder.
      const maxShiftX = Math.max(1200, Number(win && win.innerWidth) || 1600);
      const maxShiftY = Math.max(900, viewportHeight() * 1.4);
      const shifts = [];
      for (const entry of handle.cards) {
        const node = entry.node;
        if (!canAnimateNode(node)) continue;
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const dx = entry.rect.left - rect.left;
        const dy = entry.rect.top - rect.top;
        if (Math.abs(dx) < limits.minDistance && Math.abs(dy) < limits.minDistance) continue;
        if (Math.abs(dx) > maxShiftX || Math.abs(dy) > maxShiftY) continue;
        shifts.push({node,dx,dy});
      }
      // Finish reading layout before starting any compositor animations.
      for (const {node,dx,dy} of shifts) {
        stop(node);
        // additive transform keeps any hover CSS transform the card already owns
        track(node, node.animate(
          [{ transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)` }, { transform: 'translate(0px, 0px)' }],
          { duration, easing: EASING, composite: 'add', fill: 'none' }
        ));
      }
      return shifts.length;
    }

    // The append renderer supplies the new cards directly, so long feeds do
    // not need a full before/after scan to decide which cards may animate.
    function enterNew(cards) {
      if (!cards || !allowed('append')) return 0;
      const height = viewportHeight();
      const duration = motionMode() === 'subtle' ? limits.durationSubtle : limits.enterDuration;
      const entering = [];
      let reads = 0;
      for (const node of cards) {
        if (entering.length >= limits.maxNewCards || reads >= limits.maxGeometryReads) break;
        if (!canAnimateNode(node)) continue;
        reads++;
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        if (rect.top + rect.height <= 0 || rect.top > height + 200) continue;
        entering.push(node);
      }
      for (const node of entering) {
        stop(node);
        track(node, node.animate(
          [
            { opacity: 0, transform: `translateY(${limits.enterRise}px) scale(.985)` },
            { opacity: 1, transform: 'translateY(-1px) scale(1.002)', offset: .72 },
            { opacity: 1, transform: 'translateY(0px) scale(1)' },
          ],
          { duration, easing: EASING, fill: 'none' }
        ));
      }
      return entering.length;
    }

    function prepare() {
      // Called just before a mutation: a card that is still flying would keep a
      // composited transform while its subtree is rewritten.
      if (running.size) cancelAnimations();
      resetTilt();
    }
    function isActive() { return running.size > 0; }
    function destroy() { cancel(); running.clear(); }

    return { shouldAnimate, allowed, measure, play, enterNew, bindDepth, prepare, cancel, isActive, destroy, motionMode, reducedMotion };
  }

  return { LIMITS, EASING, shouldAnimate, createController };
});

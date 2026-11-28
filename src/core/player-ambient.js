(function init(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubePlayerAmbient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createPlayerAmbientModule() {
  // Blur the small frame before it is enlarged instead of filtering a full
  // player-sized layer. Keep frame copies within a separate 30 fps budget so
  // high-frame-rate playback leaves more time for the native picture.
  const FRAME_EDGE = 48;
  const FRAME_INTERVAL = 1000 / 30;
  // Below this many CSS pixels of margin the blurred copy is not worth a frame
  // copy per video frame. The windowed player reserves 56 px for the native
  // danmaku bar, which leaves a ~10 px letterbox on a 16:9 video. Fullscreen
  // modes hide that bar and can use a smaller threshold.
  const MIN_MARGIN = 24;
  const MIN_FULLSCREEN_MARGIN = 12;
  const MEDIA_EVENTS = ['loadedmetadata', 'loadeddata', 'playing', 'pause', 'seeked', 'emptied', 'waiting', 'ended', 'error', 'resize'];

  function createController(doc = document) {
    const view = doc.defaultView || globalThis;
    let host = null, video = null, perch = null, canvas = null, context = null;
    let mutationObserver = null, resizeObserver = null, intersectionObserver = null;
    let frameTimer = null, frameRequest = null, frameVideo = null, frameGeneration = 0;
    let lastDrawMediaTime = null;
    let canvasRepairTimer = null;
    let enabled = false, waiting = false, failed = false, inView = true;
    let clipTarget = null, clipOriginal = '', clipPriority = '';

    function stopFrames() {
      frameGeneration += 1;
      if (frameTimer != null) view.clearTimeout(frameTimer);
      if (frameRequest != null && frameVideo && typeof frameVideo.cancelVideoFrameCallback === 'function') frameVideo.cancelVideoFrameCallback(frameRequest);
      frameTimer = null;
      frameRequest = null;
      frameVideo = null;
    }

    // The native <video> paints the area outside its picture as an opaque
    // black letterbox, so a canvas behind the element is invisible in exactly
    // the cases the background is for. Clip the video to the picture while the
    // background is active; the uncovered box then shows the canvas.
    function clearVideoClip() {
      if (!clipTarget) return;
      if (clipOriginal) clipTarget.style.setProperty('clip-path', clipOriginal, clipPriority);
      else clipTarget.style.removeProperty('clip-path');
      clipTarget = null;
      clipOriginal = '';
      clipPriority = '';
    }

    function setVideoClip(value) {
      if (!value || !video) { clearVideoClip(); return; }
      if (clipTarget !== video) {
        clearVideoClip();
        clipTarget = video;
        clipOriginal = video.style.getPropertyValue('clip-path') || '';
        clipPriority = video.style.getPropertyPriority('clip-path');
      }
      if (video.style.getPropertyValue('clip-path') !== value || video.style.getPropertyPriority('clip-path') !== 'important') {
        video.style.setProperty('clip-path', value, 'important');
      }
    }

    function releaseCanvas() {
      if (!canvas) return;
      // Reset the backing store and queued draws before the canvas can linger
      // in browser rendering or mutation records.
      canvas.width = 0;
      canvas.height = 0;
      canvas.remove();
      canvas = null;
      context = null;
      lastDrawMediaTime = null;
    }

    function removeBackground() {
      stopFrames();
      if (perch) perch.classList.remove('bt-player-ambient-active');
      releaseCanvas();
      clearVideoClip();
    }

    function clearCanvasRepair() {
      if (canvasRepairTimer != null) view.clearTimeout(canvasRepairTimer);
      canvasRepairTimer = null;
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

    // Geometry of the picture inside the video element. Both the margin check
    // and the clip use this, so the canvas and the hole it shows through always
    // agree on where the picture is.
    function paintGeometry() {
      if (!video || !perch || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
      const box = video.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) return null;
      const style = view.getComputedStyle(video);
      const fit = style.objectFit;
      const intrinsicWidth = video.videoWidth;
      const intrinsicHeight = video.videoHeight;
      let width = box.width, height = box.height;
      if (fit === 'contain' || fit === 'scale-down') {
        const scale = Math.min(box.width / intrinsicWidth, box.height / intrinsicHeight);
        const limit = fit === 'scale-down' ? Math.min(1, scale) : scale;
        width = intrinsicWidth * limit;
        height = intrinsicHeight * limit;
      } else if (fit === 'none') {
        width = intrinsicWidth;
        height = intrinsicHeight;
      }
      const [left, top] = objectOffset(style.objectPosition, box.width - width, box.height - height);
      return { box, width, height, left, top };
    }

    // Largest visible margin, in CSS pixels, between the player box and the
    // painted picture. Measuring the paint area (not just the element box)
    // keeps the background off for the near-16:9 letterbox our own danmaku
    // reservation creates, while keeping it for real 4:3, 21:9 and portrait
    // sources.
    function marginSize(geometry) {
      if (!geometry) return 0;
      const outer = perch.getBoundingClientRect();
      if (outer.width < 2 || outer.height < 2) return 0;
      return Math.max(0, outer.width - geometry.width, outer.height - geometry.height);
    }

    function minMargin() {
      const html = doc.documentElement;
      return html && (html.classList.contains('bt-player-web-fullscreen') || html.classList.contains('bt-player-browser-fullscreen'))
        ? MIN_FULLSCREEN_MARGIN
        : MIN_MARGIN;
    }

    function clipValue(geometry) {
      if (!geometry) return '';
      const right = geometry.box.width - geometry.width - geometry.left;
      const bottom = geometry.box.height - geometry.height - geometry.top;
      if (geometry.left < .5 && geometry.top < .5 && right < .5 && bottom < .5) return '';
      const px = value => Math.max(0, Math.round(value * 100) / 100);
      return `inset(${px(geometry.top)}px ${px(right)}px ${px(bottom)}px ${px(geometry.left)}px)`;
    }

    function scheduleFrame() {
      if (!canvas || !video || doc.hidden || video.paused || video.ended || waiting || frameRequest != null || frameTimer != null) return;
      const source = video, generation = frameGeneration;
      if (typeof video.requestVideoFrameCallback === 'function' && typeof video.cancelVideoFrameCallback === 'function') {
        frameVideo = video;
        frameRequest = video.requestVideoFrameCallback((_, metadata) => {
          if (generation === frameGeneration && source === video) onVideoFrame(metadata);
        });
      } else {
        frameTimer = view.setTimeout(() => {
          if (generation !== frameGeneration || source !== video) return;
          frameTimer = null;
          drawFrame(video.currentTime);
          scheduleFrame();
        }, FRAME_INTERVAL);
      }
    }

    function onVideoFrame(metadata) {
      frameRequest = null;
      frameVideo = null;
      const mediaTime = metadata?.mediaTime ?? video.currentTime;
      // Media timestamps keep 24/25/30 fps material in step even when the
      // display delivers callbacks at uneven intervals.
      const interval = (mediaTime - lastDrawMediaTime) * 1000 / (Math.abs(video.playbackRate) || 1);
      if (lastDrawMediaTime === null || interval < 0 || interval >= FRAME_INTERVAL - 1) drawFrame(mediaTime);
      scheduleFrame();
    }

    function drawFrame(mediaTime) {
      if (!enabled || !video || !canvas || doc.hidden || failed || video.readyState < 2) return;
      try {
        const scale = Math.min(1, FRAME_EDGE / Math.max(video.videoWidth, video.videoHeight));
        const width = Math.max(1, Math.round(video.videoWidth * scale));
        const height = Math.max(1, Math.round(video.videoHeight * scale));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width; canvas.height = height;
          // Resizing a canvas resets its drawing state.
          context.filter = 'blur(1.5px) brightness(.65) saturate(1.1)';
        }
        context.drawImage(video, 0, 0, width, height);
        lastDrawMediaTime = mediaTime;
        if (!perch.classList.contains('bt-player-ambient-active')) perch.classList.add('bt-player-ambient-active');
      } catch {
        // Some protected or unavailable media cannot be drawn to a canvas.
        failed = true;
        removeBackground();
      }
    }

    function update() {
      const geometry = enabled && video && perch && !doc.hidden && inView && !failed ? paintGeometry() : null;
      if (!geometry || marginSize(geometry) < minMargin()) {
        removeBackground();
        return;
      }
      if (canvas && canvas.parentElement !== perch) {
        // An isolated native removal can be repaired. If the page removes the
        // replacement in the same task, return the surface to the native video.
        if (canvasRepairTimer != null) {
          failed = true;
          removeBackground();
          return;
        }
        canvasRepairTimer = view.setTimeout(() => { canvasRepairTimer = null; }, 0);
        releaseCanvas();
      }
      if (!canvas) {
        canvas = doc.createElement('canvas');
        canvas.className = 'bt-player-ambient';
        canvas.dataset.btOwned = 'true';
        canvas.setAttribute('aria-hidden', 'true');
        context = canvas.getContext('2d', { alpha: false });
        if (!context) { failed = true; removeBackground(); return; }
        perch.prepend(canvas);
      }
      if (lastDrawMediaTime === null) drawFrame(video.currentTime);
      if (!canvas) return;
      setVideoClip(clipValue(geometry));
      if (video.paused || video.ended || waiting) stopFrames();
      else scheduleFrame();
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
      if (!enabled || !host || host.isConnected === false) { removeBackground(); return; }
      const nextPerch = host.querySelector('.bpx-player-video-perch');
      const nextVideo = nextPerch && nextPerch.querySelector('.bpx-player-video-wrap video');
      if (nextVideo !== video || nextPerch !== perch) {
        removeBackground();
        clearCanvasRepair();
        if (resizeObserver) resizeObserver.disconnect();
        if (intersectionObserver) intersectionObserver.disconnect();
        video = nextVideo || null;
        perch = nextPerch || null;
        waiting = false;
        failed = false;
        inView = true;
        if (resizeObserver && perch) resizeObserver.observe(perch);
        if (resizeObserver && video) resizeObserver.observe(video);
        if (intersectionObserver && perch) intersectionObserver.observe(perch);
      }
      const anchor = video || perch || host.querySelector('.bpx-player-video-area') || host.querySelector('.bpx-player-container') || host;
      watchPath(anchor, !video);
      update();
    }

    function onMedia(event) {
      if (event.target !== video) { if (event.type === 'loadedmetadata' || event.type === 'loadeddata') refresh(); return; }
      if (event.type === 'emptied' || event.type === 'error') {
        failed = false;
        waiting = false;
        removeBackground();
        return;
      }
      if (event.type === 'waiting') waiting = true;
      if (event.type === 'playing' || event.type === 'loadeddata') { waiting = false; failed = false; }
      if (['pause', 'ended', 'seeked', 'loadeddata', 'resize'].includes(event.type)) lastDrawMediaTime = null;
      update();
    }

    function onPlayerChildrenChanged(records) {
      if ((video && (!host.contains(perch) || !perch.contains(video))) || (canvas && canvas.parentElement !== perch)) {
        refresh();
        return;
      }
      const picture = '.bpx-player-video-perch,.bpx-player-video-wrap video';
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (node.nodeType === 1 && (node.matches(picture) || (node.firstElementChild && node.querySelector(picture)))) {
            refresh();
            return;
          }
        }
      }
    }

    function mount(nextHost, nextEnabled = true) {
      destroy();
      host = nextHost || null;
      enabled = Boolean(nextEnabled && host);
      if (!enabled) return;
      for (const event of MEDIA_EVENTS) host.addEventListener(event, onMedia, true);
      doc.addEventListener('visibilitychange', update);
      if (typeof view.MutationObserver === 'function') mutationObserver = new view.MutationObserver(onPlayerChildrenChanged);
      if (typeof view.ResizeObserver === 'function') resizeObserver = new view.ResizeObserver(update);
      if (typeof view.IntersectionObserver === 'function') intersectionObserver = new view.IntersectionObserver(entries => {
        const entry = entries.find(item => item.target === perch);
        if (!entry || inView === entry.isIntersecting) return;
        inView = entry.isIntersecting;
        update();
      });
      refresh();
    }

    function setEnabled(nextEnabled) {
      const nextHost = host;
      if (Boolean(nextEnabled) === enabled) return;
      mount(nextHost, nextEnabled);
    }

    function destroy() {
      removeBackground();
      clearCanvasRepair();
      if (host) for (const event of MEDIA_EVENTS) host.removeEventListener(event, onMedia, true);
      doc.removeEventListener('visibilitychange', update);
      if (mutationObserver) mutationObserver.disconnect();
      if (resizeObserver) resizeObserver.disconnect();
      if (intersectionObserver) intersectionObserver.disconnect();
      mutationObserver = null; resizeObserver = null; intersectionObserver = null;
      host = null; video = null; perch = null; enabled = false; waiting = false; failed = false; inView = true;
    }

    return { mount, setEnabled, refresh, destroy };
  }

  return { createController, FRAME_EDGE, FRAME_INTERVAL, MIN_MARGIN, MIN_FULLSCREEN_MARGIN };
});

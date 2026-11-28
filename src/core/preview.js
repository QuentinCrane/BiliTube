(function init(root, factory) {
  const model = root && root.BiliTubePreviewModel || (typeof require === 'function' ? require('./preview-model.js') : null);
  const api = factory(model);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubePreview = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createPreviewModule(Model) {
  const T = (key, fallback, substitutions) => {
    const i18n = typeof globalThis !== 'undefined' && globalThis.BiliTubeI18n;
    return i18n && typeof i18n.t === 'function' ? i18n.t(key, fallback, substitutions) : fallback;
  };
  const FIRST_FRAME_TIMEOUT = 4000;
  const STREAM_TTL = 150000;
  const MISSING_STREAM_TTL = 30000;

  function createController(options = {}) {
    const requestMedia = options.requestMedia || (() => {});
    const getDelay = options.getDelay || (() => 500);
    const shouldRetain = options.shouldRetain || (() => false);
    const cached = new Map();
    const loading = new Set();
    let active = null;
    const offscreen = new WeakSet();
    const bindings = new Map();
    const doc = typeof document !== 'undefined' ? document : null;
    const onVisibilityChange = () => { if (doc.hidden) cleanupActive(); };
    const trackPointer=event=>{if(active)active.point={x:event.clientX,y:event.clientY};};
    const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!bindings.has(entry.target)) continue;
        if (entry.isIntersecting) offscreen.delete(entry.target);
        else {
          offscreen.add(entry.target);
          if (active && active.card === entry.target && !shouldRetain()) cleanupActive();
        }
      }
    }, { rootMargin: '240px 0px' }) : null;

    function cleanupActive() {
      if (!active) return;
      const session = active;
      active = null;
      if(doc)doc.removeEventListener('visibilitychange',onVisibilityChange);
      if(typeof document!=='undefined')document.removeEventListener('pointermove',trackPointer,true);
      clearTimeout(session.timer);
      clearTimeout(session.leaveTimer);
      if (session.nativePlaying) session.host.removeEventListener('playing', session.nativePlaying, true);
      releaseMedia(session);
    }

    function releaseMedia(session) {
      const { video, layer, host } = session;
      if (!video) return;
      clearTimeout(session.firstFrameTimer);
      session.firstFrameTimer = null;
      session.video = null;
      session.layer = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
      layer.remove();
      host.classList.remove('bt-preview-active');
    }

    function nativeIsPlaying(session) {
      const video = session.nativeMedia?.();
      return Boolean(video && video.readyState >= 2 && !video.paused && !video.ended);
    }

    function mountMedia(session, url, backupUrl = '') {
      if (!session || active !== session || !url) return;
      if (session.host.isConnected === false || nativeIsPlaying(session)) { cleanupActive(); return; }
      const layer = document.createElement('div');
      layer.className = 'bt-preview-layer';
      layer.hidden = true;
      const video = document.createElement('video');
      video.className = 'bt-preview-video';
      video.muted = true; video.autoplay = true; video.loop = true; video.playsInline = true; video.preload = 'metadata';

      const progress = document.createElement('div');
      progress.className = 'bt-preview-progress';
      progress.tabIndex = 0;
      progress.setAttribute('role', 'slider');
      progress.setAttribute('aria-label', T('preview_progress','预览进度'));
      progress.setAttribute('aria-valuemin', '0');
      progress.setAttribute('aria-valuemax', '100');
      progress.setAttribute('aria-valuenow', '0');
      const rail = document.createElement('div'); rail.className = 'bt-preview-progress-rail';
      const fill = document.createElement('div'); fill.className = 'bt-preview-progress-fill';
      const thumb = document.createElement('div'); thumb.className = 'bt-preview-progress-thumb';
      rail.append(fill, thumb); progress.append(rail); layer.append(video, progress);

      session.host.append(layer);
      session.layer = layer; session.video = video;
      video.addEventListener('playing', () => {
        if (active !== session || session.video !== video) return;
        clearTimeout(session.firstFrameTimer);
        session.firstFrameTimer = null;
        layer.hidden = false;
        session.host.classList.add('bt-preview-active');
      }, { once: true });
      let dragging = false;

      function sync() {
        if (!Number.isFinite(video.duration) || video.duration <= 0) return;
        const ratio = Math.max(0, Math.min(1, video.currentTime / video.duration));
        const pct = ratio * 100;
        fill.style.width = `${pct}%`;
        thumb.style.left = `${pct}%`;
        progress.setAttribute('aria-valuenow', String(Math.round(pct)));
      }
      function seekFromPointer(event) {
        if (!Number.isFinite(video.duration) || video.duration <= 0) return;
        const rect = progress.getBoundingClientRect();
        if (!rect.width) return;
        const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
        video.currentTime = ratio * video.duration;
        sync();
      }
      progress.addEventListener('pointerdown', (event) => {
        event.preventDefault(); event.stopPropagation(); dragging = true;
        try { progress.setPointerCapture(event.pointerId); } catch {}
        seekFromPointer(event);
      });
      progress.addEventListener('pointermove', (event) => {
        if (!dragging) return;
        event.preventDefault(); event.stopPropagation(); seekFromPointer(event);
      });
      const endDrag = (event) => {
        if (!dragging) return;
        dragging = false; event.preventDefault(); event.stopPropagation();
        try { progress.releasePointerCapture(event.pointerId); } catch {}
      };
      progress.addEventListener('pointerup', endDrag);
      progress.addEventListener('pointercancel', endDrag);
      progress.addEventListener('keydown', event => {
        if (!Number.isFinite(video.duration) || !video.duration || event.altKey || event.ctrlKey || event.metaKey) return;
        const positions = {ArrowLeft:video.currentTime-5,ArrowRight:video.currentTime+5,Home:0,End:video.duration};
        if (!Object.hasOwn(positions,event.key)) return;
        event.preventDefault(); event.stopPropagation();
        video.currentTime=Math.max(0,Math.min(video.duration,positions[event.key]));
        sync();
      });
      progress.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); });
      video.addEventListener('timeupdate', sync);
      video.addEventListener('loadedmetadata', sync);
      const fail = () => {
        if (active !== session || session.video !== video) return;
        const current = cached.get(session.key);
        if (current?.url === url) cached.set(session.key, backupUrl
          ? { ...current, url:backupUrl, backupUrl:'' }
          : { url:'', expiresAt:Date.now()+MISSING_STREAM_TTL });
        if (!backupUrl || session.leaveTimer) { cleanupActive(); return; }
        releaseMedia(session);
        mountMedia(session, backupUrl);
      };
      video.addEventListener('error', fail, { once: true });
      session.firstFrameTimer = setTimeout(fail, FIRST_FRAME_TIMEOUT);
      video.src = url;
      const p = video.play();
      if (p && typeof p.catch === 'function') p.catch(error => {
        if (error?.name !== 'NotAllowedError') fail();
        else if (active === session && session.video === video) cleanupActive();
      });
    }

    function begin(id, host, card, event, options) {
      if(doc&&doc.hidden)return;
      if(active&&active.card===card){if(active.leaveTimer){clearTimeout(active.leaveTimer);active.leaveTimer=null;}return;}
      cleanupActive();
      const cid = Number(card.__btCardItem?.cid) || 0;
      const key = JSON.stringify([id,cid]);
      const session = { key, host, card, timer: null, leaveTimer: null, layer: null, video: null, nativeMedia:options.nativeMedia };
      if (nativeIsPlaying(session)) return;
      if(event&&Number.isFinite(event.clientX))session.point={x:event.clientX,y:event.clientY};
      active = session;
      if (session.nativeMedia) {
        session.nativePlaying = event => {
          if (active === session && event.target === session.nativeMedia()) cleanupActive();
        };
        host.addEventListener('playing', session.nativePlaying, true);
      }
      if(doc)doc.addEventListener('visibilitychange',onVisibilityChange);
      if(typeof document!=='undefined')document.addEventListener('pointermove',trackPointer,{capture:true,passive:true});
      session.timer = setTimeout(() => {
        session.timer = null;
        if (active !== session) return;
        if (host.isConnected === false || nativeIsPlaying(session)) { cleanupActive(); return; }
        const known = cached.get(key);
        if (known && known.expiresAt > Date.now()) {
          cached.delete(key); cached.set(key,known);
          if(known.url)mountMedia(session,known.url,known.backupUrl);else cleanupActive();
        } else if (!loading.has(key)) {
          loading.add(key);
          Promise.resolve(requestMedia(id,cid)).catch(()=>resolve(id,'',cid)).finally(()=>loading.delete(key));
        }
      }, Math.min(2000, Math.max(Number(options.minDelay) || 0, Number(getDelay()) || 500)));
    }

    function bind(card, item, host, options = {}) {
      if (!card || !item || !item.bvid || !host) return () => {};
      if(active&&active.card===card&&active.host!==host)cleanupActive();
      if (bindings.has(card)) bindings.get(card)();
      const id = String(item.bvid);
      if (observer) observer.observe(card);
      const enter = (event) => {
        if(event?.pointerType==='touch')return;
        if (active && active.card === card && active.leaveTimer) { clearTimeout(active.leaveTimer); active.leaveTimer = null; return; }
        if (!offscreen.has(card)) begin(id, host, card, event, options);
      };
      const leave = () => {
        if (!active || active.card !== card) return;
        if(shouldRetain())return;
        if (active.leaveTimer) clearTimeout(active.leaveTimer);
        active.leaveTimer = setTimeout(() => { if (active && active.card === card && !shouldRetain()) cleanupActive(); }, 120);
      };
      const focusout = (event) => { if (!card.contains(event.relatedTarget)) leave(); };
      const focusin = event => { if(event.target.matches?.(':focus-visible'))begin(id,host,card,event,options); };
      const pointerleave = () => { if(!card.contains(doc?.activeElement))leave(); };
      card.addEventListener('pointerenter', enter);
      card.addEventListener('pointerleave', pointerleave);
      card.addEventListener('focusin', focusin);
      card.addEventListener('focusout', focusout);
      let bound = true;
      const unbind = () => {
        if (!bound) return;
        bound = false;
        card.removeEventListener('pointerenter', enter);
        card.removeEventListener('pointerleave', pointerleave);
        card.removeEventListener('focusin', focusin);
        card.removeEventListener('focusout', focusout);
        if (observer) observer.unobserve(card);
        offscreen.delete(card);
        bindings.delete(card);
        if (active?.card === card) cleanupActive();
      };
      bindings.set(card, unbind);
      if (options.initialEvent) enter(options.initialEvent);
      return unbind;
    }

    function resolve(id, url, cid=0, backupUrl='') {
      const key = JSON.stringify([String(id),Number(cid)||0]);
      if (url === backupUrl) backupUrl = '';
      // Keep playable URLs within the worker's 180 s cache and avoid repeated reads for unavailable previews.
      cached.delete(key);
      cached.set(key, { url, backupUrl, expiresAt:Date.now() + (url ? STREAM_TTL : MISSING_STREAM_TTL) });
      while(cached.size>64)cached.delete(cached.keys().next().value);
      if (active && active.key === key && !active.timer && !active.video) {
        if(url)mountMedia(active,url,backupUrl);else cleanupActive();
      }
    }

    function destroy() {
      cleanupActive();
      for (const unbind of bindings.values()) unbind();
      if (observer) observer.disconnect();
    }

    function prune(){for(const [card,unbind] of bindings)if(!card.isConnected){if(active&&active.card===card)cleanupActive();unbind();}}
    // Read-only probe for the motion layer: a playing preview must never become
    // a flipped element, otherwise the video layer is re-composited mid-frame.
    function isActive(){return Boolean(active);}
    // Reuse the preview observer's 240px margin for optional layout animation.
    // Unknown or unbound cards stay eligible until an observation arrives.
    function isKnownOffscreen(card){return offscreen.has(card);}
    function resume(){
      if(!active||shouldRetain()||typeof active.card.matches!=='function')return;
      const rect=active.point&&active.card.getBoundingClientRect();
      const inside=rect&&active.point.x>=rect.left&&active.point.x<=rect.right&&active.point.y>=rect.top&&active.point.y<=rect.bottom;
      if(!inside&&!active.card.matches(':hover')&&!active.card.contains(document.activeElement))cleanupActive();
    }

    return { bind, resolve, destroy, prune, resume, isActive, isKnownOffscreen, seekTime: Model && Model.seekTime };
  }
  return { createController };
});

(function init(root, factory) {
  const ui = root && root.BiliTubeUI || (typeof require === 'function' ? require('./ui.js') : null);
  const extract = root && root.BiliTubeExtract || (typeof require === 'function' ? require('./extract.js') : null);
  const ambient = root && root.BiliTubePlayerAmbient || (typeof require === 'function' ? require('./player-ambient.js') : null);
  const interpolator = root && root.BiliTubePlayerInterpolator || (typeof require === 'function' ? require('./player-interpolator.js') : null);
  const overlay = root && root.BiliTubeNativeOverlay || (typeof require === 'function' ? require('./native-overlay.js') : null);
  const api = factory(ui, extract, ambient, interpolator, overlay);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeWatch = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createWatchModule(UI, Extract, Ambient, Interpolator, Overlay) {
  const T = (key, fallback, substitutions) => {
    const i18n = typeof globalThis !== 'undefined' && globalThis.BiliTubeI18n;
    return i18n && typeof i18n.t === 'function' ? i18n.t(key, fallback, substitutions) : fallback;
  };
  const MAX_RETRIES = 24;
  const DETAIL_ROWS_PROPERTY = '--bt-watch-detail-rows';
  const REGION_DEFS = [
    { marker: 'bt-watch-native-layout', selectors: ['.video-container-v1', '#mirror-vdcon.video-container-v1', '.video-page-container', '.video-container'] },
    { marker: 'bt-native-watch-main', selectors: ['.video-container-v1 > .left-container', '#mirror-vdcon.video-container-v1 > .left-container', '.video-page-container > .left-container'] },
    { marker: 'bt-native-watch-aside', selectors: ['.video-container-v1 > .right-container', '#mirror-vdcon.video-container-v1 > .right-container', '.video-page-container > .right-container'] },
    { marker: 'bt-native-watch-aside-inner', selectors: ['.right-container > .right-container-inner', '.right-container-inner', '.video-right-container'] },
    { marker: 'bt-native-watch-player-host', selectors: ['#playerWrap', '#bilibili-player-wrap', '.video-player-container', '.player-wrap', '#bilibili-player', '#bilibiliPlayer'] },
    { marker: 'bt-native-watch-info', selectors: ['.video-info-container', '#viewbox_report', '.video-info-v1'] },
    { marker: 'bt-native-watch-up', selectors: ['.up-panel-container', '.up-info-container', '.members-info-container', '.membersinfo-normal'] },
    { marker: 'bt-native-watch-toolbar', selectors: ['#arc_toolbar_report', '.video-toolbar-container', '.video-toolbar-v1', '.video-toolbar'] },
    { marker: 'bt-native-watch-description', selectors: ['#v_desc', '.video-desc-container', '.video-desc'] },
    { marker: 'bt-native-watch-comments', selectors: ['#comment-module', '#comment-body', '#commentapp', '.commentapp', '.comment-container', '.bili-comment-container', '.bb-comment', 'bili-comments'] },
    { marker: 'bt-native-watch-related', selectors: ['.recommend-list-v1', '.recommend-list', '.rec-list', '.next-play', '.video-page-card-small-list', '.video-card-list', '.related-list', '[class*=recommend_wrap]'] },
  ].map(def => ({ ...def, selector: def.selectors.join(',') }));
  const REGION_SELECTOR = REGION_DEFS.map(def => def.selector).join(',');
  const RELATED_SELECTOR = `.bt-native-watch-related,${REGION_DEFS.find(def => def.marker === 'bt-native-watch-related').selector}`;
  const NATIVE_PREVIEW_SELECTOR = '.v-recommend-inline-player video';
  const PLAYER_INTERIOR = '#playerWrap,#bilibili-player-wrap,#bilibili-player,#bilibiliPlayer,.bpx-player-container';
  const FULL_SCREENS = new Set(['web','full','web-fullscreen','pagefullscreen','page-fullscreen']);
  const ROOT_CLASSES = ['bt-watch-decorated','bt-watch-ready','bt-player-wide','bt-player-web-fullscreen','bt-player-mini','bt-player-browser-fullscreen','bt-native-lightbox','bt-watch-danmaku-open'];
  const CORE_MARKERS = new Set(['bt-watch-native-layout','bt-native-watch-main','bt-native-watch-aside','bt-native-watch-player-host','bt-native-watch-info']);

  function createDecorator(doc = document) {
    let layer = null;
    let layerTheme = 'light';
    let drawer = null;
    let callbacks = {};
    let chromeData = {};
    let retryTimer = null;
    let retryCount = 0;
    let regionObserver = null;
    let classObserver = null;
    let classRepairFrame = null;
    let modeObserver = null;
    let modeSyncTimer = null;
    let fullscreenHandler = null;
    let watchData = {};
    let authorRow = null;
    let danmakuButton = null;
    let authorSignature = '';
    let authorRetryTimer = null, authorRetries = 0;
    let authorFallbackTimer = null, authorFallback = false;
    let recommendationListening = false;
    let recommendationHoverRoot = null;
    let releaseRecommendationPreview = null;
    let overlayGuard = null;
    const recommendationTargets = new Map();
    const marked = new Set();
    const ambient = Ambient && Ambient.createController(doc);
    let ambientHost = null;
    const interpolator = Interpolator && Interpolator.createController(doc);
    let interpolatorHost = null;
    let playerMode = '';

    function first(selectors, root = doc) {
      for (const selector of selectors) {
        try {
          const node = root.querySelector(selector);
          if (node) return node;
        } catch {}
      }
      return null;
    }

    function all(selectors, root = doc) {
      const out = [];
      const seen = new Set();
      for (const selector of selectors) {
        try {
          for (const node of root.querySelectorAll(selector)) {
            if (seen.has(node)) continue;
            seen.add(node);
            out.push(node);
          }
        } catch {}
      }
      return out;
    }

    let authorPanel = null, authorObserver = null;
    function refreshCreator() {
      if (!authorPanel?.isConnected || !callbacks.readCreator) return;
      watchData.creator = callbacks.readCreator();
      ensureAuthorRow();
    }

    function mark(node, marker) {
      if (!node || !node.classList) return false;
      const added = !node.classList.contains(marker);
      if (added) node.classList.add(marker);
      marked.add(node);
      // Native SPA navigation may hydrate the author after the URL changes.
      if (marker === 'bt-native-watch-up' && node !== authorPanel && callbacks.readCreator && typeof MutationObserver === 'function') {
        authorObserver?.disconnect();
        authorPanel = node;
        authorObserver = new MutationObserver(refreshCreator);
        authorObserver.observe(node, { subtree:true, childList:true, characterData:true, attributes:true,
          attributeFilter:['href','src','data-src','class','title'] });
        watchData.creator = callbacks.readCreator();
      }
      return added;
    }

    function unmark(node) {
      if (node?.classList) for (const { marker } of REGION_DEFS) node.classList.remove(marker);
      node?.style?.removeProperty?.(DETAIL_ROWS_PROPERTY);
      if (node === authorPanel) {
        authorObserver?.disconnect();
        authorObserver = authorPanel = null;
      }
      marked.delete(node);
    }

    function pruneDetachedMarkers() {
      for (const node of marked) if (!node || node.isConnected === false) unmark(node);
    }

    function clearMarkers() { for (const node of marked) unmark(node); }

    function restoreRecommendationTargets() {
      for (const [link, state] of recommendationTargets) {
        if (link && link.isConnected !== false && link.getAttribute('target') === state.written) {
          if (state.original == null) link.removeAttribute('target');
          else link.setAttribute('target', state.original);
        }
      }
      recommendationTargets.clear();
    }

    function recommendationVideoUrl(link) {
      if (!link) return null;
      try {
        const url = new URL(link.href, doc.baseURI);
        if (/^https?:$/.test(url.protocol) && /^(?:www\.)?bilibili\.com$/i.test(url.hostname) && /^\/video\/(?:BV[0-9a-z]+|av\d+)(?:\/|$)/i.test(url.pathname)) return url;
      } catch { return null; }
      return null;
    }

    function recommendationLink(event) {
      const target = event.target && (event.target.closest ? event.target : event.target.parentElement);
      if (target?.closest?.('.bt-preview-progress')) return null;
      const link = target && target.closest && target.closest('a[href]');
      return link?.closest(RELATED_SELECTOR) && recommendationVideoUrl(link) ? link : null;
    }

    function stopRecommendationPreview() {
      releaseRecommendationPreview?.();
      releaseRecommendationPreview = null;
    }

    function setRecommendationHoverRoot(aside) {
      if (recommendationHoverRoot === aside) return;
      recommendationHoverRoot?.removeEventListener('pointerover', recommendationHover, true);
      stopRecommendationPreview();
      recommendationHoverRoot = aside;
      aside?.addEventListener('pointerover', recommendationHover, true);
    }

    function recommendationHover(event) {
      const target = event.target;
      if (!callbacks.bindPreview || event.pointerType === 'touch' || target?.closest?.('.bt-preview-layer')) return;
      const cover = target?.closest?.('.pic-box');
      if (!cover?.closest(RELATED_SELECTOR) || cover.contains(event.relatedTarget)) return;
      const link = cover.closest('a[href*="/video/"]') || cover.querySelector('a[href*="/video/"]');
      const bvid = recommendationVideoUrl(link)?.pathname.match(/^\/video\/(BV[0-9A-Za-z]+)(?:\/|$)/)?.[1];
      if (!bvid) return;
      stopRecommendationPreview();
      releaseRecommendationPreview = callbacks.bindPreview(cover, { bvid }, cover, {
        initialEvent:event,
        // Native playback normally starts after its own hover delay.
        minDelay:1600,
        nativeMedia:() => cover.querySelector(NATIVE_PREVIEW_SELECTOR),
      });
    }

    function recommendationClick(event) {
      if (!callbacks.openWatchRecommendationsInNewTab || event.defaultPrevented || event.button !== 0) return;
      const link = recommendationLink(event);if (!link) return;
      const enabled = callbacks.openWatchRecommendationsInNewTab();
      const modified = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
      if (!enabled && (modified || link.getAttribute('target') !== '_blank')) return;
      for (const node of recommendationTargets.keys()) if (node.isConnected === false) recommendationTargets.delete(node);
      const written = enabled ? '_blank' : '_self';
      if (!recommendationTargets.has(link)) recommendationTargets.set(link, {original:link.getAttribute('target'),written});
      else recommendationTargets.get(link).written = written;
      link.setAttribute('target', written);
      if (!enabled) return;
      // BPX/Vue also handles this click as an SPA navigation. Let the real
      // anchor open the tab, while preventing that second navigation.
      event.stopPropagation();
    }

    function recommendationKeydown(event) {
      if (event.key !== 'Enter' || event.defaultPrevented || !callbacks.openWatchRecommendationsInNewTab) return;
      // Bilibili's global player shortcut can consume Enter before the focused
      // native anchor activates. Keep the anchor's own browser action intact.
      if (recommendationLink(event)) event.stopPropagation();
    }

    function updateRecommendationPreference() {
      restoreRecommendationTargets();
    }

    function syncAmbient() {
      if (!ambient || !layer) return;
      const host = first(REGION_DEFS[4].selectors);
      const enabled = !callbacks.playerAmbient || callbacks.playerAmbient();
      if (host !== ambientHost) { ambientHost = host; ambient.mount(host, enabled); }
      else ambient.setEnabled(enabled);
    }

    function syncInterpolator() {
      if (!interpolator || !layer) return;
      const host = first(REGION_DEFS[4].selectors);
      const config = callbacks.playerVfiConfig ? callbacks.playerVfiConfig() : { enabled: false };
      if (host !== interpolatorHost) { interpolatorHost = host; interpolator.mount(host, config); }
      else interpolator.setConfig(config);
    }

    function discoverRegions() {
      pruneDetachedMarkers();
      let found = 0;
      for (const def of REGION_DEFS) {
        if (def.marker === 'bt-native-watch-related') {
          for (const node of all(def.selectors)) {
            if (mark(node, def.marker)) found += 1;
          }
          continue;
        }
        const node = first(def.selectors);
        if (node && mark(node, def.marker)) found += 1;
      }
      ensureAuthorRow();
      return found;
    }

    function coreRegionsReady() {
      const layout = first(REGION_DEFS[0].selectors);
      const main = first(REGION_DEFS[1].selectors);
      const aside = first(REGION_DEFS[2].selectors);
      const player = first(REGION_DEFS[4].selectors);
      const info = first(REGION_DEFS[5].selectors);
      if (!layout || !main || !aside || !player || !info) return null;
      return { layout, main, aside, player, info };
    }

    function discoverAddedRegionBatch(nodes, descendants = true, observeApp) {
      if (!nodes.length) return;
      const regions = new Set();
      const selector = observeApp ? `${REGION_SELECTOR},#app` : REGION_SELECTOR;
      for (const node of nodes) {
        if (!node || node.nodeType !== 1 || node.parentElement?.closest(PLAYER_INTERIOR)) continue;
        const candidates = [node];
        if (descendants && node.firstElementChild) candidates.push(...node.querySelectorAll(selector));
        for (const candidate of candidates) {
          if (observeApp && candidate.id === 'app') observeApp(candidate);
          if (candidate.matches?.(REGION_SELECTOR)) regions.add(candidate);
        }
      }
      if (!regions.size) return;
      if (doc.fullscreenElement || doc.webkitFullscreenElement || playerScreens().some(value => FULL_SCREENS.has(value))) return;
      pruneDetachedMarkers();
      let coreChanged = false;
      for (const candidate of regions) {
        for (const def of REGION_DEFS) {
          if (!candidate.matches(def.selector)) continue;
          const added = mark(candidate, def.marker);
          if (CORE_MARKERS.has(def.marker) && added) coreChanged = true;
        }
      }
      ensureAuthorRow();
      if (coreChanged) {
        const ready = coreRegionsReady();
        if (ready) bindRegions(ready);
      }
    }

    function discoverAddedRegions(node, descendants = true) {
      // Single-node entry used by the class observer: only the markers on this
      // node can be missing after a Vue class rewrite. Restoring them in place
      // keeps the running observers untouched; the heavy batch path (player
      // lookup, region rediscovery, observer restart) belongs to added subtrees.
      if (!node || node.nodeType !== 1) return;
      if (descendants) { discoverAddedRegionBatch([node], true); return; }
      for (const def of REGION_DEFS) {
        if (node.classList.contains(def.marker)) continue;
        try { if (node.matches(def.selector)) mark(node, def.marker); } catch {}
      }
    }

    function creatorMid(creator = {}) {
      const mid = String(creator.mid || '').trim();
      if (/^\d+$/.test(mid)) return mid;
      const href = String(creator.href || '');
      const match = href.match(/space\.bilibili\.com\/(\d+)/);
      return match ? match[1] : '';
    }

    function authorMembers(creator = {}) {
      const members = Array.isArray(creator.members) ? creator.members.filter(member => member && (member.name || member.href)) : [];
      return members.length ? members : (creator.name ? [creator] : []);
    }

    function authorRenderSignature(creator = {}) {
      const members = authorMembers(creator).map(member => [member.mid || '', member.name || '', member.role || '', member.href || '', member.avatar || '']);
      return JSON.stringify([creator.name || '', creator.href || '', creator.avatar || '', Boolean(creator.following), creator.followers || '', members]);
    }

    function ensureWatchLaterButton() {
      if (!authorRow || !watchData || (!watchData.bvid && !watchData.aid) || !callbacks.toggleWatchLater) return false;
      const item = { bvid:String(watchData.bvid || ''), aid:Number(watchData.aid || 0), title:String(watchData.title || '') };
      const actions = authorRow.querySelector('.bt-watch-author-actions') || authorRow;
      let button = authorRow.querySelector('.bt-watchlater-watch');
      if (!button) {
        button = UI.e('button', 'bt-watchlater-watch');
        button.type = 'button';
        button.append(UI.icon('watchLater'), UI.e('span', 'bt-watchlater-label'));
        button.addEventListener('click', async (event) => {
          if (button.classList.contains('is-loading')) return;
          button.classList.add('is-loading');
          button.setAttribute('aria-busy', 'true');
          const nextItem = { bvid:String(button.dataset.bvid || ''), aid:Number(button.dataset.aid || 0), title:String(watchData.title || '') };
          // A native SPA navigation can change the URL before the bridge has
          // delivered the next video's metadata.
          const match = doc.location && doc.location.pathname.match(/^\/video\/(BV[0-9A-Za-z]+|av\d+)(?:\/|$)/i);
          if (match && /^av/i.test(match[1]) && Number(match[1].slice(2)) !== nextItem.aid) {
            nextItem.bvid = ''; nextItem.aid = Number(match[1].slice(2));
          } else if (match && /^BV/i.test(match[1]) && match[1] !== nextItem.bvid) {
            nextItem.bvid = match[1]; nextItem.aid = 0;
          }
          try {
            const next = await callbacks.toggleWatchLater(nextItem, button);
            const sameVideo = nextItem.bvid ? button.dataset.bvid === nextItem.bvid : Number(button.dataset.aid) === nextItem.aid;
            if (typeof next === 'boolean' && sameVideo) syncWatchLaterButton(button, next);
          } catch {
            if (callbacks.showToast) callbacks.showToast(T('watch_later_error','稍后再看操作失败'));
          } finally {
            button.classList.remove('is-loading');
            button.removeAttribute('aria-busy');
          }
        });
        actions.append(button);
      }
      button.dataset.bvid = item.bvid;
      button.dataset.aid = String(item.aid || '');
      const active = typeof callbacks.isWatchLater === 'function' && callbacks.isWatchLater(item);
      syncWatchLaterButton(button, Boolean(active));
      return true;
    }

    function syncWatchLaterButton(button, active) {
      if (!button) return;
      const title = active ? T('remove_watch_later','从稍后再看移除') : T('add_watch_later','稍后再看');
      button.classList.toggle('is-active', Boolean(active));
      button.setAttribute('aria-pressed', String(Boolean(active)));
      button.title = title;
      button.setAttribute('aria-label', title);
      const label = button.querySelector('.bt-watchlater-label');
      if (label) label.textContent = active ? T('watch_later_added','已加入稍后再看') : T('add_watch_later','稍后再看');
    }

    function danmakuToggle() {
      if (danmakuButton) return danmakuButton;
      const label = T('watch_danmaku','弹幕');
      const button = UI.e('button', 'bt-watch-danmaku');
      button.type = 'button';
      button.title = label;
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-expanded', 'false');
      button.append(UI.icon('message'), UI.e('span','',label));
      button.addEventListener('click', () => {
        const bar = first(REGION_DEFS[4].selectors)?.querySelector('.bpx-player-sending-bar');
        if (!bar) return;
        const open = doc.documentElement.classList.toggle('bt-watch-danmaku-open');
        button.setAttribute('aria-expanded', String(open));
        if (!open) return;
        const composer = bar.querySelector('.bpx-player-video-inputbar') || bar;
        const input = composer.querySelector('input:not(:disabled,[type="hidden"],[type="checkbox"]),textarea:not(:disabled),[contenteditable="true"]');
        input?.focus({preventScroll:true});
      });
      danmakuButton = button;
      return button;
    }

    function ensureAuthorRow() {
      // Keep the native-author layout once the startup fallback is visible;
      // late hydration must not move an already-visible recommendation list.
      // The narrow layout has no visible aside to preserve; it may still fill
      // the reserved author slot when hydration eventually completes.
      if (authorFallback && (!doc.defaultView || !doc.defaultView.matchMedia || !doc.defaultView.matchMedia('(max-width:900px)').matches)) return false;
      // The SSR page can start its player before Vue hydrates #app. Adding a
      // child to its columns at that point invalidates hydration and causes
      // Bilibili to disconnect and recreate the already-loading player.
      const app=doc.querySelector('#app');
      const hydrated=callbacks.canDecorateAuthor?callbacks.canDecorateAuthor():!app;
      if(!hydrated){
        if(!authorRetryTimer&&authorRetries<MAX_RETRIES){authorRetries++;authorRetryTimer=setTimeout(()=>{authorRetryTimer=null;ensureAuthorRow();},200);}
        return false;
      }
      if(authorRetryTimer){clearTimeout(authorRetryTimer);authorRetryTimer=null;}
      const creator = watchData && watchData.creator || {};
      const members = authorMembers(creator);
      const signature = authorRenderSignature(creator);
      // The unchanged fast path must not depend on re-finding the main column;
      // comment batches call this every delivery and the lookup is pure cost.
      if (authorRow && authorRow.isConnected && authorSignature === signature) { ensureWatchLaterButton(); return true; }
      const main = first(['.bt-native-watch-main','.video-container-v1 > .left-container','#mirror-vdcon.video-container-v1 > .left-container','.video-page-container > .left-container']);
      if (!main || !creator.name) return false;
      if (!authorRow || !authorRow.isConnected) {
        authorRow = UI.e('section', 'bt-watch-author-row');
        authorRow.dataset.btOwned = 'true';
        main.append(authorRow);
      }
      authorRow.replaceChildren();
      const identity = UI.e('div', 'bt-watch-author-identity');
      for (const member of members) {
        const memberRow = UI.e('div', 'bt-watch-author-member');
        const avatarLink = UI.e('a', 'bt-watch-author-avatar');
        avatarLink.href = member.href || '#';
        avatarLink.title = member.name || T('uploader','UP主');
        avatarLink.setAttribute('aria-label', avatarLink.title);
        if (member.avatar) {
          const img = UI.e('img', '');
          img.src = member.avatar;
          img.alt = member.name || '';
          avatarLink.append(img);
        } else {
          avatarLink.textContent = String(member.name || 'UP').slice(0, 1);
        }
        const text = UI.e('div', 'bt-watch-author-text');
        const name = UI.e('a', 'bt-watch-author-name', member.name || T('uploader','UP主'));
        name.href = member.href || '#';
        name.title = member.name || T('uploader','UP主');
        text.append(name);
        const role = members.length > 1 || member.role !== T('uploader','UP主') ? member.role : '';
        const subtitle = members.length === 1 && creator.followers ? `${creator.followers}${T('fans','粉丝')}` : role;
        if (subtitle) text.append(UI.e('span', 'bt-watch-author-role', subtitle));
        memberRow.append(avatarLink, text);
        identity.append(memberRow);
      }
      const actions = UI.e('div', 'bt-watch-author-actions');
      authorRow.append(identity, actions);

      const mid = creatorMid(creator);
      if (mid && callbacks.followSpace) {
        const follow = UI.e('button', `bt-watch-follow${creator.following ? ' is-following' : ''}`, creator.following ? T('following','已关注') : T('follow','关注'));
        follow.type = 'button';
        follow.addEventListener('click', async () => {
          follow.disabled = true;
          const ok = await callbacks.followSpace(mid, Boolean(creator.following));
          follow.disabled = false;
          if (ok) {
            creator.following = !Boolean(creator.following);
            follow.classList.toggle('is-following', Boolean(creator.following));
            follow.textContent = creator.following ? T('following','已关注') : T('follow','关注');
            authorSignature = authorRenderSignature(creator);
          }
        });
        actions.append(follow);
      }
      actions.append(danmakuToggle());
      authorSignature = signature;
      doc.documentElement.classList.add('bt-watch-author-ready');
      if (authorFallback) { authorFallback = false; doc.documentElement.classList.remove('bt-watch-author-fallback'); }
      if (authorFallbackTimer) { clearTimeout(authorFallbackTimer); authorFallbackTimer = null; }
      ensureWatchLaterButton();
      return true;
    }

    function playerScreens() {
      const player = first(REGION_DEFS[4].selectors);
      if (!player) return [];
      const values = [];
      const nodes = [];
      try {
        if (player.hasAttribute && player.hasAttribute('data-screen')) nodes.push(player);
        nodes.push(...player.querySelectorAll('[data-screen]'));
      } catch {}
      for (const node of nodes) {
        const value = String(node.getAttribute('data-screen') || '').toLowerCase();
        if (value) values.push(value);
      }
      return values;
    }

    function syncPlayerMode() {
      const screens = playerScreens();
      const html = doc.documentElement;
      const browserFull = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      const web = browserFull || screens.some(value => FULL_SCREENS.has(value));
      const wide = !web && screens.includes('wide');
      const mini = !web && !wide && screens.includes('mini');
      html.classList.toggle('bt-player-wide', wide);
      html.classList.toggle('bt-player-web-fullscreen', web);
      html.classList.toggle('bt-player-mini', mini);
      html.classList.toggle('bt-player-browser-fullscreen', browserFull);
      // The background threshold depends on the mode: the sending bar is gone
      // in web/browser fullscreen, so thin margins there are real black edges.
      const mode = web ? 'web' : wide ? 'wide' : mini ? 'mini' : 'normal';
      if (mode !== playerMode) {
        playerMode = mode;
        if (web) { drawer?.close(); stopOverlayGuard(); stopRecommendationPreview(); }
        else startOverlayGuard();
        if (ambient && ambientHost) ambient.refresh();
        if (interpolator && interpolatorHost) interpolator.refresh();
      }
      // Wide mode still uses our layout. BPX can return directly to it from
      // fullscreen without ever reporting a normal frame.
      if (web) {
        clearMarkers();
        stopClassObserver();
      } else if (modeObserver && !classObserver) {
        const ready = coreRegionsReady();
        if (ready) { discoverRegions(); startObservers(ready); }
      }
    }

    function nextFrame(run) {
      return typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : setTimeout(run, 0);
    }

    function cancelFrame(id) {
      if (id == null) return;
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
      else clearTimeout(id);
    }

    function schedulePlayerModeSync() {
      if (modeSyncTimer != null) return;
      modeSyncTimer = nextFrame(() => { modeSyncTimer = null; syncPlayerMode(); });
    }

    function bindRegions(ready) {
      discoverRegions();
      startObservers(ready);
      syncPlayerMode();
      syncAmbient();
      syncInterpolator();
    }

    function startObservers(ready = coreRegionsReady()) {
      stopObservers();
      setRecommendationHoverRoot(ready?.aside || null);
      if (typeof MutationObserver === 'function' && ready && ready.layout) {
        const { layout, main } = ready;
        // Every direct child can occupy a detail row. Allow for pseudo-elements too.
        const syncDetailRows = () => layout.style.setProperty(DETAIL_ROWS_PROPERTY, String(main.childElementCount + 2));
        syncDetailRows();
        const shallow = new WeakSet();
        const internal = `${PLAYER_INTERIOR},#bilitube-watch-layer,.bt-watch-author-row`;
        regionObserver = new MutationObserver((mutations) => {
          // Navigation can swap the whole host, including a preconfigured
          // data-screen, without any attribute mutation on the previous host.
          if (!ready.player.isConnected) {
            const next = coreRegionsReady();
            if (next) { bindRegions(next); return; }
            if (ambientHost?.isConnected === false) syncAmbient();
            if (interpolatorHost?.isConnected === false) syncInterpolator();
            if (playerMode !== 'normal') syncPlayerMode();
          }
          if (playerMode === 'web') return;
          const added = new Set();
          let removedNodes = false;
          let mainChanged = false;
          for (const mutation of mutations) {
            if (mutation.target.closest?.(internal)) continue;
            if (mutation.removedNodes?.length) removedNodes = true;
            if (mutation.target === main) mainChanged = true;
            for (const node of mutation.addedNodes || []) {
              if (node.nodeType !== 1 || !node.isConnected) continue;
              added.add(node);
              if (shallow.has(mutation.target)) observeOutsidePlayer(node, ambientHost);
            }
          }
          if (mainChanged) syncDetailRows();
          const roots = [];
          for (const node of added) {
            let parent=node.parentElement;
            while(parent&&!added.has(parent))parent=parent.parentElement;
            if(parent)continue;
            roots.push(node);
          }
          // Player state and author readiness are shared by the whole delivery,
          // not by each of the many sibling nodes in a comment update.
          if (removedNodes) pruneDetachedMarkers();
          discoverAddedRegionBatch(roots, true, app => {
            if (!shallow.has(app)) observeOutsidePlayer(app, ambientHost);
          });
        });
        const app = doc.querySelector('#app');
        const appParent = app && app.parentElement;
        if (app) {
          if (doc.body) regionObserver.observe(doc.body, { childList: true });
          if (appParent && appParent !== doc.body) regionObserver.observe(appParent, { childList: true });
        }
        // Follow the player host's ancestors for replacements without asking
        // MutationObserver to collect danmaku, progress or menu edits inside it.
        function observeOutsidePlayer(node, player) {
          if (node === player || node.matches(internal)) return;
          if (!player || !node.contains(player)) {
            regionObserver.observe(node, { childList: true, subtree: true });
            return;
          }
          shallow.add(node);
          regionObserver.observe(node, { childList: true });
          for (const child of node.children) observeOutsidePlayer(child, player);
        }
        observeOutsidePlayer(app || doc.body || layout.parentElement || layout, ready.player);
        const repaired = new Set();
        const pending = new Set();
        function repairClass(node) {
          if (node.isConnected === false || !REGION_DEFS.some(def =>
            CORE_MARKERS.has(def.marker) && !node.classList.contains(def.marker) && node.matches(def.selector))) return;
          // Keep the usual prepaint repair. If the page immediately rewrites
          // our class again, yield before retrying so input and paint can run.
          if (repaired.has(node)) pending.add(node);
          else { repaired.add(node); discoverAddedRegions(node, false); }
          if (classRepairFrame != null) return;
          classRepairFrame = nextFrame(() => {
            classRepairFrame = null;
            repaired.clear();
            const retry = [...pending];
            pending.clear();
            for (const target of retry) repairClass(target);
          });
        }
        classObserver = new MutationObserver((mutations) => {
          const changed = new Set();
          for (const mutation of mutations) {
            if (mutation.type === 'attributes') changed.add(mutation.target);
          }
          for (const node of changed) repairClass(node);
        });
        // Related-video navigation reuses this host and Vue rewrites its class.
        // Restore its marker before paint so flex order cannot send it below comments.
        for (const node of [ready.layout, ready.main, ready.aside, ready.player, ready.info]) {
          if (node) classObserver.observe(node, { attributes: true, attributeFilter: ['class'] });
        }
        // Observe only the path to BPX once it exists. Replacing an inner
        // container must not leave the page stuck in its old screen mode.
        let screen;
        function observeScreen() {
          modeObserver.disconnect();
          screen = ready.player.querySelector('.bpx-player-container') || ready.player.querySelector('[data-screen]');
          modeObserver.observe(ready.player, { childList: true, subtree: !screen, attributes: true, attributeFilter: ['data-screen'] });
          for (let node = screen; node && node !== ready.player; node = node.parentElement) {
            modeObserver.observe(node, { childList: node !== screen, attributes: true, attributeFilter: ['data-screen'] });
          }
        }
        modeObserver = new MutationObserver((records) => {
          if (!screen || !ready.player.contains(screen)) observeScreen();
          else if (!records.some(record => record.type === 'attributes')) return;
          schedulePlayerModeSync();
        });
        observeScreen();
      }
      fullscreenHandler = schedulePlayerModeSync;
      doc.addEventListener('fullscreenchange', fullscreenHandler);
      doc.addEventListener('webkitfullscreenchange', fullscreenHandler);
    }

    function stopClassObserver() {
      if (classObserver) classObserver.disconnect();
      classObserver = null;
      cancelFrame(classRepairFrame);
      classRepairFrame = null;
    }

    function stopObservers() {
      if (regionObserver) regionObserver.disconnect();
      stopClassObserver();
      if (modeObserver) modeObserver.disconnect();
      regionObserver = null;
      modeObserver = null;
      cancelFrame(modeSyncTimer);
      modeSyncTimer = null;
      if (fullscreenHandler) {
        doc.removeEventListener('fullscreenchange', fullscreenHandler);
        doc.removeEventListener('webkitfullscreenchange', fullscreenHandler);
      }
      fullscreenHandler = null;
    }

    // Native lightboxes (comment pictures, albums) must own the whole screen.
    // Hand the topbar back as soon as the layer disappears.
    function setNativeLightbox(active) {
      doc.documentElement.classList.toggle('bt-native-lightbox', Boolean(active));
    }

    function isOwnChrome(node) {
      // A fixed sidebar backdrop can cover most of the viewport.
      if (!node || layer?.contains(node)) return true;
      if (node.id === 'bilitube-watch-layer' || node.id === 'bilitube-root' || node.id === 'bilitube-native-layer') return true;
      // The player owns its own fullscreen states; those are handled by the
      // player mode classes and must not toggle the lightbox chrome.
      return Boolean(node.matches && node.matches(PLAYER_INTERIOR));
    }

    function startOverlayGuard() {
      if (overlayGuard || !Overlay || typeof Overlay.createGuard !== 'function' || !doc.body) return;
      overlayGuard = Overlay.createGuard(doc, { skip: isOwnChrome, onChange: setNativeLightbox });
      overlayGuard.start();
    }

    function stopOverlayGuard() {
      if (overlayGuard) overlayGuard.stop();
      overlayGuard = null;
    }

    function ensureLayer() {
      if (layer && layer.isConnected) {
        layer.dataset.btTheme = layerTheme;
        return;
      }
      layer = UI.e('div', 'bt-watch-layer');
      layer.id = 'bilitube-watch-layer';
      layer.dataset.btTheme = layerTheme;
      layer.append(UI.createTopbar(chromeData, callbacks));
      drawer = null;
      doc.body.append(layer);
    }

    function updateChrome(next = {}) {
      chromeData = { ...chromeData, ...next };
      if (!layer) return;
      UI.updateChrome(layer,chromeData,callbacks);
    }

    function tryMount() {
      const player = Extract && Extract.findPlayer ? Extract.findPlayer(doc) : first(['#playerWrap','#bilibili-player','#bilibiliPlayer','.bpx-player-container']);
      const ready = coreRegionsReady();
      if (!player || !player.isConnected || !ready) return false;
      ensureLayer();
      if (!authorFallbackTimer) authorFallbackTimer = setTimeout(() => {
        authorFallbackTimer = null;
        if (authorRow && authorRow.isConnected) return;
        authorFallback = true;
        if (authorRetryTimer) { clearTimeout(authorRetryTimer); authorRetryTimer = null; }
        layer?.querySelector('.bt-topbar-right')?.prepend(danmakuToggle());
        doc.documentElement.classList.add('bt-watch-author-fallback');
      }, 6000);
      bindRegions(ready);
      doc.documentElement.classList.add('bt-watch-decorated','bt-watch-ready');
      doc.documentElement.classList.remove('bilitube-watch-preflight');
      if (!recommendationListening) { doc.addEventListener('click', recommendationClick, true); doc.addEventListener('keydown', recommendationKeydown, true); recommendationListening = true; }
      retryCount = 0;
      return true;
    }

    function startMount() {
      if (retryTimer != null) clearTimeout(retryTimer);
      retryTimer = null;
      retryCount = 0;
      if (tryMount()) return true;
      const retry = () => {
        retryTimer = null;
        if (tryMount()) return;
        retryCount += 1;
        if (retryCount >= MAX_RETRIES) { doc.documentElement.classList.remove('bilitube-watch-preflight'); return; }
        retryTimer = setTimeout(retry, 140 + Math.min(360, retryCount * 18));
      };
      retryTimer = setTimeout(retry, 140);
      return false;
    }

    function mount(_data = {}, nextCallbacks = {}, theme = 'light', nextChromeData = {}) {
      destroy(false);
      watchData = _data || {};
      callbacks = nextCallbacks || {};
      chromeData = { ...chromeData, ...nextChromeData };
      layerTheme = theme;
      return startMount();
    }

    function updateContext(nextData = {}) {
      const previousVideo = watchData.bvid || watchData.aid;
      watchData = { ...watchData, ...nextData };
      const videoChanged = previousVideo !== (watchData.bvid || watchData.aid);
      if (videoChanged) stopRecommendationPreview();
      if (!layer && videoChanged) { startMount(); return; }
      if (!layer && retryTimer == null) return;
      ensureAuthorRow();
      if (!layer) return;
      syncPlayerMode();
      syncAmbient();
      syncInterpolator();
    }
    function updateTheme(theme) {
      layerTheme = theme;
      if (layer) layer.dataset.btTheme = theme;
    }
    function toggleSidebar() {
      if (!layer) return;
      if (!drawer) {
        drawer = UI.createSidebarDrawer(chromeData, callbacks);
        layer.append(drawer.backdrop);
      }
      drawer.toggle();
    }
    function revealNativeMeta() { clearMarkers(); discoverRegions(); }

    function destroy(clearCallbacks = true) {
      if (authorFallbackTimer) clearTimeout(authorFallbackTimer);
      authorFallbackTimer = null; authorFallback = false;
      if(authorRetryTimer)clearTimeout(authorRetryTimer);authorRetryTimer=null;authorRetries=0;
      doc.documentElement.classList.remove('bt-watch-author-ready','bt-watch-author-fallback');
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      retryCount = 0;
      stopObservers();
      if (ambient) ambient.destroy();
      ambientHost = null;
      if (interpolator) interpolator.destroy();
      interpolatorHost = null;
      playerMode = '';
      if (recommendationListening) { doc.removeEventListener('click', recommendationClick, true); doc.removeEventListener('keydown', recommendationKeydown, true); }
      recommendationListening = false;
      setRecommendationHoverRoot(null);
      restoreRecommendationTargets();
      clearMarkers();
      if (authorRow) authorRow.remove();
      authorRow = null;
      danmakuButton = null;
      authorSignature = '';
      stopOverlayGuard();
      if (layer) layer.remove();
      layer = null;
      drawer = null;
      for (const cls of ROOT_CLASSES) doc.documentElement.classList.remove(cls);
      if (clearCallbacks) {
        doc.documentElement.classList.remove('bilitube-watch-preflight');
        callbacks = {};
        chromeData = {};
        watchData = {};
      }
    }

    return { mount, updateContext, updateChrome, updateTheme, updateRecommendationPreference, syncAmbient, syncInterpolator, toggleSidebar, destroy, revealNativeMeta };
  }

  return { createDecorator, MAX_RETRIES };
});

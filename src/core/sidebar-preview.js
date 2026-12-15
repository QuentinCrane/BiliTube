(function init(root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeSidebarPreview = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createSidebarPreview(root) {
  const T = (key, fallback) => root.BiliTubeI18n?.t(key, fallback) || fallback;

  // Keep the near corner next to the trigger even when results arrive slowly
  // or the list has only one item. Narrow drawers open above/below the row.
  function placement(row, side, width, height) {
    const edge = 8, start = Math.max(edge, side.top + edge);
    const room = width - side.right - edge * 2;
    const stacked = room < 280;
    const panelWidth = Math.min(364, stacked ? width - edge * 2 : room);
    const below = row.bottom + edge, above = row.top - edge;
    const center = (row.top + row.bottom) / 2;
    const up = center > (start + height - edge) / 2;
    const top = Math.max(start, stacked ? below : center - 24);
    const bottom = Math.min(height - edge, stacked ? above : center + 24);
    return {
      width:panelWidth, left:stacked ? edge : side.right + edge,
      maxHeight:up ? bottom - start : height - edge - top,
      top:up ? null : top, bottom:up ? height - bottom : null,
      origin:stacked ? (up ? '16% 100%' : '16% 0%') : (up ? '0 calc(100% - 24px)' : '0 24px'),
      stacked,
    };
  }

  function videoLink(video) {
    const {e, icon, sizedImage} = root.BiliTubeUI;
    const link = e('a','bt-peek-video');
    link.href = video.href;
    link.title = video.title;
    const cover = e('span','bt-peek-cover');
    if (video.thumbnail) {
      const img = e('img');
      img.alt = '';
      img.decoding = 'async';
      const sized = sizedImage(video.thumbnail, 224, 126);
      let original = sized === video.thumbnail;
      img.addEventListener('error', () => {
        if (!original) { original = true; img.src = video.thumbnail; }
        else img.replaceWith(icon('dynamic'));
      });
      img.src = sized;
      cover.append(img);
    } else cover.append(icon('dynamic'));
    const stamp = video.finished ? T('peek_completed','已看完') : [video.elapsed,video.duration].filter(Boolean).join(' / ');
    if (stamp) cover.append(e('span','bt-peek-time',stamp));
    if (video.progress > 0) {
      const progress = e('span','bt-peek-progress');
      progress.style.width = `${video.progress * 100}%`;
      cover.append(progress);
    }
    const text = e('span','bt-peek-info');
    text.append(e('span','bt-peek-title',video.title));
    const meta = e('span','bt-peek-meta');
    if (video.author) meta.append(e('span','bt-peek-author',video.author));
    if (video.time) meta.append(e('span','bt-peek-age',video.time));
    text.append(meta);
    link.append(cover,text);
    return link;
  }

  function createController(doc, load) {
    const win = doc.defaultView;
    let active = null;
    function close(restoreFocus = false) {
      const state = active;
      if (!state) return;
      active = null;
      clearTimeout(state.openTimer);
      clearTimeout(state.closeTimer);
      state.events.abort();
      state.row.setAttribute('aria-expanded','false');
      state.row.removeAttribute('aria-controls');
      const focused = state.panel?.contains(doc.activeElement);
      state.panel?.remove();
      if ((restoreFocus || focused) && state.row.isConnected) state.row.focus({preventScroll:true});
    }
    function closeWithin(element) {
      if (active && element.contains(active.row)) close();
    }
    function retain(state) {
      clearTimeout(state.closeTimer);
      state.panel?.classList.remove('is-leaving');
    }
    function leave(state) {
      if (active !== state || state.panel?.contains(doc.activeElement)) return;
      if (!state.panel) { close(); return; }
      clearTimeout(state.closeTimer);
      state.panel.classList.add('is-leaving');
      state.closeTimer = setTimeout(() => { if (state === active) close(); }, 220);
    }

    async function populate(state) {
      const {e} = root.BiliTubeUI;
      const {kind, list} = state;
      list.setAttribute('aria-busy','true');
      list.replaceChildren(e('span','bt-peek-status',T('peek_loading','正在加载…')));
      let result;
      try { result = await load(kind); } catch {}
      if (active !== state) return;
      if (!state.row.isConnected || !list.isConnected) { close(); return; }
      list.setAttribute('aria-busy','false');
      if (result?.videos?.length) list.replaceChildren(...result.videos.map(videoLink));
      else if (result?.code === 0) {
        const empty = kind === 'history' ? T('empty_history','暂时没有读取到观看记录') : T('peek_no_videos','最近没有视频投稿');
        list.replaceChildren(e('span','bt-peek-status',empty));
      } else if (result?.code === -101) {
        const login = e('a','bt-peek-status',T('login_required','请先登录 Bilibili'));
        login.href = 'https://passport.bilibili.com/login';
        list.replaceChildren(login);
      } else {
        const retry = e('button','bt-peek-status',T('retry_load','重试加载'));
        retry.type = 'button';
        retry.addEventListener('click', () => {
          state.keyboard = retry.matches(':focus-visible');
          if (state.keyboard) state.panel.focus({preventScroll:true});
          populate(state);
        });
        list.replaceChildren(e('span','bt-peek-status',T('feed_load_error','内容读取失败，请重试')),retry);
      }
      if (state.keyboard && doc.activeElement === state.panel) focusContent(state);
    }
    function focusContent(state) {
      const first = state.list.querySelector('a,button') || (state.list.getAttribute('aria-busy') === 'true' ? state.panel : state.all);
      first.focus({preventScroll:true});
    }
    function show(state) {
      if (active !== state) return;
      const {row, kind, events:{signal}} = state;
      const side = row.closest('.bt-sidebar');
      if (!row.isConnected || doc.hidden || !side || side.closest('[inert]')) { close(); return; }
      const rect = row.getBoundingClientRect();
      const bounds = side.getBoundingClientRect();
      if (!rect.width || rect.bottom <= bounds.top || rect.top >= bounds.bottom) { close(); return; }
      const position = placement(rect,bounds,doc.documentElement.clientWidth,win.innerHeight);
      if (position.maxHeight < 92) { close(); return; }
      const {e, icon} = root.BiliTubeUI;
      const title = kind === 'history' ? T('history','历史记录') : T('latest_videos','最新投稿');
      const panel = state.panel = e('section','bt-peek');
      panel.id = 'bilitube-sidebar-preview';
      panel.tabIndex = -1;
      panel.setAttribute('aria-label',title);
      panel.setAttribute('popover','manual');
      panel.classList.toggle('is-stacked',position.stacked);
      for (const key of ['width','left','top','bottom','maxHeight']) {
        panel.style[key] = position[key] == null ? 'auto' : `${position[key]}px`;
      }
      panel.style.transformOrigin = position.origin;
      const head = e('div','bt-peek-head');
      const all = state.all = e('a','bt-peek-all',T('see_all','查看全部'));
      all.href = kind === 'history' ? row.href : 'https://t.bilibili.com/?bilitube_dynamic=videos';
      all.append(icon('chevronRight'));
      head.append(e('strong','',title),all);
      const list = state.list = e('div','bt-peek-list');
      list.setAttribute('aria-live','polite');
      panel.append(head,list);
      // A sibling in the top layer escapes the sidebar's scroll clipping but
      // keeps the native tab order and remains inside the drawer focus trap.
      row.after(panel);
      row.setAttribute('aria-controls',panel.id);
      row.setAttribute('aria-expanded','true');
      panel.showPopover();
      panel.addEventListener('pointerenter', () => retain(state));
      panel.addEventListener('pointerleave', () => leave(state));
      panel.addEventListener('focusin', () => retain(state));
      panel.addEventListener('keydown', event => {
        if (event.key === 'ArrowLeft') { event.preventDefault(); event.stopPropagation(); close(true); }
      });
      const outside = event => {
        if (!row.contains(event.target) && !panel.contains(event.target)) close();
      };
      doc.addEventListener('pointerdown',outside,{capture:true,signal});
      doc.addEventListener('focusin',outside,{capture:true,signal});
      side.querySelector('.bt-sidebar-scroll').addEventListener('scroll',() => close(),{passive:true,signal});
      win.addEventListener('resize',() => close(),{signal});
      populate(state);
      if (state.keyboard) focusContent(state);
    }
    function begin(row, keyboard) {
      if (doc.hidden || typeof row.showPopover !== 'function') return;
      if (active?.row === row) {
        retain(active);
        if (keyboard) {
          active.keyboard = true;
          clearTimeout(active.openTimer);
          if (active.panel) focusContent(active);
          else show(active);
        }
        return;
      }
      if (!keyboard && active?.panel?.contains(doc.activeElement)) return;
      close();
      const state = active = {row, kind:row.dataset.btSidebarItem, keyboard, events:new AbortController()};
      const {signal} = state.events;
      doc.addEventListener('keydown',event => {
        if (event.key !== 'Escape') return;
        if (state.panel) { event.stopPropagation(); event.preventDefault(); }
        close();
      },{capture:true,signal});
      win.addEventListener('blur',() => close(),{signal});
      if (keyboard) show(state);
      else state.openTimer = setTimeout(() => show(state), 160);
    }
    function bind(row) {
      row.setAttribute('aria-expanded','false');
      row.setAttribute('aria-keyshortcuts','ArrowRight');
      row.addEventListener('pointerenter',event => {
        if (event.isTrusted && event.pointerType !== 'touch' && !event.buttons) begin(row,false);
      });
      row.addEventListener('pointerleave',() => { if (active?.row === row) leave(active); });
      row.addEventListener('keydown',event => {
        if (!event.isTrusted || event.key !== 'ArrowRight' || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        event.stopPropagation();
        begin(row,true);
      });
    }
    return {bind,close,closeWithin};
  }
  return {createController, placement};
});

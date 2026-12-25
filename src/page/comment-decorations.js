(() => {
  'use strict';

  const preference = 'data-bt-hide-comment-decorations';
  const treePreference = 'data-bt-threaded-replies';
  const stylePreference = 'data-bt-threaded-bewly';
  const pagingPreference = 'data-bt-reply-pages';
  const repliesTag = 'bili-comment-replies-renderer';
  const replyTag = 'bili-comment-reply-renderer';
  const avatarDecoration = 'data-bt-comment-avatar-decoration';
  const list = 'bili-comments';
  const listScope = `${list},#commentapp,#comment-module,#comment-body,.commentapp,.comment-container,.bili-comment-container,.bb-comment`;
  const renderers = ['bili-comment-renderer', replyTag];
  const branches = new Set([list, 'bili-comment-thread-renderer', repliesTag, ...renderers]);
  const children = [...branches, 'bili-comment-user-info', 'bili-avatar'].filter(tag => tag !== list).join(',');
  const richEditor = 'bili-comment-rich-textarea';
  const editorChildren = new Map([
    [list, 'bili-comments-header-renderer,bili-comment-box'],
    ['bili-comments-header-renderer', 'bili-comment-box'],
    ['bili-comment-box', richEditor],
  ]);
  const ornamentRules = '#ornament { display: none !important; }';
  const rules = {
    'bili-comment-renderer': ornamentRules,
    'bili-comment-reply-renderer': ornamentRules,
    'bili-comment-user-info': `
      #user-level, #user-medal { display: none !important; }
      #user-level + bili-comment-site-identity-badge { margin-left: 4px !important; }
      #user-name a {
        color: inherit !important;
        background-image: none !important;
        -webkit-text-fill-color: currentColor !important;
      }
    `,
    'bili-avatar': `[${avatarDecoration}] { display: none !important; }`,
    // Moving the floating composer can queue several native mounts. The last
    // root belongs to the current editor instance.
    [richEditor]: '#input > .brt-root:has(~ .brt-root) { display: none !important; }',
  };
  const sheets = new Map();
  const roots = new Map();
  const pendingDefinitions = new Set();
  let listObserver;
  let listScopes = [];
  let hideDecorations = false;
  let threadedReplies = false;
  let bewlyStyle = false;
  let paged = false;
  let fixEditor = false;

  const treeRules = `
    #expander-contents:has(> .bt-branches) { position: relative; display: flex; flex-direction: column; }
    #expander-contents > bili-comment-reply-renderer[data-bt-reply] {
      order: var(--bt-order); margin-left: var(--bt-indent); min-width: 0;
      padding-block: var(--bt-reply-padding, 3.5px);
    }
    #expander-footer { order: 9999; }
    #expander-footer:has(> .bt-more-replies) #pagination { display: none !important; }
    .bt-more-replies { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    .bt-more-replies > span { font-size: 13px; line-height: 20px; color: var(--text2, #737780); }
    .bt-more-replies > button {
      border: 0; border-radius: 18px; background: transparent; padding: 6px 12px;
      color: var(--bt-accent, var(--brand_blue, #008ac5)); font: inherit;
      font-size: 13px; line-height: 20px; font-weight: 600; cursor: pointer;
    }
    .bt-more-replies > button:is(:hover,:focus-visible) { background: var(--bt-accent-soft, rgba(0,160,220,.09)); }
    .bt-more-replies > button[data-more]::after {
      content: ''; display: inline-block; margin: 0 3px 3px 10px;
      border: solid currentColor; border-width: 0 1.6px 1.6px 0;
      width: 7px; height: 7px; transform: rotate(45deg);
    }
    .bt-more-replies [hidden] { display: none !important; }
    .bt-page-links { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; font-size: 13px; color: var(--text2, #737780); }
    .bt-page-links select, .bt-page-links button {
      background: transparent; border: none; color: inherit; font: inherit; cursor: pointer;
      min-height: 30px; min-width: 28px; padding: 0 6px; border-radius: 6px;
    }
    .bt-page-links option { background: var(--bg1, Canvas); color: var(--text1, CanvasText); }
    .bt-page-links button[aria-current], .bt-page-links :is(select,button):hover {
      background: var(--bt-accent-soft, rgba(0,160,220,.09)); color: var(--bt-accent, #008ac5);
    }
    .bt-page-links span { margin-right: 8px; }
    .bt-page-links button:disabled { opacity: .45; cursor: default; }
    .bt-more-replies button:focus-visible, .bt-page-links select:focus-visible { outline: 2px solid var(--bt-accent, #008ac5); }
    #expander-contents > [data-bt-folded] { display: none !important; }
    .bt-branches {
      position: absolute; inset: 0; pointer-events: none;
      color: var(--bt-reply-line, var(--bt-border-strong, var(--line_regular, #adb0bb)));
      --bt-branch-width: 2px; --bt-branch-radius: 12px;
    }
    .bt-branches > i {
      position: absolute; box-sizing: border-box; border-left: var(--bt-branch-width) solid;
    }
    .bt-branches > .elbow { border-bottom: var(--bt-branch-width) solid; border-bottom-left-radius: var(--bt-branch-radius); }
    .bt-branches > button {
      position: absolute; z-index: 1; transform: translate(-50%, -50%); width: 24px; height: 24px;
      display: grid; place-items: center; background: transparent; border: 0; padding: 0;
      cursor: pointer; pointer-events: auto; color: inherit;
    }
    .bt-branches > button::before {
      content: '−'; box-sizing: border-box; width: 14px; height: 14px;
      border: 2px solid; border-radius: 50%; font: bold 13px/10px Arial;
      background: var(--bt-bg, var(--bg1, white));
    }
    .bt-branches > button[aria-expanded=false]::before { content: '+'; }
    .bt-branches > button:is(:hover, :focus-visible) { color: var(--bt-accent, #00aeec); }
    .bt-branches[data-style=bewly] > button:is(:hover,:focus-visible)::before {
      background: color-mix(in srgb, var(--bt-bg, var(--bg1, white)) 89%, var(--bt-accent, #00aeec));
    }
    .bt-thread-toggle {
      order: 10000; align-self: flex-start; border: 0; padding: 6px 12px;
      border-radius: 100px; background: transparent; color: var(--text1, var(--bt-text, #202124));
      font: inherit; font-size: 13px; font-weight: 600; line-height: 20px; cursor: pointer; display: inline-flex; align-items: center; gap: 7px;
    }
    .bt-thread-toggle[hidden] { display: none; }
    .bt-thread-toggle:is(:hover,:focus-visible) { background: var(--graph_bg_regular, rgba(128,128,128,.13)); }
    .bt-thread-toggle::after { content: ''; border-right: 1.6px solid; border-bottom: 1.6px solid;
      width: 7px; height: 7px; transform: rotate(225deg); margin-top: 4px; }
    .bt-thread-toggle[aria-expanded=false]::after { transform: rotate(45deg); margin-top: -4px; }
  `;

  const replyId = data => String(data?.rpid_str || data?.rpid || '');
  const pageStates = new WeakMap();

  // The site's initial "view replies" handles login and loads the first ten.
  // Only replace the pager once the native component has actually expanded.
  function replyPagination(root, onJump, onFold) {
    const host = root.host;
    const controls = document.createElement('div');
    controls.className = 'bt-more-replies';
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    const button = document.createElement('button');
    button.type = 'button';
    controls.append(button, status);
    const zh = navigator.language.startsWith('zh');
    let state = pageStates.get(host);
    let folded = false;

    const links = document.createElement('div');
    links.className = 'bt-page-links';
    const jump = document.createElement('select');
    jump.setAttribute('aria-label', zh ? '跳转到回复页' : 'Go to reply page');
    const count = document.createElement('span');
    const all = document.createElement('button');
    all.type = 'button';
    all.textContent = zh ? '加载全部' : 'Load all';
    if (paged) {
      links.append(jump, count);
      controls.prepend(links);
      button.after(all);
      if (bewlyStyle) {
        const fold = document.createElement('button');
        fold.type = 'button';
        fold.textContent = zh ? '收起' : 'Collapse';
        fold.addEventListener('click', onFold);
        all.after(fold);
      }
    }
    let drawnPage = '';
    function showPages(page) {
      if (jump.options.length !== host.totalPage) {
        jump.replaceChildren();
        for (let n = 1; n <= host.totalPage; n++) {
          jump.add(new Option(zh ? '第 ' + n + ' 页' : 'Page ' + n, String(n)));
        }
        count.textContent = zh ? '共 ' + host.totalPage + ' 页' : 'of ' + host.totalPage;
      }
      jump.value = String(page);
      const key = page + '/' + host.totalPage;
      if (drawnPage === key) return;
      drawnPage = key;
      links.querySelectorAll('button').forEach(el => el.remove());
      function link(label, target) {
        const el = document.createElement('button');
        el.type = 'button';
        el.textContent = label;
        el.disabled = target < 1 || target > host.totalPage;
        if (target === page) el.setAttribute('aria-current', 'page');
        el.addEventListener('click', () => load('jump', target));
        links.append(el);
      }
      link(zh ? '上一页' : 'Previous', page - 1);
      const start = Math.max(1, Math.min(page - 2, host.totalPage - 4));
      for (let i = start; i <= Math.min(start + 4, host.totalPage); i++) link(String(i), i);
      link(zh ? '下一页' : 'Next', page + 1);
    }

    function update() {
      const busy = Boolean(state.running);
      const page = state.view.at(-1);
      if (paged) {
        links.hidden = busy || !state.pages.size;
        if (!links.hidden) showPages(page);
        all.hidden = busy || !state.pages.size || state.view.length === host.totalPage;
      }
      const label = busy ? (zh ? '暂停' : 'Pause')
        : state.retry ? (zh ? '重试' : 'Retry')
        : paged ? (zh ? '加载更多' : 'Load more') : (zh ? '显示更多回复' : 'Show more replies');
      const message = busy ? (zh ? '正在加载回复…' : 'Loading replies…') + ' ' + state.pages.size + ' / ' + host.totalPage
        : state.retry ? (zh ? '加载失败，已保留当前回复' : 'Could not load more replies') : '';
      button.hidden = !busy && !state.retry && (paged ? page >= host.totalPage : state.view.length === host.totalPage);
      button.toggleAttribute('data-more', !paged && !busy && !state.retry);
      if (button.textContent !== label) button.textContent = label;
      if (status.textContent !== message) status.textContent = message;
    }

    function current(s) {
      return s === state && host.isConnected && host.showPagination && host.user && host.user.mid === s.mid &&
        host.root === s.id && host.oid === s.oid && host.currentPage === s.page &&
        host.list === s.list && !host.showSpinner;
    }

    function stop() {
      if (state) state.running = null;
    }

    // Keep the visible host's list, new posts and deletion flags intact during requests.
    async function fetchPage(s, run, page) {
      if (s.pages.has(page)) return;
      const loader = document.createElement(repliesTag);
      Object.assign(loader, { oid: host.oid, type: host.type, root: host.root, pageSize: host.pageSize, currentPage: page });
      let timeout;
      try {
        await Promise.race([loader.getList(), new Promise((_, reject) => {
          timeout = setTimeout(reject, 20000);
        })]);
      } finally {
        clearTimeout(timeout);
      }
      if (!current(s) || s.running !== run) return;
      const batch = loader.list;
      if (!Array.isArray(batch) || !batch.length || batch.some(item =>
        !replyId(item) || String(item.root_str || item.root) !== s.id)) throw new Error('Invalid reply page');
      if (page === s.page) s.original = batch;
      s.pages.set(page, batch);
      update();
    }

    // Display only the selected pages and the ancestors needed to understand
    // them. Unrelated replies from the cache must not leak into page jumps.
    function selectRows(s, view) {
      const byId = new Map();
      const selected = new Set(view);
      const keep = new Set();
      const posted = new Set((host.newItems || []).map(replyId));
      for (const n of [...s.pages.keys()].sort((a, b) => a - b)) {
        for (const item of s.pages.get(n)) {
          const id = replyId(item);
          if (!byId.has(id)) byId.set(id, item);
          if (selected.has(n)) keep.add(id);
        }
      }
      let missing = false;
      for (const id of keep) {
        const item = byId.get(id);
        const parent = String(item.parent_str || item.parent || '');
        if (!parent || parent === '0' || parent === s.id || posted.has(parent)) continue;
        if (byId.has(parent)) keep.add(parent);
        else missing = true;
      }
      const items = [...byId.values()].filter(item => keep.has(replyId(item)) && !posted.has(replyId(item)));
      return { items, missing };
    }

    async function load(action, target) {
      const s = state;
      if (!s || folded || !current(s) || s.running) return;
      const run = Symbol();
      const active = () => current(s) && s.running === run;
      s.running = run;
      s.retry = null;
      update();
      try {
        const view = action === 'jump' ? [] : [...s.view];
        const queue = action === 'all'
          ? Array.from({ length: host.totalPage }, (_, i) => i + 1).filter(n => !view.includes(n))
          : [target];
        for (const n of queue) {
          await fetchPage(s, run, n);
          if (!active()) return;
          view.push(n);
          view.sort((a, b) => a - b);
          let result = selectRows(s, view);
          // A direct jump may skip the page containing a parent or grandparent.
          for (let k = n - 1; action !== 'all' && result.missing && k > 0; k--) {
            if (s.pages.has(k)) continue;
            await new Promise(resolve => setTimeout(resolve, 250));
            if (!active()) return;
            await fetchPage(s, run, k);
            if (!active()) return;
            result = selectRows(s, view);
          }
          s.view = [...view];
          host.list = s.list = result.items;
          await host.updateComplete;
          if (!active()) return;
          if (action === 'jump') onJump();
          if (n !== queue.at(-1)) await new Promise(resolve => setTimeout(resolve, 250));
        }
      } catch {
        if (active()) s.retry = [action, target];
      } finally {
        if (s.running === run) {
          stop();
          update();
        }
      }
    }
    controls.addEventListener('click', event => event.stopPropagation());
    jump.addEventListener('change', () => load('jump', Number(jump.value)));
    all.addEventListener('click', () => load('all'));
    button.addEventListener('click', () => {
      if (state.running) { stop(); update(); }
      else if (state.retry) load(...state.retry);
      else if (paged) load('more', state.view.at(-1) + 1);
      else load('all');
    });

    function sync(isFolded) {
      folded = isFolded;
      const pager = root.querySelector('#expander-footer #pagination');
      if (!pager || !host.showPagination || !host.user || !host.root || !host.oid ||
          !Array.isArray(host.list) || typeof host.getList !== 'function' ||
          !Number.isInteger(host.currentPage) || !Number.isInteger(host.pageSize) ||
          !Number.isInteger(host.totalPage) || host.totalPage < 2) {
        controls.remove();
        stop();
        return;
      }
      if (controls.parentNode !== pager.parentNode) pager.after(controls);
      if (host.showSpinner) {
        stop();
        links.hidden = button.hidden = all.hidden = true;
        return;
      }
      if (!state || !current(state)) {
        stop();
        // Failed native requests leave the unexpanded preview in list.
        const preview = !host.list.length || (host.cacheList?.length === host.list.length &&
          host.list.every((item, index) => item === host.cacheList[index]));
        const page = host.currentPage;
        state = {
          id: host.root, oid: host.oid, mid: host.user.mid, page, original: host.list, list: host.list,
          pages: preview ? new Map() : new Map([[page, host.list]]),
          view: preview ? [] : [page], retry: preview ? ['jump', page] : null,
        };
        pageStates.set(host, state);
      }
      if (folded) stop();
      update();
    }

    function release() {
      stop();
      controls.remove();
      if (!threadedReplies || !host.isConnected) {
        if (state && host.root === state.id && host.list === state.list) host.list = state.original;
        pageStates.delete(host);
      }
      state = null;
    }
    return { sync, release };
  }

  // Link the full loaded conversation while keeping Lit's native DOM order
  // so reactions and the reply editor retain their original targets.
  function replyTree(rows, comment) {
    const nodes = rows.map(host => ({
      host, id: replyId(host.data),
      parentId: String(host.data?.parent_str || host.data?.parent || ''), children: [],
    }));
    const byId = new Map(nodes.filter(node => node.id).map(node => [node.id, node]));
    const top = { host: comment, id: 'root', children: [] };
    for (const node of nodes) {
      const parent = byId.get(node.parentId);
      let ancestor = parent;
      while (ancestor && ancestor !== node) ancestor = ancestor.parent;
      node.parent = parent && parent.id && ancestor !== node ? parent : top;
      node.parent.children.push(node);
    }
    return top;
  }

  function observeReplyTree(root) {
    const thread = root.host.getRootNode();
    const layer = document.createElement('div');
    layer.className = 'bt-branches';
    layer.dataset.style = bewlyStyle ? 'bewly' : 'youtube';
    // Restore native rich text when the tree is disabled or a row is reused.
    const prefixes = new Map();
    function restorePrefix(row) {
      const saved = prefixes.get(row);
      if (!saved) return;
      for (const [node, value] of saved.hidden) node.hidden = value;
      if (saved.text.data === saved.body) saved.text.data = saved.original;
      prefixes.delete(row);
    }

    function syncPrefix(row, parent) {
      const rich = row.shadowRoot?.querySelector('bili-rich-text')?.shadowRoot;
      if (rich) changes.observe(rich, { childList: true, subtree: true, characterData: true });
      const content = rich?.querySelector('#contents');
      const mention = content?.querySelector(':scope > a[data-type="mention"]');
      const saved = prefixes.get(row);
      const name = parent?.data?.member?.uname;
      if (saved && saved.name === name && saved.mention === mention && content.contains(saved.text)
          && saved.text.data === saved.body) return;
      restorePrefix(row);
      if (!name || mention?.textContent.trim() !== '@' + name) return;
      const label = mention.previousElementSibling;
      const text = mention.nextElementSibling?.firstChild;
      if (label !== content.firstElementChild || label?.textContent.trim() !== '回复'
          || text?.nodeType !== Node.TEXT_NODE || !/^\s*[:：]/.test(text.data)) return;
      const body = text.data.replace(/^\s*[:：]\s*/, '');
      const hidden = [label, mention].map(node => [node, node.hidden]);
      prefixes.set(row, { name, mention, hidden, text, original: text.data, body });
      label.hidden = mention.hidden = true;
      text.data = body;
    }
    const threadToggle = document.createElement('button');
    threadToggle.type = 'button';
    threadToggle.className = 'bt-thread-toggle';
    threadToggle.addEventListener('click', event => {
      event.stopPropagation();
      if (collapsed.has('root')) collapsed.delete('root');
      else collapsed.add('root');
      schedule();
    });
    const collapsed = new Set();
    const buttons = new Map();
    const observed = new Set();
    let rootId;
    let frame;
    const schedule = () => { frame ||= requestAnimationFrame(render); };
    const pages = replyPagination(root, () => {
      collapsed.clear();
      schedule();
      const contents = root.querySelector('#expander-contents');
      if (contents && contents.getBoundingClientRect().top < 64) {
        window.scrollBy({ top: contents.getBoundingClientRect().top - 84, behavior: 'instant' });
      }
    }, () => {
      collapsed.add('root');
      schedule();
    });
    const resize = new ResizeObserver(schedule);
    const changes = new MutationObserver(records => {
      if (records.some(record => !layer.contains(record.target) && !threadToggle.contains(record.target))) schedule();
    });
    changes.observe(root, { childList: true, subtree: true, characterData: true });

    function line(x, y, width, height) {
      const el = document.createElement('i');
      if (width > 0) el.className = 'elbow';
      el.style.cssText = `left:${x - 1}px;top:${y}px;width:${Math.max(0, width)}px;height:${Math.max(0, height)}px`;
      layer.append(el);
    }

    function toggleButton(node, x, y) {
      const { id } = node;
      let button = buttons.get(id);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.addEventListener('click', event => {
          event.stopPropagation();
          if (collapsed.has(id)) collapsed.delete(id);
          else collapsed.add(id);
          schedule();
        });
        buttons.set(id, button);
        layer.append(button);
      }
      const open = !collapsed.has(id);
      const name = node.host.data?.member?.uname || '';
      button.title = navigator.language.startsWith('zh')
        ? (open ? '收起' : '展开') + (name ? name + '的' : '') + '回复'
        : (open ? 'Collapse' : 'Expand') + ' replies' + (name ? ' to ' + name : '');
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-expanded', String(open));
      button.style.cssText = `left:${x}px;top:${y}px`;
    }

    function render() {
      frame = 0;
      const contents = root.querySelector('#expander-contents');
      const comment = thread.querySelector('bili-comment-renderer');
      if (!contents || !comment) return;
      const nextId = replyId(comment.data);
      if (rootId !== nextId) { collapsed.clear(); rootId = nextId; }
      const rows = [...contents.querySelectorAll(':scope > ' + replyTag)];
      // Drop observations of rich-text roots left behind by native pagination.
      changes.disconnect();
      changes.observe(root, { childList: true, subtree: true, characterData: true });
      const targets = new Set([contents, comment, ...rows]);
      for (const target of observed) {
        if (!targets.has(target)) { restorePrefix(target); resize.unobserve(target); observed.delete(target); }
      }
      for (const target of targets) {
        if (!observed.has(target)) { resize.observe(target); observed.add(target); }
      }
      if (layer.parentNode !== contents) contents.append(layer);
      const top = replyTree(rows, comment);
      const visible = [];
      let order = 0;
      function layout(node, depth, hidden) {
        if (node !== top) {
          const row = node.host;
          syncPrefix(row, node.parent !== top ? node.parent.host : null);
          row.toggleAttribute('data-bt-reply', true);
          row.toggleAttribute('data-bt-folded', hidden);
          row.style.setProperty('--bt-order', ++order);
          row.style.setProperty('--bt-indent', `min(calc(${depth} * var(--bt-reply-step, 32px)), ${depth * 7}%, 45%)`);
        }
        if (!hidden) visible.push(node);
        for (const child of node.children) layout(child, depth + 1, hidden || collapsed.has(node.id));
      }
      layout(top, -1, false);
      if (!bewlyStyle) {
        if (threadToggle.parentNode !== contents) contents.append(threadToggle);
        const open = !collapsed.has(top.id);
        threadToggle.hidden = rows.length === 0;
        threadToggle.setAttribute('aria-expanded', String(open));
        const label = navigator.language.startsWith('zh')
          ? (open ? '收起回复' : '展开回复') : (open ? 'Hide replies' : 'Show replies');
        if (threadToggle.textContent !== label) threadToggle.textContent = label;
      }
      contents.querySelector('#expander-footer')?.toggleAttribute('data-bt-folded', collapsed.has(top.id));
      pages.sync(collapsed.has(top.id));

      // Measure the actual avatar centers after wrapping, scaling and image loads.
      const origin = contents.getBoundingClientRect();
      for (const node of visible) {
        const shadow = node.host.shadowRoot;
        const avatar = shadow?.querySelector('#user-avatar')?.getBoundingClientRect();
        if (!avatar?.width) continue;
        const footer = shadow.querySelector('#footer')?.getBoundingClientRect();
        node.x = avatar.left + avatar.width / 2 - origin.left;
        node.left = avatar.left - origin.left;
        node.y = avatar.top + avatar.height / 2 - origin.top;
        node.start = avatar.bottom - origin.top;
        node.toggle = Math.max(node.start + 9, footer ? footer.top + footer.height / 2 - origin.top : node.start + 16);
      }
      for (const old of layer.querySelectorAll('i')) old.remove();
      const active = new Set();
      for (const node of visible) {
        if (!node.children.length || node.x == null) continue;
        active.add(node.id);
        const children = node.children.filter(child => child.x != null);
        const toggle = node === top && !bewlyStyle ? threadToggle.getBoundingClientRect() : null;
        const toggleY = toggle && toggle.top + toggle.height / 2 - origin.top;
        const end = toggle ? toggleY - 12 : children.length ? children.at(-1).y - 12 : node.toggle;
        line(node.x, node.start, 0, end - node.start);
        if (toggle) line(node.x, toggleY - 12, toggle.left - origin.left - node.x, 13);
        for (const child of children) {
          // At the narrow-screen indent limit, stop above the avatar instead of crossing it.
          const width = child.left - node.x + 1;
          if (width > 0) line(node.x, child.y - 12, width, 13);
        }
        if (bewlyStyle) toggleButton(node, node.x, node.toggle);
      }
      for (const [id, button] of buttons) {
        if (!active.has(id)) { button.remove(); buttons.delete(id); }
      }
    }
    schedule();
    return () => {
      changes.disconnect();
      pages.release();
      for (const row of prefixes.keys()) restorePrefix(row);
      resize.disconnect();
      cancelAnimationFrame(frame);
      layer.remove();
      threadToggle.remove();
      for (const el of root.querySelectorAll('[data-bt-reply], [data-bt-folded]')) {
        el.removeAttribute('data-bt-reply');
        el.removeAttribute('data-bt-folded');
        el.style.removeProperty('--bt-order');
        el.style.removeProperty('--bt-indent');
      }
    };
  }

  function visit(scope, selector) {
    if (scope.matches?.(selector)) connect(scope);
    for (const host of scope.querySelectorAll(selector)) connect(host);
  }

  function release(root, { observer, sheet, releaseTree }) {
    observer?.disconnect();
    releaseTree?.();
    if (sheet) root.adoptedStyleSheets = root.adoptedStyleSheets.filter(item => item !== sheet);
    if (root.host.localName === 'bili-avatar') {
      for (const layer of root.querySelectorAll(`[${avatarDecoration}]`)) layer.removeAttribute(avatarDecoration);
    }
    roots.delete(root);
  }

  function releaseDetached() {
    for (const [root, entry] of roots) if (!root.host.isConnected) release(root, entry);
  }

  function observeHosts(scope, selector) {
    const observer = new MutationObserver(records => {
      let removedHost = false;
      for (const { addedNodes, removedNodes } of records) {
        for (const node of addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE && node.isConnected) visit(node, selector);
        }
        for (const node of removedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE && !node.isConnected
              && (node.matches(selector) || node.querySelector(selector))) removedHost = true;
        }
      }
      if (removedHost) releaseDetached();
    });
    observer.observe(scope, { childList: true, subtree: true });
    return observer;
  }

  function observeAvatar(host, root) {
    const markLayers = () => {
      const canvas = root.querySelector('#canvas');
      if (!canvas) return;
      for (const group of host.layers || []) {
        for (const layer of group.layers || []) {
          if (!layer.el || !canvas.contains(layer.el)) continue;
          const tags = layer.payload?.layer_config?.tags;
          const image = layer.payload?.resource?.res_image?.image_src;
          // Native avatar icon 1 is Premium, including remote Premium icons
          // that use it as their fallback. Verification uses different icons.
          const isVip = tags?.ICON_LAYER && (image?.local === 1 || image?.placeholder === 1);
          layer.el.toggleAttribute(avatarDecoration, Boolean(tags?.PENDENT_LAYER || isVip));
        }
      }
    };
    const observer = new MutationObserver(markLayers);
    observer.observe(root, { childList: true, subtree: true });
    markLayers();
    return observer;
  }

  function waitForDefinition(tag) {
    if (pendingDefinitions.has(tag)) return;
    pendingDefinitions.add(tag);
    customElements.whenDefined(tag).then(() => {
      pendingDefinitions.delete(tag);
      if (!listObserver) return;
      if (tag === list) { observeLists(); return; }
      for (const [shadow, { selector }] of roots) {
        if (shadow.host.isConnected && selector.split(',').includes(tag)) visit(shadow, tag);
      }
    });
  }

  function connect(host) {
    const tag = host.localName;
    if (tag === 'bili-avatar'
        && (!host.closest('#user-avatar') || !renderers.includes(host.getRootNode().host?.localName))) return;

    const root = host.shadowRoot;
    if (!root) {
      if (!customElements.get(tag)) waitForDefinition(tag);
      return;
    }
    if (roots.has(root)) return;

    let sheet;
    const css = threadedReplies && tag === repliesTag ? treeRules :
      (hideDecorations || tag === richEditor) && rules[tag];
    if (css) {
      if (!sheets.has(tag)) {
        const newSheet = new CSSStyleSheet();
        newSheet.replaceSync(css);
        sheets.set(tag, newSheet);
      }
      sheet = sheets.get(tag);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    }
    const selector = [
      hideDecorations && branches.has(tag) ? children : '',
      threadedReplies && !hideDecorations && branches.has(tag) && tag !== repliesTag
        ? 'bili-comment-thread-renderer,bili-comment-renderer,' + repliesTag : '',
      fixEditor ? editorChildren.get(tag) : '',
    ].filter(Boolean).join(',');
    const entry = { sheet, selector };
    roots.set(root, entry);
    if (threadedReplies && tag === repliesTag) entry.releaseTree = observeReplyTree(root);
    if (selector) {
      entry.observer = observeHosts(root, selector);
      visit(root, selector);
    } else if (tag === 'bili-avatar') {
      entry.observer = observeAvatar(host, root);
    }
  }

  function observeLists() {
    listObserver.disconnect();
    listScopes = [...document.querySelectorAll(listScope)].filter(node => !node.parentElement?.closest(listScope));
    if (!listScopes.length) {
      if (customElements.get(list)) listObserver.observe(document.documentElement, { childList: true, subtree: true });
      else waitForDefinition(list);
      return;
    }
    // Follow direct replacements above the comment area without collecting
    // danmaku, progress or other mutations inside the player.
    const ancestors = new Set();
    for (const scope of listScopes) {
      listObserver.observe(scope, { childList: true, subtree: true });
      visit(scope, list);
      for (let parent = scope.parentElement; parent && !ancestors.has(parent); parent = parent.parentElement) ancestors.add(parent);
    }
    for (const ancestor of ancestors) listObserver.observe(ancestor, { childList: true });
  }

  function onListsChanged(records) {
    const changed = listScopes.some(scope => !scope.isConnected) || records.some(record =>
      [...record.addedNodes, ...record.removedNodes].some(node =>
        node.nodeType === Node.ELEMENT_NODE && (node.matches(listScope) || node.querySelector(listScope))));
    if (!changed) return;
    releaseDetached();
    observeLists();
  }

  function sync() {
    const html = document.documentElement;
    const decorationsEnabled = html.hasAttribute(preference);
    const treeEnabled = html.hasAttribute(treePreference);
    const nextBewly = html.hasAttribute(stylePreference);
    const nextPaged = html.hasAttribute(pagingPreference);
    const editorEnabled = html.classList.contains('bt-watch-decorated');
    if (hideDecorations === decorationsEnabled && fixEditor === editorEnabled && threadedReplies === treeEnabled && bewlyStyle === nextBewly && paged === nextPaged) return;
    hideDecorations = decorationsEnabled;
    threadedReplies = treeEnabled;
    bewlyStyle = nextBewly;
    paged = nextPaged;
    fixEditor = editorEnabled;
    listObserver?.disconnect();
    for (const [root, entry] of roots) release(root, entry);
    listScopes = [];
    if (hideDecorations || fixEditor || threadedReplies) {
      listObserver = new MutationObserver(onListsChanged);
      observeLists();
    } else {
      listObserver = null;
    }
  }

  new MutationObserver(sync).observe(document.documentElement, { attributeFilter: [preference, treePreference, stylePreference, pagingPreference, 'class'] });
  sync();
})();

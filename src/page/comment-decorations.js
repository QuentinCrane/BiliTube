(() => {
  'use strict';

  const preference = 'data-bt-hide-comment-decorations';
  const avatarDecoration = 'data-bt-comment-avatar-decoration';
  const list = 'bili-comments';
  const listScope = `${list},#commentapp,#comment-module,#comment-body,.commentapp,.comment-container,.bili-comment-container,.bb-comment`;
  const renderers = ['bili-comment-renderer', 'bili-comment-reply-renderer'];
  const branches = new Set([list, 'bili-comment-thread-renderer', 'bili-comment-replies-renderer', ...renderers]);
  const children = [...branches, 'bili-comment-user-info', 'bili-avatar'].filter(tag => tag !== list).join(',');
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
  };
  const sheets = new Map();
  const roots = new Map();
  const pendingDefinitions = new Set();
  let listObserver;
  let listScopes = [];

  function visit(scope, selector) {
    if (scope.matches?.(selector)) connect(scope);
    for (const host of scope.querySelectorAll(selector)) connect(host);
  }

  function release(root, { observer, sheet }) {
    observer?.disconnect();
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
      for (const shadow of roots.keys()) {
        if (shadow.host.isConnected && branches.has(shadow.host.localName)) visit(shadow, tag);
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
    if (rules[tag]) {
      if (!sheets.has(tag)) {
        const newSheet = new CSSStyleSheet();
        newSheet.replaceSync(rules[tag]);
        sheets.set(tag, newSheet);
      }
      sheet = sheets.get(tag);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    }
    const entry = { sheet };
    roots.set(root, entry);
    if (branches.has(tag)) {
      entry.observer = observeHosts(root, children);
      visit(root, children);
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
    const enabled = document.documentElement.hasAttribute(preference);
    if (enabled && !listObserver) {
      listObserver = new MutationObserver(onListsChanged);
      observeLists();
    } else if (!enabled && listObserver) {
      listObserver.disconnect();
      listObserver = null;
      listScopes = [];
      for (const [root, entry] of roots) release(root, entry);
    }
  }

  new MutationObserver(sync).observe(document.documentElement, { attributeFilter: [preference] });
  sync();
})();

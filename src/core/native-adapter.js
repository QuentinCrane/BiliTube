(function init(root, factory) {
  const ui = root && root.BiliTubeUI || (typeof require === 'function' ? require('./ui.js') : null);
  const policy = root?.BiliTubePolicy || (typeof require === 'function' ? require('./policy.js') : null);
  const api = factory(ui,root?.BiliTubeNativeOverlay,policy);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeNativeAdapter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createNativeAdapterModule(UI,Overlay,Policy) {
  const HISTORY_VIEW_KEY = 'bilitube_history_view_chosen';
  function createAdapter(doc = document) {
    let layer = null;
    let guide = null;
    let desktop = null;
    let drawer = null;
    let lightbox = null;
    let route = '';
    let profile = {};
    let currentData = {};
    let currentCallbacks = {};
    let historyViewHandler = null;
    let historyViewGeneration = 0;
    function createChrome(theme = 'light') {
      layer = doc.createElement('div');
      layer.id = 'bilitube-native-layer';
      layer.dataset.btTheme = theme;
      layer.append(UI.createTopbar(currentData, currentCallbacks));
      if (profile.guide) {
        guide = doc.createElement('div');
        guide.className = 'bt-native-guide';
        guide.append(UI.createSidebar(currentData, currentCallbacks));
        layer.append(guide);
        desktop = doc.defaultView?.matchMedia('(min-width: 1121px)');
        desktop?.addEventListener('change', syncGuide);
        syncGuide();
      }
      doc.body.prepend(layer);
    }
    function syncGuide() {
      if (!guide) return;
      const html = doc.documentElement;
      const collapsed = currentData.settings?.sidebarCollapsed === true;
      if (desktop?.matches) {
        drawer?.close();
        // The initial setting is applied before the guide enters the document.
        if (layer.isConnected && html.classList.contains('bt-native-guide-collapsed') !== collapsed) {
          html.classList.add('bt-native-guide-transitions');
        }
      } else {
        html.classList.remove('bt-native-guide-transitions');
      }
      guide.querySelector('[data-role="sidebar"]')?.classList.toggle('is-collapsed', collapsed);
      html.classList.toggle('bt-native-guide-collapsed', collapsed);
    }
    function profileData(data) {
      if (!profile.compact) return { ...data, nativeEscape: true };
      return {
        href: data.href, route: data.route, nativeEscape: true, compactChrome: true,
        sidebarHiddenItems: data.sidebarHiddenItems,
        settings: { ...data.settings, showSubscriptions: false, searchSuggestions: false },
      };
    }
    function trackHistoryViewChoice() {
      const html=doc.documentElement,version=++historyViewGeneration;
      let changed=false;
      historyViewHandler=event=>{
        if(!event.target?.closest?.('.history-record .lists-view-mode__action'))return;
        changed=true;html.classList.add('bt-history-view-chosen');
        try{chrome.storage.local.set({[HISTORY_VIEW_KEY]:true});}catch{}
      };
      doc.addEventListener('click',historyViewHandler);
      try{chrome.storage.local.get(HISTORY_VIEW_KEY,result=>{
        if(version===historyViewGeneration&&!changed&&result&&result[HISTORY_VIEW_KEY])html.classList.add('bt-history-view-chosen');
      });}catch{}
    }
    function mount(data = {}, callbacks = {}, theme = 'light', context = {}) {
      const nextRoute = context.route || 'native';
      if (layer?.isConnected && route === nextRoute) {
        closeSidebar();
        updateChrome(data, callbacks);
        updateTheme(theme);
        return;
      }
      restore();
      route = nextRoute;
      profile = Policy.nativeProfile(route);
      currentData = profileData(data);
      currentCallbacks = callbacks;
      const html = doc.documentElement;
      html.classList.add('bt-native-adapted');
      html.dataset.btNativeRoute = route;
      html.dataset.btNativeLayout = profile.layout;
      html.classList.toggle('bt-native-site-header', profile.keepHeader === true);
      html.classList.toggle('bt-native-compact', profile.compact === true);
      if (profile.guide) html.classList.add('bt-native-with-guide');
      if(route==='history')trackHistoryViewChoice();
      createChrome(theme);
      if ((profile.layout === 'detail' || profile.layout === 'watch') && Overlay) {
        lightbox=Overlay.createGuard(doc,{
          skip:node=>layer?.contains(node),
          onChange:active=>html.classList.toggle('bt-native-lightbox',active),
        });
        lightbox.start();
      }
    }
    function updateChrome(data = {}, callbacks = currentCallbacks) {
      currentData = profileData({ ...currentData, ...data });
      currentCallbacks = callbacks || currentCallbacks;
      if (!layer) return;
      const old = layer.querySelector('[data-role="header"]');
      if (!old) layer.prepend(UI.createTopbar(currentData, currentCallbacks));
      UI.updateChrome(layer,currentData,currentCallbacks);
      if (guide && drawer) UI.updateChrome(drawer.backdrop,currentData,currentCallbacks);
      syncGuide();
    }
    function toggleSidebar() {
      if (!layer) return;
      if (desktop?.matches && guide) {
        const collapsed = !currentData.settings?.sidebarCollapsed;
        currentData = { ...currentData, settings: { ...currentData.settings, sidebarCollapsed: collapsed } };
        syncGuide();
        return collapsed;
      }
      if (!drawer) {
        drawer = UI.createSidebarDrawer(currentData, currentCallbacks);
        layer.append(drawer.backdrop);
      }
      drawer.toggle();
    }
    function closeSidebar() { if (drawer) drawer.close(); }
    function updateTheme(theme) {
      if (layer) layer.dataset.btTheme = theme;
    }
    function restore() {
      lightbox?.stop();
      lightbox=null;
      historyViewGeneration++;
      if(historyViewHandler)doc.removeEventListener('click',historyViewHandler);
      historyViewHandler=null;
      desktop?.removeEventListener('change', syncGuide);
      desktop = null;
      guide = null;
      closeSidebar();
      if (layer) layer.remove();
      layer = null;
      drawer = null;
      route = '';
      profile = {};
      currentData = {};
      currentCallbacks = {};
      const html = doc.documentElement;
      html.classList.remove('bt-native-adapted','bt-history-view-chosen','bt-native-with-guide','bt-native-guide-collapsed','bt-native-guide-transitions','bt-native-site-header','bt-native-compact');
      delete html.dataset.btNativeRoute;
      delete html.dataset.btNativeLayout;
    }
    return { mount, updateChrome, updateTheme, toggleSidebar, closeSidebar, restore };
  }
  return { createAdapter };
});

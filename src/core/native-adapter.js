(function init(root, factory) {
  const ui = root && root.BiliTubeUI || (typeof require === 'function' ? require('./ui.js') : null);
  const api = factory(ui,root?.BiliTubeNativeOverlay);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeNativeAdapter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createNativeAdapterModule(UI,Overlay) {
  const HISTORY_VIEW_KEY = 'bilitube_history_view_chosen';
  function createAdapter(doc = document) {
    let layer = null;
    let drawer = null;
    let lightbox = null;
    let currentData = {};
    let currentCallbacks = {};
    let historyViewHandler = null;
    let historyViewGeneration = 0;
    function createChrome(theme = 'light') {
      layer = doc.createElement('div');
      layer.id = 'bilitube-native-layer';
      layer.dataset.btTheme = theme;
      layer.append(UI.createTopbar(currentData, currentCallbacks));
      doc.body.append(layer);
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
      restore();
      currentData = data;
      currentCallbacks = callbacks;
      const html = doc.documentElement;
      html.classList.add('bt-native-adapted');
      html.dataset.btNativeRoute = context.route || 'native';
      html.dataset.btTheme = theme;
      if(context.route==='history')trackHistoryViewChoice();
      createChrome(theme);
      if(context.route==='dynamic-detail' && Overlay){
        lightbox=Overlay.createGuard(doc,{
          skip:node=>layer?.contains(node),
          onChange:active=>html.classList.toggle('bt-native-lightbox',active),
        });
        lightbox.start();
      }
    }
    function updateChrome(data = {}, callbacks = currentCallbacks) {
      currentData = { ...currentData, ...data };
      currentCallbacks = callbacks || currentCallbacks;
      if (!layer) return;
      const old = layer.querySelector('[data-role="header"]');
      if (!old) layer.prepend(UI.createTopbar(currentData, currentCallbacks));
      UI.updateChrome(layer,currentData,currentCallbacks);
    }
    function toggleSidebar() {
      if (!layer) return;
      if (!drawer) {
        drawer = UI.createSidebarDrawer(currentData, currentCallbacks);
        layer.append(drawer.backdrop);
      }
      drawer.toggle();
    }
    function closeSidebar() { if (drawer) drawer.close(); }
    function updateTheme(theme) {
      if (layer) layer.dataset.btTheme = theme;
      doc.documentElement.dataset.btTheme = theme;
    }
    function restore() {
      lightbox?.stop();
      lightbox=null;
      historyViewGeneration++;
      if(historyViewHandler)doc.removeEventListener('click',historyViewHandler);
      historyViewHandler=null;
      if (layer) layer.remove();
      layer = null;
      drawer = null;
      doc.documentElement.classList.remove('bt-native-adapted','bt-history-view-chosen');
      delete doc.documentElement.dataset.btNativeRoute;
    }
    return { mount, updateChrome, updateTheme, toggleSidebar, closeSidebar, restore };
  }
  return { createAdapter };
});

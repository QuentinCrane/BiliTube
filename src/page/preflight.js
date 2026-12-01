(() => {
  'use strict';
  if (document.contentType && document.contentType !== 'text/html' && document.contentType !== 'application/xhtml+xml') return;
  const { route, strategy } = BiliTubePolicy.resolve(location);
  if (strategy === 'passthrough') return;
  const watch = route === 'watch';
  if (strategy === 'replace') document.documentElement.classList.add('bilitube-core-preflight');
  if (watch) document.documentElement.classList.add('bilitube-watch-preflight');

  try {
    const initialSettings=chrome.storage.local.get(['bilitubeCoreSettings','bilitubeSidebarHiddenItems']);
    globalThis.BiliTubeStartupSettings=initialSettings;
    initialSettings.then(result => {
      const saved = result && result.bilitubeCoreSettings || {};
      if (saved.enabled === false) {
        document.documentElement.classList.remove('bilitube-core-preflight');
        document.documentElement.classList.remove('bilitube-watch-preflight');
        return;
      }
      if (strategy === 'adapt' && BiliTubePolicy.nativeProfile(route).compact) return;
      const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
      const theme = saved.theme === 'dark' ? 'dark' : saved.theme === 'light' ? 'light' : systemDark ? 'dark' : 'light';
      document.documentElement.dataset.btTheme = theme;
      if (watch) {
        if (saved.watchActionCounts === 'likes' || saved.watchActionCounts === 'hidden') {
          document.documentElement.dataset.btWatchActionCounts = saved.watchActionCounts;
        }
        document.documentElement.classList.toggle('bt-show-watch-operator-cards', saved.showWatchOperatorCards === true);
      }
      document.documentElement.classList.toggle('bt-glass-mode', saved.glassMode === true);
      document.documentElement.classList.toggle('bt-hide-ads', saved.hideAds !== false);
    }).catch(()=>{});
  } catch {}
})();

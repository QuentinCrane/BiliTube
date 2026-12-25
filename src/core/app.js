(() => {
  'use strict';
  if (window.__bilitubeCoreAppInstalled) return;
  window.__bilitubeCoreAppInstalled = true;

  const Policy = globalThis.BiliTubePolicy;
  const Theme = globalThis.BiliTubeTheme;
  const Data = globalThis.BiliTubeData;
  const ApiClient = globalThis.BiliTubeApiClient;
  const NativeVisibility = globalThis.BiliTubeNativeVisibility;
  const NativeAdapter = globalThis.BiliTubeNativeAdapter;
  const Extract = globalThis.BiliTubeExtract;
  const Preview = globalThis.BiliTubePreview;
  const Motion = globalThis.BiliTubeMotion;
  const Shell = globalThis.BiliTubeShell;
  const Watch = globalThis.BiliTubeWatch;
  if (!Policy || !Theme || !Data || !ApiClient || !NativeVisibility || !NativeAdapter || !Extract || !Preview || !Motion || !Shell || !Watch) {
    document.documentElement?.classList.remove('bilitube-core-preflight', 'bilitube-watch-preflight');
    console.warn('[BiliTube] 核心模块未加载，已恢复原页面');
    return;
  }
  if (document.contentType && document.contentType !== 'text/html' && document.contentType !== 'application/xhtml+xml') return;
  if (Policy.resolve(location).route === 'resource') return;
  const hasBridge = Policy.usesBridge(location.hostname);
  const T = (key, fallback, substitutions) => {
    const i18n = globalThis.BiliTubeI18n;
    return i18n && typeof i18n.t === 'function' ? i18n.t(key, fallback, substitutions) : fallback;
  };

  const CLIENT = 'bilitube-content-core';
  const BRIDGE = 'bilitube-bridge-core';
  const SIDEBAR_CONTENT_KEY = 'bilitubeSidebarHiddenItems';
  const WATCH_LATER_UPDATED_KEY = 'bilitubeWatchLaterUpdated';
  const watchLaterClientId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  const defaults = { enabled:true, glassMode:false, theme:'system', accentColor:'', replyLineColor:'', density:'comfortable', motionMode:'full', showCardAuthor:true, showCardMeta:true, sidebarCollapsed:false, showSubscriptions:true, sidebarHistoryPreview:true, sidebarDynamicPreview:true, depthMotion:true, fastFeedUpdates:true, homeReuseCovers:true, homeEarlyPagination:true, homeFollowedShelf:true, homeLiveShelf:true, homeBangumiShelf:true, homePopularShelf:true, playerAmbient:true, playerVfi:false, playerVfiMode:'auto', playerVfiTargetFps:60, playerVfiScale:'auto', playerVfiAnimeMode:false, playerVfiHud:true, hoverPreview:true, hoverPreviewDelay:500, watchLaterQuick:true, watchActionCounts:'all', showWatchOperatorCards:false, searchSuggestions:true, hideAds:true, hideCommentDecorations:true, threadedReplies:true, threadedReplyStyle:'youtube', replyPaging:'pages', openHomeRecommendationsInNewTab:true, openWatchRecommendationsInNewTab:false };
  const homeSectionSettings = {followed:'homeFollowedShelf',live:'homeLiveShelf',bangumi:'homeBangumiShelf',popular:'homePopularShelf'};
  let settings = { ...defaults };
  let sidebarHiddenItems = [];
  let generation = 0;
  let routeController = null;
  let currentContext = null;
  let mountedHref = '';
  let bridgeState = { user:null, video:null, hydrated:false };
  let subscriptions = [];
  let dynamicSubscriptions = [];
  let homeVideos = [];
  let homeCategoryVideos = [], homeCategoryLoading = false, homeCategoryError = '', homeCategoryKey = '';
  let homeShelves = [];
  let homeSectionsLoading = false, homeSectionsError = '';
  let homePage = 1, homeLoading = false, homeHasMore = true, homeError = '';
  let searchVideos = [], searchUsers = [], searchPage = 1, searchLoading = false, searchHasMore = true, searchError = '', searchQueryKey = '', searchCategoryKey = 'all';
  let searchDetailObserver=null, searchDetailActive=0;
  const searchDetailQueue=[], searchDetailCache=new Map();
  let dynamicItems = [];
  let dynamicOffset = '', dynamicLoading = false, dynamicHasMore = true, dynamicError = '';
  let watchLaterVideos = [], watchLaterLoading = false, watchLaterError = '';
  let watchLaterBvids = new Set(), watchLaterAids = new Set(), watchLaterStateLoaded = false, watchLaterStatePromise = null;
  let watchLaterReadSeq = 0;
  let watchLaterFeedRead = null;
  let watchLaterSession = null, sessionVersion = 0;
  let sessionReloadPending = false;
  let watchLaterNeedsFresh = false;
  let infiniteObserver = null;
  let homeAdvanceAt = 0;
  let favoriteFolders = [];
  let favoriteVideos = [];
  let favoriteSelectedId = '';
  let favoritePage = 1, favoriteLoading = false, favoriteHasMore = true, favoriteError = '', favoriteKeyword = '';
  const profiles = new Map();
  const spacePage = new Map(), spaceHasMore = new Map(), spaceLoading = new Map(), spaceError = new Map();
  const archives = new Map();
  const spaceRelations = new Map();
  const apiSeq = new Map();
  let toastTimer = null;
  let styleSwitchFrame = null, styleSwitchTimer = null;
  let bridgeWriteSeq = 0;
  const bridgeWritePending = new Map();
  let cancelScheduledRender = null;
  let rerenderAppend = false;
  const domRefreshTimers = new Set();
  const pendingSettingWrites = new Map();
  const itemWrites = new Map();
  let feedRevision = 0, refreshStatus = '', hiddenAt = 0;
  const refreshPending = new Set(), failedRequests = new Map();
  const feedTypes = new Set(['home','home-category','home-sections','search','dynamic','watchlater','favorites','space-profile','space-archives','space-relations']);
  const sessionReads = new Set(['account','subscriptions',...Array.from(feedTypes).filter(type=>type!=='home-category')]);
  let primedRead = null, bootStarted = false;
  let documentReady = Boolean(document.body), settingsReady = false;
  let applyStorageChange = null;
  const startupChanges = new Map();

  const themeReveal=Theme.createRevealController(document);
  // The motion layer only decorates already-rendered DOM; preview state is read
  // lazily because the preview controller is created a few lines below.
  const motion=Motion.createController(document,{
    previewActive:()=>Boolean(preview&&preview.isActive&&preview.isActive()),
    shouldMeasure:card=>!(preview&&preview.isKnownOffscreen&&preview.isKnownOffscreen(card)),
  });
  const shell = Shell.createController(document,{motion});
  const guard = NativeVisibility.createGuard(document);
  const watch = Watch.createDecorator(document);
  const nativeAdapter = NativeAdapter.createAdapter(document);
  const sidebarReads = new Map();
  const sidebarPreview = globalThis.BiliTubeSidebarPreview?.createController(document,loadSidebarVideos);
  let preview;
  preview = Preview.createController({
    requestMedia: async (bvid, cid) => {
      // A feed card already knows the first page id; sending it removes one
      // round trip from the hover-to-first-frame path.
      const result = await ApiClient.request('preview', cid ? { bvid, cid } : { bvid });
      preview.resolve(bvid, result?.url || '', cid, result?.backupUrl);
    },
    getDelay: () => settings.hoverPreviewDelay,
    shouldRetain:()=>document.documentElement.classList.contains('bt-theme-reveal'),
  });
  const mediaQuery = matchMedia('(prefers-color-scheme: dark)');

  function post(type, payload = {}) { if (hasBridge) window.postMessage({ source:CLIENT, type, ...payload }, '*'); }
  function bridgeWrite(request, timeout=5000) {
    return new Promise((resolve) => {
      const id=`btw-${Date.now()}-${++bridgeWriteSeq}`;
      const timer=setTimeout(()=>{bridgeWritePending.delete(id);resolve(null);},timeout);
      bridgeWritePending.set(id,(result)=>{clearTimeout(timer);bridgeWritePending.delete(id);resolve(result||null);});
      post('write-api',{id,request});
    });
  }
  function effectiveTheme() { return Theme.resolve(settings.theme, mediaQuery.matches); }
  function normalizeUser(user) {
    if (!user) return Extract.extractCurrentUser(document);
    return {
      mid:user.mid ? String(user.mid) : '',
      name:String(user.name || ''),
      face:Data.mediaUrl(user.face || ''),
      isLogin:Boolean(user.isLogin || user.mid),
    };
  }
  function currentQuery() {
    if (location.hostname !== 'search.bilibili.com') return '';
    const params = new URLSearchParams(location.search);
    return params.get('keyword') || params.get('search_query') || '';
  }
  function chromeData() {
    const sidebarSubscriptions = currentContext && currentContext.route === 'dynamic' && dynamicSubscriptions.length ? dynamicSubscriptions : subscriptions;
    const compact=currentContext?.strategy==='adapt'&&Policy.nativeProfile(currentContext.route).compact;
    return { href:location.href, renderKey:Policy.navigationIdentity(location), user:compact?null:normalizeUser(bridgeState.user), subscriptions:sidebarSubscriptions, query:currentQuery(), route:currentContext?.route||'', mid:currentContext?.mid, section:currentContext?.section, nativeEscape:currentContext?.strategy==='decorate', settings, sidebarHiddenItems };
  }
  function updateSidebarChrome() {
    if(!currentContext||!settings.enabled)return;
    const data=chromeData();
    if(currentContext.strategy==='replace')shell.updateChrome(data);
    else if(currentContext.strategy==='decorate')watch.updateChrome(data);
    else if(currentContext.strategy==='adapt')nativeAdapter.updateChrome(data,callbacks);
  }
  function clearPreflight() { document.documentElement.classList.remove('bilitube-core-preflight'); }
  function cancelStyleSwitch() {
    if (styleSwitchFrame !== null) cancelAnimationFrame(styleSwitchFrame);
    if (styleSwitchTimer !== null) clearTimeout(styleSwitchTimer);
    styleSwitchFrame = styleSwitchTimer = null;
    document.documentElement.classList.remove('bt-style-switching');
  }

  function applyThemeOnly(options = {}) {
    if(!settings.enabled||(!currentContext&&Policy.resolve(location).strategy==='passthrough'))return;
    const theme = effectiveTheme();
    const html = document.documentElement;
    const animate = options.animate === true && settings.motionMode !== 'none' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const commit = () => {
      html.dataset.btTheme = theme;
      Theme.applyColors(html, settings, theme);
      html.dataset.btWatchActionCounts = settings.watchActionCounts;
      html.classList.toggle('bt-show-watch-operator-cards', settings.showWatchOperatorCards === true);
      html.classList.toggle('bt-hide-ads', settings.hideAds !== false);
      html.classList.toggle('bt-glass-mode', settings.glassMode === true);
      html.classList.toggle('bt-density-compact', settings.density === 'compact');
      html.classList.toggle('bt-depth-motion', settings.depthMotion !== false);
      html.dataset.btMotion = settings.motionMode || 'full';
      shell.updateTheme(theme);
      watch.updateTheme(theme);
      nativeAdapter.updateTheme(theme);
      if(currentContext?.strategy==='adapt'&&Policy.nativeProfile(currentContext.route).compact)delete html.dataset.btTheme;
      syncVisualStyleButtons();
    };
    cancelStyleSwitch();
    if (!animate) { themeReveal.cancel();motion.cancel();commit(); return; }
    if (options.visualStyle) {
      themeReveal.cancel();
      motion.cancel();
      html.classList.add('bt-style-switching');
      const runStyleSwitch = () => {
        styleSwitchFrame = null;
        commit();
        styleSwitchTimer = setTimeout(cancelStyleSwitch, 140);
      };
      if (typeof requestAnimationFrame === 'function') styleSwitchFrame = requestAnimationFrame(runStyleSwitch);
      else runStyleSwitch();
      return;
    }
    // startViewTransition keeps media intact while one snapshot fades out.
    // Local card flips are cancelled first: one root View Transition per frame.
    motion.cancel();
    Promise.resolve(themeReveal.run(commit,options.origin,true)).finally(()=>{if(preview.resume)preview.resume();});
  }

  function persist(patch) {
    settings = { ...settings, ...patch };
    for(const key of Object.keys(patch))pendingSettingWrites.set(key,patch);
    const finish=failed=>{
      const affected = Object.keys(patch).filter(key=>pendingSettingWrites.get(key)===patch);
      for(const key of affected)pendingSettingWrites.delete(key);
      if(!failed)return;
      showToast(T('settings_save_failed','保存失败'));
      if(!affected.length)return;
      try {
        chrome.storage.local.get('bilitubeCoreSettings', stored=>{
          if(chrome.runtime.lastError)return;
          const restored = {};
          for(const key of affected){
            if(!pendingSettingWrites.has(key)&&settings[key]===patch[key]){
              restored[key]=stored?.bilitubeCoreSettings?.[key]??defaults[key];
            }
          }
          if(!Object.keys(restored).length)return;
          settings={...settings,...restored};
          applyThemeOnly();
          if(Object.hasOwn(restored,'sidebarCollapsed')) {
            shell.setCollapsed(settings.sidebarCollapsed);
            updateSidebarChrome();
          }
        });
      } catch {}
    };
    try {
      chrome.runtime.sendMessage({source:'bilitube-control',type:'update-settings',patch},reply=>{
        finish(Boolean(chrome.runtime.lastError)||!reply?.ok);
      });
    } catch {finish(true);}
  }
  function showToast(text) {
    if(!currentContext||!settings.enabled)return;
    const root=shell.getRoot();
    let node = document.getElementById('bilitube-core-toast');
    if(node&&root&&!root.contains(node)){node.remove();node=null;}
    if (!node) { node = document.createElement('div'); node.id='bilitube-core-toast'; node.className='bt-toast';node.setAttribute('role','status');node.setAttribute('aria-live','polite');(root||document.body).append(node); }
    node.textContent = text; node.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('is-visible'), 2400);
  }
  function syncVisualStyleButtons() {
    const glassMode=settings.glassMode===true;
    const title=glassMode?T('style_original','切换到标准界面'):T('style_glass','切换到毛玻璃界面');
    document.querySelectorAll('.bt-style-button').forEach(button=>{button.title=title;button.setAttribute('aria-label',title);button.setAttribute('aria-pressed',String(glassMode));});
  }
  function toggleTheme(origin) { const next=Theme.nextExplicit(effectiveTheme()); persist({theme:next}); applyThemeOnly({ animate:true, origin }); }
  function toggleVisualStyle() { const next=settings.glassMode!==true; persist({glassMode:next}); applyThemeOnly({ animate:true, visualStyle:true }); syncVisualStyleButtons(); showToast(next?T('style_switched_glass','已切换到毛玻璃界面'):T('style_switched_original','已切换到标准界面')); }
  function openSettings() {
    try {
      chrome.runtime.sendMessage({ source:'bilitube-control', type:'open-options' }, (response) => {
        if (chrome.runtime.lastError || !response || !response.ok) showToast(T('open_settings_error','无法打开 BiliTube 设置页'));
      });
    } catch { showToast(T('open_settings_error','无法打开 BiliTube 设置页')); }
  }
  function toggleSidebar() {
    sidebarPreview?.close();
    if(currentContext?.strategy==='decorate' || currentContext?.strategy==='adapt'){
      if(currentContext.strategy==='decorate')watch.toggleSidebar();
      else {
        const collapsed=nativeAdapter.toggleSidebar();
        if(typeof collapsed==='boolean')persist({sidebarCollapsed:collapsed});
        if(Policy.nativeProfile(currentContext.route).compact)return;
      }
      if(!apiSeq.has('subscriptions'))requestApi('subscriptions');
      return;
    }
    if(shell.toggleSidebar())return;
    const side=shell.getRoot() && shell.getRoot().querySelector('[data-role="sidebar"]');
    persist({ sidebarCollapsed:Boolean(side && side.classList.contains('is-collapsed')) });
  }
  function shareItemWrite(key,write) {
    if(!itemWrites.has(key)){
      const task=Promise.resolve().then(write).finally(()=>itemWrites.delete(key));
      itemWrites.set(key,task);
    }
    return itemWrites.get(key);
  }
  function followSpace(mid,following) {
    syncSession();
    const csrf=watchLaterSession, version=sessionVersion;
    return shareItemWrite(`follow:${version}:${mid}`,()=>writeFollowing(mid,following,csrf,version));
  }
  async function writeFollowing(mid, following, csrf, version) {
    const id=String(mid||'').replace(/\D/g,'');
    if(!isCurrentSession(csrf,version))return false;
    if(!id){showToast(T('user_info_missing','没有读取到 UP 主信息'));return false;}
    if(!csrf){showToast(T('login_required','请先登录 Bilibili'));return false;}
    let result=await ApiClient.request('space-follow',{mid:id,following:Boolean(following),csrf});
    if(!isCurrentSession(csrf,version))return false;
    if(!result||[-101,-111,-403].includes(result.code)){
      result=await bridgeWrite({action:'follow',mid:id,following:Boolean(following),csrf});
      if(!isCurrentSession(csrf,version))return false;
      if(result?.code===0)ApiClient.request('space-profile-invalidate',{mid:id}).catch(()=>{});
    }
    if(!result||result.code!==0){const fallback=result&&result.code===-400?T('invalid_write_request','无效的写入请求'):T('follow_error','关注操作失败');showToast(result&&result.message?String(result.message):fallback);return false;}
    const nextFollowing=!Boolean(following);
    const current=profiles.get(id);
    if(current)profiles.set(id,{...current,following:nextFollowing});
    searchUsers=searchUsers.map(item=>String(item.mid||'')===id?{...item,following:nextFollowing}:item);
    if(currentContext&&currentContext.strategy==='replace') rerenderCurrentReplace();
    showToast(following?T('unfollow_success','已取消关注'):T('follow_success','关注成功')); return true;
  }
  async function requestSearchSuggestions(term) {
    if(settings.searchSuggestions===false)return [];
    const q=String(term||'').trim(); if(!q)return [];
    const payload=await ApiClient.request('search-suggest',{term:q});
    return Data.normalizeSearchSuggestions(payload);
  }
  async function requestSearchDefaultWord() {
    if(settings.searchSuggestions===false)return null;
    const payload=await ApiClient.request('search-default');
    return payload?.code===0?Data.normalizeSearchDefaultWord(payload):null;
  }
  async function requestSearchTrending() {
    if(settings.searchSuggestions===false)return null;
    const payload=await ApiClient.request('search-trending');
    return payload?.code===0?Data.normalizeSearchTrending(payload):null;
  }
  function ingestWatchLater(payload) {
    const videos=Data.normalizeWatchLater(payload);
    watchLaterVideos=videos;
    watchLaterBvids=new Set(videos.map(item=>String(item.bvid||'')).filter(Boolean));
    watchLaterAids=new Set(videos.map(item=>Number(item.aid||0)).filter(Boolean));
    watchLaterStateLoaded=Boolean(payload&&payload.code===0);
    if(watchLaterStateLoaded)watchLaterNeedsFresh=false;
    return videos;
  }
  async function fallbackWatchLaterRead(payload) {
    // The extension worker can be denied Bilibili's same-site cookies. A
    // page-origin read has the same credentials as the native website.
    if((!payload||payload.code!==0)&&csrfToken())return await bridgeWrite({action:'watchlater-read'})||payload;
    return payload;
  }
  async function ensureWatchLaterState() {
    syncSession();
    if (watchLaterStateLoaded) return true;
    if (watchLaterFeedRead) {
      const read=watchLaterFeedRead;
      await read;
      if(watchLaterFeedRead&&watchLaterFeedRead!==read)return ensureWatchLaterState();
      return watchLaterStateLoaded;
    }
    if (watchLaterStatePromise) return watchLaterStatePromise;
    const seq=++watchLaterReadSeq;
    const task=ApiClient.request('watchlater',sessionParams(watchLaterNeedsFresh?{forceFresh:true}:{})).then(async payload=>{
      syncSession();
      if(seq!==watchLaterReadSeq)return watchLaterStateLoaded;
      payload=await fallbackWatchLaterRead(payload);
      syncSession();
      if(seq===watchLaterReadSeq&&payload&&payload.code===0)ingestWatchLater(payload);
      return watchLaterStateLoaded;
    }).catch(()=>false).finally(()=>{if(watchLaterStatePromise===task)watchLaterStatePromise=null;});
    watchLaterStatePromise=task;return task;
  }
  function isWatchLater(item) {
    if(!item)return false;
    const bvid=String(item.bvid||''); const aid=Number(item.aid||0);
    return Boolean((bvid&&watchLaterBvids.has(bvid))||(aid&&watchLaterAids.has(aid)));
  }
  function syncWatchLaterButtons(item, active) {
    const bvid=String(item&&item.bvid||''); const aid=String(Number(item&&item.aid||0)||'');
    const buttons=document.querySelectorAll('.bt-watchlater-quick,.bt-watchlater-watch');
    for(const button of buttons){
      if(item && !(bvid&&button.dataset.bvid===bvid || aid&&button.dataset.aid===aid))continue;
      const selected=item ? active : isWatchLater(button.dataset);
      if(button.getAttribute('aria-pressed')===String(selected))continue;
      button.classList.toggle('is-active',selected);
      button.setAttribute('aria-pressed',String(selected));
      button.title=selected?T('remove_watch_later','从稍后再看移除'):T('add_watch_later','稍后再看');
      button.setAttribute('aria-label',button.title);
      const label=button.querySelector('.bt-watchlater-label');
      if(label)label.textContent=selected?T('watch_later_added','已加入稍后再看'):T('add_watch_later','稍后再看');
    }
  }
  function toggleWatchLater(item) {
    syncSession();
    const csrf=watchLaterSession, version=sessionVersion;
    return shareItemWrite(`watchlater:${version}:${item?.bvid||item?.aid}`,()=>writeWatchLater(item,csrf,version));
  }
  async function writeWatchLater(item,csrf,version) {
    if(!isCurrentSession(csrf,version))return null;
    if(!csrf){showToast(T('login_required','请先登录 Bilibili'));return null;}
    if(!await ensureWatchLaterState()){showToast(T('watchlater_load_error','稍后再看读取失败，可打开 B站原页面重试'));return null;}
    if(!isCurrentSession(csrf,version))return null;
    const bvid=String(item&&item.bvid||''); const aid=Number(item&&item.aid||0); const current=isWatchLater(item); const next=!current;
    let result=await ApiClient.request('watchlater-toggle',{bvid,aid,add:next,csrf,clientId:watchLaterClientId});
    if(!isCurrentSession(csrf,version))return null;
    if(!result||[-101,-111,-403].includes(result.code)){
      result=await bridgeWrite({action:'watchlater-toggle',bvid,aid:Number(result&&result.aid||aid),add:next,csrf});
      if(!isCurrentSession(csrf,version))return null;
      if(result&&result.code===0)ApiClient.request('watchlater-invalidate',{clientId:watchLaterClientId}).catch(()=>{});
    }
    if(!result||result.code!==0){showToast(result&&result.message?String(result.message):T('watch_later_error','稍后再看操作失败'));return current;}
    const onLibrary=currentContext?.route==='watchlater';
    const refreshAfterWrite=watchLaterNeedsFresh||onLibrary&&(watchLaterLoading||next);
    // Reads dispatched before this write may still contain the previous list.
    if(refreshAfterWrite)invalidateWatchLaterState();
    const resolvedAid=Number(result.aid||aid||0); const resolvedBvid=String(result.bvid||bvid||'');
    if(next){if(resolvedBvid)watchLaterBvids.add(resolvedBvid);if(resolvedAid)watchLaterAids.add(resolvedAid);}
    else {if(resolvedBvid)watchLaterBvids.delete(resolvedBvid);if(resolvedAid)watchLaterAids.delete(resolvedAid);watchLaterVideos=watchLaterVideos.filter(video=>!((resolvedBvid&&String(video.bvid||'')===resolvedBvid)||(resolvedAid&&Number(video.aid||0)===resolvedAid)));}
    syncWatchLaterButtons(item,next);
    showToast(next?T('watch_later_success','已加入稍后再看'):T('watch_later_removed','已从稍后再看移除'));
    if(onLibrary)rerenderCurrentReplace();
    if(refreshAfterWrite)refreshWatchLaterOnResume();
    return next;
  }
  function bindPreview(card,item,host,options) { if(settings.hoverPreview===false)return ()=>{}; return preview.bind(card,item,host,options); }
  function resetSearchDetails(){
    if(searchDetailObserver)searchDetailObserver.disconnect();searchDetailObserver=null;searchDetailQueue.length=0;
    const root=shell.getRoot();if(root&&typeof root.querySelectorAll==='function')for(const row of root.querySelectorAll('.bt-search-row.kind-video')){delete row.__btDetailQueued;delete row.__btDetailObserved;}
  }
  function pumpSearchDetails(){
    while(searchDetailActive<3&&searchDetailQueue.length){
      const {row,version}=searchDetailQueue.shift(),item=row.__btCardItem;
      if(!row.isConnected||version!==generation||!item||!item.bvid)continue;
      searchDetailActive++;
      const entry=searchDetailCache.get(item.bvid),cached=entry&&Date.now()-entry.at<300000?entry.detail:null;
      const task=cached?Promise.resolve(cached):ApiClient.request('search-detail',{bvid:item.bvid},{signal:routeController&&routeController.signal}).then(payload=>Data.normalizeSearchDetail(payload));
      task.then(detail=>{
        if(!detail||version!==generation||!row.isConnected)return;
        searchDetailCache.delete(item.bvid);searchDetailCache.set(item.bvid,{detail,at:cached?entry.at:Date.now()});
        while(searchDetailCache.size>256)searchDetailCache.delete(searchDetailCache.keys().next().value);
        const current=row.__btCardItem;
        if(current?.bvid!==item.bvid)return;
        const missingDate=!current.publishedText&&Boolean(detail.publishedText);
        const enriched=missingDate&&current.meta?{
          ...detail,meta:current.meta.includes(detail.publishedText)?current.meta:`${current.meta} · ${detail.publishedText}`,
        }:detail;
        for(const [key,value] of Object.entries(enriched))if(value&&(!current[key]||key==='meta'&&missingDate)){
          current[key]=value;if(row.__btSearchSource)row.__btSearchSource[key]=value;
        }
        current.__btDetailsLoaded=true;if(row.__btSearchSource)row.__btSearchSource.__btDetailsLoaded=true;
        globalThis.BiliTubeUI.updateSearchRow(row,current,callbacks);
      }).catch(()=>{}).finally(()=>{searchDetailActive--;pumpSearchDetails();});
    }
  }
  function observeSearchDetails(){
    const root=shell.getRoot();if(!root||typeof root.querySelectorAll!=='function')return;
    const enqueue=row=>{if(row.__btDetailQueued)return;row.__btDetailQueued=true;searchDetailQueue.push({row,version:generation});pumpSearchDetails();};
    if(!searchDetailObserver&&typeof IntersectionObserver==='function'){
      const version=generation,observer=new IntersectionObserver(entries=>{
        if(version!==generation)return;
        for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);enqueue(entry.target);}
      },{rootMargin:'300px 0px'});searchDetailObserver=observer;
    }
    const rows=Array.from(root.querySelectorAll('.bt-search-row.kind-video'));
    for(const [index,row] of rows.entries()){
      const item=row.__btCardItem;
      if(!item||item.__btDetailsLoaded||item.avatar&&item.meta&&item.publishedText&&item.description||row.__btDetailQueued||row.__btDetailObserved)continue;
      if(searchDetailObserver){row.__btDetailObserved=true;searchDetailObserver.observe(row);}else if(index<4)enqueue(row);
    }
  }
  function disconnectInfiniteObserver() {
    if (infiniteObserver) infiniteObserver.disconnect();
    infiniteObserver = null;
    removeEventListener('scroll',onHomeScroll);
  }
  function clearDomRefresh() {
    for (const timer of domRefreshTimers) clearTimeout(timer);
    domRefreshTimers.clear();
  }
  function syncCommentPreferences() {
    const route = currentContext?.route;
    const active = Boolean(settings.enabled && hasBridge && [
      'watch', 'dynamic-detail', 'article', 'bangumi-watch', 'course-watch', 'playlist-watch',
    ].includes(route));
    document.documentElement.toggleAttribute('data-bt-hide-comment-decorations', active && settings.hideCommentDecorations === true);
    document.documentElement.toggleAttribute('data-bt-threaded-replies', active && settings.threadedReplies === true);
    document.documentElement.toggleAttribute('data-bt-reply-pages', active && settings.threadedReplies === true && settings.replyPaging !== 'continuous');
    document.documentElement.toggleAttribute('data-bt-threaded-bewly', active && settings.threadedReplies === true && settings.threadedReplyStyle === 'bewly');
  }
  function restoreNativePage() {
    Theme.applyColors(document.documentElement, {});
    resetSidebarPreview();
    document.documentElement.classList.remove('bt-depth-motion');
    document.documentElement.removeAttribute('data-bt-hide-comment-decorations');
    document.documentElement.removeAttribute('data-bt-threaded-replies');
    document.documentElement.removeAttribute('data-bt-threaded-bewly');
    document.documentElement.removeAttribute('data-bt-reply-pages');
    document.documentElement.removeAttribute('data-bt-watch-action-counts');
    document.documentElement.classList.remove('bt-show-watch-operator-cards');
    currentContext=null;mountedHref='';themeReveal.cancel();cancelStyleSwitch();motion.cancel();
    generation += 1;
    if(toastTimer)clearTimeout(toastTimer);
    toastTimer=null;
    document.getElementById('bilitube-core-toast')?.remove();
    if (routeController) routeController.abort();
    routeController = null;
    cancelScheduledRender?.();
    disconnectInfiniteObserver();clearDomRefresh();resetSearchDetails();
    preview.destroy(); watch.destroy(); nativeAdapter.restore(); guard.restore(); shell.destroy(); clearPreflight(); document.documentElement.classList.remove('bt-theme-switching','bt-theme-animating','bt-style-switching','bt-hide-ads','bt-glass-mode','bt-density-compact'); document.documentElement.removeAttribute('data-bt-theme'); document.documentElement.removeAttribute('data-bt-motion');
  }
  function csrfToken() {
    const match = String(document.cookie||'').match(/(?:^|;\s*)bili_jct=([^;]+)/);
    try { return match ? decodeURIComponent(match[1]) : ''; }
    catch { return ''; }
  }
  function invalidateWatchLaterState() {
    watchLaterNeedsFresh=true;
    watchLaterReadSeq+=1;
    watchLaterStateLoaded=false;
    watchLaterStatePromise=null;
    watchLaterFeedRead=null;
  }
  function sessionParams(params) {
    return sessionVersion ? {...params,sessionVersion} : params;
  }
  function resetSidebarPreview() {
    sidebarPreview?.close();
    for (const entry of sidebarReads.values()) {
      clearTimeout(entry.expiry);
      entry.controller.abort();
    }
    sidebarReads.clear();
  }
  function validSidebarPage(kind,payload) {
    return payload?.code===0 && Array.isArray(kind==='history' ? payload.data?.list : payload.data?.items);
  }
  async function readSidebarPage(kind,entry) {
    const {signal} = entry.controller;
    const payload = await ApiClient.request(`sidebar-${kind}`,sessionParams({}),{signal});
    if (signal.aborted || validSidebarPage(kind,payload) || (payload?.code===-101 && !csrfToken())) return payload;
    // Extension-origin requests can lack same-site cookies or be rejected
    // with HTTP 412. Retry in the isolated content script, never via postMessage.
    if (syncSession() || location.protocol!=='https:') return null;
    const path = kind==='history' ? '/x/web-interface/history/cursor?type=archive&ps=20' : '/x/polymer/web-dynamic/v1/feed/all?type=video';
    const timer = setTimeout(() => entry.controller.abort(),3500);
    try {
      const response = await fetch('https://api.bilibili.com'+path,{
        credentials:'include',cache:'no-store',redirect:'error',signal,
      });
      if (response.ok) return await response.json();
    } catch {} finally { clearTimeout(timer); }
    return null;
  }
  function loadSidebarVideos(kind) {
    const option = kind==='history' ? 'sidebarHistoryPreview' : kind==='dynamic' ? 'sidebarDynamicPreview' : '';
    if (!option || !settings.enabled || !currentContext || settings[option]===false || sidebarHiddenItems.includes(kind)) return null;
    if (syncSession() || sessionReloadPending) return null;
    // Share in-flight reads and briefly retain only normalized rows in this
    // document. Never publish viewing history through the page bridge.
    const previous = sidebarReads.get(kind);
    if (previous) return previous.promise;
    const entry = {controller:new AbortController()};
    sidebarReads.set(kind,entry);
    entry.promise = readSidebarPage(kind,entry).then(payload => {
      if (sidebarReads.get(kind)!==entry || syncSession()) return null;
      if (!validSidebarPage(kind,payload)) {
        sidebarReads.delete(kind);
        return {code:payload?.code || -1};
      }
      const videos = Data.normalizeSidebarVideos(kind,payload);
      entry.expiry = setTimeout(() => sidebarReads.delete(kind),10000);
      return {code:0,videos};
    }).catch(() => {
      if (sidebarReads.get(kind)===entry) sidebarReads.delete(kind);
      return null;
    });
    return entry.promise;
  }
  function syncSession() {
    const token=csrfToken();
    if(token===watchLaterSession)return false;
    const initialized=watchLaterSession!==null;
    watchLaterSession=token;
    if(!initialized)return false;
    sessionVersion+=1;
    resetSidebarPreview();
    invalidateWatchLaterState();
    watchLaterVideos=[];
    watchLaterBvids.clear();
    watchLaterAids.clear();
    syncWatchLaterButtons();
    bridgeState.user=Data.normalizeAccount({code:-101});
    subscriptions=[];dynamicSubscriptions=[];dynamicItems=[];
    homeVideos=[];homeShelves=homeShelves.filter(shelf=>shelf.key!=='following');
    searchVideos=[];searchUsers=[];searchQueryKey='';
    profiles.clear();archives.clear();spaceRelations.clear();
    ApiClient.invalidateNativeSession?.();
    discardPrimedRead();
    sessionReloadPending=true;
    queueMicrotask(()=>{
      if(sessionReloadPending&&settings.enabled&&currentContext)mount('session-change');
    });
    return true;
  }
  function isCurrentSession(csrf,version) {
    syncSession();
    return watchLaterSession===csrf&&sessionVersion===version;
  }
  function refreshWatchLaterOnResume(revalidate=false) {
    if(!currentContext||!settings.enabled)return;
    syncSession();
    if(sessionReloadPending||!['replace','decorate'].includes(currentContext.strategy))return;
    // Native Bilibili pages can change Watch Later without sending our notification.
    if(revalidate&&watchLaterStateLoaded)invalidateWatchLaterState();
    if(!watchLaterNeedsFresh)return;
    if(currentContext.route==='watchlater'){
      if(watchLaterFeedRead)return;
      setFeedLoading('watchlater');
      rerenderCurrentReplace(false,true);
      requestApi('watchlater',{forceFresh:true});
    }else if(watchLaterSession && (currentContext.strategy==='decorate'||settings.watchLaterQuick!==false)){
      const version=sessionVersion;
      ensureWatchLaterState().then(loaded=>{
        if(loaded&&version===sessionVersion&&settings.enabled)syncWatchLaterButtons();
      });
    }
  }
  function currentVideoData() {
    const video=bridgeState.video;
    if(!video)return null;
    const match=location.pathname.match(/^\/video\/(BV[0-9A-Za-z]+|av\d+)(?:\/|$)/i);
    if(!match)return video;
    const id=match[1];
    if(/^av/i.test(id))return Number(video.aid||0)===Number(id.slice(2))?video:null;
    return String(video.bvid||'')===id?video:null;
  }
  function currentAid() {
    const match=location.pathname.match(/^\/video\/av(\d+)(?:\/|$)/i);
    if(match)return Number(match[1]);
    const video=currentVideoData();
    return video?Number(video.aid||0):0;
  }
  function watchContext() {
    const base = Extract.extractWatch(document,currentVideoData());
    return { ...base, bvid:currentBvid(), aid:currentAid() };
  }
  const callbacks={ readCreator:()=>watchContext().creator, sidebarPreview, canDecorateAuthor:()=>bridgeState.hydrated||!document.querySelector('#app'), loadMore, retryFeed, refreshCurrent, searchFavorites, toggleTheme,toggleVisualStyle,toggleSidebar,openSettings,bindPreview,showToast,beforeRender:()=>{disconnectInfiniteObserver();preview.destroy();},afterReconcile:()=>preview.prune(),followSpace,requestSearchSuggestions,requestSearchDefaultWord,requestSearchTrending,toggleWatchLater,isWatchLater,loadWatchLaterState:()=>!watchLaterStateLoaded&&csrfToken()?ensureWatchLaterState():null,playerAmbient:()=>settings.playerAmbient!==false,playerVfiConfig:()=>({enabled:settings.playerVfi===true,mode:settings.playerVfiMode||'auto',targetFps:Number(settings.playerVfiTargetFps)||60,scale:settings.playerVfiScale||'auto',animeMode:settings.playerVfiAnimeMode===true,showHud:settings.playerVfiHud!==false}),showWatchLaterQuick:()=>settings.watchLaterQuick!==false,showCardAuthor:()=>settings.showCardAuthor!==false,showCardMeta:()=>settings.showCardMeta!==false,openHomeRecommendationsInNewTab:()=>settings.openHomeRecommendationsInNewTab!==false,openWatchRecommendationsInNewTab:()=>settings.openWatchRecommendationsInNewTab===true };

  function mergeUnique(existing, incoming, keyFn) {
    const out = Array.isArray(existing) ? existing.slice() : [];
    const seen = new Set(out.map(keyFn).filter(Boolean));
    let added = 0;
    for (const item of incoming || []) {
      const key = keyFn(item);
      if (!key || seen.has(key)) continue;
      seen.add(key); out.push(item); added += 1;
    }
    return { items:out, added };
  }
  function currentBvid() {
    const match=location.pathname.match(/^\/video\/(BV[0-9A-Za-z]+)(?:\/|$)/i);
    if(match)return match[1];
    const video=currentVideoData();
    return video?String(video.bvid||'').trim():'';
  }
  function feedType(feed) {
    if(feed==='home')return homeCategory()==='all'?'home':['live','anime'].includes(homeCategory())?'home-sections':'home-category';
    return feed==='space'?'space-archives':feed;
  }
  function spaceRelationKind(route) { return route==='space-fans'?'fans':'following'; }
  function spaceRelationKey(mid,kind) { return `${String(mid||'')}:${kind==='fans'?'fans':'following'}`; }
  function setFeedLoading(type) {
    if(type==='home'){homeLoading=true;homeError='';}
    else if(type==='home-category'){homeCategoryLoading=true;homeCategoryError='';}
    else if(type==='home-sections'){homeSectionsLoading=true;homeSectionsError='';}
    else if(type==='search'){searchLoading=true;searchError='';}
    else if(type==='dynamic'){dynamicLoading=true;dynamicError='';}
    else if(type==='watchlater'){watchLaterLoading=true;watchLaterError='';}
    else if(type==='favorites'){favoriteLoading=true;favoriteError='';}
    else if(type==='space-archives'){spaceLoading.set(currentContext.mid,true);spaceError.set(currentContext.mid,'');}
    else if(type==='space-relations'&&currentContext){const key=spaceRelationKey(currentContext.mid,spaceRelationKind(currentContext.route));const current=spaceRelations.get(key)||{items:[],page:0,hasMore:true,error:''};spaceRelations.set(key,{...current,loading:true,error:''});}
  }
  function refreshCurrent() {
    if(!currentContext||currentContext.strategy!=='replace'||refreshPending.size)return;
    const route=currentContext.route, requests=[];
    if(route==='home'){
      const category=homeCategory(),sections=homeSectionKeys(category);
      if(category==='all')requests.push(['home',{page:1}]);
      else if(!['live','anime'].includes(category))requests.push(['home-category',{category}]);
      if(sections.length)requests.push(['home-sections',{sections}]);
    }else if(route.startsWith('search-')&&currentQuery().trim())requests.push(['search',{keyword:currentQuery().trim(),category:searchCategoryForRoute(route),...searchFilters(),page:initialSearchPage()}]);
    else if(route==='dynamic')requests.push(['dynamic',{offset:''}]);
    else if(route==='watchlater')requests.push(['watchlater',{}]);
    else if(route==='favorites')requests.push(['favorites',{mid:currentContext.mid,mediaId:favoriteSelectedId,keyword:favoriteKeyword,page:1}]);
    else if(route==='space-home'||route==='space-upload')requests.push(['space-profile',{mid:currentContext.mid}],['space-archives',{mid:currentContext.mid,page:1}]);
    else if(route==='space-following'||route==='space-fans')requests.push(['space-profile',{mid:currentContext.mid}],['space-relations',{mid:currentContext.mid,kind:spaceRelationKind(route),page:1}]);
    if(!requests.length)return;
    feedRevision+=1;failedRequests.clear();refreshStatus='refreshing';
    disconnectInfiniteObserver();
    for(const [type] of requests){refreshPending.add(type);setFeedLoading(type);}
    renderReplace(currentContext,false);
    for(const [type,params] of requests)requestApi(type,{...params,append:false,forceFresh:true});
    requestApi('account',{forceFresh:true});requestApi('subscriptions',{forceFresh:true});
  }
  function retryFeed(feed) {
    const type=feedType(feed),failed=failedRequests.get(type);
    if(!failed||refreshPending.size||!currentContext||currentContext.strategy!=='replace')return;
    failedRequests.delete(type);setFeedLoading(type);
    renderReplace(currentContext,false);
    requestApi(type,{...failed,forceFresh:true,nativeFirst:false});
  }
  function apiSucceeded(type,payload) {
    if(type==='favorites')return payload?.mediaId?payload.resources?.code===0:payload?.folders?.code===0;
    if(type==='home-sections'){
      const category=homeCategory(),keys=category==='live'?['live']:category==='anime'?['bangumi']:['followed','live','bangumi','popular'];
      return keys.some(key=>payload&&payload[key]&&payload[key].code===0);
    }
    return Boolean(payload&&payload.code===0);
  }
  function loadMoreHome() {
    if (!currentContext || currentContext.route !== 'home' || homeCategory()!=='all' || homeLoading || !homeHasMore) return;
    homeAdvanceAt = window.scrollY || 0;
    homeLoading = true; shell.setLoading();
    requestApi('home',{ page:homePage + 1, append:true });
  }
  function searchCategoryForRoute(route) {
    return route==='search-user'?'user':route==='search-bangumi'?'bangumi':route==='search-media'?'media':route==='search-video'?'video':'all';
  }
  function searchName(value) {
    return String(value||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
  }
  function initialSearchPage(){
    return Number(new URLSearchParams(location.search).get('page')) || 1;
  }
  function searchFilters(){
    const params=new URLSearchParams(location.search),order=params.get('order'),duration=params.get('duration')||'0';
    return {order:['totalrank','click','pubdate','dm','stow','scores'].includes(order)?order:'totalrank',duration:/^[0-4]$/.test(duration)?Number(duration):0};
  }
  function loadMoreSearch() {
    if (!currentContext || !String(currentContext.route||'').startsWith('search-') || searchLoading || !searchHasMore) return;
    const category=searchCategoryForRoute(currentContext.route);
    searchLoading=true; shell.setLoading(); requestApi('search',{keyword:currentQuery(),category,...searchFilters(),page:searchPage+1,append:true});
  }
  function loadMoreDynamic() {
    if (!currentContext || currentContext.route !== 'dynamic' || dynamicLoading || !dynamicHasMore) return;
    dynamicLoading = true; shell.setLoading();
    requestApi('dynamic',{ offset:dynamicOffset, append:true });
  }
  function loadMoreFavorites() {
    if (!currentContext || currentContext.route !== 'favorites' || favoriteLoading || !favoriteHasMore) return;
    favoriteLoading=true; shell.setLoading(); requestApi('favorites',{mid:currentContext.mid,mediaId:favoriteSelectedId,keyword:favoriteKeyword,page:favoritePage+1,append:true});
  }
  function searchFavorites(value) {
    if(!currentContext||currentContext.route!=='favorites'||!favoriteSelectedId)return;
    const keyword=String(value||'').trim();
    if(keyword===favoriteKeyword&&!favoriteError)return;
    favoriteKeyword=keyword;favoriteVideos=[];favoritePage=1;favoriteHasMore=false;favoriteError='';favoriteLoading=true;
    // Ignore any earlier page, refresh, or search response for this folder.
    feedRevision+=1;refreshPending.clear();failedRequests.delete('favorites');refreshStatus='';disconnectInfiniteObserver();
    renderReplace(currentContext,false);
    requestApi('favorites',{mid:currentContext.mid,mediaId:favoriteSelectedId,keyword,page:1,append:false});
  }
  function loadMoreSpace() {
    if (!currentContext || currentContext.route !== 'space-upload') return;
    const mid=currentContext.mid; if(spaceLoading.get(mid)||spaceHasMore.get(mid)===false)return;
    const page=Number(spacePage.get(mid)||1)+1; spaceLoading.set(mid,true); shell.setLoading(); requestApi('space-archives',{mid,page,append:true});
  }
  function loadMoreSpaceRelations() {
    if(!currentContext||!['space-following','space-fans'].includes(currentContext.route))return;
    const mid=currentContext.mid,kind=spaceRelationKind(currentContext.route),key=spaceRelationKey(mid,kind);
    const relation=spaceRelations.get(key)||{items:[],page:0,hasMore:true,loading:false,error:''};
    if(relation.loading||relation.hasMore===false)return;
    const page=Number(relation.page||1)+1;
    spaceRelations.set(key,{...relation,loading:true,error:''});shell.setLoading();
    requestApi('space-relations',{mid,kind,page,append:true,nativeFirst:true});
  }
  function loadMore(feed){
    const type=feedType(feed);
    // An optional home shelf can still be refreshing after the main feed
    // has arrived. It does not own pagination of that feed.
    if((refreshPending.size && (type!=='home'||refreshPending.has('home')))||failedRequests.has(type))return;
    if (feed === 'home') loadMoreHome();
    else if (feed === 'search') loadMoreSearch();
    else if (feed === 'dynamic') loadMoreDynamic();
    else if (feed === 'favorites') loadMoreFavorites();
    else if (feed === 'space') loadMoreSpace();
    else if (feed === 'space-relations') loadMoreSpaceRelations();
  }
  function onHomeScroll() {
    if (window.scrollY > homeAdvanceAt) setupInfiniteLoading();
  }
  function earlyHomeLoading() {
    return settings.homeEarlyPagination!==false && !document.hidden && !window.navigator?.connection?.saveData;
  }
  function setupInfiniteLoading() {
    disconnectInfiniteObserver();
    const root = shell.getRoot();
    const target = root && root.querySelector('[data-bt-feed]');
    if (!target || target.dataset.btManual==='true' || target.dataset.btLoading==='true' || target.dataset.btHasMore==='false' || typeof IntersectionObserver !== 'function') return;
    // Expand the existing observer once the reader scrolls down. Do not
    // request another page ahead on initial paint or after a short batch.
    if (target.dataset.btFeed==='home' && document.hidden) return;
    const early = target.dataset.btFeed==='home' && earlyHomeLoading();
    const ahead = early && window.scrollY > homeAdvanceAt;
    if (early && !ahead) addEventListener('scroll',onHomeScroll,{passive:true});
    const margin = ahead ? Math.max(1500, Math.min(2600, Math.round(window.innerHeight * 2))) : 900;
    const observer = new IntersectionObserver((entries) => {
      if (infiniteObserver!==observer || !target.isConnected || !entries.some(entry => entry.isIntersecting)) return;
      loadMore(target.dataset.btFeed);
    }, { root:null, rootMargin:margin+'px 0px', threshold:0.01 });
    infiniteObserver=observer;
    observer.observe(target);
  }
  function armInfiniteLoading() { queueMicrotask(setupInfiniteLoading); }

  // Start only the first visible feed read while the native document finishes
  // loading. The mount can consume the response without starting another read.
  function primeInitialRead(context) {
    if(!settings.enabled||context.strategy!=='replace')return;
    syncSession();
    const href=Policy.navigationIdentity(location);
    let type='',params=null;
    if(context.route==='home'){
      const category=homeCategory();
      if(category==='all'){type='home';params={page:1,append:false,nativeFirst:true};}
      else if(category==='live'||category==='anime'){
        type='home-sections';params={sections:[category==='live'?'live':'bangumi']};
      }else {type='home-category';params={category};}
    }else if(String(context.route).startsWith('search-')&&currentQuery().trim()){
      type='search';params={keyword:currentQuery().trim(),category:searchCategoryForRoute(context.route),...searchFilters(),page:initialSearchPage(),append:false,nativeFirst:true};
    }else if(context.route==='dynamic'){
      type='dynamic';params={offset:'',append:false,nativeFirst:true};
    }else if(context.route==='watchlater'){
      type='watchlater';params={nativeFirst:true};
    }else if(context.route==='favorites'){
      type='favorites';params={mid:context.mid,mediaId:new URLSearchParams(location.search).get('fid')||'',keyword:'',page:1,append:false};
    }else if(context.route==='space-home'||context.route==='space-upload'){
      type='space-archives';params={mid:context.mid,page:1,append:false,nativeFirst:true};
    }else if(context.route==='space-following'||context.route==='space-fans'){
      type='space-relations';params={mid:context.mid,kind:spaceRelationKind(context.route),page:1,append:false,nativeFirst:true};
    }
    if(!type||type==='home-sections'&&settings[homeSectionSettings[params.sections[0]]]===false)return;
    const controller=new AbortController();
    const promise=ApiClient.request(type,sessionParams(params),{signal:controller.signal}).catch(()=>null);
    const onPageHide=()=>discardPrimedRead();
    addEventListener('pagehide',onPageHide,{once:true});
    primedRead={href,signature:JSON.stringify([type,params]),controller,promise,
      cleanup:()=>removeEventListener('pagehide',onPageHide),started:Date.now()};
    post('state');
  }
  function discardPrimedRead(){
    if(!primedRead)return;
    primedRead.cleanup();primedRead.controller.abort();primedRead=null;
  }
  function takePrimedRead(type,params,signal){
    if(!primedRead)return null;
    if(primedRead.href!==Policy.navigationIdentity(location)){discardPrimedRead();return null;}
    if(primedRead.signature!==JSON.stringify([type,params]))return null;
    const read=primedRead;primedRead=null;read.cleanup();
    const abort=()=>read.controller.abort();
    if(signal){if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});}
    return read.promise.then(payload=>{
      if(signal&&signal.aborted)return null;
      const succeeded=apiSucceeded(type,payload);
      const needsLogin=type==='dynamic'&&payload?.code===-101;
      if((succeeded||needsLogin)&&Date.now()-read.started<10000)return payload;
      return ApiClient.request(type,sessionParams(params),{signal});
    }).finally(()=>{if(signal)signal.removeEventListener('abort',abort);});
  }

  function requestApi(type,params={}) {
    const task=fetchAndApplyApi(type,params);
    if(type==='watchlater'){
      watchLaterFeedRead=task;
      const clear=()=>{if(watchLaterFeedRead===task)watchLaterFeedRead=null;};
      task.then(clear,clear);
    }
    return task;
  }

  async function fetchAndApplyApi(type, params) {
    if(type==='subscriptions'&&settings.showSubscriptions===false)return;
    const sessionRead=sessionReads.has(type);
    if(sessionRead)syncSession();
    const requestSessionVersion=sessionVersion;
    const requestSessionToken=sessionRead?watchLaterSession:null;
    const requestGeneration = generation;
    const requestRevision = feedRevision;
    if(type==='watchlater'&&watchLaterNeedsFresh)params={...params,forceFresh:true};
    const watchLaterSeq = type==='watchlater'?++watchLaterReadSeq:0;
    const watchLaterToken = type==='watchlater'?watchLaterSession:null;
    const requestHref = Policy.navigationIdentity(location);
    const key = type === 'space-profile' ? `${type}:${params.mid || ''}`
      : type === 'space-archives' ? `${type}:${params.mid || ''}:${params.page || 1}`
      : type === 'space-relations' ? `${type}:${params.mid || ''}:${params.kind || 'following'}:${params.page || 1}`
      : type === 'home' ? `${type}:${params.page || 1}`
      : type === 'home-category' ? `${type}:${params.category || ''}`
      : type === 'search' ? `${type}:${params.category || 'all'}:${params.keyword || ''}:${params.page || 1}:${params.order||'totalrank'}:${params.duration||0}`
      : type === 'dynamic' ? `${type}:${params.offset || 'first'}`
      : type === 'favorites' ? `${type}:${params.mid || ''}:${params.mediaId || ''}:${params.page || 1}:${encodeURIComponent(params.keyword || '')}`
      : type;
    const seq=(apiSeq.get(key)||0)+1; apiSeq.set(key,seq);
    let payload, pageAccountTrusted=false;
    const signal=routeController&&routeController.signal;
    try {
      payload=await (takePrimedRead(type,params,signal)||ApiClient.request(type,sessionRead?sessionParams(params):params,{
        signal,reuseHomeCovers:type==='home'&&settings.homeReuseCovers!==false,
      }));
      if(type==='watchlater'&&requestGeneration===generation&&(!signal||!signal.aborted)&&watchLaterToken===csrfToken())payload=await fallbackWatchLaterRead(payload);
      if(type==='account'&&hasBridge&&requestSessionToken&&requestSessionToken===csrfToken()&&
         requestGeneration===generation&&(!signal||!signal.aborted)&&!Data.normalizeAccount(payload)?.isLogin){
        const sameSite=await bridgeWrite({action:'account-read'});
        if(sameSite&&(sameSite.code===-101||sameSite.code===0&&typeof sameSite.data?.isLogin==='boolean'&&
           (!sameSite.data.isLogin||sameSite.data.mid))){
          payload=sameSite;pageAccountTrusted=true;
        }
      }
    } catch { payload=null; }
    const pageSpecific=type!=='account'&&type!=='subscriptions';
    if (requestGeneration!==generation || pageSpecific&&requestHref!==Policy.navigationIdentity(location) || apiSeq.get(key)!==seq || feedTypes.has(type)&&requestRevision!==feedRevision) return;
    if(sessionRead){
      syncSession();
      if(requestSessionVersion!==sessionVersion)return;
    }
    if(type==='watchlater'&&watchLaterSeq!==watchLaterReadSeq)return;
    if(feedTypes.has(type)){
      if(apiSucceeded(type,payload))failedRequests.delete(type);
      else failedRequests.set(type,params);
      if(refreshPending.delete(type)&&!refreshPending.size)refreshStatus=failedRequests.size?'failed':'updated';
      else if(refreshStatus==='failed'&&!refreshPending.size&&!failedRequests.size)refreshStatus='updated';
    }

    if (type==='account') {
      const account=Data.normalizeAccount(payload);
      // The worker may lack the same-site cookies still available to the page.
      if(account&&(account.isLogin||pageAccountTrusted||!csrfToken())) bridgeState.user=account;
      if(account&&account.isLogin&&currentContext&&currentContext.strategy==='replace'&&currentContext.route!=='watchlater'&&settings.watchLaterQuick!==false&&!watchLaterStateLoaded){
        ensureWatchLaterState().then(loaded=>{
          if(!loaded||requestGeneration!==generation||requestHref!==Policy.navigationIdentity(location))return;
          syncWatchLaterButtons();
        }).catch(()=>{});
      }
    }
    else if (type==='home') {
      homeLoading=false;
      if (!payload||payload.code!==0) { homeError=T('feed_load_error','内容读取失败，请重试'); }
      else {
        homeError='';
        const list=Data.normalizeHome(payload);
        if(!params.append && settings.homeReuseCovers!==false) Extract.reuseHomeCovers(list,document);
        if(params.append){
          const merged=mergeUnique(homeVideos,list,item=>item.bvid||item.href);
          if(earlyHomeLoading()){
            // Start only the first row at low priority even beyond the
            // browser's lazy-loading distance. Skip duplicates already shown.
            for(const item of merged.items.slice(homeVideos.length,homeVideos.length+3))item.imagePriority='ahead';
          }
          homeVideos=merged.items;
          homePage=Math.max(homePage,Number(params.page||homePage));
          homeHasMore=homePage<50&&merged.added>0;
        }
        else {homeVideos=list;homeAdvanceAt=0;homePage=Math.max(1,Number(params.page||1));homeHasMore=list.length>0;}
      }
    }
    else if (type==='home-category') {
      homeCategoryLoading=false;
      if (!payload || payload.code!==0) {
        homeCategoryError=T('home_category_unavailable','该分类暂时无法读取');
        // Keep the old recommendation-based fallback, but only pay for it
        // when the category endpoint fails and no recommendations are held.
        if(!homeVideos.length)requestApi('home',{page:1,append:false,nativeFirst:true});
      }
      else { homeCategoryVideos=Data.normalizeHomeCategory(payload,params.category); homeCategoryError=''; }
    }
    else if (type==='home-sections') {
      homeSectionsLoading=false;
      homeSectionsError=apiSucceeded(type,payload)?'':T('feed_load_error','内容读取失败，请重试');
      const followed=Data.normalizeFollowedVideoShelf(payload&&payload.followed).slice(0,12);
      const live=Data.normalizeLiveShelf(payload&&payload.live).slice(0,12);
      const bangumi=Data.normalizeBangumiShelf(payload&&payload.bangumi).slice(0,12);
      const popular=Data.normalizePopularShelf(payload&&payload.popular).slice(0,12);
      const previousShelves=homeShelves;
      homeShelves=[
        { key:'following', title:T('following_shelf','来自你的关注'), href:'https://t.bilibili.com/', items:followed },
        { key:'live', title:T('live_now','正在直播'), href:'https://live.bilibili.com/', items:live },
        { key:'bangumi', title:T('recent_anime','番剧 · 最近更新'), href:'https://www.bilibili.com/anime/', items:bangumi },
        { key:'popular', title:T('popular','热门'), href:'https://www.bilibili.com/v/popular/all/', items:popular },
      ].map(section=>{
        const source=section.key==='following'?'followed':section.key;
        return payload&&payload[source]&&payload[source].code===0?section:previousShelves.find(old=>old.key===section.key)||section;
      }).filter(section=>section.items.length);
    }
    else if (type==='search') {
      searchLoading=false;
      const previousResultCount=searchVideos.length+searchUsers.length;
      const category=String(params.category||'all');
      const firstAll=category==='all'&&!params.append&&Number(params.page||1)===1;
      const name=firstAll?searchName(params.keyword):'';
      if(!payload || payload.code!==0){searchError=T('feed_load_error','内容读取失败，请重试');}
      else {
        let results=[]; let users=[];
        if(category==='all'){
          const normalized=Data.normalizeSearchAll(payload);
          results=normalized.videos; users=normalized.users;
          const exact=name&&users.find(user=>searchName(user.name)===name);
          if(exact&&exact!==users[0])users=[exact,...users.filter(user=>user!==exact)];
          if(firstAll&&!users.length&&searchUsers[0]&&results.some(video=>video.authorHref===searchUsers[0].href))users=searchUsers;
        } else if(category==='user') users=Data.normalizeSearchUsers(payload);
        else if(category==='bangumi'||category==='media') results=Data.normalizeSearchMedia(payload,category);
        else results=Data.normalizeSearch(payload);
        if(params.append){
          if(results.length){const merged=mergeUnique(searchVideos,results,item=>item.bvid||item.href);searchVideos=merged.items;}
          if(category==='user'&&users.length){const mergedUsers=mergeUnique(searchUsers,users,item=>item.mid||item.href);searchUsers=mergedUsers.items;}
        } else {searchVideos=results;searchUsers=users;}
        searchError=''; searchPage=params.append?Math.max(searchPage,Number(params.page||1)):Math.max(1,Number(params.page||1));
        const pageData=payload.data||{}; const totalPages=Number(pageData.numPages||pageData.num_pages||pageData.num_pages_by_type&&pageData.num_pages_by_type.video||0);
        const resultCount=category==='user'?users.length:results.length;
        const added=!params.append||searchVideos.length+searchUsers.length>previousResultCount;
        searchHasMore=added&&searchPage<50&&(totalPages?searchPage<totalPages:resultCount>0);
      }
      // Complete a partial All response without holding up its available results.
      const hasExactCreator=name&&searchUsers.some(user=>searchName(user.name)===name);
      const needsCreator=name&&!hasExactCreator&&(!searchVideos.length||searchVideos.some(video=>searchName(video.author)===name));
      const uploads=firstAll?searchUsers[0]?.uploads:null;
      const firstPageVideos=searchVideos;
      const needsVideos=!searchError&&uploads?.length&&firstPageVideos.every(video=>uploads.some(upload=>upload.bvid===video.bvid));
      if(needsCreator||needsVideos){
        const fallbackCategory=needsCreator?'user':'video';
        ApiClient.request('search',sessionParams({keyword:params.keyword,category:fallbackCategory,page:1}),{signal}).then(fallback=>{
          if(requestGeneration!==generation||requestRevision!==feedRevision||requestHref!==Policy.navigationIdentity(location)||apiSeq.get(key)!==seq)return;
          syncSession();
          if(requestSessionVersion!==sessionVersion)return;
          if(needsCreator){
            const match=Data.normalizeSearchUsers(fallback,{includeUploads:true}).find(user=>searchName(user.name)===name);
            if(!match)return;
            searchUsers=[match,...searchUsers.filter(user=>user.mid!==match.mid)];
          }else{
            const videos=Data.normalizeSearch(fallback);
            if(!videos.length||searchPage!==1||searchVideos!==firstPageVideos)return;
            searchVideos=mergeUnique(firstPageVideos,videos,item=>item.bvid||item.href).items;
            const pages=Number(fallback.data.numPages||fallback.data.num_pages||0);
            searchHasMore=!pages||pages>1;
          }
          rerenderCurrentReplace(false,true);
        }).catch(()=>{});
      }
    }
    else if (type==='subscriptions') subscriptions=Data.normalizeSubscriptions(payload);
    else if (type==='dynamic') {
      dynamicLoading=false;
      if(!payload || payload.code!==0){dynamicError=payload&&payload.code===-101?T('dynamic_login_error','请先登录 Bilibili 后再查看动态'):T('dynamic_load_error','动态读取失败');}
      else {
        const list=Data.normalizeDynamic(payload);const merged=params.append?mergeUnique(dynamicItems,list,item=>item.id||item.video&&item.video.bvid||`${item.author}|${item.time}|${item.text}`):{items:list,added:list.length};dynamicItems=merged.items;dynamicSubscriptions=Data.normalizeDynamicSubscriptions(dynamicItems);dynamicError='';
        dynamicOffset=String(payload.data&&payload.data.offset||'');dynamicHasMore=Boolean(payload.data&&payload.data.has_more)&&list.length>0&&merged.added>0&&Boolean(dynamicOffset)&&dynamicOffset!==params.offset;
      }
    }
    else if (type==='watchlater') {
      watchLaterLoading=false;
      watchLaterError=payload&&payload.code===0?'':payload&&payload.code===-101?T('watchlater_login_error','请先登录 Bilibili 后再查看稍后再看'):T('watchlater_load_error','稍后再看读取失败，可打开 B站原页面重试');
      if(payload&&payload.code===0)ingestWatchLater(payload);
    }
    else if (type==='space-profile') {
      const mid=String(params.mid||''); const profile=Data.normalizeSpaceProfile(payload,mid);
      if(profile){profiles.set(mid,profile);const existing=archives.get(mid)||[];if(existing.length)archives.set(mid,existing.map(item=>({...item,author:item.author||profile.name,avatar:item.avatar||profile.avatar,authorHref:item.authorHref||profile.href})));}
    } else if (type==='space-archives') {
      const mid=String(params.mid||''); spaceLoading.set(mid,false);
      if(!payload || payload.code!==0){spaceError.set(mid,T('feed_load_error','内容读取失败，请重试'));}
      else {
        const list=Data.normalizeSpaceArchives(payload,mid,profiles.get(mid)||{}); const current=archives.get(mid)||[]; const merged=params.append?mergeUnique(current,list,item=>item.bvid||item.href):{items:list,added:list.length}; archives.set(mid,merged.items); spaceError.set(mid,'');
        const page=Math.max(1,Number(params.page||1)); spacePage.set(mid,page); const count=Number(payload.data&&payload.data.page&&payload.data.page.count||0); spaceHasMore.set(mid,page<100&&merged.added>0&&(count?page*30<count:list.length>=30));
      }
    } else if (type==='space-relations') {
      const mid=String(params.mid||''),kind=params.kind==='fans'?'fans':'following',key=spaceRelationKey(mid,kind),current=spaceRelations.get(key)||{items:[],page:0,hasMore:true,loading:false,error:''};
      const page=Math.max(1,Number(params.page||1));
      if(!payload||payload.code!==0){
        const isPrivate=payload&&((kind==='fans'&&payload.code===22118)||(kind==='following'&&payload.code===22115));
        const message=payload&&payload.code===-101?T('relations_login_error','请先登录 Bilibili 后再查看列表'):isPrivate?T('relations_private_error','该用户的关注或粉丝列表不可见'):T('relations_load_error','列表读取失败，请稍后重试');
        spaceRelations.set(key,{...current,loading:false,error:message});
      }else{
        const normalized=Data.normalizeSpaceRelations(payload,kind,page)||{items:[],total:0};
        const merged=params.append?mergeUnique(current.items,normalized.items,item=>item.mid):{items:normalized.items,added:normalized.items.length};
        const hasTotal=payload.data&&payload.data.total!=null&&Number.isFinite(Number(payload.data.total));
        const hasMore=page<200&&merged.added>0&&(hasTotal?page*50<Number(payload.data.total):normalized.items.length>=50);
        spaceRelations.set(key,{kind,items:merged.items,total:normalized.total,page,hasMore,loading:false,error:''});
      }
    } else if (type==='favorites') {
      favoriteLoading=false;
      if(payload?.folders?.code===0)favoriteFolders=Data.normalizeFavoriteFolders(payload.folders);
      if(payload?.mediaId||payload?.folders?.code===0)favoriteSelectedId=String(payload.mediaId||'');
      if(!apiSucceeded(type,payload)){favoriteError=T('favorites_load_error','收藏夹读取失败');}
      else { const list=Data.normalizeFavoriteResources(payload.resources); const merged=params.append?mergeUnique(favoriteVideos,list,item=>item.bvid||item.href):{items:list,added:list.length}; favoriteVideos=merged.items; favoritePage=Math.max(1,Number(payload.page||params.page||1)); favoriteHasMore=favoritePage<100&&Boolean(payload.hasMore)&&merged.added>0; favoriteError=''; }
    }
    if (!currentContext) return;
    if (type==='account') {
      if(currentContext.strategy==='decorate') watch.updateChrome(chromeData());
      else if(currentContext.strategy==='replace'){shell.updateChrome(chromeData());if(String(currentContext.route||'').startsWith('space-'))rerenderCurrentReplace();}
      else if(currentContext.strategy==='adapt') nativeAdapter.updateChrome(chromeData(),callbacks);
    }
    if(type==='subscriptions')updateSidebarChrome();
    else if(currentContext.strategy==='replace'&&type!=='account'){
      if(type==='dynamic')updateSidebarChrome();
      const immediate=type==='home'||type==='home-category'||type==='dynamic'||
        !params.append&&['search','watchlater','favorites','space-archives','space-relations'].includes(type)||
        type==='home-sections'&&homeCategory()!=='all';
      rerenderCurrentReplace(params.append===true,immediate);
    }
  }

  function visibleHomeShelves(category = 'all') {
    category = String(category || 'all');
    return homeShelves.filter(section => {
      if (category !== 'all') {
        const shelfCategory = category === 'anime' ? 'bangumi' : category;
        if (section.key !== shelfCategory) return false;
      }
      if(section.key==='following')return settings.homeFollowedShelf!==false;
      if(section.key==='live')return settings.homeLiveShelf!==false;
      if(section.key==='bangumi')return settings.homeBangumiShelf!==false;
      if(section.key==='popular')return settings.homePopularShelf!==false;
      return true;
    });
  }
  function homeSectionKeys(category = 'all') {
    const candidates = category==='all' ? ['followed','live','bangumi','popular']
      : category==='live' ? ['live'] : category==='anime' ? ['bangumi'] : [];
    return candidates.filter(key => settings[homeSectionSettings[key]]!==false);
  }
  function homeCategory() {
    const value = new URLSearchParams(location.search).get('bilitube_category') || 'all';
    return ['all','live','anime','knowledge','tech','game','music','film'].includes(value) ? value : 'all';
  }
  function homeCategoryMatches(item, category) {
    if (category === 'all') return true;
    if (category === 'live' || category === 'anime') return false;
    const key = String(item && item.categoryKey || Data.homeCategoryKey(item && item.category, item && (item.tid || item.type_id)) || '');
    return key === category;
  }
  function homeRenderItems(category) {
    if (category === 'live' || category === 'anime') return [];
    if (category !== 'all' && homeCategoryVideos.length) return homeCategoryVideos;
    const source = homeVideos.length ? homeVideos : homeError ? Extract.extractSearchCards(document) : [];
    return source.filter(item => homeCategoryMatches(item, category));
  }
  function renderReplace(context, requestData=true, append=false) {
    const base={...chromeData(),append,refreshing:refreshPending.size>0,refreshStatus};
    if(context.route==='home') {
      const category=homeCategory();
      const categoryFromApi=!['all','live','anime'].includes(category);
      const shelfCategory=['live','anime'].includes(category);
      const sections=homeSectionKeys(category);
      if(requestData){
        homeError='';homeSectionsError='';homeLoading=category==='all';homeSectionsLoading=sections.length>0;
        if(homeCategoryKey!==category){homeCategoryVideos=[];homeCategoryError='';homeCategoryKey=category;}
        if(categoryFromApi)homeCategoryLoading=true;
      }
      const homeData={...base,category,videos:homeRenderItems(category),shelves:visibleHomeShelves(),loading:categoryFromApi?homeCategoryLoading:shelfCategory?homeSectionsLoading:homeLoading,hasMore:category==='all'?homeHasMore:false,error:categoryFromApi?homeCategoryError:shelfCategory?homeSectionsError:homeError};
      if(category!=='all')homeData.shelves=visibleHomeShelves(category);
      shell.render('home',homeData);
      armInfiniteLoading();
      if(requestData){
        if(category==='all'){homePage=1;homeHasMore=true;requestApi('home',{page:1,append:false,nativeFirst:true});}
        if(sections.length)requestApi('home-sections',{sections});
        if(categoryFromApi)requestApi('home-category',{category});
        requestApi('subscriptions');
      } return;
    }
    if(String(context.route||'').startsWith('search-')) {
      const query=currentQuery().trim();const hasQuery=Boolean(query);const category=searchCategoryForRoute(context.route);const filters=searchFilters();const page=initialSearchPage();const queryKey=JSON.stringify([query,filters,page]);
      if(requestData&&(searchQueryKey!==queryKey||searchCategoryKey!==category)){searchQueryKey=queryKey;searchCategoryKey=category;searchVideos=[];searchUsers=[];searchPage=page;searchHasMore=hasQuery;searchError='';}
      if(!hasQuery){searchVideos=[];searchUsers=[];searchPage=1;searchHasMore=false;searchError='';}
      if(requestData)searchLoading=hasQuery;
      const fallback=hasQuery&&page===1&&searchError&&!searchVideos.length&&(category==='all'||category==='video')?Extract.extractSearchCards(document):[];const results=searchVideos.length?searchVideos:fallback;
      shell.render(context.route,{...base,query,category,filters,results,users:searchUsers,videos:results,loading:hasQuery&&searchLoading,hasMore:hasQuery&&searchHasMore,error:searchError});
      if(hasQuery)observeSearchDetails();
      if(hasQuery)armInfiniteLoading();
      if(requestData&&hasQuery){searchLoading=true;requestApi('search',{keyword:query,category,...filters,page,append:false,nativeFirst:true});if(page===1&&(category==='all'||category==='video'))scheduleDomRefresh(context,[700]);requestApi('subscriptions');}return;
    }
    if(context.route==='dynamic') {
      const dynamicMode = new URLSearchParams(location.search).get('bilitube_dynamic') || 'all';
      if(requestData){dynamicLoading=true;dynamicError='';}
      shell.render('dynamic',{...base,items:dynamicItems,mode:dynamicMode,loading:dynamicLoading,hasMore:dynamicHasMore,error:dynamicError});
      armInfiniteLoading();
      if(requestData){dynamicOffset='';dynamicHasMore=true;dynamicError='';dynamicLoading=true;dynamicSubscriptions=[];requestApi('dynamic',{offset:'',append:false,nativeFirst:true});requestApi('subscriptions');} return;
    }
    if(context.route==='watchlater') {
      if(requestData){watchLaterLoading=true;watchLaterError='';}
      shell.render('watchlater',{...base,videos:watchLaterVideos,loading:watchLaterLoading,error:watchLaterError});
      if(requestData){requestApi('watchlater',{nativeFirst:true});requestApi('subscriptions');} return;
    }
    if(context.route==='favorites') {
      if(requestData){favoriteSelectedId=new URLSearchParams(location.search).get('fid')||'';favoriteFolders=[];favoriteVideos=[];favoritePage=1;favoriteHasMore=true;favoriteError='';favoriteKeyword='';favoriteLoading=true;}
      const selectedFolder=favoriteFolders.find(folder=>String(folder.id)===String(favoriteSelectedId))||null;
      shell.render('favorites',{...base,mid:context.mid,folders:favoriteFolders,videos:favoriteVideos,selectedId:favoriteSelectedId,selectedFolder,searchKeyword:favoriteKeyword,loading:favoriteLoading,hasMore:favoriteHasMore,error:favoriteError}); armInfiniteLoading();
      if(requestData){favoriteLoading=true;favoritePage=1;favoriteHasMore=true;requestApi('favorites',{mid:context.mid,mediaId:favoriteSelectedId,keyword:favoriteKeyword,page:1,append:false});requestApi('subscriptions');} return;
    }
    if(context.route==='space-home'||context.route==='space-upload') {
      const mid=context.mid;if(requestData)spaceLoading.set(mid,true); const profile=profiles.get(mid)||null; const apiVideos=archives.get(mid)||[]; const videos=apiVideos.length?apiVideos:spaceError.get(mid)?Extract.extractSearchCards(document):[];
      shell.render(context.route,{...base,mid,profile,videos,loading:Boolean(spaceLoading.get(mid)),hasMore:spaceHasMore.get(mid)!==false,error:spaceError.get(mid)||''}); if(context.route==='space-upload')armInfiniteLoading();
      if(requestData){spacePage.set(mid,1);spaceHasMore.set(mid,true);spaceLoading.set(mid,true);spaceError.set(mid,'');requestApi('space-profile',{mid});requestApi('space-archives',{mid,page:1,append:false,nativeFirst:true});requestApi('subscriptions');scheduleDomRefresh(context,[900]);}
      return;
    }
    if(context.route==='space-following'||context.route==='space-fans') {
      const mid=context.mid,kind=spaceRelationKind(context.route),key=spaceRelationKey(mid,kind),profile=profiles.get(mid)||null;
      let relation=spaceRelations.get(key)||{kind,items:[],total:0,page:0,hasMore:true,loading:false,error:''};
      if(requestData){relation={...relation,loading:true,error:''};spaceRelations.set(key,relation);}
      shell.render(context.route,{...base,mid,profile,connections:relation,items:relation.items,loading:Boolean(relation.loading),hasMore:relation.hasMore!==false,error:relation.error||''});armInfiniteLoading();
      if(requestData){requestApi('space-profile',{mid});requestApi('space-relations',{mid,kind,page:1,append:false,nativeFirst:true});requestApi('subscriptions');}
    }
  }

  function scheduleDomRefresh(context,delays) {
    const href=Policy.navigationIdentity(location),myGeneration=generation;
    for(const delay of delays){
      const timer=setTimeout(()=>{
        domRefreshTimers.delete(timer);
        if(myGeneration!==generation || href!==Policy.navigationIdentity(location))return;
        if(context.route==='search-video'||context.route==='search-all') {
          if(searchError&&!searchVideos.length){const videos=Extract.extractSearchCards(document); if(videos.length){shell.render(context.route,{...chromeData(),query:currentQuery(),category:searchCategoryForRoute(context.route),filters:searchFilters(),results:videos,users:searchUsers,videos,loading:searchLoading,hasMore:searchHasMore,error:searchError});observeSearchDetails();}}
        } else if(context.route==='space-home'||context.route==='space-upload') {
          if((archives.get(context.mid)||[]).length||!spaceError.get(context.mid))return;
          const fallback=Extract.extractSearchCards(document);if(!fallback.length)return;
          shell.render(context.route,{...chromeData(),mid:context.mid,profile:profiles.get(context.mid)||null,videos:fallback,loading:Boolean(spaceLoading.get(context.mid)),hasMore:spaceHasMore.get(context.mid)!==false,error:spaceError.get(context.mid)||''});
        }
      },delay);
      domRefreshTimers.add(timer);
    }
  }
  function isVerificationPage() {
    return document.body?.classList?.contains('risk-captcha-adapt') === true;
  }
  function mount(reason='route') {
    if(!bootStarted||!document.body)return;
    const resolved=Policy.resolve(location);
    const nextContext=resolved.strategy!=='passthrough'&&isVerificationPage()
      ? {route:'verification',strategy:'adapt'} : resolved;
    if(primedRead&&(!settings.enabled||nextContext.strategy!=='replace'||primedRead.href!==Policy.navigationIdentity(location)))discardPrimedRead();
    if(reason==='bridge-navigation'&&mountedHref===Policy.navigationIdentity(location)&&currentContext?.route===nextContext.route){
      refreshWatchLaterOnResume();
      if(currentContext&&currentContext.strategy==='decorate'){currentContext=nextContext;watch.updateContext(watchContext());watch.updateChrome(chromeData());}
      else if(currentContext&&currentContext.strategy==='replace')shell.updateChrome(chromeData());
      else if(currentContext&&currentContext.strategy==='adapt')nativeAdapter.updateChrome(chromeData(),callbacks);
      return;
    }
    resetSidebarPreview();
    // Bilibili swaps video routes inside its mounted Vue app. Keep the native
    // player decoration and its DOM observers alive while that patch runs;
    // tearing them down here can leave the next player outside our layout.
    if(reason==='bridge-navigation'&&currentContext&&currentContext.route==='watch'&&nextContext.route==='watch'){
      mountedHref=Policy.navigationIdentity(location);currentContext=nextContext;
      refreshWatchLaterOnResume();
      watch.updateContext(watchContext());watch.updateChrome(chromeData());return;
    }
    mountedHref=Policy.navigationIdentity(location);
    if(settings.enabled&&nextContext.strategy!=='passthrough')syncSession();
    sessionReloadPending=false;
    clearDomRefresh();
    cancelScheduledRender?.();
    generation+=1;resetSearchDetails(); apiSeq.clear(); refreshPending.clear();failedRequests.clear();refreshStatus=''; const myGeneration=generation;
    if(routeController)routeController.abort(); routeController=new AbortController();
    const previousMid=currentContext?.mid;
    if(previousMid && previousMid!==nextContext.mid){
      for(const entries of [profiles,archives,spacePage,spaceHasMore,spaceLoading,spaceError])entries.delete(previousMid);
      for(const kind of ['following','fans'])spaceRelations.delete(spaceRelationKey(previousMid,kind));
    }
    currentContext=nextContext;
    try {
      if(!settings.enabled||currentContext.strategy==='passthrough'){restoreNativePage();return;}
      applyThemeOnly();
      syncCommentPreferences();
      const theme=effectiveTheme();
      if(currentContext.strategy==='adapt') {
        preview.destroy();watch.destroy();guard.restore();disconnectInfiniteObserver();shell.destroy();clearPreflight();
        nativeAdapter.mount(chromeData(),callbacks,theme,currentContext);
        if(!Policy.nativeProfile(currentContext.route).compact){post('state-only');requestApi('account');}
        return;
      }
      nativeAdapter.restore();
      if(currentContext.strategy==='decorate') {
        preview.destroy();guard.restore();shell.destroy();disconnectInfiniteObserver();clearPreflight();
        watch.mount(watchContext(),callbacks,theme,chromeData());post('state-only');requestApi('account');
        if(watchLaterSession)ensureWatchLaterState().then(()=>{if(myGeneration===generation&&currentContext&&currentContext.strategy==='decorate')watch.updateContext(watchContext());}).catch(()=>{});
        return;
      }
      watch.destroy();
      const root=shell.ensure(chromeData(),callbacks);guard.hide(root);shell.setCollapsed(settings.sidebarCollapsed,{instant:true});shell.updateChrome(chromeData());shell.updateTheme(theme);renderReplace(currentContext);if(primedRead)discardPrimedRead();requestApi('account');
      if(myGeneration===generation)document.documentElement.classList.add('bilitube-core-preflight');
      post('state');
    } catch(error) { restoreNativePage(); console.warn('[BiliTube] Core mount failed; restored native Bilibili.',error); }
  }
  function rerenderCurrentReplace(append=false,immediate=false) {
    const root=shell.getRoot();
    if(!currentContext||currentContext.strategy!=='replace'||!root)return;
    if(cancelScheduledRender){
      rerenderAppend=rerenderAppend&&append;
      if(!immediate)return;
      cancelScheduledRender();
    }else rerenderAppend=append;
    const render=()=>{
      cancelScheduledRender=null;
      if(!currentContext||currentContext.strategy!=='replace'||!shell.getRoot())return;
      renderReplace(currentContext,false,rerenderAppend);
    };
    // Render the main feed promptly so its covers can start loading.
    if(immediate||currentContext.route==='home'&&root.querySelector('.bt-skeleton-grid'))render();
    else if(settings.fastFeedUpdates!==false && !document.hidden && typeof requestAnimationFrame==='function'){
      const frame=requestAnimationFrame(render);
      cancelScheduledRender=()=>{cancelAnimationFrame(frame);cancelScheduledRender=null;};
    }else{
      const timer=setTimeout(render,60);
      cancelScheduledRender=()=>{clearTimeout(timer);cancelScheduledRender=null;};
    }
  }
  function onBridgeMessage(event) {
    if(event.source!==window||!event.data||event.data.source!==BRIDGE)return;
    const {type,payload}=event.data;
    if(!bootStarted){
      if(type==='navigation'&&primedRead&&primedRead.href!==Policy.navigationIdentity(location))discardPrimedRead();
      return;
    }
    if(type==='write-result'&&payload&&payload.id){const done=bridgeWritePending.get(String(payload.id));if(done)done(payload.result);return;}
    if(type==='navigation') {
      if(payload&&typeof payload.hydrated==='boolean')bridgeState.hydrated=payload.hydrated;
      if(!sessionVersion&&payload?.user)bridgeState.user=payload.user;
      if(payload&&payload.video)bridgeState.video=payload.video;
      queueMicrotask(()=>mount('bridge-navigation'));return;
    }
    if(type==='state') {
      if(payload)bridgeState={...bridgeState,user:!sessionVersion&&payload.user||bridgeState.user,video:payload.video||null,hydrated:typeof payload.hydrated==='boolean'?payload.hydrated:bridgeState.hydrated};
      if(currentContext&&currentContext.strategy==='decorate'){watch.updateContext(watchContext());watch.updateChrome(chromeData());}
      else if(currentContext&&currentContext.strategy==='replace')shell.updateChrome(chromeData());
      else if(currentContext&&currentContext.strategy==='adapt')nativeAdapter.updateChrome(chromeData(),callbacks);
      return;
    }
    if(type==='space-archives'&&payload) {
      const mid=String(payload.mid||'');
      if(payload.href!==location.href || currentContext?.strategy!=='replace' || currentContext.mid!==mid || refreshPending.has('space-archives') ||
         ApiClient.isNativeCurrent?.('space-archives',{mid,page:1},payload.href,payload.startedAt)===false ||
         !['space-home','space-upload'].includes(currentContext.route) || (archives.get(mid)||[]).length)return;
      archives.set(mid,Data.normalizeSpaceArchives(payload.payload,mid,profiles.get(mid)||{}));
      rerenderCurrentReplace();
    }
  }
  function loadSettings(done) {
    const apply=result=>{
      const saved=key=>startupChanges.has(key)?startupChanges.get(key):result?.[key];
      settings={...defaults,...saved('bilitubeCoreSettings')};
      const sidebar=saved(SIDEBAR_CONTENT_KEY);
      if(Array.isArray(sidebar))sidebarHiddenItems=sidebar;
      startupChanges.clear();
      done();
    };
    const initial=globalThis.BiliTubeStartupSettings;
    delete globalThis.BiliTubeStartupSettings;
    if(initial){initial.then(apply,()=>apply(null));return;}
    try{
      chrome.storage.local.get(['bilitubeCoreSettings',SIDEBAR_CONTENT_KEY],result=>apply(chrome.runtime.lastError?null:result));
    }catch{apply(null);}
  }
  function start() {
    addEventListener('message',onBridgeMessage);
    if(!hasBridge) {
      const syncRoute=()=>{if(bootStarted)mount('bridge-navigation');};
      window.navigation?.addEventListener('currententrychange',syncRoute);
      addEventListener('popstate',syncRoute);
      addEventListener('hashchange',syncRoute);
      addEventListener('pageshow',syncRoute);
    }
    addEventListener('pageshow',event=>{if(event.persisted)refreshWatchLaterOnResume(true);});
    // Offer a refresh after a long absence without replacing the user's place
    // in a feed or issuing background polling requests.
    if(document.addEventListener)document.addEventListener('visibilitychange',()=>{
      if(document.hidden){
        hiddenAt=Date.now();resetSidebarPreview();
        if(currentContext?.route==='home')disconnectInfiniteObserver();
        return;
      }
      if(currentContext?.route==='home'&&settings.enabled)armInfiniteLoading();
      refreshWatchLaterOnResume(Boolean(hiddenAt));
      const stale=hiddenAt&&Date.now()-hiddenAt>=60000;hiddenAt=0;
      if(stale&&settings.enabled&&currentContext&&currentContext.strategy==='replace'&&!refreshPending.size){refreshStatus='stale';rerenderCurrentReplace();}
    });
    const systemThemeListener=()=>{if(settings.theme==='system')applyThemeOnly();};
    if(mediaQuery.addEventListener)mediaQuery.addEventListener('change',systemThemeListener);else if(mediaQuery.addListener)mediaQuery.addListener(systemThemeListener);
    applyStorageChange=changes=>{
      const sidebarChange=changes[SIDEBAR_CONTENT_KEY];
      if(sidebarChange){
        resetSidebarPreview();
        sidebarHiddenItems=Array.isArray(sidebarChange.newValue)?sidebarChange.newValue:[];
        updateSidebarChrome();
      }
      if(!changes.bilitubeCoreSettings)return;
      const next={...defaults,...(changes.bilitubeCoreSettings.newValue||{})};
      for(const [key,patch] of pendingSettingWrites)next[key]=patch[key];
      const changed=Object.keys(next).filter(key=>next[key]!==settings[key]);
      if(!changed.length)return;
      settings=next;applyThemeOnly();
      if(changed.includes('enabled')){
        if(!settings.enabled)discardPrimedRead();
        mount('settings-change');return;
      }
      if(changed.includes('hideCommentDecorations') || changed.includes('threadedReplies') || changed.includes('threadedReplyStyle') || changed.includes('replyPaging'))syncCommentPreferences();
      if(changed.includes('homeEarlyPagination')&&currentContext?.route==='home')armInfiniteLoading();
      if(changed.some(key=>['sidebarHistoryPreview','sidebarDynamicPreview','sidebarCollapsed'].includes(key))){
        resetSidebarPreview();
        updateSidebarChrome();
      }
      if(changed.includes('searchSuggestions'))updateSidebarChrome();
      if(changed.includes('hoverPreview')){
        if(settings.hoverPreview===false)preview.destroy();
        else {const root=shell.getRoot();if(root)for(const card of root.querySelectorAll('article'))if(card.__btCardItem&&card.__btPreviewHost)bindPreview(card,card.__btCardItem,card.__btPreviewHost);}
      }
      if(changed.includes('showSubscriptions')&&currentContext){
        if(settings.showSubscriptions!==false&&!(currentContext.strategy==='adapt'&&Policy.nativeProfile(currentContext.route).compact))requestApi('subscriptions');
        updateSidebarChrome();
      }
      if(changed.includes('openWatchRecommendationsInNewTab')&&currentContext&&currentContext.strategy==='decorate')watch.updateRecommendationPreference();
      if(changed.includes('playerAmbient')&&currentContext&&currentContext.strategy==='decorate')watch.syncAmbient();
      if(changed.some(k=>k.startsWith('playerVfi'))&&currentContext&&currentContext.strategy==='decorate')watch.syncInterpolator();
      if(currentContext&&currentContext.strategy==='replace'&&shell.getRoot()){
        if(changed.includes('sidebarCollapsed'))shell.setCollapsed(settings.sidebarCollapsed);
        const shelfKeys=['homeFollowedShelf','homeLiveShelf','homeBangumiShelf','homePopularShelf'];
        if(currentContext.route==='home'&&changed.some(key=>shelfKeys.includes(key))){
          const sections=homeSectionKeys(homeCategory());
          if(!sections.length){homeSectionsLoading=false;homeSectionsError='';}
          else if(sections.some(section=>changed.includes(homeSectionSettings[section]))){
            homeSectionsLoading=true;requestApi('home-sections',{sections});
          }
        }
        const contentKeys=['showCardAuthor','showCardMeta',...shelfKeys];
        if(changed.some(key=>contentKeys.includes(key)))renderReplace(currentContext,false);
        if(changed.includes('watchLaterQuick'))globalThis.BiliTubeUI.updateQuickControls(shell.getRoot(),callbacks);
        if(changed.includes('openHomeRecommendationsInNewTab')&&currentContext.route==='home')globalThis.BiliTubeUI.updateRecommendationTargets(shell.getRoot(),settings.openHomeRecommendationsInNewTab!==false);
      }
    };

    settingsReady=true;
    const context=Policy.resolve(location);
    const earlyMount=context.strategy==='replace'||context.strategy==='adapt';
    if(document.body&&(earlyMount||documentReady)){boot();return;}
    const observeBody=earlyMount&&typeof MutationObserver==='function';
    // Home's embedded feed becomes available as the body parses.
    if(!observeBody||context.route!=='home'||homeCategory()!=='all')primeInitialRead(context);
    if(observeBody){
      const observer=new MutationObserver(()=>{
        if(!document.body)return;
        observer.disconnect();
        const strategy=Policy.resolve(location).strategy;
        if(strategy==='replace'||strategy==='adapt')boot();
      });
      observer.observe(document.documentElement,{childList:true});
    }
  }
  function boot() {
    if(bootStarted)return;
    bootStarted=true;
    mount('boot');
    if(document.body.classList&&typeof MutationObserver==='function'){
      let body=document.body;
      let verifying=isVerificationPage();
      const observer=new MutationObserver(()=>{
        if(!document.body)return;
        const replaced=body!==document.body;
        if(replaced){
          body=document.body;
          observer.disconnect();
          observeVerification();
        }
        const next=isVerificationPage();
        if(!replaced&&next===verifying)return;
        verifying=next;
        if(settings.enabled)mount('verification-change');
      });
      const observeVerification=()=>{
        observer.observe(document.documentElement,{childList:true});
        observer.observe(body,{attributeFilter:['class']});
      };
      observeVerification();
    }
    if(currentContext?.strategy==='decorate'){
      const bootGeneration=generation;
      const refreshPlayerState=()=>{if(bootGeneration===generation)post('state-only');};
      setTimeout(refreshPlayerState,450);setTimeout(refreshPlayerState,1400);
    }
  }
  if(!documentReady)addEventListener('DOMContentLoaded',()=>{
    documentReady=true;
    if(bootStarted && currentContext?.strategy==='replace' && currentContext.route.startsWith('search-'))post('state');
    if(settingsReady)boot();
  },{once:true});
  try{chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return;
    const watchLaterUpdate=changes[WATCH_LATER_UPDATED_KEY]?.newValue;
    if(watchLaterUpdate&&watchLaterUpdate.clientId!==watchLaterClientId){
      invalidateWatchLaterState();
      if(!document.hidden)refreshWatchLaterOnResume();
    }
    if(applyStorageChange){applyStorageChange(changes);return;}
    for(const key of ['bilitubeCoreSettings',SIDEBAR_CONTENT_KEY]){
      if(changes[key])startupChanges.set(key,changes[key].newValue);
    }
  });}catch{}
  loadSettings(start);
})();

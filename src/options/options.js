(() => {
  'use strict';
  const I18n = window.BiliTubeI18n;
  const { e, sidebarGroups } = window.BiliTubeUI;
  const T = (key, fallback, substitutions) => I18n && typeof I18n.t === 'function' ? I18n.t(key, fallback, substitutions) : fallback;
  if (I18n && typeof I18n.apply === 'function') I18n.apply(document);
  const defaults = {
    enabled:true, glassMode:false, theme:'system', density:'comfortable', motionMode:'full', showCardAuthor:true, showCardMeta:true, sidebarCollapsed:false, showSubscriptions:true,
    homeFollowedShelf:true, homeLiveShelf:true, homeBangumiShelf:true, homePopularShelf:true,
    playerAmbient:true, hoverPreview:true, hoverPreviewDelay:500, watchLaterQuick:true, watchActionCounts:'all', showWatchOperatorCards:false, searchSuggestions:true, hideAds:true, hideCommentDecorations:true, openHomeRecommendationsInNewTab:true, openWatchRecommendationsInNewTab:false,
  };
  const ids = ['enabled','glassMode','theme','density','motionMode','showCardAuthor','showCardMeta','sidebarCollapsed','showSubscriptions','homeFollowedShelf','homeLiveShelf','homeBangumiShelf','homePopularShelf','playerAmbient','hoverPreview','hoverPreviewDelay','watchLaterQuick','watchActionCounts','showWatchOperatorCards','searchSuggestions','hideAds','hideCommentDecorations','openHomeRecommendationsInNewTab','openWatchRecommendationsInNewTab'];
  const checkboxIds = new Set(['enabled','glassMode','showCardAuthor','showCardMeta','sidebarCollapsed','showSubscriptions','homeFollowedShelf','homeLiveShelf','homeBangumiShelf','homePopularShelf','playerAmbient','hoverPreview','watchLaterQuick','showWatchOperatorCards','searchSuggestions','hideAds','hideCommentDecorations','openHomeRecommendationsInNewTab','openWatchRecommendationsInNewTab']);
  const SIDEBAR_CONTENT_KEY = 'bilitubeSidebarHiddenItems';
  const sidebarPanel = document.getElementById('sidebarItems');
  const sidebarFields = new Map();
  const sidebarGroupFields = [];
  const pendingWrites = new Map();
  const status = document.getElementById('status');
  const pendingSidebarWrites = new Map();
  let statusTimer, settingsRevision=0, sidebarRevision=0, savedSidebarItems=[];
  function apply(settings) {
    for (const id of ids) {
      const node=document.getElementById(id); if(!node) continue;
      const value = pendingWrites.get(id)?.[id] ?? settings[id];
      if(checkboxIds.has(id)) node.checked=Boolean(value);
      else {
        node.value=String(value ?? defaults[id]);
        if(node.selectedIndex===-1)node.value=String(defaults[id]);
      }
    }
  }
  function showSaveStatus(failed=Boolean(chrome.runtime.lastError)) {
    status.textContent = failed ? T('settings_save_failed','保存失败') : T('settings_saved','已保存，已打开的 Bilibili 页面会同步更新');
    clearTimeout(statusTimer);
    statusTimer=setTimeout(() => { status.textContent = ''; }, 1800);
  }
  function save(event) {
    const node=event.currentTarget,id=node.id;
    const value=checkboxIds.has(id)?node.checked:(id==='hoverPreviewDelay'?Number(node.value):node.value);
    const patch = {[id]:value};
    pendingWrites.set(id, patch);
    const finish = failed => {
      if(pendingWrites.get(id)!==patch)return;
      pendingWrites.delete(id);
      showSaveStatus(failed);
      if(failed){
        const revision=settingsRevision;
        try {
          chrome.storage.local.get('bilitubeCoreSettings',stored=>{
            if(!chrome.runtime.lastError&&revision===settingsRevision)apply({...defaults,...stored?.bilitubeCoreSettings});
          });
        } catch {}
      }
    };
    try {
      chrome.runtime.sendMessage({source:'bilitube-control',type:'update-settings',patch},reply=>{
        finish(Boolean(chrome.runtime.lastError)||!reply?.ok);
      });
    } catch { finish(true); }
  }
  function updateSidebarGroupChecks() {
    for(const {all,items} of sidebarGroupFields){
      all.checked=items.every(item=>item.checked);
      all.indeterminate=!all.checked&&items.some(item=>item.checked);
    }
  }
  function renderSidebar() {
    const hidden=new Set(savedSidebarItems);
    for(const [key,field] of sidebarFields)field.checked=pendingSidebarWrites.get(key)?.[key] ?? !hidden.has(key);
    updateSidebarGroupChecks();
    sidebarPanel.disabled=false;
  }
  function saveSidebar(fields) {
    const patch=Object.fromEntries(fields.map(field=>[field.dataset.sidebarItem,field.checked]));
    for(const key of Object.keys(patch))pendingSidebarWrites.set(key,patch);
    updateSidebarGroupChecks();
    const finish=reply=>{
      const failed=Boolean(chrome.runtime.lastError)||!reply?.ok;
      showSaveStatus(failed);
      const revision=sidebarRevision;
      const settle=stored=>{
        if(revision===sidebarRevision && Array.isArray(stored))savedSidebarItems=stored;
        for(const key of Object.keys(patch))if(pendingSidebarWrites.get(key)===patch)pendingSidebarWrites.delete(key);
        renderSidebar();
      };
      try {
        chrome.storage.local.get(SIDEBAR_CONTENT_KEY, stored => {
          settle(chrome.runtime.lastError ? reply?.value : stored?.[SIDEBAR_CONTENT_KEY] || []);
        });
      } catch { settle(reply?.value); }
    };
    try {
      chrome.runtime.sendMessage({source:'bilitube-control',type:'update-sidebar',patch},finish);
    } catch { finish(null); }
  }
  function addSidebarGroup(group) {
    const title=T(group.key,group.label);
    const panel=e('details','sidebar-option-group');
    panel.dataset.sidebarGroup=group.id;
    panel.open=group.id==='primary'||group.id==='personal';
    const list=e('div','sidebar-option-list');
    list.setAttribute('role','group');
    list.setAttribute('aria-label',title);
    const all=e('input');all.type='checkbox';
    const allLabel=e('label','sidebar-option sidebar-option-all');
    allLabel.append(all,e('span','',T('sidebar_show_group','显示本组全部')));
    list.append(allLabel);
    const items=group.items.map(item=>{
      const field=e('input');field.type='checkbox';field.dataset.sidebarItem=item.key;
      const label=e('label','sidebar-option');
      label.append(field,e('span','',T(item.key,item.label)));
      list.append(label);
      sidebarFields.set(item.key,field);
      field.addEventListener('change',()=>saveSidebar([field]));
      return field;
    });
    all.addEventListener('change',()=>{
      for(const field of items)field.checked=all.checked;
      saveSidebar(items);
    });
    sidebarGroupFields.push({all,items});
    panel.append(e('summary','',title),list);
    sidebarPanel.append(panel);
  }
  for(const group of sidebarGroups){
    addSidebarGroup(group);
    for(const item of group.items)if(item.items)addSidebarGroup(item);
  }
  chrome.storage.local.get(['bilitubeCoreSettings',SIDEBAR_CONTENT_KEY], (result={}) => {
    if(!settingsRevision)apply({ ...defaults, ...(result.bilitubeCoreSettings || {}) });
    if(!sidebarRevision && Array.isArray(result[SIDEBAR_CONTENT_KEY]))savedSidebarItems=result[SIDEBAR_CONTENT_KEY];
    renderSidebar();
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes.bilitubeCoreSettings){
      settingsRevision++;
      apply({...defaults,...changes.bilitubeCoreSettings.newValue});
    }
    if(area==='local'&&changes[SIDEBAR_CONTENT_KEY]){
      const value=changes[SIDEBAR_CONTENT_KEY].newValue;
      sidebarRevision++;
      savedSidebarItems=Array.isArray(value)?value:[];
      renderSidebar();
    }
  });
  for (const id of ids) document.getElementById(id).addEventListener('change', save);

  const navLinks = Array.from(document.querySelectorAll('.settings-nav a[href^="#"]'));
  const navSections = navLinks.map(link => document.querySelector(link.getAttribute('href'))).filter(Boolean);
  function syncNav() {
    if (!navLinks.length) return;
    const y = window.scrollY + 100;
    let active = navSections[0] || null;
    for (const section of navSections) if (section.offsetTop <= y) active = section;
    navLinks.forEach(link => link.classList.toggle('is-active', active && link.getAttribute('href') === `#${active.id}`));
  }
  window.addEventListener('scroll', syncNav, { passive:true });
  navLinks.forEach(link => link.addEventListener('click', () => setTimeout(syncNav, 0)));
  syncNav();
})();

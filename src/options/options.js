(() => {
  'use strict';
  const I18n = window.BiliTubeI18n;
  const { e, sidebarGroups } = window.BiliTubeUI;
  const T = (key, fallback, substitutions) => I18n && typeof I18n.t === 'function' ? I18n.t(key, fallback, substitutions) : fallback;
  if (I18n && typeof I18n.apply === 'function') I18n.apply(document);
  const defaults = {
    enabled:true, glassMode:false, theme:'system', accentColor:'', replyLineColor:'', density:'comfortable', motionMode:'full', showCardAuthor:true, showCardMeta:true, sidebarCollapsed:false, showSubscriptions:true, sidebarHistoryPreview:true, sidebarDynamicPreview:true, depthMotion:true, fastFeedUpdates:true, homeReuseCovers:true, homeEarlyPagination:true,
    homeFollowedShelf:true, homeLiveShelf:true, homeBangumiShelf:true, homePopularShelf:true,
    playerAmbient:true, playerVfi:false, playerVfiMode:'auto', playerVfiTargetFps:60, playerVfiScale:'auto', playerVfiAnimeMode:false, playerVfiHud:true, hoverPreview:true, hoverPreviewDelay:500, watchLaterQuick:true, watchActionCounts:'all', showWatchOperatorCards:false, searchSuggestions:true, hideAds:true, hideCommentDecorations:true, threadedReplies:true, threadedReplyStyle:'youtube', replyPaging:'pages', openHomeRecommendationsInNewTab:true, openWatchRecommendationsInNewTab:false,
  };
  const ids = Object.keys(defaults);
  const checkboxIds = new Set(ids.filter(id => typeof defaults[id] === 'boolean'));
  const SIDEBAR_CONTENT_KEY = 'bilitubeSidebarHiddenItems';
  const sidebarPanel = document.getElementById('sidebarItems');
  const sidebarFields = new Map();
  const sidebarGroupFields = [];
  const pendingWrites = new Map();
  const status = document.getElementById('status');
  const pendingSidebarWrites = new Map();
  let statusTimer, settingsRevision=0, sidebarRevision=0, savedSidebarItems=[];
  const Theme = window.BiliTubeTheme;
  const systemTheme = window.matchMedia?.('(prefers-color-scheme: dark)');
  const colorFields = [];
  const presets = ['#009bdb', '#7367ef', '#d85892', '#e07733', '#139b81'];
  function renderAppearance(preview = {}) {
    if (!Theme || !systemTheme) return;
    const html = document.documentElement;
    const theme = Theme.resolve(document.getElementById('theme').value, systemTheme.matches);
    html.dataset.btTheme = theme;
    html.classList.toggle('compact', document.getElementById('density').value === 'compact');
    html.classList.toggle('bewly', document.getElementById('threadedReplyStyle').value === 'bewly');
    const colors = {};
    for (const { field, reset, swatches, picker, hex } of colorFields) {
      const raw = preview[field.id] ?? field.value;
      const value = Theme.isColor(raw) ? raw.toLowerCase() : '';
      colors[field.id] = value;
      reset.setAttribute('aria-pressed', String(!value));
      for (const swatch of swatches) swatch.setAttribute('aria-pressed', String(swatch.value === value));
      if (document.activeElement !== hex) hex.value = value;
      if (document.activeElement !== picker) picker.value = value || colors.accentColor || presets[0];
    }
    Theme.applyColors(html, colors, theme);
  }
  systemTheme?.addEventListener('change', () => renderAppearance());
  for (const group of document.querySelectorAll('.colors')) {
    const field = group.querySelector('input');
    const reset = group.querySelector('button');
    const picker = document.createElement('input');
    const hex = document.createElement('input');
    const label = document.getElementById(group.getAttribute('aria-labelledby')).textContent;
    function choose(value) {
      field.value = value;
      field.dispatchEvent(new Event('change'));
    }
    reset.addEventListener('click', () => choose(''));
    const swatches = presets.map(value => {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'swatch';
      swatch.value = swatch.title = value;
      swatch.setAttribute('aria-label', label + ' ' + value);
      swatch.style.backgroundColor = value;
      swatch.addEventListener('click', () => choose(value));
      group.append(swatch);
      return swatch;
    });
    picker.type = 'color';
    picker.title = T('custom_color','自定义颜色');
    picker.setAttribute('aria-label', label + ' · ' + picker.title);
    picker.addEventListener('input', () => renderAppearance({[field.id]:picker.value}));
    picker.addEventListener('change', () => choose(picker.value));
    hex.type = 'text';
    hex.maxLength = 7;
    hex.placeholder = '#RRGGBB';
    hex.spellcheck = false;
    hex.setAttribute('aria-label', label + ' HEX');
    hex.addEventListener('keydown', event => {
      if (event.key === 'Escape') hex.value = field.value;
      if (event.key === 'Enter' || event.key === 'Escape') hex.blur();
    });
    hex.addEventListener('change', () => {
      const value = hex.value.trim().replace(/^#?/, '#').toLowerCase();
      if (value === '#' || Theme.isColor(value)) choose(value === '#' ? '' : value);
      hex.value = field.value;
    });
    group.append(picker, hex);
    colorFields.push({field, reset, swatches, picker, hex});
  }
  function syncVfiTargetFpsState() {
    const modeNode = document.getElementById('playerVfiMode');
    const fpsNode = document.getElementById('playerVfiTargetFps');
    const fpsRow = document.getElementById('playerVfiTargetFpsRow');
    if (!modeNode || !fpsNode) return;
    const isFixed = modeNode.value === 'fixed';
    fpsNode.disabled = !isFixed;
    if (fpsRow) fpsRow.hidden = !isFixed;
  }
  function syncReplyStyleState() {
    const select = document.getElementById('threadedReplyStyle');
    if (!select) return;
    select.disabled = !document.getElementById('threadedReplies').checked;
    document.getElementById('replyPaging').disabled = select.disabled;
    document.getElementById('threadedReplyStyleRow').hidden = select.disabled;
    document.getElementById('replyPagingRow').hidden = select.disabled;
    document.getElementById('replyLineColorRow').hidden = select.disabled;
    document.getElementById('replyPreview').hidden = select.disabled;
  }
  function apply(settings) {
    for (const id of ids) {
      const node=document.getElementById(id); if(!node) continue;
      const value = pendingWrites.get(id)?.[id] ?? settings[id];
      if(checkboxIds.has(id)) node.checked=Boolean(value);
      else {
        node.value=String(value ?? defaults[id]);
        if(node.tagName==='SELECT' && node.selectedIndex===-1)node.value=String(defaults[id]);
      }
    }
    syncVfiTargetFpsState();
    syncReplyStyleState();
    document.getElementById('previewDelayRow').hidden = !document.getElementById('hoverPreview').checked;
    renderAppearance();
  }
  function showSaveStatus(failed=Boolean(chrome.runtime.lastError)) {
    status.textContent = failed ? T('settings_save_failed','保存失败') : T('settings_saved','已保存，已打开的 Bilibili 页面会同步更新');
    clearTimeout(statusTimer);
    statusTimer=setTimeout(() => { status.textContent = ''; }, 1800);
  }
  function save(event) {
    const node=event.currentTarget,id=node.id;
    let value;
    if (checkboxIds.has(id)) value = node.checked;
    else if (id === 'hoverPreviewDelay') value = Number(node.value);
    else if (id === 'playerVfiTargetFps') {
      const parsed = Math.round(Number(node.value));
      value = Number.isFinite(parsed) ? Math.max(30, Math.min(240, parsed)) : defaults.playerVfiTargetFps;
      node.value = String(value);
    } else value = node.value;
    if (id === 'playerVfiMode') syncVfiTargetFpsState();
    if (id === 'threadedReplies') syncReplyStyleState();
    if (id === 'hoverPreview') document.getElementById('previewDelayRow').hidden = !value;
    if (['theme','density','threadedReplyStyle','accentColor','replyLineColor'].includes(id)) renderAppearance();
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
  if (navLinks.length) {
    const search = document.getElementById('settingsSearch');
    const groups = [...document.querySelectorAll('.settings > .group')];
    const categories = { interaction:'appearance', cards:'home', search:'navigation' };
    const category = id => categories[id] || id;
    const openBeforeSearch = new Map();
    function showSettings() {
      const query = search.value.trim().toLowerCase();
      document.getElementById('replyPreview').classList.toggle('filtered', Boolean(query));
      const matches = node => node.textContent.toLowerCase().includes(query);
      const target = groups.find(group => group.id === location.hash.slice(1)) || groups[0];
      for (const link of navLinks) {
        const active = !query && link.hash === '#' + category(target.id);
        link.classList.toggle('is-active', active);
        if (active) link.setAttribute('aria-current','page');
        else link.removeAttribute('aria-current');
      }
      for (const group of groups) {
        const whole = !query || matches(group.querySelector('h2'));
        for (const card of group.querySelectorAll('.card')) {
          const advanced = card.matches('details');
          const sidebar = card.querySelector('.sidebar-customize');
          const showSidebar = sidebar && (whole || matches(sidebar));
          if (sidebar) sidebar.classList.toggle('filtered', !showSidebar);
          let visible = whole || showSidebar || (advanced && matches(card));
          for (const row of card.querySelectorAll('.row')) {
            const show = whole || advanced || matches(row) ||
              (row.querySelector('#threadedReplies') && matches(card)) ||
              (row.querySelector('#hoverPreview') && matches(document.getElementById('previewDelayRow')));
            row.classList.toggle('filtered', !show);
            if (show && !advanced) visible = true;
          }
          card.hidden = !visible;
        }
        group.hidden = query ? !group.querySelector('.card:not([hidden])') : category(group.id) !== category(target.id);
      }
      for (const detail of document.querySelectorAll('.settings details')) {
        if (query) {
          if (!openBeforeSearch.has(detail)) openBeforeSearch.set(detail, detail.open);
          detail.open = matches(detail);
        } else if (openBeforeSearch.has(detail)) {
          detail.open = openBeforeSearch.get(detail);
          openBeforeSearch.delete(detail);
        }
      }
      document.getElementById('settingsEmpty').hidden = groups.some(group => !group.hidden);
      window.scrollTo({top:0, behavior:'instant'});
    }
    function navigate() {
      search.value = '';
      showSettings();
      document.querySelector('.settings-nav .is-active')?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    search.addEventListener('input', showSettings);
    for (const link of navLinks) link.addEventListener('click', event => {
      if (link.hash === location.hash) { event.preventDefault(); navigate(); }
    });
    window.addEventListener('hashchange', navigate);
    navigate();
  }

  // VFI WebGPU hardware probe & model cache manager
  const VfiStore = window.BiliTubeVfiModelStore;
  const VfiEngine = window.BiliTubeVfiEngine;
  const gpuStatusEl = document.getElementById('vfiGpuStatus');
  const modelStatusEl = document.getElementById('vfiModelStatus');
  const sourceSelect = document.getElementById('vfiDownloadSource');
  const downloadBtn = document.getElementById('vfiDownloadBtn');
  const importBtn = document.getElementById('vfiImportBtn');
  const clearBtn = document.getElementById('vfiClearBtn');
  const fileInput = document.getElementById('vfiFileInput');
  const progressWrap = document.getElementById('vfiProgressWrap');
  const progressBar = document.getElementById('vfiProgress');
  const progressText = document.getElementById('vfiProgressText');

  function formatMiB(bytes) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function setVfiBusy(busy) {
    if (downloadBtn) downloadBtn.disabled = busy;
    if (importBtn) importBtn.disabled = busy;
    if (clearBtn) clearBtn.disabled = busy;
    if (sourceSelect) sourceSelect.disabled = busy;
  }

  function renderVfiProgress({ phase, loaded, total }) {
    if (!progressWrap || !progressBar || !progressText) return;
    progressWrap.hidden = false;
    if (phase === 'download') {
      const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
      progressBar.value = pct;
      progressText.textContent = total > 0
        ? T('vfi_progress_download', `正在下载 ${formatMiB(loaded)} / ${formatMiB(total)} (${pct}%)`, [formatMiB(loaded), formatMiB(total), String(pct)])
        : T('vfi_progress_download_unknown', `正在下载 ${formatMiB(loaded)}…`, [formatMiB(loaded)]);
    } else if (phase === 'convert') {
      progressBar.value = 92;
      progressText.textContent = T('vfi_progress_convert', '正在转换为 FP16 WebGPU 权重…');
    } else if (phase === 'save') {
      progressBar.value = 98;
      progressText.textContent = T('vfi_progress_save', '正在写入 IndexedDB 本地缓存…');
    }
  }

  async function refreshVfiModelStatus() {
    if (!modelStatusEl || !VfiStore) return;
    try {
      const meta = await VfiStore.getMeta();
      if (!meta) {
        modelStatusEl.textContent = T('vfi_model_missing', '未安装（需下载或导入）');
        if (clearBtn) clearBtn.disabled = true;
      } else {
        const sizeLabel = formatMiB(meta.byteLength || 0);
        modelStatusEl.textContent = T('vfi_model_installed', `RIFE ${meta.variant || 'v4.25-lite'} (${String(meta.dtype || 'f16').toUpperCase()}) · ${sizeLabel}`, [
          meta.variant || 'v4.25-lite',
          String(meta.dtype || 'f16').toUpperCase(),
          sizeLabel,
        ]);
        if (clearBtn) clearBtn.disabled = false;
      }
    } catch {
      modelStatusEl.textContent = T('vfi_model_missing', '未安装（需下载或导入）');
    }
  }

  async function refreshVfiGpuStatus() {
    if (!gpuStatusEl || !VfiEngine) return;
    const cap = await VfiEngine.probeCapabilities();
    if (!cap.supported) {
      gpuStatusEl.textContent = cap.description === 'No WebGPU adapter'
        ? T('vfi_gpu_no_adapter', '未检测到可用 WebGPU 显卡适配器（请确认浏览器已开启硬件加速）')
        : T('vfi_gpu_unsupported', `不支持 (${cap.description})`);
      return;
    }
    const f16Label = cap.f16 ? ' · f16' : '';
    gpuStatusEl.textContent = `${cap.description || 'WebGPU'}${f16Label}`;
  }

  if (downloadBtn && VfiStore) {
    downloadBtn.addEventListener('click', async () => {
      const sourceKey = sourceSelect?.value || 'hf';
      const fallbackKey = sourceKey === 'hf' ? 'mirror' : 'hf';
      const origins = [
        'https://huggingface.co/*',
        'https://*.hf.co/*',
        'https://*.huggingface.co/*',
        'https://hf-mirror.com/*',
        'https://*.hf-mirror.com/*',
      ];
      try {
        if (chrome.permissions && typeof chrome.permissions.request === 'function') {
          const granted = await chrome.permissions.request({ origins });
          if (!granted) {
            if (progressWrap) progressWrap.hidden = false;
            if (progressText) progressText.textContent = T('vfi_perm_denied', '未授予模型下载域名权限');
            return;
          }
        }
        setVfiBusy(true);
        try {
          await VfiStore.downloadModel(sourceKey, renderVfiProgress);
        } catch (primaryError) {
          if (progressWrap) progressWrap.hidden = false;
          if (progressText) progressText.textContent = T('vfi_retrying_fallback', '主源下载失败，正在尝试备用源…');
          await VfiStore.downloadModel(fallbackKey, renderVfiProgress);
        }
        if (progressBar) progressBar.value = 100;
        if (progressText) progressText.textContent = T('vfi_model_ready_toast', '模型准备完成，可开启 AI 补帧');
        await refreshVfiModelStatus();
      } catch (error) {
        if (progressWrap) progressWrap.hidden = false;
        if (progressText) progressText.textContent = `${T('vfi_download_failed', '模型下载失败')}: ${error?.message || error}`;
      } finally {
        setVfiBusy(false);
        await refreshVfiModelStatus();
      }
    });
  }

  if (importBtn && fileInput && VfiStore) {
    importBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      try {
        setVfiBusy(true);
        const buf = await file.arrayBuffer();
        await VfiStore.importArrayBuffer(buf, `file:${file.name}`, renderVfiProgress);
        if (progressBar) progressBar.value = 100;
        if (progressText) progressText.textContent = T('vfi_model_ready_toast', '模型导入并缓存完成');
      } catch (error) {
        if (progressWrap) progressWrap.hidden = false;
        if (progressText) progressText.textContent = `${T('vfi_import_failed', '模型导入失败')}: ${error?.message || error}`;
      } finally {
        setVfiBusy(false);
        await refreshVfiModelStatus();
      }
    });
  }

  if (clearBtn && VfiStore) {
    clearBtn.addEventListener('click', async () => {
      setVfiBusy(true);
      try {
        await VfiStore.deleteModel();
        if (progressWrap) progressWrap.hidden = true;
      } finally {
        setVfiBusy(false);
        await refreshVfiModelStatus();
      }
    });
  }

  refreshVfiGpuStatus();
  refreshVfiModelStatus();
})();

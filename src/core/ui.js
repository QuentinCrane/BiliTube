(function init(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeUI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createUI() {
  const T = (key, fallback, substitutions) => {
    const i18n = typeof globalThis !== 'undefined' && globalThis.BiliTubeI18n;
    return i18n && typeof i18n.t === 'function' ? i18n.t(key, fallback, substitutions) : fallback;
  };
  function compactCount(value){
    const data=typeof globalThis!=='undefined'&&globalThis.BiliTubeData;
    if(data&&typeof data.compactNumber==='function')return data.compactNumber(value);
    try{return new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:1}).format(Number(value)||0);}catch{return String(Number(value)||0);}
  }
  const SVG = 'http://www.w3.org/2000/svg';
  const paths = {
    menu:'M4 6h16M4 12h16M4 18h16', search:'m21 21-4.5-4.5m2.5-5.5a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
    home:'m3 11 9-7 9 7v9h-6v-6H9v6H3Z', dynamic:'M4 5h16v11H8l-4 4Zm4 4h8M8 12h5', hot:'M12 3c2 4-2 5 1 8 2-2 3-4 3-6 4 4 5 8 3 12-2 4-7 5-11 2-4-4-2-9 2-12 0 3 2 5 4 6-1-4 2-6 2-10Z',
    history:'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2', later:'M5 4h14v16H5ZM9 4v5l3-2 3 2V4', watchLater:'M12 3a9 9 0 1 0 9 9 9 9 0 0 0-9-9Zm0 4v5l3.5 2', library:'M4 5h16v14H4ZM8 9h8M8 13h8',
    live:'M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M12 10v4', anime:'M4 6h16v12H4ZM9 10l6 2-6 2Z', knowledge:'M4 6 12 3l8 3-8 3Zm2 3v6l6 3 6-3V9', tech:'M9 4h6v4h4v8h-4v4H9v-4H5V8h4Z', game:'M7 9h10l3 7-3 2-2-3H9l-2 3-3-2Zm2 3H6m1-1v2m9-1h.01',
    music:'M10 18V5l8 2v4l-8-2M10 18a3.5 2.5 0 1 1-7 0 3.5 2.5 0 0 1 7 0Z',
    message:'M4 5h16v12H8l-4 3Zm4 4h8M8 12h5', plus:'M12 5v14M5 12h14', bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 20h4', theme:'M12 3a9 9 0 1 0 9 9c0-.4-.03-.8-.08-1.18A7 7 0 0 1 12 3Z', user:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0', settings:'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm8 3 2-1-2-4-2 1a8 8 0 0 0-2-1l-1-3h-6L8 7a8 8 0 0 0-2 1L4 7l-2 4 2 1v2l-2 1 2 4 2-1a8 8 0 0 0 2 1l1 3h6l1-3a8 8 0 0 0 2-1l2 1 2-4-2-1Z',
    premium:'m12 3 2.6 5.3 5.9.9-4.3 4.2 1 5.9L12 17.5 6.8 20.3l1-5.9-4.3-4.2 5.9-.9Z',
    like:'M7 10v10H4V10h3Zm0 10h8.2a2 2 0 0 0 1.95-1.55l1.35-6A2 2 0 0 0 16.55 10H13l.65-3.1A2.4 2.4 0 0 0 11.3 4L7 10Z',
    coin:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-3 6h6v6H9Z',
    favorite:'M6 4h12v16l-6-4-6 4Z',
    triple:'M13 2 5 14h6l-1 6 8-11h-6l-2-7Z',
    share:'M5 12v7h14v-7M12 16V4m0 0L8 8m4-4 4 4',
    charge:'M13 2 6 13h5l-1 9 8-12h-5V2Z',
    layers:'M12 3 3 8l9 5 9-5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
    refresh:'M20 7v5h-5M4 17v-5h5M6.1 6.1A8 8 0 0 1 20 12M4 12a8 8 0 0 0 13.9 5.9',
    external:'M14 5h5v5M19 5l-8 8M18 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
    chevronDown:'m6 9 6 6 6-6', chevronRight:'m9 6 6 6-6 6', close:'m6 6 12 12M18 6 6 18',
    more:'M12 5h.01M12 12h.01M12 19h.01', filter:'M4 7h10m4 0h2M4 17h2m4 0h10M14 5v4M10 15v4',
  };
  function e(tag, cls, text) { const n=document.createElement(tag); if(cls)n.className=cls; if(text!=null)n.textContent=text; return n; }
  function icon(name, cls='bt-icon') { const s=document.createElementNS(SVG,'svg'); s.setAttribute('viewBox','0 0 24 24'); s.setAttribute('class',cls); s.setAttribute('aria-hidden','true'); const p=document.createElementNS(SVG,'path'); p.setAttribute('d',paths[name]||paths.user); p.setAttribute('fill','none'); p.setAttribute('stroke','currentColor'); p.setAttribute('stroke-width','1.85'); p.setAttribute('stroke-linecap','round'); p.setAttribute('stroke-linejoin','round'); s.append(p); return s; }
  function bindAction(button,action){button.__btAction=action;button.addEventListener('click',event=>button.__btAction(event));}
  function createDialog(title='') {
    const backdrop=e('div','bt-dialog-backdrop');
    const dialog=e('section','bt-dialog');
    dialog.setAttribute('role','dialog'); dialog.setAttribute('aria-modal','true');
    const head=e('header','bt-dialog-head');
    const heading=e('h2','',title);
    const headingId=`bt-dialog-title-${Math.random().toString(36).slice(2,9)}`;
    heading.id=headingId; dialog.setAttribute('aria-labelledby',headingId);
    const closeButton=e('button','bt-icon-button'); closeButton.type='button'; closeButton.title=T('close','关闭'); closeButton.setAttribute('aria-label',T('close_dialog','关闭对话框')); closeButton.textContent='×';
    const body=e('div','bt-dialog-body');
    const footer=e('footer','bt-dialog-footer');
    head.append(heading,closeButton); dialog.append(head,body,footer); backdrop.append(dialog);
    const previousFocus=document.activeElement;
    let closed=false;
    const onKey=(event)=>{ if(event.key==='Escape') close(); };
    function close(){
      if(closed)return;
      closed=true;
      document.removeEventListener('keydown',onKey,true);
      const finish=()=>{backdrop.remove();if(previousFocus&&typeof previousFocus.focus==='function'){try{previousFocus.focus({preventScroll:true});}catch{previousFocus.focus();}}};
      if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return;}
      backdrop.classList.add('is-closing');
      setTimeout(finish,160);
    }
    closeButton.addEventListener('click',close);
    backdrop.addEventListener('mousedown',(event)=>{ if(event.target===backdrop) close(); });
    document.addEventListener('keydown',onKey,true);
    requestAnimationFrame(()=>{try{closeButton.focus({preventScroll:true});}catch{closeButton.focus();}});
    return { backdrop, dialog, body, footer, close };
  }
  function navLink(href,label,iconName,callbacks,cls='bt-nav-item',active=false) {
    const a=e('a',cls); a.href=href; a.append(icon(iconName),e('span','bt-nav-label',label));
    if(active){a.classList.add('is-active');a.setAttribute('aria-current','page');}
    return a;
  }
  function brand(){const a=e('a','bt-brand');a.href='https://www.bilibili.com/';a.setAttribute('aria-label','BiliTube');const mark=e('span','bt-brand-mark');mark.setAttribute('aria-hidden','true');a.append(mark,e('strong','','BiliTube'));return a;}
  function nativeHref(href){
    try { const url=new URL(href);url.searchParams.set('bilitube_native','1');return url.href; } catch { return ''; }
  }
  function renderPageTools(outlet,data={},callbacks={}){
    const href=nativeHref(data.href);if(!href)return;
    const tools=e('nav','bt-page-tools');tools.setAttribute('aria-label',T('page_actions','页面操作'));
    if(callbacks.refreshCurrent){
      const refresh=e('button','bt-text-button bt-refresh-button');refresh.type='button';
      refresh.title=T('refresh_content','刷新内容');refresh.setAttribute('aria-label',refresh.title);
      refresh.append(icon('refresh'),e('span','',data.refreshing?T('refreshing','正在刷新…'):T('refresh_content','刷新内容')));
      refresh.disabled=Boolean(data.refreshing);refresh.setAttribute('aria-busy',String(Boolean(data.refreshing)));
      bindAction(refresh,event=>{if(!event.currentTarget.disabled)callbacks.refreshCurrent();});tools.append(refresh);
      const status=e('span','bt-refresh-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
      status.textContent=data.refreshing?T('refresh_keep_content','正在获取最新内容'):data.refreshStatus==='updated'?T('refresh_complete','内容已更新'):data.refreshStatus==='failed'?T('refresh_failed','部分内容未更新，可重新刷新'):data.refreshStatus==='stale'?T('refresh_stale','页面可能有更新'):'';
      tools.append(status);
    }
    const nativeLabel=data.route==='favorites'?T('manage_favorites','管理收藏夹'):data.route==='watchlater'?T('manage_watchlater','管理稍后再看'):T('native_page','打开 B站原页面');
    // Home keeps the tool row inside the sticky chip bar, so the native link
    // collapses to an icon to stay as quiet as YouTube's chrome.
    const nativeIconOnly=data.route==='home'||String(data.route||'').startsWith('search-');
    const link=e('a',`bt-text-button bt-native-link${nativeIconOnly?' is-icon-only':''}`,nativeIconOnly?'':nativeLabel);
    link.href=href;link.title=nativeLabel;link.setAttribute('aria-label',nativeLabel);
    if(nativeIconOnly)link.append(icon('external'));
    tools.append(link);
    if(data.route==='dynamic'){const publish=e('a','bt-text-button',T('publish_dynamic','发布动态'));publish.href=nativeHref('https://t.bilibili.com/');tools.append(publish);}
    outlet.append(tools);
  }
  const topbarUpdates = new WeakMap();
  function updateTopbar(header,data={},callbacks) {
    const update = topbarUpdates.get(header);
    if(update)update(data,callbacks);
  }
  function createTopbar(data={},callbacks={}) {
    const h=e('header','bt-topbar'); h.dataset.role='header'; const left=e('div','bt-topbar-left');
    h.classList.toggle('bt-topbar-compact',Boolean(data.compactChrome));
    const menu=e('button','bt-icon-button');menu.type='button';menu.title=T('toggle_sidebar','切换侧栏');menu.setAttribute('aria-label',menu.title);menu.append(icon('menu'));menu.addEventListener('click',()=>callbacks.toggleSidebar&&callbacks.toggleSidebar());left.append(menu,brand());
    const form=e('form','bt-search');form.action='https://search.bilibili.com/all';form.method='get';const input=e('input','bt-search-input');input.type='search';input.name='keyword';input.setAttribute('aria-label',T('search','搜索'));input.autocomplete='off';input.value=data.query||'';input.setAttribute('aria-autocomplete','list');
    const updateSearchTarget=route=>{
      if(route==='watch'||String(route||'').endsWith('-watch')){form.setAttribute('target','_blank');form.setAttribute('rel','noopener');}
      else {form.removeAttribute('target');form.removeAttribute('rel');}
    };
    updateSearchTarget(data.route);
    input.setAttribute('role','combobox');
    const btn=e('button','bt-search-button');btn.type='submit';btn.setAttribute('aria-label',T('search','搜索'));btn.append(icon('search'));
    const clear=e('button','bt-icon-button bt-search-clear');clear.type='button';
    clear.setAttribute('aria-label',T('clear_search_query','清除搜索词'));clear.append(icon('close'));
    const updateClear=()=>{clear.hidden=!String(data.route||'').startsWith('search-')||!input.value;};
    updateClear();
    const suggestions=e('div','bt-search-suggestions');suggestions.id='bt-search-suggestions';suggestions.hidden=true;suggestions.setAttribute('role','listbox');
    input.setAttribute('aria-controls',suggestions.id);input.setAttribute('aria-expanded','false');
    const HISTORY_KEY='bilitube_search_history';
    let suggestionTimer=null,suggestionSeq=0,suggestionItems=[],optionNodes=[],activeIndex=-1,composing=false,focused=false;
    let wantsDefaultPanel=false;
    let movingSearchFocus=false;
    let historyCache=null,historyLoading=null,historyExpanded=false,trendingData={title:'',items:[]},defaultRequested=false,trendingRequested=false;
    let historyVersion=0,historyPending=false;
    let defaultWord='';
    const suggestionsEnabled=()=>!(data.settings&&data.settings.searchSuggestions===false);
    const updatePlaceholder=()=>{
      const home=data.route==='home';
      const promoted=!home&&suggestionsEnabled()?defaultWord:'';
      input.placeholder=home?T('search_bilibili','搜索 Bilibili'):promoted||T('search','搜索');
      input.title=promoted;
    };
    updatePlaceholder();
    const normalizeHistory=(value)=>{
      const list=Array.isArray(value)?value:[],seen=new Set(),out=[];
      for(const item of list){
        const text=String(typeof item==='string'?item:item&&(item.value||item.keyword)||'').trim();
        if(!text||seen.has(text))continue;
        seen.add(text);out.push({value:text,timestamp:Number(item&&item.timestamp)||0});
        if(out.length>=20)break;
      }
      return out;
    };
    const readLocalHistory=()=>{
      try{
        if(typeof localStorage==='undefined')return [];
        return normalizeHistory(JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]'));
      }catch{return [];}
    };
    const loadHistory=()=>{
      if(historyPending)return Promise.resolve(historyCache);
      if(historyLoading)return historyLoading;
      const version=historyVersion;
      const task=new Promise(resolve=>{
        if(typeof chrome==='undefined'||!chrome.storage?.local?.get){resolve(readLocalHistory());return;}
        try {
          chrome.storage.local.get(HISTORY_KEY,stored=>{
            if(chrome.runtime?.lastError){resolve(null);return;}
            const shared=stored?.[HISTORY_KEY];
            if(Array.isArray(shared)){
              try{localStorage.removeItem(HISTORY_KEY);}catch{}
              resolve(normalizeHistory(shared));
            }else resolve(readLocalHistory());
          });
        }catch{resolve(null);}
      }).then(value=>{
        if(version===historyVersion&&!historyPending&&value)historyCache=value;
        return historyCache;
      }).finally(()=>{if(historyLoading===task)historyLoading=null;});
      historyLoading=task;return task;
    };
    const editHistory=(action,keyword)=>{
      const legacy=readLocalHistory();
      const previous=historyCache||legacy;
      const remaining=previous.filter(item=>item.value!==keyword);
      historyCache=action==='clear'?[]:action==='remove'?remaining:normalizeHistory([{value:keyword,timestamp:Date.now()},...remaining]);
      const version=++historyVersion;
      historyLoading=null;
      if(typeof chrome==='undefined'||!chrome.runtime?.sendMessage){
        try{localStorage.setItem(HISTORY_KEY,JSON.stringify(historyCache));}catch{}
        return;
      }
      historyPending=true;
      const finish=reply=>{
        const error=chrome.runtime.lastError;
        if(version!==historyVersion)return;
        historyPending=false;
        if(!error&&reply?.ok&&Array.isArray(reply.value)){
          historyCache=normalizeHistory(reply.value);
          try{localStorage.removeItem(HISTORY_KEY);}catch{}
          if(defaultPanelStillRequested())renderDefaultPanel();
          return;
        }
        historyCache=previous;
        if(input.isConnected)callbacks.showToast?.(T('settings_save_failed','保存失败'));
        loadHistory().then(()=>{if(defaultPanelStillRequested())renderDefaultPanel();});
      };
      try{chrome.runtime.sendMessage({source:'bilitube-control',type:'update-search-history',edit:{action,keyword},legacy},finish);}
      catch{finish(null);}
    };
    const rememberSearch=(value)=>{
      const text=String(value||'').trim();if(!text)return;
      editHistory('add',text);
    };
    const hideSuggestions=()=>{wantsDefaultPanel=false;suggestionSeq+=1;clearTimeout(suggestionTimer);suggestionTimer=null;suggestionItems=[];optionNodes=[];suggestions.replaceChildren();suggestions.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');activeIndex=-1;};
    const showSuggestions=()=>{suggestions.hidden=false;input.setAttribute('aria-expanded','true');};
    const restoreSearchFocus=()=>{
      movingSearchFocus=true;
      input.focus({preventScroll:true});
      movingSearchFocus=false;
    };
    const registerOption=(node,value)=>{node.id=`${suggestions.id}-${optionNodes.length}`;node.setAttribute('role','option');node.setAttribute('aria-selected','false');node.tabIndex=-1;optionNodes.push(node);suggestionItems.push(value);return node;};
    const searchFor=(value)=>{
      const q=String(value||'').trim();
      if(!q)return;
      input.value=q;
      hideSuggestions();
      if(typeof form.requestSubmit==='function')form.requestSubmit();
      else {rememberSearch(q);form.submit();}
    };
    const setActive=(next)=>{
      if(!optionNodes.length)return;
      activeIndex=(next+optionNodes.length)%optionNodes.length;
      optionNodes.forEach((node,index)=>{
        const active=index===activeIndex;
        node.classList.toggle('is-active',active);node.setAttribute('aria-selected',String(active));
      });
      if(optionNodes[activeIndex])input.setAttribute('aria-activedescendant',optionNodes[activeIndex].id);
    };
    const renderSuggestions=(items)=>{
      suggestionItems=[];optionNodes=[];suggestions.replaceChildren();activeIndex=-1;
      const values=Array.isArray(items)?items.slice(0,10):[];
      if(!values.length){hideSuggestions();return;}
      for(const value of values){
        const row=e('button','bt-search-suggestion');row.type='button';registerOption(row,value);
        row.append(icon('search'),e('span','',value));
        row.addEventListener('mousedown',ev=>ev.preventDefault());
        row.addEventListener('click',()=>searchFor(value));
        suggestions.append(row);
      }
      showSuggestions();
    };
    const renderDefaultPanel=()=>{
      const history=(historyCache||[]).slice(0,20);
      const items=trendingData&&Array.isArray(trendingData.items)?trendingData.items:[];
      const selected=suggestionItems[activeIndex];
      const focusedControl=document.activeElement;
      const focusInside=focusedControl&&suggestions.contains(focusedControl);
      const focusKey=focusInside?focusedControl.dataset.btHistoryAction:'';
      if(focusInside)restoreSearchFocus();
      let nextControl;
      const historyAction=(node,key)=>{
        node.dataset.btHistoryAction=key;
        if(key===focusKey)nextControl=node;
      };
      suggestionItems=[];optionNodes=[];suggestions.replaceChildren();activeIndex=-1;
      input.removeAttribute('aria-activedescendant');
      if(!history.length&&!items.length){
        suggestions.hidden=true;input.setAttribute('aria-expanded','false');return;
      }
      if(history.length){
        const section=e('section','bt-search-panel-block bt-search-history');section.setAttribute('role','group');section.setAttribute('aria-label',T('search_history_title','搜索历史'));
        const head=e('div','bt-search-panel-head');
        head.append(e('span','bt-search-panel-title',T('search_history_title','搜索历史')));
        const clear=e('button','bt-search-panel-action',T('search_clear','清空'));clear.type='button';
        historyAction(clear,'clear');
        clear.addEventListener('mousedown',ev=>ev.preventDefault());
        clear.addEventListener('click',()=>{editHistory('clear');renderDefaultPanel();});
        head.append(clear);section.append(head);
        const visible=historyExpanded?history:history.slice(0,5);
        const list=e('div','bt-search-history-list');
        for(const entry of visible){
          const row=e('div','bt-search-history-row');
          const option=e('button','bt-search-suggestion bt-search-history-item');option.type='button';registerOption(option,entry.value);
          option.append(icon('history'),e('span','bt-search-history-text',entry.value));
          option.addEventListener('mousedown',ev=>ev.preventDefault());
          option.addEventListener('click',()=>searchFor(entry.value));
          const remove=e('button','bt-search-history-remove');remove.type='button';remove.textContent='×';
          historyAction(remove,`remove:${entry.value}`);
          remove.title=T('search_delete','删除');remove.setAttribute('aria-label',`${T('search_delete','删除')} ${entry.value}`);
          remove.addEventListener('mousedown',ev=>ev.preventDefault());
          remove.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();editHistory('remove',entry.value);renderDefaultPanel();});
          row.append(option,remove);list.append(row);
        }
        section.append(list);
        if(history.length>5){
          const fold=e('button','bt-search-history-fold',historyExpanded?T('search_fold','收起'):T('search_unfold','展开更多'));
          fold.type='button';
          historyAction(fold,'expand');
          fold.addEventListener('mousedown',ev=>ev.preventDefault());
          fold.addEventListener('click',()=>{historyExpanded=!historyExpanded;renderDefaultPanel();});
          section.append(fold);
        }
        suggestions.append(section);
      }
      if(items.length){
        const section=e('section','bt-search-panel-block bt-search-trending');section.setAttribute('role','group');section.setAttribute('aria-label',T('search_trending_title','bilibili热搜'));
        const head=e('div','bt-search-panel-head');
        head.append(e('span','bt-search-panel-title',trendingData.title||T('search_trending_title','bilibili热搜')));
        section.append(head);
        const grid=e('div','bt-search-trending-list');
        for(const item of items){
          const option=e('button','bt-search-suggestion bt-search-trending-item');option.type='button';registerOption(option,item.keyword);
          option.append(e('span',`bt-search-rank${item.position<=3?' is-hot':''}`,String(item.position)),e('span','bt-search-trending-text',item.label||item.keyword));
          if(item.icon){const mark=e('img','bt-search-trending-mark');mark.src=item.icon;mark.alt='';mark.loading='lazy';mark.decoding='async';option.append(mark);}
          option.addEventListener('mousedown',ev=>ev.preventDefault());
          option.addEventListener('click',()=>searchFor(item.keyword));
          grid.append(option);
        }
        section.append(grid);suggestions.append(section);
      }
      const selectedIndex=suggestionItems.indexOf(selected);
      if(selectedIndex!==-1)setActive(selectedIndex);
      showSuggestions();
      nextControl?.focus({preventScroll:true});
    };
    const ensureDefault=()=>{
      if(data.route==='home'||defaultRequested||!callbacks.requestSearchDefaultWord||!suggestionsEnabled())return;
      defaultRequested=true;
      callbacks.requestSearchDefaultWord().then(word=>{
        if(word==null){defaultRequested=false;return;}
        if(!word||!input.isConnected)return;
        defaultWord=word;updatePlaceholder();
      }).catch(()=>{defaultRequested=false;});
    };
    const defaultPanelStillRequested=()=>wantsDefaultPanel&&focused&&!input.value.trim()&&input.isConnected&&suggestionsEnabled();
    const ensureTrending=()=>{
      if(trendingRequested||!callbacks.requestSearchTrending||!suggestionsEnabled())return;
      trendingRequested=true;
      callbacks.requestSearchTrending().then(result=>{
        if(!result){trendingRequested=false;return;}
        if(!input.isConnected)return;
        trendingData=result;
        if(defaultPanelStillRequested())renderDefaultPanel();
      }).catch(()=>{trendingRequested=false;});
    };
    const showDefault=()=>{
      hideSuggestions();
      if(!suggestionsEnabled())return;
      wantsDefaultPanel=true;
      if(typeof chrome!=='undefined'&&chrome.storage?.local?.get&&!historyPending)historyCache=null;
      loadHistory().then(()=>{if(defaultPanelStillRequested())renderDefaultPanel();});
      renderDefaultPanel();ensureTrending();
    };
    const scheduleSuggestions=()=>{hideSuggestions();const q=input.value.trim();if(composing||!q||!callbacks.requestSearchSuggestions||!suggestionsEnabled())return;const seq=suggestionSeq;suggestionTimer=setTimeout(async()=>{let items=[];try{items=await callbacks.requestSearchSuggestions(q);}catch{}if(seq!==suggestionSeq||input.value.trim()!==q||!input.isConnected)return;renderSuggestions(items);},180);};
    input.addEventListener('input',()=>{updateClear();if(composing){hideSuggestions();return;}if(!input.value.trim())showDefault();else scheduleSuggestions();});
    input.addEventListener('compositionstart',()=>{composing=true;hideSuggestions();});
    input.addEventListener('compositionend',()=>{composing=false;if(!input.value.trim())showDefault();else scheduleSuggestions();});
    input.addEventListener('keydown',ev=>{if(composing||ev.isComposing||ev.keyCode===229)return;if(ev.key==='ArrowDown'){if(suggestions.hidden&&!input.value.trim())showDefault();if(!suggestions.hidden){ev.preventDefault();setActive(activeIndex+1);}}else if(ev.key==='ArrowUp'&&!suggestions.hidden){ev.preventDefault();setActive(activeIndex<0?optionNodes.length-1:activeIndex-1);}else if(ev.key==='Escape'){ev.preventDefault();hideSuggestions();}else if(ev.key==='Enter'&&!suggestions.hidden&&activeIndex>=0){ev.preventDefault();searchFor(suggestionItems[activeIndex]);}});
    input.addEventListener('focus',()=>{focused=true;if(movingSearchFocus)return;ensureDefault();if(!input.value.trim())showDefault();else scheduleSuggestions();});
    const leaveSearch=ev=>{
      if(ev?.relatedTarget&&form.contains(ev.relatedTarget))return;
      focused=false;hideSuggestions();
    };
    input.addEventListener('blur',leaveSearch);
    form.addEventListener('focusout',ev=>{if(ev.target!==input)leaveSearch(ev);});
    form.addEventListener('keydown',ev=>{
      if(ev.target===input||ev.key!=='Escape'||suggestions.hidden)return;
      ev.preventDefault();restoreSearchFocus();hideSuggestions();
    });
    clear.addEventListener('click',()=>{
      input.value='';updateClear();
      if(document.activeElement===input)showDefault();else input.focus();
    });
    form.append(input,clear,btn,suggestions);form.addEventListener('submit',ev=>{const value=input.value.trim();if(composing||!value){ev.preventDefault();return;}rememberSearch(value);hideSuggestions();});
    if(!data.compactChrome){loadHistory().catch(()=>{});ensureDefault();}
    const right=e('div','bt-topbar-right');
    const create=navLink('https://t.bilibili.com/','动态','dynamic',callbacks,'bt-create-button');create.querySelector('.bt-nav-label').textContent=T('dynamic','动态');create.title=T('dynamic','动态');create.setAttribute('aria-label',create.title);right.append(create);
    const notice=navLink('https://message.bilibili.com/','消息','bell',callbacks,'bt-icon-button bt-notification-button');notice.querySelector('.bt-nav-label').textContent=T('messages','消息');notice.title=T('messages','消息');notice.setAttribute('aria-label',notice.title);right.append(notice);
    const theme=e('button','bt-icon-button bt-theme-button');theme.type='button';theme.title=T('toggle_theme','切换主题');theme.setAttribute('aria-label',theme.title);theme.dataset.action='theme';theme.append(icon('theme'));theme.addEventListener('click',event=>callbacks.toggleTheme&&callbacks.toggleTheme(event.currentTarget));right.append(theme);
    const glassMode=Boolean(data.settings&&data.settings.glassMode===true);const style=e('button','bt-icon-button bt-style-button');style.type='button';style.title=glassMode?T('style_original','切换到标准界面'):T('style_glass','切换到毛玻璃界面');style.setAttribute('aria-label',style.title);style.setAttribute('aria-pressed',String(glassMode));style.dataset.action='visual-style';style.append(icon('layers'));style.addEventListener('click',()=>callbacks.toggleVisualStyle&&callbacks.toggleVisualStyle());right.append(style);
    const escape=e('a','bt-icon-button bt-native-escape');
    escape.title=T('native_page','打开 B站原页面');escape.setAttribute('aria-label',escape.title);escape.append(icon('external'));
    const updateEscape=next=>{
      const href=next.nativeEscape&&nativeHref(next.href);
      if(href)escape.href=href;
      escape.hidden=!href;
    };
    updateEscape(data);
    if(data.nativeEscape)right.append(escape);
    const account=e('a','bt-account');account.href=data.user&&data.user.mid?`https://space.bilibili.com/${data.user.mid}`:'https://passport.bilibili.com/login';account.title=data.user&&data.user.name?data.user.name:T('login','登录');if(data.user&&data.user.face){const img=e('img','bt-account-avatar');img.src=sizedImage(data.user.face,96,96);img.alt=data.user.name||T('account','账号');img.decoding='async';account.append(img);}else {account.setAttribute('aria-label',account.title);account.append(icon('user'));}right.append(account);
    let renderedQuery=String(data.query||'');
    let accountSignature=JSON.stringify(data.user||null);
    topbarUpdates.set(h,(next,nextCallbacks)=>{
      if(nextCallbacks)callbacks=nextCallbacks;
      data=next;
      updateSearchTarget(next.route);
      updateEscape(next);
      updatePlaceholder();
      const query=String(next.query||'');
      if(query!==renderedQuery){
        renderedQuery=query;input.value=query;
        suggestionSeq+=1;clearTimeout(suggestionTimer);suggestionItems=[];hideSuggestions();
      }
      updateClear();
      if(next.settings&&next.settings.searchSuggestions===false){
        hideSuggestions();
      }else ensureDefault();
      const glass=Boolean(next.settings&&next.settings.glassMode===true);
      style.title=glass?T('style_original','切换到标准界面'):T('style_glass','切换到毛玻璃界面');
      style.setAttribute('aria-label',style.title);style.setAttribute('aria-pressed',String(glass));
      const signature=JSON.stringify(next.user||null);
      if(signature!==accountSignature){
        accountSignature=signature;
        const user=next.user||{};
        account.href=user.mid?`https://space.bilibili.com/${user.mid}`:'https://passport.bilibili.com/login';
        account.title=user.name||T('login','登录');account.replaceChildren();account.setAttribute('aria-label',account.title);
        if(user.face){const img=e('img','bt-account-avatar');img.src=sizedImage(user.face,96,96);img.alt=user.name||T('account','账号');img.decoding='async';account.append(img);}
        else account.append(icon('user'));
      }
    });
    h.append(left,form,right);return h;
  }
  function routeMatches(data,item){
    const { route, section } = data;
    if(item.section)return route==='section'&&section===item.section;
    const target=item.route;
    if(!target)return false;
    const routes=Array.isArray(target)?target:[target];
    return routes.some(key=>key==='space'
      ? String(route||'').startsWith('space-')&&String(data.user?.mid||'')===data.mid
      : key===route);
  }
  // The sidebar and its settings use the same entries and translation keys.
  const sidebarGroups=[
    {id:'primary',key:'sidebar_primary',label:'常用入口',items:[
      {key:'home',label:'首页',icon:'home',href:'https://www.bilibili.com/',route:'home'},
      {key:'dynamic',label:'动态',icon:'dynamic',href:'https://t.bilibili.com/',route:['dynamic','dynamic-detail']},
    ]},
    {id:'personal',key:'your_content',label:'你的内容',items:[
      {key:'history',label:'历史记录',icon:'history',href:'https://www.bilibili.com/history',route:'history'},
      {key:'favorites',label:'收藏夹',icon:'library',profilePath:'/favlist',route:'favorites'},
      {key:'watch_later',label:'稍后再看',icon:'later',href:'https://www.bilibili.com/list/watchlater',route:'watchlater'},
      {key:'my_space',label:'个人空间',icon:'user',profilePath:'',route:'space'},
    ]},
    {id:'explore',key:'explore',label:'探索',items:[
      {key:'popular',label:'热门',icon:'hot',href:'https://www.bilibili.com/v/popular/all/',route:'popular'},
      {key:'music',label:'音乐',icon:'music',href:'https://www.bilibili.com/v/music/',section:'music'},
      {key:'anime_tv',label:'番剧影视',icon:'anime',href:'https://www.bilibili.com/anime/',route:['anime','bangumi-watch','media-detail']},
      {key:'live',label:'直播',icon:'live',href:'https://live.bilibili.com/',route:['live','live-watch']},
      {key:'games',label:'游戏',icon:'game',href:'https://www.bilibili.com/v/game/',section:'game'},
      {key:'knowledge',label:'知识',icon:'knowledge',href:'https://www.bilibili.com/v/knowledge/',section:'knowledge'},
      {key:'technology',label:'科技',icon:'tech',href:'https://www.bilibili.com/v/tech/',section:'tech'},
      {id:'directory',key:'all_channels',label:'全部分区与服务',icon:'layers',items:[
        {key:'ranking',label:'排行榜',icon:'hot',href:'https://www.bilibili.com/v/popular/rank/all',route:'ranking'},
        {key:'guochuang',label:'国创',icon:'anime',href:'https://www.bilibili.com/guochuang/',route:'guochuang'},
        {key:'movies',label:'电影',icon:'anime',href:'https://www.bilibili.com/movie/',route:'movie'},
        {key:'tv_series',label:'电视剧',icon:'anime',href:'https://www.bilibili.com/tv/',route:'tv'},
        {key:'variety',label:'综艺',icon:'anime',href:'https://www.bilibili.com/variety/',route:'variety'},
        {key:'documentaries',label:'纪录片',icon:'knowledge',href:'https://www.bilibili.com/documentary/',route:'documentary'},
        {key:'dance',label:'舞蹈',icon:'anime',href:'https://www.bilibili.com/v/dance/',section:'dance'},
        {key:'animation',label:'动画',icon:'anime',href:'https://www.bilibili.com/c/douga/',section:'douga'},
        {key:'life',label:'生活',icon:'home',href:'https://www.bilibili.com/v/life/',section:'life'},
        {key:'food',label:'美食',icon:'home',href:'https://www.bilibili.com/v/food/',section:'food'},
        {key:'sports',label:'运动',icon:'game',href:'https://www.bilibili.com/v/sports/',section:'sports'},
        {key:'animals',label:'动物圈',icon:'home',href:'https://www.bilibili.com/v/animal/',section:'animal'},
        {key:'cars',label:'汽车',icon:'tech',href:'https://www.bilibili.com/v/car/',section:'car'},
        {key:'fashion',label:'时尚',icon:'user',href:'https://www.bilibili.com/v/fashion/',section:'fashion'},
        {key:'entertainment',label:'娱乐',icon:'anime',href:'https://www.bilibili.com/v/ent/',section:'ent'},
        {key:'courses',label:'课堂',icon:'knowledge',href:'https://www.bilibili.com/cheese/',route:['courses','course-watch']},
        {key:'columns',label:'专栏',icon:'knowledge',href:'https://www.bilibili.com/read/home',route:['article','articles']},
        {key:'manga',label:'漫画',icon:'library',href:'https://manga.bilibili.com/',route:['manga','manga-detail','manga-reader']},
        {key:'game_center',label:'游戏中心',icon:'game',href:'https://game.bilibili.com/',route:'games'},
        {key:'ticketing',label:'演出与展览',icon:'premium',href:'https://show.bilibili.com/platform/home.html',route:'tickets'},
        {key:'store',label:'会员购',icon:'premium',href:'https://mall.bilibili.com/',route:'store'},
        {key:'live_center',label:'直播中心',icon:'live',href:'https://link.bilibili.com/p/center/index',route:'live-studio'},
        {key:'creator_center',label:'创作中心',icon:'plus',href:'https://member.bilibili.com/',route:'creator'},
        {key:'upload_content',label:'投稿',icon:'plus',href:'https://member.bilibili.com/platform/upload/video/frame'},
      ]},
    ]},
    {id:'more',key:'more',label:'更多',items:[
      {key:'messages',label:'消息',icon:'message',href:'https://message.bilibili.com/',route:'message'},
      {key:'premium',label:'大会员',icon:'premium',href:'https://account.bilibili.com/big',route:'account'},
      {key:'settings',label:'设置',icon:'settings',action:'openSettings',route:'settings'},
    ]},
  ];
  function attachSidebarScrollIndicator(aside, scroller, thumb) {
    let hideTimer = null;
    let revealFrame = null;
    function updateThumb() {
      const viewport = Math.max(0, scroller.clientHeight || 0);
      const content = Math.max(viewport, scroller.scrollHeight || 0);
      const maxScroll = Math.max(0, content - viewport);
      if (!viewport || maxScroll <= 1) {
        thumb.style.height = '0px';
        aside.classList.remove('is-scrolling');
        return;
      }
      const thumbHeight = Math.max(36, Math.round(viewport * viewport / content));
      const travel = Math.max(0, viewport - thumbHeight - 8);
      const top = 4 + Math.round((Math.max(0, scroller.scrollTop || 0) / maxScroll) * travel);
      thumb.style.height = `${thumbHeight}px`;
      thumb.style.transform = `translateY(${top}px)`;
    }
    function revealThumb() {
      if (revealFrame != null) return;
      // The thumb is hidden until scrolling. Waiting for input avoids forcing
      // layout midway through startup, and wheel/scroll events share one read.
      revealFrame = requestAnimationFrame(() => {
        revealFrame = null;
        if (!aside.isConnected) return;
        updateThumb();
        if (thumb.style.height === '0px') return;
        aside.classList.add('is-scrolling');
        if (hideTimer) clearTimeout(hideTimer);
        hideTimer = setTimeout(() => aside.classList.remove('is-scrolling'), 720);
      });
    }
    scroller.addEventListener('scroll', revealThumb, { passive:true });
    scroller.addEventListener('wheel', revealThumb, { passive:true });
    scroller.addEventListener('touchmove', revealThumb, { passive:true });
  }
  const sidebarSignatures = new WeakMap();
  function sidebarSignature(data) {
    return JSON.stringify([data.route,data.section,data.mid,data.user?.mid,data.subscriptions,data.settings?.showSubscriptions,data.settings?.sidebarHistoryPreview,data.settings?.sidebarDynamicPreview,data.sidebarHiddenItems]);
  }
  function createSidebar(data={},callbacks={},signature=sidebarSignature(data)) {
    const aside=e('aside','bt-sidebar');aside.dataset.role='sidebar';aside.setAttribute('aria-label',T('navigation','导航'));
    sidebarSignatures.set(aside,signature);
    const scroller=e('div','bt-sidebar-scroll');
    const profile=data.user?.mid?`https://space.bilibili.com/${data.user.mid}`:'';
    const login='https://passport.bilibili.com/login';
    const hidden=new Set(Array.isArray(data.sidebarHiddenItems)?data.sidebarHiddenItems:[]);
    function renderGroup(group){
      const rows=[];
      for(const item of group.items){
        if(hidden.has(item.key))continue;
        const label=T(item.key,item.label),active=routeMatches(data,item);
        if(item.items){
          const children=renderGroup(item);
          if(!children)continue;
          const details=e('details','bt-site-directory'),summary=e('summary','bt-nav-item');
          summary.dataset.btSidebarItem=item.key;
          summary.append(icon(item.icon),e('span','bt-nav-label',label));
          details.open=Boolean(children.querySelector?.('[aria-current="page"]'));
          details.append(summary,children);
          rows.push(details);
          continue;
        }
        let row;
        if(item.action){
          if(typeof callbacks[item.action]!=='function')continue;
          row=e('button',`bt-nav-item bt-nav-button${active?' is-active':''}`);row.type='button';
          row.append(icon(item.icon),e('span','bt-nav-label',label));
          if(active)row.setAttribute('aria-current','page');
          row.addEventListener('click',callbacks[item.action]);
        }else{
          const href=item.profilePath===undefined?item.href:profile?`${profile}${item.profilePath}`:login;
          row=navLink(href,label,item.icon,callbacks,'bt-nav-item',active);
        }
        row.dataset.btSidebarItem=item.key;
        if ((item.key==='history' && data.settings?.sidebarHistoryPreview!==false) ||
            (item.key==='dynamic' && data.settings?.sidebarDynamicPreview!==false)) {
          callbacks.sidebarPreview?.bind(row);
        }
        rows.push(row);
      }
      if(!rows.length)return null;
      const section=e('section','bt-side-section');section.dataset.btGroup=group.id;
      if(group.id!=='primary'&&group.id!=='directory')section.append(e('h2','bt-side-title',T(group.key,group.label)));
      section.append(...rows);
      return section;
    }
    let hasCompactItems=false;
    for(const group of sidebarGroups){
      const section=renderGroup(group);
      if(section){
        scroller.append(section);
        if(group.id==='primary'||group.id==='personal')hasCompactItems=true;
      }
      if(group.id==='primary'&&data.settings?.showSubscriptions!==false){
        scroller.append(sideSubscriptions(data.subscriptions||[],profile,login));
      }
    }
    if(!hasCompactItems&&typeof callbacks.openSettings==='function'){
      const manage=e('button',`bt-nav-item bt-nav-button bt-sidebar-manage${scroller.children.length?' is-compact-only':''}`);
      manage.type='button';
      manage.append(icon('settings'),e('span','bt-nav-label',T('sidebar_content','侧栏内容')));
      manage.addEventListener('click',callbacks.openSettings);
      scroller.append(manage);
    }
    const thumb=e('div','bt-sidebar-scroll-thumb'); thumb.setAttribute('aria-hidden','true');
    aside.append(scroller,thumb); attachSidebarScrollIndicator(aside,scroller,thumb); return aside;
  }
  function sidebarTabStops(container){
    return [...container.querySelectorAll('a[href],button:not(:disabled),summary')].filter(node=>node.getClientRects().length);
  }
  function createSidebarDrawer(data={},callbacks={}) {
    const backdrop=e('div','bt-sidebar-drawer-backdrop');backdrop.dataset.role='sidebar-drawer';backdrop.setAttribute('aria-hidden','true');backdrop.tabIndex=-1;backdrop.inert=true;
    backdrop.setAttribute('role','dialog');backdrop.setAttribute('aria-modal','true');backdrop.setAttribute('aria-label',T('navigation','导航'));
    const drawer=e('div','bt-sidebar-drawer');const sidebar=createSidebar(data,callbacks);sidebar.classList.add('is-drawer');drawer.append(sidebar);backdrop.append(drawer);
    let previousFocus=null;
    const close=()=>{if(!backdrop.classList.contains('is-open'))return;callbacks.sidebarPreview?.closeWithin(drawer);if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});backdrop.classList.remove('is-open');backdrop.setAttribute('aria-hidden','true');backdrop.inert=true;previousFocus=null;};
    const toggle=()=>{if(backdrop.classList.contains('is-open')){close();return;}previousFocus=document.activeElement;backdrop.inert=false;backdrop.classList.add('is-open');backdrop.setAttribute('aria-hidden','false');(sidebarTabStops(drawer)[0]||backdrop).focus({preventScroll:true});};
    backdrop.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();close();}
      else if(event.key==='Tab'){
        const items=sidebarTabStops(drawer);
        if(!items.length){event.preventDefault();return;}
        const first=items[0],last=items.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
    });
    backdrop.addEventListener('mousedown',(event)=>{if(event.target===backdrop)close();});
    drawer.addEventListener('click',(event)=>{const a=event.target&&event.target.closest&&event.target.closest('a[href]');if(a)close();});
    return { backdrop, toggle, close, isOpen:()=>backdrop.classList.contains('is-open') };
  }
  function subscriptionLink(item){
    const link=e('a','bt-nav-item bt-sub-item');link.href=item.href;
    const avatar=e('span',`bt-sub-avatar${item.live?' is-live':''}`);
    if(item.avatar){
      const img=e('img','');img.src=sizedImage(item.avatar,64,64);img.alt='';img.loading='lazy';img.decoding='async';
      avatar.append(img);
    }else avatar.append(icon('user'));
    const name=item.name||`UID ${item.mid}`;
    link.title=name;
    link.append(avatar,e('span','bt-sub-name',name));
    if(item.live)link.append(e('span','bt-live-label','LIVE'));
    else if(item.unread)link.append(e('span','bt-unread-dot'));
    return link;
  }
  function sideSubscriptions(items,profile,login){
    const section=e('section','bt-side-section');section.dataset.role='subscriptions';section.dataset.btGroup='subscriptions';
    const title=e('h2','bt-side-title');
    const label=T('subscriptions','订阅');
    if(profile){
      const all=e('a','bt-subscriptions-link',label);all.href=`${profile}/fans/follow`;all.append(icon('chevronRight'));
      title.append(all);
    }else title.textContent=label;
    section.append(title);
    if(!items.length){
      if(profile)section.append(e('p','bt-side-muted',T('subscriptions_empty_hint','暂无近期订阅更新')));
      else{
        const signIn=e('a','bt-side-muted bt-side-login',T('subscriptions_login_hint','登录后显示近期订阅'));
        signIn.href=login;section.append(signIn);
      }
      return section;
    }
    const previewCount=7;
    section.append(...items.slice(0,previewCount).map(subscriptionLink));
    if(items.length>previewCount){
      const more=e('details','bt-sub-more');
      const toggle=e('summary','bt-nav-item');
      toggle.append(icon('chevronDown'),e('span','bt-sub-show',T('subscriptions_show_more','展开更多')),e('span','bt-sub-hide',T('subscriptions_show_less','收起订阅')));
      more.append(toggle,...items.slice(previewCount).map(subscriptionLink));
      section.append(more);
    }
    return section;
  }
  function updateChrome(root,data,callbacks){
    const oldHeader=root.querySelector('[data-role="header"]');if(oldHeader)updateTopbar(oldHeader,data,callbacks);
    const oldSide=root.querySelector('[data-role="sidebar"]');if(oldSide){
      const signature=sidebarSignature(data);
      if(sidebarSignatures.get(oldSide)===signature)return;
      const next=createSidebar(data,callbacks,signature);if(oldSide.classList.contains('is-collapsed'))next.classList.add('is-collapsed');if(oldSide.classList.contains('is-drawer'))next.classList.add('is-drawer');
      callbacks.sidebarPreview?.closeWithin(oldSide);
      const active=document.activeElement;
      const focusedInside=active&&oldSide.contains(active);
      const focusKey=focusedInside&&active.dataset?.btSidebarItem;
      let restoreFocus=focusKey?next.querySelector(`[data-bt-sidebar-item="${focusKey}"]`):null;
      for(const selector of ['.bt-site-directory','.bt-sub-more']){
        const before=oldSide.querySelector(selector),after=next.querySelector(selector);
        if(!before||!after)continue;
        const previousPage=before.querySelector?.('[aria-current="page"]')?.dataset.btSidebarItem;
        const selectedPage=after.querySelector?.('[aria-current="page"]')?.dataset.btSidebarItem;
        after.open=before.open||Boolean(selectedPage&&selectedPage!==previousPage);
        if(before.firstElementChild===document.activeElement)restoreFocus=after.firstElementChild;
      }
      const scrollTop=oldSide.querySelector('.bt-sidebar-scroll')?.scrollTop||0;
      oldSide.replaceWith(next);
      next.querySelector('.bt-sidebar-scroll').scrollTop=scrollTop;
      if(focusedInside)(restoreFocus||sidebarTabStops(next)[0])?.focus({preventScroll:true});
    }
  }
  const imageLoadStates = new Map();
  // Bilibili's own image CDNs accept an `@Ww_Hh_1c` resize/crop suffix plus a
  // format extension. Cards ask for the size they actually paint, in WebP,
  // instead of the full-resolution JPEG; `progressiveImage` retries the
  // untouched URL once when a variant is rejected.
  const IMAGE_HOST = /^https:\/\/[^/]*(?:hdslb|bilivideo)\.com\//i;
  function sizedImage(src,width=0,height=0,format='webp'){
    const raw=String(src||'');
    if(!raw||!IMAGE_HOST.test(raw))return raw;
    const parts=raw.split(/(?=[?#])/);
    const bare=parts[0].split('@')[0];
    const tail=parts.slice(1).join('');
    if(!width||!height)return `${bare}${tail}`;
    return `${bare}@${Math.round(width)}w_${Math.round(height)}h_1c${format?`.${format}`:''}${tail}`;
  }
  const coverWidths=[224,320,480];
  const largeCoverWidths=[...coverWidths,672,960];
  const largeCoverSizes='(max-width: 640px) 96vw, (max-width: 1400px) 44vw, (max-width: 2000px) 28vw, 570px';
  function progressiveImage(src,box,{priority,staging,largeCover,nativeCover}){
    const full=String(src||'');
    const rendered=nativeCover||sizedImage(full,480,270);
    const settled=imageLoadStates.get(full);
    const img=e('img',settled?'bt-thumb-image is-loaded':'bt-thumb-image is-loading is-preview');
    const high=priority===true||priority==='high';
    const eager=high||priority==='ahead';
    img.alt='';img.loading=eager?'eager':'lazy';img.fetchPriority=high?'high':priority==='low'||priority==='ahead'?'low':'auto';img.decoding='async';img.dataset.btFullSrc=full;
    let srcset='';
    if(!nativeCover&&(!eager||largeCover)&&IMAGE_HOST.test(full)&&!/\s/.test(full)){
      img.width=480;img.height=270;
      img.sizes=largeCover?`${eager?'':'auto, '}${largeCoverSizes}`:'auto, 480px';
      const widths=largeCover?largeCoverWidths:coverWidths;
      srcset=widths.map(width=>`${sizedImage(full,width,width*9/16)} ${width}w`).join(', ');
    }
    const finish=state=>{
      imageLoadStates.delete(full);imageLoadStates.set(full,state);
      while(imageLoadStates.size>1024)imageLoadStates.delete(imageLoadStates.keys().next().value);
      const currentBox=img.parentElement||box;
      currentBox.classList.remove('is-image-loading');currentBox.classList.add('is-image-loaded');
      img.classList.remove('is-loading','is-preview','is-promoting');img.classList.add('is-loaded');
    };
    if(!settled)img.addEventListener('load',()=>finish('loaded'),{once:true});
    let usingOriginal=rendered===full&&!srcset;
    if(!settled||!usingOriginal)img.addEventListener('error',()=>{
      if(!usingOriginal&&img.isConnected){
        usingOriginal=true;
        img.src=full;
        img.removeAttribute('srcset');
      }else if(!settled)finish('failed');
    });
    box.classList.add('bt-thumb-progressive',settled?'is-image-loaded':'is-image-loading');
    if(staging)img.__btDeferredSrc={src:rendered,srcset};
    else{if(srcset)img.srcset=srcset;img.src=rendered;}
    return img;
  }
  function imageBox(item,callbacks={},largeCover=false){const box=e('div','bt-thumb');if(item.thumbnail){const img=progressiveImage(item.thumbnail,box,{priority:item.imagePriority,staging:callbacks.staging===true,largeCover,nativeCover:item.nativeCover});box.append(img,e('span','bt-thumb-progress-shimmer'));}else box.append(e('div','bt-thumb-placeholder','BiliTube'));if(item.duration)box.append(e('span','bt-duration',''+item.duration));return box;}
  function bindLink(node,href,callbacks){if(!node||!href)return;node.href=href;}
  function watchLaterPlayHref(item){
    const bvid=String(item&&item.bvid||'').trim();
    if(/^BV[0-9A-Za-z]+$/.test(bvid)) return `https://www.bilibili.com/video/${bvid}`;
    const source=String(item&&item.playHref||item&&item.href||'');
    const match=source.match(/[?&]bvid=(BV[0-9A-Za-z]+)/i);
    return match ? `https://www.bilibili.com/video/${match[1]}` : source;
  }
  function avatar(item){const placeholder=()=>{const p=e('span','bt-card-avatar bt-avatar-placeholder');p.append(icon('user'));return p;};if(item.avatar){const img=e('img','bt-card-avatar');img.addEventListener('error',()=>{if(img.isConnected)img.replaceWith(placeholder());},{once:true});img.src=sizedImage(item.avatar,96,96);img.alt=item.author||'';img.loading='lazy';img.decoding='async';return img;}return placeholder();}
  function watchLaterQuick(item,callbacks={}){
    if(!item||!item.bvid||!callbacks||typeof callbacks.toggleWatchLater!=='function')return null;
    if(typeof callbacks.showWatchLaterQuick==='function'&&!callbacks.showWatchLaterQuick())return null;
    const active=typeof callbacks.isWatchLater==='function'&&callbacks.isWatchLater(item);
    const button=e('button',`bt-watchlater-quick${active?' is-active':''}`);button.type='button';button.dataset.bvid=String(item.bvid||'');button.dataset.aid=String(item.aid||'');button.title=active?T('remove_watch_later','从稍后再看移除'):T('add_watch_later','稍后再看');button.setAttribute('aria-label',button.title);button.setAttribute('aria-pressed',String(Boolean(active)));button.append(icon('watchLater'));
    const stopPointer=(ev)=>{ev.stopPropagation();};const handleClick=async(ev)=>{ev.preventDefault();ev.stopPropagation();if(button.classList.contains('is-loading'))return;button.classList.add('is-loading');button.setAttribute('aria-busy','true');const current=button.closest('article')?.__btCardItem||item;const next=await callbacks.toggleWatchLater(current,button);button.classList.remove('is-loading');button.removeAttribute('aria-busy');if(typeof next==='boolean'){button.classList.toggle('is-active',next);button.setAttribute('aria-pressed',String(next));button.title=next?T('remove_watch_later','从稍后再看移除'):T('add_watch_later','稍后再看');button.setAttribute('aria-label',button.title);}};button.addEventListener('pointerdown',stopPointer);button.addEventListener('click',handleClick);return button;
  }
  function updateQuickControls(root,callbacks){
    for(const card of root.querySelectorAll('article')){
      const media=card.querySelector('.bt-card-media,.bt-search-media');if(!media)continue;
      const old=media.querySelector('.bt-watchlater-quick');
      if(callbacks.showWatchLaterQuick&&!callbacks.showWatchLaterQuick()){if(old)old.remove();}
      else if(!old){const button=watchLaterQuick(card.__btCardItem,callbacks);if(button)media.append(button);}
    }
  }
  // The full signature is pure item + flag state, so identical items in later
  // renders reuse the cached string instead of re-serializing every card.
  const signatureCache=new WeakMap();
  function cardSignature(item,callbacks={}){
    const flags=`${callbacks.showCardAuthor?callbacks.showCardAuthor():true}|${callbacks.showCardMeta?callbacks.showCardMeta():true}|${callbacks.showWatchLaterQuick?callbacks.showWatchLaterQuick():true}`;
    const cached=signatureCache.get(item);
    if(cached&&cached.flags===flags)return cached.signature;
    const signature=JSON.stringify([{...item,imagePriority:undefined},callbacks.showCardAuthor?callbacks.showCardAuthor():true,callbacks.showCardMeta?callbacks.showCardMeta():true,callbacks.showWatchLaterQuick?callbacks.showWatchLaterQuick():true]);
    signatureCache.set(item,{flags,signature});
    return signature;
  }
  function reuseCard(className,item,callbacks){
    if(!callbacks.reuseCard)return null;
    const key=String(item.bvid||item.id||item.href||''),signature=cardSignature(item,callbacks);
    const existing=callbacks.reuseCard(className,key,signature);if(!existing)return null;
    const placeholder=e('article');
    placeholder.__btCardKey=key;placeholder.__btCardSignature=signature;placeholder.__btReuseCard=existing;
    return placeholder;
  }
  function markCard(card,item,media,callbacks={}){
    card.__btCardKey=String(item.bvid||item.id||item.href||'');card.__btCardItem=item;
    card.__btCardSignature=cardSignature(item,callbacks);
    // Media identity must ignore CDN host aliases and resize suffixes: i0/i1
    // deliver the same image. Path-only keys keep that without a URL parse.
    let thumbnail=String(item.thumbnail||'');
    const bare=thumbnail.split(/[?#]/)[0];
    const cdnPath=bare.replace(/^[a-z]+:\/\/[^/?#]*\.hdslb\.com(?::\d+)?/i,'');
    if(cdnPath!==bare)thumbnail=cdnPath.split('@')[0];
    if(media)media.__btMediaKey=String(item.bvid||item.href)+' '+thumbnail;
  }
  function createCard(item,callbacks={},className='bt-video-card',largeCover=false,homeVideo=false){
    const reused=reuseCard(className,item,callbacks);if(reused)return reused;
    const card=e('article',className),media=e('div','bt-card-media'),thumbLink=e('a','bt-thumb-link');
    bindLink(thumbLink,item.href,callbacks);
    const thumb=imageBox(item,callbacks,largeCover);thumbLink.append(thumb);media.append(thumbLink);
    const quick=watchLaterQuick(item,callbacks);if(quick)media.append(quick);card.append(media);
    const row=e('div','bt-card-row'),avLink=e('a','bt-avatar-link');
    bindLink(avLink,item.authorHref||item.href,callbacks);avLink.append(avatar(item));
    const info=e('div','bt-card-info'),titleLine=e('div','bt-card-title-line');
    const titleText=item.title||T('unnamed_video','未命名视频');
    const title=e('a','bt-card-title',titleText);title.title=titleText;bindLink(title,item.href,callbacks);titleLine.append(title);
    if(item.dynamicHref){
      const discussion=e('a','bt-dynamic-discussion bt-card-discussion');
      discussion.href=item.dynamicHref;discussion.title=T('dynamic_discussion','查看动态与讨论');
      discussion.setAttribute('aria-label',discussion.title);discussion.append(icon('message'));titleLine.append(discussion);
    }
    info.append(titleLine);
    const showAuthor=!callbacks.showCardAuthor||callbacks.showCardAuthor();
    const showMeta=!callbacks.showCardMeta||callbacks.showCardMeta();
    const byline=e('div','bt-card-byline');
    if(showAuthor&&item.author){const author=e('a','bt-card-author',item.author);author.title=item.author;bindLink(author,item.authorHref||item.href,callbacks);byline.append(author);}
    if(showMeta&&item.meta)byline.append(e('div','bt-card-meta',item.meta));
    if(byline.children.length)info.append(byline);
    row.append(avLink,info);
    if(homeVideo){
      if(callbacks.openHomeRecommendationsInNewTab?.()){
        for(const link of [thumbLink,title])setVideoTarget(link,true);
      }
      row.append(createHomeVideoMore(callbacks));
    }
    card.append(row);markCard(card,item,media,callbacks);
    card.__btPreviewHost=thumb;if(callbacks.bindPreview)callbacks.bindPreview(card,item,thumb);return card;
  }
  function isRecommendationVideo(href){
    if(/^https:\/\/www\.bilibili\.com\/video\/(?:BV[0-9a-z]+|av\d+)\/?$/i.test(href))return true;
    try{const url=new URL(String(href||''),'https://www.bilibili.com/');return /^https?:$/.test(url.protocol)&&/^(?:www\.)?bilibili\.com$/i.test(url.hostname)&&/^\/video\/(?:BV[0-9a-z]+|av\d+)/i.test(url.pathname);}catch{return false;}
  }
  function setVideoTarget(link,enabled){
    if(enabled){link.setAttribute('target','_blank');link.setAttribute('rel','noopener noreferrer');}
    else {link.removeAttribute('target');link.removeAttribute('rel');}
  }
  function updateRecommendationTargets(root,enabled){
    if(root)for(const link of root.querySelectorAll('.bt-home-recommendation :is(.bt-thumb-link,.bt-card-title)'))setVideoTarget(link,enabled);
  }
  function createHomeCard(item,callbacks={},className='bt-video-card'){
    const video=isRecommendationVideo(item.href);
    return createCard(item,callbacks,`${className}${video?' bt-home-recommendation':''}`,true,video);
  }

  let homeVideoMenuId = 0;
  function createHomeVideoMore(callbacks) {
    const button = e('button','bt-icon-button bt-home-video-more');
    button.type = 'button';
    button.title = T('more_actions','更多操作');
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-expanded','false');
    button.append(icon('more'));
    bindAction(button, event => {
      event.preventDefault();
      const trigger = event.currentTarget;
      const current = trigger.nextElementSibling;
      if (current?.classList.contains('bt-home-video-menu')) {
        if (current.matches(':popover-open')) { current.hidePopover(); return; }
        current.remove();
      }
      const item = trigger.closest('.bt-home-recommendation')?.__btCardItem;
      if (!item) return;

      const menu = e('div','bt-video-actions bt-home-video-menu');
      menu.id = `bt-home-video-menu-${++homeVideoMenuId}`;
      menu.setAttribute('popover','auto');
      menu.setAttribute('role','group');
      menu.setAttribute('aria-label',trigger.title);
      const canAnchor = CSS.supports('position-try-fallbacks: flip-block');
      if (canAnchor) {
        // Name the anchor explicitly so the top-layer menu can use the button
        // inside the card's paint containment.
        trigger.style.setProperty('anchor-name', `--${menu.id}`);
        menu.style.setProperty('position-anchor', `--${menu.id}`);
      }
      const close = () => { if (menu.matches(':popover-open')) menu.hidePopover(); };
      const updateWatchLater = appendVideoActions(menu,item,callbacks,close);
      updateWatchLater?.();
      menu.querySelector('button:not(:disabled),a').autofocus = true;
      trigger.after(menu);
      trigger.setAttribute('popovertarget', menu.id);
      trigger.setAttribute('aria-controls', menu.id);
      trigger.setAttribute('aria-expanded', 'true');
      menu.addEventListener('toggle', ({newState}) => {
        if (newState !== 'closed') return;
        if (trigger.getAttribute('popovertarget') === menu.id) {
          trigger.removeAttribute('popovertarget');
          trigger.removeAttribute('aria-controls');
          trigger.setAttribute('aria-expanded','false');
          if (canAnchor) trigger.style.removeProperty('anchor-name');
        }
        menu.remove();
      });
      menu.showPopover({source:trigger});
      if (!canAnchor) positionHomeVideoMenu(menu,trigger);
    });
    return button;
  }

  function positionHomeVideoMenu(menu, button) {
    const anchor = button.getBoundingClientRect();
    const { width, height } = menu.getBoundingClientRect();
    const inset = 8, gap = 6;
    const below = innerHeight - anchor.bottom - gap - inset;
    const intendedTop = height > below && anchor.top - inset > below ? anchor.top - gap - height : anchor.bottom + gap;
    const top = Math.max(inset, Math.min(intendedTop, innerHeight - height - inset));
    const left = Math.max(inset, Math.min(anchor.right - width, innerWidth - width - inset));
    menu.style.margin = '0';
    menu.style.inset = `${top}px auto auto ${left}px`;
  }
  function withImagePriority(item,index,state){const rank=state?state.next++:index;const priority=rank<4?'high':rank<8?'low':false;return priority?{...item,imagePriority:priority}:item;}
  function heading(title,sub){const h=e('div','bt-page-heading');h.append(e('h1','',title));if(sub)h.append(e('p','',sub));return h;}
  function skeletonCard(){const card=e('article','bt-video-card bt-skeleton-card');const media=e('div','bt-card-media');media.append(e('div','bt-thumb bt-skeleton-block'));card.append(media);const row=e('div','bt-card-row');row.append(e('span','bt-card-avatar bt-skeleton-circle'));const info=e('div','bt-card-info');info.append(e('span','bt-skeleton-line is-wide'),e('span','bt-skeleton-line is-short'),e('span','bt-skeleton-line is-meta'));row.append(info);card.append(row);return card;}
  function renderSkeletonGrid(outlet,count=8){const grid=e('section','bt-video-grid bt-skeleton-grid');for(let index=0;index<count;index++)grid.append(skeletonCard());outlet.append(grid);return grid;}
  function renderSkeletonSearchList(outlet,count=4){const list=e('section','bt-search-list bt-skeleton-list');for(let index=0;index<count;index++){const row=e('article','bt-search-row bt-skeleton-search-row');const media=e('div','bt-search-media');media.append(e('div','bt-thumb bt-skeleton-block'));const info=e('div','bt-search-info');info.append(e('span','bt-skeleton-line is-wide'),e('span','bt-skeleton-line is-short'),e('span','bt-skeleton-line is-meta'));row.append(media,info);list.append(row);}outlet.append(list);return list;}
  function renderSkeletonLibraryList(outlet,count=4){const list=e('section','bt-library-list bt-skeleton-list');for(let index=0;index<count;index++){const row=e('article','bt-library-row bt-skeleton-library-row');row.append(e('div','bt-thumb bt-skeleton-block'));const info=e('div','bt-library-info');info.append(e('span','bt-skeleton-line is-wide'),e('span','bt-skeleton-line is-short'),e('span','bt-skeleton-line is-meta'));row.append(info);list.append(row);}outlet.append(list);return list;}
  function renderGrid(outlet,items,callbacks,options={}){if(!items||!items.length){if(options.loading){renderSkeletonGrid(outlet,options.count||8);return;}outlet.append(e('div','bt-empty',options.empty||T('empty_content','暂时没有读取到内容')));return;}const grid=e('section','bt-video-grid');const priorityState={next:0};for(const [index,item] of items.entries())grid.append(createCard(withImagePriority(item,index,priorityState),callbacks));outlet.append(grid);}
  function feedSentinel(feed,loading,hasMore){const n=e('div','bt-feed-sentinel');n.dataset.btFeed=feed;n.setAttribute('aria-live','polite');setFeedStatus(n,loading,hasMore);return n;}
  function setFeedStatus(node,loading,hasMore,manual=false,callbacks={},error=''){
    if(!node)return;node.classList.toggle('is-loading',Boolean(loading));node.dataset.btManual=String(manual||Boolean(error));node.dataset.btLoading=String(Boolean(loading));node.dataset.btHasMore=String(hasMore!==false);node.replaceChildren();
    if(!loading&&error){const message=e('span','bt-feed-error',error);const retry=e('button','bt-text-button bt-retry-button',T('retry_load','重试加载'));retry.type='button';bindAction(retry,()=>callbacks.retryFeed&&callbacks.retryFeed(node.dataset.btFeed));node.append(message,retry);}
    else if(!loading&&hasMore!==false&&manual){const button=e('button','bt-text-button',T('load_more','加载更多'));button.type='button';button.addEventListener('click',()=>callbacks.loadMore&&callbacks.loadMore(node.dataset.btFeed));node.append(button);}
    else node.textContent=loading?T('loading_more','正在加载更多…'):hasMore===false?T('end_of_list','已经到底了'):T('continue_browsing','继续向下浏览');
  }
  function updateFeedStatus(outlet,data,callbacks){const items=data.category==='user'?data.users||[]:data.results||data.videos||data.items||[];setFeedStatus(outlet.querySelector('[data-bt-feed]'),data.loading,data.hasMore,items.length>=300||typeof IntersectionObserver!=='function',callbacks,data.error);}
  function searchHref(path,query,filters={}){
    const url=new URL(`https://search.bilibili.com/${path}`);url.searchParams.set('keyword',query);
    if(path==='video'){url.searchParams.set('order',filters.order||'totalrank');url.searchParams.set('duration',String(filters.duration||0));}
    return url.href;
  }
  function renderSearchFilters(outlet,data){
    if(!['all','video'].includes(data.category)||!String(data.query||'').trim())return;
    const filters=data.filters||{};
    const details=e('details','bt-search-filter');
    const summary=e('summary','bt-search-filter-toggle');summary.append(icon('filter'),e('span','',T('search_filters','筛选')));details.append(summary);
    const toolbar=e('section','bt-search-filters');
    toolbar.setAttribute('aria-label',T('search_filters','筛选'));
    const orders=[[T('sort_relevance','综合排序'),'totalrank'],[T('sort_views','最多播放'),'click'],[T('sort_recent','最新发布'),'pubdate'],[T('sort_danmaku','最多弹幕'),'dm'],[T('sort_favorites','最多收藏'),'stow']];
    const durations=[[T('duration_all','全部时长'),0],[T('duration_short','10 分钟以下'),1],[T('duration_medium','10–30 分钟'),2],[T('duration_long','30–60 分钟'),3],[T('duration_extra_long','60 分钟以上'),4]];
    for(const [label,key,options] of [[T('search_sort','排序'),'order',orders],[T('search_duration','时长'),'duration',durations]]){
      const group=e('nav','bt-filter-group');group.setAttribute('aria-label',label);
      group.append(e('span','bt-filter-label',label));
      const optionsWrap=e('div','bt-filter-options');
      for(const [text,value] of options){
        const active=String(filters[key]??(key==='order'?'totalrank':0))===String(value);
        const link=e('a',`bt-chip${active?' is-active':''}`,text);
        link.href=searchHref('video',data.query||'',{...filters,[key]:value});
        if(active)link.setAttribute('aria-current','page');
        optionsWrap.append(link);
      }
      group.append(optionsWrap);toolbar.append(group);
    }
    const native=e('a','bt-search-native-filter',T('search_native_filters','B站完整筛选'));native.href=nativeHref(searchHref('video',data.query||'',filters));
    native.append(icon('external'));toolbar.append(native);details.append(toolbar);outlet.append(details);
  }
  function updateSearchRow(row,item,callbacks={}){
    const info=row.querySelector('.bt-search-info');if(!info)return;
    // Search-detail enrichment mutates items in place before calling here;
    // drop the cached signature so the row records the fresh item state.
    signatureCache.delete(item);
    if(row.__btSearchSource)signatureCache.delete(row.__btSearchSource);
    const meta=info.querySelector('.bt-card-meta'),author=info.querySelector('.bt-search-author'),description=info.querySelector('.bt-search-description');
    if(meta){meta.textContent=item.meta||'';meta.hidden=!(item.meta&&(!callbacks.showCardMeta||callbacks.showCardMeta()));}
    if(author){
      author.hidden=!(item.author&&(!callbacks.showCardAuthor||callbacks.showCardAuthor()));
      bindLink(author,item.authorHref||item.href,callbacks);author.replaceChildren(avatar(item),e('span','',item.author||''));
    }
    if(description){description.textContent=item.description||'';description.hidden=!item.description;}
    row.__btCardItem=item;row.__btCardSignature=cardSignature(item,callbacks);
  }
  function appendVideoActions(menu,item,callbacks,close){
    let updateWatchLater;
    if((item.bvid||item.aid)&&callbacks.toggleWatchLater){
      const later=e('button','bt-video-action');later.type='button';
      const label=()=>callbacks.isWatchLater&&callbacks.isWatchLater(item)?T('remove_watch_later','从稍后再看移除'):T('add_watch_later','稍后再看');
      const text=e('span','',label());later.append(icon('watchLater'),text);
      const updateLabel=()=>{text.textContent=label();};
      updateWatchLater=async()=>{
        if(later.disabled)return;
        const state=callbacks.loadWatchLaterState?.();
        if(state){
          later.disabled=true;
          try { await state; } finally { later.disabled=false; }
        }
        updateLabel();
      };
      later.addEventListener('click',async()=>{if(later.disabled)return;later.disabled=true;try{await callbacks.toggleWatchLater(item);updateLabel();}finally{later.disabled=false;close();}});menu.append(later);
    }
    const open=e('a','bt-video-action');open.href=item.href;open.target='_blank';open.rel='noopener noreferrer';open.append(icon('external'),e('span','',T('open_new_tab','在新标签页打开')));open.addEventListener('click',close);menu.append(open);
    const copy=e('button','bt-video-action');copy.type='button';copy.append(icon('share'),e('span','',T('copy_video_link','复制视频链接')));
    copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(item.href);if(callbacks.showToast)callbacks.showToast(T('link_copied','视频链接已复制'));}catch{if(callbacks.showToast)callbacks.showToast(T('copy_link_failed','复制失败，请使用浏览器复制链接'));}finally{close();}});menu.append(copy);
    return updateWatchLater;
  }
  function searchMore(item,callbacks){
    const details=e('details','bt-search-more');details.name='bt-search-more';
    const summary=e('summary','bt-icon-button bt-search-more-button');summary.title=T('more_actions','更多操作');summary.setAttribute('aria-label',summary.title);summary.append(icon('more'));details.append(summary);
    const menu=e('div','bt-video-actions bt-search-more-menu');
    const updateWatchLater=appendVideoActions(menu,item,callbacks,()=>{details.open=false;});
    if(updateWatchLater)details.addEventListener('toggle',()=>{if(details.open)updateWatchLater();});
    details.addEventListener('keydown',event=>{if(event.key==='Escape'){details.open=false;summary.focus();}});
    // The browser blurs the summary before focusing the menu item. Wait for
    // that focus transition so a mouse click is not closed before its click.
    details.addEventListener('focusout',()=>setTimeout(()=>{if(details.open&&!details.contains(document.activeElement))details.open=false;},0));
    details.append(menu);return details;
  }
  function createSearchRow(raw,callbacks={},index=8){
    const item=withImagePriority(raw,index),className=`bt-search-row kind-${item.kind||'video'}`;
    const reused=reuseCard(className,item,callbacks);
    if(reused){reused.__btSearchSource=raw;return reused;}
    const row=e('article',className);const media=e('div','bt-search-media');const a=e('a','bt-search-thumb');bindLink(a,item.href,callbacks);const thumb=imageBox(item,callbacks);a.append(thumb);media.append(a);
    if(item.kind==='video'){const quick=watchLaterQuick(item,callbacks);if(quick)media.append(quick);}
    const info=e('div','bt-search-info');const title=e('a','bt-search-title',item.title);bindLink(title,item.href,callbacks);info.append(title);
    info.append(e('div','bt-card-meta'),e('a','bt-search-author'),e('p','bt-search-description'));row.append(media,info);
    if(item.kind==='video')row.append(searchMore(item,callbacks));
    updateSearchRow(row,item,callbacks);
    markCard(row,item,media,callbacks);row.__btSearchSource=raw;row.__btPreviewHost=thumb;if(item.kind==='video'&&callbacks.bindPreview)callbacks.bindPreview(row,item,thumb);return row;
  }
  function appendFeed(outlet,route,data,previous,callbacks){
    if(!previous||data.error)return false;
    const selectors={home:'.bt-home-grid',favorites:'.bt-favorite-videos .bt-video-grid','space-upload':'.bt-video-grid','space-following':'.bt-channel-member-list','space-fans':'.bt-channel-member-list','search-user':'.bt-search-channels','search-video':'.bt-search-result-list','search-all':'.bt-search-result-list','search-bangumi':'.bt-search-result-list','search-media':'.bt-search-result-list'};
    const selector=selectors[route];if(!selector&&route!=='dynamic')return false;
    const members=route==='space-following'||route==='space-fans';
    const search=route.startsWith('search-'),searchVideos=search&&route!=='search-user';
    const field=route==='dynamic'||members?'items':route==='search-user'?'users':data.results?'results':'videos';
    const old=searchVideos?searchResultVideos(previous):previous[field]||[];
    const next=searchVideos?searchResultVideos(data):data[field]||[];
    if(!old.length||next.length<old.length||old.some((item,index)=>item!==next[index]))return false;
    if(route==='dynamic')return appendDynamic(outlet,data,previous,callbacks);
    if(members&&(data.mid!==previous.mid||data.profile!==previous.profile))return false;
    if(route==='space-fans'&&(limitedFans(data.connections)||limitedFans(previous.connections)))return false;
    if(route==='home'){
      if(data.category!==previous.category||data.homeColumns!==previous.homeColumns)return false;
      const shelves=data.shelves||[],oldShelves=previous.shelves||[];
      if(shelves.length!==oldShelves.length||shelves.some((shelf,index)=>shelf!==oldShelves[index]))return false;
      // Until every shelf has its full allotment, new cards may belong above a shelf.
      if(old.length<=homeShelves(data).length*homeBlockSize(data.homeColumns))return false;
    }
    if(route==='favorites'&&(data.selectedId!==previous.selectedId||data.searchKeyword!==previous.searchKeyword))return false;
    if(search&&(data.query!==previous.query||data.filters?.order!==previous.filters?.order||
       data.filters?.duration!==previous.filters?.duration||data.users?.[0]!==previous.users?.[0]))return false;
    const lists=outlet.querySelectorAll(selector),list=lists[lists.length-1];if(!list)return false;
    const fragment=document.createDocumentFragment(),appended=[];
    const uploadCount=searchVideos?searchUploads(data).length:0;
    for(let index=old.length;index<next.length;index++){
      let card;
      if(members)card=createChannelMember(next[index],callbacks);
      else if(route==='search-user')card=createSearchChannel(next[index],callbacks);
      else if(searchVideos)card=createSearchRow(next[index],callbacks,index+uploadCount);
      else if(route==='home')card=createHomeCard(next[index],callbacks);
      else card=createCard(next[index],callbacks);
      appended.push(card);fragment.append(card);
    }
    list.append(fragment);
    if(members&&data.connections?.total!==previous.connections?.total){
      const total=data.connections?.total||0;
      const label=outlet.querySelector('.bt-channel-directory-heading p');
      if(label)label.textContent=T('channel_directory_summary',`${total} 位用户`,[total]);
    }
    if(search){
      const count=next.length;
      const label=outlet.querySelector('.bt-search-results-head span');
      if(label)label.textContent=T('loaded_result_count',`已加载 ${count} 项`,[count]);
    }
    updateFeedStatus(outlet,data,callbacks);return appended;
  }
  function createShelfCard(item,callbacks={}){
    const card=createHomeCard(item,callbacks,`bt-video-card bt-special-card is-${item.kind||'video'}`);if(card.__btReuseCard)return card;
    const thumb=card.__btPreviewHost;
    if(thumb&&item.kind==='live'){const badge=e('span','bt-special-badge is-live','LIVE');thumb.append(badge);}
    else if(thumb&&item.kind==='bangumi'){const badge=e('span','bt-special-badge',T('anime_badge','番剧'));thumb.append(badge);}
    return card;
  }
  function renderHomeShelf(outlet,section,callbacks,priorityState){
    const shelf=e('section','bt-home-shelf');
    const head=e('div','bt-home-shelf-head');const title=e('div','bt-home-shelf-title');title.append(e('h2','',section.title||''));
    if(section.href){const more=e('a','bt-home-shelf-more',T('see_all','查看全部'));bindLink(more,section.href,callbacks);title.append(more);}head.append(title);
    const controls=e('div','bt-home-shelf-controls');const prev=e('button','bt-shelf-arrow','‹');const next=e('button','bt-shelf-arrow','›');prev.type=next.type='button';prev.setAttribute('aria-label',T('previous_videos','上一组视频'));next.setAttribute('aria-label',T('next_videos','下一组视频'));controls.append(prev,next);head.append(controls);
    const row=e('div','bt-home-shelf-row');for(const [index,item] of section.items.entries())row.append(createShelfCard(withImagePriority(item,index,priorityState),callbacks));
    const slide=(event,dir)=>{const liveRow=event.currentTarget.closest('.bt-home-shelf').querySelector('.bt-home-shelf-row');const reduced=document.documentElement.dataset.btMotion==='none'||typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;liveRow.scrollBy({left:dir*Math.max(280,liveRow.clientWidth*.82),behavior:reduced?'instant':'smooth'});};bindAction(prev,event=>slide(event,-1));bindAction(next,event=>slide(event,1));
    shelf.append(head,row);outlet.append(shelf);
  }
  function renderHomeVideoBlock(outlet,items,callbacks,priorityState){
    if(!items.length)return;
    const grid=e('section','bt-video-grid bt-home-grid');
    for(const [index,item] of items.entries())grid.append(createHomeCard(withImagePriority(item,index,priorityState),callbacks));
    outlet.append(grid);
  }
  function homeShelves(data){
    return Array.isArray(data.shelves)?data.shelves.filter(shelf=>Array.isArray(shelf?.items)&&shelf.items.length):[];
  }
  function homeBlockSize(columns=3){
    return Math.ceil(8/columns)*columns;
  }
  const homeCategoryDefs=[[T('all','全部'),'all'],[T('live','直播'),'live'],[T('anime','番剧'),'anime'],[T('knowledge','知识'),'knowledge'],[T('technology','科技'),'tech'],[T('games','游戏'),'game'],[T('music','音乐'),'music'],[T('film','影视'),'film']];
  function homeCategoryHref(key){return key==='all'?'https://www.bilibili.com/':`https://www.bilibili.com/?bilitube_category=${encodeURIComponent(key)}`;}
  function renderHome(outlet,data,callbacks){
    const category=String(data.category||'all');
    // YouTube-home composition: one sticky filter bar holding the category
    // chips and (for BiliTube) the quiet page tools on the right, then the
    // feed grid starts immediately without a section headline.
    const bar=e('div','bt-chip-bar');
    const chips=e('nav','bt-chip-row');for(const [label,key] of homeCategoryDefs){const a=e('a',`bt-chip${category===key?' is-active':''}`,label);a.href=homeCategoryHref(key);a.setAttribute('aria-current',category===key?'page':'false');chips.append(a);}
    bar.append(chips);
    const tools=outlet.querySelector(':scope > .bt-page-tools');
    if(tools){tools.classList.add('is-in-chip-bar');bar.append(tools);}
    outlet.append(bar);
    const videos=data.videos||[],shelves=homeShelves(data),priorityState={next:0};
    if(data.loading&&!videos.length&&!shelves.length){outlet.append(e('div','bt-loading-state',T('loading_home','正在为你准备内容')));renderSkeletonGrid(outlet,6);outlet.append(feedSentinel('home',true,data.hasMore));return;}
    const columns=data.homeColumns??3,blockSize=homeBlockSize(columns);
    const completeRowsEnd=videos.length-videos.length%columns;
    let cursor=0;
    for(const shelf of shelves){
      const end=Math.min(cursor+blockSize,completeRowsEnd);
      renderHomeVideoBlock(outlet,videos.slice(cursor,end),callbacks,priorityState);
      renderHomeShelf(outlet,shelf,callbacks,priorityState);
      cursor=end;
    }
    renderHomeVideoBlock(outlet,videos.slice(cursor),callbacks,priorityState);
    if(!videos.length&&!shelves.length)outlet.append(e('div','bt-empty',data.error||T('empty_content','暂时没有读取到内容')));
    outlet.append(feedSentinel('home',Boolean(data.loading),data.hasMore));
  }
  function renderSearchLanding(outlet){
    const landing=e('section','bt-search-landing');
    const symbol=e('div','bt-search-landing-icon');symbol.append(icon('search'));
    landing.append(symbol,e('h1','',T('search_bilibili','搜索 Bilibili')),e('p','',T('search_landing_hint','发现视频、UP 主、番剧与影视内容')));
    const quick=e('nav','bt-search-quick');quick.setAttribute('aria-label',T('quick_search','快捷搜索'));
    // 标签随界面语言变化，搜索词保持 B 站的关键词，避免英文界面去搜 "Trending"。
    for(const [label,term] of [[T('popular','热门'),'热门'],[T('anime','番剧'),'番剧'],[T('music','音乐'),'音乐'],[T('technology','科技'),'科技']]){
      const link=e('a','bt-text-button',label);link.href=searchHref('all',term);quick.append(link);
    }
    landing.append(quick);outlet.append(landing);
  }
  function createSearchChannel(item,callbacks,featured=false){
    const row=e('article',`bt-search-channel${featured?' is-featured':''}`);const av=e('a','bt-search-channel-avatar');bindLink(av,item.href,callbacks);
    av.setAttribute('aria-label',item.name||T('uploader','UP主'));
    if(item.avatar){const img=e('img','');img.src=sizedImage(item.avatar,240,240);img.alt=item.name||'';img.loading='lazy';img.decoding='async';av.append(img);}else av.append(icon('user'));
    const info=e('div','bt-search-channel-info');const name=e('a','bt-search-channel-name',item.name||T('uploader','UP主'));bindLink(name,item.href,callbacks);
    info.append(name,e('div','bt-search-channel-meta',item.meta||`@${item.mid||''}`));if(item.sign)info.append(e('p','bt-search-channel-sign',item.sign));
    const follow=e('button',`bt-subscribe${item.following?' is-following':''}`,item.following?T('following','已关注'):T('follow','关注'));follow.type='button';follow.setAttribute('aria-pressed',String(Boolean(item.following)));
    bindAction(follow,()=>callbacks.followSpace&&callbacks.followSpace(String(item.mid||''),Boolean(item.following)));row.append(av,info,follow);return row;
  }
  function searchUploads(data){
    return data.category==='all'?data.users?.[0]?.uploads||[]:[];
  }
  function searchResultVideos(data){
    const results=Array.isArray(data.results)?data.results:Array.isArray(data.videos)?data.videos:[];
    const uploads=searchUploads(data);
    if(!uploads.length)return results;
    const featuredIds=new Set(uploads.map(item=>item.bvid));
    return results.filter(item=>!featuredIds.has(item.bvid));
  }
  function renderSearchUploads(outlet,creator,uploads,callbacks){
    const label=T('creator_latest_uploads',`${creator.name}的最新投稿`,[creator.name]);
    const section=e('section','bt-search-uploads');section.setAttribute('aria-label',label);
    const heading=e('div','bt-search-uploads-head');heading.append(e('h2','',label));
    const all=e('a','bt-search-more-uploads',T('view_uploads','查看投稿视频'));
    bindLink(all,`${creator.href}/upload`,callbacks);all.append(icon('chevronRight'));heading.append(all);
    const list=e('div','bt-search-list');
    for(const [index,video] of uploads.entries())list.append(createSearchRow(video,callbacks,index));
    section.append(heading,list);outlet.append(section);
  }
  function renderSearch(outlet,data,callbacks){
    const q=String(data.query||'').trim();const category=String(data.category||'all');
    if(!q){renderPageTools(outlet,data,callbacks);renderSearchLanding(outlet);return;}
    const hero=e('header','bt-search-hero');hero.append(e('h1','',q));outlet.append(hero);
    const bar=e('div','bt-search-bar');
    const tabs=e('nav','bt-search-tabs');tabs.setAttribute('aria-label',T('search_categories','搜索类别'));
    const tabDefs=[[T('all','全部'),searchHref('all',q),'all'],[T('videos','视频'),searchHref('video',q,data.filters),'video'],[T('user','用户'),searchHref('upuser',q),'user'],[T('anime','番剧'),searchHref('bangumi',q),'bangumi'],[T('film','影视'),searchHref('media_ft',q),'media']];
    tabDefs.push([T('live','直播'),searchHref('live',q),'live'],[T('articles','专栏'),searchHref('article',q),'article']);
    for(const [label,href,key] of tabDefs){
      const active=category===key;const a=e('a',`bt-chip bt-search-tab${active?' is-active':''}`,label);bindLink(a,href,callbacks);
      if(active)a.setAttribute('aria-current','page');tabs.append(a);
    }
    bar.append(tabs);renderSearchFilters(bar,data);renderPageTools(bar,data,callbacks);outlet.append(bar);if(data.error)outlet.append(e('div','bt-inline-notice',data.error));
    const users=Array.isArray(data.users)?data.users:[];const visibleUsers=category==='all'?users.slice(0,1):users;
    const results=searchResultVideos(data),uploads=searchUploads(data);
    const loaded=category==='user'?visibleUsers.length:results.length;
    const resultHead=e('div','bt-search-results-head');
    const label=category==='user'?T('creator_results','UP 主结果'):category==='bangumi'?T('bangumi_results','番剧结果'):category==='media'?T('media_results','影视结果'):T('video_results','视频结果');
    resultHead.append(e('h2','',label));
    if(loaded)resultHead.append(e('span','',T('loaded_result_count',`已加载 ${loaded} 项`,[loaded])));
    if(category==='user')outlet.append(resultHead);
    if(visibleUsers.length){
      const channels=e('section','bt-search-channels');channels.setAttribute('aria-label',T('creator_results','UP 主结果'));
      for(const item of visibleUsers)channels.append(createSearchChannel(item,callbacks,category==='all'));
      outlet.append(channels);
    }
    if(uploads.length)renderSearchUploads(outlet,visibleUsers[0],uploads,callbacks);
    if(category!=='user'&&(results.length||!visibleUsers.length))outlet.append(resultHead);
    if(results.length){const list=e('section','bt-search-list bt-search-result-list');list.setAttribute('aria-label',label);for(const [index,item] of results.entries())list.append(createSearchRow(item,callbacks,index+uploads.length));outlet.append(list);}
    if(!visibleUsers.length&&!results.length){if(data.loading){outlet.append(e('div','bt-loading-state',T('loading_search','正在从 Bilibili 搜索…')));renderSkeletonSearchList(outlet,4);}else outlet.append(e('div','bt-empty',data.error||T('no_results','没有找到结果')));}
    outlet.append(feedSentinel('search',Boolean(data.loading),data.hasMore));
  }
  function createDynamicPost(item,callbacks){
    const reused=reuseCard('bt-dynamic-card',item,callbacks);if(reused)return reused;
    const card=e('article','bt-dynamic-card');const head=e('div','bt-dynamic-head');const au=e('a','bt-dynamic-author');bindLink(au,item.authorHref,callbacks);
    au.append(avatar(item),e('strong','',item.author||T('uploader','UP主')));head.append(au);
    if(item.time){const time=e(item.href?'a':'span','bt-dynamic-time',item.time);if(item.href)time.href=item.href;head.append(time);}card.append(head);
    if(item.text)card.append(e('p','bt-dynamic-text',item.text));
    if(item.original){
      const source=item.original;
      const quote=e(source.href?'a':'div','bt-dynamic-original');
      if(source.href)quote.href=source.href;
      quote.append(e('strong','',source.author||T('original_post','原动态')));
      if(source.text)quote.append(e('span','',source.text));
      card.append(quote);
    }
    if(item.images&&item.images.length){
      const images=e('div',`bt-dynamic-images count-${Math.min(item.images.length,3)}`);
      for(const [index,src] of item.images.slice(0,9).entries()){
        const img=e('img','');img.src=sizedImage(src,480,480);img.loading='lazy';img.alt=T('dynamic_image',`动态图片 ${index+1}`,[index+1]);img.decoding='async';
        if(item.href){const link=e('a','bt-dynamic-image-link');link.href=item.href;link.append(img);images.append(link);}else images.append(img);
      }
      card.append(images);
    }
    if(item.href){const discussion=e('a','bt-text-button bt-dynamic-discussion',T('dynamic_discussion','查看动态与讨论'));discussion.href=item.href;card.append(discussion);}
    markCard(card,item,null,callbacks);return card;
  }
  function appendDynamic(outlet,data,previous,callbacks){
    if(data.mode!==previous.mode)return false;
    const added=data.items.slice(previous.items.length);
    const videos=data.mode==='updates'?[]:added.filter(item=>item.video);
    const posts=data.mode==='videos'?[]:added.filter(item=>!item.video);
    const grid=outlet.querySelector('.bt-dynamic-video-grid'),feed=outlet.querySelector('.bt-dynamic-feed');
    if((videos.length&&!grid)||(posts.length&&!feed))return false;
    const appended=[];
    if(videos.length){
      const cards=videos.map((item,index)=>createCard(withImagePriority(item.video,grid.children.length+index),callbacks,'bt-video-card',true));
      grid.append(...cards);appended.push(...cards);
      const n=grid.children.length;
      grid.previousElementSibling.querySelector('span').textContent=T('loaded_video_count',`${n} 个视频`,[n]);
    }
    if(posts.length){
      const cards=posts.map(item=>createDynamicPost(item,callbacks));
      feed.append(...cards);appended.push(...cards);
      const n=feed.children.length;
      feed.previousElementSibling.querySelector('span').textContent=T('loaded_update_count',`${n} 条更新`,[n]);
    }
    updateFeedStatus(outlet,data,callbacks);
    return appended;
  }
  function renderDynamic(outlet,data,callbacks){
    const items=data.items||[];const mode=String(data.mode||'all');
    const videos=items.filter(item=>item.video).map(item=>item.video);const others=items.filter(item=>!item.video);const priorityState={next:0};
    const hero=e('header','bt-dynamic-hero');
    const title=e('div','bt-dynamic-title');title.append(e('h1','',T('dynamic','动态')),e('p','',T('dynamic_subtitle','你关注的 UP 主，最新投稿与社区更新都在这里')));hero.append(title);
    const filters=e('nav','bt-chip-row bt-dynamic-filters');filters.setAttribute('aria-label',T('dynamic_filters','动态筛选'));
    [[T('all_updates','全部动态'),'all'],[T('submitted_videos','投稿视频'),'videos'],[T('updates_only','只看动态'),'updates']].forEach(([label,key])=>{
      const a=e('a',`bt-chip${mode===key?' is-active':''}`,label);a.href=`https://t.bilibili.com/?bilitube_dynamic=${key}`;a.setAttribute('aria-current',mode===key?'page':'false');filters.append(a);
    });
    outlet.append(hero,filters);
    if(mode!=='updates'&&videos.length){
      const sectionHead=e('div','bt-dynamic-section-head');sectionHead.append(e('h2','',T('latest_videos','最新投稿')),e('span','',T('loaded_video_count',`${videos.length} 个视频`,[videos.length])));outlet.append(sectionHead);
      const grid=e('section','bt-video-grid bt-dynamic-video-grid');grid.setAttribute('aria-label',T('latest_videos','最新投稿'));
      for(const [index,video] of videos.entries())grid.append(createCard(withImagePriority(video,index,priorityState),callbacks,'bt-video-card',true));outlet.append(grid);
    }else if(mode==='videos'&&others.length)outlet.append(e('div','bt-empty',data.error||T('no_submitted_videos','暂时没有投稿视频')));
    if(mode!=='videos'&&others.length){
      const sectionHead=e('div','bt-dynamic-section-head is-community');sectionHead.append(e('h2','',T('other_updates','其他动态')),e('span','',T('loaded_update_count',`${others.length} 条更新`,[others.length])));outlet.append(sectionHead);
      const feed=e('section','bt-dynamic-feed bt-dynamic-secondary');feed.setAttribute('aria-label',T('other_updates','其他动态'));
      for(const item of others)feed.append(createDynamicPost(item,callbacks));
      outlet.append(feed);
    }
    if(!others.length&&(!videos.length||mode==='updates')){if(data.loading){outlet.append(e('div','bt-loading-state',T('loading_dynamic','正在读取动态…')));renderSkeletonGrid(outlet,6);}else outlet.append(e('div','bt-empty',data.error||T('empty_dynamic','暂时没有读取到动态')));}
    outlet.append(feedSentinel('dynamic',Boolean(data.loading),data.hasMore));
  }
  function renderWatchLater(outlet,data,callbacks){
    const videos=data.videos||[];
    const layout=e('div','bt-library-layout');
    const summary=e('section','bt-library-summary');const cover=e('div','bt-library-cover');if(videos[0]&&videos[0].thumbnail){const img=e('img','');img.src=sizedImage(videos[0].thumbnail,320,180);img.alt='';img.decoding='async';cover.append(img);}else cover.append(icon('later'));const detail=e('div','bt-library-summary-info');detail.append(e('h1','',T('watch_later_title','稍后再看')),e('p','',T('watch_later_summary',`${videos.length} 个视频 · 保留 B站观看进度`,[videos.length])));const play=navLink('https://www.bilibili.com/list/watchlater?bilitube_native=1', T('play_all','播放全部'),'later',callbacks,'bt-primary-button');if(videos.length)detail.append(play);summary.append(cover,detail);layout.append(summary);
    if(!videos.length){if(data.loading){layout.append(e('div','bt-loading-state',T('loading_watch_later','正在读取稍后再看…')));renderSkeletonLibraryList(layout,4);}else {const empty=e('div','bt-empty bt-empty-action');empty.append(e('p','',data.error||T('watch_later_empty','稍后再看列表为空')));if(!data.error){const discover=e('a','bt-text-button',T('discover_videos','去首页发现视频'));discover.href='https://www.bilibili.com/';empty.append(discover);}layout.append(empty);}outlet.append(layout);return;}
    const list=e('section','bt-library-list');const priorityState={next:0};for(const [index,raw] of videos.entries()){const item=withImagePriority(raw,index,priorityState);const reused=reuseCard('bt-library-row',item,callbacks);if(reused){list.append(reused);continue;}const row=e('article','bt-library-row');const playHref=watchLaterPlayHref(item);const a=e('a','bt-library-thumb');bindLink(a,playHref,callbacks);const thumb=imageBox(item,callbacks);if(item.progress>0){const p=e('div','bt-history-progress');const f=e('span');f.style.width=`${Math.round(item.progress*100)}%`;p.append(f);thumb.append(p);}a.append(thumb);const info=e('div','bt-library-info');const title=e('a','bt-card-title',item.title);bindLink(title,playHref,callbacks);info.append(title);if(item.author){const au=e('a','bt-card-author',item.author);bindLink(au,item.authorHref,callbacks);info.append(au);}if(item.meta)info.append(e('div','bt-card-meta',item.meta));const remove=e('button','bt-text-button bt-library-remove',T('remove','移除'));remove.type='button';remove.setAttribute('aria-label',T('remove_video_watchlater',`从稍后再看移除 ${item.title}`,[item.title]));remove.addEventListener('click',async()=>{if(remove.disabled||!callbacks.toggleWatchLater)return;remove.disabled=true;try{await callbacks.toggleWatchLater(item);}finally{remove.disabled=false;}});info.append(remove);row.append(a,info);markCard(row,item,a,callbacks);list.append(row);}layout.append(list);outlet.append(layout);
  }
  function favoriteSearch(data,callbacks={}) {
    const form=e('form','bt-favorite-search');form.setAttribute('role','search');
    const label=T('favorite_search','搜索当前收藏夹');form.setAttribute('aria-label',label);
    const input=e('input','bt-favorite-search-input');input.type='search';input.placeholder=label;input.setAttribute('aria-label',label);input.autocomplete='off';input.value=data.searchKeyword||'';input.dataset.btPreserveDraft='true';
    const clear=e('button','bt-favorite-search-clear','×');clear.type='button';clear.title=T('favorite_search_clear','清除收藏夹搜索');clear.setAttribute('aria-label',clear.title);
    const submit=e('button','bt-favorite-search-submit');submit.type='submit';submit.title=T('search','搜索');submit.setAttribute('aria-label',submit.title);submit.append(icon('search'));
    let composing=false;input.addEventListener('compositionstart',()=>{composing=true;});input.addEventListener('compositionend',()=>{composing=false;});
    form.addEventListener('submit',event=>{event.preventDefault();if(composing)return;const field=event.currentTarget.querySelector('.bt-favorite-search-input');if(callbacks.searchFavorites)callbacks.searchFavorites(field?field.value:'');});
    clear.addEventListener('click',event=>{const field=event.currentTarget.closest('form').querySelector('.bt-favorite-search-input');if(field){field.value='';field.focus();}if(callbacks.searchFavorites)callbacks.searchFavorites('');});
    form.append(input,clear,submit);return form;
  }
  function renderFavorites(outlet,data,callbacks){
    const selectedFolder=data.selectedFolder||null;outlet.append(heading(T('favorites_title','收藏夹'),T('favorites_summary','像播放列表一样浏览 B站收藏')));
    const layout=e('div','bt-favorites-layout');const folders=e('aside','bt-favorite-folders');const videos=e('section','bt-favorite-videos');
    if(selectedFolder){const summary=e('section','bt-favorite-summary');const cover=e('div','bt-favorite-summary-cover');if(selectedFolder.cover){const img=e('img','');img.src=sizedImage(selectedFolder.cover,320,180);img.alt='';img.decoding='async';cover.append(img);}else cover.append(icon('library'));const info=e('div','bt-favorite-summary-info');info.append(e('h2','',selectedFolder.title||T('favorites_title','收藏夹')),e('p','',T('favorite_video_count',`${selectedFolder.count||data.videos&&data.videos.length||0} 个视频`,[selectedFolder.count||data.videos&&data.videos.length||0])));const first=data.videos&&data.videos[0];if(first||selectedFolder.count&&selectedFolder.id){const play=e('a','bt-primary-button');play.append(icon('anime'),e('span','',T('play_all','播放全部')));const playlistHref=selectedFolder.id?`https://www.bilibili.com/medialist/play/ml${selectedFolder.id}`:first.href;bindLink(play,playlistHref,callbacks);info.append(play);}summary.append(cover,info);folders.append(summary);}
    for(const folder of data.folders||[]){const a=e('a',`bt-favorite-folder${String(folder.id)===String(data.selectedId||'')?' is-active':''}`);a.href=`https://space.bilibili.com/${data.mid}/favlist?fid=${encodeURIComponent(folder.id)}&ftype=create`;a.append(e('strong','',folder.title),e('span','',T('favorite_video_count',`${folder.count||0} 个视频`,[folder.count||0])));folders.append(a);}if(!folders.children.length)folders.append(e('div','bt-empty',T('no_favorites','没有读取到收藏夹')));
    if(data.selectedId)videos.append(favoriteSearch(data,callbacks));
    if(data.videos&&data.videos.length){const grid=e('div','bt-video-grid');const priorityState={next:0};for(const [index,item] of data.videos.entries())grid.append(createCard(withImagePriority(item,index,priorityState),callbacks));videos.append(grid);}else if(data.loading){videos.append(e('div','bt-loading-state',T('loading_favorites','正在读取收藏夹…')));renderSkeletonGrid(videos,6);}else videos.append(e('div','bt-empty',data.error||(data.searchKeyword?T('favorite_search_empty','当前收藏夹没有匹配的视频'):T('favorite_empty','这个收藏夹暂时没有读取到视频'))));if(data.videos&&data.videos.length||data.loading||data.error)videos.append(feedSentinel('favorites',Boolean(data.loading),data.hasMore));layout.append(folders,videos);outlet.append(layout);
  }
  function createChannelMember(item,callbacks){
    const row=e('article','bt-channel-member');
    const avatarLink=e('a','bt-channel-member-avatar');bindLink(avatarLink,item.href,callbacks);
    if(item.avatar){const image=e('img','');image.src=item.avatar;image.alt=item.name||'';image.loading='lazy';image.decoding='async';avatarLink.append(image);}else avatarLink.append(icon('user'));
    const info=e('div','bt-channel-member-info');
    const name=e('a','bt-channel-member-name',item.name||`UID ${item.mid}`);bindLink(name,item.href,callbacks);
    const meta=e('p','bt-channel-member-meta',`@${item.mid}`);info.append(name,meta);
    if(item.sign)info.append(e('p','bt-channel-member-sign',item.sign));
    const view=e('a','bt-channel-member-action',T('view_channel','查看频道'));bindLink(view,item.href,callbacks);
    row.append(avatarLink,info,view);return row;
  }
  function limitedFans(connections={}) {
    return connections.hasMore===false&&Number(connections.total)>(connections.items?.length||0);
  }
  function renderSpaceConnections(outlet,data,callbacks){
    const connections=data.connections||{},kind=data.route==='space-fans'?'fans':'following';
    const title=kind==='fans'?T('channel_fans_list','粉丝'):T('channel_following_list','关注');
    const list=e('section','bt-channel-directory');list.setAttribute('aria-label',title);
    const heading=e('header','bt-channel-directory-heading');
    heading.append(e('h2','',title),e('p','',T('channel_directory_summary',`${connections.total||0} 位用户`,[connections.total||0])));
    list.append(heading);
    const items=Array.isArray(connections.items)?connections.items:[];
    if(!items.length&&connections.loading){
      const skeleton=e('div','bt-channel-member-list');
      for(let index=0;index<6;index++){
        const row=e('div','bt-channel-member bt-channel-member-skeleton');
        row.append(e('span','bt-channel-member-avatar bt-skeleton-circle'));
        const info=e('div','bt-channel-member-info');info.append(e('span','bt-skeleton-line is-wide'),e('span','bt-skeleton-line is-meta'));
        row.append(info);skeleton.append(row);
      }
      list.append(skeleton);
    }else if(!items.length&&!connections.error){
      list.append(e('div','bt-empty',kind==='fans'?T('empty_fans','还没有粉丝'):T('empty_following','还没有关注任何 UP 主')));
    }else if(!items.length&&connections.error){
      const empty=e('div','bt-empty bt-channel-directory-error');empty.append(e('p','',connections.error));
      const retry=e('button','bt-text-button',T('retry_load','重试加载'));retry.type='button';bindAction(retry,()=>callbacks.retryFeed&&callbacks.retryFeed('space-relations'));empty.append(retry);list.append(empty);
    }
    if(items.length){
      const members=e('div','bt-channel-member-list');
      for(const item of items)members.append(createChannelMember(item,callbacks));
      list.append(members);
    }
    if(kind==='fans'&&limitedFans(connections)){
      list.append(e('p','bt-channel-directory-limit',T('limited_fans_list',`目前显示 ${items.length} / ${connections.total} 位粉丝，其余列表由 B 站限制访问`,[items.length,connections.total])));
    }
    if(items.length||connections.loading){
      const sentinel=feedSentinel('space-relations',Boolean(connections.loading),connections.hasMore);
      setFeedStatus(sentinel,Boolean(connections.loading),connections.hasMore,false,callbacks,items.length?connections.error||'':'');
      list.append(sentinel);
    }
    outlet.append(list);
  }
  function renderSpace(outlet,data,callbacks){
    const p=data.profile||{};const hero=e('section','bt-channel-hero');
    if(p.banner){const banner=e('img','bt-channel-banner');banner.src=sizedImage(p.banner,1280,400);banner.alt='';banner.decoding='async';banner.fetchPriority='low';hero.append(banner);}
    const info=e('div','bt-channel-info'),avatarBox=e('div','bt-channel-avatar');
    if(p.avatar){const image=e('img','');image.src=p.avatar;image.alt=p.name||'';image.decoding='async';avatarBox.append(image);}else avatarBox.append(icon('user'));
    const text=e('div','bt-channel-text');text.append(e('h1','',p.name||`UID ${data.mid||''}`));
    if(p.mid)text.append(e('p','bt-channel-meta',`@${p.mid}`));
    const stats=e('div','bt-channel-stats');
    const makeStat=(kind,value,label,href)=>{
      const formatted=Number.isFinite(Number(value))?compactCount(Number(value)):'—';
      const stat=e('a','bt-channel-stat');bindLink(stat,href,callbacks);
      stat.setAttribute('aria-label',T(kind==='fans'?'view_fans':'view_following',`查看${label}`));
      stat.append(e('strong','',formatted),e('span','',String(label).trim()));return stat;
    };
    const base=`https://space.bilibili.com/${data.mid||p.mid||''}`;
    if(p.mid){
      stats.append(makeStat('following',p.attention,T('following_count','关注'),`${base}/fans/follow`),makeStat('fans',p.fans,T('fans','粉丝'),`${base}/fans/fans`));
      if(p.archiveCount!=null){const uploads=e('a','bt-channel-stat');bindLink(uploads,`${base}/upload`,callbacks);uploads.setAttribute('aria-label',T('view_uploads','查看投稿视频'));uploads.append(e('strong','',compactCount(Number(p.archiveCount)||0)),e('span','',String(T('uploads','投稿')).trim()));stats.append(uploads);}
      text.append(stats);
    }
    if(p.sign)text.append(e('p','bt-channel-sign',p.sign));
    const isOwnSpace=Boolean(data.user&&p.mid&&String(data.user.mid)===String(p.mid));
    info.append(avatarBox,text);
    if(!isOwnSpace){
      const follow=e('button',`bt-subscribe${p.following?' is-following':''}`,p.following?T('following','已关注'):T('follow','关注'));
      follow.type='button';follow.setAttribute('aria-pressed',String(Boolean(p.following)));
      follow.addEventListener('click',async()=>{if(!callbacks.followSpace||follow.disabled)return;follow.disabled=true;follow.classList.add('is-loading');const result=await callbacks.followSpace(String(data.mid||p.mid||''),Boolean(p.following));follow.disabled=false;follow.classList.remove('is-loading');if(result){p.following=!p.following;follow.classList.toggle('is-following',p.following);follow.textContent=p.following?T('following','已关注'):T('follow','关注');follow.setAttribute('aria-pressed',String(p.following));}});
      info.append(follow);
    }
    hero.append(info);outlet.append(hero);
    const tabs=e('nav','bt-tabs');tabs.setAttribute('aria-label',T('channel_navigation','频道导航'));
    const routes=[
      [T('channel_home','主页'),base,'space-home'],[T('channel_videos','视频'),`${base}/upload`,'space-upload'],
      [T('channel_dynamic','动态'),`${base}/dynamic`,'space-dynamic'],[T('channel_collections','合集'),`${base}/lists`,'space-lists'],
      [T('channel_favorites','收藏'),`${base}/favlist`,'space-favorites'],[T('channel_following_list','关注'),`${base}/fans/follow`,'space-following'],
      [T('channel_fans_list','粉丝'),`${base}/fans/fans`,'space-fans'],
    ];
    for(const [label,href,route] of routes){const active=data.route===route;const anchor=e('a',`bt-tab${active?' is-active':''}`,label);bindLink(anchor,href,callbacks);if(active)anchor.setAttribute('aria-current','page');tabs.append(anchor);}
    outlet.append(tabs);
    if(data.route==='space-following'||data.route==='space-fans'){
      renderSpaceConnections(outlet,data,callbacks);return;
    }
    if(data.error)outlet.append(e('div','bt-inline-notice',data.error));
    renderGrid(outlet,data.videos||[],callbacks,{loading:Boolean(data.loading),count:8});
    if(data.route==='space-upload')outlet.append(feedSentinel('space',Boolean(data.loading),data.hasMore));
  }
  return { updateQuickControls, updateRecommendationTargets, updateSearchRow, nativeHref, renderPageTools, sizedImage, appendFeed, updateFeedStatus, setFeedStatus, searchHref, e, icon, createDialog, createTopbar, updateTopbar, sidebarGroups, createSidebar, createSidebarDrawer, updateChrome, createCard, renderHome, renderSearch, renderDynamic, renderWatchLater, renderFavorites, renderSpace };
});

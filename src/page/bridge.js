(() => {
  'use strict';
  if (window.__bilitubeCoreBridgeInstalled) return;
  window.__bilitubeCoreBridgeInstalled = true;

  const SOURCE = 'bilitube-bridge-core';
  const CLIENT = 'bilitube-content-core';
  const documentStartedAt=Date.now();
  const nativeData=new Map();
  const searchCategories=new Map([['','all'],['all','all'],['upuser','user'],['video','video'],['bangumi','bangumi'],['media_ft','media']]);
  function searchContext(){
    const p=new URLSearchParams(location.search);
    return JSON.stringify([location.pathname.replace(/\/$/,''),p.get('keyword')||p.get('search_query')||'',p.get('order')||'totalrank',p.get('duration')||'0',p.get('page')||'1',
      ...['tids','tid','pubtime_begin_s','pubtime_end_s','category_id','user_type','order_sort'].map(key=>p.get(key)||'0')]);
  }
  const initialSearchContext=location.hostname==='search.bilibili.com'?searchContext():null;
  let initialHomeHref='';
  if((location.pathname==='/'||location.pathname==='/index.html')&&/^(?:www\.)?bilibili\.com$/.test(location.hostname)){
    const homeParams=new URLSearchParams(location.search);
    if((homeParams.get('bilitube_category')||'all')==='all'&&homeParams.get('bilitube_native')!=='1')initialHomeHref=location.href;
  }
  let initialHomeCaptured=false, homeStateObserver=null;

  const post = (type, payload) => window.postMessage({ source: SOURCE, type, payload }, '*');
  function nativeAppReady(){
    const app=document.querySelector('#app');
    return !app||Boolean(app.__vue__&&app.__vue__._isMounted||app.__vue_app__&&app.__vue_app__._instance&&app.__vue_app__._instance.isMounted||app.__vueParentComponent&&app.__vueParentComponent.isMounted);
  }

  function safeState() {
    const state = window.__INITIAL_STATE__ || {};
    const video = state.videoData || null;
    const user = state.loginInfo || state.navInfo ||
      (typeof state.userInfo?.isLogin==='boolean' ? state.userInfo : null);
    return {
      href: location.href,
      hydrated: nativeAppReady(),
      title: document.title,
      user: user ? {
        mid: user.isLogin===false ? null : user.mid || user.uid || null,
        name: user.uname || user.name || '',
        face: user.face || user.avatar || '',
        isLogin: Boolean(user.isLogin ?? (user.mid || user.uid)),
      } : null,
      video: video ? {
        aid: video.aid || null,
        bvid: video.bvid || null,
        title: video.title || '',
        desc: video.desc || '',
        duration: video.duration || 0,
        owner: video.owner ? { mid: video.owner.mid || null, name: video.owner.name || '', face: video.owner.face || '' } : null,
        staff: Array.isArray(video.staff) ? video.staff.map(member => ({
          mid: member && member.mid || null,
          title: member && member.title || '',
          name: member && member.name || '',
          face: member && member.face || '',
        })) : [],
        stat: video.stat ? {
          view: video.stat.view || 0, like: video.stat.like || 0, coin: video.stat.coin || 0,
          favorite: video.stat.favorite || 0, share: video.stat.share || 0,
        } : null,
      } : null,
    };
  }











  function nativeRequest(rawUrl, href = location.href){
    // Most page traffic is unrelated to feed reuse (media, metrics, assets).
    if (typeof rawUrl !== 'string' || !/(?:^|\/)x\/(?:web-interface|space|relation|polymer|v2)\//.test(rawUrl)) return null;
    try{
      const url=new URL(rawUrl,href),path=url.pathname;
      if(url.hostname!=='api.bilibili.com')return null;
      const p=url.searchParams;
      if(/^\/x\/web-interface\/(?:wbi\/)?search\/(?:all(?:\/v2)?|type)$/.test(path)){
        const category=path.endsWith('/type')?({video:'video',bili_user:'user',media_bangumi:'bangumi',media_ft:'media'}[p.get('search_type')]):'all';
        if(!category)return null;
        return {type:'search',params:{keyword:p.get('keyword')||'',category,page:Number(p.get('page')||1),order:p.get('order')||'totalrank',duration:Number(p.get('duration')||0)}};
      }
      if(/^\/x\/web-interface\/(?:wbi\/)?index\/top\/feed\/rcmd$/.test(path)){
        const index=p.get('fresh_idx')??p.get('fresh_idx_1h');
        return index===null||index==='0'||index==='1'?{type:'home',params:{page:1}}:null;
      }
      if(/^\/x\/space\/(?:wbi\/)?arc\/search$/.test(path)){
        if(p.get('keyword') || Number(p.get('tid')) || (p.get('order')||'pubdate')!=='pubdate' || Number(p.get('ps')||30)!==30)return null;
        const page=Number(p.get('pn')||1);
        return {type:'space-archives',params:{mid:p.get('mid')||'',page},spaceArchive:page===1&&path==='/x/space/wbi/arc/search'};
      }
      if(path==='/x/relation/followings'||path==='/x/relation/fans'||path==='/x/relation/followers'){
        if(p.get('offset') || (p.has('ps') && Number(p.get('ps'))!==50))return null;
        return {type:'space-relations',params:{mid:p.get('vmid')||'',kind:path.endsWith('/followings')?'following':'fans',page:Number(p.get('pn')||1)}};
      }
      if(path==='/x/polymer/web-dynamic/v1/feed/all'&&(!p.has('type')||p.get('type')==='all'))return {type:'dynamic',params:{offset:p.get('offset')||''}};
      if(/^\/x\/v2\/history\/toview(?:\/web)?$/.test(path))return {type:'watchlater',params:{page:1}};
    }catch{}
    return null;
  }
  function saveNativeData(request,payload,href,startedAt=documentStartedAt){
    if(!request||!payload||payload.code!==0||!payload.data)return null;
    const snapshot={type:request.type,params:request.params,payload,href,startedAt};
    const key=JSON.stringify([snapshot.type,snapshot.params,href]);
    if(nativeData.get(key)?.startedAt>startedAt)return null;
    nativeData.delete(key);nativeData.set(key,snapshot);while(nativeData.size>8)nativeData.delete(nativeData.keys().next().value);
    return snapshot;
  }
  function publishNativeData(request,payload,href,startedAt){
    const snapshot=saveNativeData(request,payload,href,startedAt);
    if(snapshot)post('native-data',snapshot);
    if(request.spaceArchive&&snapshot){
      const mid=request.params.mid.replace(/\D/g,'');
      if(mid)post('space-archives',{mid,href,payload,startedAt});
    }
  }
  function captureInitialHome(){
    if(initialHomeCaptured||location.href!==initialHomeHref)return null;
    // Bilibili embeds the first recommendation response in its SSR Pinia state.
    const feed=window.__pinia?.feed?.data;
    const items=(feed?._rawValue??feed?._value??feed)?.recommend?.item;
    if(!Array.isArray(items)||!items.some(item=>item?.bvid&&item?.title))return null;
    initialHomeCaptured=true;
    homeStateObserver?.disconnect();
    if([...nativeData.values()].some(snapshot=>snapshot.type==='home'&&snapshot.href===initialHomeHref))return null;
    return saveNativeData({type:'home',params:{page:1}},{code:0,data:{item:items.slice()}},initialHomeHref);
  }
  function waitForInitialHome(){
    if(location.href!==initialHomeHref||document.readyState!=='loading'||typeof MutationObserver!=='function')return;
    const publish=()=>{
      const snapshot=captureInitialHome();
      if(snapshot)post('native-data',snapshot);
    };
    homeStateObserver=new MutationObserver(publish);
    homeStateObserver.observe(document.documentElement,{childList:true,subtree:true});
    // The embedded state is known when parsing ends, even if deferred
    // scripts are still holding DOMContentLoaded.
    document.addEventListener('readystatechange',()=>{
      homeStateObserver.disconnect();
      publish();
      if(!initialHomeCaptured&&location.href===initialHomeHref)post('native-home-missing',{href:initialHomeHref});
    },{once:true});
  }
  function replayNativeData(){
    captureInitialHome();
    try { captureInitialSearch(); } catch {}
    for(const snapshot of nativeData.values())if(snapshot.href===location.href)post('native-data',snapshot);
  }
  function captureInitialSearch(){
    if(initialSearchContext===null||searchContext()!==initialSearchContext)return;
    const category=searchCategories.get(location.pathname.replace(/^\/|\/$/g,''));
    if(!category)return;
    const p=new URLSearchParams(location.search);
    const params={keyword:p.get('keyword')||p.get('search_query')||'',category,page:Number(p.get('page')||1),order:p.get('order')||'totalrank',duration:Number(p.get('duration')||0)};
    if(!params.keyword.trim()||nativeData.has(JSON.stringify(['search',params,location.href])))return;

    // Current search pages embed separate Pinia responses for All and the
    // active tab. A user tab can carry both, so pick the response for the route.
    const pinia=window.__pinia;
    const embedded=category==='all'?pinia?.searchResponse?.searchAllResponse:pinia?.searchTypeResponse?.searchTypeResponse;
    for(const response of [embedded?._rawValue??embedded?._value??embedded,window.__INITIAL_STATE__?.searchData]){
      if(!response||(response.code!=null&&response.code!==0))continue;
      const data=response.data||response;
      if(Number(data.page??1)!==params.page)continue;
      const empty=data.numResults===0||data.numPages===0;
      const result=Array.isArray(data.result)?data.result:empty?[]:null;
      if(!result||(!result.length&&!empty&&!Object.hasOwn(data,'numResults')&&!Object.hasOwn(data,'numPages')))continue;
      if(category!=='all'&&result.some(item=>item?.result_type))continue;
      return saveNativeData({type:'search',params},{code:0,data:{...data,result}},location.href);
    }
    return captureSearchCards(params);
  }
  function searchCreatorCards(category){
    const cards = [], seen = new Set();
    const selector = category === 'user' ? '.b-user-info-card' : '.user-info > .info-card';
    for (const card of document.querySelectorAll(selector)) {
      const name = card.querySelector('h2 a[href*="space.bilibili.com/"]');
      if (!name) continue;
      const url = new URL(name.href, location.href);
      const mid = url.hostname === 'space.bilibili.com' && url.pathname.match(/^\/(\d+)(?:\/|$)/)?.[1];
      const uname = name.textContent.trim();
      if (!mid || !uname || seen.has(mid)) continue;
      const avatar = card.querySelector('.bili-avatar-face, .search-user-avatar img');
      const sign = card.querySelector('.user-video-desc-text, .user-content > p');
      const follow = card.querySelector('.user-actions button');
      cards.push({
        mid, uname,
        upic: avatar?.getAttribute('data-src') || avatar?.currentSrc || avatar?.src || '',
        usign: sign?.textContent.trim() || '',
        is_followed: follow?.getAttribute('aria-pressed') === 'true' || /^(?:已关注|Following)$/i.test(follow?.textContent.trim() || ''),
      });
      seen.add(mid);
      if (cards.length >= 36) break;
    }
    return cards;
  }
  function captureSearchCards(params){
    const {category,page}=params;
    if(document.readyState==='loading'||!['all','video','user'].includes(category))return;
    // The server-rendered HTML belongs to this document's query. On direct
    // page links, check that the native pagination also points at that page.
    const active=document.querySelector('.vui_pagenation--btn-num.vui_button--active');
    if(active?Number(active.textContent.trim())!==page:page!==1)return;
    const users=category==='video'?[]:searchCreatorCards(category);
    const videos=category==='user'?[]:searchVideoCards();
    if(!users.length&&!videos.length)return;
    const pages=[...document.querySelectorAll('.vui_pagenation--btn-num,.pagination .page-item')].map(node=>Number(node.textContent.trim())).filter(Number.isFinite);
    const fullPage=users.length>=36||videos.length>=42;
    const numPages=pages.length?Math.max(page,...pages):(fullPage?0:page);
    let result=category==='user'?users:videos;
    if(category==='all')result=[{result_type:'bili_user',data:users},{result_type:'video',data:videos}];
    return saveNativeData({type:'search',params},{code:0,data:{page,numPages,result}},location.href);
  }
  function searchVideoCards(){
    const cards=[],seen=new Set();
    for(const card of document.querySelectorAll('.bili-video-card,.video-list-item,.video-item')){
      if(card.closest('#bilitube-root,#bilitube-watch-layer,#bilitube-native-layer'))continue;
      const link=card.querySelector('a[href*="/video/BV"]'),match=link&&String(link.href).match(/\/video\/(BV[0-9A-Za-z]+)/);
      if(!match||seen.has(match[1]))continue;
      const title=card.querySelector('h3,[title],.title'),name=String(title&&(title.getAttribute('title')||title.textContent)||link.getAttribute('title')||link.textContent||'').trim();
      if(!name)continue;
      const img=card.querySelector('img'),author=card.querySelector('a[href*="space.bilibili.com"]'),mid=author&&String(author.href).match(/space\.bilibili\.com\/(\d+)/),duration=card.querySelector('.duration,.bili-video-card__stats__duration');
      const authorText=author&&author.textContent.trim()||'',parts=authorText.split(/\s*[·•]\s*/),last=parts[parts.length-1]||'';
      const date=parts.length>1&&/^(?:刚刚|昨天|前天|\d+\s*(?:秒|分钟|小时|天|周|个月|年)前|\d{1,4}[-/.年]\d{1,2}(?:[-/.月]\d{1,2}日?)?)$/.test(last)?parts.pop().trim():'';
      const views=card.querySelector('.bili-video-card__stats--item,.so-icon.watch-num');
      const count=views&&views.textContent.trim()||'',authorImage=author&&author.querySelector('img');
      cards.push({bvid:match[1],title:name,pic:img&&(img.currentSrc||img.src||img.getAttribute('data-src'))||'',author:parts.join(' · ').trim(),upic:authorImage&&(authorImage.currentSrc||authorImage.src)||'',mid:mid&&mid[1]||'',duration:duration&&duration.textContent.trim()||'',viewText:count,publishedText:date});seen.add(match[1]);
      if(cards.length>=60)break;
    }
    return cards;
  }

  function installNetworkObservation() {
    const nativeFetch = window.fetch;
    if (typeof nativeFetch === 'function') {
      window.fetch = function bilitubeCoreObservedFetch(...args) {
        const input=args[0],raw=typeof input==='string'||input instanceof URL?String(input):input&&input.url;
        const href=location.href,observed=nativeRequest(raw,href);
        const startedAt=observed?Date.now():0;
        const response=nativeFetch.apply(this,args);
        if(observed)response.then(result=>{
          try{result.clone().json().then(payload=>publishNativeData(observed,payload,href,startedAt)).catch(()=>{});}catch{}
        },()=>{});
        return response;
      };
    }
    const xhr = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
    if (xhr && typeof xhr.open === 'function' && typeof xhr.send === 'function') {
      const open = xhr.open;
      const send = xhr.send;
      const observedRequests = new WeakMap();
      xhr.open = function coreOpen(method, url, ...rest) {
        const href=location.href,request=nativeRequest(String(url||''),href);
        if(request)observedRequests.set(this,{request,href});
        else observedRequests.delete(this);
        return open.call(this, method, url, ...rest);
      };
      xhr.send = function coreSend(...args) {
        const observed=observedRequests.get(this);
        if (observed) {
          const startedAt=Date.now();
          this.addEventListener('loadend', () => {
            if (observedRequests.get(this)!==observed) return;
            observedRequests.delete(this);
            try {
              const payload = this.responseType === 'json' ? this.response : JSON.parse(this.responseText || 'null');
              publishNativeData(observed.request,payload,observed.href,startedAt);
            } catch {}
          }, { once: true });
        }
        return send.apply(this, args);
      };
    }
  }

  function requestSignal() {
    return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(4500) : undefined;
  }

  async function handleWriteRequest(data) {
    const id = String(data.id || '');
    if (!id) return;
    const request = data.request || {};
    const csrf = String(request.csrf || '');
    const mid = String(request.mid || '').replace(/\D/g, '');
    const signal = requestSignal();
    if (request.action === 'account-read') {
      let result = null;
      try {
        const response = await fetch('https://api.bilibili.com/x/web-interface/nav', {credentials:'include',cache:'no-store',signal});
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (payload?.code === -101) result = {code:-101};
        else if (payload?.code === 0 && payload.data) {
          const {mid,uname,face,isLogin} = payload.data;
          result = {code:0,data:{mid,uname,face,isLogin}};
        }
      } catch {}
      post('write-result',{id,result});
      return;
    }
    if (request.action === 'watchlater-read') {
      let result = null;
      for (const path of ['/x/v2/history/toview/web','/x/v2/history/toview']) {
        try {
          const response = await fetch(`https://api.bilibili.com${path}`, {credentials:'include',cache:'no-store',signal});
          result = await response.json();
          if (result && result.code === 0) break;
        } catch {}
      }
      post('write-result',{ id, result });
      return;
    }
    if (request.action === 'watchlater-toggle') {
      let aid = String(request.aid || '').replace(/\D/g, '');
      const bvid = /^BV[0-9A-Za-z]+$/.test(String(request.bvid || '')) ? String(request.bvid) : '';
      if (!csrf || !aid && !bvid) {
        post('write-result',{ id, result:{ code:-400, message:'' } });
        return;
      }
      try {
        if (!aid) {
          const response = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`, {credentials:'include',signal});
          const view = await response.json();
          aid = String(view && view.data && view.data.aid || '').replace(/\D/g, '');
        }
        if (!aid) throw new Error('Missing video ID');
        const endpoint = request.add !== false ? 'add' : 'del';
        const form = new URLSearchParams({aid,csrf});
        const response = await fetch(`https://api.bilibili.com/x/v2/history/toview/${endpoint}`, {
          method:'POST', credentials:'include', signal,
          headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8','Accept':'application/json, text/plain, */*'},
          body:form.toString(),
        });
        const result = await response.json();
        post('write-result',{ id, result:{ ...result, aid:Number(aid), bvid } });
      } catch (error) {
        post('write-result',{ id, result:{ code:-1, message:String(error && error.message || error) } });
      }
      return;
    }
    if (request.action !== 'follow' || !mid || !csrf) {
      post('write-result',{ id, result:{ code:-400, message:'' } });
      return;
    }
    const form = new URLSearchParams({ fid:mid, act:request.following ? '2' : '1', re_src:'11', csrf });
    try {
      const response = await fetch('https://api.bilibili.com/x/relation/modify', {
        method:'POST', credentials:'include', signal,
        headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8','Accept':'application/json, text/plain, */*'},
        body:form.toString(),
      });
      const result = await response.json();
      post('write-result',{ id, result });
    } catch (error) {
      post('write-result',{ id, result:{ code:-1, message:String(error && error.message || error) } });
    }
  }

  async function handleSpaceRelationsRead(data) {
    const requestId=String(data.requestId||'');
    const params=data.params||{};
    const mid=String(params.mid||'').replace(/\D/g,'');
    const kind=params.kind==='fans'?'fans':'following';
    const page=Math.max(1,Math.min(200,Number(params.page||1)||1));
    const route=location.pathname.match(/^\/(\d+)\/fans\/(?:follow|fans)\/?$/);
    if(!requestId||location.hostname!=='space.bilibili.com'||!mid||!route||route[1]!==mid){
      post('space-relations-result',{requestId,payload:{code:-400,message:'Invalid space relation request'}});
      return;
    }
    const endpoint=kind==='fans'?'fans':'followings';
    const query=new URLSearchParams({vmid:mid,pn:String(page),ps:'50'});
    try{
      const response=await fetch(`https://api.bilibili.com/x/relation/${endpoint}?${query}`,{
        credentials:'include',cache:'no-store',signal:requestSignal(),headers:{Accept:'application/json, text/plain, */*'},
      });
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      post('space-relations-result',{requestId,payload:await response.json()});
    }catch(error){
      post('space-relations-result',{requestId,payload:{code:-1,message:String(error&&error.message||error)}});
    }
  }


  function nativeVideoIdentity() {
    const video=window.__INITIAL_STATE__ && window.__INITIAL_STATE__.videoData;
    if(!video)return '';
    const owner=video.owner||{};
    const staff=Array.isArray(video.staff)?video.staff.map(member=>[
      member&&member.mid||'',member&&member.title||'',member&&member.name||'',member&&member.face||'',
    ]):[];
    return `${video.bvid||''}:${video.aid||''}:${JSON.stringify([owner.mid||'',owner.name||'',owner.face||'',staff])}`;
  }
  let lastHref = location.href;
  let lastHydrated = nativeAppReady();
  let lastVideoIdentity = nativeVideoIdentity();
  function emitNavigation() {
    lastHref = location.href;
    lastVideoIdentity = nativeVideoIdentity();
    post('navigation', safeState());
  }
  function emitNavigationIfChanged() {
    if (location.href === lastHref) {
      const hydrated=nativeAppReady(),videoIdentity=nativeVideoIdentity();
      if(hydrated!==lastHydrated||videoIdentity!==lastVideoIdentity){lastHydrated=hydrated;lastVideoIdentity=videoIdentity;post('state',safeState());}
      return;
    }
    emitNavigation();
  }
  function wrapHistory(name) {
    const original = history[name];
    if (typeof original !== 'function') return;
    history[name] = function coreHistoryWrapper(...args) {
      const out = original.apply(this, args);
      queueMicrotask(emitNavigationIfChanged);
      return out;
    };
  }

  // Only these origins can navigate to a feed that consumes native API data.
  if (['bilibili.com','www.bilibili.com','search.bilibili.com','space.bilibili.com','t.bilibili.com'].includes(location.hostname)) {
    installNetworkObservation();
  }
  wrapHistory('pushState');
  wrapHistory('replaceState');
  addEventListener('popstate', emitNavigation);
  addEventListener('hashchange', emitNavigationIfChanged);
  addEventListener('pageshow', emitNavigationIfChanged);
  if (window.navigation && typeof window.navigation.addEventListener === 'function') window.navigation.addEventListener('navigate', () => queueMicrotask(emitNavigationIfChanged));
  // History/popstate/hashchange/navigation cover normal SPA transitions; keep this only as a low-cost fallback.
  const checkVisiblePage=()=>{if(!document.hidden)emitNavigationIfChanged();};
  setInterval(checkVisiblePage,1500);
  document.addEventListener('visibilitychange',checkVisiblePage);
  addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.source !== CLIENT) return;
    const data = event.data;
    if (data.type === 'state') {post('state', safeState());replayNativeData();}
    else if (data.type === 'state-only') post('state', safeState());
    else if (data.type === 'write-api') handleWriteRequest(data);
    else if (data.type === 'space-relations-read') handleSpaceRelationsRead(data);
  });
  post('state', safeState());
  const homeSnapshot=captureInitialHome();
  if(homeSnapshot)post('native-data',homeSnapshot);
  else waitForInitialHome();
  if(initialSearchContext!==null&&document.readyState==='loading'){
    document.addEventListener('readystatechange',()=>{
      try{
        const snapshot=captureInitialSearch();
        if(snapshot)post('native-data',snapshot);
      }catch{}
    },{once:true});
  }
})();

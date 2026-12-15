(function init(root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeApiClient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createApiClient(root) {
  const snapshots=new Map(),refreshedAt=new Map(),waiting=new Set();
  const nativeTypes=new Set(['home','search','space-archives','space-relations','dynamic','watchlater']);
  const reads=new Set(['home','search','search-detail','space-archives','space-profile','space-relations','dynamic','watchlater','favorites','home-sections','home-category','account','subscriptions','sidebar-history','sidebar-dynamic','preview','search-suggest','search-default','search-trending']);
  const bridgeWaiting=new Map();let bridgeSequence=0;
  const nativeGraceMs=250;
  const homeFirstPage=key('home');
  let homeWithoutEmbeddedFeed='';
  let sessionChangedAt=0;
  function key(type,params={}){
    if(type==='search')return JSON.stringify([type,String(params.keyword||'').trim(),params.category||'all',Number(params.page||1),params.category==='video'?params.order||'totalrank':'',params.category==='video'?Number(params.duration||0):0]);
    if(type==='space-archives')return JSON.stringify([type,String(params.mid||''),Number(params.page||1)]);
    if(type==='space-relations')return JSON.stringify([type,String(params.mid||''),params.kind==='fans'?'fans':'following',Number(params.page||1)]);
    if(type==='dynamic')return JSON.stringify([type,String(params.offset||'')]);
    return JSON.stringify([type,Number(params.page||1)]);
  }
  function identity(href){
    try{return root.BiliTubePolicy.navigationIdentity(new URL(href));}catch{return href;}
  }
  const scopedKey=(id,href)=>JSON.stringify([id,href]);
  function isCurrent(scope,startedAt){
    const refresh=Math.max(sessionChangedAt,refreshedAt.get(scope)||0);
    if(refresh&&startedAt<=refresh)return false;
    return !(snapshots.get(scope)?.startedAt>startedAt);
  }
  function isNativeCurrent(type,params,href,startedAt){
    return isCurrent(scopedKey(key(type,params),identity(href)),Number(startedAt)||0);
  }
  function invalidateNativeSession(){
    sessionChangedAt=Date.now();
    snapshots.clear();
  }
  function onMessage(event){
    if(event.source!==root||!event.data||event.data.source!=='bilitube-bridge-core')return;
    if(event.data.type==='native-home-missing'){
      const href=event.data.payload?.href;
      if(typeof href!=='string'||!href)return;
      homeWithoutEmbeddedFeed=identity(href);
      for(const pending of waiting){
        if(pending.key===homeFirstPage&&pending.href===homeWithoutEmbeddedFeed)pending.send();
      }
      return;
    }
    if(event.data.type==='space-relations-result'){
      const result=event.data.payload;
      bridgeWaiting.get(String(result?.requestId||''))?.(result.payload);
      return;
    }
    if(event.data.type!=='native-data')return;
    const snapshot=event.data.payload;
    if(!snapshot||!nativeTypes.has(snapshot.type)||!snapshot.payload||snapshot.payload.code!==0||!snapshot.payload.data)return;
    const id=key(snapshot.type,snapshot.params),href=identity(snapshot.href);
    const scope=scopedKey(id,href),startedAt=Number(snapshot.startedAt)||0;
    if(!isCurrent(scope,startedAt))return;
    snapshots.delete(scope);snapshots.set(scope,{payload:snapshot.payload,startedAt,at:Date.now()});
    while(snapshots.size>8)snapshots.delete(snapshots.keys().next().value);
    for(const pending of waiting)if(pending.key===id&&pending.href===href)pending.finish(snapshot.payload);
  }
  if(root&&typeof root.addEventListener==='function')root.addEventListener('message',onMessage);
  function request(type, params = {}, options = {}) {
    return new Promise((resolve) => {
      // Cancel the native-response grace period and release timers on route
      // departure. Already dispatched extension messages remain non-abortable.
      const signal=reads.has(type)?options.signal:null;
      if(signal&&signal.aborted){resolve(null);return;}
      const preferNative=params.nativeFirst&&!params.forceFresh&&nativeTypes.has(type),pageContextRead=type==='space-relations'&&root.location&&root.location.hostname==='space.bilibili.com',id=key(type,params),href=root.location&&identity(root.location.href);
      const scope=scopedKey(id,href);
      const nativeSearch=preferNative&&type==='search';
      const homeGraceUntil=preferNative&&id===homeFirstPage?Date.now()+nativeGraceMs:0;
      if(params.forceFresh&&nativeTypes.has(type)){
        snapshots.delete(scope);
        refreshedAt.delete(scope);refreshedAt.set(scope,Date.now());
        while(refreshedAt.size>32)refreshedAt.delete(refreshedAt.keys().next().value);
      }
      let settled=false,dispatched=false,backup=null,deadline=null,bridgeRequestId='',fallbackValue=null;
      let onParserReady=null;
      let fallbackDone=false;
      const pending={key:id,href,send,finish(value){
        if(settled)return;settled=true;clearTimeout(backup);clearTimeout(deadline);waiting.delete(pending);
        if(bridgeRequestId)bridgeWaiting.delete(bridgeRequestId);
        if(onParserReady)root.document.removeEventListener('readystatechange',onParserReady);
        if(signal)signal.removeEventListener('abort',abort);
        resolve(value);
      }};
      const abort=()=>pending.finish(null);
      if(signal)signal.addEventListener('abort',abort,{once:true});
      const wireParams={...params};delete wireParams.nativeFirst;
      const finishFallback=(value)=>{
        if(settled)return;
        if(!pageContextRead){
          // The worker can fail before the page parser reaches the embedded results.
          if(nativeSearch&&value?.code!==0&&root.document?.readyState==='loading'){
            fallbackValue=value;
            if(root.document.addEventListener) {
              onParserReady=()=>{
                onParserReady=null;
                // The bridge publishes the embedded results in a separate message task.
                backup=setTimeout(()=>pending.finish(fallbackValue),nativeGraceMs);
              };
              root.document.addEventListener('readystatechange',onParserReady,{once:true});
            }
            return;
          }
          const remaining=homeGraceUntil-Date.now();
          // A fast error still leaves the original window for native data.
          if(value?.code!==0&&remaining>0)backup=setTimeout(()=>pending.finish(value),remaining);
          else pending.finish(value);
          return;
        }
        fallbackDone=true;fallbackValue=value;
        if(!bridgeWaiting.has(bridgeRequestId))pending.finish(value);
      };
      function send(){
        if(settled||dispatched)return;
        dispatched=true;clearTimeout(backup);backup=null;
        try{chrome.runtime.sendMessage({source:'bilitube-api',type,params:wireParams},response=>{
          if(chrome.runtime.lastError)return finishFallback(null);
          finishFallback(response&&response.ok?response.data:null);
        });}catch{finishFallback(null);}
      }
      deadline=setTimeout(()=>pending.finish(fallbackValue),reads.has(type)?5000:10000);
      if(pageContextRead){
        if(preferNative){
          const known=snapshots.get(scope);
          if(known&&Date.now()-known.at<10000){pending.finish(known.payload);return;}
          waiting.add(pending);
        }
        bridgeRequestId=`btr-${Date.now()}-${++bridgeSequence}`;
        const receivePageResult=value=>{
          if(value && typeof value.code==='number' && value.code!==-1){pending.finish(value);return;}
          bridgeWaiting.delete(bridgeRequestId);
          if(fallbackDone)pending.finish(fallbackValue);
          else send();
        };
        bridgeWaiting.set(bridgeRequestId,receivePageResult);
        backup=setTimeout(send,700);
        try{root.postMessage({source:'bilitube-content-core',type:'space-relations-read',requestId:bridgeRequestId,params:wireParams},'*');}catch{receivePageResult(null);}
        return;
      }
      if(preferNative){
        const known=snapshots.get(scope);
        if(known&&Date.now()-known.at<10000){pending.finish(known.payload);return;}
        waiting.add(pending);
        // The homepage bridge has already ruled out a server-embedded feed.
        // Keep accepting native network responses while the fallback runs.
        if(id===homeFirstPage&&href===homeWithoutEmbeddedFeed)send();
        else if(id===homeFirstPage&&options.reuseHomeCovers){
          backup=setTimeout(()=>{
            // The HTML already contains the native recommendations. A busy
            // parser can delay delivery of the matching feed message a little.
            // A definitive "missing" signal still calls send immediately.
            if(root.document?.querySelector?.('#app img[src*="web-home-common-cover"],#app source[srcset*="web-home-common-cover"]')){
              backup=setTimeout(send,150);
            }else send();
          },nativeGraceMs);
        }else backup=setTimeout(send,nativeGraceMs);
      }else send();
    });
  }
  return { request, isNativeCurrent, invalidateNativeSession };
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/background.js'), 'utf8');

function storageHarness(stored) {
  let receive;
  const local={get:async()=>structuredClone(stored),set:async patch=>Object.assign(stored,patch)};
  vm.runInNewContext(source,{chrome:{storage:{local},runtime:{onMessage:{addListener:fn=>{receive=fn;}}}}});
  return (type, fields)=>new Promise(resolve=>{
    assert.equal(receive({source:'bilitube-control',type,...fields},{},resolve),true);
  });
}

test('simultaneous settings patches from content and options preserve stored fields',async()=>{
  const stored={bilitubeCoreSettings:{enabled:true,theme:'light'}};
  const control=storageHarness(stored);
  const update=patch=>control('update-settings',{patch});
  const replies=await Promise.all([update({theme:'dark'}),update({glassMode:true})]);
  assert.ok(replies.every(reply=>reply.ok));
  assert.deepEqual({...stored.bilitubeCoreSettings},{enabled:true,theme:'dark',glassMode:true});
});

test('sidebar edits on two settings pages preserve independent and existing choices',async()=>{
  const stored={bilitubeSidebarHiddenItems:['from-older-version','movies']};
  const control=storageHarness(stored);
  await Promise.all([
    control('update-sidebar',{patch:{home:false,movies:true}}),
    control('update-sidebar',{patch:{history:false}}),
  ]);
  assert.deepEqual(Array.from(stored.bilitubeSidebarHiddenItems),['from-older-version','home','history']);
});

test('search history edits serialize and clearing the shared list prevents legacy copies returning',async()=>{
  const stored={};
  const control=storageHarness(stored);
  const edit=(action,keyword,legacy=['old-domain'])=>control('update-search-history',{edit:{action,keyword},legacy});
  await Promise.all([edit('add','first'),edit('add','second')]);
  assert.deepEqual(Array.from(stored.bilitube_search_history,row=>row.value),['second','first','old-domain']);
  await Promise.all([edit('add','third'),edit('remove','first')]);
  assert.deepEqual(Array.from(stored.bilitube_search_history,row=>row.value),['third','second','old-domain']);
  await edit('clear');
  await edit('add','current',['old-domain','other-origin']);
  assert.deepEqual(Array.from(stored.bilitube_search_history,row=>row.value),['current']);
});

function createHarness(mockFetch) {
  const urls = [];
  const storageWrites = [];
  let listener = null;
  const sandbox = {
    BiliTubeWbi:require('../src/core/wbi'),
    URL,
    URLSearchParams,
    Promise,
    Date,
    Map,
    String,
    Number,
    Math,
    AbortSignal,
    encodeURIComponent,
    fetch: async (url, options) => {
      urls.push(String(url));
      if (mockFetch) return mockFetch(String(url), options);
      return { ok:true, json:async()=>({ code:0, data:{ item:[], list:[], cursor:{} } }) };
    },
    chrome:{ storage:{local:{set:async fields=>storageWrites.push(fields)}}, runtime:{ onMessage:{ addListener(fn){ listener=fn; } } } },
  };
  vm.runInNewContext(source, sandbox, { filename:'background.js' });
  async function request(type, params={}, sender={documentId:'fixture-document'}) {
    return new Promise((resolve, reject) => {
      if (!listener) return reject(new Error('listener missing'));
      const async = listener({ source:'bilitube-api', type, params }, sender, response => resolve(response));
      if (!async) reject(new Error('listener did not stay open'));
    });
  }
  return { urls, request, storageWrites };
}

test('refresh bypasses cached reads and invalidates later pages of that feed',async()=>{
  const h=createHarness();
  await h.request('dynamic',{offset:''});await h.request('dynamic',{offset:'next'});
  await h.request('dynamic',{offset:''});assert.equal(h.urls.length,2);
  await h.request('dynamic',{offset:'',forceFresh:true});assert.equal(h.urls.length,3);
  await h.request('dynamic',{offset:'next'});assert.equal(h.urls.length,4);
  await h.request('dynamic',{offset:'next'});assert.equal(h.urls.length,4);
});

test('favorite resources load from the first usable folder, including a media_id-only folder', async () => {
  const folders = [null, {}, {id:'unavailable'}, {media_id:42, title:'Default'}, {id:43, title:'Other'}];
  const h = createHarness(async url => ({ok:true, json:async () => ({
    code:0, data:url.includes('/folder/') ? {list:folders} : {medias:[{bvid:'BVfavorite'}]},
  })}));
  const response = await h.request('favorites', {mid:'123'});
  assert.equal(response.data.mediaId, '42');
  assert.equal(response.data.resources.data.medias[0].bvid, 'BVfavorite');
  assert.ok(h.urls.some(url => new URL(url).searchParams.get('media_id') === '42'));
});

test('home followed shelf and Dynamic share the first read, including its in-flight request', async () => {
  const h = createHarness();
  const shelf = {sections:['followed']};
  const [home, dynamic] = await Promise.all([h.request('home-sections', shelf), h.request('dynamic')]);
  assert.equal(home.data.followed, dynamic.data);
  assert.equal(h.urls.length, 1);
  await h.request('dynamic', {offset:'older'});
  await h.request('home-sections', {...shelf, forceFresh:true});
  assert.equal(h.urls.length, 3);
  await h.request('dynamic', {offset:'older'});
  await h.request('dynamic');
  assert.equal(h.urls.length, 3);
  await h.request('dynamic', {forceFresh:true});
  await h.request('home-sections', shelf);
  assert.equal(h.urls.length, 4);
});

test('history replacement request is retired in favor of native history', async () => {
  const h=createHarness();
  const result=await h.request('history',{max:123,business:'archive',viewAt:456});
  assert.equal(result.data,null);
  assert.equal(h.urls.length,0);
});

test('sidebar preview accepts only fixed first-page reads and never saves account data',async()=>{
  const h=createHarness(async (_url,options)=>{
    assert.equal(options.method || 'GET','GET');
    assert.equal(options.credentials,'include');
    assert.equal(options.cache,'no-store');
    return {ok:true,json:async()=>({code:0,data:{list:[]}})};
  });
  for(const kind of ['sidebar-history','sidebar-dynamic']){
    const response=await h.request(kind,{max:42,type:'article',offset:'older',ps:100});
    assert.equal(response.ok,true);
  }
  assert.deepEqual(h.urls,[
    'https://api.bilibili.com/x/web-interface/history/cursor?type=archive&ps=20',
    'https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?type=video',
  ]);
  assert.deepEqual(h.storageWrites,[]);
});

test('watch-later mutations and page-origin fallback invalidate cached lists', async () => {
  let reads=0;
  const h=createHarness(async url=>{
    if(url.endsWith('/history/toview/web'))reads++;
    return {ok:true,json:async()=>url.endsWith('/history/toview/add')?{code:-101}:{code:0,data:{list:[]}}};
  });
  await h.request('watchlater');await h.request('watchlater');
  assert.equal(reads,1);
  await h.request('watchlater-toggle',{bvid:'BVtest',aid:42,csrf:'fixture',add:true});
  await h.request('watchlater');assert.equal(reads,2);
  await h.request('watchlater-invalidate');
  await h.request('watchlater');assert.equal(reads,3);
});

test('Watch Later notifies other tabs after successful writes and same-site writes only', async () => {
  let code=-101;
  const h=createHarness(async()=>({ok:true,json:async()=>({code})}));
  const params={aid:42,bvid:'BVtest',csrf:'fixture',clientId:'first-page'};
  await h.request('watchlater-toggle',params);
  assert.equal(h.storageWrites.length,0);
  code=0;
  await h.request('watchlater-toggle',params);
  await h.request('watchlater-invalidate',{clientId:'second-page'});
  const notices=h.storageWrites.map(fields=>fields.bilitubeWatchLaterUpdated);
  assert.deepEqual(notices.map(notice=>notice.clientId),['first-page','second-page']);
  assert.notEqual(notices[0].revision,notices[1].revision);
  assert.deepEqual(Object.keys(notices[0]).sort(),['clientId','revision']);
});

test('Watch Later lists are not reused by newly opened pages from another session', async () => {
  let bvid='BVA';
  const h=createHarness(async()=>({ok:true,json:async()=>({code:0,data:{list:[{bvid}]}})}));
  const a={documentId:'first'}, b={documentId:'second'};
  assert.equal((await h.request('watchlater',{},a)).data.data.list[0].bvid,'BVA');
  bvid='BVB';
  assert.equal((await h.request('watchlater',{},b)).data.data.list[0].bvid,'BVB');
  assert.equal((await h.request('watchlater',{},a)).data.data.list[0].bvid,'BVA');
  assert.equal((await h.request('watchlater',{forceFresh:true},a)).data.data.list[0].bvid,'BVB');
  bvid='BVC';
  assert.equal((await h.request('watchlater',{},{})).data.data.list[0].bvid,'BVC');
  await h.request('watchlater-invalidate');
  assert.equal((await h.request('watchlater',{},b)).data.data.list[0].bvid,'BVC');
});

test('new documents cannot inherit another document’s personalized data', async () => {
  let session = 'first';
  const h=createHarness(async url => ({ok:true, json:async () => ({
    code:0, data:url.includes('/fav/folder/') ? {session,list:[{id:42}]} : {session},
  })}));
  const older={documentId:'older'}, current={documentId:'current'};
  const read = async (type, params, sender) => (await h.request(type,params,sender)).data;
  const source = async (type, params, sender) => {
    const payload = await read(type,params,sender);
    return (payload.followed || payload.resources || payload).data.session;
  };
  const reads = [
    ['account',{}], ['subscriptions',{}], ['dynamic',{}], ['home-sections',{sections:['followed']}],
    ['favorites',{mid:123}], ['space-profile',{mid:123}], ['space-relations',{mid:123,kind:'fans'}],
  ];
  for (const [type, params] of reads) assert.equal(await source(type,params,older),'first');
  session='second';
  for (const [type, params] of reads) assert.equal(await source(type,params,current),'second',type);
  assert.equal(await source('dynamic',{},older),'first');
  assert.equal(await source('dynamic',{forceFresh:true},older),'second');
});

test('a new session in the same document reads fresh personalized results', async () => {
  let session='first';
  const h=createHarness(async()=>({ok:true,json:async()=>({code:0,data:{session}})}));
  const requests=[['account',{}],['home',{page:1}],['dynamic',{}],['search',{keyword:'fixture'}],['space-profile',{mid:42}]];
  for(const [type,params] of requests)assert.equal((await h.request(type,params)).data.data.session,'first');
  session='second';
  for(const [type,params] of requests)assert.equal((await h.request(type,{...params,sessionVersion:1})).data.data.session,'second',type);
  for(const [type,params] of requests)assert.equal((await h.request(type,{...params,sessionVersion:1})).data.data.session,'second',type);
});

test('a successful follow, including the same-site fallback, invalidates all cached copies of that creator profile', async () => {
  let following = false;
  const h=createHarness(async (url, options) => ({ok:true, json:async () => {
    if (options.method === 'POST') following = true;
    return {code:0,data:{following}};
  }}));
  const sources=[{documentId:'first'},{documentId:'second'}];
  const read = async (source, mid=42) => (await h.request('space-profile',{mid},source)).data.data.following;
  assert.deepEqual(await Promise.all(sources.map(source=>read(source))),[false,false]);
  assert.equal(await read(sources[0],43),false);
  await h.request('space-follow',{mid:42,csrf:'fixture',following:false},sources[0]);
  assert.deepEqual(await Promise.all(sources.map(source=>read(source))),[true,true]);
  assert.equal(await read(sources[0],43),false);
  following=false;
  await h.request('space-profile-invalidate',{mid:42},sources[1]);
  assert.deepEqual(await Promise.all(sources.map(source=>read(source))),[false,false]);
});

test('Watch Later tries the legacy endpoint after the web endpoint fails at HTTP level', async () => {
  const list = [{bvid:'BVtest'}];
  const h = createHarness(async url => url.endsWith('/web')
    ? {ok:false,status:503}
    : {ok:true,json:async () => ({code:0,data:{list}})});
  const result = await h.request('watchlater');
  assert.equal(result.data.data.list, list);
  assert.equal(h.urls.length, 2);
});

test('Watch Later and follow writes give fetch an abort deadline', async () => {
  const h = createHarness(async (_url, options) => {
    assert.equal(options.method, 'POST');
    assert.ok(options.signal instanceof AbortSignal);
    return {ok:true,json:async () => ({code:0})};
  });
  const later = await h.request('watchlater-toggle', {aid:42, csrf:'fixture', add:true});
  const follow = await h.request('space-follow', {mid:7, csrf:'fixture', following:false});
  assert.equal(later.data?.code, 0);
  assert.equal(follow.data?.code, 0);
});

test('guest pagination reuses signing keys without caching a signed-out profile', async () => {
  const nav={code:-101,data:{isLogin:false,wbi_img:{
    img_url:'https://i0.hdslb.com/bfs/wbi/12345678901234567890123456789012.png',
    sub_url:'https://i0.hdslb.com/bfs/wbi/22345678901234567890123456789012.png',
  }}};
  const h=createHarness(async url=>({ok:true,json:async()=>url.endsWith('/nav')?nav:{code:0,data:{item:[]}}}));
  await h.request('account');
  await h.request('home',{page:2});
  assert.deepEqual(h.urls.map(url=>new URL(url).pathname),['/x/web-interface/nav','/x/web-interface/wbi/index/top/feed/rcmd']);
  await h.request('account');
  assert.equal(h.urls.filter(url=>url.endsWith('/nav')).length,2);
});

test('home page two generates a distinct fresh_idx request', async () => {
  const h=createHarness();
  await h.request('home',{page:2});
  const requestUrl=h.urls.find(value=>value.includes('/index/top/feed/rcmd'));
  assert.ok(requestUrl,'recommendation request missing');
  const url=new URL(requestUrl);
  assert.equal(url.searchParams.get('fresh_idx'),'2');
  assert.equal(url.searchParams.get('ps'),'30');
});

test('silent preview uses the smallest AVC stream and keeps a distinct CDN mirror', async () => {
  const h = createHarness(async () => ({ ok:true, json:async () => ({
    code:0,
    data:{dash:{video:[
      {codecid:7, bandwidth:800, baseUrl:'https://fast.bilivideo.com/large.m4s'},
      {codecid:12, bandwidth:200, baseUrl:'https://fast.bilivideo.com/hevc.m4s'},
      {codecid:7, bandwidth:400, base_url:'https://edge.example.com/small.m4s', backup_url:[
        'http://fast.bilivideo.com/small.m4s', 'https://fast.bilivideo.com/small.m4s', 'https://mirror.bilivideo.com/small.m4s',
      ]},
    ]}},
  }) }));
  const { data } = await h.request('preview', {bvid:'BVtest',cid:42});
  assert.deepEqual({...data}, {
    bvid:'BVtest',
    url:'https://fast.bilivideo.com/small.m4s',
    backupUrl:'https://mirror.bilivideo.com/small.m4s',
  });
  assert.equal(h.urls.length, 1);
  const request = new URL(h.urls[0]);
  assert.equal(request.searchParams.get('fnval'), '16');
  assert.equal(request.searchParams.get('cid'), '42');
});

test('preview chooses the next playable AVC stream when the smallest variant has no URL', async () => {
  const h = createHarness(async url => ({ok:true, json:async () => ({code:0,data:
    new URL(url).searchParams.get('fnval')==='16'
      ? {dash:{video:[{codecid:7,bandwidth:64},{codecid:7,bandwidth:128,base_url:'https://cdn.bilivideo.com/play.m4s'}]}}
      : {durl:[]},
  })}));
  const {data}=await h.request('preview',{bvid:'BVtest',cid:42});
  assert.equal(data.url,'https://cdn.bilivideo.com/play.m4s');
  assert.equal(h.urls.length,1);
});

test('preview keeps the direct MP4 lookup when there is no usable AVC stream', async () => {
  const h = createHarness(async url => ({ ok:true, json:async () => ({
    code:0,
    data:new URL(url).searchParams.get('fnval') === '16'
      ? {dash:{video:[{codecid:12,baseUrl:'https://fast.bilivideo.com/hevc.m4s'}]}}
      : {durl:[{url:'http://fast.bilivideo.com/preview.mp4'}]},
  }) }));
  const { data } = await h.request('preview', {bvid:'BVtest',cid:42});
  assert.equal(data.url, 'https://fast.bilivideo.com/preview.mp4');
  assert.equal(data.backupUrl, '');
  assert.equal(h.urls.length, 2);
});

test('favorite search is scoped to one folder and caches each keyword and page separately', async () => {
  const h=createHarness();
  const params={mid:'123',mediaId:'42',keyword:'  相机 & 猫  ',page:1};
  await h.request('favorites',params);
  await h.request('favorites',params);
  await h.request('favorites',{...params,page:2});
  await h.request('favorites',{...params,keyword:'其他'});
  await h.request('favorites',{...params,mediaId:'43'});
  const urls=h.urls.filter(url=>url.includes('/x/v3/fav/resource/list')).map(url=>new URL(url));
  assert.equal(urls.length,4);
  assert.equal(urls[0].searchParams.get('media_id'),'42');
  assert.equal(urls[0].searchParams.get('type'),'0');
  assert.equal(urls[0].searchParams.get('keyword'),'相机 & 猫');
  assert.equal(urls[0].searchParams.get('pn'),'1');
  assert.equal(urls[1].searchParams.get('pn'),'2');
  assert.equal(urls[1].searchParams.get('keyword'),'相机 & 猫');
  assert.equal(urls[2].searchParams.get('keyword'),'其他');
  assert.equal(urls[3].searchParams.get('media_id'),'43');
});

test('a known favorite folder starts its resource read while the folder list is pending', async () => {
  let release;
  const folderGate = new Promise(resolve => { release = resolve; });
  const h = createHarness(async url => {
    if (url.includes('/folder/')) {
      await folderGate;
      return {ok:true, json:async () => ({code:0, data:{list:[{id:'7'}]}})};
    }
    return {ok:true, json:async () => ({code:0, data:{medias:[], has_more:true}})};
  });
  const selectedFolder = h.request('favorites', {mid:'123', mediaId:'42'});
  const defaultFolder = h.request('favorites', {mid:'123'});
  await new Promise(resolve => setImmediate(resolve));
  const earlyUrls = h.urls.slice();
  release();

  const [selected, fallback] = await Promise.all([selectedFolder, defaultFolder]);
  assert.equal(earlyUrls.length, 2);
  assert.ok(earlyUrls.some(url => url.includes('/resource/list?media_id=42&')));
  assert.ok(h.urls.some(url => url.includes('/resource/list?media_id=7&')));
  assert.equal(selected.data.mediaId, '42');
  assert.equal(fallback.data.mediaId, '7');
  assert.equal(selected.data.hasMore, true);
});

test('home category uses a public region ranking endpoint', async () => {
  const h=createHarness();
  await h.request('home-category',{category:'tech'});
  const url=new URL(h.urls.find(value=>value.includes('/ranking/v2')));
  assert.equal(url.searchParams.get('rid'),'188');
  assert.equal(url.searchParams.get('type'),'all');
});

test('home sections request only selected sources and reuse their caches independently', async () => {
  const h=createHarness();
  const live=await h.request('home-sections',{sections:['live','live','invalid']});
  assert.deepEqual(Object.keys(live.data),['live']);
  assert.equal(h.urls.length,1);
  assert.ok(h.urls[0].includes('getMoreRecList'));
  await h.request('home-sections',{sections:['live','popular']});
  assert.equal(h.urls.length,2);
  assert.ok(h.urls[1].includes('/popular'));
  await h.request('home-sections',{sections:['live'],forceFresh:true});
  assert.equal(h.urls.length,3);
  await h.request('home-sections',{sections:[]});
  assert.equal(h.urls.length,3);
});

test('a slow or failed shelf does not block another category or poison its cache', async () => {
  let finishPopular, liveAttempts=0;
  const h=createHarness(async url=>{
    if(url.includes('/popular'))await new Promise(resolve=>{finishPopular=resolve;});
    if(url.includes('getMoreRecList')&&++liveAttempts===1)throw new Error('unavailable');
    return {ok:true,json:async()=>({code:0,data:{list:[]}})};
  });
  const combined=h.request('home-sections',{sections:['live','popular']});
  while(!finishPopular)await new Promise(resolve=>setImmediate(resolve));
  const live=await h.request('home-sections',{sections:['live']});
  assert.equal(live.data.live.code,0);
  assert.equal(liveAttempts,2);
  finishPopular();
  const result=await combined;
  assert.equal(result.data.live,null);
  assert.equal(result.data.popular.code,0);
  await h.request('home-sections',{sections:['live']});
  assert.equal(liveAttempts,2);
});

test('account background request uses the Bilibili nav endpoint', async () => {
  const h=createHarness();
  await h.request('account');
  const url=new URL(h.urls.at(-1));
  assert.equal(url.pathname,'/x/web-interface/nav');
});

test('account and WBI startup share one concurrent nav request', async () => {
  const h=createHarness();
  await Promise.all([h.request('home'),h.request('account')]);
  assert.equal(h.urls.filter(url=>new URL(url).pathname==='/x/web-interface/nav').length,1);
});

test('search forwards sort and duration and isolates cached variants', async () => {
  const h=createHarness();
  await h.request('search',{keyword:'demo',category:'video',order:'click',duration:2});
  await h.request('search',{keyword:'demo',category:'video',order:'pubdate',duration:4});
  const urls=h.urls.filter(url=>url.includes('/search/type')).map(url=>new URL(url));
  assert.equal(urls.length,2);
  assert.equal(urls[0].searchParams.get('order'),'click');assert.equal(urls[0].searchParams.get('duration'),'2');
  assert.equal(urls[1].searchParams.get('order'),'pubdate');assert.equal(urls[1].searchParams.get('duration'),'4');
  await h.request('search',{keyword:'bad',category:'video',order:'invalid',duration:99});
  const fallback=new URL(h.urls.at(-1));
  assert.equal(fallback.searchParams.get('order'),'totalrank');assert.equal(fallback.searchParams.get('duration'),'0');
});

test('visible search detail reads share a bounded video-view cache and reject invalid IDs', async () => {
  const h=createHarness();
  await Promise.all([h.request('search-detail',{bvid:'BVtest123'}),h.request('search-detail',{bvid:'BVtest123'})]);
  assert.equal(h.urls.length,1);assert.equal(new URL(h.urls[0]).pathname,'/x/web-interface/view');
  assert.equal(new URL(h.urls[0]).searchParams.get('bvid'),'BVtest123');
  await h.request('search-detail',{bvid:'BVtest/../../'});assert.equal(h.urls.length,1);
});

test('background cache stays bounded and pending reads cannot restore invalidated entries', async () => {
  const sandbox={chrome:{runtime:{onMessage:{addListener(){}}}}};
  vm.createContext(sandbox);vm.runInContext(source,sandbox);
  await vm.runInContext("Promise.all(Array.from({length:600},(_,i)=>cached('item:'+i,1000,()=>i)))",sandbox);
  assert.equal(vm.runInContext('cache.size',sandbox),256);
  vm.runInContext("globalThis.reply=null;globalThis.pending=cached('stale',1000,()=>new Promise(resolve=>{reply=resolve}))",sandbox);
  await Promise.resolve();
  vm.runInContext("cache.clear();reply({code:0});",sandbox);
  await sandbox.pending;await Promise.resolve();
  assert.equal(vm.runInContext('cache.size',sandbox),0);
});

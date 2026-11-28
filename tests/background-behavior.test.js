const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/background.js'), 'utf8');

test('simultaneous settings patches from content and options preserve stored fields',async()=>{
  const stored={bilitubeCoreSettings:{enabled:true,theme:'light'}};
  let receive;
  const local={get:async()=>structuredClone(stored),set:async patch=>Object.assign(stored,patch)};
  vm.runInNewContext(source,{chrome:{storage:{local},runtime:{onMessage:{addListener:fn=>{receive=fn;}}}}});
  const update=patch=>new Promise(resolve=>receive({source:'bilitube-control',type:'update-settings',patch},{},resolve));
  const replies=await Promise.all([update({theme:'dark'}),update({glassMode:true})]);
  assert.ok(replies.every(reply=>reply.ok));
  assert.deepEqual({...stored.bilitubeCoreSettings},{enabled:true,theme:'dark',glassMode:true});
});

function createHarness(mockFetch) {
  const urls = [];
  let listener = null;
  const sandbox = {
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
    chrome:{ runtime:{ onMessage:{ addListener(fn){ listener=fn; } } } },
  };
  vm.runInNewContext(source, sandbox, { filename:'background.js' });
  async function request(type, params={}) {
    return new Promise((resolve, reject) => {
      if (!listener) return reject(new Error('listener missing'));
      const async = listener({ source:'bilitube-api', type, params }, {}, response => resolve(response));
      if (!async) reject(new Error('listener did not stay open'));
    });
  }
  return { urls, request };
}

test('refresh bypasses cached reads and invalidates later pages of that feed',async()=>{
  const h=createHarness();
  await h.request('dynamic',{offset:''});await h.request('dynamic',{offset:'next'});
  await h.request('dynamic',{offset:''});assert.equal(h.urls.length,2);
  await h.request('dynamic',{offset:'',forceFresh:true});assert.equal(h.urls.length,3);
  await h.request('dynamic',{offset:'next'});assert.equal(h.urls.length,4);
  await h.request('dynamic',{offset:'next'});assert.equal(h.urls.length,4);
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

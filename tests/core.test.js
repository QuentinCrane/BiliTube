const test = require('node:test');
const assert = require('node:assert/strict');

const Policy = require('../src/core/policy.js');
const Theme = require('../src/core/theme.js');
const Preview = require('../src/core/preview-model.js');

function loc(url) {
  const u = new URL(url);
  return { hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash };
}

test('route policy only replaces supported core pages', () => {
  assert.deepEqual(Policy.resolve(loc('https://www.bilibili.com/')), { route: 'home', strategy: 'replace' });
  assert.deepEqual(Policy.resolve(loc('https://www.bilibili.com/index.html')), { route: 'home', strategy: 'replace' });
  assert.deepEqual(Policy.resolve(loc('https://www.bilibili.com/video/BV1abc')), { route: 'watch', strategy: 'decorate' });
  assert.deepEqual(Policy.resolve(loc('https://space.bilibili.com/12345')), { route: 'space-home', strategy: 'replace', mid: '12345' });
  assert.deepEqual(Policy.resolve(loc('https://space.bilibili.com/12345/upload')), { route: 'space-upload', strategy: 'replace', mid: '12345' });
  assert.deepEqual(Policy.resolve(loc('https://search.bilibili.com/all?keyword=test')), { route: 'search-all', strategy: 'replace' });
  assert.deepEqual(Policy.resolve(loc('https://search.bilibili.com/video?keyword=test')), { route: 'search-video', strategy: 'replace' });
  assert.deepEqual(Policy.resolve(loc('https://search.bilibili.com/upuser?keyword=test')), { route: 'search-user', strategy: 'replace' });
  assert.deepEqual(Policy.resolve(loc('https://www.bilibili.com/history')), { route: 'history', strategy: 'adapt' });
});

test('expanded page policy replaces data-backed library pages and adapts complex native pages', () => {
  assert.deepEqual(Policy.resolve(loc('https://t.bilibili.com/')), { route: 'dynamic', strategy: 'replace' });
  assert.deepEqual(Policy.resolve(loc('https://www.bilibili.com/dynamic')), { route: 'dynamic', strategy: 'replace' });
  assert.deepEqual(Policy.resolve(loc('https://www.bilibili.com/watchlater/#/list')), { route: 'watchlater', strategy: 'replace' });
  assert.deepEqual(Policy.resolve(loc('https://www.bilibili.com/list/watchlater')), { route: 'watchlater', strategy: 'replace' });
  assert.deepEqual(Policy.resolve(loc('https://space.bilibili.com/12345/favlist')), { route: 'favorites', strategy: 'replace', mid: '12345' });
  for (const url of [
    'https://message.bilibili.com/',
    'https://live.bilibili.com/123',
    'https://www.bilibili.com/bangumi/play/ep123',
    'https://space.bilibili.com/12345/dynamic',
    'https://www.bilibili.com/v/popular/all',
  ]) {
    assert.equal(Policy.resolve(loc(url)).strategy, 'adapt', url);
  }
});



test('explicit per-page native escape bypasses replacement', () => {
  assert.equal(Policy.resolve(loc('https://www.bilibili.com/history?bilitube_native=1')).strategy, 'passthrough');
  assert.equal(Policy.resolve(loc('https://space.bilibili.com/12345?bilitube_native=1')).strategy, 'passthrough');
});

test('modern site URLs choose the appropriate native layout and protect native workflow state', () => {
  const cases = [
    ['https://www.bilibili.com/c/douga/', 'section', 'browse'],
    ['https://www.bilibili.com/v/popular/rank/all', 'ranking', 'browse'],
    ['https://www.bilibili.com/bangumi/media/md42/', 'media-detail', 'detail'],
    ['https://www.bilibili.com/list/42?sid=123', 'playlist-watch', 'watch'],
    ['https://space.bilibili.com/42/fans/follow?fid=1', 'space-following', 'channel'],
    ['https://live.bilibili.com/blanc/42', 'live-watch', 'watch'],
    ['https://manga.bilibili.com/mc42/17', 'manga-reader', 'immersive'],
    ['https://player.bilibili.com/player.html', 'embedded-watch', 'immersive'],
    ['https://passport.bilibili.com/login', 'signin', 'transaction'],
    ['https://pay.bilibili.com/pay-v2-web/bcoin_index', 'payment', 'transaction'],
    ['https://future.bilibili.com/portal', 'service', 'service'],
  ];
  for(const [url,route,layout] of cases) {
    const context=Policy.resolve(new URL(url));
    assert.equal(context.route,route,url);
    assert.equal(context.strategy,'adapt',url);
    assert.equal(Policy.nativeProfile(route).layout,layout,url);
  }
  for(const url of ['https://api.live.bilibili.com/foo','https://www.bilibili.com/menu.json','https://bilibili.com.example.org/']) {
    assert.equal(Policy.resolve(new URL(url)).strategy,'passthrough',url);
  }
});
test('theme preference resolves without changing route state', () => {
  assert.equal(Theme.resolve('light', true), 'light');
  assert.equal(Theme.resolve('dark', false), 'dark');
  assert.equal(Theme.resolve('system', true), 'dark');
  assert.equal(Theme.resolve('system', false), 'light');
  assert.equal(Theme.nextExplicit('light'), 'dark');
  assert.equal(Theme.nextExplicit('dark'), 'light');
});

test('theme changes commit immediately when animation is disabled or unavailable', () => {
  let committed=0;
  const doc={documentElement:{classList:{remove(){}},animate:()=>assert.fail('no animation expected')},startViewTransition:()=>assert.fail('no snapshot expected')};
  Theme.createRevealController(doc).run(()=>committed++,null,false);
  delete doc.startViewTransition;
  Theme.createRevealController(doc).run(()=>committed++,null,true);
  assert.equal(committed,2);
});

test('a newer theme request prevents an older snapshot commit and cleanup', async () => {
  const classes=new Set(),transitions=[],animations=[];
  const html={classList:{add:(...names)=>names.forEach(name=>classes.add(name)),remove:(...names)=>names.forEach(name=>classes.delete(name))},animate:(frames,options)=>animations.push({frames,options})};
  const doc={documentElement:html,defaultView:{innerWidth:1000,innerHeight:600},startViewTransition(commit){
    let ready,finish;const t={commit,ready:new Promise(resolve=>{ready=resolve}),finished:new Promise(resolve=>{finish=resolve}),skipTransition:()=>{},readyNow:()=>{commit();ready();},finishNow:()=>finish()};transitions.push(t);return t;
  }};
  const reveal=Theme.createRevealController(doc);let theme='light';
  reveal.run(()=>{theme='old'},null);const last=reveal.run(()=>{theme='dark'},null);
  transitions[0].readyNow();transitions[0].finishNow();await Promise.resolve();await Promise.resolve();
  assert.equal(theme,'light');assert.equal(classes.has('bt-theme-reveal'),true);
  transitions[1].readyNow();await Promise.resolve();assert.equal(theme,'dark');assert.equal(animations.length,1);
  assert.deepEqual(animations[0].frames,{opacity:[1,0]});
  assert.equal(animations[0].options.pseudoElement,'::view-transition-old(root)');
  assert.equal(animations[0].options.duration,260);
  assert.equal(animations[0].options.easing,'cubic-bezier(.33,0,.24,1)');
  transitions[1].finishNow();await last;await Promise.resolve();await Promise.resolve();assert.equal(classes.has('bt-theme-reveal'),false);
});

test('theme capture defers subtree changes until commit and never enumerates page animations',()=>{
  let finish,commit;
  const classes=new Set();
  const html={classList:{add:(...names)=>names.forEach(name=>classes.add(name)),remove:(...names)=>names.forEach(name=>classes.delete(name))},animate(){}};
  const doc={documentElement:html,getAnimations:()=>assert.fail('must not force offscreen style/layout'),startViewTransition:fn=>{commit=fn;return {ready:new Promise(()=>{}),finished:new Promise(resolve=>{finish=resolve}),skipTransition:()=>finish()}}};
  const reveal=Theme.createRevealController(doc);reveal.run(()=>{},null);
  assert.equal(classes.has('bt-theme-reveal'),true);assert.equal(classes.has('bt-theme-switching'),false);
  commit();assert.equal(classes.has('bt-theme-switching'),true);
  reveal.cancel();assert.equal(classes.size,0);
});

test('dynamic detail, unsupported search filters and native collection types retain native business UI', () => {
  const routes=[
    ['https://t.bilibili.com/123456789','dynamic-detail'],
    ['https://t.bilibili.com/vote/123','dynamic-native'],
    ['https://search.bilibili.com/video?keyword=demo&tids=3','search-native'],
    ['https://search.bilibili.com/upuser?keyword=demo&order=fans','search-native'],
    ['https://search.bilibili.com/all?keyword=demo&duration=1','search-native'],
    ['https://space.bilibili.com/123/favlist?fid=42&ftype=collect','space-favlist'],
    ['https://www.bilibili.com/list/watchlater?bvid=BVdemo','playlist-watch'],
  ];
  for(const [url,route] of routes){const context=Policy.resolve(loc(url));assert.equal(context.route,route,url);assert.equal(context.strategy,'adapt',url);}
  assert.equal(Policy.resolve(loc('https://search.bilibili.com/video?keyword=demo&order=click&duration=2')).strategy,'replace');
});

test('tracking parameters do not change navigation identity but content filters do', () => {
  const base=new URL('https://search.bilibili.com/video?keyword=demo&order=click');
  const tracking=new URL('https://search.bilibili.com/video?order=click&keyword=demo&spm_id_from=333&vd_source=fixture');
  assert.equal(Policy.navigationIdentity(base),Policy.navigationIdentity(tracking));
  tracking.searchParams.set('duration','2');assert.notEqual(Policy.navigationIdentity(base),Policy.navigationIdentity(tracking));
});

test('preview seek math clamps to media bounds', () => {
  assert.equal(Preview.seekTime(50, 0, 100, 200), 100);
  assert.equal(Preview.seekTime(-10, 0, 100, 200), 0);
  assert.equal(Preview.seekTime(120, 0, 100, 200), 200);
  assert.equal(Preview.seekTime(10, 0, 0, 200), 0);
});

test('preview session reducer keeps exactly one active card', () => {
  let state = Preview.initialState();
  state = Preview.reduce(state, { type: 'request', id: 'A' });
  assert.equal(state.activeId, 'A');
  state = Preview.reduce(state, { type: 'request', id: 'B' });
  assert.equal(state.activeId, 'B');
  state = Preview.reduce(state, { type: 'cancel', id: 'A' });
  assert.equal(state.activeId, 'B');
  state = Preview.reduce(state, { type: 'cancel', id: 'B' });
  assert.equal(state.activeId, null);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../src/page/bridge.js'), 'utf8');

function createHarness(href, loading = false) {
  const messages = [];
  let parses = 0, clones = 0;
  const location = new URL(href);
  const payload = {code:0, data:{result:[{bvid:'BVfixture'}]}};
  const response = Promise.resolve({clone(){clones++;return {json:async () => payload};}});
  class CountingURL extends URL {
    constructor(...args) { super(...args); parses++; }
  }
  class XMLHttpRequest {
    responseType = 'json';
    response = payload;
    loadListeners = [];
    open() {}
    addEventListener(type, listener) { this.loadListeners.push(listener); }
    send() {
      if (this.holdResponse) return;
      for (const listener of this.loadListeners.splice(0)) listener();
    }
  }
  const events = new Map();
  const documentEvents = new Map();
  const context = vm.createContext({
    URL:CountingURL, URLSearchParams, XMLHttpRequest, location, history:{},
    document:{
      readyState:loading?'loading':'complete',
      documentElement:{},
      querySelector:() => null, querySelectorAll:() => [],
      addEventListener:(type, listener) => documentEvents.set(type, listener),
    },
    MutationObserver:class { observe() {} disconnect() {} },
    fetch:() => response,
    postMessage:message => messages.push(message),
    addEventListener:(type, listener) => events.set(type, listener),
    setInterval:() => {},
  });
  vm.runInContext('window = globalThis', context);
  vm.runInContext(source, context);
  context.sendState = events.get('message');
  return {
    context, messages, response, location, payload, counts:() => ({parses, clones}),
    finishParsing(){
      context.document.readyState='interactive';
      documentEvents.get('readystatechange')?.();
    },
  };
}

test('the page-origin account fallback returns only the identity fields needed by the header', async () => {
  const h=createHarness('https://www.bilibili.com/');
  let requested;
  h.context.fetch=async (url,options)=>{
    requested={url,options};
    return {ok:true,json:async()=>({code:0,data:{mid:42,uname:'Fixture',face:'https://example.test/avatar',isLogin:true,wbi_img:{img_url:'private-unneeded'},email:'not-for-header'}})};
  };
  vm.runInContext("sendState({source:window,data:{source:'bilitube-content-core',type:'write-api',id:'account-1',request:{action:'account-read'}}})",h.context);
  await new Promise(resolve=>setImmediate(resolve));
  const result=h.messages.find(message=>message.type==='write-result'&&message.payload.id==='account-1').payload.result;
  assert.equal(requested.url,'https://api.bilibili.com/x/web-interface/nav');
  assert.equal(requested.options.credentials,'include');
  assert.deepEqual(JSON.parse(JSON.stringify(result)),{code:0,data:{mid:42,uname:'Fixture',face:'https://example.test/avatar',isLogin:true}});
});

test('the page-origin account fallback distinguishes logout from a failed request', async () => {
  const h=createHarness('https://www.bilibili.com/');
  h.context.fetch=async()=>({ok:true,json:async()=>({code:-101,data:{isLogin:false}})});
  vm.runInContext("sendState({source:window,data:{source:'bilitube-content-core',type:'write-api',id:'logout',request:{action:'account-read'}}})",h.context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.messages.find(message=>message.type==='write-result'&&message.payload.id==='logout').payload.result.code,-101);
  h.context.fetch=async()=>({ok:false,status:503});
  vm.runInContext("sendState({source:window,data:{source:'bilitube-content-core',type:'write-api',id:'failure',request:{action:'account-read'}}})",h.context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.messages.find(message=>message.type==='write-result'&&message.payload.id==='failure').payload.result,null);
});

test('unrelated fetch and XHR skip parsing and preserve the page fetch promise', () => {
  const h = createHarness('https://www.bilibili.com/video/BVfixture');
  const before = h.counts();
  assert.equal(h.context.fetch('https://api.bilibili.com/x/player/playurl'), h.response);
  const xhr = new h.context.XMLHttpRequest();
  for (let i = 0; i < 200; i++) {
    xhr.open('GET', `https://i0.hdslb.com/cover/${i}.webp`);
    xhr.send();
  }
  assert.deepEqual(h.counts(), before);
});

test('reusable responses are classified once and retain their request route', async () => {
  const h = createHarness('https://space.bilibili.com/123/upload');
  let time=500;
  h.context.Date={now:()=>time};
  const before = h.counts();
  const request = h.context.fetch({url:'https://api.bilibili.com/x/space/wbi/arc/search?mid=123'});
  h.location.pathname = '/456/upload';
  time=900;
  await request;
  await new Promise(resolve => setImmediate(resolve));
  const result = h.messages.find(message => message.type === 'native-data').payload;
  assert.equal(result.href, 'https://space.bilibili.com/123/upload');
  assert.equal(result.params.mid, '123');
  assert.equal(result.startedAt,500);
  assert.equal(h.messages.filter(message => message.type === 'space-archives').length, 1);
  assert.deepEqual(h.counts(), {parses:before.parses + 1, clones:1});

  const xhr = new h.context.XMLHttpRequest();
  xhr.open('GET', 'https://api.bilibili.com/x/space/arc/search?mid=456');
  xhr.send();
  xhr.open('GET', 'https://i0.hdslb.com/cover.webp');
  xhr.send();
  assert.equal(h.messages.filter(message => message.type === 'native-data').length, 2);
  assert.equal(h.messages.at(-1).payload.params.mid, '456');
  assert.equal(h.counts().parses, before.parses + 2);
});

test('homepage pagination does not get replayed as first-page recommendations', async () => {
  const h = createHarness('https://www.bilibili.com/');
  const endpoint = 'https://api.bilibili.com/x/web-interface/wbi/index/top/feed/rcmd';
  await h.context.fetch(`${endpoint}?fresh_idx=2`);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.messages.some(message => message.type === 'native-data'), false);
  await h.context.fetch(`${endpoint}?fresh_idx=1`);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.messages.find(message => message.type === 'native-data').payload.params.page, 1);
});

test('native data reuse excludes differently filtered dynamic feeds and incompatible relationship page sizes', () => {
  const h = createHarness('https://space.bilibili.com/123/fans/follow');
  const xhr = new h.context.XMLHttpRequest();
  const send = url => { xhr.open('GET', `https://api.bilibili.com${url}`); xhr.send(); };
  send('/x/polymer/web-dynamic/v1/feed/all?type=video');
  send('/x/relation/followings?vmid=123&pn=1&ps=20');
  assert.equal(h.messages.some(message => message.type === 'native-data'), false);
  send('/x/polymer/web-dynamic/v1/feed/all?type=all');
  send('/x/relation/followings?vmid=123&pn=1&ps=50');
  assert.deepEqual(h.messages.filter(message => message.type === 'native-data').map(message => message.payload.type), ['dynamic', 'space-relations']);
});

test('an XHR opened again before loadend cannot publish its new response for the old request', () => {
  const h = createHarness('https://search.bilibili.com/all?keyword=fixture');
  const xhr = new h.context.XMLHttpRequest();
  xhr.holdResponse = true;
  xhr.open('GET', 'https://api.bilibili.com/x/web-interface/search/all/v2?keyword=fixture');
  xhr.send();
  xhr.open('GET', 'https://api.bilibili.com/x/web-interface/nav');
  xhr.holdResponse = false;
  xhr.send();
  assert.equal(h.messages.some(message => message.type === 'native-data'), false);
});

test('one state replay posts an SSR search snapshot once', () => {
  const h = createHarness('https://search.bilibili.com/all?keyword=fixture');
  h.context.__INITIAL_STATE__ = {searchData: h.payload};
  vm.runInContext("sendState({source:window,data:{source:'bilitube-content-core',type:'state'}})", h.context);
  const snapshots = h.messages.filter(message => message.type === 'native-data');
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].payload.params.keyword, 'fixture');
});

test('search replays the current Pinia response for the All and User tabs', () => {
  const user = {mid:946974, uname:'Creator', fans:12000};
  const grouped = {page:1,numPages:4,result:[{result_type:'bili_user',data:[user]},{result_type:'video',data:[{bvid:'BVfixture'}]}]};
  const typed = {page:2,numPages:3,result:[{mid:42,uname:'Second page creator'}]};
  for (const [path,category,data] of [['all?keyword=fixture','all',grouped],['upuser?keyword=fixture&page=2','user',typed]]) {
    const h = createHarness(`https://search.bilibili.com/${path}`, true);
    h.context.__pinia = {searchResponse:{searchAllResponse:grouped}, searchTypeResponse:{searchTypeResponse:{_rawValue:typed}}};
    vm.runInContext("sendState({source:window,data:{source:'bilitube-content-core',type:'state'}})", h.context);
    const snapshot = h.messages.find(message => message.type === 'native-data').payload;
    assert.equal(snapshot.params.category, category);
    assert.equal(snapshot.params.page, data.page);
    assert.equal(snapshot.payload.data.result, data.result);
    assert.equal(snapshot.payload.data.numPages, data.numPages);

    h.messages.length = 0;
    h.location.search = '?keyword=different';
    vm.runInContext("sendState({source:window,data:{source:'bilitube-content-core',type:'state'}})", h.context);
    assert.equal(h.messages.some(message => message.type === 'native-data'), false);
  }
});

test('native search card fallback includes creator cards in both search tabs', () => {
  const name = {textContent:'Creator',href:'https://space.bilibili.com/42'};
  const card = {querySelector:selector => selector.startsWith('h2 a') ? name : null};
  for (const [path,selector] of [['all','.user-info > .info-card'],['upuser','.b-user-info-card']]) {
    const h = createHarness(`https://search.bilibili.com/${path}?keyword=fixture`);
    h.context.document.querySelectorAll = value => value === selector ? [card,card] : [];
    vm.runInContext("sendState({source:window,data:{source:'bilitube-content-core',type:'state'}})", h.context);
    const result = h.messages.find(message => message.type === 'native-data').payload.payload.data.result;
    const users = path === 'all' ? result.find(section => section.result_type === 'bili_user').data : result;
    assert.equal(users.length, 1);
    assert.equal(users[0].mid, '42');
    assert.equal(users[0].uname, 'Creator');
  }
});

test('search publishes embedded creators at the end of parsing before deferred scripts finish', () => {
  const h = createHarness('https://search.bilibili.com/upuser?keyword=fixture', true);
  const result = [{mid:42,uname:'Creator'}];
  h.context.__pinia = {searchTypeResponse:{searchTypeResponse:{page:1,numPages:1,result}}};
  h.finishParsing();
  const snapshot = h.messages.find(message => message.type === 'native-data').payload;
  assert.equal(snapshot.params.category, 'user');
  assert.equal(snapshot.payload.data.result, result);
});

test('the homepage replays the server-rendered recommendation list as page one', () => {
  const h = createHarness('https://www.bilibili.com/?spm_id_from=fixture');
  const firstCard = {bvid:'BVfixture', title:'Homepage', cid:123, pic:'https://i0.hdslb.com/fixture.jpg', owner:{mid:456, name:'Fixture'}};
  const items = [firstCard];
  h.context.__pinia = {feed:{data:{_rawValue:{recommend:{item:items}}}}};
  const replay = "sendState({source:window,data:{source:'bilitube-content-core',type:'state'}})";
  vm.runInContext(replay, h.context);
  items.push({bvid:'BVnext', title:'Later item'});
  vm.runInContext(replay, h.context);
  const snapshots = h.messages.filter(message => message.type === 'native-data');
  assert.equal(snapshots.length, 2);
  for (const {payload} of snapshots) {
    assert.equal(payload.type, 'home');
    assert.equal(payload.params.page, 1);
    assert.equal(payload.href, h.location.href);
    assert.equal(payload.payload.code, 0);
    assert.equal(payload.payload.data.item.length, 1);
    assert.deepEqual(payload.payload.data.item[0], firstCard);
  }
});

test('a missing or empty home recommendation list does not replace the API fallback', () => {
  const h = createHarness('https://www.bilibili.com/', true);
  h.context.__pinia = {feed:{data:{_rawValue:{recommend:{item:[]}}}}};
  assert.equal(h.messages.some(message => message.type === 'native-home-missing'), false);
  h.finishParsing();
  assert.equal(h.messages.find(message => message.type === 'native-home-missing').payload.href, h.location.href);
  assert.equal(h.messages.some(message => message.type === 'native-data'), false);
});

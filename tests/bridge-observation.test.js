const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../src/page/bridge.js'), 'utf8');

function createHarness(href) {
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
    open() {}
    addEventListener(type, listener) { this.onLoad = listener; }
    send() { this.onLoad?.();this.onLoad = null; }
  }
  const events = new Map();
  const context = vm.createContext({
    URL:CountingURL, URLSearchParams, XMLHttpRequest, location, history:{},
    document:{querySelector:() => null, querySelectorAll:() => []},
    fetch:() => response,
    postMessage:message => messages.push(message),
    addEventListener:(type, listener) => events.set(type, listener),
    setInterval:() => {},
  });
  vm.runInContext('window = globalThis', context);
  vm.runInContext(source, context);
  context.sendState = events.get('message');
  return {context, messages, response, location, payload, counts:() => ({parses, clones})};
}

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
  const before = h.counts();
  const request = h.context.fetch({url:'https://api.bilibili.com/x/space/wbi/arc/search?mid=123'});
  h.location.pathname = '/456/upload';
  await request;
  await new Promise(resolve => setImmediate(resolve));
  const result = h.messages.find(message => message.type === 'native-data').payload;
  assert.equal(result.href, 'https://space.bilibili.com/123/upload');
  assert.equal(result.params.mid, '123');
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

test('one state replay posts an SSR search snapshot once', () => {
  const h = createHarness('https://search.bilibili.com/all?keyword=fixture');
  h.context.__INITIAL_STATE__ = {searchData: h.payload};
  vm.runInContext("sendState({source:window,data:{source:'bilitube-content-core',type:'state'}})", h.context);
  const snapshots = h.messages.filter(message => message.type === 'native-data');
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].payload.params.keyword, 'fixture');
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = name => fs.readFileSync(require.resolve(`../src/core/${name}.js`), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

// Only the DOM operations used by the UI under test. Browser acceptance also
// checks focus, native navigation and real IntersectionObserver ownership.
class Element {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.listeners = new Map();
    this.className = '';
    this.isConnected = true;
    this.classList = {
      contains: name => this.className.split(' ').includes(name),
      add: (...names) => { this.className = [...new Set([...this.className.split(' '), ...names])].join(' '); },
      remove: (...names) => { this.className = this.className.split(' ').filter(name => !names.includes(name)).join(' '); },
      toggle: (name, value) => value ? this.classList.add(name) : this.classList.remove(name),
    };
  }
  append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } }
  get previousElementSibling() { return this.parent?.children[this.parent.children.indexOf(this)-1] || null; }
  replaceChildren(...nodes) { for (const child of this.children) child.isConnected = false; this.children = []; this.append(...nodes); }
  replaceWith(node) { const index = this.parent.children.indexOf(this); this.parent.children[index] = node; node.parent = this.parent; this.isConnected = false; }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, fn) { if (!this.listeners.has(name)) this.listeners.set(name, []); this.listeners.get(name).push(fn); }
  removeEventListener(name, fn) { this.listeners.set(name, (this.listeners.get(name) || []).filter(listener => listener !== fn)); }
  querySelector(selector) {
    const matches = node => selector.startsWith('.') ? node.classList.contains(selector.slice(1)) : selector === '[data-role="header"]' ? node.dataset.role === 'header' : selector === '[data-role="sidebar"]' ? node.dataset.role === 'sidebar' : node.tagName === selector;
    for (const child of this.children) { if (matches(child)) return child; const found = child.querySelector(selector); if (found) return found; }
    return null;
  }
}

function uiHarness() {
  const document = { createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag) };
  const values = new Map();
  const localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => { values.set(key, String(value)); },
    removeItem: key => { values.delete(key); },
  };
  const context = vm.createContext({document, URL, setTimeout, clearTimeout, localStorage});
  vm.runInContext(source('ui'), context);
  return {ui:context.BiliTubeUI, document, context};
}

test('video cards retain full titles and independent creator and discussion links', () => {
  const {ui} = uiHarness();
  const item = {bvid:'BV1TEST',title:'很长的视频标题'.repeat(12),href:'https://www.bilibili.com/video/BV1TEST',author:'作者',authorHref:'https://space.bilibili.com/7',meta:'1万播放 · 1小时前',dynamicHref:'https://t.bilibili.com/123'};
  const card = ui.createCard(item);
  const title = card.querySelector('.bt-card-title');
  const byline = card.querySelector('.bt-card-byline');
  const discussion = card.querySelector('.bt-card-discussion');
  assert.equal(title.textContent,item.title);
  assert.equal(title.title,item.title);
  assert.equal(title.href,item.href);
  assert.equal(byline.querySelector('.bt-card-author').href,item.authorHref);
  assert.equal(byline.querySelector('.bt-card-meta').textContent,item.meta);
  assert.equal(discussion.href,item.dynamicHref);
  assert.equal(discussion.attributes['aria-label'],'查看动态与讨论');
  assert.equal(discussion.listeners.has('click'),false);
  const hidden = ui.createCard(item,{showCardAuthor:()=>false,showCardMeta:()=>false});
  assert.equal(hidden.querySelector('.bt-card-byline'),null);
  assert.equal(hidden.querySelector('.bt-card-discussion').href,item.dynamicHref);
});

test('home recommendation video links follow the new-tab preference without changing author links', () => {
  const {ui} = uiHarness();
  const make = enabled => {
    const outlet = new Element('main');
    ui.renderHome(outlet,{category:'all',videos:[{kind:'video',bvid:'BV1TEST',title:'推荐视频',href:'https://www.bilibili.com/video/BV1TEST',author:'作者',authorHref:'https://space.bilibili.com/7'}],shelves:[],hasMore:false},{openHomeRecommendationsInNewTab:()=>enabled});
    return outlet;
  };
  const enabled=make(true),disabled=make(false);
  assert.equal(enabled.querySelector('.bt-thumb-link').attributes.target,'_blank');
  assert.equal(enabled.querySelector('.bt-card-title').attributes.target,'_blank');
  assert.equal(enabled.querySelector('.bt-card-author').attributes.target,undefined);
  assert.equal(disabled.querySelector('.bt-card-title').attributes.target,undefined);
});

test('topbar search opens a new tab only on playback routes and updates without losing a draft', () => {
  const {ui}=uiHarness(),header=ui.createTopbar({route:'home'});
  const form=header.querySelector('.bt-search'),input=header.querySelector('.bt-search-input');
  input.value='unfinished draft';assert.equal(form.attributes.target,undefined);
  for(const route of ['watch','playlist-watch','bangumi-watch','course-watch']){
    ui.updateTopbar(header,{route});assert.equal(form.attributes.target,'_blank');assert.equal(form.attributes.rel,'noopener');
    assert.equal(input.value,'unfinished draft');
  }
  ui.updateTopbar(header,{route:'home'});
  assert.equal(form.attributes.target,undefined);assert.equal(form.attributes.rel,undefined);assert.equal(input.value,'unfinished draft');
});

test('account and style updates preserve the search node and unsubmitted draft', () => {
  const {ui} = uiHarness();
  const header = ui.createTopbar({query:'original'});
  const input = header.querySelector('.bt-search-input');
  input.value = 'unfinished draft';
  ui.updateTopbar(header, {query:'original',user:{mid:'123',name:'Updated user'},settings:{glassMode:false}});
  assert.equal(header.querySelector('.bt-search-input'), input);
  assert.equal(input.value, 'unfinished draft');
  assert.equal(header.querySelector('.bt-account').href, 'https://space.bilibili.com/123');
  assert.equal(header.querySelector('.bt-account').title, 'Updated user');
  assert.equal(header.querySelector('.bt-style-button').attributes['aria-pressed'], 'false');
  ui.updateTopbar(header, {query:'new route query'});
  assert.equal(input.value, 'new route query');
  assert.equal(header.querySelector('.bt-account').href, 'https://passport.bilibili.com/login');
});

test('a late suggestion response cannot reappear after a query route change', async () => {
  const {ui, context} = uiHarness();
  let scheduled;
  context.setTimeout = callback => { scheduled = callback; return 1; };
  context.clearTimeout = () => {};
  let reply;
  const header = ui.createTopbar({query:'old'}, {requestSearchSuggestions:() => new Promise(resolve => { reply = resolve; })});
  const input = header.querySelector('.bt-search-input');
  input.listeners.get('input')[0]();
  const request = scheduled();
  ui.updateTopbar(header, {query:'new'});
  reply(['old suggestion']);
  await request;
  assert.equal(input.value, 'new');
  assert.equal(header.querySelector('.bt-search-suggestions').hidden, true);
});

test('favorite folders are real links without click interception, even with a legacy callback', () => {
  const {ui} = uiHarness();
  const outlet = new Element('main');
  ui.renderFavorites(outlet, {mid:'123',folders:[{id:'202',title:'B',count:0}],videos:[],hasMore:false}, {openFavorite:() => assert.fail('must use native navigation')});
  const link = outlet.querySelector('.bt-favorite-folder');
  assert.equal(link.href, 'https://space.bilibili.com/123/favlist?fid=202&ftype=create');
  assert.equal(link.listeners.has('click'), false);
});

test('empty search renders a useful landing instead of an API error', () => {
  const {ui}=uiHarness(),outlet=new Element('main');
  ui.renderSearch(outlet,{query:'',category:'all',results:[],users:[],loading:false,hasMore:false,error:''},{});
  assert.ok(outlet.querySelector('.bt-search-landing'));
  assert.ok(outlet.querySelector('.bt-search-quick'));
  assert.equal(outlet.querySelector('.bt-empty'),null);
});

test('dynamic filters show exactly one empty or loading state for the visible group',()=>{
  const {ui}=uiHarness();
  for(const [items,mode,loading] of [[[],'videos',true],[[{video:{title:'A',href:'https://www.bilibili.com/video/BVA'}}],'updates',false],[[{author:'A',text:'text'}],'videos',false]]){
    const outlet=new Element('main');
    ui.renderDynamic(outlet,{items,mode,loading},{});
    assert.equal(outlet.children.filter(child=>child.classList.contains('bt-empty')).length,loading?0:1);
    assert.equal(outlet.children.filter(child=>child.classList.contains('bt-loading-state')).length,loading?1:0);
  }
});

test('appending mixed dynamics preserves both first cards and updates both group totals',()=>{
  const {ui}=uiHarness(),outlet=new Element('main');
  const video=id=>({video:{bvid:id,title:id,href:`https://www.bilibili.com/video/${id}`}}),post=id=>({id,text:id});
  const previous={mode:'all',items:[video('BV1'),post('101')],hasMore:true};
  ui.renderDynamic(outlet,previous,{});
  const grid=outlet.querySelector('.bt-dynamic-video-grid'),feed=outlet.querySelector('.bt-dynamic-feed');
  const firstVideo=grid.children[0],firstPost=feed.children[0];
  const next={...previous,items:[...previous.items,post('102'),video('BV2')]};
  assert.equal(ui.appendFeed(outlet,'dynamic',next,previous,{}).length,2);
  assert.equal(grid.children[0],firstVideo);assert.equal(feed.children[0],firstPost);
  assert.equal(grid.previousElementSibling.querySelector('span').textContent,'2 个视频');
  assert.equal(feed.previousElementSibling.querySelector('span').textContent,'2 条更新');
});

function appHarness(url,fallback=[],initialSettings={},beforeBody=false,observeBody=false,deferSettings=false) {
  const pending = [];
  const settingWrites = [];
  const bridgePosts = [];
  const renders = [];
  const chromeUpdates = [];
  const events = new Map();
  const timers = new Map();
  const documentAttributes = new Set();
  const documentClasses = new Set();
  const documentData = {};
  const watchCalls = {mount:0,updateContext:0,updateChrome:0,updateRecommendationPreference:0,destroy:0};
  let timerId = 0, settingsReads = 0, bodyObserver, settingsReply;
  let callbacks, paginationTarget;
  const root = {querySelector:selector=>selector==='[data-bt-feed]'?paginationTarget||null:null,append(){}};
  const noOp = () => {};
  const shell = {ensure:(_data,handlers) => {callbacks=handlers;return root;},getRoot:() => root,render:(route,data) => renders.push({route,...data}),setLoading:noOp,updateChrome:data=>chromeUpdates.push(data),updateTheme:noOp,setCollapsed:noOp,destroy:noOp};
  const context = vm.createContext({
    URLSearchParams, AbortController, console, queueMicrotask,
    location:new URL(url),
    document:{body:beforeBody?null:{},documentElement:{
      dataset:documentData, classList:{
        add:(...values) => values.forEach(value => documentClasses.add(value)),
        remove:(...values) => values.forEach(value => documentClasses.delete(value)),
        contains:value => documentClasses.has(value),
        toggle:(value, on) => on ? documentClasses.add(value) : documentClasses.delete(value),
      },
      toggleAttribute:(name,active) => active ? documentAttributes.add(name) : documentAttributes.delete(name),
      removeAttribute(name) {
        documentAttributes.delete(name);
        if (name.startsWith('data-')) delete documentData[name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())];
      },
    },querySelectorAll:() => [],getElementById:() => null,createElement:tag => new Element(tag)},
    matchMedia:() => ({matches:false,addEventListener:noOp}),
    setTimeout(fn, delay) { timers.set(++timerId,{fn,delay}); return timerId; },
    clearTimeout:id => timers.delete(id),
    addEventListener:(name, fn) => events.set(name,fn), removeEventListener:(name,fn)=>{if(events.get(name)===fn)events.delete(name);}, postMessage:message=>bridgePosts.push(message),
    chrome:{storage:{local:{get:(_keys,fn) => {
      settingsReads++;
      if(deferSettings)settingsReply=fn;
      else fn({bilitubeCoreSettings:initialSettings});
    }},onChanged:{addListener:fn=>events.set('storage',fn)}},
      runtime:{sendMessage:(message,reply) => settingWrites.push({message,reply})}},
    BiliTubePolicy:require('../src/core/policy'), BiliTubeTheme:require('../src/core/theme'), BiliTubeData:require('../src/core/data'),
    BiliTubeApiClient:{request:(type,params={},options={}) => new Promise(resolve => {
      const entry={type,params,resolve,aborted:false};pending.push(entry);
      if(options.signal)options.signal.addEventListener('abort',()=>{entry.aborted=true;},{once:true});
    })},
    BiliTubeNativeVisibility:{createGuard:() => ({hide:noOp,restore:noOp})},
    BiliTubeNativeAdapter:{createAdapter:() => ({mount:noOp,restore:noOp,updateTheme:noOp,updateChrome:noOp})},
    BiliTubeWatch:{createDecorator:() => ({mount:() => {watchCalls.mount++;},updateContext:() => {watchCalls.updateContext++;},updateChrome:() => {watchCalls.updateChrome++;},updateRecommendationPreference:() => {watchCalls.updateRecommendationPreference++;},destroy:() => {watchCalls.destroy++;},updateTheme:noOp})},
    BiliTubeExtract:{extractCurrentUser:() => null,extractSearchCards:() => fallback,extractWatch:() => ({}),reuseHomeCovers:require('../src/core/extract').reuseHomeCovers},
    BiliTubePreview:{createController:() => ({destroy:noOp})},
    BiliTubeSidebarPreview:{createController:(_doc,load)=>({load,close:noOp})},
    BiliTubeMotion:{createController:() => ({allowed:() => false,cancel:noOp,prepare:noOp,measure:() => null,play:() => 0,enterNew:() => 0,snapshotCards:() => new Set()})},
    BiliTubeShell:{createController:() => shell},
  });
  context.window = context;
  if(observeBody)context.MutationObserver=class {
    constructor(callback) { bodyObserver=callback; }
    observe() {}
    disconnect() { bodyObserver=null; }
  };
  vm.runInContext(source('app'),context);
  return {
    renders,pending,settingWrites,bridgePosts,watchCalls,documentAttributes,documentClasses,documentData,
    act(name,...args){return callbacks[name](...args);},
    peek:kind=>callbacks.sidebarPreview.load(kind),
    flushTimers(delay){for(const [id,timer] of [...timers])if(timer.delay===delay){timers.delete(id);timer.fn();}},
    trackFrames(){
      const frames=new Map();
      context.requestAnimationFrame=fn=>{frames.set(++timerId,fn);return timerId;};
      context.cancelAnimationFrame=id=>frames.delete(id);
      return frames;
    },
    settingsReads:() => settingsReads,
    latest:() => renders.at(-1),
    latestChrome:() => chromeUpdates.at(-1),
    scrollTo(y){context.scrollY=y;events.get('scroll')?.();},
    observePagination(feed,{saveData=false}={}){
      const observers=[];
      context.innerHeight=900;
      context.scrollY=0;
      context.navigator={connection:{saveData}};
      paginationTarget={isConnected:true,dataset:{btFeed:feed}};
      context.IntersectionObserver=class {
        constructor(callback,options){this.callback=callback;this.margin=options.rootMargin;observers.push(this);}
        observe(){}
        disconnect(){this.disconnected=true;}
        intersect(){this.callback([{target:paginationTarget,isIntersecting:true}]);}
      };
      return observers;
    },
    setSession(token){context.document.cookie=`bili_jct=${token}`;},
    async finishSettings(){settingsReply({bilitubeCoreSettings:initialSettings});await settle();},
    async changeSettings(patch){events.get('storage')({bilitubeCoreSettings:{newValue:patch}},'local');await settle();},
    async changeSidebarItems(items){events.get('storage')({bilitubeSidebarHiddenItems:{newValue:items}},'local');await settle();},
    async createBody(){
      context.document.body={};bodyObserver?.();await settle();
    },
    async finishDocument(){
      context.document.body={};events.get('DOMContentLoaded')();await settle();
      for(const [id,timer] of [...timers])if(timer.delay===60){timers.delete(id);timer.fn();}
      await settle();
    },
    changeUrlWithoutNotification(url){context.location=new URL(url);},
    async reportBridgeState(){
      context.dispatchMessage = events.get('message');
      vm.runInContext("dispatchMessage({source:window,data:{source:'bilitube-bridge-core',type:'state',payload:{hydrated:true}}})",context);
      await settle();
    },
    async replyBridge(post,result){
      context.dispatchMessage=events.get('message');
      context.bridgeReply={id:post.id,result};
      vm.runInContext("dispatchMessage({source:window,data:{source:'bilitube-bridge-core',type:'write-result',payload:bridgeReply}})",context);
      await settle();
    },
    async navigate(url) {
      context.location = new URL(url);
      context.dispatchMessage = events.get('message');
      vm.runInContext("dispatchMessage({source:window,data:{source:'bilitube-bridge-core',type:'navigation',payload:{}}})",context);
      await settle();
    },
    async reply(type, params, payload, {flushRender=true}={}) {
      const index = pending.findIndex(item => item.type === type && Object.entries(params).every(([key,value]) => item.params[key] === value));
      assert.notEqual(index,-1, `missing ${type} request ${JSON.stringify(params)}`);
      pending.splice(index,1)[0].resolve(payload);
      await settle();
      if(!flushRender)return;
      for (const [id,timer] of [...timers]) if (timer.delay === 60) { timers.delete(id); timer.fn(); }
      await settle();
    },
  };
}

const search = title => ({code:0,data:{numPages:1,result:[{bvid:'BVtest',title}]}});
const favorite = (id,title) => ({mediaId:id,page:1,hasMore:false,folders:{code:0,data:{list:[{id,title}]}},resources:{code:0,data:{medias:[{bvid:'BVtest',title}]}}});

test('a first feed read can finish before DOMContentLoaded and is reused by the mounted page',async()=>{
  const h=appHarness('https://www.bilibili.com/',[],{},true);
  assert.equal(h.renders.length,0);
  assert.equal(h.pending.filter(item=>item.type==='home').length,1);
  await h.reply('home',{}, {code:0,data:{item:[{bvid:'BVearly',title:'Early result'}]}});
  await h.finishDocument();
  assert.equal(h.pending.filter(item=>item.type==='home').length,0);
  assert.equal(h.latest().videos[0].title,'Early result');
});

test('early feed reads honor disabled settings and discard results after navigation',async()=>{
  const disabled=appHarness('https://www.bilibili.com/',[],{enabled:false},true);
  assert.equal(disabled.pending.length,0);
  await disabled.finishDocument();assert.equal(disabled.pending.length,0);

  const h=appHarness('https://www.bilibili.com/',[],{},true);
  const old=h.pending.find(item=>item.type==='home');
  await h.navigate('https://search.bilibili.com/video?keyword=new');
  assert.equal(old.aborted,true);
  await h.finishDocument();
  assert.ok(h.pending.some(item=>item.type==='search'&&item.params.keyword==='new'));
  await h.reply('home',{}, {code:0,data:{item:[{bvid:'BVold',title:'Old result'}]}});
  await h.reply('search',{},search('New result'));
  assert.equal(h.latest().results[0].title,'New result');

  const unnoticed=appHarness('https://www.bilibili.com/',[],{},true);
  const unused=unnoticed.pending.find(item=>item.type==='home');
  unnoticed.changeUrlWithoutNotification('https://www.bilibili.com/video/BVfirst');
  await unnoticed.finishDocument();
  assert.equal(unused.aborted,true);
  assert.equal(unnoticed.watchCalls.mount,1);
});

test('a failed early read is retried normally at mount',async()=>{
  const h=appHarness('https://www.bilibili.com/',[],{},true);
  await h.reply('home',{},null);
  await h.finishDocument();
  assert.equal(h.pending.filter(item=>item.type==='home').length,1);
  await h.reply('home',{}, {code:0,data:{item:[{bvid:'BVretry',title:'Retry result'}]}});
  assert.equal(h.latest().videos[0].title,'Retry result');
});

test('home category first reads start before DOMContentLoaded and are reused',async()=>{
  const cases=[
    {url:'tech',type:'home-category',params:{category:'tech'},payload:{code:0,data:{list:[{bvid:'BVtech',title:'Tech',owner:{name:'Fixture'}}]}},title:'Tech'},
    {url:'live',type:'home-sections',section:'live',payload:{live:{code:0,data:{recommend_room_list:[{roomid:1,title:'Live'}]}}},title:'Live'},
    {url:'anime',type:'home-sections',section:'bangumi',payload:{bangumi:{code:0,result:[{episodes:[{episode_id:1,title:'Anime'}]}]}},title:'Anime'},
  ];
  for(const item of cases){
    const h=appHarness(`https://www.bilibili.com/?bilitube_category=${item.url}`,[],{},true);
    const early=h.pending.filter(request=>request.type===item.type);
    assert.equal(early.length,1,item.url);
    if(item.section)assert.deepEqual(Array.from(early[0].params.sections),[item.section]);
    if(item.params)assert.equal(early[0].params.category,item.params.category);
    await h.reply(item.type,{},item.payload);
    await h.finishDocument();
    assert.equal(h.pending.filter(request=>request.type===item.type).length,0,item.url);
    const shown=item.section?h.latest().shelves[0].items[0]:h.latest().videos[0];
    assert.equal(shown.title,item.title,item.url);
  }
});

test('home shelf preloads respect settings and release a read disabled before mount',async()=>{
  const disabled=appHarness('https://www.bilibili.com/?bilitube_category=live',[],{homeLiveShelf:false},true);
  assert.equal(disabled.pending.some(request=>request.type==='home-sections'),false);
  await disabled.finishDocument();
  assert.equal(disabled.pending.some(request=>request.type==='home-sections'),false);

  const changed=appHarness('https://www.bilibili.com/?bilitube_category=live',[],{},true);
  const early=changed.pending.find(request=>request.type==='home-sections');
  await changed.changeSettings({homeLiveShelf:false});
  await changed.finishDocument();
  assert.equal(early.aborted,true);
  assert.equal(changed.pending.filter(request=>request.type==='home-sections').length,1);
});

test('failed early home section reads are retried after mounting',async()=>{
  const h=appHarness('https://www.bilibili.com/?bilitube_category=live',[],{},true);
  await h.reply('home-sections',{}, {live:{code:-1}});
  await h.finishDocument();
  assert.equal(h.pending.filter(request=>request.type==='home-sections').length,1);
  await h.reply('home-sections',{}, {live:{code:0,data:{recommend_room_list:[{roomid:2,title:'Recovered'}]}}});
  assert.equal(h.latest().shelves[0].items[0].title,'Recovered');
});

test('a category preload is cancelled when navigation selects another category',async()=>{
  const h=appHarness('https://www.bilibili.com/?bilitube_category=live',[],{},true);
  const old=h.pending.find(request=>request.type==='home-sections');
  await h.navigate('https://www.bilibili.com/?bilitube_category=tech');
  assert.equal(old.aborted,true);
  await h.finishDocument();
  await h.reply('home-sections',{}, {live:{code:0,data:{recommend_room_list:[{roomid:1,title:'Stale'}]}}});
  await h.reply('home-category',{category:'tech'}, {code:0,data:{list:[{bvid:'BVnew',title:'New',owner:{name:'Fixture'}}]}});
  assert.equal(h.latest().category,'tech');
  assert.equal(h.latest().videos[0].title,'New');
});

test('other first-page reads reuse matching early requests',async()=>{
  for(const [url,type,expected] of [
    ['https://search.bilibili.com/video?keyword=demo&order=click&duration=2&page=3','search',{keyword:'demo',category:'video',order:'click',duration:2,page:3}],
    ['https://space.bilibili.com/123/favlist?fid=42','favorites',{mid:'123',mediaId:'42',page:1}],
    ['https://t.bilibili.com/','dynamic',{offset:''}],
    ['https://www.bilibili.com/list/watchlater','watchlater',{}],
    ['https://space.bilibili.com/123/upload','space-archives',{mid:'123',page:1}],
  ]){
    const h=appHarness(url,[],{},true);
    const early=h.pending.filter(item=>item.type===type);
    assert.equal(early.length,1,url);
    for(const [key,value] of Object.entries(expected))assert.equal(early[0].params[key],value,url);
    await h.finishDocument();
    assert.equal(h.pending.filter(item=>item.type===type).length,1,url);
  }
});

test('dynamic renders the first reply as soon as the body exists and reads settings once',async()=>{
  for(const url of ['https://t.bilibili.com/','https://www.bilibili.com/dynamic']){
    const h=appHarness(url,[],{},true,true);
    assert.equal(h.renders.length,0);
    assert.equal(h.pending.filter(request=>request.type==='dynamic').length,1);
    await h.createBody();
    assert.equal(h.latest().loading,true);
    const payload={code:0,data:{items:[{id_str:'123',modules:{module_dynamic:{desc:{text:'First post'}}}}]}};
    await h.reply('dynamic',{},payload,{flushRender:false});
    assert.equal(h.latest().items[0].text,'First post');
    assert.equal(h.latest().loading,false);
    const renders=h.renders.length;
    await h.finishDocument();
    assert.equal(h.renders.length,renders);
    assert.equal(h.settingsReads(),1);
    h.act('refreshCurrent');
    await h.reply('dynamic',{forceFresh:true},{code:0,data:{items:[]}},{flushRender:false});
    assert.equal(h.latest().items.length,0);
    assert.equal(h.latest().refreshStatus,'updated');
  }
});

test('a preload that requires a dynamic login is reused without retrying',async()=>{
  const h=appHarness('https://t.bilibili.com/',[],{},true,true);
  await h.reply('dynamic',{}, {code:-101});
  await h.createBody();
  assert.match(h.latest().error,/登录/);
  assert.equal(h.pending.some(item=>item.type==='dynamic'),false);
});

test('video-to-video SPA navigation keeps the Watch decorator mounted', async () => {
  const h=appHarness('https://www.bilibili.com/video/BVfirst/');
  assert.equal(h.watchCalls.mount,1);
  await h.navigate('https://www.bilibili.com/video/BVsecond/');
  assert.equal(h.watchCalls.mount,1);
  assert.equal(h.watchCalls.destroy,0);
  assert.equal(h.watchCalls.updateContext,1);
  assert.equal(h.watchCalls.updateChrome,1);
});

test('changing Watch recommendation preference updates links without remounting the player', async () => {
  const h=appHarness('https://www.bilibili.com/video/BVfirst/');
  await h.changeSettings({openWatchRecommendationsInNewTab:true});
  assert.equal(h.watchCalls.updateRecommendationPreference,1);
  assert.equal(h.watchCalls.mount,1);
  assert.equal(h.watchCalls.destroy,0);
});

test('late bridge state and video navigation leave disabled Watch inactive', async () => {
  const url = 'https://www.bilibili.com/video/BVfirst/';
  const h = appHarness(url);
  await h.changeSettings({enabled:false});
  await h.reportBridgeState();
  await h.navigate('https://www.bilibili.com/video/BVsecond/');
  await h.reportBridgeState();
  assert.equal(h.watchCalls.updateContext, 0);
  assert.equal(h.watchCalls.updateChrome, 0);
  await h.changeSettings({enabled:true});
  await h.reportBridgeState();
  assert.equal(h.watchCalls.mount, 2);
  assert.equal(h.watchCalls.updateContext, 1);
});

test('Watch hides comment decorations by default and restores them on request', async () => {
  const url = 'https://www.bilibili.com/video/BVfirst/';
  const marker = 'data-bt-hide-comment-decorations';
  const h = appHarness(url);
  assert.equal(h.documentAttributes.has(marker), true);
  await h.changeSettings({hideCommentDecorations:false});
  assert.equal(h.documentAttributes.has(marker), false);
  await h.changeSettings({hideCommentDecorations:true});
  assert.equal(h.documentAttributes.has(marker), true);
  assert.equal(h.watchCalls.mount, 1);
  await h.navigate(url + '?bilitube_native=1');
  assert.equal(h.documentAttributes.has(marker), false);
  await h.navigate(url);
  assert.equal(h.documentAttributes.has(marker), true);
  await h.changeSettings({enabled:false,hideCommentDecorations:true});
  assert.equal(h.documentAttributes.has(marker), false);
});

test('threaded replies default on, toggle independently and leave native mode alone', async () => {
  const url = 'https://www.bilibili.com/video/BVfirst/';
  const h = appHarness(url);
  const tree = 'data-bt-threaded-replies', ornaments = 'data-bt-hide-comment-decorations';
  assert.equal(h.documentAttributes.has(tree), true);
  const style='data-bt-threaded-bewly';
  const paging='data-bt-reply-pages';
  assert.equal(h.documentAttributes.has(paging), true);
  await h.changeSettings({replyPaging:'continuous'});
  assert.equal(h.documentAttributes.has(paging), false);
  assert.equal(h.documentAttributes.has(tree), true);
  await h.changeSettings({replyPaging:'pages'});
  assert.equal(h.documentAttributes.has(paging), true);
  assert.equal(h.documentAttributes.has(style), false);
  await h.changeSettings({threadedReplyStyle:'bewly'});
  assert.equal(h.documentAttributes.has(style), true);
  await h.changeSettings({threadedReplies:false, threadedReplyStyle:'bewly'});
  assert.equal(h.documentAttributes.has(style), false);
  assert.equal(h.documentAttributes.has(paging), false);
  await h.changeSettings({threadedReplies:true, threadedReplyStyle:'bewly'});
  assert.equal(h.documentAttributes.has(style), true);
  await h.changeSettings({threadedReplyStyle:'youtube'});
  assert.equal(h.documentAttributes.has(style), false);
  await h.changeSettings({hideCommentDecorations:false});
  assert.equal(h.documentAttributes.has(tree), true);
  await h.changeSettings({threadedReplies:false, hideCommentDecorations:true});
  assert.equal(h.documentAttributes.has(tree), false);
  assert.equal(h.documentAttributes.has(ornaments), true);
  await h.changeSettings({threadedReplies:true});
  await h.navigate(url + '?bilitube_native=1');
  assert.equal(h.documentAttributes.has(tree), false);
  await h.navigate(url);
  assert.equal(h.documentAttributes.has(tree), true);
  await h.changeSettings({enabled:false});
  assert.equal(h.documentAttributes.has(tree), false);
});

test('an empty search route stays on its landing without issuing a search request', async () => {
  const h=appHarness('https://search.bilibili.com/all');
  assert.equal(h.latest().loading,false);
  assert.equal(h.latest().hasMore,false);
  assert.equal(h.pending.filter(item=>item.type==='search').length,0);
});

test('an old search response neither replaces the new result nor clears its loading state', async () => {
  const h = appHarness('https://search.bilibili.com/video?keyword=old');
  await h.navigate('https://search.bilibili.com/video?keyword=new');
  const renderCount = h.renders.length;
  await h.reply('search',{keyword:'old'}, search('OLD'));
  assert.equal(h.renders.length,renderCount);
  await h.reply('search',{keyword:'new'}, search('NEW'));
  assert.equal(h.latest().query,'new');
  assert.equal(h.latest().results[0].title,'NEW');
});

test('a late favorite response cannot replace the current folder', async () => {
  const h = appHarness('https://space.bilibili.com/123/favlist?fid=101');
  await h.navigate('https://space.bilibili.com/123/favlist?fid=202');
  await h.reply('favorites',{mediaId:'202'},favorite('202','B'));
  await h.reply('favorites',{mediaId:'101'},favorite('101','A'));
  assert.equal(h.latest().selectedId,'202');
  assert.equal(h.latest().videos[0].title,'B');
});

test('a favorite deep link stays readable and pageable while the folder directory is unavailable', async () => {
  const h=appHarness('https://space.bilibili.com/123/favlist?fid=101');
  await h.reply('favorites',{mediaId:'101',page:1},{...favorite('101','First video'),folders:null,hasMore:true});
  assert.equal(h.latest().selectedId,'101');
  assert.deepEqual(Array.from(h.latest().videos,video=>video.title),['First video']);
  assert.equal(h.latest().error,'');
  h.act('loadMore','favorites');
  const next={...favorite('101','Second video'),page:2,folders:{code:-403},resources:{code:0,data:{medias:[{bvid:'BVsecond',title:'Second video'}]}}};
  await h.reply('favorites',{mediaId:'101',page:2},next);
  assert.deepEqual(Array.from(h.latest().videos,video=>video.title),['First video','Second video']);
  assert.equal(h.latest().hasMore,false);
});

test('favorite route changes without fid select the new owner default folder', async () => {
  const h = appHarness('https://space.bilibili.com/123/favlist?fid=101');
  await h.reply('favorites',{mediaId:'101'},favorite('101','A'));
  await h.navigate('https://space.bilibili.com/456/favlist');
  assert.equal(h.latest().selectedId,'');
  assert.equal(h.latest().videos.length,0);
  await h.reply('favorites',{mid:'456',mediaId:''},favorite('303','New owner default'));
  assert.equal(h.latest().selectedId,'303');
  assert.equal(h.latest().videos[0].title,'New owner default');
});

test('favorite searches retain their folder and keyword across paging, refresh, and delayed responses', async () => {
  const h=appHarness('https://space.bilibili.com/123/favlist?fid=101');
  const payload=(page,title,hasMore=true)=>({mediaId:'101',page,hasMore,folders:{code:0,data:{list:[{id:101,title:'A'}]}},resources:{code:0,data:{medias:[{bvid:`BV${page}${title}`,title}]}}});
  await h.reply('favorites',{mediaId:'101',keyword:'',page:1},payload(1,'Initial'));
  h.act('loadMore','favorites');
  h.act('searchFavorites',' 相机 ');
  await h.reply('favorites',{mediaId:'101',keyword:'相机',page:1},payload(1,'Match'));
  await h.reply('favorites',{mediaId:'101',keyword:'',page:2},payload(2,'Stale'));
  assert.equal(h.latest().searchKeyword,'相机');assert.equal(h.latest().videos[0].title,'Match');
  h.act('loadMore','favorites');
  await h.reply('favorites',{mediaId:'101',keyword:'相机',page:2},payload(2,'Next',false));
  assert.equal(h.latest().videos.map(item=>item.title).join(','),'Match,Next');
  h.act('refreshCurrent');
  await h.reply('favorites',{mediaId:'101',keyword:'相机',page:1,forceFresh:true},payload(1,'Refreshed'));
  h.act('loadMore','favorites');
  h.act('searchFavorites','');
  await h.reply('favorites',{mediaId:'101',keyword:'',page:1},payload(1,'All'));
  await h.reply('favorites',{mediaId:'101',keyword:'相机',page:2},payload(2,'Late'));
  assert.equal(h.latest().searchKeyword,'');assert.equal(h.latest().videos[0].title,'All');
  await h.navigate('https://space.bilibili.com/123/favlist?fid=202');
  assert.equal(h.latest().searchKeyword,'');
  await h.reply('favorites',{mediaId:'202',keyword:''},favorite('202','Folder B'));
  assert.equal(h.latest().selectedId,'202');assert.equal(h.latest().videos[0].title,'Folder B');
});

test('every shell render releases previous preview bindings before removing cards', () => {
  const {document,context} = uiHarness();
  document.body = new Element('body');
  document.defaultView = {matchMedia:() => ({matches:true})};
  const observed = new Set();
  context.IntersectionObserver = class {
    observe(node) { observed.add(node); }
    unobserve(node) { observed.delete(node); }
    disconnect() { observed.clear(); }
  };
  vm.runInContext(source('preview'),context);
  const preview = context.BiliTubePreview.createController();
  context.BiliTubeUI = {
    e:document.createElement,
    createTopbar:() => new Element('header'),createSidebar:() => new Element('aside'),
    renderHome(outlet) { const card = new Element('article'); outlet.append(card); preview.bind(card,{bvid:'BVtest'},card); },
  };
  vm.runInContext(source('shell'),context);
  const shell = context.BiliTubeShell.createController(document);
  shell.ensure({}, {beforeRender:() => {
    assert.ok([...observed].every(node => node.isConnected));
    preview.destroy();
  }});
  for (let index=0;index<5;index++) {
    shell.render('home');
    assert.equal(observed.size,1);
    assert.ok([...observed].every(node => node.isConnected));
  }
  preview.destroy();
});

test('a settled thumbnail stays sharp when a later page rerenders the feed', () => {
  const {ui} = uiHarness();
  const item = {bvid:'BVimage',href:'https://www.bilibili.com/video/BVimage',thumbnail:'https://i.example.test/thumbnail.webp'};
  const first = ui.createCard(item);
  const firstImage = first.querySelector('.bt-thumb-image');
  firstImage.listeners.get('load')[0]();
  const second = ui.createCard(item);
  const secondImage = second.querySelector('.bt-thumb-image');
  const secondBox = second.querySelector('.bt-thumb');
  assert.ok(secondImage.classList.contains('is-loaded'));
  assert.equal(secondImage.classList.contains('is-preview'), false);
  assert.equal(secondBox.classList.contains('is-image-loading'), false);
  assert.ok(secondBox.classList.contains('is-image-loaded'));
});

test('native feature links retain current query and hash without click interception', () => {
  const {ui}=uiHarness();const outlet=new Element('main');
  ui.renderPageTools(outlet,{href:'https://space.bilibili.com/123/favlist?fid=42#tab',route:'favorites'});
  const link=outlet.querySelector('.bt-text-button');const url=new URL(link.href);
  assert.equal(url.searchParams.get('fid'),'42');assert.equal(url.searchParams.get('bilitube_native'),'1');assert.equal(url.hash,'#tab');
  assert.equal(link.listeners.has('click'),false);
  const sorted=new URL(ui.searchHref('video','a & b',{order:'click',duration:2}));
  assert.equal(sorted.searchParams.get('keyword'),'a & b');assert.equal(sorted.searchParams.get('order'),'click');assert.equal(sorted.searchParams.get('duration'),'2');
});

test('changing search filters resets same-keyword results and rejects the old variant', async () => {
  const h=appHarness('https://search.bilibili.com/video?keyword=demo&order=click&duration=1');
  await h.navigate('https://search.bilibili.com/video?keyword=demo&order=pubdate&duration=4');
  const renderCount=h.renders.length;
  await h.reply('search',{order:'click',duration:1},search('OLD'));
  assert.equal(h.renders.length,renderCount);
  await h.reply('search',{order:'pubdate',duration:4},search('NEW'));
  assert.equal(h.latest().filters.order,'pubdate');assert.equal(h.latest().filters.duration,4);assert.equal(h.latest().results[0].title,'NEW');
});

test('watch-later load errors are distinguishable from an empty successful list', async () => {
  const h=appHarness('https://www.bilibili.com/list/watchlater');
  await h.reply('watchlater',{}, {code:-101});
  assert.match(h.latest().error,/登录/);assert.equal(h.latest().videos.length,0);
  await h.navigate('https://www.bilibili.com/list/watchlater?reload=1');
  await h.reply('watchlater',{}, {code:0,data:{list:[]}});
  assert.equal(h.latest().error,'');assert.equal(h.latest().videos.length,0);
});

test('preflight follows the route strategy for lists, players and native detail pages', () => {
  for(const [url,expected] of [
    ['https://t.bilibili.com/','bilitube-core-preflight'],
    ['https://t.bilibili.com/123456789',null],
    ['https://t.bilibili.com/vote/123',null],
    ['https://www.bilibili.com/list/watchlater?bvid=BV123',null],
    ['https://www.bilibili.com/video/av123','bilitube-watch-preflight'],
    ['https://search.bilibili.com/video?keyword=test&tids=1',null],
    ['https://space.bilibili.com/123/upload/article',null],
    ['https://space.bilibili.com/123/upload/video?keyword=test',null],
    ['https://space.bilibili.com/123/fans/follow','bilitube-core-preflight'],
  ]){
    const classes=new Set();
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/page/preflight.js'),'utf8'),{
      location:new URL(url),URLSearchParams,BiliTubePolicy:require('../src/core/policy'),
      document:{documentElement:{classList:{add:name=>classes.add(name)}}},
    });
    assert.deepEqual([...classes],expected?[expected]:[],url);
  }
});

test('user-search pagination also switches to an actionable manual button at the item budget', () => {
  const {ui}=uiHarness();const sentinel=new Element('div');sentinel.dataset.btFeed='search';let selected='';
  ui.updateFeedStatus({querySelector:()=>sentinel},{category:'user',users:Array(300).fill({}),results:[],hasMore:true},{loadMore:feed=>{selected=feed;}});
  assert.equal(sentinel.dataset.btManual,'true');
  assert.equal(sentinel.children[0].tagName,'button');sentinel.children[0].listeners.get('click')[0]();
  assert.equal(selected,'search');
});

test('sidebar reads are lazy, shared within the tab and discarded on expiry, logout and disable',async()=>{
  const h=appHarness('https://www.bilibili.com/');
  const reads=()=>h.pending.filter(item=>item.type.startsWith('sidebar-'));
  assert.equal(reads().length,0);
  const first=h.peek('history');
  assert.equal(h.peek('history'),first);
  assert.equal(reads().length,1);
  await h.reply('sidebar-history',{}, {code:0,data:{list:[{title:'Video',history:{business:'archive',bvid:'BVfoo'}}]}});
  assert.equal((await first).videos[0].title,'Video');
  assert.equal(h.peek('history'),first);
  h.flushTimers(10000);
  const late=h.peek('history');
  assert.notEqual(late,first);
  await h.changeSettings({sidebarHistoryPreview:false});
  assert.equal(reads()[0].aborted,true);
  assert.equal(h.peek('history'),null);
  await h.reply('sidebar-history',{}, {code:0,data:{list:[]}});
  assert.equal(await late,null);
  const pending=h.peek('dynamic');
  h.setSession('changed');
  await h.reply('sidebar-dynamic',{}, {code:0,data:{items:[]}});
  assert.equal(await pending,null);
  assert.ok(!h.bridgePosts.some(post=>post.type.startsWith('sidebar-')));
  assert.equal(h.settingWrites.length,0);
});

test('sidebar errors can be retried and route changes cancel the pending read',async()=>{
  const h=appHarness('https://www.bilibili.com/');
  const error=h.peek('dynamic');
  await h.reply('sidebar-dynamic',{}, {code:-101});
  assert.equal((await error).code,-101);
  const retry=h.peek('dynamic');
  assert.notEqual(error,retry);
  await h.navigate('https://www.bilibili.com/history');
  assert.equal(h.pending.find(item=>item.type==='sidebar-dynamic').aborted,true);
  await h.reply('sidebar-dynamic',{}, {code:0,data:{items:[]}});
  assert.equal(await retry,null);
});

test('fast list updates use a cancellable frame and can return to the timer interval',async()=>{
  const h=appHarness('https://www.bilibili.com/');
  const frames=h.trackFrames();
  await h.reply('home',{}, {code:0,data:{item:[]}});
  const count=h.renders.length;
  await h.reply('home-sections',{}, {},{flushRender:false});
  assert.equal(frames.size,1);
  assert.equal(h.renders.length,count);
  await h.navigate('https://www.bilibili.com/?x=2');
  assert.equal(frames.size,0);
  await h.changeSettings({fastFeedUpdates:false});
  await h.reply('home-sections',{}, {},{flushRender:false});
  assert.equal(frames.size,0);
  const previous=h.renders.length;
  h.flushTimers(60);
  assert.equal(h.renders.length,previous+1);
});

test('theme and sidebar-only storage changes do not rebuild the feed', async () => {
  const h=appHarness('https://search.bilibili.com/video?keyword=demo');await h.reply('search',{},search('Stable'));
  const count=h.renders.length;
  await h.changeSettings({theme:'dark'});assert.equal(h.renders.length,count);
  await h.changeSettings({theme:'dark',sidebarCollapsed:true});assert.equal(h.renders.length,count);
  await h.changeSettings({theme:'dark',sidebarCollapsed:true,showCardMeta:false});assert.equal(h.renders.length,count+1);
});

test('a storage change arriving during startup supersedes the outstanding settings snapshot',async()=>{
  const h=appHarness('https://www.bilibili.com/',[],{enabled:true},false,false,true);
  await h.changeSettings({enabled:false});
  await h.changeSidebarItems(['history']);
  await h.finishSettings();
  assert.equal(h.pending.length,0);
  assert.equal(h.renders.length,0);
  await h.changeSettings({enabled:true});
  assert.deepEqual(Array.from(h.latestChrome().sidebarHiddenItems),['history']);
});

test('route mounts restore saved appearance after leaving native passthrough', async () => {
  const home = 'https://www.bilibili.com/';
  const history = 'https://www.bilibili.com/history';
  const h = appHarness(home, [], {theme:'dark',glassMode:true,density:'compact',motionMode:'none'});
  const classes = ['bt-glass-mode', 'bt-density-compact', 'bt-hide-ads'];
  for (const url of [home, history]) {
    await h.navigate(`${url}?bilitube_native=1`);
    assert.ok(classes.every(name => !h.documentClasses.has(name)));
    assert.equal(h.documentData.btMotion, undefined);
    await h.navigate(url);
    assert.ok(classes.every(name => h.documentClasses.has(name)));
    assert.equal(h.documentData.btTheme, 'dark');
    assert.equal(h.documentData.btMotion, 'none');
  }
});

test('sidebar entry preferences update the guide without rebuilding or reading the feed', async () => {
  const h=appHarness('https://search.bilibili.com/video?keyword=demo',[],{showSubscriptions:false});
  await h.reply('search',{},search('Stable'));
  const renderCount=h.renders.length,requestCount=h.pending.length;
  await h.changeSidebarItems(['history','movies']);
  assert.deepEqual(Array.from(h.latestChrome().sidebarHiddenItems),['history','movies']);
  assert.equal(h.latestChrome().settings.showSubscriptions,false);
  await h.changeSidebarItems(undefined);
  assert.deepEqual(Array.from(h.latestChrome().sidebarHiddenItems),[]);
  assert.equal(h.renders.length,renderCount);
  assert.equal(h.pending.length,requestCount);
});

test('settings controls retain pending edits through storage notifications and restore failed writes', () => {
  const controls = new Map();
  const getElementById = id => {
    if(!controls.has(id))controls.set(id,Object.assign(new Element('input'),{id,selectedIndex:0}));
    return controls.get(id);
  };
  const reads = [], writes = [];
  let onChange;
  const context = vm.createContext({
    document:{getElementById,querySelectorAll:() => []},
    addEventListener(){}, setTimeout:() => 1, clearTimeout(){},
    BiliTubeUI:{e:tag => new Element(tag),sidebarGroups:[]},
    chrome:{
      runtime:{sendMessage:(message,reply) => writes.push({message,reply})},
      storage:{local:{get:(_keys,reply)=>reads.push(reply)},onChanged:{addListener:fn=>{onChange=fn;}}},
    },
  });
  context.window = context;
  vm.runInContext(fs.readFileSync(require.resolve('../src/options/options.js'),'utf8'),context);
  const stored = {theme:'light',glassMode:false};
  onChange({bilitubeCoreSettings:{newValue:stored}},'local');
  reads.shift()({bilitubeCoreSettings:{theme:'system',glassMode:false}});
  const theme = getElementById('theme'), glass = getElementById('glassMode');
  assert.equal(theme.value,'light');
  theme.value = 'dark';
  theme.listeners.get('change')[0]({currentTarget:theme});
  glass.checked = true;
  glass.listeners.get('change')[0]({currentTarget:glass});
  writes[0].reply({ok:true});
  stored.theme = 'dark';
  onChange({bilitubeCoreSettings:{newValue:stored}},'local');
  assert.equal(glass.checked,true);
  writes[1].reply({ok:false});
  reads.shift()({bilitubeCoreSettings:stored});
  assert.equal(theme.value,'dark');
  assert.equal(glass.checked,false);
  assert.equal(getElementById('status').textContent,'保存失败');
});

test('a failed topbar theme change restores the saved theme', () => {
  const h = appHarness('https://www.bilibili.com/', [], {theme:'light'});
  h.act('toggleTheme');
  assert.equal(h.documentData.btTheme,'dark');
  assert.equal(h.settingWrites[0].message.patch.theme,'dark');
  h.settingWrites[0].reply({ok:false});
  assert.equal(h.documentData.btTheme,'light');
});

test('disabled subscriptions skip new route reads and enabling them fetches once',async()=>{
  const h=appHarness('https://search.bilibili.com/video?keyword=old');
  await h.changeSettings({showSubscriptions:false});
  const before=h.pending.filter(item=>item.type==='subscriptions').length;
  await h.navigate('https://search.bilibili.com/video?keyword=new');
  assert.equal(h.pending.filter(item=>item.type==='subscriptions').length,before);
  await h.changeSettings({showSubscriptions:true});
  assert.equal(h.pending.filter(item=>item.type==='subscriptions').length,before+1);
});

test('DOM and API versions of the same thumbnail share media identity across CDN resizing', () => {
  const {ui}=uiHarness();
  const first=ui.createCard({bvid:'BVsame',href:'https://www.bilibili.com/video/BVsame?from=search',thumbnail:'https://i0.hdslb.com/bfs/archive/cover.jpg@320w_180h.webp'});
  const second=ui.createCard({bvid:'BVsame',href:'https://www.bilibili.com/video/BVsame',thumbnail:'https://i1.hdslb.com/bfs/archive/cover.jpg'});
  assert.equal(first.querySelector('.bt-card-media').__btMediaKey,second.querySelector('.bt-card-media').__btMediaKey);
});

test('initial loading does not show native cards and then replace them with API cards', async () => {
  const fallback=[{bvid:'BVnative',title:'Native draft'}];
  const h=appHarness('https://search.bilibili.com/video?keyword=demo',fallback);
  assert.equal(h.latest().results.length,0);assert.equal(h.latest().loading,true);
  await h.reply('search',{},search('API result'));
  assert.equal(h.latest().results[0].title,'API result');
  assert.ok(h.renders.every(render=>!render.results?.some(item=>item.title==='Native draft')));
  await h.navigate('https://search.bilibili.com/video?keyword=failed');
  await h.reply('search',{keyword:'failed'},{code:-1});assert.equal(h.latest().results[0].title,'Native draft');
});

test('the search experiment parameter does not discard pending content or remount the feed', async () => {
  const h=appHarness('https://search.bilibili.com/video?keyword=demo');const count=h.renders.length;
  await h.navigate('https://search.bilibili.com/video?vt=50535213&keyword=demo');assert.equal(h.renders.length,count);
  await h.reply('search',{},search('Stable result'));assert.equal(h.latest().results[0].title,'Stable result');
});

test('refresh preserves results, rejects an older page and restarts pagination at page one', async () => {
  const h=appHarness('https://search.bilibili.com/video?keyword=demo');
  await h.reply('search',{}, {code:0,data:{numPages:4,result:[{bvid:'BVfirst',title:'First'}]}});
  h.act('loadMore','search');
  h.act('refreshCurrent');h.act('refreshCurrent');
  assert.equal(h.pending.filter(item=>item.type==='search'&&item.params.forceFresh).length,1);
  assert.equal(h.latest().refreshing,true);assert.equal(h.latest().results[0].title,'First');
  await h.reply('search',{page:2},{code:0,data:{numPages:4,result:[{bvid:'BVold',title:'Old page'}]}});
  assert.equal(h.latest().refreshing,true);assert.equal(h.latest().results.length,1);
  await h.reply('search',{page:1,forceFresh:true},{code:0,data:{numPages:4,result:[{bvid:'BVnew',title:'New'}]}});
  assert.equal(h.latest().refreshStatus,'updated');assert.equal(h.latest().refreshing,false);
  assert.equal(h.latest().results[0].title,'New');
  h.act('loadMore','search');assert.ok(h.pending.some(item=>item.type==='search'&&item.params.page===2));
});

test('home expands pagination only after downward scrolling and starts at most three unique covers early',async()=>{
  const h=appHarness('https://www.bilibili.com/');
  const observers=h.observePagination('home');
  const home=(...ids)=>({code:0,data:{item:ids.map(id=>({bvid:'BV'+id,title:'Video '+id}))}});
  await h.reply('home',{page:1},home(1,2));
  assert.equal(observers.at(-1).margin,'900px 0px');
  h.scrollTo(130);
  assert.equal(observers.at(-1).margin,'1800px 0px');
  observers.at(-1).intersect();
  observers.at(-1).intersect();
  assert.equal(h.pending.filter(r=>r.type==='home'&&r.params.page===2).length,1);
  await h.reply('home',{page:2},home(2,3,4,5,6));
  assert.deepEqual(Array.from(h.latest().videos.filter(v=>v.imagePriority==='ahead'),v=>v.bvid),['BV3','BV4','BV5']);
  assert.equal(observers.at(-1).margin,'900px 0px');
  h.scrollTo(100);
  assert.equal(observers.at(-1).margin,'900px 0px');
  h.scrollTo(500);
  assert.equal(observers.at(-1).margin,'1800px 0px');
  await h.changeSettings({homeEarlyPagination:false});
  assert.equal(observers.at(-1).margin,'900px 0px');
  h.scrollTo(1000);
  assert.equal(observers.at(-1).margin,'900px 0px');
});

test('data saver retains the usual home pagination distance and lazy loading',async()=>{
  const h=appHarness('https://www.bilibili.com/');
  const observers=h.observePagination('home',{saveData:true});
  await h.reply('home',{page:1},{code:0,data:{item:[{bvid:'BV1',title:'First'}]}});
  h.scrollTo(300);
  assert.equal(observers.at(-1).margin,'900px 0px');
  observers.at(-1).intersect();
  await h.reply('home',{page:2},{code:0,data:{item:[{bvid:'BV2',title:'Second'}]}});
  assert.equal(h.latest().videos[1].imagePriority,undefined);
});

test('a slow optional shelf cannot block scrolling after refreshing the main home feed',async()=>{
  const h=appHarness('https://www.bilibili.com/');
  const observers=h.observePagination('home');
  const home={code:0,data:{item:[{bvid:'BVfirst',title:'First'}]}};
  await h.reply('home',{page:1},home);
  h.act('refreshCurrent');
  h.act('loadMore','home');
  assert.equal(h.pending.some(r=>r.type==='home'&&r.params.page===2),false);
  await h.reply('home',{page:1,forceFresh:true},home);
  assert.ok(h.pending.some(r=>r.type==='home-sections'&&r.params.forceFresh));
  observers.at(-1).intersect();
  assert.ok(h.pending.some(r=>r.type==='home'&&r.params.page===2));
});

test('a callback queued by a previous observer does not paginate refreshed content', async () => {
  const h=appHarness('https://www.bilibili.com/',[],{homeFollowedShelf:false,homeLiveShelf:false,homeBangumiShelf:false,homePopularShelf:false});
  const observers=h.observePagination('home');
  const home=title=>({code:0,data:{item:[{bvid:'BVtest',title}]}});
  await h.reply('home',{page:1},home('Before refresh'));
  const staleObserver=observers.at(-1);
  h.act('refreshCurrent');
  assert.equal(staleObserver.disconnected,true);
  await h.reply('home',{page:1,forceFresh:true},home('After refresh'));
  staleObserver.intersect();
  assert.equal(h.pending.some(item=>item.type==='home'&&item.params.page===2),false);
  observers.at(-1).intersect();
  assert.equal(h.pending.some(item=>item.type==='home'&&item.params.page===2),true);
});

test('failed pagination retains content and retries the exact page without an observer retry loop', async () => {
  const h=appHarness('https://search.bilibili.com/video?keyword=demo');
  await h.reply('search',{}, {code:0,data:{numPages:4,result:[{bvid:'BVfirst',title:'First'}]}});
  h.act('loadMore','search');await h.reply('search',{page:2},null);
  assert.equal(h.latest().results[0].title,'First');assert.ok(h.latest().error);assert.equal(h.latest().hasMore,true);
  h.act('loadMore','search');assert.equal(h.pending.filter(item=>item.type==='search').length,0);
  h.act('retryFeed','search');h.act('retryFeed','search');
  assert.equal(h.pending.filter(item=>item.type==='search').length,1);
  await h.reply('search',{page:2,forceFresh:true},{code:0,data:{numPages:4,result:[{bvid:'BVsecond',title:'Second'}]}});
  assert.equal(h.latest().results.length,2);assert.equal(h.latest().error,'');
});

test('a failed Watch Later refresh keeps the last successful list visible', async () => {
  const h=appHarness('https://www.bilibili.com/list/watchlater');
  await h.reply('watchlater',{}, {code:0,data:{list:[{bvid:'BVkeep',title:'Keep'}]}});
  h.act('refreshCurrent');await h.reply('watchlater',{forceFresh:true},null);
  assert.equal(h.latest().videos[0].title,'Keep');assert.equal(h.latest().refreshStatus,'failed');
  h.act('refreshCurrent');await h.reply('watchlater',{forceFresh:true},{code:0,data:{list:[]}});
  assert.equal(h.latest().videos.length,0);assert.equal(h.latest().refreshStatus,'updated');
});

test('the nav endpoint’s confirmed logout clears a previously signed-in header', async () => {
  const h=appHarness('https://www.bilibili.com/');
  await h.reply('account',{}, {code:0,data:{mid:42,uname:'Previous account',isLogin:true}});
  assert.equal(h.latestChrome().user.mid,'42');
  h.act('refreshCurrent');
  await h.reply('account',{forceFresh:true}, {code:-101,data:{isLogin:false}});
  assert.equal(h.latestChrome().user.mid,'');
  assert.equal(h.latestChrome().user.isLogin,false);
});

test('a worker response without cookies preserves a signed-in page’s account', async () => {
  const h=appHarness('https://www.bilibili.com/',[],{},false,false,true);
  h.setSession('fixture-session');
  await h.finishSettings();
  await h.reply('account',{}, {code:0,data:{mid:42,uname:'Current account',isLogin:true}});
  h.act('refreshCurrent');
  await h.reply('account',{forceFresh:true}, {code:-101,data:{isLogin:false}});
  assert.equal(h.latestChrome().user.mid,'42');
  assert.equal(h.latestChrome().user.isLogin,true);
});

test('an account switch recovers the current identity when the worker lacks same-site cookies', async () => {
  const h=appHarness('https://www.bilibili.com/',[],{},false,false,true);
  h.setSession('first-session');
  await h.finishSettings();
  await h.reply('account',{}, {code:0,data:{mid:42,uname:'First account',isLogin:true}});
  h.setSession('second-session');
  await h.navigate('https://www.bilibili.com/');
  await h.reply('account',{sessionVersion:1}, {code:-101,data:{isLogin:false}});
  const read=h.bridgePosts.find(post=>post.type==='write-api'&&post.request?.action==='account-read');
  assert.ok(read,'the page-origin account read should follow the worker login failure');
  await h.replyBridge(read,{code:0,data:{mid:84,uname:'Second account',isLogin:true}});
  assert.equal(h.latestChrome().user.mid,'84');
  assert.equal(h.latestChrome().user.name,'Second account');
});

test('a late page-origin account response cannot restore a previous session', async () => {
  const h=appHarness('https://www.bilibili.com/',[],{},false,false,true);
  h.setSession('first-session');
  await h.finishSettings();
  await h.reply('account',{}, {code:0,data:{mid:42,uname:'First account',isLogin:true}});
  h.setSession('second-session');
  await h.navigate('https://www.bilibili.com/');
  await h.reply('account',{sessionVersion:1}, {code:-101,data:{isLogin:false}});
  const read=h.bridgePosts.find(post=>post.type==='write-api'&&post.request?.action==='account-read');
  assert.ok(read);
  h.setSession('third-session');
  await h.navigate('https://www.bilibili.com/');
  await h.reply('account',{sessionVersion:2}, {code:0,data:{mid:126,uname:'Third account',isLogin:true}});
  await h.replyBridge(read,{code:0,data:{mid:84,uname:'Second account',isLogin:true}});
  assert.equal(h.latestChrome().user.mid,'126');
  assert.equal(h.latestChrome().user.name,'Third account');
});

test('a confirmed page-origin logout clears the header even if a CSRF cookie remains', async () => {
  const h=appHarness('https://www.bilibili.com/',[],{},false,false,true);
  h.setSession('fixture-session');
  await h.finishSettings();
  await h.reply('account',{}, {code:0,data:{mid:42,uname:'Previous account',isLogin:true}});
  h.act('refreshCurrent');
  await h.reply('account',{forceFresh:true}, {code:-101,data:{isLogin:false}});
  const read=h.bridgePosts.find(post=>post.type==='write-api'&&post.request?.action==='account-read');
  assert.ok(read);
  await h.replyBridge(read,{code:-101});
  assert.equal(h.latestChrome().user.mid,'');
  assert.equal(h.latestChrome().user.isLogin,false);
});

test('an incomplete page-origin account response does not replace a known identity', async () => {
  for(const result of [null,{code:0,data:{}},{code:0,data:{isLogin:true}}]){
    const h=appHarness('https://www.bilibili.com/',[],{},false,false,true);
    h.setSession('fixture-session');
    await h.finishSettings();
    await h.reply('account',{}, {code:0,data:{mid:42,uname:'Current account',isLogin:true}});
    h.act('refreshCurrent');
    await h.reply('account',{forceFresh:true}, {code:-101,data:{isLogin:false}});
    const read=h.bridgePosts.find(post=>post.type==='write-api'&&post.request?.action==='account-read');
    assert.ok(read);
    await h.replyBridge(read,result);
    assert.equal(h.latestChrome().user.mid,'42');
    assert.equal(h.latestChrome().user.name,'Current account');
  }
});

test('a late background Watch Later preload cannot overwrite a newer page read',async()=>{
  const h=appHarness('https://www.bilibili.com/');
  await h.reply('account',{}, {code:0,data:{mid:123,uname:'User',isLogin:true}});
  await h.navigate('https://www.bilibili.com/list/watchlater');
  await h.reply('watchlater',{nativeFirst:true},{code:0,data:{list:[{bvid:'BVnew',title:'New list'}]}});
  await h.reply('watchlater',{}, {code:0,data:{list:[{bvid:'BVold',title:'Old preload'}]}});
  h.act('refreshCurrent');assert.equal(h.latest().videos[0].title,'New list');
});

test('following a channel after an account switch does not reuse a previous in-flight action',async()=>{
  const h=appHarness('https://space.bilibili.com/123');
  h.setSession('first-session');
  const previous=h.act('followSpace','123',false);
  await settle();
  h.setSession('next-session');
  const next=h.act('followSpace','123',false);
  await settle();
  await h.reply('space-follow',{csrf:'first-session'},{code:0});
  await h.reply('space-follow',{csrf:'next-session'},{code:0});
  assert.equal(await previous,false);
  assert.equal(await next,true);
});

test('fresh search results reset a previously advanced page counter', async () => {
  const h=appHarness('https://search.bilibili.com/video?keyword=demo');
  await h.reply('search',{}, {code:0,data:{numPages:5,result:[{bvid:'BV1',title:'1'}]}});
  for(const page of [2,3]){h.act('loadMore','search');await h.reply('search',{page},{code:0,data:{numPages:5,result:[{bvid:`BV${page}`,title:String(page)}]}});}
  h.act('refreshCurrent');await h.reply('search',{forceFresh:true},{code:0,data:{numPages:5,result:[{bvid:'BVnew',title:'New'}]}});
  h.act('loadMore','search');assert.ok(h.pending.some(item=>item.type==='search'&&item.params.page===2));
});

test('dynamic starts with loading feedback and home category requests do not paginate unrelated recommendations', async () => {
  const dynamic=appHarness('https://t.bilibili.com/');assert.equal(dynamic.latest().loading,true);
  const home=appHarness('https://www.bilibili.com/?bilitube_category=tech');
  assert.equal(home.latest().loading,true);assert.equal(home.latest().hasMore,false);
  const count=home.pending.length;home.act('loadMore','home');assert.equal(home.pending.length,count);
  assert.equal(home.pending.some(item=>item.type==='home'||item.type==='home-sections'),false);
  assert.ok(home.pending.some(item=>item.type==='home-category'&&item.params.category==='tech'));
  const live=appHarness('https://www.bilibili.com/?bilitube_category=live');
  assert.equal(live.pending.some(item=>item.type==='home'||item.type==='home-category'),false);
  assert.deepEqual(Array.from(live.pending.find(item=>item.type==='home-sections').params.sections),['live']);
  assert.equal(live.latest().loading,true);
  await live.reply('home-sections',{}, {live:{code:0,data:{}}});assert.equal(live.latest().loading,false);
});

test('a failed home category fetches recommendation fallback only when needed',async()=>{
  const h=appHarness('https://www.bilibili.com/?bilitube_category=tech');
  assert.equal(h.pending.some(item=>item.type==='home'),false);
  await h.reply('home-category',{category:'tech'},null);
  assert.equal(h.pending.filter(item=>item.type==='home').length,1);
  await h.reply('home',{}, {code:0,data:{item:[{bvid:'BVtech',title:'Fallback',tname:'科技',owner:{name:'Author'}}]}});
  assert.equal(h.latest().videos[0].title,'Fallback');
});

test('home reads only enabled shelves and fetches a shelf when it is enabled', async () => {
  const disabled={homeFollowedShelf:false,homeLiveShelf:false,homeBangumiShelf:false,homePopularShelf:false};
  const h=appHarness('https://www.bilibili.com/',[],disabled);
  assert.equal(h.pending.some(item=>item.type==='home-sections'),false);
  await h.changeSettings({...disabled,homeLiveShelf:true});
  assert.deepEqual(Array.from(h.pending.find(item=>item.type==='home-sections').params.sections),['live']);
  await h.reply('home-sections',{}, {live:{code:0,data:{list:[]}}});
  h.act('refreshCurrent');
  assert.deepEqual(Array.from(h.pending.find(item=>item.type==='home-sections'&&item.params.forceFresh).params.sections),['live']);

  const live=appHarness('https://www.bilibili.com/?bilitube_category=live',[],disabled);
  assert.equal(live.latest().loading,false);
  assert.equal(live.pending.some(item=>item.type==='home-sections'),false);
  await live.changeSettings({...disabled,homeLiveShelf:true});
  assert.equal(live.latest().loading,true);
  await live.reply('home-sections',{}, {live:{code:0,data:{}}});
  assert.equal(live.latest().loading,false);
});

test('empty favorite folder responses render empty state without a stale folder selection', async () => {
  for(const list of [[],null,[null,{}]]){
    const h=appHarness('https://space.bilibili.com/123/favlist?fid=unavailable');
    await h.reply('favorites',{}, {folders:{code:0,data:{list}},resources:null,mediaId:'',page:1,hasMore:false});
    assert.equal(h.latest().selectedId,'');
    assert.equal(h.latest().error,'');assert.equal(h.latest().hasMore,false);assert.equal(h.latest().videos.length,0);
  }
});

test('failed feeds display a retry action instead of an end-of-list label', () => {
  const {ui}=uiHarness();const sentinel=new Element('div');sentinel.dataset.btFeed='search';let retried;
  ui.updateFeedStatus({querySelector:()=>sentinel},{error:'Offline',hasMore:false,loading:false},{retryFeed:feed=>{retried=feed;}});
  assert.equal(sentinel.dataset.btManual,'true');assert.equal(sentinel.children[0].textContent,'Offline');
  sentinel.children[1].listeners.get('click')[0]({});assert.equal(retried,'search');
});

for(const dismissal of ['Escape','blur','clear'])test(`late suggestions stay dismissed after ${dismissal}`,async()=>{
  const {ui,context}=uiHarness();let scheduled,reply;
  context.setTimeout=fn=>{scheduled=fn;return 1;};context.clearTimeout=()=>{};
  const header=ui.createTopbar({query:'demo'},{requestSearchSuggestions:()=>new Promise(resolve=>{reply=resolve;})});
  const input=header.querySelector('.bt-search-input');input.listeners.get('input')[0]();const pending=scheduled();
  if(dismissal==='Escape')input.listeners.get('keydown')[0]({key:'Escape',preventDefault(){}});
  else if(dismissal==='blur')input.listeners.get('blur')[0]();
  else {input.value='';input.listeners.get('input')[0]();input.value='demo';}
  reply(['demo suggestion']);await pending;assert.equal(header.querySelector('.bt-search-suggestions').hidden,true);
});

test('empty search focus shows the native default word, history and trending panel', async () => {
  const { ui } = uiHarness();
  const header = ui.createTopbar({settings:{searchSuggestions:true}}, {
    requestSearchDefaultWord: async () => '默认推荐词',
    requestSearchTrending: async () => ({
      title:'bilibili热搜', items:[{ keyword:'热词', label:'热词展示', position:1, icon:'' }],
    }),
  });
  const input = header.querySelector('.bt-search-input');
  input.listeners.get('focus')[0]();
  await settle(); await settle();
  assert.equal(input.placeholder, '默认推荐词');
  const panel = header.querySelector('.bt-search-suggestions');
  assert.equal(panel.hidden, false);
  assert.ok(panel.querySelector('.bt-search-trending'));
  assert.equal(panel.querySelector('.bt-search-rank').textContent, '1');
  assert.equal(panel.querySelector('.bt-search-trending-text').textContent, '热词展示');
});

test('focusing search again retries the default word and trending after a temporary API failure', async () => {
  const {ui} = uiHarness();
  let defaultRequests=0,trendingRequests=0;
  const header=ui.createTopbar({route:'search-all'}, {
    requestSearchDefaultWord:async()=>++defaultRequests===1?null:'Recovered default',
    requestSearchTrending:async()=>++trendingRequests===1?null:{title:'Trending',items:[{keyword:'Recovered trend',position:1}]},
  });
  const input=header.querySelector('.bt-search-input');
  input.listeners.get('focus')[0]();
  await settle();
  assert.equal(header.querySelector('.bt-search-suggestions').hidden,true);

  input.listeners.get('blur')[0]();
  input.listeners.get('focus')[0]();
  await settle();
  assert.equal(input.placeholder,'Recovered default');
  assert.equal(header.querySelector('.bt-search-trending-text').textContent,'Recovered trend');
});

test('a late trending response preserves the history item selected with the keyboard', async () => {
  const {ui,context}=uiHarness();
  context.localStorage={getItem:()=>JSON.stringify(['Fixture history'])};
  let finishTrending;
  const header=ui.createTopbar({route:'search-all'},{
    requestSearchTrending:()=>new Promise(resolve=>{finishTrending=resolve;}),
  });
  const input=header.querySelector('.bt-search-input');
  input.listeners.get('focus')[0]();
  await settle();
  input.listeners.get('keydown')[0]({key:'ArrowDown',preventDefault(){}});
  assert.equal(header.querySelector('.bt-search-history-item').attributes['aria-selected'],'true');

  finishTrending({title:'Trending',items:[{keyword:'Later trend',position:1}]});
  await settle();
  assert.equal(header.querySelector('.bt-search-history-item').attributes['aria-selected'],'true');
  assert.equal(input.attributes['aria-activedescendant'],header.querySelector('.bt-search-history-item').id);
});

test('finishing a partial fans directory rerenders the native visibility limit message', () => {
  const {ui,document}=uiHarness();
  const outlet=new Element('div');
  outlet.querySelectorAll=selector=>[outlet.querySelector(selector)].filter(Boolean);
  document.createDocumentFragment=()=>new Element('fragment');
  const item={mid:'7',name:'Fixture',href:'https://space.bilibili.com/7'};
  const previous={route:'space-fans',mid:'42',items:[item],connections:{items:[item],total:60,hasMore:true}};
  const data={...previous,hasMore:false,connections:{...previous.connections,hasMore:false}};
  ui.renderSpace(outlet,previous,{});
  assert.equal(outlet.querySelector('.bt-channel-directory-limit'),null);
  assert.equal(ui.appendFeed(outlet,'space-fans',data,previous,{}),false);
  outlet.replaceChildren();
  ui.renderSpace(outlet,data,{});
  assert.match(outlet.querySelector('.bt-channel-directory-limit').textContent,/1 \/ 60/);
});

test('the home search has a stable label and still offers suggestions', async () => {
  const { ui } = uiHarness();
  let promotedRequests = 0;
  const header = ui.createTopbar({route:'home'}, {
    requestSearchDefaultWord: async () => { promotedRequests++; return '默认推荐词'; },
    requestSearchTrending: async () => ({items:[{keyword:'摄影',label:'摄影',position:1}]}),
  });
  const input = header.querySelector('.bt-search-input');
  input.listeners.get('focus')[0]();
  await settle();
  assert.equal(input.placeholder, '搜索 Bilibili');
  assert.equal(promotedRequests, 0);
  assert.equal(header.querySelector('.bt-search-trending-text').textContent, '摄影');
  ui.updateTopbar(header, {route:'search-all'});
  await settle();
  assert.equal(input.placeholder, '默认推荐词');
  ui.updateTopbar(header, {route:'home'});
  assert.equal(input.placeholder, '搜索 Bilibili');
});

test('search history renders in the empty focus panel and supports clear and record', async () => {
  const { ui, context } = uiHarness();
  context.localStorage.setItem('bilitube_search_history', JSON.stringify([{value:'摄影教程'},{value:'NAS 搭建'}]));
  const header = ui.createTopbar({}, { requestSearchTrending: async () => ({ title:'', items:[] }) });
  const input = header.querySelector('.bt-search-input');
  input.listeners.get('focus')[0]();
  await settle(); await settle();
  const panel = header.querySelector('.bt-search-suggestions');
  assert.equal(panel.hidden, false);
  const section = panel.querySelector('.bt-search-history');
  assert.equal(section.children[1].children.length, 2);
  assert.equal(section.children[1].children[0].children[0].children[1].textContent, '摄影教程');
  section.children[0].children[1].listeners.get('click')[0]();
  assert.equal(panel.hidden, true);
  assert.deepEqual(JSON.parse(context.localStorage.getItem('bilitube_search_history')), []);
  const form = header.querySelector('.bt-search');
  input.value = '新搜索';
  form.listeners.get('submit')[0]({ preventDefault() {} });
  assert.equal(JSON.parse(context.localStorage.getItem('bilitube_search_history'))[0].value, '新搜索');
});

test('an empty shared history replaces old site data and is read again when refocusing',async()=>{
  const {ui,context}=uiHarness();
  const key='bilitube_search_history';
  let shared=[{value:'shared entry'}];
  context.chrome={storage:{local:{get:(_key,done)=>done({[key]:shared})}}};
  context.localStorage.setItem(key,JSON.stringify(['outdated copy']));
  const header=ui.createTopbar();
  const input=header.querySelector('.bt-search-input');
  input.listeners.get('focus')[0]();
  await settle();
  assert.equal(header.querySelector('.bt-search-history-text').textContent,'shared entry');
  assert.equal(context.localStorage.getItem(key),null);
  shared=[];
  context.localStorage.setItem(key,JSON.stringify(['older copy']));
  input.listeners.get('blur')[0]();
  input.listeners.get('focus')[0]();
  await settle();
  assert.equal(header.querySelector('.bt-search-history'),null);
  assert.equal(context.localStorage.getItem(key),null);
});

test('late default-panel results stay dismissed after Escape or disabling suggestions', async () => {
  for (const dismissal of ['Escape','disabled']) {
    const {ui} = uiHarness();
    const data = {route:'home',query:'',settings:{searchSuggestions:true}};
    let reply;
    const trending = new Promise(resolve => { reply = resolve; });
    const header = ui.createTopbar(data,{requestSearchTrending:() => trending});
    const field = header.querySelector('.bt-search-input');
    const panel = header.querySelector('.bt-search-suggestions');
    field.listeners.get('focus')[0]();
    if (dismissal === 'Escape') field.listeners.get('keydown')[0]({key:'Escape',preventDefault(){}});
    else ui.updateTopbar(header,{...data,settings:{searchSuggestions:false}});
    reply({title:'Fixture trends',items:[{keyword:'Hot topic',position:1}]});
    await settle();
    assert.equal(panel.hidden,true,dismissal);
    assert.equal(field.attributes['aria-expanded'],'false',dismissal);
    ui.updateTopbar(header,data);
    field.listeners.get('focus')[0]();
    assert.equal(panel.hidden,false,dismissal);
    assert.equal(panel.querySelector('.bt-search-trending-text').textContent,'Hot topic');
  }
});

test('disabled search suggestions suppress the default focus panel', async () => {
  const { ui } = uiHarness();
  let requested = false;
  const header = ui.createTopbar({settings:{searchSuggestions:false}}, {
    requestSearchDefaultWord: async () => { requested = true; return '不应出现'; },
    requestSearchTrending: async () => { requested = true; return { title:'', items:[] }; },
  });
  const input = header.querySelector('.bt-search-input');
  input.listeners.get('focus')[0]();
  await settle();
  assert.equal(requested, false);
  assert.equal(input.placeholder, '搜索');
  assert.equal(header.querySelector('.bt-search-suggestions').hidden, true);
});

test('IME composition suppresses suggestions and does not select a result on confirmation',()=>{
  const {ui,context}=uiHarness();let scheduled=0;
  context.setTimeout=()=>{scheduled++;return scheduled;};context.clearTimeout=()=>{};
  const header=ui.createTopbar({query:'中文'},{requestSearchSuggestions:()=>[]});const input=header.querySelector('.bt-search-input');
  input.listeners.get('compositionstart')[0]();input.listeners.get('input')[0]();
  input.listeners.get('keydown')[0]({key:'Enter',isComposing:true,preventDefault:()=>assert.fail('IME confirmation must stay native')});
  assert.equal(scheduled,0);input.listeners.get('compositionend')[0]();assert.equal(scheduled,1);
});

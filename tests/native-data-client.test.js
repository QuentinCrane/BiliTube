const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function harness(href='https://search.bilibili.com/all?keyword=demo',readyState='complete'){
  const timers=new Map(),sent=[],posted=[];let next=0,listener;
  const context=vm.createContext({URL,URLSearchParams,location:new URL(href),BiliTubePolicy:require('../src/core/policy'),setTimeout:(fn,ms)=>{timers.set(++next,{fn,ms});return next},clearTimeout:id=>timers.delete(id),addEventListener:(type,fn)=>{if(type==='message')listener=fn},chrome:{runtime:{sendMessage:(message,reply)=>sent.push({message,reply})}}});
  context.window=context;
  context.document=new EventTarget();
  context.document.readyState=readyState;
  context.postMessage=message=>posted.push(message);
  vm.runInContext(fs.readFileSync(require.resolve('../src/core/api-client.js'),'utf8'),context);
  return {api:context.BiliTubeApiClient,sent,timers,posted,
    nativeCovers(){context.document.querySelector=()=>({});},
    finishParsing(){context.document.readyState='interactive';context.document.dispatchEvent(new Event('readystatechange'));},
    tick(ms){for(const [id,timer] of [...timers])if(timer.ms===ms){timers.delete(id);timer.fn();}},
    deliver(payload,type='native-data'){context.payload=payload;context.type=type;context.listener=listener;vm.runInContext("listener({source:window,data:{source:'bilitube-bridge-core',type,payload}})",context);}};
}
const snapshot=(keyword='demo')=>({type:'search',href:'https://search.bilibili.com/all?keyword=demo&vt=42',params:{keyword,category:'all',page:1},payload:{code:0,data:{result:[],numPages:0}}});

test('space lists consume the page bridge envelope and preserve its privacy response',async()=>{
  const h=harness('https://space.bilibili.com/123/fans/fans');
  const request=h.api.request('space-relations',{mid:'123',kind:'fans',page:1});
  const payload={code:22118,message:'private'};
  h.deliver({requestId:h.posted[0].requestId,payload},'space-relations-result');
  assert.equal(await request,payload);
  assert.equal(h.sent.length,0);assert.equal(h.timers.size,0);
});

test('space lists use a completed worker backup when the page transport fails',async()=>{
  const h=harness('https://space.bilibili.com/123/fans/follow');
  const request=h.api.request('space-relations',{mid:'123',kind:'following',page:1});
  h.tick(700);
  const payload={code:0,data:{list:[]}};
  h.sent[0].reply({ok:true,data:payload});
  h.deliver({requestId:h.posted[0].requestId,payload:{code:-1}},'space-relations-result');
  assert.equal(await request,payload);
  assert.equal(h.sent.length,1);assert.equal(h.timers.size,0);
});

test('the native page response paints without sending a duplicate extension request',async()=>{
  const h=harness();const pending=h.api.request('search',{keyword:'demo',category:'all',page:1,nativeFirst:true});
  h.deliver(snapshot());assert.equal((await pending).code,0);h.tick(250);
  assert.equal(h.sent.length,0);assert.equal(h.timers.size,0);
});

test('a late extension response cannot replace faster native results',async()=>{
  const h=harness();const pending=h.api.request('search',{keyword:'demo',category:'all',nativeFirst:true});h.tick(250);
  assert.equal(h.sent.length,1);assert.equal(h.sent[0].message.params.nativeFirst,undefined);
  h.deliver(snapshot());const result=await pending;h.sent[0].reply({ok:true,data:{code:0,data:{result:['late']}}});
  assert.deepEqual(result.data.result,[]);assert.equal(h.timers.size,0);
});

test('a worker error during parsing allows the embedded search results to win',async()=>{
  const h=harness(undefined,'loading');
  const pending=h.api.request('search',{keyword:'demo',category:'all',nativeFirst:true});
  h.tick(250);
  h.sent[0].reply({ok:true,data:{code:-412}});
  const native=snapshot();
  h.deliver(native);
  assert.equal(await pending,native.payload);
  assert.equal(h.timers.size,0);
});

test('search with no embedded response surfaces its worker failure shortly after parsing',async()=>{
  const h=harness(undefined,'loading');
  const pending=h.api.request('search',{keyword:'demo',category:'all',nativeFirst:true});
  h.tick(250);
  const failure={code:-412};
  h.sent[0].reply({ok:true,data:failure});
  h.finishParsing();
  h.tick(250);
  assert.equal(await pending,failure);
  assert.equal(h.timers.size,0);
});

test('native cover markup allows a bounded handoff to an embedded homepage response',async()=>{
  const href='https://www.bilibili.com/';
  for(const scenario of ['embedded','missing','timeout','off']){
    const h=harness(href,'loading');
    h.nativeCovers();
    const pending=h.api.request('home',{page:1,nativeFirst:true},{reuseHomeCovers:scenario!=='off'});
    h.tick(250);
    assert.equal(h.sent.length,scenario==='off'?1:0);
    const payload={code:0,data:{item:[]}};
    if(scenario==='embedded')h.deliver({type:'home',params:{page:1},href,payload});
    if(scenario==='missing'){
      h.deliver({href},'native-home-missing');
      assert.equal(h.sent.length,1);
    }
    h.tick(150);
    assert.equal(h.sent.length,scenario==='embedded'?0:1);
    h.sent[0]?.reply({ok:true,data:payload});
    assert.equal(await pending,payload);
    assert.equal(h.timers.size,0);
  }
});

test('a parsed homepage without embedded data starts one fallback and still accepts native data',async()=>{
  const href='https://www.bilibili.com/';
  const h=harness(href);
  const pending=h.api.request('home',{page:1,nativeFirst:true});
  h.deliver({href:href+'?bilitube_category=tech'},'native-home-missing');
  assert.equal(h.sent.length,0);
  h.deliver({href},'native-home-missing');
  assert.equal(h.sent.length,1);
  h.tick(250);h.deliver({href},'native-home-missing');
  assert.equal(h.sent.length,1);
  h.sent[0].reply({ok:true,data:{code:-1}});
  const payload={code:0,data:{item:[{bvid:'BVtest',title:'Native recommendations'}]}};
  h.deliver({type:'home',params:{page:1},href,payload});
  assert.equal(await pending,payload);
  assert.equal(h.timers.size,0);
});

test('home reads begun after parsing reuse known embedded data or start the fallback immediately',async()=>{
  const href='https://www.bilibili.com/';
  const h=harness(href);
  h.deliver({href},'native-home-missing');
  const pending=h.api.request('home',{page:1,nativeFirst:true});
  assert.equal(h.sent.length,1);
  const payload={code:0,data:{item:[{bvid:'BVtest',title:'Recommendations'}]}};
  h.sent[0].reply({ok:true,data:payload});
  assert.equal(await pending,payload);

  h.deliver({type:'home',params:{page:1},href,payload});
  assert.equal(await h.api.request('home',{page:1,nativeFirst:true}),payload);
  assert.equal(h.sent.length,1);
});

test('a missing native response and hanging runtime request resolve within the read deadline',async()=>{
  const h=harness();const pending=h.api.request('search',{keyword:'demo',category:'all',nativeFirst:true});
  h.deliver(snapshot('other'));h.tick(250);assert.equal(h.sent.length,1);h.tick(5000);
  assert.equal(await pending,null);assert.equal(h.timers.size,0);
});

test('cached native data is reused for matching requests but not different queries',async()=>{
  const h=harness();h.deliver(snapshot());assert.equal((await h.api.request('search',{keyword:'demo',category:'all',nativeFirst:true})).code,0);
  const next=h.api.request('search',{keyword:'new',category:'all',nativeFirst:true});h.tick(250);h.tick(5000);
  assert.equal(await next,null);assert.equal(h.sent.length,1);
});

test('an explicit refresh bypasses native snapshots and only accepts its fresh runtime response',async()=>{
  const h=harness();h.deliver(snapshot());
  const pending=h.api.request('search',{keyword:'demo',category:'all',nativeFirst:true,forceFresh:true});
  assert.equal(h.sent.length,1);assert.equal(h.sent[0].message.params.forceFresh,true);
  h.deliver(snapshot());h.sent[0].reply({ok:true,data:{code:0,data:{result:['fresh']}}});
  assert.deepEqual((await pending).data.result,['fresh']);assert.equal(h.timers.size,0);
});

test('a native response dispatched before a refresh cannot repopulate the refreshed request cache', async () => {
  const h=harness();
  const params={keyword:'demo',category:'all',nativeFirst:true};
  const old={...snapshot(),startedAt:Date.now()-1000};
  const refresh=h.api.request('search',{...params,forceFresh:true});
  const refreshed={code:0,data:{result:['refreshed']}};
  h.sent[0].reply({ok:true,data:refreshed});
  assert.equal(await refresh,refreshed);
  h.deliver(old);

  const next=h.api.request('search',params);
  h.tick(250);
  assert.equal(h.sent.length,2);
  const current={...snapshot(),startedAt:Date.now()+1000,payload:{code:0,data:{result:['current native']}}};
  h.deliver(current);
  assert.equal(await next,current.payload);
  h.deliver({...current,startedAt:current.startedAt-1,payload:{code:0,data:{result:['out of order']}}});
  assert.equal(await h.api.request('search',params),current.payload);
});

test('route cancellation releases native waiters and prevents delayed fallback requests',async()=>{
  const h=harness(),controller=new AbortController();
  const pending=h.api.request('search',{keyword:'demo',nativeFirst:true},{signal:controller.signal});
  controller.abort();assert.equal(await pending,null);assert.equal(h.timers.size,0);
  h.deliver(snapshot());h.tick(250);assert.equal(h.sent.length,0);
  assert.equal(await h.api.request('account',{}, {signal:controller.signal}),null);assert.equal(h.sent.length,0);
});

test('route cancellation ignores late read responses and does not cancel writes',async()=>{
  const h=harness(),controller=new AbortController();
  const pending=h.api.request('account',{}, {signal:controller.signal});
  controller.abort();h.sent[0].reply({ok:true,data:{code:0}});
  assert.equal(await pending,null);assert.equal(h.timers.size,0);
  const write=h.api.request('watchlater-toggle',{bvid:'BVtest'},{signal:controller.signal});
  assert.equal(h.sent.length,2);h.sent[1].reply({ok:true,data:{code:0}});assert.equal((await write).code,0);
});

test('an unanswered write releases its caller and ignores a late reply', async () => {
  const h = harness();
  const pending = h.api.request('watchlater-toggle', {bvid:'BVtest'});
  assert.equal(h.sent.length, 1);
  h.tick(10000);
  assert.equal(await pending, null);
  h.sent[0].reply({ok:true,data:{code:0}});
  assert.equal(h.timers.size, 0);
});

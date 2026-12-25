const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('author mirroring waits for MAIN-world hydration readiness and cancels pending retries',()=>{
  const timers=new Map();let ready=false,next=0;
  const classes=new Set(['bilitube-watch-preflight']);
  const element=(tag,cls='')=>({tagName:tag,className:cls,isConnected:true,dataset:{},children:[],append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},querySelector(){return null},addEventListener(){},setAttribute(){},remove(){this.isConnected=false}});
  const main=element('main');
  const doc={documentElement:{classList:{add:(...keys)=>keys.forEach(key=>classes.add(key)),remove:(...keys)=>keys.forEach(key=>classes.delete(key)),toggle:()=>{}}},
    querySelector:selector=>selector==='#app'?{}:selector==='.bt-native-watch-main'?main:null,removeEventListener(){}};
  const context=vm.createContext({BiliTubeUI:{e:element,icon:()=>element('svg')},setTimeout:fn=>{timers.set(++next,fn);return next},clearTimeout:id=>timers.delete(id)});
  vm.runInContext(fs.readFileSync(require.resolve('../src/core/watch.js'),'utf8'),context);
  const watch=context.BiliTubeWatch.createDecorator(doc);
  // Pass hydration via the same callback the isolated-world app supplies.
  // mount() saves callbacks even when the native player is still missing.
  watch.mount({}, {canDecorateAuthor:()=>ready});
  watch.updateContext({creator:{name:'Native creator',href:'https://space.bilibili.com/123'}});
  assert.equal(main.children.length,0);assert.equal(classes.has('bt-watch-author-ready'),false);
  ready=true;watch.updateContext({});
  assert.equal(main.children.length,1);assert.equal(classes.has('bt-watch-author-ready'),true);
  watch.updateContext({});assert.equal(main.children.length,1);
  watch.destroy();assert.equal(timers.size,0);assert.equal(classes.has('bilitube-watch-preflight'),false);
});

test('MAIN-world bridge publishes hydration readiness once, across isolated-world boundaries',()=>{
  const messages=[],listeners=new Map();let poll;
  const app={__vue__:{_isMounted:false}};
  const context=vm.createContext({location:{href:'https://www.bilibili.com/video/BVdemo'},document:{title:'Fixture',querySelector:()=>app,addEventListener(){}},history:{pushState(){},replaceState(){}},postMessage:message=>messages.push(message),addEventListener:(name,listener)=>listeners.set(name,listener),setInterval:fn=>{poll=fn;},queueMicrotask:fn=>fn()});
  context.window=context;
  vm.runInContext(fs.readFileSync(require.resolve('../src/page/bridge.js'),'utf8'),context);
  assert.equal(messages.at(-1).payload.hydrated,false);
  app.__vue__._isMounted=true;poll();assert.equal(messages.at(-1).payload.hydrated,true);
  const count=messages.length;poll();assert.equal(messages.length,count);
  // The native SPA can change video data after the URL notification while
  // the Vue app remains mounted; publish the new identity exactly once.
  context.__INITIAL_STATE__={videoData:{bvid:'BVnext',aid:22}};
  poll();assert.equal(messages.at(-1).payload.video.bvid,'BVnext');
  const afterVideo=messages.length;poll();assert.equal(messages.length,afterVideo);
});

test('Watch uses the latest theme while mounting and can recover after an unavailable video', () => {
  for (const initialTimesOut of [false, true]) {
    const timers = new Map();
    const classes = new Set(['bilitube-watch-preflight']);
    let next = 0;
    let layoutReady = false;
    const element = (tag, cls, label) => ({
      label, matches:()=>false, contains:()=>false, style:{setProperty(){}}, setAttribute(){}, replaceChildren(){this.children=[];},
      isConnected:true, dataset:{}, children:[],
      classList:{add(){}, remove(){}, contains:() => false},
      append(...nodes){this.children.push(...nodes);},
      remove(){this.isConnected=false;},
      querySelector:() => null, querySelectorAll:() => [],
      addEventListener(){}, removeEventListener(){},
    });
    const native = new Map(['.video-container-v1','.video-container-v1 > .left-container',
      '.video-container-v1 > .right-container','#playerWrap','.video-info-container'].map(selector => [selector,element()]));
    const panel = element();
    native.set('.up-panel-container', panel);
    let notifyAuthor, name = 'First';
    const doc = {
      body:element(),
      documentElement:{classList:{
        add:(...values) => values.forEach(value => classes.add(value)),
        remove:(...values) => values.forEach(value => classes.delete(value)),
        toggle(){},
      }},
      querySelector:selector => layoutReady ? native.get(selector) || null : null,
      querySelectorAll:() => [],
      addEventListener(){}, removeEventListener(){},
    };
    const context = vm.createContext({
      MutationObserver:class {
        constructor(fn){this.fn=fn;}
        observe(node,options){if(node===panel && options.characterData) notifyAuthor=this.fn;}
        disconnect(){if(this.fn===notifyAuthor) notifyAuthor=null;}
      },
      BiliTubeUI:{e:element,icon:element,createTopbar:element},
      setTimeout:fn => { timers.set(++next,fn); return next; },
      clearTimeout:id => timers.delete(id),
    });
    vm.runInContext(fs.readFileSync(require.resolve('../src/core/watch.js'),'utf8'),context);
    const watch = context.BiliTubeWatch.createDecorator(doc);
    const runNext = () => {
      const [id, fn] = timers.entries().next().value;
      timers.delete(id);
      fn();
    };
    assert.equal(watch.mount({bvid:'BVmissing'}, {readCreator:()=>({name})}, 'light'), false);
    if (initialTimesOut) {
      for (let tries=0; timers.size && tries<30; tries++) runNext();
      assert.equal(timers.size, 0);
      assert.equal(classes.has('bilitube-watch-preflight'), false);
    }
    watch.updateTheme('dark');
    layoutReady = true;
    if (initialTimesOut) watch.updateContext({bvid:'BVavailable'});
    else runNext();
    assert.equal(doc.body.children.length,1);
    assert.equal(doc.body.children[0].dataset.btTheme,'dark');
    assert.equal(classes.has('bt-watch-ready'),true);
    const main = native.get('.video-container-v1 > .left-container');
    watch.updateContext({bvid:'BVnext',creator:{name}});
    assert.match(JSON.stringify(main.children),/First/);
    name='Second';
    notifyAuthor();
    assert.match(JSON.stringify(main.children),/Second/);
    assert.doesNotMatch(JSON.stringify(main.children),/First/);
    watch.destroy();
    assert.equal(notifyAuthor,null);
    assert.equal(timers.size,0);
  }
});

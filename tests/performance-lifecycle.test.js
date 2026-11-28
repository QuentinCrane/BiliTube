const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function harness() {
  const timers = new Map();
  const observed = new Set();
  const requests = [];
  const docListeners = new Map();
  let notifyIntersection;
  const document = {hidden:false,addEventListener:(type,fn)=>docListeners.set(type,fn),removeEventListener:type=>docListeners.delete(type)};
  let nextTimer = 0;
  const context = vm.createContext({
    document,
    setTimeout(fn) { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    IntersectionObserver: class {
      constructor(callback) { notifyIntersection = callback; }
      observe(card) { observed.add(card); }
      unobserve(card) { observed.delete(card); }
      disconnect() { observed.clear(); }
    },
  });
  vm.runInContext(fs.readFileSync(require.resolve('../src/core/preview.js'), 'utf8'), context);
  const controller = context.BiliTubePreview.createController({ requestMedia: id => requests.push(id) });
  function card() {
    const listeners = new Map();
    return {
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
      contains() { return false; },
      fire(type,properties={}) { for (const fn of listeners.get(type) || []) fn({ relatedTarget:null,...properties }); },
      count() { return [...listeners.values()].reduce((sum, set) => sum + set.size, 0); },
    };
  }
  return { controller, card, timers, observed, requests, document, docListeners,
    intersection: (card, isIntersecting) => notifyIntersection([{ target:card, isIntersecting }]) };
}

test('preview destruction releases all card listeners, observations and pending work', () => {
  const h = harness();
  const cards = Array.from({ length: 500 }, h.card);
  for (const card of cards) h.controller.bind(card, { bvid: 'BVtest' }, {});
  cards[0].fire('pointerenter');
  assert.equal(h.timers.size, 1);
  assert.equal(h.observed.size, 500);
  h.controller.destroy();
  assert.equal(h.timers.size, 0);
  assert.equal(h.observed.size, 0);
  assert.equal(cards.reduce((sum, card) => sum + card.count(), 0), 0);
  cards[0].fire('pointerenter');
  assert.equal(h.timers.size, 0);
});

test('rebinding a preview card does not accumulate listeners and old cleanup is harmless', () => {
  const h = harness();
  const card = h.card();
  const oldCleanup = h.controller.bind(card, { bvid: 'BVold' }, {});
  h.controller.bind(card, { bvid: 'BVnew' }, {});
  oldCleanup();
  assert.equal(card.count(), 4);
  card.fire('pointerenter');
  assert.equal(h.timers.size, 1);
  [...h.timers.values()][0]();
  assert.deepEqual(h.requests, ['BVnew']);
  h.controller.destroy();
  assert.equal(card.count(), 0);
});

test('keyboard focus can start a preview and touch contact does not schedule one',()=>{
  const h=harness(),card=h.card();
  h.controller.bind(card,{bvid:'BVkeyboard'},{});
  card.fire('pointerenter',{pointerType:'touch'});assert.equal(h.timers.size,0);
  card.fire('focusin',{target:{matches:()=>true}});assert.equal(h.timers.size,1);
  [...h.timers.values()][0]();assert.deepEqual(h.requests,['BVkeyboard']);
  h.controller.destroy();assert.equal(card.count(),0);
});

test('duplicate video cards cannot cancel each other and the controller can be reused', () => {
  const h = harness();
  const first = h.card(), second = h.card();
  const unbind = h.controller.bind(first, { bvid: 'BVsame' }, {});
  h.controller.bind(second, { bvid: 'BVsame' }, {});
  second.fire('pointerenter');
  unbind();
  assert.equal(h.timers.size, 1);
  h.controller.destroy();
  h.controller.bind(first, { bvid: 'BVagain' }, {});
  first.fire('pointerenter');
  assert.equal(h.timers.size, 1);
  assert.equal(h.observed.size, 1);
  h.controller.destroy();
  assert.equal(first.count(), 0);
});

test('repeated pointer entry on the active card does not restart its pending preview', () => {
  const h=harness(),card=h.card();h.controller.bind(card,{bvid:'BVsame'},{});
  card.fire('pointerenter');const timer=[...h.timers.keys()][0];card.fire('pointerenter');
  assert.deepEqual([...h.timers.keys()],[timer]);h.controller.destroy();
});

test('native playback cancels a recommendation fallback and wins over a late media lookup', () => {
  const h = harness(), card = h.card();
  const native = {readyState:0, paused:true};
  const unbind = h.controller.bind(card, {bvid:'BVnative'}, card, {
    initialEvent:{pointerType:'mouse'}, minDelay:1600, nativeMedia:()=>native,
  });
  assert.equal(h.timers.size,1);
  native.readyState=4;native.paused=false;
  card.fire('playing',{target:native});
  assert.equal(h.timers.size,0);
  assert.deepEqual(h.requests,[]);
  native.readyState=0;native.paused=true;
  card.fire('pointerenter',{pointerType:'mouse'});
  [...h.timers.values()][0]();
  assert.deepEqual(h.requests,['BVnative']);
  native.readyState=4;native.paused=false;
  h.controller.resolve('BVnative','https://fixture.invalid/late.webm');
  assert.equal(h.controller.isActive(),false);
  unbind();
  assert.equal(card.count(),0);
});

test('reconciliation prunes only detached preview cards', () => {
  const h=harness(),retained=h.card(),removed=h.card();retained.isConnected=true;removed.isConnected=false;
  h.controller.bind(retained,{bvid:'BVkeep'},{});h.controller.bind(removed,{bvid:'BVremoved'},{});
  removed.fire('pointerenter');h.controller.prune();assert.equal(removed.count(),0);assert.equal(h.timers.size,0);
  assert.equal(retained.count(),4);assert.equal(h.observed.size,1);h.controller.destroy();
});

test('motion can reuse preview visibility and unknown or unbound cards remain eligible', () => {
  const h=harness(),card=h.card();
  h.controller.bind(card,{bvid:'BVvisible'},{});
  assert.equal(h.controller.isKnownOffscreen(card),false);
  h.intersection(card,false);
  assert.equal(h.controller.isKnownOffscreen(card),true);
  h.intersection(card,true);
  assert.equal(h.controller.isKnownOffscreen(card),false);
  h.intersection(card,false);
  h.controller.destroy();
  assert.equal(h.controller.isKnownOffscreen(card),false);
  h.intersection(card,false); // a queued notification after cleanup is stale
  assert.equal(h.controller.isKnownOffscreen(card),false);
  h.controller.bind(card,{bvid:'BVagain'},{});
  assert.equal(h.controller.isKnownOffscreen(card),false);
  h.controller.destroy();
});

test('hidden tabs cancel pending previews and reject new hover work without removing card bindings', () => {
  const h=harness(),card=h.card();h.controller.bind(card,{bvid:'BVhidden'},{});
  card.fire('pointerenter');assert.equal(h.timers.size,1);
  h.document.hidden=true;h.docListeners.get('visibilitychange')();
  assert.equal(h.timers.size,0);assert.equal(h.docListeners.size,0);assert.equal(card.count(),4);
  card.fire('pointerenter');assert.equal(h.timers.size,0);
  h.controller.resolve('BVhidden','https://fixture.invalid/late.webm');
  h.document.hidden=false;card.fire('pointerenter');assert.equal(h.timers.size,1);
  h.controller.destroy();assert.equal(h.docListeners.size,0);assert.equal(h.timers.size,0);
});

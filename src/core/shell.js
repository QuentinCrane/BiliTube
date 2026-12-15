(function init(root, factory) {
  const ui = root && root.BiliTubeUI || (typeof require === 'function' ? require('./ui.js') : null);
  const reconcile = root && root.BiliTubeReconcile || (typeof require === 'function' ? require('./reconcile.js') : null);
  const api = factory(ui,reconcile);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeShell = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createShellModule(UI,Reconcile) {
  function createController(doc = document, options = {}) {
    // motion is an optional visual coordinator. Without it every branch below
    // still renders identical DOM, it just skips the transition polish.
    const motion = options.motion || null;
    let root = null, outlet = null, callbacks = null, chromeData = {}, previousRoute = null, previousPayload = null, transitionTimer = null, drawer = null;
    let homeResizeObserver = null, homeLayoutFrame = null, unbindDepth = null;
    let compactGuide = null;
    const onGuideWidthChange = event => { if (!event.matches) drawer?.close(); };
    const reducedMotion = () => Boolean(doc.defaultView && doc.defaultView.matchMedia && doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches);
    // One decision point for every animation the shell starts.
    function canAnimate(reason, extra = {}) {
      if (motion) return motion.allowed(reason, { strategy:'replace', ...extra });
      return !reducedMotion();
    }
    function stopHomeLayout() {
      if(homeResizeObserver)homeResizeObserver.disconnect();
      if(homeLayoutFrame!==null)doc.defaultView.cancelAnimationFrame(homeLayoutFrame);
      homeResizeObserver=null;homeLayoutFrame=null;
    }
    function observeHomeLayout(payload) {
      if(payload.route!=='home'||!payload.shelves?.length||!payload.videos?.length){stopHomeLayout();return;}
      const view=doc.defaultView;
      if(homeResizeObserver||typeof view?.ResizeObserver!=='function')return;
      let lastWidth=0;
      homeResizeObserver=new view.ResizeObserver(([entry])=>{
        if(!entry.contentRect.width||entry.contentRect.width===lastWidth)return;
        lastWidth=entry.contentRect.width;
        if(homeLayoutFrame!==null)return;
        homeLayoutFrame=view.requestAnimationFrame(()=>{
          homeLayoutFrame=null;
          const grid=outlet.querySelector('.bt-home-grid');
          const tracks=grid&&view.getComputedStyle(grid).gridTemplateColumns;
          // Resolved tracks reflect the actual grid width, including the guide and density.
          if(!tracks?.endsWith('px'))return;
          const columns=tracks.split(' ').length;
          if(columns!==previousPayload.homeColumns)render('home',{...previousPayload,homeColumns:columns,append:false});
        });
      });
      homeResizeObserver.observe(outlet);
    }
    function ensure(data={}, nextCallbacks={}) {
      callbacks = nextCallbacks; chromeData = data;
      if (root && root.isConnected) return root;
      if (root) destroy();
      compactGuide = doc.defaultView?.matchMedia?.('(max-width:1120px)') || null;
      compactGuide?.addEventListener?.('change', onGuideWidthChange);
      root = UI.e('div','bt-root');root.id='bilitube-root';root.dataset.btTheme='light';
      const header=UI.createTopbar(data,nextCallbacks);const body=UI.e('div','bt-body');const sidebar=UI.createSidebar(data,nextCallbacks);outlet=UI.e('main','bt-main');outlet.id='bilitube-outlet';
      unbindDepth=motion?.bindDepth?.(outlet);
      body.append(sidebar,outlet);root.append(header,body);doc.body.append(root);return root;
    }
    function render(route,data={}) {
      if (!root) ensure(data,callbacks||{});
      const payload={...data,route};
      if(route==='home')payload.homeColumns??=previousPayload?.homeColumns??3;
      observeHomeLayout(payload);
      outlet.setAttribute('aria-busy',String(Boolean(data.loading||data.refreshing)));
      if(data.append&&previousRoute===route&&UI.appendFeed){
        // Pagination reads as "the list grew", never as "the page re-entered".
        const appended=UI.appendFeed(outlet,route,payload,previousPayload,callbacks);
        if(appended){
          if(motion) motion.enterNew(appended);
          previousPayload=payload;return;
        }
      }
      if(Reconcile&&previousRoute===route&&previousPayload&&(previousPayload.renderKey||previousPayload.href)===(payload.renderKey||payload.href)&&previousPayload.mid===payload.mid){
        // Keyed reconcile: measure visible cards, apply, then invert-and-play.
        const articles=outlet.querySelectorAll('article');
        const frame=motion&&payload.homeColumns===previousPayload.homeColumns?motion.measure(outlet,articles):null;
        const hooks=frame&&motion?{beforeApply:()=>motion.prepare(),afterApply:()=>motion.play(frame)}:null;
        const fresh=UI.e('main','bt-main');
        const reuse=Reconcile.createReuse(articles);
        const staging={...callbacks,staging:true,reuseCard:reuse.take,bindPreview:(card,item,host)=>{card.__btPendingPreview={item,host};}};
        renderContent(fresh,route,payload,staging);
        Reconcile.update(outlet,fresh,callbacks||{},hooks,reuse);
        if(UI.updateFeedStatus)UI.updateFeedStatus(outlet,payload,callbacks);
        previousPayload=payload;return;
      }
      const shouldAnimate=previousRoute===null||previousRoute!==route;
      if(drawer)drawer.close();
      if(transitionTimer){clearTimeout(transitionTimer);transitionTimer=null;}
      outlet.classList.remove('is-route-entering');
      if(motion) motion.cancel(); // a full replacement invalidates any pending flip
      if(callbacks&&callbacks.beforeRender)callbacks.beforeRender();
      outlet.replaceChildren();
      root.dataset.route=route;
      outlet.dataset.route=route;
      renderContent(outlet,route,payload,callbacks);
      if(UI.updateFeedStatus)UI.updateFeedStatus(outlet,payload,callbacks);
      previousRoute=route;previousPayload=payload;
      if(shouldAnimate&&canAnimate('route')){
        const schedule=doc.defaultView&&typeof doc.defaultView.requestAnimationFrame==='function' ? doc.defaultView.requestAnimationFrame.bind(doc.defaultView) : (callback)=>setTimeout(callback,0);
        schedule(()=>{
          if(!outlet||!outlet.isConnected)return;
          outlet.classList.add('is-route-entering');
          transitionTimer=setTimeout(()=>{if(outlet)outlet.classList.remove('is-route-entering');transitionTimer=null;},560);
        });
      }
    }
    function renderContent(target,route,payload,handlers){
      if(UI.renderPageTools&&!String(route).startsWith('search-'))UI.renderPageTools(target,payload,handlers);
      if(route==='home')UI.renderHome(target,payload,handlers);
      else if(['search-all','search-video','search-user','search-bangumi','search-media'].includes(route))UI.renderSearch(target,payload,handlers);
      else if(route==='dynamic')UI.renderDynamic(target,payload,handlers);
      else if(route==='watchlater')UI.renderWatchLater(target,payload,handlers);
      else if(route==='favorites')UI.renderFavorites(target,payload,handlers);
      else if(route==='space-home'||route==='space-upload'||route==='space-following'||route==='space-fans')UI.renderSpace(target,payload,handlers);
    }
    function updateTheme(theme){if(root)root.dataset.btTheme=theme;doc.documentElement.dataset.btTheme=theme;}
    function updateChrome(data){chromeData={...chromeData,...data};if(root)UI.updateChrome(root,chromeData,callbacks||{});if(drawer)UI.updateChrome(drawer.backdrop,chromeData,callbacks||{});}
    // `instant` is for restoring a saved state on mount: animating that first
    // application would flash a collapsing guide on every page load.
    function setCollapsed(value,options={}){
      const side=root&&root.querySelector('[data-role="sidebar"]');
      if(!side)return;
      if(options.instant){
        root.classList.add('is-layout-instant');
        side.classList.toggle('is-collapsed',Boolean(value));
        const release=()=>{if(root)root.classList.remove('is-layout-instant');};
        if(doc.defaultView&&typeof doc.defaultView.requestAnimationFrame==='function')doc.defaultView.requestAnimationFrame(release);else release();
        return;
      }
      side.classList.toggle('is-collapsed',Boolean(value));
    }
    function toggleSidebar(){
      if(drawer?.isOpen()){drawer.close();return true;}
      if(root&&compactGuide?.matches){
        if(!drawer){drawer=UI.createSidebarDrawer(chromeData,callbacks||{});root.append(drawer.backdrop);}
        drawer.toggle();return true;
      }
      const side=root&&root.querySelector('[data-role="sidebar"]');if(side)side.classList.toggle('is-collapsed');return false;
    }
    function setLoading(){if(previousPayload)previousPayload.loading=true;if(outlet)outlet.setAttribute('aria-busy','true');const target=outlet&&outlet.querySelector('[data-bt-feed]');if(target&&UI.setFeedStatus)UI.setFeedStatus(target,true,true);}
    function destroy(){
      stopHomeLayout();
      unbindDepth?.();unbindDepth=null;
      compactGuide?.removeEventListener?.('change', onGuideWidthChange);
      compactGuide = null;
      if(transitionTimer){clearTimeout(transitionTimer);transitionTimer=null;}
      if(drawer)drawer.close();
      drawer=null;
      if(motion)motion.cancel();
      if(root)root.remove();
      root=null;outlet=null;previousRoute=null;previousPayload=null;
    }
    return { ensure, render, setLoading, updateTheme, updateChrome, setCollapsed, toggleSidebar, destroy, getRoot:()=>root };
  }
  return { createController };
});

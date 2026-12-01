"""Repeatable Edge fixtures for feed rendering, theme paint and Watch observer work."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import statistics

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SETUP = r"""() => {
  window.counts = {created:0, queries:0, articleMatches:0};
  const create = document.createElement.bind(document);
  document.createElement = (...args) => {counts.created++; return create(...args)};
  for (const proto of [Document.prototype, Element.prototype]) {
    for (const name of ['querySelector', 'querySelectorAll']) {
      const original = proto[name];
      proto[name] = function(...args) {
        counts.queries++;
        const result=original.apply(this,args);
        if(name==='querySelectorAll'&&args[0]==='article')counts.articleMatches+=result.length;
        return result;
      };
    }
  }
  window.cards = Array.from({length:500}, (_,i)=>({bvid:`BVperf${i}`,kind:'video',
    title:`Video ${i}`,href:`https://www.bilibili.com/video/BVperf${i}`,
    author:'Fixture',authorHref:'https://space.bilibili.com/123',meta:'100 views',
    thumbnail:'https://fixture.invalid/thumb.svg',duration:'2:00'}));
  window.preview = BiliTubePreview.createController();
  window.handlers = {bindPreview:preview.bind,afterReconcile:preview.prune,
    beforeRender:preview.destroy,showCardAuthor:()=>true,showCardMeta:()=>true};
  window.shell = BiliTubeShell.createController(document);
  window.payload = {href:'https://www.bilibili.com/',videos:cards,hasMore:false,shelves:[]};
  shell.ensure(payload,handlers); shell.render('home',payload);
  document.documentElement.dataset.btTheme='light';
  document.documentElement.dataset.btMotion='full';
  window.reveal = BiliTubeTheme.createRevealController(document);
} """


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', default=os.environ.get('BROWSER_EXECUTABLE', r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'))
    parser.add_argument('--output', default=str(ROOT/'output'/'performance-audit'/'report.json'))
    parser.add_argument('--runs', type=int, default=5)
    parser.add_argument('--source-dir', default=str(ROOT), help='Source snapshot to compare using the same fixture')
    parser.add_argument('--measure-only', action='store_true', help='Record old-source functional failures without failing the comparison')
    args = parser.parse_args()
    source_root=Path(args.source_dir).resolve()
    Path(args.output).parent.mkdir(parents=True,exist_ok=True)
    report = {'kind':'isolated headless Edge, 500-card fixture; not live account or display FPS', 'checks':[]}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.browser, headless=True)
        report.update(browser=browser.version,viewport=[1920,1080],deviceScaleFactor=2,runs=args.runs)
        context = browser.new_context(viewport={'width':1920,'height':1080}, device_scale_factor=2)
        context.route('**/*', lambda route: route.fulfill(content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#789"/></svg>'))
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.set_content('<!doctype html><html><body></body></html>')
        page.add_style_tag(path=str(source_root/'src/styles/core.css'))
        native_styles = source_root/'src/styles/native.css'
        if native_styles.is_file():
            page.add_style_tag(path=str(native_styles))
        for module in ['policy','ui','reconcile','shell','preview-model','preview','theme','extract','watch','native-adapter']:
            page.add_script_tag(path=str(source_root/f'src/core/{module}.js'))
        motion_available=(source_root/'src/core/motion.js').is_file()
        if motion_available:
            page.add_script_tag(path=str(source_root/'src/core/motion.js'))
        page.evaluate(SETUP)
        page.wait_for_timeout(700)
        report['render'] = {}
        for mode in ['unchanged','metadata','shelves']:
            samples = []
            for index in range(args.runs):
                samples.append(page.evaluate(r"""({mode,index}) => {
                  const first=document.querySelector('.bt-video-card');
                  const image=first.querySelector('img');
                  const videos=cards.map(item=>({...item}));
                  if(mode==='metadata')videos[0].title=`Changed ${index}`;
                  const shelves=mode==='shelves'&&index%2===0?[{key:'popular',title:'Popular',items:videos.slice(20,32)}]:[];
                  counts.created=counts.queries=0;
                  const start=performance.now();shell.render('home',{...payload,videos,shelves});
                  const ms=performance.now()-start;
                  const result={ms,created:counts.created,queries:counts.queries,
                    cardRetained:first===document.querySelector('.bt-video-card'),
                    imageRetained:image===document.querySelector('.bt-video-card img')};
                  if(mode==='metadata'&&!document.querySelector('.bt-card-title').textContent.includes(`Changed ${index}`))throw Error('Stale metadata');
                  if(document.querySelectorAll('.bt-video-card').length!==500+(shelves.length?12:0))throw Error('Lost or duplicate cards');
                  return result;
                }""", {'mode':mode,'index':index}))
                page.wait_for_timeout(80)
            assert all(s['cardRetained'] and s['imageRetained'] for s in samples)
            report['render'][mode] = {'medianMs':statistics.median(s['ms'] for s in samples),'medianCreated':statistics.median(s['created'] for s in samples),'samples':samples}
        report['checks'].append('Refresh, metadata changes and shelf insertion retain existing cards and images')
        report['loadedThumbnailAnimations'] = page.evaluate("() => [...document.querySelectorAll('.bt-thumb.is-image-loaded .bt-thumb-progress-shimmer')].filter(node=>getComputedStyle(node).animationName!=='none').length")
        report['listRefresh'] = page.evaluate(r"""() => {
          const result={};
          for(const route of ['search-video','favorites','space-upload','watchlater','dynamic']){
            try {
            const videos=cards.slice(0,100);
            const data={...payload,mid:'123',query:'fixture',category:'video',results:videos,videos,
              items:videos.map((video,i)=>({id:String(i),video})),shelves:[],folders:[]};
            shell.render(route,data);
            const first=document.querySelector('#bilitube-outlet article');
            const image=first.querySelector('img');counts.created=0;
            const start=performance.now();shell.render(route,{...data});
            result[route]={ms:performance.now()-start,created:counts.created,
              cardRetained:first===document.querySelector('#bilitube-outlet article'),imageRetained:image===first.querySelector('img')};
            if(!result[route].cardRetained||!result[route].imageRetained)throw Error(`Lost ${route} card`);
            } catch(error){result[route]={error:String(error)};}
          }
          shell.render('home',payload);
          // Duplicate keys, a changed copy and removals must never steal a
          // reserved unchanged card or leave an empty staging placeholder.
          const duplicate=[cards[0],{...cards[0],title:'Duplicate'},cards[1]];
          shell.render('home',{...payload,videos:duplicate});
          const original=[...document.querySelectorAll('.bt-video-card')];
          shell.render('home',{...payload,videos:[{...duplicate[1],title:'Changed duplicate'},duplicate[0]]});
          const current=[...document.querySelectorAll('.bt-video-card')];
          result.duplicates={passed:current.length===2&&current[1]===original[0]&&current[0].querySelector('.bt-card-title')?.textContent==='Changed duplicate'};
          shell.render('home',payload);return result;
        }""")
        if not args.measure_only:
            assert all('error' not in value for value in report['listRefresh'].values()), report['listRefresh']
            assert report['listRefresh']['duplicates']['passed'], report['listRefresh']
            report['checks'].append('Search, favorites, channels, Watch Later and dynamic lists retain cards; duplicate keys and deletions reconcile correctly')
        report['retainedMedia'] = page.evaluate(r"""() => {
          let clicked=null;
          handlers.toggleWatchLater=item=>{clicked=item;return Promise.resolve(true);};
          shell.destroy();shell.ensure(payload,handlers);
          const initial={...cards[0],aid:0,duration:'1:10'};
          shell.render('home',{...payload,videos:[initial]});
          const card=document.querySelector('.bt-video-card'),thumb=card.querySelector('.bt-thumb');
          const image=thumb.querySelector('img'),layer=document.createElement('div');
          layer.className='bt-preview-layer';thumb.append(layer);
          const changed={...initial,aid:42,duration:'2:20',href:initial.href+'?p=2'};
          shell.render('home',{...payload,videos:[changed]});
          const button=card.querySelector('.bt-watchlater-quick');button?.click();
          const result={cardRetained:card===document.querySelector('.bt-video-card'),
            imageRetained:thumb.querySelector('img')===image,previewRetained:layer.isConnected,
            duration:thumb.querySelector('.bt-duration')?.textContent,
            href:card.querySelector('.bt-thumb-link')?.href,aid:button?.dataset.aid||null,clickedAid:clicked?.aid||null};
          shell.render('home',{...payload,videos:[{...changed,duration:''}]});
          result.durationRemoved=!thumb.querySelector('.bt-duration');
          delete handlers.toggleWatchLater;
          shell.destroy();shell.ensure(payload,handlers);shell.render('home',payload);return result;
        }""")
        if not args.measure_only:
            retained=report['retainedMedia']
            assert retained == {'cardRetained':True,'imageRetained':True,'previewRetained':True,
                'duration':'2:20','href':'https://www.bilibili.com/video/BVperf0?p=2',
                'aid':'42','clickedAid':42,'durationRemoved':True}, retained
            report['checks'].append('Changed cover metadata and actions update without replacing an image or active preview')
        page.wait_for_timeout(500)
        report['theme'] = []
        session = context.new_cdp_session(page)
        events = []
        done = {'value':False}
        session.on('Tracing.dataCollected',lambda message:events.extend(message['value']))
        session.on('Tracing.tracingComplete',lambda _:done.update(value=True))
        for _ in range(args.runs):
            events.clear(); done['value']=False
            session.send('Tracing.start',{'categories':'devtools.timeline,blink.user_timing','transferMode':'ReportEvents'})
            sample = page.evaluate(r"""async () => {
              const frames=[];let running=true;
              function frame(t){frames.push(t);if(running)requestAnimationFrame(frame)}
              requestAnimationFrame(frame);
              const start=performance.now();
              await reveal.run(()=>{const next=document.documentElement.dataset.btTheme==='dark'?'light':'dark';shell.updateTheme(next)},null,true);
              running=false;
              const intervals=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
              return {ms:performance.now()-start,maxFrameMs:Math.max(0,...intervals),framesOver33ms:intervals.filter(ms=>ms>33.4).length};
            }""")
            session.send('Tracing.end')
            for _ in range(200):
                if done['value']: break
                page.wait_for_timeout(50)
            assert done['value'], 'Trace flush timed out'
            sample['paintMs']=sum(event.get('dur',0) for event in events if event.get('name')=='Paint')/1000
            for name in ['UpdateLayoutTree','Layout','PrePaint']:
                sample[name+'Ms']=sum(event.get('dur',0) for event in events if event.get('name')==name)/1000
            report['theme'].append(sample)
        page.screenshot(path=str(Path(args.output).with_suffix('.png')))
        page.evaluate(r"""() => {
          shell.destroy();preview.destroy();
          document.body.innerHTML='<div id="app"><div class="video-container-v1"><div class="left-container"><div id="playerWrap"><div class="bpx-player-container" data-screen="normal"><div id="danmaku"></div></div></div><div class="video-info-container"><h1>Fixture</h1></div><div id="arc_toolbar_report"></div><div id="comment-module"></div></div><div class="right-container"><div class="right-container-inner"><div class="recommend-list-v1"></div></div></div></div></div>';
          const player=document.querySelector('#playerWrap'), NativeObserver=window.MutationObserver;
          window.__playerRecords=0;
          window.MutationObserver=class extends NativeObserver {
            constructor(callback){
              super((records,observer)=>{
                for(const record of records)if(record.type==='childList'&&player.contains(record.target))++window.__playerRecords;
                callback(records,observer);
              });
            }
          };
          window.watch=BiliTubeWatch.createDecorator(document);watch.mount({}, {canDecorateAuthor:()=>false},'light',{});
          window.MutationObserver=NativeObserver;
        }""")
        page.wait_for_timeout(250)
        report['watch'] = page.evaluate(r"""async () => {
          const host=document.getElementById('danmaku');
          const nodes=Array.from({length:200},()=>document.createElement('span'));
          counts.queries=0;window.__playerRecords=0;
          for(const node of nodes)host.append(node);
          await new Promise(resolve=>setTimeout(resolve,0));
          const playerQueries=counts.queries,playerMutationRecords=window.__playerRecords;
          // Comments often arrive as many siblings in one observer delivery.
          // Count the work for the entire batch, including a late region that
          // still needs to be discovered while the comment nodes are processed.
          const comments=document.querySelector('#comment-module');
          const entries=Array.from({length:200},()=>{
            const entry=document.createElement('div');entry.innerHTML='<span>Comment</span>';return entry;
          });
          const fragment=document.createElement('div');fragment.innerHTML='<div class="recommend-list"><span>New related list</span></div>';
          const aside=document.querySelector('.right-container-inner');
          counts.queries=0;comments.append(...entries);aside.append(fragment);
          await new Promise(resolve=>setTimeout(resolve,0));
          const commentBatchQueries=counts.queries;
          if(!fragment.firstChild.classList.contains('bt-native-watch-related'))throw Error('Missed late region');
          const info=document.querySelector('.video-info-container');info.className='video-info-container';
          await new Promise(resolve=>setTimeout(resolve,0));
          if(!info.classList.contains('bt-native-watch-info'))throw Error('Lost info marker');
          const marker='bt-native-watch-player-host';
          const player=document.querySelector('#playerWrap');
          const nativeClass=player.className.split(/\s+/).filter(name=>name!==marker).join(' ');
          const classRewritesBeforeTimer=await new Promise(resolve=>{
            let rewrites=0;
            const native=new MutationObserver(()=>{
              if(rewrites>=256 || !player.classList.contains(marker))return;
              rewrites++;
              player.className=nativeClass;
            });
            native.observe(player,{attributes:true,attributeFilter:['class']});
            setTimeout(()=>{native.disconnect();resolve(rewrites);},0);
            player.className=nativeClass;
          });
          await new Promise(resolve=>requestAnimationFrame(resolve));
          const classRecovered=player.classList.contains(marker);
          // Replacing the native app must reattach observation to the new
          // tree, including after a native wide-player round trip.
          const replacement=document.createElement('div');replacement.id='app';
          replacement.innerHTML='<div class="video-container-v1"><div class="left-container"><div id="playerWrap"><div class="bpx-player-container" data-screen="normal"></div></div><div class="video-info-container"></div></div><div class="right-container"><div class="right-container-inner"></div></div></div>';
          document.querySelector('#app').replaceWith(replacement);
          await new Promise(resolve=>setTimeout(resolve,0));
          const replacementReady=replacement.querySelector('.left-container').classList.contains('bt-native-watch-main')&&replacement.querySelector('#playerWrap').classList.contains('bt-native-watch-player-host');
          const screen=replacement.querySelector('.bpx-player-container');screen.dataset.screen='wide';
          await new Promise(resolve=>setTimeout(resolve,60));
          const wide=document.documentElement.classList.contains('bt-player-wide');
          screen.dataset.screen='normal';await new Promise(resolve=>setTimeout(resolve,60));
          const normal=!document.documentElement.classList.contains('bt-player-wide');
          const late=document.createElement('div');late.className='recommend-list';
          replacement.querySelector('.right-container-inner').append(late);
          await new Promise(resolve=>setTimeout(resolve,0));
          const observedAfterReplacement=late.classList.contains('bt-native-watch-related');
          watch.destroy();return {playerMutationQueries:playerQueries,playerMutationRecords,commentBatchQueries,lateRegions:true,classRestoration:true,
            classRewritesBeforeTimer,classRecovered,
            replacementReady,wide,normal,observedAfterReplacement};
        }""")
        assert not errors, errors
        report['adapter'] = page.evaluate(r"""async () => {
          const nativeHeader=document.createElement('div');nativeHeader.className='bili-header';nativeHeader.style.color='red';document.body.append(nativeHeader);
          const adapter=BiliTubeNativeAdapter.createAdapter(document),data={route:'history',settings:{}};
          adapter.mount(data,{},'light',{route:data.route});adapter.updateChrome(data);adapter.toggleSidebar();
          const drawer=document.querySelector('#bilitube-native-layer .bt-sidebar-drawer-backdrop'),focused=document.activeElement;
          counts.created=0;for(let i=0;i<10;i++)adapter.updateChrome({...data});
          const created=counts.created,drawerRetained=drawer===document.querySelector('#bilitube-native-layer .bt-sidebar-drawer-backdrop'),focusRetained=focused===document.activeElement;
          await new Promise(resolve=>setTimeout(resolve,0));
          const liveDrawer=document.querySelector('#bilitube-native-layer .bt-sidebar-drawer-backdrop');
          const decoration=document.createElement('span');counts.queries=0;liveDrawer.append(decoration);
          await new Promise(resolve=>setTimeout(resolve,0));const ownMutationQueries=counts.queries;
          const late=document.createElement('section');late.innerHTML='<div class="bili-header-v2"></div>';document.body.append(late);
          await new Promise(resolve=>setTimeout(resolve,0));
          const lateHidden=getComputedStyle(late.firstChild).display==='none';adapter.restore();
          const restored=getComputedStyle(nativeHeader).display!=='none'&&nativeHeader.style.color==='red'&&getComputedStyle(late.firstChild).display!=='none';
          return {created,drawerRetained,focusRetained,ownMutationQueries,lateHidden,restored};
        }""")
        report['sidebar'] = page.evaluate(r"""async () => {
          const sidebar=BiliTubeUI.createSidebar({route:'home'});
          sidebar.style.height='160px';
          const scroller=sidebar.querySelector('.bt-sidebar-scroll');
          const scrollHeight=Object.getOwnPropertyDescriptor(Element.prototype,'scrollHeight');
          let reads=0;
          Object.defineProperty(Element.prototype,'scrollHeight',{
            ...scrollHeight,get(){if(this===scroller)reads++;return scrollHeight.get.call(this);}
          });
          try {
            document.body.append(sidebar);
            await new Promise(resolve=>setTimeout(resolve,0));
            const initialReads=reads;
            for(const type of ['wheel','touchmove','scroll','scroll']) scroller.dispatchEvent(new Event(type));
            await new Promise(resolve=>requestAnimationFrame(resolve));
            const revealed=sidebar.classList.contains('is-scrolling');
            return {initialReads,scrollReads:reads-initialReads,revealed};
          } finally {
            Object.defineProperty(Element.prototype,'scrollHeight',scrollHeight);
            sidebar.remove();
          }
        }""")
        if not args.measure_only:
            assert report['loadedThumbnailAnimations']==0, 'Loaded thumbnails still animate invisibly'
            assert report['watch']['playerMutationQueries']==0, 'Player-only changes triggered region scans'
            assert report['watch']['playerMutationRecords']==0, 'Watch received record deliveries from inside the player'
            assert report['watch']['commentBatchQueries']<=250, 'Comment batch triggered excessive region queries'
            assert report['watch']['classRewritesBeforeTimer']<5 and report['watch']['classRecovered'], report['watch']
            assert all(report['watch'][key] for key in ['replacementReady','wide','normal','observedAfterReplacement']), report['watch']
            assert report['adapter']==dict(created=0,drawerRetained=True,focusRetained=True,ownMutationQueries=0,lateHidden=True,restored=True), report['adapter']
            assert report['sidebar']==dict(initialReads=0,scrollReads=1,revealed=True), report['sidebar']
        report['checks'].append('Watch ignores player churn, discovers late regions and yields when the page rewrites restored classes')
        report['checks'].append('Native history keeps drawer focus across chrome updates and restores native headers on exit')
        report['checks'].append('The sidebar measures its scroll thumb only on interaction, at most once per frame')
        # Measure the real shell with motion enabled, not only the no-motion
        # reconcile fixture above. A page append must keep existing media and
        # animate only newly inserted cards.
        if motion_available:
            page.evaluate(r"""() => {
              document.body.replaceChildren();
              window.paginationMotion=BiliTubeMotion.createController(document);
              window.paginationShell=BiliTubeShell.createController(document,{motion:paginationMotion});
              window.paginationData={href:'https://www.bilibili.com/',videos:cards,hasMore:true,shelves:[]};
              paginationShell.ensure(paginationData,{});paginationShell.render('home',paginationData);
            }""")
            page.wait_for_timeout(700)
            report['pagination'] = page.evaluate(r"""() => {
          window.scrollTo(0,document.documentElement.scrollHeight);
          const first=document.querySelector('.bt-video-card'),image=first.querySelector('img');
          const added=Array.from({length:30},(_,i)=>({bvid:`BVnew${i}`,kind:'video',
            title:`New ${i}`,href:`https://www.bilibili.com/video/BVnew${i}`,
            author:'Fixture',thumbnail:'https://fixture.invalid/thumb.svg'}));
          const animated=[],animate=Element.prototype.animate;
          Element.prototype.animate=function(...args){animated.push(this);return animate.apply(this,args);};
          counts.queries=counts.articleMatches=0;
          const start=performance.now();
          try { paginationShell.render('home',{...paginationData,videos:[...cards,...added],append:true}); }
          finally { Element.prototype.animate=animate; }
          const ms=performance.now()-start,articleMatches=counts.articleMatches,queries=counts.queries;
          const current=[...document.querySelectorAll('.bt-video-card')];
          const result={ms,articleMatches,queries,cardCount:current.length,
            cardRetained:current[0]===first,imageRetained:first.querySelector('img')===image,
            animatedNewOnly:animated.every(node=>current.slice(500).includes(node)),animated: animated.length};
          paginationShell.destroy();paginationMotion.destroy();return result;
            }""")
            if not args.measure_only:
                assert report['pagination']['cardCount']==530 and report['pagination']['cardRetained'] and report['pagination']['imageRetained'] and report['pagination']['animatedNewOnly'] and report['pagination']['animated']>0, report['pagination']
                assert report['pagination']['articleMatches']==0, 'Pagination scanned existing cards for motion'
            report['checks'].append('Pagination preserves existing cards and media and only animates new cards')
        else:
            report['pagination']={'skipped':'source snapshot has no motion module'}
        assert not errors, errors
        context.close();browser.close()
    output = Path(args.output);output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps(report,indent=2))


if __name__=='__main__':main()

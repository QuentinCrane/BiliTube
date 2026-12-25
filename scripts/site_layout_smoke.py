"""Exercise the installed MV3 package on offline fixtures at Bilibili origins."""

import json
import os
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EDGE = os.environ.get('BROWSER_EXECUTABLE', r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
OUTPUT = ROOT / 'output' / 'playwright' / 'site-layout'

# URL, route, layout. Host aliases and session-gated workflows are deterministic here.
PAGES = [
    ('www.bilibili.com/c/douga/', 'section', 'browse'),
    ('www.bilibili.com/v/popular/all', 'popular', 'browse'),
    ('www.bilibili.com/v/popular/rank/all', 'ranking', 'browse'),
    ('www.bilibili.com/anime/', 'anime', 'catalog'),
    ('www.bilibili.com/guochuang/', 'guochuang', 'catalog'),
    ('www.bilibili.com/movie/', 'movie', 'catalog'),
    ('www.bilibili.com/tv/', 'tv', 'catalog'),
    ('www.bilibili.com/variety/', 'variety', 'catalog'),
    ('www.bilibili.com/documentary/', 'documentary', 'catalog'),
    ('www.bilibili.com/cheese/', 'courses', 'catalog'),
    ('www.bilibili.com/bangumi/media/md42/', 'media-detail', 'detail'),
    ('www.bilibili.com/bangumi/play/ep42', 'bangumi-watch', 'watch'),
    ('www.bilibili.com/cheese/play/ep42', 'course-watch', 'watch'),
    ('www.bilibili.com/list/ml42', 'playlist-watch', 'watch'),
    ('www.bilibili.com/watchlater/#/av42/p1', 'playlist-watch', 'watch'),
    ('www.bilibili.com/read/home', 'articles', 'catalog'),
    ('www.bilibili.com/read/cv42?from=search', 'article', 'detail'),
    ('www.bilibili.com/opus/42', 'dynamic-detail', 'detail'),
    ('www.bilibili.com/history', 'history', 'history'),
    ('www.bilibili.com/festival/demo', 'activity', 'service'),
    ('www.bilibili.com/help/', 'help', 'service'),
    ('search.bilibili.com/live?keyword=fixture', 'search-native', 'results'),
    ('search.bilibili.com/video?keyword=fixture&duration=7', 'search-native', 'results'),
    ('space.bilibili.com/42/upload/video?pn=2', 'space-upload', 'channel'),
    ('space.bilibili.com/42/fans/follow?pn=2', 'space-following', 'channel'),
    ('space.bilibili.com/42/upload/article', 'space-upload', 'channel'),
    ('t.bilibili.com/42', 'dynamic-detail', 'detail'),
    ('message.bilibili.com/#/reply', 'message', 'workspace'),
    ('live.bilibili.com/', 'live', 'catalog'),
    ('live.bilibili.com/42', 'live-watch', 'watch'),
    ('link.bilibili.com/p/center/index', 'live-studio', 'workspace'),
    ('member.bilibili.com/platform/home', 'creator', 'workspace'),
    ('account.bilibili.com/account/home', 'account', 'workspace'),
    ('passport.bilibili.com/login?gourl=%2Fhistory', 'signin', 'transaction'),
    ('pay.bilibili.com/pay-v2-web/bcoin_index', 'payment', 'transaction'),
    ('mall.bilibili.com/', 'store', 'transaction'),
    ('show.bilibili.com/platform/home.html', 'tickets', 'transaction'),
    ('game.bilibili.com/#/', 'games', 'catalog'),
    ('manga.bilibili.com/', 'manga', 'catalog'),
    ('manga.bilibili.com/detail/mc42', 'manga-detail', 'detail'),
    ('manga.bilibili.com/mc42/17', 'manga-reader', 'immersive'),
    ('player.bilibili.com/player.html?aid=42', 'embedded-watch', 'immersive'),
    ('m.bilibili.com/video/BVtest', 'mobile', 'service'),
    ('future.bilibili.com/a/subpage', 'service', 'service'),
]
COMPACT = {'workspace', 'transaction', 'service', 'immersive'}
GUIDES = {'browse', 'results', 'channel'}
MARKUP = {
    'browse': '<div class="popular-container"><div class="nav-tabs"><button class="nav-tabs__item nav-tabs__item--active">Selected</button></div>{content}</div>',
    'results': '<div class="search-layout"><div class="search-content">{content}</div></div>',
    'channel': '<div class="space-header">Channel</div><div class="space-navbar">Tabs</div><main class="space-main">{content}</main>',
    'immersive': '<div class="reader-layout">{content}</div>',
}


def respond(route):
    url = urlsplit(route.request.url)
    if route.request.resource_type != 'document':
        route.abort()
        return
    layout = next((layout for href, _, layout in PAGES if urlsplit('https://' + href).netloc == url.netloc
                   and urlsplit('https://' + href).path == url.path), '')
    content = '''
      <section id="native-actions"><label>Native input <input type="text"></label>
        <button onclick="this.dataset.clicked='yes'">Resource action</button>
      </section>
      <iframe name="child" title="Fixture embed" src="https://player.bilibili.com/fixture-child" hidden></iframe>
    ''' if url.path != '/fixture-child' else '<main>Embedded document</main>'
    player = '<div class="bpx-player-container" data-screen="normal"></div>' if layout == 'watch' else ''
    risk_class = ' class="risk-captcha-adapt"' if 'fixture_verification' in url.query else ''
    route.fulfill(content_type='text/html; charset=utf-8', headers={'x-bilitube-fixture': 'yes'}, body=f'''<!doctype html>
      <html><head><style>body{{margin:0}} .popular-container,.search-layout,.space-main{{width:1200px;min-width:1000px}}
      .reader-layout{{position:absolute;inset:0}} #native-actions{{padding:12px}}</style></head>
      <body{risk_class}><header class="bili-header">Bilibili native header</header>{player}
      <div id="app">{MARKUP.get(layout, "{content}").format(content=content)}</div></body></html>''')


def check_shared_preferences(context, worker, page, settings):
    options_url = f'chrome-extension://{urlsplit(worker.url).netloc}/src/options/options.html'
    first, second = context.new_page(), context.new_page()
    for options in (first, second):
        options.goto(options_url + "#navigation")
        options.locator(".sidebar-customize > summary").click()
        expect(options.locator('[data-sidebar-item="home"]')).to_be_checked()
        expect(options.locator('[data-sidebar-item="dynamic"]')).to_be_checked()
    first.locator('[data-sidebar-item="home"]').uncheck()
    second.locator('[data-sidebar-item="dynamic"]').uncheck()
    expect(first.locator('[data-sidebar-item="dynamic"]')).not_to_be_checked()
    expect(second.locator('[data-sidebar-item="home"]')).not_to_be_checked()
    assert set(worker.evaluate("""async () => {
      const result=await chrome.storage.local.get('bilitubeSidebarHiddenItems');
      return result.bilitubeSidebarHiddenItems;
    }""")) == {'home', 'dynamic'}
    first.locator('.settings-nav a[href="#content"]').click()
    expect(first.locator('#navigation')).to_be_hidden()
    expect(first.locator('#replyPaging')).to_have_value('pages')
    first.locator('#replyPaging').select_option('continuous')
    expect(second.locator('#replyPaging')).to_have_value('continuous')
    first.reload()
    expect(first.locator('#replyPaging')).to_have_value('continuous')
    first.locator('#threadedReplies').uncheck()
    expect(first.locator('#replyPagingRow')).to_be_hidden()
    first.locator('#threadedReplies').check()
    first.locator('#replyPaging').select_option('pages')
    second.locator('#settingsSearch').fill(second.locator('[data-i18n="reply_paging"]').inner_text())
    expect(second.locator('#replyPaging')).to_be_visible()
    expect(second.locator('#replyPaging')).to_have_value('pages')
    second.locator('#settingsSearch').clear()
    expect(second.locator('#navigation')).to_be_visible()
    first.locator('#content .swatch').nth(4).click()
    expect(second.locator('#replyLineColor')).to_have_value('#139b81')
    first.locator('.settings-nav a[href="#appearance"]').click()
    first.locator('#theme').select_option('dark')
    expect(second.locator('html')).to_have_attribute('data-bt-theme','dark')
    color = first.locator('#appearance input[type=text]')
    color.fill('7367ef')
    color.press('Enter')
    expect(second.locator('#accentColor')).to_have_value('#7367ef')
    first.reload()
    expect(first.locator('#accentColor')).to_have_value('#7367ef')
    expect(first.locator('#replyLineColor')).to_have_value('#139b81')
    first.locator('#appearance .auto-color').click()
    expect(second.locator('html')).not_to_have_attribute('data-bt-custom-accent','')
    first.locator('.settings-nav a[href="#content"]').click()
    first.locator('#content .auto-color').click()
    expect(second.locator('#replyLineColor')).to_have_value('')
    first.close()

    worker.evaluate("""(settings) => chrome.storage.local.set({
      bilitubeCoreSettings:{...settings,searchSuggestions:true},
      bilitube_search_history:[{value:'Keyboard test entry'},{value:'Shared fixture search'}],
    })""", settings)
    page.goto('https://www.bilibili.com/v/popular/all', wait_until='domcontentloaded')
    second.route('**/*', respond)
    second.goto('https://space.bilibili.com/42/upload/article', wait_until='domcontentloaded')
    field = second.locator('.bt-search-input')
    panel = second.locator('.bt-search-suggestions')
    field.focus()
    expect(second.locator('.bt-search-history-text')).to_have_text(['Keyboard test entry', 'Shared fixture search'])
    second.keyboard.press('Tab')
    expect(second.locator('.bt-search-button')).to_be_focused()
    expect(panel).to_be_visible()
    second.keyboard.press('Tab')
    expect(second.locator('.bt-search-panel-action')).to_be_focused()
    second.keyboard.press('Tab')
    expect(second.locator('.bt-search-history-remove').first).to_be_focused()
    second.keyboard.press('Enter')
    expect(second.locator('.bt-search-history-text')).to_have_text('Shared fixture search')
    expect(field).to_be_focused()
    field.fill('Keep this keyboard draft')
    field.press('Escape')
    expect(panel).to_be_hidden()
    expect(field).to_have_value('Keep this keyboard draft')
    field.fill('')
    field.blur()
    page.locator('.bt-search-input').focus()
    page.locator('.bt-search-history .bt-search-panel-action').click()
    expect(page.locator('.bt-search-history')).to_have_count(0)
    assert worker.evaluate("""async () => {
      for (let attempt=0; attempt<20; attempt++){
        const result=await chrome.storage.local.get('bilitube_search_history');
        if(result.bilitube_search_history?.length===0)return true;
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      return false;
    }""")
    second.evaluate("localStorage.setItem('bilitube_search_history',JSON.stringify(['Legacy fixture search']))")
    second.locator('.bt-search-input').focus()
    expect(second.locator('.bt-search-history')).to_have_count(0)
    second.wait_for_function("localStorage.getItem('bilitube_search_history')===null")
    second.close()


def check_shared_watch_later(context, worker, page):
    context.add_cookies([{'name':'bili_jct', 'value':'fixture-token', 'domain':'.bilibili.com', 'path':'/'}])
    worker.evaluate("""() => {
      const video={aid:42,bvid:'BVshared',title:'Shared video',owner:{mid:7,name:'Fixture author'}};
      const state=globalThis.__watchLaterFixture={items:[video],holdNext:false,release:null,writes:[],requests:[],
        account:{mid:7,uname:'First account',isLogin:true}, update:'First account update'};
      const originalFetch=globalThis.fetch;
      const ok=data=>new Response(JSON.stringify({code:0,data}));
      globalThis.fetch=(input, options={})=>{
        const url=new URL(input);
        if(url.hostname!=='api.bilibili.com')return originalFetch(input,options);
        const path=url.pathname;
        state.requests.push(path);
        if(path==='/x/v2/history/toview/web'){
          const response=ok({list:state.items.slice()});
          if(!state.holdNext)return Promise.resolve(response);
          state.holdNext=false;
          return new Promise(resolve=>{state.release=()=>resolve(response);});
        }
        if(path.endsWith('/toview/del')||path.endsWith('/toview/add')){
          const add=path.endsWith('/add');
          state.writes.push(add?'add':'del');
          state.items=add?[video]:[];
          return Promise.resolve(ok({}));
        }
        if(path.endsWith('/feed/rcmd'))return Promise.resolve(ok({item:[video]}));
        if(path==='/x/web-interface/nav')return Promise.resolve(ok(state.account));
        if(path.endsWith('/history/cursor'))return Promise.resolve(new Response('',{status:412}));
        if(path.endsWith('/feed/all')&&url.searchParams.get('type')==='video')return Promise.resolve(new Response('{"code":-101}'));
        if(path.endsWith('/feed/all'))return Promise.resolve(ok({items:[{id_str:'123',modules:{
          module_author:{mid:state.account.mid,name:state.account.uname},module_dynamic:{desc:{text:state.update}},
        }}]}));
        return Promise.resolve(ok({}));
      };
    }""")
    other = context.new_page()
    try:
        other.route('**/*', respond)
        url = 'https://www.bilibili.com/list/watchlater'
        rows = page.locator('.bt-library-row:not(.bt-skeleton-library-row)')
        other_rows = other.locator('.bt-library-row:not(.bt-skeleton-library-row)')
        for tab, items in [(page,rows),(other,other_rows)]:
            tab.goto(url, wait_until='domcontentloaded')
            expect(items).to_contain_text('Shared video')

        page.bring_to_front()
        worker.evaluate('__watchLaterFixture.holdNext=true')
        page.locator('.bt-refresh-button').click()
        assert worker.evaluate("""async () => {
          for(let attempt=0;attempt<40;attempt++){
            if(__watchLaterFixture.release)return true;
            await new Promise(resolve=>setTimeout(resolve,50));
          }
          return false;
        }""")
        other.bring_to_front()
        other_rows.locator('.bt-library-remove').click()
        expect(other_rows).to_have_count(0)
        page.bring_to_front()
        expect(rows).to_have_count(0)
        worker.evaluate('__watchLaterFixture.release()')
        page.wait_for_timeout(250)
        expect(rows).to_have_count(0)

        other.bring_to_front()
        other.goto('https://www.bilibili.com/', wait_until='domcontentloaded')
        other.locator('.bt-refresh-button').click()
        card = other.locator('.bt-home-recommendation').filter(has_text='Shared video')
        quick = card.locator('.bt-watchlater-quick')
        expect(quick).to_have_attribute('aria-pressed','false')
        card.locator('.bt-thumb-link').focus()
        other.keyboard.press('Tab')
        expect(quick).to_be_focused()
        other.keyboard.press('Enter')
        try:
            expect(quick).to_have_attribute('aria-pressed','true')
        except AssertionError as error:
            diagnostics = worker.evaluate('({writes:__watchLaterFixture.writes, requests:__watchLaterFixture.requests.slice(-15)})')
            diagnostics['toast'] = other.locator('#bilitube-core-toast').all_text_contents()
            diagnostics['focused'] = other.evaluate('document.activeElement.className')
            raise AssertionError(diagnostics) from error
        page.bring_to_front()
        expect(rows).to_contain_text('Shared video')
        assert worker.evaluate('__watchLaterFixture.writes') == ['del','add']
        worker.evaluate('__watchLaterFixture.items=[]')
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}))")
        expect(rows).to_have_count(0)
    finally:
        other.close()


def check_session_resume(context, worker, page):
    page.goto('https://t.bilibili.com/', wait_until='domcontentloaded')
    first_update = page.get_by_text('First account update', exact=True)
    account = page.locator('.bt-account')
    expect(first_update).to_be_visible()
    expect(account).to_have_attribute('title','First account')
    page.evaluate("window.__INITIAL_STATE__={loginInfo:{mid:7,uname:'First account',isLogin:true}}")
    worker.evaluate("""() => {
      __watchLaterFixture.account={mid:8,uname:'Second account',isLogin:true};
      __watchLaterFixture.update='Second account update';
    }""")
    context.add_cookies([{'name':'bili_jct', 'value':'other-fixture-token', 'domain':'.bilibili.com', 'path':'/'}])
    page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}))")
    expect(first_update).to_have_count(0)
    expect(page.get_by_text('Second account update', exact=True)).to_be_visible()
    expect(account).to_have_attribute('title','Second account')

    # Simulate extension-origin cookies being unavailable while the same-site
    # page request still has the new account's session.
    account_reads = []
    def page_account(route):
        account_reads.append(route.request.url)
        route.fulfill(content_type='application/json', headers={
            'Access-Control-Allow-Origin':'https://t.bilibili.com',
            'Access-Control-Allow-Credentials':'true',
        }, body=json.dumps({'code':0,'data':{'mid':9,'uname':'Third account','isLogin':True}}))
    page.route('**/x/web-interface/nav', page_account)
    worker.evaluate("""() => {
      const previous=globalThis.fetch;
      globalThis.fetch=(input,options)=>new URL(input).pathname==='/x/web-interface/nav'
        ? Promise.resolve(new Response(JSON.stringify({code:-101,data:{isLogin:false}})))
        : previous(input,options);
      __watchLaterFixture.update='Third account update';
    }""")
    context.add_cookies([{'name':'bili_jct', 'value':'third-fixture-token', 'domain':'.bilibili.com', 'path':'/'}])
    page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}))")
    expect(page.get_by_text('Third account update', exact=True)).to_be_visible()
    expect(account).to_have_attribute('title','Third account')
    assert account_reads, 'the signed-in page did not perform the fallback account read'


def check_sidebar_preview(worker, page, settings):
    reads = []
    def preview_response(route):
        request = route.request
        assert request.headers.get('origin') == 'https://www.bilibili.com'
        assert 'bili_jct=' in request.all_headers().get('cookie', '')
        reads.append(request.url)
        if '/history/cursor' in request.url:
            data = {'list':[{'history':{'business':'archive','bvid':'BVrecent','page':2},
                             'title':'Recent video','progress':67,'duration':200}]}
        else:
            video = {'aid':42,'bvid':'BVshared','title':'Shared video'}
            data = {'items':[{'modules':{'module_author':{'name':'Fixture author'},
                                         'module_dynamic':{'major':{'archive':video}}}}]}
        if 'list' in data:
            data['list'].extend({'history':{'business':'archive','bvid':f'BVmore{i}'},'title':f'Video {i}'} for i in range(1,20))
        route.fulfill(json={'code':0,'data':data}, headers={
            'Access-Control-Allow-Origin':'https://www.bilibili.com',
            'Access-Control-Allow-Credentials':'true',
        })
    page.route('https://api.bilibili.com/x/web-interface/history/cursor?type=archive&ps=20', preview_response)
    page.route('https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?type=video', preview_response)
    worker.evaluate("""settings => chrome.storage.local.set({
        bilitubeCoreSettings:settings,bilitubeSidebarHiddenItems:[],
    })""", settings)
    page.bring_to_front()
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.goto('https://www.bilibili.com/v/popular/all', wait_until='domcontentloaded')
    history = page.locator('.bt-sidebar:visible [data-bt-sidebar-item="history"]').last
    dynamic = page.locator('.bt-sidebar:visible [data-bt-sidebar-item="dynamic"]').last
    panel = page.locator('.bt-peek:popover-open')
    video = panel.locator('.bt-peek-video')
    expect(history).to_be_visible()
    history_reads = "__watchLaterFixture.requests.filter(p=>p.endsWith('/history/cursor')).length"
    assert worker.evaluate(history_reads) == 0
    history.hover()
    expect(video.first).to_have_attribute('href', 'https://www.bilibili.com/video/BVrecent?p=2&t=67')
    expect(video).to_have_count(20)
    video.first.hover()
    sidebar = page.locator('.bt-sidebar:visible .bt-sidebar-scroll').last
    before = sidebar.evaluate('el=>el.scrollTop')
    page.mouse.wheel(0, 3000)
    expect(video.last).to_be_in_viewport()
    expect(panel.locator('.bt-peek-head')).to_be_in_viewport()
    assert sidebar.evaluate('el=>el.scrollTop') == before
    page.wait_for_timeout(260)
    expect(video.last).to_be_visible()
    assert panel.evaluate('el=>!el.getAnimations().length')
    page.keyboard.press('Escape')
    expect(panel).to_have_count(0)
    history.press('ArrowRight')
    expect(video.first).to_be_focused()
    assert worker.evaluate(history_reads) == 1
    worker.evaluate("""settings => chrome.storage.local.set({
        bilitubeCoreSettings:{...settings,sidebarHistoryPreview:false},
    })""", settings)
    expect(panel).to_have_count(0)
    expect(history).not_to_have_attribute('aria-keyshortcuts', 'ArrowRight')
    dynamic.press('ArrowRight')
    expect(video).to_have_attribute('href', 'https://www.bilibili.com/video/BVshared')
    video.press('ArrowLeft')
    expect(dynamic).to_be_focused()
    expect(panel).to_have_count(0)
    history.hover()
    page.wait_for_timeout(260)
    expect(panel).to_have_count(0)
    assert worker.evaluate(history_reads) == 1
    assert worker.evaluate("async()=> !JSON.stringify(await chrome.storage.local.get(null)).includes('BVrecent')")
    assert len(reads) == 2


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    settings = {'theme': 'light', 'motionMode': 'none', 'searchSuggestions': False, 'showSubscriptions': False}
    with sync_playwright() as playwright, tempfile.TemporaryDirectory(prefix='bilitube-site-') as profile:
        context = playwright.chromium.launch_persistent_context(
            profile, executable_path=EDGE, headless=True, viewport={'width': 1440, 'height': 900}, locale='zh-CN', service_workers='block',
            ignore_default_args=['--disable-extensions', '--disable-component-extensions-with-background-pages'],
            args=[f'--disable-extensions-except={ROOT}', f'--load-extension={ROOT}'],
        )
        try:
            worker = next((worker for worker in context.service_workers if worker.url.endswith('/src/background.js')), None)
            worker = worker or context.wait_for_event('serviceworker', lambda worker: worker.url.endswith('/src/background.js'))
            worker.evaluate('(settings) => chrome.storage.local.set({bilitubeCoreSettings:settings})', settings)
            page = context.new_page()
            page.route('**/*', respond)
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            html = page.locator('html')
            layer = page.locator('#bilitube-native-layer')
            button = page.get_by_role('button', name='Resource action')
            checks = []
            for address, route, layout in PAGES:
                response = page.goto('https://' + address, wait_until='domcontentloaded')
                assert response and response.headers.get('x-bilitube-fixture') == 'yes', address
                expect(html).to_have_attribute('data-bt-native-route', route)
                expect(html).to_have_attribute('data-bt-native-layout', layout)
                expect(layer).to_have_count(1)
                escape = layer.locator('.bt-native-escape')
                assert 'bilitube_native=1' in escape.get_attribute('href'), address
                if layout in COMPACT:
                    expect(layer.locator('.bt-search')).to_be_hidden()
                else:
                    expect(layer.locator('.bt-search')).to_be_visible()
                expect(layer.locator('.bt-native-guide')).to_have_count(int(layout in GUIDES))
                assert page.evaluate('Boolean(document.documentElement.dataset.btTheme)') == (layout not in COMPACT), address
                try:
                    button.click(timeout=2500)
                    expect(button).to_have_attribute('data-clicked', 'yes')
                except Exception as error:
                    page.screenshot(path=str(OUTPUT / f'failed-{route}.png'))
                    raise AssertionError(f'{address}: native action unavailable') from error
                checks.append(address)

            page.goto('https://www.bilibili.com/c/douga/', wait_until='domcontentloaded')
            guide = layer.locator('.bt-native-guide')
            menu = layer.locator('.bt-topbar-left button')
            expect(guide).to_be_visible()
            expect(guide.locator('[data-bt-sidebar-item="animation"]')).to_have_attribute('aria-current', 'page')
            assert page.locator('.popular-container').bounding_box()['x'] >= 240
            worker.evaluate("(settings) => chrome.storage.local.set({bilitubeCoreSettings:{...settings,motionMode:'full'}})", settings)
            expect(html).to_have_attribute('data-bt-motion', 'full')
            page.evaluate("""() => {
              window.__guideFrames = [];
              window.__drawerMotion = [];
              document.addEventListener('transitionrun', event => {
                const node = event.target;
                if (node.matches('.bt-native-guide') && event.propertyName === 'width') {
                  const sample = () => {
                    const width = node.getBoundingClientRect().width;
                    if (72 < width && width < 240) {
                      __guideFrames.push([width, parseFloat(getComputedStyle(document.body).paddingInlineStart)]);
                    } else if (node.getAnimations().some(animation => animation.transitionProperty === 'width')) {
                      requestAnimationFrame(sample);
                    }
                  };
                  requestAnimationFrame(sample);
                }
                if (node.matches('.bt-sidebar-drawer,.bt-sidebar-drawer-backdrop')) {
                  __drawerMotion.push(event.propertyName);
                }
              });
            }""")
            menu.click()
            expect(guide).to_have_css('width', '72px')
            assert page.locator('.popular-container').bounding_box()['x'] == 72
            menu.click()
            expect(guide).to_have_css('width', '240px')
            guide_frames = page.evaluate('__guideFrames')
            assert len(guide_frames) == 2, guide_frames
            assert all(72 < width < 240 and abs(width - padding) < .1 for width, padding in guide_frames), guide_frames

            page.set_viewport_size({'width': 390, 'height': 820})
            expect(guide).to_be_hidden()
            assert page.evaluate('document.documentElement.scrollWidth===innerWidth')
            backdrop = layer.locator('.bt-sidebar-drawer-backdrop')
            expect(backdrop).to_have_count(0)
            menu.click()
            expect(layer.get_by_role('dialog', name='导航')).to_be_visible()
            page.wait_for_function("['opacity','transform'].every(property => __drawerMotion.includes(property))")
            expect(backdrop).to_have_css('opacity', '1')
            page.evaluate('__drawerMotion.length = 0')
            page.keyboard.press('Escape')
            expect(menu).to_be_focused()
            expect(backdrop).to_have_css('pointer-events', 'none')
            page.wait_for_function("['opacity','transform'].every(property => __drawerMotion.includes(property))")
            expect(backdrop).to_be_hidden()
            page.screenshot(path=str(OUTPUT / 'directory-390.png'))
            worker.evaluate("(settings) => chrome.storage.local.set({bilitubeCoreSettings:settings})", settings)
            expect(html).to_have_attribute('data-bt-motion', 'none')
            menu.click()
            expect(backdrop).to_have_css('opacity', '1')
            assert backdrop.evaluate('node => [...node.getAnimations(), ...node.firstElementChild.getAnimations()].length') == 0
            page.keyboard.press('Escape')
            expect(backdrop).to_be_hidden()

            page.goto('https://live.bilibili.com/', wait_until='domcontentloaded')
            expect(html).to_have_attribute('data-bt-native-route', 'live')
            page.evaluate("history.pushState({}, '', '/42')")
            expect(html).to_have_attribute('data-bt-native-route', 'live-watch')
            assert not page.evaluate('Boolean(window.__bilitubeCoreBridgeInstalled)')
            page.evaluate("history.pushState({}, '', '/?bilitube_native=1')")
            expect(layer).to_have_count(0)
            expect(page.locator('.bili-header')).to_be_visible()
            page.go_back(wait_until='domcontentloaded')
            expect(html).to_have_attribute('data-bt-native-route', 'live-watch')

            page.goto('https://www.bilibili.com/bangumi/play/ep42', wait_until='domcontentloaded')
            expect(layer).to_be_visible()
            page.locator('.bpx-player-container').evaluate("(el) => el.dataset.screen='web'")
            expect(layer).to_be_hidden()
            page.locator('.bpx-player-container').evaluate("(el) => el.dataset.screen='normal'")
            expect(layer).to_be_visible()

            page.goto('https://passport.bilibili.com/login?gourl=%2Fhistory', wait_until='domcontentloaded')
            expect(layer).to_be_visible()
            field = page.get_by_role('textbox', name='Native input')
            field.fill('fixture text')
            worker.evaluate('(settings) => chrome.storage.local.set({bilitubeCoreSettings:settings})', {**settings, 'theme': 'dark'})
            expect(layer).to_have_attribute('data-bt-theme', 'dark')
            expect(field).to_have_value('fixture text')
            worker.evaluate('(settings) => chrome.storage.local.set({bilitubeCoreSettings:settings})', {**settings, 'enabled': False})
            expect(layer).to_have_count(0)
            expect(field).to_have_value('fixture text')
            worker.evaluate('(settings) => chrome.storage.local.set({bilitubeCoreSettings:settings})', settings)
            expect(layer).to_be_visible()
            expect(field).to_have_value('fixture text')
            nested = page.frame(name='child')
            assert nested
            expect(nested.locator('#bilitube-native-layer')).to_have_count(0)
            page.locator('.bt-native-escape').click()
            expect(layer).to_have_count(0)
            assert urlsplit(page.url).query == 'gourl=%2Fhistory&bilitube_native=1'

            page.goto('https://www.bilibili.com/?fixture_verification=1', wait_until='domcontentloaded')
            expect(html).to_have_attribute('data-bt-native-route', 'verification')
            expect(button).to_be_visible()
            page.evaluate("document.body.classList.remove('risk-captcha-adapt')")
            expect(page.locator('#bilitube-root')).to_be_visible()
            expect(button).to_be_hidden()
            page.evaluate("document.body.classList.add('risk-captcha-adapt')")
            expect(page.locator('#bilitube-root')).to_have_count(0)
            expect(html).to_have_attribute('data-bt-native-route', 'verification')
            button.click()
            expect(button).to_have_attribute('data-clicked', 'yes')

            page.goto('https://live.bilibili.com/', wait_until='domcontentloaded')
            expect(html).to_have_attribute('data-bt-native-route', 'live')
            page.evaluate("document.body.classList.add('risk-captcha-adapt')")
            expect(html).to_have_attribute('data-bt-native-route', 'verification')
            button.click()
            page.evaluate("""() => {
              const body = document.body.cloneNode(true);
              body.classList.remove('risk-captcha-adapt');
              body.querySelector('#bilitube-native-layer')?.remove();
              document.body = body;
            }""")
            expect(html).to_have_attribute('data-bt-native-route', 'live')
            expect(layer).to_have_count(1)
            page.evaluate("document.body.classList.add('risk-captcha-adapt')")
            expect(html).to_have_attribute('data-bt-native-route', 'verification')
            check_shared_preferences(context, worker, page, settings)
            check_shared_watch_later(context, worker, page)
            check_session_resume(context, worker, page)
            check_sidebar_preview(worker, page, settings)
            assert not errors, errors
            print(json.dumps({
                'routes': len(checks), 'checks': checks, 'page_errors': errors,
                'lifecycle': ['late verification', 'verification on a bridge-free subdomain and after body replacement', 'shared sidebar edits', 'keyboard search history and Escape', 'search history stays cleared across subdomains', 'Watch Later changes reach other tabs and discard older reads', 'returning to an open feed refreshes its account and personalized content, including a same-site account fallback', 'sidebar previews read on demand, support keyboard navigation, and respect independent settings'],
            }, ensure_ascii=False, indent=2))
        finally:
            context.close()


if __name__ == '__main__':
    main()

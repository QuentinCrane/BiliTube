"""Check Watch prepaint, delayed hydration, fallback and native-node continuity."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from feature_parity_smoke import MOCK

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'output' / 'watch-layout'
REGIONS = {'player': '#playerWrap', 'title': '.video-info-container',
           'toolbar': '#arc_toolbar_report', 'description': '#v_desc'}
FIXTURE = """<!doctype html><html class="bilitube-watch-preflight bt-glass-mode" data-bt-theme="light">
<head><meta charset="utf-8"><style>__CSS__</style><style>
body{margin:0;font-family:Arial,sans-serif}.bili-header{height:64px}
#app{min-width:1080px}
.video-container-v1{display:flex;width:1200px;margin:auto}
.left-container{width:820px}.right-container{width:350px;margin-left:30px}
.video-info-container{height:90px}.video-info-container h1{font-size:24px;margin:12px 0}
.video-info-detail-list{height:24px}.player-wrap{width:820px;height:460px}
.bpx-player-primary-area{height:100%;display:flex;flex-direction:column}.bpx-player-video-wrap{flex:1;min-height:0;background:#000}
.bpx-player-sending-area{flex:0 1 auto}.bpx-player-sending-bar{height:46px;background:var(--bt-bg)}video{display:block;width:100%;height:100%}
.up-info-container{height:104px}.recommend-list-v1{margin-top:12px}
.video-page-card-small{height:95px}.pic-box{position:relative;background:#b4c5ce}.card-box{display:flex}
.pic-box .video-awesome-img{position:absolute;top:0;width:158px;height:89px}.b-img__inner{width:158px;height:89px}
.video-page-operator-card-small .pic-box{width:168px;height:107px}.video-page-operator-card-small .pic{position:relative}
.framepreview-box{position:absolute;bottom:0;width:100%;height:calc(100% + 10px)}.framepreview-box .box-a{position:absolute;top:10px}
.v-recommend-inline-player{position:absolute;inset:0}.v-recommend-inline-player>.bpx-docker{width:190px;height:107px}
.v-recommend-inline-player .bpx-player-container{width:100%;height:100%}
.video-page-operator-card-small .info{margin-left:10px}.video-page-operator-card-small .title{word-break:break-all}
.video-toolbar-container,.video-toolbar-left-main{display:flex}.video-toolbar-left{height:40px}.video-desc{height:80px}
.video-tag-container{margin-block:16px 20px}.video-resource-list{display:flex;margin-block:24px}
</style></head><body><header class="bili-header">Native header</header><div id="app">
<div id="mirror-vdcon" class="video-container-v1"><div class="left-container">
<div class="video-info-container"><h1>沿着海岸线，记录日落前的最后一束光</h1><div class="video-info-detail-list">12.8 万播放 · 2 天前</div></div>
<div id="playerWrap" class="player-wrap"><div id="bilibili-player"><div class="bpx-player-container" data-screen="normal"><div class="bpx-player-primary-area"><div class="bpx-player-video-wrap"><video id="native-video" muted></video></div><div class="bpx-player-sending-area"><div class="bpx-player-sending-bar"><div class="bpx-player-video-inputbar"><input aria-label="发送弹幕"></div></div></div></div></div></div></div>
<div id="arc_toolbar_report" class="video-toolbar-container"><div class="video-toolbar-left"><div class="video-toolbar-left-main"><button class="video-like">点赞</button><button class="video-coin">投币</button><button class="video-fav">收藏</button><button class="video-share">分享</button></div></div><div class="video-toolbar-right"><button>更多</button></div></div>
<div id="v_desc" class="video-desc">傍晚的海风与远处的灯塔</div><div id="comment-module">评论</div>
</div><aside class="right-container"><div class="right-container-inner">
<div class="up-info-container"><a class="up-name" href="https://space.bilibili.com/123">海岸手记</a><button>关注</button></div>
<div class="recommend-list-v1"><div class="rec-list">__CARDS__</div><div class="rec-footer"><button>展开更多</button></div></div></div></aside></div></div></body></html>"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', default=os.environ.get('BROWSER_EXECUTABLE', r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'))
    args = parser.parse_args()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((ROOT / 'manifest.json').read_text(encoding='utf-8'))
    content = next(entry for entry in manifest['content_scripts'] if 'src/core/app.js' in entry.get('js', []))
    css = '\n'.join((ROOT / name).read_text(encoding='utf-8') for name in content['css'])
    sources = '\n;\n'.join((ROOT / name).read_text(encoding='utf-8') for name in content['js'] if name not in ['src/core/app.js', 'src/page/preflight.js'])
    card = '<div class="video-page-card-small"><a class="card-box" href="/video/BVrelated"><div class="pic-box"><div class="video-awesome-img"><div class="b-img"><img class="b-img__inner" alt=""></div></div></div><div class="info"><span class="title">旅行中的片刻宁静</span><span class="upname">海岸手记</span><span class="playinfo">2.4 万播放</span></div></a></div>'
    operator = '''<div class="video-page-operator-card-small"><div class="card-box">
      <div class="pic-box"><div class="pic"><div class="framepreview-box"><a class="box-a" href="/video/BVoperator"><div class="b-img"><img class="b-img__inner" alt=""></div></a></div></div></div>
      <div class="info"><a href="/video/BVoperator"><span class="title">总决赛回放 GEN vs BLG</span></a><span class="upname">赛事频道</span></div>
    </div></div>'''
    fixture = FIXTURE.replace('__CSS__', css).replace('__CARDS__', card + operator + card * 3)
    errors = []
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.browser, headless=True)
        context = browser.new_context()
        context.route('**/*', lambda route: route.fulfill(body=fixture, content_type='text/html') if route.request.resource_type == 'document' else route.abort())
        context.add_init_script(MOCK + "\nwindow.__shifts=[];new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)__shifts.push(e.value)}).observe({type:'layout-shift',buffered:true});")

        def settle(page):
            page.evaluate('() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')

        def geometry(page):
            return page.evaluate("regions=>Object.fromEntries(Object.entries(regions).map(([key,selector])=>{const r=document.querySelector(selector).getBoundingClientRect();return [key,{x:r.x,y:r.y,width:r.width,height:r.height}]}))", REGIONS)

        def same(before, after):
            for name in before:
                for dimension in before[name]:
                    assert abs(before[name][dimension] - after[name][dimension]) < .1, (name, dimension, before, after)

        def assert_windowed_player(page):
            surface = page.evaluate("""() => {
              const host = document.querySelector('#playerWrap');
              const background = node => getComputedStyle(node).backgroundColor;
              return {
                page:background(document.body), host:background(host),
                bar:background(document.querySelector('.bpx-player-sending-bar')),
                video:background(document.querySelector('.bpx-player-video-wrap')),
                radii:[host, document.querySelector('#bilibili-player'), host.querySelector('.bpx-player-container')]
                  .map(node => getComputedStyle(node).borderRadius),
                overflow:getComputedStyle(host).overflow,
                corners:['::before','::after'].map(pseudo => getComputedStyle(host, pseudo).content),
              };
            }""")
            assert surface['host'] == surface['bar'] == surface['page'] and surface['video'] == 'rgb(0, 0, 0)', surface
            assert surface['radii'] == ['12px','0px','0px'] and surface['overflow'] == 'hidden', surface
            assert surface['corners'] == ['none'] * 2, surface

        def setup(width, theme='light'):
            page = context.new_page()
            page.set_viewport_size({'width': width, 'height': 1000})
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto('https://www.bilibili.com/video/BVfixture', wait_until='load')
            page.evaluate('(theme)=>document.documentElement.dataset.btTheme=theme', theme)
            page.add_script_tag(content=sources)
            page.evaluate("window.__native=document.querySelector('#native-video');window.__toolbar=document.querySelector('#arc_toolbar_report');window.__hydrated=false;window.__watch=BiliTubeWatch.createDecorator(document)")
            settle(page)
            return page

        def mount(page, theme):
            page.evaluate("theme=>__watch.mount({bvid:'BVfixture',creator:{name:'海岸手记',href:'https://space.bilibili.com/123'}},{canDecorateAuthor:()=>__hydrated,toggleWatchLater:async()=>true,followSpace:async()=>true},theme,{href:location.href})", theme)
            settle(page)

        for width, theme in [(320,'light'), (390,'light'), (768,'dark'), (900,'light'), (1000,'dark'), (1440,'light'), (1920,'dark')]:
            page = setup(width, theme)
            before = geometry(page)
            assert before['player']['y'] == 72, before
            video_box=page.locator('.bpx-player-video-wrap').bounding_box()
            assert abs(video_box['width']/video_box['height']-16/9)<.001,video_box
            assert abs(before['player']['height']-video_box['height'])<.1,before
            assert page.locator('.bpx-player-sending-bar').is_hidden()
            assert_windowed_player(page)
            page.screenshot(path=str(OUTPUT / f'{width}-prepaint.png'))
            mount(page, theme)
            same(before, geometry(page))
            assert_windowed_player(page)
            assert page.locator('.bt-watch-author-row').count() == 0
            assert page.locator('.recommend-list-v1').is_hidden()
            page.wait_for_timeout(250)
            page.evaluate('window.__hydrated=true;__watch.updateContext({})')
            settle(page)
            same(before, geometry(page))
            assert page.locator('.bt-watch-author-row').count() == 1
            if width <= 390:
                action_rows = page.locator('.video-toolbar-left-main button').evaluate_all('nodes=>[...new Set(nodes.map(node=>node.getBoundingClientRect().top))]')
                assert len(action_rows) == 1, (width, action_rows)
            if width in (320, 390, 1440):
                toggle = page.locator('.bt-watch-author-row .bt-watch-danmaku')
                bar = page.locator('.bpx-player-sending-bar')
                page.evaluate("window.__sending=document.querySelector('.bpx-player-sending-bar')")
                assert toggle.get_attribute('aria-expanded') == 'false'
                toggle.click()
                settle(page)
                assert toggle.get_attribute('aria-expanded') == 'true'
                assert bar.is_visible() and bar.locator('input').evaluate('el=>el===document.activeElement')
                assert bar.evaluate('el=>el===window.__sending')
                assert bar.bounding_box()['height'] == 56
                assert abs(geometry(page)['player']['height'] - before['player']['height'] - 56) < .1
                assert abs(page.locator('.bpx-player-video-wrap').bounding_box()['height'] - video_box['height']) < .1
                assert page.locator('#playerWrap').evaluate("el=>getComputedStyle(el,'::after').bottom==='55px'")
                toggle.click()
                settle(page)
                assert bar.is_hidden() and toggle.get_attribute('aria-expanded') == 'false'
                same(before, geometry(page))
            cover = page.locator('.recommend-list-v1 .pic-box').first.bounding_box()
            image = page.locator('.recommend-list-v1 .b-img__inner').first.bounding_box()
            for dimension in ('width', 'height'):
                assert abs(cover[dimension] - image[dimension]) < 0.2, (cover, image)
            featured = page.locator('.video-page-operator-card-small')
            assert featured.is_hidden(), width
            if width >= 1280:
                author = page.locator('.bt-watch-author-row').bounding_box()
                toolbar = page.locator('#arc_toolbar_report').bounding_box()
                assert abs((author['y'] + author['height'] / 2) - (toolbar['y'] + toolbar['height'] / 2)) < 0.1, (author, toolbar)
                assert author['x'] + author['width'] <= toolbar['x'], (author, toolbar)
            assert page.evaluate("__native===document.querySelector('#native-video')&&__toolbar===document.querySelector('#arc_toolbar_report')")
            # Bilibili's hydration may rewrite these non-core classes after
            # the decorator has marked them. Keep the native nodes and their
            # interactions above comments even when our markers disappear.
            page.evaluate("""() => {
              document.querySelector('#arc_toolbar_report').className='video-toolbar-container';
              document.querySelector('#v_desc').className='video-desc';
              document.querySelector('#arc_toolbar_report button').addEventListener('click',()=>window.__nativeLikeClicked=true);
            }""")
            settle(page)
            assert page.locator('#arc_toolbar_report').evaluate("node=>getComputedStyle(node).order") == '3'
            assert page.locator('#v_desc').evaluate("node=>getComputedStyle(node).order") == '4'
            assert page.locator('#arc_toolbar_report').bounding_box()['y'] < page.locator('#v_desc').bounding_box()['y'] < page.locator('#comment-module').bounding_box()['y']
            page.locator('#arc_toolbar_report button').first.click()
            assert page.evaluate('window.__nativeLikeClicked === true')
            page.evaluate('window.scrollTo(0,0)')
            settle(page)
            related = page.locator('.recommend-list-v1')
            assert related.is_visible()
            cards = related.locator('.rec-list > .video-page-card-small')
            first, second, third = (cards.nth(index).bounding_box() for index in range(3))
            info = cards.first.locator('.info').bounding_box()
            if width > 900:
                assert related.bounding_box()['y'] == 72
                assert info['x'] >= cover['x'] + cover['width'] and abs(info['y'] - cover['y']) < .1
            else:
                description = page.locator('#v_desc').bounding_box()
                recommendations = related.bounding_box()
                comments = page.locator('#comment-module').bounding_box()
                aside = page.locator('.bt-native-watch-aside').bounding_box()
                assert description['y'] + description['height'] <= recommendations['y'], (description, recommendations)
                assert recommendations['y'] + recommendations['height'] <= comments['y'], (recommendations, comments)
                assert abs(recommendations['width'] - aside['width']) < .1, (recommendations, aside)
                assert abs(cover['width'] - first['width']) < .1 and abs(cover['width'] / cover['height'] - 16 / 9) < .01
                assert abs(info['x'] - cover['x']) < .1 and info['y'] >= cover['y'] + cover['height']
                if width >= 540:
                    assert abs(first['y'] - second['y']) < .1 and second['x'] > first['x'] + first['width'], (first, second)
                    assert abs(second['x'] + second['width'] - recommendations['x'] - recommendations['width']) < .1
                    assert third['y'] > max(first['y'] + first['height'], second['y'] + second['height'])
                else:
                    assert abs(first['x'] - second['x']) < .1 and second['y'] > first['y'] + first['height'], (first, second)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
            page.screenshot(path=str(OUTPUT / f'{width}-ready.png'))
            score = page.evaluate('__shifts.reduce((a,b)=>a+b,0)')
            assert score < .001, (width, score)
            results.append({'width': width, 'theme': theme, 'geometry': before, 'layoutShiftScore': score, 'checks': 'recommendation card layout, prepaint and hydration, native nodes, no horizontal overflow'})

            # The site creates the inline BPX player only after entering the cover.
            preview_cover = page.locator('.video-page-card-small .pic-box').first
            preview_cover.evaluate("""cover => cover.insertAdjacentHTML('beforeend',
              '<div class="v-recommend-inline-player visible"><div class="bpx-docker"><div class="bpx-player-container"><video muted></video></div></div></div>')""")
            preview = preview_cover.locator('.v-recommend-inline-player')
            for selector in ('.bpx-docker', '.bpx-player-container', 'video'):
                box = preview.locator(selector).bounding_box()
                for dimension in ('x', 'y', 'width', 'height'):
                    assert abs(cover[dimension] - box[dimension]) < 0.2, (width, selector, cover, box)
            preview.evaluate('node=>node.remove()')

            page.evaluate("document.documentElement.classList.add('bt-show-watch-operator-cards')")
            assert featured.is_visible(), width
            featured_cover = featured.locator('.pic-box').bounding_box()
            for selector in ('.pic-box', '.box-a', '.b-img__inner'):
                box = featured.locator(selector).bounding_box()
                for dimension in ('width', 'height'):
                    assert abs(cover[dimension] - box[dimension]) < 0.2, (width, selector, cover, box)
                assert abs(box['y'] - featured_cover['y']) < 0.2, (width, selector, featured_cover, box)
            assert featured.locator('.title').evaluate("el=>getComputedStyle(el).wordBreak==='normal'")
            page.evaluate("document.documentElement.classList.remove('bt-show-watch-operator-cards')")
            assert featured.is_hidden() and page.locator('.video-page-card-small').first.is_visible(), width
            # Vue resets the reused player's classes when a recommendation opens.
            # Its native height can briefly be zero during the new media load.
            page.evaluate("document.querySelector('#playerWrap').className='player-wrap';document.querySelector('#playerWrap').style.height='0px'")
            settle(page)
            same(before, geometry(page))
            assert page.evaluate("__native===document.querySelector('#native-video')&&__native.isConnected")
            assert page.locator('#playerWrap').evaluate("node=>getComputedStyle(node).order") == '0'

            # Some route updates replace the outer host. Follow the new host,
            # including subsequent class rewrites and native player mode changes.
            page.evaluate("""() => {
              const old=document.querySelector('#playerWrap'), next=document.createElement('div');
              next.id=old.id;next.className='player-wrap';
              next.append(...old.childNodes);old.replaceWith(next);
              const comments=document.createElement('div');comments.id='comment-module';comments.textContent='New comments';
              document.querySelector('#comment-module').replaceWith(comments);
            }""")
            settle(page)
            page.evaluate("document.querySelector('#playerWrap').className='player-wrap';document.querySelector('#playerWrap').style.height='0px'")
            settle(page)
            same(before, geometry(page))
            assert page.locator('#comment-module').evaluate("node=>getComputedStyle(node).order") == '5'
            for mode, root_class in [('mini','bt-player-mini'), ('wide','bt-player-wide'), ('web','bt-player-web-fullscreen')]:
                page.evaluate("mode=>document.querySelector('.bpx-player-container').dataset.screen=mode", mode)
                settle(page)
                assert page.evaluate('name=>document.documentElement.classList.contains(name)', root_class)
                assert page.locator('#playerWrap').evaluate("""host =>
                  ['::before','::after'].every(pseudo => getComputedStyle(host, pseudo).content === 'none')
                """), mode
                page.evaluate("document.querySelector('.bpx-player-container').dataset.screen='normal'")
                settle(page)
                same(before, geometry(page))
            assert page.evaluate("__native===document.querySelector('#native-video')&&__native.isConnected")
            results.append({'width': width, 'checks': 'player class rewrite / replacement stays above title; observer rebinds; late comments ordered; mini / wide / web exit restores geometry; native video retained'})
            if width == 1440:
                # BPX remembers the mode from which fullscreen was entered.
                def screen(mode):
                    page.evaluate("mode=>document.querySelector('#playerWrap .bpx-player-container').dataset.screen=mode", mode)
                    settle(page)

                screen('wide')
                wide = geometry(page)
                for mode in ('web', 'full'):
                    screen(mode)
                    assert page.locator('.bt-native-watch-player-host').count() == 0
                    assert page.locator('#bilitube-watch-layer').is_hidden()
                    screen('wide')
                    assert page.locator('.bt-player-wide .bt-native-watch-player-host').count() == 1
                    assert page.locator('#bilitube-watch-layer').is_visible()
                    same(wide, geometry(page))
                screen('web')
                page.evaluate("""() => {
                    const old = document.querySelector('#playerWrap'), host = document.createElement('div');
                    host.id = old.id;
                    host.append(...old.childNodes);
                    old.replaceWith(host);
                }""")
                settle(page)
                assert page.locator('#bilitube-watch-layer').is_hidden()
                screen('wide')
                same(wide, geometry(page))
                # A replacement subtree arrives with data-screen already set.
                page.evaluate("""() => {
                    const old = document.querySelector('#playerWrap .bpx-player-container');
                    const next = document.createElement('div');
                    next.className = 'bpx-player-container';
                    next.dataset.screen = 'normal';
                    next.append(...old.childNodes);
                    old.replaceWith(next);
                }""")
                settle(page)
                assert not page.locator('html.bt-player-wide').count()
                same(before, geometry(page))
                assert page.evaluate("__native===document.querySelector('#native-video') && __native.isConnected")
                results.append({'checks': 'fullscreen returns directly to wide, including across native host and BPX replacement'})
            page.evaluate('__watch.destroy()')
            settle(page)
            assert page.locator('.recommend-list-v1').is_visible()
            assert page.locator('.up-info-container').is_visible()
            page.evaluate("document.querySelector('#playerWrap').className='player-wrap'")
            settle(page)
            assert page.locator('.bt-native-watch-player-host').count() == 0
            page.close()

        page = setup(1440)
        mount(page, 'light')
        before = geometry(page)
        page.wait_for_function("document.documentElement.classList.contains('bt-watch-author-fallback')", timeout=8000)
        same(before, geometry(page))
        assert page.locator('#bilitube-watch-layer .bt-watch-danmaku').is_visible()
        assert page.locator('.up-info-container').is_visible()
        related_before = page.locator('.recommend-list-v1').bounding_box()
        page.evaluate('window.__hydrated=true;__watch.updateContext({})')
        settle(page)
        assert page.locator('.bt-watch-author-row').count() == 0
        assert related_before == page.locator('.recommend-list-v1').bounding_box()
        results.append({'checks': 'hydration timeout reveals native author and recommendations; late hydration retains the visible layout'})
        page.set_viewport_size({'width':390,'height':1000})
        settle(page)
        before = geometry(page)
        page.evaluate('__watch.updateContext({})')
        settle(page)
        same(before, geometry(page))
        assert page.locator('.bt-watch-author-row').count() == 1
        results.append({'checks': 'after narrowing a fallback page, late author data fills the reserved slot without shifting content'})
        page.close()

        page = setup(1440)
        page.evaluate("""() => {
          window.__hydrated=true;
          __watch.mount({bvid:'BVfixture',creator:{name:'海岸手记',href:'https://space.bilibili.com/123'}},
            {canDecorateAuthor:()=>true,openWatchRecommendationsInNewTab:()=>false},'light',{href:location.href});
        }""")
        targets = page.evaluate("""() => {
          const region=document.querySelector('.recommend-list-v1'),link=region.querySelector('a');
          // Simulate Vue replacing its own class list immediately before a click.
          region.className='recommend-list-v1';
          const click=ctrlKey=>{
            link.setAttribute('target','_blank');
            link.addEventListener('click',e=>e.preventDefault(),{once:true});
            link.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,button:0,ctrlKey}));
            return link.getAttribute('target');
          };
          return {plain:click(false),modified:click(true)};
        }""")
        assert targets == {'plain': '_self', 'modified': '_blank'}, targets
        results.append({'checks': 'same-tab recommendations survive native class rewrites and preserve Ctrl-click'})
        page.evaluate('__watch.destroy()')
        page.close()

        page = setup(1440)
        page.evaluate("""() => {
          const layout = document.querySelector('#mirror-vdcon');
          const main = layout.querySelector('.left-container');
          const aside = layout.querySelector('.right-container');
          const inner = aside.firstElementChild;
          main.style.zIndex = '1';
          const storage = document.createElement('div');
          storage.className = 'fixed-sidenav-storage';
          layout.prepend(storage);
          const comments = document.querySelector('#comment-module');
          comments.style.height = '1800px';
          const tags = document.createElement('div');
          tags.className = 'video-tag-container';
          tags.textContent = 'Video tags';
          const resources = document.createElement('div');
          resources.className = 'video-resource-list';
          resources.append(document.createElement('i'));
          resources.firstElementChild.hidden = true;
          main.append(tags, resources);
          aside.style.left = '-20px';
          inner.style.cssText = 'position:sticky;top:280px;left:-320px';
          window.__columns = {layout,main,aside,inner,tags,comments,related:inner.querySelector('.recommend-list-v1')};
        }""")

        def assert_columns(width):
            bounds = page.evaluate("""() => Object.fromEntries(
              Object.entries(__columns)
                .map(([name, node]) => [name, node.getBoundingClientRect().toJSON()]))""")
            main, aside, inner, related = (bounds[name] for name in ('main', 'aside', 'inner', 'related'))
            assert abs(aside['left'] - inner['left']) < .1 and abs(related['left'] - aside['left']) < .1, bounds
            assert abs(aside['top'] - inner['top']) < .1, bounds
            if width > 900:
                assert aside['left'] >= main['right'] and abs(aside['top'] - main['top']) < .1, bounds
            else:
                assert abs(aside['left'] - main['left']) < .1 and aside['top'] >= bounds['tags']['bottom'], bounds
                assert aside['top'] - bounds['tags']['bottom'] <= 20, bounds
                assert aside['bottom'] <= bounds['comments']['top'], bounds
            assert page.evaluate("""() => {
              const {layout,main,aside,inner,related,comments}=__columns;
              return main.parentNode === layout && aside.parentNode === layout &&
                inner.parentNode === aside && related.parentNode === inner && comments.parentNode === main;
            }""")

        assert_columns(1440)
        page.set_viewport_size({'width':900,'height':1000})
        settle(page)
        assert_columns(900)
        mount(page, 'light')
        page.evaluate("""() => {
          window.__hydrated=true;__watch.updateContext({});
          __columns.inner.className = 'right-container-inner scroll-sticky';
          __columns.comments.className = '';
          const sections = Array.from({length:14}, (_, index) => {
            const node = document.createElement('div');
            node.textContent = 'Late native item ' + index;
            return node;
          });
          __columns.tags.before(...sections);
          window.scrollTo(0, 600);
        }""")
        for width in (1440, 1120, 901, 900, 390, 1440):
            page.set_viewport_size({'width': width, 'height': 1000})
            settle(page)
            assert_columns(width)
        page.set_viewport_size({'width':390,'height':1000})
        settle(page)
        page.evaluate("__columns.related.style.paddingBottom='400px'")
        settle(page)
        assert_columns(390)
        page.locator('.recommend-list-v1 a').first.click(trial=True)
        results.append({'checks': 'recommendations precede comments in narrow prepaint and mounted layouts; late native rows, list growth and resizing keep both regions in place'})
        page.close()

        page = setup(1440)
        mount(page, 'light')
        page.add_script_tag(path=str(ROOT / 'src/page/comment-decorations.js'))
        page.evaluate("""() => {
          const openShadow = (parent, tag) => {
            const host = document.createElement(tag);
            const root = host.attachShadow({mode:'open'});
            parent.append(host);
            return root;
          };
          const list = openShadow(document.querySelector('#comment-module'), 'bili-comments');
          const header = openShadow(list, 'bili-comments-header-renderer');
          for (const parent of [header, list]) {
            const box = openShadow(parent, 'bili-comment-box');
            const textarea = openShadow(box, 'bili-comment-rich-textarea');
            textarea.host.dataset.fixtureComposer = parent === header ? 'top' : 'reply';
            textarea.innerHTML = '<div id="input">' +
              '<div class="brt-root"><div class="brt-editor" contenteditable="true">Comment draft</div></div>'.repeat(2) +
              '</div>';
          }
        }""")
        for composer in ('top', 'reply'):
            editors = page.locator(f'bili-comment-rich-textarea[data-fixture-composer="{composer}"] .brt-editor')
            expect(editors).to_have_count(2)
            expect(editors.first).to_be_hidden()
            expect(editors.last).to_be_visible()
            editors.last.fill('first line\nsecond line')
            assert editors.last.inner_text() == 'first line\nsecond line'
        page.evaluate('__watch.destroy()')
        expect(page.locator('.brt-editor:visible')).to_have_count(4)
        results.append({'checks': 'duplicate native comment editors are hidden for comments and replies, intentional line breaks are editable, and disabling restores native styling'})
        page.close()
        assert not errors, errors
        report = {'kind': 'isolated Watch layout fixtures', 'browser': browser.version, 'results': results, 'page_errors': errors}
        browser.close()
    (OUTPUT / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=True, indent=2))


if __name__ == '__main__':
    main()

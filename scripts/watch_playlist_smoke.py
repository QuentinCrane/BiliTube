"""Check native Watch playlist rows and recommendation-card styling.

The default run uses an offline fixture based on Bilibili's native video-pod
markup. --live also checks a public collection with the unpacked extension.
"""
from __future__ import annotations

import argparse
import os
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'output' / 'playwright' / 'watch-playlist'
BROWSER = os.environ.get('BROWSER_EXECUTABLE', r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')

FIXTURE = '''<!doctype html><html data-bt-theme="light"><head><meta charset="utf-8"><style>
body{margin:0;font:14px Arial,sans-serif}.video-container-v1{display:flex}
.left-container{flex:1}.right-container{width:350px}.right-container-inner{width:100%}
.video-pod{padding:10px;background:#f1f2f3}.video-pod__header .title{font-size:16px;font-weight:500;color:#18191c}
.simple-base-item{display:flex;align-items:center;height:31px;box-sizing:border-box;padding:0 10px;cursor:pointer}
.simple-base-item.active{background:white}.simple-base-item .title{display:flex;align-items:center;flex:1;min-width:0;color:#18191c;font-size:15px;line-height:15px}
.simple-base-item.active .title{color:#00aeec}.playing-gif{display:none;width:12px;height:12px;flex:none;margin-right:5px;background:#00aeec}
.active .playing-gif{display:block}.title-txt{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:31px}
.stats{flex:none;margin-left:10px;color:#9499a0;font-size:14px;line-height:14px}.page-list[hidden]{display:none}
.other-widget .info{display:block;width:210px;height:24px}.other-widget .name{display:inline;color:#c45}.other-widget .cover{width:40px;height:30px}
.video-page-card-small .card-box{display:flex}.video-page-card-small .pic-box,.fallback-rec .cover{width:141px;height:80px}
.video-page-card-small .info,.fallback-rec .info{display:block}.video-page-card-small .title,.fallback-rec .title{font-size:15px}
</style></head><body><div class="video-container-v1"><main class="left-container"></main>
<aside class="right-container"><div class="right-container-inner">
  <div class="video-pod"><div class="video-pod__header"><a class="title">合集标题</a></div>
    <div class="video-pod__list">
      <div class="pod-item"><div class="simple-base-item active" data-item="active"><div class="title"><div class="playing-gif"></div><div class="title-txt">『FX战士久留美』第6话【中文字幕】</div></div><div class="stats">29:37</div></div></div>
      <div class="pod-item"><div class="simple-base-item" data-item="normal"><div class="title"><div class="playing-gif"></div><div class="title-txt">【11月12日】这是一个足够长的标题，用于验证截断时长和播放图标的对齐</div></div><div class="stats">00:26</div></div></div>
      <div class="pod-item"><div class="multi-p"><div class="simple-base-item head" data-item="head"><div class="title"><div class="playing-gif"></div><div class="title-txt">正片合集</div></div><button class="stats expand-btn">展开</button></div>
        <div class="page-list" hidden><div class="simple-base-item sub" data-item="sub"><div class="title"><div class="playing-gif"></div><div class="title-txt">第 2 话</div></div><div class="stats">28:12</div></div></div>
      </div></div>
    </div></div>
  <div class="other-widget"><div class="info"><span class="name">原生组件</span></div><div class="cover"></div></div>
  <div class="recommend-list-v1"><div class="video-page-card-small"><div class="card-box"><div class="pic-box"></div><div class="info"><p class="title">推荐视频标题</p><span class="upname">作者</span></div></div></div>
    <div class="fallback-rec"><div class="cover"></div><div class="info"><p class="title">另一种推荐卡片</p><span class="name">作者</span></div></div></div>
</div></aside></div><script>
document.querySelector('.expand-btn').addEventListener('click',event=>{event.stopPropagation();const list=document.querySelector('.page-list');list.hidden=!list.hidden});
document.querySelectorAll('.simple-base-item:not(.head)').forEach(item=>item.addEventListener('click',()=>{document.querySelectorAll('.simple-base-item.active').forEach(old=>old.classList.remove('active'));item.classList.add('active')}));
</script></body></html>'''


def assert_row(page, selector, expected_height=31):
    result = page.locator(selector).evaluate('''row=>{
      const title=row.querySelector('.title'), text=row.querySelector('.title-txt'),
            icon=row.querySelector('.playing-gif'), stats=row.querySelector('.stats');
      const r=row.getBoundingClientRect(), t=title.getBoundingClientRect(),
            x=text.getBoundingClientRect(), i=icon.getBoundingClientRect(), s=stats.getBoundingClientRect();
      return {display:getComputedStyle(title).display, color:getComputedStyle(title).color,
        rowHeight:r.height, textTop:x.top-r.top, textBottom:x.bottom-r.bottom,
        textRight:x.right, statsLeft:s.left, iconVisible:getComputedStyle(icon).display!=='none',
        iconCenter:i.top+i.height/2, textCenter:x.top+x.height/2, iconRight:i.right, textLeft:x.left,
        titleTop:t.top-r.top};
    }''')
    assert result['display'] == 'flex', result
    if expected_height is not None:
        assert abs(result['rowHeight'] - expected_height) < 1, result
    assert result['textTop'] >= -1 and result['textBottom'] <= 1, result
    assert result['textRight'] <= result['statsLeft'] + 1, result
    if result['iconVisible']:
        assert abs(result['iconCenter'] - result['textCenter']) < 1, result
        assert result['iconRight'] <= result['textLeft'], result
        assert result['color'] == 'rgb(0, 174, 236)', result
    return result


def fixture(playwright, browser_path):
    browser = playwright.chromium.launch(executable_path=browser_path, headless=True)
    page = browser.new_page(viewport={'width':1600, 'height':1000})
    page.set_content(FIXTURE, wait_until='load')
    page.add_style_tag(path=str(ROOT / 'src' / 'styles' / 'core.css'))
    header = page.locator('.video-pod__header .title')
    baseline = header.evaluate("el=>({font:getComputedStyle(el).fontSize,weight:getComputedStyle(el).fontWeight,color:getComputedStyle(el).color})")
    assert_row(page, '[data-item="active"]')
    for width, theme in ((1600, 'light'), (1600, 'dark'), (1000, 'light'), (1000, 'dark')):
        page.set_viewport_size({'width':width, 'height':1000})
        for state in ('preflight', 'decorated'):
            page.evaluate('''([state,theme])=>{
              document.documentElement.dataset.btTheme=theme;
              document.documentElement.className=state==='preflight'?'bilitube-watch-preflight bt-watch-author-ready':'bt-watch-decorated bt-watch-author-ready';
              document.querySelector('.right-container').classList.toggle('bt-native-watch-aside',state==='decorated');
            }''', [state,theme])
            assert header.evaluate("el=>({font:getComputedStyle(el).fontSize,weight:getComputedStyle(el).fontWeight,color:getComputedStyle(el).color})") == baseline
            assert_row(page, '[data-item="active"]')
            assert_row(page, '[data-item="normal"]')
            other = page.locator('.other-widget').evaluate('''el=>({
              info:getComputedStyle(el.querySelector('.info')).display,
              name:getComputedStyle(el.querySelector('.name')).display,
              cover:el.querySelector('.cover').getBoundingClientRect().width})''')
            assert other == {'info':'block', 'name':'inline', 'cover':40}, other
            recommendation = page.locator('.video-page-card-small').evaluate('''el=>({
              card:getComputedStyle(el.querySelector('.card-box')).display,
              info:getComputedStyle(el.querySelector('.info')).display,
              title:getComputedStyle(el.querySelector('.title')).webkitLineClamp,
              cover:el.querySelector('.pic-box').getBoundingClientRect().width})''')
            expected_width = max(150, min(width * 0.15, 272))
            assert {key:value for key,value in recommendation.items() if key != 'cover'} == {'card':'grid', 'info':'flex', 'title':'2'}, recommendation
            assert abs(recommendation['cover'] - expected_width) < 0.2, recommendation
            fallback = page.locator('.fallback-rec').evaluate('''el=>({
              info:getComputedStyle(el.querySelector('.info')).display,
              title:getComputedStyle(el.querySelector('.title')).webkitLineClamp,
              cover:el.querySelector('.cover').getBoundingClientRect().width})''')
            assert fallback == {'info':'flex', 'title':'2', 'cover':168}, fallback
        page.locator('.expand-btn').click()
        page.locator('[data-item="sub"]').click()
        assert_row(page, '[data-item="sub"].active')
        page.locator('[data-item="active"]').click()
        page.locator('.expand-btn').click()
    page.screenshot(path=str(OUTPUT / 'fixture.png'))
    browser.close()
    print('PASS: collection rows, expanded subpages, unrelated native widgets and recommendation cards in preflight/decorated states')


def live(playwright, browser_path):
    with tempfile.TemporaryDirectory(prefix='bilitube-watch-playlist-') as profile:
        context = playwright.chromium.launch_persistent_context(
            profile, executable_path=browser_path, headless=True, viewport={'width':1600, 'height':1000},
            args=[f'--disable-extensions-except={ROOT}', f'--load-extension={ROOT}', '--enable-extensions'],
            ignore_default_args=['--disable-extensions', '--disable-component-extensions-with-background-pages'])
        try:
            page = context.pages[0] if context.pages else context.new_page()
            page.goto('https://www.bilibili.com/video/BV1Ci1Az5EsP/', wait_until='domcontentloaded', timeout=35000)
            page.wait_for_selector('html.bt-watch-decorated .video-pod .simple-base-item.active', timeout=30000)
            result = assert_row(page, '.video-pod .simple-base-item.active', expected_height=None)
            assert result['iconVisible'], result
            assert page.locator('.video-pod__body').first.evaluate('el=>el.clientHeight<=126&&el.scrollHeight>el.clientHeight')
            assert page.locator('.video-page-card-small .card-box').first.evaluate("el=>getComputedStyle(el).display") == 'grid'
            page.locator('.video-pod').screenshot(path=str(OUTPUT / 'live-before-click.png'))
            target = page.locator('.video-pod .pod-item:has(.simple-base-item.active)').first.locator('xpath=preceding-sibling::*[1]')
            key = target.get_attribute('data-key')
            assert key and key.startswith('BV'), key
            target.locator('.simple-base-item').first.click()
            page.wait_for_url('**/video/' + key + '**', timeout=30000)
            page.wait_for_selector('.video-pod .simple-base-item.active', timeout=30000)
            page.wait_for_function('key=>document.querySelector(`.video-pod [data-key="${key}"] .simple-base-item.active`)', arg=key, timeout=30000)
            assert_row(page, f'.video-pod [data-key="{key}"] .simple-base-item.active', expected_height=None)
            page.locator('.video-pod').screenshot(path=str(OUTPUT / 'live-after-click.png'))
        finally:
            context.close()
    print('PASS: public collection loads, active title aligns and clicking the previous item navigates')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', default=BROWSER)
    parser.add_argument('--live', action='store_true')
    args = parser.parse_args()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        fixture(playwright, args.browser)
        if args.live:
            live(playwright, args.browser)


if __name__ == '__main__':
    main()

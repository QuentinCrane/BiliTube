"""Exercise Watch control layout, native player modes and toolbar hit testing.

The default run is an offline BPX-shaped fixture. --live additionally checks a
public Bilibili video with the unpacked extension in a temporary browser profile.
"""
from __future__ import annotations

import argparse
import json
import os
import tempfile
from contextlib import ExitStack
from pathlib import Path

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError, expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'output' / 'playwright' / 'watch-controls'
BROWSER = os.environ.get('BROWSER_EXECUTABLE', r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')

FIXTURE = r'''<!doctype html><html class="bt-watch-decorated"><head><meta charset="utf-8">
<style>
body{margin:0;padding:28px;background:#eee;font-family:Arial,sans-serif}
.bpx-player-container{position:relative;width:min(100%,1100px);height:390px;background:linear-gradient(145deg,#567080,#b3aaa0)}
.bpx-player-control-wrap{position:absolute;bottom:0;left:0;right:0;color:white}
.bpx-player-control-mask{position:absolute;inset:auto 0 0;height:100px;background:linear-gradient(transparent,rgba(0,0,0,.9))}
.bpx-player-container[data-screen="mini"] .bpx-player-control-wrap{display:none}
.bpx-player-control-top{position:absolute;inset:auto 0 44px;height:10px;padding:0 12px}
.bpx-player-container:is([data-screen="web"],[data-screen="full"]) .bpx-player-control-top{bottom:68px}
.bpx-player-progress-area{height:10px;cursor:pointer}
.bpx-player-progress-schedule{background:#aaa}.bpx-player-progress-schedule-current{width:22%}
.bpx-player-control-bottom{display:flex;justify-content:space-between;align-items:center;height:40px;margin-top:20px}
.bpx-player-control-bottom-left,.bpx-player-control-bottom-right{display:flex;align-items:center}
.bpx-player-ctrl-btn{position:relative;width:36px;height:36px;cursor:pointer;text-align:center;line-height:22px}
.bpx-player-ctrl-btn[data-control-collapsed="true"]{display:none!important}
.bpx-player-ctrl-btn-icon{width:24px;height:22px}
.bpx-player-ctrl-btn-icon>.bpx-common-svg-icon{display:inline-flex;width:24px;height:22px;vertical-align:middle}
.bpx-player-ctrl-quality-result-name,.bpx-player-ctrl-playbackrate-result{white-space:nowrap}
.bpx-player-ctrl-eplist{visibility:hidden;width:0;padding:0}
.bpx-player-pc-app[data-screen="normal"] .bpx-player-ctrl-eplist{visibility:visible;width:36px}
.bpx-player-ctrl-time-label{position:absolute;inset:0;white-space:nowrap}.bpx-player-ctrl-time-seek{display:none;position:absolute;left:8px;top:8px;width:80px}
.bpx-player-ctrl-subtitle-result-wrap,.fixture-optional-label{display:flex;align-items:center;height:22px;line-height:22px}
.bpx-player-ctrl-subtitle-result-wrap .bpx-common-svg-icon{width:14px;height:12px;margin-left:4px}
.bpx-player-ctrl-subtitle-result-wrap svg{width:14px;height:12px}
.bpx-player-ctrl-quality-menu-wrap,.bpx-player-ctrl-setting-menu,.bpx-player-ctrl-subtitle-box{display:none;position:absolute;bottom:40px;left:0;padding:12px;background:#222;color:white}
.is-open .bpx-player-ctrl-quality-menu-wrap,.is-open .bpx-player-ctrl-setting-menu,.is-open .bpx-player-ctrl-subtitle-box{display:block}
</style><style>__CSS__</style></head><body>
<div class="bpx-player-container" data-screen="normal" data-ctrl-hidden="false"><div class="bpx-player-control-wrap"><div class="bpx-player-control-mask"></div><div class="bpx-player-control-entity">
 <div class="bpx-player-control-top"><div class="bpx-player-progress-area"><div class="bpx-player-progress-schedule"><div class="bpx-player-progress-schedule-current"></div></div></div></div>
 <div class="bpx-player-control-bottom"><div class="bpx-player-control-bottom-left">
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-prev" style="display:none" role="button">上一段</div>
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-play" role="button" tabindex="0" aria-label="播放"><div class="bpx-player-ctrl-btn-icon"><span class="bpx-common-svg-icon"><svg viewBox="0 0 24 24"><path d="M6 3v18l14-9z" fill="white"/></svg></span></div></div>
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-time" role="button"><input class="bpx-player-ctrl-time-seek"><div class="bpx-player-ctrl-time-label">00:12 / 33:06</div></div>
 </div><div class="bpx-player-control-bottom-right">
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-quality" role="button"><div class="bpx-player-ctrl-quality-result"><span class="bpx-player-ctrl-quality-result-name">720P 准高清</span></div><div class="bpx-player-ctrl-quality-menu-wrap"><div class="bpx-player-ctrl-quality-menu"><button>自动</button></div></div></div>
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-eplist" role="button"><div class="bpx-player-ctrl-eplist-result">选集</div></div>
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-playbackrate" role="button"><div class="bpx-player-ctrl-playbackrate-result">倍速</div></div>
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-volume" role="button"><div class="bpx-player-ctrl-btn-icon bpx-player-ctrl-volume-icon">◖</div><div class="bpx-player-ctrl-btn-icon bpx-player-ctrl-muted-icon" style="display:none">×</div></div>
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-setting" role="button"><div class="bpx-player-ctrl-btn-icon">⚙</div><div class="bpx-player-ctrl-setting-menu bui-panel"><label><input type="checkbox">循环</label></div></div>
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-wide" role="button"><div class="bpx-player-ctrl-btn-icon">□</div></div>
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-web" role="button"><div class="bpx-player-ctrl-btn-icon">▣</div></div>
  <div class="bpx-player-ctrl-btn bpx-player-ctrl-full" role="button"><div class="bpx-player-ctrl-btn-icon">⛶</div></div>
 </div></div>
</div></div></div>
<template id="fixture-subtitle"><div class="bpx-player-ctrl-btn bpx-player-ctrl-subtitle" role="button" tabindex="0">
  <div class="bpx-player-ctrl-subtitle-result-wrap"><div class="bpx-player-ctrl-subtitle-result">字幕</div><span class="bpx-common-svg-icon"><svg viewBox="0 0 14 12"><rect width="14" height="12"/></svg></span></div>
  <div class="bpx-player-ctrl-subtitle-box"><div class="bpx-player-ctrl-subtitle-menu bui-panel"><button type="button">中文字幕</button></div></div>
</div></template>
<template id="fixture-optional"><div class="bpx-player-ctrl-btn fixture-optional" role="button" style="display:none"><div class="fixture-optional-label">音轨</div></div></template>
<script>
const play=document.querySelector('.bpx-player-ctrl-play'), volume=document.querySelector('.bpx-player-ctrl-volume');
window.fixtureNodes={play,volume,setting:document.querySelector('.bpx-player-ctrl-setting')};
window.fixtureEvents={play:0,volume:0,subtitle:0,subtitleOption:0,optional:0};
play.addEventListener('click',()=>fixtureEvents.play++);volume.addEventListener('click',()=>{fixtureEvents.volume++;const muted=fixtureEvents.volume%2===1;volume.querySelector('.bpx-player-ctrl-volume-icon').style.display=muted?'none':'';volume.querySelector('.bpx-player-ctrl-muted-icon').style.display=muted?'':'none'});
document.querySelector('.bpx-player-ctrl-time').addEventListener('click',()=>{const input=document.querySelector('.bpx-player-ctrl-time-seek');input.style.display='block';input.focus()});
for(const selector of ['.bpx-player-ctrl-quality','.bpx-player-ctrl-setting']){
 const node=document.querySelector(selector);node.addEventListener('click',event=>{if(!event.target.closest('.bpx-player-ctrl-quality-menu-wrap,.bpx-player-ctrl-setting-menu'))node.classList.toggle('is-open')});
}
window.addOptionalControls=()=>{
 const subtitle=document.querySelector('#fixture-subtitle').content.firstElementChild.cloneNode(true);
 const optional=document.querySelector('#fixture-optional').content.firstElementChild.cloneNode(true);
 volume.before(subtitle,optional);
 subtitle.addEventListener('click',event=>{if(event.target.closest('.bpx-player-ctrl-subtitle-box'))fixtureEvents.subtitleOption++;else{fixtureEvents.subtitle++;subtitle.classList.toggle('is-open')}});
 optional.addEventListener('click',()=>fixtureEvents.optional++);
};
</script></body></html>'''


def assert_icon_alignment(page):
    offsets = page.evaluate('''() => [...document.querySelectorAll('.bpx-player-control-bottom .bpx-player-ctrl-btn-icon svg')]
      .map(svg => {
        const icon = svg.getBoundingClientRect(), button = svg.closest('.bpx-player-ctrl-btn');
        if (!icon.width || !icon.height || getComputedStyle(svg).visibility==='hidden') return null;
        const hit = button.getBoundingClientRect();
        return {control:button.className, x:Math.abs((icon.x+icon.width/2)-(hit.x+hit.width/2)), y:Math.abs((icon.y+icon.height/2)-(hit.y+hit.height/2))};
      }).filter(Boolean)''')
    assert offsets and all(item['x'] <= 1 and item['y'] <= 0.75 for item in offsets), offsets


def assert_control_shapes(page, radius):
    for selector in ('.bpx-player-ctrl-play', '.bpx-player-ctrl-time', '.bpx-player-control-bottom-right'):
        control = page.locator(selector).first
        expect(control).to_have_css('border-radius', f'{radius}px')
        expect(control).not_to_have_css('background-color', 'rgba(0, 0, 0, 0)')


def assert_progress_gap(page):
    rail = page.locator('.bpx-player-progress-schedule').first.bounding_box()
    play = page.locator('.bpx-player-ctrl-play').first.bounding_box()
    gap = play['y'] - (rail['y'] + rail['height'])
    assert 0 <= gap <= 9, gap


def assert_comment_decorations(page):
    page.set_content('<html data-bt-hide-comment-decorations><body><div id="commentapp"></div></body></html>')
    page.add_script_tag(path=str(ROOT / 'src/page/comment-decorations.js'))
    page.evaluate(r'''() => {
      const tags = ['bili-comments','bili-comment-thread-renderer','bili-comment-renderer','bili-comment-reply-renderer','bili-comment-user-info','bili-avatar'];
      for (const tag of tags) customElements.define(tag, class extends HTMLElement {
        constructor() { super(); this.attachShadow({mode:'open'}); }
      });
      const add = (parent, tag) => { const host = document.createElement(tag); parent.append(host); return host.shadowRoot; };
      const list = add(document.querySelector('#commentapp'), 'bili-comments');
      const thread = add(list, 'bili-comment-thread-renderer');
      window.addFixtureComment = tag => {
        const comment = add(thread, tag);
        comment.innerHTML = '<div id="user-avatar"></div><div id="ornament">Pendant</div>';
        const user = add(comment, 'bili-comment-user-info');
        user.innerHTML = '<div id="user-name" style="color:#61666d"><a style="color:#fb7299">Username</a></div><span id="user-level">LV6</span><span id="user-medal">Fan badge</span>';
        const avatar = add(comment.querySelector('#user-avatar'), 'bili-avatar');
        requestAnimationFrame(() => {
          const canvas = document.createElement('div');
          canvas.id = 'canvas';
          const layers = [['face','AVATAR_LAYER',{}],['vip','ICON_LAYER',{local:1}],['remote-vip','ICON_LAYER',{placeholder:1}],['verified','ICON_LAYER',{local:3}]].map(([name,tag,image]) => {
            const el = document.createElement('span');
            el.className = 'fixture-' + name;
            el.textContent = name;
            canvas.append(el);
            return {el,payload:{layer_config:{tags:{[tag]:{}}},resource:{res_image:{image_src:image}}}};
          });
          avatar.host.layers = [{layers}];
          avatar.append(canvas);
        });
      };
      window.addFixtureComment('bili-comment-renderer');
    }''')
    page.evaluate("window.addFixtureComment('bili-comment-reply-renderer')")
    for selector in ('.fixture-vip', '.fixture-remote-vip', '#user-level', '#user-medal', '#ornament'):
        items = page.locator(selector)
        expect(items).to_have_count(2)
        for item in items.all():
            expect(item).to_be_hidden()
    expect(page.locator('#user-name a').last).to_have_css('color', 'rgb(97, 102, 109)')
    expect(page.locator('.fixture-face').last).to_be_visible()
    expect(page.locator('.fixture-verified').last).to_be_visible()
    page.evaluate("document.documentElement.removeAttribute('data-bt-hide-comment-decorations')")
    expect(page.locator('.fixture-vip').last).to_be_visible()
    expect(page.locator('#user-level').last).to_be_visible()
    expect(page.locator('#user-name a').last).to_have_css('color', 'rgb(251, 114, 153)')


def assert_control_backgrounds(page):
    mask = page.locator('.bpx-player-control-mask').first
    expect(mask).to_have_css('background-image', 'none')
    expect(mask).to_have_css('background-color', 'rgba(0, 0, 0, 0)')
    for selector in ('.bpx-player-ctrl-play', '.bpx-player-control-bottom-right'):
        assert page.locator(selector).first.evaluate("el=>getComputedStyle(el).backgroundColor!=='rgba(0, 0, 0, 0)'")


def assert_format_controls(page):
    """BPX attaches format buttons after media metadata arrives. Test the SVG slot, not the artwork."""
    player = page.locator('.bpx-player-container').first
    right = player.locator('.bpx-player-control-bottom-right')
    right.evaluate("""el=>{
        el.insertAdjacentHTML('afterbegin', '<div class="bpx-player-ctrl-btn bpx-player-ctrl-dolby" role="button" tabindex="0">'
            + '<div class="bpx-player-ctrl-btn-icon"><span class="bpx-common-svg-icon">'
            + '<svg viewBox="0 0 60 23"><rect width="100%" height="100%" rx="4" fill="white"/></svg></span></div></div>');
        window.formatSwitch = el.firstElementChild;
        window.formatClicks = 0;
        formatSwitch.addEventListener('click',()=>formatClicks++);
    }""")
    for name, intrinsic in [('dolby', 60), ('flac', 99), ('flac-international', 70)]:
        page.evaluate("""([name,width])=>{
            formatSwitch.className='bpx-player-ctrl-btn bpx-player-ctrl-'+name;
            if(name==='flac-international')formatSwitch.classList.add('bpx-player-ctrl-flac');
            formatSwitch.querySelector('svg').setAttribute('viewBox','0 0 '+width+' 23');
        }""", [name, intrinsic])
        switch = right.locator('.bpx-player-ctrl-' + name)
        for screen, width in [('normal', 850), ('wide', 880), ('web', 880), ('full', 880), ('normal', 560), ('normal', 366), ('normal', 296)]:
            player.evaluate("""(el,[mode,w])=>{
                el.dataset.screen=mode;
                el.style.width=w+'px';
                el.style.height=w*9/16+'px';
                el.querySelector('.bpx-player-control-entity').style.display='';
            }""", [screen, width])
            badge = switch.locator('svg').bounding_box()
            hit = switch.bounding_box()
            edge = 19 if width <= 620 else 23
            assert badge['height'] == edge and abs(badge['width'] - intrinsic * edge / 23) < .1, (name, width, badge)
            assert hit['width'] >= badge['width'] and hit['height'] >= 32, (name, hit, badge)
            assert_icon_alignment(page)
            if width <= 366:
                time = player.locator('.bpx-player-ctrl-time').bounding_box()
                assert time['x'] + time['width'] <= hit['x'] and hit['y'] == time['y'], (name, time, hit)
                assert right.bounding_box()['height'] == 32
        switch.click()
        player.locator('.bpx-player-ctrl-full').click(trial=True)
    assert page.evaluate('formatSwitch.isConnected && formatClicks===3')
    page.evaluate("formatSwitch.style.display='none'")
    expect(right.locator('.bpx-player-ctrl-flac')).to_be_hidden()

    # The selected quality and its dropdown use different BPX slots. The
    # dropdown's Dolby Vision label must not inherit the button icon size.
    quality = right.locator('.bpx-player-ctrl-quality')
    quality.evaluate("""el=>{
        el.classList.add('bpx-player-vip-vision-panel','is-open');
        el.querySelector('.bpx-player-ctrl-quality-result').innerHTML =
            '<span class="bpx-player-vip-vision-result-svg" style="display:inline-flex;width:40px;height:22px">'
            + '<svg viewBox="0 0 79 16" style="width:100%;height:100%"></svg></span>';
        el.querySelector('.bpx-player-ctrl-quality-menu').innerHTML =
            '<span class="bpx-common-svg-icon bpx-player-vip-vision-dolby-icon" style="display:inline-flex;width:68px">'
            + '<svg width="79" height="16" viewBox="0 0 79 16"></svg></span>';
    }""")
    for width in (366, 850):
        player.evaluate('(el,w)=>el.style.width=w+"px"', width)
        selected = quality.locator('.bpx-player-vip-vision-result-svg svg').bounding_box()
        menu = quality.locator('.bpx-player-vip-vision-dolby-icon svg').bounding_box()
        assert abs(selected['width'] / selected['height'] - 79 / 16) < .01, selected
        assert quality.bounding_box()['width'] >= selected['width']
        assert (menu['width'], menu['height']) == (79, 16), menu


def offline(playwright, checks):
    css = (ROOT / 'src/styles/core.css').read_text(encoding='utf-8')
    browser = playwright.chromium.launch(executable_path=BROWSER, headless=True)
    page = browser.new_page(viewport={'width':1600,'height':800})
    page.set_content(FIXTURE.replace('__CSS__', css))
    left = page.locator('.bpx-player-control-bottom-left')
    right = page.locator('.bpx-player-control-bottom-right')
    prev = page.locator('.bpx-player-ctrl-prev')
    eplist = page.locator('.bpx-player-ctrl-eplist')
    expect(prev).to_be_hidden()
    assert eplist.evaluate("el=>getComputedStyle(el).visibility==='hidden' && el.getBoundingClientRect().width===0")
    assert_control_shapes(page, 20)
    assert_control_backgrounds(page)
    assert_progress_gap(page)
    assert_icon_alignment(page)
    page.screenshot(path=str(OUTPUT/'fixture.png'))
    page.evaluate('addOptionalControls()')
    subtitle=page.locator('.bpx-player-ctrl-subtitle')
    optional=page.locator('.fixture-optional')
    expect(optional).to_be_hidden()
    optional.evaluate("el=>el.style.display=''")
    for width in (1600, 1100, 950):
        page.set_viewport_size({'width':width,'height':800})
        alignment=page.evaluate('''()=>[...document.querySelectorAll('.bpx-player-control-bottom .bpx-player-ctrl-btn:not(.bpx-player-ctrl-time)')].map(button=>{
          const child=button.firstElementChild,a=button.getBoundingClientRect(),b=child?.getBoundingClientRect(),s=getComputedStyle(button),c=child&&getComputedStyle(child);
          return {control:button.className,visible:s.display!=='none'&&s.visibility!=='hidden'&&a.width>0&&b&&c.display!=='none'&&b.height>0,
            difference:b?Math.abs((a.top+a.height/2)-(b.top+b.height/2)):0};
        }).filter(item=>item.visible)''')
        assert any('bpx-player-ctrl-subtitle' in item['control'] for item in alignment),alignment
        assert any('fixture-optional' in item['control'] for item in alignment),alignment
        assert all(item['difference']<1.1 for item in alignment),(width,alignment)
    badge=subtitle.locator('.bpx-common-svg-icon svg').evaluate("el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})")
    assert badge=={'width':14,'height':12},badge
    for selector in ('.bpx-player-ctrl-subtitle-result','.fixture-optional-label'):
        text_rect=page.locator(selector).evaluate('''el=>{const range=document.createRange();range.selectNodeContents(el);const r=range.getBoundingClientRect();return {height:r.height,parentHeight:el.closest('.bpx-player-ctrl-btn').getBoundingClientRect().height}}''')
        assert text_rect['height']<=text_rect['parentHeight']/1.5,(selector,text_rect)
    for width in (1600, 1100, 950):
        page.set_viewport_size({'width':width,'height':800})
        a, b = left.bounding_box(), right.bounding_box()
        assert a['x'] + a['width'] <= b['x'], (width, a, b)
    page.evaluate("document.documentElement.classList.add('bt-glass-mode')")
    assert_control_backgrounds(page)
    page.locator('.bpx-player-ctrl-play').click()
    page.locator('.bpx-player-ctrl-volume').click()
    expect(page.locator('.bpx-player-ctrl-volume-icon')).to_be_hidden()
    muted=page.locator('.bpx-player-ctrl-muted-icon')
    expect(muted).to_be_visible()
    muted_alignment=muted.evaluate("el=>{const a=el.getBoundingClientRect(),b=el.parentElement.getBoundingClientRect();return Math.abs((a.top+a.height/2)-(b.top+b.height/2))}")
    assert muted_alignment<1.1,muted_alignment
    page.locator('.bpx-player-ctrl-volume').click()
    expect(muted).to_be_hidden()
    assert page.evaluate('fixtureEvents.play===1 && fixtureEvents.volume===2 && fixtureNodes.play===document.querySelector(".bpx-player-ctrl-play")')
    page.locator('.bpx-player-ctrl-time').click()
    expect(page.locator('.bpx-player-ctrl-time-seek')).to_be_focused()
    page.locator('.bpx-player-ctrl-quality').click()
    expect(page.locator('.bpx-player-ctrl-quality-menu-wrap')).to_be_visible()
    page.locator('.bpx-player-ctrl-quality-menu button').click()
    page.locator('.bpx-player-ctrl-setting').click()
    page.locator('.bpx-player-ctrl-setting-menu input').check()
    assert page.locator('.bpx-player-ctrl-setting-menu input').is_checked()
    assert page.locator('.bpx-player-ctrl-setting-menu').evaluate("el=>getComputedStyle(el).borderRadius==='12px'")
    subtitle.click()
    expect(subtitle.locator('.bpx-player-ctrl-subtitle-menu')).to_be_visible()
    assert subtitle.locator('.bpx-player-ctrl-subtitle-menu').evaluate("el=>getComputedStyle(el).borderRadius==='12px'")
    subtitle.get_by_role('button',name='中文字幕').click()
    optional.click()
    assert page.evaluate('fixtureEvents.subtitle===1 && fixtureEvents.subtitleOption===1 && fixtureEvents.optional===1')
    page.set_viewport_size({'width':1600,'height':800})
    page.locator('.bpx-player-container').evaluate("el=>el.classList.add('bpx-player-pc-app')")
    assert eplist.evaluate("el=>getComputedStyle(el).visibility==='visible' && el.getBoundingClientRect().width===36")
    player = page.locator('.bpx-player-container')
    bottom = page.locator('.bpx-player-control-bottom')
    for mode in ('wide', 'web', 'full', 'normal'):
        player.evaluate('(el, mode) => { el.dataset.screen = mode }', mode)
        assert bottom.evaluate("el=>getComputedStyle(el,'::before').backdropFilter==='none'"), mode
        assert_control_backgrounds(page)
        assert_progress_gap(page)
    player.evaluate("el=>{el.dataset.ctrlHidden='true'}")
    assert bottom.evaluate("el=>getComputedStyle(el,'::before').backdropFilter==='none'")
    player.evaluate("el=>{el.dataset.screen='mini'}")
    expect(right).to_be_hidden()

    page.reload()
    page.set_content(FIXTURE.replace('__CSS__', css))
    page.set_viewport_size({'width':960,'height':800})
    page.evaluate('addOptionalControls()')
    player.evaluate('''el=>{
        el.style.width='450px';
        el.querySelector('.bpx-player-control-entity').style.display='none';
        for(const btn of el.querySelectorAll('.bpx-player-ctrl-quality,.bpx-player-ctrl-subtitle,.fixture-optional')) btn.dataset.controlCollapsed='true';
    }''')
    for control in ('play', 'quality', 'subtitle', 'setting', 'volume', 'wide', 'web', 'full'):
        page.locator(f'.bpx-player-ctrl-{control}').click(trial=True)
    assert_icon_alignment(page)
    expect(optional).to_be_hidden()
    left_box, right_box = left.bounding_box(), right.bounding_box()
    assert left_box['y'] + left_box['height'] <= right_box['y'], (left_box, right_box)
    assert_progress_gap(page)
    assert_control_shapes(page, 16)
    player.evaluate("el=>{el.dataset.ctrlHidden='true'}")
    expect(right).to_be_hidden()
    checks.append('Desktop and compact controls, native menus and modes keep local button backgrounds with a clear bottom mask')

    # The site can hide the whole row at widths just above the old 520px cutoff.
    for width in (523, 562):
        player.evaluate("(el, w)=>{el.style.width=w+'px';el.dataset.ctrlHidden='false'}", width)
        expect(right).to_be_visible()
        page.locator('.bpx-player-ctrl-full').click(trial=True)
        player.evaluate("el=>el.dataset.ctrlHidden='true'")
        expect(right).to_be_hidden()
    player.evaluate("""el=>{
        el.dataset.ctrlHidden='false';
        el.style.width='296px';
        el.style.height='166.5px';
        el.querySelector('.bpx-player-ctrl-quality-result-name').textContent='自动';
        el.querySelector('.bpx-player-ctrl-time-label').textContent='01:23:45 / 10:59:59';
        const pip=document.createElement('div');
        pip.className='bpx-player-ctrl-btn bpx-player-ctrl-pip';
        el.querySelector('.bpx-player-ctrl-wide').before(pip);
    }""")
    label = page.locator('.bpx-player-ctrl-time-label')
    assert label.evaluate("""el=>{
        const range=document.createRange(),button=el.parentElement.getBoundingClientRect();
        range.selectNodeContents(el);
        const r=range.getBoundingClientRect();
        return r.left>=button.left && r.right<=button.right;
    }""")
    assert right.bounding_box()['height'] == 32
    page.locator('.bpx-player-ctrl-full').click(trial=True)
    checks.append('Requested controls stay visible at intermediate widths. Long durations and a nine-action row fit a 320px window')
    assert_format_controls(page)
    checks.append('Dolby and Hi-Res labels retain their aspect ratios, clickable areas and native visibility in windowed and fullscreen modes')
    assert_comment_decorations(page)
    checks.append('Comment and reply decorations toggle while avatars and verification stay visible')
    browser.close()


def reveal_controls(page):
    close_login = page.locator('.bili-mini-mask .bili-mini-close-icon').first
    if close_login.is_visible():
        close_login.click()
        expect(page.locator('.bili-mini-mask')).to_be_hidden()
    page.mouse.move(2, 2)
    page.locator('.bpx-player-video-area').first.hover(position={'x':100,'y':32})
    expect(page.locator('.bpx-player-control-bottom').first).to_be_visible()


def compact_live(page, checks):
    player = page.locator('.bpx-player-container').first
    video_area = player.locator('.bpx-player-video-area').first
    for width in (960, 768):
        page.set_viewport_size({'width':width, 'height':844})
        page.evaluate('window.scrollTo(0,0)')
        reveal_controls(page)
        assert_progress_gap(page)
        for control in ('play','quality','playbackrate','subtitle','volume','setting','pip','wide','web','full'):
            player.locator(f'.bpx-player-ctrl-{control}').first.click(trial=True)
        reveal_controls(page)
        progress = player.locator('.bpx-player-progress-area').first
        rail = progress.bounding_box()
        before = page.locator('video').first.evaluate('video=>video.currentTime')
        progress.click(position={'x':rail['width'] * (0.25 if width == 960 else 0.5),'y':rail['height'] / 2})
        page.wait_for_function('before=>Math.abs(document.querySelector("video").currentTime - before) > 10', arg=before)
        player.locator('.bpx-player-ctrl-quality').first.hover()
        quality = player.locator('.bpx-player-ctrl-quality-menu').first
        expect(quality).to_be_visible()
        frame, menu = video_area.bounding_box(), quality.bounding_box()
        assert frame['x'] <= menu['x'] and menu['x'] + menu['width'] <= frame['x'] + frame['width'], (width, frame, menu)
        assert frame['y'] <= menu['y'] and menu['y'] + menu['height'] <= frame['y'] + frame['height'], (width, frame, menu)
        quality.locator('.bpx-player-ctrl-quality-menu-item').last.click(trial=True)

        for button, mode in [('wide','wide'),('web','web'),('full','full')]:
            page.bring_to_front()
            reveal_controls(page)
            control = player.locator(f'.bpx-player-ctrl-{button}').first
            control.click()
            expect(player).to_have_attribute('data-screen', mode)
            if mode == 'full':
                assert page.evaluate('!!document.fullscreenElement')
            if mode in ('web','full'):
                expect(page.locator('#bilitube-watch-layer')).to_be_hidden()
                reveal_controls(page)
                assert_control_backgrounds(page)
                assert_progress_gap(page)
                player.locator('.bpx-player-control-bottom-center .bpx-player-dm-switch').first.click(trial=True)
            reveal_controls(page)
            control.click()
            expect(player).to_have_attribute('data-screen', 'normal')
            expect(page.locator('#bilitube-watch-layer')).to_be_visible()
        if width == 960:
            reveal_controls(page)
            page.screenshot(path=str(OUTPUT/'live-compact.png'))
        page.evaluate('window.scrollTo(0, Math.max(innerHeight, 1000))')
        expect(player).to_have_attribute('data-screen', 'mini')
        box = player.bounding_box()
        assert box['x'] >= 0 and box['x'] + box['width'] <= width, (width, box)
        player.locator('.bpx-player-mini-close').click(trial=True)
        page.evaluate('window.scrollTo(0,0)')
        expect(player).to_have_attribute('data-screen', 'normal')
    checks.append('768px and 960px PC windows: seek, native control menus, wide, web fullscreen, fullscreen and floating miniplayer. The PiP button remains clickable')


def toolbar_preferences_live(page, checks):
    page.set_viewport_size({'width':1440, 'height':900})
    toolbar = page.locator('#arc_toolbar_report')
    actions = ('like', 'coin', 'fav', 'share')
    counts = {action: toolbar.locator(f'.video-{action} > .video-{action}-info') for action in actions}
    context = page.context
    worker = next((item for item in context.service_workers if item.url.endswith('/src/background.js')), None)
    if worker is None:
        worker = context.wait_for_event('serviceworker', predicate=lambda item: item.url.endswith('/src/background.js'), timeout=15000)
    options = context.new_page()
    options_url = worker.url.removesuffix('/src/background.js') + '/src/options/options.html#playback'
    try:
        options.goto(options_url, wait_until='domcontentloaded')
        preference = options.locator('#watchActionCounts')
        expect(preference).to_have_value('all')
        html = page.locator('html')
        expect(html).to_have_attribute('data-bt-watch-action-counts', 'all')
        for mode, visible in [('likes', ('like',)), ('hidden', ()), ('all', actions)]:
            preference.select_option(mode)
            expect(html).to_have_attribute('data-bt-watch-action-counts', mode)
            for action, count in counts.items():
                expect(count).to_have_css('clip-path', 'none' if action in visible else 'inset(50%)')
                if action in visible:
                    expect(count).not_to_have_css('width', '0px')
            page.bring_to_front()
            page.mouse.move(0, 0)
            if mode == 'likes':
                toolbar.screenshot(path=str(OUTPUT/'toolbar-actions-likes.png'))
            if mode == 'hidden':
                for action in actions:
                    button = toolbar.locator(f'.video-{action}')
                    box = button.bounding_box()
                    assert abs(box['width'] - box['height']) < 1, (action, box)
        # Leave the count-free style in place for the native hit-testing below.
        preference.select_option('hidden')
        expect(html).to_have_attribute('data-bt-watch-action-counts', 'hidden')
        options.reload(wait_until='domcontentloaded')
        expect(preference).to_have_value('hidden')
    finally:
        options.close()
        page.bring_to_front()
    checks.append('Watch settings live-update all three count modes, shrink hidden actions to icon buttons and persist on reload')


def toolbar_live(page, checks):
    toolbar = page.locator('#arc_toolbar_report')
    login = page.locator('.bili-mini-mask')
    for width in (1440, 768):
        page.set_viewport_size({'width':width, 'height':900})
        for action in ('like','coin','fav','triple'):
            control = toolbar.locator(f'.video-{"like" if action == "triple" else action}').first
            control.scroll_into_view_if_needed()
            if action == 'triple':
                control.hover()
                page.mouse.down()
                try:
                    # A real press reaches Bilibili's hold action before mouseup.
                    expect(login).to_be_visible(timeout=3500)
                finally:
                    page.mouse.up()
            else:
                control.click()
                expect(login).to_be_visible()
            close = login.locator('.bili-mini-close-icon')
            close.click()
            expect(login).to_be_hidden()
        share = toolbar.locator('.video-share').first
        share.hover()
        popover = page.locator('.video-share-popover[aria-hidden="false"]').first
        expect(popover).to_be_visible()
        box = popover.bounding_box()
        assert box['x'] >= 0 and box['x'] + box['width'] <= width, (width, box)
        page.mouse.move(0, 0)
        expect(popover).to_be_hidden()
    checks.append('Real Bilibili toolbar at 1440px and 768px: short like, coin, favorite and held like reach the logged-out gate. Native share opens within the viewport')


def hover_after_optional_login_prompt(page, control):
    try:
        control.hover(timeout=2500)
    except PlaywrightTimeoutError:
        prompt = page.locator('.bili-mini-mask:visible').first
        if not prompt.is_visible():
            raise
        prompt.locator('.bili-mini-close-icon').click()
        expect(prompt).to_be_hidden()
        control.hover()


def live(playwright, checks):
    with tempfile.TemporaryDirectory(prefix='bilitube-watch-controls-') as profile, ExitStack() as cleanup:
        context = playwright.chromium.launch_persistent_context(
            profile, executable_path=BROWSER, headless=True, viewport={'width':1600,'height':1000},
            args=[f'--disable-extensions-except={ROOT}',f'--load-extension={ROOT}','--enable-extensions'],
            ignore_default_args=['--disable-extensions','--disable-component-extensions-with-background-pages'])
        cleanup.callback(context.close)
        page = context.pages[0] if context.pages else context.new_page()
        page.bring_to_front()
        page.set_default_timeout(8000)
        page.goto('https://www.bilibili.com/video/BV1eKem6VErq',wait_until='domcontentloaded',timeout=30000)
        page.wait_for_selector('.bt-native-watch-player-host .bpx-player-control-bottom-right .bpx-player-ctrl-btn',state='attached',timeout=30000)
        page.wait_for_function("document.querySelector('video') && document.querySelector('video').readyState >= 2",timeout=30000)
        reveal_controls(page)
        page.wait_for_function("document.documentElement.classList.contains('bt-watch-ready')")
        video = page.locator('video').first
        play = page.locator('.bpx-player-ctrl-play').first
        assert_control_shapes(page, 20)
        assert_control_backgrounds(page)
        time_alignment=page.locator('.bpx-player-ctrl-time').first.evaluate('''el=>{
          const a=el.getBoundingClientRect(),label=el.querySelector('.bpx-player-ctrl-time-label'),range=document.createRange();
          range.selectNodeContents(label);const b=range.getBoundingClientRect();
          return {horizontal:Math.abs((a.left+a.width/2)-(b.left+b.width/2)),vertical:Math.abs((a.top+a.height/2)-(b.top+b.height/2))};
        }''')
        assert time_alignment['horizontal']<1.5 and time_alignment['vertical']<3,time_alignment
        paused = video.evaluate('v=>v.paused')
        play.click()
        page.wait_for_function('before=>document.querySelector("video").paused!==before', arg=paused)
        play.click()
        page.wait_for_function('before=>document.querySelector("video").paused===before', arg=paused)
        volume = page.locator('.bpx-player-ctrl-volume').first
        initial_volume = video.evaluate('v=>v.volume')
        volume.click()
        page.wait_for_function('before=>document.querySelector("video").volume!==before', arg=initial_volume)
        volume.click()
        page.locator('.bpx-player-ctrl-time').first.click()
        expect(page.locator('.bpx-player-ctrl-time-seek').first).to_be_focused()
        edit_alignment=page.locator('.bpx-player-ctrl-time').first.evaluate('''el=>{
          const a=el.getBoundingClientRect(),b=el.querySelector('.bpx-player-ctrl-time-seek').getBoundingClientRect();
          return {horizontal:Math.abs((a.left+a.width/2)-(b.left+b.width/2)),vertical:Math.abs((a.top+a.height/2)-(b.top+b.height/2))};
        }''')
        assert edit_alignment['horizontal']<1.5 and edit_alignment['vertical']<1.5,edit_alignment
        page.keyboard.press('Escape')
        page.locator('.bpx-player-ctrl-quality').first.hover()
        expect(page.locator('.bpx-player-ctrl-quality-menu').first).to_be_visible()
        page.locator('.bpx-player-ctrl-setting').first.hover()
        expect(page.locator('.bpx-player-ctrl-setting-menu').first).to_be_visible()
        alignment=page.evaluate('''()=>[...document.querySelectorAll('.bpx-player-control-bottom .bpx-player-ctrl-btn > .bpx-player-ctrl-btn-icon')].map(icon=>{
          const parent=icon.parentElement,a=icon.getBoundingClientRect(),b=parent.getBoundingClientRect(),s=getComputedStyle(icon);
          return {visible:s.display!=='none'&&s.visibility!=='hidden'&&a.height>0,difference:Math.abs((a.top+a.height/2)-(b.top+b.height/2))};
        }).filter(item=>item.visible)''')
        assert alignment and all(item['difference']<1.1 for item in alignment), alignment
        assert play.evaluate("el=>getComputedStyle(el).backgroundColor!=='rgba(0, 0, 0, 0)'")
        assert_icon_alignment(page)
        toggle = page.locator('.bpx-player-ctrl-setting-loop input').first
        before = toggle.is_checked()
        page.locator('.bpx-player-ctrl-setting-loop .bui-switch-label').first.click()
        assert toggle.is_checked() != before
        page.screenshot(path=str(OUTPUT/'live-setting.png'))
        assert page.locator('.bpx-player-ctrl-eplist').first.evaluate("el=>getComputedStyle(el).visibility!=='hidden' || el.getBoundingClientRect().width===0")
        for width in (1600,1100,950):
            page.set_viewport_size({'width':width,'height':1000})
            page.wait_for_timeout(250)
            positions=page.evaluate('''()=>{const l=document.querySelector('.bpx-player-control-bottom-left').getBoundingClientRect(),r=document.querySelector('.bpx-player-control-bottom-right').getBoundingClientRect();return {left:l.right,right:r.left}}''')
            assert positions['left']<=positions['right'], (width,positions)
        page.set_viewport_size({'width':1600,'height':1000})
        for button,mode in [('.bpx-player-ctrl-wide','bt-player-wide'),('.bpx-player-ctrl-web','bt-player-web-fullscreen')]:
            reveal_controls(page)
            page.locator(button).first.click()
            page.wait_for_function('mode=>document.documentElement.classList.contains(mode)', arg=mode)
            reveal_controls(page)
            assert_control_backgrounds(page)
            page.locator(button).first.click()
            page.wait_for_function('mode=>!document.documentElement.classList.contains(mode)', arg=mode)
        checks.append('Public video in an isolated, logged-out browser: play/pause, volume, time entry, quality menu, settings switch, desktop sizing, wide and web fullscreen')

        # This public video exposes BPX's subtitle control. Its primary content
        # is a nested result wrapper, unlike the ordinary direct icon buttons.
        page.goto('https://www.bilibili.com/video/BV1NS4t6oEXQ/',wait_until='domcontentloaded',timeout=30000)
        page.wait_for_selector('.bpx-player-ctrl-subtitle-result-wrap',state='attached',timeout=30000)
        page.wait_for_function("document.documentElement.classList.contains('bt-watch-ready')")
        reveal_controls(page)
        subtitle=page.locator('.bpx-player-ctrl-subtitle').first
        expect(subtitle).to_be_visible()
        for width in (1600,1100,950):
            page.set_viewport_size({'width':width,'height':1000})
            page.wait_for_timeout(250)
            alignment=page.evaluate('''()=>[...document.querySelectorAll('.bpx-player-control-bottom .bpx-player-ctrl-btn:not(.bpx-player-ctrl-time)')].map(button=>{
              const a=button.getBoundingClientRect(),s=getComputedStyle(button),group=button.parentElement.getBoundingClientRect();
              const child=[...button.children].find(el=>{const c=getComputedStyle(el),r=el.getBoundingClientRect();return c.display!=='none'&&c.visibility!=='hidden'&&c.opacity!=='0'&&!['absolute','fixed'].includes(c.position)&&r.height>0});
              const b=child?.getBoundingClientRect();
              return {control:button.className,visible:s.display!=='none'&&s.visibility!=='hidden'&&a.width>0&&Boolean(b),
                difference:b?Math.abs((a.top+a.height/2)-(b.top+b.height/2)):0,groupDifference:Math.abs((a.top+a.height/2)-(group.top+group.height/2))};
            }).filter(item=>item.visible)''')
            assert any('bpx-player-ctrl-subtitle' in item['control'] for item in alignment),(width,alignment)
            assert all(item['difference']<1.1 and item['groupDifference']<1.1 for item in alignment),(width,alignment)
            time_alignment=page.locator('.bpx-player-ctrl-time').first.evaluate('''el=>{const a=el.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(el.querySelector('.bpx-player-ctrl-time-label'));const b=range.getBoundingClientRect();return {horizontal:Math.abs((a.left+a.width/2)-(b.left+b.width/2)),vertical:Math.abs((a.top+a.height/2)-(b.top+b.height/2))}}''')
            assert time_alignment['horizontal']<1.5 and time_alignment['vertical']<3,(width,time_alignment)
        page.set_viewport_size({'width':1600,'height':1000})
        hover_after_optional_login_prompt(page, subtitle)
        menu=subtitle.locator('.bpx-player-ctrl-subtitle-menu').first
        expect(menu).to_be_visible()
        assert menu.evaluate("el=>getComputedStyle(el).borderRadius==='12px'")
        page.screenshot(path=str(OUTPUT/'live-subtitle.png'))
        menu.get_by_text('字幕设置',exact=True).first.click()
        expect(menu.locator('.bui-panel-item-active .bpx-player-ctrl-subtitle-menu-right')).to_be_visible()
        checks.append('Actual subtitle control and every visible native control are centered at desktop widths; the native subtitle settings panel opens')
        page.reload(wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('video')?.readyState >= 2",timeout=30000)
        compact_live(page, checks)
        toolbar_preferences_live(page, checks)
        toolbar_live(page, checks)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--live',action='store_true')
    args = parser.parse_args()
    OUTPUT.mkdir(parents=True,exist_ok=True)
    checks = []
    with sync_playwright() as playwright:
        offline(playwright, checks)
        if args.live:
            live(playwright, checks)
    report = {'checks':checks,'live_account':'temporary logged-out profile' if args.live else 'not run'}
    (OUTPUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__ == '__main__':
    main()

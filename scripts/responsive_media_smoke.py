"""Check real viewport layout, cover selection and reconciliation in Chromium."""
from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_BROWSER = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
RENDER = r"""() => {
  const href = 'https://www.bilibili.com/';
  const videos = Array.from({length:30},(_,i)=>({
    kind:'video', bvid:`BVfixture${i}`, title:`Video ${i}`,
    href:`${href}video/BVfixture${i}`, thumbnail:`https://i0.hdslb.com/fixture/${i}.jpg`,
  }));
  const shell = BiliTubeShell.createController(document);
  const data = {href, route:'home', category:'all', videos, hasMore:false};
  shell.ensure(data,{toggleSidebar:()=>shell.toggleSidebar()});
  shell.render('home',data);
  window.fixture = {shell,data};
}"""


def expect_home_blocks(page, columns, counts):
    page.wait_for_function("""({columns, counts}) => {
      const grids = [...document.querySelectorAll('#bilitube-outlet > .bt-home-grid')];
      return grids.length === counts.length && grids.every((grid, index) =>
        grid.childElementCount === counts[index] && getComputedStyle(grid).gridTemplateColumns.split(' ').length === columns);
    }""", arg={'columns': columns, 'counts': counts})


def check_home_shelves(page):
    page.set_viewport_size({'width': 1780, 'height': 1000})
    page.evaluate("""() => {
      const {shell, data} = fixture;
      shell.setCollapsed(false, {instant:true});
      fixture.withShelves = {...data, hasMore:true, shelves:[
        {title:'Following', items:data.videos.slice(0, 12)},
        {title:'Popular', items:data.videos.slice(12, 24)},
      ]};
      shell.render('home', fixture.withShelves);
    }""")
    expect_home_blocks(page, 3, [9, 9, 12])
    cover = page.locator('.bt-home-grid .bt-thumb').first.bounding_box()
    shelf_cover = page.locator('.bt-home-shelf-row .bt-thumb').first.bounding_box()
    assert cover['width'] >= 470 and abs(cover['width'] - shelf_cover['width']) < 1, (cover, shelf_cover)
    page.evaluate("""() => {
      fixture.card = document.querySelector('.bt-home-grid').children[8];
      fixture.cover = fixture.card.querySelector('img');
      fixture.card.querySelector('.bt-card-title').focus({preventScroll:true});
    }""")
    for width, columns, counts in [(1200, 2, [8, 8, 14]), (390, 1, [8, 8, 14]), (1366, 2, [8, 8, 14])]:
        page.set_viewport_size({'width': width, 'height': 1000})
        expect_home_blocks(page, columns, counts)
        assert page.evaluate("""() => {
          const cards = [...document.querySelectorAll('.bt-home-grid > article')];
          return cards.length === fixture.data.videos.length && cards[8] === fixture.card &&
            fixture.card.querySelector('img') === fixture.cover && fixture.card.contains(document.activeElement) &&
            cards.every((card, index) => card.__btCardKey === fixture.data.videos[index].bvid);
        }"""), (width, counts)
    page.evaluate("fixture.shell.setCollapsed(true, {instant:true})")
    expect_home_blocks(page, 3, [9, 9, 12])

    # If there is no tail yet, pagination must still place the remainder below the shelves.
    page.evaluate("""() => {
      fixture.shell.render('home', {...fixture.withShelves, videos:fixture.data.videos.slice(0, 9)});
      fixture.shell.setLoading();
    }""")
    expect_home_blocks(page, 3, [9])
    page.set_viewport_size({'width': 1000, 'height': 1000})
    expect_home_blocks(page, 2, [8, 1])
    assert page.locator('[data-bt-feed]').get_attribute('data-bt-loading') == 'true'
    page.set_viewport_size({'width': 1366, 'height': 1000})
    expect_home_blocks(page, 3, [9])
    page.evaluate("""fixture.shell.render('home', {
      ...fixture.withShelves, videos:fixture.data.videos.slice(0, 11), append:true,
    })""")
    expect_home_blocks(page, 3, [9, 2])
    assert page.locator('#bilitube-outlet > .bt-home-shelf + .bt-home-grid').count() == 1
    page.evaluate("fixture.shell.render('home', {...fixture.withShelves, append:true})")
    expect_home_blocks(page, 3, [9, 9, 12])
    page.evaluate("fixture.shell.render('home', {...fixture.withShelves, shelves:[]})")
    expect_home_blocks(page, 3, [30])


def check_drawer_resize(page):
    page.set_viewport_size({'width': 1000, 'height': 850})
    menu = page.locator('.bt-topbar-left button').first
    menu.click()
    drawer = page.locator('.bt-sidebar-drawer-backdrop')
    assert drawer.get_attribute('aria-hidden') == 'false'
    page.set_viewport_size({'width': 1366, 'height': 850})
    page.wait_for_function("document.querySelector('.bt-sidebar-drawer-backdrop').getAttribute('aria-hidden') === 'true'")
    assert menu.evaluate('button => button === document.activeElement')
    sidebar = page.locator('.bt-body > .bt-sidebar')
    assert sidebar.is_visible()
    was_collapsed = sidebar.evaluate("node => node.classList.contains('is-collapsed')")
    menu.click()
    assert sidebar.evaluate("node => node.classList.contains('is-collapsed')") != was_collapsed


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', default=os.environ.get('BROWSER_EXECUTABLE', DEFAULT_BROWSER))
    parser.add_argument('--source-dir', type=Path, default=ROOT)
    parser.add_argument('--measure-only', action='store_true')
    parser.add_argument('--output', type=Path, default=ROOT / 'output/responsive-media/report.json')
    args = parser.parse_args()
    source = args.source_dir.resolve()
    css = (source / 'src/styles/core.css').read_text(encoding='utf-8')
    scripts = '\n;\n'.join((source / f'src/core/{name}.js').read_text(encoding='utf-8') for name in ('ui','reconcile','shell'))
    results = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.browser, headless=True)
        for width, scale in [(1536,1),(1536,2),(320,1)]:
            requests = []
            page = browser.new_page(viewport={'width':width, 'height':850}, device_scale_factor=scale, reduced_motion='reduce')

            def artwork(route):
                path = urlsplit(route.request.url).path
                requests.append(path)
                variant = re.search(r'@(\d+)w_(\d+)h', path)
                if variant and 'new-cover' in path:
                    route.fulfill(status=404, body='missing variant')
                    return
                w, h = variant.groups() if variant else (640, 360)
                route.fulfill(content_type='image/svg+xml', body=f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}"><rect width="100%" height="100%" fill="teal"/></svg>')

            page.route('https://i0.hdslb.com/fixture/**', artwork)
            page.set_content(f'<!doctype html><style>body{{margin:0}}{css}</style><body></body>')
            page.add_script_tag(content=scripts)
            page.evaluate(RENDER)
            image = page.locator('.bt-video-card img.bt-thumb-image').nth(4)
            image.scroll_into_view_if_needed()
            page.wait_for_function("document.querySelectorAll('.bt-thumb-image')[4].naturalWidth > 0")
            initial = image.evaluate('img=>({url:img.currentSrc, width:img.clientWidth})')
            metrics = page.evaluate("""() => ({
              eager:document.querySelectorAll('.bt-thumb-image[loading=eager]').length,
              columns:getComputedStyle(document.querySelector('.bt-video-grid')).gridTemplateColumns.split(' ').length,
              overflow:document.documentElement.scrollWidth-innerWidth,
            })""")
            result = {'viewport':width,'scale':scale,'initial':initial,**metrics}
            if width == 1536 and scale == 1:
                page.evaluate("""() => {
                  window.initialImage=document.querySelectorAll('.bt-thumb-image')[4];
                  const {shell,data}=fixture;
                  shell.setCollapsed(true,{instant:true});
                  shell.render('home',data);
                }""")
                result['collapsedColumns'] = page.locator('.bt-video-grid').first.evaluate("grid=>getComputedStyle(grid).gridTemplateColumns.split(' ').length")
                result['sameImage'] = image.evaluate('img=>img===initialImage')
                result['collapsedWidth'] = image.evaluate('img=>img.clientWidth')
                page.evaluate("""() => {
                  const {shell,data}=fixture;
                  const videos=data.videos.map((item,i)=>i===4?{...item,thumbnail:'https://i0.hdslb.com/fixture/new-cover.jpg'}:item);
                  shell.render('home',{...data,videos});
                }""")
                image.scroll_into_view_if_needed()
                if args.measure_only:
                    page.wait_for_load_state('networkidle')
                else:
                    page.wait_for_function("""() => {
                      const img=document.querySelectorAll('.bt-thumb-image')[4];
                      return img.currentSrc.endsWith('/new-cover.jpg') && img.naturalWidth > 0;
                    }""")
                result['fallback'] = image.evaluate('img=>({url:img.currentSrc, loaded:img.naturalWidth>0, settled:img.parentElement.classList.contains("is-image-loaded")})')
                result['fallbackRequests'] = [path for path in requests if 'new-cover' in path]
                if not args.measure_only:
                    assert result['collapsedColumns'] == result['columns'] == 3, result
                    assert result['collapsedWidth'] > initial['width'], result
                    assert result['sameImage'], result
                    assert result['fallback']['url'].endswith('/new-cover.jpg'), result
                    assert result['fallback']['loaded'] and result['fallback']['settled'], result
                    assert len(result['fallbackRequests']) == 2, result
                    check_home_shelves(page)
                    result['homeShelfReflow'] = True
                    check_drawer_resize(page)
                    result['drawerClosesOnWideLayout'] = True
            if not args.measure_only:
                expected = 320 if width == 320 else 960 if scale == 2 else 480
                assert f'@{expected}w_' in initial['url'], result
                assert metrics['eager'] == 4 and metrics['overflow'] <= 1, result
            results.append(result)
            page.close()
        report = {'browser':browser.version, 'results':results}
        browser.close()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__ == '__main__':
    main()

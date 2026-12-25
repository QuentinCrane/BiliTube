"""Offline browser regression for BiliTube's production tree renderer.
Run: python scripts/test_comment_tree.py --browser "path/to/msedge" [--output folder]
The fixture contains invented comments and needs no network or account.
"""
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ap=argparse.ArgumentParser();ap.add_argument('--browser');ap.add_argument('--output',type=Path);ap.add_argument('--fixture',type=Path);args=ap.parse_args()
repo=Path(__file__).resolve().parents[1];fixture=args.fixture or repo/'tests/fixtures/comment-tree.html'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=args.browser,headless=True)
 p=b.new_page(locale='zh-CN',viewport={'width':850,'height':820}); p.set_default_timeout(5500)
 p.route('http**/*',lambda r:r.abort())
 p.goto(fixture.resolve().as_uri());but=p.locator('.bt-branches button');rw=lambda k:p.locator('[data-key="'+k+'"]')
 style=p.locator('#style');expect(style).to_have_value('youtube')
 bar=p.locator('.bt-thread-toggle');expect(bar).to_have_attribute('aria-expanded','true');expect(but).to_have_count(0)
 assert rw('101').bounding_box()['x'] < rw('102').bounding_box()['x'] < rw('103').bounding_box()['x']
 assert rw('104').bounding_box()['y'] > rw('103').bounding_box()['y']
 if args.output:
  args.output.mkdir(parents=True,exist_ok=True);p.locator('main').screenshot(path=args.output/'youtube-default.png')
 bar.click();expect(rw('101')).to_be_hidden();expect(bar).to_have_attribute('aria-expanded','false');bar.click();expect(rw('101')).to_be_visible()
 style.select_option('bewly')
 expect(bar).to_have_count(0)

 expect(but).to_have_count(3);top=but.nth(0);branch=but.nth(1);deep=but.nth(2)
 def visible(k):return rw(k).is_visible()
 defaultOrder=['101','104','102','103']; readOrder=lambda:p.locator('bili-comment-reply-renderer').evaluate_all("es=>es.map(e=>e.dataset.key)")
 assert readOrder()==defaultOrder
 pos=lambda k:rw(k).bounding_box();assert pos('101')['x']<pos('102')['x']<pos('103')['x']; assert pos('101')['y']<pos('102')['y']<pos('103')['y']<pos('104')['y']
 assert p.locator('.bt-branches i.elbow').count()==4
 if args.output:
  args.output.mkdir(parents=True,exist_ok=True);p.locator('main').screenshot(path=args.output/'bewly-open.png')
 deep.focus();p.keyboard.press('Space');expect(rw('103')).to_be_hidden();assert visible('102') and visible('104')
 branch.click();expect(rw('102')).to_be_hidden();assert visible('101') and visible('104')
 if args.output:p.locator('main').screenshot(path=args.output/'bewly-folded.png')
 top.click();expect(rw('101')).to_be_hidden();expect(p.locator('#more')).to_be_hidden();top.press('Enter');expect(rw('101')).to_be_visible();assert not visible('102')
 branch.click();expect(rw('102')).to_be_visible();assert not visible('103');deep.click();expect(rw('103')).to_be_visible()
 rw('104').get_by_role('button',name='回复').click();expect(rw('104')).to_have_attribute('data-last-action','回复')
 p.locator('#more').click();expect(rw('105')).to_be_visible();expect(but).to_have_count(4);assert pos('105')['x']>pos('104')['x']
 p.evaluate("add('106','not-on-this-page','舟','没有加载父回复。','#887057')");expect(rw('106')).to_have_attribute('data-bt-reply','');assert pos('106')['x']==pos('101')['x']
 p.locator('#mode').uncheck();expect(but).to_have_count(0);expect(p.locator('[data-bt-reply]')).to_have_count(0);assert readOrder()[:4]==defaultOrder;assert pos('102')['x']==pos('101')['x'] and pos('104')['y']<pos('102')['y']
 p.locator('#mode').check();expect(but).to_have_count(4);p.set_viewport_size({'width':390,'height':844});expect(rw('105')).to_be_visible();assert p.evaluate('document.body.scrollWidth <= innerWidth')
 branch.click();expect(rw('102')).to_be_hidden();assert visible('104')
 # Alternate between the same people and interleave an unrelated reply.
 # The parent ID, not the username or the previous row, determines each edge.
 branch.click()
 style.select_option('youtube')
 p.evaluate("""() => {
   add('107','103','阿澈','继续讨论。','#93804e')
   add('108','107','小林','再回一次。','#6c8b60')
   const row = rows.querySelector('[data-key="108"]')
   const rich = mk(row.shadowRoot.querySelector('article p'), 'bili-rich-text')
   rich.attachShadow({mode:'open'}).innerHTML =
     '<p id="contents"><span>回复 </span><a data-type="mention">@阿澈</a><span> :正文里还有 </span><a data-type="mention">@小林</a></p>'
 }""")
 mention=rw('108').locator('[data-type=mention]')
 expect(mention.first).to_be_hidden()
 expect(mention.last).to_be_visible()
 assert pos('103')['x'] < pos('107')['x'] < pos('108')['x']
 assert pos('108')['y'] < pos('104')['y']
 p.locator('#mode').uncheck()
 expect(mention.first).to_be_visible()
 expect(rw('108').locator('#contents')).to_have_text('回复 @阿澈 :正文里还有 @小林')
 b.close();print('PASS: relation/order, curves, nested+root folds/restoration, keyboard, native action, pagination, orphan, opt-out cleanup, narrow viewport')

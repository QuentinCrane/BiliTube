// Model the native renderer after the user expands a thread. The extension
// must fetch missing pages through a separate instance, never replace page one.
if (new URLSearchParams(location.search).has('pages')) {
  document.querySelector('.eyebrow').textContent = 'BILITUBE   /   ISSUE #4';
  document.querySelector('h1').textContent = '跨页树状回复';
  document.querySelector('header p').textContent = '翻到第 2 页，看看「周末」和「山岚」分别回复了第 1 页的谁。';
  const mode = document.createElement('label');
  mode.innerHTML = '　翻页方式 <select id="paging"><option value="pages">按页浏览</option><option value="continuous">连续加载</option></select>';
  document.querySelector('header').append(mode);
  const paging = mode.querySelector('select');
  paging.value = new URLSearchParams(location.search).has('continuous') ? 'continuous' : 'pages';
  paging.onchange = () => document.documentElement.toggleAttribute('data-bt-reply-pages', paging.value === 'pages');
  paging.onchange();
  const mock = window.mock = { calls: [], fail: 0, delay: 90 };
  const make = (id, parent, name, msg, color) => ({
    rpid_str: String(id), parent_str: String(parent), root_str: '100', member: { uname: name }, msg, color,
  });
  const first = [...rows.querySelectorAll('bili-comment-reply-renderer')].map(row => row.data);
  first.push(
    make(105, 100, '晴川', '我会先挑人物表情自然的。', '#548b95'),
    make(106, 100, '舟', '抓拍时，先看动作有没有到位。', '#887057'),
    make(107, 100, '五月', '不急着删，隔天再选一次。', '#735371'),
    make(108, 100, '清和', '只看缩略图，感觉好的先打星。', '#657e93'),
    make(109, 100, '南风', '我会先排除闭眼的。', '#658658'),
    make(110, 100, '一路向北', '照片少的话可以直接并排比较。', '#895958')
  );
  const second = [
    make(111, 102, '周末', '逆光时我会保留两张不同曝光的，回家再选。', '#548b95'),
    make(112, 101, '山岚', '戴眼镜的话，你会看镜框还是眼睛？', '#8e6978'),
    ...['阿秋', '麦子', '禾木', '平原', '静静', '晓风', '寒山', '夏天'].map((name, i) =>
      make(113 + i, 100, name, '示例回复 ' + (i + 13), '#527695')),
  ];
  const third = [
    make(121, 111, '阿澈', '下次试试，感谢分享！', '#93804e'),
    make(122, 112, '小林', '我看眼睛，镜框离焦点有段距离。', '#6c8b60'),
  ];
  mock.pages = [first, second, third];
  Object.assign(replies, {
    oid: '99', type: 1, root: '100', currentPage: 1, count: 22, pageSize: 10,
    totalPage: 3, showPagination: true, user: { mid: 42 }, newItems: [],
  });
  Object.defineProperty(replies, 'list', {
    get() { return this.items; },
    set(items) {
      this.items = items;
      const ids = new Set(items.map(item => item.rpid_str));
      for (const row of rows.querySelectorAll('[data-key]')) {
        if (!ids.has(row.dataset.key)) row.remove();
      }
      for (const item of items) {
        if (!rows.querySelector('[data-key="' + item.rpid_str + '"]')) {
          add(item.rpid_str, item.parent_str, item.member.uname, item.msg, item.color);
        }
      }
    },
  });
  Object.getPrototypeOf(replies).getList = async function () {
    const page = this.currentPage;
    mock.calls.push(page);
    await new Promise(resolve => setTimeout(resolve, mock.delay));
    if (mock.fail !== page) this.list = mock.pages[page - 1];
  };
  replies.list = first;
  foot.innerHTML = '<div id="pagination">共 3 页　1　2　3　下一页</div>';
}

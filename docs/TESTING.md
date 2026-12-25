# Testing and Validation

这份文档分别记录自动测试、真实浏览器和截图证据：自动测试覆盖源码行为，真实浏览器记录当前 Chrome/Edge 与 Bilibili 页面中的交互结果，截图记录页面状态和视觉层级。

## Evidence levels

| 级别 | 说明 | 能证明什么 |
| --- | --- | --- |
| 静态校验 | `node scripts/verify.mjs` | Manifest 资源、JS 语法、路由策略、主题 token 和 Native-first 禁止项 |
| Node 回归 | `node --test tests/*.test.js` | 数据归一化、UI 契约、异步竞态、observer 生命周期和页面边界 |
| 扩展加载 | Chrome/Edge“加载已解压的扩展” | 当前目录可以作为 Manifest V3 扩展启动 |
| 真实页面 | 登录态或未登录态的当前 Bilibili 页面 | 真实点击、导航、播放、评论、分页和视觉状态 |
| 视觉展示 | `docs/screenshots/` | 用 Edge 实拍展示当前页面布局 |

每条结论都应对应相应的证据级别。Node 测试记录源码合同和状态行为；生产页面的交互结论附浏览器版本、登录状态、页面和操作记录。

## Automated commands

在仓库根目录运行：

```powershell
# 全部 Node.js 回归
node --test tests/*.test.js

# 独立运行交互/生命周期回归
node --test tests/interaction-state.test.js

# Manifest、资源、语法和架构边界
node scripts/verify.mjs

# 提交前检查空白错误
git diff --check
```

动效与界面需要真实 Chromium 渲染，用两个独立的脚本，不新增 npm 依赖（脚本以 Chrome/Edge 无头模式运行，可用 `BROWSER_EXECUTABLE` 覆盖路径）：

```powershell
# 同路由 FLIP、分页追加、动效开关和主题互斥，用独立 Edge 的正常动画时钟验证
python scripts/motion_smoke.py

# 图片字节、预览查询字节和 500 张卡片的挂载基线
python scripts/resource_audit.py --runs 3

# 生成首页、搜索、收藏、动态、稍后再看、频道、骨架屏的深浅色截图
python scripts/ui_preview.py --tag after
python scripts/ui_preview.py --tag after-dark --theme dark
```

`ui_preview.py` 会把确定性的 SVG 封面、固定数据和一个离线夹具页写入 `output/ui-preview/<tag>/`，用于同一版本前后对比。在浏览器打开生成的 `fixture.html?scenario=home&demo=1`，可操作打乱顺序、追加、主题与动效。

当前仓库不需要 `npm install`，也没有 `package.json`。测试使用 Node.js 内置 test runner，扩展运行时使用浏览器提供的 Chrome API。

## Test areas

### Data and API contracts

覆盖推荐、搜索、动态、历史、稍后再看、收藏夹、Space、订阅、WBI 参数和账号数据归一化。重点是：

- API 缺少可选字段时不崩溃；
- 视频、作者和频道链接仍然可导航；
- 分页参数和游标不被错误重置；
- 登录失败或数据为空时保留可理解的空状态。

### Native-first Watch

回归测试约束：

- 播放器、原生 toolbar、评论和相关推荐不被 BiliTube 移动或克隆；
- 原生评论 Shadow DOM 不被访问或重建；
- Watch 的宽屏、网页全屏、浏览器全屏和 mini-player 由 Bilibili 状态控制；
- BiliTube 不合成原生点赞、投币、收藏、分享和评论事件；
- 推荐视频使用原生 anchor 导航；开启新标签页选项时阻止原站额外的同页跳转。

### Route and response races

验证用户快速切换搜索关键词、收藏夹、频道或页面时：

- 旧响应不会替换新页面；
- 旧 loading 状态不会清空新页面；
- 同一个 feed 的旧请求不会覆盖后发请求；
- 已销毁的页面不会继续收到 observer、timer 或 Preview 回调。

## Infinite-scroll thumbnail regression

### Original symptom

首页、搜索、动态、收藏夹或频道投稿向下滚动后，下一页数据到达并触发重绘。之前的 renderer 会重新创建已有卡片的 `<img>` 节点，新节点先进入模糊和 shimmer 状态，因此已看清的封面会短暂再次变模糊并重新显示加载过程。

### Expected behavior

1. 用户向下滚动触发下一页。
2. 新卡片可以显示加载状态。
3. 已经完成的旧卡片保持清晰，不重新播放模糊过渡。
4. 旧图片的 Preview observer 和事件不会被重复绑定。
5. 旧分页响应不会覆盖当前路由。

### Source fix

- `src/core/ui.js` 通过 URL 记录当前页面中已经完成的缩略图状态。
- 同一 URL 后续被重绘时直接创建为 `is-loaded`。
- `src/core/app.js` 使用 route generation、当前 URL 和请求序号丢弃过期响应。
- Shell 重绘前调用 Preview cleanup，避免 detached card 继续被 observer 持有。
- `tests/interaction-state.test.js` 模拟一张已经完成的缩略图，再创建同 URL 卡片并断言不会回到 `is-preview`。

## Manual acceptance matrix

### Native History layout

```powershell
python scripts/history_native_smoke.py
```

该脚本在临时、未登录的 Edge 配置中加载当前 Bilibili 历史页面和本地扩展，将历史读取、搜索和写入接口全部拦截为合成数据。它检查日期分组、单列卡片、滚动加载、搜索与筛选、原生视图切换、单条删除、批量选择、清空和暂停记录确认，以及深色和窄屏布局。此测试不访问或更改真实账号的历史记录，也不等同于登录态验收。

### 全站路由与原生布局

```powershell
python scripts/site_layout_smoke.py
```

在临时 Edge 配置中加载 MV3 扩展，用可重复的 HTML 响应验证不同 B 站域名和路由。覆盖桌面侧栏折叠、窄窗抽屉、键盘焦点、子站内导航、播放全屏、登录表单输入、原站入口和停用恢复。

该脚本还用合成数据检查侧栏小窗的按需读取、移入小窗、键盘焦点、分 P 与时间参数、重复悬停复用、独立开关和本地存储。真实登录态下的播放进度恢复需另行验收。

账号切换夹具还模拟扩展后台无法读取登录态、页面同站请求成功的情况。Node 回归覆盖旧会话的迟到响应、确认退出和不完整响应。

### Theme transition and Watch startup

```powershell
python scripts/watch_layout_smoke.py
python scripts/media_continuity_smoke.py
python scripts/theme_performance_probe.py --runs 3 --scale 2
python scripts/watch_startup_probe.py --decorated-only --seconds 8
```

前两项使用隔离页面：检查四种宽度下预绘、挂载与作者信息到达的几何一致性、超时回退、媒体节点与播放连续性、快速主题反转及关闭动效设置。后两项在临时 Edge 配置中加载实际扩展，访问未登录的公开搜索与播放页；分别记录 RAF/绘制轨迹及媒体事件/区域坐标/布局偏移来源。真实帧率仍取决于浏览器、硬件和显示器，生产播放器内部的布局变化需要与 BiliTube 外层几何分别判断。

媒体连续性夹具还检查悬停预览播放中或等待首帧时更换封面，以及鼠标移开后释放媒体资源。

### Related-video navigation

```powershell
python scripts/watch_navigation_probe.py --clicks 5
```

在临时、未登录 Edge 配置中加载实际扩展，使用播放页推荐的默认当前页设置，点击原生右侧推荐链接，记录每次切换的截图、播放器位置、媒体状态与 document timeOrigin，输出在 `output/watch-navigation/`。相同 timeOrigin 表示同页导航；检查要求完成指定次数且播放器保持在标题上方。实际媒体状态单独记录，网络失败或视频权限可能影响播放。

`watch_layout_smoke.py` 同时模拟原站清除播放器、工具栏、简介和推荐区的 class，将原生高度设为 0、替换外层容器和延迟插入评论；检查原生区域顺序与点击、推荐导航、媒体节点身份、mini / wide / web 模式退出后的恢复以及销毁后监听释放。

`python scripts/watch_later_smoke.py` 使用模拟账号和接口数据，检查稍后再看的同站点读取与写入回退、加入和移除、视频切换及读取失败处理；不会访问或修改真实账号的数据。

`python scripts/watch_controls_smoke.py` 检查 BPX 控件的桌面对齐、分屏换行、原生可见状态和菜单交互。加上 `--live` 会在临时未登录的 Edge 配置中加载公开 Bilibili 视频，在 PC 分屏和桌面大窗操作进度条、宽屏、网页全屏、全屏和随页小窗，并检查画中画按钮的命中。点赞、投币、收藏、长按点赞和分享使用真实页面控件。未登录测试验证登录弹窗及分享菜单，登录后的写入和三连成功动画需使用登录态验收。

`python scripts/watch_playlist_smoke.py` 使用离线原生合集夹具检查当前播放项、长标题、分集展开和推荐卡片的布局；加上 `--live` 会在临时未登录的 Edge 配置中加载公开合集，检查当前项对齐并切换到上一项。截图写入 `output/playwright/watch-playlist/`。

`python scripts/recommendation_navigation_smoke.py` 使用临时未登录配置检查实际扩展中首页与播放页推荐和搜索的打开方式，以及推荐设置分别保存和同步、修饰键与键盘导航。

`python scripts/favorites_search_smoke.py` 使用隔离接口数据验证当前收藏夹搜索、分页、清除、无匹配结果、输入法、刷新与切换收藏夹；同时检查迟到响应隔离和搜索草稿保留。

### Refresh, failure recovery and responsive layout

`python scripts/refresh_experience_smoke.py` 在独立 Edge 中注入仓库运行代码和确定性的接口数据，验证以下行为，并将报告和截图写入 `output/playwright/refresh-experience/`：

- 主动刷新保留旧卡片、缩略图和搜索草稿；迟到的分页响应不能覆盖新结果。
- 分页失败停止自动重试，用户点击重试后继续原页；刷新成功后从新的第一页继续分页。
- 稍后再看刷新失败保留已有列表，成功的空响应清空列表并提供首页入口。
- 稍后再看刷新后，观看进度条和视频时长随新数据更新，同时保留已加载的封面节点。
- 搜索建议关闭后不再被迟到响应打开，方向键提供可访问的选中状态，中文输入确认保持原生行为。
- 刷新后的横向内容栏可继续滚动；久置标签页返回时显示更新提示。
- 首页、搜索、收藏夹、动态、稍后再看、深浅色和 390px 布局；窄窗口导航文字可见，Escape 关闭并恢复焦点。

该脚本以虚构内容和本地 SVG 封面验证仓库运行代码的 UI 与交互契约；扩展包加载和当前登录态接口兼容性记录在下方生产页面验收矩阵。

### Home and library

- [ ] 首页卡片左键打开视频。
- [ ] 中键、Ctrl/Command 点击打开新标签或保持浏览器默认行为。
- [ ] 向下滚动后旧封面不重新模糊。
- [ ] 搜索、动态、收藏夹、频道投稿可以连续分页。
- [ ] 空数据和 API 失败有明确提示，不出现空白白屏。

### Search and navigation

- [ ] 搜索建议出现、可用键盘选择、Escape 可关闭。
- [ ] 全部/视频/用户/番剧/影视 Tab URL 正确。
- [ ] 搜索结果中的视频、UP、头像和频道链接分别指向真实页面。
- [ ] Header、Sidebar、订阅和设置入口不会因为账号请求延迟而消失。

### Watch

- [ ] 播放器播放、暂停、音量、进度条和弹幕保持 Bilibili 原生行为。
- [ ] 点赞、投币、收藏、分享和三连仍使用 Bilibili 原生 toolbar。
- [ ] 评论列表、评论输入、回复和楼中楼仍可用。
- [ ] 相关推荐封面、标题和 UP 链接可点击。
- [ ] 连续从右侧推荐进入其他视频，无需刷新，播放器始终位于标题上方且可以播放。
- [ ] 宽屏、网页全屏、浏览器真全屏和 mini-player 进出正常。
- [ ] Watch 的菜单可以打开 Sidebar Drawer，遮罩可以关闭。

### Settings and restoration

- [ ] 主题、动效、密度、Shelf 和 Preview 设置能保存。
- [ ] 侧栏「历史记录」「动态」可分别关闭小窗，关闭后直接点击仍可打开原入口。窄窗能滚动查看内容，Esc 先收起小窗再关闭抽屉。
- [ ] 关闭立体动效或启用系统减少动态效果后，封面不再倾斜，小窗仍可使用。关闭快速更新列表后追加和刷新正常。
- [ ] 检查首页匹配的封面是否复用原网页地址，同时查看实际传输量与缓存命中。关闭「复用首页封面」并刷新，确认恢复响应式封面。
- [ ] 模拟慢网向下滚动，在距离列表底部约两屏时检查下一页请求。关闭「提前加载下一页」后恢复 900 像素距离。刷新时让一个附加栏目慢于推荐接口，确认主列表仍可继续翻页。
- [ ] 设置变更会同步到已打开页面。
- [ ] 关闭“启用 BiliTube”后，BiliTube 自己的 Shell、样式、observer 和状态被清理。
- [ ] URL 增加 `bilitube_native=1` 后可以恢复原生 Bilibili 页面。

## Browser evidence template

性能修改的测量方法、对比结果和验收边界见 [PERFORMANCE.md](PERFORMANCE.md)。确定性的浏览器性能回归可运行 `python scripts/performance_audit.py`；时间对比应独立、顺序运行。

真实页面验收可以按下面格式记录在 Issue、PR 或 release notes 中：

```text
Browser: Edge 版本 / Chrome 版本
OS: Windows 版本
Extension commit: <commit>
Login state: logged-in / logged-out
Page: https://www.bilibili.com/...
Actions: 具体滚动、点击、切换和等待动作
Expected: 期望结果
Observed: 实际结果
Evidence: screenshot path or short recording path
Limitations: 未验证项目
```

不要上传 Cookie、完整请求头、私信、历史记录或未脱敏账号截图。

## Screenshot evidence

[公开图片清单](screenshots/README.md) 包含 README 宣传图和 Edge 中 BiliTube 0.13.0 的四张页面截图。页面交互和性能结果见本指南的对应脚本，以及 [页面验收矩阵](../PAGE_AUDIT.md)。

普通视频页的播放器留白填充可运行 `python scripts/player_ambient_smoke.py`：隔离 Edge 夹具覆盖竖屏和超宽画面、视频帧与背景颜色跟随、原生控件命中、暂停与恢复、滚出视野、设置同步、帧不可绘制时的回退、无视频帧回调的兼容路径、视频替换和网页全屏。脚本需要 Python 的 Playwright 与 Pillow，截图写入 `output/player-ambient/`；真实页面的播放器兼容性仍需单独检查。

`python scripts/player_ambient_benchmark.py --baseline-dir <旧版源码目录> --fps 30` 用 FFmpeg 生成本地视频，在相同 1920 × 1080 夹具中交替运行旧版和当前实现；`--fps 60` 测试 60 帧素材。结果包含更新频率、画布尺寸、回调时的采样间隔、丢帧与渲染线程耗时；若安装 `psutil` 还记录浏览器进程 CPU 时间。结果不等同于用户显卡的 GPU 占用或屏幕显示延迟。

## 树状评论回复（Issue #3、#4）

打开 `tests/fixtures/comment-tree.html` 即可离线检查分支折叠。页面只包含示例评论，不请求站点、账号或媒体；连线和折叠直接加载生产脚本。自动回归使用 Python Playwright：

```sh
python scripts/test_comment_tree.py --browser "浏览器可执行文件路径"
```

在「通用」切换深浅主题，分别试选预设色、取色器和六位 HEX。检查「评论区」预览、连线颜色覆盖与重置、窄屏换行、分支按钮居中及跨标签页同步。默认密度下的单行回复头像中心间距约 74 像素，嵌套缩进 32 像素。紧凑模式约为 67 和 26 像素。

跨页场景可打开 `tests/fixtures/comment-tree.html?pages`。默认按页浏览，每页最多 10 条新回复。跳到第 2 页时应额外显示两条上文。返回第 1 页点击「加载更多」后共 20 条，「加载全部」后共 22 条。在连续加载模式下，点一次「显示更多回复」应载入剩余两页。第二页的「周末」应接在第一页的「阿澈」下方，第三页的「阿澈」再接在「周末」下方。用 Bewly 收起第一个「阿澈」的分支，确认同级的「山岚」仍可见。关闭树状回复应恢复原页和页码。脚本还会检查重复数据、错误楼层、请求失败重试、加载中暂停和停用、从第二页开启及未登录回退。

检查 YouTube 默认多层连线、收起及展开整组回复、切换 Bewly 样式、已加载父子关系、不同分支、键盘展开/折叠、子分支状态恢复、分页新增回复、未加载父级、原生交互目标、关闭后的顺序还原及窄屏布局。扩展设置的端到端验收：在播放页打开评论，切换「设置 → 评论区 → 树状评论回复」，观察已打开页面；切换「评论回复样式」，刷新设置后确认样式和开关选择保留。不要绕过游客登录提示，也不要在真实账号发送测试评论。

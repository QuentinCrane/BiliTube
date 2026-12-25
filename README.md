# <img src="assets/icon.svg" width="40" alt=""> BiliTube

BiliTube 是一款适用于 Chrome 和 Edge 的 B 站桌面布局扩展。用常驻侧栏在推荐、动态和收藏之间切换，在双栏播放页边看视频边浏览相关推荐。画质、弹幕、分 P、点赞投币和评论继续使用 B 站原生组件。

[安装](#安装) · [页面截图](#页面截图) · [0.13.3 更新](docs/RELEASE_NOTES.md) · [隐私说明](docs/PRIVACY.md)

![BiliTube 宣传图，展示 B 站推荐首页和双栏播放页。](docs/screenshots/cover.webp)

## 0.13.3 更新

评论区默认开启树状回复，沿头像连线就能看出谁在回复谁。修复了在播放列表中切换视频后仍显示上一位 UP 主信息的问题。[查看更新详情](docs/RELEASE_NOTES.md)

## 功能亮点

- **首页与侧栏**。推荐网格随窗口宽度调整。分类栏直达感兴趣的内容，关注更新、正在直播、番剧更新和热门内容可分别开关。侧栏可折叠，订阅区显示 UP 主的直播状态。
- **首页加载**。优先复用原网页的同一张推荐封面，向下滚动时提前约两屏加载下一页。可在「设置 → 首页」分别关闭「复用首页封面」和「提前加载下一页」。提前加载可能增加流量。
- **搜索与筛选**。搜索框提供实时联想、热搜和可清理的本地历史。综合结果优先显示精确匹配的 UP 主，视频分类支持排序和时长筛选。
- **桌面播放页**。播放器、标题、简介和评论在主栏，原生相关推荐在右侧，窄窗口自动叠成单栏。播放页可设置互动计数、评论装饰和运营推荐的显示方式。画面产生留白时，可以用视频色彩做模糊填充。
- **树状评论回复**。默认开启，回复会缩进到被回复者下方，用弧线连接双方头像。可在「设置 → 内容 → 评论回复样式」选择 YouTube（整组收起）或 Bewly（分支独立收起）。关闭「树状评论回复」即可恢复 B 站原生平铺列表。只根据 B 站已加载的父回复建立层级，未加载的父级不会按昵称猜测。
- **悬停预览与快捷操作**。首页、搜索和播放页推荐的视频封面支持静音预览与进度拖动。首页卡片菜单提供稍后再看、打开新标签页和复制链接。
- **动态和个人内容**。按时间浏览视频、文字和图片动态，在当前收藏夹内搜索视频，在稍后再看列表中快速移除条目。历史记录沿用 B 站的搜索和管理。订阅、动态、个人收藏和稍后再看使用当前 B 站登录状态。
- **侧栏快速回顾**。悬停「历史记录」查看最近看的视频和进度，悬停「动态」查看关注的 UP 主最新投稿。每个小窗最多列出 20 条，可在小窗内滚动浏览。也可聚焦入口后按 → 展开，按 Esc 收起。两个小窗可在「设置 → 导航 → 侧栏内容」中分别关闭。
- **交互与动效**。完整动效下，封面随指针轻微倾斜，按下时下沉，移开后回正。可在「设置 → 交互与动效」分别关闭「立体动效」和「快速更新列表」。系统要求减少动态效果时自动停用倾斜和小窗过渡。
- **外观与打开方式**。支持浅色、深色和跟随系统，可开启毛玻璃，调整页面密度、动效和卡片信息。首页推荐默认在新标签页打开，播放页推荐默认在当前标签页切换，两处可单独设置。首页搜索使用当前标签页，播放页搜索使用新标签页。

## 安装

当前源码版本为 **0.13.3**。Chrome 和 Edge 可直接加载扩展目录。

1. 从 GitHub 仓库所需的分支选择 **Code → Download ZIP** 并解压，或用 Git 克隆仓库。
2. 打开 `chrome://extensions` 或 `edge://extensions`，开启**开发者模式**。
3. 点击**加载已解压的扩展程序**，选择包含 [manifest.json](manifest.json) 的目录。
4. 打开或刷新 B 站。可从 BiliTube 侧栏打开**设置**，也可使用扩展管理页里的**扩展选项**。

替换布局的页面提供**打开 B 站原页面**入口。整站切回 B 站原布局可在扩展设置的**外观**中关闭 **启用 BiliTube**。

## 页面截图

| 首页 | 播放页 |
| --- | --- |
| [![首页的推荐网格、分类栏和侧栏](docs/screenshots/home.png)](docs/screenshots/home.png) | [![播放页的播放器、互动区和相关推荐](docs/screenshots/watch.png)](docs/screenshots/watch.png) |
| **动态** | **搜索** |
| [![动态页的订阅侧栏、动态筛选和最新投稿](docs/screenshots/dynamic.png)](docs/screenshots/dynamic.png) | [![搜索页的视频结果、分类和时长筛选](docs/screenshots/search.png)](docs/screenshots/search.png) |

截图来自 Microsoft Edge 中运行的 BiliTube 0.13.0。[查看截图说明](docs/screenshots/README.md)

## 项目文档

| 想了解 | 文档 |
| --- | --- |
| 页面能力、原站入口和设置 | [功能清单](docs/FEATURE_COVERAGE.md) · [页面与设置](docs/TECHNICAL_OVERVIEW.md) |
| 设置、搜索历史和网站权限 | [隐私说明](docs/PRIVACY.md) |
| 运行时、开发和打包 | [架构](docs/ARCHITECTURE.md) · [开发与构建](docs/BUILD_GUIDE.md) · [贡献指南](CONTRIBUTING.md) |
| 测试与性能 | [测试指南](docs/TESTING.md) · [页面验收](PAGE_AUDIT.md) · [性能记录](docs/PERFORMANCE.md) |
| 版本变化 | [0.13.3 发布说明](docs/RELEASE_NOTES.md) · [更新日志](CHANGELOG.md) |

## English

BiliTube gives Bilibili a desktop browsing layout for Chrome and Edge, with a responsive feed, a collapsible sidebar and a two-column watch page. It uses Bilibili’s native player, danmaku and interactions. You can preview videos on hover, search within a favorites folder and switch between light, dark and system themes.

Download or clone the source, enable Developer mode on the extensions page, and load the folder containing `manifest.json`.

## 鸣谢

感谢 [@Voxeir](https://github.com/Voxeir) 在 [Issue #3](https://github.com/QuentinCrane/BiliTube/issues/3) 提出树状评论回复建议，并提供 BewlyCat 和 YouTube 的界面截图作为参考。

## 许可与署名

BiliTube 由 QuentinCrane 维护，采用 [MIT 许可](LICENSE)。Bilibili、YouTube 的商标与相关内容归各自权利人。项目引用见 [CITATION.cff](CITATION.cff)。

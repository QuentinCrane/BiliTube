# BiliTube GitHub 发布指南

## 更新版本材料

1. 核对 `manifest.json`、`CITATION.cff`、设置页版本标签和 `CHANGELOG.md` 的版本。
2. 按当前源码修订 README、功能清单和发布说明。用当期界面更新宣传图和页面截图。
3. 在干净的 Chrome 或 Edge 配置中加载解压后的安装包，按页面验收矩阵记录浏览器版本、登录状态、检查动作和结果。

[开发与打包](BUILD_GUIDE.md) · [测试指南](TESTING.md) · [页面验收矩阵](../PAGE_AUDIT.md)

## 检查待发布文件

```powershell
git status --short --ignored
git diff --check
node --test tests/*.test.js
node scripts/verify.mjs
```

仓库发布源码、文档、测试和公开图片。安装包收录 `manifest.json`、`_locales/`、`assets/`、`src/` 和 `LICENSE`。验收产物、浏览器配置和本机缓存留在忽略目录，公开截图和复现材料使用演示数据或经脱敏的公开页面。

## 更新仓库页面

- About 简介可使用「B 站网页版的桌面布局扩展 · A desktop layout extension for Bilibili on Chrome and Edge」。
- Topics 可使用 `bilibili`、`browser-extension`、`chrome-extension`、`edge-extension`、`manifest-v3` 和 `javascript`。
- README 首图使用 `docs/screenshots/cover.webp`。首页、播放、动态和搜索四张截图的文件路径见截图清单。
- 打开准备发布的 GitHub 分支，检查 README 渲染、图片、相对链接、许可证识别和引用入口。[截图清单](screenshots/README.md)

## 创建 Release

使用与 Manifest 版本对应的标签和标题，如 `v0.13.0`。把安装压缩包上传为 Release 附件，发布正文使用当期发布说明，并链接安装步骤和完整更新日志。

[0.13.0 发布文案](RELEASE_NOTES.md) · [更新日志](../CHANGELOG.md) · [引用信息](../CITATION.cff)

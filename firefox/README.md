# Firefox 本地测试版

从项目根目录运行 `node scripts/build-firefox.mjs`。构建会重新生成 `dist/firefox/`，请勿在输出目录手动维护文件。

在 Firefox 的 `about:debugging#/runtime/this-firefox` 中选择“临时载入附加组件”，打开 `dist/firefox/manifest.json`。这是未签名的测试版，重启浏览器后需要重新载入。

Edge 沿用根目录的 manifest.json、src、assets 和 _locales。请勿把 dist 或 firefox 目录纳入 Edge 安装包。

本构建基于 MCheping8108 的 [PR #5](https://github.com/QuentinCrane/BiliTube/pull/5)。Firefox 独立使用后台脚本、兼容层、全局模块访问、首页别名和频道间距调整。修改共享入口时，如果脚本提示 Review Firefox adaptation，请同步检查对应替换规则。构建会检查首页路由和原站模式。发布前仍需在真实站点测试登录、播放、评论和频道布局。

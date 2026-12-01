# BiliTube Architecture

本文面向希望阅读、修改或维护 BiliTube 的开发者。BiliTube 是一个不经过 bundler 的 Manifest V3 扩展，运行时由浏览器按照 `manifest.json` 中的顺序加载源码文件。

## Design principles

### Presentation and ownership

BiliTube owns the outer shell, page composition, theme tokens, card presentation and a small number of convenience actions. Bilibili continues to own the player, comments, native toolbar, business popovers and complex page data.

### Native-first on Watch

普通 `/video/BV...` 页面使用 `decorate` 策略。运行时发现并标记 Bilibili 已创建的区域，通过 CSS 调整外层几何；播放器留白模糊填充使用不接收点击的画布，不移动、克隆或替换播放器、原生 toolbar、简介、评论和相关推荐。

### Real browser navigation

由 BiliTube 创建的普通卡片、侧栏、搜索 Tab、频道 Tab 和收藏夹入口使用真实 `<a href>`。不要把普通导航改造成 `preventDefault → postMessage → location.assign` 的跳转链。

### Explicit fallbacks

路由策略、数据请求和页面挂载都应该有失败边界。接口失败时保留已有内容或返回 Bilibili 原生页面，不能因为视觉层异常而让用户失去播放器、评论或页面主体。

## Runtime layers

```text
manifest.json
├── page/bridge.js                 MAIN world: observe SPA navigation and native state
├── page/comment-decorations.js    MAIN world: optional scoped styles for native comments
├── page/preflight.js               document_start: reserve Watch geometry early
├── styles/preflight.css            early route/watch geometry
├── styles/core.css                 theme tokens and page/watch decoration
├── styles/native.css               scoped responsive layouts for native pages
├── core/policy.js                  URL -> route + strategy
├── core/theme.js                   theme resolution
├── core/preview-model.js           preview seek math
├── core/api-client.js              content -> service worker message client
├── core/data.js                    Bilibili payload normalization
├── core/native-visibility.js       hide/restore guard for managed native pages
├── core/extract.js                 bounded DOM fallback extraction
├── core/preview.js                 one-card Hover Preview lifecycle
├── core/ui.js                      DOM factories and page renderers
├── core/reconcile.js               keyed card/media reuse for same-route updates
├── core/motion.js                  local flip, append enter and motion gating
├── core/shell.js                   persistent BiliTube shell and route outlet
├── core/native-adapter.js          outer adaptation for complex native pages
├── core/player-ambient.js          blurred background for player margins
├── core/native-overlay.js          full-viewport native layer (lightbox) detection
├── core/watch.js                   native Watch discovery and decoration
└── core/app.js                     runtime state, route mount and API orchestration

background.js                       Manifest V3 service worker and Bilibili API calls
options/options.html                settings surface
options/options.js                  settings controls and change notifications
```

## Load and mount lifecycle

1. `bridge.js` is injected in the MAIN world at `document_start` so it can observe Bilibili's route changes and native page state without replacing business handlers.
2. `preflight.js` applies the earliest safe Watch geometry for ordinary video pages. The page does not wait for the full core runtime before reserving the final two-column shape.
3. The core modules are loaded in `manifest.json` dependency order.
4. Preflight and runtime use `policy.resolve(location)` for `replace`, `decorate`, `adapt` and `passthrough`. Startup shares the first settings read.
5. `app.js` increments the route generation, aborts the previous lifecycle, applies the theme and mounts the chosen strategy. Replacement views can consume an in-flight request as soon as the document body exists.
6. A `replace` page uses `shell.ensure()` once and renders its route into the persistent outlet. `decorate` and `adapt` keep the native page in place and add only the required outer layer.
7. Navigation and settings changes repeat the lifecycle. Late API responses are ignored when their generation, URL or request sequence no longer matches the active page.

A full outlet replacement releases preview bindings before removing the old DOM. Same-route updates reuse connected cards and prune bindings for removed nodes.

## Route strategies

| Strategy | Owner of business DOM | BiliTube behavior | Examples |
| --- | --- | --- | --- |
| `replace` | BiliTube route Shell plus Bilibili API payloads | Builds a full YouTube-like page, with native links | Home, Search, Dynamic, Watch Later, Favorites, Space |
| `decorate` | Bilibili | Marks native Watch regions and adds outer geometry/CSS | Ordinary video page |
| `adapt` | Bilibili | Selects a browse, results, channel, history, catalog, watch, detail, workspace, transaction, immersive, or service layout | Popular, rankings, channels, Live, Bangumi, Account, Creator, commerce and sign-in |
| `passthrough` | Bilibili | Restores the page and releases BiliTube state | Native escape, resource endpoints and hosts outside the site |

The route policy is deliberately conservative. New routes should be added only after deciding which DOM owner is safe for the page's core interactions.

## API and data flow

```text
content script (app.js)
        │ chrome.runtime.sendMessage({ source: "bilitube-api", type, params })
        ▼
background service worker (background.js)
        │ WBI signing / cache / credentials: include
        ▼
Bilibili API endpoints
        │ raw payload
        ▼
background response -> Data.normalize* -> app state -> UI renderer
```

The service worker handles Bilibili API calls, short-lived in-memory caching and serialized settings patches. Page-origin requests support following and Watch Later when credentials fail and preserve native access results for Space follower and following lists. Worker and page fetches use deadlines. WBI-capable requests prefer the signed endpoint and use the legacy endpoint where available.

The content runtime treats normalized data as the UI contract. Renderers should not reach into raw Bilibili response shapes or assume that one API field is always present.

## Shell and DOM ownership

`core/shell.js` creates one `#bilitube-root` with three stable regions:

```text
#bilitube-root
├── [data-role="header"]  persistent BiliTube top bar
└── .bt-body
    ├── [data-role="sidebar"] persistent desktop navigation
    └── #bilitube-outlet    replace-route content outlet
```

The Header updates in place to preserve search drafts across account and subscription updates. The Sidebar retains its collapse preference, disclosure state and keyboard focus. Browse, results and channel profiles dock a guide on wide windows. Watch and other native profiles open an overlay drawer. The presentation layer matches top-level Bilibili documents. The page-world bridge loads on the five main and feed origins.

## Motion ownership

`core/motion.js` is a visual layer that runs strictly after the DOM has been committed. It never decides what to render and never mutates data:

```text
same route + keyed cards   -> measure visible rects, reconcile, invert with WAAPI, play
pagination append          -> keep existing cards, fade in only the new ones
route change               -> short opacity/rise on page chrome only
decorate/adapt/passthrough -> no animation from BiliTube
```

Rules that keep the layer safe:

- The FLIP runs around `Reconcile.update()` through its `beforeApply`/`afterApply` hooks, so `__btCardKey`, `__btMediaKey` and preview bindings keep their existing ownership.
- Inversion uses an additive `transform`, so a card can keep a CSS hover transform without the two fighting, and `fill: 'none'` leaves no inline style behind.
- `motionMode=none`, `prefers-reduced-motion: reduce`, an active Hover Preview session, more than 24 visible cards, or a running theme reveal all skip the animation and simply render the final layout.
- The theme reveal owns the single root View Transition. `app.js` cancels local flips before starting it, and the motion controller re-checks the `bt-theme-reveal` class before measuring.
- Route enter styles only the small page chrome (toolbar, chips, headings). Animating a full feed would promote a very tall composited layer for no visual gain.

## Native-first Watch boundary

`core/watch.js` discovers the native left and right columns, player, title/info, toolbar, description, comments and recommendation roots. It adds semantic markers and a simple author mirror, then observes only the Watch layout and player state that can legitimately change.

`core/player-ambient.js` can place a pointer-transparent canvas behind the native video to fill aspect-ratio margins. It removes the canvas when disabled or unavailable; the original video and controls remain owned by Bilibili.

Bilibili owns the player, title, native toolbar (`#arc_toolbar_report`), description, comments and recommendation links. The comment option applies scoped styling to open comment shadow roots. `core/native-overlay.js` detects visible full-viewport native image viewers and lets them cover the fixed header on video and dynamic detail pages.

The CSS may change order, width, gap, radius and typography at the outer layout level. It must not use `display: contents` on the core left/right layout boxes, move native nodes to synthetic slots, or synthesize click/pointer events for native actions.

## Infinite loading and thumbnail stability

Feeds keep normalized items in route state. A compatible pagination update builds only new cards. Keyed reconciliation reuses existing cards and media on same-page refreshes. When a render needs a new image element, `core/ui.js` restores its settled state from the runtime `imageLoadStates` map.

```text
new thumbnail URL
  -> create <img class="is-loading is-preview">
  -> load/error event
  -> remember URL as settled
  -> remove blur/shimmer state

same URL during a later feed render
  -> create <img class="is-loaded">
  -> no visible blur reset
```

The map lives for the current page and records the URL’s visual loading state. Chrome and Edge continue to manage image caching.

The same path also protects against two related races:

- `requestGeneration` and `requestHref` prevent a response from a previous route from changing the current page.
- `apiSeq` prevents an older request for the same logical feed key from winning after a newer request has started.

The regression is covered in `tests/interaction-state.test.js` by simulating a settled thumbnail, creating the same card after a later render, and asserting that the new thumbnail is immediately `is-loaded` rather than `is-preview`.

## Preview lifecycle

There is at most one active Hover Preview session. `core/preview.js` owns:

- delayed media lookup;
- one active video layer;
- IntersectionObserver offscreen tracking;
- seek rail pointer and keyboard input;
- pause, source cleanup and DOM removal;
- unbinding when a card or route disappears.

Normal thumbnail links remain clickable because the preview layer only accepts pointer input on the seek rail. The poster stays visible through the first video frame. Preview reads share in-flight requests and cache by video and part IDs. The worker prefers silent AVC and supplies a backup source when available. Watch recommendations use the same preview before the native preview starts.

## Message boundaries

The main message channels are intentionally small:

| Source/type | Purpose |
| --- | --- |
| `bilitube-api` | Content runtime asks the service worker for Bilibili data |
| `bilitube-control` | Open the options page and serialize settings field updates |
| `bilitube-bridge-core` | MAIN-world bridge and isolated-world core exchange navigation/state/write results |

When adding a message, define its payload, failure response and lifecycle cancellation behavior. Do not add a broad page-world bridge for ordinary navigation or for native Watch interactions.

## Extension points for contributors

When adding a page capability:

1. Add or update the route policy first.
2. Decide whether the page should be `replace`, `decorate`, `adapt` or `passthrough`.
3. Put raw endpoint access in `background.js` and normalization in `core/data.js`.
4. Keep renderer input normalized and preserve real URLs in the resulting DOM.
5. Add a static contract or lifecycle regression test before changing the renderer.
6. Add the page and its manual checks to `PAGE_AUDIT.md`.
7. Test route changes, late responses, extension disable/restore and reduced-motion mode.

## Known architectural risks

- Bilibili can rename DOM classes, change SPA navigation behavior or change API/WBI fields.
- Logged-out and logged-in responses have different shapes and permissions.
- CDN image URLs can expire or return a different format.
- A passing Node.js contract test cannot prove that the current production page still exposes the expected native DOM.

For these reasons, keep source changes narrow, preserve native ownership, and record real browser evidence separately from automated verification.

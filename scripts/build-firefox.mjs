import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, 'dist/firefox');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const { service_worker } = manifest.background;
const polyfill = 'src/core/browser-polyfill.js';
manifest.browser_specific_settings = { gecko: { id: 'bilitube@extension', strict_min_version: '128.0' } };
manifest.options_ui = { page: manifest.options_page, open_in_tab: true };
delete manifest.options_page;
manifest.background = { scripts: [
  polyfill, 'src/core/wbi.js', 'src/core/vfi-model-format.js', 'src/core/vfi-model-store.js', service_worker
] };
const content = manifest.content_scripts.find(s => s.js.includes('src/core/app.js'));
assert.equal(content.js[0], 'src/core/i18n.js');
content.js.splice(1, 0, polyfill);

fs.rmSync(out, { recursive: true, force: true });
for (const folder of ['src', 'assets', '_locales']) {
  fs.cpSync(path.join(root, folder), path.join(out, folder), { recursive: true });
}
fs.copyFileSync(path.join(root, 'firefox/browser-polyfill.js'), path.join(out, polyfill));

// Fail visibly when upstream code moves instead of shipping a partial port.
function edit(file, pattern, replacement) {
  const target = path.join(out, file);
  const source = fs.readFileSync(target, 'utf8');
  const result = source.replace(pattern, replacement);
  assert.notEqual(result, source, 'Review Firefox adaptation in ' + file);
  fs.writeFileSync(target, result);
}
edit('src/core/app.js', /\bwindow\.BiliTube/g, 'globalThis.BiliTube');
edit('src/core/app.js', /(if \(!Policy [^\r\n]+!Watch\)) return;/, `$1 {
    document.documentElement?.classList.remove('bilitube-core-preflight', 'bilitube-watch-preflight');
    console.warn('[BiliTube] 核心模块未加载，已恢复原页面');
    return;
  }`);
edit('src/core/policy.js', "pathname === '/' || pathname === ''", "$& || pathname === '/index.html'");
edit('src/page/bridge.js', "if(location.pathname==='/'&&", "if((location.pathname==='/'||location.pathname==='/index.html')&&");
fs.appendFileSync(path.join(out, 'src/styles/core.css'), '\n.bt-page-tools + .bt-channel-hero{margin-block-start:8px}\n');
for (const file of [...manifest.background.scripts, manifest.options_ui.page, ...content.js]) {
  assert.ok(fs.existsSync(path.join(out, file)), file);
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(out);
const { default: policy } = await import('../dist/firefox/src/core/policy.js');
for (const route of ['/', '/index.html']) {
  const url = new URL(route, 'https://www.bilibili.com');
  assert.deepEqual(policy.resolve(url), { route: 'home', strategy: 'replace' });
  url.searchParams.set('bilitube_native', '1');
  assert.equal(policy.resolve(url).strategy, 'passthrough');
}

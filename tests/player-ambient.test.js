const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('player ambient clips the video to its picture so the blurred margins are visible', () => {
  const src = read('src/core/player-ambient.js');
  assert.match(src, /function\s+paintGeometry\s*\(/);
  assert.match(src, /objectPosition/);
  assert.match(src, /function\s+clipValue\s*\(/);
  assert.match(src, /clip-path/);
  assert.match(src, /inset\(/);
  // The clip must be removed with the canvas, not left on the native video.
  assert.match(src, /function\s+clearVideoClip\s*\(/);
  assert.match(src, /removeBackground\(\)[\s\S]{0,200}clearVideoClip\(\)/);
});

test('player ambient skips narrow fullscreen margins and retains the normal-mode threshold', () => {
  const src = read('src/core/player-ambient.js');
  assert.match(src, /MIN_FULLSCREEN_MARGIN\s*=\s*12/);
  assert.match(src, /bt-player-web-fullscreen/);
  assert.match(src, /bt-player-browser-fullscreen/);
  assert.match(src, /marginSize\(geometry\)\s*<\s*minMargin\(\)/);
});

test('watch re-evaluates ambient margins when the native player mode changes', () => {
  const src = read('src/core/watch.js');
  assert.match(src, /let\s+playerMode\s*=\s*['"]{2}/);
  assert.match(src, /const\s+mode\s*=\s*web\s*\?\s*'web'\s*:\s*wide\s*\?\s*'wide'\s*:\s*mini\s*\?\s*'mini'\s*:\s*'normal'/);
  assert.match(src, /mode\s*!==\s*playerMode[\s\S]{0,200}ambient\.refresh\(\)/);
});

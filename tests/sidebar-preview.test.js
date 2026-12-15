const test = require('node:test');
const assert = require('node:assert/strict');
const {placement} = require('../src/core/sidebar-preview.js');

const side = {top:56, right:240};
const upper = {top:100, bottom:140};
const lower = {top:380, bottom:420};

test('wide sidebar preview opens next to its trigger and stays inside the viewport', () => {
  for (const right of [72, 240]) {
    for (const width of [550, 1440]) {
      const position = placement(upper, {...side, right}, width, 480);
      assert.equal(position.stacked, false);
      assert.ok(position.left > right && position.left + position.width < width);
      assert.ok(position.top <= upper.top && position.top + position.maxHeight < 480);
    }
  }
  const above = placement(lower, side, 960, 480);
  assert.equal(above.top, null);
  assert.ok(480 - above.bottom >= lower.bottom);
  assert.ok(480 - above.bottom - above.maxHeight > side.top);
});

test('narrow drawers keep the trigger accessible above or below a scrollable list', () => {
  const below = placement(upper, side, 345, 480);
  const above = placement(lower, side, 345, 480);
  for (const position of [below, above]) {
    assert.equal(position.stacked, true);
    assert.ok(position.left > 0 && position.left + position.width < 345);
    assert.ok(position.maxHeight > 200);
  }
  assert.ok(below.top > upper.bottom && below.top + below.maxHeight < 480);
  assert.ok(480 - above.bottom < lower.top);
  assert.ok(480 - above.bottom - above.maxHeight > side.top);
});

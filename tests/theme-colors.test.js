const test = require('node:test');
const assert = require('node:assert/strict');
const Theme = require('../src/core/theme');

function luminance(hex) {
  const rgb = hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255);
  const [r,g,b] = rgb.map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126*r + .7152*g + .0722*b;
}

test('accent text remains legible against both settings surfaces', () => {
  for (const input of ['#000000','#ffffff','#0000ff','#FFFF00','#009bdb','#7367ef','#d85892','#e07733','#139b81']) {
    for (const dark of [false,true]) {
      const text = luminance(Theme.readableShade(input, dark));
      const bg = luminance(dark ? '#202226' : '#ffffff');
      assert.ok((Math.max(text,bg)+.05) / (Math.min(text,bg)+.05) >= 4.5);
    }
  }
  assert.equal(Theme.readableShade('red; background:url(x)', true), '');
  assert.equal(Theme.readableShade('#5ab7a5', true, true), '#5ab7a5');
});

test('reply lines follow the accent unless overridden, and resetting cleans up both colors', () => {
  const styles = new Map();
  const html = {
    style: {setProperty:(key,value)=>styles.set(key,value), removeProperty:key=>styles.delete(key)},
    toggleAttribute(key,on) { this[key] = on; },
  };
  Theme.applyColors(html, {accentColor:'#7367ef'}, 'dark');
  assert.equal(html['data-bt-custom-accent'], true);
  assert.match(styles.get('--bt-reply-line'), /var\(--bt-user-accent\)/);
  Theme.applyColors(html, {replyLineColor:'#5ab7a5'}, 'dark');
  assert.equal(html['data-bt-custom-accent'], false);
  assert.equal(styles.get('--bt-reply-line'), '#5ab7a5');
  Theme.applyColors(html, {});
  assert.equal(styles.size, 0);
});

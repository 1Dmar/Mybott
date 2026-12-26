const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync(require.resolve('../bot/utils/statusUpdater.js'), 'utf8');

test('live status cards serialize updates and edit the existing Discord message', () => {
  assert.match(source, /statusUpdateLocks/);
  assert.match(source, /message\.edit\(\{ files: \[attachment\], content: '' \}\)/);
  assert.match(source, /isUnknownMessage/);
  assert.match(source, /channel\.send\(\{ files: \[attachment\] \}\)/);
});

test('live status does not create a replacement on transient edit failures', () => {
  assert.match(source, /existing Discord message could not be edited/);
  assert.match(source, /if \(!isUnknownMessage\)/);
  assert.match(source, /return;/);
});

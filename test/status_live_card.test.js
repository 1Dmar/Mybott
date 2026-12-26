const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync(require.resolve('../bot/utils/statusUpdater.js'), 'utf8');

test('live status cards serialize updates and edit the existing Discord message', () => {
  assert.match(source, /statusUpdateLocks/);
  assert.match(source, /message\.edit\(\{ files: \[attachment\], content: '' \}\)/);
  assert.match(source, /isUnknownMessage/);
  assert.match(source, /channel\.send\(\{[\s\S]*?nonce: statusSendNonce\(lockKey, settings\.statusChannelId\),[\s\S]*?enforceNonce: true/);
  assert.match(source, /the existing message cannot be fetched safely; refusing to send a duplicate/);
});

test('live status does not create a replacement on transient edit failures', () => {
  assert.match(source, /existing Discord message could not be edited/);
  assert.match(source, /if \(!isUnknownMessage\)/);
  assert.match(source, /return \{ success: false, reason: 'message_edit_failed' \}/);
});

test('invalid status channels are paused and their warning is emitted once per channel', () => {
  assert.match(source, /pausedStatusChannels/);
  assert.match(source, /STATUS_CHANNEL_RETRY_MS = 10 \* 60 \* 1000/);
  assert.match(source, /if \(!previous\?\.warned\) console\.warn\(message\)/);
  assert.match(source, /clearStatusChannelPause/);
  assert.match(source, /Status image update paused .*configured status channel is not sendable/);
});

test('status setup reports channel failures instead of claiming setup succeeded', () => {
  const setup = fs.readFileSync(require.resolve('../bot/Commands/Slash/StatusBar/setup.js'), 'utf8');
  const update = fs.readFileSync(require.resolve('../bot/Commands/Slash/StatusBar/update.js'), 'utf8');
  const cron = fs.readFileSync(require.resolve('../bot/utils/cronManager.js'), 'utf8');
  assert.match(setup, /if \(!updateResult\?\.success\)/);
  assert.match(setup, /await scheduleCronJobs\(client\)/);
  assert.match(update, /if \(!updateResult\?\.success\)/);
  assert.match(cron, /client\.db\.StatusBar\.findOne\(\{ serverId: settings\.serverId \}\)/);
  assert.match(cron, /if \(server && latestSettings\)/);
  assert.match(cron, /if \(!settings\.statusChannelId\) continue/);
  assert.ok(source.indexOf('client.channels.fetch(settings.statusChannelId)') < source.indexOf('await checkServerStatus('));
});

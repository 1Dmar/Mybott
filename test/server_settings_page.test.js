'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const settingsPage = fs.readFileSync(path.join(__dirname, '../dash/dashboard/pages/settings.html'), 'utf8');
const dashboardSource = fs.readFileSync(path.join(__dirname, '../dash/index.js'), 'utf8');

test('server settings expose bot identity, Minecraft connection, and player welcome controls', () => {
  for (const id of ['nickname', 'prefix', 'language', 'mcIp', 'mcPort', 'welcomeEnabled', 'welcomeMessage', 'welcomeAudience', 'welcomeDelay', 'welcomeSoundEnabled', 'welcomeSound']) {
    assert.match(settingsPage, new RegExp(`id="${id}"`));
  }
});

test('server settings submit all supported values through the existing settings API', () => {
  for (const key of ['nickname:', 'mcIp:', 'mcPort:', 'minecraftWelcome:', 'enabled:', 'message:', 'audience:', 'delaySeconds:', 'soundEnabled:', 'sound:']) {
    assert.ok(settingsPage.includes(key), `settings request should include ${key}`);
  }
  assert.match(settingsPage, /\/api\/guilds\/\$\{encodeURIComponent\(guildId\)\}\/settings/);
});

test('saving the visible settings does not erase an unedited legacy description field', () => {
  assert.match(dashboardSource, /typeof req\.body\?\.description === 'string'/);
  assert.match(dashboardSource, /if \(description !== undefined\) botConfigUpdate\.description = description/);
});

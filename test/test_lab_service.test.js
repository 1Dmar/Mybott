'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const service = fs.readFileSync(path.join(__dirname, '..', 'bot', 'utils', 'testLabService.js'), 'utf8');
const page = fs.readFileSync(path.join(__dirname, '..', 'dash', 'dashboard', 'pages', 'admin-test-lab.html'), 'utf8');

test('Test Lab staggers bot handshakes to protect the Minecraft server tick loop', () => {
  assert.match(service, /BOT_CONNECT_STAGGER_MS\s*=\s*2000/);
  assert.match(service, /schedule\(\(\) => connectBot\(index\), \(index - 1\) \* BOT_CONNECT_STAGGER_MS\)/);
  assert.doesNotMatch(service, /for \(let index = 1; index <= session\.requestedBots; index \+= 1\) \{\s*const username = botUsername\(index\);\s*const bot = mineflayer\.createBot/s);
});

test('Test Lab explains that invalid sessions require offline mode', () => {
  assert.match(service, /invalid session|failed to verify username/);
  assert.match(service, /requires an offline-mode Minecraft server/);
  assert.match(page, /offline-mode test clients/);
  assert.match(page, /production online-mode servers are not supported/);
});

test('Test Lab captures server chat and sends commands as one selected player', () => {
  assert.match(service, /chatLog/);
  assert.match(service, /bot\.on\('messagestr'/);
  assert.match(service, /sendChat: async \(username, message\)/);
  assert.match(service, /'server'/);
  assert.match(service, /'outgoing'/);
  assert.match(page, /id="livePlayer"/);
  assert.match(page, /id="sendChat"/);
  assert.match(page, /\/verify password/);
  assert.match(page, /setInterval\(refreshChat,\s*1000\)/);
});

test('Test Lab chat API validates the selected player and exposes the live log', () => {
  const dashboard = fs.readFileSync(path.join(__dirname, '..', 'dash', 'index.js'), 'utf8');
  assert.match(dashboard, /app\.get\('\/api\/admin\/test-lab\/sessions\/:id\/chat'/);
  assert.match(dashboard, /app\.post\('\/api\/admin\/test-lab\/sessions\/:id\/chat'/);
  assert.match(dashboard, /selected_test_player_not_in_session/);
  assert.match(dashboard, /requireAdminRole/);
  assert.match(dashboard, /chatLog: \(session\.chatLog \|\| \[\]\)\.slice\(-200\)/);
});

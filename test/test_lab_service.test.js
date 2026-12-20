'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const service = fs.readFileSync(path.join(__dirname, '..', 'bot', 'utils', 'testLabService.js'), 'utf8');
const page = fs.readFileSync(path.join(__dirname, '..', 'dash', 'dashboard', 'pages', 'admin-test-lab.html'), 'utf8');
const plugin = fs.readFileSync(path.join(__dirname, '..', 'plugin', 'src', 'main', 'java', 'com', 'promcbot', 'plugin', 'ProMcBotPlugin.java'), 'utf8');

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

test('Test Lab keeps one live chat panel and preserves the selected player during polling', () => {
  assert.equal((page.match(/<section class="card live-card">/g) || []).length, 1);
  assert.equal((page.match(/id="livePlayer"/g) || []).length, 1);
  assert.match(page, /const previous=player\.value/);
  assert.match(page, /player\.value=online\.some\(x=>x\.username===previous\)\?previous:''/);
});

test('Minecraft Welcome maps legacy sound names without linking removed enum constants', () => {
  assert.doesNotMatch(plugin, /Sound\.ORB_PICKUP/);
  assert.match(plugin, /case "orb_pickup": return "entity\.experience_orb\.pickup"/);
  assert.match(plugin, /"entity\.experience_orb\.pickup"/);
  assert.doesNotMatch(plugin, /ENTITY_EXPERIENCE_ORB_PICKUP/);
  assert.match(plugin, /player\.playSound\(player\.getLocation\(\), sound,/);
});

test('Minecraft Welcome is private to the joining player and Live Chat filters that perspective', () => {
  assert.match(plugin, /player\.sendMessage\(ChatColor\.translateAlternateColorCodes\('&', message\)\)/);
  assert.doesNotMatch(plugin, /Bukkit\.broadcastMessage\(.*message/);
  assert.match(page, /const visible=player\?liveLog\.filter\(x=>x\.username===player\):liveLog/);
  assert.match(page, /SERVER · '\+x\.username/);
  assert.match(page, /const wasNearBottom=box\.scrollHeight-box\.scrollTop-box\.clientHeight<24/);
  assert.match(page, /if\(wasNearBottom\)box\.scrollTop=box\.scrollHeight/);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'dash/index.js'), 'utf8');
const shared = fs.readFileSync(path.join(root, 'dash/dashboard/shared.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'dash/dashboard/shared.css'), 'utf8');
const notFound = fs.readFileSync(path.join(root, 'dash/dashboard/404/404.html'), 'utf8');
const admin = fs.readFileSync(path.join(root, 'dash/dashboard/pages/admin-overview.html'), 'utf8');
const adminChangelog = fs.readFileSync(path.join(root, 'dash/dashboard/pages/admin-changelog.html'), 'utf8');
const botConfig = fs.readFileSync(path.join(root, 'bot/Models/BotConfig.js'), 'utf8');
const plugin = fs.readFileSync(path.join(root, 'plugin/src/main/java/com/promcbot/plugin/ProMcBotPlugin.java'), 'utf8');

test('Bug Report is not exposed by the dashboard', () => {
  assert.doesNotMatch(index, /'bugs'/);
  assert.doesNotMatch(notFound, /bug-report|bug-form|Bug Report/i);
  assert.doesNotMatch(admin, /\/admin\/bugs|Bug Reports/);
  assert.equal(fs.existsSync(path.join(root, 'dash/dashboard/pages/bugs.html')), false);
});

test('team role mutations are protected by the primary owner check', () => {
  const post = index.slice(index.indexOf("app.post('/api/admin/members'"), index.indexOf("app.delete('/api/admin/members/:discordId'"));
  const del = index.slice(index.indexOf("app.delete('/api/admin/members/:discordId'"));
  assert.match(post, /req\.adminRole !== 'owner'/);
  assert.match(del, /req\.adminRole !== 'owner'/);
  assert.match(post, /owner_required/);
  assert.match(del, /owner_required/);
  assert.match(adminChangelog, /memberForm.*hidden=data\.actorRole!=='owner'/);
});

test('shared shell provides avatar dropdown and scrollable visual sidebar', () => {
  assert.match(shared, /userBtn\.classList\.add\('user_profile_nav'\)/);
  assert.match(shared, /userDropdown\.className = 'dropdown-menu'/);
  assert.match(shared, /document\.addEventListener\('click', .*closeUserDropdown/);
  assert.match(css, /overflow-y: auto/);
  assert.match(css, /url\('\/dashboard\/assets\/sidebar-nether\.png'\)/);
  assert.match(css, /\.sidebar \{[\s\S]*overflow: hidden/);
  assert.match(css, /\.menu_content \{ flex: 1 1 auto; min-height: 0; overflow-y: auto/);
  assert.match(css, /\.sidebar-footer \{ flex: 0 0 auto/);
});

test('new sidebar badge belongs to Minecraft Welcome only', () => {
  const selectedServerSidebar = shared.slice(shared.indexOf('if (gId) {'), shared.indexOf('} else {', shared.indexOf('if (gId) {')));
  assert.match(selectedServerSidebar, /tr\('Minecraft Welcome'\).*navTag\('NEW'\)/);
  assert.doesNotMatch(selectedServerSidebar, /tr\('Action Center'\).*navTag\('NEW'\)/);
  assert.doesNotMatch(selectedServerSidebar, /tr\('Smart Actions'\).*navTag\('NEW'\)/);
  const publicSidebar = shared.slice(shared.indexOf("href=\"/smart-actions\""));
  assert.doesNotMatch(publicSidebar, /Smart Actions[^\n]*navTag\('NEW'\)/);
});

test('Minecraft Welcome exposes executable server-owner controls', () => {
  assert.match(botConfig, /minecraftAudience/);
  assert.match(botConfig, /minecraftDelaySeconds/);
  assert.match(botConfig, /minecraftSoundEnabled/);
  assert.match(plugin, /hasPlayedBefore\(\)/);
  assert.match(plugin, /minecraftWelcomeDelaySeconds/);
  assert.match(plugin, /minecraftWelcomeSound/);
});

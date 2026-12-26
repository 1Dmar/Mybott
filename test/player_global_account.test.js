const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const PlayerAccount = require('../bot/Models/PlayerAccount');
const MinecraftIdentity = require('../bot/Models/MinecraftIdentity');
const PlayerServerLink = require('../bot/Models/PlayerServerLink');
const PlayerCardSettings = require('../bot/Models/PlayerCardSettings');
const PlayerLinkClaim = require('../bot/Models/PlayerLinkClaim');

const source = fs.readFileSync(require.resolve('../dash/index.js'), 'utf8');
const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
const script = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.js'), 'utf8');
const styles = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.css'), 'utf8');
const shared = fs.readFileSync(require.resolve('../dash/dashboard/shared.js'), 'utf8');
const achievementPage = fs.readFileSync(require.resolve('../dash/dashboard/pages/achievements.html'), 'utf8');
const achievementScript = fs.readFileSync(require.resolve('../dash/dashboard/pages/achievements.js'), 'utf8');
const achievementStyles = fs.readFileSync(require.resolve('../dash/dashboard/pages/achievements.css'), 'utf8');
const achievementAdminPage = fs.readFileSync(require.resolve('../dash/dashboard/pages/player-achievements.html'), 'utf8');
const achievementAdminScript = fs.readFileSync(require.resolve('../dash/dashboard/pages/player-achievements-admin.js'), 'utf8');

const route = value => source.includes(value);

test('player account is global and unique per Discord user', () => {
  assert.equal(PlayerAccount.schema.path('discordUserId').options.unique, true);
  assert.deepEqual(new PlayerAccount({ discordUserId: 'test-user' }).excludedServerIds, []);
  assert.equal(PlayerAccount.schema.path('globalPrivacy.showServers').defaultValue, false);
  assert.equal(PlayerAccount.schema.path('globalPrivacy.showAchievements').defaultValue, true);
});

test('Minecraft identity is separate from server scope', () => {
  assert.equal(MinecraftIdentity.schema.path('accountType').enumValues.join(','), 'online,offline,unknown');
  assert.equal(MinecraftIdentity.schema.path('verificationLevel').enumValues.includes('server_scoped'), true);
  assert.ok(PlayerServerLink.schema.path('accountId').options.required);
  assert.ok(PlayerServerLink.schema.path('serverId').options.required);
  assert.ok(PlayerServerLink.schema.indexes().some(([fields, options]) => fields.accountId === 1 && fields.identityId === 1 && fields.serverId === 1 && options.unique === true));
});

test('card settings are bounded and do not accept arbitrary templates or colors', () => {
  assert.deepEqual(PlayerCardSettings.schema.path('template').enumValues, ['darkmode', 'glass', 'minimal', 'minecraft']);
  assert.equal(PlayerCardSettings.schema.path('bio').options.maxlength, 240);
  assert.equal(PlayerCardSettings.schema.path('accentColor').options.default, '#5865f2');
  assert.equal(PlayerCardSettings.schema.path('accountId').options.unique, true);
  assert.equal(PlayerCardSettings.schema.path('lowerSlots.slot1').defaultValue, 'playtime');
  assert.equal(PlayerCardSettings.schema.path('lowerSlots.slot2').defaultValue, 'sessions');
  assert.equal(PlayerCardSettings.schema.path('lowerSlots.slot3').defaultValue, 'active_days');
});

test('global account API returns scoped links and measured aggregate stats', () => {
  assert.ok(route("app.get('/api/player/account', isAuthenticated"));
  assert.ok(route("app.get('/api/player/servers', isAuthenticated"));
  assert.ok(route('getPlayerServersFast(req.user.id, account'));
  assert.match(source, /globalStats/);
  assert.match(source, /measuredPlayerStats\(link\.serverId, identity\.uuid\)/);
  assert.ok(route("app.patch('/api/player/card', isAuthenticated"));
  assert.match(source, /body\.bio\.trim\(\)\.slice\(0, 240\)/);
});

test('Player Center reuses the Discord dashboard shell and puts the Minecraft scene in its banner', () => {
  assert.match(source, /app\.get\('\/player', isAuthenticated/);
  assert.match(page, /\/dashboard\/shared\.css/);
  assert.match(page, /\/dashboard\/shared\.js/);
  assert.match(page, /data-user-avatar/);
  assert.match(page, /data-user-name/);
  assert.match(page, /\/dashboard\/pages\/player\.css/);
  assert.match(styles, /\.player-banner[\s\S]*player-scene-bg\.png/);
  assert.match(page, /id="playerAchievements"/);
  assert.match(page, /id="playerServers"/);
});

test('Player Center highlights the player overview and measures achievement completion per server', () => {
  assert.match(page, /class="player-section-tabs"/);
  assert.match(page, /id="minecraftLinkState"/);
  assert.match(page, /id="achievementProgressBar"/);
  assert.match(page, /id="playerSettings"/);
  assert.match(script, /result\.configuredCount/);
  assert.match(script, /achievementProgressBar'\)\.parentElement\.setAttribute\('aria-valuenow'/);
  assert.match(source, /configuredCount: config\?\.achievements\?\.length \|\| 0/);
  assert.match(styles, /--player-accent: #876116/);
  assert.match(styles, /\.player-page\.dark \{ --player-accent: #e0bd65/);
  assert.doesNotMatch(styles, /#7257f5|#b15cff|#6c5ce7/);
});

test('Player Center gives the linked animated skin a prominent responsive hero position', () => {
  assert.match(page, /class="profile-section player-cover player-hero"/);
  assert.match(page, /class="player-hero-layout"/);
  assert.match(page, /id="skinRender" class="player-hero-skin"/);
  assert.match(page, /class="player-quick-stats"/);
  assert.match(script, /body\.apng\?pose=walk&format=apng[\s\S]*size=320/);
  assert.match(styles, /@keyframes playerSkinFloat/);
  assert.match(styles, /@media \(max-width: 900px\)[\s\S]*player-column\.right-column \{ grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(styles, /@media \(max-width: 680px\)[\s\S]*player-hero-skin \{ width: 100%; height: 176px/);
});

test('player achievement pages show server-owned earned badges only', () => {
  assert.match(source, /app\.get\('\/api\/player\/achievements'/);
  assert.match(source, /processServerAchievementEvents\(documents\)/);
  assert.match(source, /ServerAchievementAward\.find\(\{ serverId, uuid: \{ \$in: uuids \} \}\)/);
  assert.match(script, /api\(`\/api\/player\/achievements\?serverId=/);
  assert.match(page, /id="playerAchievementServer"/);
  assert.match(achievementScript, /\/api\/player\/achievements\?serverId=/);
  assert.match(achievementPage, /id="achievementServerSelect"/);
  assert.doesNotMatch(achievementPage, /All linked servers|data-achievement-filter|achievementPercent|achievementPlayTime/);
  assert.match(achievementScript, /server-achievement-badge/);
  assert.match(achievementScript, /item\.awardedAt/);
  assert.doesNotMatch(achievementScript, /PlayerAchievements\.calculate/);
  assert.match(achievementAdminPage, /up to five custom Minecraft badges/);
  assert.match(achievementAdminPage, /128 × 128 pixels/);
  assert.match(achievementAdminScript, /data-upload-icon/);
  assert.match(achievementAdminScript, /achievements\.length >= 5/);
  assert.match(achievementAdminScript, /player-achievements`/);
  assert.match(shared, /tr\('Player Achievements'\)[\s\S]*navTag\('NEW'\)/);
  assert.match(source, /app\.put\('\/api\/guilds\/:guildId\/player-achievements', isAuthenticated, requireGuildManager/);
  assert.match(shared, /serverPath\(gId, 'player-achievements'\)/);
  assert.match(achievementPage, /\/dashboard\/pages\/achievements\.js/);
  assert.match(achievementStyles, /server-achievement-badge/);
  assert.match(styles, /server-achievement-badge/);
  assert.match(shared, /href="\/player"/);
  assert.match(shared, /href="\/player\/achievements"/);
});

test('standalone achievement page is protected and uses the shared dashboard shell', () => {
  assert.match(source, /app\.get\('\/player\/achievements', isAuthenticated/);
  assert.match(source, /pages', 'achievements\.html/);
  assert.match(achievementPage, /\/dashboard\/shared\.css/);
  assert.match(achievementPage, /\/dashboard\/pages\/achievements\.css/);
  assert.match(achievementPage, /data-user-avatar/);
  assert.match(achievementPage, /href="\/player"/);
});

test('player profile loads linked identity and measured account stats from authenticated APIs', () => {
  assert.match(script, /api\('\/api\/player\/account'\)/);
  assert.match(script, /api\('\/api\/player\/servers'\)/);
  assert.match(script, /accountData\?\.identities/);
  assert.match(script, /accountData\?\.globalStats/);
  assert.match(script, /skinrender\.dev\/render/);
  assert.match(page, /id="minecraftName"/);
});

test('player server picker shows linked servers first and discovers eligible Minecraft servers on demand', () => {
  assert.match(page, /noindex,nofollow/);
  assert.match(page, /id="serverSearch"/);
  assert.match(page, /id="addServerToggle"/);
  assert.match(page, /id="serverSearchWrap" hidden/);
  assert.match(script, /source\s*\.filter\(server => addingServer \? !isLinked\(server\) : isLinked\(server\)\)/);
  assert.match(script, /api\(`\/api\/player\/servers\/available\?/);
  assert.match(script, /data-server=/);
  assert.doesNotMatch(page, /id="serverId"/);
});

test('server selection comes from saved Minecraft game-server records, not Discord guilds', () => {
  assert.match(source, /const serverQuery = \{ javaIP: \{ \$type: 'string', \$ne: '' \}, serverType: \{ \$ne: 'bedrock' \} \}/);
  assert.match(source, /serverName/);
  assert.match(source, /canClaim: Boolean\(instance\)/);
  assert.match(page, /Your servers/);
  assert.match(script, /Plugin not registered/);
  assert.match(source, /plugin_not_registered/);
});

test('link claims use a one-time server command and handle all final states', () => {
  assert.ok(route("app.post('/api/player/links/claim', isAuthenticated"));
  assert.ok(route("app.get('/api/player/links/claim/:id', isAuthenticated"));
  assert.match(script, /api\('\/api\/player\/links\/claim'/);
  assert.match(script, /\/promcbot link/);
  assert.match(script, /setInterval\(\(\) => checkClaim/);
  assert.match(script, /status === 'rejected'/);
  assert.match(script, /status === 'consumed'/);
  assert.match(script, /reason === 'wrong_server'/);
  assert.match(script, /reason === 'username_mismatch'/);
});

test('player can cancel a claim, unlink one server, or unlink the full Minecraft account', () => {
  assert.ok(PlayerLinkClaim.schema.path('status').enumValues.includes('cancelled'));
  assert.ok(route("app.delete('/api/player/links/claim/:id'"));
  assert.ok(route("app.delete('/api/player/servers/:serverId/link'"));
  assert.ok(route("app.delete('/api/player/account/link'"));
  assert.match(script, /api\(`\/api\/player\/links\/claim\/\$\{encodeURIComponent\(activeClaimId\)\}`, \{ method: 'DELETE' \}\)/);
  assert.match(script, /api\(`\/api\/player\/servers\/\$\{encodeURIComponent\(selectedServerId\)\}\/link`, \{ method: 'DELETE' \}\)/);
  assert.match(script, /api\('\/api\/player\/account\/link', \{ method: 'DELETE' \}\)/);
  assert.match(page, /id="unlinkAccount"/);
  assert.match(page, /id="unlinkServer"/);
});

test('card and privacy controls persist through authenticated endpoints', () => {
  assert.match(page, /<details class="settings">/);
  assert.match(page, /id="lowerSlot1"/);
  assert.match(page, /id="lowerSlot2"/);
  assert.match(page, /id="lowerSlot3"/);
  assert.match(page, /data-privacy="showStats"/);
  assert.match(page, /id="showAchievements"/);
  assert.match(script, /api\('\/api\/player\/account\/privacy', \{ method: 'PATCH'/);
  assert.match(script, /api\('\/api\/player\/card',/);
  assert.match(source, /app\.patch\('\/api\/player\/account\/privacy', isAuthenticated/);
  assert.match(source, /app\.patch\('\/api\/player\/card', isAuthenticated/);
});

test('player linking creates the global account and server link records', () => {
  assert.match(source, /PlayerAccount\.findOneAndUpdate/);
  assert.match(source, /MinecraftIdentity\.findOneAndUpdate/);
  assert.match(source, /PlayerServerLink\.findOneAndUpdate/);
  assert.match(source, /accountType: 'unknown'/);
});

test('only plugin-reported authenticated online UUIDs can auto-link within the observed server', () => {
  const plugin = fs.readFileSync(require.resolve('../plugin/src/main/java/com/promcbot/plugin/ProMcBotPlugin.java'), 'utf8');
  assert.match(plugin, /"onlineMode", getServer\(\)\.getOnlineMode\(\)/);
  assert.match(source, /document\.type === 'player_join' && document\.data\?\.onlineMode === true/);
  assert.match(source, /MinecraftIdentity\.findOne\(\{ uuid, accountType: 'online', active: true \}\)/);
  assert.match(source, /serverId: document\.serverId/);
  assert.match(source, /linkSource: 'online_uuid_match'/);
  assert.ok(MinecraftIdentity.schema.indexes().some(([fields, options]) => fields.uuid === 1 && options.unique === true && options.partialFilterExpression?.accountType === 'online'));
  assert.ok(PlayerServerLink.schema.path('linkSource').enumValues.includes('online_uuid_match'));
  assert.match(source, /document\.data\?\.onlineMode === true \? 'online' : document\.data\?\.onlineMode === false \? 'offline' : 'unknown'/);
  assert.match(source, /existingServerIdentity && String\(existingServerIdentity\.discordUserId\) !== String\(account\.discordUserId\)/);
});

test('legacy player identities migrate into account, identity, and server-link records', () => {
  assert.match(source, /ensureGlobalPlayerAccount/);
  assert.match(source, /linkSource: 'legacy_migration'/);
  assert.match(source, /instanceId: 'legacy'/);
  assert.match(source, /PlayerIdentity\.find\(\{ discordUserId: userId \}\)/);
});

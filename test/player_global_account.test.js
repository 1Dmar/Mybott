const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const PlayerAccount = require('../bot/Models/PlayerAccount');
const MinecraftIdentity = require('../bot/Models/MinecraftIdentity');
const PlayerServerLink = require('../bot/Models/PlayerServerLink');
const PlayerCardSettings = require('../bot/Models/PlayerCardSettings');

const source = fs.readFileSync(require.resolve('../dash/index.js'), 'utf8');

test('player account is global and unique per Discord user', () => {
  assert.equal(PlayerAccount.schema.path('discordUserId').options.unique, true);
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
});

test('global account API returns scoped links and measured aggregate stats', () => {
  assert.match(source, /app\.get\('\/api\/player\/account', isAuthenticated/);
  assert.match(source, /app\.get\('\/api\/player\/servers', isAuthenticated/);
  assert.match(source, /getEligiblePlayerServers\(req\.user\.id, account\)/);
  assert.match(source, /globalStats/);
  assert.match(source, /measuredPlayerStats\(link\.serverId, identity\.uuid\)/);
  assert.match(source, /app\.patch\('\/api\/player\/card', isAuthenticated/);
  assert.match(source, /body\.bio\.trim\(\)\.slice\(0, 240\)/);
});

test('Player Center explains global account versus server-scoped activity', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /Global player account/);
  assert.match(page, /Server-scoped activity/);
  assert.match(page, /cracked\/offline accounts/i);
  assert.match(page, /\/api\/player\/account/);
  assert.match(page, /\/api\/player\/card/);
  assert.match(page, /id="publicEnabled"/);
  assert.match(page, /publicEnabled:\$\('publicEnabled'\)\.checked/);
});

test('experimental Player Center selects plugin servers without exposing manual server ID input', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /noindex,nofollow/);
  assert.match(page, /not linked from your Discord profile or the main Dashboard/);
  assert.match(page, /repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(page, /\/api\/player\/servers/);
  assert.match(page, /server ID entry is needed/);
  assert.doesNotMatch(page, /id="serverId"/);
  assert.match(source, /expectedUsername: selectedServer\.username \|\| null/);
});

test('server picker is populated from saved Minecraft game-server records, not Discord guilds', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(source, /ServerInfo\.find\(\{ javaIP: \{ \$type: 'string', \$ne: '' \} \}\)/);
  assert.match(source, /gameServerById = new Map/);
  assert.match(source, /name: String\(gameServer\.serverName/);
  assert.match(source, /canClaim: Boolean\(instance\)/);
  assert.match(page, /list comes from Minecraft Java server records saved in the game-server database, not from the user's Discord server list/);
  const claimRoute = source.slice(source.indexOf("app.post('/api/player/links/claim'"), source.indexOf("app.get('/api/player/links/claim/:id'"));
  assert.doesNotMatch(claimRoute, /getPlayerLinkServer/);
  assert.match(claimRoute, /plugin_not_registered/);
});

test('player link processing creates the global account and server link', () => {
  assert.match(source, /PlayerAccount\.findOneAndUpdate/);
  assert.match(source, /MinecraftIdentity\.findOneAndUpdate/);
  assert.match(source, /PlayerServerLink\.findOneAndUpdate/);
  assert.match(source, /accountType: 'unknown'/);
});

test('only plugin-reported authenticated online UUIDs can auto-link, scoped to the observed server', () => {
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

test('offline or unclassified identities retain server-by-server code proof in the player center', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /Cracked\/offline accounts still require a separate in-game code on every server/);
  assert.match(page, /server\.autoMatched\?'UUID matched'/);
  assert.match(page, /Generate one-time code for this server/);
  assert.match(source, /linkSource === 'online_uuid_match'/);
});

test('generated link code remains visible while polling updates a separate Arabic status message', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /id="claimStatus" role="status"/);
  assert.match(page, /const message=claimMessage\(claim\.status,claim\.rejectionReason\),status=\$\('claimStatus'\);if\(status\)status\.textContent=message/);
  assert.match(page, /سيظل الكود ظاهرًا حتى اكتمال الربط/);
  assert.match(page, /await load\(\);\$\('serverNotice'\)\.textContent=message/);
  assert.match(page, /claimMessage\(claim\.status,claim\.rejectionReason\)/);
  assert.match(source, /rejectionReason: 'username_mismatch'/);
  assert.match(source, /rejectionReason: 'wrong_server'/);
});

test('legacy identities are migrated into global account, identity, and server link layers', () => {
  assert.match(source, /ensureGlobalPlayerAccount/);
  assert.match(source, /linkSource: 'legacy_migration'/);
  assert.match(source, /instanceId: 'legacy'/);
  assert.match(source, /PlayerIdentity\.find\(\{ discordUserId: userId \}\)/);
});

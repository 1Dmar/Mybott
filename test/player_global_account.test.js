const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const PlayerAccount = require('../bot/Models/PlayerAccount');
const MinecraftIdentity = require('../bot/Models/MinecraftIdentity');
const PlayerServerLink = require('../bot/Models/PlayerServerLink');
const PlayerCardSettings = require('../bot/Models/PlayerCardSettings');
const PlayerLinkClaim = require('../bot/Models/PlayerLinkClaim');

const source = fs.readFileSync(require.resolve('../dash/index.js'), 'utf8');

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

test('Player Center keeps a concise server-scoped player card and global card settings', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /معلومات حساب اللاعب لهذا السيرفر/);
  assert.match(page, /id="playerDetail" class="panel" hidden/);
  assert.match(page, /\/api\/player\/account/);
  assert.match(page, /\/api\/player\/card/);
  assert.match(page, /id="publicEnabled"/);
  assert.match(page, /publicEnabled:\$\('publicEnabled'\)\.checked/);
  assert.match(page, /<details class="settings">/);
});

test('experimental Player Center selects plugin servers without exposing manual server ID input', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /noindex,nofollow/);
  assert.match(page, /repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(page, /id="serverSearch" class="search" type="search"/);
  assert.match(page, /class="server-tile"/);
  assert.match(page, /id="backToServers"/);
  assert.match(page, /\/api\/player\/servers/);
  assert.doesNotMatch(page, /id="serverId"/);
  assert.match(page, /sessionStorage\.setItem\('playerCenterServerId',selectedServerId\)/);
  const claimRoute = source.slice(source.indexOf("app.post('/api/player/links/claim'"), source.indexOf("app.get('/api/player/links/claim/:id'"));
  assert.doesNotMatch(claimRoute, /expectedUsername: selectedServer/);
  assert.match(source, /Username observations are display hints only/);
});

test('server picker is populated from saved Minecraft game-server records, not Discord guilds', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(source, /ServerInfo\.find\(\{ javaIP: \{ \$type: 'string', \$ne: '' \} \}\)/);
  assert.match(source, /gameServerById = new Map/);
  assert.match(source, /name: String\(gameServer\.serverName/);
  assert.match(source, /canClaim: Boolean\(instance\)/);
  assert.match(page, /اختر سيرفرًا مسجلًا فيه Plugin/);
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
  assert.match(page, /أنشئ كودًا واستخدمه داخل السيرفر لإثبات الحساب/);
  assert.match(page, /إصدار كود الربط/);
  assert.match(source, /linkSource === 'online_uuid_match'/);
});

test('generated link code polls for status and resumes pending claim after page refresh', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /id="claimStatus" role="status"/);
  assert.match(page, /pollClaim\(claim\.claimId\)/);
  assert.match(page, /claimText\(claim\.status,claim\.rejectionReason\)/);
  assert.match(page, /الـPlugin/);
  assert.match(page, /\/api\/player\/links\/claim\?serverId=/);
  assert.match(page, /cache:'no-store'/);
  assert.match(page, /sessionStorage\.setItem\(claimStorageKey\(\),JSON\.stringify\(\{claimId:data\.claimId,code:data\.code/);
  assert.match(page, /saved\?\.claimId===claim\.claimId&&saved\.expiresAt>Date\.now\(\)/);
  assert.match(source, /app\.get\('\/api\/player\/links\/claim', isAuthenticated/);
  assert.match(source, /createdAt: \{ \$gte: recentSince \}/);
  assert.match(source, /Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0/);
  assert.match(source, /Username observations are display hints only/);
  assert.match(source, /rejectionReason: 'wrong_server'/);
});

test('Player Center can cancel a pending claim and unlink only the selected server', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.ok(PlayerLinkClaim.schema.path('status').enumValues.includes('cancelled'));
  assert.match(page, /إلغاء طلب الربط/);
  assert.match(page, /إلغاء ربط الحساب من هذا السيرفر/);
  assert.match(page, /\/api\/player\/links\/claim\/'.*method:'DELETE'/);
  assert.match(page, /\/api\/player\/servers\/.*\/link/);
  assert.match(source, /app\.delete\('\/api\/player\/links\/claim\/:id'/);
  assert.match(source, /app\.delete\('\/api\/player\/servers\/:serverId\/link'/);
  assert.match(source, /\$addToSet: \{ excludedServerIds: serverId \}/);
  assert.match(source, /excludedServerIds: \{ \$ne: String\(document\.serverId\) \}/);
  assert.match(source, /\$pull: \{ excludedServerIds: String\(document\.serverId\) \}/);
});

test('legacy identities are migrated into global account, identity, and server link layers', () => {
  assert.match(source, /ensureGlobalPlayerAccount/);
  assert.match(source, /linkSource: 'legacy_migration'/);
  assert.match(source, /instanceId: 'legacy'/);
  assert.match(source, /PlayerIdentity\.find\(\{ discordUserId: userId \}\)/);
});

test('Player Center shows only linked servers until the user opens add-server mode', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /const linked=servers\.filter\(isServerLinked\)/);
  assert.match(page, /const available=servers\.filter\(server=>server\.canClaim&&!isServerLinked\(server\)\)/);
  assert.match(page, /id="addServerToggle"/);
  assert.match(page, /data-add-server/);
  assert.match(page, /id="serverSearchWrap" hidden/);
});

test('full unlink disables automatic linking and clears all player identity and card records', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /id="unlinkAccount"/);
  assert.match(page, /\/api\/player\/account\/link'.*method:'DELETE'/);
  assert.match(page, /تم إلغاء ربط الحساب بالكامل/);
  assert.match(source, /app\.delete\('\/api\/player\/account\/link'/);
  assert.match(source, /linkingDisabled: true/);
  assert.match(source, /MinecraftIdentity\.deleteMany\(\{ accountId: account\._id \}\)/);
  assert.match(source, /PlayerServerLink\.deleteMany\(\{ accountId: account\._id \}\)/);
  assert.match(source, /PlayerCardSettings\.deleteOne\(\{ accountId: account\._id \}\)/);
  assert.equal(PlayerAccount.schema.path('linkingDisabled').defaultValue, false);
});

test('official UUID linking is explained without a code and server unlink remains excluded from auto-link', () => {
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /حساب Minecraft أصلي ذو UUID رسمي/);
  assert.match(page, /تحديث حالة الربط/);
  assert.match(page, /pollForAutoLink/);
  assert.match(source, /linkingDisabled: \{ \$ne: true \}, excludedServerIds: \{ \$ne: String\(document\.serverId\) \}/);
  assert.match(source, /excludedServerIds \|\| \[\]\)\.map\(String\)\.includes\(serverId\)/);
});

test('processing claims reconcile to consumed when linked, or recover to pending/expired after timeout', () => {
  assert.match(source, /const PLAYER_CLAIM_PROCESSING_RECOVERY_MS = 90 \* 1000/);
  assert.match(source, /if \(linkExists\)[\s\S]*status: 'consumed'/);
  assert.match(source, /const nextStatus = new Date\(claim\.expiresAt\)[\s\S]*\? 'expired' : 'pending'/);
  assert.match(source, /claim = await reconcilePlayerClaim\(claim\);[\s\S]*if \(claim\.status !== 'pending'\)/);
  const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.html'), 'utf8');
  assert.match(page, /استلم الـPlugin الكود، جارٍ إكمال التحقق/);
  assert.match(page, /pollClaim\(claim\.claimId\)/);
});

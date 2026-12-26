const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const sharp = require('sharp');
const ServerAchievementConfig = require('../bot/Models/ServerAchievementConfig');
const ServerAchievementAward = require('../bot/Models/ServerAchievementAward');
const PlayerLinkClaim = require('../bot/Models/PlayerLinkClaim');
const {
  SERVER_ACHIEVEMENT_LIMIT,
  SERVER_ACHIEVEMENT_ICON_SIZE,
  normalizeServerAchievementDefinitions,
  normalizeServerAchievementIcon,
  getServerAchievementProgress,
} = require('../bot/utils/serverAchievements');

const dashboard = fs.readFileSync(require.resolve('../dash/index.js'), 'utf8');
const playerScript = fs.readFileSync(require.resolve('../dash/dashboard/pages/player.js'), 'utf8');
const plugin = fs.readFileSync(require.resolve('../plugin/src/main/java/com/promcbot/plugin/ProMcBotPlugin.java'), 'utf8');

test('server achievements are limited to five validated definitions per server', () => {
  assert.equal(SERVER_ACHIEVEMENT_LIMIT, 5);
  assert.ok(ServerAchievementConfig.schema.path('serverId').options.unique);
  assert.equal(ServerAchievementConfig.schema.path('achievements').options.validate([{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }, { id: '5' }]), true);
  assert.equal(ServerAchievementConfig.schema.path('achievements').options.validate(Array(6).fill({ id: 'too-many' })), false);
  assert.ok(ServerAchievementAward.schema.indexes().some(([fields, options]) => fields.serverId === 1 && fields.uuid === 1 && fields.achievementId === 1 && options.unique));
});

test('achievement definitions preserve saved IDs and reject unsupported or unsafe configuration', () => {
  const existing = [{ id: 'saved-achievement-id' }];
  const [updated, created] = normalizeServerAchievementDefinitions([
    { id: 'saved-achievement-id', title: 'First steps', description: 'Join this server.', icon: 'bx-log-in-circle', trigger: 'first_join', goal: 999 },
    { title: 'Regular', description: 'Return to play.', icon: 'bx-star', trigger: 'joins', goal: 10 },
  ], existing);
  assert.equal(updated.id, 'saved-achievement-id');
  assert.equal(updated.goal, 1);
  assert.match(created.id, /^[a-f0-9]{24}$/);
  assert.throws(() => normalizeServerAchievementDefinitions(Array(6).fill({})), /achievement_limit_exceeded/);
  assert.throws(() => normalizeServerAchievementDefinitions([{ title: 'x', description: 'y', icon: 'bx-star', trigger: 'commands', goal: 1 }]), /invalid_achievement_trigger/);
  assert.throws(() => normalizeServerAchievementDefinitions([{ title: 'x', description: 'y', icon: 'bx-star', trigger: 'joins', goal: 1 }]), /invalid_achievement_goal/);
  assert.throws(() => normalizeServerAchievementDefinitions([{ title: 'x', description: 'y', icon: 'bx-bomb', trigger: 'first_join' }]), /invalid_achievement_icon/);
});

test('custom achievement icons require a safe, exact-size image and are stored as normalized PNG', async () => {
  assert.equal(SERVER_ACHIEVEMENT_ICON_SIZE, 128);
  const png = await sharp({ create: { width: 128, height: 128, channels: 4, background: '#ff00ff' } }).png().toBuffer();
  const normalized = await normalizeServerAchievementIcon(`data:image/png;base64,${png.toString('base64')}`);
  assert.match(normalized, /^data:image\/png;base64,/);
  const metadata = await sharp(Buffer.from(normalized.split(',')[1], 'base64')).metadata();
  assert.deepEqual([metadata.width, metadata.height], [128, 128]);
  const [definition] = normalizeServerAchievementDefinitions([{
    title: 'Custom icon',
    description: 'Use the uploaded art.',
    icon: normalized,
    trigger: 'first_join',
    goal: 1,
  }]);
  assert.equal(definition.icon, normalized);

  const wrongSize = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#ff00ff' } }).png().toBuffer();
  await assert.rejects(normalizeServerAchievementIcon(`data:image/png;base64,${wrongSize.toString('base64')}`), /achievement_icon_dimensions/);
  await assert.rejects(normalizeServerAchievementIcon('data:image/svg+xml;base64,PHN2Zy8+'), /invalid_achievement_icon/);
  await assert.rejects(normalizeServerAchievementIcon(`data:image/jpeg;base64,${png.toString('base64')}`), /invalid_achievement_icon/);
});

test('supported achievement triggers are evaluated from recorded player telemetry', () => {
  const stats = { joins: 7, sessionSeconds: 3600, activeDays: 4, longestSessionSeconds: 900, weekendJoins: 2, consecutiveDays: 3 };
  assert.equal(getServerAchievementProgress('first_join', stats), 7);
  assert.equal(getServerAchievementProgress('joins', stats), 7);
  assert.equal(getServerAchievementProgress('playtime_minutes', stats), 60);
  assert.equal(getServerAchievementProgress('active_days', stats), 4);
  assert.equal(getServerAchievementProgress('long_session_minutes', stats), 15);
  assert.equal(getServerAchievementProgress('weekend_joins', stats), 2);
  assert.equal(getServerAchievementProgress('consecutive_days', stats), 3);
  assert.equal(getServerAchievementProgress('unknown', stats), 0);
});

test('player link completion is not lost to claim expiry and verified servers do not ask for a second code', () => {
  assert.ok(PlayerLinkClaim.schema.path('codeExpiresAt'));
  assert.equal(PlayerLinkClaim.schema.path('processingAttempts').defaultValue, 0);
  const expiryIndexes = PlayerLinkClaim.schema.indexes().filter(([fields]) => fields.expiresAt === 1);
  assert.equal(expiryIndexes.length, 1);
  assert.equal(expiryIndexes[0][1].expireAfterSeconds, 0);
  assert.match(dashboard, /codeExpiresAt = new Date\(now\.getTime\(\) \+ 2 \* 60 \* 1000\)/);
  assert.match(dashboard, /status: 'processing', codeExpiresAt/);
  assert.match(dashboard, /\$inc: \{ processingAttempts: 1 \}/);
  assert.match(dashboard, /codeExpiresAt: new Date\(now\.getTime\(\) \+ 10 \* 60 \* 1000\)/);
  assert.match(dashboard, /expiresAt: new Date\(now\.getTime\(\) \+ 24 \* 60 \* 60 \* 1000\)/);
  assert.match(playerScript, /if \(link \|\| server\.linked\)/);
  assert.match(playerScript, /restoreClaimState\(selectedServerId\)/);
  assert.match(dashboard, /app\.get\('\/api\/player\/links\/claim', isAuthenticated/);
  assert.match(playerScript, /showClaimPrompt\(`\$\{claimMessage\(result\.status/);
  assert.match(playerScript, /result\.status === 'pending' && Number\(result\.processingAttempts\) > 0/);
  assert.match(playerScript, /error\.code === 'player_claim_not_found'/);
  assert.match(playerScript, /Create link code/);
  const claimLinkUpdate = dashboard.match(/PlayerServerLink\.findOneAndUpdate\(\s*\{ accountId: account\._id, identityId: minecraftIdentity\._id, serverId: document\.serverId \},([\s\S]*?)\);/);
  assert.ok(claimLinkUpdate);
  assert.match(claimLinkUpdate[1], /\$set: \{ instanceId: document\.instanceId/);
  assert.doesNotMatch(claimLinkUpdate[1].split('$setOnInsert:')[1], /instanceId:/);
  const authenticatedLinkUpdate = dashboard.match(/PlayerServerLink\.findOneAndUpdate\(\s*\{ accountId: identity\.accountId, identityId: identity\._id, serverId: document\.serverId \},([\s\S]*?)\);/);
  assert.ok(authenticatedLinkUpdate);
  assert.match(authenticatedLinkUpdate[1], /\$set: \{ instanceId: document\.instanceId/);
  assert.doesNotMatch(authenticatedLinkUpdate[1].split('$setOnInsert:')[1], /instanceId:/);
});

test('plugin reports the join and leave evidence used to grant server badges', () => {
  assert.match(plugin, /enqueue\("player_join", data\("uuid"/);
  assert.match(plugin, /enqueue\("player_leave", data\("uuid"/);
  assert.match(plugin, /"sessionSeconds", duration/);
  assert.match(dashboard, /ServerAchievementAward\.updateOne/);
  assert.match(dashboard, /getServerAchievementProgress\(achievement\.trigger, stats\)/);
});

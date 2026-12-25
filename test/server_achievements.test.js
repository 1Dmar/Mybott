const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ServerAchievementConfig = require('../bot/Models/ServerAchievementConfig');
const ServerAchievementAward = require('../bot/Models/ServerAchievementAward');
const {
  SERVER_ACHIEVEMENT_LIMIT,
  normalizeServerAchievementDefinitions,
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
  assert.match(dashboard, /processingExpiresAt = new Date\(Date\.now\(\) \+ 2 \* 60 \* 1000\)/);
  assert.match(dashboard, /status: 'processing', expiresAt: processingExpiresAt/);
  assert.match(playerScript, /if \(link \|\| server\.linked\)/);
  assert.match(playerScript, /restoreClaimState\(selectedServerId\)/);
  assert.match(dashboard, /app\.get\('\/api\/player\/links\/claim', isAuthenticated/);
  assert.match(playerScript, /showClaimPrompt\(`\$\{claimMessage\(result\.status/);
  assert.match(playerScript, /Create link code/);
});

test('plugin reports the join and leave evidence used to grant server badges', () => {
  assert.match(plugin, /enqueue\("player_join", data\("uuid"/);
  assert.match(plugin, /enqueue\("player_leave", data\("uuid"/);
  assert.match(plugin, /"sessionSeconds", duration/);
  assert.match(dashboard, /ServerAchievementAward\.updateOne/);
  assert.match(dashboard, /getServerAchievementProgress\(achievement\.trigger, stats\)/);
});

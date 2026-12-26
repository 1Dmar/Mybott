const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const {
  PRESET_SECTIONS,
  BUILTIN_SERVER_PRESETS,
  getBuiltinPreset,
  validatePresetSections,
  normalizeWelcome,
  normalizeSmartActionKeys,
  normalizePresetAchievements,
  collectCurrentPresetSections,
  presetMatchesCurrent,
  buildApplyPlan,
  summarizePresetSections,
  isModerationLocked,
  lockedSmartActionKeys,
  hasLockedPremiumSection,
  stripLockedPresetSections,
  presetLockReport,
  redactLockedPresetSections,
} = require('../bot/utils/serverPresets');
const SavedServerPreset = require('../bot/Models/SavedServerPreset');
const { getSmartActionPreset } = require('../bot/utils/smartActions');
const { normalizeAutomod } = require('../dash/moderationConfig');

const dashboard = fs.readFileSync(require.resolve('../dash/index.js'), 'utf8');
const shared = fs.readFileSync(require.resolve('../dash/dashboard/shared.js'), 'utf8');
const page = fs.readFileSync(require.resolve('../dash/dashboard/pages/presets.html'), 'utf8');

const freeEntitlement = { plan: 'free', features: { 'automation.basic': true, 'automation.advanced': false, 'moderation.advanced': false } };
const proEntitlement = { plan: 'pro', features: { 'automation.basic': true, 'automation.advanced': true, 'moderation.advanced': true } };

test('built-in presets cover SMP and other server types with all four sections', () => {
  const ids = BUILTIN_SERVER_PRESETS.map(p => p.id);
  assert.ok(ids.includes('smp'), 'SMP preset exists');
  assert.ok(ids.includes('minigames'));
  assert.ok(ids.includes('skyblock'));
  assert.ok(ids.includes('network_hub'));
  assert.equal(new Set(ids).size, ids.length, 'preset ids are unique');
  for (const preset of BUILTIN_SERVER_PRESETS) {
    assert.ok(preset.name && preset.description && preset.serverType, `${preset.id} has metadata`);
    for (const section of PRESET_SECTIONS) {
      assert.ok(preset.sections[section] !== undefined, `${preset.id} defines ${section}`);
    }
  }
});

test('every built-in preset validates against the real settings validators', () => {
  for (const preset of BUILTIN_SERVER_PRESETS) {
    const sections = validatePresetSections(preset.sections);
    assert.deepEqual(Object.keys(sections).sort(), [...PRESET_SECTIONS].sort(), `${preset.id} round-trips`);
    // Normalized output must be idempotent.
    assert.deepEqual(validatePresetSections(sections), sections, `${preset.id} is stable`);
  }
});

test('SMP preset is tuned for survival servers', () => {
  const smp = getBuiltinPreset('smp');
  assert.equal(smp.serverType, 'smp');
  assert.equal(smp.sections.moderation.automod.enabled, true);
  assert.equal(smp.sections.moderation.automod.action, 'warn');
  assert.equal(smp.sections.moderation.automod.filters.invites, true);
  assert.equal(smp.sections.moderation.automod.filters.links, false);
  assert.match(smp.sections.welcome.message, /survival/i);
  assert.match(smp.sections.welcome.message, /\{player\}/);
  assert.match(smp.sections.welcome.message, /\{server\}/);
  assert.deepEqual(smp.sections.smartActions, ['server_offline', 'server_recovered', 'first_player']);
  assert.equal(smp.sections.achievements.length, 5);
  assert.ok(smp.sections.achievements.some(a => a.trigger === 'first_join'));
  assert.ok(smp.sections.achievements.some(a => a.trigger === 'active_days'));
});

test('preset validators reject unsafe or unsupported values', () => {
  assert.throws(() => normalizeWelcome({ enabled: true, message: '  ' }), /welcome_message_required/);
  assert.throws(() => normalizeSmartActionKeys('server_offline'), /smart_actions_must_be_array/);
  assert.throws(() => normalizeSmartActionKeys(['not_real']), /invalid_smart_action/);
  assert.throws(() => normalizeSmartActionKeys(['server_offline', 'server_recovered', 'first_player', 'player_join']), /smart_action_limit_exceeded/);
  assert.throws(() => normalizePresetAchievements([{ title: 'x', description: 'y', icon: 'bx-star', trigger: 'commands', goal: 1 }]), /invalid_achievement_trigger/);
  assert.throws(() => normalizePresetAchievements([{ title: 'x', description: 'y', icon: 'data:image/png;base64,AAAA', trigger: 'joins', goal: 2 }]), /invalid_achievement_icon/);
  assert.throws(() => validatePresetSections({}), /preset_sections_required/);
  assert.throws(() => validatePresetSections(null), /preset_sections_required/);
});

test('collectCurrentPresetSections snapshots live settings into preset sections', () => {
  const sections = collectCurrentPresetSections({
    guildSettings: { automod: { enabled: true, action: 'timeout', filters: { badwords: true }, limits: { spamCount: 9 } } },
    botConfig: { welcome: { minecraftEnabled: true, minecraftMessage: '&aHi {player}', minecraftAudience: 'first_join', minecraftDelaySeconds: 4, minecraftSoundEnabled: true, minecraftSound: 'LEVEL_UP' } },
    automationRules: [
      { preset: 'server_offline', enabled: true },
      { preset: 'player_join', enabled: false },
      { preset: null, enabled: true },
    ],
    achievementConfig: { achievements: [{ id: 'x'.repeat(24), title: 'First', description: 'Join', icon: 'bx-star', trigger: 'first_join', goal: 1 }] },
  });
  assert.equal(sections.moderation.automod.action, 'timeout');
  assert.equal(sections.moderation.automod.limits.spamCount, 9);
  assert.equal(sections.welcome.enabled, true);
  assert.equal(sections.welcome.audience, 'first_join');
  assert.equal(sections.welcome.delaySeconds, 4);
  assert.deepEqual(sections.smartActions, ['server_offline']);
  assert.equal(sections.achievements.length, 1);
  assert.equal(sections.achievements[0].id, undefined, 'saved preset achievements do not carry server-specific ids');
});

test('presetMatchesCurrent detects an already-applied preset', () => {
  const smp = getBuiltinPreset('smp');
  const normalized = validatePresetSections(smp.sections);
  assert.equal(presetMatchesCurrent(normalized, normalized), true);
  const drifted = JSON.parse(JSON.stringify(normalized));
  drifted.welcome.message = 'Something else';
  assert.equal(presetMatchesCurrent(normalized, drifted), false);
  // Sections the preset does not define do not block a match.
  assert.equal(presetMatchesCurrent({ welcome: normalized.welcome }, normalized), true);
});

test('buildApplyPlan skips Pro moderation and unentitled Smart Actions with reasons', () => {
  const smp = validatePresetSections(getBuiltinPreset('smp').sections);
  const freePlan = buildApplyPlan(smp, undefined, freeEntitlement, { hasSmartActionChannel: true });
  const bySection = Object.fromEntries(freePlan.map(item => [item.section, item]));
  assert.equal(bySection.moderation.status, 'skipped');
  assert.equal(bySection.moderation.reason, 'moderation_requires_pro');
  assert.equal(bySection.welcome.status, 'ready');
  assert.equal(bySection.smartActions.status, 'ready');
  assert.equal(bySection.achievements.status, 'ready');

  const noChannel = buildApplyPlan(smp, undefined, proEntitlement, { hasSmartActionChannel: false });
  assert.equal(noChannel.find(i => i.section === 'smartActions').reason, 'smart_action_channel_required');

  const weekly = validatePresetSections({ smartActions: ['server_offline', 'weekly_summary'] });
  const partial = buildApplyPlan(weekly, ['smartActions'], freeEntitlement, { hasSmartActionChannel: true });
  assert.equal(partial[0].status, 'partial');
  assert.deepEqual(partial[0].lockedKeys, ['weekly_summary']);
  assert.deepEqual(partial[0].readyKeys, ['server_offline']);

  const proPlan = buildApplyPlan(smp, undefined, proEntitlement, { hasSmartActionChannel: true });
  assert.ok(proPlan.every(item => item.status === 'ready'));
});

test('summarizePresetSections produces dashboard-safe summaries', () => {
  const smp = getBuiltinPreset('smp');
  const summary = summarizePresetSections(smp.sections);
  assert.equal(summary.moderation.enabled, true);
  assert.equal(summary.welcome.enabled, true);
  assert.deepEqual(summary.smartActions.names, ['Server Offline', 'Server Recovered', 'First Player']);
  assert.equal(summary.achievements.count, 5);
  assert.ok(summary.achievements.titles.includes('First Steps'));
});

test('saved preset model stores sections per server with the expected indexes', () => {
  assert.ok(SavedServerPreset.schema.path('serverId').options.index);
  assert.ok(SavedServerPreset.schema.path('name').options.required);
  assert.ok(SavedServerPreset.schema.path('sections').options.required);
  assert.ok(SavedServerPreset.schema.indexes().some(([fields]) => fields.serverId === 1 && fields.createdAt === -1));
  const doc = new SavedServerPreset({
    serverId: '123456789012345678',
    name: 'My SMP',
    sections: validatePresetSections(getBuiltinPreset('smp').sections),
    createdBy: 'user-1',
  });
  assert.equal(doc.validateSync(), undefined);
});

test('every built-in Smart Action key referenced by presets exists in the library', () => {
  for (const preset of BUILTIN_SERVER_PRESETS) {
    for (const key of preset.sections.smartActions) {
      assert.ok(getSmartActionPreset(key), `${preset.id} references unknown Smart Action ${key}`);
    }
  }
});

test('dashboard exposes preset list, save-current, create, apply and delete routes', () => {
  assert.match(dashboard, /app\.get\('\/api\/guilds\/:guildId\/server-presets'/);
  assert.match(dashboard, /server-presets\/save-current/);
  assert.match(dashboard, /server-presets\/:presetId\/apply/);
  assert.match(dashboard, /app\.delete\('\/api\/guilds\/:guildId\/server-presets\/:presetId'/);
  assert.match(dashboard, /'presets'/, 'presets page is registered in serverPages');
  assert.match(dashboard, /server_preset_applied/, 'apply is audited');
});

test('sidebar and presets page are wired to the preset API', () => {
  assert.match(shared, /Server Presets/);
  assert.match(shared, /'presets'/);
  assert.match(page, /Saved Server Presets/);
  assert.match(page, /server-presets/);
  assert.match(page, /Save current settings/);
  assert.match(page, /data-apply/);
});

test('premium sections stay locked for Free servers in every preset path', () => {
  const smp = validatePresetSections(getBuiltinPreset('smp').sections);
  assert.equal(isModerationLocked(freeEntitlement), true);
  assert.equal(isModerationLocked(proEntitlement), false);
  assert.equal(isModerationLocked({ plan: 'ultimate', features: { 'moderation.advanced': true } }), false);
  assert.equal(isModerationLocked(null), true);
  assert.deepEqual(lockedSmartActionKeys(['server_offline', 'weekly_summary'], freeEntitlement), ['weekly_summary']);
  assert.deepEqual(lockedSmartActionKeys(['server_offline'], proEntitlement), []);
  assert.equal(hasLockedPremiumSection(smp, freeEntitlement), true);
  assert.equal(hasLockedPremiumSection(smp, proEntitlement), false);

  const report = presetLockReport(smp, freeEntitlement);
  assert.equal(report.moderation, true);
  assert.deepEqual(report.smartActions, []);
  const proReport = presetLockReport(smp, proEntitlement);
  assert.equal(proReport.moderation, false);
});

test('stripLockedPresetSections removes moderation and advanced actions for Free, keeps free sections', () => {
  const sections = validatePresetSections({
    moderation: { automod: { enabled: true, action: 'ban' } },
    welcome: { enabled: true, message: 'Hi {player}' },
    smartActions: ['server_offline', 'weekly_summary'],
    achievements: [{ title: 'First', description: 'Join', icon: 'bx-star', trigger: 'first_join', goal: 1 }],
  });
  const stripped = stripLockedPresetSections(sections, freeEntitlement);
  assert.equal(stripped.moderation, undefined);
  assert.deepEqual(stripped.smartActions, ['server_offline']);
  assert.equal(stripped.welcome.message, 'Hi {player}');
  assert.equal(stripped.achievements.length, 1);
  // Pro keeps everything, and stripping never mutates the source sections.
  assert.deepEqual(stripLockedPresetSections(sections, proEntitlement), sections);
  assert.equal(sections.moderation.automod.action, 'ban');
});

test('redactLockedPresetSections hides premium payloads from unentitled clients only', () => {
  const smp = validatePresetSections(getBuiltinPreset('smp').sections);
  const redacted = redactLockedPresetSections(smp, freeEntitlement);
  assert.equal(redacted.moderation.locked, true);
  assert.equal(redacted.moderation.automod, undefined);
  assert.equal(redacted.welcome.message, smp.welcome.message);
  assert.deepEqual(redacted.smartActions, smp.smartActions);
  const proView = redactLockedPresetSections(smp, proEntitlement);
  assert.deepEqual(proView, smp);
  // Redaction must not mutate the built-in definition.
  assert.equal(getBuiltinPreset('smp').sections.moderation.automod.enabled, true);
});

test('preset routes re-check entitlement server-side and never trust the client', () => {
  assert.match(dashboard, /stripLockedPresetSections\(await loadCurrentPresetSections/);
  assert.match(dashboard, /stripLockedPresetSections\(validatePresetSections\(req\.body\?\.sections\)/);
  assert.match(dashboard, /feature_requires_pro/);
  assert.match(dashboard, /redactLockedPresetSections\(preset\.sections, entitlement\)/);
  assert.match(dashboard, /presetLockReport\(sections, entitlement\)/);
});

test('AutoMod runtime refuses to run without Pro entitlement', () => {
  const automod = fs.readFileSync(require.resolve('../bot/systems/AutoMod.js'), 'utf8');
  assert.match(automod, /checkModerationEntitlement/);
  assert.match(automod, /if \(!entitlement\.ok\) return \{ violations: \[\] \}/);
});

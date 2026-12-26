'use strict';

/**
 * Saved Server Presets.
 *
 * A preset is a named bundle of the four server-facing settings areas:
 *   - moderation    (GuildSettings.automod)
 *   - welcome       (BotConfig.welcome.minecraft*)
 *   - smartActions  (AutomationRule rows with a preset key)
 *   - achievements  (ServerAchievementConfig.achievements, max 5)
 *
 * Built-in presets are tuned per Minecraft server type (SMP, Minigames, ...).
 * Server owners can also save their current live settings as a custom preset
 * and re-apply it later. Applying a preset never touches anything outside
 * these four sections, and every section is applied independently so a
 * locked feature (for example Pro moderation) is skipped with a reason
 * instead of failing the whole apply.
 */

const { SMART_ACTION_LIBRARY, getSmartActionPreset } = require('./smartActions');
const { SERVER_ACHIEVEMENT_LIMIT, SERVER_ACHIEVEMENT_ICONS, normalizeServerAchievementDefinitions } = require('./serverAchievements');
const { normalizeAutomod } = require('../../dash/moderationConfig');
const { hasFeature } = require('./entitlements');

const PRESET_SECTIONS = Object.freeze(['moderation', 'welcome', 'smartActions', 'achievements']);
const MAX_SAVED_PRESETS_PER_SERVER = 20;
const MAX_ENABLED_SMART_ACTIONS = 3; // mirrors the Smart Actions dashboard limit
const WELCOME_SOUNDS = Object.freeze(['ORB_PICKUP', 'LEVEL_UP', 'NOTE_PLING', 'VILLAGER_YES', 'ANVIL_LAND']);
const MAX_PRESET_NAME_LENGTH = 60;
const MAX_PRESET_DESCRIPTION_LENGTH = 200;

function freezePreset(preset) {
  return Object.freeze({
    ...preset,
    sections: Object.freeze(JSON.parse(JSON.stringify(preset.sections))),
  });
}

const BUILTIN_SERVER_PRESETS = Object.freeze([
  freezePreset({
    id: 'smp',
    name: 'SMP Survival',
    icon: 'bx-leaf',
    serverType: 'smp',
    tagline: 'Friendly long-term survival with room to grow.',
    description: 'Balanced moderation, a warm first-join welcome and survival milestones that reward players who settle in and stay active.',
    recommendedFor: ['Survival multiplayer', 'Whitelisted or open SMP', 'Community-first servers'],
    sections: {
      moderation: {
        automod: {
          enabled: true,
          action: 'warn',
          logChannel: '',
          filters: { badwords: true, caps: true, spam: true, invites: true, links: false, mentions: true },
          limits: { capsPercentage: 70, spamCount: 5, spamInterval: 5000, maxMentions: 5 },
        },
      },
      welcome: {
        enabled: true,
        message: '&aWelcome to {server}, {player}! &fYou joined a survival world — be kind, build something great, and check the rules channel first.',
        audience: 'every_join',
        delaySeconds: 3,
        soundEnabled: true,
        sound: 'LEVEL_UP',
      },
      smartActions: ['server_offline', 'server_recovered', 'first_player'],
      achievements: [
        { title: 'First Steps', description: 'Join the SMP world for the first time.', icon: 'bx-log-in-circle', trigger: 'first_join', goal: 1 },
        { title: 'Getting Settled', description: 'Join the server 10 times.', icon: 'bx-leaf', trigger: 'joins', goal: 10 },
        { title: 'Time Well Spent', description: 'Play for 60 minutes in total.', icon: 'bx-time-five', trigger: 'playtime_minutes', goal: 60 },
        { title: 'Regular', description: 'Play on 7 different days.', icon: 'bx-calendar-check', trigger: 'active_days', goal: 7 },
        { title: 'Marathon Session', description: 'Stay in one session for 60 minutes.', icon: 'bx-run', trigger: 'long_session_minutes', goal: 60 },
      ],
    },
  }),
  freezePreset({
    id: 'minigames',
    name: 'Minigames',
    icon: 'bx-game',
    serverType: 'minigames',
    tagline: 'Fast rounds, quick joins, zero tolerance for spam.',
    description: 'Stricter, faster moderation for high-traffic lobbies, an instant welcome for every join and alerts for busy moments.',
    recommendedFor: ['Minigame networks', 'Lobby and hub servers', 'High player turnover'],
    sections: {
      moderation: {
        automod: {
          enabled: true,
          action: 'timeout',
          logChannel: '',
          filters: { badwords: true, caps: true, spam: true, invites: true, links: true, mentions: true },
          limits: { capsPercentage: 60, spamCount: 4, spamInterval: 4000, maxMentions: 3 },
        },
      },
      welcome: {
        enabled: true,
        message: '&bWelcome to {server}, {player}! &fPick a game from the lobby menu and good luck!',
        audience: 'every_join',
        delaySeconds: 0,
        soundEnabled: true,
        sound: 'NOTE_PLING',
      },
      smartActions: ['server_offline', 'player_count_high', 'first_player'],
      achievements: [
        { title: 'First Game', description: 'Join the server for the first time.', icon: 'bx-log-in-circle', trigger: 'first_join', goal: 1 },
        { title: 'Queue Regular', description: 'Join the server 25 times.', icon: 'bx-door-open', trigger: 'joins', goal: 25 },
        { title: 'Weekend Warrior', description: 'Join on 3 weekends.', icon: 'bx-sparkles', trigger: 'weekend_joins', goal: 3 },
        { title: 'Long Session', description: 'Stay in one session for 30 minutes.', icon: 'bx-time-five', trigger: 'long_session_minutes', goal: 30 },
        { title: 'Comeback', description: 'Play on 3 different days.', icon: 'bx-calendar-check', trigger: 'active_days', goal: 3 },
      ],
    },
  }),
  freezePreset({
    id: 'skyblock',
    name: 'Skyblock',
    icon: 'bx-cloud',
    serverType: 'skyblock',
    tagline: 'Islands, progression and long building sessions.',
    description: 'Warn-first moderation, a friendly welcome and milestones built around island progression and longer play sessions.',
    recommendedFor: ['Skyblock servers', 'Island progression', 'Economy-focused servers'],
    sections: {
      moderation: {
        automod: {
          enabled: true,
          action: 'warn',
          logChannel: '',
          filters: { badwords: true, caps: true, spam: true, invites: true, links: false, mentions: true },
          limits: { capsPercentage: 70, spamCount: 5, spamInterval: 5000, maxMentions: 4 },
        },
      },
      welcome: {
        enabled: true,
        message: '&3Welcome to your island adventure, {player}! &fStart with /is and visit {online} players online now.',
        audience: 'every_join',
        delaySeconds: 2,
        soundEnabled: true,
        sound: 'LEVEL_UP',
      },
      smartActions: ['server_offline', 'first_player', 'player_count_high'],
      achievements: [
        { title: 'Island Arrival', description: 'Join the server for the first time.', icon: 'bx-log-in-circle', trigger: 'first_join', goal: 1 },
        { title: 'Island Regular', description: 'Join the server 10 times.', icon: 'bx-world', trigger: 'joins', goal: 10 },
        { title: 'Dedicated Miner', description: 'Play for 120 minutes in total.', icon: 'bx-time-five', trigger: 'playtime_minutes', goal: 120 },
        { title: 'Island Keeper', description: 'Play on 7 different days.', icon: 'bx-calendar-check', trigger: 'active_days', goal: 7 },
        { title: 'Weekend Builder', description: 'Join on 3 weekends.', icon: 'bx-sparkles', trigger: 'weekend_joins', goal: 3 },
      ],
    },
  }),
  freezePreset({
    id: 'creative_plot',
    name: 'Creative & Plots',
    icon: 'bx-palette',
    serverType: 'creative',
    tagline: 'Relaxed chat, builders welcome, long creative sessions.',
    description: 'Light-touch moderation so builders can share links and chat freely, with a calm first-join welcome and playtime milestones.',
    recommendedFor: ['Creative servers', 'Plot worlds', 'Build teams'],
    sections: {
      moderation: {
        automod: {
          enabled: true,
          action: 'warn',
          logChannel: '',
          filters: { badwords: true, caps: false, spam: true, invites: false, links: false, mentions: true },
          limits: { capsPercentage: 80, spamCount: 6, spamInterval: 5000, maxMentions: 6 },
        },
      },
      welcome: {
        enabled: true,
        message: '&dWelcome to {server}, {player}! &fGrab a plot, claim your space and happy building.',
        audience: 'first_join',
        delaySeconds: 1,
        soundEnabled: true,
        sound: 'VILLAGER_YES',
      },
      smartActions: ['server_offline', 'server_recovered', 'telemetry_delayed'],
      achievements: [
        { title: 'First Plot', description: 'Join the server for the first time.', icon: 'bx-log-in-circle', trigger: 'first_join', goal: 1 },
        { title: 'Builder', description: 'Play for 120 minutes in total.', icon: 'bx-time-five', trigger: 'playtime_minutes', goal: 120 },
        { title: 'Dedicated', description: 'Play on 7 different days.', icon: 'bx-calendar-check', trigger: 'active_days', goal: 7 },
        { title: 'On a Streak', description: 'Play 3 days in a row.', icon: 'bx-bolt-circle', trigger: 'consecutive_days', goal: 3 },
        { title: 'Long Build', description: 'Stay in one session for 90 minutes.', icon: 'bx-run', trigger: 'long_session_minutes', goal: 90 },
      ],
    },
  }),
  freezePreset({
    id: 'vanilla_friendly',
    name: 'Vanilla Friendly',
    icon: 'bx-heart',
    serverType: 'vanilla',
    tagline: 'Closest to pure vanilla, with a gentle safety net.',
    description: 'Minimal moderation that only catches abuse and spam, a quiet first-join greeting and gentle milestones for a small community.',
    recommendedFor: ['Small vanilla servers', 'Friend groups', 'No-griefing community servers'],
    sections: {
      moderation: {
        automod: {
          enabled: true,
          action: 'warn',
          logChannel: '',
          filters: { badwords: true, caps: false, spam: true, invites: false, links: false, mentions: false },
          limits: { capsPercentage: 80, spamCount: 6, spamInterval: 6000, maxMentions: 8 },
        },
      },
      welcome: {
        enabled: true,
        message: '&aHey {player}, welcome to {server}! &fThis is a friendly vanilla world — have fun.',
        audience: 'first_join',
        delaySeconds: 1,
        soundEnabled: false,
        sound: 'ORB_PICKUP',
      },
      smartActions: ['server_offline', 'server_recovered'],
      achievements: [
        { title: 'Welcome In', description: 'Join the server for the first time.', icon: 'bx-log-in-circle', trigger: 'first_join', goal: 1 },
        { title: 'Coming Back', description: 'Join the server 5 times.', icon: 'bx-door-open', trigger: 'joins', goal: 5 },
        { title: 'Settling In', description: 'Play for 30 minutes in total.', icon: 'bx-time-five', trigger: 'playtime_minutes', goal: 30 },
        { title: 'Regular Face', description: 'Play on 3 different days.', icon: 'bx-calendar-check', trigger: 'active_days', goal: 3 },
      ],
    },
  }),
  freezePreset({
    id: 'network_hub',
    name: 'Network Hub',
    icon: 'bx-server',
    serverType: 'network',
    tagline: 'Strict, visible protection for a multi-server network.',
    description: 'The strictest moderation profile with timeouts, instant welcomes for hub traffic and staff alerts for outages and peak load.',
    recommendedFor: ['Networks and hubs', 'Large public servers', 'Multi-mode networks'],
    sections: {
      moderation: {
        automod: {
          enabled: true,
          action: 'timeout',
          logChannel: '',
          filters: { badwords: true, caps: true, spam: true, invites: true, links: true, mentions: true },
          limits: { capsPercentage: 60, spamCount: 4, spamInterval: 4000, maxMentions: 3 },
        },
      },
      welcome: {
        enabled: true,
        message: '&6Welcome to {server}, {player}! &fChoose a realm from the menu — {online} players are online.',
        audience: 'every_join',
        delaySeconds: 0,
        soundEnabled: true,
        sound: 'ORB_PICKUP',
      },
      smartActions: ['server_offline', 'telemetry_delayed', 'player_count_high'],
      achievements: [
        { title: 'Network Arrival', description: 'Join the server for the first time.', icon: 'bx-log-in-circle', trigger: 'first_join', goal: 1 },
        { title: 'Explorer', description: 'Join the server 10 times.', icon: 'bx-world', trigger: 'joins', goal: 10 },
        { title: 'Committed', description: 'Play for 120 minutes in total.', icon: 'bx-time-five', trigger: 'playtime_minutes', goal: 120 },
        { title: 'Daily Player', description: 'Play on 7 different days.', icon: 'bx-calendar-check', trigger: 'active_days', goal: 7 },
        { title: 'Streak', description: 'Play 5 days in a row.', icon: 'bx-bolt-circle', trigger: 'consecutive_days', goal: 5 },
      ],
    },
  }),
]);

function getBuiltinPreset(id) {
  const preset = BUILTIN_SERVER_PRESETS.find(item => item.id === String(id || '').trim());
  return preset ? JSON.parse(JSON.stringify(preset)) : null;
}

function normalizeWelcome(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const message = String(source.message || '').trim().slice(0, 500);
  const enabled = source.enabled === true;
  if (enabled && !message) throw new Error('welcome_message_required');
  return {
    enabled,
    message,
    audience: ['every_join', 'first_join'].includes(source.audience) ? source.audience : 'every_join',
    delaySeconds: Math.max(0, Math.min(10, Number.isFinite(Number(source.delaySeconds)) ? Math.round(Number(source.delaySeconds)) : 0)),
    soundEnabled: source.soundEnabled === true,
    sound: WELCOME_SOUNDS.includes(source.sound) ? source.sound : 'ORB_PICKUP',
  };
}

function normalizeSmartActionKeys(value) {
  if (!Array.isArray(value)) throw new Error('smart_actions_must_be_array');
  const keys = [];
  for (const raw of value) {
    const key = String(raw || '').trim();
    if (!key) continue;
    if (!getSmartActionPreset(key)) throw new Error('invalid_smart_action');
    if (!keys.includes(key)) keys.push(key);
  }
  if (keys.length > MAX_ENABLED_SMART_ACTIONS) throw new Error('smart_action_limit_exceeded');
  return keys;
}

function normalizePresetAchievements(value) {
  if (!Array.isArray(value)) throw new Error('achievements_must_be_array');
  if (value.length > SERVER_ACHIEVEMENT_LIMIT) throw new Error('achievement_limit_exceeded');
  // Saved presets only store built-in icons (no uploaded images), which keeps
  // a preset small and portable between servers.
  const prepared = value.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('invalid_achievement');
    if (!SERVER_ACHIEVEMENT_ICONS.includes(String(item.icon || ''))) throw new Error('invalid_achievement_icon');
    return { title: item.title, description: item.description, icon: item.icon, trigger: item.trigger, goal: item.goal };
  });
  // Reuse the canonical validator (trigger ranges, title/description limits).
  return normalizeServerAchievementDefinitions(prepared, []).map(({ id, ...rest }) => rest);
}

/**
 * Validate and normalize a preset payload (used for saved custom presets and
 * to verify built-ins). Only the sections present in the input are kept.
 */
function validatePresetSections(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('preset_sections_required');
  const sections = {};
  if (input.moderation !== undefined && input.moderation !== null) {
    const automod = input.moderation.automod && typeof input.moderation.automod === 'object' ? input.moderation.automod : input.moderation;
    sections.moderation = { automod: normalizeAutomod(automod) };
  }
  if (input.welcome !== undefined && input.welcome !== null) {
    sections.welcome = normalizeWelcome(input.welcome);
  }
  if (input.smartActions !== undefined && input.smartActions !== null) {
    sections.smartActions = normalizeSmartActionKeys(input.smartActions);
  }
  if (input.achievements !== undefined && input.achievements !== null) {
    sections.achievements = normalizePresetAchievements(input.achievements);
  }
  if (!Object.keys(sections).length) throw new Error('preset_sections_required');
  return sections;
}

function normalizePresetName(value) {
  const name = String(value || '').trim().slice(0, MAX_PRESET_NAME_LENGTH);
  if (!name) throw new Error('preset_name_required');
  return name;
}

/** Snapshot the four live setting areas into preset sections (pure). */
function collectCurrentPresetSections({ guildSettings, botConfig, automationRules, achievementConfig } = {}) {
  const sections = {};

  sections.moderation = { automod: normalizeAutomod(guildSettings?.automod) };

  const welcome = botConfig?.welcome || {};
  sections.welcome = {
    enabled: welcome.minecraftEnabled === true,
    message: String(welcome.minecraftMessage || ''),
    audience: welcome.minecraftAudience === 'first_join' ? 'first_join' : 'every_join',
    delaySeconds: Math.max(0, Math.min(10, Number(welcome.minecraftDelaySeconds) || 0)),
    soundEnabled: welcome.minecraftSoundEnabled === true,
    sound: WELCOME_SOUNDS.includes(welcome.minecraftSound) ? welcome.minecraftSound : 'ORB_PICKUP',
  };

  const enabledKeys = (automationRules || [])
    .filter(rule => rule && rule.enabled && rule.preset)
    .map(rule => String(rule.preset));
  sections.smartActions = SMART_ACTION_LIBRARY
    .map(preset => preset.key)
    .filter(key => enabledKeys.includes(key))
    .slice(0, MAX_ENABLED_SMART_ACTIONS);

  sections.achievements = (achievementConfig?.achievements || []).slice(0, SERVER_ACHIEVEMENT_LIMIT).map(item => ({
    title: String(item.title || ''),
    description: String(item.description || ''),
    icon: String(item.icon || ''),
    trigger: String(item.trigger || ''),
    goal: Number(item.goal) || 1,
  }));

  return sections;
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

// ── Premium locking ───────────────────────────────────────────────
// Premium sections (moderation.advanced, automation.advanced) must never be
// usable by a server without the required plan — not via apply, not via
// saving a snapshot/copy, and not via direct API calls. The helpers below
// are the single enforcement point used by every preset route.

function isModerationLocked(entitlement) {
  return !hasFeature(entitlement, 'moderation.advanced');
}

function lockedSmartActionKeys(keys, entitlement) {
  return (keys || []).filter(key => {
    const preset = getSmartActionPreset(key);
    return !preset || !hasFeature(entitlement, preset.feature);
  });
}

function hasLockedPremiumSection(sections, entitlement) {
  if (!sections || typeof sections !== 'object') return false;
  if (sections.moderation !== undefined && isModerationLocked(entitlement)) return true;
  if (Array.isArray(sections.smartActions) && lockedSmartActionKeys(sections.smartActions, entitlement).length) return true;
  return false;
}

/**
 * Return a copy of `sections` with every premium-locked part removed:
 * moderation is dropped entirely for non-Pro servers, and Smart Action keys
 * the plan does not include are filtered out. Free sections (welcome,
 * achievements, basic Smart Actions) are always kept.
 */
function stripLockedPresetSections(sections, entitlement) {
  if (!sections || typeof sections !== 'object') return {};
  const cleaned = JSON.parse(JSON.stringify(sections));
  if (cleaned.moderation !== undefined && isModerationLocked(entitlement)) delete cleaned.moderation;
  if (Array.isArray(cleaned.smartActions)) {
    cleaned.smartActions = cleaned.smartActions.filter(key => !lockedSmartActionKeys([key], entitlement).includes(key));
  }
  return cleaned;
}

/** Per-section lock report used by the API and the dashboard. */
function presetLockReport(sections, entitlement) {
  const report = { moderation: false, smartActions: [] };
  if (!sections || typeof sections !== 'object') return report;
  if (sections.moderation !== undefined) report.moderation = isModerationLocked(entitlement);
  if (Array.isArray(sections.smartActions)) report.smartActions = lockedSmartActionKeys(sections.smartActions, entitlement);
  return report;
}

/**
 * Redact premium section payloads for display to a server that cannot use
 * them. The preset definition itself is unchanged (built-ins stay intact);
 * only the copy sent to an unentitled client is locked.
 */
function redactLockedPresetSections(sections, entitlement) {
  if (!sections || typeof sections !== 'object') return sections;
  const copy = JSON.parse(JSON.stringify(sections));
  if (copy.moderation !== undefined && isModerationLocked(entitlement)) {
    copy.moderation = { locked: true, requiredFeature: 'moderation.advanced', requiredPlan: 'pro' };
  }
  if (Array.isArray(copy.smartActions)) {
    const locked = new Set(lockedSmartActionKeys(copy.smartActions, entitlement));
    if (locked.size) {
      copy.smartActions = copy.smartActions.map(key => (locked.has(key)
        ? { key, locked: true, requiredFeature: getSmartActionPreset(key)?.feature || 'automation.advanced', requiredPlan: 'pro' }
        : key));
    }
  }
  return copy;
}

/** True when every section the preset defines matches the current snapshot. */
function presetMatchesCurrent(presetSections, currentSections) {
  if (!presetSections || !currentSections) return false;
  return PRESET_SECTIONS.every(section => {
    if (presetSections[section] === undefined) return true;
    return stableStringify(presetSections[section]) === stableStringify(currentSections[section]);
  });
}

/**
 * Decide, per requested section, whether it can be applied right now.
 * `options.hasSmartActionChannel` must be true for Smart Actions to run.
 */
function buildApplyPlan(sections, requestedSections, entitlement, options = {}) {
  const wanted = new Set(
    (Array.isArray(requestedSections) && requestedSections.length ? requestedSections : PRESET_SECTIONS)
      .filter(section => PRESET_SECTIONS.includes(section) && sections?.[section] !== undefined),
  );
  const plan = [];
  for (const section of PRESET_SECTIONS) {
    if (!wanted.has(section)) continue;
    if (section === 'moderation') {
      plan.push(hasFeature(entitlement, 'moderation.advanced')
        ? { section, status: 'ready' }
        : { section, status: 'skipped', reason: 'moderation_requires_pro' });
    } else if (section === 'smartActions') {
      const keys = sections.smartActions || [];
      if (!keys.length) {
        plan.push({ section, status: 'skipped', reason: 'no_smart_actions_in_preset' });
      } else if (!options.hasSmartActionChannel) {
        plan.push({ section, status: 'skipped', reason: 'smart_action_channel_required' });
      } else {
        const locked = keys.filter(key => !hasFeature(entitlement, getSmartActionPreset(key)?.feature));
        plan.push(locked.length
          ? { section, status: 'partial', reason: 'smart_actions_require_plan', lockedKeys: locked, readyKeys: keys.filter(key => !locked.includes(key)) }
          : { section, status: 'ready' });
      }
    } else {
      plan.push({ section, status: 'ready' });
    }
  }
  return plan;
}

function summarizePresetSections(sections = {}) {
  const summary = {};
  if (sections.moderation) {
    summary.moderation = {
      enabled: sections.moderation.automod?.enabled === true,
      action: sections.moderation.automod?.action || 'warn',
    };
  }
  if (sections.welcome) {
    summary.welcome = {
      enabled: sections.welcome.enabled === true,
      audience: sections.welcome.audience || 'every_join',
      messagePreview: String(sections.welcome.message || '').slice(0, 120),
    };
  }
  if (sections.smartActions) {
    summary.smartActions = {
      count: sections.smartActions.length,
      names: sections.smartActions.map(key => getSmartActionPreset(key)?.name || key),
    };
  }
  if (sections.achievements) {
    summary.achievements = {
      count: sections.achievements.length,
      titles: sections.achievements.map(item => String(item.title || '')).filter(Boolean),
    };
  }
  return summary;
}

module.exports = {
  PRESET_SECTIONS,
  MAX_SAVED_PRESETS_PER_SERVER,
  MAX_ENABLED_SMART_ACTIONS,
  WELCOME_SOUNDS,
  MAX_PRESET_NAME_LENGTH,
  MAX_PRESET_DESCRIPTION_LENGTH,
  BUILTIN_SERVER_PRESETS,
  getBuiltinPreset,
  normalizeWelcome,
  normalizeSmartActionKeys,
  normalizePresetAchievements,
  validatePresetSections,
  normalizePresetName,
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
  stableStringify,
};

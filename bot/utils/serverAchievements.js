'use strict';

const crypto = require('crypto');

const SERVER_ACHIEVEMENT_LIMIT = 5;
const SERVER_ACHIEVEMENT_TRIGGERS = Object.freeze({
  first_join: { label: 'First time joining', min: 1, max: 1, metric: stats => stats.joins, unit: 'first join' },
  joins: { label: 'Join the server', min: 2, max: 10000, metric: stats => stats.joins, unit: 'joins' },
  playtime_minutes: { label: 'Total play time', min: 10, max: 100000, metric: stats => Math.floor(stats.sessionSeconds / 60), unit: 'minutes played' },
  active_days: { label: 'Play on different days', min: 2, max: 3650, metric: stats => stats.activeDays, unit: 'active days' },
  long_session_minutes: { label: 'Complete a long session', min: 5, max: 1440, metric: stats => Math.floor(stats.longestSessionSeconds / 60), unit: 'minutes in one session' },
  weekend_joins: { label: 'Join on weekends', min: 1, max: 10000, metric: stats => stats.weekendJoins, unit: 'weekend joins' },
  consecutive_days: { label: 'Play several days in a row', min: 3, max: 90, metric: stats => stats.consecutiveDays, unit: 'consecutive days' },
});
const SERVER_ACHIEVEMENT_ICONS = Object.freeze([
  'bx-log-in-circle', 'bx-door-open', 'bx-time-five', 'bx-calendar-check', 'bx-run',
  'bx-world', 'bx-sparkles', 'bx-shield-quarter', 'bx-star', 'bx-diamond',
  'bx-trophy', 'bx-leaf', 'bx-map', 'bx-crown', 'bx-heart', 'bx-bolt-circle',
]);

function normalizeServerAchievementDefinitions(input, existing = []) {
  if (!Array.isArray(input)) throw new Error('achievements_must_be_array');
  if (input.length > SERVER_ACHIEVEMENT_LIMIT) throw new Error('achievement_limit_exceeded');
  const knownIds = new Set(existing.map(item => String(item.id)));
  const usedIds = new Set();
  return input.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('invalid_achievement');
    const trigger = String(item.trigger || '');
    const triggerConfig = SERVER_ACHIEVEMENT_TRIGGERS[trigger];
    if (!triggerConfig) throw new Error('invalid_achievement_trigger');
    const title = String(item.title || '').trim().slice(0, 40);
    const description = String(item.description || '').trim().slice(0, 140);
    const icon = String(item.icon || '');
    if (!title || !description) throw new Error('achievement_text_required');
    if (!SERVER_ACHIEVEMENT_ICONS.includes(icon)) throw new Error('invalid_achievement_icon');
    const goal = trigger === 'first_join' ? 1 : Number(item.goal);
    if (!Number.isInteger(goal) || goal < triggerConfig.min || goal > triggerConfig.max) throw new Error('invalid_achievement_goal');
    const suppliedId = String(item.id || '');
    const id = knownIds.has(suppliedId) ? suppliedId : crypto.randomBytes(12).toString('hex');
    if (usedIds.has(id)) throw new Error('duplicate_achievement_id');
    usedIds.add(id);
    return { id, title, description, icon, trigger, goal };
  });
}

function getServerAchievementProgress(trigger, stats) {
  const definition = SERVER_ACHIEVEMENT_TRIGGERS[trigger];
  return definition ? Number(definition.metric(stats)) || 0 : 0;
}

module.exports = {
  SERVER_ACHIEVEMENT_LIMIT,
  SERVER_ACHIEVEMENT_TRIGGERS,
  SERVER_ACHIEVEMENT_ICONS,
  normalizeServerAchievementDefinitions,
  getServerAchievementProgress,
};

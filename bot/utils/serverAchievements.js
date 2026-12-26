'use strict';

const crypto = require('crypto');
const sharp = require('sharp');

const SERVER_ACHIEVEMENT_LIMIT = 5;
const SERVER_ACHIEVEMENT_ICON_SIZE = 128;
const SERVER_ACHIEVEMENT_ICON_MAX_BYTES = 1024 * 1024;
const SERVER_ACHIEVEMENT_ICON_MAX_DATA_URL_LENGTH = 100000;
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
    if (!SERVER_ACHIEVEMENT_ICONS.includes(icon) && !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(icon)) throw new Error('invalid_achievement_icon');
    if (icon.length > SERVER_ACHIEVEMENT_ICON_MAX_DATA_URL_LENGTH) throw new Error('achievement_icon_too_large');
    const goal = trigger === 'first_join' ? 1 : Number(item.goal);
    if (!Number.isInteger(goal) || goal < triggerConfig.min || goal > triggerConfig.max) throw new Error('invalid_achievement_goal');
    const suppliedId = String(item.id || '');
    const id = knownIds.has(suppliedId) ? suppliedId : crypto.randomBytes(12).toString('hex');
    if (usedIds.has(id)) throw new Error('duplicate_achievement_id');
    usedIds.add(id);
    return { id, title, description, icon, trigger, goal };
  });
}

async function normalizeServerAchievementIcon(icon) {
  const value = String(icon || '');
  if (SERVER_ACHIEVEMENT_ICONS.includes(value)) return value;
  const match = value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match || value.length > Math.ceil(SERVER_ACHIEVEMENT_ICON_MAX_BYTES * 4 / 3) + 64) {
    throw new Error('invalid_achievement_icon');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > SERVER_ACHIEVEMENT_ICON_MAX_BYTES) throw new Error('achievement_icon_too_large');
  let image;
  try {
    image = sharp(buffer, { limitInputPixels: SERVER_ACHIEVEMENT_ICON_SIZE ** 2 });
    const metadata = await image.metadata();
    const expectedFormat = match[1] === 'jpeg' ? 'jpeg' : match[1];
    if (metadata.format !== expectedFormat) throw new Error('invalid_achievement_icon');
    if (metadata.width !== SERVER_ACHIEVEMENT_ICON_SIZE || metadata.height !== SERVER_ACHIEVEMENT_ICON_SIZE) {
      throw new Error('achievement_icon_dimensions');
    }
    const normalized = await image.rotate().png({ compressionLevel: 9 }).toBuffer();
    const dataUrl = `data:image/png;base64,${normalized.toString('base64')}`;
    if (dataUrl.length > SERVER_ACHIEVEMENT_ICON_MAX_DATA_URL_LENGTH) throw new Error('achievement_icon_too_large');
    return dataUrl;
  } catch (error) {
    if (['invalid_achievement_icon', 'achievement_icon_dimensions', 'achievement_icon_too_large'].includes(error.message)) throw error;
    throw new Error('invalid_achievement_icon');
  }
}

function getServerAchievementProgress(trigger, stats) {
  const definition = SERVER_ACHIEVEMENT_TRIGGERS[trigger];
  return definition ? Number(definition.metric(stats)) || 0 : 0;
}

module.exports = {
  SERVER_ACHIEVEMENT_LIMIT,
  SERVER_ACHIEVEMENT_ICON_SIZE,
  SERVER_ACHIEVEMENT_TRIGGERS,
  SERVER_ACHIEVEMENT_ICONS,
  normalizeServerAchievementDefinitions,
  normalizeServerAchievementIcon,
  getServerAchievementProgress,
};

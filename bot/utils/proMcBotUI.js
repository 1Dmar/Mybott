const { EmbedBuilder } = require('discord.js');

const COLORS = Object.freeze({
  brand: 0xEE3C37,
  success: 0x35C48A,
  error: 0xF05D5E,
  warning: 0xF2A93B,
  info: 0x49B7D8,
  intelligence: 0x9B6CFF,
  system: 0xD9DEE8,
  neutral: 0x596273,
});

const LABEL = '✦ PROMCBOT';
const FOOTER = 'ProMcBot Engine';

function safe(value, fallback = '—') {
  return value === undefined || value === null || value === '' ? fallback : String(value);
}

function resolve(t, key, fallback, variables) {
  if (typeof t !== 'function') return fallback;
  if (t._sourceMap && t._sourceMap[key]) return t(t._sourceMap[key], variables);
  const value = t(key, variables);
  return value === undefined || value === null || value === key ? fallback : value;
}

function field(name, value, inline = true) {
  return { name: String(name).toUpperCase(), value: safe(value), inline };
}

function timestamp(value, t) {
  if (!value) return resolve(t, 'UI_NOT_AVAILABLE', 'Not available');
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return safe(value);
  return `<t:${Math.floor(date.getTime() / 1000)}:R>`;
}

function base({ title, eyebrow, description, color = COLORS.brand, footer = FOOTER, timestamp: withTimestamp = true }) {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({ name: LABEL })
    .setTitle(title)
    .setFooter({ text: footer });
  if (eyebrow) embed.setDescription(`**${eyebrow.toUpperCase()}**${description ? `\n${description}` : ''}`);
  else if (description) embed.setDescription(description);
  if (withTimestamp) embed.setTimestamp();
  return embed;
}

function statusLine(label, value) {
  return `**${String(label).toUpperCase()}**\n${safe(value)}`;
}

function stateColor(state) {
  return { healthy: COLORS.success, online: COLORS.success, degraded: COLORS.warning, stale: COLORS.warning, offline: COLORS.error, unknown: COLORS.system }[state] || COLORS.neutral;
}

function serverHealth({ instance, playerCount, now = Date.now(), t }) {
  const lastSeen = instance?.lastSeenAt ? new Date(instance.lastSeenAt) : null;
  const ageMinutes = lastSeen && !Number.isNaN(lastSeen.getTime()) ? Math.max(0, Math.round((now - lastSeen.getTime()) / 60000)) : null;
  const explicitStatus = String(instance?.status || '').toLowerCase();
  const state = explicitStatus === 'offline' ? 'offline' : !instance ? 'unknown' : ageMinutes !== null && ageMinutes <= 5 ? 'healthy' : ageMinutes !== null && ageMinutes <= 15 ? 'degraded' : 'stale';
  const stateLabel = {
    healthy: '● HEALTHY', degraded: '● DEGRADED', stale: '● STALE / REVIEW', offline: '● OFFLINE', unknown: '● UNKNOWN',
  }[state];
  const stateTranslated = resolve(t, `UI_STATE_${state.toUpperCase()}`, stateLabel);
  const players = playerCount?.data?.onlinePlayers;
  const latency = playerCount?.data?.latency ?? instance?.latency ?? instance?.latencyMs;
  const version = playerCount?.data?.version ?? instance?.version ?? instance?.minecraftVersion;
  const embed = base({
    title: resolve(t, 'UI_SERVER_HEALTH', 'Server Health'),
    eyebrow: stateTranslated,
    description: resolve(t, 'UI_MEASURED_CONNECTION', 'Measured Minecraft connection and telemetry status.'),
    color: stateColor(state),
    footer: resolve(t, 'UI_TELEMETRY_LIVE', 'ProMcBot Telemetry • Live data only'),
  });
  embed.addFields(
    field(resolve(t, 'UI_CONNECTION', 'Connection'), state === 'healthy' ? resolve(t, 'UI_CONNECTED', 'Connected') : state === 'unknown' ? resolve(t, 'UI_NOT_CONNECTED', 'Not connected') : state === 'offline' ? resolve(t, 'UI_OFFLINE', 'Offline') : resolve(t, 'UI_NEEDS_REVIEW', 'Needs review')),
    field(resolve(t, 'UI_INSTANCE', 'Instance'), instance?.instanceId || resolve(t, 'UI_NOT_IDENTIFIED', 'Not identified')),
    field(resolve(t, 'UI_PLAYERS', 'Players'), players === undefined ? resolve(t, 'UI_NOT_MEASURED', 'Not measured') : `${players} ${resolve(t, 'UI_ONLINE', 'online')}`),
    field(resolve(t, 'UI_LATENCY', 'Latency'), latency === undefined ? resolve(t, 'UI_NOT_MEASURED', 'Not measured') : `${latency}ms`),
    field(resolve(t, 'UI_MINECRAFT', 'Minecraft'), version || resolve(t, 'UI_NOT_REPORTED', 'Not reported')),
    field(resolve(t, 'UI_LAST_HEARTBEAT', 'Last heartbeat'), timestamp(instance?.lastSeenAt, t), false),
  );
  return embed;
}

function intelligence({ summary, t }) {
  const confidence = String(summary?.confidence || 'insufficient').toLowerCase();
  const color = confidence === 'high' || confidence === 'medium' ? COLORS.intelligence : COLORS.neutral;
  const analysis = summary?.analysis?.length
    ? summary.analysis.slice(0, 3).map(item => `${item.label}: ${item.changePercent === null ? resolve(t, 'UI_NOT_MEASURABLE', 'not measurable') : `${item.changePercent}%`}`).join('\n')
    : resolve(t, 'UI_NO_TREND', 'No measured trend yet.');
  const embed = base({
    title: resolve(t, 'UI_WEEKLY_ANALYSIS', 'Weekly Analysis'),
    eyebrow: resolve(t, 'UI_INTELLIGENCE', 'INTELLIGENCE'),
    description: summary?.message || resolve(t, 'UI_EVIDENCE_OBSERVATIONS', 'Evidence-backed observations from received telemetry.'),
    color,
    footer: `ProMcBot Intelligence • ${confidence.toUpperCase()} ${resolve(t, 'UI_CONFIDENCE_SUFFIX', 'CONFIDENCE')}`,
  });
  embed.addFields(
    field(resolve(t, 'UI_OBSERVED_EVENTS', 'Observed events'), summary?.sample?.events ?? 0),
    field(resolve(t, 'UI_CONFIDENCE', 'Confidence'), confidence.toUpperCase()),
    field(resolve(t, 'UI_ANALYSIS', 'Analysis'), analysis, false),
  );
  if (confidence === 'insufficient') embed.addFields(field(resolve(t, 'UI_NEXT_SIGNAL', 'Next signal'), resolve(t, 'UI_KEEP_TELEMETRY', 'Keep telemetry active until the comparison window has enough measured events.'), false));
  return embed;
}

function error({ title, reason, action, code, t } = {}) {
  const translatedTitle = title ? resolve(t, title, title) : resolve(t, 'UI_REQUEST_FAILED', 'Request Failed');
  const embed = base({ title: translatedTitle, eyebrow: resolve(t, 'UI_SYSTEM', 'SYSTEM'), color: COLORS.error, footer: resolve(t, 'UI_INFORMATION', 'ProMcBot • Information') });
  embed.setDescription(resolve(t, 'UI_CANNOT_COMPLETE', 'We could not complete this action.'));
  embed.addFields(field(resolve(t, 'UI_REASON', 'Reason'), reason ? resolve(t, reason, reason) : resolve(t, 'UI_UNEXPECTED_RESPONSE', 'The service returned an unexpected response.'), false));
  if (action) embed.addFields(field(resolve(t, 'UI_NEXT_STEP', 'Next step'), resolve(t, action, action), false));
  if (code) embed.addFields(field(resolve(t, 'UI_REFERENCE', 'Reference'), `\`${code}\``, false));
  return embed;
}

function loading({ title, message, t } = {}) { return base({ title: title ? resolve(t, title, title) : resolve(t, 'UI_WORKING', 'Working'), eyebrow: resolve(t, 'UI_PROCESSING_LABEL', 'PROCESSING'), description: message || resolve(t, 'UI_PROCESSING', 'Processing your request...'), color: COLORS.info, footer: resolve(t, 'UI_LIVE_OPERATION', 'ProMcBot • Live operation') }); }
function success({ title, message, footer, t } = {}) { return base({ title: title ? resolve(t, title, title) : resolve(t, 'UI_COMPLETED', 'Completed'), eyebrow: resolve(t, 'UI_SUCCESS', 'SUCCESS'), description: message ? resolve(t, message, message) : undefined, color: COLORS.success, footer: footer || resolve(t, 'UI_COMPLETED_FOOTER', 'ProMcBot • Completed') }); }
function warning({ title, message, t } = {}) { return base({ title: title ? resolve(t, title, title) : resolve(t, 'UI_ACTION_REVIEW', 'Action Needs Review'), eyebrow: resolve(t, 'UI_ATTENTION', 'ATTENTION'), description: message ? resolve(t, message, message) : undefined, color: COLORS.warning, footer: resolve(t, 'UI_REVIEW_REQUIRED', 'ProMcBot • Review required') }); }
function info({ title, message, t } = {}) { return base({ title: title ? resolve(t, title, title) : 'ProMcBot', eyebrow: resolve(t, 'UI_INFO', 'INFO'), description: message ? resolve(t, message, message) : undefined, color: COLORS.info, footer: resolve(t, 'UI_INFORMATION', 'ProMcBot • Information') }); }

module.exports = { COLORS, base, field, timestamp, serverHealth, intelligence, error, loading, success, warning, info, safe, statusLine, resolve };

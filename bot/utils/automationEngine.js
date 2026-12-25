'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');
const AutomationRule = require('../Models/AutomationRule');
const AutomationExecution = require('../Models/AutomationExecution');
const TelemetryEvent = require('../Models/TelemetryEvent');
const PluginInstance = require('../Models/PluginInstance');
const Notification = require('../Models/Notification');
const { createNotification, resolveOpenByDedupeKey } = require('./notificationService');
const { summarizeTelemetry, WINDOW_MS } = require('./intelligenceEngine');
const { getForGuild } = require('./entitlementService');
const { hasFeature } = require('./entitlements');

const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const PLUGIN_FRESHNESS_MS = 90 * 1000;
const PLAYER_TELEMETRY_FRESHNESS_MS = 10 * 60 * 1000;
const EVENT_BATCH_SIZE = 100;
const EVENT_PRESETS = new Set(['first_player', 'player_join', 'player_leave']);
const LOCK_LEASE_MS = 5 * 60 * 1000;
const LOCK_OWNER = `${process.pid}:${crypto.randomUUID()}`;
const LOCK_COLLECTION = 'promcbot_automation_locks';
const activeRuleExecutions = new Set();
let lockIndexesReady;

function tryAcquireExecutionSlot(ruleId) {
  const key = String(ruleId || '').trim();
  if (!key || activeRuleExecutions.has(key)) return false;
  activeRuleExecutions.add(key);
  return true;
}

function releaseExecutionSlot(ruleId) {
  activeRuleExecutions.delete(String(ruleId || '').trim());
}

function automationLockKey(rule, now) {
  const runKey = isEventDrivenPreset(rule?.preset) ? 'event-cursor' : dedupeKey(rule, now);
  return `automation:${String(rule?.serverId || '').trim()}:${String(rule?._id || '').trim()}:${runKey}`;
}

async function acquireDistributedLock(lockKey, now = Date.now()) {
  if (mongoose.connection.readyState !== 1 || !lockKey) return false;
  const collection = mongoose.connection.collection(LOCK_COLLECTION);
  if (!lockIndexesReady) {
    lockIndexesReady = Promise.all([
      collection.createIndex({ lockKey: 1 }, { unique: true }),
      collection.createIndex({ leaseUntil: 1 }, { expireAfterSeconds: 3600 }),
    ]);
  }
  await lockIndexesReady;
  try {
    const result = await collection.findOneAndUpdate(
      { lockKey, $or: [{ leaseUntil: { $lte: new Date(now) } }, { leaseUntil: { $exists: false } }] },
      { $set: { lockKey, owner: LOCK_OWNER, leaseUntil: new Date(now + LOCK_LEASE_MS), updatedAt: new Date(now) }, $setOnInsert: { createdAt: new Date(now) } },
      { upsert: true, returnDocument: 'after' },
    );
    return result?.value?.owner === LOCK_OWNER || result?.owner === LOCK_OWNER;
  } catch (error) {
    if (error?.code === 11000) return false;
    throw error;
  }
}

async function releaseDistributedLock(lockKey) {
  if (mongoose.connection.readyState !== 1 || !lockKey) return;
  await mongoose.connection.collection(LOCK_COLLECTION).deleteOne({ lockKey, owner: LOCK_OWNER });
}

function renderMessage(template, summary) {
  const activity = summary.analysis.find(item => item.key === 'activity_trend');
  const value = activity ? `${activity.changePercent.toFixed(2)}%` : 'measured decline';
  return String(template || 'ProMcBot detected a measured activity decline: {{activityChange}}.')
    .replaceAll('{{activityChange}}', value)
    .slice(0, 1500);
}

function weekKey(now) {
  const date = new Date(now);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() - day + 1);
  return date.toISOString().slice(0, 10);
}

function dedupeKey(rule, now) {
  if (rule.preset) return `${rule._id}:smart:${rule.preset}:${Math.floor(now / (5 * 60 * 1000))}`;
  if (rule.trigger === 'weekly_summary') return `${rule._id}:weekly:${weekKey(now)}`;
  return `${rule._id}:activity:${Math.floor(now / WINDOW_MS)}`;
}

function isEventDrivenPreset(preset) {
  return EVENT_PRESETS.has(String(preset || '').trim());
}

function eventCursorFilter(lastEvaluatedAt, lastEvaluatedEventId, now = Date.now()) {
  const cursorAt = lastEvaluatedAt ? new Date(lastEvaluatedAt) : new Date(now - 5 * 60 * 1000);
  const sameTimestamp = lastEvaluatedEventId
    ? { receivedAt: cursorAt, _id: { $gt: lastEvaluatedEventId } }
    : { receivedAt: cursorAt };
  return { $or: [
    { receivedAt: { $gt: cursorAt, $lte: new Date(now) } },
    sameTimestamp,
  ] };
}

function findFirstPlayerTransitions(events, initialCount) {
  if (initialCount === null || initialCount === undefined || initialCount === '') return [];
  let onlinePlayers = Number(initialCount);
  if (!Number.isInteger(onlinePlayers) || onlinePlayers < 0) return [];
  const firstPlayerEventIds = [];
  for (const event of events || []) {
    if (event.type === 'player_count') {
      const measuredCount = Number(event.data?.onlinePlayers);
      if (Number.isInteger(measuredCount) && measuredCount >= 0) onlinePlayers = measuredCount;
    } else if (event.type === 'player_join') {
      if (onlinePlayers === 0) firstPlayerEventIds.push(String(event._id));
      onlinePlayers += 1;
    } else if (event.type === 'player_leave') {
      onlinePlayers = Math.max(0, onlinePlayers - 1);
    }
  }
  return firstPlayerEventIds;
}

function renderPlayerEventMessage(preset, username, messageTemplate) {
  const defaults = {
    first_player: 'The first player joined the empty Minecraft server.',
    player_join: 'A player joined the Minecraft server.',
    player_leave: 'A player left the Minecraft server.',
  };
  const isLegacyFirstPlayerMessage = preset === 'first_player' && /first measured player join|quiet period|activity window/i.test(messageTemplate || '');
  const template = isLegacyFirstPlayerMessage ? defaults.first_player : (messageTemplate || defaults[preset] || '');
  const playerName = String(username || '').slice(0, 32);
  return `${template}${playerName ? ` Player: ${playerName}.` : ''}`.slice(0, 1500);
}

function isTelemetryDelayed(pluginProvisioned, heartbeatFresh, playerTelemetryRecent) {
  return Boolean(pluginProvisioned && heartbeatFresh && !playerTelemetryRecent);
}

async function deliverWithRetry(channel, payload, attempts = 3) {
  if (!channel || typeof channel.send !== 'function') return false;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await channel.send(payload);
      return true;
    } catch (error) {
      if (attempt === attempts) return false;
      await new Promise(resolve => setTimeout(resolve, attempt * 250));
    }
  }
  return false;
}

async function writeExecution({ rule, now, status, evidence, message, dedupe, retryFailed = false }) {
  const execution = {
    serverId: rule.serverId,
    ruleId: rule._id,
    trigger: rule.trigger,
    preset: rule.preset || null,
    status,
    dedupeKey: dedupe,
    evidence,
    message,
    executedAt: new Date(now),
    expiresAt: new Date(now + RETENTION_MS),
  };
  if (retryFailed) {
    const retried = await AutomationExecution.findOneAndUpdate(
      { ruleId: rule._id, dedupeKey: dedupe, status: 'failed' },
      { $set: execution },
      { new: true },
    ).lean();
    if (retried) return retried;
  }
  return AutomationExecution.create(execution);
}

async function runRule(rule, discordClient, now = Date.now()) {
  if (!rule?.enabled) return { status: 'skipped', reason: 'disabled' };
  const executionKey = String(rule._id || '').trim();
  if (!tryAcquireExecutionSlot(executionKey)) return { status: 'skipped', reason: 'already_running' };
  const lockKey = automationLockKey(rule, now);
  let distributedLock;
  try {
    distributedLock = await acquireDistributedLock(lockKey, now);
    if (!distributedLock) return { status: 'skipped', reason: 'lock_unavailable' };
    return await runRuleInternal(rule, discordClient, now);
  } finally {
    if (distributedLock) await releaseDistributedLock(lockKey).catch(() => null);
    releaseExecutionSlot(executionKey);
  }
}

async function runSmartPreset(rule, discordClient, now, dedupe) {
  const preset = String(rule.preset || '').trim();
  const plugin = await PluginInstance.findOne({ serverId: rule.serverId, revokedAt: null }).sort({ lastSeenAt: -1 }).lean();
  const lastSeenAt = plugin?.lastSeenAt ? new Date(plugin.lastSeenAt).getTime() : null;
  const ageMs = lastSeenAt === null ? null : Math.max(0, now - lastSeenAt);
  const fresh = ageMs !== null && ageMs <= PLUGIN_FRESHNESS_MS;
  const stale = ageMs === null || ageMs > PLUGIN_FRESHNESS_MS;
  let evidence = { preset, pluginProvisioned: Boolean(plugin), lastSeenAt: plugin?.lastSeenAt || null, telemetryAgeSeconds: ageMs === null ? null : Math.round(ageMs / 1000), measuredAt: new Date(now).toISOString() };
  let conditionMet = false;
  let message = String(rule.messageTemplate || '').slice(0, 1500);
  let notificationDedupe = preset === 'server_offline'
    ? `action-center:${rule.serverId}:server-offline`
    : `smart:${rule.serverId}:${preset}:open`;

  if (preset === 'server_offline') {
    conditionMet = Boolean(plugin && stale);
    message = `${rule.messageTemplate || 'ProMcBot detected that the Minecraft server heartbeat is stale.'} Last measured heartbeat: ${plugin?.lastSeenAt ? new Date(plugin.lastSeenAt).toISOString() : 'not measured'}.`;
  } else if (preset === 'telemetry_delayed') {
    const recentPlayerTelemetry = await TelemetryEvent.exists({
      serverId: rule.serverId,
      type: { $in: ['player_count', 'player_join', 'player_leave'] },
      receivedAt: { $gte: new Date(now - PLAYER_TELEMETRY_FRESHNESS_MS), $lte: new Date(now) },
    });
    conditionMet = isTelemetryDelayed(Boolean(plugin), fresh, Boolean(recentPlayerTelemetry));
    message = `${rule.messageTemplate || 'ProMcBot has not received recent player telemetry.'} The plugin heartbeat is ${fresh ? 'healthy' : 'not fresh'}, but no player count or join/leave event has arrived within the expected window.`;
  } else if (preset === 'server_recovered') {
    const offlineKey = `smart:${rule.serverId}:server_offline:open`;
    const openOffline = await Notification.findOne({
      guildId: rule.serverId,
      dedupeKey: { $in: [offlineKey, `action-center:${rule.serverId}:server-offline`] },
      status: { $ne: 'resolved' },
    }).lean();
    conditionMet = Boolean(plugin && fresh && openOffline);
    message = `${rule.messageTemplate || 'ProMcBot detected a fresh Minecraft server heartbeat. The server appears to have recovered.'} Last measured heartbeat: ${fresh ? new Date(lastSeenAt).toISOString() : 'not measured'}.`;
    notificationDedupe = `smart:${rule.serverId}:server_recovered:${Math.floor(now / (60 * 60 * 1000))}`;
  } else if (['player_count_high', 'player_count_low'].includes(preset)) {
    const event = await TelemetryEvent.findOne({ serverId: rule.serverId, type: 'player_count', occurredAt: { $gte: new Date(now - 10 * 60 * 1000), $lt: new Date(now) } }).sort({ occurredAt: -1 }).lean();
    const count = Number(event?.data?.onlinePlayers);
    conditionMet = Number.isFinite(count) && (preset === 'player_count_high' ? count >= 10 : count <= 1);
    evidence = { ...evidence, eventId: event?._id ? String(event._id) : null, onlinePlayers: Number.isFinite(count) ? count : null, occurredAt: event?.occurredAt || null };
    notificationDedupe = event?._id ? `smart:${rule.serverId}:${preset}:${event._id}` : `smart:${rule.serverId}:${preset}:${Math.floor(now / (10 * 60 * 1000))}`;
    message = `${rule.messageTemplate || (preset === 'player_count_high' ? 'The measured online player count is high.' : 'The measured online player count is low.')} Current measured players: ${Number.isFinite(count) ? count : 'not measured'}.`;
  }

  if (!conditionMet) {
    if (preset === 'telemetry_delayed') await resolveOpenByDedupeKey(rule.serverId, notificationDedupe);
    return { status: 'skipped', reason: 'condition_not_met', evidence, dedupeKey: dedupe };
  }
  const channel = discordClient?.channels?.cache?.get(rule.channelId);
  const safeMessage = message.slice(0, 1500);
  const delivered = await deliverWithRetry(channel, { content: safeMessage, allowedMentions: { parse: [] } });
  const status = delivered ? 'executed' : 'failed';
  await writeExecution({ rule, now, status, dedupe, evidence, message: safeMessage });
  if (delivered) {
    await AutomationRule.updateOne({ _id: rule._id }, { $set: { lastTriggeredAt: new Date(now) } });
    if (preset === 'server_recovered') {
      await Promise.all([
        resolveOpenByDedupeKey(rule.serverId, `smart:${rule.serverId}:server_offline:open`),
        resolveOpenByDedupeKey(rule.serverId, `action-center:${rule.serverId}:server-offline`),
      ]);
    }
    await createNotification({ guildId: rule.serverId, type: `smart_action_${preset}`, priority: preset === 'server_offline' ? 'high' : 'medium', title: rule.name, message: safeMessage, source: `smart_action:${preset}`, action: '/smart-actions', dedupeKey: notificationDedupe, metadata: { preset, evidence, resolutionStatus: preset === 'server_recovered' ? 'resolved' : 'open' } });
  } else {
    await createNotification({ guildId: rule.serverId, type: 'smart_action_failure', priority: 'high', title: `${rule.name} failed`, message: 'The configured Discord channel was unavailable after bounded retries.', source: `smart_action:${preset}`, action: '/smart-actions', dedupeKey: `${notificationDedupe}:failure`, metadata: { preset, evidence, resolutionStatus: 'open' } });
  }
  return { status, evidence, message: safeMessage, dedupeKey: dedupe };
}

async function runEventPreset(rule, discordClient, now) {
  const preset = String(rule.preset || '').trim();
  const type = preset === 'player_leave' ? 'player_leave' : 'player_join';
  const cursorAt = rule.lastEvaluatedAt ? new Date(rule.lastEvaluatedAt) : new Date(now - 5 * 60 * 1000);
  const events = await TelemetryEvent.find({
    serverId: rule.serverId,
    type,
    ...eventCursorFilter(rule.lastEvaluatedAt, rule.lastEvaluatedEventId, now),
  }).sort({ receivedAt: 1, _id: 1 }).limit(EVENT_BATCH_SIZE + 1).lean();
  const hasMore = events.length > EVENT_BATCH_SIZE;
  const batch = events.slice(0, EVENT_BATCH_SIZE);
  let firstPlayerEventIds = new Set();
  if (preset === 'first_player') {
    const firstEvent = batch[0];
    const lastEvent = batch[batch.length - 1];
    const firstEventAt = firstEvent?.receivedAt || firstEvent?.occurredAt;
    const lastEventAt = lastEvent?.receivedAt || lastEvent?.occurredAt;
    const baseline = firstEvent && await TelemetryEvent.findOne({
      serverId: rule.serverId,
      type: 'player_count',
      $or: [
        { receivedAt: { $lt: firstEventAt } },
        { receivedAt: firstEventAt, _id: { $lt: firstEvent._id } },
      ],
    }).sort({ receivedAt: -1, _id: -1 }).select('receivedAt data.onlinePlayers').lean();
    const initialCount = Number(baseline?.data?.onlinePlayers);
    if (baseline && Number.isInteger(initialCount) && initialCount >= 0) {
      const populationEvents = await TelemetryEvent.find({
        serverId: rule.serverId,
        type: { $in: ['player_count', 'player_join', 'player_leave'] },
        ...eventCursorFilter(baseline.receivedAt, baseline._id, new Date(lastEventAt).getTime()),
      }).sort({ receivedAt: 1, _id: 1 }).lean();
      firstPlayerEventIds = new Set(findFirstPlayerTransitions(populationEvents, initialCount));
    }
  }

  const channel = discordClient?.channels?.cache?.get(rule.channelId);
  const outcomes = [];
  let lastProcessedEvent = null;
  let blockedByFailure = false;
  let processed = 0;
  const advanceCursor = event => AutomationRule.updateOne(
    { _id: rule._id, serverId: rule.serverId },
    { $set: { lastEvaluatedAt: event.receivedAt || event.occurredAt, lastEvaluatedEventId: event._id } },
  );
  for (const event of batch) {
    lastProcessedEvent = event;
    processed += 1;
    const receivedAt = event.receivedAt || event.occurredAt;
    if (preset === 'first_player') {
      if (!firstPlayerEventIds.has(String(event._id))) {
        await advanceCursor(event);
        continue;
      }
    }

    const eventDedupe = `${rule._id}:event:${preset}:${event._id}`;
    const prior = await AutomationExecution.findOne({
      ruleId: rule._id,
      dedupeKey: eventDedupe,
      status: 'executed',
    }).select('_id').lean();
    if (prior) {
      await advanceCursor(event);
      continue;
    }

    const username = String(event.data?.username || '').slice(0, 32);
    const message = renderPlayerEventMessage(preset, username, rule.messageTemplate);
    const evidence = {
      preset,
      eventId: String(event._id),
      occurredAt: event.occurredAt || null,
      receivedAt,
      ...(username ? { username } : {}),
    };
    const delivered = await deliverWithRetry(channel, { content: message, allowedMentions: { parse: [] } });
    const status = delivered ? 'executed' : 'failed';
    await writeExecution({ rule, now, status, evidence, message, dedupe: eventDedupe, retryFailed: true });
    if (delivered) {
      await AutomationRule.updateOne({ _id: rule._id }, { $set: { lastTriggeredAt: new Date(now) } });
      await createNotification({
        guildId: rule.serverId,
        type: `smart_action_${preset}`,
        priority: 'medium',
        title: rule.name,
        message,
        source: `smart_action:${preset}`,
        action: '/smart-actions',
        dedupeKey: `smart:${rule.serverId}:${preset}:${event._id}`,
        metadata: { preset, evidence, resolutionStatus: 'open' },
      }).catch(error => console.error('[smart action notification] failed:', error.message));
      await resolveOpenByDedupeKey(rule.serverId, `smart:${rule.serverId}:${preset}:${event._id}:failure`)
        .catch(error => console.error('[smart action] failed to resolve recovered delivery:', error.message));
    } else {
      await createNotification({
        guildId: rule.serverId,
        type: 'smart_action_failure',
        priority: 'high',
        title: `${rule.name} failed`,
        message: 'The configured Discord channel was unavailable after bounded retries.',
        source: `smart_action:${preset}`,
        action: '/smart-actions',
        dedupeKey: `smart:${rule.serverId}:${preset}:${event._id}:failure`,
        metadata: { preset, evidence, resolutionStatus: 'open' },
      }).catch(error => console.error('[smart action failure notification] failed:', error.message));
      outcomes.push({ status, eventId: String(event._id), evidence });
      blockedByFailure = true;
      break;
    }
    outcomes.push({ status, eventId: String(event._id), evidence });
    await advanceCursor(event);
  }

  if (!hasMore && !blockedByFailure) {
    await AutomationRule.updateOne(
      { _id: rule._id, serverId: rule.serverId },
      { $set: { lastEvaluatedAt: new Date(now), lastEvaluatedEventId: null } },
    );
  }
  return {
    status: outcomes.some(result => result.status === 'failed') ? 'failed' : outcomes.length ? 'executed' : 'skipped',
    reason: blockedByFailure ? 'delivery_failed' : outcomes.length ? undefined : batch.length ? 'quiet_window_or_already_processed' : 'no_new_events',
    processed,
    hasMore: hasMore || blockedByFailure,
    outcomes,
    cursor: lastProcessedEvent ? { receivedAt: lastProcessedEvent.receivedAt || lastProcessedEvent.occurredAt, eventId: String(lastProcessedEvent._id) } : null,
  };
}

async function runRuleInternal(rule, discordClient, now = Date.now()) {
  const entitlement = await getForGuild(rule.serverId);
  const requiredFeature = rule.trigger === 'weekly_summary' || rule.preset === 'weekly_summary' ? 'automation.advanced' : 'automation.basic';
  const dedupe = dedupeKey(rule, now);

  const eventDriven = isEventDrivenPreset(rule.preset);
  const prior = eventDriven ? null : await AutomationExecution.findOne({ ruleId: rule._id, dedupeKey: dedupe, status: { $in: ['executed', 'failed'] } }).lean();
  if (prior) return { status: 'skipped', reason: 'deduplicated', dedupeKey: dedupe };

  if (!hasFeature(entitlement, requiredFeature)) {
    await writeExecution({ rule, now, status: 'denied', dedupe, evidence: { reason: 'entitlement_expired', requiredFeature, plan: entitlement.plan }, message: 'Automation was not executed because the current entitlement does not include this feature.' });
    return { status: 'denied', reason: 'entitlement_expired', dedupeKey: dedupe };
  }
  if (!eventDriven && rule.lastTriggeredAt && now - new Date(rule.lastTriggeredAt).getTime() < rule.cooldownMinutes * 60 * 1000) {
    return { status: 'skipped', reason: 'cooldown', dedupeKey: dedupe };
  }

  if (eventDriven) return runEventPreset(rule, discordClient, now);
  if (rule.preset && ['server_offline', 'server_recovered', 'telemetry_delayed', 'player_count_high', 'player_count_low'].includes(rule.preset)) return runSmartPreset(rule, discordClient, now, dedupe);

  const events = await TelemetryEvent.find({ serverId: rule.serverId, occurredAt: { $gte: new Date(now - WINDOW_MS * 2), $lt: new Date(now) } }).lean();
  const summary = summarizeTelemetry(events, now);
  const activity = summary.analysis.find(item => item.key === 'activity_trend');
  const evidence = { confidence: summary.confidence, sample: summary.sample, activityChange: activity?.changePercent ?? null, generatedAt: summary.generatedAt };
  const isWeekly = rule.trigger === 'weekly_summary';
  const conditionMet = isWeekly
    ? summary.confidence !== 'insufficient'
    : Boolean(activity && summary.confidence !== 'insufficient' && activity.changePercent <= rule.thresholdPercent);
  if (!conditionMet) return { status: 'skipped', reason: 'condition_not_met', evidence, dedupeKey: dedupe };

  const message = isWeekly
    ? `PRO MCBOT WEEKLY INTELLIGENCE\nActivity: ${activity ? `${activity.changePercent.toFixed(2)}%` : 'not measured'}\nConfidence: ${summary.confidence}\nAction: Review the evidence in the Intelligence dashboard.`
    : renderMessage(rule.messageTemplate, summary);
  const channel = discordClient?.channels?.cache?.get(rule.channelId);
  const delivered = await deliverWithRetry(channel, { content: message, allowedMentions: { parse: [] } });
  const status = delivered ? 'executed' : 'failed';
  await writeExecution({ rule, now, status, dedupe, evidence, message });
  if (delivered) {
    await AutomationRule.updateOne({ _id: rule._id }, { $set: { lastTriggeredAt: new Date(now) } });
    await createNotification({ guildId: rule.serverId, type: 'automation_execution', priority: 'medium', title: 'Automation executed', message, source: `automation:${rule._id}`, action: '/smart-actions', dedupeKey: dedupe, metadata: { ruleId: String(rule._id), evidence, resolutionStatus: 'open' } });
  } else {
    await createNotification({ guildId: rule.serverId, type: 'automation_failure', priority: 'high', title: 'Automation could not be delivered', message: 'The configured Discord channel was unavailable after bounded retries.', source: `automation:${rule._id}`, action: '/smart-actions', dedupeKey: dedupe, metadata: { ruleId: String(rule._id), evidence, resolutionStatus: 'open' } });
  }
  return { status, evidence, message, dedupeKey: dedupe };
}

async function runEnabledRules(discordClient) {
  const rules = await AutomationRule.find({ enabled: true }).limit(250).lean();
  const results = [];
  for (const rule of rules) {
    try { results.push({ ruleId: rule._id, ...(await runRule(rule, discordClient)) }); }
    catch (error) {
      console.error(`[automation] rule ${rule._id} failed:`, error.message);
      results.push({ ruleId: rule._id, status: 'failed', reason: 'engine_error' });
    }
  }
  return results;
}

module.exports = { runRule, runEnabledRules, renderMessage, dedupeKey, eventCursorFilter, isEventDrivenPreset, findFirstPlayerTransitions, renderPlayerEventMessage, isTelemetryDelayed, deliverWithRetry, tryAcquireExecutionSlot, releaseExecutionSlot, automationLockKey, acquireDistributedLock, releaseDistributedLock };

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const AutomationExecution = require('../bot/Models/AutomationExecution');
const { dedupeKey, renderMessage, deliverWithRetry, tryAcquireExecutionSlot, releaseExecutionSlot, automationLockKey, acquireDistributedLock, eventCursorFilter, isEventDrivenPreset, findFirstPlayerTransitions, renderPlayerEventMessage, isTelemetryDelayed } = require('../bot/utils/automationEngine');
const { WINDOW_MS } = require('../bot/utils/intelligenceEngine');

test('automation dedupe keys are stable within a period and distinct across periods', () => {
  const rule = { _id: 'rule-1', trigger: 'weekly_summary' };
  const monday = Date.parse('2026-08-24T12:00:00.000Z');
  const sunday = Date.parse('2026-08-30T12:00:00.000Z');
  const nextMonday = Date.parse('2026-08-31T12:00:00.000Z');
  assert.equal(dedupeKey(rule, monday), dedupeKey(rule, sunday));
  assert.notEqual(dedupeKey(rule, monday), dedupeKey(rule, nextMonday));
});

test('activity automation dedupe key changes with the intelligence window', () => {
  const rule = { _id: 'rule-2', trigger: 'activity_decline' };
  assert.equal(dedupeKey(rule, 10), dedupeKey(rule, 10));
  assert.notEqual(dedupeKey(rule, 10), dedupeKey(rule, WINDOW_MS * 2));
});

test('automation message rendering uses measured activity change', () => {
  const summary = { analysis: [{ key: 'activity_trend', changePercent: -12.345 }] };
  assert.equal(renderMessage('Change: {{activityChange}}', summary), 'Change: -12.35%');
});

test('automation lock keys are stable and tenant-scoped', () => {
  const rule = { _id: 'rule-1', serverId: 'guild-1', trigger: 'weekly_summary' };
  assert.equal(automationLockKey(rule, 1700000000000), automationLockKey(rule, 1700000000000));
  assert.notEqual(automationLockKey(rule, 1700000000000), automationLockKey({ ...rule, serverId: 'guild-2' }, 1700000000000));
});

test('event-driven automation uses one stable lock while its cursor is processed', () => {
  const rule = { _id: 'rule-join', serverId: 'guild-1', preset: 'player_join', trigger: 'player_join' };
  assert.equal(automationLockKey(rule, 1), automationLockKey(rule, 15 * 60 * 1000));
  assert.notEqual(automationLockKey(rule, 1), automationLockKey({ ...rule, serverId: 'guild-2' }, 1));
  assert.equal(isEventDrivenPreset('player_join'), true);
  assert.equal(isEventDrivenPreset('player_count_high'), false);
});

test('event cursor includes new events and same-time ids after the saved cursor', () => {
  const cursorAt = new Date('2026-09-01T00:00:00.000Z');
  const filter = eventCursorFilter(cursorAt, 'event-1', cursorAt.getTime() + 5000);
  assert.deepEqual(filter.$or, [
    { receivedAt: { $gt: cursorAt, $lte: new Date(cursorAt.getTime() + 5000) } },
    { receivedAt: cursorAt, _id: { $gt: 'event-1' } },
  ]);
});

test('first-player preset fires on empty-to-one transitions, not every join', () => {
  const events = [
    { _id: 'join-1', type: 'player_join', data: { username: 'Alex' } },
    { _id: 'join-2', type: 'player_join', data: { username: 'Steve' } },
    { _id: 'leave-1', type: 'player_leave', data: { username: 'Alex' } },
    { _id: 'leave-2', type: 'player_leave', data: { username: 'Steve' } },
    { _id: 'join-3', type: 'player_join', data: { username: 'Notch' } },
  ];
  assert.deepEqual(findFirstPlayerTransitions(events, 0), ['join-1', 'join-3']);
  assert.deepEqual(findFirstPlayerTransitions(events, 2), []);
  assert.deepEqual(findFirstPlayerTransitions(events, null), []);
  assert.deepEqual(findFirstPlayerTransitions([{ type: 'player_join', _id: 'join' }], 0), ['join']);
  assert.deepEqual(findFirstPlayerTransitions([{ type: 'player_count', data: { onlinePlayers: 0 } }, ...events], 4), ['join-1', 'join-3']);
});

test('first-player alert includes the joining player name and replaces the old misleading default', () => {
  const message = renderPlayerEventMessage('first_player', 'Alex', 'ProMcBot recorded the first measured player join in the current activity window.');
  assert.match(message, /first player joined the empty Minecraft server/i);
  assert.match(message, /Player: Alex/);
});

test('telemetry-delayed requires a fresh heartbeat and is not an offline alert', () => {
  assert.equal(isTelemetryDelayed(true, true, false), true);
  assert.equal(isTelemetryDelayed(true, false, false), false);
  assert.equal(isTelemetryDelayed(true, true, true), false);
  assert.equal(isTelemetryDelayed(false, true, false), false);
});

test('automation executions retain the preset shown in Action Center history', () => {
  const execution = new AutomationExecution({
    serverId: 'guild-1',
    ruleId: new mongoose.Types.ObjectId(),
    trigger: 'player_join',
    preset: 'player_join',
    status: 'executed',
    expiresAt: new Date(Date.now() + 1000),
  });
  assert.equal(execution.validateSync(), undefined);
  assert.equal(execution.preset, 'player_join');
});

test('distributed automation lock fails closed while Mongo is disconnected', async () => {
  assert.equal(await acquireDistributedLock('automation:test:lock'), false);
});

test('automation execution slots prevent local overlap and release safely', () => {
  assert.equal(tryAcquireExecutionSlot('rule-concurrent'), true);
  assert.equal(tryAcquireExecutionSlot('rule-concurrent'), false);
  releaseExecutionSlot('rule-concurrent');
  assert.equal(tryAcquireExecutionSlot('rule-concurrent'), true);
  releaseExecutionSlot('rule-concurrent');
});

test('automation delivery retries bounded failures and succeeds on a later attempt', async () => {
  let attempts = 0;
  const channel = {
    async send() {
      attempts += 1;
      if (attempts < 3) throw new Error('temporary');
    },
  };
  assert.equal(await deliverWithRetry(channel, { content: 'test' }, 3), true);
  assert.equal(attempts, 3);
});

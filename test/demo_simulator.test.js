'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const simulator = require('../dash/dashboard/demo-simulator');

test('startup snapshot matches the plugin payload and unchanged snapshots are deduplicated', () => {
  const state = simulator.createState(Date.parse('2026-06-01T00:00:00.000Z'));
  assert.equal(state.queuedEvents.length, 1);
  assert.deepEqual(state.queuedEvents[0].data, { onlinePlayers: 0 });
  assert.equal(state.queuedEvents[0].type, 'player_count');
  assert.equal(state.queuedEvents[0].serverId, 'demo-server (simulated)');

  const duplicate = simulator.transition(state, 'snapshot', Date.parse('2026-06-01T00:00:01.000Z'));
  assert.equal(duplicate.emitted.length, 0);
  assert.match(duplicate.message, /No new event/);
});

test('join and leave produce plugin-shaped events and changed count snapshots', () => {
  const start = simulator.createState(Date.parse('2026-06-01T00:00:00.000Z'));
  const joined = simulator.transition(start, 'join', Date.parse('2026-06-01T00:00:01.000Z'));
  assert.deepEqual(joined.emitted.map(event => event.type), ['player_join', 'player_count']);
  assert.deepEqual(joined.emitted[0].data, {
    uuid: '00000000-0000-4000-8000-000000000001',
    username: 'Alex',
    onlineMode: true,
  });
  assert.deepEqual(joined.emitted[1].data, { onlinePlayers: 1 });

  const left = simulator.transition(joined.state, 'leave', Date.parse('2026-06-01T00:00:02.000Z'));
  assert.deepEqual(left.emitted.map(event => event.type), ['player_leave', 'player_count']);
  assert.equal(left.emitted[0].data.sessionSeconds, 420);
  assert.deepEqual(left.emitted[1].data, { onlinePlayers: 0 });

  const preview = simulator.requestPreview(joined.state);
  assert.equal(preview.path, '/api/v1/telemetry/events');
  assert.equal(preview.body.events[0].instanceId, 'paper-primary (simulated)');
  assert.equal(preview.body.events.length, joined.state.queuedEvents.length);
  assert.match(preview.headers['X-ProMcBot-Signature'], /secret never shown/);
});

test('offline event queue is retained until recovery and explicit flush', () => {
  const start = simulator.createState();
  const offline = simulator.transition(start, 'network').state;
  const joined = simulator.transition(offline, 'join').state;
  const pending = joined.queuedEvents.length;

  const blocked = simulator.transition(joined, 'flush');
  assert.equal(blocked.state.queuedEvents.length, pending);
  assert.match(blocked.message, /offline/);

  const restored = simulator.transition(blocked.state, 'network').state;
  const flushed = simulator.transition(restored, 'flush');
  assert.equal(flushed.state.queuedEvents.length, 0);
  assert.equal(flushed.state.acceptedEvents, pending);
  assert.ok(flushed.state.events.every(event => event.delivery === 'accepted'));
});

test('heartbeats are sent directly and are not held in the player telemetry queue', () => {
  const start = simulator.createState();
  const result = simulator.transition(start, 'heartbeat');
  assert.equal(result.emitted[0].type, 'heartbeat');
  assert.deepEqual(result.emitted[0].data, { onlinePlayers: 0, queueSize: 1, droppedEvents: 0 });
  assert.equal(result.state.queuedEvents.length, 1);
  assert.equal(result.state.heartbeatCount, 1);

  const offline = simulator.transition(simulator.transition(start, 'network').state, 'heartbeat');
  assert.equal(offline.emitted[0].delivery, 'failed');
  assert.equal(offline.state.queuedEvents.length, 1);
});

test('request previews and queue flushes respect the plugin default batch size', () => {
  let state = simulator.createState();
  for (let i = 0; i < 51; i += 1) {
    state = simulator.transition(state, 'join').state;
    state = simulator.transition(state, 'leave').state;
  }

  assert.equal(state.queuedEvents.length, 205);
  assert.equal(simulator.requestPreview(state).body.events.length, 100);
  const firstBatch = simulator.transition(state, 'flush');
  assert.equal(firstBatch.state.acceptedEvents, 100);
  assert.equal(firstBatch.state.queuedEvents.length, 105);
  assert.match(firstBatch.message, /105 remain queued/);
});

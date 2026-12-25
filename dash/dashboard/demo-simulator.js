'use strict';

(function attachDemoSimulator(root, factory) {
  const simulator = factory();
  if (typeof module === 'object' && module.exports) module.exports = simulator;
  if (root) root.ProMcBotDemoSimulator = simulator;
}(typeof globalThis === 'object' ? globalThis : this, () => {
  const PLAYERS = [
    { name: 'Alex', uuid: '00000000-0000-4000-8000-000000000001' },
    { name: 'Steve', uuid: '00000000-0000-4000-8000-000000000002' },
    { name: 'Notch', uuid: '00000000-0000-4000-8000-000000000003' },
    { name: 'Builder', uuid: '00000000-0000-4000-8000-000000000004' },
  ];
  const SERVER_ID = 'demo-server (simulated)';
  const INSTANCE_ID = 'paper-primary (simulated)';
  const BATCH_SIZE = 100;
  const clone = value => JSON.parse(JSON.stringify(value));

  function createState(now = Date.now()) {
    const state = {
      startedAt: new Date(now).toISOString(),
      onlinePlayers: [],
      lastSnapshotCount: -1,
      queuedEvents: [],
      events: [],
      chat: [{ text: 'ProMcBot demo server is ready.', time: new Date(now).toISOString(), kind: 'system' }],
      networkOnline: true,
      heartbeatCount: 0,
      acceptedEvents: 0,
      joins: 0,
      leaves: 0,
      nextEventNumber: 1,
      lastMessage: 'Plugin startup captured the initial online-player snapshot.',
    };
    appendEvent(state, 'player_count', { onlinePlayers: 0 }, now);
    state.lastSnapshotCount = 0;
    return state;
  }

  function appendChat(state, text, time, kind = 'system') {
    state.chat = [...state.chat, { text, time: new Date(time).toISOString(), kind }].slice(-8);
  }

  function appendEvent(state, type, data, time, delivery = 'queued') {
    const event = {
      eventId: `00000000-0000-4000-8000-${String(state.nextEventNumber).padStart(12, '0')}`,
      type,
      occurredAt: new Date(time).toISOString(),
      serverId: SERVER_ID,
      instanceId: INSTANCE_ID,
      data,
      delivery,
    };
    state.nextEventNumber += 1;
    if (delivery === 'queued') state.queuedEvents = [...state.queuedEvents, event];
    state.events = [event, ...state.events].slice(0, 12);
    return event;
  }

  function recordCountSnapshot(state, time) {
    const count = state.onlinePlayers.length;
    if (count === state.lastSnapshotCount) return null;
    state.lastSnapshotCount = count;
    return appendEvent(state, 'player_count', { onlinePlayers: count }, time);
  }

  function transition(previous, action, now = Date.now()) {
    const state = clone(previous);
    const emitted = [];
    const time = new Date(now);
    let timestamp = time.getTime();
    if (action === 'join') {
      const nextPlayer = PLAYERS.find(candidate => !state.onlinePlayers.some(item => item.uuid === candidate.uuid));
      if (!nextPlayer) return { state, emitted, changed: false, message: 'All demo players are already online.' };
      state.onlinePlayers.push(nextPlayer);
      state.joins += 1;
      emitted.push(appendEvent(state, 'player_join', { uuid: nextPlayer.uuid, username: nextPlayer.name, onlineMode: true }, timestamp));
      const snapshot = recordCountSnapshot(state, ++timestamp);
      if (snapshot) emitted.push(snapshot);
      appendChat(state, `${nextPlayer.name} joined the game`, timestamp, 'join');
      state.lastMessage = `PlayerJoinEvent → player_join queued → online count ${state.onlinePlayers.length} queued.`;
    } else if (action === 'leave') {
      if (!state.onlinePlayers.length) return { state, emitted, changed: false, message: 'There are no demo players online to leave.' };
      const leaving = state.onlinePlayers.shift();
      state.leaves += 1;
      emitted.push(appendEvent(state, 'player_leave', { uuid: leaving.uuid, username: leaving.name, sessionSeconds: 420, onlineMode: true }, timestamp));
      const snapshot = recordCountSnapshot(state, ++timestamp);
      if (snapshot) emitted.push(snapshot);
      appendChat(state, `${leaving.name} left the game`, timestamp, 'leave');
      state.lastMessage = `PlayerQuitEvent → player_leave queued → online count ${state.onlinePlayers.length} queued.`;
    } else if (action === 'snapshot') {
      const snapshot = recordCountSnapshot(state, timestamp);
      if (snapshot) {
        emitted.push(snapshot);
        state.lastMessage = `Online-player snapshot queued: ${state.onlinePlayers.length}. Unchanged counts are not resent.`;
      } else {
        state.lastMessage = `No new event: the measured count is still ${state.onlinePlayers.length}.`;
      }
    } else if (action === 'heartbeat') {
      const heartbeatData = { onlinePlayers: state.onlinePlayers.length, queueSize: state.queuedEvents.length, droppedEvents: 0 };
      if (state.networkOnline) {
        const heartbeat = appendEvent(state, 'heartbeat', heartbeatData, timestamp, 'accepted');
        emitted.push(heartbeat);
        state.heartbeatCount += 1;
        state.acceptedEvents += 1;
        state.lastMessage = `Heartbeat accepted with onlinePlayers=${state.onlinePlayers.length}. Heartbeats update connection health; they are not player events.`;
        appendChat(state, 'Signed heartbeat acknowledged by backend (simulated)', timestamp, 'system');
      } else {
        const heartbeat = appendEvent(state, 'heartbeat', heartbeatData, timestamp, 'failed');
        emitted.push(heartbeat);
        state.lastMessage = 'Heartbeat could not reach the backend. The local Minecraft server keeps running.';
        appendChat(state, 'Backend unavailable; gameplay is unaffected', timestamp, 'warning');
      }
    } else if (action === 'network') {
      state.networkOnline = !state.networkOnline;
      state.lastMessage = state.networkOnline
        ? 'Backend connection restored. Queued events remain until you press “Flush queue”.'
        : 'Backend connection interrupted. New telemetry stays queued locally; Minecraft gameplay continues.';
      appendChat(state, state.networkOnline ? 'Backend connection restored' : 'Backend connection interrupted; spool/queue retains telemetry', timestamp, state.networkOnline ? 'system' : 'warning');
    } else if (action === 'flush') {
      if (!state.networkOnline) {
        state.lastMessage = 'Flush paused: the simulated backend is offline. Events are still queued locally.';
      } else if (!state.queuedEvents.length) {
        state.lastMessage = 'Nothing to send. The local queue is empty.';
      } else {
        const batch = state.queuedEvents.slice(0, BATCH_SIZE);
        const sent = new Set(batch.map(event => event.eventId));
        state.events = state.events.map(event => sent.has(event.eventId) ? { ...event, delivery: 'accepted' } : event);
        state.acceptedEvents += batch.length;
        state.lastMessage = `HTTP 202 simulated acknowledgement: ${batch.length} event(s) accepted.${state.queuedEvents.length > batch.length ? ` ${state.queuedEvents.length - batch.length} remain queued.` : ''}`;
        appendChat(state, `Backend accepted ${batch.length} telemetry event(s) (simulated)`, timestamp, 'system');
        state.queuedEvents = state.queuedEvents.slice(batch.length);
      }
    } else {
      return { state, emitted, changed: false, message: 'Unknown demo action.' };
    }

    return { state, emitted, changed: true, message: state.lastMessage };
  }

  function requestPreview(state) {
    return {
      method: 'POST',
      path: '/api/v1/telemetry/events',
      headers: {
        'User-Agent': 'ProMcBot-Plugin/1.6.0',
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: 'Bearer <redacted>',
        'X-ProMcBot-Server': SERVER_ID,
        'X-ProMcBot-Instance': INSTANCE_ID,
        'X-ProMcBot-Version': '1 (simulated)',
        'X-ProMcBot-Network': '<optional network id; redacted>',
        'X-ProMcBot-Minecraft-Server': '<optional server id; redacted>',
        'X-ProMcBot-Server-Name': '<optional server name; redacted>',
        'X-ProMcBot-Timestamp': '<fresh Unix timestamp>',
        'X-ProMcBot-Nonce': '<unique request nonce>',
        'X-ProMcBot-Signature': '<HMAC-SHA256; secret never shown>',
      },
      body: { events: state.queuedEvents.slice(0, BATCH_SIZE).map(({ eventId, type, occurredAt, serverId, instanceId, data }) => ({ eventId, type, occurredAt, serverId, instanceId, data })) },
    };
  }

  return Object.freeze({ createState, transition, requestPreview });
}));

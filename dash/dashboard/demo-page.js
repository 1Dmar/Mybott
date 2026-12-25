'use strict';

(() => {
  const simulator = window.ProMcBotDemoSimulator;
  const message = document.getElementById('simMessage');
  if (!simulator) {
    message.textContent = 'The local simulator could not load. Refresh the page to try again.';
    console.error('[demo] local simulator module is unavailable');
    return;
  }

  let state = simulator.createState();
  const byId = id => document.getElementById(id);

  function formatTime(value) {
    return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function renderConsole() {
    const log = byId('consoleLog');
    log.replaceChildren();
    state.chat.slice(-3).forEach(entry => {
      const row = document.createElement('div');
      row.className = 'event';
      const icon = document.createElement('i');
      icon.className = entry.kind === 'join' ? 'bx bx-user-plus' : entry.kind === 'leave' ? 'bx bx-log-out' : 'bx bx-transfer-alt';
      const copy = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = entry.kind === 'join' ? 'Player joined' : entry.kind === 'leave' ? 'Player left' : 'Minecraft server event';
      const detail = document.createElement('span');
      detail.textContent = entry.text;
      const time = document.createElement('time');
      time.textContent = formatTime(entry.time);
      copy.append(title, detail);
      row.append(icon, copy, time);
      log.append(row);
    });
    byId('onlineCount').textContent = String(state.onlinePlayers.length);
    byId('actionCount').textContent = String(state.events.length);
  }

  function render() {
    byId('simOnlineCount').textContent = String(state.onlinePlayers.length);
    byId('simOnlineLabel').textContent = `${state.onlinePlayers.length} / 100 players`;
    byId('simJoinCount').textContent = String(state.joins);
    byId('simLeaveCount').textContent = String(state.leaves);
    byId('simAcceptedCount').textContent = String(state.acceptedEvents);
    byId('simServerState').textContent = state.networkOnline ? 'Plugin connected · simulated' : 'Backend offline · simulated';
    byId('simMessage').textContent = state.lastMessage;
    byId('simStage1State').textContent = state.events[0]?.type || 'Waiting';
    byId('simStage2State').textContent = `${state.queuedEvents.length} pending`;
    byId('simStage3State').textContent = state.networkOnline ? (state.queuedEvents.length ? 'Ready to sign' : 'Heartbeat ready') : 'Retry later';
    byId('simStage4State').textContent = `${state.acceptedEvents} accepted`;
    ['simStage1', 'simStage2', 'simStage3', 'simStage4'].forEach(id => byId(id).classList.remove('active'));
    byId(state.networkOnline ? (state.queuedEvents.length ? 'simStage2' : 'simStage1') : 'simStage2').classList.add('active');
    byId('simNetworkButton').innerHTML = state.networkOnline
      ? '<i class="bx bx-wifi-off"></i> Simulate outage'
      : '<i class="bx bx-wifi"></i> Restore connection';
    byId('simFlushButton').disabled = !state.networkOnline || state.queuedEvents.length === 0;

    const players = byId('simPlayers');
    players.replaceChildren();
    if (!state.onlinePlayers.length) {
      const empty = document.createElement('span');
      empty.className = 'sim-empty';
      empty.textContent = 'The server is empty. Add a demo player.';
      players.append(empty);
    } else {
      state.onlinePlayers.forEach(player => {
        const tag = document.createElement('span');
        tag.className = 'sim-player';
        tag.textContent = `⛏ ${player.name}`;
        players.append(tag);
      });
    }

    const chat = byId('simChat');
    chat.replaceChildren();
    state.chat.forEach(entry => {
      const line = document.createElement('div');
      line.className = `sim-chat-line ${entry.kind}`;
      line.textContent = `[${formatTime(entry.time)}] ${entry.text}`;
      chat.append(line);
    });

    const events = byId('simEvents');
    events.replaceChildren();
    if (!state.events.length) {
      const empty = document.createElement('span');
      empty.className = 'sim-empty';
      empty.textContent = 'No plugin events yet.';
      events.append(empty);
    } else {
      state.events.forEach(event => {
        const row = document.createElement('div');
        row.className = 'sim-event';
        const details = document.createElement('div');
        const payload = document.createElement('code');
        payload.textContent = JSON.stringify({ type: event.type, ...event.data });
        const timestamp = document.createElement('small');
        timestamp.textContent = `${formatTime(event.occurredAt)} · ${event.eventId}`;
        details.append(payload, timestamp);
        const tag = document.createElement('span');
        tag.className = `sim-tag${event.delivery === 'accepted' ? ' accepted' : ''}`;
        tag.textContent = event.delivery;
        row.append(details, tag);
        events.append(row);
      });
    }
    byId('simEventSummary').textContent = `${state.events.length} recent · ${state.queuedEvents.length} queued`;
    byId('simPayload').textContent = JSON.stringify(simulator.requestPreview(state), null, 2);
    renderConsole();

    document.querySelectorAll('[data-stream-action="join"]').forEach(button => {
      button.disabled = state.onlinePlayers.length >= 4;
    });
    document.querySelectorAll('[data-stream-action="leave"]').forEach(button => {
      button.disabled = state.onlinePlayers.length === 0;
    });
  }

  const hero = document.querySelector('.demo-hero');
  const heading = hero.querySelector('h1');
  const highlight = document.createElement('span');
  highlight.textContent = 'Minecraft events.';
  heading.replaceChildren(document.createTextNode('Follow your '), highlight);
  hero.querySelector('p').textContent = 'Simulate player activity and see how ProMcBot turns Minecraft server events into signed telemetry, retries, and dashboard updates.';
  const startButton = hero.querySelector('.demo-button.primary');
  startButton.href = '#stream-lab';
  startButton.innerHTML = '<i class="bx bx-play"></i> Start stream demo';
  hero.querySelector('.demo-note').textContent = 'Local simulation only · no server connection · no login required';
  hero.querySelector('.console-title').textContent = 'ProMcBot Minecraft Demo';
  hero.querySelector('.console-status').textContent = 'Local simulation';
  hero.querySelectorAll('.console-metric small')[1].textContent = 'Connection';
  hero.querySelectorAll('.console-metric strong')[1].textContent = 'Demo';
  hero.querySelectorAll('.console-metric small')[2].textContent = 'Events';
  const actionPanel = document.querySelector('[data-demo-action]')?.closest('.demo-panel');
  actionPanel?.remove();
  const playerCardGrid = document.querySelector('#try .demo-grid');
  playerCardGrid.style.gridTemplateColumns = 'minmax(0, 1fr)';
  playerCardGrid.style.maxWidth = '720px';
  playerCardGrid.style.margin = '0 auto';
  const tryHeading = document.querySelector('#try .section-heading h2');
  tryHeading.textContent = 'A real player-card preview.';
  byId('simPayload').closest('.sim-panel').querySelector('h3').textContent = 'Signed HTTPS request preview';
  document.querySelectorAll('#try .step h3').forEach((step, index) => {
    step.textContent = ['Capture the signal', 'Follow the delivery', 'See the player card'][index];
  });
  document.querySelectorAll('#try .step p').forEach((step, index) => {
    step.textContent = [
      'Generate join, leave, count, and heartbeat events locally.',
      'Inspect the queue, signed request shape, and simulated acknowledgement.',
      'Preview the same Player Card renderer used by the bot.',
    ][index];
  });

  document.querySelectorAll('[data-stream-action]').forEach(button => {
    button.addEventListener('click', () => {
      const result = simulator.transition(state, button.dataset.streamAction);
      state = result.state;
      render();
    });
  });
  byId('simReset').addEventListener('click', () => {
    state = simulator.createState();
    render();
  });

  render();
})();

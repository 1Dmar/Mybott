'use strict';

(() => {
  const image = document.getElementById('playerCardPreview');
  const status = document.getElementById('cardStatus');
  const oldGenerateButton = document.getElementById('refreshCard');
  if (!image || !status || !oldGenerateButton) return;

  image.removeAttribute('src');
  image.hidden = true;
  status.textContent = 'Enter the Minecraft server ID and a player name to view a public player card with that server’s measured activity.';

  const styles = document.createElement('style');
  styles.textContent = '.demo-card-form{display:grid;gap:10px;margin-bottom:14px}.demo-card-form label{display:grid;gap:5px;color:var(--text-secondary);font-size:11px;font-weight:750}.demo-card-form input{width:100%;min-height:40px;padding:9px 11px;border:1px solid var(--demo-line);border-radius:9px;background:var(--demo-surface);color:var(--text);font:inherit;font-size:12px}.demo-card-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}.demo-card-form button{width:100%;min-height:40px;padding:9px 11px;border:1px solid var(--demo-line);border-radius:9px;background:var(--demo-surface);color:var(--text);font:inherit;font-size:11px;font-weight:800;cursor:pointer}.demo-card-form button.primary{border-color:transparent;background:var(--demo-blue);color:#fff}.demo-card-form button:disabled{cursor:wait;opacity:.65}.card-preview[hidden]{display:none}';
  document.head.append(styles);

  const form = document.createElement('div');
  form.className = 'demo-card-form';
  const playerLabel = document.createElement('label');
  playerLabel.textContent = 'Minecraft player name';
  const playerInput = document.createElement('input');
  playerInput.type = 'text';
  playerInput.autocomplete = 'off';
  playerInput.maxLength = 32;
  playerInput.placeholder = 'Player name';
  playerInput.setAttribute('aria-label', 'Minecraft player name');
  playerLabel.append(playerInput);

  const serverLabel = document.createElement('label');
  serverLabel.textContent = 'Discord server ID';
  const serverInput = document.createElement('input');
  serverInput.type = 'text';
  serverInput.inputMode = 'numeric';
  serverInput.autocomplete = 'off';
  serverInput.maxLength = 25;
  serverInput.placeholder = 'ID of the server to show activity from';
  serverInput.setAttribute('aria-label', 'Discord server ID');
  serverLabel.append(serverInput);

  const buttons = document.createElement('div');
  buttons.className = 'demo-card-actions';
  const lookupButton = document.createElement('button');
  lookupButton.type = 'button';
  lookupButton.textContent = 'Show this player';
  const randomButton = oldGenerateButton.cloneNode(true);
  randomButton.id = 'refreshCard';
  randomButton.classList.add('primary');
  randomButton.innerHTML = '<i class="bx bx-refresh"></i> Generate another card';
  oldGenerateButton.replaceWith(randomButton);
  buttons.append(lookupButton, randomButton);
  form.append(playerLabel, serverLabel, buttons);
  image.before(form);

  let previousObjectUrl = null;
  let requestId = 0;

  async function generate(random = false) {
    const serverId = serverInput.value.trim();
    const player = playerInput.value.trim();
    if (!/^\d{5,25}$/.test(serverId)) {
      status.textContent = 'Enter a valid Discord server ID (5–25 digits) first.';
      return;
    }
    if (!random && !/^[A-Za-z0-9_]{1,32}$/.test(player)) {
      status.textContent = 'Enter a valid Minecraft player name (letters, numbers, and underscores).';
      return;
    }

    const currentRequest = ++requestId;
    lookupButton.disabled = true;
    randomButton.disabled = true;
    status.textContent = random ? 'Finding a public player from this server…' : `Generating ${player}’s server-scoped player card…`;
    try {
      const query = new URLSearchParams({ serverId });
      if (random) {
        query.set('random', '1');
        if (player) query.set('excludePlayer', player);
      }
      else query.set('player', player);
      const response = await fetch(`/api/demo/playercard?${query}`, { cache: 'no-store' });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        if (response.status === 404) throw new Error(random
          ? 'No different public player card was found on this server. Try another server or enter a player name.'
          : 'No public player card for this name was found in that server. The player must have linked their account and enabled public cards.');
        if (response.status === 503) throw new Error('Player cards are temporarily unavailable. Try again shortly.');
        throw new Error(result.error === 'valid_server_id_required' ? 'Enter a valid Discord server ID.' : 'Could not generate the player card. Check the server ID and try again.');
      }
      const blob = await response.blob();
      if (!blob.type.startsWith('image/')) throw new Error('The player card could not be generated.');
      if (currentRequest !== requestId) return;
      if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
      previousObjectUrl = URL.createObjectURL(blob);
      image.src = previousObjectUrl;
      image.alt = 'Minecraft player card generated from public server-scoped player activity';
      image.hidden = false;
      const actualPlayer = response.headers.get('X-Player-Name');
      if (actualPlayer) playerInput.value = decodeURIComponent(actualPlayer);
      status.textContent = `Showing ${playerInput.value}’s public card and measured activity for server ${serverId}. No player-card URL is shown or shared.`;
    } catch (error) {
      if (currentRequest === requestId) status.textContent = error.message;
    } finally {
      if (currentRequest === requestId) {
        lookupButton.disabled = false;
        randomButton.disabled = false;
      }
    }
  }

  lookupButton.addEventListener('click', () => generate(false));
  randomButton.addEventListener('click', () => generate(true));
  [playerInput, serverInput].forEach(input => input.addEventListener('keydown', event => {
    if (event.key === 'Enter') generate(false);
  }));
  window.addEventListener('pagehide', () => {
    if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
  }, { once: true });
})();

(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const number = value => (Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0);
  const fmtNumber = value => Math.floor(number(value)).toLocaleString();
  const fmtSeconds = value => {
    const seconds = Math.floor(number(value));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
    if (hours) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  };
  const safeAssetUrl = value => {
    const raw = String(value || '').trim();
    if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
    try {
      const url = new URL(raw);
      return url.protocol === 'https:' ? url.href : '/dashboard/logo.png';
    } catch (_) { return '/dashboard/logo.png'; }
  };
  const api = async (url, options = {}) => {
    const response = await fetch(url, {
      cache: 'no-store', credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', ...(options.headers || {}) },
      ...options
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || 'Request failed');
    return data;
  };

  let accountData = null;
  let servers = [];
  let availableServers = [];
  let addingServer = false;
  let selectedServerId = null;
  let activeClaimId = null;
  let claimPoll = null;
  let searchTimer = null;
  let availableRequest = null;

  function initSkin(identity) {
    const image = $('skinRender');
    if (!image) return;
    const key = encodeURIComponent(identity?.uuid || identity?.username || 'Steve');
    image.src = `https://skinrender.dev/render/${key}/body.apng?pose=walk&format=apng&frames=24&fps=24&size=128&fit=false&bg=transparent`;
    image.onerror = () => {
      image.onerror = null;
      image.src = `https://skinrender.dev/render/${key}/body?pose=walk&size=128&fit=false&bg=transparent`;
    };
  }

  function renderIdentity() {
    const identities = accountData?.identities || [];
    const identity = identities.find(item => String(item._id) === String(accountData?.account?.primaryIdentityId)) || identities[0] || null;
    const linkedNames = (accountData?.links || []).map(link => link.identity?.username).filter(Boolean);
    const username = identity?.username || linkedNames[0] || '';
    $('minecraftName').textContent = username || 'Not linked yet';
    $('minecraftAccountType').textContent = identity
      ? `${identity.accountType === 'online' ? 'Official Minecraft account' : 'Linked Minecraft identity'}${identity.verificationLevel ? ` · ${String(identity.verificationLevel).replace(/_/g, ' ')}` : ''}`
      : 'Choose a server below to link your Minecraft identity.';
    initSkin(identity || (username ? { username } : null));
  }

  function renderSummary() {
    const stats = accountData?.globalStats || {};
    $('playTime').textContent = fmtSeconds(stats.sessionSeconds);
    $('sessions').textContent = fmtNumber(stats.joins);
    $('connectedServers').textContent = fmtNumber(stats.servers ?? (accountData?.links || []).length);
    renderIdentity();
    renderAchievements(stats);
    renderActivity();
  }

  function renderAchievements(stats) {
    const joins = number(stats.joins);
    const seconds = number(stats.sessionSeconds);
    const linkedServerCount = number(stats.servers ?? (accountData?.links || []).length);
    const events = number(stats.observedEvents);
    const achievements = [
      { title: 'First connection', description: 'Record your first player session.', icon: 'bx-log-in-circle', value: joins, goal: 1, unit: 'session' },
      { title: 'Familiar face', description: 'Join a linked world 10 times.', icon: 'bx-user-check', value: joins, goal: 10, unit: 'sessions' },
      { title: 'Time well spent', description: 'Record one hour of measured play.', icon: 'bx-time-five', value: seconds, goal: 3600, unit: 'hour', format: fmtSeconds },
      { title: 'World hopper', description: 'Connect your profile to 3 worlds.', icon: 'bx-world', value: linkedServerCount, goal: 3, unit: 'worlds' },
      { title: 'On the record', description: 'Build a history of 50 telemetry events.', icon: 'bx-pulse', value: events, goal: 50, unit: 'events' },
      { title: 'Seasoned adventurer', description: 'Reach 100 recorded player sessions.', icon: 'bx-shield-quarter', value: joins, goal: 100, unit: 'sessions' }
    ];
    const unlocked = achievements.filter(item => item.value >= item.goal).length;
    $('achievementCount').textContent = `${unlocked} / ${achievements.length} unlocked`;
    $('achievements').innerHTML = achievements.map(item => {
      const earned = item.value >= item.goal;
      const percentage = Math.max(0, Math.min(100, Math.round(item.value / item.goal * 100)));
      const progressValue = item.format ? item.format(item.value) : fmtNumber(item.value);
      const goalValue = item.format ? item.format(item.goal) : fmtNumber(item.goal);
      return `<article class="achievement-card${earned ? ' is-earned' : ''}" aria-label="${escapeHtml(item.title)}${earned ? ', unlocked' : ', progress'}">
        <span class="achievement-icon"><i class="bx ${escapeHtml(item.icon)}" aria-hidden="true"></i></span>
        <strong>${escapeHtml(item.title)}${earned ? ' ✓' : ''}</strong>
        <small>${escapeHtml(item.description)}</small>
        <div class="achievement-progress"><div class="achievement-progress-track" role="progressbar" aria-label="${escapeHtml(item.title)} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percentage}"><i style="width:${percentage}%"></i></div><span>${escapeHtml(progressValue)} / ${escapeHtml(goalValue)}</span></div>
      </article>`;
    }).join('');
  }

  function renderActivity() {
    const links = accountData?.links || [];
    const serverById = new Map(servers.map(server => [String(server.id), server]));
    if (!links.length) {
      $('activityList').innerHTML = '<div class="player-empty"><i class="bx bx-time-five" aria-hidden="true"></i>Your linked-server activity will appear here.</div>';
      return;
    }
    $('activityList').innerHTML = links.slice(0, 5).map(link => {
      const server = serverById.get(String(link.serverId));
      const when = link.lastSeenAt || link.firstSeenAt;
      const date = when ? new Date(when) : null;
      const dateLabel = date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'Linked';
      const name = link.identity?.username || 'Minecraft player';
      const serverName = server?.name || 'Minecraft server';
      return `<div class="activity-item"><span class="activity-mark"><i class="bx bx-link-alt" aria-hidden="true"></i></span><span class="activity-copy"><strong>${escapeHtml(name)}</strong> linked with ${escapeHtml(serverName)}</span><time>${escapeHtml(dateLabel)}</time></div>`;
    }).join('');
  }

  function isLinked(server) {
    return Boolean(server?.linked || (accountData?.links || []).some(link => String(link.serverId) === String(server?.id)));
  }

  function renderServers() {
    const query = addingServer ? ($('serverSearch').value || '').trim().toLowerCase() : '';
    const source = addingServer ? availableServers : servers;
    const list = source
      .filter(server => addingServer ? !isLinked(server) : isLinked(server))
      .filter(server => !query || String(server.name || '').toLowerCase().includes(query));
    $('serverSearchWrap').hidden = !addingServer;
    $('addServerToggle').innerHTML = addingServer
      ? '<i class="bx bx-arrow-back" aria-hidden="true"></i> Back to linked servers'
      : '<i class="bx bx-plus" aria-hidden="true"></i> Find a server';
    if (!addingServer) $('serverSearch').value = '';

    if (!list.length) {
      const content = addingServer
        ? (query ? 'No eligible Minecraft servers matched that search.' : 'Type a server name to find an eligible world. The server must have ProMcBot installed.')
        : 'No Minecraft servers are linked yet. Choose “Find a server” to search available worlds.';
      $('serverGrid').innerHTML = `<div class="player-empty"><i class="bx bx-search-alt" aria-hidden="true"></i>${escapeHtml(content)}</div>`;
      return;
    }

    $('serverGrid').innerHTML = list.map(server => {
      const linked = isLinked(server);
      const status = server.pluginOnline ? 'Plugin online' : linked ? 'Linked · telemetry may be offline' : server.canClaim ? 'Ready to link' : 'Plugin not registered';
      const icon = safeAssetUrl(server.iconUrl || '/dashboard/logo.png');
      return `<button class="server-option" type="button" data-server="${escapeHtml(server.id)}" aria-label="Select ${escapeHtml(server.name)}">
        <img src="${escapeHtml(icon)}" alt="" loading="lazy">
        <span class="server-option-copy"><strong>${escapeHtml(server.name || 'Minecraft server')}</strong><small>${escapeHtml(status)}</small></span>
        <span class="server-state${server.pluginOnline ? ' online' : ''}" aria-hidden="true"></span>
      </button>`;
    }).join('');
    $('serverGrid').querySelectorAll('[data-server]').forEach(button => {
      button.addEventListener('click', () => chooseServer(button.dataset.server));
    });
    $('serverGrid').querySelectorAll('.server-option img').forEach(image => {
      image.addEventListener('error', () => { image.src = '/dashboard/logo.png'; }, { once: true });
    });
  }

  function claimMessage(status, reason) {
    if (status === 'consumed') return 'The Minecraft link has been verified.';
    if (status === 'processing') return 'The server received your code. Verification is processing.';
    if (status === 'cancelled') return 'The link request was cancelled.';
    if (status === 'expired') return 'This code expired. Create a new link request to continue.';
    if (reason === 'wrong_server') return 'This code was used on a different server.';
    if (reason === 'username_mismatch') return 'The Minecraft username did not match.';
    if (status === 'rejected' && reason === 'identity_conflict') return 'This Minecraft identity is already linked to another account. Contact server support if you think this is a mistake.';
    if (status === 'rejected') return 'The server rejected this link request. Check the Minecraft account and try again.';
    return 'Waiting for the ProMcBot plugin to confirm your code…';
  }

  function stopClaimPolling() {
    if (claimPoll) window.clearInterval(claimPoll);
    claimPoll = null;
  }

  async function chooseServer(id) {
    selectedServerId = String(id || '');
    const server = [...servers, ...availableServers].find(item => String(item.id) === selectedServerId);
    if (!server) return;
    const link = (accountData?.links || []).find(item => String(item.serverId) === selectedServerId);
    $('serverPicker').hidden = true;
    $('playerDetail').hidden = false;
    $('detailServerName').textContent = server.name || 'Minecraft server';
    $('playerName').textContent = link?.identity?.username ? `Linked Minecraft account: ${link.identity.username}` : 'No Minecraft identity is linked to this server yet.';
    $('claimArea').innerHTML = '';
    $('unlinkServer').hidden = !link;

    if (link) {
      $('claimArea').innerHTML = '<div class="claim-message"><strong>Account connected.</strong> Server-reported progress for this world contributes to your player profile.</div>';
    } else if (server.canClaim) {
      $('claimArea').innerHTML = '<div class="claim-message">Create a one-time code, then run it in Minecraft using the ProMcBot command shown below.</div><button class="player-button primary" id="createClaim" type="button"><i class="bx bx-link-alt" aria-hidden="true"></i> Create link code</button>';
      $('createClaim').addEventListener('click', createClaim);
    } else {
      $('claimArea').innerHTML = '<div class="claim-message">The ProMcBot plugin must be registered on this server before player linking is available.</div>';
    }
  }

  async function createClaim() {
    const button = $('createClaim');
    if (!button || !selectedServerId) return;
    button.disabled = true;
    try {
      const result = await api('/api/player/links/claim', { method: 'POST', body: JSON.stringify({ serverId: selectedServerId }) });
      activeClaimId = result.claimId;
      $('claimArea').innerHTML = `<div class="claim-message">Run this command in Minecraft within 10 minutes:<br><code>/promcbot link ${escapeHtml(result.code)}</code><div id="claimStatus" role="status" style="margin-top:8px">${escapeHtml(claimMessage(result.status))}</div></div><button class="player-button danger" id="cancelClaim" type="button">Cancel request</button>`;
      $('cancelClaim').addEventListener('click', cancelClaim);
      stopClaimPolling();
      claimPoll = window.setInterval(() => checkClaim(result.claimId), 2200);
    } catch (error) {
      button.disabled = false;
      $('claimArea').insertAdjacentHTML('beforeend', `<div class="claim-message" role="alert">${escapeHtml(error.message)}</div>`);
    }
  }

  async function checkClaim(id) {
    try {
      const result = await api(`/api/player/links/claim/${encodeURIComponent(id)}`);
      const status = $('claimStatus');
      if (status) status.textContent = claimMessage(result.status, result.rejectionReason);
      if (result.status === 'consumed' || result.status === 'cancelled' || result.status === 'expired' || result.status === 'rejected') {
        stopClaimPolling();
        if (result.status === 'consumed') {
          await loadData();
          if (selectedServerId) chooseServer(selectedServerId);
        }
      }
    } catch (_) { /* transient poll errors should not interrupt the user's linking flow */ }
  }

  async function cancelClaim() {
    stopClaimPolling();
    if (!activeClaimId) return;
    try {
      await api(`/api/player/links/claim/${encodeURIComponent(activeClaimId)}`, { method: 'DELETE' });
      $('claimArea').innerHTML = '<div class="claim-message">Link request cancelled.</div>';
    } catch (error) {
      $('claimArea').insertAdjacentHTML('beforeend', `<div class="claim-message" role="alert">${escapeHtml(error.message)}</div>`);
    }
  }

  async function unlinkServer() {
    if (!selectedServerId || !window.confirm('Unlink this Minecraft identity from this server?')) return;
    try {
      await api(`/api/player/servers/${encodeURIComponent(selectedServerId)}/link`, { method: 'DELETE' });
      selectedServerId = null;
      $('playerDetail').hidden = true;
      $('serverPicker').hidden = false;
      await loadData();
    } catch (error) { window.alert(error.message); }
  }

  async function unlinkAccount() {
    if (!window.confirm('Unlink your complete Minecraft player account?')) return;
    try {
      await api('/api/player/account/link', { method: 'DELETE' });
      accountData = null;
      servers = [];
      availableServers = [];
      addingServer = false;
      selectedServerId = null;
      $('playerDetail').hidden = true;
      $('serverPicker').hidden = false;
      await loadData();
    } catch (error) { window.alert(error.message); }
  }

  function populateSettings() {
    const card = accountData?.card;
    if (!card) return;
    if (card.template) $('template').value = card.template;
    if (/^#[0-9a-f]{6}$/i.test(String(card.accentColor || ''))) $('accentColor').value = card.accentColor;
    if (typeof card.bio === 'string') $('bio').value = card.bio;
    const fields = card.fields || {};
    for (const key of ['showGlobalStats', 'showServerStats', 'showAchievements']) {
      if (typeof fields[key] === 'boolean') $(key).checked = fields[key];
    }
    const privacy = accountData.account?.globalPrivacy || {};
    document.querySelectorAll('[data-privacy]').forEach(input => {
      const key = input.dataset.privacy;
      if (typeof privacy[key] === 'boolean') input.checked = privacy[key];
    });
  }

  async function loadAvailableServers() {
    if (!addingServer) return;
    if (availableRequest) availableRequest.abort();
    availableRequest = new AbortController();
    const query = $('serverSearch').value.trim();
    if (!query) { availableServers = []; renderServers(); return; }
    try {
      const result = await api(`/api/player/servers/available?limit=24&search=${encodeURIComponent(query)}`, { signal: availableRequest.signal });
      availableServers = (result.servers || []).filter(server => !isLinked(server));
      renderServers();
    } catch (error) {
      if (error.name !== 'AbortError') $('serverGrid').innerHTML = '<div class="player-empty danger">Unable to search for servers right now.</div>';
    }
  }

  async function loadData() {
    $('serverGrid').innerHTML = '<div class="player-empty">Loading connected servers…</div>';
    try {
      const [account, serverResult] = await Promise.all([
        api('/api/player/account'),
        api('/api/player/servers')
      ]);
      accountData = account;
      servers = serverResult.servers || [];
      availableServers = [];
      renderSummary();
      renderServers();
      populateSettings();
    } catch (error) {
      $('serverGrid').innerHTML = `<div class="player-empty danger"><i class="bx bx-error-circle" aria-hidden="true"></i>${escapeHtml(error.message || 'Player data is unavailable.')}</div>`;
      $('achievements').innerHTML = '<div class="player-empty">Achievements will appear after player telemetry is available.</div>';
      $('achievementCount').textContent = '—';
      $('activityList').innerHTML = '<div class="player-empty">Activity is temporarily unavailable.</div>';
    }
  }

  function setupControls() {
    $('addServerToggle').addEventListener('click', () => {
      addingServer = !addingServer;
      availableServers = [];
      if (addingServer) $('serverSearch').value = '';
      renderServers();
      if (addingServer) $('serverSearch').focus();
    });
    $('serverSearch').addEventListener('input', () => {
      if (!addingServer) return;
      renderServers();
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(loadAvailableServers, 260);
    });
    $('backToServers').addEventListener('click', () => {
      stopClaimPolling();
      selectedServerId = null;
      $('playerDetail').hidden = true;
      $('serverPicker').hidden = false;
    });
    $('unlinkServer').addEventListener('click', unlinkServer);
    $('unlinkAccount').addEventListener('click', unlinkAccount);

    document.querySelectorAll('[data-privacy]').forEach(input => input.addEventListener('change', async () => {
      const privacy = {};
      document.querySelectorAll('[data-privacy]').forEach(item => { privacy[item.dataset.privacy] = item.checked; });
      try {
        const result = await api('/api/player/account/privacy', { method: 'PATCH', body: JSON.stringify({ privacy }) });
        if (accountData?.account) accountData.account.globalPrivacy = result.globalPrivacy;
      } catch (error) {
        input.checked = !input.checked;
        window.alert(error.message);
      }
    }));

    $('cardForm').addEventListener('submit', async event => {
      event.preventDefault();
      const submit = $('cardForm').querySelector('button[type="submit"]');
      submit.disabled = true;
      $('settingsNotice').textContent = 'Saving…';
      try {
        const result = await api('/api/player/card', {
          method: 'PATCH',
          body: JSON.stringify({
            template: $('template').value,
            accentColor: $('accentColor').value,
            bio: $('bio').value,
            publicEnabled: true,
            fields: {
              showGlobalStats: $('showGlobalStats').checked,
              showServerStats: $('showServerStats').checked,
              showAchievements: $('showAchievements').checked
            }
          })
        });
        if (accountData) accountData.card = result.card;
        $('settingsNotice').textContent = 'Settings saved.';
      } catch (error) {
        $('settingsNotice').textContent = error.message || 'Unable to save settings.';
      } finally { submit.disabled = false; }
    });
  }

  setupControls();
  loadData();
})();

(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const api = async url => {
    const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || 'Player data is unavailable.');
    return data;
  };

  let servers = [];
  async function renderSelection() {
    const serverId = $('achievementServerSelect').value;
    const server = servers.find(item => String(item.id) === serverId);
    if (!server) {
      $('achievementCollectionSummary').textContent = 'Link a Minecraft server to see its earned badges.';
      $('achievementDataNote').textContent = 'No linked server selected';
      $('achievementCollectionCount').textContent = '0 earned';
      $('achievementPageGrid').innerHTML = '<div class="player-empty achievement-page-empty">Link a Minecraft server in Player Center to see its badges.</div>';
      return;
    }
    $('achievementDataNote').textContent = `${server.name || 'Selected server'} · Server-specific badges`;
    $('achievementCollectionSummary').textContent = `Badges earned on ${server.name || 'this server'} only.`;
    $('achievementPageGrid').innerHTML = '<div class="player-empty">Loading earned badges…</div>';
    try {
      const result = await api(`/api/player/achievements?serverId=${encodeURIComponent(serverId)}`);
      const achievements = result.achievements || [];
      $('achievementCollectionCount').textContent = `${achievements.length} earned`;
      if (!achievements.length) {
        $('achievementPageGrid').innerHTML = '<div class="player-empty achievement-page-empty">No badges earned on this server yet.</div>';
        return;
      }
      $('achievementPageGrid').innerHTML = achievements.map(item => {
        const date = new Date(item.awardedAt);
        const validDate = !Number.isNaN(date.getTime());
        const dateLabel = validDate ? date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'Date unavailable';
        const isoDate = validDate ? date.toISOString() : '';
        const icon = String(item.icon || '');
        const iconMarkup = icon.startsWith('data:image/png;base64,')
          ? `<img src="${escapeHtml(icon)}" alt="">`
          : `<i class="bx ${escapeHtml(icon)}" aria-hidden="true"></i>`;
        return `<article class="server-achievement-badge" aria-label="${escapeHtml(item.title)}, earned ${escapeHtml(dateLabel)}"><span class="achievement-icon">${iconMarkup}</span><strong>${escapeHtml(item.title)}</strong><time datetime="${escapeHtml(isoDate)}">${escapeHtml(dateLabel)}</time></article>`;
      }).join('');
    } catch (error) {
      $('achievementPageGrid').innerHTML = `<div class="player-empty danger achievement-page-empty">${escapeHtml(error.message || 'Achievement badges are unavailable.')}</div>`;
    }
  }

  function showError(message) {
    $('achievementPageGrid').innerHTML = '<div class="player-empty danger achievement-page-empty"><i class="bx bx-error-circle" aria-hidden="true"></i>Achievement data could not be loaded.</div>';
    $('achievementNotice').hidden = false;
    $('achievementNotice').classList.add('danger');
    $('achievementNotice').textContent = message || 'Try again later.';
    $('achievementDataNote').textContent = 'Player progress unavailable';
    $('achievementCollectionCount').textContent = '—';
  }

  async function load() {
    try {
      const serverData = await api('/api/player/servers');
      servers = (serverData.servers || []).filter(server => server && server.id !== undefined && server.id !== null);
      const select = $('achievementServerSelect');
      const requested = new URLSearchParams(location.search).get('serverId');
      select.replaceChildren();
      servers.forEach(server => {
        const option = document.createElement('option');
        option.value = String(server.id);
        option.textContent = String(server.name || 'Minecraft server');
        select.appendChild(option);
      });
      if (requested && servers.some(server => String(server.id) === requested)) select.value = requested;
      $('achievementNotice').hidden = true;
      $('achievementNotice').classList.remove('danger');
      await renderSelection();
    } catch (error) {
      showError(error.message);
    }
  }

  $('achievementServerSelect').addEventListener('change', renderSelection);
  load();
})();

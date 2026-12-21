(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const api = async url => {
    const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || 'Player data is unavailable.');
    return data;
  };

  let allStats = {};
  let servers = [];
  let achievements = [];
  let currentFilter = 'all';

  function populateServerSelector() {
    const select = $('achievementServerSelect');
    const previous = select.value || 'all';
    select.replaceChildren();
    const allOption = document.createElement('option');
    allOption.value = 'all';
    allOption.textContent = 'All linked servers';
    select.appendChild(allOption);
    servers.forEach(server => {
      const option = document.createElement('option');
      option.value = String(server.id);
      option.textContent = String(server.name || 'Minecraft server');
      select.appendChild(option);
    });
    select.value = servers.some(server => String(server.id) === previous) ? previous : 'all';
  }

  function render() {
    const query = $('achievementSearch').value.trim().toLocaleLowerCase();
    const visible = achievements.filter(item => {
      if (currentFilter === 'unlocked' && !item.unlocked) return false;
      if (currentFilter === 'progress' && (item.unlocked || item.current <= 0)) return false;
      if (currentFilter === 'locked' && (item.unlocked || item.current > 0)) return false;
      const state = item.unlocked ? 'unlocked' : item.current > 0 ? 'in progress' : 'locked';
      const haystack = `${item.title} ${item.description} ${item.category} ${item.rarity} ${state}`.toLocaleLowerCase();
      return !query || haystack.includes(query);
    });
    if (!visible.length) {
      $('achievementPageGrid').innerHTML = '<div class="player-empty achievement-page-empty"><i class="bx bx-search-alt" aria-hidden="true"></i>No achievements match this filter.</div>';
      return;
    }
    $('achievementPageGrid').innerHTML = visible.map(item => window.PlayerAchievements.renderCard(item)).join('');
  }

  function renderSelection() {
    const selectedId = $('achievementServerSelect').value || 'all';
    const selectedServer = selectedId === 'all' ? null : servers.find(server => String(server.id) === selectedId);
    const stats = selectedServer?.stats || allStats;
    const linkedServerCount = selectedServer ? 1 : Number(allStats.servers ?? servers.length) || 0;
    achievements = window.PlayerAchievements.calculate(stats, linkedServerCount, { scope: selectedServer ? 'server' : 'all' });

    const unlocked = achievements.filter(item => item.unlocked).length;
    const total = achievements.length;
    const percent = total ? Math.round(unlocked / total * 100) : 0;
    $('achievementPercent').textContent = `${percent}%`;
    $('achievementUnlocked').textContent = String(unlocked);
    $('achievementTotal').textContent = String(total);
    $('achievementCollectionCount').textContent = `${unlocked} / ${total} unlocked`;
    $('achievementPlayTime').textContent = window.PlayerAchievements.formatDuration(stats.sessionSeconds);
    const progress = $('achievementTotalProgress');
    progress.style.width = `${percent}%`;
    progress.parentElement.setAttribute('aria-valuenow', String(percent));

    if (selectedServer) {
      $('achievementCollectionSummary').textContent = `Showing milestones earned on ${selectedServer.name || 'this server'} only.`;
      $('achievementDataNote').textContent = `${selectedServer.name || 'Selected server'} · Using recorded server telemetry`;
    } else {
      $('achievementCollectionSummary').textContent = 'Showing milestones across your linked Minecraft servers.';
      $('achievementDataNote').textContent = servers.length ? 'Updated from recorded server telemetry' : 'Link a server to start recording achievements';
    }
    render();
  }

  function showError(message) {
    $('achievementPageGrid').innerHTML = '<div class="player-empty danger achievement-page-empty"><i class="bx bx-error-circle" aria-hidden="true"></i>Achievement data could not be loaded.</div>';
    $('achievementNotice').hidden = false;
    $('achievementNotice').classList.add('danger');
    $('achievementNotice').textContent = message || 'Try again later.';
    $('achievementDataNote').textContent = 'Player progress unavailable';
    $('achievementPercent').textContent = '—%';
    $('achievementUnlocked').textContent = '—';
    $('achievementTotal').textContent = '—';
    $('achievementPlayTime').textContent = '—';
    $('achievementCollectionCount').textContent = '—';
  }

  async function load() {
    try {
      const [accountData, serverData] = await Promise.all([api('/api/player/account'), api('/api/player/servers')]);
      allStats = accountData.globalStats || {};
      servers = (serverData.servers || []).filter(server => server && server.id !== undefined && server.id !== null);
      populateServerSelector();
      $('achievementNotice').hidden = true;
      $('achievementNotice').classList.remove('danger');
      renderSelection();
    } catch (error) {
      showError(error.message);
    }
  }

  document.querySelectorAll('[data-achievement-filter]').forEach(button => {
    button.addEventListener('click', () => {
      currentFilter = button.dataset.achievementFilter;
      document.querySelectorAll('[data-achievement-filter]').forEach(item => {
        const active = item === button;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', String(active));
      });
      render();
    });
  });
  $('achievementSearch').addEventListener('input', render);
  $('achievementServerSelect').addEventListener('change', renderSelection);
  load();
})();

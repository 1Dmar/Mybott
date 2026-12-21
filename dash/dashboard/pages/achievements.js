(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const api = async url => {
    const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || 'Player data is unavailable.');
    return data;
  };

  let achievements = [];
  let currentFilter = 'all';

  function render() {
    const query = $('achievementSearch').value.trim().toLocaleLowerCase();
    const visible = achievements.filter(item => {
      if (currentFilter === 'unlocked' && !item.unlocked) return false;
      if (currentFilter === 'progress' && item.unlocked) return false;
      const haystack = `${item.title} ${item.description} ${item.category}`.toLocaleLowerCase();
      return !query || haystack.includes(query);
    });
    if (!visible.length) {
      $('achievementPageGrid').innerHTML = '<div class="player-empty achievement-page-empty"><i class="bx bx-search-alt" aria-hidden="true"></i>No achievements match this filter.</div>';
      return;
    }
    $('achievementPageGrid').innerHTML = visible.map(item => window.PlayerAchievements.renderCard(item)).join('');
  }

  function showError(message) {
    $('achievementPageGrid').innerHTML = '<div class="player-empty danger achievement-page-empty"><i class="bx bx-error-circle" aria-hidden="true"></i>Achievement data could not be loaded.</div>';
    $('achievementNotice').hidden = false;
    $('achievementNotice').classList.add('danger');
    $('achievementNotice').textContent = message || 'Try again later.';
    $('achievementDataNote').textContent = 'Player progress unavailable';
    $('achievementUnlocked').textContent = '—';
    $('achievementTotal').textContent = '—';
    $('achievementPlayTime').textContent = '—';
    $('achievementCollectionCount').textContent = '—';
  }

  async function load() {
    try {
      const data = await api('/api/player/account');
      const stats = data.globalStats || {};
      const linkedServers = Number(stats.servers ?? (data.links || []).length) || 0;
      achievements = window.PlayerAchievements.calculate(stats, linkedServers);
      const unlocked = achievements.filter(item => item.unlocked).length;
      $('achievementUnlocked').textContent = `${unlocked} / ${achievements.length}`;
      $('achievementTotal').textContent = String(achievements.length);
      $('achievementPlayTime').textContent = window.PlayerAchievements.formatDuration(stats.sessionSeconds);
      $('achievementCollectionCount').textContent = `${unlocked} unlocked`;
      $('achievementCollectionSummary').textContent = `${linkedServers.toLocaleString()} linked ${linkedServers === 1 ? 'world' : 'worlds'} · Progress is calculated from recorded activity.`;
      $('achievementDataNote').textContent = Number(stats.observedEvents || 0) > 0 ? 'Updated from recorded server telemetry' : 'Connect a server to start recording progress';
      $('achievementNotice').hidden = false;
      $('achievementNotice').classList.remove('danger');
      $('achievementNotice').textContent = 'Progress is based on confirmed player sessions, measured play time, linked servers and telemetry events.';
      render();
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
  load();
})();

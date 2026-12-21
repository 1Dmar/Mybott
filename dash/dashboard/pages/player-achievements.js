(() => {
  'use strict';

  const definitions = [
    { id: 'first-connection', title: 'First connection', description: 'Record your first player session.', icon: 'bx-log-in-circle', category: 'Sessions', metric: 'joins', goal: 1, unit: 'session' },
    { id: 'familiar-face', title: 'Familiar face', description: 'Join a linked world 10 times.', icon: 'bx-user-check', category: 'Sessions', metric: 'joins', goal: 10, unit: 'sessions' },
    { id: 'time-well-spent', title: 'Time well spent', description: 'Record one hour of measured play.', icon: 'bx-time-five', category: 'Play time', metric: 'sessionSeconds', goal: 3600, unit: 'hour', duration: true },
    { id: 'world-hopper', title: 'World hopper', description: 'Connect your profile to 3 worlds.', icon: 'bx-world', category: 'Exploration', metric: 'servers', goal: 3, unit: 'worlds' },
    { id: 'on-the-record', title: 'On the record', description: 'Build a history of 50 telemetry events.', icon: 'bx-pulse', category: 'Activity', metric: 'observedEvents', goal: 50, unit: 'events' },
    { id: 'seasoned-adventurer', title: 'Seasoned adventurer', description: 'Reach 100 recorded player sessions.', icon: 'bx-shield-quarter', category: 'Sessions', metric: 'joins', goal: 100, unit: 'sessions' }
  ];

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const toCount = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
  const formatCount = value => Math.floor(toCount(value)).toLocaleString();
  const formatDuration = value => {
    const seconds = Math.floor(toCount(value));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
    if (hours) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  };

  function calculate(stats = {}, linkedServerCount) {
    const source = stats && typeof stats === 'object' ? stats : {};
    const serverCount = linkedServerCount === undefined ? (source.servers ?? 0) : linkedServerCount;
    return definitions.map(definition => {
      const current = definition.metric === 'servers' ? toCount(serverCount) : toCount(source[definition.metric]);
      const unlocked = current >= definition.goal;
      const progress = Math.max(0, Math.min(100, Math.round(current / definition.goal * 100)));
      const displayCurrent = definition.duration ? formatDuration(current) : formatCount(current);
      const displayGoal = definition.duration ? formatDuration(definition.goal) : formatCount(definition.goal);
      return {
        ...definition,
        current,
        unlocked,
        progress: unlocked ? 100 : progress,
        progressText: `${displayCurrent} / ${displayGoal}`
      };
    });
  }

  function renderCard(achievement, compact = false) {
    const classes = `achievement-card${achievement.unlocked ? ' is-earned' : ''}${compact ? ' achievement-compact' : ''}`;
    const status = achievement.unlocked ? 'unlocked' : 'in progress';
    return `<article class="${classes}" data-achievement="${escapeHtml(achievement.id)}" data-status="${status}" data-category="${escapeHtml(achievement.category)}" aria-label="${escapeHtml(achievement.title)}, ${status}">
      <span class="achievement-icon"><i class="bx ${escapeHtml(achievement.icon)}" aria-hidden="true"></i></span>
      <div class="achievement-copy"><strong>${escapeHtml(achievement.title)}${achievement.unlocked ? ' ✓' : ''}</strong><small>${escapeHtml(achievement.description)}</small>${compact ? '' : `<span class="achievement-category">${escapeHtml(achievement.category)}</span>`}</div>
      <div class="achievement-progress"><div class="achievement-progress-track" role="progressbar" aria-label="${escapeHtml(achievement.title)} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${achievement.progress}"><i style="width:${achievement.progress}%"></i></div><span>${escapeHtml(achievement.progressText)}</span></div>
    </article>`;
  }

  function renderPreview(container, countElement, stats = {}, linkedServerCount, limit = 3) {
    const achievements = calculate(stats, linkedServerCount);
    const unlocked = achievements.filter(item => item.unlocked).length;
    if (countElement) countElement.textContent = `${unlocked} / ${achievements.length} unlocked`;
    const featured = [...achievements].sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || b.progress - a.progress).slice(0, Math.max(1, limit));
    if (container) container.innerHTML = featured.map(item => renderCard(item, true)).join('');
    return { achievements, unlocked, total: achievements.length };
  }

  const api = Object.freeze({ calculate, renderCard, renderPreview, formatDuration });
  if (typeof window !== 'undefined') window.PlayerAchievements = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

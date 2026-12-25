(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const guildId = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '');
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const triggers = [
    { id: 'first_join', label: 'First time joining', min: 1, max: 1, unit: 'first join' },
    { id: 'joins', label: 'Join the server', min: 2, max: 10000, unit: 'joins' },
    { id: 'playtime_minutes', label: 'Total play time', min: 10, max: 100000, unit: 'minutes' },
    { id: 'active_days', label: 'Play on different days', min: 2, max: 3650, unit: 'active days' },
    { id: 'long_session_minutes', label: 'Complete a long session', min: 5, max: 1440, unit: 'minutes in one session' },
    { id: 'weekend_joins', label: 'Join on weekends', min: 1, max: 10000, unit: 'weekend joins' },
    { id: 'consecutive_days', label: 'Play several days in a row', min: 3, max: 90, unit: 'consecutive days' },
  ];
  const icons = [
    'bx-log-in-circle', 'bx-door-open', 'bx-time-five', 'bx-calendar-check', 'bx-run',
    'bx-world', 'bx-sparkles', 'bx-shield-quarter', 'bx-star', 'bx-diamond',
    'bx-trophy', 'bx-leaf', 'bx-map', 'bx-crown', 'bx-heart', 'bx-bolt-circle',
  ];
  let achievements = [];

  const api = async (url, options = {}) => {
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', ...(options.headers || {}) },
      ...options,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || 'Achievement settings could not be saved.');
    return data;
  };

  function render() {
    const list = $('achievementAdminList');
    $('achievementAdminCount').textContent = `${achievements.length} / 5 achievements`;
    $('addAchievement').disabled = achievements.length >= 5;
    if (!achievements.length) {
      list.innerHTML = '<div class="player-empty">No custom achievements yet. Add the first badge for this server.</div>';
      return;
    }
    list.innerHTML = achievements.map((achievement, index) => {
      const trigger = triggers.find(item => item.id === achievement.trigger) || triggers[0];
      const triggerOptions = triggers.map(item => `<option value="${item.id}"${item.id === trigger.id ? ' selected' : ''}>${item.label}</option>`).join('');
      const iconOptions = icons.map(icon => `<option value="${icon}"${icon === achievement.icon ? ' selected' : ''}>${icon.replace('bx-', '').replace(/-/g, ' ')}</option>`).join('');
      const goal = trigger.id === 'first_join' ? 1 : Math.max(trigger.min, Number(achievement.goal) || trigger.min);
      return `<article class="achievement-admin-card" data-index="${index}">
        <div class="achievement-admin-fields">
          <label>Badge name<input data-field="title" maxlength="40" value="${escapeHtml(achievement.title)}" placeholder="First steps"></label>
          <label>Icon<select data-field="icon">${iconOptions}</select></label>
          <label class="wide">Description<textarea data-field="description" maxlength="140" rows="2" placeholder="Describe how players earn this badge">${escapeHtml(achievement.description)}</textarea></label>
          <label class="wide">How players earn it<select data-field="trigger">${triggerOptions}</select></label>
          <label>Target (${escapeHtml(trigger.unit)})<input data-field="goal" type="number" min="${trigger.min}" max="${trigger.max}" value="${goal}"${trigger.id === 'first_join' ? ' disabled' : ''}></label>
        </div>
        <span class="achievement-admin-icon" aria-hidden="true"><i class="bx ${escapeHtml(achievement.icon)}"></i></span>
        <button class="achievement-admin-remove" data-remove="${index}" type="button" aria-label="Remove achievement">Remove</button>
      </article>`;
    }).join('');
    list.querySelectorAll('[data-field]').forEach(input => input.addEventListener('change', () => {
      const card = input.closest('[data-index]');
      const index = Number(card.dataset.index);
      const key = input.dataset.field;
      achievements[index][key] = key === 'goal' ? Number(input.value) : input.value;
      if (key === 'trigger') {
        const selected = triggers.find(item => item.id === input.value);
        achievements[index].goal = selected.id === 'first_join' ? 1 : selected.min;
        render();
      }
      const icon = card.querySelector('.achievement-admin-icon i');
      if (key === 'icon') icon.className = `bx ${escapeHtml(input.value)}`;
    }));
    list.querySelectorAll('[data-remove]').forEach(button => button.addEventListener('click', () => {
      achievements.splice(Number(button.dataset.remove), 1);
      render();
    }));
  }

  function setEditorSaving(saving) {
    $('achievementAdminList').querySelectorAll('input, select, textarea, [data-remove]').forEach(control => {
      if (saving) {
        control.dataset.wasDisabled = String(control.disabled);
        control.disabled = true;
      } else if (control.dataset.wasDisabled !== undefined) {
        control.disabled = control.dataset.wasDisabled === 'true';
        delete control.dataset.wasDisabled;
      }
    });
    $('addAchievement').disabled = saving || achievements.length >= 5;
  }

  async function load() {
    if (!/^\d{5,25}$/.test(guildId)) {
      $('achievementAdminStatus').textContent = 'Invalid server.';
      $('achievementAdminStatus').classList.add('error');
      return;
    }
    try {
      const result = await api(`/api/guilds/${encodeURIComponent(guildId)}/player-achievements`);
      achievements = (result.achievements || []).map(item => ({ ...item }));
      render();
      if (!result.pluginRegistered) $('achievementAdminStatus').textContent = 'Save badges now; awards start after this server has the ProMcBot plugin connected.';
    } catch (error) {
      $('achievementAdminList').innerHTML = `<div class="player-empty danger">${escapeHtml(error.message)}</div>`;
      $('achievementAdminStatus').textContent = 'Only this server owner or a server manager can edit these achievements.';
      $('achievementAdminStatus').classList.add('error');
      $('saveAchievements').disabled = true;
      $('addAchievement').disabled = true;
    }
  }

  $('addAchievement').addEventListener('click', () => {
    if (achievements.length >= 5) return;
    achievements.push({ id: '', title: 'New achievement', description: 'Describe how a player earns this badge.', icon: 'bx-log-in-circle', trigger: 'first_join', goal: 1 });
    render();
  });

  $('saveAchievements').addEventListener('click', async () => {
    const save = $('saveAchievements');
    save.disabled = true;
    setEditorSaving(true);
    $('achievementAdminStatus').classList.remove('error');
    $('achievementAdminStatus').textContent = 'Saving…';
    try {
      const result = await api(`/api/guilds/${encodeURIComponent(guildId)}/player-achievements`, {
        method: 'PUT',
        body: JSON.stringify({ achievements }),
      });
      achievements = result.achievements || [];
      render();
      $('achievementAdminStatus').textContent = 'Achievements saved. New player telemetry will grant earned badges automatically.';
    } catch (error) {
      $('achievementAdminStatus').textContent = error.message;
      $('achievementAdminStatus').classList.add('error');
    } finally {
      save.disabled = false;
      setEditorSaving(false);
    }
  });

  load();
})();

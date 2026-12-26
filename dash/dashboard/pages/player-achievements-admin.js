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
      const customIcon = achievement.icon.startsWith('data:image/png;base64,');
      const iconOptions = `${customIcon ? '<option value="__custom__" selected>Uploaded image</option>' : ''}${icons.map(icon => `<option value="${icon}"${icon === achievement.icon ? ' selected' : ''}>${icon.replace('bx-', '').replace(/-/g, ' ')}</option>`).join('')}`;
      const goal = trigger.id === 'first_join' ? 1 : Math.max(trigger.min, Number(achievement.goal) || trigger.min);
      return `<article class="achievement-admin-card" data-index="${index}">
        <div class="achievement-admin-fields">
          <label>Badge name<input data-field="title" maxlength="40" value="${escapeHtml(achievement.title)}" placeholder="First steps"></label>
          <label>Icon<select data-field="icon">${iconOptions}</select></label>
          <label class="wide">Upload your icon<input data-upload-icon type="file" accept="image/png,image/jpeg,image/webp"><small class="achievement-admin-note">Square image, exactly 128 × 128 px. PNG, JPG, or WebP; max 1 MB.</small><small class="achievement-icon-upload-status" data-icon-status role="status"></small></label>
          <label class="wide">Description<textarea data-field="description" maxlength="140" rows="2" placeholder="Describe how players earn this badge">${escapeHtml(achievement.description)}</textarea></label>
          <label class="wide">How players earn it<select data-field="trigger">${triggerOptions}</select></label>
          <label>Target (${escapeHtml(trigger.unit)})<input data-field="goal" type="number" min="${trigger.min}" max="${trigger.max}" value="${goal}"${trigger.id === 'first_join' ? ' disabled' : ''}></label>
        </div>
        <span class="achievement-admin-icon" aria-hidden="true">${customIcon ? `<img src="${escapeHtml(achievement.icon)}" alt="">` : `<i class="bx ${escapeHtml(achievement.icon)}"></i>`}</span>
        <button class="achievement-admin-remove" data-remove="${index}" type="button" aria-label="Remove achievement">Remove</button>
      </article>`;
    }).join('');
    list.querySelectorAll('[data-field]').forEach(input => input.addEventListener('change', () => {
      const card = input.closest('[data-index]');
      const index = Number(card.dataset.index);
      const key = input.dataset.field;
      if (key === 'icon' && input.value === '__custom__') return;
      achievements[index][key] = key === 'goal' ? Number(input.value) : input.value;
      if (key === 'trigger') {
        const selected = triggers.find(item => item.id === input.value);
        achievements[index].goal = selected.id === 'first_join' ? 1 : selected.min;
        render();
      }
      if (key === 'icon') {
        card.querySelector('.achievement-admin-icon').innerHTML = `<i class="bx ${escapeHtml(input.value)}"></i>`;
      }
    }));
    list.querySelectorAll('[data-upload-icon]').forEach(input => input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      const card = input.closest('[data-index]');
      const status = card.querySelector('[data-icon-status]');
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1024 * 1024) {
        status.textContent = 'Choose a PNG, JPG, or WebP image no larger than 1 MB.';
        return;
      }
      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Could not read that image.'));
          reader.readAsDataURL(file);
        });
        const image = await new Promise((resolve, reject) => {
          const preview = new Image();
          preview.onload = () => resolve(preview);
          preview.onerror = () => reject(new Error('That image could not be opened.'));
          preview.src = dataUrl;
        });
        if (image.naturalWidth !== 128 || image.naturalHeight !== 128) {
          status.textContent = 'The icon must be exactly 128 × 128 pixels.';
          return;
        }
        achievements[Number(card.dataset.index)].icon = dataUrl;
        render();
      } catch (error) {
        status.textContent = error.message;
      }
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

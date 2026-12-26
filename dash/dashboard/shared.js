/**
 * ProMcBot Dashboard shared shell.
 * The shell stays compact; server-specific navigation appears only after a managed server is selected.
 */
(function () {
  'use strict';

  const state = {
    user: null,
    currentGuildId: null,
    theme: localStorage.getItem('pmcbot_theme') || (document.body.classList.contains('public-theme') ? 'light' : 'dark')
  };

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const safeAvatarUrl = value => { try { const url = new URL(String(value || ''), window.location.origin); const allowedHosts = new Set(['cdn.discordapp.com', 'media.discordapp.net']); return url.protocol === 'https:' && allowedHosts.has(url.hostname.toLowerCase()) ? url.href : '/dashboard/logo.png'; } catch (_) { return '/dashboard/logo.png'; } };
  const serverPath = (guildId, page = 'overview') => `/myservers/${encodeURIComponent(guildId)}/${page}`;

  async function init() {
    initTheme();
    extractGuildId();
    await checkAuth();
    await loadLocale();
    initSidebar();
    initDropdowns();
    setupEventListeners();
  }

  async function checkAuth() {
    const publicPaths = ['/', '/loading-auth', '/privacy', '/privacy-policy', '/terms-of-service', '/auth/discord', '/partners', '/partner-apply', '/changelog', '/plugin', '/demo', '/stats'];
    const isPublicProfile = /^\/(?:u|profile|user)\/[^/]+$/.test(window.location.pathname);
    const isDocsPage = window.location.pathname === '/docs' || window.location.pathname.startsWith('/docs/');
    const isPublicPage = publicPaths.includes(window.location.pathname) || isDocsPage || isPublicProfile;
    try {
      const res = await fetch('/callback/check/userData');
      const data = await res.json();
      if (data.authenticated) {
        state.user = data.user;
        updateUserUI();
      } else if (!isPublicPage) {
        window.location.href = '/loading-auth';
      }
    } catch (_) {
      if (!isPublicPage) window.location.href = '/loading-auth';
    }
  }

  async function loadLocale() {
    const i18n = window.ProMcBotI18n;
    if (!i18n) return;
    let locale = i18n.current();
    if (state.currentGuildId && state.user) {
      try {
        const response = await fetch(`/api/guilds/${encodeURIComponent(state.currentGuildId)}/settings`, { credentials: 'same-origin' });
        if (response.ok) {
          const data = await response.json();
          locale = i18n.normalize(data?.settings?.language || data?.language || locale);
          localStorage.setItem('pmcbot_locale', locale);
        }
      } catch (_) { /* browser preference remains the safe fallback */ }
    }
    i18n.setLocale(locale, false);
  }

  function updateUserUI() {
    const user = state.user || {};
    const displayName = user.global_name || user.username || 'User';
    const avatar = safeAvatarUrl(user.avatar);
    const publicNavActions = document.getElementById('navActions');
    if (publicNavActions) {
      publicNavActions.innerHTML = `<button class="landing-menu-toggle" id="landingMenuToggle" type="button" aria-label="Open navigation" aria-expanded="false"><i class="bx bx-menu"></i></button><div class="public-account"><button class="public-account-trigger" id="publicAccountTrigger" type="button" aria-label="Account menu" aria-expanded="false"><span class="public-account-avatar"><img src="${escapeHtml(avatar)}" alt="Account avatar"></span><span class="public-account-name">${escapeHtml(displayName)}</span><i class="bx bx-chevron-down" aria-hidden="true"></i></button><div class="public-account-menu" id="publicAccountMenu" role="menu"><div class="public-menu-label" data-i18n="Account">Account</div><a href="/dashboard" role="menuitem"><i class="bx bx-grid-alt public-menu-icon"></i><span data-i18n="Open your Dashboard">Open your Dashboard</span></a><a href="/invitebot" role="menuitem"><i class="bx bx-bot public-menu-icon"></i><span data-i18n="Add to Discord">Add to Discord</span></a><a href="/api/logout" role="menuitem"><i class="bx bx-log-out public-menu-icon"></i><span data-i18n="Logout">Logout</span></a><div class="public-menu-divider"></div><div class="public-menu-label" data-i18n="Preferences">Preferences</div></div></div>`;
      const account = publicNavActions.querySelector('.public-account');
      const trigger = publicNavActions.querySelector('#publicAccountTrigger');
      trigger?.addEventListener('click', event => { event.stopPropagation(); const open = account.classList.toggle('open'); trigger.setAttribute('aria-expanded', String(open)); });
      account?.querySelector('.public-account-menu')?.addEventListener('click', event => event.stopPropagation());
      const mobileToggle = publicNavActions.querySelector('#landingMenuToggle');
      mobileToggle?.addEventListener('click', event => { event.stopPropagation(); const links = document.querySelector('.landing-nav .nav-links'); const open = links?.classList.toggle('is-open'); mobileToggle.setAttribute('aria-expanded', String(Boolean(open))); });
      document.addEventListener('click', () => { account?.classList.remove('open'); trigger?.setAttribute('aria-expanded', 'false'); });
    }
    document.querySelectorAll('[data-user-name]').forEach(el => { el.textContent = displayName; });
    document.querySelectorAll('[data-user-avatar]').forEach(el => {
      el.src = avatar;
      el.onerror = () => { el.onerror = null; el.src = '/dashboard/logo.png'; };
    });
    document.querySelectorAll('[data-user-id]').forEach(el => { el.textContent = user.id || '—'; });
    document.querySelectorAll('[data-user-username]').forEach(el => { el.textContent = user.username || displayName; });
    document.querySelectorAll('[data-admin-only]').forEach(el => { el.hidden = user.isAdmin !== true; });
  }

  function initTheme() {
    document.body.classList.toggle('dark', state.theme === 'dark');
    document.documentElement.setAttribute('data-theme', state.theme);
    updateThemeIcon();
  }

  function updateThemeIcon() {
    const icon = document.querySelector('#darkLight i') || document.querySelector('#darkLight');
    if (icon) icon.className = state.theme === 'dark' ? 'bx bx-sun' : 'bx bx-moon';
  }

  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('pmcbot_theme', state.theme);
    document.body.classList.toggle('dark', state.theme === 'dark');
    document.documentElement.setAttribute('data-theme', state.theme);
    updateThemeIcon();
  }

  function extractGuildId() {
    const match = window.location.pathname.match(/\/(?:servers|myservers)\/([^/]+)/);
    if (match) state.currentGuildId = match[1];
  }

  function selectedGuild() {
    return (state.user?.guilds || []).find(guild => String(guild.id) === String(state.currentGuildId) || String(guild.name || '').toLowerCase() === String(state.currentGuildId || '').toLowerCase()) || null;
  }

  function buildSidebar() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    let menuContent = sidebar.querySelector('.menu_content');
    if (!menuContent) {
      menuContent = document.createElement('div');
      menuContent.className = 'menu_content';
      const footer = sidebar.querySelector('.sidebar-footer');
      if (footer) sidebar.insertBefore(menuContent, footer);
      else sidebar.appendChild(menuContent);
    }

    const currentPath = window.location.pathname;
    const tr = key => window.ProMcBotI18n?.t(key) || key;
    const guild = selectedGuild();
    const gId = state.currentGuildId;
    const active = path => currentPath === path || currentPath.startsWith(`${path}/`);
    const serverName = guild?.name || (gId ? `Server ${gId}` : 'Choose a server');
    const serverIcon = guild?.icon ? `https://cdn.discordapp.com/icons/${encodeURIComponent(guild.id)}/${guild.icon}.png` : '/dashboard/logo.png';
    const navTag = (label, tone = 'new') => `<span class=\"nav-badge nav-badge-${tone}\" aria-label=\"${label} feature\">${label}</span>`;

    let html = '';
    if (gId) {
      html = `
        <a class="sidebar-server-context" href="/myservers" aria-label="Back to managed servers">
          <img src="${escapeHtml(serverIcon)}" alt="">
          <span><small>${escapeHtml(tr('Managed server'))}</small><strong>${escapeHtml(serverName)}</strong></span>
          <i class="bx bx-chevron-right" aria-hidden="true"></i>
        </a>
        <ul class="menu_items">
          <div class="menu_title"><span>${escapeHtml(tr('General'))}</span></div>
          <li class="item"><a href="${serverPath(gId, 'overview')}" class="nav_link ${currentPath.endsWith('/overview') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-grid-alt"></i></span><span class="navlink" >${escapeHtml(tr('Overview'))}</span></a></li>
          <li class="item"><a href="${serverPath(gId, 'settings')}" class="nav_link ${currentPath.endsWith('/settings') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-cog"></i></span><span class="navlink" >${escapeHtml(tr('Configuration'))}</span></a></li>
        </ul>
        <ul class="menu_items">
          <div class="menu_title"><span>${escapeHtml(tr('Features'))}</span></div>
          <li class="item"><a href="${serverPath(gId, 'intelligence')}" class="nav_link ${currentPath.endsWith('/intelligence') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-pulse"></i></span><span class="navlink" >${escapeHtml(tr('Intelligence'))}</span></a></li>
          <li class="item"><a href="${serverPath(gId, 'actions')}" class="nav_link ${currentPath.endsWith('/actions') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-check-shield"></i></span><span class="navlink" >${escapeHtml(tr('Action Center'))}</span></a></li>
          <li class="item"><a href="${serverPath(gId, 'smart-actions')}" class="nav_link ${currentPath.endsWith('/smart-actions') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-bolt-circle"></i></span><span class="navlink" >${escapeHtml(tr('Smart Actions'))}</span></a></li>
          <li class="item"><a href="${serverPath(gId, 'player-achievements')}" class="nav_link ${currentPath.endsWith('/player-achievements') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-medal"></i></span><span class="navlink" >${escapeHtml(tr('Player Achievements'))}</span>${navTag('NEW')}</a></li>
          <li class="item"><a href="${serverPath(gId, 'modules')}" class="nav_link ${currentPath.endsWith('/modules') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-extension"></i></span><span class="navlink" >${escapeHtml(tr('Modules'))}</span></a></li>
          <li class="item"><a href="${serverPath(gId, 'welcome')}" class="nav_link ${currentPath.endsWith('/welcome') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-message-rounded-dots"></i></span><span class="navlink" >${escapeHtml(tr('Minecraft Welcome'))}</span>${navTag('NEW')}</a></li>
          <li class="item"><a href="${serverPath(gId, 'presets')}" class="nav_link ${currentPath.endsWith('/presets') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-bookmark-heart"></i></span><span class="navlink" >${escapeHtml(tr('Server Presets'))}</span>${navTag('NEW')}</a></li>
          <li class="item"><a href="${serverPath(gId, 'moderation')}" class="nav_link ${currentPath.endsWith('/moderation') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-shield-quarter"></i></span><span class="navlink" >${escapeHtml(tr('Moderation'))}</span>${navTag('PRO', 'pro')}</a></li>
          <li class="item"><a href="${serverPath(gId, 'logs')}" class="nav_link ${currentPath.endsWith('/logs') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-list-check"></i></span><span class="navlink" >${escapeHtml(tr('Audit'))}</span></a></li>
        </ul>
        <ul class="menu_items">
          <div class="menu_title"><span>${escapeHtml(tr('Workspace'))}</span></div>
          <li class="item"><a href="${serverPath(gId, 'network-roles')}" class="nav_link ${currentPath.endsWith('/network-roles') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-user-plus"></i></span><span class="navlink" >${escapeHtml(tr('Team Roles'))}</span></a></li>
          <li class="item"><a href="/myservers" class="nav_link"><span class="navlink_icon"><i class="bx bx-arrow-back"></i></span><span class="navlink" >${escapeHtml(tr('Back to My Servers'))}</span></a></li>
          <li class="item"><a href="${serverPath(gId, 'premium')}" class="nav_link ${currentPath.endsWith('/premium') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-crown"></i></span><span class="navlink" >${escapeHtml(tr('Premium'))}</span></a></li>
        </ul>
      `;
    } else {
      const adminWorkspace = currentPath.startsWith('/admin/');
      const minimalWorkspace = ['/dashboard', '/myservers', '/player', '/player/achievements'].includes(currentPath.replace(/\/$/, ''));
      const playerPath = currentPath.replace(/\/$/, '');
      const playerLinks = `
          <li class="item"><a href="/player" class="nav_link ${playerPath === '/player' ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-user"></i></span><span class="navlink">${escapeHtml(tr('Player Center'))}</span></a></li>
          <li class="item"><a href="/player/achievements" class="nav_link ${playerPath === '/player/achievements' ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-trophy"></i></span><span class="navlink">${escapeHtml(tr('Achievements'))}</span></a></li>`;
      html = adminWorkspace ? `
        <ul class="menu_items">
          <div class="menu_title"><span>${escapeHtml(tr('Administration'))}</span></div>
          <li class="item"><a href="/admin/partners" class="nav_link ${active('/admin/partners') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-group"></i></span><span class="navlink">${escapeHtml(tr('Partners'))}</span></a></li>
          <li class="item"><a href="/admin/changelog" class="nav_link ${active('/admin/changelog') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-history"></i></span><span class="navlink">${escapeHtml(tr('Change Log'))}</span></a></li>
          <li class="item"><a href="/admin/inbox" class="nav_link ${active('/admin/inbox') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-conversation"></i></span><span class="navlink">${escapeHtml(tr('Support Inbox'))}</span></a></li>
          <li class="item"><a href="/admin/email" class="nav_link ${active('/admin/email') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-envelope"></i></span><span class="navlink">${escapeHtml(tr('Send Email'))}</span></a></li>
          <li class="item"><a href="/admin/test-lab" class="nav_link ${active('/admin/test-lab') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-bot"></i></span><span class="navlink">${escapeHtml(tr('Test Lab'))}</span></a></li>
          <li class="item"><a href="/admin/assistant" class="nav_link ${active('/admin/assistant') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-sparkles"></i></span><span class="navlink">${escapeHtml(tr('AI Assistant'))}</span><span class="nav-badge nav-badge-new">LAB</span></a></li>
        </ul>
        <ul class="menu_items">
          <div class="menu_title"><span>${escapeHtml(tr('Workspace'))}</span></div>
          <li class="item"><a href="/dashboard" class="nav_link"><span class="navlink_icon"><i class="bx bx-grid-alt"></i></span><span class="navlink">${escapeHtml(tr('Dashboard'))}</span></a></li>
          <li class="item"><a href="/" class="nav_link"><span class="navlink_icon"><i class="bx bx-globe"></i></span><span class="navlink">${escapeHtml(tr('Public website'))}</span></a></li>
        </ul>
      ` : minimalWorkspace ? `
        <ul class="menu_items">
          <div class="menu_title"><span>${escapeHtml(tr('Workspace'))}</span></div>
          <li class="item"><a href="/dashboard" class="nav_link ${active('/dashboard') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-home-alt-2"></i></span><span class="navlink">${escapeHtml(tr('Account home'))}</span></a></li>
          <li class="item"><a href="/myservers" class="nav_link ${active('/myservers') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-server"></i></span><span class="navlink">${escapeHtml(tr('My servers'))}</span></a></li>
          ${playerLinks}
        </ul>
      ` : `
        <ul class="menu_items">
          <div class="menu_title"><span>${escapeHtml(tr('Workspace'))}</span></div>
          <li class="item"><a href="/dashboard" class="nav_link ${active('/dashboard') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-home-alt-2"></i></span><span class="navlink">${escapeHtml(tr('Account home'))}</span></a></li>
          <li class="item"><a href="/myservers" class="nav_link ${active('/myservers') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-server"></i></span><span class="navlink">${escapeHtml(tr('My servers'))}</span></a></li>
          ${playerLinks}
          <li class="item"><a href="/actions" class="nav_link ${active('/actions') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-check-shield"></i></span><span class="navlink">${escapeHtml(tr('Action Center'))}</span></a></li>
          <li class="item"><a href="/smart-actions" class="nav_link ${active('/smart-actions') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-bolt-circle"></i></span><span class="navlink" >${escapeHtml(tr('Smart Actions'))}</span></a></li>
          <li class="item"><a href="/premium" class="nav_link ${active('/premium') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-crown"></i></span><span class="navlink" >${escapeHtml(tr('Premium'))}</span></a></li>
          <li class="item" data-admin-only><a href="/admin/partners" class="nav_link ${active('/admin/partners') ? 'active' : ''}"><span class="navlink_icon"><i class="bx bx-group"></i></span><span class="navlink">${escapeHtml(tr('Partners'))}</span></a></li>
        </ul>
      `;
    }
    menuContent.innerHTML = html;
    menuContent.querySelectorAll('[data-admin-only]').forEach(el => { el.hidden = state.user?.isAdmin !== true; });
  }

  function initSidebar() {
    buildSidebar();
    const sidebar = document.getElementById('sidebar');
    const sidebarToggle = document.getElementById('sidebarToggle');
    if (!sidebar) return;
    const mobile = window.matchMedia('(max-width: 768px)').matches;
    sidebar.classList.toggle('close', mobile);
    let backdrop = document.querySelector('.sidebar-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'sidebar-backdrop';
      backdrop.setAttribute('aria-hidden', 'true');
      document.body.appendChild(backdrop);
    }
    const closeMobileSidebar = () => { sidebar.classList.add('close'); backdrop.classList.remove('show'); };
    const toggleSidebar = () => { sidebar.classList.toggle('close'); backdrop.classList.toggle('show', !sidebar.classList.contains('close')); };
    if (sidebarToggle) sidebarToggle.addEventListener('click', toggleSidebar);
    const closeButton = document.getElementById('sidebar-close');
    if (closeButton) closeButton.addEventListener('click', closeMobileSidebar);
    backdrop.addEventListener('click', closeMobileSidebar);
    sidebar.addEventListener('click', event => {
      if (event.target.closest('.nav_link, .sidebar-server-context') && window.matchMedia('(max-width: 768px)').matches) closeMobileSidebar();
    });
  }

  window.addEventListener('pmcbot:localechange', () => {
    // Sidebar labels are generated dynamically; rebuild them from source keys
    // instead of trying to translate already-translated Arabic/Spanish text.
    buildSidebar();
  });

  function initDropdowns() {
    const notificationBtn = document.getElementById('notificationBtn');
    const notificationDropdown = document.getElementById('notificationDropdown');
    const userBtn = document.getElementById('userBtn');
    let userDropdown = document.getElementById('userDropdown');
    if (userBtn) {
      userBtn.classList.add('user_profile_nav');
      userBtn.setAttribute('role', 'button');
      userBtn.setAttribute('tabindex', '0');
      userBtn.setAttribute('aria-haspopup', 'menu');
      userBtn.setAttribute('aria-expanded', 'false');
      if (!userDropdown) {
        userDropdown = document.createElement('div');
        userDropdown.id = 'userDropdown';
        userDropdown.className = 'dropdown-menu';
        userDropdown.innerHTML = '<a href="/dashboard"><i class="bx bx-home-alt-2"></i>Account home</a><a href="/myservers"><i class="bx bx-server"></i>My servers</a><a href="/api/logout"><i class="bx bx-log-out"></i>Logout</a>';
        userBtn.appendChild(userDropdown);
      }
    }
    if (notificationBtn && notificationDropdown) notificationBtn.addEventListener('click', event => { event.stopPropagation(); notificationDropdown.classList.toggle('show'); if (userDropdown) userDropdown.classList.remove('show'); });
    const closeUserDropdown = () => { if (userDropdown) { userDropdown.classList.remove('show'); if (userBtn) userBtn.setAttribute('aria-expanded', 'false'); } };
    const toggleUserDropdown = event => { event.stopPropagation(); if (!userDropdown) return; const open = !userDropdown.classList.contains('show'); userDropdown.classList.toggle('show', open); userBtn.setAttribute('aria-expanded', String(open)); if (notificationDropdown) notificationDropdown.classList.remove('show'); };
    if (userBtn && userDropdown) {
      userBtn.addEventListener('click', toggleUserDropdown);
      userBtn.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleUserDropdown(event); } });
      userDropdown.addEventListener('click', event => event.stopPropagation());
    }
    document.addEventListener('click', () => { if (notificationDropdown) notificationDropdown.classList.remove('show'); closeUserDropdown(); });
  }

  function setupEventListeners() {
    const themeBtn = document.getElementById('darkLight');
    if (themeBtn) themeBtn.addEventListener('click', toggleTheme);
    document.addEventListener('click', async event => {
      const logout = event.target.closest('a[href="/api/logout"]');
      if (!logout) return;
      event.preventDefault();
      logout.setAttribute('aria-busy', 'true');
      try {
        const response = await fetch('/api/logout', { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' } });
        if (response.ok) window.location.assign('/');
        else throw new Error(window.ProMcBotI18n?.t('Logout failed') || 'Logout failed');
      } catch (_) {
        logout.removeAttribute('aria-busy');
        window.showToast(window.ProMcBotI18n?.t('Logout could not be completed. Please try again.') || 'Logout could not be completed. Please try again.', 'error');
      }
    });
  }

  window.showToast = function (message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  };
  window.copyToClipboard = function (text) { navigator.clipboard.writeText(text).then(() => window.showToast(window.ProMcBotI18n?.t('Copied to clipboard!') || 'Copied to clipboard!')); };
  window.trackProductEvent = function (event, guildId = null) {
    if (!event) return;
    const body = { event, guildId, path: window.location.pathname };
    fetch('/api/analytics/events', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => null);
  };
  window.ProMcBot = Object.freeze({ serverPath, track: window.trackProductEvent });
  document.addEventListener('DOMContentLoaded', init);
})();

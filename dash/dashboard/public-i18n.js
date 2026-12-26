/* ProMcBot web localization runtime. It is intentionally dependency-free so every public, dashboard and admin page can use it. */
(function () {
  'use strict';

  const STORAGE_KEY = 'pmcbot_locale';
  const SUPPORTED = ['en', 'ar', 'es', 'zh'];
  const RTL = new Set(['ar']);
  const originalText = new WeakMap();
  const originalAttributes = new WeakMap();
  const dictionaries = {
    en: {
      'Player Center': 'Player Center', 'Achievements': 'Achievements',
      'English': 'English', 'العربية': 'Arabic', 'Español': 'Spanish', '中文': 'Chinese',
      'Theme': 'Theme', 'Account': 'Account', 'Preferences': 'Preferences', 'Login': 'Login', 'Open navigation': 'Open navigation', 'Close navigation': 'Close navigation',
      'Open your Dashboard': 'Open your Dashboard', 'Account avatar': 'Account avatar', 'Account home': 'Account home', 'Logout': 'Logout',
      'Workspace': 'Workspace', 'Administration': 'Administration', 'General': 'General', 'Features': 'Features', 'Others': 'Others', 'Managed server': 'Managed server',
      'Overview': 'Overview', 'Configuration': 'Configuration', 'Intelligence': 'Intelligence', 'Action Center': 'Action Center', 'Smart Actions': 'Smart Actions', 'Modules': 'Modules', 'Moderation': 'Moderation', 'Audit': 'Audit', 'Back to My Servers': 'Back to My Servers', 'Premium': 'Premium', 'Partners': 'Partners', 'Change Log': 'Change Log', 'Support Inbox': 'Support Inbox', 'Send Email': 'Send Email', 'Test Lab': 'Test Lab', 'AI Assistant': 'AI Assistant', 'Dashboard': 'Dashboard', 'Public website': 'Public website', 'My servers': 'My servers',
      'Try Demo': 'Try Demo', 'Change Log': 'Change Log', 'Plugin': 'Plugin', 'Add to Discord': 'Add to Discord', 'Open dashboard': 'Open dashboard',
      'Make your server feel': 'Make your server feel', 'alive.': 'alive.', 'Discord × Minecraft, finally in sync': 'Discord × Minecraft, finally in sync',
      'Start free · measured data only · built for real communities': 'Start free · measured data only · built for real communities',
      'One workspace.': 'One workspace.', 'Everything your team needs to run the server.': 'Everything your team needs to run the server.', 'Measured activity.': 'Measured activity.', 'Useful signals instead of made-up numbers.': 'Useful signals instead of made-up numbers.', 'Less busywork.': 'Less busywork.', 'Automations that keep Discord moving.': 'Automations that keep Discord moving.',
      'Save': 'Save', 'Saved': 'Saved', 'Cancel': 'Cancel', 'Close': 'Close', 'Refresh': 'Refresh', 'Loading…': 'Loading…', 'Loading...': 'Loading...', 'Try again': 'Try again', 'Copy link': 'Copy link', 'Copied to clipboard!': 'Copied to clipboard!', 'Logout failed': 'Logout failed', 'Logout could not be completed. Please try again.': 'Logout could not be completed. Please try again.',
      'Server workspace': 'Server workspace', 'Server status': 'Server status', 'Discord connected': 'Discord connected', 'Minecraft connected': 'Minecraft connected', 'Not measured': 'Not measured', 'No data available': 'No data available', 'No server evidence available.': 'No server evidence available.', 'Open Setup & intelligence': 'Open Setup & intelligence', 'Last seen': 'Last seen', 'Players': 'Players', 'Online': 'Online', 'Offline': 'Offline', 'Status': 'Status', 'Error': 'Error', 'Success': 'Success',
      'Language': 'Language', 'Dashboard language': 'Dashboard language', 'Choose a language': 'Choose a language', 'Language saved.': 'Language saved.', 'Language could not be saved.': 'Language could not be saved.'
    },
    ar: {
      'Player Center': 'مركز اللاعب', 'Achievements': 'الإنجازات',
      'English': 'الإنجليزية', 'العربية': 'العربية', 'Español': 'الإسبانية', '中文': 'الصينية',
      'Theme': 'المظهر', 'Account': 'الحساب', 'Preferences': 'التفضيلات', 'Login': 'تسجيل الدخول', 'Open navigation': 'فتح التنقل', 'Close navigation': 'إغلاق التنقل',
      'Open your Dashboard': 'فتح لوحة التحكم', 'Account avatar': 'صورة الحساب', 'Account home': 'الرئيسية', 'Logout': 'تسجيل الخروج',
      'Workspace': 'مساحة العمل', 'Administration': 'الإدارة', 'General': 'عام', 'Features': 'الميزات', 'Others': 'أخرى', 'Managed server': 'الخادم المُدار',
      'Overview': 'نظرة عامة', 'Configuration': 'الإعدادات', 'Intelligence': 'الذكاء والتحليلات', 'Action Center': 'مركز الإجراءات', 'Smart Actions': 'الإجراءات الذكية', 'Modules': 'الوحدات', 'Moderation': 'الإشراف', 'Audit': 'السجل', 'Back to My Servers': 'العودة إلى خوادمي', 'Premium': 'بريميوم', 'Partners': 'الشركاء', 'Change Log': 'سجل التغييرات', 'Support Inbox': 'صندوق الدعم', 'Send Email': 'إرسال بريد', 'Test Lab': 'مختبر الاختبار', 'AI Assistant': 'المساعد الذكي', 'Dashboard': 'لوحة التحكم', 'Public website': 'الموقع العام', 'My servers': 'خوادمي',
      'Try Demo': 'جرّب العرض', 'Plugin': 'الإضافة', 'Add to Discord': 'إضافة إلى Discord', 'Open dashboard': 'فتح لوحة التحكم',
      'Make your server feel': 'اجعل خادمك ينبض بالحياة', 'alive.': 'بالحياة.', 'Discord × Minecraft, finally in sync': 'Discord وMinecraft متزامنان أخيرًا',
      'Start free · measured data only · built for real communities': 'ابدأ مجانًا · بيانات مقاسة فقط · مصمم للمجتمعات الحقيقية',
      'One workspace.': 'مساحة عمل واحدة.', 'Everything your team needs to run the server.': 'كل ما يحتاجه فريقك لإدارة الخادم.', 'Measured activity.': 'نشاط مقاس.', 'Useful signals instead of made-up numbers.': 'إشارات مفيدة بدل الأرقام الوهمية.', 'Less busywork.': 'عمل يدوي أقل.', 'Automations that keep Discord moving.': 'أتمتة تحافظ على نشاط Discord.',
      'Save': 'حفظ', 'Saved': 'تم الحفظ', 'Cancel': 'إلغاء', 'Close': 'إغلاق', 'Refresh': 'تحديث', 'Loading…': 'جارٍ التحميل…', 'Loading...': 'جارٍ التحميل…', 'Try again': 'حاول مرة أخرى', 'Copy link': 'نسخ الرابط', 'Copied to clipboard!': 'تم نسخ الرابط!', 'Logout failed': 'فشل تسجيل الخروج', 'Logout could not be completed. Please try again.': 'تعذر تسجيل الخروج. حاول مرة أخرى.',
      'Server workspace': 'مساحة عمل الخادم', 'Server status': 'حالة الخادم', 'Discord connected': 'Discord متصل', 'Minecraft connected': 'Minecraft متصل', 'Not measured': 'لم تُقَس بعد', 'No data available': 'لا توجد بيانات', 'No server evidence available.': 'لا توجد بيانات للخادم حتى الآن.', 'Open Setup & intelligence': 'فتح الإعداد والذكاء', 'Last seen': 'آخر ظهور', 'Players': 'اللاعبون', 'Online': 'متصل', 'Offline': 'غير متصل', 'Status': 'الحالة', 'Error': 'خطأ', 'Success': 'نجاح',
      'Language': 'اللغة', 'Dashboard language': 'لغة لوحة التحكم', 'Choose a language': 'اختر اللغة', 'Language saved.': 'تم حفظ اللغة.', 'Language could not be saved.': 'تعذر حفظ اللغة.'
    },
    es: {
      'Player Center': 'Centro del jugador', 'Achievements': 'Logros',
      'English': 'Inglés', 'العربية': 'Árabe', 'Español': 'Español', '中文': 'Chino', 'Theme': 'Tema', 'Account': 'Cuenta', 'Preferences': 'Preferencias', 'Login': 'Iniciar sesión', 'Open navigation': 'Abrir navegación', 'Close navigation': 'Cerrar navegación', 'Open your Dashboard': 'Abrir tu panel', 'Account avatar': 'Avatar de cuenta', 'Account home': 'Inicio', 'Logout': 'Cerrar sesión', 'Workspace': 'Espacio de trabajo', 'Administration': 'Administración', 'General': 'General', 'Features': 'Funciones', 'Others': 'Otros', 'Managed server': 'Servidor administrado', 'Overview': 'Resumen', 'Configuration': 'Configuración', 'Intelligence': 'Inteligencia', 'Action Center': 'Centro de acciones', 'Smart Actions': 'Acciones inteligentes', 'Modules': 'Módulos', 'Moderation': 'Moderación', 'Audit': 'Auditoría', 'Back to My Servers': 'Volver a mis servidores', 'Premium': 'Premium', 'Partners': 'Socios', 'Change Log': 'Registro de cambios', 'Support Inbox': 'Bandeja de soporte', 'Send Email': 'Enviar correo', 'Test Lab': 'Laboratorio', 'AI Assistant': 'Asistente IA', 'Dashboard': 'Panel', 'Public website': 'Sitio público', 'My servers': 'Mis servidores', 'Try Demo': 'Probar demo', 'Plugin': 'Plugin', 'Add to Discord': 'Añadir a Discord', 'Open dashboard': 'Abrir panel', 'Save': 'Guardar', 'Saved': 'Guardado', 'Cancel': 'Cancelar', 'Close': 'Cerrar', 'Refresh': 'Actualizar', 'Loading…': 'Cargando…', 'Loading...': 'Cargando...', 'Try again': 'Intentar de nuevo', 'Copy link': 'Copiar enlace', 'Copied to clipboard!': '¡Enlace copiado!', 'Logout failed': 'Error al cerrar sesión', 'Logout could not be completed. Please try again.': 'No se pudo completar el cierre de sesión. Inténtalo de nuevo.', 'Server workspace': 'Espacio del servidor', 'Server status': 'Estado del servidor', 'Not measured': 'Sin medir', 'No data available': 'No hay datos disponibles', 'Last seen': 'Última vez visto', 'Players': 'Jugadores', 'Online': 'En línea', 'Offline': 'Fuera de línea', 'Status': 'Estado', 'Error': 'Error', 'Success': 'Éxito', 'Language': 'Idioma', 'Dashboard language': 'Idioma del panel', 'Choose a language': 'Elegir idioma', 'Language saved.': 'Idioma guardado.', 'Language could not be saved.': 'No se pudo guardar el idioma.'
    },
    zh: {
      'Player Center': '玩家中心', 'Achievements': '成就',
      'English': '英语', 'العربية': '阿拉伯语', 'Español': '西班牙语', '中文': '中文', 'Theme': '主题', 'Account': '账户', 'Preferences': '偏好设置', 'Login': '登录', 'Open navigation': '打开导航', 'Close navigation': '关闭导航', 'Account home': '账户主页', 'Logout': '退出登录', 'Workspace': '工作区', 'Administration': '管理', 'General': '常规', 'Features': '功能', 'Others': '其他', 'Managed server': '托管服务器', 'Overview': '概览', 'Configuration': '配置', 'Intelligence': '智能分析', 'Action Center': '操作中心', 'Smart Actions': '智能操作', 'Modules': '模块', 'Moderation': '审核', 'Audit': '审计', 'Back to My Servers': '返回我的服务器', 'Premium': '高级版', 'Partners': '合作伙伴', 'Change Log': '更新日志', 'Support Inbox': '支持收件箱', 'Send Email': '发送邮件', 'Test Lab': '测试实验室', 'AI Assistant': 'AI 助手', 'Dashboard': '控制面板', 'Public website': '公共网站', 'My servers': '我的服务器', 'Try Demo': '试用演示', 'Plugin': '插件', 'Add to Discord': '添加到 Discord', 'Open dashboard': '打开控制面板', 'Save': '保存', 'Saved': '已保存', 'Cancel': '取消', 'Close': '关闭', 'Refresh': '刷新', 'Loading…': '加载中…', 'Loading...': '加载中...', 'Try again': '重试', 'Copy link': '复制链接', 'Copied to clipboard!': '链接已复制！', 'Server workspace': '服务器工作区', 'Server status': '服务器状态', 'Not measured': '尚未测量', 'No data available': '暂无数据', 'Last seen': '最后在线', 'Players': '玩家', 'Online': '在线', 'Offline': '离线', 'Status': '状态', 'Error': '错误', 'Success': '成功', 'Language': '语言', 'Dashboard language': '控制面板语言', 'Choose a language': '选择语言', 'Language saved.': '语言已保存。', 'Language could not be saved.': '无法保存语言。'
    }
  };

  function normalize(value) { const code = String(value || '').toLowerCase().split(/[-_]/)[0]; return SUPPORTED.includes(code) ? code : 'en'; }
  function current() { return normalize(document.documentElement.dataset.locale || localStorage.getItem(STORAGE_KEY) || new URLSearchParams(location.search).get('lang') || navigator.language); }
  function translate(value, locale = current()) { const text = String(value ?? ''); return dictionaries[locale]?.[text] ?? dictionaries.en[text] ?? text; }
  function apply(root = document) {
    const locale = current();
    document.documentElement.dataset.locale = locale;
    document.documentElement.lang = locale;
    document.documentElement.dir = RTL.has(locale) ? 'rtl' : 'ltr';
    root.querySelectorAll?.('[data-i18n]').forEach(el => { el.textContent = translate(el.dataset.i18n, locale); });
    root.querySelectorAll?.('[data-i18n-attr]').forEach(el => {
      String(el.dataset.i18nAttr).split(',').forEach(attr => {
        const key = el.getAttribute(`data-i18n-${attr}`) || el.getAttribute(attr);
        if (key) el.setAttribute(attr, translate(key, locale));
      });
    });
    const walker = document.createTreeWalker(root.body || root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      const parent = node.parentElement;
      if (!parent || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'OPTION'].includes(parent.tagName) || parent.closest('[data-i18n-ignore]')) return;
      const currentText = node.nodeValue;
      const trimmed = currentText.trim();
      if (!trimmed) return;
      const source = originalText.has(node) ? originalText.get(node) : trimmed;
      if (!originalText.has(node)) originalText.set(node, source);
      const translated = translate(source, locale);
      node.nodeValue = currentText.replace(trimmed, translated);
    });
    root.querySelectorAll?.('input[placeholder], textarea[placeholder], [aria-label], [title]').forEach(el => {
      ['placeholder', 'aria-label', 'title'].forEach(attr => {
        const value = el.getAttribute(attr);
        if (!value) return;
        let attrs = originalAttributes.get(el);
        if (!attrs) { attrs = {}; originalAttributes.set(el, attrs); }
        const source = attrs[attr] || value;
        attrs[attr] = source;
        el.setAttribute(attr, translate(source, locale));
      });
    });
    installLanguagePicker();
    const select = document.querySelector('[data-locale-select]');
    if (select) {
      select.value = locale;
      select.setAttribute('aria-label', locale === 'ar' ? 'اختيار اللغة' : locale === 'es' ? 'Seleccionar idioma' : locale === 'zh' ? '选择语言' : 'Select language');
    }
  }
  function setLocale(locale, persist = true) {
    const value = normalize(locale);
    if (persist) localStorage.setItem(STORAGE_KEY, value);
    document.documentElement.dataset.locale = value;
    apply(document);
    window.dispatchEvent(new CustomEvent('pmcbot:localechange', { detail: { locale: value } }));
    return value;
  }
  function ensurePublicAccountMenu() {
    const actions = document.querySelector('.landing-nav #navActions, .legal-nav, .topbar .top-actions');
    if (!actions || actions.querySelector('.public-account')) return;
    const login = actions.querySelector('a[href="/auth/discord"]');
    const account = document.createElement('div');
    account.className = 'public-account';
    account.innerHTML = '<button class="public-account-trigger" type="button" aria-label="Account menu" aria-expanded="false"><span class="public-account-avatar" aria-hidden="true"><i class="bx bx-user"></i></span><span class="public-account-name">Account</span><i class="bx bx-chevron-down" aria-hidden="true"></i></button><div class="public-account-menu" role="menu"><div class="public-menu-label" data-i18n="Account">Account</div><a href="/auth/discord" role="menuitem"><i class="bx bx-log-in-alt public-menu-icon"></i><span data-i18n="Login">Login</span></a><a href="/invitebot" role="menuitem"><i class="bx bx-bot public-menu-icon"></i><span data-i18n="Add to Discord">Add to Discord</span></a><div class="public-menu-divider"></div><div class="public-menu-label" data-i18n="Preferences">Preferences</div></div>';
    if (login) login.replaceWith(account);
    else actions.appendChild(account);
    const trigger = account.querySelector('.public-account-trigger');
    trigger.addEventListener('click', event => { event.stopPropagation(); const open = account.classList.toggle('open'); trigger.setAttribute('aria-expanded', String(open)); });
    account.querySelector('.public-account-menu')?.addEventListener('click', event => event.stopPropagation());
    document.addEventListener('click', () => { account.classList.remove('open'); trigger.setAttribute('aria-expanded', 'false'); });
  }
  function installLanguagePicker() {
    ensurePublicAccountMenu();
    const menu = document.querySelector('.public-account-menu');
    if (!menu || menu.querySelector('[data-locale-picker]')) return;
    const wrapper = document.createElement('label');
    wrapper.className = 'locale-picker';
    wrapper.dataset.localePicker = 'true';
    wrapper.innerHTML = '<span class="locale-picker-icon" aria-hidden="true">文</span><span class="sr-only">Language</span><select data-locale-select aria-label="Select language"><option value="en">English</option><option value="ar">العربية</option><option value="es">Español</option><option value="zh">中文</option></select>';
    wrapper.querySelector('select').addEventListener('change', event => setLocale(event.target.value));
    menu.appendChild(wrapper);
    const theme = document.createElement('button');
    theme.type = 'button';
    theme.className = 'public-theme-menu-action';
    theme.innerHTML = '<i class="bx bx-sun public-menu-icon" aria-hidden="true"></i><span data-i18n="Theme">Theme</span>';
    theme.addEventListener('click', () => { const legacy = document.querySelector('#darkLight, #themeToggle'); if (legacy) return legacy.click(); const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; localStorage.setItem('pmcbot_theme', next); document.documentElement.dataset.theme = next; document.body.classList.toggle('dark', next === 'dark'); });
    menu.appendChild(theme);
    document.querySelectorAll('#darkLight, #themeToggle').forEach(button => button.classList.add('public-settings-legacy'));
  }
  window.ProMcBotI18n = Object.freeze({ supported: SUPPORTED.slice(), t: translate, current, apply, setLocale, normalize });
  document.addEventListener('DOMContentLoaded', () => { const savedTheme = localStorage.getItem('pmcbot_theme') || (document.body.classList.contains('public-theme') ? 'light' : 'dark'); document.documentElement.dataset.theme = savedTheme; document.body.classList.toggle('dark', savedTheme === 'dark'); installLanguagePicker(); apply(document); const mobileMenu = document.querySelector('#landingMenuToggle'); const links = document.querySelector('.landing-nav .nav-links'); mobileMenu?.addEventListener('click', () => { const open = links?.classList.toggle('is-open'); mobileMenu.setAttribute('aria-expanded', String(Boolean(open))); }); const themeButton = document.querySelector('#darkLight'); if (themeButton && !themeButton.dataset.publicThemeBound) { themeButton.dataset.publicThemeBound = 'true'; themeButton.addEventListener('click', () => { const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; localStorage.setItem('pmcbot_theme', next); document.documentElement.dataset.theme = next; document.body.classList.toggle('dark', next === 'dark'); }); } const observer = new MutationObserver(records => { records.forEach(record => record.addedNodes.forEach(node => { if (node.nodeType === 1) apply(node); })); installLanguagePicker(); }); observer.observe(document.body, { childList: true, subtree: true }); });
})();

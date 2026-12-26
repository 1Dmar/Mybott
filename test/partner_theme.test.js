'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const pagesDir = path.join(__dirname, '../dash/dashboard/pages');
const partners = fs.readFileSync(path.join(pagesDir, 'partners.html'), 'utf8');
const apply = fs.readFileSync(path.join(pagesDir, 'partner-apply.html'), 'utf8');
const adminPartners = fs.readFileSync(path.join(pagesDir, 'admin-partners.html'), 'utf8');
const themeCss = fs.readFileSync(path.join(__dirname, '../dash/dashboard/partner-theme.css'), 'utf8');
const adminShell = fs.readFileSync(path.join(__dirname, '../dash/dashboard/admin-shell.js'), 'utf8');

test('Partner pages load the scoped partner theme after the public theme', () => {
  for (const source of [partners, apply]) {
    const publicThemeAt = source.indexOf('/dashboard/public-theme.css');
    const partnerThemeAt = source.indexOf('/dashboard/partner-theme.css');
    assert.ok(publicThemeAt >= 0, 'public-theme.css must be linked');
    assert.ok(partnerThemeAt > publicThemeAt, 'partner-theme.css must load after public-theme.css so its dark tokens win');
  }
  assert.match(adminPartners, /\/dashboard\/partner-theme\.css/);
});

test('Partner pages apply the saved theme before shared.js runs (no light flash)', () => {
  for (const source of [partners, apply, adminPartners]) {
    assert.match(source, /localStorage\.getItem\('pmcbot_theme'\)/);
    assert.match(source, /document\.body\.classList\.add\('dark'\)/);
    assert.match(source, /setAttribute\('data-theme'/);
    // The early script must sit right after <body>, before the page content.
    const bodyAt = source.indexOf('<body');
    const themeAt = source.indexOf("localStorage.getItem('pmcbot_theme')");
    assert.ok(themeAt > bodyAt && themeAt < bodyAt + 600, 'early theme script must run immediately after <body>');
  }
});

test('Public Partner pages expose a visible theme toggle bound by shared.js', () => {
  for (const source of [partners, apply]) {
    assert.match(source, /id="darkLight"/);
    assert.match(source, /partner-theme-toggle/);
  }
  // Admin page gets its toggle from the injected shell navbar.
  assert.match(adminShell, /id="darkLight"/);
});

test('Dark mode remaps Partner surfaces instead of leaving white cards', () => {
  assert.match(themeCss, /body\.partner-page\.public-theme\.dark/);
  assert.match(themeCss, /body\.apply-page\.public-theme\.dark/);
  assert.match(themeCss, /--surface:\s*#121b30/);
  assert.match(themeCss, /--bg:\s*#080c18/);
  assert.match(themeCss, /--text:\s*#f5f7ff/);
});

test('Partner hero keeps dark background with light text in both modes', () => {
  assert.match(themeCss, /body\.partner-page\.public-theme \.partner-hero \{[^}]*linear-gradient\(135deg, #10172b/);
  assert.match(themeCss, /\.partner-hero h1 \{ color: #fff; \}/);
  assert.match(themeCss, /\.partner-hero-copy > p:not\(\.partner-eyebrow\) \{ color: #d9def8; \}/);
});

test('Admin Partners page follows the theme via color-scheme and styled history notes', () => {
  assert.match(themeCss, /body\.admin-page\.dark \{ color-scheme: dark; \}/);
  assert.match(themeCss, /body\.admin-page \.mini-note/);
  assert.match(adminPartners, /class="mini-note"/);
});

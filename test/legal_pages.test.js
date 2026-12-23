'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');

const privacy = fs.readFileSync(require.resolve('../dash/dashboard/pages/PrivacyPolicy.html'), 'utf8');
const terms = fs.readFileSync(require.resolve('../dash/dashboard/pages/TermsOfService.html'), 'utf8');
const index = fs.readFileSync(require.resolve('../dash/index.js'), 'utf8');
const home = fs.readFileSync(require.resolve('../dash/dashboard/home.html'), 'utf8');
const legalStyles = fs.readFileSync(require.resolve('../dash/dashboard/pages/legal.css'), 'utf8');
const publicThemeStyles = fs.readFileSync(require.resolve('../dash/dashboard/public-theme.css'), 'utf8');
const docsStyles = fs.readFileSync(require.resolve('../dash/dashboard/pages/docs/docs.css'), 'utf8');

test('public legal pages contain project-specific policy content', () => {
  assert.match(privacy, /Privacy Policy/);
  assert.match(privacy, /Discord OAuth/);
  assert.match(privacy, /Minecraft plugin/);
  assert.match(privacy, /telemetry/i);
  assert.match(privacy, /Minecraft UUID and username/);
  assert.match(privacy, /expires after 90 days/);
  assert.match(privacy, /Last updated: December 23, 2026/);
  assert.match(privacy, /Effective date: December 23, 2026/);
  assert.match(privacy, /PayPal/);
  assert.match(privacy, /discord\.gg\/6FjFYStz5a/);
  assert.doesNotMatch(privacy, /Universal Temp Mail/);

  assert.match(terms, /Terms of Service/);
  assert.match(terms, /Acceptable use/);
  assert.match(terms, /server owner/i);
  assert.match(terms, /Minecraft plugin/);
  assert.match(terms, /remote Minecraft command execution/);
  assert.match(terms, /Last updated: December 23, 2026/);
  assert.match(terms, /Effective date: December 23, 2026/);
  assert.match(terms, /Discord/);
  assert.match(terms, /discord\.gg\/6FjFYStz5a/);
});

test('legal routes and landing-page links are public and stable', () => {
  assert.match(index, /'\/privacy-policy': 'PrivacyPolicy\.html'/);
  assert.match(index, /'\/terms-of-service': 'TermsOfService\.html'/);
  assert.match(index, /app\.get\('\/privacy'/);
  assert.match(index, /app\.get\('\/terms'/);
  assert.match(home, /href="\/privacy-policy"/);
  assert.match(home, /href="\/terms-of-service"/);
  assert.match(index, /Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0/);
});

test('legal pages use readable light and dark theme colors', () => {
  assert.match(legalStyles, /\.legal-article h2\{[^}]*color:var\(--legal-text\)/);
  assert.match(legalStyles, /\.legal-article p\{[^}]*color:var\(--legal-muted\)/);
  assert.match(publicThemeStyles, /body\.public-theme:not\(\.docs-theme\)\s*\{[^}]*--legal-bg:\s*#f6f8fc/s);
  assert.match(publicThemeStyles, /body\.public-theme\.dark:not\(\.docs-theme\)\s*\{[^}]*--legal-bg:\s*#080c18/s);
});

test('documentation sidebar uses an opaque theme surface', () => {
  assert.match(docsStyles, /--bg2:#0d1426/);
  assert.match(docsStyles, /--bg2:#eef2fa/);
  assert.match(publicThemeStyles, /body\.public-theme\.docs-theme \.sidebar \{ background: var\(--bg2\); \}/);
});

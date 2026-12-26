const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pagePath = path.join(__dirname, '..', 'dash', 'dashboard', 'pages', 'changelog.html');
const routeSource = fs.readFileSync(path.join(__dirname, '..', 'dash', 'index.js'), 'utf8');
const page = fs.readFileSync(pagePath, 'utf8');

test('Changelog route and banner asset are wired', () => {
  assert.match(routeSource, /app\.get\('\/changelog', \(req, res\) => res\.sendFile\(path\.join\(dashDir, 'pages', 'changelog\.html'\)\)\)/);
  assert.match(page, /src="\/dashboard\/assets\/changelog-banner\.png"/);
});

test('Changelog page includes crawlable release content in the initial HTML', () => {
  assert.match(page, /<article class="release">/);
  assert.match(page, /<strong>Unreleased<\/strong>/);
  assert.match(page, /A more connected, clearer server experience/);
  assert.match(page, /datetime="2026-12-23"/);
  assert.match(page, /<strong>v1\.6\.0<\/strong>/);
  assert.match(page, /Your Minecraft identity, ready to share/);
  assert.doesNotMatch(page, /<div id="changelogFeed"><\/div>/);
});

test('API default changelog includes the current platform update', () => {
  const { DEFAULT_CHANGELOG_ENTRIES } = require('../bot/utils/changelogData');
  assert.equal(DEFAULT_CHANGELOG_ENTRIES[1].version, 'Unreleased');
  assert.match(DEFAULT_CHANGELOG_ENTRIES[1].sections.flatMap(section => section.items).join(' '), /Remote Minecraft command execution is not available/);
});

test('Changelog includes the December 26 update with its banner', () => {
  const { DEFAULT_CHANGELOG_ENTRIES } = require('../bot/utils/changelogData');
  const latest = DEFAULT_CHANGELOG_ENTRIES[0];
  assert.equal(latest.date, 'December 26, 2026');
  assert.equal(latest.title, 'Player Center, achievements, presets and more');
  const items = latest.sections.flatMap(section => section.items).join(' ');
  assert.match(items, /Player Center has been redesigned/);
  assert.match(items, /custom achievements for their own server/);
  assert.match(items, /Saved Server Presets/);
  assert.match(items, /locked to servers with an active Premium subscription/);
  assert.match(items, /Partner pages/);
  assert.match(items, /Live Stats/);
  assert.match(items, /SpigotMC and Modrinth/);
  assert.match(page, /datetime="2026-12-26"/);
  assert.match(page, /Player Center, achievements, presets and more/);
  assert.equal(latest.imageType, 'thumbnail');
  assert.match(latest.imageUrl, /changelog-2026-12-26\.png$/);
  assert.match(page, /src="\/dashboard\/assets\/changelog-2026-12-26\.png"/);
  const banner = fs.readFileSync(path.join(__dirname, '..', 'dash', 'dashboard', 'assets', 'changelog-2026-12-26.png'));
  assert.ok(banner.length > 100000, 'December 26 update thumbnail asset must exist');
});

test('Player card update carries its own thumbnail artwork', () => {
  const { DEFAULT_CHANGELOG_ENTRIES } = require('../bot/utils/changelogData');
  const playerCard = DEFAULT_CHANGELOG_ENTRIES.find(entry => entry.title === 'Your Minecraft identity, ready to share');
  assert.ok(playerCard, 'player card update entry must exist');
  assert.equal(playerCard.imageType, 'thumbnail');
  assert.match(playerCard.imageUrl, /changelog-player-card\.png$/);
  assert.match(page, /src="\/dashboard\/assets\/changelog-player-card\.png"/);
  const artwork = fs.readFileSync(path.join(__dirname, '..', 'dash', 'dashboard', 'assets', 'changelog-player-card.png'));
  assert.ok(artwork.length > 100000, 'player card thumbnail asset must exist');
  const hero = fs.readFileSync(path.join(__dirname, '..', 'dash', 'dashboard', 'assets', 'changelog-banner.png'));
  assert.ok(hero.length > 100000, 'hero banner asset must remain in place');
});

test('Changelog page uses the public homepage navbar', () => {
  assert.match(page, /class="logo"/);
  assert.match(page, /class="nav-links"/);
  assert.match(page, /id="navActions"/);
  assert.match(page, /class="landing-button landing-button-primary landing-button-quiet"/);
  assert.match(page, /src="\/shared\.js"/);
});

test('Changelog API merges shipped defaults with database entries', () => {
  const indexSource = fs.readFileSync(path.join(__dirname, '..', 'dash', 'index.js'), 'utf8');
  assert.match(indexSource, /function mergeChangelogEntries\(dbEntries\)/);
  assert.match(indexSource, /entries: mergeChangelogEntries\(entries\)/);
  // Seeding keys by title+date so multiple Unreleased entries survive.
  assert.match(indexSource, /const filter = \{ title: entry\.title, date: entry\.date \}/);
  assert.doesNotMatch(indexSource, /\{ version: entry\.version \}, \{ \$setOnInsert/);
});

test('Merge logic surfaces the December 26 entry and backfills thumbnails', () => {
  const { DEFAULT_CHANGELOG_ENTRIES } = require('../bot/utils/changelogData');
  const indexSource = fs.readFileSync(path.join(__dirname, '..', 'dash', 'index.js'), 'utf8');
  const mergeStart = indexSource.indexOf('function mergeChangelogEntries');
  const mergeEnd = indexSource.indexOf('\n}\n', mergeStart);
  assert.ok(mergeStart > 0 && mergeEnd > mergeStart, 'merge helper must exist');
  const mergeSource = indexSource.slice(mergeStart, mergeEnd + 3);
  const mergeChangelogEntries = new Function('DEFAULT_CHANGELOG_ENTRIES', `${mergeSource}; return mergeChangelogEntries;`)(DEFAULT_CHANGELOG_ENTRIES);

  // Simulate the live DB: older rows without artwork, plus a custom entry.
  const dbEntries = DEFAULT_CHANGELOG_ENTRIES.slice(1).map(entry => ({ ...entry, imageUrl: null, imageType: null }));
  dbEntries.push({ version: 'Custom', date: 'December 1, 2026', title: 'Admin custom update', imageUrl: null, imageType: null, categories: ['NEW'], sections: [{ title: 'Custom', items: ['Custom item'] }] });
  const merged = mergeChangelogEntries(dbEntries);
  const titles = merged.map(entry => entry.title);
  assert.ok(titles.includes('Player Center, achievements, presets and more'), 'December 26 entry must appear even when absent from DB');
  assert.ok(titles.includes('Admin custom update'), 'custom DB entries must be preserved');
  const playerCard = merged.find(entry => entry.title === 'Your Minecraft identity, ready to share');
  assert.match(playerCard.imageUrl, /changelog-player-card\.png$/, 'thumbnail must be backfilled onto the older DB row');
  assert.equal(merged[0].title, 'Player Center, achievements, presets and more', 'newest entry sorts first');
});

test('Thumbnail artwork is displayed at a readable banner size', () => {
  assert.match(page, /\.release-art\.thumbnail\{display:block;width:min\(420px,100%\);height:auto/);
});

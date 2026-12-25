'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DEMO_PLAYERS, createDemoPlayerProfile } = require('../dash/demoPlayerCard');

const root = path.join(__dirname, '..');

test('demo card profiles contain fictional names and randomized sample stats only', () => {
  const profile = createDemoPlayerProfile({
    now: Date.parse('2026-12-25T12:00:00.000Z'),
    random: () => 0,
  });
  assert.equal(profile.name, DEMO_PLAYERS[0]);
  assert.equal(profile.profileContext.demo, true);
  assert.equal(profile.profileContext.accountType, 'offline');
  assert.equal(profile.profileContext.demoSkin, 'Steve');
  assert.equal(profile.profileContext.isVerified, false);
  assert.equal(profile.profileContext.scopeLabel, 'ProMcBot Demo Server');
  assert.deepEqual(profile.profileContext.stats, {
    joins: 4,
    leaves: 0,
    sessionSeconds: 600,
    activeDays: 1,
  });
});

test('generate another card selects a different fictional player', () => {
  const first = createDemoPlayerProfile({ random: () => 0 });
  const next = createDemoPlayerProfile({ excludeName: first.name, random: () => 0 });
  assert.notEqual(next.name, first.name);
  assert.ok(DEMO_PLAYERS.includes(next.name));
  assert.equal(next.profileContext.demo, true);
});

test('demo profile can select the Alex skin as an alternative to Steve', () => {
  const profile = createDemoPlayerProfile({ random: () => 0.99 });
  assert.equal(profile.profileContext.demoSkin, 'Alex');
});

test('demo route renders generated sample profiles without database or server lookup', () => {
  const server = fs.readFileSync(path.join(root, 'dash/index.js'), 'utf8');
  const route = server.slice(server.indexOf("app.get('/api/demo/playercard'"), server.indexOf("app.get('/demo'"));
  assert.match(route, /createDemoPlayerProfile\(\{ excludeName: req\.query\.exclude \}\)/);
  assert.match(route, /generatePlayerCard\(name, 'minecraft', null, profileContext\)/);
  assert.match(route, /'X-Demo-Data': 'fictional'/);
  assert.doesNotMatch(route, /requireDatabaseReady|PlayerServerLink|MinecraftIdentity|TelemetryEvent|PluginInstance/);
});

test('demo image renderer uses a standard Minecraft skin without looking up the fictional name', () => {
  const generator = fs.readFileSync(path.join(root, 'bot/utils/playerCardGenerator.js'), 'utf8');
  assert.match(generator, /profileContext\?\.demo === true/);
  assert.match(generator, /const demoSkin = \['Steve', 'Alex'\]/);
  assert.match(generator, /buildSkinCandidates\(demoMode \? \{ ign: demoSkin, uuid: null, skinUrl: null \} : playerData\)/);
  assert.match(generator, /const skinImg = await loadFirstAvailableImage/);
  assert.doesNotMatch(generator, /drawDemoPlayerAvatar/);
  assert.match(generator, /translate\('PLAYER_CARD_DEMO_ACCOUNT', 'Demo Account'\)/);
  assert.match(generator, /if \(demoMode\)[\s\S]{0,260}const background = ctx\.createLinearGradient/);
});

test('demo page keeps the previous card and regenerates another clearly fictional preview', () => {
  const page = fs.readFileSync(path.join(root, 'dash/dashboard/pages/demo.html'), 'utf8');
  const script = fs.readFileSync(path.join(root, 'dash/dashboard/pages/demo-player-card.js'), 'utf8');
  assert.match(page, /id="demoStatus"/);
  assert.match(page, /id="playerCardPreview"/);
  assert.match(page, /\/dashboard\/pages\/demo-player-card\.js/);
  assert.doesNotMatch(script, /Discord server ID|serverId|playerInput/);
  assert.match(script, /fictional sample card/);
  assert.match(script, /query\.set\('exclude', previousPlayer\)/);
  assert.match(script, /Generate new random card/);
});

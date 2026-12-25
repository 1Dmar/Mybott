'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  normalizeDemoPlayerCardQuery,
  isPublicDemoCard,
  canShowDemoCardStats,
  canShowDemoServerName,
  uuidVariants,
  summarizeDemoPlayerEvents,
} = require('../dash/demoPlayerCard');

const root = path.join(__dirname, '..');

test('demo card lookup requires a valid server ID and a player name or random selection', () => {
  assert.deepEqual(normalizeDemoPlayerCardQuery({ serverId: '12345678901234567', player: 'Alex' }), {
    serverId: '12345678901234567',
    player: 'Alex',
    excludePlayer: '',
    random: false,
  });
  assert.deepEqual(normalizeDemoPlayerCardQuery({ serverId: '12345678901234567', random: '1' }), {
    serverId: '12345678901234567',
    player: '',
    excludePlayer: '',
    random: true,
  });
  assert.equal(normalizeDemoPlayerCardQuery({ serverId: 'bad', player: 'Alex' }).error, 'valid_server_id_required');
  assert.equal(normalizeDemoPlayerCardQuery({ serverId: '12345678901234567', player: '../Alex' }).error, 'valid_player_name_required');
  assert.equal(normalizeDemoPlayerCardQuery({ serverId: '12345678901234567', random: '1', excludePlayer: 'bad/name' }).error, 'valid_player_name_required');
});

test('demo cards require a public, server-linked identity and honor identity privacy', () => {
  const input = {
    serverId: 'guild-1',
    link: { serverId: 'guild-1', accountId: 'account-1', privacy: {} },
    identity: { accountId: 'account-1', active: true, username: 'Alex' },
    account: { publicEnabled: true, globalPrivacy: {} },
    card: { publicEnabled: true, fields: {} },
  };
  assert.equal(isPublicDemoCard(input), true);
  assert.equal(isPublicDemoCard({ ...input, link: { ...input.link, privacy: { showUsername: false } } }), false);
  assert.equal(isPublicDemoCard({ ...input, identity: { ...input.identity, accountId: 'account-2' } }), false);
  assert.equal(isPublicDemoCard({ ...input, account: { ...input.account, globalPrivacy: { showUsername: false } } }), false);
  assert.equal(isPublicDemoCard({ ...input, card: { ...input.card, publicEnabled: false } }), false);
  assert.equal(isPublicDemoCard({ ...input, account: { ...input.account, excludedServerIds: ['guild-1'] } }), false);
  assert.equal(canShowDemoCardStats(input), true);
  assert.equal(canShowDemoCardStats({ ...input, link: { ...input.link, privacy: { showStats: false } } }), false);
  assert.equal(canShowDemoCardStats({ ...input, account: { ...input.account, globalPrivacy: { showStats: false } } }), false);
  assert.equal(canShowDemoCardStats({ ...input, card: { ...input.card, fields: { showServerStats: false } } }), false);
  assert.equal(canShowDemoServerName(input), false);
  assert.equal(canShowDemoServerName({
    ...input,
    link: { ...input.link, privacy: { showServer: true } },
    account: { ...input.account, globalPrivacy: { showServers: true } },
  }), true);
});

test('server-scoped telemetry stats use the player UUID and calculate measured activity', () => {
  assert.deepEqual(uuidVariants('00000000000040008000000000000001'), [
    '00000000-0000-4000-8000-000000000001',
    '00000000000040008000000000000001',
  ]);
  assert.deepEqual(summarizeDemoPlayerEvents([
    { type: 'player_join', occurredAt: '2026-06-01T00:00:00.000Z', data: {} },
    { type: 'player_leave', occurredAt: '2026-06-01T00:10:00.000Z', data: { sessionSeconds: 600 } },
    { type: 'player_join', occurredAt: '2026-06-02T00:00:00.000Z', data: {} },
  ]), { joins: 2, leaves: 1, sessionSeconds: 600, activeDays: 2 });
});

test('demo page is restored around the existing action center and exposes card lookup inputs', () => {
  const page = fs.readFileSync(path.join(root, 'dash/dashboard/pages/demo.html'), 'utf8');
  const script = fs.readFileSync(path.join(root, 'dash/dashboard/pages/demo-player-card.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'dash/index.js'), 'utf8');
  assert.match(page, /id="demoStatus"/);
  assert.match(page, /id="playerCardPreview"/);
  assert.doesNotMatch(page, /stream-lab|simOnlineCount|demo-simulator/);
  assert.match(page, /\/dashboard\/pages\/demo-player-card\.js/);
  assert.match(script, /Minecraft player name/);
  assert.match(script, /Discord server ID/);
  assert.match(script, /randomButton\.addEventListener\('click', \(\) => generate\(true\)\)/);
  assert.match(server, /app\.get\('\/api\/demo\/playercard'.*serverId.*PlayerServerLink/s);
  assert.match(server, /'data\.uuid': \{ \$in: uuidMatches \}/);
  assert.match(server, /Cache-Control': 'private, no-store'/);
});

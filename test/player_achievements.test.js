const test = require('node:test');
const assert = require('node:assert/strict');
const PlayerAchievements = require('../dash/dashboard/pages/player-achievements');

test('achievement progress is calculated only from recorded account metrics', () => {
  const stats = { joins: 10, sessionSeconds: 3600, observedEvents: 49 };
  const achievements = PlayerAchievements.calculate(stats, 3);

  assert.equal(achievements.length, 6);
  assert.equal(achievements.filter(item => item.unlocked).length, 4);
  assert.deepEqual(
    achievements.map(({ id, current, unlocked, progress }) => ({ id, current, unlocked, progress })),
    [
      { id: 'first-connection', current: 10, unlocked: true, progress: 100 },
      { id: 'familiar-face', current: 10, unlocked: true, progress: 100 },
      { id: 'time-well-spent', current: 3600, unlocked: true, progress: 100 },
      { id: 'world-hopper', current: 3, unlocked: true, progress: 100 },
      { id: 'on-the-record', current: 49, unlocked: false, progress: 98 },
      { id: 'seasoned-adventurer', current: 10, unlocked: false, progress: 10 }
    ]
  );
});

test('Player Center preview and full catalog share the same calculation results', () => {
  const stats = { joins: 4, sessionSeconds: 900, observedEvents: 17 };
  const expected = PlayerAchievements.calculate(stats, 2);
  const container = { innerHTML: '' };
  const count = { textContent: '' };

  const result = PlayerAchievements.renderPreview(container, count, stats, 2, 3);

  assert.deepEqual(result.achievements, expected);
  assert.equal(result.unlocked, expected.filter(item => item.unlocked).length);
  assert.equal(result.total, expected.length);
  assert.equal(count.textContent, '1 / 6 unlocked');
  assert.equal((container.innerHTML.match(/<article\b/g) || []).length, 3);
  assert.match(container.innerHTML, /data-achievement="first-connection"/);
  assert.match(container.innerHTML, /role="progressbar"/);
});

test('server-scoped catalog omits account-wide milestones and retains measured server progress', () => {
  const achievements = PlayerAchievements.calculate({ joins: 8, sessionSeconds: 1800, observedEvents: 25, servers: 4 }, 1, { scope: 'server' });
  assert.equal(achievements.length, 5);
  assert.equal(achievements.some(item => item.id === 'world-hopper'), false);
  assert.equal(achievements.find(item => item.id === 'familiar-face').current, 8);
  assert.equal(achievements.find(item => item.id === 'on-the-record').current, 25);
});

test('full achievement cards include a rarity label and a clear locked or unlocked state', () => {
  const values = PlayerAchievements.calculate({ joins: 1 });
  const earned = values.find(item => item.id === 'first-connection');
  const locked = values.find(item => item.id === 'time-well-spent');
  const earnedHtml = PlayerAchievements.renderCard(earned);
  const lockedHtml = PlayerAchievements.renderCard(locked);
  assert.match(earnedHtml, /achievement-rarity rarity-common">Common/);
  assert.match(earnedHtml, /achievement-status status-unlocked/);
  assert.match(lockedHtml, /achievement-status status-locked/);
  assert.match(lockedHtml, /data-status="locked"/);
});

test('linked world count falls back consistently and display text is safely escaped', () => {
  const achievements = PlayerAchievements.calculate({ joins: 0, sessionSeconds: 0, observedEvents: 0, servers: 2 });
  assert.equal(achievements.find(item => item.id === 'world-hopper').current, 2);
  const html = PlayerAchievements.renderCard({
    id: 'test', title: '<unsafe>', description: 'test', icon: 'bx-trophy', category: 'Test', unlocked: false, rarity: 'Common', current: 0,
    progress: 0, progressText: '0 / 1'
  });
  assert.match(html, /&lt;unsafe&gt;/);
  assert.doesNotMatch(html, /<unsafe>/);
});

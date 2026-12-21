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

test('linked world count falls back consistently and display text is safely escaped', () => {
  const achievements = PlayerAchievements.calculate({ joins: 0, sessionSeconds: 0, observedEvents: 0, servers: 2 });
  assert.equal(achievements.find(item => item.id === 'world-hopper').current, 2);
  const html = PlayerAchievements.renderCard({
    id: 'test', title: '<unsafe>', description: 'test', icon: 'bx-trophy', category: 'Test', unlocked: false,
    progress: 0, progressText: '0 / 1'
  });
  assert.match(html, /&lt;unsafe&gt;/);
  assert.doesNotMatch(html, /<unsafe>/);
});

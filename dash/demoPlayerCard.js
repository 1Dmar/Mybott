'use strict';

const DEMO_PLAYERS = Object.freeze([
  'Demo_CopperFox',
  'Demo_CloudRunner',
  'Demo_RedstoneRay',
  'Demo_MoonMiner',
  'Demo_QuartzBloom',
  'Demo_BlockSmith',
  'Demo_SkyBuilder',
  'Demo_CaveComet',
]);

function createDemoPlayerProfile({ excludeName = '', now = Date.now(), random = Math.random } = {}) {
  const excluded = DEMO_PLAYERS.find(name => name.toLowerCase() === String(excludeName).slice(0, 32).toLowerCase());
  const candidates = DEMO_PLAYERS.filter(name => name !== excluded);
  const pool = candidates.length ? candidates : DEMO_PLAYERS;
  const pick = (min, max) => min + Math.floor(random() * (max - min + 1));
  const name = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
  const joins = pick(4, 240);
  const sessionSeconds = pick(600, 180000);
  const activeDays = pick(1, Math.min(90, joins));
  const firstSeenAt = new Date(now - pick(7, 240) * 24 * 60 * 60 * 1000).toISOString();
  const lastSeenAt = new Date(now - pick(1, 72) * 60 * 60 * 1000).toISOString();
  const badges = [];
  if (joins >= 20 || sessionSeconds >= 36000) badges.push({ key: 'dedicated', label: 'Dedicated', icon: 'time', color: '#FF8A65' });
  if (joins >= 10 || activeDays >= 7) badges.push({ key: 'regular', label: 'Regular', icon: 'globe', color: '#55D6FF' });
  if (joins >= 50 || sessionSeconds >= 100000) badges.push({ key: 'veteran', label: 'Veteran', icon: 'star', color: '#FFD700' });
  if (!badges.length) badges.push({ key: 'new', label: 'New', icon: 'star', color: '#8BE28B' });

  return {
    name,
    profileContext: {
      demo: true,
      demoSkin: random() < 0.5 ? 'Steve' : 'Alex',
      accountType: 'offline',
      isVerified: false,
      isOnline: random() > 0.6,
      firstSeenAt,
      lastSeenAt,
      stats: { joins, leaves: pick(0, joins), sessionSeconds, activeDays },
      badges: badges.slice(0, 3),
      bio: 'Sample player profile · demo data',
      scopeLabel: 'ProMcBot Demo Server',
      cardState: 'measured',
    },
  };
}

module.exports = { DEMO_PLAYERS, createDemoPlayerProfile };

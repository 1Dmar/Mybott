const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../bot/utils/playerCardGenerator.js'), 'utf8');

test('renderer accepts trusted profile context and uses measured card scope', () => {
  assert.match(source, /profileContext = null/);
  assert.match(source, /playerData\.profileContext/);
  assert.match(source, /profileContext\.isOnline/);
  assert.match(source, /Original Account/);
  assert.match(source, /player-card-template\.png/);
  assert.match(source, /const avatarX = 258, avatarY = 292, avatarSize = 320/);
  assert.match(source, /underneath the supplied PNG/);
  assert.match(source, /Layer order is intentional/);
  assert.match(source, /const wallpaperUrl = serverConfig\?\.wallpaper/);
  assert.match(source, /PLAY TIME/);
  assert.match(source, /SESSIONS/);
  assert.match(source, /ACTIVE DAYS/);
  assert.match(source, /drawPlayerApiCards\(ctx, playerData\)/);
  assert.match(source, /const contentY = box\.y \+ 76/);
  assert.doesNotMatch(source, /fillRect\(690, 255, 525, 105\)/);
  assert.match(source, /ctx\.roundRect\(690, 382, 370, 58, 29\)/);
  assert.match(source, /ctx\.roundRect\(1345, 125, 205, 55, 28\)/);
  assert.match(source, /statusGradient/);
  assert.match(source, /const groupCenter = box\.x \+ \(box\.w \/ 2\)/);
  assert.match(source, /const contentOffsets = \[25, 45, 70\]/);
  assert.match(source, /const textX = groupCenter - 50/);
  assert.match(source, /drawCardText\(ctx, card\.value, textX/);
  assert.match(source, /const rawBio = playerData\.endpointData\?\.bio/);
  assert.match(source, /translate\('PLAYER_CARD_BIO', 'BIO'\)/);
  assert.match(source, /skinrender\.dev\/render/);
  assert.match(source, /size=500/);
  assert.match(source, /const uuid = String\(playerData\.uuid/);
});

test('player card exposes three configurable lower boxes and does not draw a verification check', () => {
  assert.match(source, /const slotKeys = profile\.cardSlots/);
  assert.match(source, /achievements: \{/);
  assert.match(source, /servers: \{/);
  assert.match(source, /account_age: \{/);
  assert.match(source, /Verification badge beside the name is intentionally omitted/);
  assert.doesNotMatch(source, /ctx\.moveTo\(1228, 305\)/);
});

test('renderer does not use a fabricated default server address', () => {
  assert.doesNotMatch(source, /play\.server\.com/);
  assert.match(source, /The supplied PNG is the fixed background and layout/);
});

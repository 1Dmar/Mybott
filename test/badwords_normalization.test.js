const test = require('node:test');
const assert = require('node:assert/strict');

const { containsBadWords } = require('../bot/utils/badwords');

test('flags a blocked Arabic word as written', () => {
  assert.equal(containsBadWords('يا كلب'), true);
  assert.equal(containsBadWords('كس'), true);
});

test('flags a blocked word written with tatweel', () => {
  // U+0640 inside the word. One keystroke used to walk it past the filter.
  assert.equal(containsBadWords('يا كـــلب'), true);
  assert.equal(containsBadWords('كــس'), true);
});

test('flags a blocked word written with harakat', () => {
  assert.equal(containsBadWords('يا كَلْب'), true);
  assert.equal(containsBadWords('كَس'), true);
});

test('flags a blocked word written with zero-width joiners', () => {
  assert.equal(containsBadWords('يا كل\u200cب'), true);
  assert.equal(containsBadWords('يا كل\u200dب'), true);
});

test('flags the hamza, alef maqsura and ta marbuta spellings of a listed word', () => {
  // The list holds 'اباحي', 'قحبة'; readers write إباحي, قحبه, and both mean the same word.
  assert.equal(containsBadWords('إباحي'), true);
  assert.equal(containsBadWords('قحبه'), true);
});

test('does not flag ordinary Arabic and English text', () => {
  assert.equal(containsBadWords('السلام عليكم، إزيك؟'), false);
  assert.equal(containsBadWords('محتاج مساعدة في السنين الجاية'), false);
  assert.equal(containsBadWords('hello there'), false);
  assert.equal(containsBadWords('good morning everyone'), false);
});

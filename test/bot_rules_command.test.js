'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const handler = fs.readFileSync(path.join(__dirname, '../bot/events/messageCreate.js'), 'utf8');
const terms = fs.readFileSync(path.join(__dirname, '../dash/dashboard/pages/TermsOfService.html'), 'utf8');
const privacy = fs.readFileSync(path.join(__dirname, '../dash/dashboard/pages/PrivacyPolicy.html'), 'utf8');
const {
  RULES_UPDATED_AT,
  TERMS_URL,
  PRIVACY_URL,
  isBotOwner,
  buildBotRulesContent,
} = require('../bot/utils/botRulesMessage');

test('rules is a prefix command restricted to the bot owner', () => {
  assert.match(handler, /cmd === 'rules'/);
  assert.match(handler, /isBotOwner\(message\.author\.id\)/);
  assert.match(handler, /message\.delete\(\)/);
  assert.match(handler, /buildBotRulesContent\(\)/);
  // No slash command is registered for rules.
  const slashDir = path.join(__dirname, '../bot/Commands/Slash');
  const slashFiles = [];
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
    if (entry.isDirectory()) walk(path.join(dir, entry.name));
    else if (entry.name === 'rules.js') slashFiles.push(entry.name);
  });
  walk(slashDir);
  assert.deepEqual(slashFiles, []);
});

test('only OWNER_ID accounts pass the owner check', () => {
  const previous = process.env.OWNER_ID;
  try {
    process.env.OWNER_ID = '111222333, 444555666';
    assert.equal(isBotOwner('111222333'), true);
    assert.equal(isBotOwner('444555666'), true);
    assert.equal(isBotOwner('999888777'), false);
    assert.equal(isBotOwner(''), false);
    assert.equal(isBotOwner(undefined), false);
  } finally {
    if (previous === undefined) delete process.env.OWNER_ID;
    else process.env.OWNER_ID = previous;
  }
});

test('rules message keeps the original design with updated platform rules', () => {
  const content = buildBotRulesContent();
  assert.match(content, /Please take a moment to review the guidelines/);
  for (const title of ['Bot Invitation', 'Misuse Disclaimer', 'Premium Abuse', 'Support Channel', 'Respect Others']) {
    assert.match(content, new RegExp(title));
  }
  assert.match(content, /Legal Warning: Intellectual Property Rights/);
  assert.match(content, /strictly prohibited/);
  assert.ok(content.length < 2000, 'message must fit Discord limits');
});

test('rules message links the updated legal pages and shows the update date', () => {
  const content = buildBotRulesContent();
  assert.equal(RULES_UPDATED_AT, 'December 26, 2026');
  assert.match(content, new RegExp(TERMS_URL.replace(/\//g, '\\/')));
  assert.match(content, new RegExp(PRIVACY_URL.replace(/\//g, '\\/')));
  assert.match(content, /Rules last updated: \*\*December 26, 2026\*\*/);
  assert.match(terms, /Last updated: December 26, 2026/);
  assert.match(terms, /Effective date: December 26, 2026/);
  assert.match(terms, /Premium features are licensed per server/);
  assert.match(terms, /Copying or replicating the bot/);
  assert.match(privacy, /Last updated: December 26, 2026/);
  assert.match(privacy, /Effective date: December 26, 2026/);
});

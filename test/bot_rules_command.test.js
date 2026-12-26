'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const handler = fs.readFileSync(path.join(__dirname, '../bot/events/messageCreate.js'), 'utf8');
const terms = fs.readFileSync(path.join(__dirname, '../dash/dashboard/pages/TermsOfService.html'), 'utf8');
const privacy = fs.readFileSync(path.join(__dirname, '../dash/dashboard/pages/PrivacyPolicy.html'), 'utf8');
const {
  RULES_COMMAND,
  RULES_UPDATED_AT,
  TERMS_URL,
  PRIVACY_URL,
  buildBotRulesContent,
} = require('../bot/utils/botRulesMessage');

test('rules uses a hard-to-guess prefix command name with no owner check', () => {
  assert.match(handler, /cmd === RULES_COMMAND/);
  assert.doesNotMatch(handler, /isBotOwner/);
  assert.doesNotMatch(handler, /OWNER_ID/);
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

test('command name is long and hard to guess, and plain rules does nothing', () => {
  assert.equal(RULES_COMMAND, 'promcbot-official-community-rules-2026');
  assert.ok(RULES_COMMAND.length >= 30, 'command name must be long');
  assert.doesNotMatch(handler, /cmd === 'rules'/);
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

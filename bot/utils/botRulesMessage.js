'use strict';

const RULES_UPDATED_AT = 'December 26, 2026';
const TERMS_URL = 'https://promcbot.dev/terms-of-service';
const PRIVACY_URL = 'https://promcbot.dev/privacy-policy';
const DISCORD_TERMS_URL = 'https://discord.com/terms';
const DISCORD_GUIDELINES_URL = 'https://discord.com/guidelines';
const SUPPORT_URL = 'https://discord.gg/6FjFYStz5a';
const PLATFORM_URL = 'https://promcbot.dev';

function ownerIds() {
  return String(process.env.OWNER_ID || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
}

function isBotOwner(userId) {
  return ownerIds().includes(String(userId || ''));
}

function buildBotRulesContent() {
  return [
    '# 📜 ProMcBot Community Rules',
    '> **More than a bot — a complete Minecraft community platform.**',
    '> Please take a moment to review the guidelines 📖',
    '',
    '**1. Bot Invitation** Do not invite the bot to servers that violate Discord\'s rules or applicable law.',
    '**2. Misuse Disclaimer** We are not responsible for any misuse of the bot, Dashboard, or plugin.',
    '**3. Premium Abuse** Do not exploit vulnerabilities to extend Premium membership or unlock Pro / Ultimate features without an active subscription.',
    '**4. Support Channel** Use only the official support channels for inquiries.',
    '**5. Respect Others** Always treat staff and members with courtesy and respect.',
    '**6. Fair Play & Privacy** No spam, raids, or scraping. Player data in telemetry is never shown on public server statistics.',
    '',
    '## 🔗 Legal',
    `• [ProMcBot Terms of Service](${TERMS_URL})`,
    `• [ProMcBot Privacy Policy](${PRIVACY_URL})`,
    `• [Discord Terms of Service](${DISCORD_TERMS_URL})`,
    `• [Discord Community Guidelines](${DISCORD_GUIDELINES_URL})`,
    '',
    `> ⚠️ For help, please head to the [official support channels](${SUPPORT_URL}).`,
    '',
    '## ⚠️ Legal Warning: Intellectual Property Rights',
    'Copying or replicating the bot, its commands, support system, or any of its designs in any form is strictly prohibited. Any violation may result in legal action under applicable copyright and intellectual property laws.',
    '',
    '---',
    `🛡️ **ProMcBot is more than a bot — a complete Minecraft community platform.**`,
    `🌐 ${PLATFORM_URL} · 📜 Rules last updated: **${RULES_UPDATED_AT}**`,
  ].join('\n');
}

module.exports = {
  RULES_UPDATED_AT,
  TERMS_URL,
  PRIVACY_URL,
  DISCORD_TERMS_URL,
  DISCORD_GUIDELINES_URL,
  SUPPORT_URL,
  PLATFORM_URL,
  ownerIds,
  isBotOwner,
  buildBotRulesContent,
};

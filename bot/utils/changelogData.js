const DEFAULT_CHANGELOG_ENTRIES = [
  {
    version: 'Unreleased', date: 'December 26, 2026', title: 'Player Center, achievements, presets and more',
    imageType: 'thumbnail', imageUrl: 'https://promcbot.dev/dashboard/assets/changelog-2026-12-26.png',
    description: 'A redesigned Player Center, server achievements, saved presets, premium feature locking, partner theme fixes, steadier live stats, and our ProMC Secure plugin on SpigotMC and Modrinth.',
    categories: ['NEW','IMPROVED','FIXED'],
    sections: [
      { title: 'Player Center & Achievements', items: ['Player Center has been redesigned with a cleaner, more beautiful layout.', 'Players can now explore and manage their Achievements from one place.', 'Server owners can create and manage custom achievements for their own server.'] },
      { title: 'Server presets & Premium', items: ['Saved Server Presets let you apply ready-made configurations (SMP, Lifesteal, Minigames, Lobby, Survival) in one click.', 'Premium Pro and Ultimate features are now locked to servers with an active Premium subscription.'] },
      { title: 'Fixes & improvements', items: ['Fixed Light/Dark Mode on Partner pages so sections no longer stay white in Dark Mode.', 'Live Stats now reports more accurate and stable server status data.'] },
      { title: 'ProMC Secure plugin', items: ['Our ProMC Secure plugin is now available on SpigotMC and Modrinth.'] },
    ],
  },
  {
    version: 'Unreleased', date: 'December 23, 2026', title: 'A more connected, clearer server experience',
    description: 'Recent updates bring Minecraft connection health, server operations, player identity, and privacy into one server-scoped experience.',
    categories: ['NEW', 'IMPROVED', 'SECURITY'],
    sections: [
      { title: 'Dashboard', items: ['Server-scoped overview and guided setup bring plugin heartbeat, telemetry, and next steps together.', 'Server settings now include the Minecraft address, display name, and player welcome-message controls alongside prefix and language.', 'Modules, moderation, audit logs, Intelligence, Action Center, and Smart Actions provide owner controls and evidence-backed alerts.', 'Missing or unmeasured data stays explicit instead of being filled with invented metrics.'] },
      { title: 'Minecraft connection', items: ['The Spigot/Paper plugin reports heartbeat, aggregate player counts, and join/leave events; telemetry queues locally during backend outages.', 'First Player alerts identify the named player who changes a measured empty server to one online player; join/leave alerts process each measured event.', 'Provisioned credentials, HMAC signatures, timestamps, nonces, payload limits, and rate limits protect telemetry ingestion.', 'Remote Minecraft command execution is not available; live compatibility still needs testing on real target servers.'] },
      { title: 'Player and public pages', items: ['Player Center supports verified Minecraft identity links and controls for public cards and profile privacy.', 'Public server stats use aggregate data; public profile pages support profile settings, follows, and likes.', 'Player names and UUIDs are used in join/leave telemetry and are not shown on public server statistics.'] },
    ],
  },
  {
    version: 'v1.6.0', date: 'October 23, 2026', title: 'Your Minecraft identity, ready to share',
    imageType: 'thumbnail', imageUrl: 'https://promcbot.dev/dashboard/assets/changelog-player-card.png',
    description: 'Player accounts now connect Discord and Minecraft into one privacy-first identity that is useful in the dashboard and inside Discord.',
    categories: ['NEW', 'IMPROVED', 'SECURITY'],
    sections: [
      { title: 'What’s new', items: ['Global Player Account with verified Minecraft identities and server-scoped measurements.', 'Shareable /playercard command with global or current-server views and optional cards for other users.', 'Measured player cards show real joins and play time instead of invented statistics.', 'Player Center now lets users customize templates, bio, privacy, and public card visibility.'] },
      { title: 'Reliability and security', items: ['Legacy player links migrate automatically into the new account model without forcing users to relink.', 'Public cards never expose another user’s server-scoped activity.', 'One-time link claims remain expiring, signed, and tenant-scoped.', 'Plugin, dashboard, payment-readiness, load-test, onboarding, network-role, and connection-test flows received reliability improvements.'] },
      { title: 'For server owners', items: ['Network roles and scoped operational views make large server networks easier to manage.', 'Minecraft connection setup now provides clearer readiness and test feedback.', 'The Plugin continues to queue telemetry offline and send bounded signed batches safely.'] },
    ],
  },
  {
    version: 'v1.2.0', date: 'September 4, 2026', title: 'A clearer path from signal to action',
    description: 'The operational experience now separates measured recommendations from automations that can execute them.',
    categories: ['NEW', 'IMPROVED'],
    sections: [
      { title: 'What’s new', items: ['Dedicated Smart Actions workspace with real enablement and execution paths.', 'Action Center recommendations now explain evidence and link to the right next step.', 'Smart Action notifications can be reviewed, marked read, and resolved in one place.'] },
      { title: 'Improvements', items: ['Text-room selection now uses the server’s authorized Discord channels instead of manual IDs.', 'Sidebar labels make new and plan-specific capabilities easier to discover.'] },
    ],
  },
  {
    version: 'v1.1.0', date: 'September 3, 2026', title: 'Unified server connection setup',
    description: 'Connect a Minecraft server with less guesswork and keep both supported connection methods together.',
    categories: ['NEW', 'IMPROVED'],
    sections: [
      { title: 'What’s new', items: ['Intelligence is now a free setup hub for every managed server.', 'IP and port status checks and Plugin telemetry setup are presented as one guided flow.'] },
      { title: 'Improvements', items: ['Settings now directs Minecraft connection setup to the Intelligence hub.', 'Activation steps show measured heartbeat and telemetry readiness.'] },
    ],
  },
  {
    version: 'v1.0.1', date: 'September 2, 2026', title: 'A steadier dashboard foundation',
    description: 'Responsive dashboard surfaces received a focused reliability pass across navigation, setup, and operational views.',
    categories: ['FIXED', 'SECURITY'],
    sections: [
      { title: 'Fixes', items: ['Removed duplicate page markup that could cause broken mobile rendering.', 'Improved empty, loading, and unavailable states across server views.'] },
      { title: 'Security', items: ['Server-scoped requests continue to enforce authenticated manager access before returning operational data.'] },
    ],
  },
];
module.exports = { DEFAULT_CHANGELOG_ENTRIES };

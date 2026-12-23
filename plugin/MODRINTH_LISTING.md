# Modrinth release kit

Copy the English project description below into Modrinth. The project has a ready-to-upload JAR at `deliverables/ProMcBot-1.6.0.jar` and a square PNG icon at `dash/dashboard/logo.png`.

## Project details

| Modrinth field | Value |
|---|---|
| Name | ProMcBot |
| Suggested slug | `promcbot` |
| Project type | Plugin |
| Summary | Connect a Bukkit-compatible Minecraft server to ProMcBot for signed health telemetry, player counts, and optional Discord–Minecraft identity linking. |
| Supported loaders | Bukkit, Spigot, Paper |
| Category | Utility |
| Client/server environment | Server-side |
| Project source | https://github.com/1Dmar/Mybott |
| Website | https://promcbot.dev |
| Support | https://discord.gg/6FjFYStz5a |
| Project icon | `dash/dashboard/logo.png` (1024 × 1024 PNG) |

### License — choose before publishing

There is no `LICENSE` file in the repository. Do not select MIT, GPL, or another open-source license unless you intend to grant those rights and add the matching license to the repository. If you want to retain all rights, select Modrinth's **All Rights Reserved** option. Confirm the choice as the project owner before publishing.

### Minecraft versions

The plugin is compiled against the Spigot/Bukkit 1.8.8 API and Java 8 bytecode. Project documentation lists 1.8.x, 1.12.x, 1.16.x, 1.20.x, and 1.21.x as compatibility targets, but does not certify every version with live runtime tests. In Modrinth's version selector, list only exact Minecraft versions that have actually been tested; do not select whole version families based on the compile target alone.

## Description to paste into Modrinth

```markdown
# ProMcBot

Connect a Bukkit-compatible Minecraft server to ProMcBot's Discord bot and server dashboard. The plugin reports signed server health and activity telemetry without blocking Minecraft's main thread.

## Features

- Sends server heartbeats and aggregate online-player counts.
- Records player join/leave events and measured session duration for server-owner analytics.
- Uses provisioned credentials and signed requests with replay protection.
- Queues telemetry locally and retries after network or backend outages; gameplay does not depend on the ProMcBot backend.
- Check connection and queue health with `/promcbot status`.
- Optionally link a Minecraft identity to Discord with `/promcbot link <code>`.
- Sends configured Minecraft welcome messages when that feature is enabled for the server.

## Requirements

- A Bukkit-compatible Java server such as Spigot or Paper.
- Java 8 or newer.
- A ProMcBot account/server and a provisioned plugin configuration from the ProMcBot dashboard.
- Outbound HTTPS access to the configured ProMcBot backend for telemetry delivery.

This plugin is a telemetry client for ProMcBot; it is not a standalone analytics dashboard.

## Install

1. Add `ProMcBot-1.6.0.jar` to the server's `plugins` folder.
2. In ProMcBot Dashboard, open **My Servers → select your server → Setup & Intelligence** and generate the one-time plugin configuration.
3. Save that configuration as `plugins/ProMcBot/config.yml`. Keep the access token and signing secret private; never post or commit them.
4. Restart the server and run `/promcbot status` in the console or in-game.
5. Confirm that the dashboard shows a recent heartbeat.

For player linking, create a one-time code in Player Center and have the player run `/promcbot link <code>`.

## Commands and permissions

| Command | Description |
|---|---|
| `/promcbot status` | Show backend status and local telemetry queue health. |
| `/promcbot link <code>` | Submit a one-time Minecraft-to-Discord identity link request. |

Permission: `promcbot.status` (default: true). The plugin descriptor applies this permission to the `/promcbot` command.

## Data and privacy

The plugin sends heartbeat status, aggregate online-player counts, and join/leave events. Join/leave events include the player's Minecraft UUID and username; leave events can include measured session duration. The plugin does not send Minecraft chat, commands, player IP addresses, or arbitrary server files. Telemetry is sent to the ProMcBot backend configured by the server owner. Review the ProMcBot privacy policy and tell your community about telemetry where required.

The local telemetry spool is bounded and used for retry. Pending telemetry may be dropped if configured queue or storage limits are exceeded; `/promcbot status` reports queue and drop information.

## Compatibility and limitations

The artifact targets Java 8 bytecode and compiles against the Spigot/Bukkit 1.8.8 API. Bukkit-compatible Spigot and Paper are the intended server platforms. Exact compatibility depends on the server version; see the compatibility documentation and test on your server before production use.

PocketMine-MP/Bedrock, Fabric, and Forge are not supported. Remote Minecraft command execution is not available. A successful plugin load or JAR build does not guarantee a successful backend connection; valid provisioned credentials and a reachable backend are required.

## Links

- [Setup guide](https://github.com/1Dmar/Mybott/blob/mmmooommm/docs/QUICKSTART.md)
- [Plugin documentation](https://github.com/1Dmar/Mybott/blob/mmmooommm/docs/PLUGIN.md)
- [Compatibility matrix](https://github.com/1Dmar/Mybott/blob/mmmooommm/PLUGIN_COMPATIBILITY.md)
- [Privacy policy](https://promcbot.dev/privacy-policy)
- [Support community](https://discord.gg/6FjFYStz5a)
```

## Version to upload

| Modrinth version field | Value |
|---|---|
| Version number | `1.6.0` |
| Version name | `ProMcBot 1.6.0` |
| Release channel | Beta until the exact server-version runtime matrix has been verified |
| Primary file | `deliverables/ProMcBot-1.6.0.jar` |
| Dependencies | None required on the Minecraft server |

### Version changelog to paste

```markdown
ProMcBot 1.6.0 adds verified Discord–Minecraft player identity linking and improves telemetry reliability.

- Added one-time player linking with `/promcbot link <code>`.
- Added signed heartbeat, player-count, join, and leave telemetry.
- Added bounded queueing and a durable local retry spool for backend outages.
- Kept backend communication asynchronous so gameplay does not wait on network requests.
- `/promcbot status` reports connection and queue health without exposing credentials.

Requires a one-time server configuration generated by the ProMcBot dashboard. This release does not provide remote Minecraft command execution.
```

Before selecting Minecraft versions, verify the exact server versions you intend to claim. The source repository describes compatibility targets, but marks live server acceptance as unverified.

## Upload checklist

1. Sign in to Modrinth and create a **Plugin** project.
2. Add the name, summary, project description, icon, loaders, server-side environment, support/source links, and license decision above.
3. Create version `1.6.0`, select only versions you have runtime-tested, choose the Bukkit/Spigot/Paper loaders, and upload `deliverables/ProMcBot-1.6.0.jar`.
4. Paste the version changelog and publish as Beta until runtime testing supports a stable Release claim.
5. After publishing, test installation from the Modrinth download on a clean server and add screenshots only from the real plugin/dashboard.

The existing artifact checksum is:

```text
188d7301d80be2efca8460e525eec69d3562f13b1256f8259e1141f5644988b8
```

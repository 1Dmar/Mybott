const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} = require("discord.js");
const axios = require("axios");
const Server = require("../../../Models/Server");
const PluginInstance = require("../../../Models/PluginInstance");

const PLUGIN_FRESHNESS_MS = 90 * 1000;

const formatEmoji = (emoji) => {
    if (!emoji) return "";
    if (typeof emoji === 'string') return emoji;
    if (emoji.id) {
        return `<${emoji.animated ? "a" : ""}:emoji:${emoji.id}>`;
    }
    return "";
};

module.exports = {
  name: "mc",
  aliases: ["info"],
  description: "Show Minecraft server status in a better way",
  userPermissions: PermissionFlagsBits.SendMessages,
  botPermissions: PermissionFlagsBits.SendMessages,
  category: "Misc",
  cooldown: 5,
  type1: "message",
  membership: false,

  /**
   * @param {Client} client
   * @param {Message} message
   * @param {String[]} args
   * @param {String} prefix
   */
  run: async (client, message, args, prefix) => {
    let ip = args.join(" ").trim();
    const guildId = message.guild?.id;
    const tr = (key, variables = {}) => client.t(guildId, key, variables);

    // The first source of truth is the signed first-party plugin heartbeat.
    // The external mcsrvstat lookup is only a fallback for servers without a connected plugin.
    if (!ip && message.guild?.id) {
      const plugin = await PluginInstance.findOne({ serverId: message.guild.id, revokedAt: null }).sort({ lastSeenAt: -1 }).lean();
      const pluginOnline = Boolean(plugin?.status === 'online' && plugin?.lastSeenAt && new Date(plugin.lastSeenAt).getTime() >= Date.now() - PLUGIN_FRESHNESS_MS);
      if (pluginOnline) {
        const onlinePlayers = Number.isFinite(Number(plugin.lastOnlinePlayers)) ? Math.max(0, Number(plugin.lastOnlinePlayers)) : 0;
        return message.reply({
          embeds: [new EmbedBuilder()
            .setAuthor({ name: tr('MC_AUTHOR'), iconURL: client.user.displayAvatarURL() })
            .setTitle(tr('MC_TITLE'))
            .setColor("#22C55E")
            .setDescription(`${formatEmoji(client.emojis.ONLINE)} **${tr('STATUS_LABEL')}:** \`${tr('ONLINE')}\`\n${formatEmoji(client.emojis.MEMBERS)} **${tr('PLAYERS')}:** \`${onlinePlayers}\``)
            .addFields(
              { name: tr('MC_SOURCE'), value: tr('PLUGIN_HEARTBEAT'), inline: true },
              { name: tr('MC_LAST_HEARTBEAT'), value: `<t:${Math.floor(new Date(plugin.lastSeenAt).getTime() / 1000)}:R>`, inline: true },
              { name: tr('SERVER_NAME'), value: `\`${plugin.serverName || message.guild.name}\``, inline: false },
            )
            .setFooter({ text: tr('MC_FOOTER'), iconURL: client.user.displayAvatarURL() })
            .setTimestamp()],
        });
      }
    }

    // If no IP is provided, use the default server IP from MongoDB
    if (!ip) {
      const serverData = await Server.findOne({ serverId: message.guild.id });

      if (serverData?.javaIP) {
        ip = serverData.javaIP;
      } else {
        return message.reply({
            content: `${formatEmoji(client.emojis.ERROR)} **${tr('MC_NO_ADDRESS')}**\n> ${tr('MC_USAGE', { usage: `${prefix}mc <IP>` })}`,
        });
      }
    }

    const loadingMsg = await message.reply({
      content: `${formatEmoji(client.emojis.SPARKLES)} ${tr('FETCHING_DATA')}`,
    });

    try {
      const response = await axios.get(
        `https://api.mcsrvstat.us/3/${encodeURIComponent(ip)}`
      );

      const data = response.data;

      if (!data.online) {
        return loadingMsg.edit({
          content: `${formatEmoji(client.emojis.ERROR)} **${tr('MC_OFFLINE', { ip })}**`,
          embeds: [],
          components: [],
        });
      }

      const motd =
        data.motd?.clean?.length > 0
          ? data.motd.clean.join("\n")
          : tr('NO_DESCRIPTION');

      const embed = new EmbedBuilder()
        .setAuthor({
          name: tr('MC_AUTHOR'),
          iconURL: client.user.displayAvatarURL(),
        })
        .setTitle(tr('MC_TITLE'))
        .setThumbnail(`https://api.mcsrvstat.us/icon/${encodeURIComponent(ip)}`)
        .setColor("#D4AF37")
        .setDescription(
            `${formatEmoji(client.emojis.SPARKLES)} **${tr('MC_DESCRIPTION')}**\n\n` +
            `${formatEmoji(client.emojis.DIAMOND)} **${tr('SERVER_VERSION_LABEL')}:** \`${data.version || tr('UNKNOWN')}\`\n` +
            `${formatEmoji(client.emojis.MEMBERS)} **${tr('PLAYERS')}:** \`${data.players?.online ?? 0}/${data.players?.max ?? 0}\`\n` +
            `${formatEmoji(client.emojis.ONLINE)} **${tr('STATUS_LABEL')}:** \`${tr('ONLINE')} ${formatEmoji(client.emojis.SUCCESS)}\``
        )
        .addFields(
          {
            name: `📜 ${tr('MC_SERVER_DESCRIPTION')}`,
            value: `\`\`\`${motd || tr('NO_DESCRIPTION')}\`\`\``,
          },
          {
            name: `${formatEmoji(client.emojis.PIN)} ${tr('MC_FULL_ADDRESS')}`,
            value: `\`${data.hostname || data.ip || ip}\``,
            inline: true,
          },
          {
            name: `${formatEmoji(client.emojis.GEAR)} ${tr('MC_SOFTWARE')}`,
            value: `\`${data.software || tr('VANILLA')}\``,
            inline: true,
          }
        )
        .setImage(`https://api.mcsrvstat.us/debug/ping/${encodeURIComponent(ip)}`)
        .setFooter({
          text: tr('MC_FOOTER'),
          iconURL: client.user.displayAvatarURL(),
        })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel(tr('MC_SUPPORT'))
          .setStyle(ButtonStyle.Link)
          .setURL("https://discord.gg/1Dmar"),
        new ButtonBuilder()
          .setLabel(tr('MC_WEBSITE'))
          .setStyle(ButtonStyle.Link)
          .setURL("https://promcbot.dev/")
        .setDisabled(true)
      );

      await loadingMsg.edit({
        content: null,
        embeds: [embed],
        components: [row],
      });
    } catch (error) {
      console.error("Minecraft server info error:", error);
      await loadingMsg.edit({
          content: `${formatEmoji(client.emojis.ERROR)} **${tr('MC_FETCH_ERROR')}**`,
        embeds: [],
        components: [],
      });
    }
  },
};

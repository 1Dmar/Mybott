'use strict';

const {
  ApplicationCommandType,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} = require('discord.js');

function getCatalog(client) {
  const catalog = Array.isArray(client.commandCatalog) ? client.commandCatalog : [];
  return catalog.length ? catalog : [{ name: 'help', description: 'عرض أوامر ProMcBot المنظمة', category: 'Utility', subcommands: [] }];
}

function commandLines(group, translate) {
  const rootKey = `CMD_${String(group.name).toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
  if (!group.subcommands?.length) return [`\`/${group.name}\` — ${translate(rootKey, group.description)}`];
  return group.subcommands.map(command => {
    const key = `${rootKey}_${String(command.name).toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
    return `\`/${group.name} ${command.name}\` — ${translate(key, command.description)}`;
  });
}

module.exports = {
  name: 'help',
  description: 'عرض أوامر ProMcBot المنظمة',
  userPermissions: PermissionFlagsBits.SendMessages,
  botPermissions: PermissionFlagsBits.SendMessages,
  category: 'Utility',
  type: ApplicationCommandType.ChatInput,
  type1: 'slash',
  run: async (client, interaction) => {
    const guildId = interaction.guild?.id;
    const tr = (key, variables = {}) => client.t(guildId, key, variables);
    const catalog = getCatalog(client);
    const categoryNames = [...new Set(catalog.map(group => group.category || 'Commands'))];
    let currentCategory = categoryNames[0];

    const buildEmbed = category => {
      const groups = catalog.filter(group => (group.category || 'Commands') === category);
      const lines = groups.flatMap(group => commandLines(group, (key, fallback) => {
        const value = client.t(guildId, key);
        return value && value !== key ? value : fallback;
      }));
      return new EmbedBuilder()
        .setColor(0x7C3AED)
        .setAuthor({ name: `${client.user?.username || 'ProMcBot'} — Command Center`, iconURL: client.user?.displayAvatarURL?.() })
        .setTitle(`${tr('HELP_CATEGORY_PREFIX')} ${tr(`CATEGORY_${String(category).toUpperCase()}`, category)}`)
        .setDescription(lines.join('\n').slice(0, 3900) || tr('HELP_EMPTY'))
        .addFields({
          name: tr('HELP_ORGANIZATION_TITLE'),
          value: tr('HELP_ORGANIZATION_DESCRIPTION'),
          inline: false,
        })
        .setFooter({ text: tr('HELP_FOOTER') })
        .setTimestamp();
    };

    const selectMenu = new StringSelectMenuBuilder()
      .setCustomId('help_category')
      .setPlaceholder(tr('HELP_SELECT_CATEGORY'))
      .addOptions(categoryNames.map(category => ({ label: category.slice(0, 100), value: category.slice(0, 100) })));

    const buttons = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel(tr('HELP_SUPPORT'))
        .setStyle(ButtonStyle.Link)
        .setURL('https://discord.gg/6FjFYStz5a'),
      new ButtonBuilder()
        .setLabel(tr('HELP_INVITE'))
        .setStyle(ButtonStyle.Link)
        .setURL(`https://discord.com/oauth2/authorize?client_id=${client.user?.id}&permissions=8&scope=bot+applications.commands`),
    );

    const menuRow = new ActionRowBuilder().addComponents(selectMenu);
    const message = await interaction.reply({
      embeds: [buildEmbed(currentCategory)],
      components: [menuRow, buttons],
      ephemeral: true,
      fetchReply: true,
    });

    const collector = message.createMessageComponentCollector({
      filter: component => component.user.id === interaction.user.id,
      time: 120000,
    });
    collector.on('collect', async component => {
      if (component.customId !== 'help_category') return;
      currentCategory = component.values[0];
      await component.update({ embeds: [buildEmbed(currentCategory)], components: [menuRow, buttons] });
    });
    collector.on('end', () => interaction.editReply({ components: [buttons] }).catch(() => {}));
  },
};

'use strict';

const { SlashCommandBuilder, ChannelType, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const config = require('../../config');
const giveaways = require('../../handlers/giveaways');
const { errorEmbed, successEmbed, parseDuration, formatDuration, hasPermission, replyEphemeral } = require('../../utils/helpers');

module.exports = {
  category: 'giveaway',
  data: new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('ระบบแจกรางวัล (Giveaways)')
    .addSubcommand((sub) =>
      sub
        .setName('start')
        .setDescription('สร้างกิจกรรมแจกรางวัลใหม่')
        .addStringOption((option) => option.setName('prize').setDescription('ของรางวัล').setRequired(true).setMaxLength(200))
        .addStringOption((option) =>
          option.setName('duration').setDescription('ระยะเวลา เช่น 10m, 2h, 1d').setRequired(true).setMaxLength(20),
        )
        .addIntegerOption((option) =>
          option.setName('winners').setDescription('จำนวนผู้ชนะ').setRequired(true).setMinValue(1).setMaxValue(20),
        )
        .addStringOption((option) => option.setName('description').setDescription('รายละเอียดเพิ่มเติม').setMaxLength(1000))
        .addChannelOption((option) =>
          option.setName('channel').setDescription('ห้องที่จะจัดกิจกรรม').addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('end')
        .setDescription('จบกิจกรรมก่อนเวลา และสุ่มผู้ชนะทันที')
        .addStringOption((option) => option.setName('message_id').setDescription('Message ID ของกิจกรรม').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('reroll')
        .setDescription('สุ่มผู้ชนะใหม่')
        .addStringOption((option) => option.setName('message_id').setDescription('Message ID ของกิจกรรม').setRequired(true))
        .addIntegerOption((option) => option.setName('winners').setDescription('จำนวนผู้ชนะที่ต้องการ').setMinValue(1).setMaxValue(20)),
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('ดูกิจกรรมทั้งหมดในเซิร์ฟเวอร์')),

  async execute(client, interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'start') {
      if (!hasPermission(interaction.member, PermissionFlagsBits.ManageGuild)) {
        return replyEphemeral(interaction, errorEmbed('ต้องมีสิทธิ์ Manage Server ในการสร้างกิจกรรม'));
      }

      const prize = interaction.options.getString('prize', true);
      const durationRaw = interaction.options.getString('duration', true);
      const winners = interaction.options.getInteger('winners', true);
      const description = interaction.options.getString('description');
      const channel = interaction.options.getChannel('channel') ?? interaction.channel;

      const durationMs = parseDuration(durationRaw);
      if (!durationMs) {
        return replyEphemeral(
          interaction,
          errorEmbed('ระยะเวลาไม่ถูกต้อง ใช้รูปแบบเช่น `10m`, `2h`, `1d` (ขั้นต่ำ 5 วินาที)'),
        );
      }

      await interaction.deferReply({ ephemeral: true });
      try {
        const giveaway = await giveaways.createGiveaway(client, {
          guild: interaction.guild,
          channel,
          prize,
          description,
          winnerCount: winners,
          durationMs,
          host: interaction.user,
        });
        return interaction.editReply({
          embeds: [
            successEmbed(
              `สร้างกิจกรรม **${giveaway.prize}** ที่ ${channel} แล้ว\nสิ้นสุดใน ${formatDuration(durationMs)} • ผู้ชนะ ${winners} คน\nMessage ID: \`${giveaway.messageId}\``,
            ),
          ],
        });
      } catch (error) {
        console.error('[giveaway] start:', error);
        return interaction.editReply({ embeds: [errorEmbed(`สร้างกิจกรรมไม่สำเร็จ: ${error.message}`)] });
      }
    }

    if (!hasPermission(interaction.member, PermissionFlagsBits.ManageGuild)) {
      return replyEphemeral(interaction, errorEmbed('ต้องมีสิทธิ์ Manage Server'));
    }

    if (sub === 'end') {
      const messageId = interaction.options.getString('message_id', true).trim();
      await interaction.deferReply({ ephemeral: true });
      try {
        const giveaway = await giveaways.endGiveaway(client, interaction.guild.id, messageId);
        return interaction.editReply({
          embeds: [
            successEmbed(
              `จบกิจกรรม **${giveaway.prize}** แล้ว ผู้ชนะ: ${
                giveaway.winnerIds?.length ? giveaway.winnerIds.map((id) => `<@${id}>`).join(', ') : 'ไม่มีผู้เข้าร่วม'
              }`,
            ),
          ],
        });
      } catch (error) {
        return interaction.editReply({ embeds: [errorEmbed(error.message)] });
      }
    }

    if (sub === 'reroll') {
      const messageId = interaction.options.getString('message_id', true).trim();
      const winners = interaction.options.getInteger('winners');
      await interaction.deferReply({ ephemeral: true });
      try {
        const giveaway = await giveaways.rerollGiveaway(client, interaction.guild.id, messageId, winners);
        return interaction.editReply({
          embeds: [successEmbed(`รีโรลแล้ว ผู้ชนะคนใหม่: ${giveaway.winnerIds.map((id) => `<@${id}>`).join(', ')}`)],
        });
      } catch (error) {
        return interaction.editReply({ embeds: [errorEmbed(error.message)] });
      }
    }

    if (sub === 'list') {
      const all = Object.values(giveaways.listGuild(interaction.guild.id) || {});
      if (!all.length) return interaction.reply({ embeds: [errorEmbed('ยังไม่มีกิจกรรมในเซิร์ฟเวอร์นี้')], ephemeral: true });

      const embed = new EmbedBuilder()
        .setColor(config.colors.giveaway)
        .setTitle('🎁 กิจกรรมทั้งหมด')
        .setDescription(
          all
            .sort((a, b) => b.endsAt - a.endsAt)
            .slice(0, 15)
            .map(
              (giveaway) =>
                `• **${giveaway.prize}** — ${
                  giveaway.ended ? 'จบแล้ว' : `สิ้นสุด <t:${Math.floor(giveaway.endsAt / 1000)}:R>`
                } • ผู้เข้าร่วม ${(giveaway.entries || []).length} • [ข้อความ](https://discord.com/channels/${interaction.guild.id}/${giveaway.channelId}/${giveaway.messageId})\n\`${giveaway.messageId}\``,
            )
            .join('\n'),
        );
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    return replyEphemeral(interaction, errorEmbed('ไม่รู้จักคำสั่งย่อยนี้'));
  },
};

'use strict';

const { SlashCommandBuilder, ChannelType, PermissionFlagsBits } = require('discord.js');
const { locks } = require('../../utils/store');
const { errorEmbed, successEmbed, hasPermission, replyEphemeral } = require('../../utils/helpers');

const LOCK_PERMISSIONS = {
  SendMessages: false,
  SendMessagesInThreads: false,
  AddReactions: false,
  CreatePublicThreads: false,
  CreatePrivateThreads: false,
};

module.exports = {
  category: 'moderation',
  data: new SlashCommandBuilder()
    .setName('lock')
    .setDescription('ล็อกห้องไม่ให้สมาชิกทั่วไปพิมพ์ข้อความ')
    .addChannelOption((option) =>
      option
        .setName('channel')
        .setDescription('ห้องที่ต้องการล็อก (ค่าเริ่มต้น: ห้องปัจจุบัน)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum),
    )
    .addStringOption((option) => option.setName('reason').setDescription('เหตุผล').setMaxLength(300)),

  async execute(client, interaction) {
    if (!hasPermission(interaction.member, PermissionFlagsBits.ManageChannels)) {
      return replyEphemeral(interaction, errorEmbed('ต้องมีสิทธิ์ Manage Channels'));
    }

    const channel = interaction.options.getChannel('channel') ?? interaction.channel;
    const reason = interaction.options.getString('reason') ?? `ล็อกโดย ${interaction.user.tag}`;
    const everyone = interaction.guild.roles.everyone;

    if (!channel.permissionOverwrites) {
      return replyEphemeral(interaction, errorEmbed('ห้องนี้ไม่รองรับการตั้งสิทธิ์'));
    }

    try {
      const existing = channel.permissionOverwrites.cache.get(everyone.id);
      const previous = existing
        ? { allow: existing.allow.bitfield.toString(), deny: existing.deny.bitfield.toString() }
        : null;

      locks.set(channel.id, {
        guildId: interaction.guild.id,
        channelId: channel.id,
        previous,
        lockedAt: Date.now(),
        lockedBy: interaction.user.id,
        reason,
      });

      await channel.permissionOverwrites.edit(everyone, LOCK_PERMISSIONS, { reason });
      return interaction.reply({ embeds: [successEmbed(`ล็อกห้อง ${channel} แล้ว — สมาชิกทั่วไปพิมพ์ไม่ได้`)] });
    } catch (error) {
      console.error('[lock]', error);
      return replyEphemeral(interaction, errorEmbed(`ล็อกห้องไม่สำเร็จ: ${error.message}`));
    }
  },
};

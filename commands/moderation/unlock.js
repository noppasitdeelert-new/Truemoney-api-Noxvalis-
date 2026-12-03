'use strict';

const { SlashCommandBuilder, ChannelType, PermissionFlagsBits } = require('discord.js');
const { locks } = require('../../utils/store');
const { errorEmbed, successEmbed, hasPermission, replyEphemeral } = require('../../utils/helpers');

const RESET_PERMISSIONS = {
  SendMessages: null,
  SendMessagesInThreads: null,
  AddReactions: null,
  CreatePublicThreads: null,
  CreatePrivateThreads: null,
};

module.exports = {
  category: 'moderation',
  data: new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('ปลดล็อกห้อง คืนสิทธิ์ให้เหมือนก่อนถูกล็อก')
    .addChannelOption((option) =>
      option
        .setName('channel')
        .setDescription('ห้องที่ต้องการปลดล็อก (ค่าเริ่มต้น: ห้องปัจจุบัน)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum),
    ),

  async execute(client, interaction) {
    if (!hasPermission(interaction.member, PermissionFlagsBits.ManageChannels)) {
      return replyEphemeral(interaction, errorEmbed('ต้องมีสิทธิ์ Manage Channels'));
    }

    const channel = interaction.options.getChannel('channel') ?? interaction.channel;
    const everyone = interaction.guild.roles.everyone;
    const record = locks.raw(channel.id);

    try {
      if (record?.previous) {
        await channel.permissionOverwrites.edit(
          everyone,
          { allow: BigInt(record.previous.allow), deny: BigInt(record.previous.deny) },
          { reason: `ปลดล็อกโดย ${interaction.user.tag}` },
        );
      } else {
        await channel.permissionOverwrites.edit(everyone, RESET_PERMISSIONS, {
          reason: `ปลดล็อกโดย ${interaction.user.tag}`,
        });
      }

      locks.delete(channel.id);
      return interaction.reply({
        embeds: [
          successEmbed(
            `ปลดล็อกห้อง ${channel} แล้ว${record?.previous ? ' (คืนสิทธิ์เดิมก่อนถูกล็อก)' : ' (คืนสิทธิ์เป็นค่าเริ่มต้น)'}`,
          ),
        ],
      });
    } catch (error) {
      console.error('[unlock]', error);
      return replyEphemeral(interaction, errorEmbed(`ปลดล็อกไม่สำเร็จ: ${error.message}`));
    }
  },
};

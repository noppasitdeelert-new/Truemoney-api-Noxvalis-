'use strict';

const { SlashCommandBuilder, ChannelType, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const config = require('../../config');
const { guilds } = require('../../utils/store');
const { errorEmbed, successEmbed, hasPermission, replyEphemeral } = require('../../utils/helpers');

function honeypotTopic(count) {
  return `🍯 Honeypot — มีคนถูกเตะไปแล้ว ${count} คน`;
}

module.exports = {
  category: 'moderation',
  data: new SlashCommandBuilder()
    .setName('honeypot')
    .setDescription('ระบบห้องกับดัก (Kick ผู้ที่พิมพ์ในห้อง honeypot อัตโนมัติ)')
    .addSubcommand((sub) =>
      sub
        .setName('enable')
        .setDescription('เปิดระบบ Honeypot และกำหนดห้องกับดัก')
        .addChannelOption((option) =>
          option.setName('channel').setDescription('ห้องกับดัก').addChannelTypes(ChannelType.GuildText).setRequired(true),
        )
        .addChannelOption((option) =>
          option.setName('log_channel').setDescription('ห้องบันทึกการเตะ').addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) => sub.setName('disable').setDescription('ปิดระบบ Honeypot'))
    .addSubcommand((sub) => sub.setName('status').setDescription('ดูสถานะและยอดรวมคนที่ถูกเตะ'))
    .addSubcommand((sub) => sub.setName('reset').setDescription('รีเซ็ตยอดนับคนที่ถูกเตะเป็น 0')),

  async execute(client, interaction) {
    if (!hasPermission(interaction.member, PermissionFlagsBits.ManageGuild)) {
      return replyEphemeral(interaction, errorEmbed('ต้องมีสิทธิ์ Manage Server'));
    }

    const sub = interaction.options.getSubcommand();
    const settings = guilds.get(interaction.guild.id);
    const current = settings.honeypot;

    if (sub === 'enable') {
      const channel = interaction.options.getChannel('channel', true);
      const logChannel = interaction.options.getChannel('log_channel');

      if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.KickMembers)) {
        return replyEphemeral(interaction, errorEmbed('บอทไม่มีสิทธิ์ **Kick Members** กรุณาให้สิทธิ์ก่อน'));
      }

      guilds.update(interaction.guild.id, {
        honeypot: {
          enabled: true,
          channelId: channel.id,
          logChannelId: logChannel ? logChannel.id : current.logChannelId,
        },
      });

      // แสดงยอดรวมในห้อง honeypot ของตัวเอง
      await channel.setTopic(honeypotTopic(current.count || 0)).catch(() => {});

      return interaction.reply({
        embeds: [
          successEmbed(
            `เปิดระบบ Honeypot แล้ว\nห้องกับดัก: ${channel}\nยอดถูกเตะสะสม: ${current.count || 0} คน\nห้องบันทึก: ${
              logChannel ? logChannel : current.logChannelId ? `<#${current.logChannelId}>` : 'ไม่ได้ตั้ง'
            }`,
          ),
        ],
        ephemeral: true,
      });
    }

    if (sub === 'disable') {
      guilds.update(interaction.guild.id, { honeypot: { enabled: false } });
      return interaction.reply({ embeds: [successEmbed('ปิดระบบ Honeypot แล้ว (ยอดนับยังถูกเก็บไว้)')], ephemeral: true });
    }

    if (sub === 'reset') {
      guilds.update(interaction.guild.id, { honeypot: { count: 0 } });
      if (current.channelId) {
        const channel = interaction.guild.channels.cache.get(current.channelId);
        if (channel) await channel.setTopic(honeypotTopic(0)).catch(() => {});
      }
      return interaction.reply({ embeds: [successEmbed('รีเซ็ตยอดนับคนที่ถูกเตะเป็น 0 แล้ว')], ephemeral: true });
    }

    const embed = new EmbedBuilder()
      .setColor(config.colors.honeypot)
      .setTitle('🍯 สถานะระบบ Honeypot')
      .addFields(
        { name: 'สถานะ', value: current.enabled ? 'เปิดใช้งาน ✅' : 'ปิดใช้งาน ❌', inline: true },
        { name: 'ห้องกับดัก', value: current.channelId ? `<#${current.channelId}>` : 'ยังไม่ได้ตั้งค่า', inline: true },
        { name: 'ห้องบันทึก', value: current.logChannelId ? `<#${current.logChannelId}>` : 'ยังไม่ได้ตั้งค่า', inline: true },
        { name: 'ยอดรวมคนถูกเตะ', value: `${current.count || 0} คน`, inline: false },
      )
      .setFooter({ text: 'ยอดถูกบันทึกถาวรใน data/guilds.json' });

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};

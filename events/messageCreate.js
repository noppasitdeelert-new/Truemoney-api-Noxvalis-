'use strict';

const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const config = require('../config');
const { guilds } = require('../utils/store');
const { isOwner, formatDuration } = require('../utils/helpers');

module.exports = {
  name: 'messageCreate',

  async execute(client, message) {
    if (!message.guild || message.author?.bot || message.system) return;
    if (!message.member) return;

    const settings = guilds.get(message.guild.id).honeypot;
    if (!settings.enabled || !settings.channelId) return;
    if (message.channel.id !== settings.channelId) return;

    // Owner ข้ามระบบทั้งหมด
    if (isOwner(message.author.id)) return;
    // เจ้าของเซิร์ฟเวอร์ / ผู้ดูแลไม่ถูกเตะ (และเตะไม่ได้อยู่แล้ว)
    if (message.guild.ownerId === message.author.id) return;
    if (message.member.permissions.has(PermissionFlagsBits.Administrator)) return;

    if (!message.member.kickable) {
      console.warn(`[honeypot] เตะ ${message.author.tag} ไม่ได้ (ยศสูงกว่าบอท)`);
      return;
    }

    try {
      await message.member.kick('Honeypot: พิมพ์ข้อความในห้องกับดัก');
    } catch (error) {
      console.warn(`[honeypot] เตะ ${message.author.tag} ไม่สำเร็จ: ${error.message}`);
      return;
    }

    const count = (settings.count || 0) + 1;
    guilds.update(message.guild.id, { honeypot: { count } });

    // อัปเดตยอดรวมในห้อง Honeypot ของตัวเอง
    await message.channel.setTopic(`🍯 Honeypot — มีคนถูกเตะไปแล้ว ${count} คน`).catch(() => {});

    // ลบข้อความที่ทำให้ถูกเตะ (ถ้าลบได้)
    await message.delete().catch(() => {});

    if (settings.logChannelId) {
      const logChannel = message.guild.channels.cache.get(settings.logChannelId);
      if (logChannel?.isTextBased()) {
        await logChannel
          .send({
            embeds: [
              new EmbedBuilder()
                .setColor(config.colors.honeypot)
                .setTitle('🍯 Honeypot ทำงาน')
                .setDescription(`เตะผู้ใช้ออกจากเซิร์ฟเวอร์แล้ว`)
                .addFields(
                  { name: 'ผู้ใช้', value: `${message.author.tag} (\`${message.author.id}\`)`, inline: false },
                  { name: 'ห้อง', value: `<#${message.channel.id}>`, inline: true },
                  { name: 'ยอดรวมที่ถูกเตะ', value: `${count} คน`, inline: true },
                )
                .setTimestamp(),
            ],
          })
          .catch((error) => console.warn('[honeypot] ส่ง log ไม่สำเร็จ:', error.message));
      }
    }

    console.log(`[honeypot] เตะ ${message.author.tag} (${message.author.id}) — ยอดรวม ${count}`);
  },
};

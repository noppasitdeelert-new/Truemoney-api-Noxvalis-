'use strict';

const { SlashCommandBuilder, ChannelType, EmbedBuilder } = require('discord.js');
const config = require('../../config');
const { errorEmbed, successEmbed, requireBotOwner } = require('../../utils/helpers');

function normalizeColor(raw) {
  if (!raw) return config.colors.main;
  const cleaned = String(raw).replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  return parseInt(cleaned, 16);
}

module.exports = {
  category: 'moderation',
  data: new SlashCommandBuilder()
    .setName('announce')
    .setDescription('ส่งประกาศไปยังห้องที่เลือก (เฉพาะเจ้าของบอท)')
    .addChannelOption((option) =>
      option.setName('channel').setDescription('ห้องที่จะประกาศ').addChannelTypes(ChannelType.GuildText).setRequired(true),
    )
    .addStringOption((option) => option.setName('message').setDescription('ข้อความประกาศ').setRequired(true).setMaxLength(4000))
    .addStringOption((option) => option.setName('title').setDescription('หัวข้อ (ถ้าใส่จะส่งเป็น Embed)').setMaxLength(256))
    .addStringOption((option) => option.setName('color').setDescription('สี Embed เป็น hex เช่น #5865F2').setMaxLength(7))
    .addStringOption((option) => option.setName('image').setDescription('URL รูปภาพ (Embed)').setMaxLength(1000))
    .addStringOption((option) => option.setName('footer').setDescription('ข้อความท้าย (Embed)').setMaxLength(2048))
    .addBooleanOption((option) => option.setName('plain').setDescription('ส่งเป็นข้อความธรรมดา (ไม่ใช้ Embed)')),

  async execute(client, interaction) {
    if (!(await requireBotOwner(interaction))) return;

    const channel = interaction.options.getChannel('channel', true);
    const message = interaction.options.getString('message', true);
    const title = interaction.options.getString('title');
    const colorRaw = interaction.options.getString('color');
    const image = interaction.options.getString('image');
    const footer = interaction.options.getString('footer');
    const plain = interaction.options.getBoolean('plain') ?? false;

    const color = normalizeColor(colorRaw);
    if (colorRaw && color === null) {
      return interaction.reply({ embeds: [errorEmbed('สีไม่ถูกต้อง ใช้รูปแบบ hex เช่น `#5865F2`')], ephemeral: true });
    }

    if (!channel.isTextBased()) {
      return interaction.reply({ embeds: [errorEmbed('ห้องที่เลือกไม่รองรับการส่งข้อความ')], ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      if (plain && !title && !image && !footer) {
        await channel.send({ content: message });
        return interaction.editReply({ embeds: [successEmbed(`ส่งประกาศไปที่ ${channel} แล้ว`)] });
      }

      const embed = new EmbedBuilder().setColor(color ?? config.colors.main).setDescription(message);
      if (title) embed.setTitle(title);
      if (image && /^https?:\/\//.test(image)) embed.setImage(image);
      if (footer) embed.setFooter({ text: footer });
      else embed.setFooter({ text: `ประกาศโดย ${interaction.user.tag}` });
      embed.setTimestamp();

      await channel.send({ embeds: [embed] });
      return interaction.editReply({ embeds: [successEmbed(`ส่งประกาศไปที่ ${channel} แล้ว`)] });
    } catch (error) {
      console.error('[announce]', error);
      return interaction.editReply({ embeds: [errorEmbed(`ส่งประกาศไม่สำเร็จ: ${error.message}`)] });
    }
  },
};

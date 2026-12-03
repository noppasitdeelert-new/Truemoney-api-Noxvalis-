'use strict';

const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../../config');
const music = require('../../handlers/music');
const { errorEmbed } = require('../../utils/helpers');

module.exports = {
  category: 'music',
  data: new SlashCommandBuilder().setName('skip').setDescription('ข้ามเพลงที่กำลังเล่นอยู่'),

  async execute(client, interaction) {
    try {
      const skipped = music.skip(interaction.guild.id);
      const embed = new EmbedBuilder()
        .setColor(config.colors.music)
        .setDescription(skipped ? `⏭️ ข้ามเพลง **${skipped.title}** แล้ว` : '⏭️ ข้ามเพลงแล้ว');
      await interaction.reply({ embeds: [embed] });
    } catch (error) {
      await interaction.reply({ embeds: [errorEmbed(error.message)], ephemeral: true });
    }
  },
};

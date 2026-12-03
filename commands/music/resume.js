'use strict';

const { SlashCommandBuilder } = require('discord.js');
const music = require('../../handlers/music');
const { errorEmbed, successEmbed } = require('../../utils/helpers');

module.exports = {
  category: 'music',
  data: new SlashCommandBuilder().setName('resume').setDescription('เล่นเพลงต่อจากที่หยุดไว้'),

  async execute(client, interaction) {
    try {
      const song = music.resume(interaction.guild.id);
      await interaction.reply({ embeds: [successEmbed(`เล่นต่อ: **${song.title}**`)] });
    } catch (error) {
      await interaction.reply({ embeds: [errorEmbed(error.message)], ephemeral: true });
    }
  },
};

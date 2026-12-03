'use strict';

const { SlashCommandBuilder } = require('discord.js');
const music = require('../../handlers/music');
const { errorEmbed, successEmbed } = require('../../utils/helpers');

module.exports = {
  category: 'music',
  data: new SlashCommandBuilder().setName('pause').setDescription('หยุดเล่นเพลงชั่วคราว'),

  async execute(client, interaction) {
    try {
      const song = music.pause(interaction.guild.id);
      await interaction.reply({ embeds: [successEmbed(`หยุดชั่วคราว: **${song.title}**`)] });
    } catch (error) {
      await interaction.reply({ embeds: [errorEmbed(error.message)], ephemeral: true });
    }
  },
};

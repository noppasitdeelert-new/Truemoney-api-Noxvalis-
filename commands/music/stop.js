'use strict';

const { SlashCommandBuilder } = require('discord.js');
const music = require('../../handlers/music');
const { errorEmbed, successEmbed } = require('../../utils/helpers');

module.exports = {
  category: 'music',
  data: new SlashCommandBuilder().setName('stop').setDescription('หยุดเล่นเพลง ล้างคิว และออกจากห้องเสียง'),

  async execute(client, interaction) {
    try {
      music.stop(interaction.guild.id);
      await interaction.reply({ embeds: [successEmbed('หยุดเล่นเพลง ล้างคิว และออกจากห้องเสียงแล้ว')] });
    } catch (error) {
      await interaction.reply({ embeds: [errorEmbed(error.message)], ephemeral: true });
    }
  },
};

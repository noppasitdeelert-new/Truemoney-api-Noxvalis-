'use strict';

const { SlashCommandBuilder } = require('discord.js');
const music = require('../../handlers/music');
const { errorEmbed } = require('../../utils/helpers');

module.exports = {
  category: 'music',
  data: new SlashCommandBuilder().setName('queue').setDescription('ดูคิวเพลงทั้งหมดในเซิร์ฟเวอร์'),

  async execute(client, interaction) {
    const queue = music.getQueue(interaction.guild.id);
    if (!queue) {
      return interaction.reply({ embeds: [errorEmbed('ยังไม่มีคิวเพลงในเซิร์ฟเวอร์นี้')], ephemeral: true });
    }
    await interaction.reply({ embeds: [music.buildQueueEmbed(queue)] });
  },
};

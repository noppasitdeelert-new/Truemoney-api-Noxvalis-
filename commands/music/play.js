'use strict';

const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../../config');
const music = require('../../handlers/music');
const { errorEmbed, formatSeconds } = require('../../utils/helpers');

module.exports = {
  category: 'music',
  data: new SlashCommandBuilder()
    .setName('play')
    .setDescription('เล่นเพลงจาก YouTube หรือค้นหาชื่อเพลง')
    .addStringOption((option) =>
      option.setName('query').setDescription('ชื่อเพลง หรือลิงก์ YouTube').setRequired(true).setMaxLength(500),
    ),

  async execute(client, interaction) {
    const voiceChannel = interaction.member?.voice?.channel;
    if (!voiceChannel) {
      return interaction.reply({ embeds: [errorEmbed('คุณต้องเข้าห้องเสียงก่อนใช้คำสั่งนี้')], ephemeral: true });
    }

    const permissions = voiceChannel.permissionsFor(interaction.guild.members.me);
    if (!permissions?.has('Connect') || !permissions?.has('Speak')) {
      return interaction.reply({ embeds: [errorEmbed('บอทไม่มีสิทธิ์เข้าหรือพูดในห้องเสียงนี้')], ephemeral: true });
    }

    await interaction.deferReply();
    const query = interaction.options.getString('query', true);

    try {
      const { songs, queue, started } = await music.enqueue(
        client,
        interaction.guild,
        voiceChannel,
        interaction.channel,
        query,
        interaction.user.id,
      );

      const embed = new EmbedBuilder()
        .setColor(config.colors.music)
        .setDescription(
          started
            ? `🎶 เริ่มเล่น **${songs[0].title}** \`${formatSeconds(songs[0].duration)}\``
            : songs.length > 1
              ? `➕ เพิ่มเพลง **${songs.length}** เพลงจาก playlist เข้าคิว (คิวทั้งหมด ${queue.songs.length} เพลง)`
              : `➕ เพิ่ม **${songs[0].title}** \`${formatSeconds(songs[0].duration)}\` เข้าคิว (ตำแหน่งที่ ${queue.songs.length})`,
        );

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error('[play]', error);
      await interaction.editReply({ embeds: [errorEmbed(`เล่นเพลงไม่สำเร็จ: ${error.message}`)] });
    }
  },
};

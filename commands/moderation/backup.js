'use strict';

const fs = require('fs');
const path = require('path');
const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder, PermissionFlagsBits } = require('discord.js');
const config = require('../../config');
const backups = require('../../handlers/backups');
const { errorEmbed, successEmbed, requireGuildOwner, replyEphemeral, isOwner, discordTimestamp } = require('../../utils/helpers');

module.exports = {
  category: 'moderation',
  data: new SlashCommandBuilder()
    .setName('backup')
    .setDescription('สำรองและกู้คืนโครงสร้างเซิร์ฟเวอร์ (เจ้าของเซิร์ฟเวอร์/เจ้าของบอท)')
    .addSubcommand((sub) => sub.setName('create').setDescription('สำรองโครงสร้างเซิร์ฟเวอร์เป็นไฟล์ JSON'))
    .addSubcommand((sub) => sub.setName('list').setDescription('ดูรายการ Backup ทั้งหมดของเซิร์ฟเวอร์นี้'))
    .addSubcommand((sub) =>
      sub
        .setName('info')
        .setDescription('ดูรายละเอียดของ Backup')
        .addStringOption((option) => option.setName('backup_id').setDescription('Backup ID').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('restore')
        .setDescription('กู้คืนโครงสร้างเซิร์ฟเวอร์จาก Backup')
        .addStringOption((option) => option.setName('backup_id').setDescription('Backup ID').setRequired(true))
        .addBooleanOption((option) =>
          option.setName('wipe').setDescription('ลบห้องที่ไม่มีใน Backup ด้วย (ระวัง! ข้อมูลหาย)'),
        ),
    ),

  async execute(client, interaction) {
    if (!(await requireGuildOwner(interaction))) return;

    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;

    if (sub === 'create') {
      await interaction.deferReply();
      try {
        const result = await backups.createBackup(guild, interaction.user);
        const attachment = new AttachmentBuilder(fs.readFileSync(result.file), {
          name: `${guild.id}-${result.backupId}.json`,
          description: 'Server backup JSON',
        });

        const embed = new EmbedBuilder()
          .setColor(config.colors.backup)
          .setTitle('💾 สำรองข้อมูลเซิร์ฟเวอร์สำเร็จ')
          .addFields(
            { name: 'Backup ID', value: `\`${result.backupId}\``, inline: true },
            { name: 'ยศ', value: `${result.roleCount} ยศ`, inline: true },
            { name: 'ห้อง/หมวดหมู่', value: `${result.channelCount} รายการ`, inline: true },
            { name: 'ไฟล์ที่บันทึก', value: `\`${path.relative(process.cwd(), result.file)}\``, inline: false },
          )
          .setFooter({ text: `กู้คืนด้วย /backup restore backup_id:${result.backupId}` })
          .setTimestamp();

        return interaction.editReply({ embeds: [embed], files: [attachment] });
      } catch (error) {
        console.error('[backup] create:', error);
        return interaction.editReply({ embeds: [errorEmbed(`สำรองไม่สำเร็จ: ${error.message}`)] });
      }
    }

    if (sub === 'list') {
      const list = backups.getBackups(guild.id);
      if (!list.length) {
        return interaction.reply({ embeds: [errorEmbed('ยังไม่มี Backup ของเซิร์ฟเวอร์นี้')], ephemeral: true });
      }
      const embed = new EmbedBuilder()
        .setColor(config.colors.backup)
        .setTitle('📁 รายการ Backup')
        .setDescription(
          list
            .slice(0, 20)
            .map(
              (item, index) =>
                `${index + 1}. \`${item.backupId}\` — ${discordTimestamp(item.createdAt, 'f')} โดย ${
                  item.createdBy?.tag || item.createdBy?.id || 'ไม่ทราบ'
                }`,
            )
            .join('\n'),
        )
        .setFooter({ text: `ทั้งหมด ${list.length} รายการ • เก็บใน data/backups/${guild.id}/` });
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (sub === 'info') {
      const backupId = interaction.options.getString('backup_id', true).trim();
      const backup = backups.getBackup(guild.id, backupId);
      if (!backup) return interaction.reply({ embeds: [errorEmbed('ไม่พบ Backup นี้')], ephemeral: true });

      const embed = new EmbedBuilder()
        .setColor(config.colors.backup)
        .setTitle(`ℹ️ Backup ${backup.backupId}`)
        .addFields(
          { name: 'เซิร์ฟเวอร์', value: backup.guildName || guild.name, inline: true },
          { name: 'สร้างเมื่อ', value: discordTimestamp(backup.createdAt, 'f'), inline: true },
          { name: 'สร้างโดย', value: backup.createdBy?.tag || backup.createdBy?.id || 'ไม่ทราบ', inline: true },
          { name: 'ยศ', value: `${(backup.roles || []).length}`, inline: true },
          { name: 'ห้อง', value: `${(backup.channels || []).length}`, inline: true },
          {
            name: 'ตั้งค่าระบบ',
            value: backup.settings ? 'มี (verify / ticket / honeypot / oauth)' : 'ไม่มี',
            inline: true,
          },
        );
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (sub === 'restore') {
      const backupId = interaction.options.getString('backup_id', true).trim();
      const wipe = interaction.options.getBoolean('wipe') ?? false;
      const backup = backups.getBackup(guild.id, backupId);
      if (!backup) return interaction.reply({ embeds: [errorEmbed('ไม่พบ Backup นี้')], ephemeral: true });

      if (!guild.members.me.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return replyEphemeral(interaction, errorEmbed('บอทต้องมีสิทธิ์ Manage Channels / Manage Roles'));
      }

      await interaction.deferReply();
      try {
        const report = await backups.restoreBackup(guild, backup, { wipe });

        const embed = new EmbedBuilder()
          .setColor(config.colors.backup)
          .setTitle('♻️ กู้คืนโครงสร้างเซิร์ฟเวอร์สำเร็จ')
          .addFields(
            { name: 'ยศที่สร้างใหม่', value: `${report.rolesCreated}`, inline: true },
            { name: 'ยศที่อัปเดต', value: `${report.rolesUpdated}`, inline: true },
            { name: 'ห้องที่สร้างใหม่', value: `${report.channelsCreated}`, inline: true },
            { name: 'ห้องที่อัปเดต', value: `${report.channelsUpdated}`, inline: true },
            { name: 'ห้องที่ลบ (wipe)', value: `${report.channelsDeleted}`, inline: true },
            { name: 'สิทธิ์ที่ตั้งใหม่', value: `${report.overwritesApplied}`, inline: true },
            { name: 'กู้คืนการตั้งค่าระบบ', value: report.settingsRestored ? 'สำเร็จ ✅' : 'ไม่ได้ทำ', inline: false },
          )
          .setFooter({
            text: report.errors.length ? `มีข้อผิดพลาด ${report.errors.length} รายการ (ดูใน log)` : 'ไม่มีข้อผิดพลาด',
          })
          .setTimestamp();

        if (report.errors.length) console.warn('[backup] restore errors:', report.errors);

        return interaction.editReply({ embeds: [embed] });
      } catch (error) {
        console.error('[backup] restore:', error);
        return interaction.editReply({ embeds: [errorEmbed(`กู้คืนไม่สำเร็จ: ${error.message}`)] });
      }
    }

    return replyEphemeral(interaction, errorEmbed('ไม่รู้จักคำสั่งย่อยนี้'));
  },

  isOwner,
};

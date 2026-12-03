'use strict';

const {
  SlashCommandBuilder,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} = require('discord.js');
const config = require('../../config');
const { guilds } = require('../../utils/store');
const {
  errorEmbed,
  successEmbed,
  canManageRole,
  isOwner,
  replyEphemeral,
  hasPermission,
} = require('../../utils/helpers');

const parseRoleIds = (raw) =>
  String(raw || '')
    .split(/[\s,]+/)
    .map((value) => value.replace(/[<@&>]/g, '').trim())
    .filter(Boolean);

function panelPayload(roleIds) {
  const embed = new EmbedBuilder()
    .setColor(config.colors.success)
    .setTitle('✅ ยืนยันตัวตน')
    .setDescription(
      [
        'กดปุ่มด้านล่างเพื่อยืนยันตัวตนและรับยศ',
        '',
        roleIds.length ? `ยศที่จะได้รับ: ${roleIds.map((id) => `<@&${id}>`).join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .setFooter({ text: 'หากกดแล้วไม่ได้รับยศ กรุณาแจ้งผู้ดูแลเซิร์ฟเวอร์' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('verify:claim').setLabel('ยืนยันตัวตน').setEmoji('✅').setStyle(ButtonStyle.Success),
  );

  return { embeds: [embed], components: [row] };
}

module.exports = {
  category: 'verify',
  data: new SlashCommandBuilder()
    .setName('verify')
    .setDescription('ระบบยืนยันตัวตนและมอบยศ (แบบมีปุ่ม / แบบไม่ต้องกดปุ่ม)')
    .addSubcommand((sub) =>
      sub
        .setName('setup')
        .setDescription('ตั้งค่ายศสำหรับปุ่มยืนยันตัวตน และส่งแผงปุ่ม (แบบมีปุ่ม)')
        .addStringOption((option) =>
          option
            .setName('roles')
            .setDescription('Role ID ที่จะมอบเมื่อกดยืนยัน (คั่นด้วย , ได้หลายยศ)')
            .setRequired(true),
        )
        .addChannelOption((option) =>
          option
            .setName('channel')
            .setDescription('ห้องที่จะส่งแผงยืนยัน (ค่าเริ่มต้น: ห้องปัจจุบัน)')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('auto')
        .setDescription('ตั้งยศมอบอัตโนมัติแบบไม่ต้องกดปุ่ม')
        .addRoleOption((option) => option.setName('role').setDescription('ยศที่จะมอบอัตโนมัติ').setRequired(true))
        .addBooleanOption((option) =>
          option.setName('on_join').setDescription('มอบให้อัตโนมัติทันทีเมื่อสมาชิกเข้าเซิร์ฟเวอร์หรือไม่'),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('grantall').setDescription('มอบยศอัตโนมัติให้สมาชิกทุกคนที่ยังไม่มียศนี้'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('panel')
        .setDescription('ส่งแผงปุ่มยืนยันตัวตนซ้ำ')
        .addChannelOption((option) =>
          option.setName('channel').setDescription('ห้องที่จะส่ง').addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) => sub.setName('status').setDescription('ดูการตั้งค่าระบบยืนยันตัวตน'))
    .addSubcommand((sub) => sub.setName('reset').setDescription('ล้างการตั้งค่าระบบยืนยันตัวตน')),

  async execute(client, interaction) {
    const sub = interaction.options.getSubcommand();
    const settings = guilds.get(interaction.guild.id);

    /* ------------------------- status ------------------------- */
    if (sub === 'status') {
      const embed = new EmbedBuilder()
        .setColor(config.colors.main)
        .setTitle('การตั้งค่าระบบยืนยันตัวตน')
        .addFields(
          {
            name: 'แบบมีปุ่ม (Verify)',
            value: settings.verify.roleIds.length
              ? settings.verify.roleIds.map((id) => `<@&${id}>`).join(', ')
              : 'ยังไม่ได้ตั้งค่า',
          },
          {
            name: 'แบบไม่ต้องกดปุ่ม (Auto Role)',
            value: settings.verify.autoRoleId
              ? `<@&${settings.verify.autoRoleId}> — ${settings.verify.autoOnJoin ? 'มอบเมื่อเข้าเซิร์ฟเวอร์' : 'มอบด้วยคำสั่ง /verify grantall เท่านั้น'}`
              : 'ยังไม่ได้ตั้งค่า',
          },
          {
            name: 'ห้องแผงยืนยัน',
            value: settings.verify.panelChannelId ? `<#${settings.verify.panelChannelId}>` : 'ยังไม่ได้ตั้งค่า',
          },
        );
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    /* ------------------------- reset ------------------------- */
    if (sub === 'reset') {
      if (!hasPermission(interaction.member, PermissionFlagsBits.ManageGuild)) {
        return replyEphemeral(interaction, errorEmbed('ต้องมีสิทธิ์ Manage Server'));
      }
      guilds.update(interaction.guild.id, {
        verify: { roleIds: [], autoRoleId: null, autoOnJoin: false, panelChannelId: null },
      });
      return interaction.reply({ embeds: [successEmbed('ล้างการตั้งค่าระบบยืนยันตัวตนแล้ว')] });
    }

    // คำสั่งที่เหลือต้องมีสิทธิ์ Manage Server (Owner ข้าม)
    if (!hasPermission(interaction.member, PermissionFlagsBits.ManageGuild)) {
      return replyEphemeral(interaction, errorEmbed('ต้องมีสิทธิ์ Manage Server ในการตั้งค่าระบบ'));
    }

    if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return replyEphemeral(
        interaction,
        errorEmbed('บอทไม่มีสิทธิ์ **Manage Roles** กรุณาให้สิทธิ์บอทและเลื่อนยศบอทขึ้นสูงกว่ายศที่จะมอบ'),
      );
    }

    /* ------------------------- setup ------------------------- */
    if (sub === 'setup') {
      const roleIds = parseRoleIds(interaction.options.getString('roles', true));
      if (!roleIds.length) return replyEphemeral(interaction, errorEmbed('กรุณาระบุ Role ID อย่างน้อย 1 ยศ'));

      const invalid = roleIds.filter((roleId) => !canManageRole(interaction.guild, roleId).ok);
      if (invalid.length) {
        return replyEphemeral(
          interaction,
          errorEmbed(`ยศเหล่านี้ไม่สามารถมอบได้: ${invalid.map((id) => `<@&${id}>`).join(', ')}\nตรวจสอบว่ายศบอทอยู่สูงกว่ายศเหล่านี้`),
        );
      }

      const targetChannel =
        interaction.options.getChannel('channel') ?? interaction.channel;

      await interaction.deferReply({ ephemeral: true });
      const message = await targetChannel.send(panelPayload(roleIds));

      guilds.update(interaction.guild.id, {
        verify: { roleIds, panelChannelId: targetChannel.id, panelMessageId: message.id },
      });

      return interaction.editReply({
        embeds: [successEmbed(`ตั้งค่าและส่งแผงยืนยันตัวตนที่ ${targetChannel} แล้ว (${roleIds.length} ยศ)`)],
      });
    }

    /* -------------------------- auto -------------------------- */
    if (sub === 'auto') {
      const role = interaction.options.getRole('role', true);
      const onJoin = interaction.options.getBoolean('on_join') ?? false;

      const check = canManageRole(interaction.guild, role.id);
      if (!check.ok) return replyEphemeral(interaction, errorEmbed(check.reason));

      guilds.update(interaction.guild.id, { verify: { autoRoleId: role.id, autoOnJoin: onJoin } });
      return interaction.reply({
        embeds: [
          successEmbed(
            `ตั้งยศอัตโนมัติเป็น ${role} แล้ว${onJoin ? ' (มอบทันทีเมื่อสมาชิกเข้าเซิร์ฟเวอร์)' : ' (ใช้ /verify grantall เพื่อมอบให้ทุกคน)'}`,
          ),
        ],
        ephemeral: true,
      });
    }

    /* ------------------------ grantall ------------------------ */
    if (sub === 'grantall') {
      const roleId = guilds.get(interaction.guild.id).verify.autoRoleId;
      if (!roleId) return replyEphemeral(interaction, errorEmbed('ยังไม่ได้ตั้งยศอัตโนมัติ ใช้ /verify auto ก่อน'));

      const check = canManageRole(interaction.guild, roleId);
      if (!check.ok) return replyEphemeral(interaction, errorEmbed(check.reason));

      await interaction.deferReply({ ephemeral: true });
      const members = await interaction.guild.members.fetch();
      let added = 0;
      let failed = 0;
      for (const member of members.values()) {
        if (member.user.bot || member.roles.cache.has(roleId)) continue;
        try {
          await member.roles.add(roleId, `Auto role โดย ${interaction.user.tag}`);
          added += 1;
        } catch {
          failed += 1;
        }
      }
      return interaction.editReply({
        embeds: [successEmbed(`มอบยศอัตโนมัติให้สมาชิก ${added} คน${failed ? ` (ล้มเหลว ${failed} คน)` : ''}`)],
      });
    }

    /* ------------------------- panel ------------------------- */
    if (sub === 'panel') {
      const roleIds = guilds.get(interaction.guild.id).verify.roleIds;
      if (!roleIds.length) {
        return replyEphemeral(interaction, errorEmbed('ยังไม่ได้ตั้งค่ายศยืนยันตัวตน ใช้ /verify setup ก่อน'));
      }
      const targetChannel = interaction.options.getChannel('channel') ?? interaction.channel;
      await interaction.deferReply({ ephemeral: true });
      const message = await targetChannel.send(panelPayload(roleIds));
      guilds.update(interaction.guild.id, { verify: { panelChannelId: targetChannel.id, panelMessageId: message.id } });
      return interaction.editReply({ embeds: [successEmbed(`ส่งแผงยืนยันตัวตนไปที่ ${targetChannel} แล้ว`)] });
    }

    return replyEphemeral(interaction, errorEmbed('ไม่รู้จักคำสั่งย่อยนี้'));
  },

  /* --------------------- ปุ่มยืนยันตัวตน --------------------- */
  async handleVerifyButton(client, interaction) {
    const settings = guilds.get(interaction.guild.id);
    const roleIds = settings.verify.roleIds;

    if (!roleIds.length) {
      return interaction.reply({ embeds: [errorEmbed('ยังไม่ได้ตั้งค่ายศยืนยันตัวตน กรุณาแจ้งผู้ดูแล')], ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const added = [];
    const failed = [];
    for (const roleId of roleIds) {
      if (interaction.member.roles.cache.has(roleId)) continue;
      try {
        await interaction.member.roles.add(roleId, 'ยืนยันตัวตนด้วยปุ่ม');
        added.push(roleId);
      } catch (error) {
        failed.push(roleId);
        console.warn(`[verify] มอบยศ ${roleId} ไม่สำเร็จ: ${error.message}`);
      }
    }

    if (!added.length && !failed.length) {
      return interaction.editReply({ embeds: [errorEmbed('คุณมียศทั้งหมดนี้อยู่แล้ว')] });
    }

    const embed = new EmbedBuilder()
      .setColor(failed.length ? config.colors.warn : config.colors.success)
      .setTitle('✅ ยืนยันตัวตนสำเร็จ')
      .setDescription(
        [
          added.length ? `ได้รับยศ: ${added.map((id) => `<@&${id}>`).join(', ')}` : 'ไม่มียศใหม่ที่ต้องมอบ',
          failed.length ? `มอบยศไม่สำเร็จ: ${failed.map((id) => `<@&${id}>`).join(', ')} (แจ้งผู้ดูแล)` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      );

    return interaction.editReply({ embeds: [embed] });
  },

  isOwner,
};

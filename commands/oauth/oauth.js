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
const { guilds, oauthTokens } = require('../../utils/store');
const { errorEmbed, successEmbed, canManageRole, hasPermission, replyEphemeral } = require('../../utils/helpers');

const parseIds = (raw) =>
  String(raw || '')
    .split(/[\s,]+/)
    .map((value) => value.replace(/[<@&>]/g, '').trim())
    .filter(Boolean);

function publicBaseUrl() {
  const base = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT || 3000}`;
  return base.replace(/\/+$/, '');
}

module.exports = {
  category: 'oauth',
  data: new SlashCommandBuilder()
    .setName('oauth')
    .setDescription('ระบบยืนยันตัวตนผ่าน OAuth2 (บันทึก token ถาวร + มอบยศอัตโนมัติ)')
    .addSubcommand((sub) =>
      sub
        .setName('config')
        .setDescription('ตั้งค่า OAuth2 ของเซิร์ฟเวอร์นี้')
        .addStringOption((option) => option.setName('client_id').setDescription('Discord Application Client ID').setRequired(true))
        .addStringOption((option) =>
          option.setName('redirect_uri').setDescription('Redirect URI เช่น https://your-app.onrender.com/oauth/callback').setRequired(true),
        )
        .addStringOption((option) =>
          option.setName('roles').setDescription('Role ID ที่จะมอบหลังยืนยันสำเร็จ (คั่นด้วย , ได้หลายยศ)'),
        )
        .addChannelOption((option) =>
          option.setName('log_channel').setDescription('ห้องสำหรับบันทึกการยืนยัน').addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('panel')
        .setDescription('ส่งแผงลิงก์ยืนยันตัวตนผ่าน OAuth2')
        .addChannelOption((option) =>
          option.setName('channel').setDescription('ห้องที่จะส่งแผง (ค่าเริ่มต้น: ห้องปัจจุบัน)').addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) => sub.setName('status').setDescription('ดูสถานะการตั้งค่า OAuth2 และจำนวนผู้ยืนยันแล้ว'))
    .addSubcommand((sub) => sub.setName('list').setDescription('ดูรายชื่อผู้ที่ยืนยันตัวตนแล้ว (สูงสุด 20 คน)')),

  async execute(client, interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const settings = guilds.get(guildId);

    if (sub === 'status') {
      const tokens = oauthTokens.get(guildId);
      const count = Object.keys(tokens || {}).length;
      const embed = new EmbedBuilder()
        .setColor(config.colors.oauth)
        .setTitle('สถานะระบบ OAuth2')
        .addFields(
          { name: 'Client ID', value: settings.oauth.clientId ? `\`${settings.oauth.clientId}\`` : 'ยังไม่ได้ตั้งค่า', inline: false },
          { name: 'Redirect URI', value: settings.oauth.redirectUri || 'ยังไม่ได้ตั้งค่า', inline: false },
          {
            name: 'Client Secret',
            value: process.env.OAUTH_CLIENT_SECRET ? 'ตั้งค่าใน environment แล้ว ✅' : 'ยังไม่ได้ตั้งค่า ❌ (ใส่ OAUTH_CLIENT_SECRET)',
            inline: false,
          },
          {
            name: 'ยศที่จะมอบ',
            value: settings.oauth.roleIds.length ? settings.oauth.roleIds.map((id) => `<@&${id}>`).join(', ') : 'ยังไม่ได้ตั้งค่า',
            inline: false,
          },
          { name: 'ผู้ยืนยันแล้ว', value: `${count} คน (บันทึกใน data/oauth.json)`, inline: false },
          { name: 'ลิงก์ยืนยัน', value: `${publicBaseUrl()}/oauth/login?g=${guildId}`, inline: false },
        );
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (!hasPermission(interaction.member, PermissionFlagsBits.ManageGuild)) {
      return replyEphemeral(interaction, errorEmbed('ต้องมีสิทธิ์ Manage Server'));
    }

    if (sub === 'config') {
      const clientId = interaction.options.getString('client_id', true).trim();
      const redirectUri = interaction.options.getString('redirect_uri', true).trim();
      const rolesRaw = interaction.options.getString('roles');
      const logChannel = interaction.options.getChannel('log_channel');

      if (!/^\d{17,20}$/.test(clientId)) {
        return replyEphemeral(interaction, errorEmbed('Client ID ไม่ถูกต้อง (ต้องเป็นตัวเลข 17-20 หลัก)'));
      }
      if (!/^https?:\/\/.+\/oauth\/callback$/.test(redirectUri)) {
        return replyEphemeral(
          interaction,
          errorEmbed('Redirect URI ต้องลงท้ายด้วย `/oauth/callback` เช่น `https://your-app.onrender.com/oauth/callback`'),
        );
      }

      const roleIds = rolesRaw ? parseIds(rolesRaw) : settings.oauth.roleIds;
      for (const roleId of roleIds) {
        const check = canManageRole(interaction.guild, roleId);
        if (!check.ok) return replyEphemeral(interaction, errorEmbed(`${check.reason} (<@&${roleId}>)`));
      }

      guilds.update(guildId, {
        oauth: {
          clientId,
          redirectUri,
          roleIds,
          logChannelId: logChannel ? logChannel.id : settings.oauth.logChannelId,
        },
      });

      return interaction.reply({
        embeds: [
          successEmbed(
            [
              'บันทึกการตั้งค่า OAuth2 แล้ว',
              `Client ID: \`${clientId}\``,
              `Redirect URI: ${redirectUri}`,
              roleIds.length ? `ยศ: ${roleIds.map((id) => `<@&${id}>`).join(', ')}` : 'ยศ: ยังไม่ได้ตั้งค่า',
              '',
              '⚠️ อย่าลืมตั้งค่า **OAUTH_CLIENT_SECRET** ใน environment ของบอท (ไม่รับผ่านคำสั่งเพื่อความปลอดภัย)',
            ].join('\n'),
          ),
        ],
        ephemeral: true,
      });
    }

    if (sub === 'panel') {
      if (!settings.oauth.clientId || !settings.oauth.redirectUri) {
        return replyEphemeral(interaction, errorEmbed('กรุณาตั้งค่า OAuth2 ด้วย /oauth config ก่อน'));
      }
      const targetChannel = interaction.options.getChannel('channel') ?? interaction.channel;
      const url = `${publicBaseUrl()}/oauth/login?g=${guildId}`;

      const embed = new EmbedBuilder()
        .setColor(config.colors.oauth)
        .setTitle('🔐 ยืนยันตัวตนด้วย Discord OAuth2')
        .setDescription(
          [
            'กดปุ่มด้านล่างเพื่อเข้าสู่ระบบด้วยบัญชี Discord ของคุณ',
            'ระบบจะทำการยืนยันตัวตนและมอบยศให้อัตโนมัติ',
            '',
            'ข้อมูลการยืนยันจะถูกบันทึกไว้อย่างปลอดภัยสำหรับการกู้คืนเซิร์ฟเวอร์',
          ].join('\n'),
        );

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('ยืนยันตัวตนด้วย OAuth2').setStyle(ButtonStyle.Link).setURL(url),
      );

      await targetChannel.send({ embeds: [embed], components: [row] });
      guilds.update(guildId, { oauth: { panelChannelId: targetChannel.id } });
      return interaction.reply({ embeds: [successEmbed(`ส่งแผงยืนยันตัวตนไปที่ ${targetChannel} แล้ว`)], ephemeral: true });
    }

    if (sub === 'list') {
      const tokens = oauthTokens.get(guildId) || {};
      const entries = Object.values(tokens).slice(0, 20);
      if (!entries.length) return interaction.reply({ embeds: [errorEmbed('ยังไม่มีผู้ยืนยันตัวตน')], ephemeral: true });

      const embed = new EmbedBuilder()
        .setColor(config.colors.oauth)
        .setTitle('รายชื่อผู้ยืนยันตัวตนแล้ว')
        .setDescription(
          entries
            .map(
              (entry, index) =>
                `${index + 1}. <@${entry.userId}> (\`${entry.userId}\`) — <t:${Math.floor((entry.verifiedAt || 0) / 1000)}:R>`,
            )
            .join('\n'),
        )
        .setFooter({ text: `ทั้งหมด ${Object.keys(tokens).length} คน` });
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    return replyEphemeral(interaction, errorEmbed('ไม่รู้จักคำสั่งย่อยนี้'));
  },
};

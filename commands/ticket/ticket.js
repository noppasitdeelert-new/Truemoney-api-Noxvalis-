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
const { guilds, tickets } = require('../../utils/store');
const { errorEmbed, successEmbed, hasPermission, replyEphemeral, isOwner } = require('../../utils/helpers');

const parseIds = (raw) =>
  String(raw || '')
    .split(/[\s,]+/)
    .map((value) => value.replace(/[<@&>]/g, '').trim())
    .filter(Boolean);

function isSupport(interaction) {
  if (isOwner(interaction.user.id)) return true;
  if (interaction.guild.ownerId === interaction.user.id) return true;
  if (interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)) return true;
  const supportRoleIds = guilds.get(interaction.guild.id).ticket.supportRoleIds;
  return supportRoleIds.some((roleId) => interaction.member.roles.cache.has(roleId));
}

function panelPayload() {
  const embed = new EmbedBuilder()
    .setColor(config.colors.ticket)
    .setTitle('🎫 ระบบ Ticket')
    .setDescription('กดปุ่มด้านล่างเพื่อเปิด Ticket คุยกับทีม Support\nทีมงานจะเห็น Ticket ของคุณทันที');
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:create')
      .setLabel('เปิด Ticket')
      .setEmoji('🎫')
      .setStyle(ButtonStyle.Primary),
  );
  return { embeds: [embed], components: [row] };
}

function closeRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:close')
      .setLabel('ปิด / ลบ Ticket')
      .setEmoji('🔒')
      .setStyle(ButtonStyle.Danger),
  );
}

module.exports = {
  category: 'ticket',
  data: new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('ระบบ Ticket (ตั้งค่า / แผงเปิด Ticket / ปิด Ticket)')
    .addSubcommand((sub) =>
      sub
        .setName('setup')
        .setDescription('ตั้งค่าระบบ Ticket (หมวดหมู่ + ยศ Support มากกว่า 1 ยศ)')
        .addChannelOption((option) =>
          option
            .setName('category')
            .setDescription('หมวดหมู่ที่จะสร้างห้อง Ticket')
            .addChannelTypes(ChannelType.GuildCategory)
            .setRequired(true),
        )
        .addStringOption((option) =>
          option
            .setName('support_roles')
            .setDescription('Role ID ของทีม Support (คั่นด้วย , ได้หลายยศ)')
            .setRequired(true),
        )
        .addChannelOption((option) =>
          option.setName('log_channel').setDescription('ห้องบันทึกการปิด Ticket').addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('panel')
        .setDescription('ส่งแผงเปิด Ticket')
        .addChannelOption((option) =>
          option.setName('channel').setDescription('ห้องที่จะส่งแผง').addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) => sub.setName('close').setDescription('ปิดและลบ Ticket นี้'))
    .addSubcommand((sub) =>
      sub
        .setName('add')
        .setDescription('เพิ่มสมาชิกเข้า Ticket นี้')
        .addUserOption((option) => option.setName('user').setDescription('ผู้ใช้ที่ต้องการเพิ่ม').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('เอา สมาชิกออกจาก Ticket นี้')
        .addUserOption((option) => option.setName('user').setDescription('ผู้ใช้ที่ต้องการเอา').setRequired(true)),
    )
    .addSubcommand((sub) => sub.setName('status').setDescription('ดูการตั้งค่าระบบ Ticket')),

  async execute(client, interaction) {
    const sub = interaction.options.getSubcommand();
    const settings = guilds.get(interaction.guild.id);

    if (sub === 'status') {
      const embed = new EmbedBuilder()
        .setColor(config.colors.ticket)
        .setTitle('การตั้งค่าระบบ Ticket')
        .addFields(
          {
            name: 'หมวดหมู่',
            value: settings.ticket.categoryId ? `<#${settings.ticket.categoryId}>` : 'ยังไม่ได้ตั้งค่า',
          },
          {
            name: 'ยศ Support',
            value: settings.ticket.supportRoleIds.length
              ? settings.ticket.supportRoleIds.map((id) => `<@&${id}>`).join(', ')
              : 'ยังไม่ได้ตั้งค่า',
          },
          {
            name: 'ห้องบันทึก',
            value: settings.ticket.logChannelId ? `<#${settings.ticket.logChannelId}>` : 'ยังไม่ได้ตั้งค่า',
          },
        );
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (['setup', 'panel'].includes(sub) && !hasPermission(interaction.member, PermissionFlagsBits.ManageGuild)) {
      return replyEphemeral(interaction, errorEmbed('ต้องมีสิทธิ์ Manage Server'));
    }

    if (sub === 'setup') {
      const category = interaction.options.getChannel('category', true);
      const supportRoleIds = parseIds(interaction.options.getString('support_roles', true));
      const logChannel = interaction.options.getChannel('log_channel');

      const invalid = supportRoleIds.filter((roleId) => !interaction.guild.roles.cache.has(roleId));
      if (invalid.length) {
        return replyEphemeral(interaction, errorEmbed(`ไม่พบยศ: ${invalid.map((id) => `\`${id}\``).join(', ')}`));
      }

      guilds.update(interaction.guild.id, {
        ticket: {
          categoryId: category.id,
          supportRoleIds,
          logChannelId: logChannel ? logChannel.id : settings.ticket.logChannelId,
        },
      });

      return interaction.reply({
        embeds: [
          successEmbed(
            [
              'ตั้งค่าระบบ Ticket แล้ว',
              `หมวดหมู่: ${category}`,
              `ยศ Support (${supportRoleIds.length} ยศ): ${supportRoleIds.map((id) => `<@&${id}>`).join(', ')}`,
              '',
              `ส่งแผงเปิด Ticket ด้วย \`/ticket panel\``,
            ].join('\n'),
          ),
        ],
        ephemeral: true,
      });
    }

    if (sub === 'panel') {
      if (!settings.ticket.categoryId) {
        return replyEphemeral(interaction, errorEmbed('กรุณาตั้งค่าด้วย /ticket setup ก่อน'));
      }
      const targetChannel = interaction.options.getChannel('channel') ?? interaction.channel;
      await targetChannel.send(panelPayload());
      return interaction.reply({ embeds: [successEmbed(`ส่งแผง Ticket ไปที่ ${targetChannel} แล้ว`)], ephemeral: true });
    }

    if (sub === 'close') {
      if (!isSupport(interaction)) {
        return replyEphemeral(interaction, errorEmbed('เฉพาะทีม Support หรือผู้ดูแลเท่านั้นที่ปิด Ticket ได้'));
      }
      await interaction.reply({ embeds: [successEmbed('ปิด Ticket และลบห้องใน 5 วินาที...')] });
      return module.exports.closeTicket(client, interaction.channel, interaction.user, 'ปิดด้วยคำสั่ง');
    }

    if (sub === 'add' || sub === 'remove') {
      if (!isSupport(interaction)) {
        return replyEphemeral(interaction, errorEmbed('เฉพาะทีม Support หรือผู้ดูแลเท่านั้น'));
      }
      const user = interaction.options.getUser('user', true);
      try {
        if (sub === 'add') {
          await interaction.channel.permissionOverwrites.edit(user.id, {
            ViewChannel: true,
            SendMessages: true,
            ReadMessageHistory: true,
            AttachFiles: true,
          });
          return interaction.reply({ embeds: [successEmbed(`เพิ่ม ${user} เข้า Ticket แล้ว`)] });
        }
        await interaction.channel.permissionOverwrites.delete(user.id, `เอา ${user.tag} ออกจาก Ticket`);
        return interaction.reply({ embeds: [successEmbed(`เอา ${user} ออกจาก Ticket แล้ว`)] });
      } catch (error) {
        return replyEphemeral(interaction, errorEmbed(`ทำรายการไม่สำเร็จ: ${error.message}`));
      }
    }

    return replyEphemeral(interaction, errorEmbed('ไม่รู้จักคำสั่งย่อยนี้'));
  },

  /* -------------------- เปิด Ticket (ปุ่ม) -------------------- */
  async createTicket(client, interaction) {
    const guild = interaction.guild;
    const settings = guilds.get(guild.id);
    const user = interaction.user;

    if (!settings.ticket.categoryId) {
      return interaction.reply({ embeds: [errorEmbed('ระบบ Ticket ยังไม่พร้อมใช้งาน กรุณาแจ้งผู้ดูแล')], ephemeral: true });
    }

    const records = tickets.get(guild.id) || {};
    const existingId = Object.keys(records).find(
      (channelId) => records[channelId]?.userId === user.id && !records[channelId]?.closed,
    );
    if (existingId) {
      return interaction.reply({
        embeds: [errorEmbed(`คุณมี Ticket ที่เปิดอยู่แล้ว: <#${existingId}>`)],
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });

    const counter = (settings.ticket.counter || 0) + 1;
    const permissionOverwrites = [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
        ],
      },
      ...settings.ticket.supportRoleIds.map((roleId) => ({
        id: roleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.ManageMessages,
        ],
      })),
    ];

    try {
      const channel = await guild.channels.create({
        name: `ticket-${String(user.username).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20) || 'user'}-${counter}`,
        type: ChannelType.GuildText,
        parent: settings.ticket.categoryId,
        topic: `Ticket #${counter} | ผู้เปิด: ${user.tag} (${user.id})`,
        permissionOverwrites,
        reason: `เปิด Ticket โดย ${user.tag}`,
      });

      guilds.update(guild.id, { ticket: { counter } });
      tickets.update(guild.id, {
        [channel.id]: {
          channelId: channel.id,
          userId: user.id,
          userTag: user.tag,
          number: counter,
          createdAt: Date.now(),
          closed: false,
        },
      });

      const embed = new EmbedBuilder()
        .setColor(config.colors.ticket)
        .setTitle(`🎫 Ticket #${counter}`)
        .setDescription(
          [
            `สวัสดี ${user} ทีมงานจะมาช่วยเหลือโดยเร็วที่สุด`,
            '',
            'กรุณาอธิบายปัญหาของคุณให้ละเอียดที่สุด',
            settings.ticket.supportRoleIds.length
              ? `ทีมงาน: ${settings.ticket.supportRoleIds.map((id) => `<@&${id}>`).join(' ')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
        )
        .setTimestamp();

      await channel.send({ content: `<@${user.id}>`, embeds: [embed], components: [closeRow()] });
      return interaction.editReply({ embeds: [successEmbed(`เปิด Ticket แล้ว: <#${channel.id}>`)] });
    } catch (error) {
      console.error('[ticket] create:', error);
      return interaction.editReply({ embeds: [errorEmbed(`สร้าง Ticket ไม่สำเร็จ: ${error.message}`)] });
    }
  },

  /* -------------------- ปิด Ticket (ปุ่ม/คำสั่ง) -------------------- */
  async closeTicket(client, channel, closer, reason = 'ปิด Ticket') {
    try {
      const settings = guilds.get(channel.guild.id);
      const record = tickets.get(channel.guild.id)[channel.id];

      if (record) {
        tickets.update(channel.guild.id, {
          [channel.id]: { ...record, closed: true, closedAt: Date.now(), closedBy: closer.id, reason },
        });
      }

      if (settings.ticket.logChannelId) {
        const logChannel = channel.guild.channels.cache.get(settings.ticket.logChannelId);
        if (logChannel?.isTextBased()) {
          await logChannel.send({
            embeds: [
              new EmbedBuilder()
                .setColor(config.colors.ticket)
                .setTitle('🔒 ปิด Ticket')
                .addFields(
                  { name: 'ห้อง', value: `#${channel.name}`, inline: true },
                  { name: 'ผู้เปิด', value: record ? `<@${record.userId}>` : 'ไม่ทราบ', inline: true },
                  { name: 'ปิดโดย', value: `${closer.tag || closer.username}`, inline: true },
                  { name: 'เหตุผล', value: reason },
                )
                .setTimestamp(),
            ],
          });
        }
      }

      if (channel.deletable) {
        setTimeout(() => channel.delete(`Ticket closed: ${reason}`).catch(() => {}), 5000);
      }
    } catch (error) {
      console.error('[ticket] close:', error);
    }
  },
};

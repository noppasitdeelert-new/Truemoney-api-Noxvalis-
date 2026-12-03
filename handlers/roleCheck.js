'use strict';

const { EmbedBuilder } = require('discord.js');
const config = require('../config');
const { guilds } = require('../utils/store');

/**
 * ตรวจตำแหน่งยศของบอทในเซิร์ฟเวอร์
 * - ถ้ายศบอทอยู่ต่ำสุด หรือต่ำกว่ายศที่บอทต้องจัดการ => DM เจ้าของเซิร์ฟเวอร์ทันที
 * - พยายามเลื่อนยศบอทขึ้นให้สูงที่สุดเท่าที่สิทธิ์จะทำได้ (best effort)
 */
async function checkBotRolePosition(client, guild, options = {}) {
  if (!guild) return null;
  const me = guild.members.me ?? (await guild.members.fetch(client.user.id).catch(() => null));
  if (!me) return null;

  const highest = me.roles.highest;
  const otherRoles = [...guild.roles.cache.values()].filter((role) => role.id !== guild.id && !role.managed);
  const lowerRoles = otherRoles.filter((role) => role.position < highest.position);
  const isLowest = lowerRoles.length === 0;

  const settings = guilds.get(guild.id);
  const neededRoleIds = [
    ...(settings.verify?.roleIds || []),
    settings.verify?.autoRoleId,
    ...(settings.ticket?.supportRoleIds || []),
    ...(settings.oauth?.roleIds || []),
  ].filter(Boolean);

  const blockedRoles = neededRoleIds
    .map((roleId) => guild.roles.cache.get(roleId))
    .filter((role) => role && role.position >= highest.position);

  if (!isLowest && blockedRoles.length === 0) {
    return { ok: true, isLowest, blockedRoles: [], moved: false };
  }

  // ---- พยายามเลื่อนยศบอทขึ้นสูงที่สุดเท่าที่ทำได้ ----
  let moved = false;
  let moveError = null;
  if (me.permissions.has('ManageRoles')) {
    try {
      const targetPosition = Math.max(1, guild.roles.cache.size - 1);
      if (highest.position < targetPosition) {
        await highest.setPosition(targetPosition, { reason: 'พยายามเลื่อนยศบอทขึ้นให้สูงที่สุด' });
        moved = true;
      }
    } catch (error) {
      moveError = error.message;
    }
  } else {
    moveError = 'บอทไม่มีสิทธิ์ Manage Roles';
  }

  const owner =
    guild.owner ??
    (await guild.members.fetch(guild.ownerId).catch(() => null)) ??
    (await client.users.fetch(guild.ownerId).catch(() => null));

  if (!owner) return { ok: false, isLowest, blockedRoles, moved };

  const embed = new EmbedBuilder()
    .setColor(config.colors.warn)
    .setTitle('⚠️ ยศของบอทอยู่ต่ำเกินไป — กรุณาเลื่อนขึ้นให้สูงที่สุด')
    .setDescription(
      [
        `บอท **${client.user.tag}** อยู่ในเซิร์ฟเวอร์ **${guild.name}**`,
        '',
        isLowest
          ? '• ตำแหน่งยศของบอทอยู่ **ต่ำสุด** ในเซิร์ฟเวอร์นี้'
          : '• ยศของบอทต่ำกว่ายศที่บอทต้องใช้จัดการ',
        blockedRoles.length ? `• ยศที่บอทจัดการไม่ได้: ${blockedRoles.map((role) => role.name).join(', ')}` : null,
        '',
        '**วิธีแก้ไข (ทำครั้งเดียว):**',
        '1. ไปที่ Server Settings → Roles',
        '2. ลากยศของบอทขึ้นไปไว้บนสุด (เหนือยศอื่นทั้งหมด ยกเว้นยศที่ต้องการให้บอทจัดการไม่ได้)',
        '3. ตรวจสอบว่าบอทมีสิทธิ์ `Manage Roles`, `Manage Channels`, `Kick Members`',
        '',
        moved
          ? '✅ บอทพยายามเลื่อนยศขึ้นให้แล้ว แต่ยังต้องให้คุณตรวจสอบอีกครั้ง'
          : `❌ บอทพยายามเลื่อนยศให้แล้วแต่ไม่สำเร็จ${moveError ? ` (${moveError})` : ''} — ต้องเลื่อนด้วยมือ`,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .setFooter({ text: `Guild ID: ${guild.id}` })
    .setTimestamp();

  try {
    await owner.send({ embeds: [embed] });
    console.log(`[roleCheck] แจ้งเตือนเจ้าของเซิร์ฟเวอร์ ${guild.name} แล้ว`);
  } catch (error) {
    console.warn(`[roleCheck] ส่ง DM ถึงเจ้าของเซิร์ฟเวอร์ ${guild.name} ไม่ได้: ${error.message}`);
  }

  return { ok: false, isLowest, blockedRoles, moved, moveError };
}

/** ตรวจทุกเซิร์ฟเวอร์ที่บอทอยู่ */
async function checkAllGuilds(client) {
  for (const guild of client.guilds.cache.values()) {
    try {
      await checkBotRolePosition(client, guild);
    } catch (error) {
      console.error(`[roleCheck] ตรวจ ${guild.name} ไม่สำเร็จ: ${error.message}`);
    }
  }
}

module.exports = { checkBotRolePosition, checkAllGuilds };

'use strict';

/** Backup & Restore โครงสร้างเซิร์ฟเวอร์ (ห้อง, หมวดหมู่, ยศ, สิทธิ์) เป็น JSON แยกตาม Server ID */

const { ChannelType } = require('discord.js');
const { guilds, saveBackup, readBackup, listBackups } = require('../utils/store');

const CATEGORY_TYPES = new Set([ChannelType.GuildCategory]);

function serializeOverwrites(channel) {
  return [...channel.permissionOverwrites.cache.values()].map((overwrite) => ({
    type: overwrite.type, // 0 = role, 1 = member
    targetId: overwrite.id,
    allow: overwrite.allow.bitfield.toString(),
    deny: overwrite.deny.bitfield.toString(),
  }));
}

function serializeGuild(guild) {
  const roles = [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id && !role.managed)
    .sort((a, b) => a.position - b.position)
    .map((role) => ({
      id: role.id,
      name: role.name,
      color: role.color,
      hoist: role.hoist,
      mentionable: role.mentionable,
      position: role.position,
      permissions: role.permissions.bitfield.toString(),
      unicodeEmoji: role.unicodeEmoji || null,
    }));

  const everyone = guild.roles.everyone;

  const channels = [...guild.channels.cache.values()]
    .sort((a, b) => (a.rawPosition ?? a.position) - (b.rawPosition ?? b.position))
    .map((channel) => ({
      id: channel.id,
      name: channel.name,
      type: channel.type,
      position: channel.rawPosition ?? channel.position ?? 0,
      parentId: channel.parentId || null,
      topic: channel.topic || null,
      nsfw: channel.nsfw ?? false,
      slowmode: channel.rateLimitPerUser ?? 0,
      userLimit: channel.userLimit ?? 0,
      bitrate: channel.bitrate ?? null,
      permissionOverwrites: serializeOverwrites(channel),
    }));

  return {
    guildId: guild.id,
    guildName: guild.name,
    iconURL: guild.iconURL({ size: 1024 }) || null,
    createdAt: Date.now(),
    roles,
    everyonePermissions: everyone.permissions.bitfield.toString(),
    channels,
  };
}

async function createBackup(guild, user, extra = {}) {
  const backupId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const snapshot = serializeGuild(guild);
  const payload = {
    backupId,
    ...snapshot,
    createdBy: { id: user.id, tag: user.tag || user.username },
    settings: guilds.get(guild.id),
    ...extra,
  };
  const file = saveBackup(guild.id, backupId, payload);
  return { backupId, file, channelCount: snapshot.channels.length, roleCount: snapshot.roles.length };
}

function getBackup(guildId, backupId) {
  return readBackup(guildId, backupId);
}

function getBackups(guildId) {
  return listBackups(guildId);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * คืนค่าโครงสร้างเซิร์ฟเวอร์จาก backup
 * @param {import('discord.js').Guild} guild
 * @param {object} backup
 * @param {{wipe?: boolean, restoreSettings?: boolean}} options
 */
async function restoreBackup(guild, backup, options = {}) {
  const report = {
    rolesCreated: 0,
    rolesUpdated: 0,
    channelsCreated: 0,
    channelsUpdated: 0,
    channelsDeleted: 0,
    overwritesApplied: 0,
    settingsRestored: false,
    errors: [],
  };

  /* ----------------------------- 1) Roles ----------------------------- */
  const roleByName = new Map();
  for (const role of guild.roles.cache.values()) {
    if (role.id !== guild.id && !role.managed) roleByName.set(role.name.toLowerCase(), role);
  }
  const roleIdMap = new Map(); // backup role id -> new role id

  for (const backupRole of backup.roles || []) {
    try {
      const existing = roleByName.get(backupRole.name.toLowerCase());
      const payload = {
        name: backupRole.name,
        color: backupRole.color,
        hoist: backupRole.hoist,
        mentionable: backupRole.mentionable,
        permissions: BigInt(backupRole.permissions),
        reason: 'Restore จาก Backup',
      };
      if (existing) {
        await existing.edit(payload);
        roleIdMap.set(backupRole.id, existing.id);
        report.rolesUpdated += 1;
      } else {
        const created = await guild.roles.create(payload);
        roleByName.set(created.name.toLowerCase(), created);
        roleIdMap.set(backupRole.id, created.id);
        report.rolesCreated += 1;
      }
      await sleep(250);
    } catch (error) {
      report.errors.push(`role ${backupRole.name}: ${error.message}`);
    }
  }

  // จัดลำดับยศตาม backup
  try {
    const positions = (backup.roles || [])
      .map((role) => {
        const newId = roleIdMap.get(role.id);
        const live = newId ? guild.roles.cache.get(newId) : null;
        return live ? { role: live.id, position: role.position } : null;
      })
      .filter(Boolean);
    if (positions.length) await guild.roles.setPositions(positions);
  } catch (error) {
    report.errors.push(`จัดลำดับยศ: ${error.message}`);
  }

  // สิทธิ์ของ @everyone
  try {
    if (backup.everyonePermissions) {
      await guild.roles.everyone.setPermissions(BigInt(backup.everyonePermissions), 'Restore จาก Backup');
    }
  } catch (error) {
    report.errors.push(`@everyone: ${error.message}`);
  }

  /* ---------------------------- 2) Channels --------------------------- */
  const categoryMap = new Map(); // backup channel id -> new category id
  const channelMap = new Map(); // backup channel id -> new channel id

  const channels = [...(backup.channels || [])].sort((a, b) => a.position - b.position);
  const categories = channels.filter((channel) => CATEGORY_TYPES.has(channel.type));
  const others = channels.filter((channel) => !CATEGORY_TYPES.has(channel.type));

  const findExisting = (name, type) =>
    guild.channels.cache.find(
      (channel) => channel.name.toLowerCase() === String(name).toLowerCase() && channel.type === type,
    );

  for (const category of categories) {
    try {
      const existing = findExisting(category.name, ChannelType.GuildCategory);
      if (existing) {
        categoryMap.set(category.id, existing.id);
        report.channelsUpdated += 1;
      } else {
        const created = await guild.channels.create({
          name: category.name,
          type: ChannelType.GuildCategory,
          reason: 'Restore จาก Backup',
        });
        categoryMap.set(category.id, created.id);
        report.channelsCreated += 1;
      }
      await sleep(300);
    } catch (error) {
      report.errors.push(`category ${category.name}: ${error.message}`);
    }
  }

  for (const channel of others) {
    try {
      const parentId = channel.parentId ? categoryMap.get(channel.parentId) ?? null : null;
      const existing = findExisting(channel.name, channel.type);
      const base = {
        name: channel.name,
        type: channel.type,
        reason: 'Restore จาก Backup',
      };
      if (channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement) {
        base.topic = channel.topic || null;
        base.nsfw = channel.nsfw;
        base.rateLimitPerUser = channel.slowmode;
      }
      if (channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice) {
        base.userLimit = channel.userLimit;
        if (channel.bitrate) base.bitrate = Math.min(channel.bitrate, guild.maximumBitrate || channel.bitrate);
      }

      let live = existing;
      if (existing) {
        await existing.edit({ ...base, parent: parentId });
        report.channelsUpdated += 1;
      } else {
        live = await guild.channels.create({ ...base, parent: parentId });
        report.channelsCreated += 1;
      }
      channelMap.set(channel.id, live.id);
      await sleep(300);
    } catch (error) {
      report.errors.push(`channel ${channel.name}: ${error.message}`);
    }
  }

  // Permission overwrites (จับคู่ยศด้วยชื่อ)
  for (const channel of [...categories, ...others]) {
    const newChannelId = categoryMap.get(channel.id) || channelMap.get(channel.id);
    const live = newChannelId ? guild.channels.cache.get(newChannelId) : null;
    if (!live || !channel.permissionOverwrites?.length) continue;

    for (const overwrite of channel.permissionOverwrites) {
      try {
        let targetId = overwrite.targetId;
        if (overwrite.type === 0) {
          // role
          if (backup.roles?.some((role) => role.id === overwrite.targetId)) {
            targetId = roleIdMap.get(overwrite.targetId);
          }
          if (!targetId || !guild.roles.cache.has(targetId)) continue;
        } else if (!guild.members.cache.has(targetId)) {
          continue; // สมาชิกอาจออกไปแล้ว
        }
        await live.permissionOverwrites.edit(
          targetId,
          { allow: BigInt(overwrite.allow), deny: BigInt(overwrite.deny) },
          { type: overwrite.type === 0 ? 0 : 1, reason: 'Restore จาก Backup' },
        );
        report.overwritesApplied += 1;
        await sleep(200);
      } catch (error) {
        report.errors.push(`overwrite ${channel.name}: ${error.message}`);
      }
    }
  }

  // ลบห้องที่ไม่มีใน backup (เฉพาะเมื่อระบุ wipe)
  if (options.wipe) {
    const keep = new Set([...categoryMap.values(), ...channelMap.values()]);
    for (const channel of guild.channels.cache.values()) {
      if (keep.has(channel.id)) continue;
      try {
        await channel.delete('Restore จาก Backup (wipe)');
        report.channelsDeleted += 1;
        await sleep(300);
      } catch (error) {
        report.errors.push(`delete ${channel.name}: ${error.message}`);
      }
    }
  }

  /* ------------------------- 3) Bot settings -------------------------- */
  if (options.restoreSettings !== false && backup.settings) {
    try {
      const current = guilds.get(guild.id);
      const restored = { ...backup.settings, guildId: guild.id, guildName: guild.name, restoredAt: Date.now() };
      guilds.set(guild.id, { ...current, ...restored });
      report.settingsRestored = true;
    } catch (error) {
      report.errors.push(`settings: ${error.message}`);
    }
  }

  return report;
}

module.exports = { serializeGuild, createBackup, restoreBackup, getBackup, getBackups };

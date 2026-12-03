'use strict';

const { EmbedBuilder } = require('discord.js');
const config = require('../config');

const isOwner = (userId) => userId === config.ownerId;

const isOwnerOrGuildOwner = (interaction) =>
  isOwner(interaction.user.id) || (interaction.guild ? interaction.guild.ownerId === interaction.user.id : false);

/** Owner ไม่ต้องผ่านการเช็คสิทธิ์ใด ๆ */
function hasPermission(member, permission) {
  if (!member) return false;
  if (isOwner(member.id)) return true;
  if (member.id === member.guild?.ownerId) return true;
  return member.permissions.has(permission);
}

function errorEmbed(message) {
  return new EmbedBuilder().setColor(config.colors.error).setDescription(`❌ ${message}`);
}

function successEmbed(message) {
  return new EmbedBuilder().setColor(config.colors.success).setDescription(`✅ ${message}`);
}

function infoEmbed(message) {
  return new EmbedBuilder().setColor(config.colors.main).setDescription(`ℹ️ ${message}`);
}

function warnEmbed(message) {
  return new EmbedBuilder().setColor(config.colors.warn).setDescription(`⚠️ ${message}`);
}

/** ตอบกลับแบบ ephemeral พร้อม embed */
async function replyEphemeral(interaction, embed) {
  const payload = { embeds: [embed], ephemeral: true };
  if (interaction.deferred || interaction.replied) return interaction.editReply(payload).catch(() => {});
  return interaction.reply(payload).catch(() => {});
}

/** ต้องเป็นเจ้าของบอทเท่านั้น */
async function requireBotOwner(interaction) {
  if (isOwner(interaction.user.id)) return true;
  await replyEphemeral(interaction, errorEmbed('คำสั่งนี้ใช้ได้เฉพาะเจ้าของบอท (Bot Owner) เท่านั้น'));
  return false;
}

/** ต้องเป็นเจ้าของเซิร์ฟเวอร์หรือเจ้าของบอท */
async function requireGuildOwner(interaction) {
  if (isOwnerOrGuildOwner(interaction)) return true;
  await replyEphemeral(interaction, errorEmbed('คำสั่งนี้ใช้ได้เฉพาะเจ้าของเซิร์ฟเวอร์หรือเจ้าของบอทเท่านั้น'));
  return false;
}

function parseDuration(input) {
  if (!input) return null;
  const match = String(input).trim().toLowerCase().match(/^(\d+)\s*(s|m|h|d|วินาที|นาที|ชั่วโมง|วัน)?$/);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2] || 'm';
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
    วินาที: 1000,
    นาที: 60 * 1000,
    ชั่วโมง: 60 * 60 * 1000,
    วัน: 24 * 60 * 60 * 1000,
  };
  const ms = amount * (multipliers[unit] || 60 * 1000);
  if (ms < 5000) return null;
  return ms;
}

function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const parts = [];
  if (d) parts.push(`${d} วัน`);
  if (h) parts.push(`${h} ชั่วโมง`);
  if (m) parts.push(`${m} นาที`);
  if (s) parts.push(`${s} วินาที`);
  return parts.length ? parts.join(' ') : '0 วินาที';
}

function formatSeconds(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function discordTimestamp(ms, style = 'R') {
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}

function splitArray(array, size) {
  const chunks = [];
  for (let i = 0; i < array.length; i += size) chunks.push(array.slice(i, i + size));
  return chunks;
}

function pickWinners(entries, count) {
  const pool = [...new Set(entries)];
  const winners = [];
  while (pool.length && winners.length < count) {
    winners.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  return winners;
}

/** ส่ง DM ถึงเจ้าของบอท */
async function dmBotOwner(client, payload) {
  try {
    const user = await client.users.fetch(config.ownerId);
    return await user.send(payload);
  } catch (error) {
    console.error(`[dmBotOwner] ส่ง DM ไม่สำเร็จ: ${error.message}`);
    return null;
  }
}

/** ตรวจว่าบอทมีสิทธิ์ManageRoles และยศบอทสูงพอจะจัดการยศเป้าหมายหรือไม่ */
function canManageRole(guild, roleId) {
  const me = guild.members.me;
  if (!me) return { ok: false, reason: 'ไม่พบข้อมูลสมาชิกบอทในเซิร์ฟเวอร์' };
  if (!me.permissions.has('ManageRoles')) return { ok: false, reason: 'บอทไม่มีสิทธิ์ Manage Roles' };
  const role = guild.roles.cache.get(roleId);
  if (!role) return { ok: false, reason: 'ไม่พบยศที่ตั้งค่าไว้ (อาจถูกลบ)' };
  if (role.managed) return { ok: false, reason: 'ยศนี้ถูกจัดการโดย Integration อื่น' };
  if (role.position >= me.roles.highest.position) {
    return { ok: false, reason: `ยศ ${role.name} อยู่สูงกว่าหรือเท่ากับยศสูงสุดของบอท` };
  }
  return { ok: true, role };
}

module.exports = {
  isOwner,
  isOwnerOrGuildOwner,
  hasPermission,
  errorEmbed,
  successEmbed,
  infoEmbed,
  warnEmbed,
  replyEphemeral,
  requireBotOwner,
  requireGuildOwner,
  parseDuration,
  formatDuration,
  formatSeconds,
  discordTimestamp,
  splitArray,
  pickWinners,
  dmBotOwner,
  canManageRole,
};

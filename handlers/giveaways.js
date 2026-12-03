'use strict';

/** ระบบ Giveaways: สร้าง / สุ่มผู้ชนะอัตโนมัติ / reroll / จบกิจกรรม */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('../config');
const { giveaways } = require('../utils/store');
const { pickWinners, discordTimestamp, formatDuration } = require('../utils/helpers');

const timers = new Map(); // `${guildId}:${messageId}` -> timeout

function key(guildId, messageId) {
  return `${guildId}:${messageId}`;
}

function getGiveaway(guildId, messageId) {
  return giveaways.get(guildId)[messageId] ?? null;
}

function listGuild(guildId) {
  return giveaways.get(guildId);
}

function setGiveaway(guildId, messageId, data) {
  giveaways.update(guildId, { [messageId]: data });
  return data;
}

function buildEmbed(giveaway) {
  const ended = Boolean(giveaway.ended);
  const embed = new EmbedBuilder()
    .setColor(ended ? config.colors.main : config.colors.giveaway)
    .setTitle(ended ? `🎉 จบกิจกรรม: ${giveaway.prize}` : `🎁 ${giveaway.prize}`)
    .setDescription(giveaway.description || 'กดปุ่มด้านล่างเพื่อเข้าร่วมกิจกรรม!')
    .addFields(
      { name: 'ผู้ชนะ', value: String(giveaway.winnerCount), inline: true },
      {
        name: ended ? 'สถานะ' : 'สิ้นสุดใน',
        value: ended ? 'จบกิจกรรมแล้ว' : discordTimestamp(giveaway.endsAt),
        inline: true,
      },
      { name: 'ผู้เข้าร่วม', value: String((giveaway.entries || []).length), inline: true },
    )
    .setFooter({ text: `จัดโดย ${giveaway.hostTag || giveaway.hostId}` });

  if (ended) {
    embed.addFields({
      name: 'ผลรางวัล',
      value: giveaway.winnerIds?.length ? giveaway.winnerIds.map((id) => `<@${id}>`).join(', ') : 'ไม่มีผู้เข้าร่วม',
    });
  } else {
    embed.setTimestamp(new Date(giveaway.endsAt));
  }

  return embed;
}

function buildRow(giveaway) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`giveaway:join:${giveaway.messageId}`)
      .setLabel(giveaway.ended ? 'จบกิจกรรมแล้ว' : 'เข้าร่วมกิจกรรม 🎉')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(Boolean(giveaway.ended)),
  );
}

async function refreshMessage(client, giveaway) {
  try {
    const channel = await client.channels.fetch(giveaway.channelId).catch(() => null);
    if (!channel?.isTextBased()) return;
    const message = await channel.messages.fetch(giveaway.messageId).catch(() => null);
    if (!message) return;
    await message.edit({ embeds: [buildEmbed(giveaway)], components: [buildRow(giveaway)] });
  } catch (error) {
    console.warn('[giveaway] อัปเดตข้อความไม่สำเร็จ:', error.message);
  }
}

function schedule(client, giveaway) {
  const timerKey = key(giveaway.guildId, giveaway.messageId);
  if (timers.has(timerKey)) clearTimeout(timers.get(timerKey));
  const delay = Math.max(0, giveaway.endsAt - Date.now());
  const timer = setTimeout(() => {
    endGiveaway(client, giveaway.guildId, giveaway.messageId).catch((error) =>
      console.error('[giveaway] end:', error.message),
    );
  }, delay);
  timer.unref?.();
  timers.set(timerKey, timer);
}

async function createGiveaway(client, { guild, channel, prize, description, winnerCount, durationMs, host }) {
  const message = await channel.send({
    embeds: [
      new EmbedBuilder()
        .setColor(config.colors.giveaway)
        .setTitle(`🎁 ${prize}`)
        .setDescription('กำลังเตรียมกิจกรรม...'),
    ],
  });

  const giveaway = {
    guildId: guild.id,
    channelId: channel.id,
    messageId: message.id,
    prize,
    description: description || null,
    winnerCount,
    hostId: host.id,
    hostTag: host.tag || host.username,
    createdAt: Date.now(),
    endsAt: Date.now() + durationMs,
    ended: false,
    entries: [],
    winnerIds: [],
  };

  setGiveaway(guild.id, message.id, giveaway);
  await message.edit({ embeds: [buildEmbed(giveaway)], components: [buildRow(giveaway)] });
  schedule(client, giveaway);
  return giveaway;
}

function addEntry(guildId, messageId, userId) {
  const giveaway = getGiveaway(guildId, messageId);
  if (!giveaway) return { ok: false, reason: 'ไม่พบกิจกรรมนี้' };
  if (giveaway.ended) return { ok: false, reason: 'กิจกรรมนี้จบแล้ว' };
  const entries = giveaway.entries || [];
  if (entries.includes(userId)) return { ok: true, already: true, giveaway };
  entries.push(userId);
  setGiveaway(guildId, messageId, { ...giveaway, entries });
  return { ok: true, already: false, giveaway };
}

async function endGiveaway(client, guildId, messageId, reroll = false) {
  const giveaway = getGiveaway(guildId, messageId);
  if (!giveaway) throw new Error('ไม่พบกิจกรรมนี้');
  if (giveaway.ended && !reroll) return giveaway;

  const entries = giveaway.entries || [];
  const winnerIds = entries.length ? pickWinners(entries, giveaway.winnerCount) : [];

  const updated = setGiveaway(guildId, messageId, {
    ...giveaway,
    ended: true,
    endedAt: Date.now(),
    endedBy: reroll ? 'reroll' : 'auto',
    winnerIds,
  });

  const timerKey = key(guildId, messageId);
  if (timers.has(timerKey)) {
    clearTimeout(timers.get(timerKey));
    timers.delete(timerKey);
  }

  await refreshMessage(client, updated);

  try {
    const channel = await client.channels.fetch(updated.channelId).catch(() => null);
    if (channel?.isTextBased()) {
      await channel.send({
        content: winnerIds.length
          ? `🎉 ยินดีด้วย! ผู้ชนะ **${updated.prize}** คือ ${winnerIds.map((id) => `<@${id}>`).join(', ')}`
          : `😢 กิจกรรม **${updated.prize}** จบลงแล้ว แต่ไม่มีผู้เข้าร่วม`,
        reply: { messageReference: updated.messageId, failIfNotExists: false },
      });
    }
  } catch (error) {
    console.warn('[giveaway] ประกาศผู้ชนะไม่สำเร็จ:', error.message);
  }

  return updated;
}

async function rerollGiveaway(client, guildId, messageId, count) {
  const giveaway = getGiveaway(guildId, messageId);
  if (!giveaway) throw new Error('ไม่พบกิจกรรมนี้');
  if (!giveaway.ended) throw new Error('กิจกรรมนี้ยังไม่จบ ใช้ /giveaway end ก่อน');
  const entries = giveaway.entries || [];
  if (!entries.length) throw new Error('กิจกรรมนี้ไม่มีผู้เข้าร่วม');

  const winnerCount = count || giveaway.winnerCount || 1;
  const winnerIds = pickWinners(entries, winnerCount);
  const updated = setGiveaway(guildId, messageId, { ...giveaway, winnerIds, winnerCount, rerolledAt: Date.now() });
  await refreshMessage(client, updated);

  try {
    const channel = await client.channels.fetch(updated.channelId).catch(() => null);
    if (channel?.isTextBased()) {
      await channel.send(`🔁 รีโรลกิจกรรม **${updated.prize}** ผู้ชนะคนใหม่คือ ${winnerIds.map((id) => `<@${id}>`).join(', ')}`);
    }
  } catch (error) {
    console.warn('[giveaway] ประกาศ reroll ไม่สำเร็จ:', error.message);
  }

  return updated;
}

/** เรียกตอนบอทบูต: ตั้งเวลาใหม่ให้กิจกรรมที่ยังไม่จบ */
async function restoreGiveawayTimers(client) {
  let scheduled = 0;
  for (const guildId of giveaways.keys()) {
    const all = giveaways.get(guildId);
    for (const [messageId, giveaway] of Object.entries(all)) {
      if (!giveaway || giveaway.ended) continue;
      if (giveaway.endsAt <= Date.now()) {
        endGiveaway(client, guildId, messageId).catch((error) =>
          console.error('[giveaway] end ตอนบูต:', error.message),
        );
      } else {
        schedule(client, giveaway);
      }
      scheduled += 1;
    }
  }
  if (scheduled) console.log(`[giveaway] กู้คืนกิจกรรมที่ยังไม่จบ ${scheduled} รายการ`);
}

module.exports = {
  createGiveaway,
  endGiveaway,
  rerollGiveaway,
  addEntry,
  getGiveaway,
  listGuild,
  restoreGiveawayTimers,
  buildEmbed,
  buildRow,
  formatDuration,
};

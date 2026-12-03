'use strict';

const { ActivityType } = require('discord.js');
const { checkAllGuilds } = require('../handlers/roleCheck');
const { restoreGiveawayTimers } = require('../handlers/giveaways');

module.exports = {
  name: 'ready',
  once: true,

  async execute(client) {
    console.log(`[ready] ล็อกอินสำเร็จ: ${client.user.tag} (${client.user.id})`);
    console.log(`[ready] อยู่ในเซิร์ฟเวอร์ ${client.guilds.cache.size} แห่ง`);

    client.user.setPresence({
      status: 'online',
      activities: [{ name: '/play | /ticket | /giveaway', type: ActivityType.Watching }],
    });

    // ลงทะเบียน slash commands (ถ้ามี GUILD_ID จะลงเฉพาะเซิร์ฟเวอร์นั้นเพื่อให้เห็นเร็ว)
    try {
      const payload = [...client.commands.values()].map((command) => command.data.toJSON());
      const guildId = process.env.GUILD_ID;
      if (guildId && client.guilds.cache.has(guildId)) {
        await client.guilds.cache.get(guildId).commands.set(payload);
        console.log(`[ready] ลงทะเบียน ${payload.length} คำสั่งในเซิร์ฟเวอร์ ${guildId} แล้ว`);
      } else {
        await client.application.commands.set(payload);
        console.log(`[ready] ลงทะเบียน ${payload.length} คำสั่งแบบ global แล้ว (อาจใช้เวลาถึง 1 ชั่วโมงในการกระจาย)`);
      }
    } catch (error) {
      console.error('[ready] ลงทะเบียนคำสั่งไม่สำเร็จ:', error.message);
    }

    // ตรวจยศบอทในทุกเซิร์ฟเวอร์ และ DM เจ้าของเซิร์ฟเวอร์ถ้ายศต่ำเกินไป
    await checkAllGuilds(client).catch((error) => console.error('[ready] roleCheck:', error.message));

    // กู้คืนกิจกรรม Giveaway ที่ยังไม่จบ (ตั้งเวลาใหม่)
    await restoreGiveawayTimers(client).catch((error) => console.error('[ready] giveaway:', error.message));

    console.log('[ready] บอทพร้อมใช้งาน ✅');
  },
};

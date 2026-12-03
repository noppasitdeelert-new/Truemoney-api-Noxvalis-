'use strict';

const { checkBotRolePosition } = require('../handlers/roleCheck');

module.exports = {
  name: 'guildCreate',

  async execute(client, guild) {
    console.log(`[guildCreate] เข้าเซิร์ฟเวอร์ใหม่: ${guild.name} (${guild.id})`);
    // ตรวจยศบอททันทีที่เข้าเซิร์ฟเวอร์ใหม่ และแจ้งเจ้าของเซิร์ฟเวอร์
    await checkBotRolePosition(client, guild).catch((error) =>
      console.error('[guildCreate] roleCheck:', error.message),
    );
  },
};

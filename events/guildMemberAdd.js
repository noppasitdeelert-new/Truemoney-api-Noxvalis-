'use strict';

const { guilds } = require('../utils/store');
const { canManageRole } = require('../utils/helpers');

module.exports = {
  name: 'guildMemberAdd',

  async execute(client, member) {
    if (member.user.bot) return;

    const settings = guilds.get(member.guild.id);
    const { autoRoleId, autoOnJoin } = settings.verify;
    if (!autoRoleId || !autoOnJoin) return;

    const check = canManageRole(member.guild, autoRoleId);
    if (!check.ok) {
      console.warn(`[guildMemberAdd] มอบยศอัตโนมัติไม่ได้: ${check.reason}`);
      return;
    }

    try {
      await member.roles.add(autoRoleId, 'Auto Role เมื่อเข้าเซิร์ฟเวอร์');
      console.log(`[guildMemberAdd] มอบยศ ${check.role.name} ให้ ${member.user.tag}`);
    } catch (error) {
      console.warn(`[guildMemberAdd] มอบยศไม่สำเร็จ: ${error.message}`);
    }
  },
};

'use strict';

const { isOwner, errorEmbed, replyEphemeral } = require('../utils/helpers');
const giveaways = require('../handlers/giveaways');

module.exports = {
  name: 'interactionCreate',

  async execute(client, interaction) {
    /* ------------------------- Slash commands ------------------------- */
    if (interaction.isChatInputCommand()) {
      const command = client.commands.get(interaction.commandName);
      if (!command) return;

      // Owner ใช้ได้ทุกคำสั่งและข้ามคูลดาวน์ทั้งหมด
      if (!isOwner(interaction.user.id)) {
        const key = `${interaction.user.id}:${interaction.commandName}`;
        const now = Date.now();
        const expiresAt = client.cooldowns.get(key) ?? 0;
        if (expiresAt > now) {
          const seconds = ((expiresAt - now) / 1000).toFixed(1);
          return replyEphemeral(
            interaction,
            errorEmbed(`คูลดาวน์: กรุณารออีก ${seconds} วินาทีก่อนใช้คำสั่งนี้อีกครั้ง`),
          );
        }
        client.cooldowns.set(key, now + client.config.cooldownMs);
        // เก็บกวาด key ที่หมดอายุเป็นครั้งคราว กัน memory leak
        if (client.cooldowns.size > 5000) {
          for (const [cooldownKey, timestamp] of client.cooldowns) {
            if (timestamp < now) client.cooldowns.delete(cooldownKey);
          }
        }
      }

      try {
        await command.execute(client, interaction);
      } catch (error) {
        console.error(`[interaction] คำสั่ง /${interaction.commandName} ผิดพลาด:`, error);
        if (interaction.deferred || interaction.replied) {
          await interaction
            .editReply({ embeds: [errorEmbed(`เกิดข้อผิดพลาด: ${error.message}`)] })
            .catch(() => {});
        } else {
          await interaction
            .reply({ embeds: [errorEmbed(`เกิดข้อผิดพลาด: ${error.message}`)], ephemeral: true })
            .catch(() => {});
        }
      }
      return;
    }

    /* ------------------------------ Buttons ------------------------- */
    if (interaction.isButton()) {
      const [namespace, action, ...rest] = interaction.customId.split(':');

      try {
        if (namespace === 'verify' && action === 'claim') {
          const command = client.commands.get('verify');
          if (command?.handleVerifyButton) return await command.handleVerifyButton(client, interaction);
        }

        if (namespace === 'ticket' && action === 'create') {
          const command = client.commands.get('ticket');
          if (command?.createTicket) return await command.createTicket(client, interaction);
        }

        if (namespace === 'ticket' && action === 'close') {
          const command = client.commands.get('ticket');
          if (command?.closeTicket) {
            await interaction.reply({ content: '🔒 กำลังปิด Ticket...', ephemeral: true });
            return await command.closeTicket(client, interaction.channel, interaction.user, `ปิดโดย ${interaction.user.tag}`);
          }
        }

        if (namespace === 'giveaway' && action === 'join') {
          const messageId = rest[0];
          const result = giveaways.addEntry(interaction.guild.id, messageId, interaction.user.id);
          if (!result.ok) {
            return replyEphemeral(interaction, errorEmbed(result.reason));
          }
          if (result.already) {
            return replyEphemeral(interaction, errorEmbed('คุณเข้าร่วมกิจกรรมนี้แล้ว!'));
          }
          const channel = interaction.channel;
          const message = await channel.messages.fetch(messageId).catch(() => null);
          if (message) await message.edit({ embeds: [giveaways.buildEmbed(result.giveaway)], components: [giveaways.buildRow(result.giveaway)] }).catch(() => {});
          return interaction.reply({ content: '🎉 เข้าร่วมกิจกรรมสำเร็จ!', ephemeral: true });
        }

        return replyEphemeral(interaction, errorEmbed('ปุ่มนี้ไม่รู้จักหรือถูกยกเลิกแล้ว'));
      } catch (error) {
        console.error('[button]', error);
        return replyEphemeral(interaction, errorEmbed(`เกิดข้อผิดพลาด: ${error.message}`));
      }
    }
  },
};

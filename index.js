'use strict';

/**
 * Noxvalis Bot — entry point
 * รันด้วย: node index.js  (หรือ npm start)
 */

require('dotenv').config();

// ให้ @discordjs/voice ใช้ ffmpeg ที่ติดตั้งมาพร้อมโปรเจกต์ (ไม่ต้องลง ffmpeg ในเครื่อง)
try {
  const ffmpegPath = require('ffmpeg-static');
  if (ffmpegPath) process.env.FFMPEG_PATH = ffmpegPath;
} catch (error) {
  console.warn('[boot] ไม่พบ ffmpeg-static — ระบบเพลงอาจเล่นไม่ได้ (ต้องติดตั้ง ffmpeg ในเครื่อง)');
}

const { Client, GatewayIntentBits, Partials, Collection } = require('discord.js');
const config = require('./config');
const { loadCommands } = require('./handlers/loadCommands');
const { loadEvents } = require('./handlers/loadEvents');
const { startWebServer } = require('./handlers/webServer');
const { startSelfPing } = require('./handlers/selfPing');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember, Partials.User],
});

client.commands = new Collection();
client.cooldowns = new Collection();
client.config = config;

process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
process.on('uncaughtException', (error) => {
  console.error('[uncaughtException]', error);
});

(async () => {
  loadCommands(client);
  loadEvents(client);

  // เว็บเซิร์ฟเวอร์เล็ก ๆ (Express) + ใช้เป็นปลายทาง self-ping / OAuth2 callback
  await startWebServer(client);

  // ยิง ping ตัวเองทุก 10 นาที กันแพลตฟอร์มหลับ
  startSelfPing();

  const token = process.env.DISCORD_TOKEN;
  if (!token) {
    console.error('[boot] ไม่พบ DISCORD_TOKEN — ตั้งค่าในไฟล์ .env หรือ Environment Variable ก่อนรันบอท');
    console.error('[boot] เว็บเซิร์ฟเวอร์ยังทำงานอยู่ (health check ผ่าน) แต่บอทจะยังไม่ต่อเขา Discord');
    return;
  }

  try {
    await client.login(token);
  } catch (error) {
    console.error(`[boot] ล็อกอินไม่สำเร็จ: ${error.message}`);
    console.error('[boot] ตรวจสอบว่า DISCORD_TOKEN ถูกต้องและยังไม่ถูก reset');
  }
})();

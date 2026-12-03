'use strict';

const express = require('express');
const { handleOAuthLogin, handleOAuthCallback } = require('./oauth');

/** เว็บเซิร์ฟเวอร์เล็ก ๆ สำหรับ health check, self-ping และ OAuth2 callback */
function startWebServer(client) {
  const app = express();
  // PORT=0 ได้ (ให้ OS เลือกพอร์ตว่าง) — ใช้ในเทสต์/health check อัตโนมัติ
  const port = process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : 3000;

  app.use(express.json());

  const alive = (req, res) => {
    res.status(200).json({
      ok: true,
      bot: client.user ? `${client.user.tag}` : 'not-ready',
      guilds: client.guilds?.cache?.size ?? 0,
      uptime: Math.floor(process.uptime()),
      time: new Date().toISOString(),
    });
  };

  app.get('/', alive);
  app.get('/ping', alive);
  app.get('/health', alive);

  // OAuth2: /oauth/login?g=<guildId> => เปลี่ยนเส้นทางไปหน้า authorize ของ Discord
  app.get('/oauth/login', (req, res) => handleOAuthLogin(client, req, res));
  // OAuth2: Discord ส่ง code + state กลับมาที่นี่
  app.get('/oauth/callback', (req, res) => handleOAuthCallback(client, req, res));

  app.use((req, res) => res.status(404).json({ ok: false, error: 'not found' }));

  return new Promise((resolve) => {
    const server = app.listen(port, '0.0.0.0', () => {
      const actualPort = server.address()?.port ?? port;
      console.log(`[web] เปิดเว็บเซิร์ฟเวอร์ที่พอร์ต ${actualPort} (0.0.0.0)`);
      resolve(server);
    });
    server.on('error', (error) => {
      console.error(`[web] เปิดพอร์ต ${port} ไม่สำเร็จ: ${error.message}`);
      resolve(null);
    });
  });
}

module.exports = { startWebServer };

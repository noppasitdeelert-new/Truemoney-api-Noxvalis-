'use strict';

/**
 * PM2 config — รันบอท 24/7 บน VPS / Oracle Cloud / เครื่องตัวเอง
 *   npm i -g pm2
 *   pm2 start ecosystem.config.js
 *   pm2 save && pm2 startup      # ให้ pm2 เริ่มเองหลังรีบูต
 *   pm2 logs noxvalis-bot
 */
module.exports = {
  apps: [
    {
      name: 'noxvalis-bot',
      script: 'index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 100,
      min_uptime: '20s',
      restart_delay: 3000,
      max_memory_restart: '450M',
      kill_timeout: 5000,
      env: {
        NODE_ENV: 'production',
      },
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      merge_logs: true,
      time: true,
    },
  ],
};

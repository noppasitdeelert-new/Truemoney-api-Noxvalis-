'use strict';

const config = require('../config');

/** URL ของตัวเอง: PUBLIC_URL > RENDER_EXTERNAL_URL > localhost */
function resolveSelfUrl() {
  const explicit = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || process.env.SELF_URL;
  if (explicit) return explicit.replace(/\/+$/, '');
  return `http://127.0.0.1:${process.env.PORT || 3000}`;
}

/**
 * ยิง HTTP Ping ไปยัง URL ของตัวเองทุก 10 นาที
 * (Render / Replit / Glitch ฟรีจะหลับถ้าไม่มี request เข้ามา)
 */
function startSelfPing() {
  const url = `${resolveSelfUrl()}/ping`;
  console.log(`[selfping] เปิดใช้งานแล้ว: ${url} ทุก ${config.selfPingIntervalMs / 60000} นาที`);

  const ping = async () => {
    try {
      const startedAt = Date.now();
      const response = await fetch(url, { method: 'GET', headers: { 'user-agent': 'noxvalis-selfping' } });
      console.log(`[selfping] ${response.status} ${response.statusText} (${Date.now() - startedAt}ms) ${url}`);
    } catch (error) {
      console.warn(`[selfping] ping ไม่สำเร็จ: ${error.message}`);
    }
  };

  // ping แรกหลังบูต 15 วินาที แล้ววนทุก 10 นาที
  setTimeout(ping, 15 * 1000);
  const timer = setInterval(ping, config.selfPingIntervalMs);
  timer.unref?.();
  return timer;
}

module.exports = { startSelfPing, resolveSelfUrl };

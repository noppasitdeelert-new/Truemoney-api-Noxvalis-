'use strict';

const fs = require('fs');
const path = require('path');

/** โหลดทุกไฟล์ในโฟลเดอร์ events/ แล้วผูกกับ client */
function loadEvents(client) {
  const baseDir = path.join(__dirname, '..', 'events');
  if (!fs.existsSync(baseDir)) {
    console.warn('[events] ไม่พบโฟลเดอร์ events/');
    return;
  }

  let loaded = 0;
  for (const fileName of fs.readdirSync(baseDir).filter((file) => file.endsWith('.js'))) {
    const filePath = path.join(baseDir, fileName);
    try {
      delete require.cache[require.resolve(filePath)];
      const event = require(filePath);
      if (!event || !event.name || typeof event.execute !== 'function') {
        console.warn(`[events] ข้ามไฟล์ที่ไม่ถูกฟอร์แมต: ${fileName}`);
        continue;
      }
      if (event.once) {
        client.once(event.name, (...args) => event.execute(client, ...args));
      } else {
        client.on(event.name, (...args) => event.execute(client, ...args));
      }
      loaded += 1;
    } catch (error) {
      console.error(`[events] โหลด ${fileName} ไม่สำเร็จ: ${error.message}`);
    }
  }

  console.log(`[events] โหลด event ทั้งหมด ${loaded} รายการ`);
}

module.exports = { loadEvents };

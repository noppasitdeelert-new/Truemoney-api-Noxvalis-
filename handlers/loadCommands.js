'use strict';

const fs = require('fs');
const path = require('path');

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.name.endsWith('.js')) files.push(full);
  }
  return files;
}

/** โหลดทุกไฟล์ในโฟลเดอร์ commands/ เข้า client.commands */
function loadCommands(client) {
  const baseDir = path.join(__dirname, '..', 'commands');
  if (!fs.existsSync(baseDir)) {
    console.warn('[commands] ไม่พบโฟลเดอร์ commands/');
    return client.commands;
  }

  let loaded = 0;
  for (const file of walk(baseDir)) {
    try {
      const command = require(file);
      if (!command || !command.data || typeof command.execute !== 'function') {
        console.warn(`[commands] ข้ามไฟล์ที่ไม่ถูก formato: ${path.relative(baseDir, file)}`);
        continue;
      }
      const name = command.data.name;
      if (client.commands.has(name)) {
        console.warn(`[commands] คำสั่งซ้ำชื่อ: ${name} (${path.relative(baseDir, file)})`);
      }
      client.commands.set(name, command);
      loaded += 1;
    } catch (error) {
      console.error(`[commands] โหลด ${path.relative(baseDir, file)} ไม่สำเร็จ: ${error.message}`);
    }
  }

  console.log(`[commands] โหลดคำสั่งทั้งหมด ${loaded} คำสั่ง`);
  return client.commands;
}

module.exports = { loadCommands, walk };

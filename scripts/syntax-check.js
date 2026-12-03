'use strict';

/** ตรวจ syntax ของทุกไฟล์ .js ในโปรเจกต์ด้วย node --check (ไม่ต้องใช้ token) */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const skip = new Set(['node_modules', 'data', '.git']);
const files = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.js')) files.push(full);
  }
}

walk(root);

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed += 1;
    console.error(`✖ ${path.relative(root, file)}`);
    console.error(result.stderr.split('\n').slice(0, 6).join('\n'));
  }
}

console.log(`ตรวจ ${files.length} ไฟล์ — ${failed ? `ผิดพลาด ${failed} ไฟล์` : 'ผ่านทั้งหมด ✅'}`);
process.exit(failed ? 1 : 0);

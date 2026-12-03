'use strict';

/**
 * ที่เก็บข้อมูลถาวรแบบไฟล์ JSON ในเครื่อง (./data/*.json)
 * - เขียนแบบ atomic (เขียนไฟล์ชั่วคราวแล้ว rename) กันไฟล์พังกลางทาง
 * - โหลดตอนบูต และ merge ค่า default ให้ทุกครั้ง (ข้อมูลไม่หายเมื่อรีสตาร์ท)
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// DATA_DIR ปรับได้ผ่าน env (เช่นชี้ไป persistent disk ของ Render / volume ของโฮสต์)
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepMerge(base, patch) {
  const out = isPlainObject(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(patch || {})) {
    out[key] = isPlainObject(value) && isPlainObject(out[key]) ? deepMerge(out[key], value) : value;
  }
  return out;
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function readJSON(file, fallback = {}) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    if (!raw.trim()) return clone(fallback);
    return JSON.parse(raw);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error(`[store] อ่านไฟล์ ${file} ไม่สำเร็จ: ${error.message}`);
    }
    return clone(fallback);
  }
}

function writeJSON(file, data) {
  ensureDirs();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
  return data;
}

class Collection {
  /**
   * @param {string} name ชื่อไฟล์ (ไม่ต้องมี .json) เช่น 'guilds' => data/guilds.json
   * @param {object} defaults ค่าเริ่มต้นต่อ 1 key (guildId)
   */
  constructor(name, defaults = {}) {
    ensureDirs();
    this.name = name;
    this.defaults = defaults;
    this.file = path.join(DATA_DIR, `${name}.json`);
    const loaded = readJSON(this.file, {});
    this.data = isPlainObject(loaded) ? loaded : {};
    // สร้างไฟล์จริงบนดิสก์ทันทีตั้งแต่บูต เพื่อให้ข้อมูลอยู่ถาวรแน่นอน
    writeJSON(this.file, this.data);
  }

  all() {
    return this.data;
  }

  keys() {
    return Object.keys(this.data);
  }

  has(id) {
    return Object.prototype.hasOwnProperty.call(this.data, id);
  }

  /** ข้อมูลดิบ (อ้างอิงจริง) — ใช้เมื่อจำเป็นต้องแก้ nested แล้วเรียก save() เอง */
  raw(id) {
    return this.has(id) ? this.data[id] : null;
  }

  /** สำเนาที่ merge default แล้ว — ปลอดภัยต่อการอ่าน */
  get(id) {
    return deepMerge(clone(this.defaults), this.raw(id) || {});
  }

  set(id, value) {
    this.data[id] = value;
    this.save();
    return value;
  }

  update(id, patch) {
    const next = deepMerge(this.get(id), clone(patch) || {});
    this.data[id] = next;
    this.save();
    return next;
  }

  delete(id) {
    if (!this.has(id)) return false;
    delete this.data[id];
    this.save();
    return true;
  }

  save() {
    writeJSON(this.file, this.data);
    return this.data;
  }
}

/* ------------------------- ค่าเริ่มต้นของการตั้งค่าต่อเซิร์ฟเวอร์ ------------------------- */

const guildDefaults = {
  guildId: null,
  guildName: null,
  verify: {
    roleIds: [], // ยศที่จะมอบเมื่อกดปุ่มยืนยัน (รองรับหลายยศ)
    autoRoleId: null, // ยศแบบไม่ต้องกดปุ่ม
    autoOnJoin: false, // true = มอบอัตโนมัติเมื่อสมาชิกเข้าเซิร์ฟเวอร์
    panelChannelId: null,
    logChannelId: null,
  },
  ticket: {
    categoryId: null,
    supportRoleIds: [], // ยศ Support มากกว่า 1 ยศ
    logChannelId: null,
    counter: 0,
  },
  honeypot: {
    enabled: false,
    channelId: null,
    logChannelId: null,
    count: 0,
  },
  oauth: {
    clientId: null,
    clientSecret: null,
    redirectUri: null,
    roleIds: [],
    logChannelId: null,
    panelChannelId: null,
  },
  announceChannelId: null,
  backupChannelId: null,
};

const guilds = new Collection('guilds', guildDefaults);
const giveaways = new Collection('giveaways', {});
const tickets = new Collection('tickets', {});
const oauthTokens = new Collection('oauth', {});
const locks = new Collection('locks', {});

/* ------------------------- Backup: data/backups/<guildId>/<backupId>.json ------------------------- */

function guildBackupDir(guildId) {
  const dir = path.join(BACKUP_DIR, String(guildId));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function saveBackup(guildId, backupId, payload) {
  const file = path.join(guildBackupDir(guildId), `${backupId}.json`);
  writeJSON(file, payload);
  return file;
}

function readBackup(guildId, backupId) {
  const file = path.join(guildBackupDir(guildId), `${backupId}.json`);
  if (!fs.existsSync(file)) return null;
  return readJSON(file, null);
}

function listBackups(guildId) {
  const dir = guildBackupDir(guildId);
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      const data = readJSON(path.join(dir, file), null);
      return data && data.backupId
        ? {
            backupId: data.backupId,
            createdAt: data.createdAt,
            createdBy: data.createdBy,
            size: data.size ?? null,
          }
        : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.createdAt - a.createdAt);
}

module.exports = {
  ROOT,
  DATA_DIR,
  BACKUP_DIR,
  Collection,
  readJSON,
  writeJSON,
  deepMerge,
  guilds,
  giveaways,
  tickets,
  oauthTokens,
  locks,
  guildBackupDir,
  saveBackup,
  readBackup,
  listBackups,
  guildDefaults,
};

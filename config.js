'use strict';

/**
 * ค่าคงที่ของบอททั้งหมด
 * ห้ามแก้ ownerId ถ้าไม่ต้องการเปลี่ยนเจ้าของบอท
 */
module.exports = {
  // เจ้าของบอท (Owner Bypass): ใช้งานได้ทุกคำสั่งและข้ามคูลดาวน์/สิทธิ์ทั้งหมด
  ownerId: '1497481945284874330',

  // สีของ embed ที่ใช้ทั้งโปรเจกต์
  colors: {
    main: 0x5865f2,
    success: 0x57f287,
    error: 0xed4245,
    warn: 0xfee75c,
    music: 0x9b59b6,
    ticket: 0x2ecc71,
    giveaway: 0xff73fa,
    oauth: 0x00b0f4,
    backup: 0xe67e22,
    honeypot: 0xe74c3c,
  },

  // ระยะเวลาคูลดาวน์พื้นฐาน (มิลลิวินาที) — Owner ข้ามทั้งหมด
  cooldownMs: 3000,

  // Self-ping ทุก 10 นาที
  selfPingIntervalMs: 10 * 60 * 1000,

  // ชื่อไฟล์/โฟลเดอร์เก็บข้อมูลถาวร
  dataDir: 'data',
};

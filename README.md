# Noxvalis Discord Bot (discord.js v14 + JSON storage)

บอท Discord ฉบับสมบูรณ์ เก็บข้อมูลทั้งหมดลงไฟล์ JSON ในเครื่อง (`./data/*.json`) แบบถาวร
ข้อมูลไม่หายเมื่อรีสตาร์ทบอท หรือรัน `node index.js` ซ้ำหลายครั้ง

> **เจ้าของบอท (Bot Owner):** `1497481945284874330`

---

## ⚠️ อ่านก่อน: โทเค็นบอทที่ส่งมาในแชต

โทเค็นบอทที่คุณวางมาในข้อความ **ถือว่ารั่วแล้ว** (visible ในประวัติแชต/ระบบ)
กรุณาทำตามนี้ทันที:

1. ไปที่ [Discord Developer Portal](https://discord.com/developers/applications) → เลือกแอป → **Bot**
2. กด **Reset Token** แล้วคัดลอกโทเค็นใหม่
3. เอาโทเค็นใหม่ใส่ในไฟล์ `.env` ของเครื่องคุณเอง (ไฟล์ `.env` ถูก ignore อยู่แล้ว)
4. ห้าม commit / โพสต์ / แชร์โทเค็นอีก

ในโปรเจกต์นี้ **ไม่มีการเขียนโทเค็นลงในไฟล์ใด ๆ**

---

## 1. โครงสร้างโปรเจกต์

```
(Repo นี้มีเฉพาะ Discord Bot — ไฟล์ทั้งหมดอยู่ที่ root)
├── index.js                  # จุดเริ่มต้น: โหลดคำสั่ง/event, เปิดเว็บเซิร์ฟเวอร์, self-ping, ล็อกอิน
├── config.js                 # Owner ID, สี, คูลดาวน์, ข้อมูลพื้นฐาน
├── package.json
├── render.yaml              # Blueprint สำหรับ deploy บน Render
├── Dockerfile / .dockerignore # สำหรับโฮสต์ที่รองรับ Docker (Koyeb/Fly.io/self-host)
├── .env.example             # ตัวอย่างตัวแปร environment
│
├── handlers/                 # ตัวจัดการระบบหลัก
│   ├── loadCommands.js       # โหลด commands/ แบบ recursive
│   ├── loadEvents.js         # โหลด events/
│   ├── music.js              # คิวเพลง (join voice, play, skip, pause...)
│   ├── giveaways.js          # สร้าง/จบ/reroll giveaway + ตั้งเวลาใหม่ตอนบูต
│   ├── backups.js            # serialize/restore โครงสร้างเซิร์ฟเวอร์
│   ├── oauth.js              # OAuth2 login/callback + บันทึก token
│   ├── roleCheck.js          # ตรวจยศบอท + DM เจ้าของเซิร์ฟเวอร์
│   ├── selfPing.js           # ยิง HTTP ping ตัวเองทุก 10 นาที
│   └── webServer.js          # Express: /, /ping, /health, /oauth/*
│
├── commands/                 # Slash commands (15 คำสั่ง)
│   ├── music/{play,skip,stop,pause,resume,queue}.js
│   ├── verify/verify.js
│   ├── oauth/oauth.js
│   ├── ticket/ticket.js
│   ├── giveaway/giveaway.js
│   └── moderation/{announce,lock,unlock,honeypot,backup}.js
│
├── events/
│   ├── ready.js              # ลงทะเบียนคำสั่ง + ตรวจยศ + กู้เวลา giveaway
│   ├── interactionCreate.js  # คำสั่ง + ปุ่ม (verify/ticket/giveaway) + คูลดาวน์
│   ├── messageCreate.js      # Honeypot: เตะทันทีที่พิมพ์ในห้องกับดัก
│   ├── guildCreate.js        # ตรวจยศบอทเมื่อเข้าเซิร์ฟเวอร์ใหม่
│   └── guildMemberAdd.js     # Auto Role เมื่อสมาชิกเข้า
│
├── utils/
│   ├── store.js              # JSON store (atomic write + merge default)
│   └── helpers.js            # embed, permission, duration, random winners...
│
├── scripts/syntax-check.js   # ตรวจ syntax ทุกไฟล์: npm run check
└── data/                     # สร้างอัตโนมัติ (ข้อมูลถาวร)
    ├── guilds.json           # การตั้งค่าต่อเซิร์ฟเวอร์ (verify/ticket/honeypot/oauth)
    ├── tickets.json          # Ticket ที่เปิดอยู่
    ├── giveaways.json        # กิจกรรม + ผู้เข้าร่วม + ผู้ชนะ
    ├── oauth.json            # token ของผู้ยืนยัน OAuth2 (แยกตาม Server ID / User ID)
    ├── oauthStates.json      # state ของ OAuth2 (หมดอายุ 10 นาที)
    ├── locks.json            # สถานะห้องที่ถูกล็อก + สิทธิ์เดิมก่อนล็อก
    └── backups/<guildId>/<backupId>.json   # Backup แยกตาม Server ID
```

### การเก็บข้อมูลให้อยู่ถาวร

- ทุกไฟล์ใน `data/` อ่านขึ้น memory ตอนบูต แล้ว **merge ค่า default** ให้เสมอ
- ทุกครั้งที่แก้ไข จะเขียนแบบ **atomic** (เขียนไฟล์ `.tmp` แล้ว rename) กันไฟล์พังกลางทาง
- รัน `node index.js` ซ้ำ หรือรีสตาร์ทบอท ข้อมูลเดิมจะถูกโหลดกลับมาและไม่หาย
- `data/` ถูก ignore ใน git (ไม่ควร commit ข้อมูลผู้ใช้/token)

> **หมายเหตุ Render Free:** พื้นที่ดิสก์เป็นแบบชั่วคราว — ข้อมูลจะอยู่ข้ามการรีสตาร์ท/รันซ้ำ
> แต่จะหายเมื่อ **deploy ใหม่หรือ rebuild** ถ้าต้องการ持久จริงบน Render ให้เพิ่ม **Persistent Disk**
> (แผนเสียเงิน) mount ที่ `/data` แล้วตั้ง env `DATA_DIR=/data` — หรือสำรองไฟล์ `data/` ออกไปเป็นระยะ
> (`/backup create` ส่งไฟล์ JSON ออกมาได้)

---

## 2. การติดตั้งและรัน

ต้องมี **Node.js 18.17+** (แนะนำ Node 20) และ **ffmpeg** สำหรับระบบเพลง
(โปรเจกต์ใช้ `ffmpeg-static` จึงมักไม่ต้องลง ffmpeg เอง แต่ถ้าเล่นเพลงไม่ได้ให้ติดตั้ง ffmpeg ในเครื่อง)

```bash
npm install

# คัดลอกไฟล์ตัวอย่าง แล้วใส่ค่าจริง
cp .env.example .env
# แก้ .env: DISCORD_TOKEN=..., PUBLIC_URL=..., (ถ้าใช้ OAuth) OAUTH_*

# ตรวจ syntax ทั้งโปรเจกต์ (ไม่ต้องใช้โทเค็น)
npm run check

# รันบอท
node index.js
```

หรือ `npm start`

### ตัวแปร environment

| ตัวแปร | จำเป็น | คำอธิบาย |
|---|---|---|
| `DISCORD_TOKEN` | ✅ | โทเค็นบอท (หลัง Reset แล้ว) |
| `PUBLIC_URL` | แนะนำ | URL สาธารณะของแอป ใช้ self-ping + ลิงก์ OAuth (Render ใส่ `RENDER_EXTERNAL_URL` ให้อัตโนมัติ) |
| `PORT` | – | พอร์ตเว็บเซิร์ฟเวอร์ (ค่าเริ่มต้น 3000, Render กำหนดให้) |
| `GUILD_ID` | – | ถ้าตั้ง บอทจะลงทะเบียน slash commands ในเซิร์ฟเวอร์นี้ทันที (เห็นเร็ว) ถ้าไม่ตั้งจะลงแบบ global (รอถึง 1 ชั่วโมง) |
| `OAUTH_CLIENT_ID` | – | Client ID ของแอปสำหรับ OAuth2 |
| `OAUTH_CLIENT_SECRET` | – | Client Secret (เก็บใน environment เท่านั้น ไม่รับผ่านคำสั่ง) |
| `OAUTH_REDIRECT_URI` | – | `<PUBLIC_URL>/oauth/callback` |
| `DATA_DIR` | – | โฟลเดอร์เก็บข้อมูล JSON (เช่น `/data` เมื่อ mount persistent disk) ค่าเริ่มต้น `./data` |

---

## 3. กฎหลักและระบบพื้นฐาน

### 3.1 Owner Bypass
ผู้ใช้ ID `1497481945284874330`:
- ใช้ได้ทุกคำสั่ง
- ข้ามคูลดาวน์ทั้งหมด
- ข้ามการเช็คสิทธิ์ Manage Server / Manage Channels / Manage Roles
- `announce` ใช้ได้เฉพาะ Owner เท่านั้น (คนอื่นใช้ไม่ได้แม้เป็นเจ้าของเซิร์ฟเวอร์)

### 3.2 Self-Ping ทุก 10 นาที
- `handlers/selfPing.js` ยิง `GET <PUBLIC_URL>/ping` ทุก 10 นาที (ping แรกหลังบูต 15 วินาที)
- Express เปิดที่ `0.0.0.0:PORT` มี routes:
  - `GET /` , `GET /ping` , `GET /health` → `{ ok, bot, guilds, uptime, time }`
  - `GET /oauth/login?g=<guildId>` → redirect ไป Discord authorize
  - `GET /oauth/callback?code=&state=` → แลก token / มอบยศ / DM owner / บันทึก JSON

### 3.3 แจ้งเตือนเมื่อยศบอทอยู่ต่ำสุด
เมื่อบอทออนไลน์ (`ready`) และเมื่อเข้าเซิร์ฟเวอร์ใหม่ (`guildCreate`):
- ตรวจยศสูงสุดของบอทเทียบกับยศอื่น ถ้าอยู่ต่ำสุด หรือต่ำกว่ายศที่บอทต้องจัดการ
  (ยศ verify / ticket / oauth ที่ตั้งค่าไว้) จะ **DM เจ้าของเซิร์ฟเวอร์ทันที**
- บอทพยายาม **เลื่อนยศตัวเองขึ้นให้สูงที่สุดเท่าที่สิทธิ์ทำได้** (best effort)
  แล้วแจ้งผลใน DM ว่าเลื่อนสำเร็จหรือต้องทำมือ
- DM มีขั้นตอนแก้ไขแบบทีละขั้น (Server Settings → Roles → ลากยศบอทขึ้นบนสุด)

---

## 4. รายการคำสั่งและวิธีใช้

### 🎵 ระบบฟังเพลง (6)
| คำสั่ง | รายละเอียด |
|---|---|
| `/play query:<ชื่อเพลงหรือลิงก์>` | เล่นเพลง/เพิ่มเข้าคิว (รองรับ playlist) |
| `/skip` | ข้ามเพลงที่กำลังเล่น |
| `/stop` | หยุด ล้างคิว ออกจากห้องเสียง |
| `/pause` | หยุดชั่วคราว |
| `/resume` | เล่นต่อ |
| `/queue` | ดูคิวเพลงทั้งหมด |

ต้องเข้าห้องเสียงก่อนใช้ และบอทต้องมีสิทธิ์ Connect/Speak

### ✅ ระบบยืนยันตัวตน (แบบมีปุ่ม / ไม่มีปุ่ม)
| คำสั่ง | รายละเอียด |
|---|---|
| `/verify setup roles:<roleId,...> [channel]` | ตั้งยศ + ส่งแผงปุ่มยืนยัน (แบบมีปุ่ม) |
| `/verify auto role:<role> [on_join:true/false]` | ตั้งยศอัตโนมัติแบบไม่ต้องกดปุ่ม (`on_join` = มอบเมื่อสมาชิกเข้า) |
| `/verify grantall` | มอบยศอัตโนมัติให้สมาชิกทุกคนที่ยังไม่มี |
| `/verify panel [channel]` | ส่งแผงยืนยันซ้ำ |
| `/verify status` | ดูการตั้งค่า |
| `/verify reset` | ล้างการตั้งค่า verify |

ปุ่มยืนยัน (`ยืนยันตัวตน`) ให้ยศทั้งหมดที่ตั้งไว้ทันที

### 🔐 ระบบ OAuth2 + เก็บ Token
| คำสั่ง | รายละเอียด |
|---|---|
| `/oauth config client_id:<id> redirect_uri:<url> [roles:<roleId,...>] [log_channel]` | ตั้งค่า OAuth2 |
| `/oauth panel [channel]` | ส่งแผงปุ่มลิงก์ยืนยันตัวตน |
| `/oauth status` | ดูสถานะ + จำนวนผู้ยืนยัน + ลิงก์ |
| `/oauth list` | ดูรายชื่อผู้ยืนยันตัวตน (20 คนล่าสุด) |

ขั้นตอน:
1. Developer Portal → **OAuth2** → ใส่ Redirect URI: `https://your-app.onrender.com/oauth/callback`
2. ตั้ง env `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `OAUTH_REDIRECT_URI` (และ `PUBLIC_URL`)
3. `/oauth config` → `/oauth panel`
4. ผู้ใช้กดปุ่ม → Discord authorize → กลับมาที่ callback → บอทมอบยศ + DM เจ้าของบอท + บันทึก `data/oauth.json`

ข้อมูลที่บันทึก (ใช้ย้ายสมาชิก/กู้เซิร์ฟเวอร์กรณีมีปัญหา): access token, refresh token, scope,
เวลาหมดอายุ, ยศที่มอบ, guild/user id, IP/user-agent
**Access token ถูกส่งเข้า DM เจ้าของบอท, refresh token เก็บในไฟล์ JSON เท่านั้น (ไม่ส่งใน DM)**

สิ่งที่ callback ทำให้ครบวงจร:
- ตรวจ `state` (สุ่ม 24 ไบต์, อายุ 10 นาที, **ใช้ซ้ำไม่ได้**) กัน CSRF
- แลก `code` เป็น token ที่ `https://discord.com/api/oauth2/token`
- ดึงโปรไฟล์ผู้ใช้จาก `/users/@me`
- **ถ้าผู้ใช้ยังไม่อยู่ในเซิร์ฟเวอร์ → ใช้ scope `guilds.join` ดึงเข้ามา** (`PUT /guilds/{id}/members/{user}`)
- มอบยศทั้งหมดที่ตั้งไว้ (ข้ามยศที่บอทจัดการไม่ได้ + รายงานใน DM)
- ส่ง DM เจ้าของบอท + ส่ง log ลงห้อง `log_channel` ที่ตั้งไว้
- บันทึกลง `data/oauth.json` (atomic write) + แสดงหน้า HTML สำเร็จ/ผิดพลาดให้ผู้ใช้
- ต่ออายุ token ได้ด้วย `refreshToken(guildId, userId)` ใน `handlers/oauth.js`

ทดสอบทั้ง flow แบบไม่ใช้บอทจริง (stub Discord API):
```bash
npm run selftest   # ตรวจ login → callback → ยศ → guilds.join → DM → JSON → refresh → state ซ้ำ
```

### 🎫 ระบบ Ticket (Support หลายยศ)
| คำสั่ง | รายละเอียด |
|---|---|
| `/ticket setup category:<หมวดหมู่> support_roles:<roleId,...> [log_channel]` | ตั้งค่า Ticket + รองรับ **หลายยศ Support** |
| `/ticket panel [channel]` | ส่งแผงเปิด Ticket |
| `/ticket close` | ปิด/ลบ Ticket (ทีม Support เท่านั้น) |
| `/ticket add user:<@user>` | เพิ่มสมาชิกเข้า Ticket |
| `/ticket remove user:<@user>` | เอา สมาชิกออกจาก Ticket |
| `/ticket status` | ดูการตั้งค่า |

- กดปุ่ม `🎫 เปิด Ticket` → สร้างห้องใต้หมวดหมู่ โดยให้เจ้าของ Ticket + ยศ Support ทั้งหมดเห็นและตอบได้
- ในห้องมีปุ่ม `🔒 ปิด / ลบ Ticket` (ทีม Support กดได้) → บันทึกสถานะ + log + ลบห้องใน 5 วินาที

### 🎁 ระบบ Giveaways
| คำสั่ง | รายละเอียด |
|---|---|
| `/giveaway start prize:<ของรางวัล> duration:<10m/2h/1d> winners:<จำนวน> [description] [channel]` | สร้างกิจกรรม |
| `/giveaway end message_id:<id>` | จบก่อนเวลา + สุ่มผู้ชนะทันที |
| `/giveaway reroll message_id:<id> [winners]` | สุ่มผู้ชนะใหม่ |
| `/giveaway list` | ดูกิจกรรมทั้งหมด |

- ปุ่มเข้าร่วม (`เข้าร่วมกิจกรรม`) — กันเข้าร่วมซ้ำ
- สุ่มผู้ชนะอัตโนมัติเมื่อหมดเวลา
- ถ้าบอทรีสตาร์ท **ตั้งเวลาใหม่ให้กิจกรรมที่ยังไม่จบอัตโนมัติ** (`restoreGiveawayTimers`)

### 📢 ระบบประกาศ (เฉพาะเจ้าของบอท)
| คำสั่ง | รายละเอียด |
|---|---|
| `/announce channel:<ห้อง> message:<ข้อความ> [title] [color] [image] [footer] [plain:true]` | ส่งประกาศ (ข้อความธรรมดา หรือ Embed) |

`plain:true` + ไม่มี title/image/footer = ส่งข้อความธรรมดา

### 🔒 ระบบล็อกห้อง
| คำสั่ง | รายละเอียด |
|---|---|
| `/lock [channel] [reason]` | ล็อกห้อง (@everyone พิมพ์ไม่ได้) + บันทึกสิทธิ์เดิม |
| `/unlock [channel]` | คืนสิทธิ์เดิมก่อนถูกล็อก (หรือ reset เป็นค่าเริ่มต้น) |

### 💾 Backup & Restore
| คำสั่ง | รายละเอียด |
|---|---|
| `/backup create` | สำรองโครงสร้างเซิร์ฟเวอร์ + แนบไฟล์ JSON ให้ดาวน์โหลด |
| `/backup list` | ดูรายการ Backup |
| `/backup info backup_id:<id>` | ดูรายละเอียด |
| `/backup restore backup_id:<id> [wipe:true]` | กู้คืนโครงสร้างกลับให้เหมือนเดิม |

สำรอง: ชื่อ/ไอคอนเซิร์ฟเวอร์, ยศ (ชื่อ/สี/สิทธิ์/ตำแหน่ง), หมวดหมู่+ห้อง (ชื่อ/ประเภท/ตำแหน่ง/หัวข้อ/slowmode),
permission overwrites, และการตั้งค่าระบบ (verify/ticket/honeypot/oauth)

ไฟล์: `data/backups/<guildId>/<backupId>.json`
กู้คืน: จับคู่ยศ/ห้องด้วยชื่อ สร้างที่ขาด อัปเดตของเดิม และตั้งสิทธิ์ตามชื่อยศ
`wipe:true` จะลบห้องที่ไม่มีใน Backup ด้วย (**ระวังข้อมูลหาย**)

### 🍯 ระบบ Honeypot
| คำสั่ง | รายละเอียด |
|---|---|
| `/honeypot enable channel:<ห้องกับดัก> [log_channel]` | เปิดระบบ + ตั้งห้องกับดัก |
| `/honeypot disable` | ปิดระบบ |
| `/honeypot status` | ดูสถานะ + ยอดรวมคนถูกเตะ |
| `/honeypot reset` | รีเซ็ตยอดนับ |

เมื่อมีคนพิมพ์ในห้องกับดัก → **เตะทันที** (ยกเว้นเจ้าของบอท/เจ้าของเซิร์ฟเวอร์/ผู้มี Administrator/บอท),
ลบข้อความ, เพิ่มยอดนับ, อัปเดต topic ของห้องเป็น `🍯 Honeypot — มีคนถูกเตะไปแล้ว N คน`
และส่ง log (ยอดถูกบันทึกถาวรใน `data/guilds.json`)

---

## 5. Hosting: Cloudflare / Render / โฮสต์ฟรี 24 ชั่วโมง

### ❌ Cloudflare Workers ใช้กับบอทนี้ไม่ได้
บอทนี้เป็น **gateway bot** (ต่อ WebSocket กับ Discord ค้างไว้ 24 ชม. เพื่อรับ event เช่น ข้อความ honeypot, ปุ่ม, คำสั่ง)
- Discord **บล็อก Cloudflare Workers ไม่ให้ต่อ Gateway** โดยเจตนา — Workers รับได้เฉพาะ HTTP interactions (slash command แบบ webhook) เท่านั้น ไม่มี message events / voice
- **Cloudflare Containers** รัน Node ได้จริง แต่ต้องใช้ **Workers Paid $5/เดือน** และไม่มี free tier
- สรุป: ไม่มีทางรันบอทนี้บน Cloudflare แบบฟรีได้ (ถ้าอยากได้ฟรีจริงต้องเปลี่ยนสถาปัตยกรรมเป็น HTTP-only ซึ่งจะเสียฟีเจอร์ honeypot/เพลง/ปุ่มบางส่วน)

### ✅ โฮสต์ฟรี 24 ชั่วโมงที่รัน Node.js ได้ (แนะนำ)

> 🚀 **ขั้นตอนแบบกดตามได้ทีละสเต็ป: ดู [DEPLOY.md](DEPLOY.md)** (FadeHost = GitHub deploy 24/7 ไม่ต้องต่ออายุ)

เลือกตัวใดตัวหนึ่ง — ทั้งหมดรับอัปโหลดไฟล์/`npm start` และไม่หลับเมื่อไม่มีคนใช้:

| โฮสต์ | RAM | ต้องต่ออายุ | เหมาะกับ |
|---|---|---|---|
| **FadeHost** (`fadehost.com`) | 256 MB | ไม่ต้อง | บอททั่วไป (ไม่เล่นเพลง) |
| **Wispbyte** | 512 MB | ล็อกอินทุก 14 วัน | บอท + เพลง |
| **Enzonic** | 512 MB | ไม่ต้อง | บอท + เพลง |
| **Botkeep** | 512 MB | ไม่ต้อง | บอท + เพลง |
| **Bot-Hosting.net** | 256 MB | กด Renew ทุก 4 วัน | บอททั่วไป |
| **ACLClouds** | 315 MB | ต่ออายุทุก 4 วัน | บอททั่วไป |

> **RAM:** บอทเปล่าใช้ราว 80–150 MB แต่ตอนเล่นเพลง ffmpeg กินเพิ่มอีก ~50–100 MB
> ถ้าจะใช้ระบบเพลง แนะนำโฮสต์ **512 MB** ขึ้นไป (Wispbyte / Enzonic / Botkeep)

### ขั้นตอนอัปโหลด (ใช้ได้กับโฮสต์ Pterodactyl ทุกเจ้า)
1. สมัครฟรี (ไม่ต้องใช้บัตร) → สร้าง server ประเภท **Node.js** (เลือก Node 20)
2. อัปโหลด **ไฟล์ทั้งหมดใน repo นี้** (ไม่ต้องอัป `node_modules/`, `data/`, `.env`) ผ่าน File Manager หรือ SFTP
   - ทางเลือก: อัปเป็นไฟล์ zip แล้วแตกใน File Manager
3. ตั้งค่าใน panel:
   - **Startup command:** `node index.js` (หรือ `npm start`)
   - **Environment Variables:** `DISCORD_TOKEN=<โทเค็นใหม่>`, `PUBLIC_URL=https://<โดเมนที่โฮสต์ให้>` (ถ้ามี), `GUILD_ID=<id เซิร์ฟเวอร์>` (ถ้าต้องการให้คำสั่งขึ้นทันที), และ `OAUTH_*` ถ้าใช้ OAuth2
4. กด **Start** → ดู Console ต้องเห็น `[ready] ล็อกอินสำเร็จ ...`
5. เปิด `https://<โดเมน>/health` ต้องได้ `{"ok":true,"bot":"..."}`

> โฮสต์แบบ panel ส่วนใหญ่มี ffmpeg ให้อยู่แล้ว ถ้าเล่นเพลงไม่ได้ให้ติดตั้ง ffmpeg หรือใช้ `npm install` ให้ `ffmpeg-static` ดาวน์โหลด binary (ต้องอนุญาต install scripts)

### 🐳 ทางเลือก: Docker / Koyeb / Fly.io
มี [`Dockerfile`](Dockerfile) พร้อมใช้ (ติดตั้ง ffmpeg ให้ในตัว) — clone repo แล้ว build:
```bash
docker build -t noxvalis-bot .
docker run -d --restart unless-stopped -p 3000:3000 \
  -e DISCORD_TOKEN=... -e PUBLIC_URL=https://... \
  -v "$PWD/data:/app/data" noxvalis-bot
```
หรือ push ขึ้น GitHub แล้วสร้าง service บน Koyeb/Fly.io ด้วย Dockerfile นี้ (ต้องมีบัญชีของคุณเอง)

### Render (ถ้าอยากใช้)
[`render.yaml`](render.yaml) พร้อมใช้: push ขึ้น GitHub → Render → **New → Blueprint** → เลือก repo → ใส่ `DISCORD_TOKEN` + `PUBLIC_URL=https://<app>.onrender.com`

> Render Free **sleep เมื่อไม่มี request** (self-ping ช่วยได้บางส่วน) และดิสก์เป็นชั่วคราว — deploy ใหม่ข้อมูล `data/` จะหาย
> โฮสต์ bot panel ข้างบนเก็บไฟล์ใน volume ของเซิร์ฟเวอร์ จึงเหมาะกับ requirement "ข้อมูลไม่หาย" มากกว่า

### การอัปเดตคำสั่ง Slash
บอทลงทะเบียนคำสั่งอัตโนมัติทุกครั้งที่บูต (`ready`) — ไม่ต้องมีไฟล์ deploy แยก
ถ้าตั้ง `GUILD_ID` คำสั่งจะขึ้นในเซิร์ฟเวอร์นั้นทันที

---

## 6. รัน 24/7 (ไม่หลับ)

เลือกวิธีใดวิธีหนึ่ง:

### ก. โฮสต์บอทฟรีแบบ panel (ง่ายสุด)
ใช้ตามหัวข้อ 5 — เลือกเจ้าที่ **ไม่ต้องกด Renew** (FadeHost / Enzonic / Botkeep / Wispbyte)
เซิร์ฟเวอร์เขารัน process ค้างไว้ 24/7 อยู่แล้ว ไม่ต้องใช้ self-ping

### ข. PM2 บน VPS / Oracle Cloud Always Free
```bash
npm install
npm i -g pm2
pm2 start ecosystem.config.js     # autorestart + max_memory_restart 450M
pm2 save && pm2 startup           # เริ่มเองหลังรีบูต
pm2 logs noxvalis-bot             # ดู log
pm2 monit                         # ดู CPU/RAM
```
ถ้าดิสก์เป็น persistent ให้ตั้ง `DATA_DIR=/path/บนดิสก์` ใน `.env`

### ค. systemd (เสถียรที่สุดบน Linux)
```bash
sudo cp deploy/noxvalis-bot.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now noxvalis-bot
sudo journalctl -u noxvalis-bot -f
```
(แก้ path `/opt/noxvalis-bot` ใน unit ให้ตรงกับที่วางโปรเจกต์)

### ง. Docker (restart อัตโนมัติ)
```bash
docker build -t noxvalis-bot .
docker run -d --name noxvalis --restart unless-stopped -p 3000:3000 \
  --env-file .env -v "$PWD/data:/app/data" noxvalis-bot
```

### ตรวจว่ายังออนไลน์ 24/7
- `GET /health` → `{"ok":true,"bot":"...","guilds":n,"uptime":...}`
- ตั้ง uptime monitor (UptimeRobot / BetterStack ฟรี) ยิง `/health` ทุก 5 นาที
- ระบบ self-ping ทุก 10 นาทีในตัวบอทช่วยกันแพลตฟอร์มฟรีหลับ

> ผมไม่สามารถเปิด process ค้างไว้แทนคุณได้หลังจบแชตนี้ — VM ของแชตเป็นแบบชั่วคราวและไม่มีโทเค็นที่ถูกต้อง
> ต้องรันบนโฮสต์/เครื่องของคุณด้วยคำสั่งข้างต้น

## 7. การตรวจสอบที่รันแล้ว / ข้อจำกัด

รันแล้วในเครื่องนี้:
- `node scripts/syntax-check.js` → **ผ่านทุกไฟล์**
- `npm install` → ติดตั้ง dependencies สำเร็จ
- บูตโดยไม่มีโทเค็น → โหลดคำสั่ง 15, event 5, เปิด Express ที่ 3000, สร้าง `data/*.json`
- `GET /health` → **HTTP 200** `{"ok":true,...}`
- `GET /oauth/login?g=...` และ `/oauth/callback` โดยไม่มี state → **HTTP 400** (หน้า error ที่อ่านรู้เรื่อง ไม่ crash)
- `npm run selftest` (OAuth end-to-end ด้วย stub Discord API) → **ผ่าน 12/12**: login 302 + state, state ปลอม 400,
  callback 200, มอบยศ, `guilds.join`, DM owner, log channel, บันทึก `oauth.json`, state ใช้ซ้ำไม่ได้, refresh token, ยังไม่ตั้งค่า → 500

ยังไม่ได้ทดสอบ (ต้องใช้บอทจริง/บัญชีจริง):
- การล็อกอิน Discord และคำสั่งทั้งหมดในเซิร์ฟเวอร์จริง
- การเล่นเพลง (ต้องมี ffmpeg + สิทธิ์ในห้องเสียง; YouTube อาจบล็อกได้)
- OAuth2 flow เต็มรูปแบบ (ต้องตั้งค่าแอป + secret)
- การ deploy จริงบน Render / FadeHost / Wispbyte / Enzonic / Botkeep / Cloudflare (ต้องใช้บัญชีของคุณ — ผมไม่มีสิทธิ์เข้าโฮสต์ของคุณ)
- Docker image ยังไม่ได้ build/รันในเครื่องนี้ (ไม่มี docker ใน VM) — Dockerfile ตรวจด้วยตาแล้วแต่ยังไม่ผ่านการ build จริง

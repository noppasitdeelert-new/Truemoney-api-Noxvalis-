# เอาโค้ดขึ้นโฮสต์ให้รัน 24/7 (ไม่ต้องใช้บัตร)

โค้ดบอทพร้อมรันอยู่บน GitHub แล้ว:
**https://github.com/noppasitdeelert-new/Truemoney-api-Noxvalis-** (branch `main`)

ดาวน์โหลด zip ตรงจาก GitHub (ลิงก์ถาวร ไม่หมดอายุ):
**https://github.com/noppasitdeelert-new/Truemoney-api-Noxvalis-/archive/refs/heads/main.zip**

> เหลือแค่ 2 อย่างที่ผมทำให้แทนไม่ได้ เพราะต้องล็อกอินบัญชีของคุณเอง:
> 1. **โทเค็นบอทใหม่** (ของเดิมที่เคยวางในแชตถือว่ารั่ว → Discord Developer Portal → Bot → **Reset Token**)
> 2. **สมัครโฮสต์** (ฟรี ไม่ใช้บัตร) แล้วกด Deploy

---

## ตัวเลือกที่แนะนำ

| โฮสต์ | RAM ฟรี | ต้องต่ออายุ | เหมาะกับ |
|---|---|---|---|
| **FadeHost** `fadehost.com` | 256 MB | ไม่ต้อง (24/7 จริง) + deploy จาก GitHub อัตโนมัติทุก push | บอททั่วไป — **เริ่มที่นี่ง่ายสุด** |
| **Botkeep** `botkeep.cloud` | 512 MB | ไม่ต้อง | บอท + ระบบเพลง |
| **Enzonic** `enzonic.com` | 512 MB | คลิก 1 ครั้ง/7 วัน | บอท + ระบบเพลง |
| **Wispbyte** | 512 MB | ล็อกอินทุก 14 วัน | บอท + ระบบเพลง |

> ระบบเพลงใช้ `ffmpeg` เพิ่มอีก ~50–100 MB ถ้าใช้ `play` บ่อย ๆ แนะนำ 512 MB (Botkeep / Enzonic / Wispbyte)
> ถ้าใช้แค่ verify / ticket / giveaway / honeypot → FadeHost 256 MB พอ

---

## ทางที่ 1 — FadeHost (GitHub deploy, 24/7 ไม่ต้องกดอะไรอีก)

1. สมัครที่ **https://fadehost.com** ด้วยอีเมล → **ยืนยันอีเมล** (free plan ต้องยืนยันก่อนสร้างบอท)
2. เมนู **Bots → Host a bot**
3. ใส่ค่า:
   - **Name:** `noxvalis-bot`
   - **Repository:** `https://github.com/noppasitdeelert-new/Truemoney-api-Noxvalis-`
   - **Branch:** `main`
   - **Plan:** `free`
   - **Start command:** `npm start` (ปกติตรวจจับเองจาก `package.json`)
4. แท็บ **Environment variables** ใส่:

   | Key | Value |
   |---|---|
   | `DISCORD_TOKEN` | โทเค็นใหม่ของคุณ |
   | `PUBLIC_URL` | `https://<ชื่อบอท>.fadehost.app` (ดูจากหน้า panel หลังสร้าง) |
   | `DATA_DIR` | `/data` (ดิสก์ 3 GB ของ FadeHost — ข้อมูล JSON อยู่ถาวร) |
   | `GUILD_ID` | (ไม่บังคับ) ID เซิร์ฟเวอร์ ถ้าอยากให้ slash commands ขึ้นทันที |
   | `OAUTH_CLIENT_ID` / `OAUTH_CLIENT_SECRET` / `OAUTH_REDIRECT_URI` | (ไม่บังคับ) ใช้เฉพาะระบบยืนยัน OAuth2 |

5. กด **Deploy** → เปิด **Console/Logs** ต้องเห็น `[ready] ล็อกอินสำเร็จ ...`
6. เปิด `https://<ชื่อบอท>.fadehost.app/health` ต้องได้ `{"ok":true,"bot":"...","guilds":n,...}`
7. ถ้าใช้ OAuth2: Discord Developer Portal → OAuth2 → **Redirects** เพิ่ม `https://<ชื่อบอท>.fadehost.app/oauth/callback`

หลังจากนี้ทุกครั้งที่ push ขึ้น `main` โฮสต์จะ deploy ให้เอง และข้อมูลใน `/data` ไม่หาย

---

## ทางที่ 2 — โฮสต์ panel ทั่วไป (Botkeep / Enzonic / Wispbyte / Bot-Hosting)

1. สมัครฟรี → สร้าง server ชนิด **Node.js 20**
2. อัปโหลดโค้ด: ใช้ **Import from GitHub** (ถ้ามี) หรืออัปไฟล์ zip จากลิงก์ด้านบนแล้วแตกใน File Manager
   - ไม่ต้องอัป `node_modules/`, `data/`, `.env` (บอทสร้างเอง)
3. **Startup command:** `npm start` หรือ `node index.js`
4. **Environment variables:** `DISCORD_TOKEN`, `PUBLIC_URL`, (ถ้าต้องการ) `GUILD_ID`, `OAUTH_*`
5. กด **Start** → Console ต้องเห็น `[ready] ล็อกอินสำเร็จ`
6. `https://<โดเมนที่โฮสต์ให้>/health` ต้องตอบ 200

> โฮสต์ panel ส่วนใหญ่มี ffmpeg ในระบบอยู่แล้ว ถ้าเล่นเพลงไม่ได้ให้รัน `npm install` ใหม่ใน Console
> (โปรเจกต์ใช้ `ffmpeg-static` ซึ่งดาวน์โหลด binary ตอน install)

---

## ตรวจว่าโค้ดพร้อมรันแล้ว (ทำไว้แล้วในเครื่องนี้)

```bash
npm ci          # ติดตั้ง dependencies ตาม package-lock.json
npm run check   # ตรวจ syntax 36 ไฟล์ → ผ่านทั้งหมด
npm run selftest# ทดสอบ OAuth2 flow ด้วย stub → ผ่าน 12 เคส
npm start       # บูต: 15 commands, 5 events, เว็บเซิร์ฟเวอร์ /health = 200
```

ผลที่ตรวจล่าสุด: `npm run check` ผ่าน 36/36, บูตแล้ว `/health` ตอบ `200 {"ok":true,...}` (ยังไม่ต่อ Discord เพราะไม่มีโทเค็น)

---

## ข้อควรระวัง

- **ห้ามโพสต์โทเค็นในแชต/ที่สาธารณะ** — ใส่ใน Environment Variables ของโฮสต์เท่านั้น ถ้าหลุดให้ Reset ทันที
- โฟลเดอร์ `data/` คือข้อมูลถาวร (settings, tickets, giveaways, oauth token, backups) — อย่าลบ และควรตั้ง `DATA_DIR` ไปที่ดิสก์ถาวรของโฮสต์
- ฟีเจอร์เพลงต้องเปิด permission **Connect / Speak** ในห้องเสียง และบอทต้องมีสิทธิ์ **Use External Emojis** ถ้าใช้ embed

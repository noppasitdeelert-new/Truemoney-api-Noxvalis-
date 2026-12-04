# Deploy 24/7 (VPS) — VEXIS

เป้าหมาย: เว็บและ API ออนไลน์ตลอด 24/7 พร้อม HTTPS, restart อัตโนมัติ และ backup

---

## 1. VPS ขั้นต่ำ

- Ubuntu 22.04/24.04, 2 vCPU, 2 GB RAM, 20 GB SSD
- เปิดพอร์ต 80/443 (และ SSH)
- Docker + Docker Compose v2

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER && newgrp docker
```

## 2. ตั้งค่าโปรเจกต์

```bash
sudo mkdir -p /opt/vexis && sudo chown $USER /opt/vexis
cd /opt/vexis
# อัปโหลดโปรเจกต์ (git clone หรือ scp ไฟล์ ZIP) ให้มี docker-compose.yml อยู่ที่นี้
cp .env.example .env
nano .env
```

ค่าที่ต้องแก้สำหรับ production

```env
NODE_ENV=production
API_PUBLIC_URL=https://vexis.example.com
FRONTEND_ORIGIN=https://vexis.example.com
TRUST_PROXY=true
POSTGRES_PASSWORD=<random-long-password>
JWT_SECRET=<openssl rand -base64 48>
ADMIN_EMAIL=owner@example.com
ADMIN_PASSWORD=<strong-password>
WEB_PORT=8080
PROVIDER_MODE=http            # เมื่อมีผู้ให้บริการแล้วเท่านั้น
```

```bash
docker compose up -d --build
docker compose exec backend npx tsx src/scripts/seedAdmin.ts
curl -s http://127.0.0.1:8080/api/v1/health
```

## 3. HTTPS ด้วย Caddy (ง่ายที่สุด)

`/etc/caddy/Caddyfile`

```caddyfile
vexis.example.com {
    encode gzip
    request_body {
        max_size 30MB
    }
    reverse_proxy 127.0.0.1:8080
}
```

```bash
sudo apt install -y caddy && sudo systemctl reload caddy
```

Caddy จะขอ certificate ให้อัตโนมัติและต่ออายุเอง

> ทางเลือก Nginx + certbot ก็ได้ โดย proxy `https://vexis.example.com` → `http://127.0.0.1:8080`
> (nginx container ของเราจัดการ `/api` ต่อให้ backend แล้ว)

## 4. ให้ระบบขึ้นเองหลัง reboot

`docker-compose.yml` ตั้ง `restart: unless-stopped` ไว้แล้ว และ Docker service เปิดตอน boot
ตรวจสอบ:

```bash
sudo systemctl enable docker
docker compose ps
```

ถ้าต้องการคุมผ่าน systemd (ทางเลือก) สร้าง `/etc/systemd/system/vexis.service`

```ini
[Unit]
Description=VEXIS Slip Verification Engine
Requires=docker.service
After=docker.service network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/vexis
ExecStart=/usr/bin/docker compose up -d
ExecStop=/usr/bin/docker compose down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now vexis
```

## 5. Backup อัตโนมัติ (ทุกวัน 02:00)

`/opt/vexis/backup.sh`

```bash
#!/usr/bin/env bash
set -euo pipefail
cd /opt/vexis
mkdir -p backups
STAMP=$(date +%F)
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-vexis}" "${POSTGRES_DB:-vexis}" \
  | gzip > "backups/db-${STAMP}.sql.gz"
docker run --rm -v vexis_uploads:/data -v /opt/vexis/backups:/backup alpine \
  tar czf "/backup/uploads-${STAMP}.tar.gz" -C /data .
find backups -type f -mtime +14 -delete
```

```bash
chmod +x backup.sh
(crontab -l 2>/dev/null; echo "0 2 * * * /opt/vexis/backup.sh >> /var/log/vexis-backup.log 2>&1") | crontab -
```

## 6. อัปเดตเวอร์ชันโดยไม่ลบข้อมูล

```bash
cd /opt/vexis
./backup.sh
docker compose pull            # ถ้าใช้ image จาก registry
docker compose up -d --build   # rebuild backend/frontend
docker compose logs -f backend # ตรวจว่า migration ผ่าน
```

- backend container รัน `prisma migrate deploy` ทุกครั้งที่เริ่ม → migration ใหม่ถูกใช้ก่อน API ทำงาน
- **ห้าม** `docker compose down -v` และห้าม `prisma migrate reset`
- ข้อมูลอยู่ใน volume `vexis_pgdata` และ `vexis_uploads`

## 7. Monitoring & troubleshooting

```bash
docker compose ps
docker compose logs --tail=200 backend
curl -s https://vexis.example.com/api/v1/health | jq
```

- ใช้ Uptime Kuma / Healthchecks.io ตรวจ `/api/v1/health` ทุก 1–5 นาที
- ถ้า memory ต่ำ: OCR ใช้ RAM ช่วงประมวลผล ควรมี ≥ 2 GB และจำกัดขนาดอัปโหลด
- ตั้ง log rotation ของ Docker: `/etc/docker/daemon.json` → `{"log-driver":"json-file","log-opts":{"max-size":"20m","max-file":"3"}}`

## 8. checklist ก่อนเปิดใช้งานจริง

- [ ] เปลี่ยน secret ทุกตัวใน `.env`
- [ ] HTTPS ทำงาน และ redirect จาก http → https
- [ ] ล็อกอิน admin ได้ และเปลี่ยนรหัสผ่านเริ่มต้น
- [ ] สร้าง API Token และทดสอบ `/slips/history`
- [ ] อ่านสลิปทดสอบ + ตรวจว่าได้ `UNVERIFIED`/`PENDING` (ไม่ใช่ VERIFIED) เมื่อไม่มี provider
- [ ] ตั้งค่า provider แล้วทดสอบ `VERIFIED` และ `DUPLICATE`
- [ ] backup ทำงานและทดสอบ restore
- [ ] `/api/v1/health` ถูก monitor

# ใช้กับโฮสต์ที่รองรับ Docker (หรือ Koyeb / Fly.io)
FROM node:20-bookworm-slim

# ffmpeg จำเป็นสำหรับระบบเพลง (บางโฮสต์ไม่มี ffmpeg ให้)
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY . .

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "index.js"]

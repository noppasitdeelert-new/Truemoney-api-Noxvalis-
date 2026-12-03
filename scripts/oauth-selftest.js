'use strict';

/**
 * ทดสอบระบบ OAuth2 (/oauth/login + /oauth/callback) แบบ end-to-end
 * โดยไม่ต้องใช้บอทจริง: stub Discord API (token / users/@me / guilds.join) และ client ของ discord.js
 *
 * รัน: node scripts/oauth-selftest.js
 * (ไม่แตะ data/ จริง — ใช้โฟลเดอร์ชั่วคราวผ่าน DATA_DIR)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const TEMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'noxvalis-oauth-'));
process.env.DATA_DIR = TEMP_DATA;
process.env.PORT = '0';
process.env.PUBLIC_URL = 'https://bot.example.com';
process.env.OAUTH_CLIENT_ID = '123456789012345678';
process.env.OAUTH_CLIENT_SECRET = 'test-secret';
process.env.OAUTH_REDIRECT_URI = 'https://bot.example.com/oauth/callback';
process.env.DISCORD_TOKEN = 'test-bot-token';

const realFetch = global.fetch;

const GUILD_ID = '900000000000000001';
const USER_ID = '111111111111111111';
const ROLE_ID = '700000000000000001';
const LOG_CHANNEL_ID = '600000000000000001';

/* ----------------------------- stubs ----------------------------- */

const state = { accessToken: 'AT-1', dms: [], logs: [], addedRoles: [], joined: false };

function json(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

global.fetch = async (url, options = {}) => {
  const target = String(url);
  const body = String(options.body || '');

  if (target.includes('/oauth2/token')) {
    if (body.includes('grant_type=refresh_token')) {
      return json({ access_token: 'AT-2', refresh_token: 'RT-2', expires_in: 604800, scope: 'identify guilds.join', token_type: 'Bearer' });
    }
    return json({ access_token: 'AT-1', refresh_token: 'RT-1', expires_in: 604800, scope: 'identify guilds.join', token_type: 'Bearer' });
  }
  if (target.endsWith('/users/@me')) {
    return json({ id: USER_ID, username: 'tester', global_name: 'Tester' });
  }
  if (target.includes(`/guilds/${GUILD_ID}/members/${USER_ID}`) && options.method === 'PUT') {
    state.joined = true;
    return json({ ok: true }, 201);
  }
  throw new Error(`unexpected fetch: ${target}`);
};

const member = {
  id: USER_ID,
  roles: { add: async (roleId) => state.addedRoles.push(roleId) },
};

const client = {
  user: { tag: 'TestBot#0001', id: '999999999999999999' },
  guilds: {
    cache: new Map([
      [
        GUILD_ID,
        {
          id: GUILD_ID,
          name: 'Test Guild',
          roles: { cache: new Map([[ROLE_ID, { id: ROLE_ID, name: 'Verified' }]]) },
          members: {
            fetch: async (id) => {
              if (id === USER_ID && state.joined) return member;
              throw new Error('Unknown Member');
            },
          },
          channels: {
            cache: new Map([
              [
                LOG_CHANNEL_ID,
                {
                  isTextBased: () => true,
                  send: async (payload) => state.logs.push(payload),
                },
              ],
            ]),
          },
        },
      ],
    ]),
  },
  users: {
    fetch: async () => ({ send: async (payload) => state.dms.push(payload) }),
  },
};

/* ----------------------------- test ----------------------------- */

(async () => {
  const { startWebServer } = require('../handlers/webServer');
  const { guilds, oauthTokens } = require('../utils/store');
  const oauth = require('../handlers/oauth');

  guilds.update(GUILD_ID, {
    guildName: 'Test Guild',
    oauth: {
      clientId: process.env.OAUTH_CLIENT_ID,
      redirectUri: process.env.OAUTH_REDIRECT_URI,
      roleIds: [ROLE_ID],
      logChannelId: LOG_CHANNEL_ID,
    },
  });

  const server = await startWebServer(client);
  const base = `http://127.0.0.1:${server.address().port}`;
  let failed = 0;

  const check = async (name, fn) => {
    try {
      await fn();
      console.log(`✅ ${name}`);
    } catch (error) {
      failed += 1;
      console.error(`❌ ${name}: ${error.message}`);
    }
  };

  try {
    // 1) /oauth/login ต้อง redirect ไป Discord พร้อม state
    const login = await realFetch(`${base}/oauth/login?g=${GUILD_ID}`, { redirect: 'manual' });
    const location = login.headers.get('location') || '';
    await check('GET /oauth/login -> 302 ไป discord authorize', () => {
      assert.strictEqual(login.status, 302);
      assert.ok(location.startsWith('https://discord.com/oauth2/authorize'), 'location ไม่ใช่ Discord authorize');
      assert.ok(location.includes('state='), 'ไม่มี state');
      assert.ok(location.includes(encodeURIComponent(process.env.OAUTH_REDIRECT_URI)), 'redirect_uri ไม่ถูก');
    });

    const stateParam = new URL(location).searchParams.get('state');

    // 2) state ปลอมต้องถูกปฏิเสธ
    const badState = await realFetch(`${base}/oauth/callback?code=abc&state=forged`);
    await check('GET /oauth/callback ด้วย state ปลอม -> 400', () => assert.strictEqual(badState.status, 400));

    // 3) callback จริง: แลก token + guilds.join + มอบยศ + DM + log + บันทึก JSON
    const callback = await realFetch(`${base}/oauth/callback?code=test-code&state=${stateParam}`);
    const html = await callback.text();
    await check('GET /oauth/callback -> 200 หน้า success', () => {
      assert.strictEqual(callback.status, 200);
      assert.ok(html.includes('ยืนยันตัวตนสำเร็จ'), 'ไม่พบข้อความ success');
    });
    await check('มอบยศตามที่ตั้งค่าไว้', () => assert.deepStrictEqual(state.addedRoles, [ROLE_ID]));
    await check('ดึงผู้ใช้เข้าเซิร์ฟเวอร์ด้วย guilds.join', () => assert.strictEqual(state.joined, true));
    await check('ส่ง DM แจ้งเจ้าของบอท 1 ครั้ง', () => assert.strictEqual(state.dms.length, 1));
    await check('ส่ง log ลงห้องที่ตั้งค่าไว้', () => assert.strictEqual(state.logs.length, 1));
    await check('บันทึก token ลง JSON ถาวร', () => {
      const record = oauthTokens.get(GUILD_ID)[USER_ID];
      assert.ok(record, 'ไม่พบบันทึก token');
      assert.strictEqual(record.accessToken, 'AT-1');
      assert.strictEqual(record.refreshToken, 'RT-1');
      assert.strictEqual(record.joinedGuild, true);
      assert.ok(record.verifiedAt > 0);
    });
    await check('ไฟล์ oauth.json ถูกเขียนลงดิสก์จริง', () => {
      const file = path.join(TEMP_DATA, 'oauth.json');
      assert.ok(fs.existsSync(file), 'ไม่พบไฟล์ oauth.json');
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.strictEqual(parsed[GUILD_ID][USER_ID].username, 'tester');
    });
    await check('state ใช้ซ้ำไม่ได้ (single-use)', async () => {
      const replay = await realFetch(`${base}/oauth/callback?code=test-code&state=${stateParam}`);
      assert.strictEqual(replay.status, 400);
    });

    // 4) refresh token
    const refreshed = await oauth.refreshToken(GUILD_ID, USER_ID);
    await check('refresh token -> access token ใหม่ + บันทึกทับ', () => {
      assert.strictEqual(refreshed.accessToken, 'AT-2');
      assert.strictEqual(oauthTokens.get(GUILD_ID)[USER_ID].refreshToken, 'RT-2');
    });

    // 5) ยังไม่ตั้งค่า OAuth2 -> 500 พร้อมหน้าแจ้งเตือน (ไม่ crash)
    const { OAUTH_CLIENT_ID } = process.env;
    delete process.env.OAUTH_CLIENT_ID;
    guilds.update(GUILD_ID, { oauth: { clientId: null } });
    const notConfigured = await realFetch(`${base}/oauth/login?g=${GUILD_ID}`);
    process.env.OAUTH_CLIENT_ID = OAUTH_CLIENT_ID;
    await check('ยังไม่ตั้งค่า OAuth2 -> 500 หน้าแจ้งเตือน', () => assert.strictEqual(notConfigured.status, 500));
  } catch (error) {
    failed += 1;
    console.error('❌ เทสต์ล้มเหลว:', error);
  } finally {
    server.close();
    fs.rmSync(TEMP_DATA, { recursive: true, force: true });
  }

  console.log(failed ? `\nผลลัพธ์: ล้มเหลว ${failed} รายการ` : '\nผลลัพธ์: ผ่านทั้งหมด ✅');
  process.exit(failed ? 1 : 0);
})();

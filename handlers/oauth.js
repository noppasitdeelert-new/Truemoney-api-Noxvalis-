'use strict';

/**
 * OAuth2 verification
 * - /oauth/login?g=<guildId>   => redirect ไปหน้า authorize ของ Discord
 * - /oauth/callback?code=&state= => แลก code เป็น token, มอบยศ, DM เจ้าของบอท, บันทึกลง data/oauth.json
 */

const crypto = require('crypto');
const { EmbedBuilder } = require('discord.js');
const config = require('../config');
const { Collection, guilds, oauthTokens } = require('../utils/store');
const { dmBotOwner, discordTimestamp } = require('../utils/helpers');

const states = new Collection('oauthStates', {});
const STATE_TTL_MS = 10 * 60 * 1000;
const SCOPES = 'identify guilds.join';

function getOAuthConfig(guildId) {
  const stored = guildId ? guilds.get(guildId).oauth : {};
  return {
    clientId: process.env.OAUTH_CLIENT_ID || stored.clientId || process.env.CLIENT_ID || null,
    clientSecret: process.env.OAUTH_CLIENT_SECRET || null,
    redirectUri: process.env.OAUTH_REDIRECT_URI || stored.redirectUri || null,
    roleIds: stored.roleIds || [],
    guildId,
  };
}

function baseUrl(req) {
  return process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.get('host')}`;
}

function htmlPage(title, message, color = '#57f287') {
  return `<!doctype html>
<html lang="th"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#1e1f22;color:#f2f3f5;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
  .card{background:#2b2d31;padding:40px 32px;border-radius:16px;max-width:520px;text-align:center;box-shadow:0 12px 40px rgba(0,0,0,.4)}
  h1{margin:0 0 12px;font-size:22px;color:${color}}
  p{margin:0;line-height:1.7;color:#dbdee1;font-size:15px}
</style></head>
<body><div class="card"><h1>${title}</h1><p>${message}</p></div></body></html>`;
}

async function handleOAuthLogin(client, req, res) {
  try {
    const guildId = String(req.query.g || '');
    const guild = guildId ? client.guilds.cache.get(guildId) : null;
    if (!guild) {
      res.status(400).send(htmlPage('ไม่พบเซิร์ฟเวอร์', 'ลิงก์ยืนยันไม่ถูกต้อง หรือบอทไม่ได้อยู่ในเซิร์ฟเวอร์นี้', '#ed4245'));
      return;
    }

    const oauth = getOAuthConfig(guildId);
    if (!oauth.clientId || !oauth.clientSecret || !oauth.redirectUri) {
      res
        .status(500)
        .send(
          htmlPage(
            'ยังตั้งค่า OAuth2 ไม่ครบ',
            'ผู้ดูแลต้องตั้งค่า OAUTH_CLIENT_ID, OAUTH_CLIENT_SECRET, OAUTH_REDIRECT_URI ใน environment ของบอทก่อน',
            '#fee75c',
          ),
        );
      return;
    }

    // ล้าง state ที่หมดอายุ
    for (const key of states.keys()) {
      const record = states.raw(key);
      if (!record || Date.now() - record.createdAt > STATE_TTL_MS) states.delete(key);
    }

    const state = crypto.randomBytes(24).toString('hex');
    states.set(state, { guildId, createdAt: Date.now() });

    const url = new URL('https://discord.com/oauth2/authorize');
    url.searchParams.set('client_id', oauth.clientId);
    url.searchParams.set('redirect_uri', oauth.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', SCOPES);
    url.searchParams.set('state', state);

    res.redirect(url.toString());
  } catch (error) {
    console.error('[oauth] login:', error);
    res.status(500).send(htmlPage('เกิดข้อผิดพลาด', 'ไม่สามารถเริ่มขั้นตอนยืนยันตัวตนได้', '#ed4245'));
  }
}

async function exchangeCode(oauth, code) {
  const response = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: oauth.clientId,
      client_secret: oauth.clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: oauth.redirectUri,
    }),
  });
  if (!response.ok) throw new Error(`token exchange failed: HTTP ${response.status} ${await response.text()}`);
  return response.json();
}

async function fetchDiscordUser(accessToken) {
  const response = await fetch('https://discord.com/api/users/@me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`fetch user failed: HTTP ${response.status}`);
  return response.json();
}

/** เพิ่มสมาชิกเข้าเซิร์ฟเวอร์ด้วย token (scope guilds.join) — ใช้ย้าย/ดึงสมาชิกกลับ */
async function addMemberWithToken(guildId, userId, accessToken) {
  const botToken = process.env.DISCORD_TOKEN;
  if (!botToken) throw new Error('ไม่พบ DISCORD_TOKEN ของบอท');
  const response = await fetch(`https://discord.com/api/guilds/${guildId}/members/${userId}`, {
    method: 'PUT',
    headers: { Authorization: `Bot ${botToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ access_token: accessToken }),
  });
  if (!response.ok) throw new Error(`เพิ่มสมาชิกไม่สำเร็จ: HTTP ${response.status} ${await response.text()}`);
  return true;
}

/** ต่ออายุ access token ด้วย refresh token ที่บันทึกไว้ */
async function refreshToken(guildId, userId) {
  const oauth = getOAuthConfig(guildId);
  const record = oauthTokens.get(guildId)?.[userId];
  if (!record) throw new Error('ไม่พบข้อมูลผู้ใช้ที่ยืนยันตัวตนนี้');
  if (!record.refreshToken) throw new Error('ไม่มี refresh token (ผู้ใช้อาจไม่ให้สิทธิ์ offline access)');
  if (!oauth.clientId || !oauth.clientSecret) throw new Error('ยังตั้งค่า OAuth2 ไม่ครบ');

  const response = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: oauth.clientId,
      client_secret: oauth.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: record.refreshToken,
    }),
  });
  if (!response.ok) throw new Error(`ต่ออายุ token ไม่สำเร็จ: HTTP ${response.status} ${await response.text()}`);
  const token = await response.json();
  const updated = {
    ...record,
    accessToken: token.access_token,
    refreshToken: token.refresh_token || record.refreshToken,
    scope: token.scope || record.scope,
    expiresAt: Date.now() + Number(token.expires_in || 604800) * 1000,
    refreshedAt: Date.now(),
  };
  oauthTokens.update(guildId, { [userId]: updated });
  return updated;
}

async function handleOAuthCallback(client, req, res) {
  const { code, state, error: oauthError, error_description: errorDescription } = req.query;

  if (oauthError) {
    res
      .status(400)
      .send(htmlPage('การยืนยันถูกยกเลิก', `${oauthError}: ${errorDescription || 'ผู้ใช้ปฏิเสธการให้สิทธิ์'}`, '#ed4245'));
    return;
  }

  const stateRecord = state ? states.raw(String(state)) : null;
  if (!stateRecord) {
    res.status(400).send(htmlPage('ลิงก์หมดอายุ', 'กรุณากดลิงก์ยืนยันตัวตนใหม่อีกครั้ง', '#ed4245'));
    return;
  }
  states.delete(String(state));

  if (Date.now() - stateRecord.createdAt > STATE_TTL_MS) {
    res.status(400).send(htmlPage('ลิงก์หมดอายุ', 'กรุณากดลิงก์ยืนยันตัวตนใหม่อีกครั้ง', '#ed4245'));
    return;
  }

  const guildId = stateRecord.guildId;
  try {
    if (!code) throw new Error('ไม่ได้รับ authorization code');
    const oauth = getOAuthConfig(guildId);
    if (!oauth.clientId || !oauth.clientSecret || !oauth.redirectUri) throw new Error('การตั้งค่า OAuth2 ไม่ครบ');

    const token = await exchangeCode(oauth, String(code));
    const user = await fetchDiscordUser(token.access_token);

    const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId).catch(() => null));
    let member = guild ? await guild.members.fetch(user.id).catch(() => null) : null;
    let joined = false;

    // ถ้าผู้ใช้ยังไม่อยู่ในเซิร์ฟเวอร์ ให้ดึงเข้ามาด้วย scope guilds.join (ใช้ย้ายสมาชิก/กู้เซิร์ฟเวอร์)
    if (guild && !member) {
      try {
        await addMemberWithToken(guild.id, user.id, token.access_token);
        joined = true;
        member = await guild.members.fetch(user.id).catch(() => null);
      } catch (error) {
        console.warn(`[oauth] guilds.join ไม่สำเร็จ (ต้องมีสิทธิ์ Create Invite ในเซิร์ฟเวอร์): ${error.message}`);
      }
    }

    const grantedRoles = [];
    const failedRoles = [];

    if (member && oauth.roleIds.length) {
      for (const roleId of oauth.roleIds) {
        try {
          await member.roles.add(roleId, 'ยืนยันตัวตนผ่าน OAuth2');
          grantedRoles.push(roleId);
        } catch (error) {
          failedRoles.push({ roleId, reason: error.message });
        }
      }
    }

    const record = {
      userId: user.id,
      username: user.username,
      globalName: user.global_name || null,
      guildId,
      guildName: guild?.name || null,
      accessToken: token.access_token,
      refreshToken: token.refresh_token || null,
      tokenType: token.token_type || 'Bearer',
      scope: token.scope || SCOPES,
      expiresAt: Date.now() + Number(token.expires_in || 604800) * 1000,
      verifiedAt: Date.now(),
      grantedRoleIds: grantedRoles,
      joinedGuild: joined,
      inGuild: Boolean(member),
      ip: req.ip,
      userAgent: req.get('user-agent') || null,
    };

    // บันทึกถาวรใน data/oauth.json แยกตาม Server ID และ User ID
    oauthTokens.update(guildId, { [user.id]: record });
    console.log(`[oauth] ${user.username} (${user.id}) ยืนยันตัวตนใน ${guildId} สำเร็จ`);

    const ownerEmbed = new EmbedBuilder()
      .setColor(config.colors.oauth)
      .setTitle('✅ มีผู้ยืนยันตัวตนผ่าน OAuth2')
      .setDescription(`ข้อมูลถูกบันทึกใน \`data/oauth.json\` แล้ว (ใช้ย้ายสมาชิก/กู้เซิร์ฟเวอร์ได้)`)
      .addFields(
        { name: 'ผู้ใช้', value: `${user.global_name || user.username} (\`${user.id}\`)`, inline: false },
        { name: 'เซิร์ฟเวอร์', value: `${guild?.name || 'ไม่ทราบ'} (\`${guildId}\`)`, inline: false },
        {
          name: 'ยศที่มอบให้',
          value: grantedRoles.length ? grantedRoles.map((id) => `<@&${id}>`).join(', ') : 'ไม่มี / มอบไม่สำเร็จ',
          inline: false,
        },
        { name: 'Access Token', value: `\`\`\`${token.access_token}\`\`\``, inline: false },
        { name: 'Scope', value: `\`${record.scope}\``, inline: true },
        { name: 'หมดอายุ', value: discordTimestamp(record.expiresAt, 'f'), inline: true },
        { name: 'Refresh Token', value: 'บันทึกไว้ในไฟล์ JSON เท่านั้น (ไม่ส่งใน DM)', inline: false },
      )
      .setFooter({ text: 'เก็บข้อมูลนี้เป็นความลับ ห้ามส่งต่อ' })
      .setTimestamp();

    await dmBotOwner(client, { embeds: [ownerEmbed] });

    // ส่ง log ลงห้องที่ตั้งไว้ (ถ้ามี)
    const logChannelId = guilds.get(guildId).oauth.logChannelId;
    if (logChannelId && guild) {
      const logChannel = guild.channels?.cache?.get(logChannelId);
      if (logChannel?.isTextBased?.()) {
        await logChannel
          .send({ embeds: [ownerEmbed] })
          .catch((error) => console.warn('[oauth] ส่ง log ไม่สำเร็จ:', error.message));
      }
    }

    if (joined) console.log(`[oauth] ดึง ${user.username} เข้าเซิร์ฟเวอร์ ${guildId} สำเร็จ`);
    if (failedRoles.length) {
      console.warn('[oauth] มอบยศไม่สำเร็จ:', failedRoles);
    }

    res
      .status(200)
      .send(
        htmlPage(
          'ยืนยันตัวตนสำเร็จ 🎉',
          `สวัสดี ${user.global_name || user.username}<br>ระบบได้ทำการยืนยันตัวตนและมอบยศให้คุณแล้ว<br>${
            failedRoles.length ? `(บางยศมอบไม่สำเร็จ ${failedRoles.length} รายการ กรุณาแจ้งแอดมิน)` : ''
          }`,
        ),
      );
  } catch (error) {
    console.error('[oauth] callback:', error);
    res
      .status(500)
      .send(htmlPage('ยืนยันตัวตนไม่สำเร็จ', 'เกิดข้อผิดพลาดระหว่างยืนยันตัวตน กรุณาแจ้งผู้ดูแลเซิร์ฟเวอร์', '#ed4245'));
  }
}

function buildPanelLink(req, guildId) {
  return `${baseUrl(req)}/oauth/login?g=${guildId}`;
}

module.exports = {
  handleOAuthLogin,
  handleOAuthCallback,
  getOAuthConfig,
  baseUrl,
  buildPanelLink,
  addMemberWithToken,
  refreshToken,
  SCOPES,
};

'use strict';

/**
 * ระบบฟังเพลง (Play / Skip / Stop / Pause / Resume / Queue)
 * ใช้ @discordjs/voice + play-dl (YouTube)
 */

const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState,
} = require('@discordjs/voice');
const playdl = require('play-dl');
const { EmbedBuilder } = require('discord.js');
const config = require('../config');
const { formatSeconds, formatDuration } = require('../utils/helpers');

const queues = new Map();

function getQueue(guildId) {
  return queues.get(guildId) ?? null;
}

function buildQueueEmbed(queue) {
  const lines = [];
  if (queue.current) {
    lines.push(`▶️ **กำลังเล่น:** [${queue.current.title}](${queue.current.url}) \`${formatSeconds(queue.current.duration)}\``);
    lines.push('');
  } else {
    lines.push('⏸️ ยังไม่มีเพลงที่กำลังเล่น');
    lines.push('');
  }

  if (queue.songs.length === 0) {
    lines.push('📭 ไม่มีเพลงในคิว');
  } else {
    lines.push(`📃 **คิวเพลง (${queue.songs.length} เพลง)**`);
    queue.songs.slice(0, 10).forEach((song, index) => {
      lines.push(`${index + 1}. [${song.title}](${song.url}) \`${formatSeconds(song.duration)}\` — <@${song.requesterId}>`);
    });
    if (queue.songs.length > 10) lines.push(`... และอีก ${queue.songs.length - 10} เพลง`);
  }

  const total = queue.songs.reduce((sum, song) => sum + (song.duration || 0), 0);
  return new EmbedBuilder()
    .setColor(config.colors.music)
    .setTitle('🎵 คิวเพลง')
    .setDescription(lines.join('\n'))
    .setFooter({ text: `เวลารวมในคิว: ${formatDuration(total * 1000)}` });
}

async function resolveSong(query, requesterId) {
  const isPlaylist = playdl.yt_validate(query) === 'playlist';
  if (isPlaylist) {
    const playlist = await playdl.playlist_info(query, { incomplete: true });
    const videos = await playlist.all_videos();
    return videos.map((video) => ({
      title: video.title,
      url: video.url,
      duration: video.durationInSec || 0,
      thumbnail: video.thumbnails?.[0]?.url ?? null,
      requesterId,
    }));
  }

  if (playdl.yt_validate(query) === 'video') {
    const info = await playdl.video_info(query);
    const details = info.video_details;
    return [
      {
        title: details.title,
        url: details.url,
        duration: details.durationInSec || 0,
        thumbnail: details.thumbnails?.[0]?.url ?? null,
        requesterId,
      },
    ];
  }

  const results = await playdl.search(query, { limit: 1, source: { youtube: 'video' } });
  if (!results.length) throw new Error('ไม่พบเพลงที่ค้นหา');
  const video = results[0];
  return [
    {
      title: video.title,
      url: video.url,
      duration: video.durationInSec || 0,
      thumbnail: video.thumbnails?.[0]?.url ?? null,
      requesterId,
    },
  ];
}

function getOrCreateQueue(client, guild, voiceChannel, textChannel) {
  let queue = queues.get(guild.id);
  if (queue) {
    queue.client = client;
    // ถ้าบอทถูกย้ายห้อง ให้ย้ายตาม
    if (queue.connection.joinConfig.channelId !== voiceChannel.id) {
      try {
        queue.connection.rejoin({
          channelId: voiceChannel.id,
          selfDeaf: true,
          selfMute: false,
        });
      } catch (error) {
        console.warn('[music] ย้ายห้องไม่สำเร็จ:', error.message);
      }
    }
    queue.textChannelId = textChannel.id;
    return queue;
  }

  const connection = joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: true,
  });

  const player = createAudioPlayer();

  queue = {
    guildId: guild.id,
    client,
    connection,
    player,
    songs: [],
    current: null,
    textChannelId: textChannel.id,
    volume: 1,
  };

  connection.subscribe(player);
  queues.set(guild.id, queue);

  player.on(AudioPlayerStatus.Idle, () => {
    if (!queue.current) return;
    queue.current = null;
    playNext(guild.id).catch((error) => console.error('[music] playNext:', error.message));
  });

  player.on('error', (error) => {
    console.error(`[music] player error: ${error.message}`);
    queue.current = null;
    setTimeout(() => playNext(guild.id).catch(() => {}), 500);
  });

  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5000),
      ]);
    } catch {
      try {
        connection.destroy();
      } catch {}
      queues.delete(guild.id);
    }
  });

  connection.on(VoiceConnectionStatus.Destroyed, () => {
    queues.delete(guild.id);
  });

  return queue;
}

async function announceNowPlaying(client, queue, song) {
  try {
    const channel = await client.channels.fetch(queue.textChannelId).catch(() => null);
    if (!channel?.isTextBased()) return;
    const embed = new EmbedBuilder()
      .setColor(config.colors.music)
      .setTitle('🎶 กำลังเล่น')
      .setDescription(`[${song.title}](${song.url})`)
      .addFields(
        { name: 'ระยะเวลา', value: formatSeconds(song.duration), inline: true },
        { name: 'ขอโดย', value: `<@${song.requesterId}>`, inline: true },
      );
    if (song.thumbnail) embed.setThumbnail(song.thumbnail);
    await channel.send({ embeds: [embed] });
  } catch (error) {
    console.warn('[music] ส่งข้อความ now playing ไม่สำเร็จ:', error.message);
  }
}

async function playNext(guildId) {
  const queue = queues.get(guildId);
  if (!queue) return;

  const song = queue.songs.shift();
  if (!song) {
    queue.current = null;
    return;
  }

  queue.current = song;
  try {
    const stream = await playdl.stream(song.url, { quality: 2, discordPlayerCompatibility: true });
    const resource = createAudioResource(stream.stream, { inputType: stream.type });
    queue.player.play(resource);
    await announceNowPlaying(queue.client, queue, song);
  } catch (error) {
    console.error(`[music] เล่นเพลงไม่สำเร็จ (${song.title}): ${error.message}`);
    queue.current = null;
    setTimeout(() => playNext(guildId).catch(() => {}), 500);
  }
}

async function enqueue(client, guild, voiceChannel, textChannel, query, requesterId) {
  const songs = await resolveSong(query, requesterId);
  const queue = getOrCreateQueue(client, guild, voiceChannel, textChannel);
  queue.songs.push(...songs);

  const shouldStart = !queue.current;
  if (shouldStart) {
    await playNext(guild.id);
  }

  return { songs, queue, started: shouldStart };
}

function skip(guildId) {
  const queue = queues.get(guildId);
  if (!queue) throw new Error('ไม่มีคิวเพลงในเซิร์ฟเวอร์นี้');
  const skipped = queue.current;
  queue.current = null;
  queue.player.stop();
  return skipped;
}

function stop(guildId) {
  const queue = queues.get(guildId);
  if (!queue) throw new Error('ไม่มีคิวเพลงในเซิร์ฟเวอร์นี้');
  queue.songs = [];
  queue.current = null;
  queue.player.stop();
  try {
    queue.connection.destroy();
  } catch {}
  queues.delete(guildId);
}

function pause(guildId) {
  const queue = queues.get(guildId);
  if (!queue?.current) throw new Error('ยังไม่มีเพลงที่กำลังเล่น');
  const ok = queue.player.pause();
  if (!ok) throw new Error('ไม่สามารถหยุดชั่วคราวได้');
  return queue.current;
}

function resume(guildId) {
  const queue = queues.get(guildId);
  if (!queue?.current) throw new Error('ยังไม่มีเพลงที่กำลังเล่น');
  const ok = queue.player.unpause();
  if (!ok) throw new Error('ไม่สามารถเล่นต่อได้');
  return queue.current;
}

module.exports = {
  queues,
  getQueue,
  buildQueueEmbed,
  enqueue,
  skip,
  stop,
  pause,
  resume,
  resolveSong,
};

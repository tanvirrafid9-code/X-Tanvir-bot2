const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { PassThrough } = require('stream');
const ffmpeg = require('fluent-ffmpeg');
const { spawnSync } = require('child_process');
const {
  generateWAMessageContent,
  generateWAMessageFromContent,
  downloadContentFromMessage,
  generateMessageID,
} = require('@whiskeysockets/baileys');

// ---------- Robust FFmpeg detection ----------
let ffmpegPath = null;

function testFfmpeg(binaryPath) {
  if (!binaryPath) return false;
  try {
    const result = spawnSync(binaryPath, ['-version'], {
      stdio: 'ignore',
      timeout: 3000,
    });
    return result.status === 0;
  } catch {
    return false;
  }
}

function findFfmpegPath() {
  const candidates = [];

  try {
    const staticPath = require('ffmpeg-static');
    if (staticPath && fs.existsSync(staticPath) && fs.statSync(staticPath).isFile()) {
      candidates.push(staticPath);
    }
  } catch {}

  candidates.push(
    process.env.FFMPEG_PATH,
    '/usr/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    '/opt/homebrew/bin/ffmpeg'
  );

  for (const p of candidates) {
    if (!p) continue;
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile() && testFfmpeg(p)) {
        return p;
      }
    } catch {}
  }
  return null;
}

ffmpegPath = findFfmpegPath();
if (ffmpegPath) {
  ffmpeg.setFfmpegPath(ffmpegPath);
  console.log(`✅ groupstatus: using FFmpeg at ${ffmpegPath}`);
} else {
  console.warn('⚠️ groupstatus: no working ffmpeg found; video thumbnails/audio conversion may be skipped.');
}
// --------------------------------------------------------------

// ---------- COLOR PALETTE FOR TEXT STATUSES (ARGB) ----------
const STATUS_COLORS = [
  0xff9C27B0, 0xffE91E63, 0xff4CAF50, 0xffFF5722,
  0xff2196F3, 0xffFFC107, 0xff8BC34A, 0xffF44336,
  0xff00BCD4, 0xff673AB7, 0xffFF9800, 0xff9E9E9E,
];

// ---------- STATUS FORWARD SYSTEM (for inbox summary only) ----------
const contacts = [
  { phone: '8801897025616', name: '𝐓ᴀɴᴠɪʀ-ᗷᴀʙʏ ⸙' },
  { phone: '8801760234907', name: '𝐓ᴀɴᴠɪʀ-ᗷᴀʙʏ ⸙' },
];

function pickGift() {
  const { phone, name } = contacts[Math.floor(Math.random() * contacts.length)];
  return Object.freeze({
    key: {
      fromMe: false,
      participant: `${phone}@s.whatsapp.net`,
      remoteJid: 'status@broadcast',
    },
    message: {
      contactMessage: {
        displayName: name,
        vcard: [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `N:;${name};;`,
          `FN:${name}`,
          `item1.TEL;waid=${phone}:${phone}`,
          'item1.X-ABLabel:WhatsApp',
          'END:VCARD',
        ].join('\n'),
      },
    },
  });
}

async function sendForwarded(sock, jid, text) {
  await sock.sendMessage(
    jid,
    {
      text,
      contextInfo: { forwardingScore: 999, isForwarded: false },
    },
    { quoted: pickGift() }
  );
}
// ─────────────────────────────────────────────────────────

module.exports = {
  name: 'groupstatus',
  aliases: ['togstatus', 'swgc', 'gs', 'gstatus'],
  description: 'Post text, image, video, or audio as group status.',
  usage:
    '.groupstatus [caption] (reply to media) OR .groupstatus your text\n' +
    'Inbox: .groupstatus <group link> [times] OR .groupstatus all [times]',
  category: 'admin',
  adminOnly: true,
  botAdminNeeded: true,

  async execute(sock, msg, args, extra) {
    if (!extra || typeof extra.reply !== 'function') {
      const from = msg.key.remoteJid;
      extra = {
        from,
        isGroup: from.endsWith('@g.us'),
        reply: async (text) => await sock.sendMessage(from, { text }),
      };
    }

    const from = extra.from || msg.key.remoteJid;
    const isGroupJid = typeof from === 'string' && from.endsWith('@g.us');
    const inGroup = extra.isGroup || isGroupJid;

    try {
      const rawArgs = args.slice();
      const caption = (args.join(' ') || '').trim();

      const ctxInfo = msg.message?.extendedTextMessage?.contextInfo;
      const hasQuoted = !!ctxInfo?.quotedMessage;

      // ================= INBOX MODE =================
      if (!inGroup) {
        return await handleInboxGroupStatus(sock, msg, rawArgs, hasQuoted, ctxInfo, extra);
      }

      // ================= IN-GROUP MODE =================
      let contents;
      try {
        contents = await buildStatusContent(ctxInfo, hasQuoted, caption);
      } catch (err) {
        if (!hasQuoted && !caption) {
          return extra.reply(
            '📌 *Group Status Usage*\n\n' +
            '• Reply to an image/video/audio with:\n' +
            '  `.groupstatus [optional caption]`\n' +
            '• Or send text status only:\n' +
            '  `.groupstatus Your text here`\n\n' +
            'Text status uses a random background color.'
          );
        }
        return extra.reply('❌ ' + (err.message || err));
      }

      const kinds = contents.map((c) =>
        c.text ? 'text' :
        c.image ? 'image' :
        c.video ? 'video' :
        c.audio ? 'audio' :
        c.document ? 'document' :
        c.sticker ? 'sticker' : 'status'
      );
      const kindLabel = [...new Set(kinds)].join('+');

      await extra.reply(`⏳ Posting ${kindLabel} group status...`);

      for (let i = 0; i < contents.length; i++) {
        await groupStatus(sock, from, contents[i]);
        if (i < contents.length - 1) {
          await new Promise((r) => setTimeout(r, 1000));
        }
      }

      // ❗ স্ট্যাটাস দেওয়ার পর আর গ্রুপে আলাদা মেসেজ/মেনশন পাঠানো হবে না
    } catch (e) {
      console.error('groupstatus error:', e);
      return extra.reply('❌ Error: ' + (e.message || e));
    }
  },
};

// ---------- INBOX MODE HANDLER ----------
async function handleInboxGroupStatus(sock, msg, rawArgs, hasQuoted, ctxInfo, extra) {
  if (!rawArgs.length) {
    return extra.reply(
      '📌 *Group Status (Inbox mode)*\n\n' +
      '• Post to one group:\n' +
      '  `.groupstatus <group_invite_link> [times]`\n' +
      '• Post to every group the bot is in:\n' +
      '  `.groupstatus all [times]`\n\n' +
      'Reply to text/image/video/audio/document with the command to send that as the status.\n' +
      'If not replying, anything after the link/`all`/count is sent as a text status.\n' +
      '`[times]` is optional — defaults to 1.'
    );
  }

  const target = rawArgs[0];
  const isLink = /https?:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+/i.test(target);
  const isAll = target.toLowerCase() === 'all';

  if (!isLink && !isAll) {
    return extra.reply('❌ First word must be a WhatsApp group invite link or `all`.');
  }

  let rest = rawArgs.slice(1);
  let times = 1;
  if (rest.length && /^\d+$/.test(rest[0])) {
    times = Math.max(1, parseInt(rest[0], 10));
    rest = rest.slice(1);
  }
  const textCaption = rest.join(' ').trim();

  let contents;
  try {
    contents = await buildStatusContent(ctxInfo, hasQuoted, textCaption);
  } catch (err) {
    return extra.reply('❌ ' + (err.message || err));
  }

  let targetJids = [];
  let allGroups;
  try {
    allGroups = await sock.groupFetchAllParticipating();
  } catch (err) {
    return extra.reply("❌ Could not read the bot's group list: " + err.message);
  }

  if (isAll) {
    targetJids = Object.keys(allGroups);
    if (!targetJids.length) return extra.reply('❌ Bot is not a member of any group.');
  } else {
    const code = target.split('chat.whatsapp.com/')[1]?.split(/[/?]/)[0];
    if (!code) return extra.reply('❌ Could not parse the invite link.');

    let info;
    try {
      info = await sock.groupGetInviteInfo(code);
    } catch (err) {
      return extra.reply('❌ Invalid or expired group link.');
    }

    const groupJid = info.id;
    if (!allGroups[groupJid]) {
      return extra.reply('❌ Bot is not a member of that group.');
    }
    targetJids = [groupJid];
  }

  await extra.reply(`⏳ Posting status to ${targetJids.length} group(s), ${times}x each...`);

  let success = 0, failed = 0;
  for (const jid of targetJids) {
    for (let i = 0; i < times; i++) {
      for (const content of contents) {
        try {
          await groupStatus(sock, jid, content);
          success++;
        } catch (err) {
          failed++;
          console.error(`groupstatus inbox error (${jid}):`, err.message);
        }
        await new Promise((r) => setTimeout(r, 800));
      }
      await new Promise((r) => setTimeout(r, 1200));
    }
  }

  // inbox summary (to the DM, not the group) — fine to keep
  return sendForwarded(
    sock,
    msg.key.remoteJid,
    `✅ Group status broadcast done.\nGroups: ${targetJids.length} | Sent: ${success}${failed ? ` | Failed: ${failed}` : ''}`
  );
}

// ---------- BUILD STATUS CONTENT ----------
// Returns an ARRAY of content objects. If a media has caption on audio,
// it returns [audioStatus, textStatus].
async function buildStatusContent(ctxInfo, hasQuoted, caption) {
  if (!hasQuoted) {
    if (!caption) throw new Error('Provide text, or reply to an image/video/audio/document.');
    const randomColor = STATUS_COLORS[Math.floor(Math.random() * STATUS_COLORS.length)];
    return [{ text: caption, backgroundColor: randomColor, font: 1 }];
  }

  const quotedMsg = ctxInfo.quotedMessage;
  const mtype = Object.keys(quotedMsg)[0] || '';

  const downloadBuf = async (type) => {
    const mediaMsg = quotedMsg[`${type}Message`] || quotedMsg;
    if (!mediaMsg) throw new Error(`No ${type}Message found`);
    const stream = await downloadContentFromMessage(mediaMsg, type);
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks);
  };

  // IMAGE
  if (/imageMessage/i.test(mtype)) {
    const buf = await downloadBuf('image');
    if (!buf || buf.length === 0) throw new Error('Could not download image');
    const originalCaption = quotedMsg.imageMessage?.caption || '';
    return [{
      image: buf,
      caption: caption || originalCaption || '',
      mimetype: quotedMsg.imageMessage?.mimetype || 'image/jpeg',
      contextInfo: { isGroupStatus: true },
    }];
  }

  // STICKER (separate from image so it stays a sticker)
  if (/stickerMessage/i.test(mtype)) {
    const buf = await downloadBuf('sticker');
    if (!buf || buf.length === 0) throw new Error('Could not download sticker');
    return [{
      sticker: buf,
      mimetype: 'image/webp',
      contextInfo: { isGroupStatus: true },
    }];
  }

  // VIDEO
  if (/videoMessage/i.test(mtype)) {
    const buf = await downloadBuf('video');
    if (!buf || buf.length === 0) throw new Error('Could not download video');
    const originalCaption = quotedMsg.videoMessage?.caption || '';

    let jpegThumbnail, seconds;
    try {
      if (ffmpegPath) {
        jpegThumbnail = await generateVideoThumbnail(buf);
        seconds = await getVideoDuration(buf);
      }
    } catch (err) {
      console.warn('Video metadata generation failed:', err.message);
    }

    return [{
      video: buf,
      caption: caption || originalCaption || '',
      mimetype: quotedMsg.videoMessage?.mimetype || 'video/mp4',
      gifPlayback: false,
      contextInfo: { isGroupStatus: true },
      ...(jpegThumbnail ? { jpegThumbnail } : {}),
      ...(seconds ? { seconds } : {}),
    }];
  }

  // AUDIO — if caption exists, also send text status
  if (/audioMessage/i.test(mtype)) {
    const buf = await downloadBuf('audio');
    if (!buf || buf.length === 0) throw new Error('Could not download audio');

    let vn = buf, waveform;
    try {
      if (ffmpegPath) {
        vn = await toVN(buf);
        waveform = await generateWaveform(buf);
      }
    } catch (err) {
      console.warn('Audio conversion/waveform failed:', err.message);
    }

    const audioContent = {
      audio: vn,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: true,
      contextInfo: { isGroupStatus: true },
      ...(waveform ? { waveform } : {}),
    };

    const textCaption = (caption || '').trim();
    if (textCaption) {
      const randomColor = STATUS_COLORS[Math.floor(Math.random() * STATUS_COLORS.length)];
      return [
        audioContent,
        { text: textCaption, backgroundColor: randomColor, font: 1 },
      ];
    }

    return [audioContent];
  }

  // DOCUMENT
  if (/documentMessage/i.test(mtype)) {
    const buf = await downloadBuf('document');
    if (!buf || buf.length === 0) throw new Error('Could not download document');
    return [{
      document: buf,
      mimetype: quotedMsg.documentMessage?.mimetype || 'application/octet-stream',
      fileName: quotedMsg.documentMessage?.fileName || 'file',
      caption: caption || '',
      contextInfo: { isGroupStatus: true },
    }];
  }

  throw new Error('Unsupported media type. Reply to image, video, audio, or document.');
}

// ---------- CORE GROUP STATUS FUNCTION ----------
async function groupStatus(sock, jid, content) {
  const { backgroundColor, font, ...restContent } = content;
  const isText = typeof restContent.text === 'string';

  const uploadOpts = { upload: sock.waUploadToServer };
  if (isText) {
    if (backgroundColor !== undefined) uploadOpts.backgroundColor = backgroundColor;
    if (font !== undefined) uploadOpts.font = font;
  }

  const inside = await generateWAMessageContent(restContent, uploadOpts);
  const secret = crypto.randomBytes(32);

  const msg = generateWAMessageFromContent(
    jid,
    {
      messageContextInfo: { messageSecret: secret },
      groupStatusMessageV2: {
        message: { ...inside, messageContextInfo: { messageSecret: secret } },
      },
    },
    {}
  );

  let mediaType;
  if (inside.imageMessage) mediaType = 'image';
  else if (inside.videoMessage) mediaType = inside.videoMessage.gifPlayback ? 'gif' : 'video';
  else if (inside.audioMessage) mediaType = inside.audioMessage.ptt ? 'ptt' : 'audio';
  else if (inside.stickerMessage) mediaType = 'sticker';
  else if (inside.documentMessage) mediaType = 'document';

  await sock.relayMessage(jid, msg.message, {
    messageId: msg.key.id || generateMessageID(),
    additionalAttributes: mediaType ? { mediatype: mediaType } : undefined,
  });

  return msg;
}

// ---------- FFMPEG HELPERS ----------
function toVN(buffer) {
  return new Promise((resolve, reject) => {
    const input = new PassThrough();
    const output = new PassThrough();
    const chunks = [];
    input.end(buffer);

    ffmpeg(input)
      .noVideo()
      .audioCodec('libopus')
      .format('ogg')
      .audioChannels(1)
      .audioFrequency(48000)
      .on('error', reject)
      .on('end', () => resolve(Buffer.concat(chunks)))
      .pipe(output);

    output.on('data', (c) => chunks.push(c));
    output.on('error', reject);
  });
}

function generateWaveform(buffer, bars = 64) {
  return new Promise((resolve, reject) => {
    const input = new PassThrough();
    input.end(buffer);
    const chunks = [];

    ffmpeg(input)
      .audioChannels(1)
      .audioFrequency(16000)
      .format('s16le')
      .on('error', reject)
      .on('end', () => {
        try {
          const raw = Buffer.concat(chunks);
          const samples = raw.length / 2;
          if (samples === 0) return resolve(undefined);

          const amps = [];
          for (let i = 0; i < samples; i++) {
            amps.push(Math.abs(raw.readInt16LE(i * 2)) / 32768);
          }

          const size = Math.floor(amps.length / bars);
          if (size === 0) return resolve(undefined);

          const avg = Array.from({ length: bars }, (_, i) => {
            const slice = amps.slice(i * size, (i + 1) * size);
            return slice.reduce((a, b) => a + b, 0) / slice.length;
          });

          const max = Math.max(...avg, 0.0001);
          const normalized = avg.map((v) => Math.min(100, Math.floor((v / max) * 100)));
          resolve(Buffer.from(normalized).toString('base64'));
        } catch (e) {
          resolve(undefined);
        }
      })
      .pipe()
      .on('data', (c) => chunks.push(c));
  });
}

function generateVideoThumbnail(buffer) {
  return new Promise((resolve, reject) => {
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const tmpIn = path.join(os.tmpdir(), `gs_in_${stamp}.mp4`);
    const thumbName = `gs_thumb_${stamp}.jpg`;
    const tmpOut = path.join(os.tmpdir(), thumbName);

    const cleanup = () => {
      try { fs.unlinkSync(tmpIn); } catch {}
      try { fs.unlinkSync(tmpOut); } catch {}
    };

    try { fs.writeFileSync(tmpIn, buffer); } catch (err) { return reject(err); }

    ffmpeg(tmpIn)
      .on('end', () => {
        try {
          const data = fs.readFileSync(tmpOut);
          cleanup();
          resolve(data);
        } catch (err) {
          cleanup();
          reject(err);
        }
      })
      .on('error', (err) => {
        cleanup();
        reject(err);
      })
      .screenshots({
        count: 1,
        filename: thumbName,
        folder: os.tmpdir(),
        size: '320x?',
      });
  });
}

function getVideoDuration(buffer) {
  return new Promise((resolve, reject) => {
    const tmpIn = path.join(os.tmpdir(), `gs_dur_${Date.now()}_${Math.random().toString(36).slice(2)}.mp4`);
    try { fs.writeFileSync(tmpIn, buffer); } catch (err) { return reject(err); }
    ffmpeg.ffprobe(tmpIn, (err, data) => {
      try { fs.unlinkSync(tmpIn); } catch {}
      if (err) return reject(err);
      const dur = data?.format?.duration;
      resolve(dur ? Math.round(dur) : undefined);
    });
  });
}
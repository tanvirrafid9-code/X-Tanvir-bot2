/**
 * Sticker Command
 * .sticker (aliases: s, stiker, stc)
 *
 * Supports:
 *   - Replying to an image/video with .sticker
 *   - Sending an image/video with .sticker as the caption
 *   - Any of the above wrapped in a "View Once" message
 *   - Document messages where mimetype is image/* or video/*
 *
 * Video/gif input -> animated sticker
 * Image input      -> static sticker
 */

const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { bufferToSticker } = require('../utils/sticker');

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

/**
 * Recursively unwrap viewOnce layers and return the actual media type
 * and the raw message object containing the media.
 * Also handles document messages if mimetype is image/video.
 */
function extractMediaContent(message) {
  if (!message) return null;

  // Unwrap viewOnce variants
  if (message.viewOnceMessageV2Extension) {
    return extractMediaContent(message.viewOnceMessageV2Extension.message);
  }
  if (message.viewOnceMessageV2) {
    return extractMediaContent(message.viewOnceMessageV2.message);
  }
  if (message.viewOnceMessage) {
    return extractMediaContent(message.viewOnceMessage.message);
  }

  // Image
  if (message.imageMessage) {
    return { type: 'image', mediaMessage: message.imageMessage };
  }

  // Video
  if (message.videoMessage) {
    return { type: 'video', mediaMessage: message.videoMessage };
  }

  // Document with an image/video mimetype → treat accordingly
  if (message.documentMessage) {
    const mime = (message.documentMessage.mimetype || '').toLowerCase();
    if (mime.startsWith('image/')) {
      return { type: 'image', mediaMessage: message.documentMessage };
    }
    if (mime.startsWith('video/')) {
      return { type: 'video', mediaMessage: message.documentMessage };
    }
    // Other documents → unsupported
    return { type: 'document', mediaMessage: message.documentMessage };
  }

  return null;
}

module.exports = {
  name: 'sticker',
  aliases: ['s', 'stiker', 'stc'],
  description: 'Convert image or video (including View Once) to sticker',
  usage: '.sticker (reply to media, or send media with .sticker as caption)',
  category: 'general',

  async execute(sock, msg, args, extra) {
    // ── chatId reliably from the message key ─────────────────
    const chatId = msg.key.remoteJid;

    // ── Determine the target message (reply vs caption) ──────
    let targetMessage = msg;

    // If the command is sent as a text reply, extract the quoted message
    const ctxInfo = msg.message?.extendedTextMessage?.contextInfo;
    if (ctxInfo?.quotedMessage) {
      targetMessage = {
        key: {
          remoteJid: chatId,
          id: ctxInfo.stanzaId,
          participant: ctxInfo.participant,
          fromMe: false, // quoted message is never from the bot itself in this context
        },
        message: ctxInfo.quotedMessage,
      };
    }

    // Unwrap View Once (or plain) media from whichever message we ended up with
    const extracted = extractMediaContent(targetMessage.message);

    // ── Validation ────────────────────────────────────────────
    if (!extracted || (extracted.type !== 'image' && extracted.type !== 'video')) {
      const replyText = `📎 Reply to an *image* / *video* (View Once included) with .sticker, or send media with .sticker as the caption.`;
      return extra?.reply?.(replyText) || sock.sendMessage(chatId, { text: replyText });
    }

    const { type, mediaMessage } = extracted;

    // Rebuild a clean message object so downloadMediaMessage sees the
    // real media type directly (works whether or not it came from viewOnce)
    const downloadableMessage = {
      key: targetMessage.key,
      message: { [`${type}Message`]: mediaMessage },
    };

    try {
      const mediaBuffer = await downloadMediaMessage(
        downloadableMessage,
        'buffer',
        {},
        { logger: undefined, reuploadRequest: sock.updateMediaMessage },
      );

      if (!mediaBuffer) {
        throw new Error('Download returned empty buffer');
      }

      if (mediaBuffer.length > MAX_FILE_SIZE) {
        const sizeMB = (mediaBuffer.length / 1024 / 1024).toFixed(2);
        const maxMB = MAX_FILE_SIZE / 1024 / 1024;
        const errMsg = `❌ File too large: ${sizeMB}MB (max: ${maxMB}MB)`;
        return extra?.reply?.(errMsg) || sock.sendMessage(chatId, { text: errMsg });
      }

      // Determine animation
      const isAnimated =
        type === 'video' ||
        (mediaMessage.mimetype && mediaMessage.mimetype.includes('gif')) ||
        (mediaMessage.seconds || mediaMessage.duration) > 0;

      // Convert and add EXIF metadata
      const finalBuffer = await bufferToSticker(mediaBuffer, isAnimated, {
        emojis: ['🤖'],
      });

      // Send as sticker
      await sock.sendMessage(chatId, { sticker: finalBuffer }, { quoted: msg });
    } catch (error) {
      console.error('Sticker command error:', error);
      const errMsg = '❌ Failed to create sticker. Make sure the media is valid.';
      return extra?.reply?.(errMsg) || sock.sendMessage(chatId, { text: errMsg });
    }
  },
};
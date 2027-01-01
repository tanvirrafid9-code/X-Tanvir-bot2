const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const P = require('pino');

module.exports = {
  config: {
    name: '😫',
    aliases: ['reveal', 'viewinbox'],
    permission: 0, // will be overridden by owner check
    prefix: true,
    description: 'Reply to a media (image, video, audio, viewOnce) to send it privately to the bot owner’s inbox.',
    categories: 'Tools',
    usages: [`${global.config.PREFIX}😫 (reply to media)`],
    credit: 'Modified by Tanvir | Original by Nayan'
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId, message, senderId } = event;

    // ─── Owner check ──────────────────────────────────────────────────────
    function cleanPhone(num) {
      if (!num) return '';
      return num.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    }

    const botNumber = api.user?.id || api.user?.user?.id || '';
    const cleanBot = cleanPhone(botNumber);
    const cleanSender = cleanPhone(senderId);
    const globalAdmins = (global.config && global.config.ADMIN_IDS) || [];
    const cleanAdmins = globalAdmins.map(id => id.toString().replace(/[^0-9]/g, ''));
    const isOwner = (cleanSender === cleanBot) || cleanAdmins.includes(cleanSender);

    if (!isOwner) {
      return await sock.sendMessage(threadId, { text: '⛔ Only the bot owner can use this command.' });
    }

    try {
      // ─── Get quoted message and detect media ────────────────────────────
      const contextInfo = message?.message?.extendedTextMessage?.contextInfo;
      if (!contextInfo) {
        return sock.sendMessage(
          threadId,
          { text: '⚠️ Please reply to an image, video, audio, or view‑once media.' },
          { quoted: message }
        );
      }

      const quoted = contextInfo.quotedMessage;
      let mediaMessage = null;
      let mediaType = null;

      const detectType = (msgObj) => {
        if (!msgObj) return null;
        if (msgObj.imageMessage) return 'image';
        if (msgObj.videoMessage || msgObj.gifMessage) return 'video';
        if (msgObj.audioMessage) return 'audio';
        return null;
      };

      // ViewOnce v1
      if (quoted?.viewOnceMessage?.message) {
        mediaType = detectType(quoted.viewOnceMessage.message);
        if (mediaType) mediaMessage = { message: quoted.viewOnceMessage.message };
      }
      // ViewOnce v2
      else if (quoted?.viewOnceMessageV2?.message) {
        mediaType = detectType(quoted.viewOnceMessageV2.message);
        if (mediaType) mediaMessage = { message: quoted.viewOnceMessageV2.message };
      }
      // Direct viewOnce flag (extra robust handling)
      else if (quoted?.imageMessage?.viewOnce || quoted?.videoMessage?.viewOnce || quoted?.audioMessage?.viewOnce) {
        mediaType = detectType(quoted);
        if (mediaType) mediaMessage = { message: quoted };
      }
      // Normal quoted message
      else {
        mediaType = detectType(quoted);
        if (mediaType) mediaMessage = { message: quoted };
      }

      if (!mediaMessage || !mediaType) {
        return sock.sendMessage(
          threadId,
          { text: '⚠️ Please reply to an image, video, audio, or view‑once media.' },
          { quoted: message }
        );
      }

      // ─── Download the media ──────────────────────────────────────────────
      const buffer = await downloadMediaMessage(
        mediaMessage,
        'buffer',
        {},
        { logger: P({ level: 'silent' }) }
      );

      // ─── Send to bot's inbox (private chat) ─────────────────────────────
      const botJid = botNumber.includes('@') ? botNumber : `${botNumber}@s.whatsapp.net`;
      const payload = { [mediaType]: buffer };
      if (mediaType !== 'audio') {
        payload.caption = `> *_Recovered from group ${threadId}_*`;
      }

      await sock.sendMessage(botJid, payload);

      // ─── No confirmation message sent to the group ──────────────────────

    } catch (err) {
      console.error('😫 command error:', err);
      sock.sendMessage(
        threadId,
        { text: '❌ Failed to process media.' },
        { quoted: message }
      );
    }
  }
};
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const P = require('pino');

module.exports = {
  config: {
    name: 'viewOnce',
    aliases: ['view', 'vv'],
    permission: 0,
    prefix: true,
    description: 'Resend quoted media (image, video, gif, audio, view once) directly.',
    categories: 'Tools',
    usages: [`${global.config.PREFIX}vv (reply to media)`],
    credit: 'Developed by Mohammad Nayan | Modified by Tanvir'
  },

  start: async ({ event, api }) => {
    const sock = api;
    const { threadId, message } = event;

    try {
      if (!message?.message?.extendedTextMessage?.contextInfo) {
        return sock.sendMessage(
          threadId,
          { text: '⚠️ Please reply to an image, video, gif, audio, or view once media.' },
          { quoted: message }
        );
      }

      const contextInfo = message.message.extendedTextMessage.contextInfo;
      const quoted = contextInfo.quotedMessage;

      let mediaMessage = null;
      let mediaType = null; // 'image' | 'video' | 'audio'

      // Helper to detect media type from a messages object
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
      // Normal quoted message
      else {
        mediaType = detectType(quoted);
        if (mediaType) mediaMessage = { message: quoted };
      }

      if (!mediaMessage || !mediaType) {
        return sock.sendMessage(
          threadId,
          { text: '⚠️ Please reply to an image, video, gif, audio, or view once media.' },
          { quoted: message }
        );
      }

      const buffer = await downloadMediaMessage(
        mediaMessage,
        'buffer',
        {},
        { logger: P({ level: 'silent' }) }
      );

      // Send based on type
      const payload = { [mediaType]: buffer };
      if (mediaType !== 'audio') {
        payload.caption = `> *_Powered by Mohammad Tanvir_*`;
      }

      await sock.sendMessage(threadId, payload, { quoted: message });

    } catch (err) {
      console.error('vv command error:', err);
      sock.sendMessage(
        threadId,
        { text: '❌ Failed to resend media.' },
        { quoted: message }
      );
    }
  }
};
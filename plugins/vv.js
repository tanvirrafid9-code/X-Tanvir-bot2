const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');

// ডিস্কে সেভ করা view-once
const loadSaved = (sock, stanzaId) => {
  try {
    const botNum = sock.user.id.split(':')[0].split('@')[0];
    const id = String(stanzaId).replace(/[^A-Za-z0-9_-]/g, '');
    const base = path.join(process.cwd(), 'auth_clones', botNum, 'viewonce', id);
    const meta = JSON.parse(fs.readFileSync(`${base}.json`, 'utf8'));
    return { type: meta.type, node: meta, buffer: fs.readFileSync(`${base}.bin`) };
  } catch {
    return null;
  }
};

// ephemeral / viewOnce wrapper খুলে আসল মেসেজ বের করে
const unwrap = (msg) => {
  for (let i = 0; i < 5 && msg; i++) {
    const inner =
      msg.ephemeralMessage?.message ||
      msg.viewOnceMessage?.message ||
      msg.viewOnceMessageV2?.message ||
      msg.viewOnceMessageV2Extension?.message ||
      msg.documentWithCaptionMessage?.message;
    if (!inner) break;
    msg = inner;
  }
  return msg;
};

const findMedia = (msg) => {
  const m = unwrap(msg);
  if (m?.imageMessage) return { type: 'image', node: m.imageMessage };
  if (m?.videoMessage) return { type: 'video', node: m.videoMessage };
  if (m?.audioMessage) return { type: 'audio', node: m.audioMessage };
  return null;
};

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
      const contextInfo = unwrap(message?.message)?.extendedTextMessage?.contextInfo;
      let media = findMedia(contextInfo?.quotedMessage);

      // আগে সেভ করা থাকলে সেখান থেকেই (পুরনো হলেও পাওয়া যাবে)
      const saved = contextInfo?.stanzaId ? loadSaved(sock, contextInfo.stanzaId) : null;
      if (saved) media = saved;

      if (!media) {
        return sock.sendMessage(
          threadId,
          { text: '⚠️ Please reply to an image, video, gif, audio, or view once media.' },
          { quoted: message }
        );
      }

      const { type, node, buffer: savedBuffer } = media;

      if (!savedBuffer && !node.mediaKey?.length) {
        return sock.sendMessage(
          threadId,
          { text: '❌ This view once media did not reach the bot. Please send a new one and try again.' },
          { quoted: message }
        );
      }

      let buffer = savedBuffer;
      if (!buffer) {
        const chunks = [];
        for await (const chunk of await downloadContentFromMessage(node, type)) chunks.push(chunk);
        buffer = Buffer.concat(chunks);
      }

      // Send based on type
      const payload = { [type]: buffer };
      if (node.mimetype) payload.mimetype = node.mimetype;
      if (type === 'audio') payload.ptt = !!node.ptt;
      else payload.caption = `> *_Powered by Mohammad Tanvir_*`;
      if (type === 'video' && node.gifPlayback) payload.gifPlayback = true;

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
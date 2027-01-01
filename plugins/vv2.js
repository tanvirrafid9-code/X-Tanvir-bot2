const fs = require('fs');
const path = require('path');

const EMOJIS = ['👍', '❤', '😘', '🌹', '🎉'];
const done = new Set();
const clean = (t) => String(t || '').replace(/\uFE0F|\p{Emoji_Modifier}/gu, '');

module.exports = {
  config: {
    name: 'vv2',
    aliases: [],
    permission: 0,
    prefix: true,
    description: 'React to a view once message to reveal it in the bot inbox.',
    categories: 'Tools',
    usages: ['React 👍 ❤️ 😘 🌹 🎉 on a view once message'],
    credit: 'Tanvir'
  },

  start: async ({ event, api }) => {
    await api.sendMessage(event.threadId,
      { text: '👁️ View once মেসেজে 👍 ❤️ 😘 🌹 🎉 রিএক্ট দিন, বটের ইনবক্সে চলে যাবে।' },
      { quoted: event.message });
  },

  // main.js থেকে প্রতিটা রিএক্টে কল হয়। অন্য মেসেজ হলে একদম চুপ থাকে
  onReaction: async (sock, m, reaction) => {
    // শুধু বট আইডি থেকে দেওয়া রিএক্ট
    if (!m.key.fromMe || !EMOJIS.includes(clean(reaction.text))) return;

    const botNum = sock.user.id.split(':')[0].split('@')[0];
    const id = String(reaction.key?.id).replace(/[^A-Za-z0-9_-]/g, '');
    const base = path.join(process.cwd(), 'auth_clones', botNum, 'viewonce', id);
    if (!id || !fs.existsSync(`${base}.json`) || done.has(m.key.id)) return;
    done.add(m.key.id);

    const meta = JSON.parse(fs.readFileSync(`${base}.json`, 'utf8'));
    const payload = { [meta.type]: fs.readFileSync(`${base}.bin`) };
    if (meta.mimetype) payload.mimetype = meta.mimetype;
    if (meta.type === 'audio') payload.ptt = meta.ptt;
    else payload.caption = '> *_Powered by Mohammad Tanvir_*';
    if (meta.gifPlayback) payload.gifPlayback = true;

    await sock.sendMessage(`${botNum}@s.whatsapp.net`, payload);
  }
};

const fs = require('fs');
const path = require('path');

module.exports = {
  config: {
    name: 'autoreact',
    aliases: [],
    permission: 0,
    prefix: 'both',
    description: 'Automatically reacts to messages in a thread.',
    categories: 'utility',
    usages: ['autoreact on', 'autoreact off'],
    credit: 'Developed by Mohammad Nayan',
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId } = event;

    // ---------- Owner check (same as setbotname.js) ----------
    const senderJid = (event.senderID || event.senderId || event.sender || event.author || '').toString();
    const senderUser = senderJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    const botNumber = api.user.id.split(':')[0];

    let isOwner = event.fromMe === true;

    // LID real‑time mapping
    let actualSenderPhone = senderUser;
    if (senderJid.includes('@lid')) {
        const reverseMappingPath = path.join(process.cwd(), 'auth_clones', botNumber, `lid-mapping-${senderUser}_reverse.json`);
        if (fs.existsSync(reverseMappingPath)) {
            try {
                const rawLidData = fs.readFileSync(reverseMappingPath, 'utf8').trim();
                if (rawLidData) {
                    const cleanData = JSON.parse(rawLidData);
                    actualSenderPhone = cleanData.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                }
            } catch (e) {}
        }
    }

    // Global admins
    const globalAdmins = (global.config && global.config.ADMIN_IDS) || [];
    const cleanAdmins = globalAdmins.map(id => id.toString().replace(/[^0-9]/g, ''));

    if (actualSenderPhone === botNumber || cleanAdmins.includes(actualSenderPhone)) {
        isOwner = true;
    }

    if (!isOwner) {
        return sock.sendMessage(threadId, { text: '❌ This command is only for the bot owner.' });
    }

    const status = args[0]?.toLowerCase();

    if (status === 'on') {
      await global.data.set('autoreact.json', { [threadId]: true });
      await sock.sendMessage(threadId, { text: 'Autoreact is now *ON* for this thread.' });
    } else if (status === 'off') {
      const data = await global.data.get('autoreact.json') || {};
      delete data[threadId];
      await global.data.set('autoreact.json', data);
      await sock.sendMessage(threadId, { text: 'Autoreact is now *OFF* for this thread.' });
    } else {
      await sock.sendMessage(threadId, { text: 'Usage: autoreact [on/off]' });
    }
  },

  event: async ({ event }) => {
    const { threadId, react } = event;
    const data = await global.data.get('autoreact.json') || {};
    const emojis = ['👍', '😂', '❤️', '😮', '😢', '😡', '🔥', '😍', '🎉', '🤔', '💯', '👏', '🤩', '👌', '😎'];

    if (data[threadId]) {
      const randomEmoji = emojis[Math.floor(Math.random() * emojis.length)];
      react(randomEmoji);
    }
  },
};

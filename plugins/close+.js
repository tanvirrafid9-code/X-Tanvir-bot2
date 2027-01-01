module.exports = {
  config: {
    name: 'close',
    aliases: ['groupoff', 'lock'],
    permission: 0, // Anyone can use, but we check group admin OR bot itself
    prefix: 'both',
    categorie: 'Group Management',
    credit: 'Developed by Tanvir-Bhai',
    description: 'Close the group permanently (admin-only).',
    usages: [
      `${global.config.PREFIX}close`,
      `${global.config.PREFIX}groupoff`,
      `${global.config.PREFIX}lock`
    ],
  },

  start: async ({ event, api, message }) => {
    const sock = api;
    const { threadId, senderId } = event;

    // ---------- Helper: normalize JID ----------
    function normalizeJid(jid) {
      if (!jid) return '';
      return jid.split('@')[0].split(':')[0] + '@s.whatsapp.net';
    }

    // ---------- Helper: fancy text (small caps) ----------
    function toFancy(str) {
      const map = {
        'a': 'ᴀ', 'b': 'ʙ', 'c': 'ᴄ', 'd': 'ᗪ', 'e': 'ᴇ', 'f': 'ғ', 'g': 'ɢ', 'h': 'ʜ',
        'i': 'ɪ', 'j': 'ᴊ', 'k': 'ᴋ', 'l': 'ʟ', 'm': 'ᴍ', 'n': 'ɴ', 'o': 'ᴏ', 'p': 'ᴘ',
        'q': 'ǫ', 'r': 'ᖇ', 's': 's', 't': 'ᴛ', 'u': 'ᴜ', 'v': 'ᴠ', 'w': 'ᴡ', 'x': 'x',
        'y': 'ʏ', 'z': 'ᴢ'
      };
      return str.split('').map(ch => {
        const lower = ch.toLowerCase();
        return map[lower] || ch;
      }).join('');
    }

    // ---------- Get bot's own JID ----------
    let botJid = "";
    try {
      if (api.user) botJid = api.user.id;
      else {
        const me = await api.getMe();
        botJid = me.id;
      }
    } catch (e) {
      console.error('Could not fetch bot number:', e);
    }

    const normSender = normalizeJid(senderId);
    const normBot = normalizeJid(botJid);

    // ---------- Admin / bot authorization ----------
    const groupMetadata = await api.groupMetadata(threadId);
    const participant = groupMetadata.participants.find(p => p.id === senderId);
    const isAdmin = participant && participant.admin === 'admin';
    const isBotSender = normSender === normBot;

    if (!isAdmin && !isBotSender) {
      await sock.sendMessage(threadId, {
        text: toFancy('❌ Only group admins or the bot itself can close the group.')
      });
      return;
    }

    // ---------- Prepare status quote (unchanged) ----------
    let botNumber = botJid || "unknown";
    const statusQuote = {
      key: {
        fromMe: false,
        participant: `0@s.whatsapp.net`,
        remoteJid: "status@broadcast",
      },
      message: {
        contactMessage: {
          displayName: "TANVIR-MD",
          vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:TANVIR-MD\nitem1.TEL;waid=${botNumber.split('@')[0]}:${botNumber.split('@')[0]}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
        },
      },
    };

    // ---------- Close the group ----------
    await api.groupSettingUpdate(threadId, 'announcement');

    // ---------- Spinner animation (unchanged) ----------
    const spinners = ['◜', '◠', '◝', '◞', '◡', '◟'];

    let sentMsg = await sock.sendMessage(threadId, {
      text: `🔒 Closing group... ${spinners[0]}`,
    }, { quoted: statusQuote });
    const msgKey = sentMsg.key;

    for (const frame of spinners) {
      await delay(400);
      await sock.sendMessage(threadId, {
        text: `🔒 Closing group... ${frame}`,
        edit: msgKey,
      });
    }

    // ---------- Final message (styled with toFancy) ----------
    await delay(400);
    await sock.sendMessage(threadId, {
      text: toFancy(`🔐 *Group has been closed by an admin.*\nOnly admins can send messages now.`),
      edit: msgKey,
    });
  },
};

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
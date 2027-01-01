// delete.js – Advanced Delete Command (sock version)
// Deletes any message (text, media, group status) when replied to.
// Uses "Forwarded many times" style, admin checks, and direct delete attempt.

const { jidNormalizedUser } = require('@whiskeysockets/baileys');

// ── Status Forward Contact ──
const contacts = [
  { phone: "8801760234907", name: "𝐓ᴀɴᴠɪʀ ⸙" },
  { phone: "8801714426665", name: "𝐓ᴀɴᴠɪʀ ⸙" },
];

const { phone, name } = contacts[Math.floor(Math.random() * contacts.length)];

const gift = Object.freeze({
  key: {
    fromMe: false,
    participant: `${phone}@s.whatsapp.net`,
    remoteJid: "status@broadcast",
  },
  message: {
    contactMessage: {
      displayName: name,
      vcard: [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `N:;${name};;`,
        `FN:${name}`,
        `item1.TEL;waid=${phone}:${phone}`,
        "item1.X-ABLabel:WhatsApp",
        "END:VCARD",
      ].join("\n"),
    },
  },
});

// ── Helper: send a message with "Forwarded many times" style ──
async function sendForwarded(sock, jid, text, mentions = []) {
  await sock.sendMessage(jid, {
    text: text,
    contextInfo: {
      forwardingScore: 999,
      isForwarded: false,   // false + high score => shows "Forwarded many times"
    },
    mentions: mentions
  }, { quoted: gift });
}

// ── Admin check helper (only for sender) ──
async function isUserAdmin(sock, jid, userId) {
  if (!userId) return false;
  try {
    const meta = await sock.groupMetadata(jid);
    const userJid = jidNormalizedUser(userId);
    return meta.participants.some(p => {
      const pJid = jidNormalizedUser(p.id);
      return pJid === userJid && (p.admin === 'admin' || p.admin === 'superadmin');
    });
  } catch {
    return false;
  }
}

module.exports = {
  config: {
    name: 'delete',
    aliases: ['del', 'uns'],
    permission: 2,
    prefix: true,
    categorie: 'Moderation',
    credit: 'Tanvir MD',
    usages: [
      '.delete (reply to any message) – Deletes the replied message',
      '.del – Alias',
      '.uns – Alias',
    ],
    description: 'Delete any message (text, media, group status) with admin privileges.'
  },

  execute: async (sock, msg, args, extra = {}) => {
    const from = extra.from || msg.key.remoteJid;

    // Only groups
    if (!from.endsWith('@g.us')) {
      if (typeof extra.reply === 'function') return extra.reply('❌ This command works only in groups.');
      return sock.sendMessage(from, { text: '❌ This command works only in groups.' }, { quoted: msg });
    }

    // Check sender admin
    const senderId = msg.key.participant || msg.key.remoteJid;
    const senderAdmin = await isUserAdmin(sock, from, senderId);
    if (!senderAdmin) {
      return sendForwarded(sock, from, '> _𝐓𝚑𝚒𝚜 𝚌𝚘𝚖𝚖𝚊𝚗𝚍 𝚐𝚛𝚘𝚞𝚙 𝚊𝚍𝚖𝚒𝚗 𝚘𝚗𝚕𝚢_');
    }

    // Get quoted message details
    const ctxInfo = msg.message?.extendedTextMessage?.contextInfo;
    if (!ctxInfo || !ctxInfo.stanzaId) {
      return sendForwarded(sock, from, '⚠️ Please reply to a message you want to delete.');
    }

    const quotedId = ctxInfo.stanzaId;
    const quotedParticipant = ctxInfo.participant || senderId;

    // ── Attempt deletion directly (no bot admin pre‑check) ──
    try {
      await sock.sendMessage(from, {
        delete: {
          remoteJid: from,
          fromMe: false,
          id: quotedId,
          participant: quotedParticipant
        }
      });
      await sendForwarded(sock, from, '✅ *Message Deleted Successfully*');
    } catch (err) {
      console.error('Delete error:', err);
      // Provide a user‑friendly error message
      let errorMsg = '❌ Failed to delete the message.';
      if (err.message && err.message.includes('not-authorized')) {
        errorMsg = '⚠️ Bot is not an admin or lacks permission to delete messages. Please make the bot an admin.';
      } else if (err.message) {
        errorMsg = `❌ Error: ${err.message}`;
      }
      await sendForwarded(sock, from, errorMsg);
    }
  },

  // Optional: Reaction delete – admin reacts with ❌ to delete the message
  // Uncomment if your framework supports event listeners
  /*
  event: async (sock, msg, extra) => {
    const reaction = msg.message?.reactionMessage?.text;
    if (reaction !== '❌') return;
    const from = msg.key.remoteJid;
    if (!from.endsWith('@g.us')) return;
    const senderId = msg.key.participant || msg.key.remoteJid;
    const isAdmin = await isUserAdmin(sock, from, senderId);
    if (!isAdmin) return;
    const reactedKey = msg.message.reactionMessage.key;
    try {
      await sock.sendMessage(from, {
        delete: {
          remoteJid: from,
          fromMe: false,
          id: reactedKey.id,
          participant: reactedKey.participant
        }
      });
    } catch (e) { console.error('Reaction delete error:', e); }
  }
  */
};
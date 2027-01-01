const isAdmin = global.isAdmin;

// Small caps converter function
function toSmallCaps(str) {
  const map = {
    'a': 'ᴀ', 'b': 'ʙ', 'c': 'ᴄ', 'd': 'ᴅ', 'e': 'ᴇ', 'f': 'ꜰ',
    'g': 'ɢ', 'h': 'ʜ', 'i': 'ɪ', 'j': 'ᴊ', 'k': 'ᴋ', 'l': 'ʟ',
    'm': 'ᴍ', 'n': 'ɴ', 'o': 'ᴏ', 'p': 'ᴘ', 'q': 'ϙ', 'r': 'ʀ',
    's': 'ꜱ', 't': 'ᴛ', 'u': 'ᴜ', 'v': 'ᴠ', 'w': 'ᴡ', 'x': 'χ',
    'y': 'ʏ', 'z': 'ᴢ',
    'A': 'ᴀ', 'B': 'ʙ', 'C': 'ᴄ', 'D': 'ᴅ', 'E': 'ᴇ', 'F': 'ꜰ',
    'G': 'ɢ', 'H': 'ʜ', 'I': 'ɪ', 'J': 'ᴊ', 'K': 'ᴋ', 'L': 'ʟ',
    'M': 'ᴍ', 'N': 'ɴ', 'O': 'ᴏ', 'P': 'ᴘ', 'Q': 'ϙ', 'R': 'ʀ',
    'S': 'ꜱ', 'T': 'ᴛ', 'U': 'ᴜ', 'V': 'ᴠ', 'W': 'ᴡ', 'X': 'χ',
    'Y': 'ʏ', 'Z': 'ᴢ'
  };
  return str.split('').map(c => map[c] || c).join('');
}

// ── Status Forward Contact (copied from mode.js) ──
const contacts = [
  { phone: "8801760234907", name: "𝐓ᴀɴᴠɪʀ-ᗷᴀʙʏ ⸙" },
  { phone: "8801714426665", name: "𝐓ᴀɴᴠɪʀ-ᗷᴀʙʏ ⸙" },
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
// ─────────────────────────────────────────────────────────

module.exports = {
  config: {
    name: 'kick',
    aliases: ['remove'],
    permission: 3, // group admin + bot owner
    prefix: true,
    categorie: 'Moderation',
    credit: 'Developed by Mohammad Nayan, Modified by Tanvir',
    description: 'Kicks a user from the group.',
    usages: [
      `${global.config.PREFIX}kick @username - Remove a tagged user from the group.`,
      `${global.config.PREFIX}kick (reply to a user) - Remove the replied user.`,
      `${global.config.PREFIX}remove @username - Alias for kick command.`,
    ]
  },

  start: async ({ event, api }) => {
    const sock = api;
    const { threadId, senderId, mentions, message } = event;
    const { isSenderAdmin, isBotAdmin } = await isAdmin(api, threadId, senderId);

    // ── helpers: plain reply and forwarded-style send ──
    const reply = (text) => {
      return sock.sendMessage(threadId, { text });
    };

    const sendForwarded = async (text, mentionsArray = []) => {
      await sock.sendMessage(threadId, {
        text: text,
        contextInfo: {
          forwardingScore: 999,
          isForwarded: false,
        },
        mentions: mentionsArray.length ? mentionsArray : undefined,
      }, { quoted: gift });
    };

    // Check if bot is admin
    if (!isBotAdmin) {
      await reply(toSmallCaps('Please make the bot an admin first.'));
      return;
    }

    // Check global bot owner list
    const botAdmins = global.config.ADMIN_IDS || [];
    const isBotOwner = botAdmins.includes(senderId);

    // Allow either group admin or bot owner
    if (!isSenderAdmin && !isBotOwner) {
      await reply(toSmallCaps('Only group admins can use the kick command.'));
      return;
    }

    const replyMessage = message.message?.extendedTextMessage?.contextInfo;

    // Kick via reply
    if (replyMessage && replyMessage.participant) {
      const userToKick = replyMessage.participant;
      const groupInfo = await api.groupMetadata(threadId);
      const groupName = groupInfo.subject;

      await api.groupParticipantsUpdate(threadId, [userToKick], 'remove');

      const kickMessage = `> *_@${userToKick.split('@')[0]} ʜᴀꜱ ʙᴇᴇɴ ᴋɪᴄᴋᴇᴅ ꜰʀᴏᴍ ᴛʜᴇ @${groupName} ɢʀᴏᴜᴩ_*`;
      await sendForwarded(kickMessage, [userToKick]);
      return;
    }

    // Kick via mentions
    if (mentions.length > 0) {
      console.log(`Mentioned users to kick: ${mentions}`);

      const groupInfo = await api.groupMetadata(threadId);
      const groupName = groupInfo.subject;

      await api.groupParticipantsUpdate(threadId, mentions, 'remove');

      const mentionNames = mentions.map(id => `@${id.split('@')[0]}`).join(', ');
      const kickMessage = `> *_${mentionNames} ʜᴀᴠᴇ ʙᴇᴇɴ ᴋɪᴄᴋᴇᴅ ꜰʀᴏᴍ ᴛʜᴇ @${groupName} ɢʀᴏᴜᴩ_*`;

      await sendForwarded(kickMessage, mentions);
    } else {
      await sendForwarded(toSmallCaps('Please reply to a user or tag a user to kick.'));
    }
  }
};
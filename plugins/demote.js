// ── Status Forward Contact (copied from antilink.js) ──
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

// ── Helper: send a message with "Forwarded many times" style ──
async function sendForwarded(api, threadId, text, mentions = []) {
  const sock = api;
  await sock.sendMessage(threadId, {
    text: text,
    contextInfo: {
      forwardingScore: 999,
      isForwarded: false,   // false + high score => shows "Forwarded many times"
    },
    mentions: mentions
  }, { quoted: gift });
}
// ──────────────────────────────────────────────────────────────

module.exports = {
    config: {
      name: 'demote',
      aliases: ['down', 'unadmin'],
      permission: 2,
      prefix: 'both',
      categorie: 'Moderation',
      credit: 'Developed by Mohammad Nayan',
      usages: [
        `${global.config.PREFIX}demote @user - Demotes the mentioned user from admin.`,
        `${global.config.PREFIX}down @user - Alias for the demote command.`,
        `${global.config.PREFIX}unadmin @user - Alias for the demote command.`
      ]
    },
  start: async ({ event, api }) => {
    const { threadId, mentions, isSenderAdmin, isGroup } = event;

    if (!isGroup) {
      return sendForwarded(api, threadId, 'This command works only in groups.');
    }

    if (!isSenderAdmin) {
      return sendForwarded(api, threadId, 'ᴛʜɪꜱ ᴄᴏᴍᴍᴀɴᴅ ɢʀᴏᴜᴩ ᴀᴅᴍɪɴ ᴏɴʟʏ');
    }

    if (mentions.length === 0) {
      return sendForwarded(api, threadId, 'Please mention a user to demote.');
    }

    const userToDemote = mentions[0];

    try {
      await api.groupParticipantsUpdate(threadId, [userToDemote], 'demote');
      await sendForwarded(api, threadId, `User @${userToDemote.split('@')[0]} has been demoted from admin.`, [userToDemote]);
    } catch (error) {
      console.error('Error demoting user:', error);
      await sendForwarded(api, threadId, 'An error occurred while demoting the user. Please try again.');
    }
  }
};

const { getGoodbye } = require('../utils/groupSettings');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(process.cwd(), 'database', 'goodbye.json');

module.exports = {
  event: 'remove',
  handle: async ({ api, event }) => {

    // ── ON/OFF check ──────────────────────────────────────────────────────────
    let db = {};
    if (fs.existsSync(DB_PATH)) {
      try { db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); } catch {}
    }
    if (!db[event.id]) return;

    // ── Goodbye message ───────────────────────────────────────────────────────
    const removedMembers = event.participants;

    let groupName = "এই গ্রুপ";
    let totalMembers = 0;
    try {
      const groupInfo = await api.groupMetadata(event.id);
      groupName = groupInfo.subject || "এই গ্রুপ";
      totalMembers = groupInfo.participants.length;
    } catch (error) {
      console.log("গ্রুপের নাম পাওয়া যায়নি:", error.message);
    }

    let botNumber = "unknown";
    try {
      if (typeof api.getMe === 'function') {
        const me = await api.getMe();
        botNumber = me.id;
      }
    } catch (e) {
      if (api.user) botNumber = api.user?.id || api.user?.jid;
    }

    const gift = {
      key: {
        fromMe: false,
        participant: `0@s.whatsapp.net`,
        remoteJid: "status@broadcast",
      },
      message: {
        contactMessage: {
          displayName: "ᴛᴀɴᴠɪʀ-ᴍᴅ",
          vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:ᴛᴀɴᴠɪʀ-ᴍᴅ\nitem1.TEL;waid=${botNumber.split('@')[0]}:${botNumber.split('@')[0]}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
        },
      },
    };

    for (const member of removedMembers) {
      const memberId = typeof member === 'string' ? member : member.id;
      const mention = `@${memberId.split('@')[0]}`;

      let template = getGoodbye(event.id);
      let goodbyeMessage = template
        .replace(/{groupName}/g, groupName)
        .replace(/{mention}/g, mention)
        .replace(/{totalMembers}/g, totalMembers);

      await api.sendMessage(event.id, {
        text: goodbyeMessage,
        mentions: [memberId]
      }, { quoted: gift });
    }
  }
};

const { getWelcome } = require('../utils/groupSettings');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(process.cwd(), 'database', 'welcome.json');

module.exports = {
  event: 'add',
  handle: async ({ api, event }) => {

    // ── ON/OFF check ──────────────────────────────────────────────────────────
    let db = {};
    if (fs.existsSync(DB_PATH)) {
      try { db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); } catch {}
    }
    if (!db[event.id]) return;

    // ── Welcome message ───────────────────────────────────────────────────────
    const newMembers = event.participants;
    const groupInfo = await api.groupMetadata(event.id);
    const groupName = groupInfo.subject;
    const totalMembers = groupInfo.participants.length;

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

    for (const member of newMembers) {
      const memberId = typeof member === 'string' ? member : member.id;
      let profilePicUrl;
      try {
        profilePicUrl = await api.profilePictureUrl(memberId, 'image');
      } catch (error) {
        profilePicUrl = "https://i.ibb.co/2kX1MZL/default.jpg";
      }

      const username = `@${memberId.split('@')[0]}`;
      let template = getWelcome(event.id);
      let finalMessage = template
        .replace(/{groupName}/g, groupName)
        .replace(/{mention}/g, username)
        .replace(/{totalMembers}/g, totalMembers);

      await api.sendMessage(event.id, {
        image: { url: profilePicUrl },
        caption: finalMessage,
        mentions: [memberId]
      }, { quoted: gift });
    }
  }
};

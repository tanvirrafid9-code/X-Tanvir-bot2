const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(process.cwd(), 'database', 'welcome.json');

function readDB() {
  if (!fs.existsSync(DB_PATH)) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify({}));
  }
  try { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); } catch { return {}; }
}

function writeDB(data) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

module.exports = {
  config: {
    name: "welcome",
    aliases: ["wlc"],
    permission: 3,
    prefix: true,
    description: "Turn welcome message ON/OFF for this group",
    category: "Group",
    credit: "developed by Tanvir",
    usages: ["welcome on/off"],
  },
  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId, senderId } = event;

    // ==== বটের নাম্বার বের করা (Pink.js থেকে নেওয়া) ====
    let botNumber = "unknown";
    try {
      const me = await api.getMe();
      botNumber = me.id;
    } catch (e) {
      if (api.user) botNumber = api.user.id;
    }

    // ==== স্টাটাস ফরওয়ার্ড কন্টাক্ট কার্ড (Display Name: Tꫝɴᴠɪʀ ʙꫝʙʏ) ====
    const gift = {
      key: {
        fromMe: false,
        participant: `0@s.whatsapp.net`,
        remoteJid: "status@broadcast",
      },
      message: {
        contactMessage: {
          displayName: "Tꫝɴᴠɪʀ ʙꫝʙʏ",
          vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:Tꫝɴᴠɪʀ ʙꫝʙʏ\nitem1.TEL;waid=${botNumber.split('@')[0]}:${botNumber.split('@')[0]}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
        },
      },
    };

    if (!args[0]) {
      return await sock.sendMessage(threadId, { text: 'Usage: .welcome on/off' }, { quoted: gift });
    }

    const action = args[0].toLowerCase();
    if (action !== 'on' && action !== 'off') {
      return await sock.sendMessage(threadId, { text: 'Usage: .welcome on/off' }, { quoted: gift });
    }

    // Admin check is permission-based now (like promote.js): permission: 3
    // in config above is enforced by the command loader before start() even
    // runs, so the bot's own JID is matched correctly and we don't need the
    // old manual participant-list scan that was failing here.

    let groupName = threadId;
    try {
      const meta = await api.groupMetadata(threadId);
      groupName = meta.subject || threadId;
    } catch (e) {}

    const db = readDB();
    const styledWelcome = '𝐖ᴇʟᴄᴏᴍᴇ';

    if (action === 'on') {
      db[threadId] = true;
      writeDB(db);
      await sock.sendMessage(threadId, { text: `> ✅ ${styledWelcome} message ON for ${groupName}` }, { quoted: gift });
    } else {
      db[threadId] = false;
      writeDB(db);
      await sock.sendMessage(threadId, { text: `> ❌ ${styledWelcome} message OFF for ${groupName}` }, { quoted: gift });
    }
  },
};

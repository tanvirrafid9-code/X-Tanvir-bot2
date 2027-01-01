/**
 * Mode Command - Per Bot Private/Public Mode
 * Fixed for LID and Multi-Clone Path compatibility
 * Added Status Forward System (quoted contact with "Forwarded many times")
 */
const fs = require('fs');
const path = require('path');

// ── Status Forward Contact (copied from serialize.js) ──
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

function loadUserConfig(phoneNumber) {
  const cleanPhone = phoneNumber.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
  const userConfigPath = path.join(process.cwd(), 'auth_clones', cleanPhone, 'userConfig.json');
  try {
    if (fs.existsSync(userConfigPath)) {
      return JSON.parse(fs.readFileSync(userConfigPath, 'utf8'));
    }
  } catch (e) {}
  return { mode: 'public' };
}

function saveUserConfig(phoneNumber, data) {
  const cleanPhone = phoneNumber.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
  const userConfigPath = path.join(process.cwd(), 'auth_clones', cleanPhone, 'userConfig.json');
  fs.mkdirSync(path.dirname(userConfigPath), { recursive: true });
  fs.writeFileSync(userConfigPath, JSON.stringify(data, null, 2));
}

module.exports = {
  name: 'mode',
  aliases: ['botmode', 'privatemode', 'publicmode'],
  description: 'Toggle bot between private and public mode',
  
  async run(sock, m, args, extra) {
    const senderJid = m.key.participant || m.key.remoteJid;

    // Ensure LID mapping exists before processing (if global function available)
    if (typeof ensureLidMapping === 'function') {
      await ensureLidMapping(sock, senderJid, sock.user.id);
    }

    // ── helper: send with "Forwarded many times" using gift as quoted ──
    const sendForwarded = async (text) => {
      await sock.sendMessage(m.key.remoteJid, {
        text: text,
        contextInfo: {
          forwardingScore: 999,
          isForwarded: false,   // false + high score => shows "Forwarded many times"
        }
      }, { quoted: gift });
    };

    // fallback reply (without forwarded style) – used for simple responses
    const reply = (text) => {
      if (extra && typeof extra.reply === 'function') return extra.reply(text);
      return sock.sendMessage(m.key.remoteJid, { text }, { quoted: m });
    };
    // ────────────────────────────────────────────────────────────────

    // ক্লোন বটের নিজস্ব নম্বর এবং মেসেজ পাঠানো ব্যক্তির আইডি বের করা
    const phoneNumber = sock.user.id; 
    const cleanBotPhone = phoneNumber.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    const senderUser = senderJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');

    // ১. প্রথমত চেক করা মেসেজটি বটের নিজের অ্যাকাউন্ট থেকে এসেছে কি না (fromMe)
    let isOwner = m.key.fromMe === true;

    // ২. LID থেকে আসল নাম্বার বের করার রিয়েল-টাইম চেক
    let actualSenderPhone = senderUser;
    if (senderJid.includes('@lid')) {
        const reverseMappingPath = path.join(process.cwd(), 'auth_clones', cleanBotPhone, `lid-mapping-${senderUser}_reverse.json`);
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

    // ৩. গ্লোবাল অ্যাডমিন চেক
    const globalAdmins = (global.config && global.config.ADMIN_IDS) || [];
    const cleanAdmins = globalAdmins.map(id => id.toString().replace(/[^0-9]/g, ''));

    if (actualSenderPhone === cleanBotPhone || cleanAdmins.includes(actualSenderPhone)) {
        isOwner = true;
    }

    // ওনার চেক ভ্যালিডেশন (ইংরেজি মেসেজ)
    if (!isOwner) {
      return reply('❌ This command can only be used by the bot owner.');
    }

    const userConfig = loadUserConfig(cleanBotPhone);
    const currentMode = userConfig.mode || 'public';

    if (!args[0]) {
      const description = currentMode === 'private'
        ? 'Only bot owner can use commands'
        : 'Everyone can use commands';

      // এই মেসেজটি ফরওয়ার্ডেড স্টাইলে পাঠানো হচ্ছে
      return sendForwarded(
        `🤖 *Bot Mode*\n\n` +
        `Current Mode: *${currentMode.toUpperCase()}*\n` +
        `Status: ${description}\n\n` +
        `Usage:\n` +
        `.mode private - Only owner can use\n` +
        `.mode public - Everyone can use`
      );
    }

    const mode = args[0].toLowerCase();

    if (mode === 'private' || mode === 'priv') {
      if (currentMode === 'private') {
        return sendForwarded('🔒 Bot is already in *PRIVATE* mode.\nOnly owner can use commands.');
      }

      userConfig.mode = 'private';
      saveUserConfig(cleanBotPhone, userConfig);
      return sendForwarded('🔒 Bot mode changed to *PRIVATE*\n\nOnly bot owner can use commands now.');
    }

    if (mode === 'public' || mode === 'pub') {
      if (currentMode === 'public') {
        return sendForwarded('🌐 Bot is already in *PUBLIC* mode.\nEveryone can use commands.');
      }

      userConfig.mode = 'public';
      saveUserConfig(cleanBotPhone, userConfig);
      return sendForwarded('🌐 Bot mode changed to *PUBLIC*\n\nEveryone can use commands now.');
    }

    return sendForwarded('⚠️ Invalid mode. Use *public* or *private*');
  }
};
// setchannel.js - Set newsletter channel JID and name (per‑user config)
const fs = require('fs');
const path = require('path');

function styleText(text) {
  const map = {
    'A': 'ᴀ', 'a': 'ᴀ', 'B': 'ʙ', 'b': 'ʙ', 'C': 'ᴄ', 'c': 'ᴄ',
    'D': 'ᴅ', 'd': 'ᴅ', 'E': 'ᴇ', 'e': 'ᴇ', 'F': 'ꜰ', 'f': 'ꜰ',
    'G': 'ɢ', 'g': 'ɢ', 'H': 'ʜ', 'h': 'ʜ', 'I': 'ɪ', 'i': 'ɪ',
    'J': 'ᴊ', 'j': 'ᴊ', 'K': 'ᴋ', 'k': 'ᴋ', 'L': 'ʟ', 'l': 'ʟ',
    'M': 'ᴍ', 'm': 'ᴍ', 'N': 'ɴ', 'n': 'ɴ', 'O': 'ᴏ', 'o': 'ᴏ',
    'P': 'ᴘ', 'p': 'ᴘ', 'Q': 'ǫ', 'q': 'ǫ', 'R': 'ʀ', 'r': 'ʀ',
    'S': 'ꜱ', 's': 'ꜱ', 'T': 'ᴛ', 't': 'ᴛ', 'U': 'ᴜ', 'u': 'ᴜ',
    'V': 'ᴠ', 'v': 'ᴠ', 'W': 'ᴡ', 'w': 'ᴡ', 'X': 'x', 'x': 'x',
    'Y': 'ʏ', 'y': 'ʏ', 'Z': 'ᴢ', 'z': 'ᴢ'
  };
  return text.split('').map(ch => map[ch] || ch).join('');
}

function loadUserConfig(phoneNumber) {
  const configPath = path.join(process.cwd(), 'auth_clones', phoneNumber, 'userConfig.json');
  if (fs.existsSync(configPath)) {
    try { return JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch (e) {}
  }
  return {
    botNumber: phoneNumber,
    botName: global.config?.botName || "TANVIR-MD",
    botOwner: phoneNumber,
    botPic: global.config?.helpPic || "",
    botInfo: "I am a WhatsApp bot",
    botInfoPic: ""
  };
}

function saveUserConfig(phoneNumber, config) {
  const configPath = path.join(process.cwd(), 'auth_clones', phoneNumber, 'userConfig.json');
  const dir = path.dirname(configPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
}

module.exports = {
  config: {
    name: "setchannel",
    aliases: ["setch", "channel"],
    prefix: true,
    description: "Set newsletter channel JID and name (owner only)"
  },
  run: async (api, message, args) => {
    const sock = api;
    const from = message.key.remoteJid;
    const senderJid = message.key.participant || message.key.remoteJid;
    const senderUser = senderJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    const botNumber = api.user.id.split(':')[0];

    let isOwner = message.key.fromMe === true;

    let actualSenderPhone = senderUser;
    if (senderJid.includes('@lid')) {
      const reverseMappingPath = path.join(process.cwd(), 'auth_clones', botNumber, `lid-mapping-${senderUser}_reverse.json`);
      if (fs.existsSync(reverseMappingPath)) {
        try {
          const raw = fs.readFileSync(reverseMappingPath, 'utf8').trim();
          if (raw) {
            const clean = JSON.parse(raw);
            actualSenderPhone = clean.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
          }
        } catch (e) {}
      }
    }

    const globalAdmins = (global.config && global.config.ADMIN_IDS) || [];
    const cleanAdmins = globalAdmins.map(id => id.toString().replace(/[^0-9]/g, ''));
    if (actualSenderPhone === botNumber || cleanAdmins.includes(actualSenderPhone)) {
      isOwner = true;
    }

    if (!isOwner) {
      return sock.sendMessage(from, { text: styleText('❌ This command is only for the bot owner.') });
    }

    const jid = args[0]?.trim();
    if (!jid || !jid.includes('@newsletter')) {
      return sock.sendMessage(from, { text: styleText('⚠️ Please provide a valid newsletter JID. Example: .setchannel 120363429548921638@newsletter My Channel') });
    }

    let channelName = args.slice(1).join(' ').trim();
    const userConfig = loadUserConfig(botNumber);

    // If no name provided, try to fetch automatically
    if (!channelName) {
      try {
        if (typeof api.newsletterMeta === 'function') {
          const meta = await api.newsletterMeta('jid', jid);
          if (meta && meta.name) {
            channelName = meta.name;
          }
        }
      } catch (e) {}
      if (!channelName) {
        channelName = userConfig.channelName || 'TANVIR-MD'; // fallback
      }
    }

    userConfig.channelJid = jid;
    userConfig.channelName = channelName;
    saveUserConfig(botNumber, userConfig);

    return sock.sendMessage(from, { text: styleText(`✅ Channel set to:\n🆔 ${jid}\n📛 ${channelName}`) });
  }
};
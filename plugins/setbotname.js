// setbotname.js - Change bot name in groups & inbox (per‑user config)
// Owner-only access with LID & global admin support.
const fs = require('fs');
const path = require('path');

// ---------- Font styling ----------
function styleText(text) {
  const map = {
    'A': 'ᴀ', 'a': 'ᴀ',
    'B': 'ʙ', 'b': 'ʙ',
    'C': 'ᴄ', 'c': 'ᴄ',
    'D': 'ᗪ', 'd': 'ᗪ',
    'E': 'ᴇ', 'e': 'ᴇ',
    'F': 'ꜰ', 'f': 'ꜰ',
    'G': 'ɢ', 'g': 'ɢ',
    'H': 'ʜ', 'h': 'ʜ',
    'I': 'ɪ', 'i': 'ɪ',
    'J': 'ᴊ', 'j': 'ᴊ',
    'K': 'ᴋ', 'k': 'ᴋ',
    'L': 'ʟ', 'l': 'ʟ',
    'M': 'ᴍ', 'm': 'ᴍ',
    'N': 'ɴ', 'n': 'ɴ',
    'O': 'ᴏ', 'o': 'ᴏ',
    'P': 'ᴘ', 'p': 'ᴘ',
    'Q': 'ǫ', 'q': 'ǫ',
    'R': 'ʀ', 'r': 'ʀ',
    'S': 'ꜱ', 's': 'ꜱ',
    'T': 'T', 't': 'T',   // T stays
    'U': 'ᴜ', 'u': 'ᴜ',
    'V': 'ᴠ', 'v': 'ᴠ',
    'W': 'ᴡ', 'w': 'ᴡ',
    'X': 'x', 'x': 'x',
    'Y': 'ʏ', 'y': 'ʏ',
    'Z': 'ᴢ', 'z': 'ᴢ'
  };
  return text.split('').map(ch => map[ch] || ch).join('');
}

// ---------- Config functions ----------
function loadUserConfig(phoneNumber) {
    const configPath = path.join(process.cwd(), 'auth_clones', phoneNumber, 'userConfig.json');
    if (fs.existsSync(configPath)) {
        try {
            return JSON.parse(fs.readFileSync(configPath, 'utf8'));
        } catch (e) {
            console.error(`Config parse error for ${phoneNumber}:`, e.message);
        }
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

// ---------- Status Forward System (taken from menu.js) ----------
// Replies show a quoted card from status@broadcast + the "Forwarded many times" label.
// This is only how the message LOOKS - nothing is actually forwarded.
function buildGift(botName, botNumber) {
  return {
    key: {
      fromMe: false,
      participant: `0@s.whatsapp.net`,
      remoteJid: "status@broadcast",
    },
    message: {
      contactMessage: {
        displayName: botName,
        vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:${botName}\nitem1.TEL;waid=${botNumber}:${botNumber}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
      },
    },
  };
}

// fresh object every call (Baileys adds the quoted info into contextInfo)
function forwardedContext() {
  return {
    contextInfo: {
      forwardingScore: 999,
      isForwarded: true,
    },
  };
}

module.exports = {
    config: {
        name: "setbotname",
        aliases: ["setname", "botname"],
        prefix: true,
        description: "Change bot name (owner only)"
    },
    run: async (api, message, args) => {
        const sock = api;
        const from = message.key.remoteJid;
        const senderJid = message.key.participant || message.key.remoteJid;
        const senderUser = senderJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
        const botNumber = api.user.id.split(':')[0];

        // ---------- Status Forward style reply ----------
        const currentName =
            loadUserConfig(botNumber).botName || (global.config && global.config.botName) || "TANVIR-MD";
        let gift = buildGift(currentName, botNumber);
        const send = (text) =>
            sock.sendMessage(from, { text, ...forwardedContext() }, { quoted: gift });

        // ---------- Owner check (same as mode.js) ----------
        let isOwner = message.key.fromMe === true;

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
            const errMsg = styleText('❌ This command is only for the bot owner.');
            return send(errMsg);
        }

        // ---------- Command logic ----------
        const newName = args.join(' ').trim();
        if (!newName) {
            const hint = styleText('⚠️ Please provide a name. Example: .setbotname My Bot');
            return send(hint);
        }
        if (newName.length > 30) {
            const errMsg = styleText('❌ Name cannot exceed 30 characters.');
            return send(errMsg);
        }

        // Load config and update name
        const userConfig = loadUserConfig(botNumber);
        userConfig.botName = newName;
        saveUserConfig(botNumber, userConfig);

        // (Optional) Also update WhatsApp profile name – uncomment if needed
        // await api.updateProfileName(newName);

        const successMsg = styleText(`✅ Bot name changed to *${newName}*.`);
        // quoted card now shows the NEW bot name
        gift = buildGift(newName, botNumber);
        await send(successMsg);
    }
};
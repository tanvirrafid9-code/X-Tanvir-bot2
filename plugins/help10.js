const axios = require("axios");
const os = require("os");
const fs = require("fs");
const path = require("path");

// Helper: format uptime
function formatUptime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${hours}h ${minutes}m ${secs}s`;
}

// Helper: format memory
function formatMemory(bytes) {
  return (bytes / (1024 ** 3)).toFixed(2);
}

// Small caps converter
function toSmallCaps(str) {
  const map = {
       'a': 'ᴀ', 'b': 'ʙ', 'c': 'ᴄ', 'd': 'ᴅ', 'e': 'ᴇ', 'f': 'ғ', 'g': 'ɢ', 'h': 'ʜ',
    'i': 'ɪ', 'j': 'ᴊ', 'k': 'ᴋ', 'l': 'ʟ', 'm': 'ᴍ', 'n': 'ɴ', 'o': 'ᴏ', 'p': 'ᴘ',
    'q': 'ǫ', 'r': 'ʀ', 's': 's', 't': 'ᴛ', 'u': 'ᴜ', 'v': 'ᴠ', 'w': 'ᴡ', 'x': 'x',
    'y': 'ʏ', 'z': 'ᴢ'
  };
  return str.split('').map(ch => map[ch.toLowerCase()] || ch).join('');
}

module.exports = {
  config: {
    name: "help",
    aliases: [],
    permission: 0,
    prefix: true,
    description: 'Show command details.',
    category: 'Utility',
    credit: 'Developed by Mohammad Tanvir',
    usages: ['help <command name>'],
  },

  start: async ({ event, api, args, loadcmd }) => {
    const sock = api;
    // React with 📃 emoji when help command is used
    if (event.react) {
      await event.react('🌚').catch(err => console.error('React error:', err.message));
    }
    
    const { threadId, getPrefix, senderId } = event;
    const getAllCommands = () => loadcmd.map((plugin) => plugin.config);
    const commands = getAllCommands();

    const prefix = await getPrefix(threadId);
    const globalPrefix = global.config.PREFIX;

    // বট নম্বর বের করা
    const botNumber = api.user.id.split(':')[0];

    let userConfig = null;
    if (botNumber && botNumber !== "unknown") {
      const configPath = path.join(process.cwd(), 'auth_clones', botNumber, 'userConfig.json');
      if (fs.existsSync(configPath)) {
        try {
          userConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        } catch (e) {}
      }
    }

    const botName = (userConfig && userConfig.botName) ? userConfig.botName : (global.config.botName || "TANVIR-MD");
    const ownerName = (userConfig && userConfig.botOwner) ? userConfig.botOwner : (global.config.botOwner || "Tanvir");
    const mode = (userConfig && userConfig.mode) ? userConfig.mode.toUpperCase() : "PUBLIC";
    const helpPicUrl = (userConfig && userConfig.botPic) ? userConfig.botPic : global.config.helpPic;
    const botVersion = (userConfig && userConfig.botVersion) ? userConfig.botVersion : (global.config.version || "1.0.0");

    const uptimeSec = process.uptime();
    const uptimeStr = formatUptime(uptimeSec);
    const usedRamGB = formatMemory(process.memoryUsage().rss);
    const totalRamGB = formatMemory(os.totalmem());
    const timezone = global.config.timeZone || "Asia/Dhaka";
    const currentTime = new Date().toLocaleTimeString("en-US", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true
    });

    let pushname = "";
    if (event.pushName) pushname = event.pushName;
    else if (event.sender?.pushName) pushname = event.sender.pushName;
    else if (event.message?.pushName) pushname = event.message.pushName;
    else if (event.senderName) pushname = event.senderName;
    else if (event.author) pushname = event.author;
    if (!pushname || pushname.trim() === "") {
      if (senderId) pushname = `@${senderId.split('@')[0]}`;
      else pushname = "User";
    }

    const totalCommands = commands.length;

    // গিফট মেসেজ এবং মেসেজ পেলোড আগেই তৈরি করে রাখি
    let botNumberForDisplay = api.user.id;
    const gift = {
      key: {
        fromMe: false,
        participant: `0@s.whatsapp.net`,
        remoteJid: "status@broadcast",
      },
      message: {
        contactMessage: {
          displayName: botName,
          vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:${botName}\nitem1.TEL;waid=${botNumberForDisplay.split('@')[0]}:${botNumberForDisplay.split('@')[0]}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
        },
      },
    };

    const channelJid = '120363429548921638@newsletter';
    const channelName = 'TANVIR-MD';

    const messagePayload = {
      contextInfo: {
        forwardingScore: 999,
        isForwarded: true,
        forwardedNewsletterMessageInfo: {
          newsletterJid: channelJid,
          newsletterName: channelName,
          serverMessageId: 143
        },
        mentionedJid: [senderId]
      }
    };

    // ========== কমান্ড ডিটেইলস দেখানোর অংশ ==========
    if (!args[0]) {
      return sock.sendMessage(threadId, { text: `❌ Usage: ${prefix}help <command>` }, { quoted: gift });
    }

    const cmdName = args[0].toLowerCase();
    const cmd = commands.find(c => c.name === cmdName || (c.aliases && c.aliases.includes(cmdName)));

    if (!cmd) {
      return sock.sendMessage(threadId, { text: `❌ "${cmdName}" Tʜᴇʀᴇ iꜱ ɴᴏ ᴄᴏᴍᴍᴀɴᴅ ɪɴ tʜᴇ nᴀᴍᴇ.` }, { quoted: gift });
    }

    let detail = `*╭───〔📄 Cᴏᴍᴍᴀɴᴅ Dᴇᴛᴀɪʟs〕───✦*\n`;
    detail += `*┃📛 Nᴀᴍᴇ      : ${cmd.name}*\n`;
    detail += `*┃📝 Dᴇꜱᴄʀɪᴩᴛɪᴏɴ : ${cmd.description || 'No description'}*\n`;
    detail += `*┃📚 Cᴀᴛᴇɢᴏʀʏ   : ${cmd.category || 'General'}*\n`;
    detail += `*┃🔑 Pᴇʀᴍɪꜱꜱɪᴏɴ : ${cmd.permission === 0 ? 'All' : cmd.permission === 1 ? 'Admin' : 'Owner'}*\n`;
    detail += `*┃⚡ Uꜱᴀɢᴇ      : ${cmd.usages ? cmd.usages.map(u => prefix + u).join('\n┃    ') : prefix + cmd.name}*\n`;
    detail += `*┃👨‍💻 Cʀᴇᴅɪᴛ     : ${cmd.credit || 'Unknown'}*\n`;
    detail += `*╰─────────────────╯*`;

    return sock.sendMessage(threadId, { text: detail, ...messagePayload }, { quoted: gift });
  },
};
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

module.exports = {
  config: {
    name: "alive",
    aliases: [],
    permission: 0,
    prefix: true,
    description: "Check if bot is alive with system stats & spinner animation",
    category: "Utility",
    credit: "Developed by Tanvir",
    usages: ["alive"],
  },

  start: async ({ event, api, args, loadcmd }) => {
    const sock = api;
    const { threadId, senderId, getPrefix } = event;

    // ✅ FIX: Extract user's push name robustly (same as help.js & list.js)
    let pushname = "";
    if (event.pushName) pushname = event.pushName;
    else if (event.sender?.pushName) pushname = event.sender.pushName;
    else if (event.message?.pushName) pushname = event.message.pushName;
    else if (event.senderName) pushname = event.senderName;
    else if (event.author) pushname = event.author;
    if (!pushname || pushname.trim() === "") {
      if (senderId) pushname = `@${senderId.split("@")[0]}`;
      else pushname = "User";
    }

    // বটের নাম্বার বের করা (কন্টাক্ট কার্ডের জন্য)
    let botNumber = "unknown";
    try {
      const me = await api.getMe();
      botNumber = me.id.split("@")[0];
    } catch (e) {
      if (api.user) botNumber = api.user.id.split(":")[0];
      else botNumber = global.config.ownerNumber || "unknown";
    }

    // ইউজার কনফিগ লোড (থাকলে)
    let userConfig = null;
    if (botNumber && botNumber !== "unknown") {
      const configPath = path.join(process.cwd(), "auth_clones", botNumber, "userConfig.json");
      if (fs.existsSync(configPath)) {
        try {
          userConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
        } catch (e) {}
      }
    }

    const botName = userConfig?.botName || global.config.botName || "TANVIR-MD";
    const botVersion = userConfig?.botVersion || global.config.version || "1.0.0";
    const ownerName = userConfig?.botOwner || global.config.botOwner || "Tanvir";
    const mode = global.config.mode || "PUBLIC";

    // মোট কমান্ড সংখ্যা
    const totalCommands = loadcmd ? loadcmd.length : 0;

    // সিস্টেম ইনফো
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
      hour12: true,
    });
    const currentDate = new Date().toLocaleDateString("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    // প্রিফিক্স
    const prefix = await getPrefix(threadId);

    // স্পিনার ইমোজি লিস্ট (শেষের 🪐 বাদে)
    const spinEmojis = ["😔", "🥺", "🙂", "🙃", "😩", "💗"];
    const finalEmoji = "🪐";

    // কন্টাক্ট কার্ড (কোয়োটেড মেসেজের জন্য)
    const gift = {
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

    // প্রথম মেসেজ তৈরি (স্পিনার শুরুর জন্য)
    const initialCaption = `ꀍꏂ꒒꒒ꂦ, ${pushname}! ✨\n*${botName} ɪꜱ ᴀᴄᴛɪᴠᴇ* ${spinEmojis[0]}`;

    const firstMsg = await sock.sendMessage(
      threadId,
      {
        text: initialCaption,
        contextInfo: {
          mentionedJid: [senderId],
          forwardingScore: 5,
          isForwarded: false,
        },
      },
      { quoted: gift }
    );

    const msgKey = firstMsg.key;

    // স্পিনার অ্যানিমেশন (ইমোজি পরিবর্তন)
    for (let i = 1; i < spinEmojis.length; i++) {
      await delay(400);
      await sock.sendMessage(
        threadId,
        {
          text: `ꀍꏂ꒒꒒ꂦ, ${pushname}! ✨\n*${botName} ɪꜱ ᴀᴄᴛɪᴠᴇ* ${spinEmojis[i]}`,
          edit: msgKey,
          contextInfo: { mentionedJid: [senderId] },
        },
        { quoted: gift }
      );
    }

    // শেষ স্পিনার ফ্রেম (🪐)
    await delay(400);
    await sock.sendMessage(
      threadId,
      {
        text: `ꀍꏂ꒒꒒ꂦ, ${pushname}! ✨\n*${botName} ɪꜱ ᴀᴄᴛɪᴠᴇ* ${finalEmoji}`,
        edit: msgKey,
        contextInfo: { mentionedJid: [senderId] },
      },
      { quoted: gift }
    );

    await delay(400);

    // ফাইনাল স্ট্যাটাস মেসেজ (Total commands যোগ করা হয়েছে, পাওয়ার্ড বাই লাইন সবশেষে)
    const finalStats = `╭━━━〔🌟 *BOT STATUS* 〕━━━✦
┃ ✨ *User*      : ${pushname}
┃ 🤖 *Bot*       : ${botName}
┃ 📌 *Mode*      : ${mode}
┃ ⏱ *Uptime*    : ${uptimeStr}
┃ 💾 *RAM*       : ${usedRamGB} / ${totalRamGB} GB
┃ 🕐 *Time*      : ${currentTime}
┃ 📅 *Date*      : ${currentDate}
┃ 🧬 *Version*   : ${botVersion}
┃ 📜 *Commands*  : ${totalCommands}
┃ 👑 *Owner*     : ${ownerName}
╰━━━━━━━━━━━━━━━━━━━╯

🪐 *${botName} is alive & running smoothly!*

> Pᴏᴡᴇʀᴇᴅ Bʏ Tᴀɴᴠɪʀ-Tᴇᴀᴄʜ-x`;

    await sock.sendMessage(
      threadId,
      {
        text: finalStats,
        edit: msgKey,
        contextInfo: {
          mentionedJid: [senderId],
          forwardingScore: 5,
          isForwarded: false,
        },
      },
      { quoted: gift }
    );
  },
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
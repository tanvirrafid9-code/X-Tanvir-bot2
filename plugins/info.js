const os = require('os');
const fs = require('fs');
const path = require('path');

function loadUserConfig(phoneNumber) {
    const configPath = path.join(process.cwd(), 'auth_clones', phoneNumber, 'userConfig.json');
    if (fs.existsSync(configPath)) {
        try {
            return JSON.parse(fs.readFileSync(configPath, 'utf8'));
        } catch (e) {}
    }
    return {
        botNumber: phoneNumber,
        botName: global.config.botName || "TANVIR-MD",
        botOwner: phoneNumber,
        botPic: global.config.helpPic || "",
        botInfo: "I am a WhatsApp bot",
        botInfoPic: ""
    };
}

module.exports = {
  config: {
    name: 'info',
    aliases: ['about', 'admininfo', 'serverinfo'],
    permission: 0,
    prefix: 'both',
    category: 'Utilities',
    credit: 'Developed by Mohammad Nayan',
    usages: [`${global.config.PREFIX}info`],
  },
  start: async ({ event, api, message }) => {
    const sock = api;
    try {
      const from = event.threadId;
      const botNumber = api.user.id.split(':')[0];
      const userConfig = loadUserConfig(botNumber);

      // per-user bot info text + pic
      const finalInfo = userConfig.botInfo || `
╭━━━〔🖤 𝐏𝐄𝐑𝐒𝐎𝐍𝐀𝐋 𝐈𝐍𝐅𝐎 🖤〕━━╮
┃ ✦ 𝔸𝕤𝕒𝕝𝕒𝕞𝕦 𝔸𝕝𝕒𝕚𝕜𝕦𝕞 ✨
┃ 🥷𝐍𝐚𝐦𝐞 : *тαиνιʀ ᴀɴᴊᴜᴍ ʀᴀꜰɪᴅ*.🥷
┃ 📍𝐀𝐝𝐫𝐞𝐬: *ꜱʏʟнєт*.
┃❤️𝐅𝐚𝐯𝐨𝐫𝐢𝐭𝐞 𝐩𝐞𝐫𝐬𝐨𝐧: *ᑎᗩI*.
┃ 🤝 🄱🄴🅂🅃 𝐅𝐫𝐢𝐞𝐧𝐝 : *ADNAN*.
┃𝐈 𝐀𝐦 𝐌𝐮𝐬𝐥𝐢𝐦.𝐀𝐧𝐝 𝐈'𝐦 𝐀𝐥𝐰𝐚𝐲𝐬
┃𝐕𝐡𝐨𝐧𝐝𝐨🥷.
╰━━━〔🖤 T̆̈H̑̈A͜͡N͜͡𝗞 𝗬O͜͡𝗨🖤〕━━━╯`;

      const imageUrl = userConfig.botInfoPic || "https://www.image2url.com/r2/default/images/1776448167175-4b8f60ca-90ae-42a6-87e3-2b56c59353e9.png";

      // ডাইরেক্ট পাঠাও, edit নাই
      if (imageUrl && imageUrl.startsWith('http')) {
        await sock.sendMessage(from, {
          image: { url: imageUrl },
          caption: finalInfo
        }, { quoted: event.message });
      } else {
        await sock.sendMessage(from, {
          text: finalInfo
        }, { quoted: event.message });
      }

    } catch (error) {
      console.error(error);
      await sock.sendMessage(event.threadId, '❌ An error occurred while fetching info.', { quoted: event.message });
    }
  },
};
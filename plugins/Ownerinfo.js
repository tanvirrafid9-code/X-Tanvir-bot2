const os = require('os');

module.exports = {
  config: {
    name: 'OwnerInfo',
    aliases: ['owninfo'],
    permission: 0,
    prefix: 'both',
    categorie: 'Utilities',
    credit: 'Developed by Mohammad Nayan',
    usages: [`${global.config.PREFIX}info`],
  },
  start: async ({ event, api, message }) => {
    const { threadId } = event;
    const sock = api?.sock || api?.client || global.GoatBot?.client || global.sock || api;

    const initialText = '...';
    const infoLines = [
      '╭━━━〔🖤 𝐏𝐄𝐑𝐒𝐎𝐍𝐀𝐋 𝐈𝐍𝐅𝐎 🖤〕━━╮',
      '┃ ✦ 𝔸𝕤𝕤𝕒𝕝𝕒𝕞𝕦 𝔸𝕝𝕒𝕚𝕜𝕦𝕞 ✨',
      '┃ 🥷𝐍𝐚𝐦𝐞 : *Ƭᥫ᭡ɴᴠɪʀ💗🪐 ᴀɴᴊᴜᴍ ʀᴀꜰɪᴅ*.🥷',
      '┃ 📍𝐀𝐝𝐝𝐫𝐞𝐬𝐬: *Sylhet*.',
      '┃❤️𝐅𝐚𝐯𝐨𝐫𝐢𝐭𝐞 𝐩𝐞𝐫𝐬𝐨𝐧: *ᥫ᭡Ammu*.',
      '┃ 🤝 🄱🄴🅂🅃 𝐅𝐫𝐢𝐞𝐧𝐝 : *ᥫ᭡*',
      '┃𝐈 𝐀𝐦 𝐌𝐮𝐬𝐥𝐢𝐦. 𝐀𝐧𝐝 𝐈\'𝐦 𝐀𝐥𝐰𝐚𝐲𝐬',
      '┃𝐕𝐡𝐨𝐧𝐝𝐨🥷.',
      '╰━━━〔🖤 T̆̈H̑̈A͜͡N͜͡𝗞 𝗬O͜͡𝗨🖤〕━━━╯'
    ];

    // 🌀 স্পিনার + লোডিং বার (এখানেই যোগ করেছি)
    const spinners = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
    const loadingBars = [
      '[▱▱▱] 0%',
      '[▰▱▱▱▱] 20%',
      '[▰▰▱▱▱] 40%',
      '[▰▰▰▱▱] 60%',
      '[▰▰▱] 80%',
      '[▰▰▰] 100%'
    ];

    try {
      // 1. টাইপিং শুরু
      if (sock) {
        await sock.sendPresenceUpdate('composing', threadId);
      } else {
        await api.sendTyping?.(threadId);
      }
      await delay(1200);

      // 2. "..." মেসেজ পাঠিয়ে key ধরে রাখি
      const sentMsg = await sock.sendMessage(threadId, { text: initialText });
      const msgKey = sentMsg.key;

      // 3. ⚡ স্পিনার অ্যানিমেশন (একই মেসেজ এডিট করে)
      for (let i = 0; i < 15; i++) {
        await delay(200); // প্রতি ফ্রেম 0.2 সেকেন্ড

        if (sock) {
          await sock.sendPresenceUpdate('composing', threadId);
        } else {
          await api.sendTyping?.(threadId);
        }

        const spinner = spinners[i % spinners.length];
        const bar =loadingBars[Math.floor(i / 3)] || loadingBars[5];

        const loadingText = `╭━━━〔🖤 𝐋𝐎𝐀𝐃𝐈𝐍𝐆 🖤〕━━━╮\n┃ ${spinner} ${bar}\n╰━━━━━━━━━━━━━━━━━━━━╯`;

        await sock.sendMessage(threadId, {
          text: loadingText,
          edit: msgKey
        });
      }

      // স্পিনার শেষ → আবার "..." দেখিয়ে টাইপিং ইফেক্ট শুরু
      await delay(300);
      let currentText = initialText;
      await sock.sendMessage(threadId, {
        text: currentText,
        edit: msgKey
      });

      // 4. লাইন বাই লাইন এডিট (আগের সবকিছু অপরিবর্তিত)
      for (let i = 0; i < infoLines.length; i++) {
        await delay(600);

        if (sock) {
          await sock.sendPresenceUpdate('composing', threadId);
        } else {
          await api.sendTyping?.(threadId);
        }

        const typingTime = Math.min(infoLines[i].length * 40, 2200);
        await delay(typingTime);

        currentText += '\n' + infoLines[i];
        await sock.sendMessage(threadId, {
          text: currentText,
          edit: msgKey
        });
      }

      // টাইপিং শেষ
      if (sock) {
        await sock.sendPresenceUpdate('paused', threadId);
      }

    } catch (error) {
      console.error('info edit error:', error);
      // ফলব্যাক: পুরো ইনফো একবারে
      await sock.sendMessage(
        threadId,
        { text: infoLines.join('\n') },
        { quoted: message }
      );
    }
  },
};

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
const { getPushName, safeReact } = require('../utils/tools');

module.exports = {
  config: {
    name: "happy",
    aliases: ["khushi", "joy"],
    permission: 0,
    prefix: true,
    description: "Show a happy emotion animation",
    category: "tools",
    credit: "Developed by Tanvir",
    usages: ["happy"],
  },
  start: async ({ event, api, args, loadcmd }) => {
    const sock = api;
    const { threadId, senderId } = event;
    const pushname = getPushName(event);
    await safeReact(event, "😃");

    try {
      const emojis = ["😃", "😄", "😁", "😊", "😎", "🥳", "😸", "😹", "🌞", "🌈"];
      const firstMsg = await sock.sendMessage(threadId, {
        text: `${pushname} is feeling happy! ${emojis[0]}`,
        contextInfo: { mentionedJid: [senderId] },
      });
      const msgKey = firstMsg.key;
      for (let i = 1; i < emojis.length; i++) {
        await delay(1000);
        await sock.sendMessage(threadId, {
          text: `${pushname} is feeling happy! ${emojis[i]}`,
          edit: msgKey,
          contextInfo: { mentionedJid: [senderId] },
        });
      }
    } catch (e) {
      await sock.sendMessage(threadId, { text: "❌ *Error!* " + e.message });
    }
  },
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
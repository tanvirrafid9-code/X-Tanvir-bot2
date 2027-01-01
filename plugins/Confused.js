const { getPushName, safeReact } = require('../utils/tools');

module.exports = {
  config: {
    name: "confused",
    aliases: ["obak", "what"],
    permission: 0,
    prefix: true,
    description: "Show a confused emotion animation",
    category: "tools",
    credit: "Developed by Tanvir",
    usages: ["confused"],
  },
  start: async ({ event, api, args, loadcmd }) => {
    const sock = api;
    const { threadId, senderId, message } = event;
    const pushname = getPushName(event);
    await safeReact(event, "😕");

    try {
      const emojis = ["😕", "😟", "😵", "🤔", "😖", "😲", "😦", "🤷"];
      // Send first message as a reply to the command message
      const firstMsg = await sock.sendMessage(threadId, {
        text: emojis[0],
        contextInfo: { mentionedJid: [senderId] },
      }, { quoted: message });

      const msgKey = firstMsg.key;
      // Loop through remaining emojis and edit the same message
      for (let i = 1; i < emojis.length; i++) {
        await delay(1000);
        await sock.sendMessage(threadId, {
          text: emojis[i],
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
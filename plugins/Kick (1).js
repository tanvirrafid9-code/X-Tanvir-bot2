const { sendReaction, reactionNames } = require("../utils/reaction");

module.exports = {
  config: {
    name: "kick",
    aliases: reactionNames, // সব রিঅ্যাকশন কমান্ড একসাথে
    permission: 0,
    prefix: "both",
    description: "Send anime reaction GIFs (hug, kiss, cry, slap, dance, pat etc.)",
    category: "reactions",
    credit: "Developed by Tanvir",
    usages: [
      "hug",
      "hug @user",
      "kiss @user",
      "cry",
      "slap @user",
      "pat",
      "dance",
      "... all reaction names"
    ],
  },

  start: async ({ event, api }) => {
    const sock = api;
    const { message } = event;

    try {
      // Detect which command was used
      const getMessageText = (msg) => {
        if (msg.message?.conversation) return msg.message.conversation;
        if (msg.message?.extendedTextMessage?.text) return msg.message.extendedTextMessage.text;
        return "";
      };

      const fullText = getMessageText(message);
      const prefix = (global.config && global.config.PREFIX) || ".";
      if (!fullText.startsWith(prefix)) return;

      const withoutPrefix = fullText.slice(prefix.length).trim();
      const usedCmd = withoutPrefix.split(/\s+/)[0].toLowerCase();

      // Send the reaction
      await sendReaction({
        event,
        api,
        reactionKey: usedCmd,
      });
    } catch (e) {
      console.error("❌ Reaction command error:", e.message || e);
      await sock.sendMessage(
        event.threadId,
        { text: "❌ Failed to send reaction GIF\n" + (e.message || "") },
        { quoted: message }
      );
    }
  },
};

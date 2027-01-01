const axios = require("axios");

module.exports = {
  config: {
    name: "assalamualaikum",
    aliases: ["আসসালামু আলাইকুম", "assalamualaikum", "assalamu alaikum", "asalamualaikum"],
    permission: 0,
    prefix: "both",
    categorie: "AI Chat",
    cooldowns: 5,
    credit: "Developed by Mohammad Nayan",
    usages: [
      `${global.config.PREFIX}assalamualaikum <message> - Start a chat with the bot.`,
      `${global.config.PREFIX}assalamualaikum - Receive a random greeting from the bot.`,
    ],
    description: "Engage in conversations with an AI-powered bot!",
  },

  start: async function ({ api, event, args }) {
    const sock = api;
    // React with ❤️‍🩹 when the command is used
    if (event.react) {
      await event.react('❤️‍🩹').catch(err => console.error('React error:', err.message));
    }

    const { threadId, message, senderId } = event;
    const usermsg = args.join(" ");

    if (!usermsg) {
      const greetings = [
        "Walaikum salam 🥀",
        "ওয়ালাইকুম সালাম 🥀",
        "ওয়ালাইকুমসালাম 🥀",
        "Walaikum salam, কেমন আছেন? 🥀",
        "⟪ Walaikuᴍ Aꜱꜱalaᴍ, Bolᴜɴ Kivaʙᴇ Sahaᴊᴊo Korᴛᴇ Paʀi? ⟫ 🥀",
        "Walaikum assalam, আপনার জন্য দোয়া রইলো 🥀",
        "ওয়ালাইকুম সালাম, আল্লাহ আপনাকে ভালো রাখুন 🥀",
        "Walaikum salam, কি মনে করে ডাকলেন? 🥀",
        "ওয়ালাইকুমসালাম ওয়া রহমাতুল্লাহি ওয়া বারাকাতুহু 🥀",
        "✦ وًعَلَيْكُمُ ٱلسَّلَامُ وَرَحْمَةُ ٱللَّٰهِ وَبَرَكَاتُهُ ✦",
      ];

      const randomGreeting = greetings[Math.floor(Math.random() * greetings.length)];

      const greetingMessage = await sock.sendMessage(threadId, {
        text: `@${senderId.split('@')[0]}, ${randomGreeting}`,
        mentions: [senderId],
      }, { quoted: message });

      global.client.handleReply.push({
        name: this.config.name,
        author: senderId,
        messageID: greetingMessage.key.id,
        type: "chat"
      });

      return;
    }

    try {
      const apis = await axios.get("https://raw.githubusercontent.com/MOHAMMAD-NAYAN-OFFICIAL/Nayan/main/api.json");
      const apiss = apis.data.api;

      const response = await axios.get(
        `${apiss}/sim?type=ask&ask=${encodeURIComponent(usermsg)}&number=${senderId.split('@')[0]}`
      );

      const replyText = response.data.data?.msg || "ওয়ালাইকুম সালাম 🥀";

      const sent = await sock.sendMessage(threadId, { text: replyText }, { quoted: message });

      global.client.handleReply.push({
        name: this.config.name,
        author: senderId,
        messageID: sent.key.id,
        type: "chat"
      });

    } catch (err) {
      console.error("❌ Bot command error:", err);
      return sock.sendMessage(threadId, { text: "❌ Something went wrong while talking with bot." }, { quoted: message });
    }
  },

  handleReply: async function ({ api, event, handleReply }) {
    const sock = api;
    const { threadId, message, body, senderId } = event;

    try {
      const apis = await axios.get("https://raw.githubusercontent.com/MOHAMMAD-NAYAN-OFFICIAL/Nayan/main/api.json");
      const apiss = apis.data.api;

      const response = await axios.get(
        `${apiss}/sim?type=ask&ask=${encodeURIComponent(body)}&number=${senderId.split('@')[0]}`
      );

      const replyText = response.data.data?.msg || "ওয়ালাইকুম সালাম 🥀";

      const sent = await sock.sendMessage(threadId, { text: replyText }, { quoted: message });

      global.client.handleReply.push({
        name: this.config.name,
        author: senderId,
        messageID: sent.key.id,
        type: "chat"
      });

    } catch (err) {
      console.error("❌ Error in bot handleReply:", err);
      return sock.sendMessage(threadId, { text: "❌ Failed to continue conversation." }, { quoted: message });
    }
  }
};
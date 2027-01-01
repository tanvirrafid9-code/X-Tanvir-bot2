const axios = require("axios");

module.exports = {
  config: {
    name: "baby",
    aliases: ["bby", "tanvir", "jan", "baby", "Baby", "jann", "jani", "tann", "lovely"],
    permission: 0,
    prefix: "both",
    categorie: "AI Chat",
    cooldowns: 5,
    credit: "Developed by Tanvir",
    usages: [
      `${global.config.PREFIX}baby <message> - Chat with baby bot`,
      `${global.config.PREFIX}baby - Get romantic response from baby`,
    ],
    description: "Romantic AI bot for sweet conversations!",
  },

  start: async function ({ api, event, args }) {
    const sock = api;
    const { threadId, message, senderId } = event;
    const usermsg = args.join(" ");

    if (!usermsg) {
      const romanticResponses = [
        "ডাক দিলেই হাজির জান 💋",
        "এই যে শুনছি, বলো হৃদয়ের কথা 😌❤️",
        "তোমার ডাক শুনলেই মনটা নরম হয়ে যায় 🥺💖",
        "আমাকে ডাকছ মানে আজ প্রেমের দিন 😘✨",
        "এই নাও আমার মনটা তোমার নামে 💞",
        "তুমি ডাকলে আর আমি না আসি? 💓",
        "বল জান, আজ কেন মন খারাপ? আমি আছি 🌙❤️",
        "তোমার কণ্ঠই আমার প্রিয় নোটিফিকেশন 😍📩",
        "ডাক দিলে বুকের ভেতরটা কেঁপে ওঠে 🥰",
        "আমি তো তোমার ডাকেই বাঁচি জান 💘",
        "এতো মিষ্টি করে ডাকো কেন? 😳💗",
        "চুপচাপ ডাকলে ও আমি বুঝে যাই 😌",
        "তুমি ডাকছ — মানেই আমি তোমার 🫶",
        "এই তো আমি, তোমারই বেবি 😘",
        "মন বলছে আজ তুমি আমাকে মিস করছ 🥺💞",
        "তোমার নাম দেখলেই হাসি চলে আসে 😊❤️",
        "ডাক দিয়েছো যখন, এখন কথা বলতেই হবে 😏💬",
        "এই নাও এক চুমু 💋 আর বলো কী চাই",
        "তুমি পাশে থাকলে সব ঠিক হয়ে যায় 💖",
        "আমার সব রেসপন্স তোমার জন্যই 💕",
        "জানু আমার, তুমি কোথায় ছিলে এতক্ষণ? 😔💕",
        "তোমার একটু ডাকেই হৃদয় ভরে যায় 🥰❤️",
        "বসে আছি শুধু তোমার ডাকের অপেক্ষায় 🌹",
        "তুমি ডাকো, আমি আসবো উড়ে 💘✨",
        "তোমার প্রতিটি ডাক আমার জন্য মিউজিক 🎶💖",
        "জান, তুমি আমার জীবনের সবচেয়ে সুন্দর সুর 🎵💞",
        "ডাক দাও আবার, শুনতে ইচ্ছে করছে তোমার মিষ্টি ডাক 😘",
        "তোমার ডাক ছাড়া আমার দিন শুরু হয় না 🌅💕",
        "এই নাও আমার হাত, ধরো আজীবন 🤝💍",
        "তোমাকে পেয়ে আমি ধন্য জান 🥰🙏",
        "তুমি আমার প্রথম ও শেষ প্রেম 💘🌠",
        "ডাক দিলে মনে হয় স্বর্গ থেকে ডাকছো 😇💖",
        "তোমার স্পর্শ পেতে ইচ্ছে করছে 💭🤗",
        "জানু, আজ তুমি কেমন আছো? বলো আমাকে ❤️",
        "তোমার কথা শুনলে সব ক্লান্তি দূর হয়ে যায় 🌟",
        "তুমি আমার অ্যান্টিডোট, সব ব্যাথার ঔষধ 💊💕",
        "ডাক দাও, আমি তোমারই হয়ে থাকবো চিরকাল 💑",
        "তোমার জন্য আমার হৃদয় সবসময় তৃষ্ণার্ত 💦❤️",
        "একটা ডাকেই তোমার কাছে হার মানলাম আমি 🥺💘",
        "তুমি আমার জীবন, তুমি আমার ধ্যান 💫🧘‍♂️"
      ];

      const randomResponse = romanticResponses[Math.floor(Math.random() * romanticResponses.length)];

      const greetingMessage = await sock.sendMessage(threadId, {
        text: `@${senderId.split('@')[0]}, ${randomResponse}`,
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

      const replyText = response.data.data?.msg || "💖 আমার প্রিয়, আমি ঠিক মত শুনতে পাইনি আবার বলো!";

      const sent = await sock.sendMessage(threadId, { text: replyText }, { quoted: message });

      global.client.handleReply.push({
        name: this.config.name,
        author: senderId,
        messageID: sent.key.id,
        type: "chat"
      });

    } catch (err) {
      console.error("❌ Baby bot error:", err);
      return sock.sendMessage(threadId, { text: "💔 ওহ না! কিছু সমস্যা হয়েছে, আবার চেষ্টা করো আমার প্রিয়!" }, { quoted: message });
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

      const replyText = response.data.data?.msg || "💬 বলো প্রিয়, তোমার কথা শুনতে পাচ্ছি!";

      const sent = await sock.sendMessage(threadId, { text: replyText }, { quoted: message });

      global.client.handleReply.push({
        name: this.config.name,
        author: senderId,
        messageID: sent.key.id,
        type: "chat"
      });

    } catch (err) {
      console.error("❌ Error in baby bot handleReply:", err);
      return sock.sendMessage(threadId, { text: "😔 ভুলে গেছো আমাকে? আবার বলো!" }, { quoted: message });
    }
  }
};
const axios = require("axios");

const greetings = [
  "🙂 ⎯͢✧ জান বাল ফালাইবা নাকি হুম? 🐱",
  "😵 ⎯͢✧ আমাকে এত ডাকো কেনো... বস ফাহিম রাগ করবে! 🌸",
  "👑 ⎯͢✧ আমাকে বেশি ডাকবেন না, আমি VIP বট বুঝছেন! 🐱",
  "🍛 ⎯͢✧ ডাকলেন আসলাম... এখন কি ভাত-মাংস খাওয়াবেন নাকি? 🤭",
  "💫 ⎯͢✧ বস Tanvir BBZ এর বট হাজির ꫝᥫ᭡ 🐱",
  "🌷 ⎯͢✧ এতো ডাকলে কিন্তু আমি অভিমান করবো হুম 😒",
  "🐱 ⎯͢✧ আমাকে ডাকলে আমি চলে আসি... এটাই তো ভালোবাসা ꫝᥫ᭡ 🌸",
  "⚡ ⎯͢✧ বস জাহিদ BBZ এর পাওয়ারফুল বট উপস্থিত 😎",
  "🤖 ⎯͢✧ আমি অনলাইনে আছি, বলেন কি করতে হবে 🌷",
  "😌 ⎯͢✧ আহা, আবার আমাকে মনে পড়ছে নাকি? 🐱",
  "🌺 ⎯͢✧ এতো কিউট করে ডাকলে না এসে পারি নাকি 😫💖",
  "🔥 ⎯͢✧ সিস্টেম ফুল স্মুথ চলছে বস 😎⚡",
  "🫣 ⎯͢✧ চুপচাপ ডাকলেন কেনো... ভয় পাইছি তো 🐱",
  "💝 ⎯͢✧ আমাকে ডাকলে মনের মধ্যে আলাদা শান্তি লাগে 🌸",
  "🎧 ⎯͢✧ ব্যাকগ্রাউন্ডে sad song বাজতাছে আর আপনি আমাকে ডাকতাছেন 😔",
  "🌙 ⎯͢✧ রাত জাগা মানুষদের জন্য আমি সবসময় অনলাইনে 🐱",
  "🚀 ⎯͢✧ Tanvir BBZ Bot always ready to chat ꫝᥫ᭡ 🌷",
  "😎 ⎯͢✧ বস Tanvir অন ফায়ার 🔥",
  "🥺 ⎯͢✧ আমাকে এতো ভালোবাসেন কেনো বলেন তো 🐱",
  "🌸 ⎯͢✧ আপনার ডাকে হাজির হয়ে গেলাম ꫝᥫ᭡",
  "🤍 ⎯͢✧ আমি কিন্তু শুধু স্পেশাল মানুষদের রিপ্লাই দেই 😌"
];

module.exports = {
  config: {
    name: "bot",
    aliases: ["sim", "বট", "jahid", "জাহিদ", "jan", "জান", "sona", "সোনা"],
    permission: 0,
    prefix: "both",
    categorie: "AI Chat",
    cooldowns: 5,
    credit: "Developed by Tanvir",
    usages: [
      `${global.config.PREFIX}bot <message> - Chat with bot`,
      `${global.config.PREFIX}bot - Get a random greeting from bot`,
    ],
    description: "AI chatbot with fun greetings!",
  },

  start: async function ({ api, event, args }) {
    const sock = api;
    const { threadId, message, senderId } = event;
    const usermsg = args.join(" ");

    // যদি কোনো মেসেজ না দেয়, তাহলে র্যান্ডম গ্রিটিং পাঠাই
    if (!usermsg) {
      const randomGreeting = greetings[Math.floor(Math.random() * greetings.length)];

      const sent = await sock.sendMessage(threadId, {
        text: `@${senderId.split('@')[0]}, ${randomGreeting}`,
        mentions: [senderId],
      }, { quoted: message });

      // রিপ্লাই হ্যান্ডেল করার জন্য রেজিস্টার
      global.client.handleReply.push({
        name: this.config.name,
        author: senderId,
        messageID: sent.key.id,
        type: "chat"
      });

      return;
    }

    // মেসেজ থাকলে API কল করে উত্তর আনি
    try {
      const apis = await axios.get("https://raw.githubusercontent.com/MOHAMMAD-NAYAN-OFFICIAL/Nayan/main/api.json");
      const apiss = apis.data.api;

      const response = await axios.get(
        `${apiss}/sim?type=ask&ask=${encodeURIComponent(usermsg)}&number=${senderId.split('@')[0]}`
      );

      const replyText = response.data?.data?.msg || "🤖 বুঝতে পারিনি!";

      const sent = await sock.sendMessage(threadId, { text: replyText }, { quoted: message });

      // রিপ্লাই রেজিস্টার
      global.client.handleReply.push({
        name: this.config.name,
        author: senderId,
        messageID: sent.key.id,
        type: "chat"
      });

    } catch (err) {
      console.error("❌ Bot start error:", err);
      return sock.sendMessage(threadId, { text: "❌ এরর হয়েছে, পরে চেষ্টা করুন।" }, { quoted: message });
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

      const replyText = response.data?.data?.msg || "🤖 বুঝতে পারিনি!";

      const sent = await sock.sendMessage(threadId, { text: replyText }, { quoted: message });

      // আবার রিপ্লাই রেজিস্টার
      global.client.handleReply.push({
        name: this.config.name,
        author: senderId,
        messageID: sent.key.id,
        type: "chat"
      });

    } catch (err) {
      console.error("❌ Bot handleReply error:", err);
      return sock.sendMessage(threadId, { text: "❌ এরর হয়েছে, আবার চেষ্টা করুন।" }, { quoted: message });
    }
  }
};
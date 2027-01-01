const fs = require("fs");
const path = require("path");

// রিপ্লাই ডেটা ফাইল পাথ - utils ফোল্ডারে JSON ফাইল (এখানেই সব শেখানো প্রশ্ন-উত্তর জমা হবে)
const REPLY_FILE = path.join(process.cwd(), "utils", "reply.json");

module.exports = {
  config: {
    name: "botteach",
    aliases: ["teachbot", "botlesson"],
    permission: 0,
    prefix: "both",
    categorie: "AI Chat",
    cooldowns: 5,
    credit: "Developed by Mohammad Tanvir",
    usages: [
      `${global.config.PREFIX}botteach <প্রশ্ন> = <উত্তর> - Bot কে নতুন কিছু শেখান`,
      `${global.config.PREFIX}botteach list - Bot কে শেখানো সব কথোপকথন দেখুন`,
      `${global.config.PREFIX}botteach delete <প্রশ্ন> - একটি কথোপকথন মুছুন`,
      `${global.config.PREFIX}botteach clear - সব কথোপকথন মুছুন`,
    ],
    description: "Bot কে কাস্টম উত্তর শেখান!",
  },

  start: async function ({ api, event, args }) {
    const sock = api;
    const { threadId, message } = event;
    const command = args.join(" ");

    if (!command) {
      return sock.sendMessage(threadId, {
        text: `❌ ভুল কমান্ড!\n\n📝 ব্যবহার:\n${global.config.PREFIX}botteach <প্রশ্ন> = <উত্তর>\n${global.config.PREFIX}botteach list\n${global.config.PREFIX}botteach delete <প্রশ্ন>\n${global.config.PREFIX}botteach clear`
      }, { quoted: message });
    }

    try {
      // utils ফোল্ডার না থাকলে তৈরি করে নেওয়া হচ্ছে
      const utilsDir = path.dirname(REPLY_FILE);
      if (!fs.existsSync(utilsDir)) {
        fs.mkdirSync(utilsDir, { recursive: true });
      }

      // reply.json থেকে আগের ডেটা লোড করা হচ্ছে
      let replyData = {};
      if (fs.existsSync(REPLY_FILE)) {
        const data = fs.readFileSync(REPLY_FILE, "utf8");
        replyData = JSON.parse(data);
      }

      // --- LIST ---
      if (command.toLowerCase() === "list") {
        if (Object.keys(replyData).length > 0) {
          let listText = "📚 Bot কে শেখানো সব কথোপকথন:\n\n";
          const entries = Object.entries(replyData);
          entries.forEach(([question, answer], index) => {
            listText += `${index + 1}. ❓ ${question}\n   💬 ${answer}\n\n`;
          });
          return sock.sendMessage(threadId, { text: listText }, { quoted: message });
        } else {
          return sock.sendMessage(threadId, { text: "❌ এখনো কিছু শেখানো হয়নি!" }, { quoted: message });
        }
      }

      // --- DELETE ---
      if (command.toLowerCase().startsWith("delete ")) {
        const questionToDelete = command.slice(7).trim().toLowerCase();

        if (!replyData[questionToDelete]) {
          return sock.sendMessage(threadId, { text: `❌ "${questionToDelete}" এই প্রশ্নটি পাওয়া যায়নি!` }, { quoted: message });
        }

        delete replyData[questionToDelete];
        fs.writeFileSync(REPLY_FILE, JSON.stringify(replyData, null, 2));

        return sock.sendMessage(threadId, { text: `✅ "${questionToDelete}" মুছে ফেলা হয়েছে!` }, { quoted: message });
      }

      // --- CLEAR ---
      if (command.toLowerCase() === "clear") {
        if (Object.keys(replyData).length > 0) {
          replyData = {};
          fs.writeFileSync(REPLY_FILE, JSON.stringify(replyData, null, 2));
          return sock.sendMessage(threadId, { text: "✅ সব শেখানো কথোপকথন মুছে ফেলা হয়েছে!" }, { quoted: message });
        } else {
          return sock.sendMessage(threadId, { text: "❌ কোনো শেখানো কথোপকথন নেই!" }, { quoted: message });
        }
      }

      // --- TEACH: parse "question = answer" ---
      const parts = command.split("=");
      if (parts.length < 2) {
        return sock.sendMessage(threadId, {
          text: `❌ ভুল ফরম্যাট!\n\n📝 সঠিক ব্যবহার: ${global.config.PREFIX}botteach <প্রশ্ন> = <উত্তর>\n\nউদাহরণ: ${global.config.PREFIX}botteach Tanvir Ke = Boos`
        }, { quoted: message });
      }

      const question = parts[0].trim();
      // উত্তর = প্রথম '=' চিহ্নের পরের সবটুকু, আগে-পরের স্পেস বাদ দিয়ে,
      // কিন্তু ভেতরের স্পেস আর যেকোনো চিহ্ন (যেমন '>') অক্ষুণ্ণ রেখে
      const answer = parts.slice(1).join("=").trim();

      if (!question || !answer) {
        return sock.sendMessage(threadId, { text: "❌ প্রশ্ন এবং উত্তর উভয়ই প্রয়োজন!" }, { quoted: message });
      }

      // নতুন এন্ট্রি সংরক্ষণ (মিল খোঁজার সুবিধার জন্য প্রশ্ন lower‑case এ রাখা হয়)
      replyData[question.toLowerCase()] = answer;

      fs.writeFileSync(REPLY_FILE, JSON.stringify(replyData, null, 2));

      return sock.sendMessage(threadId, {
        text: `✅ সফলভাবে শেখানো হয়েছে!\n\n❓ প্রশ্ন: ${question}\n💬 উত্তর: ${answer}\n\n📌 এখন "${question}" বললে এই উত্তর পাবেন!`
      }, { quoted: message });

    } catch (error) {
      console.error("❌ Error in botteach:", error);
      return sock.sendMessage(threadId, { text: "❌ কিছু ভুল হয়েছে! আবার চেষ্টা করুন।" }, { quoted: message });
    }
  }
};

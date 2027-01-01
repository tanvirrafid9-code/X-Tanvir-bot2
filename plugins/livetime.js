const moment = require('moment-timezone');

// লাইভ টাইমের জন্য স্টোরেজ
global.liveTimeIntervals = global.liveTimeIntervals || {};

module.exports = {
  config: {
    name: "livetime",
    aliases: ["lt"],
    permission: 0,
    prefix: true,
    description: 'গ্রুপে লাইভ টাইম অন/অফ করো। প্রতি 5 সেকেন্ডে এডিট হবে',
    category: 'Utility',
    credit: 'Developed by Tanvir',
    usages: ['livetime on', 'livetime off']
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId, message } = event;
    const status = args[0]?.toLowerCase();

    if (status === 'on') {
      // আগে থেকে চালু থাকলে বন্ধ করো
      if (global.liveTimeIntervals[threadId]) {
        clearInterval(global.liveTimeIntervals[threadId].interval);
        delete global.liveTimeIntervals[threadId];
      }

      // প্রথমে কনফার্মেশন মেসেজ পাঠানো হবে, সেটাই পরে এডিট হবে
      let sent;
      try {
        sent = await sock.sendMessage(threadId, {
          text: '✅ *Lɪᴠᴇ Tɪᴍᴇ ON* করা হইছে। প্রতি 5 সেকেন্ডে আপডেট হবে',
          quoted: message
        });
      } catch (err) {
        return console.error("কনফার্মেশন মেসেজ পাঠাতে ব্যর্থ:", err);
      }

      // কনফার্মেশন মেসেজটিকে সাথে সাথেই লাইভ টাইমের মেসেজে এডিট করবো
      try {
        const now = moment().tz('Asia/Dhaka');
        const time = now.format('hh:mm:ss'); // ১২ ঘণ্টা ফরম্যাট (সামনে ০ সহ, যেমন ০১:১৩:৪৩)
        const liveText = `*Lɪᴠᴇ Tɪᴍᴇ*\n\n${time}\n> ᴩᴏᴡᴇʀᴇᴅ ʙʏ ᴛᴀɴᴠɪʀ`;
        await sock.sendMessage(threadId, { text: liveText, edit: sent.key });
      } catch (e) {
        console.error("প্রথমবার লাইভ টাইম এডিট করতে ব্যর্থ:", e);
        return; // এডিট ফেল করলে ইন্টারভাল শুরু হবে না
      }

      // প্রতি 5 সেকেন্ডে একই মেসেজ এডিট হবে
      const interval = setInterval(async () => {
        try {
          const now = moment().tz('Asia/Dhaka');
          const time = now.format('hh:mm:ss');
          const text = `*Lɪᴠᴇ Tɪᴍᴇ*\n\n${time}\n> ᴩᴏᴡᴇʀᴇᴅ ʙʏ ᴛᴀɴᴠɪʀ`;
          await sock.sendMessage(threadId, { text: text, edit: sent.key });
        } catch (e) {
          clearInterval(interval);
          delete global.liveTimeIntervals[threadId];
          console.error("লাইভ টাইম আপডেটে সমস্যা:", e);
        }
      }, 5000);

      // সংরক্ষণ
      global.liveTimeIntervals[threadId] = { interval, msgKey: sent.key };

    } else if (status === 'off') {
      if (global.liveTimeIntervals[threadId]) {
        clearInterval(global.liveTimeIntervals[threadId].interval);
        delete global.liveTimeIntervals[threadId];
        await sock.sendMessage(threadId, { text: '❌ *Lɪᴠᴇ Tɪᴍᴇ OFF* করা হইছে', quoted: message });
      } else {
        await sock.sendMessage(threadId, { text: '*Lɪᴠᴇ Tɪᴍᴇ অফ আছে এই গ্রুপে*', quoted: message });
      }
    } else {
      await sock.sendMessage(threadId, { text: 'ইউজ: .livetime on/off', quoted: message });
    }
  }
};
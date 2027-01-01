const axios = require('axios');

module.exports = {
  config: {
    name: 'couplepp',
    aliases: ['couple', 'cpp'],
    permission: 0,
    prefix: true,
    description: 'মেল এবং ফিমেল কাপল প্রোফাইল পিকচার পাওয়া যাবে।',
    category: 'image',
    usages: ['couplepp']
  },

  start: async ({ api, event, args }) => {
    const sock = api;
    const { threadId, message, senderId } = event;

    // প্রাথমিক রিপ্লাই
    await sock.sendMessage(threadId, { text: '*💑 কাপল প্রোফাইল পিকচার আনা হচ্ছে...*' }, { quoted: message });

    try {
      const response = await axios.get('https://api.davidcyriltech.my.id/couplepp');

      if (!response.data || !response.data.success) {
        return await sock.sendMessage(threadId, { text: '❌ কাপল প্রোফাইল পিকচার লোড করা সম্ভব হয়নি। পরে আবার চেষ্টা করুন।' }, { quoted: message });
      }

      const malePp = response.data.male;
      const femalePp = response.data.female;

      if (malePp) {
        await sock.sendMessage(threadId, {
          image: { url: malePp },
          caption: '👨 মেল কাপল প্রোফাইল পিক'
        }, { quoted: message });
      }

      if (femalePp) {
        await sock.sendMessage(threadId, {
          image: { url: femalePp },
          caption: '👩 ফিমেল কাপল প্রোফাইল পিক'
        }, { quoted: message });
      }

    } catch (error) {
      console.error('couplepp error:', error);
      await sock.sendMessage(threadId, { text: '❌ কোনো ত্রুটি ঘটেছে, পরে আবার চেষ্টা করুন।' }, { quoted: message });
    }
  }
};
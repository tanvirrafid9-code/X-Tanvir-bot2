module.exports = {
  config: {
    name: 'ping',
    aliases: ['p'],
    permission: 0,
    prefix: 'both',
    categories: 'system',
    description: 'Check bot response time with reaction & contact quote',
    usages: ['ping', 'p'],
    credit: 'Developed by Tanvir-Bhai'
  },

  start: async ({ event, api }) => {
    const sock = api;
    const { threadId, message, senderId, react } = event; // ← react ফাংশন এখান থেকে
    const startTime = Date.now();

    // ইমোজি লিস্ট
    const emojis = [
      "⛅","👻","⛄","👀","🪁","🪃","🎳","🎀","🌸","🍥","🎀","🍓","🍡","💗","🦋","💫","💀","☁️","🌨️","🌧️","🌦️","🌥️","⛅","🪹","⚡","🌟","☁️","🎐","🏖️","🎐","🪺","🌊","🐚","🪸","🍒","🍇","🍉","🌻","🎢","🚀","🍫","💎","🌋","🏔️","⛰️","🌙","🪐","🌲","🍃","🍂","🍁","🪵","🍄","🌿","🐞","🐍","🕊️","🎃","🏟️","🎡","🥂","🗿","⛩️"
    ];
    const randomEmoji = emojis[Math.floor(Math.random() * emojis.length)];

    // ✅ সঠিকভাবে রিঅ্যাক্ট করা (ইভেন্টের react ব্যবহার করে)
    try {
      if (typeof react === 'function') {
        await react(randomEmoji);
      } else {
        console.log("react function not available in event");
      }
    } catch (e) {
      console.log("Reaction failed:", e);
    }

    // বটের নিজের নাম্বার বের করা
    let botNumber = "unknown";
    try {
      const me = await api.getMe();
      botNumber = me.id;
    } catch (e) {
      if (api.user) botNumber = api.user.id;
    }

    // কন্টাক্ট কার্ড (ডিসপ্লে নাম ᴛᴀɴᴠɪʀ-ᴍᴅ)
    const gift = {
      key: {
        fromMe: false,
        participant: `0@s.whatsapp.net`,
        remoteJid: "status@broadcast",
      },
      message: {
        contactMessage: {
          displayName: "ᴛᴀɴᴠɪʀ-ᴍᴅ",
          vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:ᴛᴀɴᴠɪʀ-ᴍᴅ\nitem1.TEL;waid=${botNumber.split('@')[0]}:${botNumber.split('@')[0]}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
        },
      },
    };

    const latency = Date.now() - startTime;
    const finalText = `*˹♡ 𝚸❍𝐍𝐆 : ${latency} 𝐌𝐒⤸⟵*`;

    // মেসেজ পাঠানো (quoted হিসেবে gift)
    await sock.sendMessage(threadId, {
      text: finalText,
      contextInfo: {
        mentionedJid: [senderId],
        forwardingScore: 5,
        isForwarded: false,
      },
    }, { quoted: gift });
  }
};
module.exports = {
  config: {
    name: "uptime",
    aliases: ["up", "ut"],
    permission: 0,
    prefix: 'both',
    description: "Show bot uptime with spinner animation and status quote.",
    categories: "Bot Management",
    credit: "Developed by Tanvir",
  },
  start: async ({ api, event }) => {
    const sock = api;
    const { threadId } = event;

    // আপটাইম হিসাব
    const uptimeMs = Date.now() - global.botStartTime;
    const days = Math.floor(uptimeMs / (1000 * 60 * 60 * 24));
    const hours = Math.floor((uptimeMs / (1000 * 60 * 60)) % 24);
    const minutes = Math.floor((uptimeMs / (1000 * 60)) % 60);
    const seconds = Math.floor((uptimeMs / 1000) % 60);

    const parts = [];
    if (days) parts.push(`${days}d`);
    if (hours || parts.length) parts.push(`${hours}h`);
    if (minutes || parts.length) parts.push(`${minutes}m`);
    parts.push(`${seconds}s`);
    const uptimeStr = parts.join(' ');

    // স্ট্যাটাস ফরওয়ার্ড কোট
    let botNumber = "unknown";
    try {
      if (api.user) botNumber = api.user.id;
      else {
        const me = await api.getMe();
        botNumber = me.id;
      }
    } catch (e) {}
    const statusQuote = {
      key: {
        fromMe: false,
        participant: `0@s.whatsapp.net`,
        remoteJid: "status@broadcast",
      },
      message: {
        contactMessage: {
          displayName: "TANVIR-MD",
          vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:TANVIR-MD\nitem1.TEL;waid=${botNumber.split('@')[0]}:${botNumber.split('@')[0]}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
        },
      },
    };

    const spinnerFrames = ['◜', '◠', '◝', '◞', '◡', '◟'];

    // প্রথম স্পিনার মেসেজ
    let sentMsg = await sock.sendMessage(threadId, {
      text: `⏳ ${spinnerFrames[0]} Uptimeing...`,
    }, { quoted: statusQuote });
    const msgKey = sentMsg.key;

    // স্পিনার ঘোরানো (এডিট)
    for (let i = 1; i < spinnerFrames.length; i++) {
      await delay(400);
      await sock.sendMessage(threadId, {
        text: `⏳ ${spinnerFrames[i]} Uptimeing...`,
        edit: msgKey,
      });
    }

    // *_ᴜᴩᴛɪᴍᴇɪɴɢ_*
    await delay(400);
    await sock.sendMessage(threadId, {
      text: "*_ᴜᴩᴛɪᴍᴇɪɴɢ_*",
      edit: msgKey,
    });

    // ফাইনাল আপটাইম
    await delay(400);
    await sock.sendMessage(threadId, {
      text: `*🚀 ${uptimeStr}* ✨`,
      edit: msgKey,
    });
  }
};

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
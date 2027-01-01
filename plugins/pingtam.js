module.exports = {
  config: {
    name: 'ping2',
    aliases: ['ping 2'],
    permission: 0,
    prefix: 'both',
    categories: 'system',
    description: 'Check bot response time',
    usages: [
      'ping',
      'p'
    ],
    credit: 'Modified by Tanvir-Bhai'
  },

  start: async ({ event, api }) => {
    const sock = api;
    const { threadId } = event;
    const startTime = Date.now();

    // ───── Channel forward info ─────
    const channelJid = '120363427493621273@newsletter';
    const channelName = 'SPONSOR BY TANVIR';
    const basePayload = {
      contextInfo: {
        forwardingScore: 999,
        isForwarded: true,
        forwardedNewsletterMessageInfo: {
          newsletterJid: channelJid,
          newsletterName: channelName,
          serverMessageId: 143
        }
      }
    };
    // ─────────────────────────────────

    try {
      // 1. প্রথমে *ping* পাঠানো হবে
      const sentMsg = await sock.sendMessage(threadId, { text: "*ping*" });

      const responseTime = Date.now() - startTime;

      // 2. এডিট করে ```pong```
      await sock.sendMessage(threadId, {
        text: "```pong```",
        edit: sentMsg.key
      });

      // 3. চূড়ান্ত মেসেজ – আলাদা করে পাঠানো হবে, এডিট নয়
      const finalText = `-কাউকে হারানোর ভয়ে যদি বুকটা ছটপট করে....

নিশ্বাস বন্ধ হয়ে যায়...
চোখে পানি চলে আসে...

~"তাহলে বুঝতে হবে...
তুমি তাকে সত্যিকারের ভালোবাসো;

> ⎯OWNER-by-Anjum_ 🌸`;

      await sock.sendMessage(threadId, {
        text: finalText,
        ...basePayload
      });

    } catch (error) {
      console.error(error);
      await sock.sendMessage(threadId, { text: `❌ Error: ${error.message}` });
    }
  },
};
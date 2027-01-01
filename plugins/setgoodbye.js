const { setGoodbye, resetGoodbye } = require('../utils/groupSettings');

module.exports = {
  config: {
    name: "setgoodbye",
    aliases: ["setgb", "setbye"],
    permission: 1,
    prefix: true,
    category: "group",
    description: "Set custom goodbye message for this group. Variables: {groupName}, {mention}, {totalMembers}",
    usage: ".setgoodbye Your message here"
  },
  run: async (api, message, args) => {
    const sock = api;
    const from = message.key.remoteJid;
    if (!from.endsWith('@g.us')) return sock.sendMessage(from, { text: "❌ এই কমান্ড শুধু গ্রুপে কাজ করে।" }, { quoted: message });

    // অ্যাডমিন চেক (উপরের মতো)
    const sender = message.key.participant || message.key.remoteJid;
    let isAdmin = false;
    try {
      const metadata = await api.groupMetadata(from);
      const participant = metadata.participants.find(p => p.id === sender);
      if (participant && (participant.admin === 'admin' || participant.admin === 'superadmin')) isAdmin = true;
    } catch(e) {}
    if (!isAdmin) return sock.sendMessage(from, { text: "❌ শুধু গ্রুপ অ্যাডমিনরা গুডবাই মেসেজ পরিবর্তন করতে পারেন।" }, { quoted: message });

    if (!args.length) {
      return sock.sendMessage(from, { 
        text: `📝 *Usage:* .setgoodbye Your goodbye message\n\n*Variables:*\n{groupName}\n{mention}\n{totalMembers}\n\n*Example:* .setgoodbye Bye {mention}, we will miss you! Now total members: {totalMembers}`
      }, { quoted: message });
    }

    const newMsg = args.join(' ');
    setGoodbye(from, newMsg);
    await sock.sendMessage(from, { text: "✅ গুডবাই মেসেজ সফলভাবে আপডেট করা হয়েছে!" }, { quoted: message });
  }
};
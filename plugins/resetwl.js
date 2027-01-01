const { resetGoodbye } = require('../utils/groupSettings');
module.exports = {
  config: { name: "resetgoodbye", aliases: ["resetgb"], permission: 1, prefix: true },
  run: async (api, message, args) => {
    const sock = api;
    const from = message.key.remoteJid;
    if (!from.endsWith('@g.us')) return;
    // এডমিন চেক যোগ করুন (নিচের মত)
    const sender = message.key.participant || message.key.remoteJid;
    let isAdmin = false;
    try {
      const metadata = await api.groupMetadata(from);
      const participant = metadata.participants.find(p => p.id === sender);
      if (participant && (participant.admin === 'admin' || participant.admin === 'superadmin')) isAdmin = true;
    } catch(e) {}
    if (!isAdmin) return sock.sendMessage(from, { text: "❌ শুধু অ্যাডমিনরা রিসেট করতে পারেন।" }, { quoted: message });
    
    resetGoodbye(from);
    await sock.sendMessage(from, { text: "🔄 গুডবাই মেসেজ ডিফল্টে রিসেট করা হয়েছে।" }, { quoted: message });
  }
};
const { setWelcome, resetWelcome } = require('../utils/groupSettings');

module.exports = {
  config: {
    name: "setwelcome",
    aliases: ["setwel", "setwlc"],
    permission: 1,   // 1 = শুধু গ্রুপ অ্যাডমিন
    prefix: true,
    category: "group",
    description: "Set custom welcome message for this group. Use variables: {groupName}, {mention}, {totalMembers}",
    usage: ".setwelcome Your message here"
  },
  run: async (api, message, args) => {
    const sock = api;
    const from = message.key.remoteJid;
    if (!from.endsWith('@g.us')) return sock.sendMessage(from, { text: "❌ এই কমান্ড শুধু গ্রুপে কাজ করে।" }, { quoted: message });

    // চেক করুন পাঠক অ্যাডমিন কিনা (আপনার নিজের ফাংশন থাকলে সেটা ব্যবহার করুন)
    // এখানে ধরে নিচ্ছি api থেকে getGroupAdminStatus আছে, নইলে নিচের সরল চেক:
    const sender = message.key.participant || message.key.remoteJid;
    let isAdmin = false;
    try {
      const metadata = await api.groupMetadata(from);
      const participant = metadata.participants.find(p => p.id === sender);
      if (participant && (participant.admin === 'admin' || participant.admin === 'superadmin')) isAdmin = true;
    } catch(e) { console.log(e); }
    if (!isAdmin) return sock.sendMessage(from, { text: "❌ শুধু গ্রুপ অ্যাডমিনরা ওয়েলকাম মেসেজ পরিবর্তন করতে পারেন।" }, { quoted: message });

    if (!args.length) {
      return sock.sendMessage(from, { 
        text: `📝 *Usage:* .setwelcome Your welcome message\n\n*Variables you can use:*\n{groupName} - গ্রুপের নাম\n{mention} - নতুন মেম্বারের মেনশন\n{totalMembers} - মোট সদস্য সংখ্যা\n\n*Example:* .setwelcome Hello {mention}, welcome to {groupName}! Total members: {totalMembers}`
      }, { quoted: message });
    }

    const newMsg = args.join(' ');
    setWelcome(from, newMsg);
    await sock.sendMessage(from, { text: "✅ ওয়েলকাম মেসেজ সফলভাবে আপডেট করা হয়েছে!" }, { quoted: message });
  }
};
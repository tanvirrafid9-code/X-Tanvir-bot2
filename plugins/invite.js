/**
 * Invite Command - Bulk invite users to a group via inbox
 * .invite 88017xxxxxxxx,88018xxxxxxxx,...
 */

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Validate phone number (Bangladesh format: 880 + 8-10 digits)
 */
function isValidNumber(number) {
  const str = String(number).trim();
  const regex = /^880\d{8,10}$/;
  return regex.test(str);
}

function toJid(number) {
  return `${number.trim()}@s.whatsapp.net`;
}

module.exports = {
  config: {
    name: 'invite',
    aliases: ['add'],
    category: 'Group',
    description: 'Bulk invite users to group via inbox'
  },

  async start({ api, event, args }) {
    const sock = api;
    // event থেকে threadId এবং senderId নেওয়া (main.js এর স্ট্যান্ডার্ড)
    const from = event.threadId || event.key?.remoteJid;
    const sender = event.senderId || event.key?.participant || event.sender;

    // 1. গ্রুপ চেক
    if (!from || !from.endsWith('@g.us')) {
      await sock.sendMessage(from, { text: '❌ এই কমান্ড শুধু গ্রুপে কাজ করবে' });
      return;
    }

    // 2. নাম্বার পার্স
    const rawNumbers = args.join(' ').split(',').map(n => n.trim()).filter(n => n);
    if (rawNumbers.length === 0) {
      await sock.sendMessage(from, { text: '❠ ব্যবহার: .invite 88017xxxxxxxx,88018xxxxxxxx, ...' });
      return;
    }
    if (rawNumbers.length > 50) {
      await sock.sendMessage(from, { text: '❌ একসাথে ৫০টার বেশি নাম্বার দিতে পারবেন না' });
      return;
    }

    // 3. এডমিন চেক - global.isAdmin ফাংশন ব্যবহার করি (main.js এ ডিফাইন করা)
    try {
      if (typeof global.isAdmin !== 'function') {
        throw new Error('global.isAdmin not defined');
      }
      const { isBotAdmin, isSenderAdmin } = await global.isAdmin(api, from, sender);
      
      if (!isBotAdmin) {
        await sock.sendMessage(from, { text: '❌ বটকে গ্রুপ এডমিন বানান' });
        return;
      }
      if (!isSenderAdmin) {
        await sock.sendMessage(from, { text: '❌ শুধু গ্রুপ এডমিন এই কমান্ড ইউজ করতে পারবে' });
        return;
      }
    } catch (err) {
      console.error('Admin check error:', err);
      // ব্যাকআপ: নিজে গ্রুপ মেটাডেটা ফেচ করে চেক করি
      try {
        const metadata = await api.groupMetadata(from);
        const participants = metadata.participants || [];
        
        // বটের জেআইডি
        let botJid = api.user?.id;
        if (!botJid) {
          const me = await api.getMe();
          botJid = me.id;
        }
        const botPart = participants.find(p => p.id === botJid);
        const isBotAdmin = botPart && (botPart.admin === 'admin' || botPart.admin === 'superadmin');
        
        const senderPart = participants.find(p => p.id === sender);
        const isSenderAdmin = senderPart && (senderPart.admin === 'admin' || senderPart.admin === 'superadmin');
        
        if (!isBotAdmin) {
          await sock.sendMessage(from, { text: '❌ বটকে গ্রুপ এডমিন বানান' });
          return;
        }
        if (!isSenderAdmin) {
          await sock.sendMessage(from, { text: '❌ শুধু গ্রুপ এডমিন এই কমান্ড ইউজ করতে পারবে' });
          return;
        }
      } catch (e) {
        await sock.sendMessage(from, { text: '❌ এডমিন স্ট্যাটাস ভেরিফাই করতে সমস্যা হয়েছে।' });
        return;
      }
    }

    // 4. গ্রুপ লিংক
    let inviteCode;
    try {
      inviteCode = await api.groupInviteCode(from);
    } catch (err) {
      console.error('Failed to get invite code:', err);
      await sock.sendMessage(from, { text: '❌ ইনভাইট লিংক তৈরি করতে সমস্যা হয়েছে।' });
      return;
    }
    const groupLink = `https://chat.whatsapp.com/${inviteCode}`;
    const inviteMessage = `🎉 *গ্রুপ আমন্ত্রণ*\n\nআপনাকে আমাদের গ্রুপে যোগদানের জন্য আমন্ত্রণ জানানো হচ্ছে।\n\nলিংক: ${groupLink}\n\nধন্যবাদ।`;

    // 5. ভ্যালিড নাম্বার ফিল্টার
    const validNumbers = [];
    let invalidCount = 0;
    for (const num of rawNumbers) {
      if (isValidNumber(num)) {
        validNumbers.push(num);
      } else {
        invalidCount++;
      }
    }

    if (validNumbers.length === 0) {
      await sock.sendMessage(from, { text: `❌ কোনো বৈধ নাম্বার পাওয়া যায়নি। (880 দিয়ে শুরু এবং ১১-১৩ ডিজিট হতে হবে)` });
      return;
    }

    // 6. একে একে মেসেজ পাঠানো
    let successCount = 0;
    for (let i = 0; i < validNumbers.length; i++) {
      const number = validNumbers[i];
      const jid = toJid(number);
      try {
        await sock.sendMessage(jid, { text: inviteMessage });
        successCount++;
        // 1.5 সেকেন্ড ডিলে (রেট লিমিট এড়াতে)
        if (i < validNumbers.length - 1) await sleep(1500);
      } catch (err) {
        console.error(`Failed to send to ${number}:`, err.message);
      }
    }

    const totalInput = rawNumbers.length;
    const finalInvalid = totalInput - successCount;
    await sock.sendMessage(from, { text: `✅ ${successCount}/${totalInput} জনকে ইনভাইট মেসেজ পাঠানো হয়েছে। ${finalInvalid} টি নাম্বার ভুল/ব্যর্থ ছিল।` });
  }
};
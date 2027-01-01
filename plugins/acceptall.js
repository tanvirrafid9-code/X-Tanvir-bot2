module.exports = {
  config: {
    name: 'accept',
    aliases: ['acceptall', 'requestlist', 'acc'],
    permission: 0,
    prefix: 'both',
    categorie: 'Group Management',
    credit: 'Developed by Striker Tanvir',
    description: 'Manage pending group join requests',
    usages: [
      `${global.config.PREFIX}accept list - Show pending requests with mentions`,
      `${global.config.PREFIX}accept all - Accept all pending requests`,
      `${global.config.PREFIX}accept <number> - Accept first N requests`,
      `${global.config.PREFIX}accept cancel <phone> - Reject a specific request`
    ]
  },
  start: async ({ event, api }) => {
    const sock = api;
    const { threadId, senderId, isGroup } = event;

    // args নিরাপদে বের করা (যদি undefined হয় তাহলে খালি অ্যারে)
    let args = event.args;
    if (!Array.isArray(args)) {
      // যদি কোনোভাবে args না থাকে, full body থেকে আর্গুমেন্ট বের করার চেষ্টা
      if (event.body) {
        const parts = event.body.trim().split(/\s+/);
        parts.shift(); // কমান্ড প্রিফিক্স বাদ
        args = parts;
      } else {
        args = [];
      }
    }

    if (!isGroup) {
      await sock.sendMessage(threadId, { text: '❌ This command can only be used in groups.' });
      return;
    }

    // Admin check (bot must be admin, sender must be admin)
    let isSenderAdmin = false;
    let isBotAdmin = false;
    try {
      if (typeof global.isAdmin === 'function') {
        const adminCheck = await global.isAdmin(api, threadId, senderId);
        isSenderAdmin = adminCheck.isSenderAdmin;
        isBotAdmin = adminCheck.isBotAdmin;
      } else {
        const metadata = await api.groupMetadata(threadId);
        const participants = metadata.participants;
        const sender = participants.find(p => p.id === senderId);
        isSenderAdmin = sender?.admin === 'admin';

        let botId = api.user?.id;
        if (!botId) {
          const me = await api.getMe();
          botId = me.id;
        }
        const botParticipant = participants.find(p => p.id === botId);
        isBotAdmin = botParticipant?.admin === 'admin';
      }
    } catch (err) {
      await sock.sendMessage(threadId, { text: '❌ Failed to verify admin status.' });
      return;
    }

    if (!isBotAdmin) {
      await sock.sendMessage(threadId, { text: '❌ I need to be an admin to manage join requests.' });
      return;
    }
    if (!isSenderAdmin) {
      await sock.sendMessage(threadId, { text: '❌ Only group admins can manage join requests.' });
      return;
    }

    const footer = '\n> *_ᴩᴏᴡᴇʀᴇᴅ ʙʏ ꜱᴛʀɪᴋᴇʀ ᴛᴀɴᴠɪʀ_*';

    // যদি আলিয়াস .acceptall বা .requestlist ব্যবহার করা হয়, তাহলে অটো সাবকমান্ড সেট করো
    let subCommand = args[0]?.toLowerCase();
    if (!subCommand) {
      const usedCmd = (event.body?.split(' ')[0] || '').toLowerCase();
      if (usedCmd.includes('acceptall') || event.command === 'acceptall') {
        subCommand = 'all';
      } else if (usedCmd.includes('requestlist') || event.command === 'requestlist') {
        subCommand = 'list';
      }
    }

    let requests;
    try {
      requests = await api.groupRequestParticipantsList(threadId);
    } catch (e) {
      await sock.sendMessage(threadId, { text: '❌ Failed to fetch join requests.' });
      return;
    }

    // কোনো সাবকমান্ড না থাকলে হেল্প দেখাবে
    if (!subCommand) {
      return await sock.sendMessage(threadId, {
        text: `📋 *Accept Command Help*\n\n${this.config.usages.join('\n')}\n${footer}`
      });
    }

    // 1. accept list
    if (subCommand === 'list') {
      if (requests.length === 0) {
        return await sock.sendMessage(threadId, { text: `ℹ️ No pending join requests.\n${footer}` });
      }
      let text = `📋 *Pending Join Requests (${requests.length})*\n\n`;
      requests.forEach((user, i) => {
        const number = user.jid.split('@')[0];
        text += `${i + 1}. @${number}\n`;
      });
      text += footer;
      return await sock.sendMessage(threadId, {
        text,
        mentions: requests.map(u => u.jid)
      });
    }

    // 2. accept all
    if (subCommand === 'all') {
      if (requests.length === 0) {
        return await sock.sendMessage(threadId, { text: `ℹ️ No pending join requests to accept.\n${footer}` });
      }
      const jids = requests.map(u => u.jid);
      try {
        await api.groupRequestParticipantsUpdate(threadId, jids, 'approve');
        return await sock.sendMessage(threadId, {
          text: `✅ Successfully accepted ${requests.length} join requests.\n${footer}`
        });
      } catch (e) {
        return await sock.sendMessage(threadId, { text: `❌ Failed to accept join requests.\n${footer}` });
      }
    }

    // 3. accept cancel <phone>
    if (subCommand === 'cancel') {
      const phoneInput = args[1];
      if (!phoneInput) {
        return await sock.sendMessage(threadId, { text: `❌ Please provide the phone number (e.g., +1234567890).\n${footer}` });
      }
      const cleanNumber = phoneInput.replace(/[^0-9]/g, '');
      const targetJid = `${cleanNumber}@s.whatsapp.net`;
      const request = requests.find(r => r.jid === targetJid);
      if (!request) {
        return await sock.sendMessage(threadId, {
          text: `❌ No pending request found for ${phoneInput}.\n${footer}`
        });
      }
      try {
        await api.groupRequestParticipantsUpdate(threadId, [targetJid], 'reject');
        return await sock.sendMessage(threadId, {
          text: `❌ Rejected join request from @${cleanNumber}.\n${footer}`,
          mentions: [targetJid]
        });
      } catch (e) {
        return await sock.sendMessage(threadId, { text: `❌ Failed to reject join request.\n${footer}` });
      }
    }

    // 4. accept <সংখ্যা>
    const count = parseInt(subCommand);
    if (!isNaN(count) && count > 0) {
      if (requests.length === 0) {
        return await sock.sendMessage(threadId, { text: `ℹ️ No pending join requests to accept.\n${footer}` });
      }
      const toAccept = requests.slice(0, count).map(u => u.jid);
      try {
        await api.groupRequestParticipantsUpdate(threadId, toAccept, 'approve');
        const acceptedNames = toAccept.map(jid => `@${jid.split('@')[0]}`).join(', ');
        return await sock.sendMessage(threadId, {
          text: `✅ Accepted ${toAccept.length} join requests: ${acceptedNames}\n${footer}`,
          mentions: toAccept
        });
      } catch (e) {
        return await sock.sendMessage(threadId, { text: `❌ Failed to accept join requests.\n${footer}` });
      }
    }

    // অবৈধ সাবকমান্ড
    return await sock.sendMessage(threadId, {
      text: `❌ Invalid subcommand. Use list, all, <number>, or cancel.\n${footer}`
    });
  }
};
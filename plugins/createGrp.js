module.exports = {
  config: {
    name: 'creategroup',
    aliases: ['groupcreate', 'newgroup'],
    permission: 0,
    prefix: 'both',
    description: 'Create a new WhatsApp group with specified participants.',
    categories: 'group',
    usages: ['.creategroup <group name> @mention1 @mention2 ...'],
    credit: 'Developed by Mohammad Tanvir',
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId, mentions, senderId } = event;

    if (args.length < 1 || !mentions || mentions.length === 0) {
      await sock.sendMessage(threadId, {
        text: '⚠️ *Usage:* .creategroup <group name> @mention1 @mention2 ...\n\n*Example:* .creategroup My Group @contact1 @contact2',
      });
      return;
    }

    const mentionsStartIndex = args.findIndex(a => a.startsWith('@'));
    const groupName = (
      mentionsStartIndex === -1
        ? args.join(' ')
        : args.slice(0, mentionsStartIndex).join(' ')
    ).trim();

    if (!groupName) {
      await sock.sendMessage(threadId, {
        text: '⚠️ Please provide a group name.\n*Usage:* .creategroup <group name> @mention1 ...',
      });
      return;
    }

    const normalizeJid = (jid) => {
      if (!jid) return null;
      if (jid.endsWith('@s.whatsapp.net')) return jid;
      if (jid.endsWith('@lid')) return null;
      if (jid.endsWith('@g.us')) return null;
      const num = jid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
      return num ? `${num}@s.whatsapp.net` : null;
    };

    const senderNormalized = normalizeJid(senderId);
    const mentionsNormalized = mentions.map(normalizeJid).filter(Boolean);

    const participantSet = new Set();
    if (senderNormalized) participantSet.add(senderNormalized);
    for (const p of mentionsNormalized) participantSet.add(p);

    const participants = [...participantSet];

    if (participants.length === 0) {
      await sock.sendMessage(threadId, {
        text: '❌ Could not resolve any valid participant JIDs.\nPlease make sure you mentioned valid contacts.',
      });
      return;
    }

    try {
      await sock.sendMessage(threadId, {
        text: `⏳ Creating group *"${groupName}"* with ${participants.length} participant(s)...`,
      });

      const group = await api.groupCreate(groupName, participants);
      const groupId = group?.id || group?.gid;

      if (groupId) {
        await sock.sendMessage(groupId, {
          text: `✅ Group *${groupName}* has been created!\n\n👥 Members: ${participants.length}\n> 🤖 Powered by ʜᴍ-ᴊᴀʜɪᴅᴜʟ-ɪꜱʟᴀᴍ`,
        });
        await sock.sendMessage(threadId, {
          text: `✅ Group *"${groupName}"* created successfully!\n📋 Group ID: ${groupId}`,
        });
      } else {
        await sock.sendMessage(threadId, {
          text: `✅ Group *"${groupName}"* created successfully!`,
        });
      }
    } catch (error) {
      console.error('Error creating group:', error);

      const errMsg = (error?.message || '').toLowerCase();
      const isReachoutRestricted = errMsg.includes('account_reachout_restricted');

      if (isReachoutRestricted) {
        await sock.sendMessage(threadId, {
          text:
            `❌ WhatsApp is currently *restricting this account* from creating groups or reaching out to new contacts.\n\n` +
            `This is a WhatsApp-side anti-spam restriction, not a bug in the bot — it usually happens when:\n` +
            `• The account was linked recently and hasn't been "warmed up" yet\n` +
            `• Some mentioned contacts have no chat history with this number\n` +
            `• Too many groups/contacts were reached out to in a short time\n\n` +
            `Try again later after using the account normally for a while, and only add contacts who already have chat history with it.`,
        });
      } else {
        await sock.sendMessage(threadId, {
          text: `❌ Failed to create group: ${error.message || 'Unknown error'}\n\nMake sure:\n• You mentioned valid contacts\n• The bot has permission to create groups\n• Contacts are not blocking the bot`,
        });
      }
    }
  },
};
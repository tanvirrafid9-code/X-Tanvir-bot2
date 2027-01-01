// antimention.js – Fixed & Improved for Tanvir-MD Bot
// Developed By Tanvir

const fs = require('fs');
const path = require('path');

const dbPath = path.join(process.cwd(), 'data', 'antimention.json');

// Ensure data directory & file exist
function ensureDb() {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(dbPath)) {
    fs.writeFileSync(dbPath, JSON.stringify({}, null, 2));
  }
}

function getSetting(groupId) {
  ensureDb();
  const data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  return data[groupId] || { enabled: false, action: 'delete_warn' };
}

function setSetting(groupId, enabled, action) {
  ensureDb();
  const data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  data[groupId] = { enabled, action: action || 'delete_warn' };
  fs.writeFileSync(dbPath, JSON.stringify(data, null, 2));
}

function removeSetting(groupId) {
  ensureDb();
  const data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  delete data[groupId];
  fs.writeFileSync(dbPath, JSON.stringify(data, null, 2));
}

// Robust mention extraction – catches all common WhatsApp formats
function extractAllMentions(message, body) {
  const mentions = new Set();

  // 1. Official mentions from contextInfo
  const contextInfo = message?.message?.extendedTextMessage?.contextInfo;
  if (contextInfo?.mentionedJid && Array.isArray(contextInfo.mentionedJid)) {
    contextInfo.mentionedJid.forEach(jid => mentions.add(jid));
  }

  // 2. Text mentions: @1234567890, @1234567890@s.whatsapp.net, @1234567890@lid
  if (typeof body === 'string') {
    const regex = /@(\d+)(?:@[a-z0-9.-]+)?/gi;
    let match;
    while ((match = regex.exec(body)) !== null) {
      const num = match[1];
      mentions.add(`${num}@s.whatsapp.net`);
      mentions.add(`${num}@lid`);
    }
  }

  return Array.from(mentions);
}

// Normalize a JID down to its bare number, so formats like
// 123@s.whatsapp.net / 123@lid / 123@g.us all compare equal.
function bareNumber(jid) {
  if (!jid || typeof jid !== 'string') return '';
  return jid.split('@')[0];
}

// Fake status quote for warnings
function getStatusQuote(botNumber) {
  return {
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
}

module.exports = {
  config: {
    name: 'antimention',
    aliases: ['antitagone', 'nosinglemention'],
    permission: 0,
    prefix: true,
    categorie: 'Group Management',
    credit: 'Developed By Tanvir',
    description: 'Prevent members from mentioning 1 or 2 persons (spam)',
    usages: [
      `${global.prefix || '.'}antimention on`,
      `${global.prefix || '.'}antimention off`,
      `${global.prefix || '.'}antimention set delete_warn | delete | warn | kick`,
      `${global.prefix || '.'}antimention status`
    ]
  },

  start: async ({ api, event, args }) => {
    const sock = api;
    const { threadId, message, isSenderAdmin } = event;
    if (!isSenderAdmin) {
      return sock.sendMessage(threadId, { text: '⚠️ *For group admins only!*' }, { quoted: message });
    }

    const action = args[0]?.toLowerCase();
    const prefix = global.prefix || '.';
    if (!action) {
      const usage = `📛 *Anti-Mention Configuration*
━━━━━━━━━━━━━━━━━━━━━━━
▪️ ${prefix}antimention on
▪️ ${prefix}antimention off
▪️ ${prefix}antimention set delete_warn
▪️ ${prefix}antimention set delete
▪️ ${prefix}antimention set warn
▪️ ${prefix}antimention set kick
▪️ ${prefix}antimention status
━━━━━━━━━━━━━━━━━━━━━━━
💡 *delete_warn* : Delete + warning
💡 *delete*      : Only delete
💡 *warn*        : Only warning (no delete)
💡 *kick*        : Delete + remove user`;
      return sock.sendMessage(threadId, { text: usage }, { quoted: message });
    }

    switch (action) {
      case 'on': {
        const setting = getSetting(threadId);
        if (setting.enabled) {
          return sock.sendMessage(threadId, { text: '⚠️ Anti-mention is already *ON*.' }, { quoted: message });
        }
        setSetting(threadId, true, setting.action);
        return sock.sendMessage(threadId, {
          text: `✅ *Anti-mention turned ON* (action: ${setting.action || 'delete_warn'}).\nUse \`${prefix}antimention set\` to change action.`
        }, { quoted: message });
      }
      case 'off': {
        removeSetting(threadId);
        return sock.sendMessage(threadId, { text: '❌ *Anti-mention turned OFF*.' }, { quoted: message });
      }
      case 'set': {
        const newAction = args[1]?.toLowerCase();
        if (!newAction || !['delete_warn', 'delete', 'warn', 'kick'].includes(newAction)) {
          return sock.sendMessage(threadId, { text: '❌ Invalid action. Use: delete_warn, delete, warn, kick' }, { quoted: message });
        }
        const current = getSetting(threadId);
        setSetting(threadId, current.enabled, newAction);
        return sock.sendMessage(threadId, { text: `✅ Action changed to: *${newAction}*` }, { quoted: message });
      }
      case 'status': {
        const setting = getSetting(threadId);
        const statusText = setting.enabled ? '🟢 *ENABLED*' : '🔴 *DISABLED*';
        return sock.sendMessage(threadId, {
          text: `📊 *Anti-Mention Status*\n━━━━━━━━━━━━━━━━\nStatus: ${statusText}\nAction: \`${setting.action || 'delete_warn'}\``
        }, { quoted: message });
      }
      default:
        return sock.sendMessage(threadId, { text: `❓ Unknown command. Use \`${prefix}antimention\` for help.` }, { quoted: message });
    }
  },

  // EVENT HANDLER – FULLY FIXED
  event: async ({ event: msgEvent, api, body }) => {
    const sock = api;
    const { threadId, senderId, message, isGroup } = msgEvent;
    if (!isGroup || !message || message.key?.fromMe) return;

    const setting = getSetting(threadId);
    if (!setting?.enabled) return;

    // 0. Resolve bot's own number FIRST so we can exempt it everywhere below
    let botNumber = 'unknown';
    try {
      if (api.user?.id) botNumber = api.user.id;
      else {
        const me = await api.getMe();
        botNumber = me.id;
      }
    } catch (e) {}

    // If the message was sent by the bot itself, never act (belt-and-braces
    // alongside the fromMe check above, since some frameworks don't set it
    // reliably for bridged/self-sent events).
    if (botNumber !== 'unknown' && bareNumber(senderId) === bareNumber(botNumber)) return;

    // 1. Extract all mentioned JIDs
    const allMentions = extractAllMentions(message, body);

    // Remove self-mention and any mention of the bot itself — mentioning the
    // bot is not spam and should never trigger delete/warn/kick.
    const validMentions = allMentions.filter(jid => {
      if (jid === senderId) return false;
      if (botNumber !== 'unknown' && bareNumber(jid) === bareNumber(botNumber)) return false;
      return true;
    });

    // 2. Only trigger if 1 or 2 unique persons are mentioned (spam-like)
    if (validMentions.length < 1 || validMentions.length > 2) return;

    const targets = validMentions; // could be 1 or 2 JIDs
    const action = setting.action || 'delete_warn';
    const statusQuote = getStatusQuote(botNumber);

    try {
      // DELETE original message (for delete, delete_warn, and kick)
      if (action !== 'warn') {
        await sock.sendMessage(threadId, {
          delete: {
            remoteJid: threadId,
            fromMe: false,
            id: message.key.id,
            participant: message.key.participant || senderId
          }
        });
      }

      // WARNING (for delete_warn / warn)
      if (action === 'delete_warn' || action === 'warn') {
        const senderMention = `@${senderId.split('@')[0]}`;
        const targetMentions = targets.map(jid => `@${jid.split('@')[0]}`).join(', ');
        const warnText = `⚠️ *Anti-Mention Spam Detected!*\n━━━━━━━━━━━━━━━━━━━━━━\n${senderMention}, you mentioned ${targetMentions}.\n_This is not allowed here._`;
        await sock.sendMessage(threadId, {
          text: warnText,
          mentions: [senderId, ...targets]
        }, { quoted: statusQuote });
      }

      // KICK (message already deleted above, then remove the sender)
      if (action === 'kick') {
        await api.groupParticipantsUpdate(threadId, [senderId], 'remove');
        await sock.sendMessage(threadId, {
          text: `🚫 @${senderId.split('@')[0]} kicked for sending a single/double mention.`,
          mentions: [senderId]
        }, { quoted: statusQuote });
      }
    } catch (err) {
      console.error('[AntiMention] Error:', err);
      // If bot lacks admin rights, notify group
      if (err.message?.includes('not-admin')) {
        await sock.sendMessage(threadId, {
          text: '⚠️ *AntiMention:* I need admin privileges to delete messages or kick.'
        });
      }
    }
  }
};

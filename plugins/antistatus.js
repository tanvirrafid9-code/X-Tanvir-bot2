// antistatus.js – Fully compatible with Tanvir-MD Bot structure
// Uses global.setAntistatusSetting / getAntistatusSetting (defined in index.js)
// Added Status Forward System (quoted contact + "Forwarded many times")
// Warn count: 4 warnings then kick (similar to antilink but with 4 warns)

const fs = require('fs');
const path = require('path');

// ── Status Forward Contact (copied from serialize.js) ──
const contacts = [
  { phone: "8801760234907", name: "𝐓ᴀɴᴠɪʀ ⸙" },
  { phone: "8801714426665", name: "𝐓ᴀɴᴠɪʀ ⸙" },
];

const { phone, name } = contacts[Math.floor(Math.random() * contacts.length)];

const gift = Object.freeze({
  key: {
    fromMe: false,
    participant: `${phone}@s.whatsapp.net`,
    remoteJid: "status@broadcast",
  },
  message: {
    contactMessage: {
      displayName: name,
      vcard: [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `N:;${name};;`,
        `FN:${name}`,
        `item1.TEL;waid=${phone}:${phone}`,
        "item1.X-ABLabel:WhatsApp",
        "END:VCARD",
      ].join("\n"),
    },
  },
});
// ─────────────────────────────────────────────────────────

const warnCount = new Map(); // key: `${threadId}|${senderId}`
const ANTI_STATUS_FILE = path.join(__dirname, 'antistatus_groups.json'); // 🔁 persists enabled groups

// Helper: normalize JID (remove device ID)
function normalizeJid(jid) {
  if (!jid) return '';
  return jid.split('@')[0].split(':')[0] + '@s.whatsapp.net';
}

// Helper: convert text to fancy small caps + special D/R
function toFancy(str) {
  const map = {
    'a': 'ᴀ', 'b': 'ʙ', 'c': 'ᴄ', 'd': 'ᗪ', 'e': 'ᴇ', 'f': 'ғ', 'g': 'ɢ', 'h': 'ʜ',
    'i': 'ɪ', 'j': 'ᴊ', 'k': 'ᴋ', 'l': 'ʟ', 'm': 'ᴍ', 'n': 'ɴ', 'o': 'ᴏ', 'p': 'ᴘ',
    'q': 'ǫ', 'r': 'ᖇ', 's': 's', 't': 'ᴛ', 'u': 'ᴜ', 'v': 'ᴠ', 'w': 'ᴡ', 'x': 'x',
    'y': 'ʏ', 'z': 'ᴢ'
  };
  return str.split('').map(ch => {
    const lower = ch.toLowerCase();
    return map[lower] || ch;
  }).join('');
}

// ── Helper: send a message with "Forwarded many times" style ──
async function sendForwarded(api, threadId, text, mentions = []) {
  const sock = api;
  await sock.sendMessage(threadId, {
    text: text,
    contextInfo: {
      forwardingScore: 999,
      isForwarded: false,   // false + high score => shows "Forwarded many times"
    },
    mentions: mentions
  }, { quoted: gift });
}
// ──────────────────────────────────────────────────────────────

// ── File persistence for antistatus settings ────────────────
function loadSettings() {
  if (!fs.existsSync(ANTI_STATUS_FILE)) return;
  try {
    const data = JSON.parse(fs.readFileSync(ANTI_STATUS_FILE, 'utf8'));
    if (typeof data === 'object' && data !== null) {
      for (const [threadId, settings] of Object.entries(data)) {
        if (settings.enabled) {
          global.setAntistatusSetting(threadId, settings);
        }
      }
    }
  } catch (e) { /* ignore */ }
}

function saveSettings(settingsObj) {
  fs.writeFileSync(ANTI_STATUS_FILE, JSON.stringify(settingsObj, null, 2), 'utf8');
}

function updateFile(threadId, enabled, action) {
  let settings = {};
  if (fs.existsSync(ANTI_STATUS_FILE)) {
    try {
      settings = JSON.parse(fs.readFileSync(ANTI_STATUS_FILE, 'utf8'));
    } catch (e) {}
  }
  if (enabled) {
    settings[threadId] = { enabled: true, action };
  } else {
    delete settings[threadId];
  }
  saveSettings(settings);
}

// Load stored antistatus groups when the module is required
loadSettings();
// ─────────────────────────────────────────────────────────────

function getWarn(threadId, senderId) {
  return warnCount.get(`${threadId}|${senderId}`) || 0;
}
function incWarn(threadId, senderId) {
  const key = `${threadId}|${senderId}`;
  const n = (warnCount.get(key) || 0) + 1;
  warnCount.set(key, n);
  return n;
}
function resetWarn(threadId, senderId) {
  warnCount.delete(`${threadId}|${senderId}`);
}

// ── Function to detect if a message is a status mention/forward ──
function isStatusMessage(message) {
  try {
    const msg = message.message || message;
    
    // Check for extended text message with context info
    if (msg.extendedTextMessage) {
      const contextInfo = msg.extendedTextMessage.contextInfo;
      if (contextInfo) {
        // Method 1: Check for forwarded newsletter (status)
        if (contextInfo.forwardedNewsletterMessageInfo) {
          return true;
        }
        // Method 2: Check forwarding score (status usually has forwardingScore > 0)
        if (contextInfo.forwardingScore && contextInfo.forwardingScore > 0) {
          return true;
        }
        // Method 3: Check for status@broadcast in any field
        const contextStr = JSON.stringify(contextInfo).toLowerCase();
        if (contextStr.includes('status@broadcast') || 
            contextStr.includes('newsletter') ||
            (contextStr.includes('forwarded') && contextStr.includes('broadcast'))) {
          return true;
        }
      }
    }
    
    // Check for text message with status indicator
    if (msg.conversation || (msg.extendedTextMessage && msg.extendedTextMessage.text)) {
      const text = (msg.conversation || msg.extendedTextMessage.text).toLowerCase();
      const statusIndicators = [
        'status@broadcast',
        'viewed my status',
        'viewed your status',
        '📊 status',
        'status:',
        '🎬 status',
        'status update',
        '📱 status'
      ];
      for (const indicator of statusIndicators) {
        if (text.includes(indicator)) {
          return true;
        }
      }
    }
    
    // Check message key for status broadcast
    if (message.key && message.key.remoteJid) {
      if (message.key.remoteJid.includes('status@broadcast') || 
          message.key.remoteJid.includes('broadcast')) {
        return true;
      }
    }
    
    // Check if message contains the exact string "status@broadcast"
    const messageStr = JSON.stringify(message).toLowerCase();
    if (messageStr.includes('status@broadcast')) {
      return true;
    }
    
    return false;
  } catch (error) {
    console.error('Error checking status message:', error);
    return false;
  }
}

module.exports = {
  config: {
    name: 'antistatus',
    aliases: ['ast'],
    permission: 2,
    prefix: true,
    categorie: 'Moderation',
    credit: toFancy('Tanvir'),
    usages: [
      'antistatus on - Enable (delete + warn, 4 warns → kick)',
      'antistatus off - Disable',
      'antistatus set delete - Delete only',
      'antistatus set warn - Delete + 4 warns → kick',
      'antistatus set kick - Delete + instant kick',
    ],
    description: toFancy('Advanced status mention protection with delete/warn/kick actions.')
  },

  start: async ({ api, event, args }) => {
    const { threadId, senderId, isSenderAdmin, isGroup } = event;
    if (!isGroup) {
      return sendForwarded(api, threadId, toFancy('❌ This command works only in groups.'));
    }

    // Get bot's own normalized JID
    let botJid = "";
    try {
      if (api.user) botJid = api.user.id;
      else {
        const me = await api.getMe();
        botJid = me.id;
      }
    } catch (e) {}

    const normSender = normalizeJid(senderId);
    const normBot = normalizeJid(botJid);

    // Allow bot itself to execute command even if not admin
    const isAuthorized = isSenderAdmin || (normSender === normBot);
    if (!isAuthorized) {
      return sendForwarded(api, threadId, toFancy('❌ *Only group admins or the bot itself can change antistatus settings.*'));
    }

    const sub = args[0]?.toLowerCase();
    if (!sub) {
      const help = [
        toFancy('🛡️ *TANVIR MD Antistatus System*'),
        '',
        '• *.antistatus on* – Enable (delete, warn, kick after 4 warns)',
        '• *.antistatus off* – Disable',
        '• *.antistatus set delete* – Delete only',
        '• *.antistatus set warn* – Delete + 4 warns → kick',
        '• *.antistatus set kick* – Delete + instant kick',
        '',
        toFancy('— ⚔️ *Tanvir MD Security*')
      ].join('\n');
      return sendForwarded(api, threadId, help);
    }

    switch (sub) {
      case 'on':
        // Enable with default action 'warn' (4 warns)
        global.setAntistatusSetting(threadId, { enabled: true, action: 'warn' });
        updateFile(threadId, true, 'warn');
        sendForwarded(api, threadId, toFancy('✅ *Antistatus Enabled* – Status mentions will be deleted, warnings issued, and 4 warnings result in a kick.'));
        break;

      case 'off':
        global.setAntistatusSetting(threadId, { enabled: false, action: null });
        updateFile(threadId, false, null);
        sendForwarded(api, threadId, toFancy('❌ *Antistatus Disabled* – Status mentions are now allowed.'));
        break;

      case 'set': {
        const mode = args[1]?.toLowerCase();
        if (!['delete', 'warn', 'kick'].includes(mode)) {
          return sendForwarded(api, threadId, toFancy('❗ Usage: `delete`, `warn` or `kick`\nExample: `.antistatus set warn`'));
        }
        global.setAntistatusSetting(threadId, { enabled: true, action: mode });
        updateFile(threadId, true, mode);
        let msg = '';
        if (mode === 'delete') msg = toFancy('Only status messages will be deleted, no warning.');
        else if (mode === 'warn') msg = toFancy('Delete + warning, kick after 4 warns.');
        else msg = toFancy('Delete + instant kick.');
        sendForwarded(api, threadId, toFancy(`✅ *Mode: ${mode.toUpperCase()}*\n${msg}`));
        break;
      }

      default:
        sendForwarded(api, threadId, toFancy('❗ Unknown command. Type `.antistatus` for help.'));
    }
  },

  event: async ({ api, event: msgEvent, body }) => {
    const sock = api;
    const { threadId, senderId, message, isSenderAdmin, isGroup } = msgEvent;

    if (!isGroup || !message || message.key?.fromMe) return;

    const setting = global.getAntistatusSetting(threadId);
    if (!setting?.enabled) return;

    if (isSenderAdmin) return;

    // Check if it's a status mention/forward
    if (!isStatusMessage(message)) return;

    // Delete the status message
    const deletePayload = {
      delete: {
        remoteJid: threadId,
        fromMe: false,
        id: message.key.id,
        participant: message.key.participant || senderId
      }
    };
    try {
      await sock.sendMessage(threadId, deletePayload);
      console.log(`🗑️ Deleted status mention from ${senderId.split('@')[0]} in ${threadId}`);
    } catch (e) {
      console.error('Delete error:', e.message);
    }

    const action = setting.action;
    if (action === 'delete') return;

    const userName = `@${senderId.split('@')[0]}`;

    // ── Handle 'warn' (4 warns) ──
    if (action === 'warn') {
      const maxWarns = 4;
      const count = incWarn(threadId, senderId);
      await sendForwarded(api, threadId, toFancy(`⚠️ *Warning ${count}/${maxWarns}* ${userName}\nSharing status mentions is not allowed in this group!`), [senderId]);

      if (count >= maxWarns) {
        try {
          await api.groupParticipantsUpdate(threadId, [senderId], 'remove');
          await sendForwarded(api, threadId, toFancy(`🚫 ${userName} has been removed from the group for sharing status mentions ${maxWarns} times.`), [senderId]);
          resetWarn(threadId, senderId);
        } catch (e) {
          console.error('Kick error:', e.message);
          await sendForwarded(api, threadId, toFancy(`⚠️ Bot is not an admin – cannot kick ${userName}. Please make the bot an admin.`));
        }
      }
      return;
    }

    // ── Instant kick ──
    if (action === 'kick') {
      await sendForwarded(api, threadId, toFancy(`⚠️ *Status mention detected!* ${userName}, you are being removed immediately...`), [senderId]);
      try {
        await api.groupParticipantsUpdate(threadId, [senderId], 'remove');
        await sendForwarded(api, threadId, toFancy(`🚫 ${userName} has been removed for sharing a status mention.`), [senderId]);
      } catch (e) {
        console.error('Instant kick error:', e.message);
        await sendForwarded(api, threadId, toFancy(`⚠️ Bot is not an admin – cannot kick. Please make the bot an admin.`));
      }
    }
  }
};
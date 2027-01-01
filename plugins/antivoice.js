// antivoice.js – Fully compatible with Tanvir-MD Bot structure
// Uses global.setAntivoiceSetting / getAntivoiceSetting (defined here)
// Added Status Forward System (quoted contact + "Forwarded many times")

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
const ANTI_VOICE_FILE = path.join(__dirname, 'antivoice_groups.json'); // 🔁 persists enabled groups
let antivoiceSettings = {}; // internal store

// ── Global getters/setters (exposed for other modules) ──
if (!global.setAntivoiceSetting) {
  global.setAntivoiceSetting = function(threadId, setting) {
    antivoiceSettings[threadId] = setting;
    updateFile(threadId, setting.enabled, setting.action);
  };
}
if (!global.getAntivoiceSetting) {
  global.getAntivoiceSetting = function(threadId) {
    return antivoiceSettings[threadId] || null;
  };
}
// ─────────────────────────────────────────────────────────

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

// ── File persistence for antivoice settings ──────────────
function loadSettings() {
  if (!fs.existsSync(ANTI_VOICE_FILE)) return;
  try {
    const data = JSON.parse(fs.readFileSync(ANTI_VOICE_FILE, 'utf8'));
    if (typeof data === 'object' && data !== null) {
      for (const [threadId, settings] of Object.entries(data)) {
        if (settings.enabled) {
          antivoiceSettings[threadId] = settings;
        }
      }
    }
  } catch (e) { /* ignore */ }
}

function saveSettings(settingsObj) {
  fs.writeFileSync(ANTI_VOICE_FILE, JSON.stringify(settingsObj, null, 2), 'utf8');
}

function updateFile(threadId, enabled, action) {
  let settings = {};
  if (fs.existsSync(ANTI_VOICE_FILE)) {
    try {
      settings = JSON.parse(fs.readFileSync(ANTI_VOICE_FILE, 'utf8'));
    } catch (e) {}
  }
  if (enabled) {
    settings[threadId] = { enabled: true, action };
  } else {
    delete settings[threadId];
  }
  saveSettings(settings);
}

// Load stored groups when the module is required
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

module.exports = {
  config: {
    name: 'antivoice',
    aliases: ['av'],
    permission: 2,
    prefix: true,
    categorie: 'Moderation',
    credit: toFancy('Tanvir'),
    usages: [
      'antivoice on - Enable (delete + warn, 3 warns → kick)',
      'antivoice off - Disable',
      'antivoice set delete - Delete only',
      'antivoice set warn - Delete + 3 warns → kick',
      'antivoice set kick - Delete + instant kick',
    ],
    description: toFancy('Advanced voice message protection with delete/warn/kick actions.')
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
      return sendForwarded(api, threadId, toFancy('❌ *Only group admins or the bot itself can change antivoice settings.*'));
    }

    const sub = args[0]?.toLowerCase();
    if (!sub) {
      const help = [
        toFancy('🛡️ *TANVIR MD Antivoice System*'),
        '',
        '• *.antivoice on* – Enable (delete, warn, kick after 3 warns)',
        '• *.antivoice off* – Disable',
        '• *.antivoice set delete* – Delete only',
        '• *.antivoice set warn* – Delete + 3 warns → kick',
        '• *.antivoice set kick* – Delete + instant kick',
        '',
        toFancy('— ⚔️ *Tanvir MD Security*')
      ].join('\n');
      return sendForwarded(api, threadId, help);
    }

    switch (sub) {
      case 'on':
        // Enable with default action 'warn' (3 warns)
        global.setAntivoiceSetting(threadId, { enabled: true, action: 'warn' });
        sendForwarded(api, threadId, toFancy('✅ *Antivoice Enabled* – Voice messages will be deleted, warnings issued, and 3 warnings result in a kick.'));
        break;

      case 'off':
        global.setAntivoiceSetting(threadId, { enabled: false, action: null });
        sendForwarded(api, threadId, toFancy('❌ *Antivoice Disabled* – Voice messages are now allowed.'));
        break;

      case 'set': {
        const mode = args[1]?.toLowerCase();
        if (!['delete', 'warn', 'kick'].includes(mode)) {
          return sendForwarded(api, threadId, toFancy('❗ Usage: `delete`, `warn` or `kick`\nExample: `.antivoice set warn`'));
        }
        global.setAntivoiceSetting(threadId, { enabled: true, action: mode });
        let msg = '';
        if (mode === 'delete') msg = toFancy('Only voice messages will be deleted, no warning.');
        else if (mode === 'warn') msg = toFancy('Delete + warning, kick after 3 warns.');
        else msg = toFancy('Delete + instant kick.');
        sendForwarded(api, threadId, toFancy(`✅ *Mode: ${mode.toUpperCase()}*\n${msg}`));
        break;
      }

      default:
        sendForwarded(api, threadId, toFancy('❗ Unknown command. Type `.antivoice` for help.'));
    }
  },

  event: async ({ api, event: msgEvent, body }) => {
    const sock = api;
    const { threadId, senderId, message, isSenderAdmin, isGroup } = msgEvent;

    if (!isGroup || !message || message.key?.fromMe) return;

    const setting = global.getAntivoiceSetting(threadId);
    if (!setting?.enabled) return;

    if (isSenderAdmin) return;

    // ── Check if it's a voice message ──
    // Voice messages usually have audio property or mimetype starting with audio/
    const isVoice = 
      (message.audio !== undefined) ||
      (message.type === 'audio') ||
      (message.mimetype && message.mimetype.startsWith('audio/'));

    if (!isVoice) return;

    // Delete the voice message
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
      console.log(`🗑️ Deleted voice message from ${senderId.split('@')[0]} in ${threadId}`);
    } catch (e) {
      console.error('Delete error:', e.message);
    }

    const action = setting.action;
    if (action === 'delete') return;

    const userName = `@${senderId.split('@')[0]}`;

    // ── Handle 'warn' (3 warns) ──
    if (action === 'warn') {
      const maxWarns = 3;
      const count = incWarn(threadId, senderId);
      await sendForwarded(api, threadId, toFancy(`⚠️ *Warning ${count}/${maxWarns}* ${userName}\nSending voice messages is not allowed in this group!`), [senderId]);

      if (count >= maxWarns) {
        try {
          await api.groupParticipantsUpdate(threadId, [senderId], 'remove');
          await sendForwarded(api, threadId, toFancy(`🚫 ${userName} has been removed from the group for sending voice messages ${maxWarns} times.`), [senderId]);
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
      await sendForwarded(api, threadId, toFancy(`⚠️ *Voice message detected!* ${userName}, you are being removed immediately...`), [senderId]);
      try {
        await api.groupParticipantsUpdate(threadId, [senderId], 'remove');
        await sendForwarded(api, threadId, toFancy(`🚫 ${userName} has been removed for sending a voice message.`), [senderId]);
      } catch (e) {
        console.error('Instant kick error:', e.message);
        await sendForwarded(api, threadId, toFancy(`⚠️ Bot is not an admin – cannot kick. Please make the bot an admin.`));
      }
    }
  }
};
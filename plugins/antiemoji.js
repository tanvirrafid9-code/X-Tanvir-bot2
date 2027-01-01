// antiemoji.js – Fully compatible with Tanvir-MD Bot structure
// Uses file persistence for settings, Status Forward System (quoted contact + "Forwarded many times")

const fs = require('fs');
const path = require('path');

// ── Status Forward Contact (copied from antilink) ──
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

// ── Helper: convert text to fancy small caps + special D/R ──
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

// ── File persistence for antiemoji settings ─────────────────
const ANTI_EMOJI_FILE = path.join(__dirname, 'antiemoji_groups.json');
let antiEmojiSettings = {}; // { threadId: { all: bool, set: string|null } }

function loadSettings() {
  if (!fs.existsSync(ANTI_EMOJI_FILE)) return;
  try {
    const data = JSON.parse(fs.readFileSync(ANTI_EMOJI_FILE, 'utf8'));
    if (typeof data === 'object' && data !== null) {
      antiEmojiSettings = data;
    }
  } catch (e) { /* ignore */ }
}

function saveSettings() {
  fs.writeFileSync(ANTI_EMOJI_FILE, JSON.stringify(antiEmojiSettings, null, 2), 'utf8');
}

function updateFile(threadId, settings) {
  if (settings.all === false && settings.set === null) {
    delete antiEmojiSettings[threadId]; // remove entry if both are off
  } else {
    antiEmojiSettings[threadId] = settings;
  }
  saveSettings();
}

// Load stored settings when module is required
loadSettings();
// ─────────────────────────────────────────────────────────────

// Helper: normalize JID (remove device ID) – used for admin checks
function normalizeJid(jid) {
  if (!jid) return '';
  return jid.split('@')[0].split(':')[0] + '@s.whatsapp.net';
}

module.exports = {
  config: {
    name: 'antiemoji',
    aliases: ['aemoji'],
    permission: 2,              // admin only (but also allow bot itself)
    prefix: true,
    categorie: 'Moderation',
    credit: toFancy('Tanvir'),
    usages: [
      'antiemoji all on/off – Enable/disable blocking of ALL emojis',
      'antiemoji set <emoji> – Block a specific emoji (e.g., 🙂)',
      'antiemoji unset – Remove the specific emoji block',
    ],
    description: toFancy('Delete messages containing emojis (all or specific).')
  },

  start: async ({ api, event, args }) => {
    const { threadId, senderId, isSenderAdmin, isGroup } = event;
    if (!isGroup) {
      return sendForwarded(api, threadId, toFancy('❌ This command works only in groups.'));
    }

    // Get bot's own normalized JID to allow bot to execute even if not admin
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

    const isAuthorized = isSenderAdmin || (normSender === normBot);
    if (!isAuthorized) {
      return sendForwarded(api, threadId, toFancy('❌ *Only group admins or the bot itself can change antiemoji settings.*'));
    }

    const sub = args[0]?.toLowerCase();
    if (!sub) {
      const help = [
        toFancy('🛡️ *TANVIR MD AntiEmoji System*'),
        '',
        '• *.antiemoji all on* – Block all emojis',
        '• *.antiemoji all off* – Stop blocking all emojis',
        '• *.antiemoji set 🙂* – Block a specific emoji',
        '• *.antiemoji unset* – Remove specific emoji block',
        '',
        toFancy('— ⚔️ *Tanvir MD Security*')
      ].join('\n');
      return sendForwarded(api, threadId, help);
    }

    // Get current settings for this group (default: all=false, set=null)
    const current = antiEmojiSettings[threadId] || { all: false, set: null };

    switch (sub) {
      case 'all': {
        const mode = args[1]?.toLowerCase();
        if (mode === 'on') {
          current.all = true;
          updateFile(threadId, current);
          sendForwarded(api, threadId, toFancy('✅ *All emojis will now be deleted.*'));
        } else if (mode === 'off') {
          current.all = false;
          updateFile(threadId, current);
          sendForwarded(api, threadId, toFancy('❌ *All‑emoji blocking turned off.*'));
        } else {
          sendForwarded(api, threadId, toFancy('❗ Usage: `.antiemoji all on` or `.antiemoji all off`'));
        }
        break;
      }

      case 'set': {
        const emoji = args[1];
        if (!emoji) {
          return sendForwarded(api, threadId, toFancy('❗ Please specify an emoji, e.g., `.antiemoji set 🙂`'));
        }
        current.set = emoji;
        updateFile(threadId, current);
        sendForwarded(api, threadId, toFancy(`✅ *Specific emoji [ ${emoji} ] will now be blocked.*`));
        break;
      }

      case 'unset': {
        current.set = null;
        updateFile(threadId, current);
        sendForwarded(api, threadId, toFancy('❌ *Specific emoji block removed.*'));
        break;
      }

      default:
        sendForwarded(api, threadId, toFancy('❗ Unknown command. Type `.antiemoji` for help.'));
    }
  },

  event: async ({ api, event: msgEvent, body }) => {
    const sock = api;
    const { threadId, senderId, message, isSenderAdmin, isGroup } = msgEvent;

    if (!isGroup || !message || message.key?.fromMe) return;

    // Check if antiemoji is active for this group
    const settings = antiEmojiSettings[threadId];
    if (!settings) return;
    // If both all and set are inactive, do nothing
    if (!settings.all && !settings.set) return;

    // Admins and bot are exempt from deletion
    if (isSenderAdmin) return;
    // Also exempt bot itself (already checked fromMe above)

    const text = body || '';
    if (!text) return;

    // 100% accurate universal emoji detector (Extended Unicode)
    const emojiRegex = /(\p{Extended_Pictographic}|\p{Emoji_Component})/gu;
    const hasEmoji = settings.all && emojiRegex.test(text);
    const hasSpecificEmoji = settings.set && text.includes(settings.set);

    if (hasEmoji || hasSpecificEmoji) {
      // Delete the offending message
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
        console.log(`🗑️ Deleted emoji-containing message from ${senderId.split('@')[0]} in ${threadId}`);
        // Optionally notify the user (commented out – enable if you want warnings)
        // const mention = `@${senderId.split('@')[0]}`;
        // await sendForwarded(api, threadId, toFancy(`⚠️ Emojis are not allowed here! ${mention}`), [senderId]);
      } catch (e) {
        console.error('AntiEmoji delete error:', e.message);
      }
    }
  }
};
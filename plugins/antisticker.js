// antisticker.js – FIXED (delete + warn + kick কাজ করবে)
const fs = require('fs');
const path = require('path');

// ── Status Forward Contact ──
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

// ── FIX #1: Local settings store (global ফাংশনের বদলে) ──
const antistickerSettings = new Map(); // threadId -> { enabled, action }
const warnCount = new Map();           // `${threadId}|${senderId}` -> count
const ANTI_STICKER_FILE = path.join(__dirname, 'antisticker_groups.json');

function getAntistickerSetting(threadId) {
  return antistickerSettings.get(threadId);
}

function setAntistickerSetting(threadId, settings) {
  if (settings && settings.enabled) {
    antistickerSettings.set(threadId, settings);
  } else {
    antistickerSettings.delete(threadId);
  }
}

function normalizeJid(jid) {
  if (!jid) return '';
  return jid.split('@')[0].split(':')[0] + '@s.whatsapp.net';
}

function toFancy(str) {
  const map = {
    'a':'ᴀ','b':'ʙ','c':'ᴄ','d':'ᗪ','e':'ᴇ','f':'ғ','g':'ɢ','h':'ʜ',
    'i':'ɪ','j':'ᴊ','k':'ᴋ','l':'ʟ','m':'ᴍ','n':'ɴ','o':'ᴏ','p':'ᴘ',
    'q':'ǫ','r':'ᖇ','s':'s','t':'ᴛ','u':'ᴜ','v':'ᴠ','w':'ᴡ','x':'x',
    'y':'ʏ','z':'ᴢ'
  };
  return str.split('').map(ch => map[ch.toLowerCase()] || ch).join('');
}

async function sendForwarded(api, threadId, text, mentions = []) {
  const sock = api;
  try {
    await sock.sendMessage(threadId, {
      text,
      contextInfo: { forwardingScore: 999, isForwarded: false },
      mentions,
    }, { quoted: gift });
  } catch (e) {
    // fallback (gift quote fail হলে প্লেইন পাঠাবে)
    try { await sock.sendMessage(threadId, { text, mentions }); } catch {}
  }
}

// ── File persistence ──
function loadSettings() {
  if (!fs.existsSync(ANTI_STICKER_FILE)) return;
  try {
    const data = JSON.parse(fs.readFileSync(ANTI_STICKER_FILE, 'utf8'));
    if (data && typeof data === 'object') {
      for (const [threadId, settings] of Object.entries(data)) {
        if (settings && settings.enabled) {
          setAntistickerSetting(threadId, settings);
        }
      }
    }
  } catch (e) { /* ignore */ }
}

function saveSettings(settingsObj) {
  try {
    fs.writeFileSync(ANTI_STICKER_FILE, JSON.stringify(settingsObj, null, 2), 'utf8');
  } catch (e) {}
}

function updateFile(threadId, enabled, action) {
  let settings = {};
  if (fs.existsSync(ANTI_STICKER_FILE)) {
    try { settings = JSON.parse(fs.readFileSync(ANTI_STICKER_FILE, 'utf8')); } catch {}
  }
  if (enabled) settings[threadId] = { enabled: true, action };
  else delete settings[threadId];
  saveSettings(settings);
}

loadSettings();

// ── Warn helpers ──
function incWarn(threadId, senderId) {
  const key = `${threadId}|${senderId}`;
  const n = (warnCount.get(key) || 0) + 1;
  warnCount.set(key, n);
  return n;
}
function resetWarn(threadId, senderId) {
  warnCount.delete(`${threadId}|${senderId}`);
}

// ── FIX #2: Robust sticker detection ──
function isStickerMessage(msg) {
  if (!msg) return false;
  const m = msg.message || msg.raw?.message || msg;
  if (!m) return false;
  if (m.stickerMessage) return true;
  if (m.viewOnceMessageV2?.message?.stickerMessage) return true;
  if (m.viewOnceMessage?.message?.stickerMessage) return true;
  const ctx = m.extendedTextMessage?.contextInfo?.quotedMessage;
  if (ctx && (ctx.stickerMessage || ctx.viewOnceMessageV2?.message?.stickerMessage)) return true;
  return false;
}

module.exports = {
  config: {
    name: 'antisticker',
    aliases: ['as', 'nosticker'],
    permission: 2,
    prefix: true,
    categorie: 'Moderation',
    credit: toFancy('Tanvir'),
    usages: [
      'antisticker on – Enable (delete + warn, 3 warns → kick)',
      'antisticker off – Disable',
      'antisticker set delete – Delete only',
      'antisticker set warn – Delete + 3 warns → kick',
      'antisticker set kick – Delete + instant kick',
    ],
    description: toFancy('Advanced sticker protection with delete/warn/kick actions.'),
  },

  start: async ({ api, event, args }) => {
    const { threadId, senderId, isSenderAdmin, isGroup } = event;
    if (!isGroup) {
      return sendForwarded(api, threadId, toFancy('❌ This command works only in groups.'));
    }

    // Bot এর নিজের JID
    let botJid = "";
    try {
      if (api.user?.id) botJid = api.user.id;
      else { const me = await api.getMe(); botJid = me.id; }
    } catch (e) {}

    const normSender = normalizeJid(senderId);
    const normBot = normalizeJid(botJid);
    const isAuthorized = isSenderAdmin || (normSender && normSender === normBot);

    if (!isAuthorized) {
      return sendForwarded(api, threadId,
        toFancy('❌ *Only group admins or the bot itself can change antisticker settings.*'));
    }

    const sub = args[0]?.toLowerCase();
    if (!sub) {
      const help = [
        toFancy('🛡️ *TANVIR MD Antisticker System*'),
        '',
        '• *.antisticker on* – Enable (delete, warn, kick after 3 warns)',
        '• *.antisticker off* – Disable',
        '• *.antisticker set delete* – Delete only',
        '• *.antisticker set warn* – Delete + 3 warns → kick',
        '• *.antisticker set kick* – Delete + instant kick',
        '',
        toFancy('— ⚔️ *Tanvir MD Security*'),
      ].join('\n');
      return sendForwarded(api, threadId, help);
    }

    switch (sub) {
      case 'on':
        setAntistickerSetting(threadId, { enabled: true, action: 'warn' });
        updateFile(threadId, true, 'warn');
        sendForwarded(api, threadId,
          toFancy('✅ *Antisticker Enabled* – Stickers will be deleted, warnings issued, and 3 warnings result in a kick.'));
        break;

      case 'off':
        setAntistickerSetting(threadId, { enabled: false, action: null });
        updateFile(threadId, false, null);
        sendForwarded(api, threadId, toFancy('❌ *Antisticker Disabled* – Stickers are now allowed.'));
        break;

      case 'set': {
        const mode = args[1]?.toLowerCase();
        if (!['delete', 'warn', 'kick'].includes(mode)) {
          return sendForwarded(api, threadId,
            toFancy('❗ Usage: `delete`, `warn` or `kick`\nExample: `.antisticker set warn`'));
        }
        setAntistickerSetting(threadId, { enabled: true, action: mode });
        updateFile(threadId, true, mode);
        let msg = '';
        if (mode === 'delete') msg = toFancy('Only stickers will be deleted, no warning.');
        else if (mode === 'warn') msg = toFancy('Delete + warning, kick after 3 stickers.');
        else msg = toFancy('Delete + instant kick.');
        sendForwarded(api, threadId, toFancy(`✅ *Mode: ${mode.toUpperCase()}*\n${msg}`));
        break;
      }

      default:
        sendForwarded(api, threadId, toFancy('❗ Unknown command. Type `.antisticker` for help.'));
    }
  },

  event: async ({ api, event: msgEvent }) => {
    const sock = api;
    try {
      const { threadId, senderId, message, isSenderAdmin, isGroup } = msgEvent;

      if (!isGroup || !message) return;
      if (message.key?.fromMe) return;

      // ✅ FIX: local function ব্যবহার করছি
      const setting = getAntistickerSetting(threadId);
      if (!setting?.enabled) return;

      // Sticker check
      if (!isStickerMessage(message)) return;

      // Admin হলে স্কিপ
      if (isSenderAdmin) return;

      // ✅ FIX #2: Baileys-compatible delete (message.key সরাসরি)
      try {
        await sock.sendMessage(threadId, { delete: message.key });
        console.log(`🗑️ Deleted sticker from ${senderId?.split('@')[0]} in ${threadId}`);
      } catch (e) {
        console.error('Delete error:', e.message);
      }

      const action = setting.action;
      if (action === 'delete') return;

      const userName = `@${senderId?.split('@')[0]}`;

      // ── warn mode ──
      if (action === 'warn') {
        const maxWarns = 3;
        const count = incWarn(threadId, senderId);
        await sendForwarded(api, threadId,
          toFancy(`⚠️ *Warning ${count}/${maxWarns}* ${userName}\nSending stickers is not allowed in this group!`),
          [senderId]);

        if (count >= maxWarns) {
          try {
            await api.groupParticipantsUpdate(threadId, [senderId], 'remove');
            await sendForwarded(api, threadId,
              toFancy(`🚫 ${userName} has been removed from the group for sending stickers ${maxWarns} times.`),
              [senderId]);
            resetWarn(threadId, senderId);
          } catch (e) {
            console.error('Kick error:', e.message);
            await sendForwarded(api, threadId,
              toFancy(`⚠️ Bot is not an admin – cannot kick ${userName}. Please make the bot an admin.`));
          }
        }
        return;
      }

      // ── kick mode ──
      if (action === 'kick') {
        await sendForwarded(api, threadId,
          toFancy(`⚠️ *Forbidden sticker!* ${userName}, you are being removed immediately...`),
          [senderId]);
        try {
          await api.groupParticipantsUpdate(threadId, [senderId], 'remove');
          await sendForwarded(api, threadId,
            toFancy(`🚫 ${userName} has been removed for sending a sticker.`),
            [senderId]);
        } catch (e) {
          console.error('Instant kick error:', e.message);
          await sendForwarded(api, threadId,
            toFancy(`⚠️ Bot is not an admin – cannot kick. Please make the bot an admin.`));
        }
      }
    } catch (err) {
      console.error('antisticker event error:', err.message);
    }
  },
};
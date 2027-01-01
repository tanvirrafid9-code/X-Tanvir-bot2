const fs = require('fs');
const path = require('path');

const spamData = {};
const antiSpamStatus = {};
const channelWarnCount = new Map(); // key: `${threadId}|${senderId}`

const SETTINGS_FILE = path.join(__dirname, 'perboultuser_antispam.json');

// Helper: normalize JID (remove device ID)
function normalizeJid(jid) {
  if (!jid) return '';
  return jid.split('@')[0].split(':')[0] + '@s.whatsapp.net';
}

// ── File persistence for anti‑spam settings ─────────────────
function loadSettings() {
  if (!fs.existsSync(SETTINGS_FILE)) return;
  try {
    const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    if (typeof data === 'object' && data !== null) {
      for (const [threadId, enabled] of Object.entries(data)) {
        if (enabled) antiSpamStatus[threadId] = true;
      }
    }
  } catch (e) { /* ignore */ }
}

function saveSettings() {
  const toSave = {};
  for (const [threadId, enabled] of Object.entries(antiSpamStatus)) {
    if (enabled) toSave[threadId] = true;
  }
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(toSave, null, 2), 'utf8');
}

// Load stored settings when module is required
loadSettings();
// ─────────────────────────────────────────────────────────────

// Warning helpers for channel forwards
function getWarn(threadId, senderId) {
  return channelWarnCount.get(`${threadId}|${senderId}`) || 0;
}
function incWarn(threadId, senderId) {
  const key = `${threadId}|${senderId}`;
  const n = (channelWarnCount.get(key) || 0) + 1;
  channelWarnCount.set(key, n);
  return n;
}
function resetWarn(threadId, senderId) {
  channelWarnCount.delete(`${threadId}|${senderId}`);
}

module.exports = {
  config: {
    name: "antispamkick",
    aliases: ["spamkick", "nospamkick", "aspam", "antispam"],
    permission: 3,
    prefix: true,
    description: "Anti-spam with auto-kick, ON/OFF controllable per thread",
    categories: "Moderation",
    usages: [
      `${global.config.PREFIX}antispam on - Enable anti-spam`,
      `${global.config.PREFIX}antispam off - Disable anti-spam`
    ],
    credit: "Developed By Mohammad Tanvir"
  },

  start: async ({ api, event, args }) => {
    const sock = api;
    const { threadId, senderId, message, isSenderAdmin } = event;

    // ── Admin/bot permission check (same as antilink) ──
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
      return sock.sendMessage(threadId, {
        text: `❌ *Only group admins or the bot itself can change anti‑spam settings.*`
      }, { quoted: message });
    }

    // ── Toggle anti‑spam ──
    const action = args[0]?.toLowerCase();

    if (action === "on") {
      antiSpamStatus[threadId] = true;
      saveSettings();
      return sock.sendMessage(threadId, { text: "✅ Anti‑spam enabled in this thread." }, { quoted: message });
    } else if (action === "off") {
      delete antiSpamStatus[threadId];
      saveSettings();
      return sock.sendMessage(threadId, { text: "⚠️ Anti‑spam disabled in this thread." }, { quoted: message });
    } else {
      return sock.sendMessage(threadId, { text: "❌ Usage: `.antispam on` or `.antispam off`" }, { quoted: message });
    }
  },

  event: async ({ event, api }) => {
    const sock = api;
    const { senderId, threadId, message, isSenderAdmin } = event;
    if (!antiSpamStatus[threadId]) return;

    // Exempt admins and bot itself from all actions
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
    if (isSenderAdmin || normSender === normBot) return;

    // ── 1. Detect forwarded WhatsApp Channel posts ──
    let isChannelForward = false;
    if (message && message.messageContextInfo) {
      const ctx = message.messageContextInfo;
      // Check for newsletter (channel) forward
      if (ctx.forwardedNewsletter && ctx.forwardingScore > 0) {
        isChannelForward = true;
      }
      // Also check if it's a forwarded message with a newsletter ID
      if (ctx.forwardingScore > 0 && ctx.forwardedNewsletter) {
        isChannelForward = true;
      }
    }

    if (isChannelForward) {
      // Delete the message
      try {
        if (message && message.key) {
          await sock.sendMessage(threadId, {
            delete: {
              remoteJid: threadId,
              fromMe: false,
              id: message.key.id,
              participant: message.key.participant || senderId
            }
          });
        }
      } catch (e) {
        console.error('Delete channel forward error:', e.message);
      }

      // Warn + 7 warnings → kick
      const maxWarns = 7;
      const count = incWarn(threadId, senderId);
      const userName = `@${senderId.split('@')[0]}`;
      await sock.sendMessage(threadId, {
        text: `⚠️ *Warning ${count}/${maxWarns}* ${userName}\nForwarding channel posts is not allowed in this group!`,
        mentions: [senderId]
      });

      if (count >= maxWarns) {
        try {
          await api.groupParticipantsUpdate(threadId, [senderId], 'remove');
          await sock.sendMessage(threadId, {
            text: `🚫 ${userName} has been removed from the group for forwarding channel posts ${maxWarns} times.`,
            mentions: [senderId]
          });
          resetWarn(threadId, senderId);
        } catch (e) {
          console.error('Kick error:', e.message);
          await sock.sendMessage(threadId, {
            text: `⚠️ Bot is not an admin – cannot kick ${userName}. Please make the bot an admin.`
          });
        }
      }
      return; // done with this message
    }

    // ── 2. Normal spam detection (repeated messages) ──
    const now = Date.now();
    const LIMIT = 5;
    const INTERVAL = 10000;

    if (!spamData[senderId]) spamData[senderId] = [];
    spamData[senderId].push(now);
    spamData[senderId] = spamData[senderId].filter(ts => now - ts <= INTERVAL);

    if (spamData[senderId].length > LIMIT) {
      try {
        await api.groupParticipantsUpdate(threadId, [senderId], 'remove');
        await sock.sendMessage(threadId, {
          text: `🚨 @${senderId.split("@")[0]} was removed for spamming!`,
          mentions: [{ id: senderId, tag: senderId.split("@")[0] }]
        });
        spamData[senderId] = [];
      } catch (err) {
        console.error("Failed to kick user:", err);
        await sock.sendMessage(threadId, {
          text: `⚠️ Failed to kick @${senderId.split("@")[0]}`,
          mentions: [{ id: senderId, tag: senderId.split("@")[0] }]
        });
      }
    }
  }
};
// whois.js – Get user info with profile picture uploaded via ImgBB (like setbotpic.js)
// Uses "Forwarded many times" style and keeps all original functionality.

const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');

// ── Status Forward Contact (copied from original) ──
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

// ── Helper: send a message with "Forwarded many times" style ──
async function sendForwarded(sock, jid, text, mentions = []) {
  await sock.sendMessage(jid, {
    text: text,
    contextInfo: {
      forwardingScore: 999,
      isForwarded: false,
    },
    mentions: mentions
  }, { quoted: gift });
}

// ── Helper: normalize JID ──
function normalizeJid(input) {
  if (!input) return null;
  if (String(input).includes("@")) return jidNormalizedUser(String(input));
  const number = String(input).replace(/[^0-9]/g, "");
  return number ? jidNormalizedUser(`${number}@s.whatsapp.net`) : null;
}

// ── Helper: check if user is admin in group ──
async function isUserAdmin(sock, jid, userId) {
  try {
    const meta = await sock.groupMetadata(jid);
    const userJid = jidNormalizedUser(userId);
    return meta.participants.some(p =>
      jidNormalizedUser(p.id) === userJid && (p.admin === 'admin' || p.admin === 'superadmin')
    );
  } catch {
    return false;
  }
}

// ── Helper: get best display name (like menu.js pushname style) ──
async function getDisplayName(sock, jid, target) {
  // 1. Try sock.getName (contact pushName – WhatsApp name, similar to menu.js pushname)
  try {
    const name = await sock.getName(target);
    if (name && name !== target.split('@')[0]) {
      return name;
    }
  } catch {}

  // 2. If in a group, fetch name from group metadata (notify/name/shortName)
  if (jid.endsWith('@g.us')) {
    try {
      const meta = await sock.groupMetadata(jid);
      const userJid = jidNormalizedUser(target);
      const part = meta.participants.find(p => jidNormalizedUser(p.id) === userJid);
      if (part) {
        if (part.notify) return part.notify;
        if (part.name) return part.name;
        if (part.shortName) return part.shortName;
      }
    } catch {}
  }

  // 3. Try contact store (fallback)
  try {
    if (sock.contacts && sock.contacts[target]) {
      const contact = sock.contacts[target];
      return contact.notify || contact.name || null;
    }
  } catch {}

  // 4. Final fallback: show @number (like menu.js does when pushname is missing)
  return `@${target.split('@')[0]}`;
}

// ── Helper: upload image buffer to ImgBB (like setbotpic.js) ──
async function uploadToImgBB(buffer, imgbbKey) {
  const form = new FormData();
  form.append('image', buffer.toString('base64'));
  form.append('name', `whois_${Date.now()}`);

  const { data } = await axios.post(`https://api.imgbb.com/1/upload?key=${imgbbKey}`, form, {
    headers: { ...form.getHeaders() },
    timeout: 60000,
    maxBodyLength: Infinity,
    maxContentLength: Infinity
  });

  if (data.success) {
    return data.data.url;
  } else {
    throw new Error(data.error?.message || 'ImgBB upload failed');
  }
}

module.exports = {
  config: {
    name: 'whois',
    aliases: ['who', 'userinfo'],
    permission: 0,
    prefix: true,
    categorie: 'Owner',
    credit: 'Tanvir MD',
    usages: [
      '.whois (reply to user) – Get info of replied user',
      '.whois @user – Get info of mentioned user',
      '.whois 1234567890 – Get info by number',
    ],
    description: 'Get detailed user info (name, bio, role, profile picture).'
  },

  execute: async (sock, msg, args, extra) => {
    const from = msg.key.remoteJid;

    // ── React with ⏳ like menu.js style ──
    if (msg.react) {
      await msg.react('⏳').catch(err => console.error('React error:', err.message));
    }

    // ── Load imgbbKey from config.json (like setbotpic.js) ──
    let imgbbKey = null;
    try {
      const configPath = path.join(process.cwd(), 'config.json');
      if (fs.existsSync(configPath)) {
        const configData = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        imgbbKey = configData.imgbbKey;
        if (!imgbbKey || imgbbKey.trim() === '') {
          console.warn('imgbbKey is empty or missing in config.json');
        }
      } else {
        console.warn('config.json not found, ImgBB upload disabled');
      }
    } catch (err) {
      console.warn('Failed to read imgbbKey from config.json:', err.message);
    }

    // ── Determine target ──
    let target = null;
    const ctxInfo = msg.message?.extendedTextMessage?.contextInfo || {};

    if (ctxInfo.quotedMessage) {
      const quotedSender = ctxInfo.participant || ctxInfo.remoteJid;
      if (quotedSender) target = quotedSender;
    }

    if (!target && ctxInfo.mentionedJid && ctxInfo.mentionedJid.length > 0) {
      target = ctxInfo.mentionedJid[0];
    }

    if (!target && args && args.length > 0) {
      const possible = args.join(' ').trim();
      target = normalizeJid(possible);
    }

    if (!target) target = msg.key.participant || msg.key.remoteJid;

    target = jidNormalizedUser(target);
    if (!target) {
      return sendForwarded(sock, from, '⚠️ Invalid target.');
    }

    // ── Fetch user info ──
    let status = null;
    let ppUrl = null;
    try {
      status = await sock.fetchStatus(target).catch(() => null);
    } catch (e) {}
    try {
      ppUrl = await sock.profilePictureUrl(target, 'image').catch(() => null);
    } catch (e) {}

    // ── Get best display name (menu.js style) ──
    const displayName = await getDisplayName(sock, from, target);

    // ── Role in group ──
    let roleText = 'Private chat';
    if (from.endsWith('@g.us')) {
      const isAdmin = await isUserAdmin(sock, from, target);
      roleText = isAdmin ? 'Group Admin' : 'Group Member';
    }

    // ── Build output (Push Name line removed, only Display Name shown) ──
    const bioText = status?.status || '_No bio set_';
    const setDate = status?.setAt ? new Date(status.setAt).toLocaleString() : 'Unknown';

    const infoText = [
      `👤 *WHOIS: @${target.split('@')[0]}*`,
      `• Display Name: ${displayName}`,
      `• Role: ${roleText}`,
      `• Bio: ${bioText}`,
      `• Bio set: ${setDate}`,
      `• Profile pic: ${ppUrl ? '✅ Available' : '❌ Not found'}`
    ].join('\n');

    // ── Upload profile picture to ImgBB if available and key exists ──
    let imageUrl = ppUrl; // fallback to original URL
    if (ppUrl && imgbbKey) {
      try {
        // Download the profile picture as buffer
        const response = await axios.get(ppUrl, { responseType: 'arraybuffer', timeout: 30000 });
        const buffer = Buffer.from(response.data);

        // Upload to ImgBB
        imageUrl = await uploadToImgBB(buffer, imgbbKey);
      } catch (err) {
        console.warn('ImgBB upload failed, using original ppUrl:', err.message);
        // keep imageUrl = ppUrl
      }
    }

    // ── Send result with forwarded style ──
    if (imageUrl) {
      // Send image with caption (also forwarded style)
      await sock.sendMessage(from, {
        image: { url: imageUrl },
        caption: infoText,
        contextInfo: {
          forwardingScore: 999,
          isForwarded: false,
        },
        mentions: [target]
      }, { quoted: gift });
    } else {
      // No profile picture, send text only
      await sendForwarded(sock, from, infoText, [target]);
    }

    // ── React with ✅ like menu.js style ──
    if (msg.react) {
      await msg.react('✅').catch(err => console.error('React error:', err.message));
    }
  }
};
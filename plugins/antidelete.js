const fs = require('fs');
const path = require('path');

// ─── Database helpers ──────────────────────────────────────────────────────
const SETTINGS_PATH = path.join(process.cwd(), 'database', 'antidelete.json');

function readSettings() {
    if (!fs.existsSync(SETTINGS_PATH)) {
        fs.mkdirSync(path.dirname(SETTINGS_PATH), { recursive: true });
        fs.writeFileSync(SETTINGS_PATH, JSON.stringify({}));
    }
    try { return JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8')); } catch { return {}; }
}

function writeSettings(data) {
    fs.mkdirSync(path.dirname(SETTINGS_PATH), { recursive: true });
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(data, null, 2));
}

function getGroupSettings(groupId) {
    const db = readSettings();
    return db[groupId] || { enabled: false, inbox: false };
}

// ─── In-memory message cache (per process, keyed by groupId+msgId) ─────────
const msgCache = new Map(); // key: `${groupId}|${msgId}` => raw msg object

function cacheMsg(msg) {
    if (!msg || !msg.message || !msg.key || !msg.key.remoteJid) return;
    const key = `${msg.key.remoteJid}|${msg.key.id}`;
    msgCache.set(key, msg);
    // Keep cache bounded (max 5000 entries)
    if (msgCache.size > 5000) {
        const first = msgCache.keys().next().value;
        msgCache.delete(first);
    }
}

function getCached(groupId, msgId) {
    return msgCache.get(`${groupId}|${msgId}`) || null;
}

// ─── Extract text from any message type ───────────────────────────────────
function extractText(m) {
    if (!m) return '';
    if (m.conversation) return m.conversation;
    if (m.extendedTextMessage?.text) return m.extendedTextMessage.text;
    if (m.imageMessage?.caption) return m.imageMessage.caption;
    if (m.videoMessage?.caption) return m.videoMessage.caption;
    if (m.documentMessage?.caption) return m.documentMessage.caption;
    if (m.editedMessage?.message) return extractText(m.editedMessage.message);
    return '';
}

function getMediaType(m) {
    if (!m) return 'text';
    if (m.imageMessage) return 'image';
    if (m.videoMessage) return 'video';
    if (m.audioMessage) return 'audio';
    if (m.stickerMessage) return 'sticker';
    if (m.documentMessage) return 'document';
    if (m.contactMessage) return 'contact';
    if (m.viewOnceMessage || m.viewOnceMessageV2) return 'viewonce';
    return 'text';
}

// ─── Send recovered deleted message ───────────────────────────────────────
async function sendRecovered(sock, target, cachedMsg, groupId) {
    const sender = cachedMsg.key.participant || cachedMsg.key.remoteJid;
    const senderTag = `@${sender.split('@')[0]}`;
    const m = cachedMsg.message;
    const mediaType = getMediaType(m);
    const timestamp = new Date((cachedMsg.messageTimestamp || Date.now() / 1000) * 1000)
        .toLocaleString('en-US', { timeZone: 'Asia/Dhaka' });

    const header = `🗑️ *Deleted Message Recovered*\n👤 *From:* ${senderTag}\n📅 *Time:* ${timestamp}\n${ target === groupId ? '' : `📍 *Group:* ${groupId}\n`}`;

    try {
        if (mediaType === 'text') {
            const text = extractText(m);
            if (!text) return;
            await sock.sendMessage(target, {
                text: `${header}\n💬 ${text}`,
                mentions: [sender]
            });
        } else if (mediaType === 'image') {
            try {
                await sock.sendMessage(target, { forward: cachedMsg });
                await sock.sendMessage(target, {
                    text: `${header}📷 *Type:* Image${m.imageMessage?.caption ? `\n💬 ${m.imageMessage.caption}` : ''}`,
                    mentions: [sender]
                });
            } catch {
                await sock.sendMessage(target, {
                    text: `${header}📷 *Type:* Image (media unavailable)`,
                    mentions: [sender]
                });
            }
        } else if (mediaType === 'video') {
            try {
                await sock.sendMessage(target, { forward: cachedMsg });
                await sock.sendMessage(target, {
                    text: `${header}🎥 *Type:* Video${m.videoMessage?.caption ? `\n💬 ${m.videoMessage.caption}` : ''}`,
                    mentions: [sender]
                });
            } catch {
                await sock.sendMessage(target, {
                    text: `${header}🎥 *Type:* Video (media unavailable)`,
                    mentions: [sender]
                });
            }
        } else if (mediaType === 'audio') {
            try {
                await sock.sendMessage(target, { forward: cachedMsg });
            } catch {
                await sock.sendMessage(target, {
                    text: `${header}🎵 *Type:* Audio (media unavailable)`,
                    mentions: [sender]
                });
            }
        } else if (mediaType === 'sticker') {
            try {
                await sock.sendMessage(target, { forward: cachedMsg });
                await sock.sendMessage(target, {
                    text: `${header}🎴 *Type:* Sticker`,
                    mentions: [sender]
                });
            } catch {
                await sock.sendMessage(target, {
                    text: `${header}🎴 *Type:* Sticker (media unavailable)`,
                    mentions: [sender]
                });
            }
        } else if (mediaType === 'viewonce') {
            await sock.sendMessage(target, {
                text: `${header}👁️ *Type:* View-Once (${m.viewOnceMessage ? 'photo/video' : 'media'})`,
                mentions: [sender]
            });
        } else if (mediaType === 'document') {
            try {
                await sock.sendMessage(target, { forward: cachedMsg });
                await sock.sendMessage(target, {
                    text: `${header}📄 *Type:* Document — ${m.documentMessage?.fileName || ''}`,
                    mentions: [sender]
                });
            } catch {
                await sock.sendMessage(target, {
                    text: `${header}📄 *Type:* Document — ${m.documentMessage?.fileName || ''} (unavailable)`,
                    mentions: [sender]
                });
            }
        } else if (mediaType === 'contact') {
            const name = m.contactMessage?.displayName || 'Contact';
            await sock.sendMessage(target, {
                text: `${header}📞 *Type:* Contact — ${name}`,
                mentions: [sender]
            });
        } else {
            await sock.sendMessage(target, {
                text: `${header}📦 *Type:* ${mediaType}`,
                mentions: [sender]
            });
        }
    } catch (e) {
        console.error('[antidelete] sendRecovered error:', e.message);
    }
}

// ─── Per-socket set to prevent double registration ─────────────────────────
const initializedSockets = new Set();

function initSocket(sock) {
    const sockId = sock.user?.id || `_${Math.random()}`;
    if (initializedSockets.has(sockId)) return;
    initializedSockets.add(sockId);

    // 1. Cache all incoming messages + detect deletion via protocolMessage
    sock.ev.on('messages.upsert', async ({ messages }) => {
        if (!Array.isArray(messages)) return;
        for (const msg of messages) {
            if (!msg.message) continue;
            const groupId = msg.key.remoteJid;
            if (!groupId || !groupId.endsWith('@g.us')) continue;

            // Detect deletion: protocolMessage type 0
            if (msg.message.protocolMessage?.type === 0) {
                const settings = getGroupSettings(groupId);
                if (!settings.enabled) continue;
                const deletedKey = msg.message.protocolMessage.key;
                const cached = getCached(groupId, deletedKey.id);
                if (!cached) continue;
                const botNum = sock.user.id.split(':')[0];
                const target = settings.inbox ? `${botNum}@s.whatsapp.net` : groupId;
                await sendRecovered(sock, target, cached, groupId);
                continue;
            }

            // Cache the message
            cacheMsg(msg);
        }
    });

    // 2. messages.update — detect edits and fallback delete (messageStubType 68)
    sock.ev.on('messages.update', async (updates) => {
        for (const update of updates) {
            const groupId = update.key?.remoteJid;
            if (!groupId || !groupId.endsWith('@g.us')) continue;
            const settings = getGroupSettings(groupId);
            if (!settings.enabled) continue;
            const botNum = sock.user.id.split(':')[0];
            const target = settings.inbox ? `${botNum}@s.whatsapp.net` : groupId;
            const sender = update.key.participant || update.key.remoteJid;

            // Fallback delete
            if (update.update?.messageStubType === 68) {
                const cached = getCached(groupId, update.key.id);
                if (cached) await sendRecovered(sock, target, cached, groupId);
                continue;
            }

            // Edit detection
            const editedMsg = update.update?.message?.editedMessage ||
                              update.update?.message?.protocolMessage?.editedMessage;
            if (editedMsg) {
                const newText = extractText(editedMsg.message || editedMsg);
                const cachedOld = getCached(groupId, update.key.id);
                const oldText = cachedOld ? extractText(cachedOld.message) : '(unknown)';
                if (newText && oldText !== newText) {
                    try {
                        await sock.sendMessage(target, {
                            text: `✏️ *Message Edited*\n👤 *By:* @${sender.split('@')[0]}\n\n📝 *Before:* ${oldText}\n📝 *After:* ${newText}`,
                            mentions: [sender]
                        });
                    } catch (e) {}
                }
                // Update cache with new text
                if (cachedOld) cacheMsg(cachedOld);
            }
        }
    });
}

// ─── Command module ────────────────────────────────────────────────────────
module.exports = {
    config: {
        name: "antidelete",
        aliases: ["ad"],
        permission: 1,
        prefix: true,
        description: "Toggle antidelete for this group. Use 'set inbox' to receive in bot inbox.",
        category: "Group",
        credit: "developed by Tanvir",
        usages: ["antidelete on", "antidelete off", "antidelete set inbox"],
    },
    start: async ({ event, api, args }) => {
        const sock = api;
        const { threadId, senderId } = event;

        if (!args[0]) {
            return await sock.sendMessage(threadId, {
                text: '📌 Usage:\n.antidelete on\n.antidelete off\n.antidelete set inbox'
            });
        }

        // ─── Owner check (replaces admin check) ──────────────────────────────
        // Helper to clean phone numbers (remove non‑digits)
        function cleanPhone(num) {
            if (!num) return '';
            return num.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
        }

        // Get bot's own number from the API
        const botNumber = api.user?.id || api.user?.user?.id || '';
        const cleanBot = cleanPhone(botNumber);

        // Get sender's number
        const cleanSender = cleanPhone(senderId);

        // Global admins from configuration
        const globalAdmins = (global.config && global.config.ADMIN_IDS) || [];
        const cleanAdmins = globalAdmins.map(id => id.toString().replace(/[^0-9]/g, ''));

        // Determine if sender is owner
        const isOwner = (cleanSender === cleanBot) || cleanAdmins.includes(cleanSender);

        if (!isOwner) {
            return await sock.sendMessage(threadId, { text: '⛔ Only bot owner can use this command.' });
        }
        // ─── End of owner check ──────────────────────────────────────────────

        const db = readSettings();
        if (!db[threadId]) db[threadId] = { enabled: false, inbox: false };

        const action = args[0].toLowerCase();

        if (action === 'on') {
            db[threadId].enabled = true;
            writeSettings(db);
            return await sock.sendMessage(threadId, { text: '✅ Antidelete ON for this group' });
        } else if (action === 'off') {
            db[threadId].enabled = false;
            writeSettings(db);
            return await sock.sendMessage(threadId, { text: '❌ Antidelete OFF for this group' });
        } else if (action === 'set' && args[1]?.toLowerCase() === 'inbox') {
            db[threadId].inbox = true;
            writeSettings(db);
            return await sock.sendMessage(threadId, { text: '✅ Deleted messages will now be sent to bot inbox' });
        } else {
            return await sock.sendMessage(threadId, {
                text: '📌 Usage:\n.antidelete on\n.antidelete off\n.antidelete set inbox'
            });
        }
    },
    initSocket,
};
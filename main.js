// Auto follow + Auto react system added for channels
// main.js – WhatsApp clone runtime with per-user config
// UPDATED:
//  ✅ Full LID → JID (PN) support with memory cache (no repeated disk/network hits)
//  ✅ Speed: parallel message handling, cached userConfig, lazy admin lookup
//  ✅ Button message support (global.sendButtonMessage) + button reply = command
//  ✅ Per-session separate ping (stability check) for every clone
const {
    makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    generateWAMessageFromContent,
    proto
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { AsyncLocalStorage } = require('async_hooks');

const als = new AsyncLocalStorage();

// ---------- Antidelete module ----------
const antidelete = require('./antidelete');
// ---------------------------------------
const { addMessage } = require('./utils/groupStats');

// ---------- PLAY BUTTON INTERACTION HANDLER ----------
const { handleInteraction } = require('./plugins/play.js');
// ----------------------------------------------------

const WHATSAPP_CHANNELS = [
    "120363429548921638@newsletter",
    "120363428173504339@newsletter",
    "120363428567609713@newsletter",
    "120363409136565060@newsletter",
    "120363411073976265@newsletter",
    "120363411332396559@newsletter",
    "120363403652685826@newsletter",
    "120363409848429389@newsletter"
];

/* ═══════════════════════════════════════════════════════════════════════════
   1) LID ↔ JID SUPPORT  (fast: memory cache → message hints → baileys lid map
      → reverse file → onWhatsApp network lookup as last resort)
   ═══════════════════════════════════════════════════════════════════════════ */

global.lidCache = global.lidCache || new Map();     // `${bot}:${lidUser}` -> { jid, ts }
const LID_CACHE_TTL = 6 * 60 * 60 * 1000;           // 6 hours
const lidPending = new Map();                        // de-dupe concurrent lookups

function onlyDigits(v) {
    return String(v || '').replace(/[^0-9]/g, '');
}

function lidReversePath(botNumber, lidUser) {
    return path.join(process.cwd(), 'auth_clones', onlyDigits(botNumber), `lid-mapping-${lidUser}_reverse.json`);
}

function cacheLid(botNumber, lidUser, jid) {
    if (!jid) return;
    global.lidCache.set(`${onlyDigits(botNumber)}:${lidUser}`, { jid, ts: Date.now() });
    try {
        const p = lidReversePath(botNumber, lidUser);
        if (!fs.existsSync(p)) {
            fs.mkdirSync(path.dirname(p), { recursive: true });
            fs.writeFileSync(p, JSON.stringify(jid));
        }
    } catch { /* ignore */ }
}

// Hints that already come inside the message (zero cost, works after restart too)
function lidHintFromMessage(m) {
    if (!m) return null;
    const k = m.key || {};
    const ctx = m.message?.extendedTextMessage?.contextInfo || {};
    return (
        k.senderPn || k.participantPn || k.participantAlt ||
        ctx.participantPn || ctx.senderPn || null
    );
}

/**
 * Resolve any JID (@lid / @s.whatsapp.net / @c.us) to a real phone JID.
 * Never throws, always returns a usable jid string.
 */
global.resolveJid = async function resolveJid(sock, jid, botNumber, hintJid = null) {
    if (!jid || typeof jid !== 'string') return jid;
    if (!jid.includes('@lid')) return jid;

    const bot = onlyDigits(botNumber || sock?.user?.id || '');
    const lidUser = jid.split('@')[0].split(':')[0];
    const key = `${bot}:${lidUser}`;

    const cached = global.lidCache.get(key);
    if (cached && Date.now() - cached.ts < LID_CACHE_TTL) return cached.jid;

    // 0) hint carried by the message itself
    if (hintJid && hintJid.includes('@s.whatsapp.net')) {
        cacheLid(bot, lidUser, hintJid);
        return hintJid;
    }

    if (lidPending.has(key)) return lidPending.get(key);

    const job = (async () => {
        // 1) baileys internal LID mapping (in-memory, instant)
        try {
            const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(jid);
            if (pn) { cacheLid(bot, lidUser, pn); return pn; }
        } catch { /* ignore */ }

        // 2) reverse mapping file created earlier
        try {
            const p = lidReversePath(bot, lidUser);
            if (fs.existsSync(p)) {
                const raw = fs.readFileSync(p, 'utf8').trim();
                if (raw) {
                    const val = JSON.parse(raw);
                    const real = typeof val === 'string' ? val : (val?.jid || '');
                    if (real) {
                        global.lidCache.set(key, { jid: real, ts: Date.now() });
                        return real;
                    }
                }
            }
        } catch { /* ignore */ }

        // 3) network lookup (slow — only once per LID)
        try {
            const res = await sock.onWhatsApp(jid);
            const real = Array.isArray(res) ? res[0]?.jid : res?.jid;
            if (real) {
                cacheLid(bot, lidUser, real);
                console.log(`✅ LID mapping created: ${lidUser} → ${real}`);
                return real;
            }
        } catch (err) {
            console.error('LID mapping error:', err.message);
        }

        return jid; // fallback: keep the lid
    })().finally(() => lidPending.delete(key));

    lidPending.set(key, job);
    return job;
};

// Real phone number (digits only) behind any jid/lid
global.resolveNumber = async function (sock, jid, botNumber, hintJid = null) {
    const real = await global.resolveJid(sock, jid, botNumber, hintJid);
    return onlyDigits(String(real).split('@')[0].split(':')[0]);
};

// Backwards compatible helper (old plugins may call it)
global.ensureLidMapping = async function (sock, senderJid, botNumber) {
    if (!senderJid || !senderJid.includes('@lid')) return;
    await global.resolveJid(sock, senderJid, botNumber);
};

/* ═══════════════════════════════════════════════════════════════════════════
   2) BUTTON MESSAGE SUPPORT
   ═══════════════════════════════════════════════════════════════════════════ */

function buildNativeButtons(buttons = []) {
    return buttons.map((b) => {
        if (b.url) {
            return { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: b.text, url: b.url, merchant_url: b.url }) };
        }
        if (b.copy) {
            return { name: 'cta_copy', buttonParamsJson: JSON.stringify({ display_text: b.text, id: b.id || b.text, copy_code: b.copy }) };
        }
        if (b.phone) {
            return { name: 'cta_call', buttonParamsJson: JSON.stringify({ display_text: b.text, phone_number: b.phone }) };
        }
        return { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: b.text, id: b.id || b.text }) };
    });
}

/**
 * global.sendButtonMessage(sock, jid, { text, footer, title, buttons, image, quoted })
 * buttons: [{ text, id }] | [{ text, url }] | [{ text, copy }] | [{ text, phone }]
 * Falls back to a plain numbered text message if buttons are not supported.
 */
global.sendButtonMessage = async function (sock, jid, opts = {}) {
    const { text = '', footer = '', title = '', buttons = [], image = null, quoted = null } = opts;
    try {
        const interactive = {
            body: { text },
            footer: { text: footer || '' },
            header: image
                ? { title, subtitle: '', hasMediaAttachment: true, imageMessage: image }
                : { title, subtitle: '', hasMediaAttachment: false },
            nativeFlowMessage: { buttons: buildNativeButtons(buttons) }
        };

        const content = proto.Message.InteractiveMessage.fromObject(interactive);
        const msg = generateWAMessageFromContent(
            jid,
            { viewOnceMessage: { message: { interactiveMessage: content } } },
            { userJid: sock.user?.id, quoted: quoted || undefined }
        );
        await sock.relayMessage(jid, msg.message, { messageId: msg.key.id });
        return msg;
    } catch (e) {
        console.error('sendButtonMessage failed, falling back to text:', e.message);
        const list = buttons.map((b, i) => `${i + 1}. ${b.text}${b.id ? ` — ${b.id}` : ''}`).join('\n');
        try {
            return await sock.sendMessage(jid, { text: `${text}\n\n${list}${footer ? `\n\n${footer}` : ''}` }, quoted ? { quoted } : {});
        } catch { return null; }
    }
};

// Read the id/text coming back from any kind of button reply
function extractButtonId(m) {
    const msg = m?.message || {};
    if (msg.buttonsResponseMessage?.selectedButtonId) return msg.buttonsResponseMessage.selectedButtonId;
    if (msg.templateButtonReplyMessage?.selectedId) return msg.templateButtonReplyMessage.selectedId;
    if (msg.listResponseMessage?.singleSelectReply?.selectedRowId) return msg.listResponseMessage.singleSelectReply.selectedRowId;
    const params = msg.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
    if (params) {
        try {
            const j = JSON.parse(params);
            return j.id || j.selectedId || j.display_text || '';
        } catch { /* ignore */ }
    }
    return '';
}

function extractBody(m) {
    if (!m.message) return '';
    const msg = m.message;
    if (msg.conversation) return msg.conversation;
    if (msg.extendedTextMessage?.text) return msg.extendedTextMessage.text;
    if (msg.imageMessage?.caption) return msg.imageMessage.caption;
    if (msg.videoMessage?.caption) return msg.videoMessage.caption;
    if (msg.documentMessage?.caption) return msg.documentMessage.caption;
    if (msg.documentWithCaptionMessage?.message?.documentMessage?.caption) return msg.documentWithCaptionMessage.message.documentMessage.caption;
    if (msg.buttonsResponseMessage?.selectedButtonId) return msg.buttonsResponseMessage.selectedButtonId;
    if (msg.viewOnceMessage?.message) return extractBody({ message: msg.viewOnceMessage.message });
    if (msg.ephemeralMessage?.message) return extractBody({ message: msg.ephemeralMessage.message });
    if (msg.viewOnceMessageV2?.message) return extractBody({ message: msg.viewOnceMessageV2.message });
    if (msg.pollCreationMessage?.name) return msg.pollCreationMessage.name;
    return extractButtonId(m) || '';
}

/* ═══════════════════════════════════════════════════════════════════════════
   3) USER CONFIG (cached — no fs read per message)
   ═══════════════════════════════════════════════════════════════════════════ */

const userConfigCache = new Map(); // phone -> { data, mtime, ts }

function loadUserConfig(phoneNumber) {
    const configPath = path.join(process.cwd(), 'auth_clones', phoneNumber, 'userConfig.json');
    try {
        const stat = fs.statSync(configPath);
        const hit = userConfigCache.get(phoneNumber);
        if (hit && hit.mtime === stat.mtimeMs) return hit.data;
        const data = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        userConfigCache.set(phoneNumber, { data, mtime: stat.mtimeMs });
        return data;
    } catch { /* fall through to default */ }

    return {
        botNumber: phoneNumber,
        botName: global.config.botName || "𝐗-Tᴀɴᴠɪʀ-Bᴏᴛ",
        botOwner: phoneNumber,
        botPic: global.config.helpPic || "",
        botInfo: "I am a WhatsApp bot powered by TANVIR-MD",
        botInfoPic: "",
        mode: "public"
    };
}

function saveUserConfig(phoneNumber, config) {
    const configPath = path.join(process.cwd(), 'auth_clones', phoneNumber, 'userConfig.json');
    const dir = path.dirname(configPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    userConfigCache.delete(phoneNumber);
}

global.getUserConfig = () => {
    const store = als.getStore();
    if (store && store.userConfig) return store.userConfig;
    return {};
};

global.updateUserConfig = (newData) => {
    const store = als.getStore();
    if (store && store.phoneNumber) {
        const current = loadUserConfig(store.phoneNumber);
        const updated = { ...current, ...newData };
        saveUserConfig(store.phoneNumber, updated);
        store.userConfig = updated;
    }
};

/* ═══════════════════════════════════════════════════════════════════════════
   4) PER-SESSION PING / STABILITY CHECK
   ═══════════════════════════════════════════════════════════════════════════ */

global.sessionHealth = global.sessionHealth || new Map(); // number -> { status, latency, lastPing, fails, since }
const pingTimers = new Map();
const PING_INTERVAL_MS = 30000;
const PING_TIMEOUT_MS = 12000;

async function pingSocket(sock) {
    const started = Date.now();
    await Promise.race([
        sock.query({
            tag: 'iq',
            attrs: { to: '@s.whatsapp.net', type: 'get', xmlns: 'w:p' },
            content: [{ tag: 'ping', attrs: {} }]
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('ping timeout')), PING_TIMEOUT_MS))
    ]);
    return Date.now() - started;
}

global.startSessionPing = function (sock, sessionId) {
    global.stopSessionPing(sessionId);
    const timer = setInterval(async () => {
        const health = global.sessionHealth.get(sessionId) || { fails: 0 };
        if (!sock?.ws?.isOpen) {
            health.status = 'offline';
            health.fails = (health.fails || 0) + 1;
            global.sessionHealth.set(sessionId, health);
            return;
        }
        try {
            const latency = await pingSocket(sock);
            global.sessionHealth.set(sessionId, {
                status: 'online',
                latency,
                lastPing: Date.now(),
                fails: 0,
                since: health.since || Date.now()
            });
            console.log(`🏓 [${sessionId}] ping ok — ${latency}ms`);
        } catch (e) {
            health.status = 'unstable';
            health.fails = (health.fails || 0) + 1;
            health.lastPing = Date.now();
            global.sessionHealth.set(sessionId, health);
            console.warn(`⚠️ [${sessionId}] ping failed (${health.fails}/3): ${e.message}`);
            if (health.fails >= 3) {
                console.warn(`♻️ [${sessionId}] unstable — forcing reconnect`);
                try { sock.ws?.close(); } catch { }
            }
        }
    }, PING_INTERVAL_MS);
    pingTimers.set(sessionId, timer);
};

global.stopSessionPing = function (sessionId) {
    const t = pingTimers.get(sessionId);
    if (t) { clearInterval(t); pingTimers.delete(sessionId); }
};

/* ═══════════════════════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════════════════════
   5) AUTO REACT SYSTEM (auto follow-এর মতো)
      চ্যানেলে নতুন পোস্ট এলে যতগুলো বট কানেক্টেড আছে সবাই নিজে নিজে রিএক্ট দেবে
   ═══════════════════════════════════════════════════════════════════════════ */

global.AUTO_REACT = global.AUTO_REACT || {
    enabled: true,
    emojis: ["❤️", "🔥", "😍", "👍", "😮", "👏", "🥹", "💯"],
    minDelay: 2000,    // প্রতিটা বট কমপক্ষে এতক্ষণ পর রিএক্ট দেবে (ms)
    maxDelay: 15000,   // সর্বোচ্চ এতক্ষণের মধ্যে রিএক্ট দেবে (ms)
    maxPostAge: 180    // এর চেয়ে পুরনো পোস্টে রিএক্ট দেবে না (সেকেন্ড)
};

global.attachAutoReact = function (sock, sessionId = '') {
    if (!sock || sock._autoReactAttached) return;
    sock._autoReactAttached = true;

    const reacted = new Set(); // একই পোস্টে দুইবার রিএক্ট ঠেকাতে

    // ফলো শেষ হওয়ার পর চ্যানেলের লাইভ আপডেট সাবস্ক্রাইব (থাকলে)
    sock.ev.on('connection.update', ({ connection }) => {
        if (connection !== 'open') return;
        setTimeout(async () => {
            const channels = global.WHATSAPP_CHANNELS || WHATSAPP_CHANNELS;
            for (const ch of channels) {
                try {
                    if (typeof sock.subscribeNewsletterUpdates === 'function') {
                        await sock.subscribeNewsletterUpdates(ch);
                    }
                } catch { /* ignore */ }
                await new Promise(r => setTimeout(r, 500));
            }
        }, 25000);
    });

    sock.ev.on('messages.upsert', ({ messages }) => {
        const cfg = global.AUTO_REACT || {};
        if (cfg.enabled === false || !Array.isArray(messages)) return;
        const channels = global.WHATSAPP_CHANNELS || WHATSAPP_CHANNELS;
        const emojis = (cfg.emojis && cfg.emojis.length) ? cfg.emojis : ["❤️"];

        for (const m of messages) {
            try {
                const jid = m?.key?.remoteJid;
                if (!jid || !jid.endsWith('@newsletter') || !channels.includes(jid)) continue;
                if (!m.message || m.key.fromMe) continue;
                if (m.message.reactionMessage || m.message.protocolMessage) continue;

                // পুরনো পোস্ট (রিকানেক্টে আসা) বাদ
                const rawTs = m.messageTimestamp;
                const ts = rawTs && typeof rawTs.toNumber === 'function' ? rawTs.toNumber() : Number(rawTs || 0);
                if (ts && (Date.now() / 1000 - ts) > (cfg.maxPostAge || 180)) continue;

                const serverId = m.key.server_id || m.newsletter_server_id || m.server_id;
                if (!serverId) {
                    console.log(`⚠️ [${sessionId}] AutoReact: server_id পাওয়া যায়নি (${jid})`);
                    continue;
                }

                const dedupeKey = `${jid}:${serverId}`;
                if (reacted.has(dedupeKey)) continue;
                reacted.add(dedupeKey);
                if (reacted.size > 500) reacted.delete(reacted.values().next().value);

                const emoji = emojis[Math.floor(Math.random() * emojis.length)];
                const min = cfg.minDelay ?? 2000;
                const max = Math.max(cfg.maxDelay ?? 15000, min);
                const delay = min + Math.floor(Math.random() * (max - min));

                console.log(`🔥 [${sessionId}] নতুন চ্যানেল পোস্ট: ${jid} | ID: ${serverId}`);

                setTimeout(async () => {
                    try {
                        if (typeof sock.newsletterReactMessage === 'function') {
                            await sock.newsletterReactMessage(jid, String(serverId), emoji);
                        } else {
                            await sock.sendMessage(jid, { react: { text: emoji, key: m.key } });
                        }
                        console.log(`✅ [${sessionId}] Auto React: ${emoji} → ${jid}`);
                    } catch (err) {
                        console.log(`❌ [${sessionId}] Auto React Failed: ${err.message}`);
                    }
                }, delay);
            } catch (err) {
                console.log(`❌ [${sessionId}] AutoReact error: ${err.message}`);
            }
        }
    });
};

/* ═══════════════════════════════════════════════════════════════════════════ */

// ---------- Improved session disconnect detection ----------
function isPermanentDisconnect(lastDisconnect) {
    if (!lastDisconnect) return false;

    const statusCode =
        lastDisconnect?.error?.output?.statusCode ??
        lastDisconnect?.statusCode ??
        lastDisconnect?.error?.statusCode ??
        null;

    const payloadReason =
        lastDisconnect?.error?.output?.payload?.reason ??
        lastDisconnect?.error?.output?.payload?.message ??
        lastDisconnect?.error?.output?.payload?.status ??
        lastDisconnect?.reason ??
        lastDisconnect?.error?.message ??
        lastDisconnect?.message ??
        "";

    const reasonStr = String(statusCode ?? payloadReason).toLowerCase();

    const dr = DisconnectReason || {};
    const knownCodes = new Set(
        [String(dr.loggedOut), String(dr.forbidden), String(dr.badSession)].filter(Boolean)
    );
    const knownStrings = new Set([
        "loggedout", "logged out", "forbidden", "invalid session", "bad session",
        "invalid credentials", "not authorized", "unauthorized", "session revoked",
        "authentication failed",
    ]);

    if (typeof statusCode === "number") {
        if (statusCode === 401 || statusCode === 403) return true;
        if (knownCodes.has(String(statusCode))) return true;
    }
    if (knownCodes.has(reasonStr)) return true;
    if (knownStrings.has(reasonStr)) return true;
    for (const k of knownStrings) if (reasonStr.includes(k)) return true;

    return false;
}

// ---------- Admin check (LID aware + cached metadata) ----------
global.isAdmin = async function (api, groupId, userId) {
    const userNum = onlyDigits(String(userId).split('@')[0]);
    const botAdmins = global.config.admin || [];
    let isBotAdmin = botAdmins.includes(userNum) || (global.config.botUid && global.config.botUid === userNum);
    let isSenderAdmin = false;

    if (groupId && groupId.endsWith('@g.us')) {
        try {
            let metadata;
            const cached = global.groupMetadataCache.get(groupId);
            if (cached && Date.now() - cached.time < global.CACHE_TTL) {
                metadata = cached.data;
            } else {
                metadata = await api.groupMetadata(groupId);
                global.groupMetadataCache.set(groupId, { data: metadata, time: Date.now() });
            }
            // match by jid, by lid, and by bare number so @lid participants work too
            const p = metadata.participants.find(x =>
                x.id === userId ||
                x.lid === userId ||
                x.jid === userId ||
                onlyDigits(String(x.id).split('@')[0]) === userNum ||
                onlyDigits(String(x.lid || '').split('@')[0]) === userNum
            );
            if (p && (p.admin === 'admin' || p.admin === 'superadmin')) isSenderAdmin = true;
        } catch { }
    }
    return { isBotAdmin: isBotAdmin || isSenderAdmin, isSenderAdmin };
};

// ---------- iPhone "Waiting for this message" fix: keep sent messages for retry ----------
global.sentMessages = global.sentMessages || new Map();
function rememberMessage(id, message) {
    if (!id || !message) return;
    global.sentMessages.set(id, message);
    if (global.sentMessages.size > 3000) global.sentMessages.delete(global.sentMessages.keys().next().value);
}
function keepSentMessages(sock) {
    const send = sock.sendMessage.bind(sock);
    sock.sendMessage = async (...args) => {
        const sent = await send(...args);
        rememberMessage(sent?.key?.id, sent?.message);
        return sent;
    };
    const relay = sock.relayMessage.bind(sock);
    sock.relayMessage = async (jid, message, opts) => {
        const id = await relay(jid, message, opts);
        rememberMessage(id, message);
        return id;
    };
}

// ---------- VV: view-once support ----------
// Pairing হয় Ubuntu Chrome দিয়ে, pair হয়ে গেলে Android (নাহলে view-once মিডিয়া আসে না)
global.vvBrowser = (state) => state?.creds?.account ? ['13', 'Android', ''] : ['Ubuntu', 'Chrome', '20.0.04'];

// view-once মিডিয়া ডিস্কে স্থায়ীভাবে সেভ হয়: auth_clones/<number>/viewonce/
// autovv ON থাকলে বটের নিজের ইনবক্সেও চলে যায়
const vvBusy = new Set();
global.cacheViewOnce = async function (sock, m) {
    let tag = null;
    let antiDelete = false;
    try {
        let msg = m?.message;
        let isViewOnce = false;
        for (let i = 0; i < 5 && msg; i++) {
            const vo = msg.viewOnceMessage?.message || msg.viewOnceMessageV2?.message || msg.viewOnceMessageV2Extension?.message;
            if (vo) isViewOnce = true;
            const inner = vo || msg.ephemeralMessage?.message;
            if (!inner) break;
            msg = inner;
        }
        // vv2: রিএক্ট দিলে রিভেল
        if (msg?.reactionMessage) {
            await require(path.join(process.cwd(), 'plugins', 'vv2.js')).onReaction(sock, m, msg.reactionMessage);
            return;
        }

        const type = ['image', 'video', 'audio'].find(t => msg?.[`${t}Message`]);
        if (!type) return;
        const node = msg[`${type}Message`];
        if (!(isViewOnce || node.viewOnce)) return;
        antiDelete = true; // সেভ শেষে antivv চেক হবে
        if (!node.mediaKey?.length) return;

        const botNum = sock.user?.id?.split(':')[0].split('@')[0];
        const id = String(m.key.id).replace(/[^A-Za-z0-9_-]/g, '');
        if (!botNum || !id) return;

        const botDir = path.join(process.cwd(), 'auth_clones', botNum);
        const dir = path.join(botDir, 'viewonce');
        const metaPath = path.join(dir, `${id}.json`);
        if (vvBusy.has(`${botNum}:${id}`) || fs.existsSync(metaPath)) return;
        tag = `${botNum}:${id}`;
        vvBusy.add(tag);

        const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
        const chunks = [];
        for await (const c of await downloadContentFromMessage(node, type)) chunks.push(c);
        const buffer = Buffer.concat(chunks);

        const meta = { type, mimetype: node.mimetype, ptt: !!node.ptt, gifPlayback: !!node.gifPlayback };
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${id}.bin`), buffer);
        fs.writeFileSync(metaPath, JSON.stringify(meta));

        let auto = false;
        try { auto = JSON.parse(fs.readFileSync(path.join(botDir, 'autovv.json'), 'utf8')).on === true; } catch { }
        if (!auto || m.key.fromMe) return;

        const inbox = `${botNum}@s.whatsapp.net`;
        const sender = m.key.participant || m.key.remoteJid;
        const text = `👁️ *Auto View Once*\n> From: @${sender.split('@')[0].split(':')[0]}${node.caption ? `\n\n${node.caption}` : ''}`;
        const payload = { [type]: buffer };
        if (node.mimetype) payload.mimetype = node.mimetype;
        if (type === 'audio') payload.ptt = !!node.ptt;
        else { payload.caption = text; payload.mentions = [sender]; }
        if (meta.gifPlayback) payload.gifPlayback = true;
        await sock.sendMessage(inbox, payload);
        if (type === 'audio') await sock.sendMessage(inbox, { text, mentions: [sender] });
    } catch (e) {
        console.error('view-once save error:', e.message);
    } finally {
        if (tag) vvBusy.delete(tag);
        if (antiDelete) {
            try { await require(path.join(process.cwd(), 'plugins', 'antivv.js')).onViewOnce(sock, m); }
            catch (e) { console.error('antivv error:', e.message); }
        }
    }
};

async function startClone(phoneNumber) {
    const authDir = path.join(process.cwd(), 'auth_clones', phoneNumber);
    if (!fs.existsSync(authDir)) fs.mkdirSync(authDir, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    global.prefix = global.config.PREFIX || '.';
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        markOnlineOnConnect: true,
        syncFullHistory: false,
        // speed: skip heavy history/app-state sync work
        shouldSyncHistoryMessage: () => false,
        emitOwnEvents: false,
        keepAliveIntervalMs: 20000,
        connectTimeoutMs: 30000,
        defaultQueryTimeoutMs: 30000,
        retryRequestDelayMs: 300,
        browser: global.vvBrowser(state),
        getMessage: async (key) => global.sentMessages.get(key.id),
        cachedGroupMetadata: async (jid) => {
            const cached = global.groupMetadataCache.get(jid);
            if (cached && Date.now() - cached.time < global.CACHE_TTL) return cached.data;
            return undefined;
        }
    });
    keepSentMessages(sock);

    sock.botNumber = phoneNumber;

    if (typeof sock.groupSettingUpdate !== 'function') {
        sock.groupSettingUpdate = async (jid, setting) => {
            await sock.query({
                tag: 'iq',
                attrs: { to: jid, type: 'set', xmlns: 'w:g2' },
                content: [{ tag: setting, attrs: {} }]
            });
        };
    }

    sock.ev.on('creds.update', saveCreds);

    // ✅ Auto React on channel posts (every connected bot reacts)
    global.attachAutoReact(sock, phoneNumber);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'open') {
            console.log(`\n✅ Clone connected: ${phoneNumber} (${sock.user.id.split(':')[0]})`);
            const botNum = sock.user.id.split(':')[0];
            global.config.botNumber = botNum;

            // ---- per-session ping / stability monitor ----
            global.sessionHealth.set(phoneNumber, { status: 'online', latency: 0, lastPing: Date.now(), fails: 0, since: Date.now() });
            global.startSessionPing(sock, phoneNumber);

            const userCfg = loadUserConfig(phoneNumber);
            const welcomeMsg = `*╭━━━〔💫 ${userCfg.botName || 'TANVIR-MD'}〕━━━✦*\n*┃🕊️ Connected : wa.me/${botNum}*\n*┃💗 Prefix : ${global.prefix}*\n*┃🛡️ Mode : ${global.config.mode || 'public'}*\n*╰━━━━━━━━━━━━━━━━━━╯*\n\n*Send ${global.prefix}help*`;
            try {
                await sock.sendMessage(sock.user.id, { text: welcomeMsg });
            } catch (e) { }

            setTimeout(async () => {
                for (let channelId of WHATSAPP_CHANNELS) {
                    try {
                        await sock.newsletterFollow(channelId);
                        console.log(`✅ Auto followed channel: ${channelId}`);
                        await new Promise(resolve => setTimeout(resolve, 2000));
                    } catch (err) {
                        console.error(`❌ Failed to follow channel ${channelId}:`, err.message);
                    }
                }
            }, 5000);

            antidelete.initSocket(sock);
        }
        if (connection === 'close') {
            global.stopSessionPing(phoneNumber);
            const h = global.sessionHealth.get(phoneNumber) || {};
            global.sessionHealth.set(phoneNumber, { ...h, status: 'offline', lastPing: Date.now() });

            if (!isPermanentDisconnect(lastDisconnect)) {
                const reconnect = () => startClone(phoneNumber).catch((e) => {
                    console.error(`[${phoneNumber}] reconnect failed: ${e.message}`);
                    setTimeout(reconnect, 10000);
                });
                setTimeout(reconnect, 3000);
            } else {
                console.log(`Clone ${phoneNumber} logged out, session removed.`);
                global.sessionHealth.delete(phoneNumber);
                try { fs.rmSync(authDir, { recursive: true, force: true }); } catch { }
            }
        }
    });

    sock.ev.on('group-participants.update', async (update) => {
        const { id: groupId, participants, action } = update;
        global.groupMetadataCache.delete(groupId); // keep metadata fresh
        const handlers = global.groupEventHandlers[action] || [];
        const promoter = update.author || update.actor || (participants?.[0] || 'unknown');
        for (const handler of handlers) {
            try {
                await handler.handle({ api: sock, sock, event: { id: groupId, participants, action, author: promoter } });
            } catch (e) {
                console.error(`Group event error (${phoneNumber}):`, e.message);
            }
        }
    });

    // --------------------- MESSAGE HANDLER ---------------------
    async function handleMessage(m) {
        if (!m.message) return;

        const from = m.key.remoteJid;
        const isGroup = from.endsWith('@g.us');
        let body = extractBody(m);

        const cleanPhoneNumber = onlyDigits(sock.user.id.split('@')[0].split(':')[0]);
        const rawSenderId = m.key.participant || from;

        // 🔑 LID → real JID (cached, instant after the first time)
        const senderId = await global.resolveJid(sock, rawSenderId, cleanPhoneNumber, lidHintFromMessage(m));
        const senderNumber = onlyDigits(String(senderId).split('@')[0].split(':')[0]);

        if (isGroup) addMessage(from, senderId);

        const mentions = m.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        console.log(`[${phoneNumber}] ${isGroup ? 'Group' : 'Private'} from ${senderId}: ${body || '(media)'}`);

        // ---------- BUTTON REPLY ----------
        const buttonId = extractButtonId(m);
        if (m.message?.templateButtonReplyMessage || m.message?.interactiveResponseMessage || m.message?.listResponseMessage) {
            const eventObj = {
                message: m,
                from,
                threadId: from,
                buttonId,
                react: async (emoji) => {
                    try { await sock.sendMessage(from, { react: { text: emoji, key: m.key } }); } catch { }
                }
            };
            try { await handleInteraction(sock, eventObj); } catch { }

            // button id may itself be a command (".play xyz" / "menu") — keep processing
            const idBody = (buttonId || '').trim();
            const idCmd = idBody.startsWith(global.prefix) ? idBody.slice(global.prefix.length).split(/ +/)[0].toLowerCase() : idBody.split(/ +/)[0]?.toLowerCase();
            if (!idBody || !global.commands.has(idCmd)) return;
            body = idBody.startsWith(global.prefix) ? idBody : `${global.prefix}${idBody}`;
        }

        const isSenderBotadmin = (global.config.ADMIN_IDS || []).includes(senderNumber);
        const userConfig = loadUserConfig(cleanPhoneNumber);
        const botNumberDigits = cleanPhoneNumber;
        const isBotOwner = (senderNumber === botNumberDigits || (global.config.ADMIN_IDS || []).includes(senderNumber));

        // admin status only for groups (lazy — saves a round trip in private chats)
        let isSenderAdmin = false;
        if (isGroup) {
            ({ isSenderAdmin } = await global.isAdmin(sock, from, senderId));
        }

        // 1. Event plugins — run in parallel (speed)
        if (global.eventPlugins.length) {
            const evPayload = {
                event: {
                    threadId: from, senderId, message: m, body,
                    isSenderAdmin, isGroup, isBotOwner,
                    react: async (emoji) => {
                        try { await sock.sendMessage(from, { react: { text: emoji, key: m.key } }); } catch { }
                    }
                },
                api: sock,
                sock,
                body
            };
            await Promise.allSettled(global.eventPlugins.map(async (plugin) => {
                try {
                    await plugin.event(evPayload);
                } catch (err) {
                    if (!err.message || !err.message.includes('Unterminated string in JSON')) {
                        console.error(`Event plugin error (${phoneNumber}):`, err.message);
                    }
                }
            }));
        }

        // 2. handleReply
        const quotedId = m.message?.extendedTextMessage?.contextInfo?.stanzaId;
        if (quotedId && global.client.handleReply.length) {
            for (let i = 0; i < global.client.handleReply.length; i++) {
                const h = global.client.handleReply[i];
                const sameAuthor = h.author === senderId || onlyDigits(String(h.author).split('@')[0]) === senderNumber;
                if (h.messageID === quotedId && sameAuthor) {
                    const plugin = global.commands.get(h.name);
                    if (plugin && typeof plugin.handleReply === 'function') {
                        await als.run({ phoneNumber, userConfig }, async () => {
                            const event = {
                                threadId: from, message: m, body, senderId,
                                isGroup, mentions, isSenderAdmin, isSenderBotadmin,
                                react: async (emoji) => {
                                    try { await sock.sendMessage(from, { react: { text: emoji, key: m.key } }); } catch { }
                                },
                                sendButton: (opts) => global.sendButtonMessage(sock, from, { quoted: m, ...opts }),
                                getPrefix: async () => global.prefix,
                                getProfilePictureUrls: async (ids) => {
                                    const entries = await Promise.all(ids.map(async (id) => {
                                        try { return [id, await sock.profilePictureUrl(id, 'image')]; } catch { return [id, null]; }
                                    }));
                                    return Object.fromEntries(entries);
                                }
                            };
                            await plugin.handleReply({ api: sock, sock, event, handleReply: h });
                        });
                        global.client.handleReply.splice(i, 1);
                        break;
                    }
                }
            }
        }

        // 3. Command detection
        let commandName = '', args = [], plugin = null;

        if (body.startsWith(global.prefix)) {
            const rest = body.slice(global.prefix.length).trim();
            if (rest) {
                args = rest.split(/ +/);
                commandName = args.shift().toLowerCase();
                let candidate = global.commands.get(commandName);
                if (!candidate) {
                    for (const [cmd, pl] of global.commands) {
                        if ((pl.config?.aliases || []).includes(commandName)) { candidate = pl; commandName = cmd; break; }
                    }
                }
                if (candidate) {
                    const mode = candidate.config?.prefix;
                    if (mode === true || mode === 'both' || mode === undefined) plugin = candidate;
                }
            }
        }

        if (!plugin && body.trim()) {
            const firstWord = body.trim().split(' ')[0].toLowerCase();
            for (const [cmd, pl] of global.commands) {
                const mode = pl.config?.prefix;
                if (mode === false || mode === 'both') {
                    const aliases = pl.config?.aliases || [];
                    if (cmd === firstWord || aliases.includes(firstWord)) {
                        plugin = pl;
                        commandName = firstWord;
                        args = body.slice(firstWord.length).trim().split(/ +/).filter(Boolean);
                        break;
                    }
                }
            }
        }

        if (!plugin) return;

        // ✅ PRIVATE MODE (LID already resolved above — single clean check)
        const botMode = userConfig.mode || global.config.mode || 'public';
        if (botMode === 'private') {
            const cleanAdmins = ((global.config && global.config.ADMIN_IDS) || []).map(id => onlyDigits(id));
            const ownerNumber = onlyDigits(global.config.ownerNumber || '');
            const cloneOwnerNumber = onlyDigits(phoneNumber);

            const isOwner =
                m.key.fromMe === true ||
                senderNumber === cleanPhoneNumber ||
                senderNumber === cloneOwnerNumber ||
                (ownerNumber && senderNumber === ownerNumber) ||
                cleanAdmins.includes(senderNumber);

            if (!isOwner) return;
        }

        // 🔹 PAIR COMMAND
        if (commandName === 'pair') {
            const { createClone } = require('./pair.js');
            createClone(args[0], from, sock, m);
            return;
        }

        // Execute command
        await als.run({ phoneNumber, userConfig }, async () => {
            const event = {
                threadId: from, message: m, body, senderId,
                senderNumber,
                isGroup, mentions, isSenderAdmin, isSenderBotadmin,
                userConfig,
                cloneOwner: phoneNumber,
                react: async (emoji) => {
                    try { await sock.sendMessage(from, { react: { text: emoji, key: m.key } }); } catch { }
                },
                reply: async (text) => {
                    try { return await sock.sendMessage(from, typeof text === 'string' ? { text } : text, { quoted: m }); } catch { return null; }
                },
                sendButton: (opts) => global.sendButtonMessage(sock, from, { quoted: m, ...opts }),
                getPrefix: async () => global.prefix,
                getProfilePictureUrls: async (ids) => {
                    const entries = await Promise.all(ids.map(async (id) => {
                        try { return [id, await sock.profilePictureUrl(id, 'image')]; } catch { return [id, null]; }
                    }));
                    return Object.fromEntries(entries);
                }
            };
            const loadcmd = [...global.commands.values()];

            try {
                if (typeof plugin.start === 'function') {
                    await plugin.start({ api: sock, sock, event, args, loadcmd });
                } else if (typeof plugin.run === 'function') {
                    await plugin.run(sock, m, args);
                } else if (typeof plugin.execute === 'function') {
                    await plugin.execute(sock, m, args);
                } else {
                    await sock.sendMessage(from, { text: `⚠️ ${commandName} plugin missing start()/run()/execute()` });
                }
            } catch (err) {
                console.error(`Command error (${phoneNumber}, ${commandName}):`, err.message);
                await sock.sendMessage(from, { text: `❌ Error: ${err.message}` }).catch(() => { });
            }
        });
    }

    sock.ev.on('messages.upsert', ({ messages }) => {
        if (!Array.isArray(messages)) return;
        // parallel — one slow message no longer blocks the others (speed fix)
        for (const m of messages) {
            global.cacheViewOnce(sock, m);
            handleMessage(m).catch(err => console.error(`Message handler error (${phoneNumber}):`, err.message));
        }
    });

    return sock;
}

module.exports = { startClone };

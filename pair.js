// Auto follow + Auto react system added for channels
// File: pair.js
// FIXED: Bot-level mode, private mode blocks all except bot number and main owner (with LID support)
// ADDED: LID mapping auto-creator (same as main.js)
// UPDATED: /status totalSessions counts auth_clones folders; Markdown bold formatting; /broadcast command; flexible phone number parsing
// MODIFIED: Telegram group-only restriction, stylized /start, help pagination, removed WhatsApp pair command, auto-follow channels

const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const os = require('os');
const TelegramBot = require('node-telegram-bot-api');

// ---------- Antidelete module ----------
const antidelete = require('./antidelete');
// ---------------------------------------
const { addMessage } = require('./utils/groupStats');

// ---------- PLAY BUTTON INTERACTION HANDLER ----------
const { handleInteraction } = require('./plugins/play.js');
// ----------------------------------------------------

if (!global.cloneBots) global.cloneBots = new Map();
if (!global.pairingInProgress) global.pairingInProgress = new Map();
if (!global.sessionHealth) global.sessionHealth = new Map();
if (!global.sessionPingTimers) global.sessionPingTimers = new Map();

// ---------- Per-session ping / stability monitor ----------
const PING_INTERVAL_MS = 30000;
const PING_TIMEOUT_MS = 10000;
const PING_FAIL_LIMIT = 3;

async function pingSocketOnce(sock) {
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

function stopSessionPing(sessionId) {
    const t = global.sessionPingTimers.get(sessionId);
    if (t) { try { clearInterval(t); } catch {} }
    global.sessionPingTimers.delete(sessionId);
}

function startSessionPing(sessionId, sock) {
    stopSessionPing(sessionId);
    global.sessionHealth.set(sessionId, { status: 'open', latencyMs: null, lastPingAt: null, failedPings: 0 });

    const timer = setInterval(async () => {
        const live = global.cloneBots.get(sessionId) || sock;
        const h = global.sessionHealth.get(sessionId) || { failedPings: 0 };
        if (!live || live.ws?.isClosed || live.ws?.isClosing) {
            h.status = 'closed'; h.latencyMs = null; h.failedPings = (h.failedPings || 0) + 1;
            h.lastPingAt = Date.now();
            global.sessionHealth.set(sessionId, h);
            return;
        }
        try {
            const latency = await pingSocketOnce(live);
            global.sessionHealth.set(sessionId, { status: 'open', latencyMs: latency, lastPingAt: Date.now(), failedPings: 0 });
            console.log(`🏓 [${sessionId}] ping ok — ${latency}ms`);
        } catch (e) {
            h.failedPings = (h.failedPings || 0) + 1;
            h.status = 'unstable'; h.latencyMs = null; h.lastPingAt = Date.now();
            global.sessionHealth.set(sessionId, h);
            console.warn(`⚠️ [${sessionId}] ping failed (${h.failedPings}/${PING_FAIL_LIMIT}): ${e?.message || e}`);
            if (h.failedPings >= PING_FAIL_LIMIT) {
                console.warn(`♻️ [${sessionId}] unstable — forcing reconnect`);
                try {
                    const ws = live.ws;
                    if (ws?.close) ws.close();
                    else if (ws?.terminate) ws.terminate();
                } catch {}
            }
        }
    }, PING_INTERVAL_MS);

    global.sessionPingTimers.set(sessionId, timer);
}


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

// Telegram channel follow gate constants
const CHANNEL_URL = "https://whatsapp.com/channel/0029VbCETMz30LKW9IApzt2W";
const FOLLOWED_USERS_FILE = path.join(process.cwd(), 'followed_users.json');
const PAIR_COOLDOWN_FILE = path.join(process.cwd(), 'pair_cooldown.json');
const PAIR_COOLDOWN_MS = 60000;

// ---------- LID mapping auto-creator (same as main.js) ----------
async function ensureLidMapping(sock, senderJid, botNumber) {
    if (!senderJid || !senderJid.includes('@lid')) return;
    const cleanBot = botNumber.replace(/[^0-9]/g, '');
    const lidUser = senderJid.split('@')[0];
    const reversePath = path.join(process.cwd(), 'auth_clones', cleanBot, `lid-mapping-${lidUser}_reverse.json`);
    if (fs.existsSync(reversePath)) return;
    try {
        const [result] = await sock.onWhatsApp(senderJid);
        if (result && result.jid) {
            fs.mkdirSync(path.dirname(reversePath), { recursive: true });
            fs.writeFileSync(reversePath, JSON.stringify(result.jid));
            console.log(`✅ LID mapping created: ${lidUser} → ${result.jid}`);
        }
    } catch (err) {
        console.error('LID mapping error:', err.message);
    }
}
// ----------------------------------------------------------------

function isUserFollowed(userId) {
    if (!fs.existsSync(FOLLOWED_USERS_FILE)) return false;
    const data = JSON.parse(fs.readFileSync(FOLLOWED_USERS_FILE, 'utf8'));
    return data.includes(userId);
}

function addFollowedUser(userId) {
    let data = [];
    if (fs.existsSync(FOLLOWED_USERS_FILE)) {
        data = JSON.parse(fs.readFileSync(FOLLOWED_USERS_FILE, 'utf8'));
    }
    if (!data.includes(userId)) {
        data.push(userId);
        fs.writeFileSync(FOLLOWED_USERS_FILE, JSON.stringify(data, null, 2));
    }
}

function getPairCooldown(userId) {
    if (!fs.existsSync(PAIR_COOLDOWN_FILE)) return null;
    const data = JSON.parse(fs.readFileSync(PAIR_COOLDOWN_FILE, 'utf8'));
    return data[userId] || null;
}

function setPairCooldown(userId, timestamp) {
    let data = {};
    if (fs.existsSync(PAIR_COOLDOWN_FILE)) {
        data = JSON.parse(fs.readFileSync(PAIR_COOLDOWN_FILE, 'utf8'));
    }
    data[userId] = timestamp;
    fs.writeFileSync(PAIR_COOLDOWN_FILE, JSON.stringify(data, null, 2));
}

function clearPairCooldown(userId) {
    if (!fs.existsSync(PAIR_COOLDOWN_FILE)) return;
    let data = JSON.parse(fs.readFileSync(PAIR_COOLDOWN_FILE, 'utf8'));
    delete data[userId];
    fs.writeFileSync(PAIR_COOLDOWN_FILE, JSON.stringify(data, null, 2));
}

// Helper: extract message text
function getMessageText(msg) {
    if (!msg.message) return '';
    const m = msg.message;
    if (m.conversation) return m.conversation;
    if (m.extendedTextMessage?.text) return m.extendedTextMessage.text;
    if (m.imageMessage?.caption) return m.imageMessage.caption;
    if (m.videoMessage?.caption) return m.videoMessage.caption;
    return '';
}

// Helper: get flag emoji from country code
function getFlagEmoji(countryCode) {
    const codePoints = countryCode.toUpperCase().split('').map(char => 127397 + char.charCodeAt());
    return String.fromCodePoint(...codePoints);
}

// Helper: normalize phone number (remove spaces, dashes, plus, etc.)
function normalizePhoneNumber(raw) {
    return (raw || '').toString().replace(/[^0-9]/g, '');
}

// ---------- Country / session helpers (mirrors bot.js & sessionManager.js) ----------
const reconnectAttempts = new Map();

const CALLING_CODE_MAP = {
    1: { iso: "US", name: "United States/Canada" },
    7: { iso: "RU", name: "Russia/Kazakhstan" },
    20: { iso: "EG", name: "Egypt" },
    27: { iso: "ZA", name: "South Africa" },
    30: { iso: "GR", name: "Greece" },
    31: { iso: "NL", name: "Netherlands" },
    32: { iso: "BE", name: "Belgium" },
    33: { iso: "FR", name: "France" },
    34: { iso: "ES", name: "Spain" },
    36: { iso: "HU", name: "Hungary" },
    39: { iso: "IT", name: "Italy" },
    40: { iso: "RO", name: "Romania" },
    41: { iso: "CH", name: "Switzerland" },
    43: { iso: "AT", name: "Austria" },
    44: { iso: "GB", name: "United Kingdom" },
    45: { iso: "DK", name: "Denmark" },
    46: { iso: "SE", name: "Sweden" },
    47: { iso: "NO", name: "Norway" },
    48: { iso: "PL", name: "Poland" },
    49: { iso: "DE", name: "Germany" },
    51: { iso: "PE", name: "Peru" },
    52: { iso: "MX", name: "Mexico" },
    53: { iso: "CU", name: "Cuba" },
    54: { iso: "AR", name: "Argentina" },
    55: { iso: "BR", name: "Brazil" },
    56: { iso: "CL", name: "Chile" },
    57: { iso: "CO", name: "Colombia" },
    58: { iso: "VE", name: "Venezuela" },
    60: { iso: "MY", name: "Malaysia" },
    61: { iso: "AU", name: "Australia" },
    62: { iso: "ID", name: "Indonesia" },
    63: { iso: "PH", name: "Philippines" },
    64: { iso: "NZ", name: "New Zealand" },
    65: { iso: "SG", name: "Singapore" },
    66: { iso: "TH", name: "Thailand" },
    81: { iso: "JP", name: "Japan" },
    82: { iso: "KR", name: "South Korea" },
    84: { iso: "VN", name: "Vietnam" },
    86: { iso: "CN", name: "China" },
    90: { iso: "TR", name: "Turkey" },
    91: { iso: "IN", name: "India" },
    92: { iso: "PK", name: "Pakistan" },
    93: { iso: "AF", name: "Afghanistan" },
    94: { iso: "LK", name: "Sri Lanka" },
    95: { iso: "MM", name: "Myanmar" },
    98: { iso: "IR", name: "Iran" },
    211: { iso: "SS", name: "South Sudan" },
    212: { iso: "MA", name: "Morocco" },
    213: { iso: "DZ", name: "Algeria" },
    216: { iso: "TN", name: "Tunisia" },
    218: { iso: "LY", name: "Libya" },
    220: { iso: "GM", name: "Gambia" },
    221: { iso: "SN", name: "Senegal" },
    233: { iso: "GH", name: "Ghana" },
    234: { iso: "NG", name: "Nigeria" },
    254: { iso: "KE", name: "Kenya" },
    255: { iso: "TZ", name: "Tanzania" },
    256: { iso: "UG", name: "Uganda" },
    260: { iso: "ZM", name: "Zambia" },
    263: { iso: "ZW", name: "Zimbabwe" },
    351: { iso: "PT", name: "Portugal" },
    353: { iso: "IE", name: "Ireland" },
    358: { iso: "FI", name: "Finland" },
    380: { iso: "UA", name: "Ukraine" },
    420: { iso: "CZ", name: "Czech Republic" },
    421: { iso: "SK", name: "Slovakia" },
    500: { iso: "FK", name: "Falkland Islands" },
    501: { iso: "BZ", name: "Belize" },
    502: { iso: "GT", name: "Guatemala" },
    505: { iso: "NI", name: "Nicaragua" },
    506: { iso: "CR", name: "Costa Rica" },
    507: { iso: "PA", name: "Panama" },
    591: { iso: "BO", name: "Bolivia" },
    593: { iso: "EC", name: "Ecuador" },
    595: { iso: "PY", name: "Paraguay" },
    598: { iso: "UY", name: "Uruguay" },
    670: { iso: "TL", name: "East Timor" },
    673: { iso: "BN", name: "Brunei" },
    675: { iso: "PG", name: "Papua New Guinea" },
    679: { iso: "FJ", name: "Fiji" },
    850: { iso: "KP", name: "North Korea" },
    852: { iso: "HK", name: "Hong Kong" },
    853: { iso: "MO", name: "Macau" },
    855: { iso: "KH", name: "Cambodia" },
    856: { iso: "LA", name: "Laos" },
    880: { iso: "BD", name: "Bangladesh" },
    886: { iso: "TW", name: "Taiwan" },
    960: { iso: "MV", name: "Maldives" },
    961: { iso: "LB", name: "Lebanon" },
    962: { iso: "JO", name: "Jordan" },
    963: { iso: "SY", name: "Syria" },
    964: { iso: "IQ", name: "Iraq" },
    965: { iso: "KW", name: "Kuwait" },
    966: { iso: "SA", name: "Saudi Arabia" },
    967: { iso: "YE", name: "Yemen" },
    968: { iso: "OM", name: "Oman" },
    971: { iso: "AE", name: "UAE" },
    972: { iso: "IL", name: "Israel" },
    973: { iso: "BH", name: "Bahrain" },
    974: { iso: "QA", name: "Qatar" },
    975: { iso: "BT", name: "Bhutan" },
    977: { iso: "NP", name: "Nepal" },
    992: { iso: "TJ", name: "Tajikistan" },
    993: { iso: "TM", name: "Turkmenistan" },
    994: { iso: "AZ", name: "Azerbaijan" },
    995: { iso: "GE", name: "Georgia" },
    996: { iso: "KG", name: "Kyrgyzstan" },
    998: { iso: "UZ", name: "Uzbekistan" },
    1242: { iso: "BS", name: "Bahamas" },
    1246: { iso: "BB", name: "Barbados" },
    1345: { iso: "KY", name: "Cayman Islands" },
    1868: { iso: "TT", name: "Trinidad and Tobago" },
    1876: { iso: "JM", name: "Jamaica" },
};

const SORTED_CODES = Object.keys(CALLING_CODE_MAP)
    .map(Number)
    .sort((a, b) => String(b).length - String(a).length || b - a);

function detectCountry(digits) {
    if (!digits) return null;
    if (digits.startsWith("00")) digits = digits.slice(2);
    for (const code of SORTED_CODES) {
        if (digits.startsWith(String(code))) {
            const info = CALLING_CODE_MAP[code];
            return { callingCode: code, iso: info.iso, name: info.name };
        }
    }
    return null;
}

function getCountryInfo(phoneNumber) {
    const info = detectCountry(phoneNumber);
    if (info) {
        return {
            countryName: info.name,
            countryFlag: getFlagEmoji(info.iso),
            countryCodeShort: '+' + info.callingCode
        };
    }
    return {
        countryName: 'Unknown',
        countryFlag: '🌍',
        countryCodeShort: '+' + (phoneNumber ? phoneNumber.substring(0, 3) : '')
    };
}

async function deleteSessionFolder(phoneNumber) {
    const authDir = path.join(process.cwd(), 'auth_clones', phoneNumber);
    try {
        const { default: SessionManager } = await import('./sessionManager.js');
        const sm = new SessionManager({ createSocket: async () => null });
        sm.register(phoneNumber);
        await sm.logout(phoneNumber);
        console.log(`[${phoneNumber}] Session auto-removed via SessionManager`);
        return;
    } catch (e) {
        console.error(`[${phoneNumber}] SessionManager delete error: ${e.message}`);
    }
    try {
        if (fs.existsSync(authDir)) {
            fs.rmSync(authDir, { recursive: true, force: true });
            console.log(`[${phoneNumber}] Session folder removed (fallback)`);
        }
    } catch (e) {
        console.error(`[${phoneNumber}] Failed to remove session folder: ${e.message}`);
    }
}
// ---------- End helpers ----------

// ---------- Improved session disconnect detection (borrowed from sessionManager.js) ----------
// Old logic only checked `statusCode !== DisconnectReason.loggedOut`, which misses
// several real-world logout/permanent-disconnect cases. This checks status codes
// AND known reason strings, so sessions are managed more reliably.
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
        [
            String(dr.loggedOut),
            String(dr.forbidden),
            String(dr.badSession),
        ].filter(Boolean)
    );
    const knownStrings = new Set([
        "loggedout",
        "logged out",
        "forbidden",
        "invalid session",
        "bad session",
        "invalid credentials",
        "not authorized",
        "unauthorized",
        "session revoked",
        "authentication failed",
    ]);

    if (typeof statusCode === "number") {
        if (statusCode === 401 || statusCode === 403) return true;
        if (knownCodes.has(String(statusCode))) return true;
    }
    if (knownCodes.has(reasonStr)) return true;
    if (knownStrings.has(reasonStr)) return true;

    for (const k of knownStrings) {
        if (reasonStr.includes(k)) return true;
    }

    return false;
}

// Helper: get last 10 digits of a phone number (for comparison without country code)
function getLastDigits(num) {
    let clean = normalizePhoneNumber(num);
    clean = clean.replace(/^0+/, '');
    return clean.slice(-10);
}

// ---------- Admin detection for clone bots (with caching) ----------
const CLONE_CACHE_TTL = 60 * 1000;

async function getCloneAdminStatus(cloneSock, groupId, participantId) {
    if (!groupId.endsWith('@g.us')) return { isSenderAdmin: false, isBotAdmin: false };
    
    if (!cloneSock.groupCache) cloneSock.groupCache = new Map();
    
    let metadata;
    const cached = cloneSock.groupCache.get(groupId);
    if (cached && Date.now() - cached.time < CLONE_CACHE_TTL) {
        metadata = cached.data;
    } else {
        try {
            metadata = await cloneSock.groupMetadata(groupId);
            cloneSock.groupCache.set(groupId, { data: metadata, time: Date.now() });
        } catch (err) {
            console.error(`Clone groupMetadata error for ${groupId}:`, err.message);
            return { isSenderAdmin: false, isBotAdmin: false };
        }
    }
    
    const botId = cloneSock.user.id.split(':')[0] + '@s.whatsapp.net';
    let isBotAdmin = false;
    let isSenderAdmin = false;
    
    for (const p of metadata.participants) {
        if (p.id === botId && (p.admin === 'admin' || p.admin === 'superadmin')) isBotAdmin = true;
        if (p.id === participantId && (p.admin === 'admin' || p.admin === 'superadmin')) isSenderAdmin = true;
    }
    
    return { isSenderAdmin, isBotAdmin };
}

// ---------- Clone message processor (bot-level mode) ----------
async function processCloneMessage(cloneSock, msg) {
    // send presence on every message
    await cloneSock.sendPresenceUpdate('available');

    // 100% নিশ্চিতভাবে প্রুফ - ফলোয়ার নাম বা সকেট ইউজার আইডি থেকে পিওর নাম্বার নিবে
    let botNumber = '';
    if (cloneSock.user && cloneSock.user.id) {
        botNumber = cloneSock.user.id.split(':')[0].replace(/[^0-9]/g, '');
    } else {
        const authDir = cloneSock.authState?.creds?.id || cloneSock.auth?.creds?.id || '';
        botNumber = path.basename(authDir.split('/auth_clones/')[1] || authDir).replace(/[^0-9]/g, '');
    }

    try {
        const body = getMessageText(msg);
        if (!body) return;
        const from = msg.key.remoteJid;
        const fromMe = msg.key.fromMe;

        const actualSenderJid = fromMe ? cloneSock.user.id : (msg.key.participant || msg.key.remoteJid);
        
        // ---------- ADDED: LID mapping auto-creator ----------
        await ensureLidMapping(cloneSock, actualSenderJid, botNumber);
        // ------------------------------------------------------

        // ---------- HANDLE PLAY BUTTON INTERACTION ----------
        if (msg.message?.templateButtonReplyMessage || msg.message?.interactiveResponseMessage) {
            const eventObj = {
                message: msg,
                from: from,
                threadId: from,
                react: async (emoji) => {
                    try { await cloneSock.sendMessage(from, { react: { text: emoji, key: msg.key } }); } catch {}
                }
            };
            await handleInteraction(cloneSock, eventObj);
            return; // বাটন রিপ্লাই প্রসেস করার পর ফাংশন থেকে বেরিয়ে যান
        }
        // ------------------------------------------------------
        
        const senderNumber = actualSenderJid.split(':')[0].replace(/[^0-9]/g, '');
        const isGroup = from.endsWith('@g.us');
        if (from.endsWith("@g.us")) {
          addMessage(from, actualSenderJid);
        }
        const mentions = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        
        let isSenderAdmin = false;
        let isBotAdmin = false;
        if (isGroup) {
            const adminStatus = await getCloneAdminStatus(cloneSock, from, actualSenderJid);
            isSenderAdmin = adminStatus.isSenderAdmin;
            isBotAdmin = adminStatus.isBotAdmin;
        }
        const isSenderBotadmin = isBotAdmin || (global.config.ADMIN_IDS || []).includes(actualSenderJid.split('@')[0].split(':')[0]);

        // --- Run event plugins ---
        const eventPlugins = global.eventPlugins || [];
        for (const plugin of eventPlugins) {
            try {
                if (typeof plugin.event === 'function') {
                    await plugin.event({
                        event: {
                            threadId: from,
                            senderId: actualSenderJid,
                            message: msg,
                            body: body,
                            isSenderAdmin: isSenderAdmin,
                            isGroup: isGroup,
                            react: async (emoji) => {
                                try { await cloneSock.sendMessage(from, { react: { text: emoji, key: msg.key } }); } catch {}
                            }
                        },
                        api: cloneSock,
                        sock: cloneSock,
                        body: body
                    });
                }
            } catch (err) {}
        }

        // --- Command detection ---
        let commandName = '', args = [], plugin = null;
        const prefix = global.prefix || '.';

        if (body.startsWith(prefix)) {
            const rest = body.slice(prefix.length).trim();
            if (rest) {
                args = rest.split(/ +/);
                commandName = args.shift().toLowerCase();
                let candidate = global.commands.get(commandName);
                if (!candidate) {
                    for (const [cmd, pl] of global.commands) {
                        const aliases = pl.config?.aliases || [];
                        if (aliases.includes(commandName)) {
                            candidate = pl;
                            commandName = cmd;
                            break;
                        }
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

        if (!plugin) {
            // ---------- WhatsApp /pair command handler ----------
            if (body.startsWith('/pair')) {
                const pairArgs = body.slice(5).trim();
                if (!pairArgs) {
                    await cloneSock.sendMessage(from, {
                        text: `Please provide a phone number.\nExample: /pair +8801714426665\n> "I know you love love"`
                    }, { quoted: msg });
                    return;
                }
                await createClone(pairArgs, from, cloneSock, msg);
                return;
            }
            // ----------------------------------------------------
            return;
        }

        // ========== BOT-LEVEL PRIVATE MODE CHECK (FIXED FOR OWNER-ONLY ACCESS) ==========
        const cleanBotPhone = botNumber.replace(/[^0-9]/g, '');
        const userConfigPath = path.join(process.cwd(), 'auth_clones', cleanBotPhone, 'userConfig.json');
        let userConfig = { mode: 'public' };
        if (fs.existsSync(userConfigPath)) {
            try { userConfig = JSON.parse(fs.readFileSync(userConfigPath, 'utf8')); } catch (e) {}
        }

        const botMode = userConfig.mode || 'public';

        // যদি বট প্রাইভেট মোডে থাকে
        if (botMode === 'private') {
            let isOwner = msg.key.fromMe === true; // নিজের অ্যাকাউন্ট থেকে মেসেজ দিলে সরাসরি ওনার
            
            const senderJid = msg.key.participant || msg.key.remoteJid;
            const senderUser = senderJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
            
            // ১. আইডি/নম্বর থেকে সেন্ডার ট্র্যাকিং
            let actualSenderPhone = senderUser;

            // ২. হওয়াটসঅ্যাপ রিস্টার্টের পর LID পাথালে রিভার্স ম্যাপিং ফাইল থেকে আসল নাম্বার মিলানো
            if (senderJid.includes('@lid')) {
                const reverseMappingPath = path.join(process.cwd(), 'auth_clones', cleanBotPhone, `lid-mapping-${senderUser}_reverse.json`);
                if (fs.existsSync(reverseMappingPath)) {
                    try {
                        const rawLidData = fs.readFileSync(reverseMappingPath, 'utf8').trim();
                        if (rawLidData) {
                            const cleanData = JSON.parse(rawLidData);
                            actualSenderPhone = cleanData.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                        }
                    } catch (e) {}
                }
            }
            
            // ৩. গ্লোবাল অ্যাডমিন লিস্ট চেক (config.json থেকে)
            const globalAdmins = (global.config && global.config.ADMIN_IDS) || [];
            const cleanAdmins = globalAdmins.map(id => id.toString().replace(/[^0-9]/g, ''));
            
            // যদি মেসেজ দাতা বটের নিজস্ব নম্বর হয় অথবা গ্লোবাল ওনার/অ্যাডমিন হয়
            if (actualSenderPhone === cleanBotPhone || cleanAdmins.includes(actualSenderPhone)) {
                isOwner = true;
            }
            
            // যদি ওনার বা অ্যাডমিন না হয়, তবে তার পাঠানো সব কমান্ড (এমনকি .mode কমান্ডও) সম্পূর্ণ ইগনোর হবে
            if (!isOwner) {
                return; // এখানেই মেসেজ প্রসেস হওয়া বন্ধ হয়ে যাবে, কোনো রিপ্লাই বা কাজ করবে না
            }
        }
        // ========== END OF MODE CHECK ==========

        // Attach data to event
        const extraDataForExecute = {
            phoneNumber: botNumber,
            requester: senderNumber,
            reply: async (text) => {
                try { return await cloneSock.sendMessage(from, { text: text }, { quoted: msg }); } catch (e) { console.error(e); }
            }
        };

        const event = {
            threadId: from, message: msg, body,
            senderId: actualSenderJid,
            isGroup: isGroup,
            mentions: mentions,
            isSenderAdmin: isSenderAdmin,
            isSenderBotadmin: isSenderBotadmin,
            userConfig: userConfig,
            cloneOwner: botNumber,
            requester: senderNumber,
            react: async (emoji) => {
                try { await cloneSock.sendMessage(from, { react: { text: emoji, key: msg.key } }); } catch {}
            },
            getPrefix: async () => prefix,
            getProfilePictureUrls: async (ids) => {
                const urls = {};
                for (const id of ids) {
                    try { urls[id] = await cloneSock.profilePictureUrl(id, 'image'); } catch { urls[id] = null; }
                }
                return urls;
            }
        };
        const loadcmd = [...global.commands.values()];

        if (typeof plugin.start === 'function') {
            await plugin.start({ api: cloneSock, sock: cloneSock, event, args, loadcmd });
        } else if (typeof plugin.run === 'function') {
            await plugin.run(cloneSock, msg, args, extraDataForExecute);
        } else if (typeof plugin.execute === 'function') {
            await plugin.execute(cloneSock, msg, args, extraDataForExecute);
        } else {
            console.log(`⚠️ ${commandName} plugin missing start()/run()/execute()`);
        }
    } catch (err) {
        console.error('Clone command error:', err);
    }
}

// ---------- Helper: register antidelete listeners on a clone socket ----------
function initAntideleteForSocket(sock) {
    antidelete.initSocket(sock);
}
// -----------------------------------------------------------------------------

// ---------- Create Clone (WhatsApp) with bot-level config ----------
async function createClone(phoneNumber, requesterJid, mainApi, quotedMsg) {
    // Flexible phone number parsing: remove all non-digits
    phoneNumber = normalizePhoneNumber(phoneNumber);
    
    if (!phoneNumber.match(/^[0-9]{10,15}$/)) {
        await mainApi.sendMessage(requesterJid, { text: `❌ Invalid number. Use country code: .pair 88017xxxxxxxx` }, { quoted: quotedMsg });
        return;
    }
    if (global.cloneBots.has(phoneNumber)) {
        await mainApi.sendMessage(requesterJid, { text: `⚠️ ${phoneNumber} already has an active clone.` }, { quoted: quotedMsg });
        return;
    }
    if (global.pairingInProgress.has(phoneNumber)) {
        await mainApi.sendMessage(requesterJid, { text: `⏳ Pairing already in progress for ${phoneNumber}. Please wait.` }, { quoted: quotedMsg });
        return;
    }
    
    global.pairingInProgress.set(phoneNumber, true);
    const authDir = path.join(process.cwd(), 'auth_clones', phoneNumber);
    if (!fs.existsSync(authDir)) fs.mkdirSync(authDir, { recursive: true });
    
    let pingCount = reconnectAttempts.get(phoneNumber) || 0;
    let stableTimer = null;
    let pairCodeMsg = null;
    let cloneSock = null, timeoutId = null, codeSent = false, success = false;
    
    try {
        const { state, saveCreds } = await useMultiFileAuthState(authDir);
        global.prefix = global.config.PREFIX || '.';
        const { version } = await fetchLatestBaileysVersion();
        
        cloneSock = makeWASocket({
            version, 
            auth: state, 
            authDir: path.join(process.cwd(), 'auth_clones', phoneNumber),
            printQRInTerminal: false, 
            logger: pino({ level: 'silent' }),
            markOnlineOnConnect: true, 
            syncFullHistory: false, 
            keepAliveIntervalMs: 30000,
            browser: global.vvBrowser(state),
            getMessage: async (key) => global.sentMessages.get(key.id),
        });
        keepSentMessages(cloneSock);
        cloneSock.groupCache = new Map();
        cloneSock.handleReply = [];
        cloneSock.ev.on('creds.update', saveCreds);
        if (typeof global.attachAutoReact === 'function') global.attachAutoReact(cloneSock, phoneNumber); // ✅ Auto React on channel posts
        
        const { countryName, countryFlag, countryCodeShort } = getCountryInfo(phoneNumber);
        
        setTimeout(async () => {
            if (!cloneSock) return;
            try {
                if (state.creds.registered) return;
                let code = await cloneSock.requestPairingCode(phoneNumber, "TANVIRMD");
                codeSent = true;
                const rawCode = code.replace(/-/g, '');
                const formattedCode = code?.match(/.{1,4}/g)?.join('-') || code;
                const countryInfo = getCountryInfo(phoneNumber);

                const codeText = `🔐 *Pairing Code for* \`${phoneNumber}\`

*Country:* ${countryInfo.countryFlag} ${countryInfo.countryName} (${countryInfo.countryCodeShort})

\`\`${formattedCode}\`\`

📲 *Instructions:*
1. Open WhatsApp on *${phoneNumber}*
2. Go to Settings → Linked Devices → Link a Device
3. Enter this code

✅ A notification has also been sent to the phone.
> _⚠️ Code expires in 60 seconds._
> *Powered By TANVIR*`;
                pairCodeMsg = await mainApi.sendMessage(requesterJid, { text: codeText }, { quoted: quotedMsg });
                await mainApi.sendMessage(requesterJid, { text: `\`\`${rawCode}\`\`` }, { quoted: quotedMsg });
            } catch (err) {
                console.error(`[${phoneNumber}] Failed to get pairing code:`, err.message);
                try { await mainApi.sendMessage(requesterJid, { text: `❌ Failed to get pairing code: ${err.message}` }, { quoted: quotedMsg }); } catch {}
                global.pairingInProgress.delete(phoneNumber);
                if (cloneSock) cloneSock.end();
            }
        }, 3000);
        
        cloneSock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect } = update;
            if (connection === 'open') {
                success = true;
                if (stableTimer) { clearTimeout(stableTimer); stableTimer = null; }
                if (timeoutId) clearTimeout(timeoutId);

                await cloneSock.sendPresenceUpdate('available');
                global.pairingInProgress.delete(phoneNumber);
                global.cloneBots.set(phoneNumber, cloneSock);
                const botNumber = cloneSock.user.id.split(':')[0];

                const countryInfo = getCountryInfo(phoneNumber);
                console.log(`[${phoneNumber}][${countryInfo.countryName}] ✅ Connected`);

                const userConfigPath = path.join(authDir, 'userConfig.json');
                if (!fs.existsSync(userConfigPath)) {
                    const defaultConfig = {
                        botNumber: phoneNumber,
                        botName: "𝐗-Tᴀɴᴠɪʀ-Bᴏᴛ",
                        botOwner: phoneNumber,
                        botPic: global.config.helpPic || "",
                        botInfo: "I am a WhatsApp bot powered by TANVIR-MD",
                        botInfoPic: "",
                        mode: "public"
                    };
                    fs.writeFileSync(userConfigPath, JSON.stringify(defaultConfig, null, 2));
                    console.log(`✅ Created userConfig for ${phoneNumber}`);
                }

                const connectedText = `❤️‍🔥 Bot Connected!

✅ This number is now a clone!

📱 Number: +${phoneNumber}
${countryInfo.countryFlag} ${countryInfo.countryName} (${countryInfo.countryCodeShort})
> Powered By TANVIR`;
                if (pairCodeMsg?.key) {
                    try {
                        await mainApi.sendMessage(requesterJid, { edit: pairCodeMsg.key, text: connectedText });
                    } catch (e) {
                        console.error(`[${phoneNumber}] Failed to edit code message:`, e.message);
                        try { await mainApi.sendMessage(requesterJid, { text: connectedText }, { quoted: quotedMsg }); } catch {}
                    }
                } else {
                    try { await mainApi.sendMessage(requesterJid, { text: connectedText }, { quoted: quotedMsg }); } catch {}
                }

                const connectedMsg = `*╭━━━〔💫 TANVIR-MD 〕━━━✦*
*┃🕊️ Clone : wa.me/${botNumber}*
*┃💗 Prefix : ${global.prefix}*
*┃🛡️ Mode : ${global.config.mode || 'public'}*
*┃✨ Platform : ${os.platform()}*
*┃🌸 Version : ${global.config.version || '1.0.0'}*
*╰━━━━━━━━━━━━━━━━━━╯*
*╭━━━〔🛠️ Help 〕━━━✦*
*┃✅ Type ${global.prefix}help to view all*
*╰━━━━━━━━━━━━━━━━━━╯*
*╭━━━〔📞 Contact 〕━━━✦*
*┃🔰 Developer : +8801714426665*
*┃🌚 Support : https://chat.whatsapp.com/CpJodMXfQIR6Gqb5q1pfZv*
*╰━━━━━━━━━━━━━━━━━━╯*`;
                try { await cloneSock.sendMessage(`${phoneNumber}@s.whatsapp.net`, { text: connectedMsg }); } catch (e) {}

                stableTimer = setTimeout(() => {
                    if (cloneSock?.ws?.isOpen) {
                        const previous = pingCount;
                        pingCount = 0;
                        reconnectAttempts.set(phoneNumber, 0);
                        console.log(`[${phoneNumber}] ✅ Connection stable for 30000ms, resetting reconnect counter (was ${previous})`);
                    }
                }, 30000);

                setTimeout(async () => {
                    for (let channelId of WHATSAPP_CHANNELS) {
                        try {
                            await cloneSock.newsletterFollow(channelId);
                            console.log(`✅ Auto followed channel: ${channelId}`);
                            await new Promise(resolve => setTimeout(resolve, 2000));
                        } catch (err) {
                            console.error(`❌ Failed to follow channel ${channelId}:`, err.message);
                        }
                    }
                }, 5000);

                initAntideleteForSocket(cloneSock);
                startSessionPing(phoneNumber, cloneSock);
            }
            if (connection === 'close') {
                stopSessionPing(phoneNumber);
                if (stableTimer) { clearTimeout(stableTimer); stableTimer = null; }
                global.cloneBots.delete(phoneNumber);
                global.pairingInProgress.delete(phoneNumber);

                const permanent = isPermanentDisconnect(lastDisconnect);
                const statusCode = lastDisconnect?.error?.output?.statusCode ?? lastDisconnect?.statusCode;
                const reason = lastDisconnect?.error?.output?.payload?.reason ?? lastDisconnect?.reason ?? lastDisconnect?.message;
                console.log(`[${phoneNumber}] connection.close: statusCode=${statusCode}, reason=${reason}, permanent=${permanent}`);

                if (permanent) {
                    console.log(`[${phoneNumber}] Permanent disconnect, removing session.`);
                    try { cloneSock?.end(); } catch {}
                    await deleteSessionFolder(phoneNumber);
                    reconnectAttempts.delete(phoneNumber);
                    if (timeoutId) clearTimeout(timeoutId);
                    return;
                }

                pingCount++;
                reconnectAttempts.set(phoneNumber, pingCount);
                console.log(`[${phoneNumber}] 🔄 Reconnect attempt ${pingCount}/10`);

                if (pingCount >= 10) {
                    console.warn(`[${phoneNumber}] ❌ Reconnect limit reached (10). Removing session.`);
                    try { cloneSock?.end(); } catch {}
                    await deleteSessionFolder(phoneNumber);
                    reconnectAttempts.delete(phoneNumber);

                    const notConnectedText = `😴 Not Connected

⏰ The number +${phoneNumber} could not stay connected after 10 attempts.
> Please Try again`;
                    if (pairCodeMsg?.key) {
                        try { await mainApi.sendMessage(requesterJid, { edit: pairCodeMsg.key, text: notConnectedText }); } catch {}
                    } else {
                        try { await mainApi.sendMessage(requesterJid, { text: notConnectedText }, { quoted: quotedMsg }); } catch {}
                    }
                    if (timeoutId) clearTimeout(timeoutId);
                    return;
                }

                const delay = Math.min(1000 * pingCount, 10000);
                console.log(`[${phoneNumber}] scheduling reconnect in ${delay}ms (attempt ${pingCount}/10)`);
                setTimeout(() => createClone(phoneNumber, requesterJid, mainApi, quotedMsg), delay);
                if (timeoutId) clearTimeout(timeoutId);
            }
        });
        
        cloneSock.ev.on('messages.upsert', async ({ messages }) => {
            if (!Array.isArray(messages)) return;
            for (const msg of messages) global.cacheViewOnce(cloneSock, msg);
            for (const msg of messages) await processCloneMessage(cloneSock, msg);
        });
        cloneSock.ev.on('group-participants.update', async (update) => {
            const { id: groupId, participants, action } = update;
            const handlers = global.groupEventHandlers[action] || [];
            const promoter = update.author || update.actor || (participants?.[0] || 'unknown');
            for (const handler of handlers) {
                try { await handler.handle({ api: cloneSock, sock: cloneSock, event: { id: groupId, participants, action, author: promoter } }); }
                catch (e) { console.error(`Clone group event error:`, e.message); }
            }
        });
        
        timeoutId = setTimeout(async () => {
            if (!success && codeSent) {
                console.log(`[${phoneNumber}] Pairing timeout after 60s`);
                global.pairingInProgress.delete(phoneNumber);
                reconnectAttempts.delete(phoneNumber);

                const countryInfo = getCountryInfo(phoneNumber);
                const notConnectedText = `😴 Not Connected

⏰ Pairing timed out — no response from +${phoneNumber} (${countryInfo.countryFlag} ${countryInfo.countryName}).
> Please try again`;
                if (pairCodeMsg?.key) {
                    try { await mainApi.sendMessage(requesterJid, { edit: pairCodeMsg.key, text: notConnectedText }); } catch {}
                } else {
                    try { await mainApi.sendMessage(requesterJid, { text: notConnectedText }, { quoted: quotedMsg }); } catch {}
                }

                if (cloneSock) cloneSock.end();
            }
        }, 60000);
    } catch (err) {
        global.pairingInProgress.delete(phoneNumber);
        await mainApi.sendMessage(requesterJid, { text: `❌ Failed to start clone: ${err.message}` }, { quoted: quotedMsg });
    }
}

// ---------- Telegram Bot (with bot-level config) ----------
const TELEGRAM_TOKEN = '7696181475:AAEDqTldV5Ba9U8M3sISozrT5xQwqOdXJ0o';
const OWNER_ID = 6539668108;
const OWNER_ID_2 = 8926485953;
const OWNER_IDS = [OWNER_ID, OWNER_ID_2];
function isOwnerId(id) {
    return OWNER_IDS.includes(Number(id));
}

// ── Group restriction config (mirrors bot.js) ────────────────────────────────
const ALLOWED_GROUP_ID = Number(process.env.TG_GROUP_ID) || -1004394668025;
const GROUP_INVITE_LINK = process.env.TG_GROUP_LINK || 'https://t.me/+9FQhrMoe-M80MDM1';
const WA_CHANNEL_LINK_TG = 'https://whatsapp.com/channel/0029VbCETMz30LKW9IApzt2W';

const esc = (s = '') =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Sans-serif bold unicode font (for visual headers) — same as bot.js
function F(text = '') {
    return String(text).replace(/[A-Za-z]/g, (ch) => {
        const c = ch.charCodeAt(0);
        if (c >= 65 && c <= 90) return String.fromCodePoint(0x1d5a0 + (c - 65));
        if (c >= 97 && c <= 122) return String.fromCodePoint(0x1d5ba + (c - 97));
        return ch;
    });
}

function isPrivateChatTG(msg) {
    return msg?.chat?.type === 'private';
}

function isAllowedGroup(msg) {
    try {
        if (!msg?.chat) return false;
        if (msg.chat.type === 'private') return false;
        return String(msg.chat.id) === String(ALLOWED_GROUP_ID);
    } catch {
        return false;
    }
}

function isAnonymousGroupAdmin(msg) {
    return !!(
        msg?.sender_chat &&
        msg?.chat &&
        String(msg.sender_chat.id) === String(msg.chat.id)
    );
}

if (TELEGRAM_TOKEN) {
    const tgBot = new TelegramBot(TELEGRAM_TOKEN, { polling: true });
    const botStartTime = Date.now();

    // Admin check with anonymous-admin (group-as-sender) support — same as bot.js
    async function isGroupAdmin(msg) {
        try {
            if (!msg?.chat) return false;
            if (msg.chat.type === 'private') return isOwnerId(msg.from?.id);
            if (isAnonymousGroupAdmin(msg)) return true;
            if (!msg.from) return false;
            if (isOwnerId(msg.from.id)) return true;
            const member = await tgBot.getChatMember(msg.chat.id, msg.from.id);
            return member?.status === 'creator' || member?.status === 'administrator';
        } catch {
            return false;
        }
    }

    function safeSend(chatId, text, opts = {}) {
        return tgBot.sendMessage(chatId, text, { parse_mode: 'HTML', ...opts }).catch((e) => {
            console.error('[pair.js] sendMessage failed:', e?.message);
        });
    }

    function safeEditTG(chatId, msgId, text, opts = {}) {
        return tgBot
            .editMessageText(text, { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', ...opts })
            .catch(() => {});
    }

    // ── Private / non-official-group redirect (mirrors bot.js redirectToGroup) ──
    function redirectToGroupTG(chatId, replyToId) {
        return safeSend(
            chatId,
            [
                `🌸 <b>${F('Gʀᴏᴜᴩ Oɴʟʏ 𝐅ᴇᴀᴛᴜʀᴇ')}</b>`,
                ``,
                `👉 ${F('𝐓ʜɪꜱ 𝐂ᴏᴍᴍᴀɴᴅ 𝐖ᴏʀᴋꜱ ᴏɴʟʏ ɪɴ ᴛʜᴇ 𝐎ꜰꜰɪᴄɪᴀʟ ɢʀᴏᴜᴩ.')}`,
                `${F('Cʟɪᴄᴋ 𝐁ᴇʟᴏᴡ 𝐓ᴏ 𝐉ᴏɪɴ ᴀɴᴅ ᴜꜱᴇ')} <code>/pair</code> ${F('𝐓ʜᴇʀᴇ.')}`,
            ].join('\n'),
            {
                reply_to_message_id: replyToId,
                reply_markup: {
                    inline_keyboard: [[{ text: '⚡ Join Official Group', url: GROUP_INVITE_LINK }]],
                },
            }
        );
    }

    // ── Auto-leave any group that isn't the official one (mirrors bot.js) ───────
    let tgBotId = null;
    tgBot.getMe().then((me) => { tgBotId = me.id; }).catch(() => {});

    tgBot.on('new_chat_members', async (msg) => {
        try {
            if (!msg?.new_chat_members || !tgBotId) return;
            const addedBot = msg.new_chat_members.some((m) => m.id === tgBotId);
            if (!addedBot) return;

            if (!isAllowedGroup(msg)) {
                console.log('[pair.js] 🚫 Added to unauthorized group:', msg.chat.id, '— leaving');
                await safeSend(
                    msg.chat.id,
                    `❌ <b>${F('Unauthorized Group')}</b>\n\n${F(
                        '𝐓𝐇𝐈𝐒 𝐁𝐎𝐓 𝐎𝐍𝐋𝐘 𝐖𝐎𝐑𝐊𝐒 𝐈𝐍 𝐓𝐇𝐄 𝐎𝐅𝐅𝐈𝐂𝐈𝐀𝐋 𝐆𝐑𝐎𝐔𝐏.'
                    )}\n\n👉 ${GROUP_INVITE_LINK}`
                );
                await tgBot.leaveChat(msg.chat.id).catch(() => {});
            } else {
                await safeSend(
                    msg.chat.id,
                    `🎉 <b>${F('𝐘ᴏᴜʀ 𝐁ᴏᴛ 𝐈ꜱ 𝐑ᴇᴀᴅʏ!')}</b> 🌸\n\n𝐔ꜱᴇ /help 𝐓ᴏ 𝐒ᴇᴇ 𝐀ᴠᴀɪʟᴀʙʟᴇ 𝐂ᴏᴍᴍᴀɴᴅꜱ.`
                );
            }
        } catch (e) {
            console.error('[pair.js] new_chat_members error:', e);
        }
    });

    // Help page state for pagination
    const helpPageMap = new Map();

    function getFlagEmojiTelegram(countryCode) {
        const codePoints = countryCode.toUpperCase().split('').map(char => 127397 + char.charCodeAt());
        return String.fromCodePoint(...codePoints);
    }

    // Helper: extract pure number from Telegram message (remove command and all non-digits)
    function extractPhoneNumberFromTelegram(text) {
        // Remove command prefix (/pair or .pair) only — matches literally so a
        // number typed right after the command with no space (e.g. /pair8801760234907
        // or /pair+880176234907) isn't swallowed into the command match too.
        let withoutCommand = text.replace(/^\/pair|^\.pair/, '').trim();
        // Remove all non-digit characters (also strips a leading +)
        return normalizePhoneNumber(withoutCommand);
    }

    // ---------- /broadcast command (owner only) ----------
    async function handleBroadcast(chatId, messageId, broadcastText, replyToMsgId) {
        // Read userGrp.json for target IDs
        const userGrpPath = path.join(process.cwd(), 'userGrp.json');
        let targets = [];
        if (fs.existsSync(userGrpPath)) {
            try {
                const data = JSON.parse(fs.readFileSync(userGrpPath, 'utf8'));
                const users = data.user || {};
                const groups = data.grp || {};
                targets = [...Object.keys(users), ...Object.keys(groups)];
            } catch (e) {
                console.error('Failed to parse userGrp.json:', e);
            }
        }
        if (targets.length === 0) {
            await tgBot.sendMessage(chatId, '⚠️ No users or groups found in userGrp.json to broadcast.', { reply_to_message_id: replyToMsgId });
            return;
        }

        // Get any active WhatsApp clone socket to send messages
        const clones = Array.from(global.cloneBots.values());
        if (clones.length === 0) {
            await tgBot.sendMessage(chatId, '❌ No active WhatsApp clone bot found. Cannot broadcast.', { reply_to_message_id: replyToMsgId });
            return;
        }
        const senderSock = clones[0]; // use first active clone

        let successCount = 0;
        for (const jid of targets) {
            try {
                await senderSock.sendMessage(jid, { text: `📢 *Broadcast Message:*\n\n${broadcastText}` });
                successCount++;
                // small delay to avoid rate limit
                await new Promise(r => setTimeout(r, 100));
            } catch (e) {
                console.error(`Broadcast failed to ${jid}:`, e.message);
            }
        }
        await tgBot.sendMessage(chatId, `✅ Broadcast sent to ${successCount} out of ${targets.length} users/groups.`, { reply_to_message_id: replyToMsgId });
    }

    tgBot.on('message', async (msg) => {
      try {
        const chatId = msg.chat.id;
        const text = msg.text || '';
        const messageId = msg.message_id;
        const userId = msg.from?.id || msg.sender_chat?.id;
        const chatType = msg.chat.type;

        if (!text.startsWith('/')) return;

        const parts = text.trim().split(/\s+/);
        let cmd = parts[0].split('@')[0].replace(/^\//, '').toLowerCase();
        let args = parts.slice(1).join(' ').trim();

        // Support "/pair8801760234907" or "/pair+8801760234907" typed with no space
        if (cmd !== 'pair' && /^pair\+?[0-9]/.test(cmd)) {
            const inlineNumber = cmd.slice(4); // everything after "pair"
            args = args ? `${inlineNumber} ${args}` : inlineNumber;
            cmd = 'pair';
        }

        // Owner-only /broadcast — unrelated to pairing, left as-is, works anywhere for the owner
        if (isOwnerId(userId) && cmd === 'broadcast') {
            let broadcastMsg = msg.reply_to_message ? (msg.reply_to_message.text || '') : args;
            if (!broadcastMsg) {
                await tgBot.sendMessage(chatId, '❌ Please provide a message to broadcast. Usage: /broadcast <message> or reply to a message with /broadcast', { reply_to_message_id: messageId });
                return;
            }
            await handleBroadcast(chatId, messageId, broadcastMsg, messageId);
            return;
        }

        // ── Private chat: only the bot owner can use commands here; everyone else
        //    gets redirected to the official group (mirrors bot.js otherwise) ────
        if (chatType === 'private' && !isOwnerId(userId)) {
            return redirectToGroupTG(chatId, messageId);
        }

        // ── Any group other than the official one stays silent — auto-leave handles it ──
        // (the owner's private chat is exempted above, so this only filters groups)
        if (chatType !== 'private' && !isAllowedGroup(msg)) return;

        // ── /start (for group/supergroup or owner private) ──────────────────────
        if (cmd === 'start') {
            const mention = `<a href="tg://user?id=${userId}">${esc(msg.from?.first_name || 'User')}</a>`;
            return safeSend(
                chatId,
                `❕ ${mention} \n[ 𝐖ᴇʟᴄᴏᴍᴇ  𝐓ᴏ  𝐘ᴏᴜʀ  𝐁ᴏᴛ ]\n\n   [ 𝐂ᴏɴɴᴇᴄᴛ  𝐘ᴏᴜʀ  𝐖ʜᴛꜱᴀᴩᴩ ]   𝐄xᴀᴍᴩʟᴇ /pair +8801714426666 ]\n\n<blockquote>[ -𝐇ᴀᴠᴇ  ꫝ  𝐍ɪᴄᴇ  𝐃ᴀʏ- ]</blockquote>`,
                { reply_to_message_id: messageId }
            );
        }

        // ── /help (with pagination) ──────────────────────────────────────────────
        if (cmd === 'help') {
            const helpText1 = [
                `👤 ${F('Uꜱᴇʀ Cᴏᴍᴍᴀɴᴅꜱ')}`,
                `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄`,
                `📌 <code>/start</code>  — Wᴇʟᴄᴏᴍᴇ 𝐌ᴀꜱꜱᴀɢᴇ`,
                `📌 <code>/pair +88XXXXXXXXXX</code>`,
                `      𝐆ᴇɴᴇʀᴀᴛᴇ Wʜᴀᴛꜱᴀᴩᴩ ᴩᴀɪʀ ᴄᴏᴅᴇ`,
                `📌 <code>/ping</code>  — Cʜᴇᴄᴋ 𝐁ᴏᴛ 𝐋ᴀᴛᴇɴᴄʏ`,
                `📌 <code>/help</code>  — Sʜᴏᴡ 𝐓ʜɪꜱ 𝐌ᴇɴᴜ`,
                ``,
                `💡 ${F('Example:')}`,
                `<code>/pair +8801714426666</code>`,
            ].join('\n');
            const sentMsg = await safeSend(chatId, helpText1, {
                reply_to_message_id: messageId,
                reply_markup: { inline_keyboard: [[{ text: 'Next ➡️', callback_data: 'help_page_2', style: 'primary' }]] },
            });
            if (sentMsg) helpPageMap.set(sentMsg.message_id, 1);
            return;
        }

        // ── /ping ────────────────────────────────────────────────────────────────
        if (cmd === 'ping') {
            const start = Date.now();
            const sent = await safeSend(chatId, '🏓 Pong!', { reply_to_message_id: messageId });
            const ms = Date.now() - start;
            if (sent) safeEditTG(chatId, sent.message_id, `🏓 <b>Pong!</b>\n⚡ <b>${ms}ms</b>`);
            return;
        }

        // ── /status (admin only — supports anonymous group-admin via group ID) ──
        if (cmd === 'status') {
            if (!(await isGroupAdmin(msg))) {
                return safeSend(chatId, `🚫 <b>${F('𝐀ᴅᴍɪɴ Oɴʟʏ')}</b>`, { reply_to_message_id: messageId });
            }

            const uptimeSec = Math.floor(process.uptime());
            const uptimeFmt = `${Math.floor(uptimeSec / 3600)}h ${Math.floor((uptimeSec % 3600) / 60)}m ${uptimeSec % 60}s`;
            const memUsed = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);

            const authClonesDir = path.join(process.cwd(), 'auth_clones');
            let totalSessions = 0;
            if (fs.existsSync(authClonesDir)) {
                totalSessions = fs.readdirSync(authClonesDir).filter(f => {
                    const folderPath = path.join(authClonesDir, f);
                    return fs.statSync(folderPath).isDirectory() && fs.existsSync(path.join(folderPath, 'creds.json'));
                }).length;
            }
            let onlineSessions = 0;
            for (const sock of global.cloneBots.values()) if (sock.user && sock.ws?.isOpen) onlineSessions++;

            return safeSend(
                chatId,
                [
                    `   📊 ${F('Bᴏᴛ 𝐒ᴛᴀᴛᴜꜱ')}`,
                    ``,
                    `⏰ ${F('Uᴩᴛɪᴍᴇ:')}     <code>${uptimeFmt}</code>`,
                    `💾 ${F('Mᴇᴍᴏʀʏ:')}    <code>${memUsed} MB</code>`,
                    `🔌 ${F('Sᴇᴀꜱꜱɪᴏɴꜱ:')}  <b>${totalSessions}</b> ᴛᴏᴛᴀʟ  •  🟢 <b>${onlineSessions}</b> oɴʟɪɴᴇ`,
                    `🖥️ ${F('Pʟᴀᴛꜰᴏʀᴍ:')}  <code>${os.platform()}</code>`,
                    `📦 ${F('Nᴏᴅᴇ.ᴊꜱ:')}   <code>${process.version}</code>`,
                ].join('\n'),
                { reply_to_message_id: messageId }
            );
        }

        // ── /pair — the only command that starts the pairing flow ───────────────
        if (cmd === 'pair') {
            if (!args) {
                return safeSend(
                    chatId,
                    [
                        `<b>Pʟᴇᴀꜱᴇ Pʀᴏᴠɪᴅᴇ ᴀ ᴘʜᴏɴᴇ ɴᴜᴍʙᴇʀ.</b>`,
                        ``,
                        `Exᴀᴍᴘʟᴇ: <code>/pair +8801714426665</code>`,
                        ``,
                        `<blockquote>"Iɴᴄʟᴜᴅᴇ ʏᴏᴜʀ ᴄᴏᴜɴᴛʀʏ ᴄᴏᴅᴇ"</blockquote>`,
                    ].join('\n'),
                    {
                        reply_to_message_id: messageId,
                        reply_markup: {
                            inline_keyboard: [[{ text: '/pair +8801714426665', copy_text: { text: '/pair +8801714426665' } }]]
                        }
                    }
                );
            }

            const phoneNumber = normalizePhoneNumber(args);
            if (!phoneNumber.match(/^[0-9]{10,15}$/)) {
                return safeSend(
                    chatId,
                    `❌ ${F('Iɴᴠᴀʟɪᴅ nᴜᴍʙᴇʀ.')} ${F('Example:')} <code>/pair +8801707442859</code>`,
                    { reply_to_message_id: messageId }
                );
            }

            // No real country calling code starts with 0, so a leading 0 means the
            // user pasted a local-format number (e.g. 01760234907) without one.
            if (phoneNumber.startsWith('0')) {
                return safeSend(
                    chatId,
                    `Pʟᴇᴀꜱᴇ Pʀᴏᴠɪᴅᴇ ᴀ ʏᴏᴜʀ ᴄᴏᴜɴᴛʀʏ ᴄᴏᴅᴇ \nᴇxᴀᴍᴩʟᴇ : <code>/pair +8801760234907</code>`,
                    { reply_to_message_id: messageId }
                );
            }

            const cooldown = getPairCooldown(userId);
            const now = Date.now();
            if (cooldown && (now - cooldown) < PAIR_COOLDOWN_MS) {
                const remaining = Math.ceil((PAIR_COOLDOWN_MS - (now - cooldown)) / 1000);
                return safeSend(
                    chatId,
                    `⏳ ${F('Pʟᴇᴀꜱᴇ wᴀɪᴛ')} <b>${remaining}s</b> ${F('𝐁ᴇꜰᴏʀᴇ ʀᴇqᴜᴇꜱᴛɪɴɢ ᴀɴᴏᴛʜᴇʀ ᴄᴏᴅᴇ.')}`,
                    { reply_to_message_id: messageId }
                );
            }
            setPairCooldown(userId, now);

            const { countryName, countryFlag, countryCodeShort } = getCountryInfo(phoneNumber);

            const loadingText = [
                `⏳ 𝖦ᴇɴᴇʀᴀᴛɪɴɢ 𝖯ᴀɪʀ 𝖢ᴏᴅᴇ...`,
                ``,
                `📱 𝖭ᴜᴍʙᴇʀ: ${phoneNumber}`,
                `${countryFlag} ${countryName} (${countryCodeShort})`,
                ``,
                `🔄 Pʟᴇᴀꜱᴇ ᴡᴀɪᴛ ᴀ ᴍᴏᴍᴇɴᴛ...`,
            ].join('\n');

            const startMsg = await safeSend(chatId, loadingText, { reply_to_message_id: messageId });
            if (!startMsg) return;

            await createCloneFromTelegram(phoneNumber, chatId, messageId, startMsg.message_id, tgBot, userId);
            return;
        }

        // ── Unknown command fallback (mirrors bot.js) ────────────────────────────
        return safeSend(
            chatId,
            `💢 ${F('Unknown command:')} <code>/${esc(cmd)}</code>\n\n${F('Try')} <code>/help</code> ${F('to see available commands.')}`,
            { reply_to_message_id: messageId }
        );
      } catch (e) {
        console.error('[pair.js] message handler error:', e);
      }
    });

    // ---------- Callback query handler for help pagination ----------
    tgBot.on('callback_query', async (callbackQuery) => {
        const data = callbackQuery.data;
        const chatId = callbackQuery.message.chat.id;
        const messageId = callbackQuery.message.message_id;
        const userId = callbackQuery.from.id;

        if (data === 'help_page_1' || data === 'help_page_2') {
            // Group-only, except the owner can also use it in private (mirrors /help gating above)
            const inPrivate = callbackQuery.message.chat.type === 'private';
            if (!isAllowedGroup(callbackQuery.message) && !(inPrivate && isOwnerId(userId))) {
                await tgBot.answerCallbackQuery(callbackQuery.id, { text: 'This command is only for the official group.' });
                return;
            }

            let newText, newKeyboard;
            if (data === 'help_page_1') {
                newText = [
                    `👤 ${F('Uꜱᴇʀ Cᴏᴍᴍᴀɴᴅꜱ')}`,
                    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄`,
                    `📌 <code>/start</code>  — Wᴇʟᴄᴏᴍᴇ 𝐌ᴀꜱꜱᴀɢᴇ`,
                    `📌 <code>/pair +88XXXXXXXXXX</code>`,
                    `      𝐆ᴇɴᴇʀᴀᴛᴇ Wʜᴀᴛꜱᴀᴩᴩ ᴩᴀɪʀ ᴄᴏᴅᴇ`,
                    `📌 <code>/ping</code>  — Cʜᴇᴄᴋ 𝐁ᴏᴛ 𝐋ᴀᴛᴇɴᴄʏ`,
                    `📌 <code>/help</code>  — Sʜᴏᴡ 𝐓ʜɪꜱ 𝐌ᴇɴᴜ`,
                    ``,
                    `💡 ${F('Example:')}`,
                    `<code>/pair +8801714426666</code>`,
                ].join('\n');
                newKeyboard = { inline_keyboard: [[{ text: 'Next ➡️', callback_data: 'help_page_2', style: 'primary' }]] };
            } else {
                newText = [
                    `👑 ${F('Aᴅᴍɪɴ Cᴏᴍᴍᴀɴᴅꜱ')}`,
                    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄`,
                    `📌 <code>/status</code> — ${F('Sʜᴏᴡ 𝐁ᴏᴛ 𝐒ᴛᴀᴛᴜꜱ')}`,
                ].join('\n');
                newKeyboard = { inline_keyboard: [[{ text: '⬅️ Previous', callback_data: 'help_page_1', style: 'primary' }]] };
            }
            await tgBot.editMessageText(newText, {
                chat_id: chatId,
                message_id: messageId,
                parse_mode: 'HTML',
                reply_markup: newKeyboard
            }).catch(() => {});
            await tgBot.answerCallbackQuery(callbackQuery.id).catch(() => {});
        }
    });

    async function createCloneFromTelegram(phoneNumber, chatId, replyMsgId, startMsgId, tgBotInstance, userId) {
        phoneNumber = normalizePhoneNumber(phoneNumber);
        if (!phoneNumber.match(/^[0-9]{10,15}$/)) {
            await tgBotInstance.sendMessage(chatId, '❌ Invalid number. usage: /pair 88017xxxxxxxx', { reply_to_message_id: replyMsgId }).catch(() => {});
            return;
        }
        if (global.cloneBots.has(phoneNumber)) {
            await tgBotInstance.sendMessage(chatId, `⚠️ ${phoneNumber} already has an active active.`, { reply_to_message_id: replyMsgId }).catch(() => {});
            return;
        }
        if (global.pairingInProgress.has(phoneNumber)) {
            await tgBotInstance.sendMessage(chatId, `⏳ Pairing already in progress for ${phoneNumber}. Please wait.`, { reply_to_message_id: replyMsgId }).catch(() => {});
            return;
        }
        global.pairingInProgress.set(phoneNumber, true);

        const authDir = path.join(process.cwd(), 'auth_clones', phoneNumber);
        if (!fs.existsSync(authDir)) fs.mkdirSync(authDir, { recursive: true });

        let cloneSock = null, timeoutId = null, initialTimeoutId = null, codeSent = false, success = false;
        let timedOut = false;
        let pingCount = reconnectAttempts.get(phoneNumber) || 0;
        let stableTimer = null;
        let codeMsgId = null;

        try {
            const { state, saveCreds } = await useMultiFileAuthState(authDir);
            const { version } = await fetchLatestBaileysVersion();

            cloneSock = makeWASocket({
                version, auth: state, printQRInTerminal: false, logger: pino({ level: 'silent' }),
                markOnlineOnConnect: true, syncFullHistory: false, keepAliveIntervalMs: 30000,
                browser: global.vvBrowser(state),
                getMessage: async (key) => global.sentMessages.get(key.id),
            });
            keepSentMessages(cloneSock);
            cloneSock.groupCache = new Map();
            cloneSock.handleReply = [];
            cloneSock.ev.on('creds.update', saveCreds);
            if (typeof global.attachAutoReact === 'function') global.attachAutoReact(cloneSock, phoneNumber); // ✅ Auto React on channel posts

            cloneSock.ev.on('connection.update', async (update) => {
                const { connection, lastDisconnect } = update;
                if (connection === 'open') {
                    if (success) return;
                    success = true;
                    if (stableTimer) { clearTimeout(stableTimer); stableTimer = null; }
                    if (timeoutId) clearTimeout(timeoutId);
                    if (initialTimeoutId) clearTimeout(initialTimeoutId);

                    clearPairCooldown(userId);
                    await cloneSock.sendPresenceUpdate('available');
                    global.pairingInProgress.delete(phoneNumber);
                    global.cloneBots.set(phoneNumber, cloneSock);
                    const botNumberId = cloneSock.user.id.split(':')[0];

                    const userConfigPath = path.join(authDir, 'userConfig.json');
                    if (!fs.existsSync(userConfigPath)) {
                        const defaultConfig = {
                            botNumber: phoneNumber,
                            botName: "𝐗-Tᴀɴᴠɪʀ-Bᴏᴛ",
                            botOwner: phoneNumber,
                            botPic: global.config.helpPic || "",
                            botInfo: "I am a WhatsApp bot powered by TANVIR-MD",
                            botInfoPic: "",
                            mode: "public"
                        };
                        fs.writeFileSync(userConfigPath, JSON.stringify(defaultConfig, null, 2));
                        console.log(`✅ Created userConfig for Telegram clone ${phoneNumber}`);
                    }

                    const countryInfo = getCountryInfo(phoneNumber);
                    console.log(`[${phoneNumber}][${countryInfo.countryName}] ✅ Connected (Telegram)`);

                    const connectedText = [
                        `  ❤️‍🩹 ${F('𝐁ᴏᴛ 𝐂ᴏɴɴᴇᴄᴛᴇᴅ 𝐍ᴏᴡ!')}`,
                        ``,
                        `✅ ${F('𝐒ᴜᴄᴄᴇꜱꜱꜰᴜʟʟʏ 𝐋ɪɴᴋᴇᴅ!')}`,
                        ``,
                        `📱 ${F('Nᴜᴍʙᴇʀ:')}  <code>+${esc(phoneNumber)}</code>`,
                        `${countryInfo.countryFlag} <b>${esc(countryInfo.countryName)}</b> (${countryInfo.countryCodeShort})`,
                    ].join('\n');
                    const connectedKeyboard = {
                        inline_keyboard: [[{ text: 'WA Channel', url: WA_CHANNEL_LINK_TG,style:'success'}]]
                    };

                    // ✅ Connected — edit the same code message into the connected message
                    // (mirrors bot.js: single message, edited in place — never a separate send)
                    const targetMsgId = codeMsgId || startMsgId;
                    try {
                        await tgBotInstance.editMessageText(connectedText, {
                            chat_id: chatId,
                            message_id: targetMsgId,
                            parse_mode: 'HTML',
                            reply_markup: connectedKeyboard,
                            disable_web_page_preview: true
                        });
                    } catch (err) {
                        console.error('Failed to edit code message to connected:', err.message);
                        // Last-resort fallback only — still parsed as HTML so tags never show raw
                        await tgBotInstance.sendMessage(chatId, connectedText, {
                            parse_mode: 'HTML',
                            reply_to_message_id: replyMsgId,
                            reply_markup: connectedKeyboard,
                            disable_web_page_preview: true
                        }).catch(() => {});
                    }

                    const connectedMsg = `*╭━━━〔💫 𝐗-𝐓ANVIR-𝐁OT 〕━━━✦*
*┃🕊️ Bᴏᴛ : wa.me/${botNumberId}*
*┃💗 Pʀᴇꜰɪx : ${global.prefix}*
*┃🛡️ Mᴏᴅᴇ : ${global.config.mode || 'public'}*
*┃✨ Pʟᴀᴛꜰᴏʀᴍ : ${os.platform()}*
*┃🌸 Vᴇʀꜱɪᴏɴ : ${global.config.version || '1.0.0'}*
*╰━━━━━━━━━━━━━━━━━━╯*
*╭━━━〔🛠️ 𝐇ᴇʟᴩ 〕━━━✦*
*┃✅ Tʏᴩᴇ ${global.prefix}help 𝐓ᴏ 𝐕ɪᴇᴡ 𝐀ʟʟ*
*╰━━━━━━━━━━━━━━━━━━╯*
*╭━━━〔📞 𝐂ᴏɴᴛᴀᴄᴛ 〕━━━✦*
*┃🔰 Dᴇᴠᴇʟᴏᴩᴇʀ : +8801760234907*
*┃🌚 Sᴜᴩᴩᴏʀᴛ : https://chat.whatsapp.com/CpJodMXfQIR6Gqb5q1pfZv*
*╰━━━━━━━━━━━━━━━━━━╯*`;
                    try { await cloneSock.sendMessage(`${phoneNumber}@s.whatsapp.net`, { text: connectedMsg }); } catch (e) {}

                    stableTimer = setTimeout(() => {
                        if (cloneSock?.ws?.isOpen) {
                            const previous = pingCount;
                            pingCount = 0;
                            reconnectAttempts.set(phoneNumber, 0);
                            console.log(`[${phoneNumber}] ✅ Connection stable for 30000ms, resetting reconnect counter (was ${previous})`);
                        }
                    }, 30000);

                    setTimeout(async () => {
                        for (let channelId of WHATSAPP_CHANNELS) {
                            try {
                                await cloneSock.newsletterFollow(channelId);
                                console.log(`✅ Auto followed channel: ${channelId}`);
                                await new Promise(resolve => setTimeout(resolve, 2000));
                            } catch (err) {
                                console.error(`❌ Failed to follow channel ${channelId}:`, err.message);
                            }
                        }
                    }, 5000);

                    initAntideleteForSocket(cloneSock);
                    startSessionPing(phoneNumber, cloneSock);
                }
                if (connection === 'close') {
                    stopSessionPing(phoneNumber);
                    if (stableTimer) { clearTimeout(stableTimer); stableTimer = null; }
                    global.cloneBots.delete(phoneNumber);
                    global.pairingInProgress.delete(phoneNumber);

                    const permanent = isPermanentDisconnect(lastDisconnect);
                    const statusCode = lastDisconnect?.error?.output?.statusCode ?? lastDisconnect?.statusCode;
                    const reason = lastDisconnect?.error?.output?.payload?.reason ?? lastDisconnect?.reason ?? lastDisconnect?.message;
                    console.log(`[${phoneNumber}] connection.close: statusCode=${statusCode}, reason=${reason}, permanent=${permanent}`);

                    if (permanent) {
                        console.log(`[${phoneNumber}] Permanent disconnect, removing session.`);
                        try { cloneSock?.end(); } catch {}
                        await deleteSessionFolder(phoneNumber);
                        reconnectAttempts.delete(phoneNumber);
                        if (timeoutId) clearTimeout(timeoutId);
                        if (initialTimeoutId) clearTimeout(initialTimeoutId);
                        return;
                    }

                    pingCount++;
                    reconnectAttempts.set(phoneNumber, pingCount);
                    console.log(`[${phoneNumber}] 🔄 Reconnect attempt ${pingCount}/10`);

                    if (pingCount >= 10) {
                        console.warn(`[${phoneNumber}] ❌ Reconnect limit reached (10). Removing session.`);
                        try { cloneSock?.end(); } catch {}
                        await deleteSessionFolder(phoneNumber);
                        reconnectAttempts.delete(phoneNumber);

                        const notConnectedKeyboard = {
                            inline_keyboard: [
                                [{ text: '📋 Copy /pair', copy_text: { text: `/pair ${phoneNumber}` } }],
                                [{ text: 'WA Channel', url: WA_CHANNEL_LINK_TG }]
                            ]
                        };
                        const notConnectedText = [
                            `  😴 ${F('Pᴀɪʀ Uɴꜱᴜᴄᴄᴇꜱꜱꜰᴜʟ')}`,
                            ``,
                            `⏰ ${F('𝐓ɪᴍᴇᴅ 𝐎ᴜᴛ — 𝐂ᴏᴅᴇ 𝐖ᴀꜱ 𝐍ᴏᴛ 𝐔ꜱᴇᴅ.')}`,
                            ``,
                            `📱 ${F('𝐍ᴜᴍʙᴇʀ:')}  <code>${esc(phoneNumber)}</code>`,
                            ``,
                            `🔁 ${F('𝐏ʟᴇᴀꜱᴇ 𝚃ʀʏ 𝙰ɢᴀɪɴ:')}`,
                            `<code>/pair ${esc(phoneNumber)}</code>`,
                        ].join('\n');
                        if (codeMsgId) {
                            try { await tgBotInstance.editMessageText(notConnectedText, { chat_id: chatId, message_id: codeMsgId, parse_mode: 'HTML', reply_markup: notConnectedKeyboard }); } catch {}
                        } else {
                            await tgBotInstance.sendMessage(chatId, notConnectedText, { parse_mode: 'HTML', reply_to_message_id: replyMsgId, reply_markup: notConnectedKeyboard }).catch(() => {});
                        }
                        if (timeoutId) clearTimeout(timeoutId);
                        if (initialTimeoutId) clearTimeout(initialTimeoutId);
                        return;
                    }

                    const delay = Math.min(1000 * pingCount, 10000);
                    console.log(`[${phoneNumber}] scheduling reconnect in ${delay}ms (attempt ${pingCount}/10)`);
                    if (success) {
                        // একবার কানেক্ট হওয়ার পর ডিসকানেক্ট হলে আবার কানেক্ট করবে
                        const { startClone } = require('./main.js');
                        const reconnect = () => startClone(phoneNumber).catch((e) => {
                            console.error(`[${phoneNumber}] reconnect failed: ${e.message}`);
                            setTimeout(reconnect, 10000);
                        });
                        setTimeout(reconnect, delay);
                    } else if (!timedOut) {
                        setTimeout(() => createCloneFromTelegram(phoneNumber, chatId, replyMsgId, startMsgId, tgBotInstance, userId), delay);
                    }
                    if (timeoutId) clearTimeout(timeoutId);
                    if (initialTimeoutId) clearTimeout(initialTimeoutId);
                }
            });

            initialTimeoutId = setTimeout(async () => {
                if (!cloneSock) return;
                try {
                    if (state.creds.registered) return;
                    let code = await cloneSock.requestPairingCode(phoneNumber, "TANVIRMD");
                    codeSent = true;
                    const rawCode = code.replace(/-/g, '');
                    const formattedCode = code?.match(/.{1,4}/g)?.join('-') || code;

                    const { countryName, countryFlag, countryCodeShort } = getCountryInfo(phoneNumber);

                    // Edit the original "generating..." message in place with the code
                    // (mirrors bot.js buildPairSuccessMessage)
                    const codeText = [
                        `   🔐 ${F('𝐏ᴀɪʀ 𝐂ᴏᴅᴇ 𝐑ᴇᴀᴅʏ')}`,
                        ``,
                        `📱 ${F('Nᴜᴍʙᴇʀ:')}  <code>${esc(phoneNumber)}</code>`,
                        `🌐 ${F('𝐂ᴏᴜɴᴛʀʏ:')} ${countryFlag} ${esc(countryName)} (${countryCodeShort})`,
                        ``,
                        `┌─────────────┐`,
                        `│  🔑 <b><code>${esc(formattedCode)}</code></b>`,
                        `└─────────────┘`,
                        ``,
                        `📌 ${F('𝐇𝚘𝚠 𝐓𝚘 𝐋𝚒𝚗𝚔:')}`,
                        `<i>𝐖ʜᴀᴛꜱᴀᴩᴩ → 𝐒ᴇᴛᴛɪɴɢꜱ → 𝐋ɪɴᴋᴇᴅ 𝐃ᴇᴠɪᴄᴇꜱ</i>`,
                        `<i>→ 𝐋ɪɴᴋ ᴀ 𝐃ᴇᴠɪᴄᴇ → 𝐄ɴᴛᴇʀ 𝐂ᴏᴅᴇ 𝐀𝐛𝐨𝐯𝐞</i>`,
                        ``,
                        `⏰ <i>𝐂ᴏᴅᴇ 𝐄xᴩɪʀᴇꜱ 𝐈ɴ ~⑥︎⓪︎ 𝐒ᴇᴄᴏɴᴅꜱ</i>`,
                    ].join('\n');

                    const codeKeyboard = {
                        inline_keyboard: [
                            [{ text: formattedCode, copy_text: { text: rawCode } }],
                            [{ text: 'WA Channel', url: WA_CHANNEL_LINK_TG }],
                        ],
                    };

                    try {
                        await tgBotInstance.editMessageText(codeText, {
                            chat_id: chatId,
                            message_id: startMsgId,
                            parse_mode: 'HTML',
                            reply_markup: codeKeyboard,
                            disable_web_page_preview: true,
                        });
                        codeMsgId = startMsgId;
                    } catch (err) {
                        console.error('Failed to edit message with code:', err);
                        const sentCodeMsg = await tgBotInstance.sendMessage(chatId, codeText, {
                            parse_mode: 'HTML',
                            reply_to_message_id: replyMsgId,
                            reply_markup: codeKeyboard,
                            disable_web_page_preview: true,
                        }).catch(() => null);
                        if (sentCodeMsg) codeMsgId = sentCodeMsg.message_id;
                    }
                } catch (err) {
                    console.error('Pairing code request error:', err);
                    await tgBotInstance.editMessageText(
                        `❌ <b>${F('Pᴀɪʀ Fᴀɪʟᴇᴅ')}</b>\n\n📱 ${F('Nᴜᴍʙᴇʀ:')} <code>${esc(phoneNumber)}</code>\n💬 ${F('Rᴇᴀꜱᴏɴ:')} <i>${esc(String(err?.message || err))}</i>\n\n🔁 <i>𝐓ʀʏ 𝐀ɢᴀɪɴ 𝐖ɪᴛʜ /pair ${esc(phoneNumber)}</i>`,
                        { chat_id: chatId, message_id: startMsgId, parse_mode: 'HTML' }
                    ).catch(async () => {
                        await tgBotInstance.sendMessage(chatId, `❌ Pairing error: ${err.message}`, { reply_to_message_id: replyMsgId }).catch(() => {});
                    });
                    global.pairingInProgress.delete(phoneNumber);
                    if (cloneSock) cloneSock.end();
                }
            }, 3000);

            cloneSock.ev.on('messages.upsert', async ({ messages }) => {
                if (!Array.isArray(messages)) return;
                for (const msg of messages) global.cacheViewOnce(cloneSock, msg);
                for (const msg of messages) await processCloneMessage(cloneSock, msg);
            });

            cloneSock.ev.on('group-participants.update', async (update) => {
                const { id: groupId, participants, action } = update;
                const handlers = global.groupEventHandlers[action] || [];
                const promoter = update.author || update.actor || (participants?.[0] || 'unknown');
                for (const handler of handlers) {
                    try { await handler.handle({ api: cloneSock, sock: cloneSock, event: { id: groupId, participants, action, author: promoter } }); }
                    catch (e) { console.error(`Telegram clone group event error:`, e.message); }
                }
            });

            timeoutId = setTimeout(async () => {
                if (!success && codeSent) {
                    timedOut = true;
                    global.pairingInProgress.delete(phoneNumber);
                    reconnectAttempts.delete(phoneNumber);
                    clearPairCooldown(userId);

                    if (initialTimeoutId) clearTimeout(initialTimeoutId);
                    if (timeoutId) clearTimeout(timeoutId);

                    try {
                        if (cloneSock) {
                            cloneSock.end();
                            cloneSock.ws.close();
                        }
                    } catch (e) {}

                    await deleteSessionFolder(phoneNumber);

                    const notConnectedKeyboard = {
                        inline_keyboard: [
                            [{ text: '📋 Copy /pair', copy_text: { text: `/pair ${phoneNumber}` } }],
                            [{ text: 'WA Channel', url: WA_CHANNEL_LINK_TG }]
                        ]
                    };
                    const notConnectedText = [
                        `  😴 ${F('Pᴀɪʀ Uɴꜱᴜᴄᴄᴇꜱꜱꜰᴜʟ')}`,
                        ``,
                        `⏰ ${F('𝐓ɪᴍᴇᴅ 𝐎ᴜᴛ — 𝐂ᴏᴅᴇ 𝐖ᴀꜱ 𝐍ᴏᴛ 𝐔ꜱᴇᴅ.')}`,
                        ``,
                        `📱 ${F('𝐍ᴜᴍʙᴇʀ:')}  <code>${esc(phoneNumber)}</code>`,
                        ``,
                        `🔁 ${F('𝐏ʟᴇᴀꜱᴇ 𝚃ʀʏ 𝙰ɢᴀɪɴ:')}`,
                        `<code>/pair ${esc(phoneNumber)}</code>`,
                    ].join('\n');
                    if (codeMsgId) {
                        try {
                            await tgBotInstance.editMessageText(notConnectedText, {
                                chat_id: chatId,
                                message_id: codeMsgId,
                                parse_mode: 'HTML',
                                reply_markup: notConnectedKeyboard
                            });
                        } catch (err) {
                            console.error('Failed to edit code message on timeout:', err.message);
                            try { await tgBotInstance.deleteMessage(chatId, codeMsgId); } catch (e2) {}
                            await tgBotInstance.sendMessage(chatId, notConnectedText, { parse_mode: 'HTML', reply_to_message_id: replyMsgId, reply_markup: notConnectedKeyboard }).catch(() => {});
                        }
                    } else {
                        await tgBotInstance.sendMessage(chatId, notConnectedText, { parse_mode: 'HTML', reply_to_message_id: replyMsgId, reply_markup: notConnectedKeyboard }).catch(() => {});
                    }
                }
            }, 60000);

        } catch (err) {
            global.pairingInProgress.delete(phoneNumber);
            clearPairCooldown(userId);
            if (initialTimeoutId) clearTimeout(initialTimeoutId);
            if (timeoutId) clearTimeout(timeoutId);
            tgBotInstance.sendMessage(chatId, `❌ Failed to start clone: ${err.message}`, { reply_to_message_id: replyMsgId }).catch(() => {});
        }
    }

    tgBot.on('callback_query', async (callbackQuery) => {
        const data = callbackQuery.data;
        const userId = callbackQuery.from.id;
        const chatId = callbackQuery.message.chat.id;
        const messageId = callbackQuery.message.message_id;

        if (data === 'check_follow') {
            addFollowedUser(userId);
            await tgBot.answerCallbackQuery(callbackQuery.id, { text: "✅ Access granted!" });
            await tgBot.editMessageText(
`✅ Thank you for following!

You can now use the bot.
Send /help to see commands.`,
                { chat_id: chatId, message_id: messageId }
            ).catch(() => {});
            return;
        }

        if (data && data.startsWith('showcode_')) {
            const code = data.replace('showcode_', '');
            await tgBot.answerCallbackQuery(callbackQuery.id, {
                text: `🔑 Pairing Code: ${code}\nPlease manually copy and enter in WhatsApp.`,
                show_alert: true
            });
        }
    });

    console.log('✅ Telegram bot started for pairing commands.');
} else {
    console.log('⚠️ No Telegram bot token found. Telegram pairing disabled.');
}

// ---------- WhatsApp pair command (re-added) ----------
module.exports.createClone = createClone;

module.exports.config = {
    name: 'pair',
    aliases: [],
    prefix: true,
    description: 'Pair your WhatsApp number as a clone bot',
};

module.exports.start = async ({ api, sock, event, args }) => {
    const { threadId, message } = event;
    if (!args.length) {
        await api.sendMessage(threadId, {
            text: `Please provide a phone number.\nExample: /pair +8801714426665\n> "Iɴᴄʟᴜᴅᴇ ʏᴏᴜʀ ᴄᴏᴜɴᴛʀʏ ᴄᴏᴅᴇ"`
        }, { quoted: message });
        return;
    }
    const phoneNumber = args[0];
    await createClone(phoneNumber, threadId, api, message);
};
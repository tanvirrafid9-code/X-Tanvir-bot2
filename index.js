// Auto follow + Auto react system added for channels
// index13.js – Telegram pairing only, no WhatsApp connection
const fs = require('fs');
const path = require('path');

// Must run BEFORE any library (baileys, ffmpeg, etc.) is loaded, so they
// all pick up the same centralized temp directory.
const { initializeTempSystem } = require('./utils/tempManager');
initializeTempSystem();

// ✅ FIX: Support both chalk v4 (CommonJS) and v5+ (ESM)
let chalk;
try {
  chalk = require('chalk').default || require('chalk');
} catch {
  chalk = require('chalk');
}

const { startClone } = require('./main.js');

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

// ---------- Load config ----------
const configPath = path.resolve(process.cwd(), 'config.json');
if (!fs.existsSync(configPath)) {
    console.error(chalk.red('❌ config.json not found!'));
    process.exit(1);
}
global.config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
global.prefix = global.config.PREFIX || '.';
global.config.PREFIX = global.prefix;
global.config.ADMIN_IDS = global.config.admin || [];
global.config.mode = global.config.commandMode || 'public';
global.WHATSAPP_CHANNELS = WHATSAPP_CHANNELS;

// ---------- Auto React settings (চ্যানেলে নতুন পোস্ট এলে সব কানেক্টেড বট রিএক্ট দেবে) ----------
global.AUTO_REACT = {
    enabled: true,                                            // false দিলে অটো রিএক্ট বন্ধ
    emojis: ["❤️", "🔥", "😍", "👍", "😮", "👏", "🥹", "💯"],  // যেকোনো একটা র‍্যান্ডম দেবে
    minDelay: 2000,                                           // ms — সর্বনিম্ন দেরি
    maxDelay: 15000,                                          // ms — সর্বোচ্চ দেরি (সব বট একসাথে না দিয়ে ছড়িয়ে দেবে)
    maxPostAge: 180                                           // সেকেন্ড — এর চেয়ে পুরনো পোস্টে রিএক্ট নয়
};

// ── Express setup ──────────────────────────────────────────────────────────────
const express = require('express');
const bodyParser = require('body-parser');
const os = require('os');

const app = express();
// limit body size to 1mb
app.use(bodyParser.json({ limit: "1mb" }));

app.get('/', (_req, res) => {
    const uptimeSec = process.uptime();
    const days = Math.floor(uptimeSec / 86400);
    const hours = Math.floor((uptimeSec % 86400) / 3600);
    const minutes = Math.floor((uptimeSec % 3600) / 60);
    const seconds = Math.floor(uptimeSec % 60);
    const uptime = `${days}d ${hours}h ${minutes}m ${seconds}s`;
    const port = process.env.PORT || 3000;
    res.json({
        ok: true,
        status: 'TANVIR-MD Bot',
        uptime,
        address: `${os.hostname()}:${port}`
    });
});

// প্রতিটি সেশনের আলাদা পিং/স্ট্যাবিলিটি স্ট্যাটাস
app.get('/health', (_req, res) => {
    const health = global.sessionHealth || new Map();
    const sessions = [];
    for (const [id, h] of health.entries()) {
        sessions.push({
            session: id,
            status: h.status || 'unknown',
            latencyMs: h.latency || null,
            failedPings: h.fails || 0,
            lastPing: h.lastPing ? new Date(h.lastPing).toISOString() : null
        });
    }
    res.json({
        ok: true,
        total: sessions.length,
        online: sessions.filter(s => s.status === 'online').length,
        sessions
    });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(chalk.green(`Express server running on ${os.hostname()}:${PORT}`)));
// ── End Express setup ───────────────────────────────────────────────────────────

// ---------- Global containers (used by all clones) ----------
global.commands = new Map();
global.eventPlugins = [];
global.groupEventHandlers = { add: [], remove: [], promote: [], demote: [] };
global.client = { handleReply: [] };
global.botStartTime = Date.now();

// ---------- Per-session health (আলাদা আলাদা পিং রেজাল্ট এখানে জমা হয়) ----------
global.sessionHealth = global.sessionHealth || new Map();
global.lidCache = global.lidCache || new Map();

// ---------- Global Group Metadata Cache (shared across all clones) ----------
global.groupMetadataCache = new Map();
global.CACHE_TTL = 120000; // 2 minutes (increased from 60s)

// Auto-clear cache every 5 minutes to prevent memory bloat
setInterval(() => {
    const size = global.groupMetadataCache.size;
    global.groupMetadataCache.clear();
    console.log(chalk.gray(`🧹 Group metadata cache cleared (${size} entries)`));
}, 5 * 60 * 1000);

// Create necessary folders
['cache', 'temp', 'data'].forEach(d => {
    const p = path.resolve(process.cwd(), d);
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
});

// ---------- Data store ----------
global.data = {
    get: async (filename) => {
        const p = path.resolve(process.cwd(), 'data', filename);
        if (!fs.existsSync(p)) return null;
        try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
    },
    set: async (filename, value) => {
        fs.writeFileSync(path.resolve(process.cwd(), 'data', filename), JSON.stringify(value, null, 2));
    }
};

// Anti‑feature stores (shared, but each clone uses its own thread‑specific settings)
global.antilinkSettings = {};
global.antistickerSettings = {};
global.antistatusSettings = {};
global.setAntilinkSetting = (threadId, setting) => { global.antilinkSettings[threadId] = setting; };
global.getAntilinkSetting = (threadId) => global.antilinkSettings[threadId] || null;
global.setAntistickerSetting = (threadId, setting) => { global.antistickerSettings[threadId] = setting; };
global.getAntistickerSetting = (threadId) => global.antistickerSettings[threadId] || null;
global.setAntistatusSetting = (threadId, setting) => { global.antistatusSettings[threadId] = setting; };
global.getAntistatusSetting = (threadId) => global.antistatusSettings[threadId] || null;

// ---------- Anti‑media stores (added for antimedia plugin) ----------
global.antimediaSettings = {};
global.setAntiMediaSetting = (threadId, setting) => { global.antimediaSettings[threadId] = setting; };
global.getAntiMediaSetting = (threadId) => global.antimediaSettings[threadId] || null;
// ------------------------------------------------------------------

// ---------- Anti‑image stores (added for antiimage plugin) ----------
global.antiimageSettings = {};
global.setAntiImageSetting = (threadId, setting) => { global.antiimageSettings[threadId] = setting; };
global.getAntiImageSetting = (threadId) => global.antiimageSettings[threadId] || null;
// --------------------------------------------------------------------

// ---------- Antibot stores ----------
global.antibotSettings = {};
global.antibotWarnings = {};
global.setAntibotSetting = (threadId, setting) => { global.antibotSettings[threadId] = setting; };
global.getAntibotSetting = (threadId) => global.antibotSettings[threadId] || null;
// ------------------------------------

// ---------- Antivoice stores ----------
global.antivoiceSettings = {};
global.setAntivoiceSetting = (threadId, setting) => { global.antivoiceSettings[threadId] = setting; };
global.getAntivoiceSetting = (threadId) => global.antivoiceSettings[threadId] || null;
// ------------------------------------

// ---------- Antiforward stores ----------
global.antiforwardSettings = {};
global.setAntiforwardSetting = (threadId, setting) => { global.antiforwardSettings[threadId] = setting; };
global.getAntiforwardSetting = (threadId) => global.antiforwardSettings[threadId] || null;
// ------------------------------------

// ---------- Antiemoji stores ----------
global.antiemojiSettings = {};
global.setAntiemojiSetting = (threadId, setting) => { global.antiemojiSettings[threadId] = setting; };
global.getAntiemojiSetting = (threadId) => global.antiemojiSettings[threadId] || null;
// ------------------------------------

// ---------- Recursive .js loader with coloured logs ----------
function walkJsFiles(dir) {
    if (!fs.existsSync(dir)) return [];
    const results = [];
    for (const item of fs.readdirSync(dir)) {
        const full = path.join(dir, item);
        try {
            if (fs.statSync(full).isDirectory()) {
                const bn = path.basename(full);
                if (['id', 'data', 'html','lib'].includes(bn)) continue;
                results.push(...walkJsFiles(full));
            } else if (item.endsWith('.js')) results.push(full);
        } catch {}
    }
    return results;
}

function loadPlugins(dir, type) {
    const absDir = path.resolve(process.cwd(), dir);
    if (!fs.existsSync(absDir)) return;
    const jsFiles = walkJsFiles(absDir);
    if (jsFiles.length === 0) return;
    console.log(chalk.cyan(`📂 Loading ${type} plugins (${jsFiles.length} files)...`));
    for (const fp of jsFiles) {
        try {
            delete require.cache[require.resolve(fp)];
            const plugin = require(fp);

            // Group event handler
            if (plugin.event && typeof plugin.handle === 'function') {
                const ev = plugin.event;
                if (global.groupEventHandlers[ev]) {
                    global.groupEventHandlers[ev].push(plugin);
                    console.log(chalk.green(`✅ Group Event: ${ev} (${path.relative(process.cwd(), fp)})`));
                }
                continue;
            }

            const cmdName = (plugin.config?.name || plugin.name || '').toLowerCase();
            if (cmdName) {
                if (typeof plugin.start !== 'function' && typeof plugin.run !== 'function' && typeof plugin.execute !== 'function') {
                    console.log(chalk.yellow(`⚠️  ${path.relative(process.cwd(), fp)}: ${cmdName} plugin missing start()/run()/execute(), skipped.`));
                    continue;
                }
                if (plugin.config?.prefix) plugin.customPrefix = plugin.config.prefix;
                global.commands.set(cmdName, plugin);
                if (typeof plugin.event === 'function') {
                    global.eventPlugins.push(plugin);
                }
                console.log(chalk.green(`✅ Command: ${cmdName} (${path.relative(process.cwd(), fp)})`));
            } else {
                console.log(chalk.yellow(`⚠️  ${path.relative(process.cwd(), fp)}: missing config.name/name, skipped.`));
            }
        } catch (err) {
            console.log(chalk.red(`❌ Error loading ${path.relative(process.cwd(), fp)}: ${err.message}`));
        }
    }
}

// Load all plugins
console.log(chalk.blue('\n🚀 Loading plugins...\n'));
loadPlugins('plugins', 'Commands');
loadPlugins('grpUpCmd', 'Group Events');
loadPlugins('Nayan', 'Nayan Commands');

console.log(chalk.green(`\n✅ Total ${global.commands.size} commands loaded.`));
console.log(chalk.green(`✅ Event plugins: ${global.eventPlugins.length}`));
console.log(chalk.green(`✅ Group Events: add=${global.groupEventHandlers.add.length}, remove=${global.groupEventHandlers.remove.length}, promote=${global.groupEventHandlers.promote.length}, demote=${global.groupEventHandlers.demote.length}\n`));

// ---------- Load antidelete module globally ----------
global.antidelete = require('./antidelete');
console.log(chalk.green('✅ Antidelete module loaded.'));

// Auto-start all existing WhatsApp clones on boot (staggered — avoids rate limits)
const authClonesDir = path.join(process.cwd(), 'auth_clones');
if (fs.existsSync(authClonesDir)) {
    const cloneNumbers = fs.readdirSync(authClonesDir).filter(name => {
        const dirPath = path.join(authClonesDir, name);
        return fs.statSync(dirPath).isDirectory() && fs.existsSync(path.join(dirPath, 'creds.json'));
    });

    console.log(chalk.blue(`\n🔄 Found ${cloneNumbers.length} existing clone(s). Starting...`));
    (async () => {
        for (const number of cloneNumbers) {
            try {
                startClone(number);
                global.sessionHealth.set(number, { status: 'starting', latency: 0, lastPing: Date.now(), fails: 0 });
                console.log(chalk.green(`✅ Starting clone: ${number}`));
            } catch (err) {
                console.log(chalk.red(`❌ Failed to start clone ${number}: ${err.message}`));
            }
            await new Promise(r => setTimeout(r, 400)); // প্রতি সেশনের মাঝে ছোট বিরতি
        }
    })();
}

// ---------- Start Telegram pairing bot (from pair.js) ----------
console.log(chalk.magenta('✨ Starting Telegram bot for pairing...'));
require('./pair.js');   // Telegram bot logic and clone creation

console.log(chalk.yellow('\n💡 Bot is ready. Use /pair <number> on Telegram to connect a WhatsApp clone.\n'));

// ------------------------- KEEP ALIVE + PER-SESSION STABILITY REPORT -------------------------
// যাতে হোস্টিং (Render, Railway ইত্যাদি) বটকে স্লিপ না করে
setInterval(() => {
    console.log(chalk.gray(`[KEEP ALIVE] ${new Date().toLocaleTimeString()}`));
}, 300000); // প্রতি 5 মিনিটে

// প্রতিটি সেশন আলাদা আলাদা করে পিং করে — এখানে তার রিপোর্ট দেখানো হয়
setInterval(() => {
    const health = global.sessionHealth || new Map();
    if (!health.size) return;
    const rows = [];
    for (const [id, h] of health.entries()) {
        const icon = h.status === 'online' ? '🟢' : h.status === 'unstable' ? '🟡' : '🔴';
        rows.push(`${icon} ${id} — ${h.status}${h.latency ? ` (${h.latency}ms)` : ''}${h.fails ? ` fails:${h.fails}` : ''}`);
    }
    console.log(chalk.cyan(`\n📡 Session stability report (${health.size} session):\n${rows.join('\n')}\n`));
}, 60000); // প্রতি ১ মিনিটে

// কোনো অপ্রত্যাশিত ক্র্যাশ হলে লগ রেখে বন্ধ না হওয়া
process.on('uncaughtException', (err) => {
    console.log(chalk.red('[ERROR] Uncaught Exception:', err.message));
});

process.on('unhandledRejection', (reason, promise) => {
    console.log(chalk.red('[ERROR] Unhandled Rejection:', reason?.message || reason));
});

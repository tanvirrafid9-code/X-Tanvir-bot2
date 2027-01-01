// antibot.js – Detects and acts on OTHER bots' messages in groups
// Commands:
//   .antibot on | .antibot off
//   .antibot set delete | .antibot set warn | .antibot set kick
//   .antibot addnum <number>    – mark a number as a known bot (manual list)
//   .antibot removenum <number> – remove a number from the known-bot list
//   .antibot bots                – list known bot numbers for this group
// Place this file in the plugins/ folder

const config = {
    name: 'antibot',
    aliases: [],
    description: 'Protect groups from other bots',
    usage: '.antibot on | .antibot off | .antibot set delete | .antibot set warn | .antibot set kick | .antibot addnum <number> | .antibot removenum <number> | .antibot bots',
    prefix: true,
    adminOnly: true,
    groupOnly: true
};

// ── Helpers ────────────────────────────────────────────────────────────────────

function getSetting(groupId) {
    return global.getAntibotSetting ? global.getAntibotSetting(groupId) : (global.antibotSettings && global.antibotSettings[groupId]) || null;
}

function setSetting(groupId, setting) {
    if (global.setAntibotSetting) {
        global.setAntibotSetting(groupId, setting);
    } else {
        if (!global.antibotSettings) global.antibotSettings = {};
        global.antibotSettings[groupId] = setting;
    }
}

function getWarnings(groupId, userId) {
    if (!global.antibotWarnings) global.antibotWarnings = {};
    if (!global.antibotWarnings[groupId]) global.antibotWarnings[groupId] = {};
    return global.antibotWarnings[groupId][userId] || 0;
}

function setWarnings(groupId, userId, count) {
    if (!global.antibotWarnings) global.antibotWarnings = {};
    if (!global.antibotWarnings[groupId]) global.antibotWarnings[groupId] = {};
    global.antibotWarnings[groupId][userId] = count;
}

function resetWarnings(groupId, userId) {
    if (!global.antibotWarnings || !global.antibotWarnings[groupId]) return;
    delete global.antibotWarnings[groupId][userId];
}

// Manual known-bot registry (per group)
function getKnownBots(groupId) {
    if (!global.antibotKnownBots) global.antibotKnownBots = {};
    if (!global.antibotKnownBots[groupId]) global.antibotKnownBots[groupId] = [];
    return global.antibotKnownBots[groupId];
}

function addKnownBot(groupId, number) {
    const list = getKnownBots(groupId);
    const jid = number.replace(/[^\d]/g, '') + '@s.whatsapp.net';
    if (!list.includes(jid)) list.push(jid);
    return jid;
}

function removeKnownBot(groupId, number) {
    const jid = number.replace(/[^\d]/g, '') + '@s.whatsapp.net';
    global.antibotKnownBots[groupId] = getKnownBots(groupId).filter(j => j !== jid);
    return jid;
}

// Auto-detect bot-like JIDs (same logic as groupprotect.js)
// Multi-device linked devices always have :N@ suffix → treated as bot
function isBotJid(jid) {
    if (!jid) return false;
    if (/:\d+@s\.whatsapp\.net$/.test(jid)) return true;
    return false;
}

// ── Bot detection (main fix) ──────────────────────────────────────────────────
// Detection layers:
// 1. Manual knownBots list
// 2. Auto multi-device JID detection (groupprotect style)
// 3. Baileys bot message ID prefixes (BAE5 / 3EB0)  ← ✅ added from antibot (4)
// 4. Official WhatsApp Business bot markers
function isFromBot(msg, senderJid, knownBots) {
    if (!msg || !msg.message) return false;
    const m = msg.message;

    // 1) Manual list
    if (knownBots && knownBots.includes(senderJid)) return true;

    // 2) Auto-detect multi-device (Baileys / linked device bots)
    if (isBotJid(senderJid)) return true;

    // 3) Baileys / WA-bot message ID prefix detection
    //    Real bots commonly generate IDs starting with BAE5 or 3EB0.
    const msgId = (msg.key && msg.key.id) ? String(msg.key.id) : '';
    if (msgId.startsWith('BAE5') || msgId.startsWith('3EB0')) return true;

    // 4) Official WhatsApp Business API bot markers
    if (m.botId) return true;
    if (m.botMessageInvokerJid) return true;
    if (m.interactiveResponseMessage) return true;

    return false;
}

// ── Command handler ─────────────────────────────────────────────────────────────

async function start({ api, event, args }) {
    const sock = api;
    const { threadId, senderId, isGroup, isSenderAdmin } = event;

    if (!isGroup) {
        return sock.sendMessage(threadId, { text: '❌ This command can only be used in groups.' });
    }

    // --- Admin check (bot itself is also allowed) ---
    let botJid = "";
    try {
        if (api.user) botJid = api.user.id;
        else {
            const me = await api.getMe();
            botJid = me.id;
        }
    } catch (e) {}

    const normSender = senderId.split('@')[0] + '@s.whatsapp.net';
    const normBot = botJid.split(':')[0].split('@')[0] + '@s.whatsapp.net';

    const isAuthorized = isSenderAdmin || (normSender === normBot);
    if (!isAuthorized) {
        return sock.sendMessage(threadId, {
            text: '❌ Only group admins or the bot itself can change antibot settings.'
        });
    }
    // -------------------------------------------------

    const sub = (args[0] || '').toLowerCase();
    const sub2 = (args[1] || '').toLowerCase();

    // .antibot on
    if (sub === 'on') {
        const existing = getSetting(threadId) || { mode: 'delete' };
        setSetting(threadId, { ...existing, enabled: true });
        return sock.sendMessage(threadId, {
            text: `✅ *Antibot enabled* for this group.\n\nCurrent mode: *${existing.mode || 'delete'}*\n\nUse *.antibot set delete/warn/kick* to change mode.\nAuto-detect is active (multi-device + Baileys bot IDs). You can still add numbers with *.antibot addnum <number>*.`
        });
    }

    // .antibot off
    if (sub === 'off') {
        const existing = getSetting(threadId) || {};
        setSetting(threadId, { ...existing, enabled: false });
        return sock.sendMessage(threadId, { text: '🔴 *Antibot disabled* for this group.' });
    }

    // .antibot set <mode>
    if (sub === 'set') {
        const validModes = ['delete', 'warn', 'kick'];
        if (!validModes.includes(sub2)) {
            return sock.sendMessage(threadId, {
                text: `❌ Invalid mode. Use one of:\n\n*.antibot set delete* — delete bot messages only\n*.antibot set warn* — delete + warn (kick after 3 warnings)\n*.antibot set kick* — delete + warn + instant kick`
            });
        }

        const existing = getSetting(threadId) || { enabled: false };
        setSetting(threadId, { ...existing, mode: sub2 });

        let desc = '';
        if (sub2 === 'delete') desc = "Only delete the bot's message.";
        if (sub2 === 'warn') desc = "Delete the bot's message + warn. After 3 warnings, kick the bot.";
        if (sub2 === 'kick') desc = 'Delete + warn + instant kick on first message.';

        return sock.sendMessage(threadId, {
            text: `✅ *Antibot mode set to: ${sub2}*\n\n${desc}\n\n${existing.enabled ? '🟢 Antibot is ON.' : '⚠️ Antibot is currently OFF. Use *.antibot on* to activate.'}`
        });
    }

    // .antibot addnum <number>
    if (sub === 'addnum') {
        const num = (args[1] || '').replace(/[^\d]/g, '');
        if (!num) {
            return sock.sendMessage(threadId, { text: '❌ Usage: .antibot addnum <number> (digits only, e.g. 8801XXXXXXXXX)' });
        }
        const jid = addKnownBot(threadId, num);
        return sock.sendMessage(threadId, { text: `✅ Added *${jid.split('@')[0]}* to this group's known-bot list.` });
    }

    // .antibot removenum <number>
    if (sub === 'removenum') {
        const num = (args[1] || '').replace(/[^\d]/g, '');
        if (!num) {
            return sock.sendMessage(threadId, { text: '❌ Usage: .antibot removenum <number>' });
        }
        const jid = removeKnownBot(threadId, num);
        return sock.sendMessage(threadId, { text: `✅ Removed *${jid.split('@')[0]}* from this group's known-bot list.` });
    }

    // .antibot bots
    if (sub === 'bots') {
        const list = getKnownBots(threadId);
        if (!list.length) {
            return sock.sendMessage(threadId, {
                text: 'ℹ️ No known bot numbers registered for this group yet.\nAdd one with *.antibot addnum <number>*.\n\nNote: Multi-device bots and Baileys bot messages are auto-detected even without adding them.'
            });
        }
        return sock.sendMessage(threadId, {
            text: `🤖 *Known bots in this group:*\n${list.map(j => `• ${j.split('@')[0]}`).join('\n')}\n\n(Plus any multi-device / Baileys bots that are auto-detected)`
        });
    }

    // .antibot (no args) → show status
    const current = getSetting(threadId);
    if (!current) {
        return sock.sendMessage(threadId, {
            text: `ℹ️ *Antibot* is not configured for this group.\n\nUsage:\n*.antibot on* — enable\n*.antibot off* — disable\n*.antibot set delete/warn/kick* — set mode\n*.antibot addnum <number>* — register a known bot\n*.antibot bots* — list known bots`
        });
    }

    return sock.sendMessage(threadId, {
        text: `🛡️ *Antibot Status*\n\nEnabled: ${current.enabled ? '✅ ON' : '🔴 OFF'}\nMode: *${current.mode || 'delete'}*\nKnown bots: ${getKnownBots(threadId).length}\nAuto-detect: ✅ Multi-device JIDs + Baileys bot IDs\n\nModes:\n• *delete* — delete only\n• *warn* — delete + warn (kick after 3)\n• *kick* — delete + warn + instant kick`
    });
}

// ── Event handler (runs on every message) ──────────────────────────────────────

async function event({ event: ev, api, body }) {
    const sock = api;
    try {
        const { threadId, message: msg, isGroup, isSenderAdmin } = ev;

        // Only act in groups
        if (!isGroup) return;
        if (!msg || !msg.key) return;

        // Never act on our own bot's messages
        if (msg.key.fromMe) return;

        // Check if antibot is enabled for this group
        const setting = getSetting(threadId);
        if (!setting || !setting.enabled) return;

        const senderJid = msg.key.participant || msg.key.remoteJid || ev.senderId;

        // Resolve our own bot JID so we can exempt it explicitly too
        let botJid = '';
        try {
            botJid = (api.user?.id || '').split(':')[0] + '@s.whatsapp.net';
        } catch (e) {}
        if (botJid && senderJid && senderJid.split('@')[0] === botJid.split('@')[0]) return;

        // Skip if sender is a group admin (admins can't be actioned by this feature)
        if (isSenderAdmin) return;

        // Detect if this message is from a (known or auto-detected) bot
        const knownBots = getKnownBots(threadId);
        if (!isFromBot(msg, senderJid, knownBots)) return;

        const mode = setting.mode || 'delete';

        // Check if bot has admin rights (needed to delete and kick)
        let botIsAdmin = false;
        try {
            const metadata = await api.groupMetadata(threadId);
            const botParticipant = metadata.participants.find(p => p.id.split('@')[0] === botJid.split('@')[0]);
            if (botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin')) {
                botIsAdmin = true;
            }
        } catch (err) {}

        // ── Mode: delete ──────────────────────────────────────────────────────
        if (mode === 'delete') {
            if (botIsAdmin) {
                try { await sock.sendMessage(threadId, { delete: msg.key }); } catch (err) {}
            }
            return;
        }

        // ── Mode: warn (delete + warn + kick after 3) ─────────────────────────
        if (mode === 'warn') {
            if (botIsAdmin) {
                try { await sock.sendMessage(threadId, { delete: msg.key }); } catch (err) {}
            }

            const currentWarnings = getWarnings(threadId, senderJid) + 1;
            setWarnings(threadId, senderJid, currentWarnings);

            if (currentWarnings >= 3) {
                resetWarnings(threadId, senderJid);
                await sock.sendMessage(threadId, {
                    text: `⚠️ @${senderJid.split('@')[0]} *3rd warning!* Bot has been kicked from the group.`,
                    mentions: [senderJid]
                });
                if (botIsAdmin) {
                    try { await api.groupParticipantsUpdate(threadId, [senderJid], 'remove'); } catch (err) {}
                }
            } else {
                await sock.sendMessage(threadId, {
                    text: `⚠️ @${senderJid.split('@')[0]} *Warning ${currentWarnings}/3* — Bots are not allowed here!\n${currentWarnings === 2 ? '❗ One more warning and you will be kicked.' : ''}`,
                    mentions: [senderJid]
                });
            }
            return;
        }

        // ── Mode: kick (delete + warn + instant kick) ─────────────────────────
        if (mode === 'kick') {
            if (botIsAdmin) {
                try { await sock.sendMessage(threadId, { delete: msg.key }); } catch (err) {}
            }
            await sock.sendMessage(threadId, {
                text: `⚠️ @${senderJid.split('@')[0]} *Bots are not allowed in this group!* Kicking immediately.`,
                mentions: [senderJid]
            });
            if (botIsAdmin) {
                try { await api.groupParticipantsUpdate(threadId, [senderJid], 'remove'); } catch (err) {}
            }
            return;
        }
    } catch (err) {
        // Silent fail — do not crash the message loop
    }
}

module.exports = { config, start, event };
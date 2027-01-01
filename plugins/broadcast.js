const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');

// Temp directory for downloaded media
const tempDir = path.join(__dirname, '../temp');
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

// Helper: normalize JID (remove device ID)
function normalizeJid(jid) {
  if (!jid) return '';
  return jid.split('@')[0].split(':')[0] + '@s.whatsapp.net';
}

async function downloadMedia(message, mediaType) {
    const stream = await downloadContentFromMessage(message, mediaType);
    let buffer = Buffer.from([]);
    for await (const chunk of stream) {
        buffer = Buffer.concat([buffer, chunk]);
    }
    const ext = mediaType === 'image' ? 'jpg' : mediaType === 'video' ? 'mp4' : mediaType === 'audio' ? 'mp3' : mediaType === 'sticker' ? 'webp' : 'bin';
    const filePath = path.join(tempDir, `${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`);
    fs.writeFileSync(filePath, buffer);
    return filePath;
}

module.exports = {
    config: {
        name: 'broadcast',
        aliases: ['bc', 'announce'],
        permission: 3, // owner only
        prefix: true,
        categorie: 'Owner',
        credit: 'Developed by Tanvir-Bhai',
        description: 'Send a message (text/media) to all groups the bot is in with status forward quote.',
        usages: [
            `${global.config.PREFIX}broadcast <text message>`,
            `Reply to a media with: ${global.config.PREFIX}broadcast [optional caption]`
        ]
    },

    start: async ({ event, api, args }) => {
        const sock = api;
        const { threadId, senderId, message, isSenderAdmin } = event;

        // বটের নিজের নাম্বার বের করা
        let botNumber = "unknown";
        try {
            if (typeof api.getMe === 'function') {
                const me = await api.getMe();
                botNumber = me.id;
            }
        } catch (e) {
            if (api.user) botNumber = api.user?.id || api.user?.jid || "0@s.whatsapp.net";
        }

        // ✅ শুধু এডমিন অথবা বট নিজে broadcast চালাতে পারবে
        const normSender = normalizeJid(senderId);
        const normBot = normalizeJid(botNumber);
        const isAuthorized = isSenderAdmin || (normSender === normBot);
        if (!isAuthorized) {
            return sock.sendMessage(threadId, {
                text: '❌ *Only group admins or the bot itself can use the broadcast command.*'
            }, { quoted: message });
        }

        // স্টাটাস ফরওয়ার্ড কোট
        const gift = {
            key: {
                fromMe: false,
                participant: `0@s.whatsapp.net`,
                remoteJid: "status@broadcast",
            },
            message: {
                contactMessage: {
                    displayName: "ᴛᴀɴᴠɪʀ-ᴍᴅ",
                    vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:ᴛᴀɴᴠɪʀ-ᴍᴅ\nitem1.TEL;waid=${botNumber.split('@')[0]}:${botNumber.split('@')[0]}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
                },
            },
        };

        // চেক করা রিপ্লাই করা মেসেজ আছে কিনা
        const quotedMsg = message?.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const userText = args.join(' ').trim();

        let broadcastContent = null;
        let isMedia = false;

        if (quotedMsg) {
            try {
                if (quotedMsg.imageMessage) {
                    const filePath = await downloadMedia(quotedMsg.imageMessage, 'image');
                    broadcastContent = {
                        image: { url: filePath },
                        caption: userText || quotedMsg.imageMessage.caption || ''
                    };
                    isMedia = true;
                } else if (quotedMsg.videoMessage) {
                    const filePath = await downloadMedia(quotedMsg.videoMessage, 'video');
                    broadcastContent = {
                        video: { url: filePath },
                        caption: userText || quotedMsg.videoMessage.caption || ''
                    };
                    isMedia = true;
                } else if (quotedMsg.audioMessage) {
                    const filePath = await downloadMedia(quotedMsg.audioMessage, 'audio');
                    broadcastContent = {
                        audio: { url: filePath },
                        ptt: quotedMsg.audioMessage.ptt || false,
                        mimetype: 'audio/mpeg'
                    };
                    isMedia = true;
                } else if (quotedMsg.stickerMessage) {
                    const filePath = await downloadMedia(quotedMsg.stickerMessage, 'sticker');
                    broadcastContent = { sticker: { url: filePath } };
                    isMedia = true;
                } else if (quotedMsg.documentMessage) {
                    const filePath = await downloadMedia(quotedMsg.documentMessage, 'document');
                    broadcastContent = {
                        document: { url: filePath },
                        fileName: quotedMsg.documentMessage.fileName || 'document',
                        caption: userText || ''
                    };
                    isMedia = true;
                } else if (quotedMsg.conversation || quotedMsg.extendedTextMessage?.text) {
                    const text = quotedMsg.conversation || quotedMsg.extendedTextMessage.text;
                    broadcastContent = { text: userText || text };
                } else {
                    broadcastContent = { text: userText || 'Broadcast message' };
                }
            } catch (error) {
                console.error('[BROADCAST] Media download error:', error);
                return await sock.sendMessage(threadId, {
                    text: '❌ Failed to process the replied media. Make sure the media is valid.'
                }, { quoted: message });
            }
        } else {
            if (!userText) {
                return await sock.sendMessage(threadId, {
                    text: `*📢 BROADCAST USAGE*\n\n` +
                          `1. Text broadcast: \`.broadcast Your message here\`\n` +
                          `2. Media broadcast: Reply to an image/video/audio/sticker/document with \`.broadcast [caption]\`\n\n` +
                          `*Example:*\n.broadcast Assalamu alaikum, everyone!`
                }, { quoted: message });
            }
            broadcastContent = { text: userText };
        }

        // ✅ FIX: Get all groups the bot is in using groupFetchAllParticipating
        let groups = [];
        try {
            // This method returns all groups where bot is a participant
            const allGroups = await api.groupFetchAllParticipating();
            if (allGroups) {
                groups = Object.keys(allGroups);
            }
        } catch (e) {
            console.error('[BROADCAST] Error fetching groups:', e.message);
        }

        // Fallback: try to get groups from store if available
        if (groups.length === 0 && api.store?.chats) {
            try {
                const allChats = Object.keys(api.store.chats || {});
                groups = allChats.filter(jid => jid.endsWith('@g.us'));
            } catch (e) {}
        }

        if (groups.length === 0) {
            return await sock.sendMessage(threadId, {
                text: '❌ No groups found. Make sure the bot is in at least one group.'
            }, { quoted: message });
        }

        await sock.sendMessage(threadId, {
            text: `📢 *Broadcasting to ${groups.length} group(s)...*\nThis may take a moment.`
        }, { quoted: message });

        let sent = 0, failed = 0;

        for (const groupJid of groups) {
            try {
                if (isMedia) {
                    await sock.sendMessage(groupJid, broadcastContent, { quoted: gift });
                } else {
                    await sock.sendMessage(groupJid, {
                        text: broadcastContent.text,
                        contextInfo: {
                            forwardingScore: 1,
                            isForwarded: true,
                            forwardedNewsletterMessageInfo: {
                                newsletterJid: '120363409136565060@newsletter',
                                newsletterName: 'ᴛᴀᴡʜɪᴅᴀ-ᴛᴇᴀᴄʜ-x',
                                serverMessageId: -1
                            }
                        }
                    }, { quoted: gift });
                }
                sent++;
            } catch (e) {
                console.error(`[BROADCAST] Failed to send to ${groupJid}: ${e.message}`);
                failed++;
            }
            await new Promise(r => setTimeout(r, 1000)); // 1 sec delay
        }

        // Cleanup temp files
        const cleanUp = (url) => {
            if (url && fs.existsSync(url)) {
                try { fs.unlinkSync(url); } catch(e) {}
            }
        };
        if (broadcastContent?.image?.url) cleanUp(broadcastContent.image.url);
        if (broadcastContent?.video?.url) cleanUp(broadcastContent.video.url);
        if (broadcastContent?.audio?.url) cleanUp(broadcastContent.audio.url);
        if (broadcastContent?.document?.url) cleanUp(broadcastContent.document.url);
        if (broadcastContent?.sticker?.url) cleanUp(broadcastContent.sticker.url);

        await sock.sendMessage(threadId, {
            text: `✅ *Broadcast Complete!*\n\n📤 Sent: ${sent}\n❌ Failed: ${failed}\n📊 Total: ${groups.length}`
        }, { quoted: message });
    }
};
// top.js – Renamed from topmembers.js, with Status Forward System added
const fs = require('fs');
const path = require('path');

// ── Status Forward Contact (copied from serialize.js) ──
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

const dataFilePath = path.join(__dirname, '..', 'Nayan', 'data', 'messageCount.json');

function loadMessageCounts() {
    if (fs.existsSync(dataFilePath)) {
        const data = fs.readFileSync(dataFilePath, 'utf8');
        return JSON.parse(data);
    }
    return {};
}

function saveMessageCounts(messageCounts) {
    fs.writeFileSync(dataFilePath, JSON.stringify(messageCounts, null, 2));
}

function incrementMessageCount(groupId, userId) {
    const messageCounts = loadMessageCounts();

    if (!messageCounts[groupId]) messageCounts[groupId] = {};
    if (!messageCounts[groupId][userId]) messageCounts[groupId][userId] = 0;

    messageCounts[groupId][userId] += 1;
    saveMessageCounts(messageCounts);
}

async function topMembers({ sock, chatId, isGroup, cn }) {
    if (!isGroup) {
        await sendForwarded(sock, chatId, 'This command is only available in group chats.');
        return;
    }

    const messageCounts = loadMessageCounts();
    const groupCounts = messageCounts[chatId] || {};

    const sortedMembers = Object.entries(groupCounts)
        .sort(([, countA], [, countB]) => countB - countA)
        .slice(0, cn);

    if (sortedMembers.length === 0) {
        await sendForwarded(sock, chatId, 'No message activity recorded yet.');
        return;
    }

    let response = '🏆 *Top Members Based on Message 𝐂𝐨𝐮𝐧𝐭:*\n\n';
    sortedMembers.forEach(([userId, count], index) => {
        response += `${index + 1}. @${userId.split('@')[0]} - ${count} messages\n`;
    });

    await sendForwarded(sock, chatId, response, sortedMembers.map(([userId]) => userId));
}

module.exports = {
  config: {
    name: "top",
    aliases: ["topmembers", "leaderboard"],
    permission: 0,
    prefix: true,
    cooldowns: 5,
    description: "Shows the top members based on message count in the group.",
    usage: [
      `${global.config.PREFIX}top - Displays the top members based on message count.`,
      `${global.config.PREFIX}topmembers - Alias for the same functionality.`,
    ],
    categories: "Utility",
    credit: "Developed by Mohammad Nayan",
  },
  event: async ({ event, api }) => {
    const { threadId, senderId, isGroup } = event;
    incrementMessageCount(threadId, senderId);
  },
  start: async ({ event, api, args }) => {
    const { threadId, isGroup } = event;
    const cn = args[0] || 5;
    await topMembers({ sock: api, chatId: threadId, isGroup, cn });
  },
};
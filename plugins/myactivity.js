const { getStats } = require("../utils/groupStats");

module.exports = {
  config: {
    name: "myactivity",
    aliases: ["mystats", "me"],
    permission: 0,
    prefix: true,
    description: "Show your activity stats in this group",
    usage: ["myactivity"],
    categories: "Group",
    credit: "Developed by X-Tanvir",
  },

  start: async function ({ api, event }) {
    const sock = api;
    const { threadId, message, senderId } = event;

    if (!threadId.endsWith("@g.us")) {
      await sock.sendMessage(
        threadId,
        { text: "❌ This command only works in groups." },
        { quoted: message }
      );
      return;
    }

    const stats = getStats(threadId);
    if (!stats) {
      await sock.sendMessage(
        threadId,
        { text: "❌ No activity data found for today yet." },
        { quoted: message }
      );
      return;
    }

    const userCount = stats.users[senderId] || 0;
    const totalMsg = stats.total || 0;
    const userPercent = totalMsg > 0? ((userCount / totalMsg) * 100).toFixed(1) : 0;

    const sortedUsers = Object.entries(stats.users).sort((a, b) => b[1] - a[1]);
    const rank = sortedUsers.findIndex(([user]) => user === senderId) + 1;

    let topHour = "N/A", topHourCount = 0;
    if (stats.hours) {
      for (const [hour, count] of Object.entries(stats.hours)) {
        if (count > topHourCount) {
          topHourCount = count;
          topHour = `${hour}:00 - ${parseInt(hour) + 1}:00`;
        }
      }
    }

    const activityMsg =
`╭━━━「 *ＹOUR ACTIVITY* 」
┃ 👤 *Uꜱᴇʀ:* @${senderId.split("@")[0]}
┃
┃ 📊 *Tᴏᴅᴀʏ'ꜱ Sᴛᴀᴛꜱ*
┃ • @${senderId.split("@")[0]}'s Messages: ${userCount}
┃ • Gʀᴏᴜᴘ Tᴏᴛᴀʟ: ${totalMsg}
┃ • Cᴏɴᴛʀɪʙᴜᴛɪᴏɴ: ${userPercent}%
┃ • Rᴀɴᴋ: #${rank || "N/A"}
┃
┃ ⏰ *Pᴇᴀᴋ Hᴏᴜʀ*
┃ • ${topHour}
┃
╰━━━━━━━━━━━━━━━━━━╯`;

    await sock.sendMessage(
      threadId,
      { text: activityMsg, mentions: [senderId] },
      { quoted: message }
    );
  },
};
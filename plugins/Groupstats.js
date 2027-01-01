const { getStats, getTopUser } = require("../utils/groupStats");

module.exports = {
  config: {
    name: "groupstats",
    aliases: ["gstats", "gs"],
    permission: 0,
    prefix: true,
    description: "Show detailed group statistics",
    usage: ["groupstats"],
    categories: "Group",
    credit: "Developed by X-Tanvir",
  },

  start: async function ({ api, event }) {
    const sock = api;
    const { threadId, message } = event;

    if (!threadId.endsWith("@g.us")) {
      await sock.sendMessage(
        threadId,
        { text: "❌ This command only works in groups." },
        { quoted: message }
      );
      return;
    }

    try {
      const groupMetadata = await api.groupMetadata(threadId);
      const participants = groupMetadata.participants;

      const totalMembers = participants.length;
      const admins = participants.filter(p => p.admin === "admin" || p.admin === "superadmin");
      const adminCount = admins.length;
      const regularCount = totalMembers - adminCount;

      const adminPercent = ((adminCount / totalMembers) * 100).toFixed(1);
      const regularPercent = ((regularCount / totalMembers) * 100).toFixed(1);

      const creationDate = new Date(groupMetadata.creation * 1000);
      const createdStr = `${creationDate.getDate()}/${creationDate.getMonth() + 1}/${creationDate.getFullYear()}`;

      const now = new Date();
      const ageMs = now - creationDate;
      const ageDays = Math.floor(ageMs / (1000 * 60 * 60 * 24));

      const msgSetting = groupMetadata.announce? "🔒 Admins Only" : "🔓 Open";
      const infoSetting = groupMetadata.restrict? "🔒 Locked" : "🔓 Unlocked";
      const joinMode = "🔓 Direct Join";

      const todayStats = getStats(threadId);
      const totalMsg = todayStats?.total || 0;

      const topUserId = getTopUser(threadId);
      const topActive = topUserId ? `@${topUserId.split("@")[0]}` : "N/A";

      // মেনশন অ্যারে তৈরি করি (শুধু যদি topUserId থাকে)
      let mentions = [];
      if (topUserId) {
        mentions.push(topUserId);
      }

      const statsMsg =
`╭━━━「 *ＧROUP STATISTICS* 」
┃ 📊 *Mᴇᴍʙᴇʀ Dɪꜱᴛʀɪʙᴜᴛɪᴏɴ*
┃
┃ • Tᴏᴛᴀʟ Mᴇᴍʙᴇʀꜱ: ${totalMembers}
┃ • Tᴏᴛᴀʟ Mᴇꜱᴀɢᴇ: ${totalMsg}
┃ • Tᴏᴩ Aᴄᴛɪᴠᴇ Mᴇᴍʙᴇʀ: ${topActive}
┃
┃ 👥 *Rᴏʟᴇ Bʀᴇᴀᴋᴅᴏᴡɴ*
┃ • Aᴅᴍɪɴꜱ: ${adminCount} (${adminPercent}%)
┃ • Rᴇɢᴜʟᴀʀ: ${regularCount} (${regularPercent}%)
┃
┃ 📅 *Tɪᴍᴇʟɪɴᴇ*
┃ • Cʀᴇᴀᴛᴇᴅ: ${createdStr}
┃ • Aɢᴇ: ${ageDays} days
┃
┃ ⚙️ *Sᴇᴛᴛɪɴɢꜱ Sᴛᴀᴛᴜꜱ*
┃ • Mᴇꜱꜱᴀɢɪɴɢ: ${msgSetting}
┃ • Iɴꜰᴏ Eᴅɪᴛ: ${infoSetting}
┃ • Jᴏɪɴ Mᴏᴅᴇ: ${joinMode}
┃ Tꪗρꫀ.myactivity ᴛᴏ 𝘴ꫀꫀ yꪮꪊʀ sᴛᴀᴛꜱ.
╰━━━━━━━━━━━━━━━━━━╯`;

      await sock.sendMessage(
        threadId,
        { text: statsMsg, mentions: mentions },
        { quoted: message }
      );

    } catch (err) {
      console.error("Groupstats error:", err);
      await sock.sendMessage(
        threadId,
        { text: "❌ Failed to fetch group stats. Make sure bot is admin." },
        { quoted: message }
      );
    }
  },
};
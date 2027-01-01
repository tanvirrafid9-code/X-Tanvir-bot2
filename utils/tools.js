// utils/tools.js
// Helper functions derived from menu.js logic

function getPushName(event) {
  let pushname = "";
  if (event.pushName) pushname = event.pushName;
  else if (event.sender?.pushName) pushname = event.sender.pushName;
  else if (event.message?.pushName) pushname = event.message.pushName;
  else if (event.senderName) pushname = event.senderName;
  else if (event.author) pushname = event.author;

  if (!pushname || pushname.trim() === "") {
    const senderId = event.senderId || event.sender?.id || event.author;
    if (senderId) pushname = `@${senderId.split("@")[0]}`;
    else pushname = "User";
  }
  return pushname;
}

async function safeReact(event, emoji) {
  try {
    if (event.react) {
      await event.react(emoji);
    } else if (event.api && event.api.sendReaction) {
      // Fallback for some Baileys implementations
      await event.api.sendReaction(emoji, event.key);
    } else {
      // If no reaction method found, just log and ignore
      console.warn("No reaction method available for safeReact");
    }
  } catch (err) {
    console.error("React error:", err.message);
  }
}

/**
 * Get mentioned user or quoted participant from event
 */
function getTargetUser(event) {
  const message = event.message;
  const mentions =
    message?.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
  const quoted =
    message?.message?.extendedTextMessage?.contextInfo?.participant || null;
  return mentions[0] || quoted || null;
}

/**
 * Simple delay helper
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
  getPushName,
  safeReact,
  getTargetUser,
  delay,
};

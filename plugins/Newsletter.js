/**
 * Newsletter Command - Get newsletter information from WhatsApp channel link
 * Adapted for Tanvir-MD Bot structure with copy button
 */

/**
 * Send a message with a "Copy" button.
 * Tries the raw Baileys socket first (global.sock) because the native-flow
 * copy button ONLY works when sent through the real sock.sendMessage with
 * button name "cta_copy" — many custom `api.sendMessage` wrappers strip or
 * mis-map the `buttons` array, which is why the copy button sometimes
 * silently fails to appear. Falls back to `api.sendMessage` if no sock.
 *
 * @param {object} api - the bot's api object
 * @param {string} jid - threadId / chat jid
 * @param {string} text - message body
 * @param {string} copyCode - the text that gets copied when button is tapped
 * @param {object} opts - { footer, quoted, displayText }
 */
async function sendCopyButtonMessage(api, jid, text, copyCode, opts = {}) {
  const sock = api;
  const footer = opts.footer || "Tanvir MD Bot";
  const displayText = opts.displayText || "Copy";
  const quoted = opts.quoted;

  const interactiveButtons = [
    {
      name: "cta_copy",
      buttonParamsJson: JSON.stringify({
        display_text: displayText,
        id: "copy_id",
        copy_code: copyCode
      })
    }
  ];

  // Preferred: raw Baileys socket (correct native-flow button support)
  if (global.sock && typeof global.sock.sendMessage === "function") {
    return global.sock.sendMessage(
      jid,
      {
        text,
        footer,
        interactiveButtons
      },
      quoted ? { quoted } : {}
    );
  }

  // Fallback: custom api wrapper (kept for compatibility)
  return sock.sendMessage(
    jid,
    {
      text,
      footer,
      buttons: [
        {
          name: "cta_copy",
          buttonParamsJson: JSON.stringify({
            display_text: displayText,
            copy_code: copyCode
          })
        }
      ],
      headerType: 1
    },
    quoted ? { quoted } : {}
  );
}

/**
 * Extract invite code from WhatsApp channel link
 * @param {string} link - Channel link (e.g., https://whatsapp.com/channel/0029VaAbCdEfGhIJkL)
 * @returns {string|null} - Invite code or null if invalid
 */
function getChannelInviteCode(link) {
  try {
    let cleanLink = link.trim();
    cleanLink = cleanLink.split('?')[0].split('#')[0];
    
    try {
      const url = new URL(cleanLink);
      const parts = url.pathname.split('/').filter(Boolean);
      const code = parts[parts.length - 1];
      if (code && code.length > 0) {
        return code;
      }
    } catch (urlError) {
      // fall through to regex
    }
    
    const patterns = [
      /(?:whatsapp\.com|wa\.me)\/channel\/([A-Za-z0-9]+)/i,
      /\/channel\/([A-Za-z0-9]+)/i,
      /channel\/([A-Za-z0-9]+)/i
    ];
    
    for (const pattern of patterns) {
      const match = cleanLink.match(pattern);
      if (match && match[1]) {
        return match[1];
      }
    }
    
    if (/^[A-Za-z0-9]+$/.test(cleanLink)) {
      return cleanLink;
    }
    
    return null;
  } catch (error) {
    console.error('Error extracting invite code:', error);
    return null;
  }
}

module.exports = {
  config: {
    name: "newsletter",
    aliases: ["nl", "channel", "channelinfo"],
    description: "Get newsletter information from WhatsApp channel link or show your ID.",
    usages: [
      `${global.config.PREFIX}newsletter - Show your own ID with copy button`,
      `${global.config.PREFIX}newsletter <channel link> - Get newsletter info with copy button`
    ],
    permission: 2,
    prefix: "both",
    category: "Owner",
    credit: "Developed by Mohammad Tanvir (modified with copy button)",
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId, senderId, message, isGroup } = event;

    // ─── Owner check (like out.js) ─────────────────────────────────────────
    function normalizeJid(jid) {
      if (!jid) return '';
      return jid.split('@')[0].split(':')[0] + '@s.whatsapp.net';
    }

    let botJid = "";
    try {
      if (api.user) botJid = api.user.id;
      else {
        const me = await api.getMe();
        botJid = me.id;
      }
    } catch (e) {
      console.error("Error getting bot JID:", e);
    }

    const normSender = normalizeJid(senderId);
    const normBot = normalizeJid(botJid);
    const globalAdmins = (global.config && global.config.ADMIN_IDS) || [];
    const cleanAdmins = globalAdmins.map(id => normalizeJid(id.toString()));
    const isOwner = (normSender === normBot) || cleanAdmins.includes(normSender);

    if (!isOwner) {
      await sock.sendMessage(threadId, {
        text: "👑 *σɴℓу 🇧‌ꪮ🅃 🄾🅆🄽🄴🅁  ᴄαɴ υѕє тнιѕ ᴄσммαɴ∂.*"
      });
      return;
    }
    // ─── End owner check ────────────────────────────────────────────────────

    // If no arguments, show sender's own ID with copy button
    if (!args || args.length === 0) {
      const ownId = senderId; // e.g., 8801760234907@s.whatsapp.net
      await sendCopyButtonMessage(api, threadId, `🆔 *Your ID:*\n\`${ownId}\``, ownId, {
        displayText: 'Copy id',
        quoted: message
      });
      return;
    }

    // Get the full text from message (to extract link if needed)
    const fullText = message?.text || message?.body || args.join(' ');
    let link = fullText.replace(/^\.(newsletter|nl|channel|channelinfo)\s+/i, '').trim() || args.join(' ').trim();

    if (!link || link.length === 0) {
      await sock.sendMessage(threadId, {
        text: "❌ Please provide a WhatsApp channel link or invite code!\n\nExample: .newsletter https://whatsapp.com/channel/0029VaAbCdEfGhIJkL"
      });
      return;
    }

    // Extract invite code
    const inviteCode = getChannelInviteCode(link);
    if (!inviteCode) {
      await sock.sendMessage(threadId, {
        text: "❌ Could not extract invite code from the link!\n\nPlease provide a valid WhatsApp channel link.\nExample: https://whatsapp.com/channel/0029VaAbCdEfGhIJkL\n\nOr just the invite code: .newsletter 0029VaAbCdEfGhIJkL"
      });
      return;
    }

    // Use the invite code
    const code = inviteCode;

    try {
      // Attempt to get newsletter metadata using api (or global socket)
      // Assuming api.newsletterMetadata exists or we can access via global.sock
      let meta = null;
      if (typeof api.newsletterMetadata === 'function') {
        meta = await api.newsletterMetadata('invite', code);
      } else if (global.sock && typeof global.sock.newsletterMetadata === 'function') {
        meta = await global.sock.newsletterMetadata('invite', code);
      } else {
        throw new Error('Newsletter metadata method not available. Please update your bot.');
      }

      if (!meta) {
        throw new Error('Newsletter not found');
      }

      // Build info text
      let infoText = `📢 *Newsletter Info*\n\n`;
      infoText += `🆔 *ID:* \`${meta.id || 'N/A'}\`\n`;
      if (meta.name) infoText += `📛 *Name:* ${meta.name}\n`;
      if (meta.description) infoText += `📝 *Description:* ${meta.description}\n`;
      if (meta.invite) infoText += `🔗 *Invite Code:* \`${meta.invite}\`\n`;
      if (meta.subscriberCount !== undefined) infoText += `👥 *Subscribers:* ${meta.subscriberCount.toLocaleString()}\n`;
      if (meta.creationTime) {
        const date = new Date(meta.creationTime * 1000);
        infoText += `📅 *Created:* ${date.toLocaleDateString()}\n`;
      }

      // Determine the JID to copy (the newsletter ID)
      const copyJid = meta.id || '';

      // Send the message with a copy button (raw sock preferred, see helper)
      if (meta.image) {
        // If image exists, send image first with a simple caption, then send info with the copy button
        await sock.sendMessage(threadId, {
          image: { url: meta.image },
          caption: "📸 Newsletter Image"
        }, { quoted: message });

        await sendCopyButtonMessage(api, threadId, infoText, copyJid, {
          displayText: 'Copy id',
          quoted: message
        });
      } else {
        // Send text with the copy button directly
        await sendCopyButtonMessage(api, threadId, infoText, copyJid, {
          displayText: 'Copy id',
          quoted: message
        });
      }

    } catch (error) {
      console.error('Newsletter command error:', error);
      let errorMsg = `❌ Failed to get newsletter information: ${error.message}`;
      if (error.message.includes('Invalid channel link')) {
        errorMsg = '❌ Invalid channel link format!\n\nPlease provide a valid WhatsApp channel link.';
      } else if (error.message.includes('Newsletter not found')) {
        errorMsg = '❌ Newsletter not found!\n\nThe channel link might be invalid or the newsletter might not exist.';
      } else if (error.message.includes('not available')) {
        errorMsg = '❌ Newsletter feature not available!\n\nMake sure your bot uses Baileys v7.0.0-rc or higher.';
      }
      await sock.sendMessage(threadId, { text: errorMsg });
    }
  }
};
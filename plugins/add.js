const fs = require("fs");
const path = require("path");

module.exports = {
  config: {
    name: "add",
    aliases: ["invite", "gcadd", "addgc"],
    permission: 0,               // 0 = everyone can try (but we enforce group/bot admin inside)
    prefix: true,
    description: "Add user(s) to the group by number, reply, or vCard. Can add multiple at once.",
    category: "Group",
    credit: "Developed by Mohammad Tanvir (enhanced)",
  },

  start: async ({ api, event, args }) => {
    const sock = api;
    const { threadId, senderId, message } = event;

    try {
      // 1. Check if it's a group
      const metadata = await api.groupMetadata(threadId).catch(() => null);
      if (!metadata) {
        return sock.sendMessage(threadId, { text: "❌ This command can only be used in groups." }, { quoted: message });
      }

      // 2. Permission check: group admin OR bot admin
      const participant = metadata.participants.find(p => p.id === senderId);
      const isGroupAdmin = participant && (participant.admin === "admin" || participant.admin === "superadmin");
      const isBotAdmin = global.config.admin.includes(senderId.split("@")[0]);

      if (!isGroupAdmin && !isBotAdmin) {
        return sock.sendMessage(threadId, {
          text: "❌ Only group admins and bot admins can use this command."
        }, { quoted: message });
      }

      // 3. Extract phone numbers from command arguments or quoted message
      let rawNumbers = [];

      // 3a. Handle quoted message (reply)
      const quoted = message?.message?.extendedTextMessage?.contextInfo;
      if (quoted?.quotedMessage) {
        const quotedMsg = quoted.quotedMessage;
        const quotedParticipant = quoted.participant; // sender of quoted message

        // vCard (contact)
        if (quotedMsg.contactMessage) {
          const vcard = quotedMsg.contactMessage.vcard;
          const waidMatch = vcard.match(/waid=(\d+)/);
          if (waidMatch) rawNumbers.push(waidMatch[1]);
          else {
            const telMatch = vcard.match(/TEL.*?:(\+?\d+)/);
            if (telMatch) rawNumbers.push(telMatch[1].replace(/\D/g, ""));
          }
        }
        // Participant (reply to a user's message)
        else if (quotedParticipant) {
          rawNumbers.push(quotedParticipant.split("@")[0]);
        }
        // Text containing a number
        else if (quotedMsg.conversation || quotedMsg.extendedTextMessage?.text) {
          const text = quotedMsg.conversation || quotedMsg.extendedTextMessage.text;
          const matches = text.match(/\+?\d[\d\s-]{7,}\d/g); // crude but catches most
          if (matches) {
            matches.forEach(m => rawNumbers.push(m.replace(/\D/g, "")));
          }
        }
      }

      // 3b. Extract from command arguments
      if (args.length > 0) {
        const joined = args.join(" ");
        const matches = joined.match(/\+?\d[\d\s-]{7,}\d/g); // look for likely phone numbers
        if (matches) {
          matches.forEach(m => rawNumbers.push(m.replace(/\D/g, "")));
        }
      }

      // 3c. Clean and validate numbers
      const validNumbers = [];
      const seen = new Set();
      for (let num of rawNumbers) {
        // keep only digits
        num = num.replace(/\D/g, "");
        if (!num) continue;

        // basic validation: length between 8 and 15, first digit not zero (country code)
        if (num.length >= 8 && num.length <= 15 && num[0] !== "0" && !seen.has(num)) {
          seen.add(num);
          validNumbers.push(num);
        }
      }

      if (validNumbers.length === 0) {
        return sock.sendMessage(threadId, {
          text: `❌ *No valid numbers found.*\n\n`
            + `*Usage:*\n`
            + `• \`${global.config.PREFIX}add 2348051234567\`\n`
            + `• \`${global.config.PREFIX}add +2348051234567 234817654321\` (multiple)\n`
            + `• Reply to a contact (vCard) with \`${global.config.PREFIX}add\`\n`
            + `• Reply to any message with \`${global.config.PREFIX}add\``
        }, { quoted: message });
      }

      // 4. Prepare list of existing participants
      const existingJids = new Set(metadata.participants.map(p => p.id));
      const toAdd = [];
      const alreadyIn = [];

      for (const num of validNumbers) {
        const jid = `${num}@s.whatsapp.net`;
        if (existingJids.has(jid)) {
          alreadyIn.push(num);
        } else {
          toAdd.push(jid);
        }
      }

      // 5. Perform the addition (batch if possible)
      let added = [];
      let failed = [];

      if (toAdd.length > 0) {
        try {
          // groupParticipantsUpdate accepts an array of JIDs
          const results = await api.groupParticipantsUpdate(threadId, toAdd, "add");

          // results is an array of objects like { status: '200', jid: '...' } for each participant
          for (let i = 0; i < results.length; i++) {
            const res = results[i];
            const jid = res.jid || toAdd[i];
            const number = jid.split("@")[0];

            if (res.status === "200") {
              added.push(number);
            } else if (res.status === "403") {
              failed.push(`${number} (privacy settings)`);
            } else if (res.status === "408") {
              failed.push(`${number} (invite sent – needs acceptance)`);
            } else {
              failed.push(`${number} (error: ${res.status || "unknown"})`);
            }
          }
        } catch (err) {
          console.error("Add batch error:", err);
          // Fallback: try one by one (rare)
          for (const jid of toAdd) {
            try {
              const singleResult = await api.groupParticipantsUpdate(threadId, [jid], "add");
              const res = singleResult[0];
              const number = jid.split("@")[0];
              if (res.status === "200") added.push(number);
              else failed.push(`${number} (${res.status})`);
            } catch (e) {
              failed.push(`${jid.split("@")[0]} (exception: ${e.message})`);
            }
          }
        }
      }

      // 6. Build response message
      let response = "";
      if (added.length > 0) {
        response += `✅ *Successfully added:*\n${added.map(n => `@${n}`).join("\n")}\n\n`;
      }
      if (alreadyIn.length > 0) {
        response += `⚠️ *Already in group:*\n${alreadyIn.map(n => `@${n}`).join("\n")}\n\n`;
      }
      if (failed.length > 0) {
        response += `❌ *Failed to add:*\n${failed.join("\n")}\n\n`;
      }
      if (response === "") {
        response = "⚠️ No changes made.";
      }

      // Add usage tip if nothing was added
      if (added.length === 0 && toAdd.length > 0) {
        response += "\n*Tip:* Some users may have privacy settings that prevent being added. Send them the group invite link instead.";
      }

      // Collect mentions for the numbers we displayed
      const mentions = [...added, ...alreadyIn].map(n => `${n}@s.whatsapp.net`);

      await sock.sendMessage(threadId, {
        text: response,
        mentions,
      }, { quoted: message });

    } catch (error) {
      console.error("❌ Error in add command:", error);
      await sock.sendMessage(event.threadId, {
        text: "❌ An unexpected error occurred while trying to add user(s)."
      });
    }
  },
};
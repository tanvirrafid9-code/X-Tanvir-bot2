const fs = require("fs");
const path = require("path");
const axios = require("axios");
const FormData = require("form-data");
const { downloadMediaMessage } = require("@whiskeysockets/baileys");

module.exports = {
  config: {
    name: "getlink",
    aliases: ["glink1", "ulink"],
    permission: 0,
    prefix: true,
    description: "Upload replied image or GIF to imgbb and get direct link.",
    category: "Tools",
    usages: ["getlink (reply to image/GIF)"],
    credit: "Developed by Mohammad Nayan",
  },

  start: async ({ event, api }) => {
    const sock = api;
    const { message } = event;

    try {
      const ctx = message?.message?.extendedTextMessage?.contextInfo;
      if (!ctx || !ctx.quotedMessage) {
        return sock.sendMessage(
          event.threadId,
          { text: "⚠️ Please reply to an *image* or *GIF* to upload." },
          { quoted: message }
        );
      }

      const quoted = ctx.quotedMessage;

      // Identify media type
      let mediaType = null;
      if (quoted.imageMessage) {
        mediaType = "image";
      } else if (quoted.videoMessage && quoted.videoMessage.gifPlayback) {
        mediaType = "gif";
      } else if (quoted.videoMessage || quoted.audioMessage) {
        return sock.sendMessage(
          event.threadId,
          {
            text:
              "⚠️ Upload for *video & audio* is not supported yet.\n📌 These formats will be added very soon!",
          },
          { quoted: message }
        );
      } else {
        return sock.sendMessage(
          event.threadId,
          { text: "⚠️ Unsupported media type." },
          { quoted: message }
        );
      }

      // Load imgbbKey from config.json
      let imgbbKey;
      try {
        const configPath = path.join(process.cwd(), "config.json");
        const configData = JSON.parse(fs.readFileSync(configPath, "utf8"));
        imgbbKey = configData.imgbbKey;
        if (!imgbbKey) throw new Error("imgbbKey is empty");
      } catch (err) {
        return sock.sendMessage(
          event.threadId,
          { text: "❌ config.json-এ একটি valid `imgbbKey` প্রদান করুন।" },
          { quoted: message }
        );
      }

      // Download the media buffer
      const buffer = await downloadMediaMessage(
        { message: quoted },
        "buffer",
        {},
        {
          reuploadRequest: api.updateMediaMessage,
        }
      );

      if (!buffer || buffer.length === 0) {
        throw new Error("Empty buffer received");
      }

      // Upload to imgbb using FormData
      const form = new FormData();
      form.append("image", buffer.toString("base64"));

      const response = await axios.post(
        `https://api.imgbb.com/1/upload?key=${imgbbKey}`,
        form,
        {
          headers: form.getHeaders(),
          timeout: 60000,
        }
      );

      if (response.data && response.data.success) {
        const imageUrl = response.data.data.url;
        return sock.sendMessage(
          event.threadId,
          {
            text: `✅ *Upload Successful!*\n\n🔗 *Direct Link:*\n${imageUrl}`,
          },
          { quoted: message }
        );
      } else {
        throw new Error(response.data?.error?.message || "Upload failed");
      }
    } catch (err) {
      console.error("getlink error:", err);
      return sock.sendMessage(
        event.threadId,
        {
          text: `❌ Failed to upload: ${err.message}`,
        },
        { quoted: message }
      );
    }
  },
};
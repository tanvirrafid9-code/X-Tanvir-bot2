const fs = require("fs");
const path = require("path");
const axios = require("axios");
const { text2voice } = require("nayan-api-servers");

// Helper: retry with delay
async function retryText2Voice(text, voiceName, filePath, retries = 2, delayMs = 1000) {
  let lastError = null;
  for (let i = 0; i < retries; i++) {
    try {
      const result = await text2voice(text, voiceName, filePath);
      if (result && result.status) return result;
      lastError = result?.message || "Unknown API error";
    } catch (err) {
      lastError = err.message;
      console.error(`text2voice attempt ${i + 1} failed:`, err.message);
      if (i < retries - 1) await new Promise(r => setTimeout(r, delayMs));
    }
  }
  throw new Error(lastError);
}

module.exports = {
  config: {
    name: "speech",
    aliases: ["voice", "say"],
    permission: 0,
    prefix: true,
    categorie: "utility",
    credit: "Developed by Mohammad Nayan",
    description: "Convert text to voice using nayan-api-servers or Google TTS",
    usages: [`${global.config.PREFIX}speech <text>`],
  },

  voices: [
    { name: "Bashkar", gender: "Male" },
    { name: "Pradeep", gender: "Male" },
    { name: "Nabanita", gender: "Female" },
    { name: "Tanisha", gender: "Female" },
    { name: "Google", gender: "English Only" },
  ],

  start: async ({ api, event, args}) => {
    const sock = api;
    const text = args.join(" ") || event.replyMessage;
    if (!text) {
      return sock.sendMessage(event.threadId, {
        text: "❌ Please provide some text.\n👉 Example: /speech Hello world",
      }, { quoted: event.message });
    }

    let msg = "🎙️ Choose a voice for your speech:\n\n";
    module.exports.voices.forEach((v, i) => {
      msg += `${i + 1}. ${v.gender}: ${v.name}\n`;
    });
    msg += `\n👉 Reply with the number to select a voice.`;

    const sent = await sock.sendMessage(event.threadId, { text: msg }, { quoted: event.message });

    global.client.handleReply.push({
      name: module.exports.config.name,
      messageID: sent.key?.id || sent.messageID,
      author: event.senderId,
      text,
    });
  },

  handleReply: async ({ api, event, handleReply }) => {
    const sock = api;
    if (event.senderId !== handleReply.author) return;

    const choice = parseInt(event.body.trim());
    if (isNaN(choice) || choice < 1 || choice > module.exports.voices.length) {
      return sock.sendMessage(event.threadId, {
        text: "❌ Invalid choice. Please reply with a valid number.",
      }, { quoted: event.message });
    }

    const selected = module.exports.voices[choice - 1];
    const filePath = path.join(__dirname, `cache/speech_${Date.now()}.mp3`);

    // Ensure cache directory exists
    const cacheDir = path.join(__dirname, "cache");
    if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });

    // Google TTS fallback function
    const googleTTS = async () => {
      try {
        const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
          handleReply.text
        )}&tl=en&client=tw-ob`;
        const response = await axios.get(url, { responseType: "arraybuffer" });
        fs.writeFileSync(filePath, response.data);
        await sock.sendMessage(event.threadId, {
          audio: { url: filePath },
          mimetype: "audio/mpeg"
        }, { quoted: event.message });
        return true;
      } catch (err) {
        console.error("Google TTS error:", err.message);
        throw new Error(`Google TTS failed: ${err.message}`);
      }
    };

    if (selected.name === "Google") {
      try {
        await googleTTS();
      } catch (err) {
        await sock.sendMessage(event.threadId, {
          text: `❌ Speech generation failed. API error: ${err.message}. Please try again.`,
        }, { quoted: event.message });
      } finally {
        setTimeout(() => {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        }, 10000);
      }
      return;
    }

    // Try text2voice with retry, then fallback to Google TTS
    try {
      // Attempt text2voice with 2 retries
      const result = await retryText2Voice(handleReply.text, selected.name, filePath, 2, 1000);
      
      // Success with nayan-api
      await sock.sendMessage(event.threadId, {
        audio: { url: result.filePath || filePath },
        mimetype: "audio/mpeg"
      }, { quoted: event.message });
      
    } catch (nayanError) {
      console.error("text2voice final error:", nayanError.message);
      
      // Fallback to Google TTS
      try {
        await sock.sendMessage(event.threadId, {
          text: "⚠️ Primary voice service failed. Falling back to Google TTS...",
        }, { quoted: event.message });
        
        await googleTTS();
        
      } catch (googleError) {
        await sock.sendMessage(event.threadId, {
          text: `❌ Speech generation failed. API error: ${nayanError.message}. Google TTS also failed: ${googleError.message}. Please try again or use /speech Google [text]`,
        }, { quoted: event.message });
      }
    } finally {
      // Clean up file after 10 seconds
      setTimeout(() => {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }, 10000);
    }
  },
};
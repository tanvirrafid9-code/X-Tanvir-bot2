// gemini.js – Fixed for Baileys WhatsApp bot (consistent with setbotpic/removebg)
const axios = require('axios');

// ---------- ফন্ট স্টাইল ফাংশন (সব কমান্ডের মতো) ----------
function styleText(text) {
  const map = {
    'A': 'ᴀ', 'a': 'ᴀ', 'B': 'ʙ', 'b': 'ʙ', 'C': 'ᴄ', 'c': 'ᴄ',
    'D': 'ᗪ', 'd': 'ᗪ', 'E': 'ᴇ', 'e': 'ᴇ', 'F': 'ꜰ', 'f': 'ꜰ',
    'G': 'ɢ', 'g': 'ɢ', 'H': 'ʜ', 'h': 'ʜ', 'I': 'ɪ', 'i': 'ɪ',
    'J': 'ᴊ', 'j': 'ᴊ', 'K': 'ᴋ', 'k': 'ᴋ', 'L': 'ʟ', 'l': 'ʟ',
    'M': 'ᴍ', 'm': 'ᴍ', 'N': 'ɴ', 'n': 'ɴ', 'O': 'ᴏ', 'o': 'ᴏ',
    'P': 'ᴘ', 'p': 'ᴘ', 'Q': 'ǫ', 'q': 'ǫ', 'R': 'ʀ', 'r': 'ʀ',
    'S': 'ꜱ', 's': 'ꜱ', 'T': 'T', 't': 'T', 'U': 'ᴜ', 'u': 'ᴜ',
    'V': 'ᴠ', 'v': 'ᴠ', 'W': 'ᴡ', 'w': 'ᴡ', 'X': 'x', 'x': 'x',
    'Y': 'ʏ', 'y': 'ʏ', 'Z': 'ᴢ', 'z': 'ᴢ'
  };
  return text.split('').map(ch => map[ch] || ch).join('');
}

module.exports = {
  config: {
    name: 'gemini',
    aliases: ['gm', 'google'],
    prefix: true,
    description: 'Ask Gemini AI anything. Usage: .gemini <prompt> (or reply to a message with .gemini)',
    categories: 'AI',
    usages: [`${global.config?.PREFIX || '.'}gemini <your prompt>`],
    credit: 'Developed by Tanvir',
  },

  run: async (api, message, args) => {
    const sock = api;
    const from = message.key.remoteJid;

    // ---------- প্রম্পট সংগ্রহ ----------
    let prompt = args.join(' ').trim();

    // যদি কোন আর্গুমেন্ট না থাকে, তাহলে চেক করি এটি কোন মেসেজের রিপ্লাই কিনা
    if (!prompt) {
      const quotedMsg = message.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      if (quotedMsg?.conversation) {
        prompt = quotedMsg.conversation;
      } else if (quotedMsg?.extendedTextMessage?.text) {
        prompt = quotedMsg.extendedTextMessage.text;
      } else if (quotedMsg?.imageMessage?.caption) {
        prompt = quotedMsg.imageMessage.caption;
      } else if (quotedMsg?.videoMessage?.caption) {
        prompt = quotedMsg.videoMessage.caption;
      }
    }

    if (!prompt) {
      await sock.sendMessage(from, {
        text: styleText('❌ Please provide a prompt after .gemini or reply to a message.')
      });
      return;
    }

    const GEMINI_API = 'https://r-bots-free-apis.co08.art/api/v1/api/gemini';

    try {
      // API কল
      const { data } = await axios.get(GEMINI_API, {
        params: { q: prompt },
        timeout: 30000
      });

      // রেসপন্স পার্সিং
      let result;
      if (typeof data === 'object' && data !== null) {
        result = data.result || data.response || data.answer || data.message || data.text || JSON.stringify(data);
      } else {
        result = String(data);
      }

      if (result && result.trim()) {
        await sock.sendMessage(from, {
          text: result
        });
      } else {
        await sock.sendMessage(from, {
          text: styleText('⚠️ No response from Gemini. Please try again.')
        });
      }
    } catch (error) {
      console.error('Gemini API error:', error.response?.data || error.message);
      await sock.sendMessage(from, {
        text: styleText('❌ An error occurred while talking to Gemini. Please try later.')
      });
    }
  }
};
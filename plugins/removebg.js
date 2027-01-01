// removebg.js – Fixed for Baileys WhatsApp bot (like your setbotpic)
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');

// ---------- ফন্ট স্টাইল ফাংশন (setbotpic এর মতো) ----------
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

// ---------- মেইন কমান্ড ----------
module.exports = {
  config: {
    name: 'removebg',
    aliases: ['rmbg', 'nobg'],
    prefix: true,
    description: 'Remove background from an image. Reply to an image with .removebg',
    categories: 'Utilities',
    usages: [`${global.config?.PREFIX || '.'}removebg (reply to an image)`],
    credit: 'Developed by Tanvir'
  },

  run: async (api, message, args) => {
    const sock = api;
    const from = message.key.remoteJid;

    // ---------- ছবি খুঁজে বের করা (setbotpic এর মতো) ----------
    const quotedMsg = message.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    let imageMsg = null;
    let targetMessage = null;

    if (quotedMsg?.imageMessage) {
      imageMsg = quotedMsg.imageMessage;
      targetMessage = { key: message.key, message: { imageMessage: imageMsg } };
    } else if (message.message?.imageMessage) {
      imageMsg = message.message.imageMessage;
      targetMessage = message;
    }

    if (!imageMsg || !targetMessage) {
      return sock.sendMessage(from, {
        text: styleText('❌ Please reply to an image with .removebg')
      });
    }

    // ---------- imgbbKey পড়া (config.json থেকে) ----------
    let imgbbKey = null;
    try {
      const configPath = path.join(process.cwd(), 'config.json');
      if (!fs.existsSync(configPath)) throw new Error('config.json not found');
      const configData = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      imgbbKey = configData.imgbbKey;
      if (!imgbbKey || imgbbKey.trim() === '')
        throw new Error('imgbbKey is empty');
    } catch (err) {
      return sock.sendMessage(from, {
        text: styleText(`❌ Failed to read imgbbKey: ${err.message}`)
      });
    }

    // ---------- ইমেজ ডাউনলোড ----------
    let buffer;
    try {
      await sock.sendMessage(from, { text: styleText('⏳ Downloading image...') });
      buffer = await downloadMediaMessage(targetMessage, 'buffer', {}, {
        logger: console,
        reuploadRequest: api.updateMediaMessage
      });
      if (!buffer || buffer.length === 0) throw new Error('Empty buffer');
    } catch (err) {
      return sock.sendMessage(from, {
        text: styleText(`❌ Download failed: ${err.message}`)
      });
    }

    // ---------- ImgBB-তে আপলোড করে পাবলিক URL পাওয়া ----------
    let publicUrl;
    try {
      await sock.sendMessage(from, { text: styleText('⏳ Uploading to get public link...') });
      const form = new FormData();
      form.append('image', buffer.toString('base64'));
      form.append('name', `removebg_${Date.now()}`);

      const { data } = await axios.post(
        `https://api.imgbb.com/1/upload?key=${imgbbKey}`,
        form,
        {
          headers: form.getHeaders(),
          timeout: 60000
        }
      );
      if (!data.success) throw new Error(data.error?.message || 'ImgBB upload failed');
      publicUrl = data.data.url;
    } catch (err) {
      return sock.sendMessage(from, {
        text: styleText(`❌ Failed to get public URL: ${err.message}`)
      });
    }

    // ---------- Remove.bg API কল ----------
    const API_URL = 'https://r-bots-free-apis.co08.art/api/v1/api/removebg';
    try {
      await sock.sendMessage(from, { text: styleText('⏳ Removing background... Please wait.') });

      const response = await axios.get(API_URL, {
        params: { url: publicUrl },
        responseType: 'arraybuffer',
        timeout: 60000
      });

      const contentType = response.headers['content-type'] || '';
      if (contentType.startsWith('image/')) {
        // সরাসরি বাফার পাঠিয়ে দিন
        await sock.sendMessage(from, {
          image: Buffer.from(response.data)
        });
      } else {
        let errorMsg = '⚠️ Unexpected API response.';
        try {
          const json = JSON.parse(response.data.toString());
          errorMsg = json.error || json.message || errorMsg;
        } catch (_) {}
        await sock.sendMessage(from, { text: styleText(`❌ ${errorMsg}`) });
      }
    } catch (error) {
      console.error('Removebg error:', error.response?.data || error.message);
      await sock.sendMessage(from, {
        text: styleText('❌ An error occurred while processing the image. Please try again later.')
      });
    }
  }
};
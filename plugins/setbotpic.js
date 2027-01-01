// setbotpic.js – ImgBB আপলোড, 32MB limit, no 429/503 error
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');

let sharp;
try {
  sharp = require('sharp');
} catch (e) {
  console.warn('sharp not installed, webp fail করবে');
}

// ---------- ফন্ট স্টাইল ফাংশন ----------
function styleText(text) {
  // ম্যাপিং: বড় ও ছোট হাতের ইংরেজি অক্ষর → স্টাইলাইজড সংস্করণ
  const map = {
    'A': 'ᴀ', 'a': 'ᴀ',
    'B': 'ʙ', 'b': 'ʙ',
    'C': 'ᴄ', 'c': 'ᴄ',
    'D': 'ᗪ', 'd': 'ᗪ',
    'E': 'ᴇ', 'e': 'ᴇ',
    'F': 'ꜰ', 'f': 'ꜰ',
    'G': 'ɢ', 'g': 'ɢ',
    'H': 'ʜ', 'h': 'ʜ',
    'I': 'ɪ', 'i': 'ɪ',
    'J': 'ᴊ', 'j': 'ᴊ',
    'K': 'ᴋ', 'k': 'ᴋ',
    'L': 'ʟ', 'l': 'ʟ',
    'M': 'ᴍ', 'm': 'ᴍ',
    'N': 'ɴ', 'n': 'ɴ',
    'O': 'ᴏ', 'o': 'ᴏ',
    'P': 'ᴘ', 'p': 'ᴘ',
    'Q': 'ǫ', 'q': 'ǫ',
    'R': 'ʀ', 'r': 'ʀ',
    'S': 'ꜱ', 's': 'ꜱ',
    'T': 'T', 't': 'T',   // T অপরিবর্তিত রাখা হয়েছে
    'U': 'ᴜ', 'u': 'ᴜ',
    'V': 'ᴠ', 'v': 'ᴠ',
    'W': 'ᴡ', 'w': 'ᴡ',
    'X': 'x', 'x': 'x',   // X এর জন্য কোনো স্মল ক্যাপ নেই, নিজের মত রেখেছি
    'Y': 'ʏ', 'y': 'ʏ',
    'Z': 'ᴢ', 'z': 'ᴢ'
  };
  return text.split('').map(ch => map[ch] || ch).join('');
}

// ---------- কনফিগ লোড/সেভ ----------
function loadUserConfig(phoneNumber) {
    const configPath = path.join(process.cwd(), 'auth_clones', phoneNumber, 'userConfig.json');
    if (fs.existsSync(configPath)) {
        try {
            return JSON.parse(fs.readFileSync(configPath, 'utf8'));
        } catch (e) {
            console.error(`Config parse error for ${phoneNumber}:`, e.message);
        }
    }
    return {
        botNumber: phoneNumber,
        botName: global.config?.botName || "TANVIR-MD",
        botOwner: phoneNumber,
        botPic: global.config?.helpPic || "",
        botInfo: "I am a WhatsApp bot",
        botInfoPic: ""
    };
}

function saveUserConfig(phoneNumber, config) {
    const configPath = path.join(process.cwd(), 'auth_clones', phoneNumber, 'userConfig.json');
    const dir = path.dirname(configPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
}

// ---------- ইমেজ প্রসেসিং ----------
async function processImage(buffer) {
  if (!sharp) throw new Error('sharp ইনস্টল নাই। npm install sharp দাও');
  
  return await sharp(buffer)
    .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
}

// ---------- Status Forward সিস্টেম (menu.js থেকে নেওয়া) ----------
// রিপ্লাইতে status@broadcast এর কোটেড কার্ড + "Forwarded many times" লেবেল দেখাবে।
// এটা শুধু দেখানোর জন্য — আসলে কোনো মেসেজ ফরওয়ার্ড হয় না।
function buildGift(botName, botNumber) {
  return {
    key: {
      fromMe: false,
      participant: `0@s.whatsapp.net`,
      remoteJid: "status@broadcast",
    },
    message: {
      contactMessage: {
        displayName: botName,
        vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:${botName}\nitem1.TEL;waid=${botNumber}:${botNumber}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
      },
    },
  };
}

// fresh object every call (Baileys adds the quoted info into contextInfo)
function forwardedContext() {
  return {
    contextInfo: {
      forwardingScore: 999,
      isForwarded: true,
    },
  };
}

// ---------- মেইন কমান্ড ----------
module.exports = {
    config: {
        name: "setbotpic",
        aliases: ["setpic", "botpic"],
        prefix: true,
        description: "Change bot profile picture"
    },
    run: async (api, message, args) => {
        const sock = api;
        const from = message.key.remoteJid;
        const botNumber = api.user.id.split(':')[0];

        // ---------- Status Forward স্টাইল রিপ্লাই ----------
        const currentName =
            loadUserConfig(botNumber).botName || (global.config && global.config.botName) || "TANVIR-MD";
        const gift = buildGift(currentName, botNumber);
        const send = (text) =>
            sock.sendMessage(from, { text, ...forwardedContext() }, { quoted: gift });
        const senderJid = message.key.participant || message.key.remoteJid;
        const senderUser = senderJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');

        // ---------- ওনার চেক (mode.js থেকে কপি) ----------
        let isOwner = message.key.fromMe === true;

        // LID থেকে আসল নাম্বার বের করার রিয়েল-টাইম চেক
        let actualSenderPhone = senderUser;
        if (senderJid.includes('@lid')) {
            const cleanBotPhone = botNumber; // ইতিমধ্যে clean
            const reverseMappingPath = path.join(process.cwd(), 'auth_clones', cleanBotPhone, `lid-mapping-${senderUser}_reverse.json`);
            if (fs.existsSync(reverseMappingPath)) {
                try {
                    const rawLidData = fs.readFileSync(reverseMappingPath, 'utf8').trim();
                    if (rawLidData) {
                        const cleanData = JSON.parse(rawLidData);
                        actualSenderPhone = cleanData.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                    }
                } catch (e) {}
            }
        }

        // গ্লোবাল অ্যাডমিন চেক
        const globalAdmins = (global.config && global.config.ADMIN_IDS) || [];
        const cleanAdmins = globalAdmins.map(id => id.toString().replace(/[^0-9]/g, ''));

        if (actualSenderPhone === botNumber || cleanAdmins.includes(actualSenderPhone)) {
            isOwner = true;
        }

        // ওনার না হলে এক্সেস অস্বীকার
        if (!isOwner) {
            const errorMsg = styleText('❌ This command is only for the bot owner.');
            await send(errorMsg);
            return;
        }

        // ---------- imgbbKey পড়া ----------
        let imgbbKey = null;
        try {
            const configPath = path.join(process.cwd(), 'config.json');
            if (!fs.existsSync(configPath)) {
                throw new Error('config.json file not found');
            }
            const configData = JSON.parse(fs.readFileSync(configPath, 'utf8'));
            imgbbKey = configData.imgbbKey;
            if (!imgbbKey || imgbbKey.trim() === '') {
                throw new Error('imgbbKey is empty');
            }
        } catch (err) {
            const errMsg = styleText(`❌ Failed to read config.json: ${err.message}\nMake sure "imgbbKey" is correctly set in config.json.`);
            await send(errMsg);
            return;
        }

        // ---------- ছবি এক্সট্র্যাক্ট ----------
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
            const hint = styleText('⚠️ Reply to an image with .setbotpic');
            await send(hint);
            return;
        }

        // ---------- ডাউনলোড ----------
        let buffer;
        try {
            await send(styleText('⏳ Downloading image...'));
            buffer = await downloadMediaMessage(targetMessage, 'buffer', {}, { 
                logger: console, 
                reuploadRequest: api.updateMediaMessage 
            });
            if (!buffer || buffer.length === 0) throw new Error('Empty buffer');
        } catch (err) {
            const errMsg = styleText(`❌ Download failed: ${err.message}`);
            await send(errMsg);
            return;
        }

        // ---------- প্রসেস ----------
        let uploadBuffer;
        try {
            await send(styleText('⏳ Processing image...'));
            uploadBuffer = await processImage(buffer);
        } catch (convErr) {
            const errMsg = styleText('❌ Processing failed. Please install sharp: npm install sharp');
            await send(errMsg);
            return;
        }

        // ---------- ImgBB আপলোড ----------
        const form = new FormData();
        form.append('image', uploadBuffer.toString('base64'));
        form.append('name', `bot_${Date.now()}`);

        try {
            const { data } = await axios.post(`https://api.imgbb.com/1/upload?key=${imgbbKey}`, form, {
                headers: { ...form.getHeaders() },
                timeout: 60000,
                maxBodyLength: Infinity,
                maxContentLength: Infinity
            });
            
            if (data.success) {
                const imageUrl = data.data.url;
                const userConfig = loadUserConfig(botNumber);
                userConfig.botPic = imageUrl;
                saveUserConfig(botNumber, userConfig);
                
                const successMsg = styleText(
                    `✅ Bot profile picture updated!\nSize: ${(uploadBuffer.length/1024).toFixed(1)}KB\nURL: ${imageUrl}`
                );
                await send(successMsg);
            } else {
                throw new Error(data.error?.message || 'Upload failed');
            }
        } catch (err) {
            console.error('Upload error full:', err.response?.data || err.message);
            const errorMsg = err.response?.data?.error?.message || err.message;
            const finalMsg = styleText(`❌ Upload failed: ${errorMsg}`);
            await send(finalMsg);
        }
    }
};